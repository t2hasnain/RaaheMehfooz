"""Weather summary, post-rain flood susceptibility, and street-safety risk engine."""

from __future__ import annotations

import math
from typing import Any

from app.services.data_store import DataStore
from app.services.reports_store import ReportsStore

# Seeded Karachi corridors illustrating street-safety risk zones.
# Clearly labeled as modeled/demo baseline until populated by verified reports.
SAFETY_ZONES: list[dict[str, Any]] = [
    {
        "id": "sz-gulshan-underpass",
        "area": "Gulshan-e-Iqbal",
        "corridor_name": "Gulshan Chowrangi / Underpass Approach",
        "lat": 24.9182,
        "lng": 67.0971,
        "radius_m": 600,
        "risk_score": 68,
        "risk_level": "high",
        "reason": "Demo baseline: evening low-visibility corridor with reported snatching risk.",
        "source": "demo_safety_baseline",
    },
    {
        "id": "sz-nursery-service",
        "area": "Shahrah-e-Faisal",
        "corridor_name": "Nursery Flyover Service Lane",
        "lat": 24.8615,
        "lng": 67.0731,
        "radius_m": 550,
        "risk_score": 55,
        "risk_level": "moderate",
        "reason": "Demo baseline: congestion and slow traffic during ponding raise roadside risk.",
        "source": "demo_safety_baseline",
    },
    {
        "id": "sz-lyari-bridge",
        "area": "Saddar / Lyari Expressway",
        "corridor_name": "Teen Hatti / Liaquatabad Approach",
        "lat": 24.8992,
        "lng": 67.0485,
        "radius_m": 650,
        "risk_score": 62,
        "risk_level": "high",
        "reason": "Demo baseline: poorly lit stretches reported near bridge approaches after dark.",
        "source": "demo_safety_baseline",
    },
]

# Representative Karachi focus corridors for fast map overlays & route scoring.
RISK_CORRIDORS: list[dict[str, Any]] = [
    {"id": "cor-nursery", "name": "Nursery Flyover / Shahrah-e-Faisal", "lat": 24.8615, "lng": 67.0731, "depression_factor": 0.78, "urban_factor": 0.92, "drainage_vuln": 0.75},
    {"id": "cor-gulshan", "name": "Gulshan-e-Iqbal / University Rd", "lat": 24.9182, "lng": 67.0971, "depression_factor": 0.70, "urban_factor": 0.88, "drainage_vuln": 0.72},
    {"id": "cor-azizabad", "name": "Azizabad / Federal B Area", "lat": 24.9301, "lng": 67.0588, "depression_factor": 0.65, "urban_factor": 0.90, "drainage_vuln": 0.68},
    {"id": "cor-saddar", "name": "Saddar / I.I. Chundrigar Rd", "lat": 24.8535, "lng": 67.0151, "depression_factor": 0.82, "urban_factor": 0.96, "drainage_vuln": 0.80},
    {"id": "cor-clifton", "name": "Clifton Block 5 / Boat Basin", "lat": 24.8195, "lng": 67.0285, "depression_factor": 0.58, "urban_factor": 0.80, "drainage_vuln": 0.52},
    {"id": "cor-korangi", "name": "Korangi Crossing Causeway", "lat": 24.8350, "lng": 67.1180, "depression_factor": 0.88, "urban_factor": 0.76, "drainage_vuln": 0.85},
    {"id": "cor-north-naz", "name": "North Nazimabad / Five Star", "lat": 24.9380, "lng": 67.0390, "depression_factor": 0.62, "urban_factor": 0.86, "drainage_vuln": 0.60},
    {"id": "cor-malir", "name": "Malir Halt / Shahrah-e-Faisal East", "lat": 24.8890, "lng": 67.1850, "depression_factor": 0.55, "urban_factor": 0.78, "drainage_vuln": 0.58},
]


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def summarize_weather(store: DataStore) -> dict[str, Any]:
    raw = store.weather_forecast()
    grid = raw.get("grid", [])
    metadata = raw.get("metadata", {})

    if not grid:
        return {
            "metadata": metadata,
            "summary": {
                "grid_points": 0,
                "rolling_rain_mm": {"1h": 0.0, "3h": 0.0, "6h": 0.0, "12h": 0.0, "24h": 0.0},
                "max_hourly_rain_mm": 0.0,
                "avg_soil_moisture_0_1cm": None,
            },
            "points": [],
            "quality_note": "Weather dataset missing; re-run backend/scripts/import_datasets.py.",
        }

    # Aggregate mean precipitation across grid points for each hour
    hourly_len = min(len(pt.get("hourly", {}).get("precipitation", [])) for pt in grid)
    mean_precip = []
    for i in range(hourly_len):
        vals = [pt["hourly"]["precipitation"][i] or 0.0 for pt in grid]
        mean_precip.append(sum(vals) / len(vals))

    def window_sum(hours: int) -> float:
        return round(sum(mean_precip[:hours]), 2) if mean_precip else 0.0

    soil_vals = []
    points = []
    for pt in grid:
        hourly = pt.get("hourly", {})
        sm_list = [v for v in hourly.get("soil_moisture_0_to_1cm", [])[:6] if v is not None]
        if sm_list:
            soil_vals.extend(sm_list)
        p_list = hourly.get("precipitation", [])
        points.append(
            {
                "latitude": pt.get("latitude"),
                "longitude": pt.get("longitude"),
                "rain_next_24h_mm": round(sum((v or 0.0) for v in p_list[:24]), 2),
                "rain_next_6h_mm": round(sum((v or 0.0) for v in p_list[:6]), 2),
            }
        )

    return {
        "metadata": metadata,
        "summary": {
            "grid_points": len(grid),
            "rolling_rain_mm": {
                "1h": window_sum(1),
                "3h": window_sum(3),
                "6h": window_sum(6),
                "12h": window_sum(12),
                "24h": window_sum(24),
            },
            "max_hourly_rain_mm": round(max(mean_precip), 2) if mean_precip else 0.0,
            "avg_soil_moisture_0_1cm": round(sum(soil_vals) / len(soil_vals), 3) if soil_vals else None,
        },
        "points": points,
        "quality_note": "Open-Meteo numerical weather forecast (coarse 4x4 grid, not street-level sensors).",
    }


