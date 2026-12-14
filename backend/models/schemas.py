"""Pydantic v2 request and response schemas."""

from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


DataStatusType = Literal[
    "delayed_quote",
    "market_closed_last",
    "historical_eod",
    "cached_snapshot",
]


class DataProvenance(BaseModel):
    """Explicit transparency metadata for market data freshness."""

    data_status: DataStatusType
    source: str
    as_of: str
    delay_minutes: Optional[int] = None
    market_state: str = "UNKNOWN"
    disclaimer: str


class IndexQuote(BaseModel):
    symbol: str
    name: str
    price: float
    change: float
    change_percent: float
    previous_close: float
    sparkline: List[float] = Field(default_factory=list)
    data_status: DataStatusType
    as_of: str


class StockQuote(BaseModel):
    ticker: str
    name: str
    sector: str = "Equities"
    exchange: str = "US"
    currency: str = "USD"
    price: float
    change: float
    change_percent: float
    previous_close: float
    open_price: Optional[float] = None
    day_high: Optional[float] = None
    day_low: Optional[float] = None
    volume: int = 0
    avg_volume: Optional[int] = None
    market_cap: Optional[float] = None
    fifty_two_week_high: Optional[float] = None
    fifty_two_week_low: Optional[float] = None
    pe_ratio: Optional[float] = None
    sparkline: List[float] = Field(default_factory=list)
    data_status: DataStatusType
    market_state: str = "UNKNOWN"
    as_of: str


class MarketOverviewResponse(BaseModel):
    provenance: DataProvenance
    indices: List[IndexQuote]
    top_gainers: List[StockQuote]
    top_losers: List[StockQuote]
    most_active: List[StockQuote]
    universe: List[StockQuote]


class StockExplorerResponse(BaseModel):
    provenance: DataProvenance
    total: int
    sectors: List[str]
    stocks: List[StockQuote]


class StockSearchResult(BaseModel):
    ticker: str
    name: str
    exchange: str = ""
    sector: str = ""
    quote_type: str = "EQUITY"


