from functools import lru_cache
from pathlib import Path
from typing import Optional

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_ENV: str = "development"
    API_HOST: str = "127.0.0.1"
    API_PORT: int = 8000
    FRONTEND_ORIGIN: str = "http://localhost:3000"
    DATA_DIR: str = "./data"
    KARACHI_BBOX: str = "66.85,24.75,67.35,25.15"
    TIMEZONE: str = "Asia/Karachi"

    OPEN_METEO_FORECAST_URL: str = "https://api.open-meteo.com/v1/forecast"
    OPEN_METEO_ARCHIVE_URL: str = "https://archive-api.open-meteo.com/v1/archive"
    OVERPASS_API_URL: str = "https://overpass-api.de/api/interpreter"

    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: Optional[str] = None

    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: Optional[str] = None

    # Earth Engine (optional satellite/raster workflow)
    GOOGLE_CLOUD_PROJECT: Optional[str] = None
    GOOGLE_APPLICATION_CREDENTIALS: Optional[str] = None
    EARTH_ENGINE_SERVICE_ACCOUNT: Optional[str] = None

    # Copernicus Data Space Ecosystem (optional Sentinel-1/2 OAuth client)
    CDSE_CLIENT_ID: Optional[str] = None
    CDSE_CLIENT_SECRET: Optional[str] = None
    CDSE_TOKEN_URL: str = "https://identity.dataspace.copernicus.eu/auth/realms/CDSE/protocol/openid-connect/token"
    CDSE_SH_BASE_URL: str = "https://sh.dataspace.copernicus.eu"

    DATABASE_URL: Optional[str] = None
    REDIS_URL: Optional[str] = None

    # Firebase Admin SDK (Cloud Firestore + Auth + Storage)
    FIREBASE_PROJECT_ID: Optional[str] = None
    FIREBASE_CREDENTIALS_PATH: Optional[str] = None
    FIREBASE_STORAGE_BUCKET: Optional[str] = None
    FIRESTORE_DATABASE_ID: str = "(default)"

    # Optional server-to-server secret (not added to .env.example until approved)
    API_SECRET: Optional[str] = None

    @property
    def data_path(self) -> Path:
        p = Path(self.DATA_DIR)
        if not p.is_absolute():
            return (BACKEND_DIR / p).resolve()
        return p

    @property
    def bbox(self) -> list[float]:
        return [float(x.strip()) for x in self.KARACHI_BBOX.split(",")]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
