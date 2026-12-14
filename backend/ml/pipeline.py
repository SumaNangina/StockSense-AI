"""End-to-end chronological ML training, evaluation, and forecasting pipeline."""

from __future__ import annotations

import logging
import time
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.preprocessing import StandardScaler
from xgboost import XGBRegressor

from backend.config import get_settings
from backend.ml.analysis_engine import build_ai_analysis_report
from backend.ml.lstm_model import LSTMSequenceWrapper
from backend.models.schemas import (
    BacktestPoint,
    DataProvenance,
    DatasetOverview,
    FeatureImportanceItem,
    ForecastPoint,
    HorizonSummary,
    ModelEvaluationEntry,
    PredictionResponse,
    SplitMetrics,
)
from backend.utils.indicators import (
    FEATURE_COLUMNS,
    FEATURE_METADATA,
    build_feature_matrix,
    clean_ohlcv_dataframe,
)

logger = logging.getLogger(__name__)


def _compute_split_metrics(
    actual_prices: np.ndarray,
    pred_prices: np.ndarray,
    prev_prices: np.ndarray,
    actual_returns: np.ndarray,
    pred_returns: np.ndarray,
) -> SplitMetrics:
    mae = float(mean_absolute_error(actual_prices, pred_prices))
    rmse = float(np.sqrt(mean_squared_error(actual_prices, pred_prices)))
    denom = np.where(actual_prices > 0, actual_prices, 1.0)
    mape = float(np.mean(np.abs((actual_prices - pred_prices) / denom)) * 100.0)
    r2_p = float(r2_score(actual_prices, pred_prices)) if len(actual_prices) > 1 else 0.0
    r2_r = float(r2_score(actual_returns, pred_returns)) if len(actual_returns) > 1 else 0.0

    # Directional accuracy: did model sign of predicted return match actual return sign?
    actual_dir = np.sign(actual_prices - prev_prices)
    pred_dir = np.sign(pred_prices - prev_prices)
    non_flat = actual_dir != 0
    if np.any(non_flat):
        dir_acc = float(np.mean(actual_dir[non_flat] == pred_dir[non_flat]) * 100.0)
    else:
        dir_acc = 50.0

    return SplitMetrics(
        mae=round(mae, 3),
        rmse=round(rmse, 3),
        mape=round(mape, 3),
        r2_price=round(r2_p, 4),
        r2_return=round(r2_r, 4),
        directional_accuracy=round(dir_acc, 2),
    )


def _classify_trend(expected_pct: float, horizon_days: int) -> str:
    threshold = 0.35 if horizon_days == 1 else (0.9 if horizon_days <= 7 else 1.8)
    if expected_pct >= threshold:
        return "Bullish"
    if expected_pct <= -threshold:
        return "Bearish"
    return "Neutral"


def _future_trading_dates(last_date: pd.Timestamp, steps: int) -> List[str]:
    dates = pd.bdate_range(start=last_date + pd.Timedelta(days=1), periods=steps)
    return [d.strftime("%Y-%m-%d") for d in dates]


