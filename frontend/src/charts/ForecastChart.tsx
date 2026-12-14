import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ForecastPoint, OHLCVBar } from "../types/market";

interface ForecastChartPoint {
  date: string;
  historical_close?: number | null;
  predicted_price?: number | null;
  band_95_base?: number | null;
  band_95_range?: number | null;
  band_68_base?: number | null;
  band_68_range?: number | null;
  lower_95?: number | null;
  upper_95?: number | null;
}

export function ForecastTrajectoryChart({
  historyBars,
  trajectory,
}: {
  historyBars: OHLCVBar[];
  trajectory: ForecastPoint[];
}) {
  const recentHistory = historyBars.slice(-45);
  const lastBar = recentHistory[recentHistory.length - 1];

  const rows: ForecastChartPoint[] = recentHistory.map((b, idx) => ({
    date: b.date,
    historical_close: b.close,
    predicted_price: idx === recentHistory.length - 1 ? b.close : null,
  }));

  for (const pt of trajectory) {
    rows.push({
      date: pt.date,
      historical_close: null,
      predicted_price: pt.predicted_price,
      band_95_base: pt.lower_95,
      band_95_range: Number((pt.upper_95 - pt.lower_95).toFixed(2)),
      band_68_base: pt.lower_68,
      band_68_range: Number((pt.upper_68 - pt.lower_68).toFixed(2)),
      lower_95: pt.lower_95,
      upper_95: pt.upper_95,
    });
  }

  return (
    <div className="h-[340px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={rows} margin={{ top: 12, right: 16, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="#1E2633" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#1E2633" }}
            minTickGap={28}
          />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fill: "#64748B", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={62}
            tickFormatter={(v) => `$${Number(v).toFixed(0)}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0D1117",
              borderColor: "#2D3A4F",
              borderRadius: 6,
              fontSize: 11,
            }}
            labelStyle={{ color: "#94A3B8", marginBottom: 4 }}
            formatter={(val: number, name: string, item) => {
              if (name === "band_95_base" || name === "band_68_base") return [null, null];
              if (name === "band_95_range") {
                const p = item.payload as ForecastChartPoint;
                return [`$${p.lower_95?.toFixed(2)} – $${p.upper_95?.toFixed(2)}`, "95% Interval"];
              }
              if (name === "band_68_range") return [null, null];
              const label =
                name === "historical_close" ? "Historical Close" : "AI Predicted Price";
              return [`$${Number(val).toFixed(2)}`, label];
            }}
          />
          {lastBar && (
            <ReferenceLine
              x={lastBar.date}
              stroke="#334155"
              strokeDasharray="4 4"
              label={{
                value: "Forecast Origin",
                position: "insideTopLeft",
                fill: "#94A3B8",
                fontSize: 10,
              }}
            />
          )}
          {/* Stacked transparent base + range creates a true shaded confidence cone */}
          <Area
            type="monotone"
            dataKey="band_95_base"
            stackId="ci95"
            stroke="none"
            fill="transparent"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="band_95_range"
            stackId="ci95"
            stroke="none"
            fill="#3B82F6"
            fillOpacity={0.14}
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="band_68_base"
            stackId="ci68"
            stroke="none"
            fill="transparent"
            isAnimationActive={false}
          />
          <Area
            type="monotone"
            dataKey="band_68_range"
            stackId="ci68"
            stroke="none"
            fill="#3B82F6"
            fillOpacity={0.22}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="historical_close"
            stroke="#E2E8F0"
            strokeWidth={1.8}
            dot={false}
            connectNulls={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="predicted_price"
            stroke="#3B82F6"
            strokeWidth={2}
            strokeDasharray="5 3"
            dot={{ r: 2.2, fill: "#60A5FA", strokeWidth: 0 }}
            connectNulls
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
