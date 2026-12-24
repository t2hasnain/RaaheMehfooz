import hmac
from typing import Optional

from fastapi import Header, HTTPException, status

from app.core.config import get_settings


def verify_api_secret(x_api_secret: Optional[str] = Header(default=None, alias="X-API-Secret")) -> None:
    """Validate X-API-Secret when API_SECRET is configured in the environment.

    If API_SECRET is unset in development, requests are allowed so local
    testing works before the secret is configured.
    """
    settings = get_settings()
    expected = (settings.API_SECRET or "").strip()
    if not expected:
        return
    if not x_api_secret or not hmac.compare_digest(x_api_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-API-Secret header.",
        )
