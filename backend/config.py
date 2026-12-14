"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT_DIR = Path(__file__).resolve().parent.parent
BACKEND_DIR = Path(__file__).resolve().parent
DEFAULT_DATA_DIR = BACKEND_DIR / "data"
DEFAULT_DB_PATH = DEFAULT_DATA_DIR / "stocksense.db"
DEFAULT_MODEL_DIR = DEFAULT_DATA_DIR / "models"


class Settings(BaseSettings):
    """Runtime settings for StockSense AI."""

    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "StockSense AI"
    app_env: str = "development"
    app_host: str = "0.0.0.0"
    app_port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Database: prefers PostgreSQL when configured and reachable; falls back to SQLite in dev
    database_url: str = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"
    auto_sqlite_fallback: bool = True

    # Optional Redis URL (disabled when empty)
    redis_url: str = ""

    # Caching TTLs (seconds)
    market_data_cache_ttl_seconds: int = 120
    historical_cache_ttl_seconds: int = 900

    # Paths
    model_artifact_dir: str = str(DEFAULT_MODEL_DIR)
    datasets_dir: str = str(ROOT_DIR / "datasets")

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]


@lru_cache
def get_settings() -> Settings:
    settings = Settings()
    DEFAULT_DATA_DIR.mkdir(parents=True, exist_ok=True)
    Path(settings.model_artifact_dir).mkdir(parents=True, exist_ok=True)
    Path(settings.datasets_dir).mkdir(parents=True, exist_ok=True)
    return settings
