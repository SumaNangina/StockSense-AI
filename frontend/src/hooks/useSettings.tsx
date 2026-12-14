import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../services/api";
import type { UserSettings } from "../types/market";

const DEFAULT_SETTINGS: UserSettings = {
  default_timeframe: "6M",
  default_model: "auto",
  risk_tolerance: "moderate",
  show_experimental_30d: true,
  compact_density: false,
  default_chart_type: "candlestick",
  refresh_interval_seconds: 120,
};

interface SettingsContextValue {
  settings: UserSettings;
  loading: boolean;
  saving: boolean;
  activeTicker: string;
  setActiveTicker: (ticker: string) => void;
  updateSettings: (patch: Partial<UserSettings>) => Promise<UserSettings>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activeTicker, setActiveTickerState] = useState<string>(
    () => localStorage.getItem("stocksense:activeTicker") || "AAPL"
  );

  const setActiveTicker = useCallback((ticker: string) => {
    const clean = ticker.trim().toUpperCase();
    if (clean) {
      localStorage.setItem("stocksense:activeTicker", clean);
      setActiveTickerState(clean);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    api
      .getSettings()
      .then((res) => {
        if (mounted) setSettings(res);
      })
      .catch(() => {
        // Use defaults if backend is warming up
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const updateSettings = useCallback(async (patch: Partial<UserSettings>) => {
    setSaving(true);
    try {
      const updated = await api.updateSettings(patch);
      setSettings(updated);
      return updated;
    } finally {
      setSaving(false);
    }
  }, []);

  return (
    <SettingsContext.Provider
      value={{ settings, loading, saving, activeTicker, setActiveTicker, updateSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used inside SettingsProvider");
  return ctx;
}
