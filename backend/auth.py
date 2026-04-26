"""
JWT authentication for the browser extension API.
Flow: extension sends GitHub token → backend verifies via GitHub API → issues short-lived JWT.
"""
import os
import time
import secrets
import logging
import httpx
from typing import Optional
from jose import JWTError, jwt
from fastapi import HTTPException, Security
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

JWT_SECRET = os.getenv("JWT_SECRET", "").strip()
if not JWT_SECRET:
    # Use a stable local-dev fallback so tokens don't break after every backend restart.
    JWT_SECRET = "pairvoice-dev-jwt-secret-change-me"
    logging.warning("JWT_SECRET is not set; using insecure development fallback. Set JWT_SECRET in backend/.env.")
JWT_ALGORITHM = "HS256"
JWT_EXPIRY_SECONDS = 3600  # 1 hour
JWT_REFRESH_EXPIRY_SECONDS = 86400 * 7  # 7 days

security = HTTPBearer()


def create_access_token(user_id: str, github_login: str) -> str:
    payload = {
        "sub": user_id,
        "login": github_login,
        "iat": int(time.time()),
        "exp": int(time.time()) + JWT_EXPIRY_SECONDS,
        "type": "access",
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    payload = {
        "sub": user_id,
        "iat": int(time.time()),
        "exp": int(time.time()) + JWT_REFRESH_EXPIRY_SECONDS,
        "type": "refresh",
    }
    return jwt.encode(payload, JWT_SECRET, algorithm=JWT_ALGORITHM)


def decode_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, JWT_SECRET, algorithms=[JWT_ALGORITHM])
        if payload.get("exp", 0) < time.time():
            raise HTTPException(status_code=401, detail="Token expired")
        return payload
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token")


def verify_github_token(github_token: str) -> dict:
    """Validate a GitHub personal access token and return the user profile."""
    try:
        r = httpx.get(
            "https://api.github.com/user",
            headers={
                "Authorization": f"Bearer {github_token}",
                "Accept": "application/vnd.github+json",
            },
            timeout=10,
        )
        if r.status_code == 401:
            raise HTTPException(status_code=401, detail="Invalid GitHub token")
        r.raise_for_status()
        return r.json()
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"GitHub API unreachable: {exc}")


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Security(security),
) -> dict:
    """FastAPI dependency — validates Bearer JWT and returns decoded payload."""
    return decode_token(credentials.credentials)


def get_optional_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Security(
        HTTPBearer(auto_error=False)
    ),
) -> Optional[dict]:
    """Same as get_current_user but does not raise if no token is present."""
    if credentials is None:
        return None
    try:
        return decode_token(credentials.credentials)
    except HTTPException:
        return None
