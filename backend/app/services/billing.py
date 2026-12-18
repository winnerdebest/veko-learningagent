from datetime import datetime, timedelta, timezone
import json
import logging
import time
import uuid
from typing import Callable

import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.db import (
    AppConfigRow,
    DeckRow,
    LlmUsageRow,
    PaywallEventRow,
    SessionLocal,
    SubscriptionEventRow,
    UserRow,
    UserSubscriptionRow,
    VoiceUsageRow,
    init_db,
)
from app.models import PaywallEventIn, PlanBadgeConfig, PublicAppConfig, UserEntitlement

logger = logging.getLogger("veko.billing")

# Gemini rate card (USD per 1M tokens) for near-exact modality-split cost telemetry
VOICE_TEXT_INPUT_PER_1M = 0.50
VOICE_AUDIO_INPUT_PER_1M = 3.00
VOICE_TEXT_OUTPUT_PER_1M = 2.00
VOICE_AUDIO_OUTPUT_PER_1M = 12.00
VOICE_THOUGHTS_PER_1M = 2.00

FLASH_LITE_INPUT_PER_1M = 0.10
FLASH_LITE_OUTPUT_PER_1M = 0.40
FLASH_INPUT_PER_1M = 0.30
FLASH_OUTPUT_PER_1M = 2.50


def estimate_voice_cost_usd(
    *,
    prompt_tokens: int,
    response_tokens: int,
    thoughts_tokens: int = 0,
    prompt_text_tokens: int = 0,
    prompt_audio_tokens: int = 0,
    response_text_tokens: int = 0,
    response_audio_tokens: int = 0,
    audio_in_per_1m: float = VOICE_AUDIO_INPUT_PER_1M,
    audio_out_per_1m: float = VOICE_AUDIO_OUTPUT_PER_1M,
    text_in_per_1m: float = VOICE_TEXT_INPUT_PER_1M,
    text_out_per_1m: float = VOICE_TEXT_OUTPUT_PER_1M,
) -> float:
    """Compute modality-split Gemini Live cost, falling back to audio rates for legacy rows."""
    if prompt_text_tokens > 0 or prompt_audio_tokens > 0:
        untracked_in = max(0, prompt_tokens - prompt_text_tokens - prompt_audio_tokens)
        in_cost = (
            (prompt_text_tokens / 1_000_000) * text_in_per_1m
            + ((prompt_audio_tokens + untracked_in) / 1_000_000) * audio_in_per_1m
        )
    else:
        in_cost = (max(0, prompt_tokens) / 1_000_000) * audio_in_per_1m

    if response_text_tokens > 0 or response_audio_tokens > 0:
        untracked_out = max(0, response_tokens - response_text_tokens - response_audio_tokens)
        out_cost = (
            (response_text_tokens / 1_000_000) * text_out_per_1m
            + ((response_audio_tokens + untracked_out) / 1_000_000) * audio_out_per_1m
            + (max(0, thoughts_tokens) / 1_000_000) * VOICE_THOUGHTS_PER_1M
        )
    else:
        out_cost = (max(0, response_tokens + thoughts_tokens) / 1_000_000) * audio_out_per_1m
    return in_cost + out_cost


def estimate_non_voice_cost_usd(
    model: str,
    prompt_tokens: int,
    response_tokens: int,
    thoughts_tokens: int = 0,
) -> float:
    """Estimate USD cost for standard non-voice Gemini calls (extraction, MCQ, Coach)."""
    low = (model or "").lower()
    if "flash-lite" in low or "lite" in low:
        in_rate, out_rate = FLASH_LITE_INPUT_PER_1M, FLASH_LITE_OUTPUT_PER_1M
    else:
        in_rate, out_rate = FLASH_INPUT_PER_1M, FLASH_OUTPUT_PER_1M
    return (
        (max(0, prompt_tokens) / 1_000_000) * in_rate
        + (max(0, response_tokens + thoughts_tokens) / 1_000_000) * out_rate
    )

