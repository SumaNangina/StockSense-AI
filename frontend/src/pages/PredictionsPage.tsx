import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  BarChart3,
  Cpu,
  Info,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import clsx from "clsx";
import { ForecastTrajectoryChart } from "../charts/ForecastChart";
import { DataProvenanceBar } from "../components/ui/DataProvenanceBar";
import {
  Badge,
  ErrorBanner,
  Panel,
  PanelHeader,
  Skeleton,
  TrendPill,
} from "../components/ui/Primitives";
import { useSettings } from "../hooks/useSettings";
import { api } from "../services/api";
import type {
  ModelChoice,
  OHLCVBar,
  PredictionResponse,
} from "../types/market";
import { formatCurrency, formatSignedPercent } from "../utils/formatters";

export function PredictionsPage() {
  const { ticker: paramTicker } = useParams<{ ticker?: string }>();
  const navigate = useNavigate();
  const { activeTicker, setActiveTicker, settings } = useSettings();

  const symbol = (paramTicker || activeTicker || "AAPL").toUpperCase();

  const [selectedModel, setSelectedModel] = useState<ModelChoice>(settings.default_model);
  const [horizonView, setHorizonView] = useState<"7d" | "30d">("7d");
  const [prediction, setPrediction] = useState<PredictionResponse | null>(null);
  const [historyBars, setHistoryBars] = useState<OHLCVBar[]>([]);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paramTicker) {
      setActiveTicker(paramTicker.toUpperCase());
    }
  }, [paramTicker, setActiveTicker]);

  useEffect(() => {
    setSelectedModel(settings.default_model);
  }, [settings.default_model]);

  const loadAll = useCallback(
    async (forceRetrain = false) => {
      if (forceRetrain) setRetraining(true);
      else setLoading(true);
      setError(null);

      try {
        const [predRes, histRes] = await Promise.all([
          api.getPredictions(symbol, selectedModel, forceRetrain),
          api.getStockHistory(symbol, "3M"),
        ]);
        setPrediction(predRes);
        setHistoryBars(histRes.bars);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to run prediction pipeline.");
      } finally {
        setLoading(false);
        setRetraining(false);
      }
    },
    [symbol, selectedModel]
  );

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
        <Skeleton className="h-80" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (error || !prediction) {
    return (
      <ErrorBanner
        title={`Prediction pipeline failed for ${symbol}`}
        message={error || "No prediction output generated."}
        onRetry={() => loadAll(false)}
      />
    );
  }

  const h1 = prediction.horizons["1d"];
  const h7 = prediction.horizons["7d"];
  const h30 = prediction.horizons["30d"];
  const visibleHorizons = settings.show_experimental_30d ? [h1, h7, h30] : [h1, h7];
  const activeTrajectory =
    horizonView === "30d" && settings.show_experimental_30d && h30
      ? h30.trajectory
      : h7.trajectory;

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-[#F1F5F9]">
              AI Price Forecast — <span className="font-mono-num text-[#60A5FA]">{symbol}</span>
            </h1>
            <Badge tone="blue">{prediction.selected_model_name}</Badge>
            {prediction.cached_run && <Badge tone="slate">Cached Run</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-[#64748B]">{prediction.selection_reason}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value as ModelChoice)}
            className="rounded border border-[#1E2633] bg-[#0D1117] px-2.5 py-1.5 text-xs text-[#E2E8F0] focus:border-[#3B82F6] focus:outline-none"
          >
            <option value="auto">Model: Auto (Best Validation RMSE)</option>
            <option value="xgboost">Model: XGBoost Regressor</option>
            <option value="random_forest">Model: Random Forest</option>
            <option value="linear_ridge">Model: Linear Regression (Ridge)</option>
            <option value="lstm">Model: LSTM Neural Network</option>
          </select>

          <button
            onClick={() => loadAll(true)}
            disabled={retraining}
            className="inline-flex items-center gap-1.5 rounded border border-[#1E2633] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#2D3A4F] hover:text-white disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={clsx("h-3.5 w-3.5", retraining && "animate-spin")} />
            {retraining ? "Training..." : "Retrain Models"}
          </button>

          <Link
            to={`/stocks/${symbol}`}
            className="inline-flex items-center gap-1.5 rounded border border-[#1E2633] bg-[#121720] px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-white"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Stock Chart
          </Link>
          <Link
            to={`/models/${symbol}`}
            className="inline-flex items-center gap-1.5 rounded border border-[#3B82F6]/35 bg-[#3B82F6]/12 px-2.5 py-1.5 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/20"
          >
            <Cpu className="h-3.5 w-3.5" />
            Model Insights
          </Link>
        </div>
      </div>

      <DataProvenanceBar provenance={prediction.provenance} />

      {/* Quick Ticker Switcher */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="text-[#64748B] mr-1">Quick Switch:</span>
        {["AAPL", "NVDA", "MSFT", "GOOGL", "AMZN", "TSLA", "SPY"].map((t) => (
          <button
            key={t}
            onClick={() => {
              setActiveTicker(t);
              navigate(`/predictions/${t}`);
            }}
            className={clsx(
              "rounded border px-2 py-0.5 font-mono-num transition-colors cursor-pointer",
              t === symbol
                ? "border-[#3B82F6]/50 bg-[#3B82F6]/15 text-[#93C5FD]"
                : "border-[#1E2633] bg-[#0D1117] text-[#94A3B8] hover:text-white"
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Probabilistic Disclaimer Strip */}
      <div className="flex items-start gap-2.5 rounded-md border border-[#F59E0B]/30 bg-[#F59E0B]/8 px-3.5 py-2.5 text-xs text-[#FCD34D]">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#F59E0B]" />
        <span>
          Statistical forecast only — never a guaranteed outcome. Confidence cones reflect calibrated out-of-sample validation residual variance (σ) and expand with √horizon.
        </span>
      </div>

      {/* Horizon Cards */}
      <div
        className={clsx(
          "grid grid-cols-1 gap-4",
          visibleHorizons.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"
        )}
      >
        {visibleHorizons.map((h) => {
          const up = h.expected_change_pct >= 0;
          const activeCard =
            (h.horizon_days === 7 && horizonView === "7d") ||
            (h.horizon_days === 30 && horizonView === "30d");

          return (
            <Panel
              key={h.horizon_days}
              className={clsx(
                "p-4 transition-colors",
                activeCard ? "border-[#3B82F6]/60 bg-[#0D1117]" : "hover:border-[#2D3A4F]"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-[#F1F5F9]">{h.label}</span>
                    {h.experimental && <Badge tone="amber">Experimental</Badge>}
                  </div>
                  <div className="mt-0.5 font-mono-num text-[11px] text-[#64748B]">
                    Target: {h.target_date} ({h.horizon_days} session{h.horizon_days > 1 ? "s" : ""})
                  </div>
                </div>
                <TrendPill trend={h.trend} />
              </div>

              <div className="mt-4 flex items-baseline justify-between font-mono-num">
                <div>
                  <div className="text-[10px] uppercase text-[#64748B]">Predicted Close</div>
                  <div className="text-2xl font-semibold text-[#F1F5F9]">
                    {formatCurrency(h.predicted_price)}
                  </div>
                </div>
                <div className="text-right">
                  <div
                    className={clsx(
                      "text-sm font-semibold",
                      up ? "text-[#34D399]" : "text-[#F87171]"
                    )}
                  >
                    {formatSignedPercent(h.expected_change_pct)}
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    {up ? "+" : ""}
                    {formatCurrency(h.expected_change)}
                  </div>
                </div>
              </div>

              <div className="mt-3 rounded border border-[#1E2633] bg-[#080A0F] px-2.5 py-2 font-mono-num text-[11px] flex items-center justify-between">
                <span className="text-[#64748B]">95% Interval</span>
                <span className="text-[#CBD5E1]">
                  {formatCurrency(h.lower_95)} – {formatCurrency(h.upper_95)}
                </span>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#64748B] truncate">{h.confidence_note}</span>
                {h.horizon_days >= 7 && (
                  <button
                    onClick={() => setHorizonView(h.horizon_days === 30 ? "30d" : "7d")}
                    className="shrink-0 text-[11px] font-medium text-[#60A5FA] hover:underline cursor-pointer"
                  >
                    View Trajectory
                  </button>
                )}
              </div>
            </Panel>
          );
        })}
      </div>

      {/* Forecast Chart */}
      <Panel>
        <PanelHeader
          title={`Forecast Trajectory & Confidence Intervals (${horizonView.toUpperCase()})`}
          subtitle="Recent 45 historical closes + recursive forecast path with 68% (inner) and 95% (outer) prediction intervals"
          right={
            <div className="flex items-center gap-1 rounded border border-[#1E2633] bg-[#080A0F] p-0.5">
              <button
                onClick={() => setHorizonView("7d")}
                className={clsx(
                  "rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors",
                  horizonView === "7d"
                    ? "bg-[#161C26] text-white"
                    : "text-[#64748B] hover:text-[#CBD5E1]"
                )}
              >
                7-Day
              </button>
              {settings.show_experimental_30d && (
                <button
                  onClick={() => setHorizonView("30d")}
                  className={clsx(
                    "rounded px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors",
                    horizonView === "30d"
                      ? "bg-[#161C26] text-white"
                      : "text-[#64748B] hover:text-[#CBD5E1]"
                  )}
                >
                  30-Day Experimental
                </button>
              )}
            </div>
          }
        />
        <div className="p-4">
          <ForecastTrajectoryChart
            historyBars={historyBars}
            trajectory={activeTrajectory}
          />
        </div>
      </Panel>

      {/* AI Quantitative Analysis Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel className="lg:col-span-7">
          <PanelHeader
            title="AI Quantitative Stock Analysis"
            subtitle="Generated strictly from computed market indicators and validated model outputs"
            right={<Badge tone="blue">Data-Grounded</Badge>}
          />
          <div className="p-4 space-y-4 text-xs leading-relaxed text-[#CBD5E1]">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1">
                Current Stock Trend
              </h3>
              <p>{prediction.analysis.trend_summary}</p>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1">
                Historical Performance
              </h3>
              <p>{prediction.analysis.historical_performance}</p>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1">
                Predicted Direction &amp; Benchmark Comparison
              </h3>
              <p>{prediction.analysis.predicted_direction}</p>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                Technical Indicator Readings
              </h3>
              <ul className="space-y-1.5">
                {prediction.analysis.technical_signals.map((sig, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <TrendingUp className="h-3.5 w-3.5 text-[#60A5FA] shrink-0 mt-0.5" />
                    <span>{sig}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Panel>

        <div className="lg:col-span-5 space-y-4">
          <Panel>
            <PanelHeader
              title="Top Model Signal Drivers"
              subtitle={`Ranked feature contributions for ${prediction.selected_model_name}`}
            />
            <div className="p-4 space-y-2.5 text-xs text-[#CBD5E1]">
              {prediction.analysis.key_signals.map((sig, i) => (
                <div
                  key={i}
                  className="flex items-start gap-2 rounded border border-[#1E2633] bg-[#080A0F] p-2.5"
                >
                  <Info className="h-3.5 w-3.5 text-[#3B82F6] shrink-0 mt-0.5" />
                  <span>{sig}</span>
                </div>
              ))}
              <button
                onClick={() => navigate(`/models/${symbol}`)}
                className="mt-2 w-full rounded border border-[#1E2633] bg-[#121720] py-2 text-xs font-medium text-[#93C5FD] hover:border-[#3B82F6]/40 cursor-pointer"
              >
                Inspect Full Feature Importance &amp; Validation Metrics →
              </button>
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="Model Limitations &amp; Risk Caveats"
              subtitle="Explicit statistical boundaries"
            />
            <div className="p-4 space-y-2 text-xs text-[#94A3B8]">
              {prediction.analysis.model_limitations.map((lim, i) => (
                <div key={i} className="flex items-start gap-2">
                  <ShieldAlert className="h-3.5 w-3.5 text-[#F59E0B] shrink-0 mt-0.5" />
                  <span>{lim}</span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
