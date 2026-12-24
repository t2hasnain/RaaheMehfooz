from fastapi import APIRouter, Depends

from app.core.security import verify_api_secret
from app.services.data_store import get_data_store
from app.services.risk_engine import summarize_weather

router = APIRouter(prefix="/api/weather", tags=["weather"], dependencies=[Depends(verify_api_secret)])


@router.get("/forecast")
def get_weather_forecast():
    return summarize_weather(get_data_store())
