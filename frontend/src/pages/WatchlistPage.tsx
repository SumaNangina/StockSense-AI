import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bookmark, BrainCircuit, Plus, Save, Trash2 } from "lucide-react";
import clsx from "clsx";
import { Sparkline } from "../charts/Sparkline";
import { EmptyState, ErrorBanner, Panel, PanelHeader, Skeleton } from "../components/ui/Primitives";
import { useSettings } from "../hooks/useSettings";
import { api } from "../services/api";
import type { WatchlistItem } from "../types/market";
import { formatCurrency, formatSignedPercent } from "../utils/formatters";

export function WatchlistPage() {
  const navigate = useNavigate();
  const { setActiveTicker } = useSettings();

  const [items, setItems] = useState<WatchlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newTicker, setNewTicker] = useState("");
  const [newTarget, setNewTarget] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  const [editingTicker, setEditingTicker] = useState<string | null>(null);
  const [editNotes, setEditNotes] = useState("");
  const [editTarget, setEditTarget] = useState("");

  const loadWatchlist = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getWatchlist();
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load watchlist.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWatchlist();
  }, [loadWatchlist]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const sym = newTicker.trim().toUpperCase();
    if (!sym) return;
    setAdding(true);
    setAddError(null);
    try {
      const targetNum = newTarget.trim() ? Number(newTarget) : null;
      await api.addToWatchlist({
        ticker: sym,
        notes: newNotes.trim(),
        target_price: targetNum && targetNum > 0 ? targetNum : null,
        alert_direction: targetNum && targetNum > 0 ? "above" : "none",
      });
      setNewTicker("");
      setNewTarget("");
      setNewNotes("");
      await loadWatchlist();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Could not add symbol.");
    } finally {
      setAdding(false);
    }
  };

  const handleSaveEdit = async (ticker: string) => {
    const targetNum = editTarget.trim() ? Number(editTarget) : null;
    try {
      await api.updateWatchlistItem(ticker, {
        notes: editNotes,
        target_price: targetNum && targetNum > 0 ? targetNum : null,
        alert_direction: targetNum && targetNum > 0 ? "above" : "none",
      });
      setEditingTicker(null);
      await loadWatchlist();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update item.");
    }
  };

  const handleDelete = async (ticker: string) => {
    try {
      await api.removeFromWatchlist(ticker);
      setItems((prev) => prev.filter((item) => item.ticker !== ticker));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove symbol.");
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[#F1F5F9]">
          Watchlist
        </h1>
        <p className="text-xs text-[#64748B]">
          Persisted watchlist synced with real market quotes, price targets, and research notes.
        </p>
      </div>

      {/* Add Symbol Form */}
      <Panel className="p-4">
        <form onSubmit={handleAdd} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-[11px] text-[#94A3B8] mb-1">Ticker Symbol</label>
            <input
              type="text"
              value={newTicker}
              onChange={(e) => setNewTicker(e.target.value.toUpperCase())}
              placeholder="e.g., NVDA, AMZN, SPY"
              className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs font-mono-num text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-[11px] text-[#94A3B8] mb-1">Target Price ($)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={newTarget}
              onChange={(e) => setNewTarget(e.target.value)}
              placeholder="Optional"
              className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs font-mono-num text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div className="md:col-span-5">
            <label className="block text-[11px] text-[#94A3B8] mb-1">Research Note</label>
            <input
              type="text"
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Thesis or key support/resistance level..."
              className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs text-[#F1F5F9] placeholder-[#64748B] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={adding || !newTicker.trim()}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-3 py-2 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/25 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {adding ? "Validating..." : "Add Symbol"}
            </button>
          </div>
        </form>
        {addError && <p className="mt-2 text-xs text-[#F87171]">{addError}</p>}
      </Panel>

      {error && <ErrorBanner message={error} onRetry={loadWatchlist} />}

      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bookmark className="h-5 w-5" />}
          title="Your watchlist is empty"
          description="Add any valid stock or ETF symbol above to monitor quotes, targets, and jump straight to ML forecasts."
        />
      ) : (
        <Panel>
          <PanelHeader
            title={`Tracked Positions (${items.length})`}
            subtitle="Quotes retrieved dynamically from Yahoo Finance"
          />
          <div className="divide-y divide-[#1E2633]/70">
            {items.map((item) => {
              const q = item.quote;
              const up = (q?.change_percent ?? 0) >= 0;
              const isEditing = editingTicker === item.ticker;
              const targetDeltaPct =
                q && item.target_price
                  ? ((item.target_price - q.price) / q.price) * 100
                  : null;

              return (
                <div key={item.ticker} className="px-4 py-3.5 hover:bg-[#121720]/70 transition-colors">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-[180px]">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => {
                            setActiveTicker(item.ticker);
                            navigate(`/stocks/${item.ticker}`);
                          }}
                          className="font-mono-num text-sm font-semibold text-[#F1F5F9] hover:text-[#60A5FA] cursor-pointer"
                        >
                          {item.ticker}
                        </button>
                        <span className="rounded border border-[#1E2633] bg-[#080A0F] px-1.5 py-0.5 text-[10px] text-[#64748B]">
                          {item.sector}
                        </span>
                      </div>
                      <div className="text-xs text-[#94A3B8]">{item.display_name}</div>
                    </div>

                    <div className="hidden md:block">
                      {q && <Sparkline data={q.sparkline} positive={up} width={88} height={24} />}
                    </div>

                    <div className="font-mono-num text-right">
                      <div className="text-sm font-semibold text-[#F1F5F9]">
                        {q ? formatCurrency(q.price) : "—"}
                      </div>
                      <div
                        className={clsx(
                          "text-xs",
                          up ? "text-[#34D399]" : "text-[#F87171]"
                        )}
                      >
                        {q ? formatSignedPercent(q.change_percent) : "—"}
                      </div>
                    </div>

                    <div className="font-mono-num text-right min-w-[110px]">
                      <div className="text-[10px] uppercase text-[#64748B]">Target</div>
                      <div className="text-xs text-[#CBD5E1]">
                        {item.target_price ? formatCurrency(item.target_price) : "Not set"}
                      </div>
                      {targetDeltaPct !== null && (
                        <div className="text-[10px] text-[#64748B]">
                          {formatSignedPercent(targetDeltaPct)} away
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => {
                          setActiveTicker(item.ticker);
                          navigate(`/predictions/${item.ticker}`);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-[#3B82F6]/35 bg-[#3B82F6]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#93C5FD] hover:bg-[#3B82F6]/20 cursor-pointer"
                      >
                        <BrainCircuit className="h-3.5 w-3.5" />
                        Forecast
                      </button>
                      <button
                        onClick={() => {
                          if (isEditing) {
                            setEditingTicker(null);
                          } else {
                            setEditingTicker(item.ticker);
                            setEditNotes(item.notes || "");
                            setEditTarget(item.target_price ? String(item.target_price) : "");
                          }
                        }}
                        className="rounded border border-[#1E2633] bg-[#121720] px-2.5 py-1.5 text-[11px] text-[#94A3B8] hover:text-white cursor-pointer"
                      >
                        {isEditing ? "Cancel" : "Edit"}
                      </button>
                      <button
                        onClick={() => handleDelete(item.ticker)}
                        className="rounded border border-[#1E2633] bg-[#121720] p-1.5 text-[#64748B] hover:border-[#EF4444]/40 hover:text-[#F87171] cursor-pointer"
                        aria-label={`Remove ${item.ticker}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {!isEditing && item.notes && (
                    <p className="mt-2 text-xs text-[#64748B]">{item.notes}</p>
                  )}

                  {isEditing && (
                    <div className="mt-3 flex flex-col sm:flex-row gap-2 border-t border-[#1E2633] pt-3">
                      <input
                        type="number"
                        step="0.01"
                        value={editTarget}
                        onChange={(e) => setEditTarget(e.target.value)}
                        placeholder="Target price ($)"
                        className="sm:w-36 rounded border border-[#1E2633] bg-[#080A0F] px-2.5 py-1.5 text-xs font-mono-num text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
                      />
                      <input
                        type="text"
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        placeholder="Research notes..."
                        className="flex-1 rounded border border-[#1E2633] bg-[#080A0F] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
                      />
                      <button
                        onClick={() => handleSaveEdit(item.ticker)}
                        className="inline-flex items-center justify-center gap-1 rounded border border-[#10B981]/40 bg-[#10B981]/12 px-3 py-1.5 text-xs font-medium text-[#34D399] hover:bg-[#10B981]/20 cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" />
                        Save
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Panel>
      )}
    </div>
  );
}
