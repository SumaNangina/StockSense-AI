"""ML prediction, model comparison, and evaluation history endpoints."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from backend.database import get_db
from backend.models.schemas import PredictionResponse
from backend.services.market_data_service import MarketDataError
from backend.services.prediction_service import prediction_service

router = APIRouter(prefix="/api/predictions", tags=["AI Predictions"])


@router.get("/{ticker}", response_model=PredictionResponse)
def get_stock_predictions(
    ticker: str,
    model: str = Query(default="auto", pattern="^(auto|linear_ridge|random_forest|xgboost|lstm)$"),
    force_retrain: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> PredictionResponse:
    try:
        return prediction_service.get_or_run_prediction(
            db=db,
            ticker=ticker,
            preferred_model=model,
            force_retrain=force_retrain,
        )
    except MarketDataError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction pipeline error: {exc}") from exc


@router.get("/{ticker}/runs")
def get_prediction_runs(
    ticker: str,
    limit: int = Query(default=10, ge=1, le=50),
    db: Session = Depends(get_db),
) -> list:
    return prediction_service.list_recent_runs(db=db, ticker=ticker, limit=limit)
