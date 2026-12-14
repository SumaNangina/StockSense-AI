"""Leakage-free technical indicators and ML feature engineering."""

from typing import Dict, List, Tuple

import numpy as np
import pandas as pd


FEATURE_METADATA: Dict[str, Tuple[str, str]] = {
    "log_return_1d": ("1-Day Log Return", "Returns"),
    "return_3d": ("3-Day Cumulative Return", "Returns"),
    "return_5d": ("5-Day Cumulative Return", "Returns"),
    "return_10d": ("10-Day Cumulative Return", "Returns"),
    "return_20d": ("20-Day Cumulative Return", "Returns"),
    "hl_range_pct": ("Intraday High-Low Range %", "Volatility"),
    "oc_return_pct": ("Open-to-Close Candle Return", "Price Action"),
    "gap_pct": ("Overnight Opening Gap %", "Price Action"),
    "dist_sma_10": ("Distance from 10D SMA", "Trend"),
    "dist_sma_20": ("Distance from 20D SMA", "Trend"),
    "dist_sma_50": ("Distance from 50D SMA", "Trend"),
    "dist_sma_200": ("Distance from 200D SMA", "Trend"),
    "sma_20_50_ratio": ("20D / 50D SMA Spread", "Trend"),
    "ema_12_26_spread": ("12D / 26D EMA Spread", "Trend"),
    "rsi_14": ("RSI (14-Day)", "Momentum"),
    "macd": ("MACD Line (12, 26)", "Momentum"),
    "macd_signal": ("MACD Signal (9)", "Momentum"),
    "macd_hist": ("MACD Histogram", "Momentum"),
    "roc_10": ("Rate of Change (10D)", "Momentum"),
    "stoch_k_14": ("Stochastic %K (14D)", "Momentum"),
    "bb_width": ("Bollinger Band Width (20D)", "Volatility"),
    "bb_pct_b": ("Bollinger Band %B", "Volatility"),
    "volatility_10d": ("10D Realized Volatility", "Volatility"),
    "volatility_20d": ("20D Realized Volatility", "Volatility"),
    "atr_pct": ("ATR (14D) % of Close", "Volatility"),
    "volume_ratio_20": ("Volume vs 20D Average", "Volume"),
    "obv_slope_5": ("OBV 5-Day Normalized Slope", "Volume"),
    "day_of_week_sin": ("Day-of-Week (Sin)", "Calendar"),
    "day_of_week_cos": ("Day-of-Week (Cos)", "Calendar"),
}

FEATURE_COLUMNS: List[str] = list(FEATURE_METADATA.keys())


def clean_ohlcv_dataframe(df: pd.DataFrame) -> Tuple[pd.DataFrame, int]:
    """Sort chronologically, coerce numeric OHLCV types, and handle missing bars."""
    if df.empty:
        return df.copy(), 0

    work = df.copy()
    if isinstance(work.columns, pd.MultiIndex):
        work.columns = [col[0] for col in work.columns]

    work = work.rename(columns={c: str(c).strip().title() for c in work.columns})
    work.index = pd.to_datetime(work.index).tz_localize(None)
    work = work.sort_index()
    work = work[~work.index.duplicated(keep="last")]

    required = ["Open", "High", "Low", "Close", "Volume"]
    for col in required:
        if col not in work.columns:
            work[col] = np.nan
        work[col] = pd.to_numeric(work[col], errors="coerce")

    missing_before = int(work[required].isna().sum().sum())
    work[["Open", "High", "Low", "Close"]] = work[["Open", "High", "Low", "Close"]].ffill()
    work["Volume"] = work["Volume"].fillna(0).clip(lower=0)
    work = work.dropna(subset=["Close"])
    work = work[work["Close"] > 0]
    return work, missing_before


