from typing import Any, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import verify_api_secret
from app.services.data_store import get_data_store
from app.services.groq_service import (
    chat_with_groq_and_memory,
    clear_session_history,
    extract_origin_destination,
    get_session_history,
)
from app.services.reports_store import get_reports_store
from app.services.risk_engine import build_risk_map
from app.services.routing_engine import get_routing_engine

router = APIRouter(prefix="/api/assistant", tags=["assistant"], dependencies=[Depends(verify_api_secret)])


class AssistantChatRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1000)
    session_id: str = Field(default="default-session", min_length=2, max_length=120)
    viewport_bbox: Optional[list[float]] = None
    active_route: Optional[dict[str, Any]] = None
    long_term_memory: Optional[list[dict[str, Any]]] = None
    nearby_clusters: Optional[list[dict[str, Any]]] = None


@router.post("/chat")
def assistant_chat(payload: AssistantChatRequest):
    reports_store = get_reports_store()
    risk_map = build_risk_map(get_data_store(), reports_store)
    clusters = payload.nearby_clusters if payload.nearby_clusters is not None else reports_store.build_clusters()

    # Parse directional origin -> destination (handles "for Y from X", "from X to Y", "X se Y")
    computed_route = None
    od = extract_origin_destination(payload.question)
    if od is not None:
        (src_label, src_lat, src_lng), (dst_label, dst_lat, dst_lng) = od
        try:
            engine = get_routing_engine()
            res = engine.compare_routes(
                origin=(src_lat, src_lng),
                destination=(dst_lat, dst_lng),
                reports_store=reports_store,
                live_clusters=clusters,
            )
            computed_route = {
                "origin_label": src_label,
                "destination_label": dst_label,
                "status": res.get("status"),
                "fastest_route": {
                    "distance_km": (res.get("fastest_route") or {}).get("distance_km"),
                    "eta_min": (res.get("fastest_route") or {}).get("eta_min"),
                    "road_names": (res.get("fastest_route") or {}).get("road_names", []),
                    "flags": ((res.get("fastest_route") or {}).get("exposure") or {}).get("flags", []),
                },
                "safer_alternative": {
                    "distance_km": (res.get("safer_alternative") or {}).get("distance_km"),
                    "eta_min": (res.get("safer_alternative") or {}).get("eta_min"),
                    "road_names": (res.get("safer_alternative") or {}).get("road_names", []),
                    "flags": ((res.get("safer_alternative") or {}).get("exposure") or {}).get("flags", []),
                },
                "reasons": res.get("reasons", []),
            }
        except Exception:
            computed_route = None

    return chat_with_groq_and_memory(
        question=payload.question,
        session_id=payload.session_id,
        zones=risk_map["zones"],
        clusters=clusters,
        disclaimer=risk_map["disclaimer"],
        viewport_bbox=payload.viewport_bbox,
        active_route=payload.active_route,
        long_term_memory=payload.long_term_memory,
        computed_route_for_query=computed_route,
    )


@router.get("/session/{session_id}")
def get_session(session_id: str):
    return {"session_id": session_id, "history": get_session_history(session_id)}


@router.delete("/session/{session_id}")
def delete_session(session_id: str):
    clear_session_history(session_id)
    return {"session_id": session_id, "cleared": True}
