import { useEffect, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type Time,
} from "lightweight-charts";
import type { OHLCVBar } from "../types/market";
import { formatCompactNumber, formatCurrency } from "../utils/formatters";

export interface OverlayState {
  sma20: boolean;
  sma50: boolean;
  sma200: boolean;
  ema: boolean;
  bollinger: boolean;
  volume: boolean;
}

export function PriceTerminalChart({
  bars,
  chartType,
  overlays,
}: {
  bars: OHLCVBar[];
  chartType: "candlestick" | "area";
  overlays: OverlayState;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const [hoverBar, setHoverBar] = useState<OHLCVBar | null>(
    bars.length ? bars[bars.length - 1] : null
  );

  useEffect(() => {
    setHoverBar(bars.length ? bars[bars.length - 1] : null);
  }, [bars]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || bars.length === 0) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: "#0D1117" },
        textColor: "#94A3B8",
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: "#151B24" },
        horzLines: { color: "#151B24" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: "#334155", labelBackgroundColor: "#1E2633" },
        horzLine: { color: "#334155", labelBackgroundColor: "#1E2633" },
      },
      rightPriceScale: {
        borderColor: "#1E2633",
      },
      timeScale: {
        borderColor: "#1E2633",
        timeVisible: false,
      },
      width: el.clientWidth,
      height: 410,
    });
    chartRef.current = chart;

    const barByDate = new Map(bars.map((b) => [b.date, b]));

    if (chartType === "candlestick") {
      const candleSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#10B981",
        downColor: "#EF4444",
        borderVisible: false,
        wickUpColor: "#10B981",
        wickDownColor: "#EF4444",
      });
      candleSeries.setData(
        bars.map((b) => ({
          time: b.date as Time,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
    } else {
      const areaSeries = chart.addSeries(AreaSeries, {
        lineColor: "#3B82F6",
        topColor: "rgba(59, 130, 246, 0.24)",
        bottomColor: "rgba(59, 130, 246, 0.01)",
        lineWidth: 2,
      });
      areaSeries.setData(
        bars.map((b) => ({
          time: b.date as Time,
          value: b.close,
        }))
      );
    }

    if (overlays.volume) {
      const volSeries = chart.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
      });
      volSeries.priceScale().applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volSeries.setData(
        bars.map((b) => ({
          time: b.date as Time,
          value: b.volume,
          color:
            b.close >= b.open
              ? "rgba(16, 185, 129, 0.28)"
              : "rgba(239, 68, 68, 0.28)",
        }))
      );
    }

    const addLineOverlay = (
      key: keyof OHLCVBar,
      color: string,
      title: string,
      lineStyle = LineStyle.Solid
    ) => {
      const pts = bars
        .filter((b) => b[key] !== null && b[key] !== undefined)
        .map((b) => ({ time: b.date as Time, value: Number(b[key]) }));
      if (pts.length === 0) return;
      const series = chart.addSeries(LineSeries, {
        color,
        lineWidth: 1,
        lineStyle,
        priceLineVisible: false,
        lastValueVisible: false,
        title,
      });
      series.setData(pts);
    };

    if (overlays.sma20) addLineOverlay("sma_20", "#3B82F6", "SMA 20");
    if (overlays.sma50) addLineOverlay("sma_50", "#F59E0B", "SMA 50");
    if (overlays.sma200) addLineOverlay("sma_200", "#A855F7", "SMA 200");
    if (overlays.ema) {
      addLineOverlay("ema_12", "#38BDF8", "EMA 12", LineStyle.Dotted);
      addLineOverlay("ema_26", "#FB7185", "EMA 26", LineStyle.Dotted);
    }
    if (overlays.bollinger) {
      addLineOverlay("bb_upper", "#64748B", "BB Upper", LineStyle.Dashed);
      addLineOverlay("bb_lower", "#64748B", "BB Lower", LineStyle.Dashed);
    }

    chart.timeScale().fitContent();

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoverBar(bars[bars.length - 1]);
        return;
      }
      const key = String(param.time);
      const found = barByDate.get(key);
      if (found) setHoverBar(found);
    });

    const observer = new ResizeObserver(() => {
      if (el) {
        chart.applyOptions({ width: el.clientWidth });
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, chartType, overlays]);

  return (
    <div className="relative">
      {hoverBar && (
        <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-[#1E2633] bg-[#080A0F] px-3 py-1.5 font-mono-num text-[11px] text-[#94A3B8]">
          <span className="text-[#CBD5E1] font-medium">{hoverBar.date}</span>
          <span>
            O <span className="text-[#F1F5F9]">{formatCurrency(hoverBar.open)}</span>
          </span>
          <span>
            H <span className="text-[#F1F5F9]">{formatCurrency(hoverBar.high)}</span>
          </span>
          <span>
            L <span className="text-[#F1F5F9]">{formatCurrency(hoverBar.low)}</span>
          </span>
          <span>
            C{" "}
            <span
              className={
                hoverBar.close >= hoverBar.open ? "text-[#34D399]" : "text-[#F87171]"
              }
            >
              {formatCurrency(hoverBar.close)}
            </span>
          </span>
          <span>
            Vol <span className="text-[#CBD5E1]">{formatCompactNumber(hoverBar.volume)}</span>
          </span>
          {overlays.sma20 && hoverBar.sma_20 != null && (
            <span className="text-[#60A5FA]">SMA20 {hoverBar.sma_20.toFixed(2)}</span>
          )}
          {overlays.sma50 && hoverBar.sma_50 != null && (
            <span className="text-[#FBBF24]">SMA50 {hoverBar.sma_50.toFixed(2)}</span>
          )}
        </div>
      )}
      <div ref={containerRef} className="w-full" />
    </div>
  );
}