def compute_chart_indicators(df: pd.DataFrame) -> pd.DataFrame:
    """Compute chart overlays and oscillators strictly from past/current prices."""
    work, _ = clean_ohlcv_dataframe(df)
    if work.empty:
        return work

    close = work["Close"]
    high = work["High"]
    low = work["Low"]

    work["sma_20"] = close.rolling(20, min_periods=20).mean()
    work["sma_50"] = close.rolling(50, min_periods=50).mean()
    work["sma_200"] = close.rolling(200, min_periods=200).mean()
    work["ema_12"] = close.ewm(span=12, adjust=False).mean()
    work["ema_26"] = close.ewm(span=26, adjust=False).mean()

    bb_std = close.rolling(20, min_periods=20).std(ddof=0)
    work["bb_middle"] = work["sma_20"]
    work["bb_upper"] = work["bb_middle"] + 2.0 * bb_std
    work["bb_lower"] = work["bb_middle"] - 2.0 * bb_std

    # Wilder RSI (14)
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = gain.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    rs = avg_gain / avg_loss.replace(0.0, np.nan)
    work["rsi_14"] = 100.0 - (100.0 / (1.0 + rs))
    work.loc[avg_loss == 0, "rsi_14"] = 100.0

    # MACD (12, 26, 9)
    work["macd"] = work["ema_12"] - work["ema_26"]
    work["macd_signal"] = work["macd"].ewm(span=9, adjust=False).mean()
    work["macd_hist"] = work["macd"] - work["macd_signal"]

    # ATR (14)
    prev_close = close.shift(1)
    tr = pd.concat(
        [
            high - low,
            (high - prev_close).abs(),
            (low - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    work["atr_14"] = tr.ewm(alpha=1 / 14, min_periods=14, adjust=False).mean()
    return work


def build_feature_matrix(df: pd.DataFrame, include_target: bool = True) -> pd.DataFrame:
    """
    Build strictly causal features at row t using only bars <= t.
    When include_target=True, creates target_log_return_1d = log(Close_{t+1} / Close_t).
    """
    work = compute_chart_indicators(df)
    if work.empty:
        return work

    close = work["Close"]
    open_p = work["Open"]
    high = work["High"]
    low = work["Low"]
    volume = work["Volume"]
    prev_close = close.shift(1)

    work["log_return_1d"] = np.log(close / prev_close)
    work["return_3d"] = close.pct_change(3)
    work["return_5d"] = close.pct_change(5)
    work["return_10d"] = close.pct_change(10)
    work["return_20d"] = close.pct_change(20)

    work["hl_range_pct"] = (high - low) / close.replace(0.0, np.nan)
    work["oc_return_pct"] = (close - open_p) / open_p.replace(0.0, np.nan)
    work["gap_pct"] = (open_p - prev_close) / prev_close.replace(0.0, np.nan)

    sma_10 = close.rolling(10, min_periods=10).mean()
    work["dist_sma_10"] = (close - sma_10) / sma_10.replace(0.0, np.nan)
    work["dist_sma_20"] = (close - work["sma_20"]) / work["sma_20"].replace(0.0, np.nan)
    work["dist_sma_50"] = (close - work["sma_50"]) / work["sma_50"].replace(0.0, np.nan)

    # For shorter histories (<200 bars), allow 100D fallback only when 200D isn't available yet
    sma_200_eff = work["sma_200"].fillna(close.rolling(100, min_periods=50).mean())
    work["dist_sma_200"] = (close - sma_200_eff) / sma_200_eff.replace(0.0, np.nan)
    work["sma_20_50_ratio"] = (work["sma_20"] - work["sma_50"]) / work["sma_50"].replace(0.0, np.nan)
    work["ema_12_26_spread"] = (work["ema_12"] - work["ema_26"]) / close.replace(0.0, np.nan)

    work["roc_10"] = close.pct_change(10)
    low_14 = low.rolling(14, min_periods=14).min()
    high_14 = high.rolling(14, min_periods=14).max()
    work["stoch_k_14"] = (close - low_14) / (high_14 - low_14).replace(0.0, np.nan)

    bb_span = work["bb_upper"] - work["bb_lower"]
    work["bb_width"] = bb_span / work["bb_middle"].replace(0.0, np.nan)
    work["bb_pct_b"] = (close - work["bb_lower"]) / bb_span.replace(0.0, np.nan)

    work["volatility_10d"] = work["log_return_1d"].rolling(10, min_periods=10).std() * np.sqrt(252)
    work["volatility_20d"] = work["log_return_1d"].rolling(20, min_periods=20).std() * np.sqrt(252)
    work["atr_pct"] = work["atr_14"] / close.replace(0.0, np.nan)

    vol_sma_20 = volume.rolling(20, min_periods=10).mean().replace(0.0, np.nan)
    work["volume_ratio_20"] = (volume / vol_sma_20).fillna(1.0).clip(0.0, 10.0)

    direction = np.sign(close.diff()).fillna(0.0)
    obv = (direction * volume).cumsum()
    obv_std = obv.rolling(20, min_periods=10).std().replace(0.0, np.nan)
    work["obv_slope_5"] = ((obv - obv.shift(5)) / obv_std).fillna(0.0).clip(-5.0, 5.0)

    dow = work.index.day_of_week
    work["day_of_week_sin"] = np.sin(2.0 * np.pi * dow / 5.0)
    work["day_of_week_cos"] = np.cos(2.0 * np.pi * dow / 5.0)

    if include_target:
        next_close = close.shift(-1)
        work["target_close_1d"] = next_close
        work["target_log_return_1d"] = np.log(next_close / close)

    work = work.replace([np.inf, -np.inf], np.nan)
    return work
