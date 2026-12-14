"""Data-grounded AI quantitative explanation generator."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List

import numpy as np
import pandas as pd

from backend.models.schemas import (
    AIAnalysisReport,
    FeatureImportanceItem,
    HorizonSummary,
    ModelEvaluationEntry,
)
from backend.utils.indicators import FEATURE_METADATA


def build_ai_analysis_report(
    ticker: str,
    enriched_df: pd.DataFrame,
    selected_model: ModelEvaluationEntry,
    all_models: List[ModelEvaluationEntry],
    horizons: Dict[str, HorizonSummary],
    feature_importance: List[FeatureImportanceItem],
) -> AIAnalysisReport:
    """
    Generate transparent, strictly data-grounded analysis using only computed
    historical metrics, technical indicators, and validated model outputs.
    """
    latest = enriched_df.iloc[-1]
    close_series = enriched_df["Close"]
    latest_close = float(latest["Close"])

    def _ret(days: int) -> float | None:
        if len(close_series) <= days:
            return None
        base = float(close_series.iloc[-1 - days])
        return ((latest_close / base) - 1.0) * 100.0 if base > 0 else None

    ret_30d = _ret(21)
    ret_90d = _ret(63)
    ret_1y = _ret(252)

    sma20 = float(latest["sma_20"]) if pd.notna(latest["sma_20"]) else None
    sma50 = float(latest["sma_50"]) if pd.notna(latest["sma_50"]) else None
    sma200 = float(latest["sma_200"]) if pd.notna(latest["sma_200"]) else None
    rsi14 = float(latest["rsi_14"]) if pd.notna(latest["rsi_14"]) else None
    macd = float(latest["macd"]) if pd.notna(latest["macd"]) else None
    macd_sig = float(latest["macd_signal"]) if pd.notna(latest["macd_signal"]) else None
    macd_hist = float(latest["macd_hist"]) if pd.notna(latest["macd_hist"]) else None
    bb_upper = float(latest["bb_upper"]) if pd.notna(latest["bb_upper"]) else None
    bb_lower = float(latest["bb_lower"]) if pd.notna(latest["bb_lower"]) else None

    log_ret = np.log(close_series / close_series.shift(1)).dropna()
    vol_20d = float(log_ret.tail(20).std() * np.sqrt(252) * 100.0) if len(log_ret) >= 20 else None

    avg_vol_20 = float(enriched_df["Volume"].tail(20).mean())
    vol_ratio = float(latest["Volume"]) / avg_vol_20 if avg_vol_20 > 0 else 1.0

    # 1. Trend summary
    trend_parts: List[str] = [f"{ticker} closed at ${latest_close:,.2f} on {enriched_df.index[-1].strftime('%Y-%m-%d')}."]
    if sma20 and sma50:
        if latest_close > sma20 > sma50:
            trend_parts.append(
                f"Price trades above both the 20-day SMA (${sma20:,.2f}) and 50-day SMA (${sma50:,.2f}), reflecting short-to-medium-term upward momentum."
            )
        elif latest_close < sma20 < sma50:
            trend_parts.append(
                f"Price sits below both the 20-day SMA (${sma20:,.2f}) and 50-day SMA (${sma50:,.2f}), indicating sustained downward pressure."
            )
        else:
            trend_parts.append(
                f"Price is oscillating between the 20-day SMA (${sma20:,.2f}) and 50-day SMA (${sma50:,.2f}), signaling a transitional or range-bound regime."
            )
    if sma50 and sma200:
        cross_label = "above" if sma50 > sma200 else "below"
        trend_parts.append(f"The 50-day SMA (${sma50:,.2f}) remains {cross_label} the 200-day SMA (${sma200:,.2f}).")
    if vol_20d is not None:
        trend_parts.append(f"20-day annualized realized volatility is {vol_20d:.1f}%.")

    # 2. Historical performance
    hi_52 = float(enriched_df["High"].tail(252).max())
    lo_52 = float(enriched_df["Low"].tail(252).min())
    range_pos = ((latest_close - lo_52) / (hi_52 - lo_52) * 100.0) if hi_52 > lo_52 else 50.0
    perf_bits = []
    if ret_30d is not None:
        perf_bits.append(f"30-day ({ret_30d:+.2f}%)")
    if ret_90d is not None:
        perf_bits.append(f"90-day ({ret_90d:+.2f}%)")
    if ret_1y is not None:
        perf_bits.append(f"1-year ({ret_1y:+.2f}%)")
    historical_performance = (
        f"Trailing total price changes across {', '.join(perf_bits)}. "
        f"Current price sits at the {range_pos:.0f}th percentile of its 52-week trading range (${lo_52:,.2f} – ${hi_52:,.2f})."
    )

    # 3. Technical indicator signals
    tech_signals: List[str] = []
    if rsi14 is not None:
        if rsi14 >= 70:
            rsi_state = "overbought territory (>=70), elevating mean-reversion pullback risk"
        elif rsi14 <= 30:
            rsi_state = "oversold territory (<=30), indicating stretched selling pressure"
        elif rsi14 >= 55:
            rsi_state = "constructive bullish momentum zone (55–70)"
        elif rsi14 <= 45:
            rsi_state = "soft bearish momentum zone (30–45)"
        else:
            rsi_state = "balanced neutral momentum (45–55)"
        tech_signals.append(f"RSI (14): {rsi14:.1f} — {rsi_state}.")

    if macd is not None and macd_sig is not None and macd_hist is not None:
        macd_dir = "bullish crossover (MACD above signal)" if macd > macd_sig else "bearish stance (MACD below signal)"
        tech_signals.append(
            f"MACD (12,26,9): {macd:.2f} vs Signal {macd_sig:.2f} (Histogram {macd_hist:+.2f}) — {macd_dir}."
        )

    if bb_upper is not None and bb_lower is not None and bb_upper > bb_lower:
        pct_b = (latest_close - bb_lower) / (bb_upper - bb_lower) * 100.0
        tech_signals.append(
            f"Bollinger Bands (20,2): ${bb_lower:,.2f} – ${bb_upper:,.2f} (price at {pct_b:.0f}% of band width)."
        )

    tech_signals.append(
        f"Volume Participation: Latest session volume was {vol_ratio:.2f}x the 20-day average ({int(avg_vol_20):,} shares)."
    )

    # 4. Predicted direction
    h1 = horizons.get("1d")
    h7 = horizons.get("7d")
    pred_parts: List[str] = []
    if h1 and h7:
        pred_parts.append(
            f"Selected model ({selected_model.model_name}, validation RMSE ${selected_model.validation.rmse:.2f}, "
            f"test directional accuracy {selected_model.test.directional_accuracy:.1f}%) projects a next-day target of "
            f"${h1.predicted_price:,.2f} ({h1.expected_change_pct:+.2f}%, {h1.trend}) and a 7-trading-day trajectory "
            f"to ${h7.predicted_price:,.2f} ({h7.expected_change_pct:+.2f}%, {h7.trend}; 95% interval ${h7.lower_95:,.2f}–${h7.upper_95:,.2f})."
        )
    non_baseline = [m for m in all_models if not m.is_baseline]
    baseline = next((m for m in all_models if m.model_key == "naive_persistence"), None)
    if baseline:
        delta_rmse = baseline.validation.rmse - selected_model.validation.rmse
        if delta_rmse > 0:
            pred_parts.append(
                f"On the out-of-sample validation slice, {selected_model.model_name} reduced RMSE by ${delta_rmse:.2f} relative to the naive persistence baseline (${baseline.validation.rmse:.2f})."
            )
        else:
            pred_parts.append(
                f"Note that daily equity noise is high: validation RMSE (${selected_model.validation.rmse:.2f}) tracks closely to the naive persistence benchmark (${baseline.validation.rmse:.2f}), underscoring low short-term signal-to-noise."
            )

    # 5. Key signals from feature importance
    key_signals: List[str] = []
    for item in feature_importance[:4]:
        meta_label = FEATURE_METADATA.get(item.feature, (item.label, item.category))[0]
        raw_val = latest.get(item.feature)
        val_txt = ""
        if raw_val is not None and pd.notna(raw_val):
            fval = float(raw_val)
            if "pct" in item.feature or "return" in item.feature or "dist_" in item.feature or "volatility" in item.feature:
                val_txt = f" (current reading: {fval * 100:+.2f}%)"
            else:
                val_txt = f" (current reading: {fval:.3f})"
        key_signals.append(
            f"{meta_label} [{item.category}] contributes {item.importance * 100:.1f}% of model feature weight{val_txt}."
        )

    # 6. Honest quantitative limitations
    limitations = [
        f"Return-space R² on the held-out test split is {selected_model.test.r2_return:.4f}: daily equity returns contain substantial stochastic noise that technical features alone cannot fully explain.",
        "Models ingest historical OHLCV price and volume data only; unscheduled earnings surprises, macroeconomic releases, and geopolitical shocks are outside the feature space.",
        "Multi-step forecasts (7D and especially 30D experimental) rely on recursive projections where single-step errors compound over time, reflected in the widening √h confidence cone.",
        "All forecasts are probabilistic research outputs and must not be treated as guaranteed financial outcomes or investment advice.",
    ]

    return AIAnalysisReport(
        trend_summary=" ".join(trend_parts),
        historical_performance=historical_performance,
        technical_signals=tech_signals,
        predicted_direction=" ".join(pred_parts),
        key_signals=key_signals,
        model_limitations=limitations,
        generated_from_timestamp=datetime.now(timezone.utc).isoformat(),
    )
