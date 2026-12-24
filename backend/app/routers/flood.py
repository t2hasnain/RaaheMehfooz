from fastapi import APIRouter, Depends

from app.core.security import verify_api_secret
from app.services.data_store import get_data_store
from app.services.reports_store import get_reports_store
from app.services.risk_engine import build_risk_map

router = APIRouter(prefix="/api/flood", tags=["flood"], dependencies=[Depends(verify_api_secret)])


@router.get("/risk-map")
def get_flood_risk_map():
    return build_risk_map(get_data_store(), get_reports_store())
