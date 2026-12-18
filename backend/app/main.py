import asyncio
from contextlib import asynccontextmanager
import hashlib
import hmac
import json
import logging
from datetime import datetime, timedelta, timezone
from html import escape
from pathlib import Path
from urllib.parse import urlencode, urlparse

import httpx
import jwt
import pymupdf
from fastapi import BackgroundTasks, Depends, FastAPI, File, Header, HTTPException, Query, Request, UploadFile, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse, Response, StreamingResponse

logger = logging.getLogger("veko")

from app.admin_api import _create_admin_token, router as admin_router
from app.auth import (
    DEFAULT_DEV_USER_ID,
    create_access_token,
    decode_access_token,
    get_current_user_id,
    get_optional_user_id,
    hash_password,
    verify_apple_identity_token,
    verify_password,
)
from app.config import settings
from app.db import CrashReportRow, SessionLocal
from app.models import (
    AppleAuthRequest,
    AuthResponse,
    CrashReportIn,
    DeckProgress,
    DeckSummary,
    DeckUpdateRequest,
    LoginRequest,
    OnboardingUpdateRequest,
    PaywallEventIn,
    PublicAppConfig,
    RegisterRequest,
    SectionSessionReport,
    SectionSessionSummarizeRequest,
    SessionMode,
    StudentProfile,
    StudyDeck,
    TutorVibe,
    UserEntitlement,
    UserOut,
)
from app.personas import PERSONAS, VOICE_OPTIONS
from app.rate_limit import rate_limiter
from app.services.billing import billing_service
from app.services.gemini_live import run_voice_quiz_session
from app.services.push import push_service
from app.services.pdf_extractor import (
    build_study_deck_from_image,
    build_study_deck_from_images,
    build_study_deck_from_pdf,
    combine_images_to_pdf,
)
from app.services.session_coach import generate_section_coach_report, summarize_and_save_section_once
from app.store import deck_store, profile_store, section_session_store, user_store

STATIC_DIR = Path(__file__).resolve().parent / "static"

@asynccontextmanager
async def _lifespan(_app: FastAPI):
    settings.validate_production_security()
    if settings.production_mode and not settings.revenuecat_webhook_secret.strip():
        logger.warning("PRODUCTION_MODE=true but REVENUECAT_WEBHOOK_SECRET is empty!")
    yield


app = FastAPI(
    title="Veko AI Voice Study & Quiz API",
    version="0.2.0",
    lifespan=_lifespan,
    docs_url=None if settings.production_mode else "/docs",
    redoc_url=None if settings.production_mode else "/redoc",
    openapi_url=None if settings.production_mode else "/openapi.json",
)

_cors_origins = settings.cors_origins
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=bool(_cors_origins and _cors_origins != ["*"]),
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(admin_router)


@app.get("/", include_in_schema=False)
async def root():
    if settings.production_mode:
        return {"app": "Veko API", "status": "ok"}
    return RedirectResponse(url="/test-voice")


@app.get("/health")
async def health() -> dict:
    has_key = bool(
        settings.gemini_api_key and not settings.gemini_api_key.startswith("your_")
    )
    db_backend = "postgres" if settings.effective_database_url.startswith("postgresql") else "sqlite"
    payload: dict[str, object] = {
        "status": "ok",
        "api_key_configured": has_key,
        "database": db_backend,
        "r2_configured": settings.r2_configured,
        "google_oauth_configured": settings.google_oauth_configured,
    }
    if not settings.production_mode:
        payload["extraction_model"] = settings.extraction_model
        payload["live_model"] = settings.live_model
        payload["saved_decks"] = deck_store.count_all()
    return payload


# ---------------------------------------------------------------------------
# Auth & Onboarding
# ---------------------------------------------------------------------------


