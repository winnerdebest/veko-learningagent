from datetime import datetime, timezone
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker

from app.config import settings


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class UserRow(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, index=True, nullable=True)
    apple_sub: Mapped[str | None] = mapped_column(String(128), unique=True, index=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_guest: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Onboarding & profile fields
    name: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    country: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    exam_system: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    education_level: Mapped[str] = mapped_column(String(80), default="", nullable=False)
    department: Mapped[str] = mapped_column(String(160), default="", nullable=False)
    default_vibe: Mapped[str] = mapped_column(String(32), default="chill", nullable=False)
    study_struggle: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    next_exam_date: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    exam_anxiety: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    prior_familiarity: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    exam_timing: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    notes: Mapped[str] = mapped_column(Text, default="", nullable=False)
    theme_preference: Mapped[str] = mapped_column(String(32), default="paper", nullable=False)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


class DeckRow(Base):
    __tablename__ = "decks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    filename: Mapped[str] = mapped_column(String(255), nullable=False)
    source_pages: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    extraction_mode: Mapped[str] = mapped_column(String(64), default="text", nullable=False)
    extraction_model: Mapped[str] = mapped_column(String(120), default="", nullable=False)

    summary_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    sections_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    key_concepts_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    questions_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    source_text: Mapped[str] = mapped_column(Text, default="", nullable=False)

    # Cloudflare R2 object key + MIME type + per-user SHA-256 upload dedupe hash
    file_key: Mapped[str | None] = mapped_column(String(512), nullable=True)
    file_mime: Mapped[str | None] = mapped_column(String(128), nullable=True)
    content_hash: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)


class DeckProgressRow(Base):
    __tablename__ = "deck_progress"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    deck_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("decks.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    current_section: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    total_sections: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    completion_pct: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    sections_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    score_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


class SectionSessionRow(Base):
    __tablename__ = "section_sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    deck_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("decks.id", ondelete="CASCADE"), index=True, nullable=False
    )
    section_index: Mapped[int] = mapped_column(Integer, nullable=False)
    section_title: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    vibe: Mapped[str] = mapped_column(String(32), default="chill", nullable=False)
    duration_seconds: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    overview: Mapped[str] = mapped_column(Text, default="", nullable=False)
    what_went_right_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    what_went_wrong_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    patterns_noticed_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    focus_next_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    transcript_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    quiz_log_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


class AppConfigRow(Base):
    __tablename__ = "app_config"

    key: Mapped[str] = mapped_column(String(120), primary_key=True)
    value_json: Mapped[str] = mapped_column(Text, default="null", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


class UserSubscriptionRow(Base):
    __tablename__ = "user_subscriptions"

    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    plan_id: Mapped[str] = mapped_column(String(64), default="free", nullable=False)
    product_id: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="free", nullable=False)
    provider: Mapped[str] = mapped_column(String(32), default="none", nullable=False)
    billing_issue: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    grace_period_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    current_period_start: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    current_period_end: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    auto_renew: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


class VoiceUsageRow(Base):
    __tablename__ = "voice_usage_ledger"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    deck_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    seconds_used: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    response_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    thoughts_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    prompt_text_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    prompt_audio_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    response_text_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    response_audio_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True, nullable=False)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    end_reason: Mapped[str] = mapped_column(String(64), default="", nullable=False)


class PaywallEventRow(Base):
    __tablename__ = "paywall_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    event: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    source: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    product_id: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    outcome: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True, nullable=False)


class SubscriptionEventRow(Base):
    __tablename__ = "subscription_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    event_type: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    product_id: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    price_usd: Mapped[str] = mapped_column(String(32), default="0", nullable=False)
    currency: Mapped[str] = mapped_column(String(16), default="USD", nullable=False)
    store: Mapped[str] = mapped_column(String(32), default="", nullable=False)
    raw_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True, nullable=False)


class UserPushTokenRow(Base):
    __tablename__ = "user_push_tokens"

    token: Mapped[str] = mapped_column(String(255), primary_key=True)
    user_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False
    )
    platform: Mapped[str] = mapped_column(String(32), default="unknown", nullable=False)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


