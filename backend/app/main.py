from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.routers import assistant, flood, geocode, reports, routes, weather
from app.services.data_store import get_data_store

settings = get_settings()

app = FastAPI(
    title="RaaheMehfooz API",
    description="Karachi flood-intelligence, citizen reporting, and lower-exposure routing backend.",
    version="0.1.0",
)

origins = [o.strip() for o in settings.FRONTEND_ORIGIN.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(weather.router)
app.include_router(flood.router)
app.include_router(routes.router)
app.include_router(reports.router)
app.include_router(assistant.router)
app.include_router(geocode.router)


@app.get("/health", tags=["health"])
def health_check():
    store = get_data_store()
    return {
        "status": "ok",
        "service": "RaaheMehfooz API",
        "env": settings.APP_ENV,
        "timezone": settings.TIMEZONE,
        "api_secret_enforced": bool((settings.API_SECRET or "").strip()),
        "ai_providers": {
            "gemini_vision_configured": bool((settings.GEMINI_API_KEY or "").strip()),
            "groq_chat_configured": bool((settings.GROQ_API_KEY or "").strip()),
        },
        "datasets": store.summary(),
    }
