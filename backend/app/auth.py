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
    """Resolve the authenticated user ID (strict 401 in production; dev fallback only when PRODUCTION_MODE=false)."""
    raw = _extract_token(authorization, token)
    if not raw:
        if settings.production_mode:
            raise HTTPException(status_code=401, detail="Authentication required.")
        return DEFAULT_DEV_USER_ID
    user_id = decode_access_token(raw)
    if not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired auth token.")
    return user_id


APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys"
APPLE_ISSUER = "https://appleid.apple.com"
_apple_jwk_client: jwt.PyJWKClient | None = None


def _get_apple_jwk_client() -> jwt.PyJWKClient:
    global _apple_jwk_client
    if _apple_jwk_client is None:
        _apple_jwk_client = jwt.PyJWKClient(
            APPLE_JWKS_URL,
            cache_jwk_set=True,
            lifespan=3600,
        )
    return _apple_jwk_client


def verify_apple_identity_token(identity_token: str) -> dict[str, str | None]:
    """Cryptographically verify a native iOS Sign in with Apple identityToken JWT."""
    try:
        signing_key = _get_apple_jwk_client().get_signing_key_from_jwt(identity_token)
        claims = jwt.decode(
            identity_token,
            signing_key.key,
            algorithms=["RS256"],
            audience=settings.apple_audiences,
            issuer=APPLE_ISSUER,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Apple sign-in token.",
        ) from exc

    sub = str(claims.get("sub") or "").strip()
    if not sub:
        raise HTTPException(status_code=401, detail="Apple sign-in token is missing user subject.")

    raw_email = claims.get("email")
    email = str(raw_email).strip().lower() if raw_email else None
    return {"sub": sub, "email": email}
