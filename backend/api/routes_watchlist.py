"""Watchlist CRUD endpoints with live/delayed quote enrichment."""

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.db_models import WatchlistItem
from backend.models.schemas import (
    WatchlistItemCreate,
    WatchlistItemResponse,
    WatchlistItemUpdate,
)
from backend.services.market_data_service import (
    TRACKED_UNIVERSE,
    MarketDataError,
    market_data_service,
)

router = APIRouter(prefix="/api/watchlist", tags=["Watchlist"])


def _seed_default_watchlist_if_empty(db: Session) -> None:
    count = db.query(WatchlistItem).count()
    if count == 0:
        defaults = [
            ("AAPL", "Core large-cap benchmark position."),
            ("NVDA", "Semiconductor & AI infrastructure momentum leader."),
            ("MSFT", "Cloud & enterprise compounder."),
            ("SPY", "Broad S&P 500 ETF benchmark."),
        ]
        for sym, note in defaults:
            meta = TRACKED_UNIVERSE.get(sym, {})
            db.add(
                WatchlistItem(
                    ticker=sym,
                    display_name=meta.get("name", "SPDR S&P 500 ETF Trust" if sym == "SPY" else sym),
                    sector=meta.get("sector", "Index ETF" if sym == "SPY" else "Equities"),
                    notes=note,
                )
            )
        db.commit()


@router.get("", response_model=List[WatchlistItemResponse])
def list_watchlist(db: Session = Depends(get_db)) -> List[WatchlistItemResponse]:
    _seed_default_watchlist_if_empty(db)
    items = db.scalars(select(WatchlistItem).order_by(WatchlistItem.created_at.desc())).all()
    quotes = market_data_service.get_quotes_for_tickers([item.ticker for item in items])

    response: List[WatchlistItemResponse] = []
    for item in items:
        q = quotes.get(item.ticker)
        response.append(
            WatchlistItemResponse(
                id=item.id,
                ticker=item.ticker,
                display_name=q.name if q else (item.display_name or item.ticker),
                sector=q.sector if q else (item.sector or "Equities"),
                notes=item.notes,
                target_price=item.target_price,
                alert_direction=item.alert_direction,
                created_at=item.created_at,
                updated_at=item.updated_at,
                quote=q,
            )
        )
    return response


@router.post("", response_model=WatchlistItemResponse, status_code=status.HTTP_201_CREATED)
def add_to_watchlist(
    payload: WatchlistItemCreate, db: Session = Depends(get_db)
) -> WatchlistItemResponse:
    existing = db.scalar(select(WatchlistItem).where(WatchlistItem.ticker == payload.ticker))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{payload.ticker} is already in your watchlist.",
        )

    # Validate ticker against real market data
    try:
        detail = market_data_service.get_stock_detail(payload.ticker)
        quote = detail.quote
    except MarketDataError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    item = WatchlistItem(
        ticker=payload.ticker,
        display_name=quote.name,
        sector=quote.sector,
        notes=payload.notes,
        target_price=payload.target_price,
        alert_direction=payload.alert_direction,
    )
    db.add(item)
    db.commit()
    db.refresh(item)

    return WatchlistItemResponse(
        id=item.id,
        ticker=item.ticker,
        display_name=item.display_name,
        sector=item.sector,
        notes=item.notes,
        target_price=item.target_price,
        alert_direction=item.alert_direction,
        created_at=item.created_at,
        updated_at=item.updated_at,
        quote=quote,
    )


@router.patch("/{ticker}", response_model=WatchlistItemResponse)
def update_watchlist_item(
    ticker: str, payload: WatchlistItemUpdate, db: Session = Depends(get_db)
) -> WatchlistItemResponse:
    symbol = ticker.strip().upper()
    item = db.scalar(select(WatchlistItem).where(WatchlistItem.ticker == symbol))
    if item is None:
        raise HTTPException(status_code=404, detail=f"{symbol} is not in your watchlist.")

    if payload.notes is not None:
        item.notes = payload.notes
    if payload.target_price is not None:
        item.target_price = payload.target_price
    if payload.alert_direction is not None:
        item.alert_direction = payload.alert_direction

    db.commit()
    db.refresh(item)

    quotes = market_data_service.get_quotes_for_tickers([symbol])
    return WatchlistItemResponse(
        id=item.id,
        ticker=item.ticker,
        display_name=item.display_name,
        sector=item.sector,
        notes=item.notes,
        target_price=item.target_price,
        alert_direction=item.alert_direction,
        created_at=item.created_at,
        updated_at=item.updated_at,
        quote=quotes.get(symbol),
    )


@router.delete("/{ticker}", status_code=status.HTTP_204_NO_CONTENT)
def remove_from_watchlist(ticker: str, db: Session = Depends(get_db)) -> None:
    symbol = ticker.strip().upper()
    item = db.scalar(select(WatchlistItem).where(WatchlistItem.ticker == symbol))
    if item is None:
        raise HTTPException(status_code=404, detail=f"{symbol} is not in your watchlist.")
    db.delete(item)
    db.commit()
