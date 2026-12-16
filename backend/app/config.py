from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_ROOT = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_ROOT / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    gemini_api_key: str = ""
    extraction_model: str = "gemini-3.1-flash-lite"
    extraction_fallback_models: str = "gemini-3.5-flash-lite,gemini-4-hydrogen,gemini-3.8-flash,gemini-3.7-flash,gemini-3.6-flash"
    live_model: str = "gemini-4-live"
    # Models the test page is allowed to switch between for A/B voice comparisons
    live_model_options: str = (
        "gemini-4-live,gemini-3.8-live,gemini-2.5-flash-native-audio-preview-12-2025,"
        "gemini-2.5-flash-native-audio-latest,gemini-3.1-flash-live-preview"
    )
    host: str = "0.0.0.0"
    port: int = 8000
    max_pdf_mb: int = 20
    data_dir: Path = BACKEND_ROOT / ".data" / "decks"

    # Database (Postgres on Render, local SQLite fallback when unset)
    database_url: str = ""

    # Auth / JWT
    jwt_secret: str = "veko-dev-secret-change-in-production"
    jwt_expire_days: int = 90

    # Google OAuth (backend-driven mobile flow via veko:// deep link)
    google_client_id: str = ""
    google_client_secret: str = ""
    backend_public_url: str = "https://veko-backend.onrender.com"
    mobile_auth_redirect_uri: str = "veko://auth"

    # Apple Sign-In (native iOS identityToken verification)
    apple_bundle_id: str = "com.veko.studyapp"
    apple_extra_audiences: str = ""

    # Cloudflare R2 Object Storage (S3-compatible)
    r2_endpoint_url: str = ""
    r2_bucket_name: str = "veko-uploads"
    r2_access_key_id: str = ""
    r2_secret_access_key: str = ""

    # RevenueCat Subscriptions & Billing
    revenuecat_webhook_secret: str = ""
    revenuecat_secret_api_key: str = ""
    revenuecat_entitlement_id: str = "veko_pro"
    enforce_auth_on_ws: bool = False

    # Admin Portal Auth (Google OAuth + email allowlist; optional password fallback)
    admin_emails: str = "winnerbrown9@gmail.com"
    admin_portal_url: str = ""
    admin_email: str = "winnerbrown9@gmail.com"
    admin_password: str = ""

    @property
    def admin_email_allowlist(self) -> set[str]:
        emails = {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}
        if self.admin_email.strip():
            emails.add(self.admin_email.strip().lower())
        return emails

    @property
    def live_models(self) -> list[str]:
        opts = [m.strip() for m in self.live_model_options.split(",") if m.strip()]
        return list(dict.fromkeys([self.live_model, *opts]))

    @property
    def effective_database_url(self) -> str:
        raw = self.database_url.strip()
        if not raw:
            db_path = self.data_dir.parent / "veko.db"
            db_path.parent.mkdir(parents=True, exist_ok=True)
            return f"sqlite:///{db_path.as_posix()}"
        if raw.startswith("postgres://"):
            return "postgresql+psycopg://" + raw[len("postgres://") :]
        if raw.startswith("postgresql://") and "+psycopg" not in raw:
            return "postgresql+psycopg://" + raw[len("postgresql://") :]
        return raw

    @property
    def r2_configured(self) -> bool:
        return bool(
            self.r2_endpoint_url.strip()
            and self.r2_bucket_name.strip()
            and self.r2_access_key_id.strip()
            and self.r2_secret_access_key.strip()
        )

    @property
    def google_oauth_configured(self) -> bool:
        return bool(self.google_client_id.strip() and self.google_client_secret.strip())

    @property
    def apple_audiences(self) -> list[str]:
        extra = [a.strip() for a in self.apple_extra_audiences.split(",") if a.strip()]
        base = self.apple_bundle_id.strip() or "com.veko.studyapp"
        return list(dict.fromkeys([base, *extra]))


settings = Settings()
