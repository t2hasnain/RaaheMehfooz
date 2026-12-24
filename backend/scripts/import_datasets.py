"""Import Karachi first-build datasets into backend/data based on contex.md."""

from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import requests
from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env")

DATA_DIR = Path(os.getenv("DATA_DIR", "./data"))
if not DATA_DIR.is_absolute():
    DATA_DIR = (BACKEND_DIR / DATA_DIR).resolve()

BBOX = [float(x.strip()) for x in os.getenv("KARACHI_BBOX", "66.85,24.75,67.35,25.15").split(",")]
MIN_LON, MIN_LAT, MAX_LON, MAX_LAT = BBOX
TIMEZONE = os.getenv("TIMEZONE", "Asia/Karachi")
OPEN_METEO_URL = os.getenv("OPEN_METEO_FORECAST_URL", "https://api.open-meteo.com/v1/forecast")
OVERPASS_URL = os.getenv("OVERPASS_API_URL", "https://overpass-api.de/api/interpreter")

DEM_TILES = [
    "Copernicus_DSM_COG_10_N24_00_E066_00_DEM",
    "Copernicus_DSM_COG_10_N24_00_E067_00_DEM",
    "Copernicus_DSM_COG_10_N25_00_E066_00_DEM",
    "Copernicus_DSM_COG_10_N25_00_E067_00_DEM",
]

WORLDCOVER_TILE = "ESA_WorldCover_10m_2021_v200_N24E066_Map.tif"


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def download_file(url: str, dest: Path, timeout: int = 120, retries: int = 4) -> dict[str, Any]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 0:
        return {"status": "skipped_existing", "bytes": dest.stat().st_size}

    tmp_path = dest.with_suffix(dest.suffix + ".part")
    for attempt in range(1, retries + 1):
        downloaded = tmp_path.stat().st_size if tmp_path.exists() else 0
        headers = {"Range": f"bytes={downloaded}-"} if downloaded > 0 else {}
        try:
            with requests.get(url, stream=True, timeout=timeout, headers=headers) as resp:
                if resp.status_code == 416:
                    tmp_path.replace(dest)
                    return {"status": "downloaded", "bytes": dest.stat().st_size}
                resp.raise_for_status()
                mode = "ab" if resp.status_code == 206 and downloaded > 0 else "wb"
                with open(tmp_path, mode) as f:
                    for chunk in resp.iter_content(chunk_size=1024 * 1024):
                        if chunk:
                            f.write(chunk)
            tmp_path.replace(dest)
            return {"status": "downloaded", "bytes": dest.stat().st_size}
        except (requests.exceptions.RequestException, OSError) as exc:
            if attempt == retries:
                raise exc
    raise RuntimeError(f"Failed to download {url}")


def import_open_meteo(force: bool = False) -> dict[str, Any]:
    """Fetch a 4x4 coarse forecast grid across the Karachi bbox."""
    out_path = DATA_DIR / "weather" / "open_meteo_forecast.json"
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if not force and out_path.exists() and out_path.stat().st_size > 0:
        existing = json.loads(out_path.read_text(encoding="utf-8"))
        return {
            "path": str(out_path.relative_to(BACKEND_DIR)),
            "bytes": out_path.stat().st_size,
            "status": "skipped_existing",
            **existing.get("metadata", {}),
        }

    grid_n = 4
    lats = [round(MIN_LAT + i * (MAX_LAT - MIN_LAT) / (grid_n - 1), 4) for i in range(grid_n)]
    lons = [round(MIN_LON + j * (MAX_LON - MIN_LON) / (grid_n - 1), 4) for j in range(grid_n)]
    points = [(lat, lon) for lat in lats for lon in lons]

    params = {
        "latitude": ",".join(str(p[0]) for p in points),
        "longitude": ",".join(str(p[1]) for p in points),
        "hourly": ",".join(
            [
                "precipitation",
                "rain",
                "soil_moisture_0_to_1cm",
                "soil_moisture_1_to_3cm",
                "temperature_2m",
                "relative_humidity_2m",
                "wind_speed_10m",
            ]
        ),
        "forecast_days": 3,
        "timezone": TIMEZONE,
    }

    resp = requests.get(OPEN_METEO_URL, params=params, timeout=30)
    resp.raise_for_status()
    raw = resp.json()
    if isinstance(raw, dict):
        raw = [raw]

    retrieved_at = utc_now_iso()
    times = raw[0].get("hourly", {}).get("time", []) if raw else []
    forecast_for = f"{times[0]} to {times[-1]}" if times else None

    payload = {
        "metadata": {
            "source": "Open-Meteo Numerical Weather Forecast",
            "forecast_for": forecast_for,
            "retrieved_at": retrieved_at,
            "spatial_resolution": "Coarse 4x4 grid (~12-16 km spacing; not street-level)",
            "coverage": {"bbox": BBOX, "grid_points": len(raw)},
            "quality_flag": "model_forecast_unverified_at_street_level",
        },
        "grid": raw,
    }
    out_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return {
        "path": str(out_path.relative_to(BACKEND_DIR)),
        "bytes": out_path.stat().st_size,
        **payload["metadata"],
    }


