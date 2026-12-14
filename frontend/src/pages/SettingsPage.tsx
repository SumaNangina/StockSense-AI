import React, { useEffect, useState } from "react";
import { Check, Save } from "lucide-react";
import { Panel, PanelHeader } from "../components/ui/Primitives";
import { useSettings } from "../hooks/useSettings";
import type { ModelChoice, TimeframeOption, UserSettings } from "../types/market";

export function SettingsPage() {
  const { settings, saving, updateSettings } = useSettings();
  const [form, setForm] = useState<UserSettings>(settings);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await updateSettings(form);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to persist settings.");
    }
  };

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight text-[#F1F5F9]">
          Terminal Settings
        </h1>
        <p className="text-xs text-[#64748B]">
          Configure default chart timeframes, ML model selection strategy, and display density.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Panel>
          <PanelHeader
            title="Chart & Market Preferences"
            subtitle="Applied across Stock Details and Market Overview tables"
          />
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Default Historical Timeframe
              </label>
              <select
                value={form.default_timeframe}
                onChange={(e) =>
                  setForm({ ...form, default_timeframe: e.target.value as TimeframeOption })
                }
                className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="1M">1 Month (1M)</option>
                <option value="3M">3 Months (3M)</option>
                <option value="6M">6 Months (6M)</option>
                <option value="1Y">1 Year (1Y)</option>
                <option value="2Y">2 Years (2Y)</option>
                <option value="5Y">5 Years (5Y)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Default Chart Style
              </label>
              <select
                value={form.default_chart_type}
                onChange={(e) =>
                  setForm({
                    ...form,
                    default_chart_type: e.target.value as "candlestick" | "area",
                  })
                }
                className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="candlestick">OHLC Candlestick</option>
                <option value="area">Close Price Area</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Cache Refresh Interval (seconds)
              </label>
              <input
                type="number"
                min={30}
                max={3600}
                value={form.refresh_interval_seconds}
                onChange={(e) =>
                  setForm({
                    ...form,
                    refresh_interval_seconds: Math.max(30, Number(e.target.value) || 120),
                  })
                }
                className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs font-mono-num text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2">
              <div>
                <div className="text-xs font-medium text-[#CBD5E1]">Compact Table Density</div>
                <div className="text-[11px] text-[#64748B]">Tighter Bloomberg-style row spacing</div>
              </div>
              <input
                type="checkbox"
                checked={form.compact_density}
                onChange={(e) => setForm({ ...form, compact_density: e.target.checked })}
                className="h-4 w-4 accent-[#3B82F6] cursor-pointer"
              />
            </div>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title="AI Forecasting & Risk Calibration"
            subtitle="Controls default model selection in AI Predictions"
          />
          <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Preferred Prediction Model
              </label>
              <select
                value={form.default_model}
                onChange={(e) =>
                  setForm({ ...form, default_model: e.target.value as ModelChoice })
                }
                className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="auto">Auto-Select Best Validation RMSE (Recommended)</option>
                <option value="xgboost">XGBoost Regressor</option>
                <option value="random_forest">Random Forest Regressor</option>
                <option value="linear_ridge">Linear Regression (Ridge L2)</option>
                <option value="lstm">LSTM Sequence Neural Network</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#CBD5E1] mb-1.5">
                Analytical Risk Profile
              </label>
              <select
                value={form.risk_tolerance}
                onChange={(e) =>
                  setForm({
                    ...form,
                    risk_tolerance: e.target.value as "conservative" | "moderate" | "aggressive",
                  })
                }
                className="w-full rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2 text-xs text-[#F1F5F9] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="conservative">Conservative (Emphasize drawdown & bands)</option>
                <option value="moderate">Moderate (Balanced return & volatility)</option>
                <option value="aggressive">Aggressive (Momentum & directional bias)</option>
              </select>
            </div>

            <div className="sm:col-span-2 flex items-center justify-between rounded border border-[#1E2633] bg-[#080A0F] px-3 py-2.5">
              <div>
                <div className="text-xs font-medium text-[#CBD5E1]">
                  Display 30-Day Experimental Forecast
                </div>
                <div className="text-[11px] text-[#64748B]">
                  Includes recursive 30-trading-day trajectory with explicit uncertainty warning
                </div>
              </div>
              <input
                type="checkbox"
                checked={form.show_experimental_30d}
                onChange={(e) =>
                  setForm({ ...form, show_experimental_30d: e.target.checked })
                }
                className="h-4 w-4 accent-[#3B82F6] cursor-pointer"
              />
            </div>
          </div>
        </Panel>

        {error && <p className="text-xs text-[#F87171]">{error}</p>}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-4 py-2 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/25 disabled:opacity-50 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : "Save Preferences"}
          </button>
          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs text-[#34D399]">
              <Check className="h-3.5 w-3.5" />
              Preferences saved to database
            </span>
          )}
        </div>
      </form>
    </div>
  );
}