class CrashReportRow(Base):
    __tablename__ = "crash_reports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    platform: Mapped[str] = mapped_column(String(32), default="unknown", nullable=False)
    os_version: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    app_version: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    screen: Mapped[str] = mapped_column(String(128), default="", nullable=False)
    error_name: Mapped[str] = mapped_column(String(128), default="Error", nullable=False)
    message: Mapped[str] = mapped_column(Text, default="", nullable=False)
    stack: Mapped[str] = mapped_column(Text, default="", nullable=False)
    is_fatal: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    resolved: Mapped[bool] = mapped_column(Boolean, default=False, index=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True, nullable=False)


class LlmUsageRow(Base):
    """Lightweight ledger for non-voice LLM calls (PDF/image extraction, MCQ generation, Coach reviews)."""

    __tablename__ = "llm_usage_events"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str | None] = mapped_column(String(64), index=True, nullable=True)
    deck_id: Mapped[str] = mapped_column(String(64), default="", nullable=False)
    feature: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    model: Mapped[str] = mapped_column(String(120), default="", nullable=False)
    prompt_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    response_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    thoughts_tokens: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    est_cost_micros: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, index=True, nullable=False)


class McqCacheRow(Base):
    """Persistent per-deck MCQ pool cache so re-studying a chapter after restarts costs zero tokens."""

    __tablename__ = "mcq_cache"

    cache_key: Mapped[str] = mapped_column(String(128), primary_key=True)
    deck_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("decks.id", ondelete="CASCADE"), index=True, nullable=False
    )
    section_index: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    scope: Mapped[str] = mapped_column(String(32), default="section", nullable=False)
    items_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )


def build_engine(database_url: str | None = None):
    url = database_url or settings.effective_database_url
    if url.startswith("sqlite"):
        return create_engine(url, pool_pre_ping=True, connect_args={"check_same_thread": False})
    # Serverless Postgres (Neon / Render) tuning: recycle sockets before 5-min idle suspend
    return create_engine(
        url,
        pool_pre_ping=True,
        pool_recycle=240,
        pool_size=5,
        max_overflow=10,
    )


engine = build_engine()
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def init_db(target_engine=None) -> None:
    eng = target_engine or engine
    Base.metadata.create_all(bind=eng)
    # Safe idempotent migration for existing Postgres/SQLite tables
    try:
        cols = {c["name"] for c in inspect(eng).get_columns("section_sessions")}
        if "quiz_log_json" not in cols:
            with eng.begin() as conn:
                conn.execute(
                    text("ALTER TABLE section_sessions ADD COLUMN quiz_log_json TEXT NOT NULL DEFAULT '[]'")
                )
    except Exception:
        pass
    try:
        user_cols = {c["name"] for c in inspect(eng).get_columns("users")}
        if "apple_sub" not in user_cols:
            with eng.begin() as conn:
                conn.execute(text("ALTER TABLE users ADD COLUMN apple_sub VARCHAR(128)"))
                conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_apple_sub ON users (apple_sub)"))
    except Exception:
        pass
    try:
        deck_cols = {c["name"] for c in inspect(eng).get_columns("decks")}
        if "content_hash" not in deck_cols:
            with eng.begin() as conn:
                conn.execute(text("ALTER TABLE decks ADD COLUMN content_hash VARCHAR(64)"))
                conn.execute(text("CREATE INDEX IF NOT EXISTS ix_decks_content_hash ON decks (content_hash)"))
    except Exception:
        pass
    try:
        vu_cols = {c["name"] for c in inspect(eng).get_columns("voice_usage_ledger")}
        for col in (
            "prompt_text_tokens",
            "prompt_audio_tokens",
            "response_text_tokens",
            "response_audio_tokens",
        ):
            if col not in vu_cols:
                with eng.begin() as conn:
                    conn.execute(
                        text(f"ALTER TABLE voice_usage_ledger ADD COLUMN {col} INTEGER NOT NULL DEFAULT 0")
                    )
    except Exception:
        pass


def get_session() -> Session:
    return SessionLocal()