def overpass_to_geojson(overpass_json: dict[str, Any], layer_name: str, metadata: dict[str, Any]) -> dict[str, Any]:
    """Convert Overpass 'out geom;' response into a GeoJSON FeatureCollection."""
    features: list[dict[str, Any]] = []
    for el in overpass_json.get("elements", []):
        el_type = el.get("type")
        props = dict(el.get("tags", {}))
        props["osm_id"] = el.get("id")
        props["osm_type"] = el_type

        geom: dict[str, Any] | None = None
        if el_type == "node" and "lon" in el and "lat" in el:
            geom = {"type": "Point", "coordinates": [el["lon"], el["lat"]]}
        elif el_type == "way" and "geometry" in el:
            coords = [[pt["lon"], pt["lat"]] for pt in el["geometry"]]
            if len(coords) >= 2:
                is_closed_area = (
                    coords[0] == coords[-1]
                    and len(coords) >= 4
                    and ("building" in props or "amenity" in props or "landuse" in props)
                )
                if is_closed_area:
                    geom = {"type": "Polygon", "coordinates": [coords]}
                else:
                    geom = {"type": "LineString", "coordinates": coords}
        elif el_type == "relation" and "center" in el:
            geom = {"type": "Point", "coordinates": [el["center"]["lon"], el["center"]["lat"]]}

        if geom is not None:
            features.append({"type": "Feature", "geometry": geom, "properties": props})

    return {
        "type": "FeatureCollection",
        "name": layer_name,
        "metadata": metadata,
        "features": features,
    }


