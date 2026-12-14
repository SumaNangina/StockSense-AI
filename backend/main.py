"""FastAPI entrypoint for StockSense AI."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api.routes_market import router as market_router
from backend.api.routes_predictions import router as predictions_router
from backend.api.routes_settings import router as settings_router
from backend.api.routes_watchlist import router as watchlist_router
from backend.config import get_settings
from backend.database import database_backend, init_db
from backend.services.market_data_service import market_data_service

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


settings = get_settings()
app = FastAPI(
    title="StockSense AI API",
    description="Intelligent Stock Market Prediction & Quantitative Analysis Platform",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(market_router)
app.include_router(predictions_router)
app.include_router(watchlist_router)
app.include_router(settings_router)


@app.get("/api/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "service": settings.app_name,
        "database_backend": database_backend,
        "redis_enabled": market_data_service._redis_client is not None,
    }