def _nearest_rain_24h(lat: float, lng: float, points: list[dict[str, Any]]) -> float:
    if not points:
        return 0.0
    best = min(
        points,
        key=lambda p: haversine_m(lat, lng, float(p["latitude"]), float(p["longitude"])),
    )
    return float(best.get("rain_next_24h_mm", 0.0))


def build_risk_map(store: DataStore, reports_store: ReportsStore) -> dict[str, Any]:
    weather = summarize_weather(store)
    weather_points = weather.get("points", [])
    soil_moisture = weather["summary"].get("avg_soil_moisture_0_1cm") or 0.2
    reports = reports_store.list_reports()

    verified_water = [
        r
        for r in reports
        if r.get("verification_status") == "verified"
        and r.get("status") != "resolved"
        and r.get("category") in ("standing_water", "blocked_drain", "flood_risk")
    ]
    verified_safety = [
        r
        for r in reports
        if r.get("verification_status") == "verified"
        and r.get("status") != "resolved"
        and r.get("category") == "street_safety"
    ]

    zones: list[dict[str, Any]] = []
    for cor in RISK_CORRIDORS:
        lat, lng = cor["lat"], cor["lng"]
        rain_24h = _nearest_rain_24h(lat, lng, weather_points)
        rain_norm = min(1.0, rain_24h / 30.0)
        soil_norm = min(1.0, float(soil_moisture) / 0.5)

        nearby_water = [r for r in verified_water if haversine_m(lat, lng, r["lat"], r["lng"]) <= 900]
        nearby_safety = [r for r in verified_safety if haversine_m(lat, lng, r["lat"], r["lng"]) <= 900]

        # Weighted relative susceptibility (0-100, NOT a flood probability %)
        raw_susceptibility = (
            0.25 * rain_norm
            + 0.20 * cor["depression_factor"]
            + 0.15 * cor["drainage_vuln"]
            + 0.15 * (1.0 if nearby_water else 0.25)
            + 0.10 * cor["urban_factor"]
            + 0.10 * soil_norm
            + 0.05 * cor["depression_factor"]
        )
        susceptibility_score = round(min(100.0, raw_susceptibility * 100.0), 1)

        matched_sz = [
            sz for sz in SAFETY_ZONES if haversine_m(lat, lng, sz["lat"], sz["lng"]) <= sz["radius_m"] + 300
        ]
        safety_score = max([sz["risk_score"] for sz in matched_sz], default=20)
        if nearby_safety:
            safety_score = min(100, safety_score + 15 * len(nearby_safety))

        reasons: list[str] = []
        if nearby_water:
            reasons.append(f"{len(nearby_water)} verified water/drainage report(s) currently active nearby.")
        if rain_24h > 0:
            reasons.append(f"Forecast rain next 24h: {rain_24h:.1f} mm (coarse Open-Meteo grid).")
        else:
            reasons.append("No significant rain forecast in next 24h; score reflects terrain & drainage sensitivity.")
        if matched_sz:
            reasons.append(matched_sz[0]["reason"])

        zones.append(
            {
                "id": cor["id"],
                "name": cor["name"],
                "lat": lat,
                "lng": lng,
                "already_water_reported": len(nearby_water) > 0,
                "active_water_reports": len(nearby_water),
                "post_rain_susceptibility": susceptibility_score,
                "susceptibility_label": (
                    "high" if susceptibility_score >= 65 else "moderate" if susceptibility_score >= 40 else "low"
                ),
                "street_safety_risk": safety_score,
                "street_safety_label": (
                    "high" if safety_score >= 60 else "moderate" if safety_score >= 35 else "low"
                ),
                "rain_next_24h_mm": rain_24h,
                "reasons": reasons,
            }
        )

    return {
        "disclaimer": (
            "Susceptibility and safety scores are relative 0-100 planning indicators, "
            "NOT flood probability percentages or safety guarantees."
        ),
        "provenance": {
            "weather": weather.get("metadata", {}),
            "osm": store.manifest().get("datasets", {}).get("osm_waterways", {}),
            "dem": {
                "source": "Copernicus GLO-30 DEM (30 m tiles imported)",
                "quality_flag": "cannot_resolve_curbs_or_individual_drains",
            },
            "landcover": store.manifest().get("datasets", {}).get("landcover", {}),
            "safety_zones": {
                "source": "demo_safety_baseline + verified citizen reports",
                "quality_flag": "modeled_and_reported_not_guaranteed",
            },
        },
        "zones": zones,
        "safety_zones": SAFETY_ZONES,
    }
