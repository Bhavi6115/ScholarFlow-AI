from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from backend/.env when run from backend/."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "ScholarFlow AI API"
    app_version: str = "0.1.0"
    database_path: str = "data/scholarflow.db"
    agent_checkpoint_path: str = "data/agent_checkpoints.sqlite"
    frontend_origin: str = "http://localhost:3000"
    openalex_mailto: str | None = None
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.8-flash"
    request_timeout_seconds: float = 25.0


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
