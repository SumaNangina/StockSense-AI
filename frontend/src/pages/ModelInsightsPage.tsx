import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { BrainCircuit, CheckCircle2, RefreshCw } from "lucide-react";
import clsx from "clsx";
import {
  ActualVsPredictedChart,
  FeatureImportanceChart,
  ModelComparisonBarChart,
} from "../charts/ModelEvaluationCharts";
import { DataProvenanceBar } from "../components/ui/DataProvenanceBar";
import {
  Badge,
  ErrorBanner,
  Panel,
  PanelHeader,
  Skeleton,
} from "../components/ui/Primitives";
import { useSettings } from "../hooks/useSettings";
import { api } from "../services/api";
import type { PredictionResponse } from "../types/market";
import { formatNumber } from "../utils/formatters";

export function ModelInsightsPage() {
  const { ticker: paramTicker } = useParams<{ ticker?: string }>();
  const navigate = useNavigate();
  const { activeTicker, setActiveTicker } = useSettings();
  const symbol = (paramTicker || activeTicker || "AAPL").toUpperCase();

  const [data, setData] = useState<PredictionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chartMetric, setChartMetric] = useState<"rmse" | "mae" | "directional_accuracy">("rmse");

  useEffect(() => {
    if (paramTicker) {
      setActiveTicker(paramTicker.toUpperCase());
    }
  }, [paramTicker, setActiveTicker]);

  const loadInsights = useCallback(
    async (forceRetrain = false) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.getPredictions(symbol, "auto", forceRetrain);
        setData(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load ML model insights.");
      } finally {
        setLoading(false);
      }
    },
    [symbol]
  );

  useEffect(() => {
    loadInsights(false);
  }, [loadInsights]);

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <ErrorBanner
        title={`Model evaluation unavailable for ${symbol}`}
        message={error || "No evaluation metrics available."}
        onRetry={() => loadInsights(false)}
      />
    );
  }

  const ds = data.dataset;
  const totalModeled = ds.modeled_rows || 1;
  const trainPct = Math.round((ds.train_rows / totalModeled) * 100);
  const valPct = Math.round((ds.val_rows / totalModeled) * 100);
  const testPct = 100 - trainPct - valPct;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-semibold tracking-tight text-[#F1F5F9]">
              Model Insights &amp; Validation —{" "}
              <span className="font-mono-num text-[#60A5FA]">{symbol}</span>
            </h1>
            <Badge tone="emerald">Winner: {data.selected_model_name}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-[#64748B]">
            Leakage-free chronological evaluation comparing baselines, linear regression, tree ensembles, and PyTorch LSTM.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => loadInsights(true)}
            className="inline-flex items-center gap-1.5 rounded border border-[#1E2633] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#2D3A4F] hover:text-white cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Re-run Pipeline
          </button>
          <Link
            to={`/predictions/${symbol}`}
            className="inline-flex items-center gap-1.5 rounded border border-[#3B82F6]/35 bg-[#3B82F6]/12 px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/20"
          >
            <BrainCircuit className="h-3.5 w-3.5" />
            View Forecasts
          </Link>
        </div>
      </div>

      <DataProvenanceBar provenance={data.provenance} />

      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="text-[#64748B] mr-1">Evaluate Symbol:</span>
        {["AAPL", "NVDA", "MSFT", "GOOGL", "AMZN", "TSLA", "SPY"].map((t) => (
          <button
            key={t}
            onClick={() => {
              setActiveTicker(t);
              navigate(`/models/${t}`);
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

      {/* Dataset & Chronological Split Overview */}
      <Panel>
        <PanelHeader
          title="Dataset Overview &amp; Leakage-Free Split Methodology"
          subtitle={ds.split_methodology}
        />
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            <div className="rounded border border-[#1E2633] bg-[#080A0F] p-3">
              <div className="text-[10px] uppercase text-[#64748B]">Date Window</div>
              <div className="mt-1 font-mono-num text-xs font-medium text-[#F1F5F9]">
                {ds.start_date} → {ds.end_date}
              </div>
            </div>
            <div className="rounded border border-[#1E2633] bg-[#080A0F] p-3">
              <div className="text-[10px] uppercase text-[#64748B]">Raw / Modeled Bars</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#F1F5F9]">
                {ds.total_raw_rows} / {ds.modeled_rows}
              </div>
            </div>
            <div className="rounded border border-[#1E2633] bg-[#080A0F] p-3">
              <div className="text-[10px] uppercase text-[#64748B]">Causal Features</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#60A5FA]">
                {ds.feature_count}
              </div>
            </div>
            <div className="rounded border border-[#1E2633] bg-[#080A0F] p-3">
              <div className="text-[10px] uppercase text-[#64748B]">Train Rows</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#F1F5F9]">
                {ds.train_rows} ({trainPct}%)
              </div>
            </div>
            <div className="rounded border border-[#1E2633] bg-[#080A0F] p-3">
              <div className="text-[10px] uppercase text-[#64748B]">Validation Rows</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#F1F5F9]">
                {ds.val_rows} ({valPct}%)
              </div>
            </div>
            <div className="rounded border border-[#1E2633] bg-[#080A0F] p-3">
              <div className="text-[10px] uppercase text-[#64748B]">Test Rows</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[#F1F5F9]">
                {ds.test_rows} ({testPct}%)
              </div>
            </div>
          </div>

          {/* Visual Timeline Split Bar */}
          <div>
            <div className="flex h-3 w-full overflow-hidden rounded border border-[#1E2633]">
              <div
                style={{ width: `${trainPct}%` }}
                className="bg-[#3B82F6]/70"
                title={`Train: ${ds.train_range}`}
              />
              <div
                style={{ width: `${valPct}%` }}
                className="bg-[#F59E0B]/75"
                title={`Validation: ${ds.val_range}`}
              />
              <div
                style={{ width: `${testPct}%` }}
                className="bg-[#10B981]/75"
                title={`Test: ${ds.test_range}`}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-4 text-[11px] font-mono-num text-[#94A3B8]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-[#3B82F6]" />
                Train: {ds.train_range}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-[#F59E0B]" />
                Validation: {ds.val_range}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-sm bg-[#10B981]" />
                Hold-out Test: {ds.test_range}
              </span>
            </div>
          </div>
        </div>
      </Panel>

      {/* Model Comparison Table */}
      <Panel>
        <PanelHeader
          title="Benchmark &amp; Model Validation Scorecard"
          subtitle="All ML models predict next-day log return and reconstruct price; evaluated on identical Validation & Hold-out Test windows"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2633] bg-[#080A0F]/70 text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                <th className="px-4 py-2.5">Model</th>
                <th className="px-3 py-2.5 text-right">Val MAE</th>
                <th className="px-3 py-2.5 text-right">Val RMSE</th>
                <th className="px-3 py-2.5 text-right">Val Dir Acc</th>
                <th className="px-3 py-2.5 text-right">Test MAE</th>
                <th className="px-3 py-2.5 text-right">Test RMSE</th>
                <th className="px-3 py-2.5 text-right">Test R² (Price)</th>
                <th className="px-3 py-2.5 text-right">Test R² (Ret)</th>
                <th className="px-3 py-2.5 text-right">Test Dir Acc</th>
                <th className="px-4 py-2.5 text-right">Fit (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2633]/60 text-xs">
              {data.models.map((m) => (
                <tr
                  key={m.model_key}
                  className={clsx(
                    "transition-colors",
                    m.is_selected ? "bg-[#3B82F6]/8" : "hover:bg-[#161C26]"
                  )}
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-[#F1F5F9]">{m.model_name}</span>
                      {m.is_selected && (
                        <Badge tone="emerald">
                          <CheckCircle2 className="h-3 w-3" />
                          Selected
                        </Badge>
                      )}
                      {m.is_baseline && <Badge tone="slate">Baseline</Badge>}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#64748B]">{m.notes}</div>
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-[#CBD5E1]">
                    ${formatNumber(m.validation.mae, 2)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num font-semibold text-[#F1F5F9]">
                    ${formatNumber(m.validation.rmse, 2)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-[#94A3B8]">
                    {m.validation.directional_accuracy.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-[#CBD5E1]">
                    ${formatNumber(m.test.mae, 2)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num font-semibold text-[#F1F5F9]">
                    ${formatNumber(m.test.rmse, 2)}
                  </td>
                  <td className="px-3 py-3 text-right font-mono-num text-[#94A3B8]">
                    {m.test.r2_price.toFixed(4)}
                  </td>
                  <td
                    className={clsx(
                      "px-3 py-3 text-right font-mono-num",
                      m.test.r2_return >= 0 ? "text-[#34D399]" : "text-[#94A3B8]"
                    )}
                  >
                    {m.test.r2_return.toFixed(4)}
                  </td>
                  <td
                    className={clsx(
                      "px-3 py-3 text-right font-mono-num font-medium",
                      m.test.directional_accuracy >= 52 ? "text-[#34D399]" : "text-[#CBD5E1]"
                    )}
                  >
                    {m.test.directional_accuracy.toFixed(1)}%
                  </td>
                  <td className="px-4 py-3 text-right font-mono-num text-[#64748B]">
                    {m.train_time_ms.toFixed(0)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* Comparison Charts & Feature Importance */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel className="lg:col-span-6">
          <PanelHeader
            title="Cross-Model Validation vs Test Comparison"
            subtitle="Lower RMSE/MAE is better; higher Directional Accuracy is better"
            right={
              <div className="flex items-center gap-1 rounded border border-[#1E2633] bg-[#080A0F] p-0.5">
                {(
                  [
                    ["rmse", "RMSE"],
                    ["mae", "MAE"],
                    ["directional_accuracy", "Dir %"],
                  ] as const
                ).map(([key, lbl]) => (
                  <button
                    key={key}
                    onClick={() => setChartMetric(key)}
                    className={clsx(
                      "rounded px-2 py-1 text-[10px] font-medium cursor-pointer",
                      chartMetric === key
                        ? "bg-[#161C26] text-white"
                        : "text-[#64748B] hover:text-[#CBD5E1]"
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            }
          />
          <div className="p-4">
            <ModelComparisonBarChart models={data.models} metric={chartMetric} />
          </div>
        </Panel>

        <Panel className="lg:col-span-6">
          <PanelHeader
            title="Feature Importance Ranking"
            subtitle={`Top 12 predictive signals weighted by ${data.selected_model_name}`}
          />
          <div className="p-4">
            <FeatureImportanceChart features={data.feature_importance} />
          </div>
        </Panel>
      </div>

      {/* Out-of-Sample Actual vs Predicted */}
      <Panel>
        <PanelHeader
          title="Actual vs Predicted Close (Validation &amp; Hold-out Test)"
          subtitle={`Continuous chronological out-of-sample trace using ${data.selected_model_name}`}
        />
        <div className="p-4">
          <ActualVsPredictedChart backtest={data.backtest} />
        </div>
      </Panel>
    </div>
  );
}
