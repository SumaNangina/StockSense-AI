"""Database engine, session management, and PostgreSQL/SQLite initialization."""

import logging
from typing import Generator, Tuple

from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.config import DEFAULT_DB_PATH, get_settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    """Base declarative class for SQLAlchemy models."""


def _build_engine() -> Tuple[Engine, str]:
    settings = get_settings()
    url = settings.database_url

    if url.startswith("postgresql"):
        try:
            pg_engine = create_engine(url, pool_pre_ping=True, pool_size=5, max_overflow=10)
            with pg_engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            logger.info("Connected to PostgreSQL database.")
            return pg_engine, "postgresql"
        except Exception as exc:
            if not settings.auto_sqlite_fallback:
                raise
            logger.warning(
                "PostgreSQL unavailable (%s). Falling back to local SQLite at %s.",
                exc,
                DEFAULT_DB_PATH,
            )
            url = f"sqlite:///{DEFAULT_DB_PATH.as_posix()}"

    sqlite_engine = create_engine(
        url,
        connect_args={"check_same_thread": False},
        pool_pre_ping=True,
    )
    return sqlite_engine, "sqlite"


engine, database_backend = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def init_db() -> None:
    """Create all database tables and seed default user settings if absent."""
    from backend.models import db_models  # noqa: F401

    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        existing_settings = db.get(db_models.UserSettings, 1)
        if existing_settings is None:
            db.add(db_models.UserSettings(id=1))
            db.commit()


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
