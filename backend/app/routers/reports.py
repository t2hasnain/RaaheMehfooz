from typing import Any, Literal, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field

from app.core.security import verify_api_secret
from app.services.gemini_service import analyze_report_photo
from app.services.reports_store import get_reports_store

router = APIRouter(prefix="/api", tags=["reports"], dependencies=[Depends(verify_api_secret)])


ReportCategory = Literal[
    "standing_water",
    "pothole_khadda",
    "road_construction",
    "blocked_drain",
    "flood_risk",
    "street_safety",
    "water_point_fault",
]


class CreateReportRequest(BaseModel):
    category: ReportCategory
    primary_category: Optional[ReportCategory] = None
    categories: list[ReportCategory] = Field(default_factory=list)
    title: str = Field(..., min_length=3, max_length=160)
    area: str = Field(default="Karachi", max_length=100)
    lat: float = Field(..., ge=24.5, le=25.5)
    lng: float = Field(..., ge=66.5, le=67.8)
    description: str = Field(default="", max_length=1000)
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    passability: Literal["all_vehicles", "cars_only_bikes_risk", "slow_single_lane", "impassable_estimate"] = "slow_single_lane"
    photo_url: Optional[str] = None
    report_method: Literal["gps_photo", "map_pin"] = "map_pin"
    reporter_uid: Optional[str] = None
    reporter_name: Optional[str] = None
    reporter_avatar_url: Optional[str] = None
    ai_analysis: Optional[dict[str, Any]] = None


class UpdateReportRequest(BaseModel):
    verification_status: Optional[Literal["unverified", "verified", "dismissed"]] = None
    status: Optional[Literal["open", "assigned", "in_progress", "resolved"]] = None
    assigned_to: Optional[str] = Field(default=None, max_length=100)
    actor_uid: Optional[str] = None
    actor_role: Literal["citizen", "responder", "manager", "admin"] = "citizen"


class VoteRequest(BaseModel):
    voter_uid: str = Field(..., min_length=2, max_length=128)


class FeedbackRequest(BaseModel):
    author_uid: str = Field(..., min_length=2, max_length=128)
    author_name: str = Field(..., min_length=1, max_length=80)
    comment: str = Field(..., min_length=2, max_length=280)
    status_hint: Literal["still_here", "worse", "clearing"] = "still_here"


@router.post("/analyze-photo")
@router.post("/vision/autofill")
async def analyze_photo(
    file: UploadFile = File(...),
    language: str = Form(default="en"),
):
    if file.content_type not in {"image/jpeg", "image/png", "image/webp"}:
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Use a JPEG, PNG, or WebP photo.")
    data = await file.read(2 * 1024 * 1024 + 1)
    if not data:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(data) > 2 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Analysis photo must be 2 MB or smaller.")
    from starlette.concurrency import run_in_threadpool
    return await run_in_threadpool(analyze_report_photo, file.filename or "upload.jpg", file.content_type, data, language=language)


@router.get("/reports")
def list_reports(
    category: Optional[str] = Query(default=None),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    area: Optional[str] = Query(default=None),
):
    store = get_reports_store()
    return {"reports": store.list_reports(category=category, status=status_filter, area=area)}


@router.get("/reports/clusters")
def list_report_clusters(
    radius_m: float = Query(default=180.0, ge=30.0, le=1000.0),
    include_resolved: bool = Query(default=False),
):
    store = get_reports_store()
    return {"clusters": store.build_clusters(radius_m=radius_m, include_resolved=include_resolved)}


@router.post("/reports", status_code=status.HTTP_201_CREATED)
def create_report(payload: CreateReportRequest):
    store = get_reports_store()
    return store.create_report(payload.model_dump())


@router.patch("/reports/{report_id}")
def update_report(report_id: str, payload: UpdateReportRequest):
    store = get_reports_store()
    updated, err = store.update_report(
        report_id,
        payload.model_dump(exclude_unset=True),
        actor_uid=payload.actor_uid,
        actor_role=payload.actor_role,
    )
    if err == "not_found":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    if err:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=err)
    return updated


@router.post("/reports/{report_id}/vote")
def toggle_vote(report_id: str, payload: VoteRequest):
    store = get_reports_store()
    updated = store.toggle_helpful_vote(report_id, payload.voter_uid)
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    return updated


@router.post("/reports/{report_id}/feedback", status_code=status.HTTP_201_CREATED)
def post_feedback(report_id: str, payload: FeedbackRequest):
    store = get_reports_store()
    updated = store.add_feedback(
        report_id,
        author_uid=payload.author_uid,
        author_name=payload.author_name,
        comment=payload.comment,
        status_hint=payload.status_hint,
    )
    if not updated:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Report not found.")
    return updated


@router.get("/analytics")
def get_analytics():
    return get_reports_store().analytics()