DEFAULT_APP_CONFIG: dict[str, object] = {
    "paywall_headline": "Study out loud, without the timer",
    "paywall_subhead": "Keep talking through every chapter, diagram, and exam quiz with Veko.",
    "paywall_benefits": [
        "Live back-and-forth voice tutoring grounded in your exact notes",
        "Interactive tap-or-speak objective quizzes with mastery checks",
        "Automatic per-chapter Coach Reviews and session memory",
        "Switch anytime between Chill, Savage, and Brainrot vibes",
    ],
    "voice_limit_hours": 3,
    "voice_limit_period": "week",
    "plan_badges": {},
    "persona_trial_lines": {
        "chill": "That was a solid start. Unlock Pro whenever you're ready and we'll pick right back up on your notes.",
        "savage": "Five minutes was just the warm-up and you already know you need me. Unlock Pro and let's actually pass this exam.",
        "brainrot": "Wait no cap we were just locking in and the timer sniped us. Grab Pro so we can finish the speedrun.",
    },
    "deck_limit_line": "You've reached the free deck limit. Unlock Pro to upload unlimited PDFs and note photos.",
    "terms_url": "https://veko.buildwithwinner.name.ng/terms",
    "privacy_url": "https://veko.buildwithwinner.name.ng/privacy",
    # Editable quotas (seconds)
    "free_daily_voice_seconds": 300,      # 5 mins free trial per free_voice_window_days
    "free_voice_window_days": 7,          # 7-day rolling free window (set to 1 for daily)
    "free_max_decks": None,               # None = unlimited decks on free
    "pro_window_seconds": 3600,           # 60 mins per rolling window
    "pro_window_hours": 4,                # 4-hour rolling window
    "pro_weekly_pool_seconds": 10800,     # 3 hours per 7-day rolling pool
}

_ENTITLED_STATUSES = {"active", "trialing", "grace_period", "billing_issue", "admin_grant"}


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=timezone.utc)


def _ms_to_dt(ms: object) -> datetime | None:
    if ms is None:
        return None
    try:
        return datetime.fromtimestamp(float(ms) / 1000.0, tz=timezone.utc)
    except Exception:
        return None


