"""Free OpenStreetMap Nominatim reverse geocoding for canonical Karachi area names."""

from __future__ import annotations

import math
from typing import Any

import requests
from fastapi import APIRouter, Depends, Query

from app.core.security import verify_api_secret

router = APIRouter(prefix="/api/geocode", tags=["geocode"], dependencies=[Depends(verify_api_secret)])

# Official canonical Karachi areas fallback if Nominatim is rate-limited/offline
CANONICAL_KARACHI_AREAS: list[dict[str, Any]] = [
    {"name": "North Karachi / Surjani", "lat": 24.9800, "lng": 67.0600},
    {"name": "North Nazimabad", "lat": 24.9380, "lng": 67.0390},
    {"name": "Azizabad / Federal B Area", "lat": 24.9301, "lng": 67.0588},
    {"name": "Gulshan-e-Iqbal", "lat": 24.9182, "lng": 67.0971},
    {"name": "Gulistan-e-Johar", "lat": 24.9200, "lng": 67.1340},
    {"name": "Nursery / Shahrah-e-Faisal", "lat": 24.8615, "lng": 67.0731},
    {"name": "PECHS / Tariq Road", "lat": 24.8715, "lng": 67.0595},
    {"name": "Saddar / I.I. Chundrigar", "lat": 24.8535, "lng": 67.0151},
    {"name": "Clifton / Boat Basin", "lat": 24.8195, "lng": 67.0285},
    {"name": "DHA Karachi", "lat": 24.8050, "lng": 67.0550},
    {"name": "Korangi / Landhi", "lat": 24.8350, "lng": 67.1180},
    {"name": "Malir / Model Colony", "lat": 24.8890, "lng": 67.1850},
    {"name": "Nazimabad / Liaquatabad", "lat": 24.9080, "lng": 67.0330},
    {"name": "SITE / Orangi Town", "lat": 24.9250, "lng": 66.9950},
    {"name": "Lyari / Kharadar", "lat": 24.8650, "lng": 66.9960},
]


def _nearest_canonical(lat: float, lng: float) -> str:
    best = min(
        CANONICAL_KARACHI_AREAS,
        key=lambda a: math.hypot(a["lat"] - lat, a["lng"] - lng),
    )
    return str(best["name"])


@router.get("/reverse")
def reverse_geocode(
    lat: float = Query(..., ge=24.4, le=25.6),
    lng: float = Query(..., ge=66.4, le=67.9),
):
    """Resolve GPS lat/lng to a canonical, standardized Karachi area name (free Nominatim + fallback)."""
    try:
        resp = requests.get(
            "https://nominatim.openstreetmap.org/reverse",
            params={"format": "jsonv2", "lat": lat, "lon": lng, "zoom": 14, "addressdetails": 1},
            headers={"User-Agent": "RaaheMehfooz/0.2 (Karachi civic flood app)"},
            timeout=5,
        )
        if resp.status_code == 200:
            data = resp.json()
            addr = data.get("address") or {}
            # Use the same stable area labels as the manual picker. OSM names vary by block.
            canonical = _nearest_canonical(lat, lng)
            road = addr.get("road")
            return {
                "area": str(canonical).strip(),
                "road": road,
                "display_name": data.get("display_name"),
                "lat": lat,
                "lng": lng,
                "source": "osm_nominatim",
            }
    except Exception:
        pass

    return {
        "area": _nearest_canonical(lat, lng),
        "road": None,
        "display_name": None,
        "lat": lat,
        "lng": lng,
        "source": "karachi_canonical_fallback",
    }
