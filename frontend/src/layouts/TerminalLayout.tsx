import React, { useEffect, useRef, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bookmark,
  BrainCircuit,
  Compass,
  Cpu,
  LayoutDashboard,
  Menu,
  Search,
  Settings,
  X,
} from "lucide-react";
import clsx from "clsx";
import { useSettings } from "../hooks/useSettings";
import { api } from "../services/api";
import type { StockSearchResult } from "../types/market";

export function TerminalLayout({ children }: { children: React.ReactNode }) {
  const { activeTicker, setActiveTicker } = useSettings();
  const navigate = useNavigate();

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<StockSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [backendStatus, setBackendStatus] = useState<{
    ok: boolean;
    db: string;
  } | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api
      .health()
      .then((h) => setBackendStatus({ ok: h.status === "ok", db: h.database_backend }))
      .catch(() => setBackendStatus({ ok: false, db: "offline" }));
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      } else if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    let active = true;
    setSearching(true);
    const timer = setTimeout(() => {
      api
        .searchSymbols(searchQuery)
        .then((res) => {
          if (active) setSearchResults(res);
        })
        .catch(() => {
          if (active) setSearchResults([]);
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [searchQuery, searchOpen]);

  const handleSelectSymbol = (symbol: string, target: "stock" | "predict" = "stock") => {
    const clean = symbol.trim().toUpperCase();
    setActiveTicker(clean);
    setSearchOpen(false);
    setSearchQuery("");
    navigate(target === "predict" ? `/predictions/${clean}` : `/stocks/${clean}`);
  };

  const navItems = [
    { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/explore", label: "Explore Stocks", icon: Compass },
    { to: `/stocks/${activeTicker}`, label: "Stock Details", icon: BarChart3 },
    { to: `/predictions/${activeTicker}`, label: "AI Predictions", icon: BrainCircuit },
    { to: `/models/${activeTicker}`, label: "Model Insights", icon: Cpu },
    { to: "/watchlist", label: "Watchlist", icon: Bookmark },
    { to: "/settings", label: "Settings", icon: Settings },
  ];

  const SidebarContent = (
    <div className="flex h-full flex-col justify-between bg-[#0D1117] border-r border-[#1E2633]">
      <div>
        <div className="flex h-14 items-center justify-between border-b border-[#1E2633] px-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded border border-[#3B82F6]/40 bg-[#3B82F6]/12 text-[#60A5FA]">
              <Activity className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <div className="text-[13px] font-semibold tracking-tight text-[#F1F5F9]">
                StockSense AI
              </div>
              <div className="text-[10px] font-mono-num uppercase tracking-wider text-[#64748B]">
                Quant Terminal
              </div>
            </div>
          </div>
          <button
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden rounded p-1 text-[#94A3B8] hover:bg-[#161C26]"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-3 pt-4 pb-2">
          <div className="mb-2 px-2 text-[10px] font-medium uppercase tracking-wider text-[#64748B]">
            Workspace
          </div>
          <nav className="space-y-0.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.label}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileNavOpen(false)}
                  className={({ isActive }) =>
                    clsx(
                      "flex items-center justify-between rounded px-2.5 py-2 text-[13px] font-medium transition-colors",
                      isActive
                        ? "bg-[#161C26] text-[#F1F5F9] border border-[#2D3A4F]"
                        : "text-[#94A3B8] hover:bg-[#121720] hover:text-[#E2E8F0] border border-transparent"
                    )
                  }
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.6} />
                    {item.label}
                  </span>
                  {(item.label === "Stock Details" ||
                    item.label === "AI Predictions" ||
                    item.label === "Model Insights") && (
                    <span className="rounded bg-[#121720] border border-[#1E2633] px-1.5 py-0.5 text-[10px] font-mono-num text-[#60A5FA]">
                      {activeTicker}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="border-t border-[#1E2633] p-3.5 text-[11px]">
        <div className="rounded border border-[#1E2633] bg-[#080A0F] p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[#64748B]">API Engine</span>
            <span className="inline-flex items-center gap-1.5 font-mono-num text-[10px]">
              <span
                className={clsx(
                  "h-1.5 w-1.5 rounded-full",
                  backendStatus?.ok ? "bg-[#10B981]" : "bg-[#EF4444]"
                )}
              />
              {backendStatus?.ok ? "CONNECTED" : "OFFLINE"}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between">
            <span className="text-[#64748B]">Storage</span>
            <span className="font-mono-num text-[10px] uppercase text-[#94A3B8]">
              {backendStatus?.db || "—"}
            </span>
          </div>
        </div>
        <p className="mt-2.5 text-[10px] leading-relaxed text-[#64748B]">
          Research &amp; analytical tool only. Forecasts are statistical estimates, not financial advice.
        </p>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#080A0F] text-[#F1F5F9]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[236px] shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 w-[248px] h-full">{SidebarContent}</div>
        </div>
      )}

      <div className="flex flex-1 flex-col min-w-0">
        {/* Top Command Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#1E2633] bg-[#080A0F]/90 backdrop-blur-md px-4 lg:px-6">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden rounded border border-[#1E2633] bg-[#0D1117] p-1.5 text-[#94A3B8] hover:text-white"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>

            {/* Symbol Search Command Input */}
            <div ref={searchBoxRef} className="relative w-full max-w-md">
              <div className="flex items-center gap-2 rounded border border-[#1E2633] bg-[#0D1117] px-3 py-1.5 focus-within:border-[#3B82F6] transition-colors">
                <Search className="h-3.5 w-3.5 text-[#64748B] shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setSearchOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && searchQuery.trim()) {
                      handleSelectSymbol(searchQuery);
                    }
                  }}
                  placeholder="Search symbol or company (e.g., AAPL, NVDA, SPY)..."
                  className="w-full bg-transparent text-xs text-[#F1F5F9] placeholder-[#64748B] focus:outline-none"
                />
                <kbd className="hidden sm:inline-block rounded border border-[#1E2633] bg-[#121720] px-1.5 py-0.5 text-[10px] font-mono-num text-[#64748B]">
                  ⌘K
                </kbd>
              </div>

              {searchOpen && (
                <div className="absolute left-0 right-0 top-full mt-1.5 z-40 rounded-md border border-[#2D3A4F] bg-[#0D1117] shadow-2xl overflow-hidden">
                  <div className="flex items-center justify-between border-b border-[#1E2633] px-3 py-1.5 text-[10px] uppercase tracking-wider text-[#64748B]">
                    <span>{searching ? "Searching Yahoo Finance..." : "Select Symbol"}</span>
                    <span>Enter to open</span>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#1E2633]/60">
                    {searchResults.length === 0 && !searching ? (
                      <div className="px-3 py-4 text-xs text-[#64748B]">
                        No matching equities found. Press Enter to query "{searchQuery.toUpperCase()}" directly.
                      </div>
                    ) : (
                      searchResults.map((item) => (
                        <div
                          key={item.ticker}
                          className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-[#161C26] transition-colors"
                        >
                          <button
                            onClick={() => handleSelectSymbol(item.ticker, "stock")}
                            className="flex flex-1 items-center gap-3 text-left cursor-pointer"
                          >
                            <span className="w-16 font-mono-num text-xs font-semibold text-[#60A5FA]">
                              {item.ticker}
                            </span>
                            <span className="truncate text-xs text-[#E2E8F0]">
                              {item.name}
                            </span>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {item.exchange && (
                              <span className="hidden sm:inline text-[10px] text-[#64748B]">
                                {item.exchange}
                              </span>
                            )}
                            <button
                              onClick={() => handleSelectSymbol(item.ticker, "predict")}
                              className="rounded border border-[#2D3A4F] bg-[#121720] px-2 py-0.5 text-[10px] font-medium text-[#94A3B8] hover:text-white hover:border-[#3B82F6] cursor-pointer"
                            >
                              AI Forecast
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => navigate(`/stocks/${activeTicker}`)}
              className="hidden sm:inline-flex items-center gap-1.5 rounded border border-[#1E2633] bg-[#0D1117] px-2.5 py-1.5 text-xs hover:border-[#2D3A4F] transition-colors cursor-pointer"
            >
              <span className="text-[#64748B]">Active:</span>
              <span className="font-mono-num font-semibold text-[#F1F5F9]">
                {activeTicker}
              </span>
            </button>
            <button
              onClick={() => navigate(`/predictions/${activeTicker}`)}
              className="inline-flex items-center gap-1.5 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/12 px-2.5 py-1.5 text-xs font-medium text-[#93C5FD] hover:bg-[#3B82F6]/20 transition-colors cursor-pointer"
            >
              <BrainCircuit className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Run Forecast</span>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="flex-1 px-4 py-5 lg:px-6 max-w-[1480px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
