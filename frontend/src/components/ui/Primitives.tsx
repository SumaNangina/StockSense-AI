import React from "react";
import clsx from "clsx";
import { AlertCircle, RefreshCw } from "lucide-react";

export function Panel({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "rounded-md border border-[#1E2633] bg-[#0D1117]",
        className
      )}
    >
      {children}
    </div>
  );
}

export function PanelHeader({
  title,
  subtitle,
  right,
  className,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "flex flex-wrap items-center justify-between gap-2 border-b border-[#1E2633] px-4 py-3",
        className
      )}
    >
      <div>
        <h2 className="text-[13px] font-semibold tracking-tight text-[#F1F5F9]">
          {title}
        </h2>
        {subtitle && (
          <p className="mt-0.5 text-[11px] text-[#64748B]">{subtitle}</p>
        )}
      </div>
      {right && <div className="flex items-center gap-2">{right}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "slate",
  className,
}: {
  children: React.ReactNode;
  tone?: "emerald" | "red" | "amber" | "blue" | "slate";
  className?: string;
}) {
  const tones = {
    emerald: "border-[#10B981]/30 bg-[#10B981]/10 text-[#34D399]",
    red: "border-[#EF4444]/30 bg-[#EF4444]/10 text-[#F87171]",
    amber: "border-[#F59E0B]/30 bg-[#F59E0B]/10 text-[#FBBF24]",
    blue: "border-[#3B82F6]/30 bg-[#3B82F6]/10 text-[#60A5FA]",
    slate: "border-[#2D3A4F] bg-[#161C26] text-[#94A3B8]",
  };
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium tracking-wide uppercase font-mono-num",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function TrendPill({
  trend,
}: {
  trend: "Bullish" | "Bearish" | "Neutral";
}) {
  const tone =
    trend === "Bullish" ? "emerald" : trend === "Bearish" ? "red" : "amber";
  return <Badge tone={tone}>{trend}</Badge>;
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={clsx(
        "animate-pulse rounded bg-[#161C26] border border-[#1E2633]/60",
        className
      )}
    />
  );
}

export function ErrorBanner({
  title = "Unable to load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-md border border-[#EF4444]/30 bg-[#EF4444]/8 px-4 py-3">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="h-4 w-4 text-[#F87171] shrink-0 mt-0.5" />
        <div>
          <p className="text-xs font-medium text-[#FCA5A5]">{title}</p>
          <p className="mt-0.5 text-xs text-[#94A3B8]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 self-start sm:self-center rounded border border-[#2D3A4F] bg-[#121720] px-2.5 py-1.5 text-xs font-medium text-[#F1F5F9] hover:bg-[#161C26] transition-colors cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[#1E2633] bg-[#0D1117]/60 px-6 py-12 text-center">
      <div className="mb-3 rounded-md border border-[#1E2633] bg-[#121720] p-2.5 text-[#64748B]">
        {icon}
      </div>
      <h3 className="text-sm font-medium text-[#F1F5F9]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[#64748B]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
