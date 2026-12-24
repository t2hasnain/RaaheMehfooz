"""Loads imported Karachi datasets from backend/data with provenance metadata."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.core.config import get_settings


class DataStore:
    def __init__(self, data_dir: Path) -> None:
        self.data_dir = data_dir
        self._manifest: dict[str, Any] | None = None
        self._weather: dict[str, Any] | None = None
        self._waterways: dict[str, Any] | None = None
        self._facilities: dict[str, Any] | None = None
        self._roads_major: dict[str, Any] | None = None

    def _read_json(self, rel_path: str) -> dict[str, Any]:
        target = self.data_dir / rel_path
        if not target.exists():
            return {}
        return json.loads(target.read_text(encoding="utf-8"))

    def manifest(self) -> dict[str, Any]:
        if self._manifest is None:
            self._manifest = self._read_json("manifest.json")
        return self._manifest

    def weather_forecast(self) -> dict[str, Any]:
        if self._weather is None:
            self._weather = self._read_json("weather/open_meteo_forecast.json")
        return self._weather

    def waterways(self) -> dict[str, Any]:
        if self._waterways is None:
            self._waterways = self._read_json("osm/waterways.geojson")
        return self._waterways

    def facilities(self) -> dict[str, Any]:
        if self._facilities is None:
            self._facilities = self._read_json("osm/facilities.geojson")
        return self._facilities

    def roads_major(self) -> dict[str, Any]:
        if self._roads_major is None:
            self._roads_major = self._read_json("osm/roads_major.geojson")
        return self._roads_major

    def summary(self) -> dict[str, Any]:
        m = self.manifest()
        datasets = m.get("datasets", {})
        return {
            "manifest_loaded": bool(m),
            "generated_at": m.get("generated_at"),
            "bbox": m.get("bbox"),
            "timezone": m.get("timezone"),
            "weather_grid_points": datasets.get("weather_forecast", {}).get("coverage", {}).get("grid_points", 0),
            "osm_waterways_count": datasets.get("osm_waterways", {}).get("feature_count", 0),
            "osm_facilities_count": datasets.get("osm_facilities", {}).get("feature_count", 0),
            "osm_roads_major_count": datasets.get("osm_roads_major", {}).get("feature_count", 0),
            "dem_tiles_count": len(datasets.get("dem", [])) if isinstance(datasets.get("dem"), list) else 0,
            "landcover_loaded": bool(datasets.get("landcover")),
        }


@lru_cache(maxsize=1)
def get_data_store() -> DataStore:
    settings = get_settings()
    return DataStore(settings.data_path)
