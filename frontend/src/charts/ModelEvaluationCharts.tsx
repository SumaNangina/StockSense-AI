import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  BacktestPoint,
  FeatureImportanceItem,
  ModelEvaluationEntry,
} from "../types/market";

export function ActualVsPredictedChart({
  backtest,
}: {
  backtest: BacktestPoint[];
}) {
  const firstTestIdx = backtest.findIndex((b) => b.split === "test");
  const testStartDate = firstTestIdx >= 0 ? backtest[firstTestIdx].date : undefined;

  return (
    <div className="h-[310px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={backtest} margin={{ top: 12, right: 16, left: 4, bottom: 0 }}>
          <CartesianGrid stroke="#1E2633" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#1E2633" }}
            minTickGap={34}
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
            formatter={(val: number, name: string) => [
              `$${Number(val).toFixed(2)}`,
              name === "actual_price"
                ? "Actual Close"
                : name === "predicted_price"
                  ? "Model Predicted"
                  : "Naive Baseline",
            ]}
          />
          <Legend
            wrapperStyle={{ fontSize: 11, color: "#94A3B8" }}
            formatter={(val) =>
              val === "actual_price"
                ? "Actual Close"
                : val === "predicted_price"
                  ? "Selected Model Prediction"
                  : "Naive Baseline"
            }
          />
          {testStartDate && (
            <ReferenceLine
              x={testStartDate}
              stroke="#F59E0B"
              strokeDasharray="4 4"
              label={{
                value: "Hold-out Test Split →",
                position: "insideTopLeft",
                fill: "#FBBF24",
                fontSize: 10,
              }}
            />
          )}
          <Line
            type="monotone"
            dataKey="actual_price"
            stroke="#E2E8F0"
            strokeWidth={1.8}
            dot={false}
            isAnimationActive={false}
          />
          <Line
            type="monotone"
            dataKey="predicted_price"
            stroke="#3B82F6"
            strokeWidth={1.6}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function ModelComparisonBarChart({
  models,
  metric = "rmse",
}: {
  models: ModelEvaluationEntry[];
  metric?: "rmse" | "mae" | "directional_accuracy";
}) {
  const data = models.map((m) => ({
    name: m.model_name.replace(" (Baseline)", "").replace(" Regressor", "").replace(" Neural Network", ""),
    validation: m.validation[metric],
    test: m.test[metric],
    isSelected: m.is_selected,
  }));

  const unitPrefix = metric === "directional_accuracy" ? "" : "$";
  const unitSuffix = metric === "directional_accuracy" ? "%" : "";

  return (
    <div className="h-[270px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 14, left: 0, bottom: 6 }}>
          <CartesianGrid stroke="#1E2633" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="name"
            tick={{ fill: "#94A3B8", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#1E2633" }}
          />
          <YAxis
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={false}
            width={48}
            tickFormatter={(v) => `${unitPrefix}${v}${unitSuffix}`}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0D1117",
              borderColor: "#2D3A4F",
              borderRadius: 6,
              fontSize: 11,
            }}
            formatter={(val: number, name: string) => [
              `${unitPrefix}${Number(val).toFixed(2)}${unitSuffix}`,
              name === "validation" ? "Validation Split" : "Test Split",
            ]}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="validation" name="Validation" fill="#3B82F6" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="test" name="Test" fill="#10B981" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function FeatureImportanceChart({
  features,
}: {
  features: FeatureImportanceItem[];
}) {
  const top = features.slice(0, 12).map((f) => ({
    label: f.label,
    pct: Number((f.importance * 100).toFixed(2)),
    category: f.category,
  }));

  return (
    <div className="h-[320px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={top}
          layout="vertical"
          margin={{ top: 6, right: 20, left: 10, bottom: 4 }}
        >
          <CartesianGrid stroke="#1E2633" strokeDasharray="2 3" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fill: "#64748B", fontSize: 10 }}
            tickLine={false}
            axisLine={{ stroke: "#1E2633" }}
            tickFormatter={(v) => `${v}%`}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={165}
            tick={{ fill: "#CBD5E1", fontSize: 11 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0D1117",
              borderColor: "#2D3A4F",
              borderRadius: 6,
              fontSize: 11,
            }}
            formatter={(val: number) => [`${Number(val).toFixed(2)}%`, "Relative Weight"]}
          />
          <Bar dataKey="pct" radius={[0, 3, 3, 0]} isAnimationActive={false}>
            {top.map((item, idx) => (
              <Cell
                key={idx}
                fill={idx === 0 ? "#3B82F6" : idx < 4 ? "#60A5FA" : "#334155"}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
