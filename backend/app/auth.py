from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Header, HTTPException, Query

from app.config import settings

DEFAULT_DEV_USER_ID = "dev-local-user"


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=settings.jwt_expire_days)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def decode_access_token(token: str) -> str | None:
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
        sub = payload.get("sub")
        return str(sub) if sub else None
    except jwt.PyJWTError:
        return None


def _extract_token(authorization: str | None, query_token: str | None) -> str | None:
    if authorization and authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip()
    if query_token and query_token.strip():
        return query_token.strip()
    return None


def get_optional_user_id(
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> str | None:
    raw = _extract_token(authorization, token)
    if not raw:
        return None
    user_id = decode_access_token(raw)
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired auth token.")
    return user_id


def get_current_user_id(
    authorization: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> str:
    """Resolve the authenticated user ID, falling back to DEFAULT_DEV_USER_ID for /test-voice."""
    raw = _extract_token(authorization, token)
    if not raw:
        return DEFAULT_DEV_USER_ID
    user_id = decode_access_token(raw)
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired auth token.")
    return user_id