class OHLCVBar(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: int
    sma_20: Optional[float] = None
    sma_50: Optional[float] = None
    sma_200: Optional[float] = None
    ema_12: Optional[float] = None
    ema_26: Optional[float] = None
    bb_upper: Optional[float] = None
    bb_middle: Optional[float] = None
    bb_lower: Optional[float] = None
    rsi_14: Optional[float] = None
    macd: Optional[float] = None
    macd_signal: Optional[float] = None
    macd_hist: Optional[float] = None


class StockHistoryResponse(BaseModel):
    ticker: str
    timeframe: str
    interval: str
    provenance: DataProvenance
    bars: List[OHLCVBar]


class StockFundamentals(BaseModel):
    ticker: str
    name: str
    sector: str
    industry: str
    exchange: str
    currency: str
    website: Optional[str] = None
    summary: Optional[str] = None
    market_cap: Optional[float] = None
    pe_ratio: Optional[float] = None
    forward_pe: Optional[float] = None
    beta: Optional[float] = None
    dividend_yield: Optional[float] = None
    fifty_two_week_high: Optional[float] = None
    fifty_two_week_low: Optional[float] = None
    avg_volume: Optional[int] = None


class TechnicalSummary(BaseModel):
    latest_close: float
    return_1d_pct: Optional[float] = None
    return_7d_pct: Optional[float] = None
    return_30d_pct: Optional[float] = None
    return_90d_pct: Optional[float] = None
    return_1y_pct: Optional[float] = None
    sma_20: Optional[float] = None
    sma_50: Optional[float] = None
    sma_200: Optional[float] = None
    rsi_14: Optional[float] = None
    macd: Optional[float] = None
    macd_signal: Optional[float] = None
    macd_hist: Optional[float] = None
    bb_upper: Optional[float] = None
    bb_lower: Optional[float] = None
    bb_pct_b: Optional[float] = None
    volatility_20d_annualized: Optional[float] = None
    volume_ratio_20d: Optional[float] = None
    trend_regime: Literal["Bullish", "Bearish", "Neutral"] = "Neutral"


class StockDetailResponse(BaseModel):
    quote: StockQuote
    fundamentals: StockFundamentals
    technicals: TechnicalSummary
    provenance: DataProvenance


class SplitMetrics(BaseModel):
    mae: float
    rmse: float
    mape: float
    r2_price: float
    r2_return: float
    directional_accuracy: float


class ModelEvaluationEntry(BaseModel):
    model_key: str
    model_name: str
    family: str
    is_baseline: bool = False
    is_selected: bool = False
    validation: SplitMetrics
    test: SplitMetrics
    train_time_ms: float
    notes: str


class ForecastPoint(BaseModel):
    date: str
    trading_day: int
    predicted_price: float
    lower_68: float
    upper_68: float
    lower_95: float
    upper_95: float
    predicted_return_pct: float


class HorizonSummary(BaseModel):
    horizon_days: int
    label: str
    experimental: bool = False
    target_date: str
    current_price: float
    predicted_price: float
    expected_change: float
    expected_change_pct: float
    lower_95: float
    upper_95: float
    trend: Literal["Bullish", "Bearish", "Neutral"]
    confidence_note: str
    trajectory: List[ForecastPoint]


class BacktestPoint(BaseModel):
    date: str
    actual_price: float
    predicted_price: float
    baseline_price: float
    residual: float
    split: Literal["validation", "test"]


class FeatureImportanceItem(BaseModel):
    feature: str
    label: str
    category: str
    importance: float


class AIAnalysisReport(BaseModel):
    trend_summary: str
    historical_performance: str
    technical_signals: List[str]
    predicted_direction: str
    key_signals: List[str]
    model_limitations: List[str]
    generated_from_timestamp: str


class DatasetOverview(BaseModel):
    ticker: str
    start_date: str
    end_date: str
    total_raw_rows: int
    modeled_rows: int
    feature_count: int
    train_rows: int
    val_rows: int
    test_rows: int
    train_range: str
    val_range: str
    test_range: str
    missing_values_handled: int
    split_methodology: str


class PredictionResponse(BaseModel):
    ticker: str
    selected_model_key: str
    selected_model_name: str
    selection_reason: str
    data_as_of: str
    provenance: DataProvenance
    dataset: DatasetOverview
    horizons: Dict[str, HorizonSummary]
    models: List[ModelEvaluationEntry]
    feature_importance: List[FeatureImportanceItem]
    backtest: List[BacktestPoint]
    analysis: AIAnalysisReport
    cached_run: bool = False


class WatchlistItemCreate(BaseModel):
    ticker: str = Field(..., min_length=1, max_length=24)
    notes: str = Field(default="", max_length=500)
    target_price: Optional[float] = Field(default=None, gt=0)
    alert_direction: Literal["above", "below", "none"] = "none"

    @field_validator("ticker")
    @classmethod
    def normalize_ticker(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if not cleaned or any(ch.isspace() for ch in cleaned):
            raise ValueError("Ticker must be a valid non-empty symbol without spaces.")
        return cleaned


class WatchlistItemUpdate(BaseModel):
    notes: Optional[str] = Field(default=None, max_length=500)
    target_price: Optional[float] = Field(default=None, gt=0)
    alert_direction: Optional[Literal["above", "below", "none"]] = None


class WatchlistItemResponse(BaseModel):
    id: int
    ticker: str
    display_name: str
    sector: str
    notes: str
    target_price: Optional[float] = None
    alert_direction: str
    created_at: datetime
    updated_at: datetime
    quote: Optional[StockQuote] = None


class UserSettingsSchema(BaseModel):
    default_timeframe: Literal["1M", "3M", "6M", "1Y", "2Y", "5Y"] = "6M"
    default_model: Literal["auto", "linear_ridge", "random_forest", "xgboost", "lstm"] = "auto"
    risk_tolerance: Literal["conservative", "moderate", "aggressive"] = "moderate"
    show_experimental_30d: bool = True
    compact_density: bool = False
    default_chart_type: Literal["candlestick", "area"] = "candlestick"
    refresh_interval_seconds: int = Field(default=120, ge=30, le=3600)


class UserSettingsUpdate(BaseModel):
    default_timeframe: Optional[Literal["1M", "3M", "6M", "1Y", "2Y", "5Y"]] = None
    default_model: Optional[Literal["auto", "linear_ridge", "random_forest", "xgboost", "lstm"]] = None
    risk_tolerance: Optional[Literal["conservative", "moderate", "aggressive"]] = None
    show_experimental_30d: Optional[bool] = None
    compact_density: Optional[bool] = None
    default_chart_type: Optional[Literal["candlestick", "area"]] = None
    refresh_interval_seconds: Optional[int] = Field(default=None, ge=30, le=3600)
