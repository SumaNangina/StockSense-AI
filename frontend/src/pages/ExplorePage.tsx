import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, BrainCircuit, Search } from "lucide-react";
import clsx from "clsx";
import { Sparkline } from "../charts/Sparkline";
import { DataProvenanceBar } from "../components/ui/DataProvenanceBar";
import { EmptyState, ErrorBanner, Panel, Skeleton } from "../components/ui/Primitives";
import { useSettings } from "../hooks/useSettings";
import { api } from "../services/api";
import type { StockExplorerResponse, StockSearchResult } from "../types/market";
import {
  formatCompactNumber,
  formatCurrency,
  formatSignedPercent,
} from "../utils/formatters";

export function ExplorePage() {
  const navigate = useNavigate();
  const { setActiveTicker } = useSettings();

  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("ALL");
  const [sortBy, setSortBy] = useState("ticker");
  const [data, setData] = useState<StockExplorerResponse | null>(null);
  const [remoteMatches, setRemoteMatches] = useState<StockSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUniverse = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.exploreStocks({ q: query, sector, sort_by: sortBy });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load stock explorer.");
    } finally {
      setLoading(false);
    }
  }, [query, sector, sortBy]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchUniverse();
    }, 150);
    return () => clearTimeout(timer);
  }, [fetchUniverse]);

  useEffect(() => {
    if (query.trim().length < 2) {
      setRemoteMatches([]);
      return;
    }
    const timer = setTimeout(() => {
      api
        .searchSymbols(query.trim())
        .then(setRemoteMatches)
        .catch(() => setRemoteMatches([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [query]);

  const goStock = (ticker: string, mode: "stock" | "predict" = "stock") => {
    setActiveTicker(ticker);
    navigate(mode === "predict" ? `/predictions/${ticker}` : `/stocks/${ticker}`);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[#F1F5F9]">
          Explore Stocks
        </h1>
        <p className="text-xs text-[#64748B]">
          Filter the tracked universe or look up any global symbol via Yahoo Finance.
        </p>
      </div>

      {data?.provenance && <DataProvenanceBar provenance={data.provenance} />}

      {/* Filter Bar */}
      <Panel className="p-3.5">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by ticker, company name, or search any global equity (e.g. SPY, TSM, UBER)..."
              className="w-full rounded border border-[#1E2633] bg-[#080A0F] pl-8 pr-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs text-[#CBD5E1] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="ALL">All Sectors</option>
              {(data?.sectors || []).map((sec) => (
                <option key={sec} value={sec}>
                  {sec}
                </option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs text-[#CBD5E1] focus:border-[#3B82F6] focus:outline-none"
            >
              <option value="ticker">Sort: Ticker A–Z</option>
              <option value="change_desc">Sort: Top Gainers</option>
              <option value="change_asc">Sort: Top Losers</option>
              <option value="volume">Sort: Highest Volume</option>
              <option value="price">Sort: Highest Price</option>
            </select>
          </div>
        </div>
      </Panel>

      {/* External Yahoo Finance Search Results when typing */}
      {query.trim().length >= 2 && remoteMatches.length > 0 && (
        <Panel className="p-3.5">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-wider text-[#64748B]">
            Global Yahoo Finance Symbol Matches
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {remoteMatches.slice(0, 8).map((m) => (
              <div
                key={m.ticker}
                className="flex items-center justify-between gap-2 rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 hover:border-[#2D3A4F]"
              >
                <button
                  onClick={() => goStock(m.ticker, "stock")}
                  className="min-w-0 text-left cursor-pointer"
                >
                  <div className="font-mono-num text-xs font-semibold text-[#60A5FA]">
                    {m.ticker}
                  </div>
                  <div className="truncate text-[11px] text-[#94A3B8]">{m.name}</div>
                </button>
                <button
                  onClick={() => goStock(m.ticker, "predict")}
                  className="shrink-0 rounded border border-[#1E2633] bg-[#121720] px-2 py-1 text-[10px] text-[#CBD5E1] hover:border-[#3B82F6] cursor-pointer"
                >
                  Forecast
                </button>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {error && <ErrorBanner message={error} onRetry={fetchUniverse} />}

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {Array.from({ length: 9 }).map((_, i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : data && data.stocks.length === 0 ? (
        <EmptyState
          icon={<Search className="h-5 w-5" />}
          title="No tracked equities match your filter"
          description="Try clearing the sector filter or select a match from Global Yahoo Finance Search above."
          action={
            query.trim() ? (
              <button
                onClick={() => goStock(query.trim().toUpperCase(), "stock")}
                className="inline-flex items-center gap-1.5 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3 py-1.5 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/25 cursor-pointer"
              >
                Open "{query.trim().toUpperCase()}" directly
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {(data?.stocks || []).map((s) => {
            const up = s.change_percent >= 0;
            return (
              <Panel
                key={s.ticker}
                className="p-4 hover:border-[#2D3A4F] transition-colors flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono-num text-sm font-semibold text-[#F1F5F9]">
                        {s.ticker}
                      </span>
                      <span className="rounded border border-[#1E2633] bg-[#121720] px-1.5 py-0.5 text-[10px] text-[#94A3B8]">
                        {s.sector}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-[#94A3B8]">{s.name}</p>
                  </div>
                  <Sparkline data={s.sparkline} positive={up} width={76} height={26} />
                </div>

                <div className="flex items-end justify-between border-t border-[#1E2633]/80 pt-3">
                  <div>
                    <div className="font-mono-num text-base font-semibold text-[#F1F5F9]">
                      {formatCurrency(s.price)}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 font-mono-num text-[11px]">
                      <span className={clsx(up ? "text-[#34D399]" : "text-[#F87171]")}>
                        {formatSignedPercent(s.change_percent)}
                      </span>
                      <span className="text-[#64748B]">
                        Vol {formatCompactNumber(s.volume)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => goStock(s.ticker, "stock")}
                      className="rounded border border-[#1E2633] bg-[#121720] px-2.5 py-1.5 text-[11px] font-medium text-[#CBD5E1] hover:border-[#2D3A4F] hover:text-white cursor-pointer"
                    >
                      Details
                    </button>
                    <button
                      onClick={() => goStock(s.ticker, "predict")}
                      className="inline-flex items-center gap-1 rounded border border-[#3B82F6]/35 bg-[#3B82F6]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#93C5FD] hover:bg-[#3B82F6]/20 cursor-pointer"
                    >
                      <BrainCircuit className="h-3 w-3" />
                      AI
                    </button>
                  </div>
                </div>
              </Panel>
            );
          })}
        </div>
      )}
    </div>
  );
}