class StockMLPipeline:
    """
    Leakage-free chronological ML pipeline comparing Baselines, Ridge Linear Regression,
    Random Forest, XGBoost, and a PyTorch LSTM neural network.
    """

    SEQ_LEN = 20

    def run(
        self,
        ticker: str,
        raw_df: pd.DataFrame,
        provenance: DataProvenance,
        preferred_model: str = "auto",
    ) -> PredictionResponse:
        symbol = ticker.strip().upper()
        cleaned_df, missing_handled = clean_ohlcv_dataframe(raw_df)
        featured = build_feature_matrix(cleaned_df, include_target=True)

        model_df = featured.dropna(subset=FEATURE_COLUMNS + ["target_log_return_1d", "target_close_1d"]).copy()
        n = len(model_df)
        if n < 200:
            raise ValueError(
                f"Insufficient historical bars for '{symbol}' after indicator warm-up ({n} rows; minimum 200 required)."
            )

        # Strict chronological split: 70% Train / 15% Validation / 15% Test
        train_end = int(n * 0.70)
        val_end = int(n * 0.85)
        if train_end < 120 or (val_end - train_end) < 25 or (n - val_end) < 25:
            raise ValueError(f"Insufficient split sample sizes for '{symbol}' ({n} total rows).")

        train_df = model_df.iloc[:train_end]
        val_df = model_df.iloc[train_end:val_end]
        test_df = model_df.iloc[val_end:]

        X_train_raw = train_df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
        y_train = train_df["target_log_return_1d"].to_numpy(dtype=np.float64)

        X_val_raw = val_df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
        y_val = val_df["target_log_return_1d"].to_numpy(dtype=np.float64)

        X_test_raw = test_df[FEATURE_COLUMNS].to_numpy(dtype=np.float64)
        y_test = test_df["target_log_return_1d"].to_numpy(dtype=np.float64)

        # Fit scaler strictly on training split to prevent data leakage
        scaler = StandardScaler()
        X_train = scaler.fit_transform(X_train_raw)
        X_val = scaler.transform(X_val_raw)
        X_test = scaler.transform(X_test_raw)

        # Return clipping bounds derived purely from training return distribution
        ret_std = float(np.std(y_train))
        max_abs_ret = float(max(0.03, min(0.12, 3.0 * ret_std)))

        prev_val = val_df["Close"].to_numpy(dtype=np.float64)
        act_val = val_df["target_close_1d"].to_numpy(dtype=np.float64)

        prev_test = test_df["Close"].to_numpy(dtype=np.float64)
        act_test = test_df["target_close_1d"].to_numpy(dtype=np.float64)

        evaluations: List[ModelEvaluationEntry] = []
        val_return_preds: Dict[str, np.ndarray] = {}
        test_return_preds: Dict[str, np.ndarray] = {}
        trained_objects: Dict[str, Any] = {}
        feature_weights_map: Dict[str, np.ndarray] = {}

        # 1. Baseline A: Naive Persistence (predict 0 return -> P_{t+1} = P_t)
        t0 = time.perf_counter()
        naive_val_ret = np.zeros_like(y_val)
        naive_test_ret = np.zeros_like(y_test)
        val_return_preds["naive_persistence"] = naive_val_ret
        test_return_preds["naive_persistence"] = naive_test_ret
        evaluations.append(
            ModelEvaluationEntry(
                model_key="naive_persistence",
                model_name="Naive Persistence (Baseline)",
                family="Baseline",
                is_baseline=True,
                validation=_compute_split_metrics(act_val, prev_val, prev_val, y_val, naive_val_ret),
                test=_compute_split_metrics(act_test, prev_test, prev_test, y_test, naive_test_ret),
                train_time_ms=round((time.perf_counter() - t0) * 1000, 2),
                notes="Random-walk benchmark assuming tomorrow's close equals today's close.",
            )
        )

        # 2. Baseline B: 5-Day Moving Average Drift
        t0 = time.perf_counter()
        ma5_val_ret = np.clip(val_df["return_5d"].to_numpy(dtype=np.float64) / 5.0 * 0.25, -max_abs_ret, max_abs_ret)
        ma5_test_ret = np.clip(test_df["return_5d"].to_numpy(dtype=np.float64) / 5.0 * 0.25, -max_abs_ret, max_abs_ret)
        val_return_preds["ma5_drift"] = ma5_val_ret
        test_return_preds["ma5_drift"] = ma5_test_ret
        evaluations.append(
            ModelEvaluationEntry(
                model_key="ma5_drift",
                model_name="5-Day Drift (Baseline)",
                family="Baseline",
                is_baseline=True,
                validation=_compute_split_metrics(
                    act_val, prev_val * np.exp(ma5_val_ret), prev_val, y_val, ma5_val_ret
                ),
                test=_compute_split_metrics(
                    act_test, prev_test * np.exp(ma5_test_ret), prev_test, y_test, ma5_test_ret
                ),
                train_time_ms=round((time.perf_counter() - t0) * 1000, 2),
                notes="Simple damped 5-day return extrapolation benchmark.",
            )
        )

        # 3. Linear Regression (Ridge L2 Regularized)
        t0 = time.perf_counter()
        ridge = Ridge(alpha=25.0, random_state=42)
        ridge.fit(X_train, y_train)
        ridge_val_ret = np.clip(ridge.predict(X_val), -max_abs_ret, max_abs_ret)
        ridge_test_ret = np.clip(ridge.predict(X_test), -max_abs_ret, max_abs_ret)
        trained_objects["linear_ridge"] = ridge
        val_return_preds["linear_ridge"] = ridge_val_ret
        test_return_preds["linear_ridge"] = ridge_test_ret
        abs_coef = np.abs(ridge.coef_)
        feature_weights_map["linear_ridge"] = abs_coef / max(float(abs_coef.sum()), 1e-12)
        evaluations.append(
            ModelEvaluationEntry(
                model_key="linear_ridge",
                model_name="Linear Regression (Ridge L2)",
                family="Linear Model",
                validation=_compute_split_metrics(
                    act_val, prev_val * np.exp(ridge_val_ret), prev_val, y_val, ridge_val_ret
                ),
                test=_compute_split_metrics(
                    act_test, prev_test * np.exp(ridge_test_ret), prev_test, y_test, ridge_test_ret
                ),
                train_time_ms=round((time.perf_counter() - t0) * 1000, 2),
                notes="L2-regularized linear return model over standardized causal technical features.",
            )
        )

        # 4. Random Forest Regressor
        t0 = time.perf_counter()
        rf = RandomForestRegressor(
            n_estimators=180,
            max_depth=6,
            min_samples_leaf=14,
            max_features=0.6,
            random_state=42,
            n_jobs=-1,
        )
        rf.fit(X_train, y_train)
        rf_val_ret = np.clip(rf.predict(X_val), -max_abs_ret, max_abs_ret)
        rf_test_ret = np.clip(rf.predict(X_test), -max_abs_ret, max_abs_ret)
        trained_objects["random_forest"] = rf
        val_return_preds["random_forest"] = rf_val_ret
        test_return_preds["random_forest"] = rf_test_ret
        rf_imp = np.asarray(rf.feature_importances_, dtype=np.float64)
        feature_weights_map["random_forest"] = rf_imp / max(float(rf_imp.sum()), 1e-12)
        evaluations.append(
            ModelEvaluationEntry(
                model_key="random_forest",
                model_name="Random Forest Regressor",
                family="Tree Ensemble",
                validation=_compute_split_metrics(
                    act_val, prev_val * np.exp(rf_val_ret), prev_val, y_val, rf_val_ret
                ),
                test=_compute_split_metrics(
                    act_test, prev_test * np.exp(rf_test_ret), prev_test, y_test, rf_test_ret
                ),
                train_time_ms=round((time.perf_counter() - t0) * 1000, 2),
                notes="Depth-constrained bagging ensemble capturing non-linear indicator interactions.",
            )
        )

        # 5. XGBoost Regressor with chronological validation early stopping
        t0 = time.perf_counter()
        xgb = XGBRegressor(
            n_estimators=260,
            max_depth=4,
            learning_rate=0.03,
            subsample=0.8,
            colsample_bytree=0.7,
            reg_alpha=0.1,
            reg_lambda=2.5,
            min_child_weight=8,
            early_stopping_rounds=25,
            eval_metric="rmse",
            random_state=42,
            n_jobs=4,
        )
        xgb.fit(X_train, y_train, eval_set=[(X_val, y_val)], verbose=False)
        xgb_val_ret = np.clip(xgb.predict(X_val), -max_abs_ret, max_abs_ret)
        xgb_test_ret = np.clip(xgb.predict(X_test), -max_abs_ret, max_abs_ret)
        trained_objects["xgboost"] = xgb
        val_return_preds["xgboost"] = xgb_val_ret
        test_return_preds["xgboost"] = xgb_test_ret
        xgb_imp = np.asarray(xgb.feature_importances_, dtype=np.float64)
        feature_weights_map["xgboost"] = xgb_imp / max(float(xgb_imp.sum()), 1e-12)
        evaluations.append(
            ModelEvaluationEntry(
                model_key="xgboost",
                model_name="XGBoost Regressor",
                family="Gradient Boosting",
                validation=_compute_split_metrics(
                    act_val, prev_val * np.exp(xgb_val_ret), prev_val, y_val, xgb_val_ret
                ),
                test=_compute_split_metrics(
                    act_test, prev_test * np.exp(xgb_test_ret), prev_test, y_test, xgb_test_ret
                ),
                train_time_ms=round((time.perf_counter() - t0) * 1000, 2),
                notes="Gradient boosted trees regularized with L1/L2 penalties and validation early stopping.",
            )
        )

        # 6. PyTorch LSTM Sequence Neural Network
        t0 = time.perf_counter()
        lstm = LSTMSequenceWrapper(seq_len=self.SEQ_LEN, epochs=35)
        ctx_offset = self.SEQ_LEN - 1
        X_val_ctx = np.vstack([X_train[-ctx_offset:], X_val])
        y_val_ctx = np.concatenate([y_train[-ctx_offset:], y_val])
        lstm_ok = lstm.fit(X_train, y_train, X_val_ctx, y_val_ctx, val_len=len(X_val))

        if lstm_ok:
            lstm_val_ret = np.clip(lstm.predict_from_context(X_val_ctx, len(X_val)), -max_abs_ret, max_abs_ret)
            X_test_ctx = np.vstack([X_val[-ctx_offset:], X_test])
            lstm_test_ret = np.clip(lstm.predict_from_context(X_test_ctx, len(X_test)), -max_abs_ret, max_abs_ret)
            trained_objects["lstm"] = lstm
            val_return_preds["lstm"] = lstm_val_ret
            test_return_preds["lstm"] = lstm_test_ret
            feature_weights_map["lstm"] = (
                lstm.feature_saliency
                if lstm.feature_saliency is not None
                else feature_weights_map["xgboost"]
            )
            evaluations.append(
                ModelEvaluationEntry(
                    model_key="lstm",
                    model_name="LSTM Neural Network",
                    family="Deep Learning (PyTorch)",
                    validation=_compute_split_metrics(
                        act_val, prev_val * np.exp(lstm_val_ret), prev_val, y_val, lstm_val_ret
                    ),
                    test=_compute_split_metrics(
                        act_test, prev_test * np.exp(lstm_test_ret), prev_test, y_test, lstm_test_ret
                    ),
                    train_time_ms=round((time.perf_counter() - t0) * 1000, 2),
                    notes="2-layer PyTorch LSTM ingesting 20-day standardized feature sequences.",
                )
            )

        # Select best ML model based on Validation RMSE (never test set!)
        candidate_models = [m for m in evaluations if not m.is_baseline]
        best_auto = min(candidate_models, key=lambda m: (m.validation.rmse, -m.validation.directional_accuracy))

        if preferred_model in trained_objects:
            selected_entry = next(m for m in evaluations if m.model_key == preferred_model)
            selection_reason = (
                f"User selected {selected_entry.model_name} (Validation RMSE ${selected_entry.validation.rmse:.2f}, "
                f"Validation Directional Accuracy {selected_entry.validation.directional_accuracy:.1f}%)."
            )
        else:
            selected_entry = best_auto
            naive_rmse = evaluations[0].validation.rmse
            selection_reason = (
                f"Auto-selected {selected_entry.model_name} via lowest out-of-sample Validation RMSE "
                f"(${selected_entry.validation.rmse:.2f} vs Naive Baseline ${naive_rmse:.2f}) and "
                f"{selected_entry.validation.directional_accuracy:.1f}% validation directional accuracy."
            )

        selected_entry.is_selected = True
        sel_key = selected_entry.model_key
        sel_model = trained_objects[sel_key]

        # Calibrate uncertainty sigma from validation log-return residuals
        val_residuals = y_val - val_return_preds[sel_key]
        sigma_val = float(max(np.std(val_residuals), 0.005))

        # Persist best model bundle on disk for reproducibility
        self._save_artifact(symbol, sel_key, sel_model, scaler, selected_entry)

        # Build recursive multi-horizon forecasts (1D, 7D, 30D experimental)
        latest_featured = build_feature_matrix(cleaned_df, include_target=False)
        horizons = self._generate_horizons(
            cleaned_df=cleaned_df,
            latest_featured=latest_featured,
            model_key=sel_key,
            model_obj=sel_model,
            scaler=scaler,
            sigma_val=sigma_val,
            max_abs_ret=max_abs_ret,
        )

        # Feature importance ranked list
        weights = feature_weights_map.get(sel_key, feature_weights_map["xgboost"])
        importance_items = [
            FeatureImportanceItem(
                feature=feat,
                label=FEATURE_METADATA[feat][0],
                category=FEATURE_METADATA[feat][1],
                importance=round(float(w), 4),
            )
            for feat, w in zip(FEATURE_COLUMNS, weights)
        ]
        importance_items.sort(key=lambda x: x.importance, reverse=True)

        # Combined out-of-sample backtest trace (Validation + Test)
        backtest: List[BacktestPoint] = []
        for idx_dt, prev_p, act_p, p_ret in zip(
            val_df.index, prev_val, act_val, val_return_preds[sel_key]
        ):
            pred_p = float(prev_p * np.exp(p_ret))
            backtest.append(
                BacktestPoint(
                    date=idx_dt.strftime("%Y-%m-%d"),
                    actual_price=round(float(act_p), 2),
                    predicted_price=round(pred_p, 2),
                    baseline_price=round(float(prev_p), 2),
                    residual=round(float(act_p - pred_p), 2),
                    split="validation",
                )
            )
        for idx_dt, prev_p, act_p, p_ret in zip(
            test_df.index, prev_test, act_test, test_return_preds[sel_key]
        ):
            pred_p = float(prev_p * np.exp(p_ret))
            backtest.append(
                BacktestPoint(
                    date=idx_dt.strftime("%Y-%m-%d"),
                    actual_price=round(float(act_p), 2),
                    predicted_price=round(pred_p, 2),
                    baseline_price=round(float(prev_p), 2),
                    residual=round(float(act_p - pred_p), 2),
                    split="test",
                )
            )

        dataset_overview = DatasetOverview(
            ticker=symbol,
            start_date=cleaned_df.index[0].strftime("%Y-%m-%d"),
            end_date=cleaned_df.index[-1].strftime("%Y-%m-%d"),
            total_raw_rows=len(cleaned_df),
            modeled_rows=n,
            feature_count=len(FEATURE_COLUMNS),
            train_rows=len(train_df),
            val_rows=len(val_df),
            test_rows=len(test_df),
            train_range=f"{train_df.index[0].strftime('%Y-%m-%d')} → {train_df.index[-1].strftime('%Y-%m-%d')}",
            val_range=f"{val_df.index[0].strftime('%Y-%m-%d')} → {val_df.index[-1].strftime('%Y-%m-%d')}",
            test_range=f"{test_df.index[0].strftime('%Y-%m-%d')} → {test_df.index[-1].strftime('%Y-%m-%d')}",
            missing_values_handled=missing_handled,
            split_methodology="Strict chronological 70% Train / 15% Validation / 15% Test split with Train-only StandardScaler fit.",
        )

        analysis = build_ai_analysis_report(
            ticker=symbol,
            enriched_df=latest_featured,
            selected_model=selected_entry,
            all_models=evaluations,
            horizons=horizons,
            feature_importance=importance_items,
        )

        return PredictionResponse(
            ticker=symbol,
            selected_model_key=sel_key,
            selected_model_name=selected_entry.model_name,
            selection_reason=selection_reason,
            data_as_of=cleaned_df.index[-1].strftime("%Y-%m-%d"),
            provenance=provenance,
            dataset=dataset_overview,
            horizons=horizons,
            models=evaluations,
            feature_importance=importance_items,
            backtest=backtest,
            analysis=analysis,
            cached_run=False,
        )

    def _generate_horizons(
        self,
        cleaned_df: pd.DataFrame,
        latest_featured: pd.DataFrame,
        model_key: str,
        model_obj: Any,
        scaler: StandardScaler,
        sigma_val: float,
        max_abs_ret: float,
    ) -> Dict[str, HorizonSummary]:
        work_ohlcv = cleaned_df.tail(260).copy()
        current_price = float(work_ohlcv["Close"].iloc[-1])
        last_date = work_ohlcv.index[-1]
        avg_vol = float(work_ohlcv["Volume"].tail(20).mean())
        future_dates = _future_trading_dates(last_date, 30)

        trajectory_all: List[ForecastPoint] = []
        sim_price = current_price

        for step in range(1, 31):
            feat_df = build_feature_matrix(work_ohlcv, include_target=False)
            valid_feat = feat_df.dropna(subset=FEATURE_COLUMNS)
            X_scaled = scaler.transform(valid_feat[FEATURE_COLUMNS].to_numpy(dtype=np.float64))

            if model_key == "lstm":
                raw_ret = float(model_obj.predict_next(X_scaled))
            else:
                raw_ret = float(model_obj.predict(X_scaled[-1:])[0])

            # Mild exponential damping on longer recursive steps to prevent runaway compounding
            damping = 1.0 if step <= 5 else (0.94 ** (step - 5))
            pred_ret = float(np.clip(raw_ret * damping, -max_abs_ret, max_abs_ret))
            sim_price = float(sim_price * np.exp(pred_ret))

            # Calibrated log-normal uncertainty bands expanding with sqrt(horizon)
            h_sigma = sigma_val * np.sqrt(step)
            lower_68 = sim_price * float(np.exp(-1.0 * h_sigma))
            upper_68 = sim_price * float(np.exp(+1.0 * h_sigma))
            lower_95 = sim_price * float(np.exp(-1.96 * h_sigma))
            upper_95 = sim_price * float(np.exp(+1.96 * h_sigma))
            cum_ret_pct = ((sim_price / current_price) - 1.0) * 100.0

            trajectory_all.append(
                ForecastPoint(
                    date=future_dates[step - 1],
                    trading_day=step,
                    predicted_price=round(sim_price, 2),
                    lower_68=round(lower_68, 2),
                    upper_68=round(upper_68, 2),
                    lower_95=round(lower_95, 2),
                    upper_95=round(upper_95, 2),
                    predicted_return_pct=round(cum_ret_pct, 2),
                )
            )

            next_dt = pd.Timestamp(future_dates[step - 1])
            new_row = pd.DataFrame(
                {
                    "Open": [sim_price],
                    "High": [sim_price * 1.004],
                    "Low": [sim_price * 0.996],
                    "Close": [sim_price],
                    "Volume": [avg_vol],
                },
                index=[next_dt],
            )
            work_ohlcv = pd.concat([work_ohlcv, new_row]).iloc[-260:]

        def _summarize(days: int, label: str, experimental: bool, note: str) -> HorizonSummary:
            sub = trajectory_all[:days]
            end_pt = sub[-1]
            chg = end_pt.predicted_price - current_price
            chg_pct = (chg / current_price) * 100.0 if current_price else 0.0
            return HorizonSummary(
                horizon_days=days,
                label=label,
                experimental=experimental,
                target_date=end_pt.date,
                current_price=round(current_price, 2),
                predicted_price=end_pt.predicted_price,
                expected_change=round(chg, 2),
                expected_change_pct=round(chg_pct, 2),
                lower_95=end_pt.lower_95,
                upper_95=end_pt.upper_95,
                trend=_classify_trend(chg_pct, days),
                confidence_note=note,
                trajectory=sub,
            )

        return {
            "1d": _summarize(
                1,
                "Next Trading Day",
                False,
                f"Calibrated from validation residual σ = {sigma_val * 100:.2f}% daily.",
            ),
            "7d": _summarize(
                7,
                "7-Day Forecast",
                False,
                "Recursive 7-session projection with √h expanding residual intervals.",
            ),
            "30d": _summarize(
                30,
                "30-Day Experimental Forecast",
                True,
                "Experimental trajectory: recursive multi-step error compounds significantly over 30 sessions.",
            ),
        }

    def _save_artifact(
        self,
        ticker: str,
        model_key: str,
        model_obj: Any,
        scaler: StandardScaler,
        eval_entry: ModelEvaluationEntry,
    ) -> None:
        try:
            settings = get_settings()
            out_dir = Path(settings.model_artifact_dir)
            out_dir.mkdir(parents=True, exist_ok=True)
            if model_key == "lstm":
                # Save scaler and metadata for PyTorch model
                joblib.dump({"scaler": scaler, "eval": eval_entry.model_dump()}, out_dir / f"{ticker}_{model_key}.joblib")
            else:
                joblib.dump(
                    {"model": model_obj, "scaler": scaler, "eval": eval_entry.model_dump()},
                    out_dir / f"{ticker}_{model_key}.joblib",
                )
        except Exception as exc:
            logger.debug("Skipping artifact write for %s: %s", ticker, exc)


ml_pipeline = StockMLPipeline()
