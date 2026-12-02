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
    extraction_model: str = "gemini-3.5-flash-lite"
    extraction_fallback_models: str = "gemini-3.8-flash,gemini-4-hydrogen,gemini-3.7-flash,gemini-3.6-flash,gemini-3.1-flash-lite"
    live_model: str = "gemini-3.8-live"
    # Models the test page is allowed to switch between for A/B voice comparisons
    live_model_options: str = (
        "gemini-3.8-live,gemini-2.5-flash-native-audio-latest,"
        "gemini-2.5-flash-native-audio-preview-12-2025,gemini-3.1-flash-live-preview"
    )
    host: str = "0.0.0.0"
    port: int = 8000
    max_pdf_mb: int = 20
    data_dir: Path = BACKEND_ROOT / ".data" / "decks"

    @property
    def live_models(self) -> list[str]:
        opts = [m.strip() for m in self.live_model_options.split(",") if m.strip()]
        return list(dict.fromkeys([self.live_model, *opts]))


settings = Settings()
