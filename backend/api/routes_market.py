"""Market overview, explorer, search, and stock history endpoints."""

from typing import List

from fastapi import APIRouter, HTTPException, Query

from backend.models.schemas import (
    MarketOverviewResponse,
    StockDetailResponse,
    StockExplorerResponse,
    StockHistoryResponse,
    StockSearchResult,
)
from backend.services.market_data_service import MarketDataError, market_data_service

router = APIRouter(prefix="/api/market", tags=["Market Data"])


@router.get("/overview", response_model=MarketOverviewResponse)
def get_market_overview() -> MarketOverviewResponse:
    try:
        return market_data_service.get_market_overview()
    except MarketDataError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/explore", response_model=StockExplorerResponse)
def explore_stocks(
    q: str = Query(default="", max_length=60),
    sector: str = Query(default="ALL", max_length=60),
    sort_by: str = Query(default="ticker", pattern="^(ticker|change_desc|change_asc|volume|price)$"),
) -> StockExplorerResponse:
    try:
        return market_data_service.explore_stocks(query=q, sector=sector, sort_by=sort_by)
    except MarketDataError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@router.get("/search", response_model=List[StockSearchResult])
def search_symbols(q: str = Query(default="", max_length=60)) -> List[StockSearchResult]:
    return market_data_service.search_symbols(q)


@router.get("/stocks/{ticker}", response_model=StockDetailResponse)
def get_stock_detail(ticker: str) -> StockDetailResponse:
    try:
        return market_data_service.get_stock_detail(ticker)
    except MarketDataError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/stocks/{ticker}/history", response_model=StockHistoryResponse)
def get_stock_history(
    ticker: str,
    timeframe: str = Query(default="6M", pattern="^(1M|3M|6M|1Y|2Y|5Y)$"),
) -> StockHistoryResponse:
    try:
        return market_data_service.get_stock_history(ticker, timeframe=timeframe)
    except MarketDataError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
