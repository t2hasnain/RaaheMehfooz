from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import verify_api_secret
from app.services.reports_store import get_reports_store
from app.services.routing_engine import get_routing_engine

router = APIRouter(prefix="/api/routes", tags=["routes"], dependencies=[Depends(verify_api_secret)])


class RouteCompareRequest(BaseModel):
    origin: list[float] = Field(..., min_length=2, max_length=2, description="[lat, lng]")
    destination: list[float] = Field(..., min_length=2, max_length=2, description="[lat, lng]")
    vehicle_type: Literal["motorbike", "car", "walk"] = "car"
    avoid_flood: bool = True
    avoid_crime_risk: bool = True
    avoid_potholes_construction: bool = True
    live_clusters: Optional[list[dict[str, Any]]] = None


@router.post("/compare")
def compare_routes(payload: RouteCompareRequest):
    engine = get_routing_engine()
    return engine.compare_routes(
        origin=(payload.origin[0], payload.origin[1]),
        destination=(payload.destination[0], payload.destination[1]),
        reports_store=get_reports_store(),
        avoid_flood=payload.avoid_flood,
        avoid_crime_risk=payload.avoid_crime_risk,
        avoid_potholes_construction=payload.avoid_potholes_construction,
        vehicle_type=payload.vehicle_type,
        live_clusters=payload.live_clusters,
    )
