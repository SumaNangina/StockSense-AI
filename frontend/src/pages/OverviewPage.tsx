import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowDownRight, ArrowUpRight, BrainCircuit, RefreshCw } from "lucide-react";
import { motion } from "framer-motion";
import clsx from "clsx";
import { Sparkline } from "../charts/Sparkline";
import { DataProvenanceBar } from "../components/ui/DataProvenanceBar";
import { ErrorBanner, Panel, PanelHeader, Skeleton } from "../components/ui/Primitives";
import { useSettings } from "../hooks/useSettings";
import { api } from "../services/api";
import type { MarketOverviewResponse, StockQuote, WatchlistItem } from "../types/market";
import {
  formatCompactNumber,
  formatCurrency,
  formatNumber,
  formatSignedPercent,
} from "../utils/formatters";

function MoverList({
  title,
  subtitle,
  stocks,
  onSelect,
}: {
  title: string;
  subtitle: string;
  stocks: StockQuote[];
  onSelect: (ticker: string) => void;
}) {
  return (
    <Panel>
      <PanelHeader title={title} subtitle={subtitle} />
      <div className="divide-y divide-[#1E2633]/70">
        {stocks.map((s) => {
          const up = s.change_percent >= 0;
          return (
            <button
              key={s.ticker}
              onClick={() => onSelect(s.ticker)}
              className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-[#161C26] transition-colors cursor-pointer"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-xs font-semibold text-[#F1F5F9]">
                    {s.ticker}
                  </span>
                  <span className="text-[10px] text-[#64748B] truncate">{s.sector}</span>
                </div>
                <div className="truncate text-[11px] text-[#94A3B8] max-w-[165px]">
                  {s.name}
                </div>
              </div>
              <div className="hidden sm:block">
                <Sparkline data={s.sparkline} positive={up} width={68} height={22} />
              </div>
              <div className="text-right font-mono-num">
                <div className="text-xs font-medium text-[#F1F5F9]">
                  {formatCurrency(s.price)}
                </div>
                <div
                  className={clsx(
                    "inline-flex items-center gap-0.5 text-[11px]",
                    up ? "text-[#34D399]" : "text-[#F87171]"
                  )}
                >
                  {up ? (
                    <ArrowUpRight className="h-3 w-3" />
                  ) : (
                    <ArrowDownRight className="h-3 w-3" />
                  )}
                  {formatSignedPercent(s.change_percent)}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </Panel>
  );
}

export function OverviewPage() {
  const navigate = useNavigate();
  const { setActiveTicker, settings } = useSettings();
  const [overview, setOverview] = useState<MarketOverviewResponse | null>(null);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadOverview = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);
    try {
      const [data, wl] = await Promise.all([
        api.getMarketOverview(),
        api.getWatchlist().catch(() => []),
      ]);
      setOverview(data);
      setWatchlist(wl);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch market overview.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(false);
  }, [loadOverview]);

  const openStock = (ticker: string) => {
    setActiveTicker(ticker);
    navigate(`/stocks/${ticker}`);
  };

  const openForecast = (ticker: string) => {
    setActiveTicker(ticker);
    navigate(`/predictions/${ticker}`);
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-9 w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-72" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <ErrorBanner
        title="Market overview unavailable"
        message={error || "No market data returned."}
        onRetry={() => loadOverview(false)}
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className="space-y-5"
    >
      {/* Top Page Title & Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-[#F1F5F9]">
            Market Overview
          </h1>
          <p className="text-xs text-[#64748B]">
            Real benchmark indices, tracked universe movers, and quantitative signal entrypoints.
          </p>
        </div>
        <button
          onClick={() => loadOverview(true)}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 rounded border border-[#1E2633] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-[#2D3A4F] hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={clsx("h-3.5 w-3.5", refreshing && "animate-spin")} />
          Refresh Market
        </button>
      </div>

      <DataProvenanceBar provenance={overview.provenance} />

      {/* Indices Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {overview.indices.map((idx) => {
          const isVix = idx.symbol === "^VIX";
          const up = idx.change_percent >= 0;
          const colorPositive = isVix ? !up : up;
          return (
            <Panel key={idx.symbol} className="p-3.5 hover:border-[#2D3A4F] transition-colors">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-medium text-[#94A3B8]">
                    {idx.name}
                  </div>
                  <div className="mt-0.5 font-mono-num text-[10px] text-[#64748B]">
                    {idx.symbol}
                  </div>
                </div>
                <Sparkline data={idx.sparkline} positive={colorPositive} width={64} height={24} />
              </div>
              <div className="mt-3 flex items-baseline justify-between font-mono-num">
                <span className="text-base font-semibold text-[#F1F5F9]">
                  {formatNumber(idx.price)}
                </span>
                <span
                  className={clsx(
                    "text-xs font-medium",
                    colorPositive ? "text-[#34D399]" : "text-[#F87171]"
                  )}
                >
                  {formatSignedPercent(idx.change_percent)}
                </span>
              </div>
            </Panel>
          );
        })}
      </div>

      {/* Pinned Watchlist Strip */}
      {watchlist.length > 0 && (
        <Panel>
          <PanelHeader
            title="Your Watchlist Pulse"
            subtitle="Synced positions from Watchlist · Click to inspect or run forecast"
            right={
              <button
                onClick={() => navigate("/watchlist")}
                className="text-[11px] font-medium text-[#60A5FA] hover:underline cursor-pointer"
              >
                Manage Watchlist →
              </button>
            }
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#1E2633]">
            {watchlist.slice(0, 4).map((item) => {
              const q = item.quote;
              const up = (q?.change_percent ?? 0) >= 0;
              return (
                <button
                  key={item.ticker}
                  onClick={() => openStock(item.ticker)}
                  className="flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#161C26] transition-colors cursor-pointer"
                >
                  <div>
                    <div className="font-mono-num text-xs font-semibold text-[#F1F5F9]">
                      {item.ticker}
                    </div>
                    <div className="text-[11px] text-[#64748B] truncate max-w-[120px]">
                      {item.display_name}
                    </div>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-xs font-semibold text-[#F1F5F9]">
                      {q ? formatCurrency(q.price) : "—"}
                    </div>
                    <div
                      className={clsx(
                        "text-[11px]",
                        up ? "text-[#34D399]" : "text-[#F87171]"
                      )}
                    >
                      {q ? formatSignedPercent(q.change_percent) : "—"}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </Panel>
      )}

      {/* Gainers / Losers / Most Active */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <MoverList
          title="Top Gainers"
          subtitle="Highest daily % advance in tracked universe"
          stocks={overview.top_gainers}
          onSelect={openStock}
        />
        <MoverList
          title="Top Losers"
          subtitle="Steepest daily % pullback in tracked universe"
          stocks={overview.top_losers}
          onSelect={openStock}
        />
        <MoverList
          title="Most Actively Traded"
          subtitle="Ranked by latest session share volume"
          stocks={overview.most_active}
          onSelect={openStock}
        />
      </div>

      {/* Dense Market Screener Table */}
      <Panel>
        <PanelHeader
          title="Tracked Equity Universe"
          subtitle={`${overview.universe.length} liquid equities · Click any row for charts or run AI forecasting`}
        />
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1E2633] bg-[#080A0F]/60 text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
                <th className="px-4 py-2.5">Symbol</th>
                <th className="px-4 py-2.5">Sector</th>
                <th className="px-4 py-2.5 text-right">Last Price</th>
                <th className="px-4 py-2.5 text-right">Daily Change</th>
                <th className="px-4 py-2.5 text-right hidden md:table-cell">Session Range</th>
                <th className="px-4 py-2.5 text-right">Volume</th>
                <th className="px-4 py-2.5 text-center hidden sm:table-cell">20D Trend</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1E2633]/60 text-xs">
              {overview.universe.map((stock) => {
                const up = stock.change_percent >= 0;
                const py = settings.compact_density ? "py-1.5" : "py-2.5";
                return (
                  <tr
                    key={stock.ticker}
                    className="hover:bg-[#161C26] transition-colors"
                  >
                    <td className={clsx("px-4", py)}>
                      <button
                        onClick={() => openStock(stock.ticker)}
                        className="text-left cursor-pointer group"
                      >
                        <div className="font-mono-num font-semibold text-[#F1F5F9] group-hover:text-[#60A5FA]">
                          {stock.ticker}
                        </div>
                        <div className="text-[11px] text-[#64748B] truncate max-w-[180px]">
                          {stock.name}
                        </div>
                      </button>
                    </td>
                    <td className={clsx("px-4 text-[#94A3B8]", py)}>{stock.sector}</td>
                    <td className={clsx("px-4 text-right font-mono-num font-medium text-[#F1F5F9]", py)}>
                      {formatCurrency(stock.price)}
                    </td>
                    <td
                      className={clsx(
                        "px-4 text-right font-mono-num font-medium",
                        up ? "text-[#34D399]" : "text-[#F87171]",
                        py
                      )}
                    >
                      {formatSignedPercent(stock.change_percent)}
                    </td>
                    <td className={clsx("px-4 text-right font-mono-num text-[#94A3B8] hidden md:table-cell", py)}>
                      {stock.day_low && stock.day_high
                        ? `${formatNumber(stock.day_low)} – ${formatNumber(stock.day_high)}`
                        : "—"}
                    </td>
                    <td className={clsx("px-4 text-right font-mono-num text-[#94A3B8]", py)}>
                      {formatCompactNumber(stock.volume)}
                    </td>
                    <td className={clsx("px-4 hidden sm:table-cell", py)}>
                      <div className="flex justify-center">
                        <Sparkline data={stock.sparkline} positive={up} width={76} height={22} />
                      </div>
                    </td>
                    <td className={clsx("px-4 text-right", py)}>
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openStock(stock.ticker)}
                          className="rounded border border-[#1E2633] bg-[#121720] px-2 py-1 text-[11px] text-[#CBD5E1] hover:border-[#2D3A4F] hover:text-white cursor-pointer"
                        >
                          Chart
                        </button>
                        <button
                          onClick={() => openForecast(stock.ticker)}
                          className="inline-flex items-center gap-1 rounded border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2 py-1 text-[11px] text-[#93C5FD] hover:bg-[#3B82F6]/20 cursor-pointer"
                        >
                          <BrainCircuit className="h-3 w-3" />
                          Predict
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </motion.div>
  );
}