@app.post("/api/auth/guest", response_model=AuthResponse)
async def create_guest_session(request: Request) -> AuthResponse:
    rate_limiter.check(request, "auth_guest", limit=10, window_seconds=3600)
    user = user_store.create_guest()
    token = create_access_token(user.id)
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/register", response_model=AuthResponse)
async def register_account(
    request: Request,
    payload: RegisterRequest,
    current_user_id: str | None = Depends(get_optional_user_id),
) -> AuthResponse:
    rate_limiter.check(request, "auth_register", limit=10, window_seconds=600)
    try:
        user = user_store.register(
            email=payload.email,
            password_hash=hash_password(payload.password),
            name=payload.name,
            upgrade_user_id=current_user_id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    token = create_access_token(user.id)
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/login", response_model=AuthResponse)
async def login_account(request: Request, payload: LoginRequest) -> AuthResponse:
    rate_limiter.check(request, "auth_login", limit=15, window_seconds=60)
    row = user_store.get_by_email(payload.email)
    if not row or not row.password_hash or not verify_password(payload.password, row.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    user = user_store.get(row.id)
    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    token = create_access_token(user.id)
    return AuthResponse(token=token, user=user)


@app.post("/api/auth/apple", response_model=AuthResponse)
async def apple_sign_in(request: Request, payload: AppleAuthRequest) -> AuthResponse:
    rate_limiter.check(request, "auth_apple", limit=20, window_seconds=60)
    claims = await asyncio.to_thread(verify_apple_identity_token, payload.identity_token)
    apple_sub = claims["sub"]
    assert apple_sub is not None
    user = user_store.upsert_apple_user(
        apple_sub=apple_sub,
        email=claims.get("email"),
        name=payload.full_name,
    )
    token = create_access_token(user.id)
    return AuthResponse(token=token, user=user)


def _is_allowed_admin_redirect(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    if not parsed.path.endswith("/api/auth/callback"):
        return False
    host = parsed.hostname.lower()
    if not settings.production_mode and host in ("localhost", "127.0.0.1"):
        return True
    allowed_hosts = {"veko-admin.vercel.app"}
    if settings.admin_portal_url.strip():
        configured_host = (urlparse(settings.admin_portal_url.strip()).hostname or "").lower()
        if configured_host:
            allowed_hosts.add(configured_host)
    if parsed.scheme == "https" and host in allowed_hosts:
        return True
    return False


def _create_oauth_state(
    redirect_uri: str,
    direct_redirect: bool = False,
    admin_mode: bool = False,
) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "purpose": "google_oauth",
        "redirect": redirect_uri,
        "direct": direct_redirect,
        "admin": admin_mode,
        "exp": int((now + timedelta(minutes=10)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def _verify_oauth_state(state: str) -> tuple[str, bool, bool]:
    try:
        payload = jwt.decode(state, settings.jwt_secret, algorithms=["HS256"])
        if payload.get("purpose") != "google_oauth":
            raise ValueError("Invalid state purpose")
        redirect_uri = str(payload.get("redirect") or settings.mobile_auth_redirect_uri)
        direct = bool(payload.get("direct", False))
        admin_mode = bool(payload.get("admin", False))
        if admin_mode:
            if not _is_allowed_admin_redirect(redirect_uri):
                raise ValueError("Disallowed admin redirect URL")
            return redirect_uri, True, True
        allowed_prefixes = ("veko://",) if settings.production_mode else ("veko://", "exp://")
        if not redirect_uri.startswith(allowed_prefixes):
            return settings.mobile_auth_redirect_uri, direct, False
        return redirect_uri, direct, False
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid or expired Google sign-in session.") from exc


def _oauth_bounce_html(deep_link: str, title: str, subtitle: str) -> HTMLResponse:
    safe_link = escape(deep_link, quote=True)
    js_link = json.dumps(deep_link)
    html = f"""<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>{escape(title)} · Veko</title>
  <style>
    body {{
      margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
      background: #0B0D0E; color: #FFFFFF; padding: 24px; text-align: center;
    }}
    .card {{
      max-width: 360px; width: 100%; background: #1C1C1E; border: 1px solid rgba(255,255,255,0.1);
      border-radius: 24px; padding: 28px 22px;
    }}
    h1 {{ margin: 0 0 8px; font-size: 22px; font-weight: 700; letter-spacing: -0.4px; }}
    p {{ margin: 0 0 22px; font-size: 14px; color: #A1A1AA; line-height: 1.45; }}
    a.btn {{
      display: inline-block; width: 100%; box-sizing: border-box; padding: 14px 18px;
      border-radius: 14px; background: #0FA974; color: #FFFFFF; font-weight: 600;
      font-size: 15px; text-decoration: none;
    }}
  </style>
</head>
<body>
  <div class="card">
    <h1>{escape(title)}</h1>
    <p>{escape(subtitle)}</p>
    <a class="btn" href="{safe_link}">Return to Veko</a>
  </div>
  <script>
    window.location.replace({js_link});
  </script>
</body>
</html>"""
    return HTMLResponse(content=html)


@app.get("/api/auth/google/start")
async def google_oauth_start(
    redirect_to: str | None = Query(default=None),
    inapp: bool = Query(default=False),
) -> RedirectResponse:
    if not settings.google_oauth_configured:
        raise HTTPException(
            status_code=503,
            detail="Google sign-in is not configured on the server yet.",
        )
    target_redirect = (redirect_to or settings.mobile_auth_redirect_uri).strip()
    state = _create_oauth_state(target_redirect, direct_redirect=inapp)
    callback_url = f"{settings.backend_public_url.rstrip('/')}/api/auth/google/callback"
    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": callback_url,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "online",
            "prompt": "select_account",
            "state": state,
        }
    )
    return RedirectResponse(url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}")


@app.get("/api/admin/auth/google/start")
async def admin_google_oauth_start(
    redirect_to: str = Query(...),
) -> RedirectResponse:
    if not settings.google_oauth_configured:
        raise HTTPException(
            status_code=503,
            detail="Google sign-in is not configured on the server yet.",
        )
    target = redirect_to.strip()
    if not _is_allowed_admin_redirect(target):
        raise HTTPException(status_code=400, detail="Disallowed admin callback URL.")
    state = _create_oauth_state(target, direct_redirect=True, admin_mode=True)
    callback_url = f"{settings.backend_public_url.rstrip('/')}/api/auth/google/callback"
    params = urlencode(
        {
            "client_id": settings.google_client_id,
            "redirect_uri": callback_url,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "online",
            "prompt": "select_account",
            "state": state,
        }
    )
    return RedirectResponse(url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}")


@app.get("/api/auth/google/callback")
async def google_oauth_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
) -> Response:
    target_redirect = settings.mobile_auth_redirect_uri
    direct_redirect = False
    admin_mode = False
    if state:
        try:
            target_redirect, direct_redirect, admin_mode = _verify_oauth_state(state)
        except HTTPException:
            err_link = f"{target_redirect}?error=session_expired"
            if direct_redirect:
                return RedirectResponse(url=err_link, status_code=302)
            return _oauth_bounce_html(
                err_link,
                "Session expired",
                "Please go back to Veko and try Google sign-in again.",
            )

    def _finish(deep_link: str, title: str, subtitle: str) -> Response:
        if direct_redirect:
            return RedirectResponse(url=deep_link, status_code=302)
        return _oauth_bounce_html(deep_link, title, subtitle)

    if error or not code:
        return _finish(
            f"{target_redirect}?error={urlencode({'e': error or 'cancelled'})[2:]}",
            "Sign-in cancelled",
            "Tap below to return to Veko.",
        )

    if not settings.google_oauth_configured:
        raise HTTPException(status_code=503, detail="Google OAuth is not configured.")

    callback_url = f"{settings.backend_public_url.rstrip('/')}/api/auth/google/callback"
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            token_res = await client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "code": code,
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret,
                    "redirect_uri": callback_url,
                    "grant_type": "authorization_code",
                },
            )
            if token_res.status_code != 200:
                logger.warning("Google token exchange failed: %s", token_res.text)
                return _finish(
                    f"{target_redirect}?error=token_exchange_failed",
                    "Couldn't finish sign-in",
                    "Google rejected the sign-in token. Tap below to try again.",
                )
            access_token = token_res.json().get("access_token")
            if not access_token:
                return _finish(
                    f"{target_redirect}?error=missing_access_token",
                    "Couldn't finish sign-in",
                    "Missing Google access token. Tap below to try again.",
                )

            userinfo_res = await client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if userinfo_res.status_code != 200:
                return _finish(
                    f"{target_redirect}?error=userinfo_failed",
                    "Couldn't load profile",
                    "Google didn't return your email. Tap below to try again.",
                )
            info = userinfo_res.json()
            email = (info.get("email") or "").strip().lower()
            email_verified = info.get("email_verified", True) is not False
            name = (info.get("name") or info.get("given_name") or "").strip()
            if not email:
                return _finish(
                    f"{target_redirect}?error=no_email",
                    "No email found",
                    "Your Google account didn't share an email address.",
                )
    except Exception as exc:
        logger.exception("Google OAuth callback error: %s", exc)
        return _finish(
            f"{target_redirect}?error=network_error",
            "Connection hiccup",
            "Couldn't reach Google right now. Tap below to try again.",
        )

    if admin_mode:
        if not email_verified or email not in settings.admin_email_allowlist:
            logger.warning("Blocked unauthorized admin Google sign-in attempt: %s", email)
            return RedirectResponse(
                url=f"{target_redirect}?error=unauthorized_email",
                status_code=302,
            )
        admin_jwt = _create_admin_token(email)
        sep = "&" if "?" in target_redirect else "?"
        return RedirectResponse(
            url=f"{target_redirect}{sep}{urlencode({'token': admin_jwt})}",
            status_code=302,
        )

    if not email_verified:
        return _finish(
            f"{target_redirect}?error=unverified_email",
            "Verify your email",
            "Your Google account email must be verified before signing in.",
        )

    user = user_store.upsert_oauth_user(email=email, name=name)
    veko_token = create_access_token(user.id)
    sep = "&" if "?" in target_redirect else "?"
    deep_link = f"{target_redirect}{sep}{urlencode({'token': veko_token})}"
    return _finish(
        deep_link,
        "You're signed in",
        "Taking you back to Veko now...",
    )


