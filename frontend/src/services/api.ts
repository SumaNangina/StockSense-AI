import type {
  MarketOverviewResponse,
  ModelChoice,
  PredictionResponse,
  StockDetailResponse,
  StockExplorerResponse,
  StockHistoryResponse,
  StockSearchResult,
  TimeframeOption,
  UserSettings,
  WatchlistItem,
} from "../types/market";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${API_BASE}${path}`;
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    ...init,
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) {
        detail = typeof data.detail === "string" ? data.detail : JSON.stringify(data.detail);
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(res.status, detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export const api = {
  health: () =>
    request<{ status: string; service: string; database_backend: string; redis_enabled: boolean }>(
      "/api/health"
    ),

  getMarketOverview: () => request<MarketOverviewResponse>("/api/market/overview"),

  exploreStocks: (params?: { q?: string; sector?: string; sort_by?: string }) => {
    const search = new URLSearchParams();
    if (params?.q) search.set("q", params.q);
    if (params?.sector) search.set("sector", params.sector);
    if (params?.sort_by) search.set("sort_by", params.sort_by);
    const qs = search.toString();
    return request<StockExplorerResponse>(`/api/market/explore${qs ? `?${qs}` : ""}`);
  },

  searchSymbols: (q: string) =>
    request<StockSearchResult[]>(`/api/market/search?q=${encodeURIComponent(q)}`),

  getStockDetail: (ticker: string) =>
    request<StockDetailResponse>(`/api/market/stocks/${encodeURIComponent(ticker)}`),

  getStockHistory: (ticker: string, timeframe: TimeframeOption = "6M") =>
    request<StockHistoryResponse>(
      `/api/market/stocks/${encodeURIComponent(ticker)}/history?timeframe=${timeframe}`
    ),

  getPredictions: (
    ticker: string,
    model: ModelChoice = "auto",
    forceRetrain = false
  ) =>
    request<PredictionResponse>(
      `/api/predictions/${encodeURIComponent(ticker)}?model=${model}&force_retrain=${forceRetrain}`
    ),

  getWatchlist: () => request<WatchlistItem[]>("/api/watchlist"),

  addToWatchlist: (payload: {
    ticker: string;
    notes?: string;
    target_price?: number | null;
    alert_direction?: "above" | "below" | "none";
  }) =>
    request<WatchlistItem>("/api/watchlist", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateWatchlistItem: (
    ticker: string,
    payload: {
      notes?: string;
      target_price?: number | null;
      alert_direction?: "above" | "below" | "none";
    }
  ) =>
    request<WatchlistItem>(`/api/watchlist/${encodeURIComponent(ticker)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  removeFromWatchlist: (ticker: string) =>
    request<void>(`/api/watchlist/${encodeURIComponent(ticker)}`, {
      method: "DELETE",
    }),

  getSettings: () => request<UserSettings>("/api/settings"),

  updateSettings: (payload: Partial<UserSettings>) =>
    request<UserSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(payload),
    }),
};
