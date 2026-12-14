import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { OHLCVBar } from "../types/market";

export function RSIChart({ bars }: { bars: OHLCVBar[] }) {
  const data = bars.filter((b) => b.rsi_14 !== null && b.rsi_14 !== undefined);

  return (
    <div className="h-[170px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#1E2633" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#1E2633" }}
            minTickGap={36}
          />
          <YAxis
            domain={[0, 100]}
            ticks={[30, 50, 70]}
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={34}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0D1117",
              borderColor: "#2D3A4F",
              borderRadius: 6,
              fontSize: 11,
            }}
            labelStyle={{ color: "#94A3B8", marginBottom: 4 }}
            formatter={(value: number) => [`${Number(value).toFixed(2)}`, "RSI (14)"]}
          />
          <ReferenceLine y={70} stroke="#EF4444" strokeDasharray="3 3" strokeOpacity={0.65} />
          <ReferenceLine y={50} stroke="#475569" strokeDasharray="2 4" strokeOpacity={0.5} />
          <ReferenceLine y={30} stroke="#10B981" strokeDasharray="3 3" strokeOpacity={0.65} />
          <Line
            type="monotone"
            dataKey="rsi_14"
            stroke="#60A5FA"
            strokeWidth={1.6}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MACDChart({ bars }: { bars: OHLCVBar[] }) {
  const data = bars.filter((b) => b.macd !== null && b.macd !== undefined);

  return (
    <div className="h-[170px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#1E2633" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#1E2633" }}
            minTickGap={36}
          />
          <YAxis
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={40}
            tickFormatter={(v) => Number(v).toFixed(1)}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0D1117",
              borderColor: "#2D3A4F",
              borderRadius: 6,
              fontSize: 11,
            }}
            labelStyle={{ color: "#94A3B8", marginBottom: 4 }}
            formatter={(value: number, name: string) => [
              Number(value).toFixed(3),
              name === "macd" ? "MACD" : name === "macd_signal" ? "Signal" : "Histogram",
            ]}
          />
          <ReferenceLine y={0} stroke="#334155" />
          <Bar dataKey="macd_hist" isAnimationActive={false}>
            {data.map((entry, idx) => (
              <Cell
                key={idx}
                fill={(entry.macd_hist ?? 0) >= 0 ? "#10B981" : "#EF4444"}
                fillOpacity={0.55}
              />
            ))}
          </Bar>
          <Line
            type="monotone"
            dataKey="macd"
            stroke="#3B82F6"
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="macd_signal"
            stroke="#F59E0B"
            strokeWidth={1.3}
            dot={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function VolumeBarChart({ bars }: { bars: OHLCVBar[] }) {
  return (
    <div className="h-[120px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={bars} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="#1E2633" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#1E2633" }}
            minTickGap={36}
          />
          <YAxis
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={46}
            tickFormatter={(v) => `${(Number(v) / 1e6).toFixed(0)}M`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0D1117",
              borderColor: "#2D3A4F",
              borderRadius: 6,
              fontSize: 11,
            }}
            formatter={(val: number) => [Number(val).toLocaleString("en-US"), "Volume"]}
          />
          <Bar dataKey="volume" isAnimationActive={false}>
            {bars.map((b, idx) => (
              <Cell
                key={idx}
                fill={b.close >= b.open ? "#10B981" : "#EF4444"}
                fillOpacity={0.45}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
