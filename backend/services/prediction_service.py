"""Orchestrates ML prediction execution, persistence, and caching."""

from __future__ import annotations

import logging
import threading
from typing import Dict, List

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from backend.ml.pipeline import ml_pipeline
from backend.models.db_models import PredictionRun
from backend.models.schemas import (
    AIAnalysisReport,
    BacktestPoint,
    DataProvenance,
    DatasetOverview,
    FeatureImportanceItem,
    HorizonSummary,
    ModelEvaluationEntry,
    PredictionResponse,
)
from backend.services.market_data_service import MarketDataError, market_data_service
from backend.utils.indicators import FEATURE_COLUMNS, clean_ohlcv_dataframe

logger = logging.getLogger(__name__)


class PredictionService:
    """Runs and caches chronological ML model evaluations and forecasts."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._mem_predictions: Dict[str, PredictionResponse] = {}

    def get_or_run_prediction(
        self,
        db: Session,
        ticker: str,
        preferred_model: str = "auto",
        force_retrain: bool = False,
    ) -> PredictionResponse:
        symbol = ticker.strip().upper()
        model_pref = preferred_model.strip().lower() or "auto"

        raw_df, as_of = market_data_service.fetch_historical_ohlcv(symbol, period="5y")
        cache_key = f"{symbol}:{as_of}:{model_pref}"

        if not force_retrain:
            with self._lock:
                mem_hit = self._mem_predictions.get(cache_key)
                if mem_hit is not None:
                    return mem_hit.model_copy(update={"cached_run": True})

            # Check persisted PredictionRun in PostgreSQL/SQLite
            stmt = (
                select(PredictionRun)
                .where(PredictionRun.ticker == symbol, PredictionRun.data_as_of == as_of)
                .order_by(desc(PredictionRun.created_at))
            )
            recent_runs = db.scalars(stmt).all()
            for run in recent_runs:
                if model_pref == "auto" or run.selected_model == model_pref:
                    try:
                        restored = self._restore_from_db_run(run, raw_df)
                        with self._lock:
                            self._mem_predictions[cache_key] = restored
                        return restored
                    except Exception as exc:
                        logger.debug("Could not restore persisted prediction run: %s", exc)

        # Build provenance from latest bar
        status, delay_min, disclaimer = market_data_service._classify_data_status(
            raw_df.index[-1], "CLOSED"
        )
        provenance = DataProvenance(
            data_status=status,
            source="Yahoo Finance (yfinance)",
            as_of=as_of,
            delay_minutes=delay_min,
            market_state="Daily OHLCV",
            disclaimer=disclaimer,
        )

        result = ml_pipeline.run(
            ticker=symbol,
            raw_df=raw_df,
            provenance=provenance,
            preferred_model=model_pref,
        )

        # Persist run to database
        db_run = PredictionRun(
            ticker=symbol,
            selected_model=result.selected_model_key,
            data_as_of=result.data_as_of,
            train_rows=result.dataset.train_rows,
            val_rows=result.dataset.val_rows,
            test_rows=result.dataset.test_rows,
            metrics_json={
                "selection_reason": result.selection_reason,
                "dataset": result.dataset.model_dump(mode="json"),
                "models": [m.model_dump(mode="json") for m in result.models],
                "provenance": result.provenance.model_dump(mode="json"),
            },
            feature_importance_json=[f.model_dump(mode="json") for f in result.feature_importance],
            forecasts_json={k: v.model_dump(mode="json") for k, v in result.horizons.items()},
            backtest_json=[b.model_dump(mode="json") for b in result.backtest],
            analysis_json=result.analysis.model_dump(mode="json"),
        )
        db.add(db_run)
        db.commit()

        with self._lock:
            self._mem_predictions[cache_key] = result
            self._mem_predictions[f"{symbol}:{as_of}:{result.selected_model_key}"] = result

        return result

    def _restore_from_db_run(self, run: PredictionRun, raw_df) -> PredictionResponse:
        metrics_blob = run.metrics_json
        models = [ModelEvaluationEntry.model_validate(m) for m in metrics_blob["models"]]
        selected = next((m for m in models if m.is_selected), models[0])

        dataset_raw = metrics_blob.get("dataset")
        if dataset_raw:
            dataset = DatasetOverview.model_validate(dataset_raw)
        else:
            cleaned_df, _ = clean_ohlcv_dataframe(raw_df)
            dataset = DatasetOverview(
                ticker=run.ticker,
                start_date=cleaned_df.index[0].strftime("%Y-%m-%d"),
                end_date=run.data_as_of,
                total_raw_rows=len(cleaned_df),
                modeled_rows=run.train_rows + run.val_rows + run.test_rows,
                feature_count=len(FEATURE_COLUMNS),
                train_rows=run.train_rows,
                val_rows=run.val_rows,
                test_rows=run.test_rows,
                train_range="Train",
                val_range="Validation",
                test_range="Test",
                missing_values_handled=0,
                split_methodology="Strict chronological 70% Train / 15% Validation / 15% Test split.",
            )

        provenance_raw = metrics_blob.get("provenance")
        provenance = (
            DataProvenance.model_validate(provenance_raw)
            if provenance_raw
            else DataProvenance(
                data_status="historical_eod",
                source="Yahoo Finance (yfinance)",
                as_of=run.data_as_of,
                market_state="Daily OHLCV",
                disclaimer="Restored from persisted evaluation run.",
            )
        )

        return PredictionResponse(
            ticker=run.ticker,
            selected_model_key=run.selected_model,
            selected_model_name=selected.model_name,
            selection_reason=metrics_blob.get("selection_reason", ""),
            data_as_of=run.data_as_of,
            provenance=provenance,
            dataset=dataset,
            horizons={k: HorizonSummary.model_validate(v) for k, v in run.forecasts_json.items()},
            models=models,
            feature_importance=[
                FeatureImportanceItem.model_validate(f) for f in run.feature_importance_json
            ],
            backtest=[BacktestPoint.model_validate(b) for b in run.backtest_json],
            analysis=AIAnalysisReport.model_validate(run.analysis_json),
            cached_run=True,
        )

    def list_recent_runs(self, db: Session, ticker: str, limit: int = 10) -> List[dict]:
        symbol = ticker.strip().upper()
        stmt = (
            select(PredictionRun)
            .where(PredictionRun.ticker == symbol)
            .order_by(desc(PredictionRun.created_at))
            .limit(limit)
        )
        runs = db.scalars(stmt).all()
        return [
            {
                "id": r.id,
                "ticker": r.ticker,
                "selected_model": r.selected_model,
                "data_as_of": r.data_as_of,
                "train_rows": r.train_rows,
                "val_rows": r.val_rows,
                "test_rows": r.test_rows,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in runs
        ]


prediction_service = PredictionService()