def import_osm_layer(name: str, query_body: str, filename: str, force: bool = False) -> dict[str, Any]:
    out_path = DATA_DIR / "osm" / filename
    out_path.parent.mkdir(parents=True, exist_ok=True)
    if not force and out_path.exists() and out_path.stat().st_size > 0:
        existing = json.loads(out_path.read_text(encoding="utf-8"))
        return {
            "path": str(out_path.relative_to(BACKEND_DIR)),
            "feature_count": len(existing.get("features", [])),
            "bytes": out_path.stat().st_size,
            "status": "skipped_existing",
            **existing.get("metadata", {}),
        }
    bbox_str = f"{MIN_LAT},{MIN_LON},{MAX_LAT},{MAX_LON}"
    query = f"[out:json][timeout:60];({query_body.format(bbox=bbox_str)});out center geom;"

    headers = {
        "User-Agent": "AquaShieldAI/0.1 (Karachi flood intelligence dev)",
        "Accept": "application/json",
    }
    endpoints = [
        OVERPASS_URL,
        "https://overpass.kumi.systems/api/interpreter",
        "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    ]
    data = None
    last_err: Exception | None = None
    for endpoint in dict.fromkeys(endpoints):
        try:
            resp = requests.post(endpoint, data={"data": query}, headers=headers, timeout=90)
            resp.raise_for_status()
            data = resp.json()
            break
        except Exception as exc:
            last_err = exc
    if data is None:
        raise RuntimeError(f"All Overpass endpoints failed for {name}: {last_err}")

    retrieved_at = utc_now_iso()
    metadata = {
        "source": "OpenStreetMap via Overpass API",
        "observed_at": data.get("osm3s", {}).get("timestamp_osm_base"),
        "retrieved_at": retrieved_at,
        "spatial_resolution": "Vector crowd-mapped features",
        "coverage": {"bbox": BBOX},
        "quality_flag": "incomplete_drain_and_road_mapping_possible",
    }
    geojson = overpass_to_geojson(data, name, metadata)
    out_path.write_text(json.dumps(geojson), encoding="utf-8")
    return {
        "path": str(out_path.relative_to(BACKEND_DIR)),
        "feature_count": len(geojson["features"]),
        "bytes": out_path.stat().st_size,
        **metadata,
    }


def import_dem_tiles() -> list[dict[str, Any]]:
    results = []
    for tile in DEM_TILES:
        url = f"https://copernicus-dem-30m.s3.amazonaws.com/{tile}/{tile}.tif"
        dest = DATA_DIR / "dem" / f"{tile}.tif"
        info = download_file(url, dest, timeout=180)
        results.append(
            {
                "tile": tile,
                "path": str(dest.relative_to(BACKEND_DIR)),
                "source": "Copernicus GLO-30 DEM (AWS Open Data)",
                "observed_at": "2011-2015 (TanDEM-X reference)",
                "retrieved_at": utc_now_iso(),
                "spatial_resolution": "30 m",
                "coverage": {"bbox": BBOX},
                "quality_flag": "cannot_resolve_curbs_or_individual_drains",
                **info,
            }
        )
    return results


def import_worldcover() -> dict[str, Any]:
    url = f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/{WORLDCOVER_TILE}"
    dest = DATA_DIR / "landcover" / WORLDCOVER_TILE
    info = download_file(url, dest, timeout=300)
    return {
        "tile": WORLDCOVER_TILE,
        "path": str(dest.relative_to(BACKEND_DIR)),
        "source": "ESA WorldCover v200 (AWS Open Data)",
        "observed_at": "2021-01-01 to 2021-12-31 (static 2021 baseline; not live)",
        "retrieved_at": utc_now_iso(),
        "spatial_resolution": "10 m",
        "coverage": {"bbox": BBOX},
        "quality_flag": "historical_2021_landcover_not_live",
        **info,
    }


def main() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    manifest: dict[str, Any] = {
        "project": "AquaShield AI",
        "generated_at": utc_now_iso(),
        "bbox": BBOX,
        "timezone": TIMEZONE,
        "datasets": {},
    }

    print("1/4 Importing Open-Meteo weather forecast...")
    manifest["datasets"]["weather_forecast"] = import_open_meteo()

    print("2/4 Importing OSM waterways, facilities, and major roads...")
    manifest["datasets"]["osm_waterways"] = import_osm_layer(
        "karachi_waterways",
        'way["waterway"]({bbox});relation["waterway"]({bbox});',
        "waterways.geojson",
    )
    manifest["datasets"]["osm_facilities"] = import_osm_layer(
        "karachi_facilities",
        'nwr["amenity"~"^(hospital|clinic|school)$"]({bbox});',
        "facilities.geojson",
    )
    manifest["datasets"]["osm_roads_major"] = import_osm_layer(
        "karachi_roads_major",
        'way["highway"~"^(motorway|trunk|primary|secondary|tertiary)$"]({bbox});',
        "roads_major.geojson",
    )

    print("3/4 Importing Copernicus GLO-30 DEM tiles...")
    manifest["datasets"]["dem"] = import_dem_tiles()

    print("4/4 Importing ESA WorldCover 2021 tile...")
    manifest["datasets"]["landcover"] = import_worldcover()

    manifest_path = DATA_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print(f"Done! Manifest written to {manifest_path}")


if __name__ == "__main__":
    main()