class BillingService:
    """Config, entitlement, live voice metering, RevenueCat sync, and paywall funnel analytics."""

    def __init__(self, session_factory: Callable[[], Session] = SessionLocal) -> None:
        self._session_factory = session_factory
        self._config_cache: tuple[float, dict[str, object]] | None = None
        # Maps user_id -> (slot_id, optional preempt callback to gracefully close stale session)
        self._active_voice_users: dict[str, tuple[str, Callable[[], None] | None]] = {}

    def ensure_default_config(self) -> None:
        with self._session_factory() as db:
            rows = {r.key: r for r in db.scalars(select(AppConfigRow)).all()}
            changed = False
            for k, v in DEFAULT_APP_CONFIG.items():
                if k not in rows:
                    db.add(AppConfigRow(key=k, value_json=json.dumps(v)))
                    changed = True

            # One-time migration: tighten untouched legacy launch defaults without overriding custom admin edits
            migration_key = "_quota_migration_v2"
            if migration_key not in rows:
                legacy_upgrades: dict[str, tuple[tuple[object, ...], object]] = {
                    "voice_limit_hours": ((8, 8.0), 3),
                    "pro_weekly_pool_seconds": ((28800,), 10800),
                    "pro_window_seconds": ((5400,), 3600),
                }
                for key, (old_vals, new_val) in legacy_upgrades.items():
                    row = rows.get(key)
                    if row is not None:
                        try:
                            cur = json.loads(row.value_json)
                        except Exception:
                            continue
                        if cur in old_vals:
                            row.value_json = json.dumps(new_val)
                            row.updated_at = _utcnow()
                            changed = True
                db.add(AppConfigRow(key=migration_key, value_json=json.dumps(True)))
                changed = True

            # One-time migration: update legacy veko.app legal links to live landing domain
            legal_migration_key = "_legal_urls_migration_v3"
            if legal_migration_key not in rows:
                legal_upgrades: dict[str, tuple[str, str]] = {
                    "terms_url": ("https://veko.app/terms", "https://veko.buildwithwinner.name.ng/terms"),
                    "privacy_url": ("https://veko.app/privacy", "https://veko.buildwithwinner.name.ng/privacy"),
                }
                for key, (old_val, new_val) in legal_upgrades.items():
                    row = rows.get(key)
                    if row is not None:
                        try:
                            cur = json.loads(row.value_json)
                        except Exception:
                            continue
                        if cur == old_val:
                            row.value_json = json.dumps(new_val)
                            row.updated_at = _utcnow()
                            changed = True
                db.add(AppConfigRow(key=legal_migration_key, value_json=json.dumps(True)))
                changed = True

            if changed:
                db.commit()
                self._config_cache = None

    def get_all_config(self) -> dict[str, object]:
        now = time.monotonic()
        if self._config_cache and (now - self._config_cache[0]) < 15.0:
            return dict(self._config_cache[1])
        merged = dict(DEFAULT_APP_CONFIG)
        with self._session_factory() as db:
            rows = db.scalars(select(AppConfigRow)).all()
            for r in rows:
                if r.key.startswith("_"):
                    continue
                try:
                    merged[r.key] = json.loads(r.value_json)
                except Exception:
                    pass
        self._config_cache = (now, merged)
        return dict(merged)

    def set_config_key(self, key: str, value: object) -> None:
        with self._session_factory() as db:
            row = db.get(AppConfigRow, key)
            if row is None:
                row = AppConfigRow(key=key, value_json=json.dumps(value))
                db.add(row)
            else:
                row.value_json = json.dumps(value)
                row.updated_at = _utcnow()
            db.commit()
        self._config_cache = None

    def get_public_config(self) -> PublicAppConfig:
        cfg = self.get_all_config()
        raw_badges = cfg.get("plan_badges") or {}
        badges: dict[str, PlanBadgeConfig] = {}
        if isinstance(raw_badges, dict):
            for pid, val in raw_badges.items():
                if isinstance(val, dict) and val.get("label"):
                    badges[str(pid)] = PlanBadgeConfig(
                        label=str(val["label"]),
                        style=str(val.get("style", "accent")),
                    )
        free_max = cfg.get("free_max_decks")
        return PublicAppConfig(
            paywall_headline=str(cfg.get("paywall_headline") or DEFAULT_APP_CONFIG["paywall_headline"]),
            paywall_subhead=str(cfg.get("paywall_subhead") or DEFAULT_APP_CONFIG["paywall_subhead"]),
            paywall_benefits=[str(b) for b in (cfg.get("paywall_benefits") or [])],
            voice_limit_hours=float(cfg.get("voice_limit_hours") or 3),
            voice_limit_period=str(cfg.get("voice_limit_period") or "week"),
            plan_badges=badges,
            persona_trial_lines={
                str(k): str(v) for k, v in (cfg.get("persona_trial_lines") or {}).items()
            },
            deck_limit_line=str(cfg.get("deck_limit_line") or DEFAULT_APP_CONFIG["deck_limit_line"]),
            terms_url=str(cfg.get("terms_url") or ""),
            privacy_url=str(cfg.get("privacy_url") or ""),
            free_daily_voice_seconds=int(cfg.get("free_daily_voice_seconds") or 300),
            free_max_decks=int(free_max) if free_max is not None else None,
        )

    def _ensure_user(self, db: Session, user_id: str) -> None:
        if db.get(UserRow, user_id) is None:
            db.add(UserRow(id=user_id, is_guest=True))
            db.flush()

    def get_entitlement(self, user_id: str) -> UserEntitlement:
        cfg = self.get_all_config()
        now = _utcnow()
        free_daily_limit = int(cfg.get("free_daily_voice_seconds") or 300)
        free_window_days = max(1, int(cfg.get("free_voice_window_days") or 7))
        free_max_decks_raw = cfg.get("free_max_decks")
        free_max_decks = int(free_max_decks_raw) if free_max_decks_raw is not None else None
        pro_window_limit = int(cfg.get("pro_window_seconds") or 3600)
        pro_window_hours = float(cfg.get("pro_window_hours") or 4)
        pro_weekly_limit = int(cfg.get("pro_weekly_pool_seconds") or 10800)

        with self._session_factory() as db:
            sub = db.get(UserSubscriptionRow, user_id)
            decks_used = int(
                db.scalar(select(func.count()).select_from(DeckRow).where(DeckRow.user_id == user_id)) or 0
            )

            entitled = False
            status = "free"
            plan_id = "free"
            product_id = ""
            billing_issue = False
            grace_until: datetime | None = None
            period_end: datetime | None = None

            if sub is not None:
                status = sub.status
                plan_id = sub.plan_id
                product_id = sub.product_id
                billing_issue = bool(sub.billing_issue)
                grace_until = _as_utc(sub.grace_period_until)
                period_end = _as_utc(sub.current_period_end)

                if status == "admin_grant":
                    entitled = True
                elif status in _ENTITLED_STATUSES:
                    in_period = period_end is None or period_end > now
                    in_grace = grace_until is not None and grace_until > now
                    entitled = in_period or in_grace
                    if not entitled:
                        status = "expired"
                        billing_issue = False

            if not entitled:
                if free_window_days <= 1:
                    day_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
                    used_free = int(
                        db.scalar(
                            select(func.coalesce(func.sum(VoiceUsageRow.seconds_used), 0)).where(
                                VoiceUsageRow.user_id == user_id,
                                VoiceUsageRow.started_at >= day_start,
                            )
                        )
                        or 0
                    )
                    free_returns_at = day_start + timedelta(days=1)
                else:
                    free_cutoff = now - timedelta(days=free_window_days)
                    free_rows = db.scalars(
                        select(VoiceUsageRow)
                        .where(VoiceUsageRow.user_id == user_id, VoiceUsageRow.started_at >= free_cutoff)
                        .order_by(VoiceUsageRow.started_at.asc())
                    ).all()
                    used_free = sum(r.seconds_used for r in free_rows)
                    earliest_free = _as_utc(free_rows[0].started_at) if free_rows else now
                    free_returns_at = (
                        (earliest_free + timedelta(days=free_window_days))
                        if earliest_free
                        else (now + timedelta(days=free_window_days))
                    )
                remaining = max(0, free_daily_limit - used_free)
                if remaining <= 0:
                    return UserEntitlement(
                        entitled=False,
                        tier="free",
                        status=status,
                        plan_id="free",
                        product_id=product_id,
                        billing_issue=False,
                        can_start_voice=False,
                        block_reason="trial_exhausted",
                        voice_returns_at=free_returns_at,
                        remaining_seconds=0,
                        free_decks_used=decks_used,
                        free_decks_limit=free_max_decks,
                    )
                return UserEntitlement(
                    entitled=False,
                    tier="free",
                    status=status,
                    plan_id="free",
                    product_id=product_id,
                    billing_issue=False,
                    can_start_voice=True,
                    block_reason=None,
                    voice_returns_at=None,
                    remaining_seconds=remaining,
                    free_decks_used=decks_used,
                    free_decks_limit=free_max_decks,
                )

            # Pro subscriber fair-use checks: weekly pool + rolling burst window
            week_cutoff = now - timedelta(days=7)
            week_rows = db.scalars(
                select(VoiceUsageRow)
                .where(VoiceUsageRow.user_id == user_id, VoiceUsageRow.started_at >= week_cutoff)
                .order_by(VoiceUsageRow.started_at.asc())
            ).all()
            used_week = sum(r.seconds_used for r in week_rows)
            week_remaining = max(0, pro_weekly_limit - used_week)

            if week_remaining <= 0:
                earliest = _as_utc(week_rows[0].started_at) if week_rows else now
                return UserEntitlement(
                    entitled=True,
                    tier="pro",
                    status=status,
                    plan_id=plan_id,
                    product_id=product_id,
                    billing_issue=billing_issue,
                    grace_period_until=grace_until,
                    current_period_end=period_end,
                    can_start_voice=False,
                    block_reason="pool_exhausted",
                    voice_returns_at=(earliest + timedelta(days=7)) if earliest else (now + timedelta(days=1)),
                    remaining_seconds=0,
                    free_decks_used=decks_used,
                    free_decks_limit=None,
                )

            win_cutoff = now - timedelta(hours=pro_window_hours)
            win_rows = [r for r in week_rows if (_as_utc(r.started_at) or now) >= win_cutoff]
            used_win = sum(r.seconds_used for r in win_rows)
            win_remaining = max(0, pro_window_limit - used_win)

            if win_remaining <= 0:
                earliest_win = _as_utc(win_rows[0].started_at) if win_rows else now
                return UserEntitlement(
                    entitled=True,
                    tier="pro",
                    status=status,
                    plan_id=plan_id,
                    product_id=product_id,
                    billing_issue=billing_issue,
                    grace_period_until=grace_until,
                    current_period_end=period_end,
                    can_start_voice=False,
                    block_reason="window_cooldown",
                    voice_returns_at=(earliest_win + timedelta(hours=pro_window_hours))
                    if earliest_win
                    else (now + timedelta(hours=1)),
                    remaining_seconds=0,
                    free_decks_used=decks_used,
                    free_decks_limit=None,
                )

            return UserEntitlement(
                entitled=True,
                tier="pro",
                status=status,
                plan_id=plan_id,
                product_id=product_id,
                billing_issue=billing_issue,
                grace_period_until=grace_until,
                current_period_end=period_end,
                can_start_voice=True,
                block_reason=None,
                voice_returns_at=None,
                remaining_seconds=min(week_remaining, win_remaining),
                free_decks_used=decks_used,
                free_decks_limit=None,
            )

    def can_upload_deck(self, user_id: str) -> tuple[bool, str]:
        ent = self.get_entitlement(user_id)
        if ent.entitled or ent.free_decks_limit is None:
            return True, ""
        if ent.free_decks_used >= ent.free_decks_limit:
            cfg = self.get_public_config()
            return False, cfg.deck_limit_line or "Free deck limit reached."
        return True, ""

    # ---- Per-user concurrency lock ----
    def acquire_voice_slot(
        self,
        user_id: str,
        on_preempt: Callable[[], None] | None = None,
        *,
        preempt: bool = True,
    ) -> str | None:
        existing = self._active_voice_users.get(user_id)
        if existing is not None:
            if not preempt:
                return None
            _, old_preempt_cb = existing
            self._active_voice_users.pop(user_id, None)
            if old_preempt_cb is not None:
                try:
                    old_preempt_cb()
                except Exception:
                    pass
        slot_id = uuid.uuid4().hex
        self._active_voice_users[user_id] = (slot_id, on_preempt)
        return slot_id

    def release_voice_slot(self, user_id: str, slot_id: str) -> None:
        existing = self._active_voice_users.get(user_id)
        if existing is not None and existing[0] == slot_id:
            self._active_voice_users.pop(user_id, None)

    def preempt_voice_slot(self, user_id: str) -> None:
        existing = self._active_voice_users.pop(user_id, None)
        if existing is not None and existing[1] is not None:
            try:
                existing[1]()
            except Exception:
                pass

    # ---- Voice usage ledger ----
    def start_usage_session(self, user_id: str, deck_id: str) -> str:
        usage_id = uuid.uuid4().hex
        with self._session_factory() as db:
            self._ensure_user(db, user_id)
            db.add(
                VoiceUsageRow(
                    id=usage_id,
                    user_id=user_id,
                    deck_id=deck_id,
                    seconds_used=0,
                    started_at=_utcnow(),
                )
            )
            db.commit()
        return usage_id

    def update_usage_session(
        self,
        usage_id: str,
        *,
        seconds_used: int,
        prompt_tokens: int = 0,
        response_tokens: int = 0,
        thoughts_tokens: int = 0,
        prompt_text_tokens: int = 0,
        prompt_audio_tokens: int = 0,
        response_text_tokens: int = 0,
        response_audio_tokens: int = 0,
        ended: bool = False,
        end_reason: str = "",
    ) -> None:
        with self._session_factory() as db:
            row = db.get(VoiceUsageRow, usage_id)
            if row is None:
                return
            row.seconds_used = max(row.seconds_used, max(0, int(seconds_used)))
            row.prompt_tokens = max(row.prompt_tokens, max(0, int(prompt_tokens)))
            row.response_tokens = max(row.response_tokens, max(0, int(response_tokens)))
            row.thoughts_tokens = max(row.thoughts_tokens, max(0, int(thoughts_tokens)))
            row.prompt_text_tokens = max(row.prompt_text_tokens, max(0, int(prompt_text_tokens)))
            row.prompt_audio_tokens = max(row.prompt_audio_tokens, max(0, int(prompt_audio_tokens)))
            row.response_text_tokens = max(row.response_text_tokens, max(0, int(response_text_tokens)))
            row.response_audio_tokens = max(row.response_audio_tokens, max(0, int(response_audio_tokens)))
            if ended:
                row.ended_at = _utcnow()
            if end_reason:
                row.end_reason = end_reason
            db.commit()

    def log_llm_usage(
        self,
        *,
        feature: str,
        model: str,
        prompt_tokens: int,
        response_tokens: int,
        thoughts_tokens: int = 0,
        user_id: str | None = None,
        deck_id: str = "",
    ) -> None:
        """Persist non-voice Gemini token usage (PDF/image extraction, MCQs, Coach reviews)."""
        p_tok = max(0, int(prompt_tokens or 0))
        r_tok = max(0, int(response_tokens or 0))
        t_tok = max(0, int(thoughts_tokens or 0))
        if p_tok == 0 and r_tok == 0 and t_tok == 0:
            return
        cost_usd = estimate_non_voice_cost_usd(model, p_tok, r_tok, t_tok)
        micros = max(0, int(round(cost_usd * 1_000_000)))
        try:
            with self._session_factory() as db:
                db.add(
                    LlmUsageRow(
                        id=uuid.uuid4().hex,
                        user_id=user_id,
                        deck_id=(deck_id or "")[:64],
                        feature=(feature or "other")[:32],
                        model=(model or "")[:120],
                        prompt_tokens=p_tok,
                        response_tokens=r_tok,
                        thoughts_tokens=t_tok,
                        est_cost_micros=micros,
                        created_at=_utcnow(),
                    )
                )
                db.commit()
        except Exception as exc:
            logger.debug("LLM usage telemetry skipped: %s", exc)

    # ---- Paywall funnel analytics ----
    def log_paywall_event(self, user_id: str, payload: PaywallEventIn) -> str:
        ev_id = uuid.uuid4().hex
        with self._session_factory() as db:
            db.add(
                PaywallEventRow(
                    id=ev_id,
                    user_id=user_id,
                    event=payload.event.strip(),
                    source=payload.source.strip(),
                    product_id=payload.product_id.strip(),
                    outcome=payload.outcome.strip(),
                    created_at=_utcnow(),
                )
            )
            db.commit()
        return ev_id

    # ---- Subscription upsert & RevenueCat webhook / REST sync ----
    def upsert_subscription(
        self,
        *,
        user_id: str,
        plan_id: str,
        product_id: str,
        status: str,
        provider: str,
        billing_issue: bool = False,
        grace_period_until: datetime | None = None,
        current_period_start: datetime | None = None,
        current_period_end: datetime | None = None,
        auto_renew: bool = True,
    ) -> None:
        with self._session_factory() as db:
            self._ensure_user(db, user_id)
            row = db.get(UserSubscriptionRow, user_id)
            if row is None:
                row = UserSubscriptionRow(user_id=user_id)
                db.add(row)
            row.plan_id = plan_id
            row.product_id = product_id
            row.status = status
            row.provider = provider
            row.billing_issue = billing_issue
            row.grace_period_until = grace_period_until
            row.current_period_start = current_period_start
            row.current_period_end = current_period_end
            row.auto_renew = auto_renew
            row.updated_at = _utcnow()
            db.commit()

    def handle_revenuecat_webhook(self, payload: dict) -> bool:
        ev = payload.get("event") if isinstance(payload.get("event"), dict) else payload
        user_id = str(ev.get("app_user_id") or "").strip()
        event_type = str(ev.get("type") or "").strip().upper()
        if not user_id or not event_type:
            return False

        product_id = str(ev.get("product_id") or "")
        store = str(ev.get("store") or "revenuecat").lower()
        provider = "apple" if "app_store" in store else ("google" if "play" in store else "revenuecat")
        period_start = _ms_to_dt(ev.get("purchased_at_ms"))
        period_end = _ms_to_dt(ev.get("expiration_at_ms"))
        grace_end = _ms_to_dt(ev.get("grace_period_expiration_at_ms"))
        price = str(ev.get("price_in_purchased_currency") or ev.get("price") or "0")
        currency = str(ev.get("currency") or "USD")

        with self._session_factory() as db:
            db.add(
                SubscriptionEventRow(
                    id=uuid.uuid4().hex,
                    user_id=user_id,
                    event_type=event_type,
                    product_id=product_id,
                    price_usd=price,
                    currency=currency,
                    store=provider,
                    raw_json=json.dumps(ev)[:8000],
                    created_at=_utcnow(),
                )
            )
            db.commit()

        if event_type in ("INITIAL_PURCHASE", "RENEWAL", "UNCANCELLATION", "PRODUCT_CHANGE", "NON_RENEWING_PURCHASE"):
            is_trial = str(ev.get("period_type") or "").upper() == "TRIAL"
            self.upsert_subscription(
                user_id=user_id,
                plan_id=product_id or "pro",
                product_id=product_id,
                status="trialing" if is_trial else "active",
                provider=provider,
                billing_issue=False,
                grace_period_until=None,
                current_period_start=period_start,
                current_period_end=period_end,
                auto_renew=True,
            )
        elif event_type == "BILLING_ISSUE":
            # Do not block during grace period; show gentle Settings banner
            self.upsert_subscription(
                user_id=user_id,
                plan_id=product_id or "pro",
                product_id=product_id,
                status="grace_period" if grace_end else "billing_issue",
                provider=provider,
                billing_issue=True,
                grace_period_until=grace_end or period_end or (_utcnow() + timedelta(days=7)),
                current_period_start=period_start,
                current_period_end=period_end,
                auto_renew=True,
            )
        elif event_type == "CANCELLATION":
            # Keep active until current_period_end (user already paid for period)
            self.upsert_subscription(
                user_id=user_id,
                plan_id=product_id or "pro",
                product_id=product_id,
                status="active" if (period_end and period_end > _utcnow()) else "canceled",
                provider=provider,
                billing_issue=False,
                grace_period_until=None,
                current_period_start=period_start,
                current_period_end=period_end,
                auto_renew=False,
            )
        elif event_type == "EXPIRATION":
            self.upsert_subscription(
                user_id=user_id,
                plan_id="free",
                product_id=product_id,
                status="expired",
                provider=provider,
                billing_issue=False,
                grace_period_until=None,
                current_period_start=period_start,
                current_period_end=period_end,
                auto_renew=False,
            )
        return True

    async def sync_from_revenuecat_api(self, user_id: str) -> UserEntitlement:
        """Pull fresh subscriber state directly from RevenueCat REST API right after purchase/restore."""
        api_key = settings.revenuecat_secret_api_key.strip()
        if not api_key:
            return self.get_entitlement(user_id)
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(
                    f"https://api.revenuecat.com/v1/subscribers/{user_id}",
                    headers={"Authorization": f"Bearer {api_key}"},
                )
            if resp.status_code != 200:
                return self.get_entitlement(user_id)
            subscriber = (resp.json() or {}).get("subscriber") or {}
            entitlements = subscriber.get("entitlements") or {}
            ent_data = entitlements.get(settings.revenuecat_entitlement_id)
            subs = subscriber.get("subscriptions") or {}

            if isinstance(ent_data, dict):
                prod_id = str(ent_data.get("product_identifier") or "")
                sub_info = subs.get(prod_id) if isinstance(subs, dict) else None
                exp_str = ent_data.get("expires_date")
                exp_dt = (
                    datetime.fromisoformat(exp_str.replace("Z", "+00:00"))
                    if isinstance(exp_str, str) and exp_str
                    else None
                )
                grace_str = ent_data.get("grace_period_expires_date")
                grace_dt = (
                    datetime.fromisoformat(grace_str.replace("Z", "+00:00"))
                    if isinstance(grace_str, str) and grace_str
                    else None
                )
                billing_issue = bool(
                    isinstance(sub_info, dict) and sub_info.get("billing_issues_detected_at")
                )
                now = _utcnow()
                active = (exp_dt is None or exp_dt > now) or (grace_dt is not None and grace_dt > now)
                if active:
                    self.upsert_subscription(
                        user_id=user_id,
                        plan_id=prod_id or "pro",
                        product_id=prod_id,
                        status="grace_period" if billing_issue else "active",
                        provider="revenuecat",
                        billing_issue=billing_issue,
                        grace_period_until=grace_dt,
                        current_period_end=exp_dt,
                        auto_renew=True,
                    )
        except Exception as exc:
            logger.warning("RevenueCat REST sync failed for user=%s: %s", user_id, exc)
        return self.get_entitlement(user_id)


init_db()
billing_service = BillingService()
billing_service.ensure_default_config()
