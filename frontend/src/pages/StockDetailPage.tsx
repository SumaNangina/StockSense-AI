import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bookmark, BookmarkCheck, BrainCircuit, Cpu, ExternalLink } from "lucide-react";
import clsx from "clsx";
import { MACDChart, RSIChart, VolumeBarChart } from "../charts/IndicatorCharts";
import { PriceTerminalChart, type OverlayState } from "../charts/PriceTerminalChart";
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
  StockDetailResponse,
  StockHistoryResponse,
  TimeframeOption,
} from "../types/market";
import {
  formatCompactNumber,
  formatCurrency,
  formatMarketCap,
  formatNumber,
  formatSignedPercent,
} from "../utils/formatters";

const TIMEFRAMES: TimeframeOption[] = ["1M", "3M", "6M", "1Y", "2Y", "5Y"];

export function StockDetailPage() {
  const { ticker: paramTicker } = useParams<{ ticker?: string }>();
  const { activeTicker, setActiveTicker, settings } = useSettings();
  const symbol = (paramTicker || activeTicker || "AAPL").toUpperCase();

  const [timeframe, setTimeframe] = useState<TimeframeOption>(settings.default_timeframe);
  const [chartType, setChartType] = useState<"candlestick" | "area">(
    settings.default_chart_type
  );
  const [overlays, setOverlays] = useState<OverlayState>({
    sma20: true,
    sma50: true,
    sma200: false,
    ema: false,
    bollinger: false,
    volume: true,
  });

  const [detail, setDetail] = useState<StockDetailResponse | null>(null);
  const [history, setHistory] = useState<StockHistoryResponse | null>(null);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [watchlistBusy, setWatchlistBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [histLoading, setHistLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (paramTicker) {
      setActiveTicker(paramTicker.toUpperCase());
    }
  }, [paramTicker, setActiveTicker]);

  const loadDetailAndWatchlist = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [det, wl] = await Promise.all([
        api.getStockDetail(symbol),
        api.getWatchlist().catch(() => []),
      ]);
      setDetail(det);
      setInWatchlist(wl.some((w) => w.ticker === symbol));
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to load ${symbol}.`);
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    loadDetailAndWatchlist();
  }, [loadDetailAndWatchlist]);

  useEffect(() => {
    let active = true;
    setHistLoading(true);
    api
      .getStockHistory(symbol, timeframe)
      .then((res) => {
        if (active) setHistory(res);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setHistLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol, timeframe]);

  const toggleWatchlist = async () => {
    setWatchlistBusy(true);
    try {
      if (inWatchlist) {
        await api.removeFromWatchlist(symbol);
        setInWatchlist(false);
      } else {
        await api.addToWatchlist({ ticker: symbol });
        setInWatchlist(true);
      }
    } catch {
      // ignore transient conflicts
    } finally {
      setWatchlistBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-[460px] w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-48" />
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <ErrorBanner
        title={`Unable to load ${symbol}`}
        message={error || "Symbol not found."}
        onRetry={loadDetailAndWatchlist}
      />
    );
  }

  const { quote, fundamentals, technicals } = detail;
  const up = quote.change_percent >= 0;

  const hi52 = fundamentals.fifty_two_week_high ?? quote.price;
  const lo52 = fundamentals.fifty_two_week_low ?? quote.price;
  const pos52 = hi52 > lo52 ? Math.min(100, Math.max(0, ((quote.price - lo52) / (hi52 - lo52)) * 100)) : 50;

  return (
    <div className="space-y-5">
      {/* Stock Header Strip */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-mono-num text-xl font-semibold text-[#F1F5F9]">
              {quote.ticker}
            </h1>
            <span className="text-sm text-[#94A3B8]">{fundamentals.name}</span>
            <Badge tone="slate">{fundamentals.exchange}</Badge>
            <Badge tone="blue">{fundamentals.sector}</Badge>
            <TrendPill trend={technicals.trend_regime} />
          </div>
          <div className="mt-2 flex flex-wrap items-baseline gap-3 font-mono-num">
            <span className="text-2xl font-semibold text-[#F1F5F9]">
              {formatCurrency(quote.price, fundamentals.currency)}
            </span>
            <span className={clsx("text-sm font-medium", up ? "text-[#34D399]" : "text-[#F87171]")}>
              {up ? "+" : ""}
              {formatNumber(quote.change)} ({formatSignedPercent(quote.change_percent)})
            </span>
            <span className="text-xs text-[#64748B]">Prev Close {formatCurrency(quote.previous_close)}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={toggleWatchlist}
            disabled={watchlistBusy}
            className={clsx(
              "inline-flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
              inWatchlist
                ? "border-[#10B981]/40 bg-[#10B981]/12 text-[#34D399]"
                : "border-[#1E2633] bg-[#0D1117] text-[#CBD5E1] hover:border-[#2D3A4F]"
            )}
          >
            {inWatchlist ? (
              <>
                <BookmarkCheck className="h-3.5 w-3.5" />
                In Watchlist
              </>
            ) : (
              <>
                <Bookmark className="h-3.5 w-3.5" />
                Add Watchlist
              </>
            )}
          </button>

          <Link
            to={`/predictions/${symbol}`}
            className="inline-flex items-center gap-1.5 rounded border border-[#3B82F6]/45 bg-[#3B82F6]/15 px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/25"
          >
            <BrainCircuit className="h-3.5 w-3.5" />
            AI Price Prediction
          </Link>

          <Link
            to={`/models/${symbol}`}
            className="inline-flex items-center gap-1.5 rounded border border-[#1E2633] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#2D3A4F]"
          >
            <Cpu className="h-3.5 w-3.5" />
            Model Insights
          </Link>
        </div>
      </div>

      <DataProvenanceBar provenance={detail.provenance} />

      {/* Main TradingView Interactive Chart */}
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2633] px-4 py-2.5">
          {/* Timeframe Pills */}
          <div className="flex items-center gap-1 rounded border border-[#1E2633] bg-[#080A0F] p-0.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                onClick={() => setTimeframe(tf)}
                className={clsx(
                  "rounded px-2.5 py-1 font-mono-num text-[11px] font-medium transition-colors cursor-pointer",
                  timeframe === tf
                    ? "bg-[#161C26] text-white"
                    : "text-[#64748B] hover:text-[#CBD5E1]"
                )}
              >
                {tf}
              </button>
            ))}
          </div>

          {/* Overlays & Chart Mode */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["sma20", "SMA 20"],
                ["sma50", "SMA 50"],
                ["sma200", "SMA 200"],
                ["ema", "EMA 12/26"],
                ["bollinger", "Bollinger"],
                ["volume", "Volume"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setOverlays((prev) => ({ ...prev, [key]: !prev[key] }))}
                className={clsx(
                  "rounded border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                  overlays[key]
                    ? "border-[#3B82F6]/45 bg-[#3B82F6]/12 text-[#93C5FD]"
                    : "border-[#1E2633] bg-[#080A0F] text-[#64748B] hover:text-[#CBD5E1]"
                )}
              >
                {label}
              </button>
            ))}

            <div className="ml-1 flex items-center gap-0.5 rounded border border-[#1E2633] bg-[#080A0F] p-0.5">
              <button
                onClick={() => setChartType("candlestick")}
                className={clsx(
                  "rounded px-2 py-1 text-[11px] cursor-pointer",
                  chartType === "candlestick" ? "bg-[#161C26] text-white" : "text-[#64748B]"
                )}
              >
                Candles
              </button>
              <button
                onClick={() => setChartType("area")}
                className={clsx(
                  "rounded px-2 py-1 text-[11px] cursor-pointer",
                  chartType === "area" ? "bg-[#161C26] text-white" : "text-[#64748B]"
                )}
              >
                Line
              </button>
            </div>
          </div>
        </div>

        <div className="p-4">
          {histLoading || !history ? (
            <Skeleton className="h-[430px] w-full" />
          ) : (
            <PriceTerminalChart
              bars={history.bars}
              chartType={chartType}
              overlays={overlays}
            />
          )}
        </div>
      </Panel>

      {/* RSI & MACD Oscillator Sub-Charts */}
      {history && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel>
            <PanelHeader
              title="Relative Strength Index (RSI 14)"
              subtitle="Overbought >= 70 · Oversold <= 30"
              right={
                <span className="font-mono-num text-xs font-semibold text-[#60A5FA]">
                  {technicals.rsi_14 !== null && technicals.rsi_14 !== undefined
                    ? technicals.rsi_14.toFixed(1)
                    : "—"}
                </span>
              }
            />
            <div className="p-3">
              <RSIChart bars={history.bars} />
            </div>
          </Panel>

          <Panel>
            <PanelHeader
              title="MACD (12, 26, 9)"
              subtitle="Momentum convergence/divergence & histogram"
              right={
                <span className="font-mono-num text-xs text-[#94A3B8]">
                  Hist:{" "}
                  <span
                    className={clsx(
                      "font-semibold",
                      (technicals.macd_hist ?? 0) >= 0 ? "text-[#34D399]" : "text-[#F87171]"
                    )}
                  >
                    {technicals.macd_hist !== null && technicals.macd_hist !== undefined
                      ? technicals.macd_hist.toFixed(2)
                      : "—"}
                  </span>
                </span>
              }
            />
            <div className="p-3">
              <MACDChart bars={history.bars} />
            </div>
          </Panel>
        </div>
      )}

      {/* Volume Sub-Chart */}
      {history && (
        <Panel>
          <PanelHeader
            title="Trading Volume Profile"
            subtitle={`Latest volume ${formatCompactNumber(quote.volume)} · ${technicals.volume_ratio_20d ?? 1}x of 20-day average`}
          />
          <div className="p-3">
            <VolumeBarChart bars={history.bars} />
          </div>
        </Panel>
      )}

      {/* Fundamentals, Trailing Returns, and Technical Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Panel className="lg:col-span-5">
          <PanelHeader title="Key Metrics &amp; Valuation" subtitle={fundamentals.industry} />
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 text-xs">
              {[
                ["Market Cap", formatMarketCap(fundamentals.market_cap)],
                ["Trailing P/E", fundamentals.pe_ratio ? formatNumber(fundamentals.pe_ratio) : "—"],
                ["Forward P/E", fundamentals.forward_pe ? formatNumber(fundamentals.forward_pe) : "—"],
                ["Beta", fundamentals.beta ? formatNumber(fundamentals.beta) : "—"],
                ["20D Ann. Volatility", technicals.volatility_20d_annualized ? `${technicals.volatility_20d_annualized}%` : "—"],
                ["Avg Volume (20D)", formatCompactNumber(fundamentals.avg_volume)],
              ].map(([label, val]) => (
                <div key={label} className="rounded border border-[#1E2633] bg-[#080A0F] p-2.5">
                  <div className="text-[10px] uppercase text-[#64748B]">{label}</div>
                  <div className="mt-1 font-mono-num text-sm font-medium text-[#F1F5F9]">
                    {val}
                  </div>
                </div>
              ))}
            </div>

            {/* 52-Week Range Bar */}
            <div className="rounded border border-[#1E2633] bg-[#080A0F] p-3">
              <div className="flex items-center justify-between text-[11px] font-mono-num text-[#94A3B8]">
                <span>52W Low: {formatCurrency(lo52)}</span>
                <span>52W High: {formatCurrency(hi52)}</span>
              </div>
              <div className="mt-2 relative h-1.5 rounded bg-[#1E2633]">
                <div
                  className="absolute top-0 bottom-0 left-0 rounded bg-[#3B82F6]/60"
                  style={{ width: `${pos52}%` }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 h-3 w-1.5 rounded-sm bg-[#F1F5F9]"
                  style={{ left: `calc(${pos52}% - 3px)` }}
                />
              </div>
            </div>
          </div>
        </Panel>

        <Panel className="lg:col-span-7">
          <PanelHeader
            title="Historical Returns &amp; Company Profile"
            subtitle="Computed directly from historical adjusted daily bars"
            right={
              fundamentals.website && (
                <a
                  href={fundamentals.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[#60A5FA] hover:underline"
                >
                  Company Site
                  <ExternalLink className="h-3 w-3" />
                </a>
              )
            }
          />
          <div className="p-4 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {[
                ["1D", technicals.return_1d_pct],
                ["7D", technicals.return_7d_pct],
                ["30D", technicals.return_30d_pct],
                ["90D", technicals.return_90d_pct],
                ["1Y", technicals.return_1y_pct],
              ].map(([lbl, val]) => {
                const num = typeof val === "number" ? val : null;
                const pos = (num ?? 0) >= 0;
                return (
                  <div
                    key={String(lbl)}
                    className="rounded border border-[#1E2633] bg-[#080A0F] p-2.5 text-center"
                  >
                    <div className="text-[10px] uppercase text-[#64748B]">{lbl} Return</div>
                    <div
                      className={clsx(
                        "mt-1 font-mono-num text-sm font-semibold",
                        num === null
                          ? "text-[#64748B]"
                          : pos
                            ? "text-[#34D399]"
                            : "text-[#F87171]"
                      )}
                    >
                      {num !== null ? formatSignedPercent(num) : "—"}
                    </div>
                  </div>
                );
              })}
            </div>

            {fundamentals.summary && (
              <p className="text-xs leading-relaxed text-[#94A3B8] line-clamp-5">
                {fundamentals.summary}
              </p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}