@app.get("/api/me", response_model=UserOut)
async def get_me(user_id: str = Depends(get_current_user_id)) -> UserOut:
    return user_store.ensure_user(user_id)


@app.patch("/api/me/onboarding", response_model=UserOut)
async def update_onboarding(
    payload: OnboardingUpdateRequest,
    user_id: str = Depends(get_current_user_id),
) -> UserOut:
    updates = payload.model_dump(exclude_unset=True)
    if "onboarding_completed" not in updates:
        updates["onboarding_completed"] = True
    return user_store.update_fields(user_id, **updates)


@app.delete("/api/me")
async def delete_my_account(
    user_id: str | None = Depends(get_optional_user_id),
) -> dict:
    if not user_id:
        raise HTTPException(status_code=401, detail="Authentication required.")
    billing_service.preempt_voice_slot(user_id)
    deleted = user_store.delete_user(user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Account not found.")
    return {"deleted": user_id}


# ---------------------------------------------------------------------------
# Personas, Options & Profile
# ---------------------------------------------------------------------------


@app.get("/api/personas")
async def list_personas() -> list[dict]:
    return [
        {
            "vibe": p.vibe.value,
            "label": p.label,
            "tagline": p.tagline,
            "voice": p.voice_name,
        }
        for p in PERSONAS.values()
    ]


@app.get("/api/options")
async def session_options() -> dict:
    return {
        "live_models": settings.live_models,
        "default_live_model": settings.live_model,
        "voices": VOICE_OPTIONS,
        "modes": [m.value for m in SessionMode],
    }


@app.get("/api/profile", response_model=StudentProfile)
async def get_profile(user_id: str = Depends(get_current_user_id)) -> StudentProfile:
    return profile_store.get(user_id)


@app.delete("/api/profile", response_model=StudentProfile)
async def reset_profile(user_id: str = Depends(get_current_user_id)) -> StudentProfile:
    return profile_store.reset(user_id)


# ---------------------------------------------------------------------------
# Public Config, Entitlements, Paywall Funnel Analytics & RevenueCat Webhook
# ---------------------------------------------------------------------------


@app.get("/api/config/public", response_model=PublicAppConfig)
@app.get("/config/public", response_model=PublicAppConfig)
async def get_public_config() -> PublicAppConfig:
    return billing_service.get_public_config()


@app.get("/api/me/entitlement", response_model=UserEntitlement)
async def get_my_entitlement(user_id: str = Depends(get_current_user_id)) -> UserEntitlement:
    return billing_service.get_entitlement(user_id)


@app.post("/api/me/entitlement/sync", response_model=UserEntitlement)
async def sync_my_entitlement(user_id: str = Depends(get_current_user_id)) -> UserEntitlement:
    return await billing_service.sync_from_revenuecat_api(user_id)


@app.post("/api/analytics/paywall")
async def track_paywall_event(
    payload: PaywallEventIn,
    user_id: str = Depends(get_current_user_id),
) -> dict:
    ev_id = billing_service.log_paywall_event(user_id, payload)
    return {"ok": True, "id": ev_id}


@app.post("/api/telemetry/crash")
async def log_crash_report(
    request: Request,
    payload: CrashReportIn,
    user_id: str | None = Depends(get_optional_user_id),
) -> dict:
    import uuid as _uuid

    rate_limiter.check(request, "crash_telemetry", limit=20, window_seconds=60)
    crash_id = _uuid.uuid4().hex
    with SessionLocal() as db:
        db.add(
            CrashReportRow(
                id=crash_id,
                user_id=user_id,
                platform=payload.platform.strip()[:32] or "unknown",
                os_version=payload.os_version.strip()[:64],
                app_version=payload.app_version.strip()[:64],
                screen=payload.screen.strip()[:128],
                error_name=payload.error_name.strip()[:128] or "Error",
                message=payload.message.strip()[:2000],
                stack=payload.stack.strip()[:8000],
                is_fatal=bool(payload.is_fatal),
                resolved=False,
            )
        )
        db.commit()
    logger.error(
        "Mobile crash report id=%s user=%s platform=%s screen=%s fatal=%s err=%s: %s",
        crash_id,
        user_id or "anon",
        payload.platform,
        payload.screen,
        payload.is_fatal,
        payload.error_name,
        payload.message[:200],
    )
    return {"ok": True, "id": crash_id}


@app.post("/api/me/push-token")
async def register_my_push_token(
    request: Request,
    user_id: str = Depends(get_current_user_id),
) -> dict:
    body = await request.json()
    token = str((body or {}).get("token") or "").strip()
    platform = str((body or {}).get("platform") or "unknown").strip()
    if not token:
        raise HTTPException(status_code=422, detail="Push token is required.")
    ok = push_service.register_token(user_id=user_id, token=token, platform=platform)
    return {"ok": ok}


@app.delete("/api/me/push-token")
async def unregister_my_push_token(
    token: str | None = Query(default=None),
    user_id: str = Depends(get_current_user_id),
) -> dict:
    removed = push_service.unregister_token(user_id=user_id, token=token)
    return {"ok": True, "removed": removed}


@app.post("/api/billing/revenuecat/webhook")
async def revenuecat_webhook(
    request: Request,
    background_tasks: BackgroundTasks,
    authorization: str | None = Header(default=None),
) -> dict:
    secret = settings.revenuecat_webhook_secret.strip()
    if not secret:
        if settings.production_mode:
            raise HTTPException(status_code=503, detail="Webhook authorization is not configured.")
    else:
        provided = (authorization or "").strip()
        if provided.lower().startswith("bearer "):
            provided = provided.split(" ", 1)[1].strip()
        if not hmac.compare_digest(provided, secret):
            raise HTTPException(status_code=401, detail="Invalid webhook authorization.")
    payload = await request.json()
    handled = billing_service.handle_revenuecat_webhook(payload if isinstance(payload, dict) else {})
    if handled and isinstance(payload, dict):
        ev = payload.get("event") if isinstance(payload.get("event"), dict) else payload
        ev_type = str(ev.get("type") or "").strip().upper()
        app_uid = str(ev.get("app_user_id") or "").strip()
        if ev_type == "BILLING_ISSUE" and app_uid:
            background_tasks.add_task(
                push_service.notify_user,
                app_uid,
                title="Payment needs attention",
                body="Your Veko Pro access is still active during the grace period. Update your payment method so it isn't interrupted.",
                data={"route": "/(tabs)/profile", "kind": "billing_issue"},
            )
    return {"ok": handled}


# ---------------------------------------------------------------------------
# Uploads & Study Decks (Multi-User Scoped + R2 Storage)
# ---------------------------------------------------------------------------

IMAGE_EXT_MIME = {
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
    ".heic": "image/heic",
    ".heif": "image/heif",
}
ALLOWED_IMAGE_MIMES = set(IMAGE_EXT_MIME.values())


def _build_and_upload_stored_file(file_key: str, file_bytes_or_fn, file_mime: str) -> None:
    try:
        raw = file_bytes_or_fn() if callable(file_bytes_or_fn) else file_bytes_or_fn
        if raw:
            deck_store.upload_stored_file(file_key, raw, file_mime)
    except Exception as exc:
        logger.warning("Background stored-file build/upload failed for %s: %s", file_key, exc)


def _schedule_file_upload(
    background_tasks: BackgroundTasks,
    saved_deck: StudyDeck,
    file_bytes_or_fn,
    file_mime: str,
) -> None:
    if saved_deck.file_key and file_bytes_or_fn:
        background_tasks.add_task(
            _build_and_upload_stored_file,
            saved_deck.file_key,
            file_bytes_or_fn,
            file_mime,
        )


def _stream_existing_deck(deck: StudyDeck) -> StreamingResponse:
    """Emit an immediate NDJSON completion event for a per-user SHA-256 deduplicated re-upload."""

    async def generator():
        yield json.dumps({"type": "done", "deck": deck.model_dump(mode="json")}) + "\n"

    return StreamingResponse(
        generator(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


def _stream_deck_extraction(
    extract_coro,
    *,
    user_id: str,
    file_bytes_fn,
    file_mime: str,
    content_hash: str | None = None,
) -> StreamingResponse:
    """Stream NDJSON heartbeats every 2s so Android OkHttp's 10s readTimeout never trips."""

    async def generator():
        yield json.dumps({"type": "progress", "stage": "extracting", "pct": 30}) + "\n"
        task = asyncio.create_task(extract_coro)
        tick = 0
        try:
            while not task.done():
                done, _ = await asyncio.wait({task}, timeout=2.0)
                if done:
                    break
                tick += 1
                pct = min(88, 30 + tick * 6)
                yield json.dumps({"type": "heartbeat", "stage": "extracting", "pct": pct}) + "\n"

            deck = task.result()
            yield json.dumps({"type": "progress", "stage": "saving", "pct": 92}) + "\n"
            saved = deck_store.save(
                deck,
                user_id=user_id,
                file_bytes=None if callable(file_bytes_fn) else file_bytes_fn,
                file_mime=file_mime,
                defer_storage_upload=True,
                has_stored_file=bool(file_bytes_fn),
                content_hash=content_hash,
            )
            if saved.file_key and file_bytes_fn:
                asyncio.create_task(
                    asyncio.to_thread(
                        _build_and_upload_stored_file,
                        saved.file_key,
                        file_bytes_fn,
                        file_mime,
                    )
                )
            yield json.dumps({"type": "done", "deck": saved.model_dump(mode="json")}) + "\n"
        except Exception as exc:
            logger.exception("Streaming deck extraction failed: %s", exc)
            detail = (
                str(exc)
                if (not settings.production_mode or isinstance(exc, ValueError))
                else "Failed to generate study deck. Please try again."
            )
            yield json.dumps({"type": "error", "detail": detail}) + "\n"

    return StreamingResponse(
        generator(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/upload-pdf", response_model=StudyDeck)
@app.post("/api/upload-material", response_model=StudyDeck)
async def upload_pdf(
    request: Request,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    stream: bool = Query(default=False),
    user_id: str = Depends(get_current_user_id),
):
    rate_limiter.check(request, "upload", limit=20, window_seconds=600)
    allowed, limit_msg = billing_service.can_upload_deck(user_id)
    if not allowed:
        raise HTTPException(status_code=402, detail=limit_msg)
    filename = file.filename or "lecture.pdf"
    lower = filename.lower()
    raw_ct = (file.content_type or "").split(";")[0].strip().lower()
    is_pdf = lower.endswith(".pdf") or raw_ct == "application/pdf"
    img_mime = next(
        (mime for ext, mime in IMAGE_EXT_MIME.items() if lower.endswith(ext)),
        raw_ct if raw_ct in ALLOWED_IMAGE_MIMES else None,
    )

    if not is_pdf and not img_mime:
        raise HTTPException(
            status_code=400,
            detail="Please upload a PDF or a slide photo (JPG, PNG, WEBP).",
        )

    raw_bytes = await file.read()
    max_bytes = settings.max_pdf_mb * 1024 * 1024
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    if len(raw_bytes) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {settings.max_pdf_mb} MB limit.",
        )

    mime = "application/pdf" if is_pdf else (img_mime or "image/jpeg")
    content_hash = hashlib.sha256(raw_bytes).hexdigest()

    # Strictly per-user SHA-256 dedupe: re-uploading the same file returns existing deck at 0 LLM cost
    existing = deck_store.find_by_content_hash(user_id, content_hash)
    if existing is not None:
        return _stream_existing_deck(existing) if stream else existing

    if stream:
        coro = (
            build_study_deck_from_pdf(raw_bytes, filename, user_id=user_id)
            if is_pdf
            else build_study_deck_from_image(raw_bytes, filename, mime, user_id=user_id)
        )
        return _stream_deck_extraction(
            coro,
            user_id=user_id,
            file_bytes_fn=raw_bytes,
            file_mime=mime,
            content_hash=content_hash,
        )

    try:
        if is_pdf:
            deck = await build_study_deck_from_pdf(raw_bytes, filename, user_id=user_id)
        else:
            deck = await build_study_deck_from_image(raw_bytes, filename, mime, user_id=user_id)
        saved = deck_store.save(
            deck,
            user_id=user_id,
            file_bytes=raw_bytes,
            file_mime=mime,
            defer_storage_upload=True,
            content_hash=content_hash,
        )
        _schedule_file_upload(background_tasks, saved, raw_bytes, mime)
        return saved
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Failed to generate study deck: %s", exc)
        detail = (
            "Failed to generate study deck. Please try again."
            if settings.production_mode
            else f"Failed to generate study deck: {exc}"
        )
        raise HTTPException(status_code=500, detail=detail) from exc


@app.post("/api/upload-images", response_model=StudyDeck)
async def upload_images(
    request: Request,
    background_tasks: BackgroundTasks,
    files: list[UploadFile] = File(...),
    stream: bool = Query(default=False),
    user_id: str = Depends(get_current_user_id),
):
    rate_limiter.check(request, "upload", limit=20, window_seconds=600)
    allowed, limit_msg = billing_service.can_upload_deck(user_id)
    if not allowed:
        raise HTTPException(status_code=402, detail=limit_msg)
    if not files:
        raise HTTPException(status_code=400, detail="Please upload at least one photo.")
    if len(files) > 15:
        raise HTTPException(status_code=400, detail="Maximum 15 photos per study deck.")

    images: list[tuple[bytes, str]] = []
    total_bytes = 0
    max_bytes = settings.max_pdf_mb * 1024 * 1024

    for f in files:
        fname = (f.filename or "note.jpg").lower()
        raw_ct = (f.content_type or "").split(";")[0].strip().lower()
        mime = next(
            (m for ext, m in IMAGE_EXT_MIME.items() if fname.endswith(ext)),
            raw_ct if raw_ct in ALLOWED_IMAGE_MIMES else None,
        )
        if not mime:
            raise HTTPException(
                status_code=400,
                detail="Please upload slide photos only (JPG, PNG, WEBP, HEIC).",
            )
        data = await f.read()
        if not data:
            continue
        total_bytes += len(data)
        if total_bytes > max_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"Combined photos exceed the {settings.max_pdf_mb} MB limit.",
            )
        images.append((data, mime))

    if not images:
        raise HTTPException(status_code=400, detail="Uploaded photos were empty.")

    label = f"{len(images)}_note_pages.pdf" if len(images) > 1 else (files[0].filename or "note.jpg")
    out_mime = "application/pdf" if len(images) > 1 else images[0][1]
    hasher = hashlib.sha256()
    for data, _ in images:
        hasher.update(len(data).to_bytes(8, "big"))
        hasher.update(data)
    content_hash = hasher.hexdigest()

    existing = deck_store.find_by_content_hash(user_id, content_hash)
    if existing is not None:
        return _stream_existing_deck(existing) if stream else existing

    if stream:
        return _stream_deck_extraction(
            build_study_deck_from_images(images, label=label, user_id=user_id),
            user_id=user_id,
            file_bytes_fn=(lambda: combine_images_to_pdf(images)) if len(images) > 1 else images[0][0],
            file_mime=out_mime,
            content_hash=content_hash,
        )

    try:
        deck = await build_study_deck_from_images(images, label=label, user_id=user_id)
        builder = (lambda: combine_images_to_pdf(images)) if len(images) > 1 else images[0][0]
        saved = deck_store.save(
            deck,
            user_id=user_id,
            file_bytes=None if callable(builder) else builder,
            file_mime=out_mime,
            defer_storage_upload=True,
            has_stored_file=True,
            content_hash=content_hash,
        )
        _schedule_file_upload(background_tasks, saved, builder, out_mime)
        return saved
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        logger.exception("Failed to generate study deck from photos: %s", exc)
        detail = (
            "Failed to generate study deck from photos. Please try again."
            if settings.production_mode
            else f"Failed to generate study deck from photos: {exc}"
        )
        raise HTTPException(status_code=500, detail=detail) from exc


@app.get("/api/decks/{deck_id}/pages/{page_num}.png")
async def render_deck_page(
    deck_id: str,
    page_num: int,
    user_id: str = Depends(get_current_user_id),
) -> Response:
    stored = deck_store.get_file_bytes(deck_id, user_id=user_id)
    if not stored:
        raise HTTPException(
            status_code=404,
            detail="Original file not stored for this deck (re-upload to enable slide view).",
        )
    raw_bytes, mime = stored
    if mime in ALLOWED_IMAGE_MIMES:
        return Response(
            content=raw_bytes,
            media_type=mime,
            headers={
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "private, max-age=86400",
            },
        )
    if mime.startswith("image/"):
        raise HTTPException(status_code=400, detail="Unsupported image format.")

    doc = pymupdf.open(stream=raw_bytes, filetype="pdf")
    try:
        if page_num < 1 or page_num > len(doc):
            raise HTTPException(status_code=404, detail=f"Page {page_num} out of range (1-{len(doc)}).")
        pix = doc[page_num - 1].get_pixmap(dpi=120)
        return Response(
            content=pix.tobytes("png"),
            media_type="image/png",
            headers={
                "X-Content-Type-Options": "nosniff",
                "Cache-Control": "private, max-age=86400",
            },
        )
    finally:
        doc.close()


@app.get("/api/decks", response_model=list[DeckSummary])
async def list_decks(user_id: str = Depends(get_current_user_id)) -> list[DeckSummary]:
    return deck_store.list_summaries(user_id=user_id)


@app.get("/api/decks/{deck_id}", response_model=StudyDeck)
async def get_deck(deck_id: str, user_id: str = Depends(get_current_user_id)) -> StudyDeck:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck


@app.get("/api/decks/{deck_id}/progress", response_model=DeckProgress)
async def get_deck_progress(deck_id: str, user_id: str = Depends(get_current_user_id)) -> DeckProgress:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck_store.get_progress(deck)


@app.delete("/api/decks/{deck_id}/progress", response_model=DeckProgress)
async def reset_deck_progress(deck_id: str, user_id: str = Depends(get_current_user_id)) -> DeckProgress:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return deck_store.reset_progress(deck)


@app.patch("/api/decks/{deck_id}", response_model=StudyDeck)
async def rename_deck(
    deck_id: str,
    payload: DeckUpdateRequest,
    user_id: str = Depends(get_current_user_id),
) -> StudyDeck:
    cleaned = payload.title.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Deck title cannot be empty.")
    updated = deck_store.rename(deck_id, cleaned, user_id=user_id)
    if not updated:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return updated


@app.delete("/api/decks/{deck_id}")
async def delete_deck(deck_id: str, user_id: str = Depends(get_current_user_id)) -> dict:
    if not deck_store.delete(deck_id, user_id=user_id):
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return {"deleted": deck_id}


@app.get("/api/decks/{deck_id}/sessions", response_model=list[SectionSessionReport])
async def list_deck_sessions(
    deck_id: str,
    user_id: str = Depends(get_current_user_id),
) -> list[SectionSessionReport]:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")
    return section_session_store.list_for_deck(user_id=user_id, deck_id=deck_id)


@app.post("/api/decks/{deck_id}/sessions/summarize", response_model=SectionSessionReport)
async def summarize_section_session(
    deck_id: str,
    payload: SectionSessionSummarizeRequest,
    user_id: str = Depends(get_current_user_id),
) -> SectionSessionReport:
    deck = deck_store.get(deck_id, user_id=user_id)
    if not deck:
        raise HTTPException(status_code=404, detail="Study deck not found.")

    return await summarize_and_save_section_once(
        user_id=user_id,
        deck=deck,
        section_index=payload.section_index,
        section_title=payload.section_title,
        vibe=payload.vibe,
        duration_seconds=payload.duration_seconds,
        transcript=payload.transcript,
        quiz_log=payload.quiz_log,
    )


# ---------------------------------------------------------------------------
# Voice Study Session WebSocket
# ---------------------------------------------------------------------------


@app.websocket("/ws/voice-quiz")
@app.websocket("/ws/study-session")
async def voice_quiz_ws(
    websocket: WebSocket,
    deck_id: str = Query(...),
    vibe: TutorVibe = Query(TutorVibe.CHILL),
    model: str | None = Query(None),
    voice: str | None = Query(None),
    token: str | None = Query(None),
) -> None:
    await websocket.accept()
    if token:
        user_id = decode_access_token(token)
        if not user_id:
            await websocket.send_json({"type": "error", "message": "Invalid or expired auth token."})
            await websocket.close(code=1008)
            return
    elif settings.production_mode or settings.enforce_auth_on_ws:
        await websocket.send_json({"type": "error", "message": "Authentication required."})
        await websocket.close(code=1008)
        return
    else:
        user_id = DEFAULT_DEV_USER_ID

    # Run deck fetch + entitlement check in parallel to shave startup latency
    deck, entitlement = await asyncio.gather(
        asyncio.to_thread(deck_store.get, deck_id, user_id=user_id),
        asyncio.to_thread(billing_service.get_entitlement, user_id),
    )
    if not deck:
        await websocket.send_json({"type": "error", "message": f"Deck '{deck_id}' not found."})
        await websocket.close(code=1008)
        return
    if model and model not in settings.live_models:
        await websocket.send_json({"type": "error", "message": f"Model '{model}' is not in LIVE_MODEL_OPTIONS."})
        await websocket.close(code=1008)
        return
    if voice and voice not in VOICE_OPTIONS:
        voice = None

    if not entitlement.can_start_voice:
        await websocket.send_json(
            {
                "type": "session_ended",
                "reason": entitlement.block_reason or "trial_exhausted",
                "voice_returns_at": (
                    entitlement.voice_returns_at.isoformat() if entitlement.voice_returns_at else None
                ),
            }
        )
        await websocket.close(code=4002)
        return

    preempt_event = asyncio.Event()
    slot_id = billing_service.acquire_voice_slot(
        user_id,
        on_preempt=preempt_event.set,
        preempt=True,
    )
    if not slot_id:
        await websocket.send_json(
            {"type": "error", "message": "Another voice session is already active on your account."}
        )
        await websocket.close(code=4009)
        return

    try:
        await run_voice_quiz_session(
            websocket,
            deck,
            vibe,
            SessionMode.STUDY,
            model,
            voice,
            user_id=user_id,
            entitlement=entitlement,
            preempt_event=preempt_event,
        )
    finally:
        billing_service.release_voice_slot(user_id, slot_id)


@app.get("/test-voice", include_in_schema=False)
async def test_voice_page() -> FileResponse:
    if settings.production_mode:
        raise HTTPException(status_code=404, detail="Not found.")
    return FileResponse(STATIC_DIR / "test_voice.html")
