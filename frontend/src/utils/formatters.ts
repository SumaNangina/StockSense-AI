import type { DataStatus } from "../types/market";

export function formatCurrency(value?: number | null, currency = "USD"): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency || "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

export function formatNumber(value?: number | null, decimals = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatSignedPercent(value?: number | null, decimals = 2): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(decimals)}%`;
}

export function formatCompactNumber(value?: number | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const abs = Math.abs(value);
  if (abs >= 1e12) return `${(value / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toLocaleString("en-US");
}

export function formatMarketCap(value?: number | null): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return `$${formatCompactNumber(value)}`;
}

export function dataStatusLabel(status: DataStatus): {
  label: string;
  tone: "emerald" | "amber" | "slate" | "blue";
} {
  switch (status) {
    case "delayed_quote":
      return { label: "DELAYED ~15M", tone: "amber" };
    case "market_closed_last":
      return { label: "LAST CLOSE", tone: "blue" };
    case "cached_snapshot":
      return { label: "CACHED SNAPSHOT", tone: "amber" };
    case "historical_eod":
    default:
      return { label: "HISTORICAL EOD", tone: "slate" };
  }
}
