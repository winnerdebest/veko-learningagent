from datetime import datetime, timedelta, timezone
import hmac
import json
import uuid
from typing import Any, Literal

import jwt
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select

from app.config import settings
from app.rate_limit import rate_limiter
from app.db import (
    CrashReportRow,
    DeckRow,
    LlmUsageRow,
    PaywallEventRow,
    SessionLocal,
    SubscriptionEventRow,
    UserRow,
    UserSubscriptionRow,
    VoiceUsageRow,
)
from app.services.billing import (
    DEFAULT_APP_CONFIG,
    _ENTITLED_STATUSES,
    _as_utc,
    billing_service,
    estimate_voice_cost_usd,
)
from app.store import user_store

router = APIRouter(prefix="/api/admin", tags=["admin"])

ADMIN_TOKEN_DAYS = 7


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _create_admin_token(email: str) -> str:
    now = _utcnow()
    payload = {
        "sub": email,
        "role": "admin",
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(days=ADMIN_TOKEN_DAYS)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def require_admin(authorization: str | None = Header(default=None)) -> str:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Admin authentication required.")
    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired admin session.")
    if payload.get("role") != "admin" or not payload.get("sub"):
        raise HTTPException(status_code=403, detail="Admin access required.")
    return str(payload["sub"])


def _safe_float(val: object) -> float:
    try:
        return float(val or 0)
    except Exception:
        return 0.0


def _iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    u = _as_utc(dt)
    return u.isoformat() if u else None


def _is_sub_active(sub: UserSubscriptionRow | None, now: datetime) -> bool:
    if not sub or sub.status not in _ENTITLED_STATUSES:
        return False
    end = _as_utc(sub.current_period_end)
    grace = _as_utc(sub.grace_period_until)
    if end is not None and end > now:
        return True
    if grace is not None and grace > now:
        return True
    return end is None and sub.status in ("active", "admin_grant", "trialing")


def _estimate_mrr_for_product(product_id: str, recent_price_map: dict[str, float]) -> float:
    pid = (product_id or "").lower()
    base = recent_price_map.get(product_id, 0.0)
    if "year" in pid or "annual" in pid:
        return (base or 89.99) / 12.0
    if "month" in pid:
        return base or 14.99
    if "week" in pid:
        return (base or 6.99) * 4.33
    return base


# ---------------------------------------------------------------------------
# Request Models
# ---------------------------------------------------------------------------


class AdminLoginRequest(BaseModel):
    email: str
    password: str


class AdminSubOverrideRequest(BaseModel):
    action: Literal["grant_pro", "revoke_free"]
    days: int = Field(default=30, ge=0, le=3650)
    product_id: str = "veko_pro_admin"
    note: str = ""


class AdminResetUsageRequest(BaseModel):
    scope: Literal["today", "window", "all_7d"] = "today"


# ---------------------------------------------------------------------------
# Auth Endpoints
# ---------------------------------------------------------------------------


@router.post("/login")
async def admin_login(request: Request, body: AdminLoginRequest) -> dict:
    rate_limiter.check(request, "admin_login", limit=10, window_seconds=60)
    configured_pw = settings.admin_password.strip()
    if not configured_pw:
        raise HTTPException(
            status_code=503,
            detail="ADMIN_PASSWORD is not configured on the backend yet.",
        )
    email_ok = hmac.compare_digest(
        body.email.strip().lower(), settings.admin_email.strip().lower()
    )
    pw_ok = hmac.compare_digest(body.password, configured_pw)
    if not (email_ok and pw_ok):
        raise HTTPException(status_code=401, detail="Invalid admin email or password.")
    token = _create_admin_token(settings.admin_email.strip().lower())
    return {
        "token": token,
        "email": settings.admin_email.strip().lower(),
        "expires_in_days": ADMIN_TOKEN_DAYS,
    }


@router.get("/me")
async def admin_me(admin_email: str = Depends(require_admin)) -> dict:
    return {"email": admin_email, "role": "admin"}


# ---------------------------------------------------------------------------
# Overview Dashboard
# ---------------------------------------------------------------------------


@router.get("/overview")
async def admin_overview(
    days: int = Query(default=14, ge=7, le=90),
    _: str = Depends(require_admin),
) -> dict:
    now = _utcnow()
    since_7d = now - timedelta(days=7)
    since_30d = now - timedelta(days=30)
    since_series = (now - timedelta(days=days - 1)).replace(
        hour=0, minute=0, second=0, microsecond=0
    )

    with SessionLocal() as db:
        total_users = db.scalar(select(func.count(UserRow.id))) or 0
        new_users_7d = (
            db.scalar(select(func.count(UserRow.id)).where(UserRow.created_at >= since_7d)) or 0
        )
        new_users_30d = (
            db.scalar(select(func.count(UserRow.id)).where(UserRow.created_at >= since_30d)) or 0
        )
        total_decks = db.scalar(select(func.count(DeckRow.id))) or 0

        subs = db.scalars(select(UserSubscriptionRow)).all()
        sub_events_all = db.scalars(
            select(SubscriptionEventRow).order_by(desc(SubscriptionEventRow.created_at))
        ).all()

        recent_price_map: dict[str, float] = {}
        revenue_30d = 0.0
        revenue_all = 0.0
        paid_types = {"INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE"}

        for ev in sub_events_all:
            p = _safe_float(ev.price_usd)
            if p > 0 and ev.product_id and ev.product_id not in recent_price_map:
                recent_price_map[ev.product_id] = p
            if ev.event_type in paid_types and p > 0:
                revenue_all += p
                ev_dt = _as_utc(ev.created_at)
                if ev_dt and ev_dt >= since_30d:
                    revenue_30d += p

        active_pro = 0
        trialing = 0
        billing_issues = 0
        estimated_mrr = 0.0
        for s in subs:
            if _is_sub_active(s, now):
                active_pro += 1
                if s.status == "trialing":
                    trialing += 1
                if s.billing_issue:
                    billing_issues += 1
                if s.provider != "admin" and s.status != "trialing":
                    estimated_mrr += _estimate_mrr_for_product(s.product_id, recent_price_map)

        usage_30d = db.scalars(
            select(VoiceUsageRow).where(VoiceUsageRow.started_at >= since_30d)
        ).all()
        voice_sec_7d = 0
        voice_sec_30d = 0
        voice_sessions_7d = 0
        prompt_tokens_30d = 0
        response_tokens_30d = 0
        thoughts_tokens_30d = 0
        prompt_text_tokens_30d = 0
        prompt_audio_tokens_30d = 0
        response_text_tokens_30d = 0
        response_audio_tokens_30d = 0
        voice_cost_30d = 0.0
        for u in usage_30d:
            voice_sec_30d += u.seconds_used
            prompt_tokens_30d += u.prompt_tokens
            response_tokens_30d += u.response_tokens
            thoughts_tokens_30d += u.thoughts_tokens
            prompt_text_tokens_30d += u.prompt_text_tokens
            prompt_audio_tokens_30d += u.prompt_audio_tokens
            response_text_tokens_30d += u.response_text_tokens
            response_audio_tokens_30d += u.response_audio_tokens
            voice_cost_30d += estimate_voice_cost_usd(
                prompt_tokens=u.prompt_tokens,
                response_tokens=u.response_tokens,
                thoughts_tokens=u.thoughts_tokens,
                prompt_text_tokens=u.prompt_text_tokens,
                prompt_audio_tokens=u.prompt_audio_tokens,
                response_text_tokens=u.response_text_tokens,
                response_audio_tokens=u.response_audio_tokens,
            )
            u_dt = _as_utc(u.started_at)
            if u_dt and u_dt >= since_7d:
                voice_sec_7d += u.seconds_used
                voice_sessions_7d += 1

        llm_30d_micros = int(
            db.scalar(
                select(func.coalesce(func.sum(LlmUsageRow.est_cost_micros), 0)).where(
                    LlmUsageRow.created_at >= since_30d
                )
            )
            or 0
        )
        non_voice_cost_30d = llm_30d_micros / 1_000_000.0
        total_ai_cost_30d = voice_cost_30d + non_voice_cost_30d
        gross_margin_pct = (
            round(((estimated_mrr - total_ai_cost_30d) / estimated_mrr) * 100.0, 1)
            if estimated_mrr > 0
            else None
        )

        # Build daily trend series
        day_buckets: dict[str, dict[str, Any]] = {}
        for i in range(days):
            d = (since_series + timedelta(days=i)).strftime("%Y-%m-%d")
            day_buckets[d] = {
                "date": d,
                "signups": 0,
                "voice_minutes": 0.0,
                "revenue_usd": 0.0,
            }

        recent_users = db.scalars(
            select(UserRow).where(UserRow.created_at >= since_series)
        ).all()
        for u in recent_users:
            d = (_as_utc(u.created_at) or now).strftime("%Y-%m-%d")
            if d in day_buckets:
                day_buckets[d]["signups"] += 1

        for u in usage_30d:
            u_dt = _as_utc(u.started_at)
            if u_dt and u_dt >= since_series:
                d = u_dt.strftime("%Y-%m-%d")
                if d in day_buckets:
                    day_buckets[d]["voice_minutes"] = round(
                        day_buckets[d]["voice_minutes"] + u.seconds_used / 60.0, 1
                    )

        for ev in sub_events_all:
            ev_dt = _as_utc(ev.created_at)
            if ev_dt and ev_dt >= since_series and ev.event_type in paid_types:
                d = ev_dt.strftime("%Y-%m-%d")
                if d in day_buckets:
                    day_buckets[d]["revenue_usd"] = round(
                        day_buckets[d]["revenue_usd"] + _safe_float(ev.price_usd), 2
                    )

        # Recent subscription events enriched with user info
        recent_evs = sub_events_all[:12]
        ev_user_ids = list({e.user_id for e in recent_evs})
        user_map: dict[str, UserRow] = {}
        if ev_user_ids:
            for ur in db.scalars(select(UserRow).where(UserRow.id.in_(ev_user_ids))).all():
                user_map[ur.id] = ur

        recent_events_out = [
            {
                "id": e.id,
                "user_id": e.user_id,
                "user_email": user_map[e.user_id].email if e.user_id in user_map else None,
                "user_name": user_map[e.user_id].name if e.user_id in user_map else "",
                "event_type": e.event_type,
                "product_id": e.product_id,
                "price_usd": _safe_float(e.price_usd),
                "currency": e.currency,
                "store": e.store,
                "created_at": _iso(e.created_at),
            }
            for e in recent_evs
        ]

        unresolved_crashes = int(
            db.scalar(
                select(func.count()).select_from(CrashReportRow).where(CrashReportRow.resolved == False)  # noqa: E712
            )
            or 0
        )

    return {
        "kpis": {
            "total_users": int(total_users),
            "new_users_7d": int(new_users_7d),
            "new_users_30d": int(new_users_30d),
            "active_pro_users": active_pro,
            "trialing_users": trialing,
            "billing_issue_users": billing_issues,
            "free_users": max(0, int(total_users) - active_pro),
            "total_decks": int(total_decks),
            "revenue_30d_usd": round(revenue_30d, 2),
            "revenue_all_time_usd": round(revenue_all, 2),
            "estimated_mrr_usd": round(estimated_mrr, 2),
            "voice_seconds_7d": voice_sec_7d,
            "voice_seconds_30d": voice_sec_30d,
            "voice_sessions_7d": voice_sessions_7d,
            "prompt_tokens_30d": prompt_tokens_30d,
            "response_tokens_30d": response_tokens_30d,
            "thoughts_tokens_30d": thoughts_tokens_30d,
            "prompt_text_tokens_30d": prompt_text_tokens_30d,
            "prompt_audio_tokens_30d": prompt_audio_tokens_30d,
            "response_text_tokens_30d": response_text_tokens_30d,
            "response_audio_tokens_30d": response_audio_tokens_30d,
            "voice_cost_30d_usd": round(voice_cost_30d, 4),
            "non_voice_cost_30d_usd": round(non_voice_cost_30d, 4),
            "total_ai_cost_30d_usd": round(total_ai_cost_30d, 4),
            "gross_margin_pct": gross_margin_pct,
            "unresolved_crashes": unresolved_crashes,
        },
        "daily_series": list(day_buckets.values()),
        "recent_events": recent_events_out,
    }


# ---------------------------------------------------------------------------
# Users & Plans Management
# ---------------------------------------------------------------------------


@router.get("/users")
async def admin_list_users(
    q: str = Query(default=""),
    filter: str = Query(default="all"),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _: str = Depends(require_admin),
) -> dict:
    now = _utcnow()
    since_7d = now - timedelta(days=7)
    query_str = q.strip().lower()

    with SessionLocal() as db:
        all_users = db.scalars(select(UserRow).order_by(desc(UserRow.created_at))).all()
        subs_by_uid = {
            s.user_id: s for s in db.scalars(select(UserSubscriptionRow)).all()
        }
        deck_counts = dict(
            db.execute(select(DeckRow.user_id, func.count(DeckRow.id)).group_by(DeckRow.user_id)).all()
        )
        voice_total = dict(
            db.execute(
                select(VoiceUsageRow.user_id, func.coalesce(func.sum(VoiceUsageRow.seconds_used), 0)).group_by(
                    VoiceUsageRow.user_id
                )
            ).all()
        )
        voice_7d = dict(
            db.execute(
                select(VoiceUsageRow.user_id, func.coalesce(func.sum(VoiceUsageRow.seconds_used), 0))
                .where(VoiceUsageRow.started_at >= since_7d)
                .group_by(VoiceUsageRow.user_id)
            ).all()
        )

        filtered: list[dict[str, Any]] = []
        for u in all_users:
            if query_str:
                hay = f"{u.name} {u.email or ''} {u.id}".lower()
                if query_str not in hay:
                    continue

            sub = subs_by_uid.get(u.id)
            active = _is_sub_active(sub, now)
            status = sub.status if sub else "free"
            billing_issue = bool(sub.billing_issue) if sub else False

            if filter == "pro" and not active:
                continue
            if filter == "free" and active:
                continue
            if filter == "billing_issue" and not billing_issue:
                continue
            if filter == "trialing" and status != "trialing":
                continue

            filtered.append(
                {
                    "id": u.id,
                    "name": u.name or "Student",
                    "email": u.email,
                    "is_guest": u.is_guest,
                    "default_vibe": u.default_vibe,
                    "department": u.department,
                    "education_level": u.education_level,
                    "tier": "pro" if active else "free",
                    "status": status,
                    "product_id": sub.product_id if sub else "",
                    "provider": sub.provider if sub else "none",
                    "billing_issue": billing_issue,
                    "current_period_end": _iso(sub.current_period_end) if sub else None,
                    "deck_count": int(deck_counts.get(u.id, 0)),
                    "voice_seconds_7d": int(voice_7d.get(u.id, 0)),
                    "voice_seconds_total": int(voice_total.get(u.id, 0)),
                    "created_at": _iso(u.created_at),
                }
            )

    total = len(filtered)
    page = filtered[offset : offset + limit]
    return {"total": total, "users": page}


@router.get("/users/{user_id}")
async def admin_user_detail(
    user_id: str,
    _: str = Depends(require_admin),
) -> dict:
    with SessionLocal() as db:
        user = db.get(UserRow, user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found.")

        sub = db.get(UserSubscriptionRow, user_id)
        decks = db.scalars(
            select(DeckRow).where(DeckRow.user_id == user_id).order_by(desc(DeckRow.created_at))
        ).all()
        sessions = db.scalars(
            select(VoiceUsageRow)
            .where(VoiceUsageRow.user_id == user_id)
            .order_by(desc(VoiceUsageRow.started_at))
            .limit(25)
        ).all()
        sub_events = db.scalars(
            select(SubscriptionEventRow)
            .where(SubscriptionEventRow.user_id == user_id)
            .order_by(desc(SubscriptionEventRow.created_at))
            .limit(25)
        ).all()
        paywall_events = db.scalars(
            select(PaywallEventRow)
            .where(PaywallEventRow.user_id == user_id)
            .order_by(desc(PaywallEventRow.created_at))
            .limit(25)
        ).all()

    ent = billing_service.get_entitlement(user_id)
    return {
        "user": {
            "id": user.id,
            "name": user.name or "Student",
            "email": user.email,
            "is_guest": user.is_guest,
            "country": user.country,
            "exam_system": user.exam_system,
            "education_level": user.education_level,
            "department": user.department,
            "default_vibe": user.default_vibe,
            "study_struggle": user.study_struggle,
            "onboarding_completed": user.onboarding_completed,
            "created_at": _iso(user.created_at),
        },
        "entitlement": ent.model_dump(mode="json"),
        "subscription": {
            "plan_id": sub.plan_id,
            "product_id": sub.product_id,
            "status": sub.status,
            "provider": sub.provider,
            "billing_issue": sub.billing_issue,
            "grace_period_until": _iso(sub.grace_period_until),
            "current_period_start": _iso(sub.current_period_start),
            "current_period_end": _iso(sub.current_period_end),
            "auto_renew": sub.auto_renew,
            "updated_at": _iso(sub.updated_at),
        }
        if sub
        else None,
        "decks": [
            {
                "id": d.id,
                "title": d.title,
                "source_pages": d.source_pages,
                "extraction_mode": d.extraction_mode,
                "created_at": _iso(d.created_at),
            }
            for d in decks
        ],
        "voice_sessions": [
            {
                "id": s.id,
                "deck_id": s.deck_id,
                "seconds_used": s.seconds_used,
                "prompt_tokens": s.prompt_tokens,
                "response_tokens": s.response_tokens,
                "thoughts_tokens": s.thoughts_tokens,
                "started_at": _iso(s.started_at),
                "ended_at": _iso(s.ended_at),
                "end_reason": s.end_reason,
            }
            for s in sessions
        ],
        "subscription_events": [
            {
                "id": e.id,
                "event_type": e.event_type,
                "product_id": e.product_id,
                "price_usd": _safe_float(e.price_usd),
                "currency": e.currency,
                "store": e.store,
                "created_at": _iso(e.created_at),
            }
            for e in sub_events
        ],
        "paywall_events": [
            {
                "id": p.id,
                "event": p.event,
                "source": p.source,
                "product_id": p.product_id,
                "outcome": p.outcome,
                "created_at": _iso(p.created_at),
            }
            for p in paywall_events
        ],
    }


@router.post("/users/{user_id}/subscription")
async def admin_override_subscription(
    user_id: str,
    body: AdminSubOverrideRequest,
    admin_email: str = Depends(require_admin),
) -> dict:
    with SessionLocal() as db:
        user = db.get(UserRow, user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found.")

    now = _utcnow()
    if body.action == "grant_pro":
        period_end = now + timedelta(days=body.days) if body.days > 0 else None
        billing_service.upsert_subscription(
            user_id=user_id,
            plan_id=body.product_id or "veko_pro_admin",
            product_id=body.product_id or "veko_pro_admin",
            status="admin_grant",
            provider="admin",
            billing_issue=False,
            grace_period_until=None,
            current_period_start=now,
            current_period_end=period_end,
            auto_renew=False,
        )
        ev_type = "ADMIN_GRANT"
    else:
        billing_service.upsert_subscription(
            user_id=user_id,
            plan_id="free",
            product_id="",
            status="free",
            provider="admin",
            billing_issue=False,
            grace_period_until=None,
            current_period_start=now,
            current_period_end=now,
            auto_renew=False,
        )
        ev_type = "ADMIN_REVOKE"

    with SessionLocal() as db:
        db.add(
            SubscriptionEventRow(
                id=uuid.uuid4().hex,
                user_id=user_id,
                event_type=ev_type,
                product_id=body.product_id if body.action == "grant_pro" else "",
                price_usd="0",
                currency="USD",
                store="admin",
                raw_json=json.dumps(
                    {"admin": admin_email, "days": body.days, "note": body.note}
                ),
                created_at=now,
            )
        )
        db.commit()

    ent = billing_service.get_entitlement(user_id)
    return {"ok": True, "entitlement": ent.model_dump(mode="json")}


@router.post("/users/{user_id}/reset-usage")
async def admin_reset_usage(
    user_id: str,
    body: AdminResetUsageRequest,
    _: str = Depends(require_admin),
) -> dict:
    now = _utcnow()
    if body.scope == "today":
        cutoff = now.replace(hour=0, minute=0, second=0, microsecond=0)
    elif body.scope == "window":
        cfg = billing_service.get_all_config()
        win_hrs = int(cfg.get("pro_window_hours") or 4)
        cutoff = now - timedelta(hours=win_hrs)
    else:
        cutoff = now - timedelta(days=7)

    with SessionLocal() as db:
        rows = db.scalars(
            select(VoiceUsageRow).where(
                VoiceUsageRow.user_id == user_id, VoiceUsageRow.started_at >= cutoff
            )
        ).all()
        deleted = len(rows)
        for r in rows:
            db.delete(r)
        db.commit()

    ent = billing_service.get_entitlement(user_id)
    return {"ok": True, "deleted_sessions": deleted, "entitlement": ent.model_dump(mode="json")}


@router.post("/users/{user_id}/sync")
async def admin_sync_user_revenuecat(
    user_id: str,
    _: str = Depends(require_admin),
) -> dict:
    ent = await billing_service.sync_from_revenuecat_api(user_id)
    return {"ok": True, "entitlement": ent.model_dump(mode="json")}


@router.delete("/users/{user_id}")
async def admin_delete_user(
    user_id: str,
    _: str = Depends(require_admin),
) -> dict:
    billing_service.preempt_voice_slot(user_id)
    deleted = user_store.delete_user(user_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="User not found.")
    return {"ok": True, "deleted": user_id}


# ---------------------------------------------------------------------------
# Revenue & Paywall Conversion Funnel
# ---------------------------------------------------------------------------


@router.get("/revenue")
async def admin_revenue(
    days: int = Query(default=30, ge=1, le=365),
    source: str = Query(default="all"),
    _: str = Depends(require_admin),
) -> dict:
    now = _utcnow()
    since = now - timedelta(days=days)
    paid_types = {"INITIAL_PURCHASE", "RENEWAL", "NON_RENEWING_PURCHASE"}

    with SessionLocal() as db:
        events = db.scalars(
            select(SubscriptionEventRow)
            .where(SubscriptionEventRow.created_at >= since)
            .order_by(desc(SubscriptionEventRow.created_at))
        ).all()

        gross_usd = 0.0
        by_plan: dict[str, dict[str, Any]] = {}
        by_store: dict[str, float] = {}
        by_event_type: dict[str, int] = {}

        for e in events:
            by_event_type[e.event_type] = by_event_type.get(e.event_type, 0) + 1
            p = _safe_float(e.price_usd)
            if e.event_type in paid_types and p > 0:
                gross_usd += p
                pid = e.product_id or "unknown"
                if pid not in by_plan:
                    by_plan[pid] = {"product_id": pid, "count": 0, "revenue_usd": 0.0}
                by_plan[pid]["count"] += 1
                by_plan[pid]["revenue_usd"] = round(by_plan[pid]["revenue_usd"] + p, 2)
                st = e.store or "unknown"
                by_store[st] = round(by_store.get(st, 0.0) + p, 2)

        recent = events[:50]
        uids = list({e.user_id for e in recent})
        user_map = (
            {u.id: u for u in db.scalars(select(UserRow).where(UserRow.id.in_(uids))).all()}
            if uids
            else {}
        )

        # Paywall funnel events
        pw_stmt = select(PaywallEventRow).where(PaywallEventRow.created_at >= since)
        if source and source != "all":
            pw_stmt = pw_stmt.where(PaywallEventRow.source == source)
        pw_rows = db.scalars(pw_stmt).all()

        funnel_counts: dict[str, int] = {
            "paywall_viewed": 0,
            "plan_selected": 0,
            "purchase_started": 0,
            "purchase_succeeded": 0,
            "purchase_cancelled": 0,
            "purchase_failed": 0,
            "restore_tapped": 0,
            "restore_succeeded": 0,
        }
        by_source: dict[str, dict[str, int]] = {}
        for p in pw_rows:
            if p.event in funnel_counts:
                funnel_counts[p.event] += 1
            src = p.source or "unknown"
            if src not in by_source:
                by_source[src] = {"viewed": 0, "started": 0, "succeeded": 0}
            if p.event == "paywall_viewed":
                by_source[src]["viewed"] += 1
            elif p.event == "purchase_started":
                by_source[src]["started"] += 1
            elif p.event == "purchase_succeeded":
                by_source[src]["succeeded"] += 1

    return {
        "days": days,
        "summary": {
            "gross_usd": round(gross_usd, 2),
            "events_count": len(events),
            "by_plan": sorted(by_plan.values(), key=lambda x: x["revenue_usd"], reverse=True),
            "by_store": by_store,
            "by_event_type": by_event_type,
        },
        "funnel": {
            "source": source,
            "counts": funnel_counts,
            "by_source": by_source,
        },
        "recent_events": [
            {
                "id": e.id,
                "user_id": e.user_id,
                "user_email": user_map[e.user_id].email if e.user_id in user_map else None,
                "user_name": user_map[e.user_id].name if e.user_id in user_map else "",
                "event_type": e.event_type,
                "product_id": e.product_id,
                "price_usd": _safe_float(e.price_usd),
                "currency": e.currency,
                "store": e.store,
                "created_at": _iso(e.created_at),
            }
            for e in recent
        ],
    }


# ---------------------------------------------------------------------------
# Voice Usage & Gemini Cost Telemetry
# ---------------------------------------------------------------------------


@router.get("/usage")
async def admin_usage(
    days: int = Query(default=30, ge=1, le=365),
    _: str = Depends(require_admin),
) -> dict:
    since = _utcnow() - timedelta(days=days)

    with SessionLocal() as db:
        rows = db.scalars(
            select(VoiceUsageRow)
            .where(VoiceUsageRow.started_at >= since)
            .order_by(desc(VoiceUsageRow.started_at))
        ).all()

        total_seconds = 0
        total_prompt = 0
        total_response = 0
        total_thoughts = 0
        total_prompt_text = 0
        total_prompt_audio = 0
        total_response_text = 0
        total_response_audio = 0
        total_voice_cost_usd = 0.0
        end_reasons: dict[str, int] = {}
        user_totals: dict[str, dict[str, Any]] = {}

        for r in rows:
            total_seconds += r.seconds_used
            total_prompt += r.prompt_tokens
            total_response += r.response_tokens
            total_thoughts += r.thoughts_tokens
            total_prompt_text += r.prompt_text_tokens
            total_prompt_audio += r.prompt_audio_tokens
            total_response_text += r.response_text_tokens
            total_response_audio += r.response_audio_tokens
            row_cost = estimate_voice_cost_usd(
                prompt_tokens=r.prompt_tokens,
                response_tokens=r.response_tokens,
                thoughts_tokens=r.thoughts_tokens,
                prompt_text_tokens=r.prompt_text_tokens,
                prompt_audio_tokens=r.prompt_audio_tokens,
                response_text_tokens=r.response_text_tokens,
                response_audio_tokens=r.response_audio_tokens,
            )
            total_voice_cost_usd += row_cost
            er = r.end_reason or "unknown"
            end_reasons[er] = end_reasons.get(er, 0) + 1
            ut = user_totals.setdefault(
                r.user_id,
                {"seconds": 0, "sessions": 0, "prompt_tokens": 0, "response_tokens": 0, "est_cost_usd": 0.0},
            )
            ut["seconds"] += r.seconds_used
            ut["sessions"] += 1
            ut["prompt_tokens"] += r.prompt_tokens
            ut["response_tokens"] += r.response_tokens
            ut["est_cost_usd"] += row_cost

        llm_rows = db.scalars(
            select(LlmUsageRow).where(LlmUsageRow.created_at >= since)
        ).all()
        non_voice_micros = 0
        non_voice_by_feature: dict[str, dict[str, Any]] = {}
        for lr in llm_rows:
            non_voice_micros += lr.est_cost_micros
            fb = non_voice_by_feature.setdefault(
                lr.feature or "other",
                {"calls": 0, "prompt_tokens": 0, "response_tokens": 0, "est_cost_usd": 0.0},
            )
            fb["calls"] += 1
            fb["prompt_tokens"] += lr.prompt_tokens
            fb["response_tokens"] += lr.response_tokens
            fb["est_cost_usd"] = round(fb["est_cost_usd"] + lr.est_cost_micros / 1_000_000.0, 5)
        total_non_voice_cost_usd = non_voice_micros / 1_000_000.0
        total_ai_cost_usd = total_voice_cost_usd + total_non_voice_cost_usd

        top_uids = [
            uid for uid, _ in sorted(user_totals.items(), key=lambda kv: kv[1]["seconds"], reverse=True)[:15]
        ]
        recent_rows = rows[:40]
        needed_uids = list(set(top_uids) | {r.user_id for r in recent_rows})
        needed_dids = list({r.deck_id for r in recent_rows if r.deck_id})

        user_map = (
            {u.id: u for u in db.scalars(select(UserRow).where(UserRow.id.in_(needed_uids))).all()}
            if needed_uids
            else {}
        )
        deck_map = (
            {d.id: d.title for d in db.scalars(select(DeckRow).where(DeckRow.id.in_(needed_dids))).all()}
            if needed_dids
            else {}
        )

    total_minutes = total_seconds / 60.0 if total_seconds else 0.0
    avg_seconds = int(total_seconds / len(rows)) if rows else 0

    return {
        "days": days,
        "summary": {
            "total_sessions": len(rows),
            "total_seconds": total_seconds,
            "total_minutes": round(total_minutes, 1),
            "avg_session_seconds": avg_seconds,
            "prompt_tokens": total_prompt,
            "response_tokens": total_response,
            "thoughts_tokens": total_thoughts,
            "prompt_text_tokens": total_prompt_text,
            "prompt_audio_tokens": total_prompt_audio,
            "response_text_tokens": total_response_text,
            "response_audio_tokens": total_response_audio,
            "voice_cost_usd": round(total_voice_cost_usd, 4),
            "non_voice_cost_usd": round(total_non_voice_cost_usd, 4),
            "total_ai_cost_usd": round(total_ai_cost_usd, 4),
            "cost_per_voice_min_usd": round(total_voice_cost_usd / total_minutes, 4) if total_minutes > 0 else 0.0,
            "non_voice_calls": len(llm_rows),
            "non_voice_by_feature": non_voice_by_feature,
            "prompt_tokens_per_min": int(total_prompt / total_minutes) if total_minutes > 0 else 0,
            "response_tokens_per_min": int(total_response / total_minutes) if total_minutes > 0 else 0,
            "end_reasons": end_reasons,
        },
        "top_users": [
            {
                "user_id": uid,
                "name": user_map[uid].name if uid in user_map else "Student",
                "email": user_map[uid].email if uid in user_map else None,
                "seconds": user_totals[uid]["seconds"],
                "sessions": user_totals[uid]["sessions"],
                "prompt_tokens": user_totals[uid]["prompt_tokens"],
                "response_tokens": user_totals[uid]["response_tokens"],
                "est_cost_usd": round(float(user_totals[uid]["est_cost_usd"]), 4),
            }
            for uid in top_uids
        ],
        "recent_sessions": [
            {
                "id": r.id,
                "user_id": r.user_id,
                "user_name": user_map[r.user_id].name if r.user_id in user_map else "Student",
                "user_email": user_map[r.user_id].email if r.user_id in user_map else None,
                "deck_id": r.deck_id,
                "deck_title": deck_map.get(r.deck_id, ""),
                "seconds_used": r.seconds_used,
                "prompt_tokens": r.prompt_tokens,
                "response_tokens": r.response_tokens,
                "thoughts_tokens": r.thoughts_tokens,
                "prompt_text_tokens": r.prompt_text_tokens,
                "prompt_audio_tokens": r.prompt_audio_tokens,
                "response_text_tokens": r.response_text_tokens,
                "response_audio_tokens": r.response_audio_tokens,
                "est_cost_usd": round(
                    estimate_voice_cost_usd(
                        prompt_tokens=r.prompt_tokens,
                        response_tokens=r.response_tokens,
                        thoughts_tokens=r.thoughts_tokens,
                        prompt_text_tokens=r.prompt_text_tokens,
                        prompt_audio_tokens=r.prompt_audio_tokens,
                        response_text_tokens=r.response_text_tokens,
                        response_audio_tokens=r.response_audio_tokens,
                    ),
                    4,
                ),
                "started_at": _iso(r.started_at),
                "end_reason": r.end_reason or "active",
            }
            for r in recent_rows
        ],
    }


# ---------------------------------------------------------------------------
# Live App Config & Paywall Editor
# ---------------------------------------------------------------------------


@router.get("/config")
async def admin_get_config(_: str = Depends(require_admin)) -> dict:
    return {
        "config": billing_service.get_all_config(),
        "defaults": DEFAULT_APP_CONFIG,
    }


@router.put("/config")
async def admin_update_config(
    body: dict[str, Any],
    _: str = Depends(require_admin),
) -> dict:
    allowed = set(DEFAULT_APP_CONFIG.keys())
    int_keys = {
        "voice_limit_hours",
        "free_daily_voice_seconds",
        "free_voice_window_days",
        "pro_window_seconds",
        "pro_window_hours",
        "pro_weekly_pool_seconds",
    }
    str_keys = {
        "paywall_headline",
        "paywall_subhead",
        "voice_limit_period",
        "deck_limit_line",
        "terms_url",
        "privacy_url",
    }

    updated_keys: list[str] = []
    for k, v in body.items():
        if k not in allowed:
            continue
        if k in int_keys:
            try:
                iv = int(v)
                if iv < 0:
                    raise ValueError()
            except Exception:
                raise HTTPException(status_code=422, detail=f"{k} must be a non-negative integer.")
            billing_service.set_config_key(k, iv)
            updated_keys.append(k)
        elif k == "free_max_decks":
            if v is None or v == "":
                billing_service.set_config_key(k, None)
            else:
                try:
                    iv = int(v)
                    if iv < 0:
                        raise ValueError()
                except Exception:
                    raise HTTPException(status_code=422, detail="free_max_decks must be null or integer >= 0.")
                billing_service.set_config_key(k, iv)
            updated_keys.append(k)
        elif k in str_keys:
            billing_service.set_config_key(k, str(v or "").strip())
            updated_keys.append(k)
        elif k == "paywall_benefits":
            if not isinstance(v, list):
                raise HTTPException(status_code=422, detail="paywall_benefits must be a list of strings.")
            cleaned = [str(item).strip() for item in v if str(item).strip()]
            billing_service.set_config_key(k, cleaned)
            updated_keys.append(k)
        elif k == "persona_trial_lines":
            if not isinstance(v, dict):
                raise HTTPException(status_code=422, detail="persona_trial_lines must be an object.")
            cleaned_map = {str(pk).strip(): str(pv).strip() for pk, pv in v.items() if str(pk).strip()}
            billing_service.set_config_key(k, cleaned_map)
            updated_keys.append(k)
        elif k == "plan_badges":
            if not isinstance(v, dict):
                raise HTTPException(status_code=422, detail="plan_badges must be an object.")
            cleaned_badges: dict[str, dict[str, str]] = {}
            for pid, bval in v.items():
                if isinstance(bval, dict) and str(bval.get("label") or "").strip():
                    cleaned_badges[str(pid).strip()] = {
                        "label": str(bval["label"]).strip(),
                        "style": "subtle" if bval.get("style") == "subtle" else "accent",
                    }
            billing_service.set_config_key(k, cleaned_badges)
            updated_keys.append(k)

    return {
        "ok": True,
        "updated_keys": updated_keys,
        "config": billing_service.get_all_config(),
    }


# ---------------------------------------------------------------------------
# Mobile Crash Telemetry
# ---------------------------------------------------------------------------


class CrashResolveRequest(BaseModel):
    resolved: bool = True


@router.get("/crashes")
async def admin_list_crashes(
    status: str = Query(default="open"),  # "open" | "resolved" | "all"
    limit: int = Query(default=60, ge=1, le=200),
    _: str = Depends(require_admin),
) -> dict:
    now = _utcnow()
    with SessionLocal() as db:
        q = select(CrashReportRow)
        if status == "open":
            q = q.where(CrashReportRow.resolved == False)  # noqa: E712
        elif status == "resolved":
            q = q.where(CrashReportRow.resolved == True)  # noqa: E712
        rows = db.scalars(q.order_by(desc(CrashReportRow.created_at)).limit(limit)).all()

        open_count = int(
            db.scalar(
                select(func.count()).select_from(CrashReportRow).where(CrashReportRow.resolved == False)  # noqa: E712
            )
            or 0
        )
        total_count = int(db.scalar(select(func.count()).select_from(CrashReportRow)) or 0)

        uids = list({r.user_id for r in rows if r.user_id})
        user_map: dict[str, UserRow] = {}
        sub_map: dict[str, UserSubscriptionRow] = {}
        if uids:
            for u in db.scalars(select(UserRow).where(UserRow.id.in_(uids))).all():
                user_map[u.id] = u
            for s in db.scalars(select(UserSubscriptionRow).where(UserSubscriptionRow.user_id.in_(uids))).all():
                sub_map[s.user_id] = s

        items = []
        for r in rows:
            u = user_map.get(r.user_id) if r.user_id else None
            s = sub_map.get(r.user_id) if r.user_id else None
            items.append(
                {
                    "id": r.id,
                    "user_id": r.user_id,
                    "user_name": u.name if u else "",
                    "user_email": u.email if u else None,
                    "user_tier": "pro" if _is_sub_active(s, now) else "free",
                    "platform": r.platform,
                    "os_version": r.os_version,
                    "app_version": r.app_version,
                    "screen": r.screen,
                    "error_name": r.error_name,
                    "message": r.message,
                    "stack": r.stack,
                    "is_fatal": bool(r.is_fatal),
                    "resolved": bool(r.resolved),
                    "created_at": _iso(r.created_at),
                }
            )

    return {
        "open_count": open_count,
        "total_count": total_count,
        "items": items,
    }


@router.patch("/crashes/{crash_id}")
async def admin_resolve_crash(
    crash_id: str,
    body: CrashResolveRequest,
    _: str = Depends(require_admin),
) -> dict:
    with SessionLocal() as db:
        row = db.get(CrashReportRow, crash_id)
        if row is None:
            raise HTTPException(status_code=404, detail="Crash report not found.")
        row.resolved = bool(body.resolved)
        db.commit()
    return {"ok": True, "id": crash_id, "resolved": bool(body.resolved)}
