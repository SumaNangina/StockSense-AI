"""Database persistence models compatible with PostgreSQL and SQLite."""

from datetime import datetime, timezone

from sqlalchemy import JSON, Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class WatchlistItem(Base):
    """User-tracked equity ticker with optional notes and price target."""

    __tablename__ = "watchlist_items"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(24), unique=True, index=True, nullable=False)
    display_name: Mapped[str] = mapped_column(String(160), default="")
    sector: Mapped[str] = mapped_column(String(80), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    target_price: Mapped[float | None] = mapped_column(Float, nullable=True)
    alert_direction: Mapped[str] = mapped_column(String(16), default="none")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )


class UserSettings(Base):
    """Persisted terminal preferences for the active workspace."""

    __tablename__ = "user_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    default_timeframe: Mapped[str] = mapped_column(String(16), default="6M")
    default_model: Mapped[str] = mapped_column(String(32), default="auto")
    risk_tolerance: Mapped[str] = mapped_column(String(24), default="moderate")
    show_experimental_30d: Mapped[bool] = mapped_column(Boolean, default=True)
    compact_density: Mapped[bool] = mapped_column(Boolean, default=False)
    default_chart_type: Mapped[str] = mapped_column(String(24), default="candlestick")
    refresh_interval_seconds: Mapped[int] = mapped_column(Integer, default=120)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow
    )


class PredictionRun(Base):
    """Stored ML training, validation, and forecast run per ticker."""

    __tablename__ = "prediction_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ticker: Mapped[str] = mapped_column(String(24), index=True, nullable=False)
    selected_model: Mapped[str] = mapped_column(String(64), nullable=False)
    data_as_of: Mapped[str] = mapped_column(String(64), nullable=False)
    train_rows: Mapped[int] = mapped_column(Integer, nullable=False)
    val_rows: Mapped[int] = mapped_column(Integer, nullable=False)
    test_rows: Mapped[int] = mapped_column(Integer, nullable=False)
    metrics_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    feature_importance_json: Mapped[list] = mapped_column(JSON, nullable=False)
    forecasts_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    backtest_json: Mapped[list] = mapped_column(JSON, nullable=False)
    analysis_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class MarketCacheEntry(Base):
    """Persistent cache fallback for fetched market quotes and historical series."""

    __tablename__ = "market_cache"

    cache_key: Mapped[str] = mapped_column(String(128), primary_key=True)
    category: Mapped[str] = mapped_column(String(32), index=True, nullable=False)
    payload_json: Mapped[dict] = mapped_column(JSON, nullable=False)
    data_status: Mapped[str] = mapped_column(String(32), default="historical_eod")
    source: Mapped[str] = mapped_column(String(64), default="yfinance")
    fetched_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
