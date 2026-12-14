export type DataStatus =
  | "delayed_quote"
  | "market_closed_last"
  | "historical_eod"
  | "cached_snapshot";

export interface DataProvenance {
  data_status: DataStatus;
  source: string;
  as_of: string;
  delay_minutes?: number | null;
  market_state: string;
  disclaimer: string;
}

export interface IndexQuote {
  symbol: string;
  name: string;
  price: number;
  change: number;
  change_percent: number;
  previous_close: number;
  sparkline: number[];
  data_status: DataStatus;
  as_of: string;
}

export interface StockQuote {
  ticker: string;
  name: string;
  sector: string;
  exchange: string;
  currency: string;
  price: number;
  change: number;
  change_percent: number;
  previous_close: number;
  open_price?: number | null;
  day_high?: number | null;
  day_low?: number | null;
  volume: number;
  avg_volume?: number | null;
  market_cap?: number | null;
  fifty_two_week_high?: number | null;
  fifty_two_week_low?: number | null;
  pe_ratio?: number | null;
  sparkline: number[];
  data_status: DataStatus;
  market_state: string;
  as_of: string;
}

export interface MarketOverviewResponse {
  provenance: DataProvenance;
  indices: IndexQuote[];
  top_gainers: StockQuote[];
  top_losers: StockQuote[];
  most_active: StockQuote[];
  universe: StockQuote[];
}

export interface StockExplorerResponse {
  provenance: DataProvenance;
  total: number;
  sectors: string[];
  stocks: StockQuote[];
}

export interface StockSearchResult {
  ticker: string;
  name: string;
  exchange: string;
  sector: string;
  quote_type: string;
}

export interface OHLCVBar {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma_20?: number | null;
  sma_50?: number | null;
  sma_200?: number | null;
  ema_12?: number | null;
  ema_26?: number | null;
  bb_upper?: number | null;
  bb_middle?: number | null;
  bb_lower?: number | null;
  rsi_14?: number | null;
  macd?: number | null;
  macd_signal?: number | null;
  macd_hist?: number | null;
}

export interface StockHistoryResponse {
  ticker: string;
  timeframe: string;
  interval: string;
  provenance: DataProvenance;
  bars: OHLCVBar[];
}

export interface StockFundamentals {
  ticker: string;
  name: string;
  sector: string;
  industry: string;
  exchange: string;
  currency: string;
  website?: string | null;
  summary?: string | null;
  market_cap?: number | null;
  pe_ratio?: number | null;
  forward_pe?: number | null;
  beta?: number | null;
  dividend_yield?: number | null;
  fifty_two_week_high?: number | null;
  fifty_two_week_low?: number | null;
  avg_volume?: number | null;
}

export interface TechnicalSummary {
  latest_close: number;
  return_1d_pct?: number | null;
  return_7d_pct?: number | null;
  return_30d_pct?: number | null;
  return_90d_pct?: number | null;
  return_1y_pct?: number | null;
  sma_20?: number | null;
  sma_50?: number | null;
  sma_200?: number | null;
  rsi_14?: number | null;
  macd?: number | null;
  macd_signal?: number | null;
  macd_hist?: number | null;
  bb_upper?: number | null;
  bb_lower?: number | null;
  bb_pct_b?: number | null;
  volatility_20d_annualized?: number | null;
  volume_ratio_20d?: number | null;
  trend_regime: "Bullish" | "Bearish" | "Neutral";
}

export interface StockDetailResponse {
  quote: StockQuote;
  fundamentals: StockFundamentals;
  technicals: TechnicalSummary;
  provenance: DataProvenance;
}

export interface SplitMetrics {
  mae: number;
  rmse: number;
  mape: number;
  r2_price: number;
  r2_return: number;
  directional_accuracy: number;
}

export interface ModelEvaluationEntry {
  model_key: string;
  model_name: string;
  family: string;
  is_baseline: boolean;
  is_selected: boolean;
  validation: SplitMetrics;
  test: SplitMetrics;
  train_time_ms: number;
  notes: string;
}

export interface ForecastPoint {
  date: string;
  trading_day: number;
  predicted_price: number;
  lower_68: number;
  upper_68: number;
  lower_95: number;
  upper_95: number;
  predicted_return_pct: number;
}

export interface HorizonSummary {
  horizon_days: number;
  label: string;
  experimental: boolean;
  target_date: string;
  current_price: number;
  predicted_price: number;
  expected_change: number;
  expected_change_pct: number;
  lower_95: number;
  upper_95: number;
  trend: "Bullish" | "Bearish" | "Neutral";
  confidence_note: string;
  trajectory: ForecastPoint[];
}

export interface BacktestPoint {
  date: string;
  actual_price: number;
  predicted_price: number;
  baseline_price: number;
  residual: number;
  split: "validation" | "test";
}

export interface FeatureImportanceItem {
  feature: string;
  label: string;
  category: string;
  importance: number;
}

export interface AIAnalysisReport {
  trend_summary: string;
  historical_performance: string;
  technical_signals: string[];
  predicted_direction: string;
  key_signals: string[];
  model_limitations: string[];
  generated_from_timestamp: string;
}

export interface DatasetOverview {
  ticker: string;
  start_date: string;
  end_date: string;
  total_raw_rows: number;
  modeled_rows: number;
  feature_count: number;
  train_rows: number;
  val_rows: number;
  test_rows: number;
  train_range: string;
  val_range: string;
  test_range: string;
  missing_values_handled: number;
  split_methodology: string;
}

export interface PredictionResponse {
  ticker: string;
  selected_model_key: string;
  selected_model_name: string;
  selection_reason: string;
  data_as_of: string;
  provenance: DataProvenance;
  dataset: DatasetOverview;
  horizons: Record<string, HorizonSummary>;
  models: ModelEvaluationEntry[];
  feature_importance: FeatureImportanceItem[];
  backtest: BacktestPoint[];
  analysis: AIAnalysisReport;
  cached_run: boolean;
}

export interface WatchlistItem {
  id: number;
  ticker: string;
  display_name: string;
  sector: string;
  notes: string;
  target_price?: number | null;
  alert_direction: "above" | "below" | "none";
  created_at: string;
  updated_at: string;
  quote?: StockQuote | null;
}

export type TimeframeOption = "1M" | "3M" | "6M" | "1Y" | "2Y" | "5Y";
export type ModelChoice = "auto" | "linear_ridge" | "random_forest" | "xgboost" | "lstm";

export interface UserSettings {
  default_timeframe: TimeframeOption;
  default_model: ModelChoice;
  risk_tolerance: "conservative" | "moderate" | "aggressive";
  show_experimental_30d: boolean;
  compact_density: boolean;
  default_chart_type: "candlestick" | "area";
  refresh_interval_seconds: number;
}
