"""Real market data ingestion, caching, search, and provenance tracking via yfinance."""

from __future__ import annotations

import json
import logging
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
import pandas as pd
import yfinance as yf
from sqlalchemy.orm import Session

from backend.config import get_settings
from backend.database import SessionLocal
from backend.models.db_models import MarketCacheEntry
from backend.models.schemas import (
    DataProvenance,
    DataStatusType,
    IndexQuote,
    MarketOverviewResponse,
    OHLCVBar,
    StockDetailResponse,
    StockExplorerResponse,
    StockFundamentals,
    StockHistoryResponse,
    StockQuote,
    StockSearchResult,
    TechnicalSummary,
)
from backend.utils.indicators import clean_ohlcv_dataframe, compute_chart_indicators

logger = logging.getLogger(__name__)

MARKET_INDICES: List[Tuple[str, str]] = [
    ("^GSPC", "S&P 500"),
    ("^IXIC", "NASDAQ Composite"),
    ("^DJI", "Dow Jones"),
    ("^RUT", "Russell 2000"),
    ("^VIX", "CBOE VIX"),
]

# Static symbol directory metadata only (never prices)
TRACKED_UNIVERSE: Dict[str, Dict[str, str]] = {
    "AAPL": {"name": "Apple Inc.", "sector": "Technology", "exchange": "NASDAQ"},
    "MSFT": {"name": "Microsoft Corporation", "sector": "Technology", "exchange": "NASDAQ"},
    "NVDA": {"name": "NVIDIA Corporation", "sector": "Technology", "exchange": "NASDAQ"},
    "GOOGL": {"name": "Alphabet Inc.", "sector": "Communication Services", "exchange": "NASDAQ"},
    "AMZN": {"name": "Amazon.com, Inc.", "sector": "Consumer Discretionary", "exchange": "NASDAQ"},
    "META": {"name": "Meta Platforms, Inc.", "sector": "Communication Services", "exchange": "NASDAQ"},
    "TSLA": {"name": "Tesla, Inc.", "sector": "Consumer Discretionary", "exchange": "NASDAQ"},
    "AVGO": {"name": "Broadcom Inc.", "sector": "Technology", "exchange": "NASDAQ"},
    "AMD": {"name": "Advanced Micro Devices, Inc.", "sector": "Technology", "exchange": "NASDAQ"},
    "ORCL": {"name": "Oracle Corporation", "sector": "Technology", "exchange": "NYSE"},
    "CRM": {"name": "Salesforce, Inc.", "sector": "Technology", "exchange": "NYSE"},
    "PLTR": {"name": "Palantir Technologies Inc.", "sector": "Technology", "exchange": "NASDAQ"},
    "NFLX": {"name": "Netflix, Inc.", "sector": "Communication Services", "exchange": "NASDAQ"},
    "JPM": {"name": "JPMorgan Chase & Co.", "sector": "Financials", "exchange": "NYSE"},
    "V": {"name": "Visa Inc.", "sector": "Financials", "exchange": "NYSE"},
    "MA": {"name": "Mastercard Incorporated", "sector": "Financials", "exchange": "NYSE"},
    "UNH": {"name": "UnitedHealth Group Incorporated", "sector": "Healthcare", "exchange": "NYSE"},
    "LLY": {"name": "Eli Lilly and Company", "sector": "Healthcare", "exchange": "NYSE"},
    "XOM": {"name": "Exxon Mobil Corporation", "sector": "Energy", "exchange": "NYSE"},
    "CVX": {"name": "Chevron Corporation", "sector": "Energy", "exchange": "NYSE"},
    "COST": {"name": "Costco Wholesale Corporation", "sector": "Consumer Staples", "exchange": "NASDAQ"},
    "WMT": {"name": "Walmart Inc.", "sector": "Consumer Staples", "exchange": "NYSE"},
    "KO": {"name": "The Coca-Cola Company", "sector": "Consumer Staples", "exchange": "NYSE"},
    "PG": {"name": "The Procter & Gamble Company", "sector": "Consumer Staples", "exchange": "NYSE"},
}

TIMEFRAME_BAR_WINDOWS: Dict[str, int] = {
    "1M": 22,
    "3M": 63,
    "6M": 126,
    "1Y": 252,
    "2Y": 504,
    "5Y": 1260,
}


class MarketDataError(RuntimeError):
    """Raised when live/cached market data cannot be retrieved."""


class MarketDataService:
    """Thread-safe market data fetcher with memory + optional Redis + DB cache fallback."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._mem_cache: Dict[str, Tuple[float, Any]] = {}
        self._redis_client = self._init_redis()

    def _init_redis(self) -> Any:
        settings = get_settings()
        if not settings.redis_url:
            return None
        try:
            import redis  # type: ignore

            client = redis.Redis.from_url(settings.redis_url, decode_responses=True, socket_timeout=1.5)
            client.ping()
            logger.info("Redis cache enabled for StockSense AI.")
            return client
        except Exception as exc:
            logger.warning("Redis unavailable (%s); continuing with in-memory + DB cache.", exc)
            return None

    def _get_cached(self, key: str) -> Optional[Any]:
        now = time.time()
        with self._lock:
            entry = self._mem_cache.get(key)
            if entry and entry[0] > now:
                return entry[1]

        if self._redis_client is not None:
            try:
                raw = self._redis_client.get(f"stocksense:{key}")
                if raw:
                    data = json.loads(raw)
                    with self._lock:
                        self._mem_cache[key] = (now + 60, data)
                    return data
            except Exception:
                pass

        with SessionLocal() as db:
            row = db.get(MarketCacheEntry, key)
            if row is not None:
                expires = row.expires_at
                if expires.tzinfo is None:
                    expires = expires.replace(tzinfo=timezone.utc)
                if expires > datetime.now(timezone.utc):
                    return row.payload_json
        return None

    def _get_stale_db_cache(self, key: str) -> Optional[Tuple[Any, str]]:
        with SessionLocal() as db:
            row = db.get(MarketCacheEntry, key)
            if row is not None:
                fetched = row.fetched_at.isoformat() if row.fetched_at else datetime.now(timezone.utc).isoformat()
                return row.payload_json, fetched
        return None

    def _set_cached(
        self,
        key: str,
        category: str,
        payload: Any,
        ttl_seconds: int,
        data_status: str = "historical_eod",
    ) -> None:
        now_ts = time.time()
        with self._lock:
            self._mem_cache[key] = (now_ts + ttl_seconds, payload)

        if self._redis_client is not None:
            try:
                self._redis_client.setex(f"stocksense:{key}", ttl_seconds, json.dumps(payload))
            except Exception:
                pass

        now_dt = datetime.now(timezone.utc)
        expires_dt = now_dt + timedelta(seconds=ttl_seconds)
        with SessionLocal() as db:
            existing = db.get(MarketCacheEntry, key)
            if existing is None:
                existing = MarketCacheEntry(
                    cache_key=key,
                    category=category,
                    payload_json=payload,
                    data_status=data_status,
                    source="yfinance",
                    fetched_at=now_dt,
                    expires_at=expires_dt,
                )
                db.add(existing)
            else:
                existing.payload_json = payload
                existing.data_status = data_status
                existing.fetched_at = now_dt
                existing.expires_at = expires_dt
            db.commit()

    @staticmethod
    def _extract_ticker_df(batch_df: pd.DataFrame, symbol: str, single_symbol: bool = False) -> pd.DataFrame:
        if batch_df is None or batch_df.empty:
            return pd.DataFrame()
        if single_symbol or not isinstance(batch_df.columns, pd.MultiIndex):
            df = batch_df.copy()
        else:
            lvl0 = set(batch_df.columns.get_level_values(0))
            lvl1 = set(batch_df.columns.get_level_values(1))
            if symbol in lvl0:
                df = batch_df[symbol].copy()
            elif symbol in lvl1:
                df = batch_df.xs(symbol, axis=1, level=1).copy()
            else:
                return pd.DataFrame()
        cleaned, _ = clean_ohlcv_dataframe(df)
        return cleaned

    @staticmethod
    def _classify_data_status(latest_bar_date: pd.Timestamp, market_state: str = "CLOSED") -> Tuple[DataStatusType, Optional[int], str]:
        now_utc = datetime.now(timezone.utc)
        bar_dt = latest_bar_date.to_pydatetime().replace(tzinfo=timezone.utc)
        age_hours = (now_utc - bar_dt).total_seconds() / 3600.0
        state_upper = (market_state or "UNKNOWN").upper()

        if state_upper == "REGULAR":
            return (
                "delayed_quote",
                15,
                "Market quotes via Yahoo Finance may be delayed up to 15 minutes during active sessions.",
            )
        if age_hours <= 72:
            return (
                "market_closed_last",
                None,
                "Market session is closed or outside regular hours. Displaying latest verified closing bar.",
            )
        return (
            "historical_eod",
            None,
            "Displaying historical end-of-day market data fetched from Yahoo Finance.",
        )

    def fetch_historical_ohlcv(self, ticker: str, period: str = "5y") -> Tuple[pd.DataFrame, str]:
        """Fetch and clean historical OHLCV bars, storing a snapshot CSV under datasets/."""
        symbol = ticker.strip().upper()
        settings = get_settings()
        cache_key = f"ohlcv:{symbol}:{period}"

        cached = self._get_cached(cache_key)
        if cached is not None and isinstance(cached, dict) and "records" in cached:
            df = pd.DataFrame(cached["records"])
            df["Date"] = pd.to_datetime(df["Date"])
            df = df.set_index("Date")
            return df, cached.get("as_of", df.index[-1].strftime("%Y-%m-%d"))

        try:
            raw = yf.download(
                symbol,
                period=period,
                interval="1d",
                auto_adjust=False,
                progress=False,
                threads=False,
            )
            cleaned = self._extract_ticker_df(raw, symbol, single_symbol=True)
            if cleaned.empty:
                raise MarketDataError(f"No historical OHLCV data returned for symbol '{symbol}'.")

            as_of = cleaned.index[-1].strftime("%Y-%m-%d")
            records = [
                {
                    "Date": idx.strftime("%Y-%m-%d"),
                    "Open": round(float(row["Open"]), 4),
                    "High": round(float(row["High"]), 4),
                    "Low": round(float(row["Low"]), 4),
                    "Close": round(float(row["Close"]), 4),
                    "Volume": int(row["Volume"]),
                }
                for idx, row in cleaned.iterrows()
            ]
            self._set_cached(
                cache_key,
                "ohlcv",
                {"as_of": as_of, "records": records},
                ttl_seconds=settings.historical_cache_ttl_seconds,
                data_status="historical_eod",
            )

            # Persist clean CSV snapshot for reproducibility & notebooks
            if symbol in TRACKED_UNIVERSE and period == "5y":
                csv_path = Path(settings.datasets_dir) / f"{symbol}_5y_ohlcv.csv"
                cleaned.to_csv(csv_path, index_label="Date")

            return cleaned, as_of
        except Exception as exc:
            stale = self._get_stale_db_cache(cache_key)
            if stale is not None:
                payload, _ = stale
                df = pd.DataFrame(payload["records"])
                df["Date"] = pd.to_datetime(df["Date"])
                df = df.set_index("Date")
                return df, payload.get("as_of", df.index[-1].strftime("%Y-%m-%d"))

            csv_path = Path(settings.datasets_dir) / f"{symbol}_5y_ohlcv.csv"
            if csv_path.exists():
                df = pd.read_csv(csv_path, parse_dates=["Date"], index_col="Date")
                cleaned, _ = clean_ohlcv_dataframe(df)
                if not cleaned.empty:
                    return cleaned, cleaned.index[-1].strftime("%Y-%m-%d")

            raise MarketDataError(f"Failed to retrieve market data for '{symbol}': {exc}") from exc

    def _build_quote_from_df(
        self,
        symbol: str,
        df: pd.DataFrame,
        meta: Optional[Dict[str, Any]] = None,
        is_cached_snapshot: bool = False,
    ) -> StockQuote:
        latest = df.iloc[-1]
        prev = df.iloc[-2] if len(df) >= 2 else latest
        price = float(latest["Close"])
        prev_close = float(prev["Close"])
        change = price - prev_close
        change_pct = (change / prev_close * 100.0) if prev_close else 0.0

        info = TRACKED_UNIVERSE.get(symbol, {})
        meta = meta or {}
        market_state = str(meta.get("marketState") or "CLOSED")
        status, _, _ = self._classify_data_status(df.index[-1], market_state)
        if is_cached_snapshot:
            status = "cached_snapshot"

        spark = [round(float(x), 2) for x in df["Close"].tail(20).tolist()]
        avg_vol_val = int(df["Volume"].tail(20).mean()) if len(df) >= 5 else int(latest["Volume"])

        return StockQuote(
            ticker=symbol,
            name=str(meta.get("shortName") or meta.get("longName") or info.get("name") or symbol),
            sector=str(meta.get("sector") or info.get("sector") or "Equities"),
            exchange=str(meta.get("exchange") or info.get("exchange") or "US"),
            currency=str(meta.get("currency") or "USD"),
            price=round(price, 2),
            change=round(change, 2),
            change_percent=round(change_pct, 2),
            previous_close=round(prev_close, 2),
            open_price=round(float(latest["Open"]), 2),
            day_high=round(float(latest["High"]), 2),
            day_low=round(float(latest["Low"]), 2),
            volume=int(latest["Volume"]),
            avg_volume=int(meta.get("averageVolume") or avg_vol_val),
            market_cap=float(meta["marketCap"]) if meta.get("marketCap") else None,
            fifty_two_week_high=float(meta["fiftyTwoWeekHigh"]) if meta.get("fiftyTwoWeekHigh") else None,
            fifty_two_week_low=float(meta["fiftyTwoWeekLow"]) if meta.get("fiftyTwoWeekLow") else None,
            pe_ratio=round(float(meta["trailingPE"]), 2) if meta.get("trailingPE") else None,
            sparkline=spark,
            data_status=status,
            market_state=market_state,
            as_of=df.index[-1].strftime("%Y-%m-%d"),
        )

    def _safe_ticker_info(self, symbol: str) -> Dict[str, Any]:
        cache_key = f"info:{symbol}"
        cached = self._get_cached(cache_key)
        if isinstance(cached, dict):
            return cached
        try:
            tk = yf.Ticker(symbol)
            info = tk.info or {}
            compact = {
                "shortName": info.get("shortName"),
                "longName": info.get("longName"),
                "sector": info.get("sector"),
                "industry": info.get("industry"),
                "exchange": info.get("exchange"),
                "currency": info.get("currency"),
                "website": info.get("website"),
                "longBusinessSummary": info.get("longBusinessSummary"),
                "marketCap": info.get("marketCap"),
                "trailingPE": info.get("trailingPE"),
                "forwardPE": info.get("forwardPE"),
                "beta": info.get("beta"),
                "dividendYield": info.get("dividendYield"),
                "fiftyTwoWeekHigh": info.get("fiftyTwoWeekHigh"),
                "fiftyTwoWeekLow": info.get("fiftyTwoWeekLow"),
                "averageVolume": info.get("averageVolume"),
                "marketState": info.get("marketState"),
            }
            self._set_cached(cache_key, "info", compact, ttl_seconds=3600, data_status="historical_eod")
            return compact
        except Exception as exc:
            logger.debug("Ticker info fetch skipped for %s: %s", symbol, exc)
            return {}

    def get_market_overview(self) -> MarketOverviewResponse:
        """Fetch real indices and tracked equity universe, dynamically ranking gainers/losers/active."""
        settings = get_settings()
        cache_key = "market:overview:v1"
        cached = self._get_cached(cache_key)
        if cached is not None:
            return MarketOverviewResponse.model_validate(cached)

        index_symbols = [sym for sym, _ in MARKET_INDICES]
        stock_symbols = list(TRACKED_UNIVERSE.keys())
        all_symbols = index_symbols + stock_symbols

        try:
            batch = yf.download(
                all_symbols,
                period="2mo",
                interval="1d",
                group_by="ticker",
                auto_adjust=False,
                threads=True,
                progress=False,
            )
            if batch is None or batch.empty:
                raise MarketDataError("Empty market batch returned by Yahoo Finance.")

            indices: List[IndexQuote] = []
            latest_bar_ts: Optional[pd.Timestamp] = None

            for sym, label in MARKET_INDICES:
                df = self._extract_ticker_df(batch, sym)
                if len(df) < 2:
                    continue
                latest = df.iloc[-1]
                prev = df.iloc[-2]
                price = float(latest["Close"])
                prev_close = float(prev["Close"])
                chg = price - prev_close
                chg_pct = (chg / prev_close * 100.0) if prev_close else 0.0
                latest_bar_ts = df.index[-1]
                status, _, _ = self._classify_data_status(df.index[-1], "CLOSED")
                indices.append(
                    IndexQuote(
                        symbol=sym,
                        name=label,
                        price=round(price, 2),
                        change=round(chg, 2),
                        change_percent=round(chg_pct, 2),
                        previous_close=round(prev_close, 2),
                        sparkline=[round(float(x), 2) for x in df["Close"].tail(20).tolist()],
                        data_status=status,
                        as_of=df.index[-1].strftime("%Y-%m-%d"),
                    )
                )

            universe: List[StockQuote] = []
            for sym in stock_symbols:
                df = self._extract_ticker_df(batch, sym)
                if len(df) < 2:
                    continue
                latest_bar_ts = df.index[-1] if latest_bar_ts is None else max(latest_bar_ts, df.index[-1])
                universe.append(self._build_quote_from_df(sym, df))

            if not universe:
                raise MarketDataError("Could not parse equity quotes from market batch.")

            ref_ts = latest_bar_ts or pd.Timestamp(datetime.now(timezone.utc).date())
            status, delay_min, disclaimer = self._classify_data_status(ref_ts, "CLOSED")
            provenance = DataProvenance(
                data_status=status,
                source="Yahoo Finance (yfinance)",
                as_of=ref_ts.strftime("%Y-%m-%d"),
                delay_minutes=delay_min,
                market_state="EOD / Latest Session",
                disclaimer=disclaimer,
            )

            gainers = sorted(universe, key=lambda q: q.change_percent, reverse=True)[:5]
            losers = sorted(universe, key=lambda q: q.change_percent)[:5]
            most_active = sorted(universe, key=lambda q: q.volume, reverse=True)[:5]

            response = MarketOverviewResponse(
                provenance=provenance,
                indices=indices,
                top_gainers=gainers,
                top_losers=losers,
                most_active=most_active,
                universe=sorted(universe, key=lambda q: q.ticker),
            )
            self._set_cached(
                cache_key,
                "overview",
                response.model_dump(mode="json"),
                ttl_seconds=settings.market_data_cache_ttl_seconds,
                data_status=status,
            )
            return response
        except Exception as exc:
            stale = self._get_stale_db_cache(cache_key)
            if stale is not None:
                payload, fetched_at = stale
                payload["provenance"]["data_status"] = "cached_snapshot"
                payload["provenance"]["disclaimer"] = (
                    f"Showing cached market snapshot from {fetched_at} because live fetch failed."
                )
                return MarketOverviewResponse.model_validate(payload)
            raise MarketDataError(f"Unable to fetch market overview: {exc}") from exc

    def explore_stocks(
        self,
        query: str = "",
        sector: str = "ALL",
        sort_by: str = "ticker",
    ) -> StockExplorerResponse:
        overview = self.get_market_overview()
        stocks = list(overview.universe)
        sectors = sorted({s.sector for s in stocks if s.sector})

        q = query.strip().lower()
        if q:
            stocks = [
                s for s in stocks if q in s.ticker.lower() or q in s.name.lower() or q in s.sector.lower()
            ]
        if sector and sector.upper() != "ALL":
            stocks = [s for s in stocks if s.sector.lower() == sector.lower()]

        if sort_by == "change_desc":
            stocks.sort(key=lambda s: s.change_percent, reverse=True)
        elif sort_by == "change_asc":
            stocks.sort(key=lambda s: s.change_percent)
        elif sort_by == "volume":
            stocks.sort(key=lambda s: s.volume, reverse=True)
        elif sort_by == "price":
            stocks.sort(key=lambda s: s.price, reverse=True)
        else:
            stocks.sort(key=lambda s: s.ticker)

        return StockExplorerResponse(
            provenance=overview.provenance,
            total=len(stocks),
            sectors=sectors,
            stocks=stocks,
        )

    def search_symbols(self, query: str) -> List[StockSearchResult]:
        q = query.strip()
        if not q:
            return [
                StockSearchResult(
                    ticker=sym,
                    name=meta["name"],
                    exchange=meta["exchange"],
                    sector=meta["sector"],
                    quote_type="EQUITY",
                )
                for sym, meta in list(TRACKED_UNIVERSE.items())[:10]
            ]

        q_lower = q.lower()
        local_matches = [
            StockSearchResult(
                ticker=sym,
                name=meta["name"],
                exchange=meta["exchange"],
                sector=meta["sector"],
                quote_type="EQUITY",
            )
            for sym, meta in TRACKED_UNIVERSE.items()
            if q_lower in sym.lower() or q_lower in meta["name"].lower()
        ]

        try:
            search = yf.Search(q, max_results=8)
            quotes = getattr(search, "quotes", []) or []
            seen = {m.ticker for m in local_matches}
            results = list(local_matches)
            for item in quotes:
                sym = str(item.get("symbol") or "").upper()
                if not sym or sym in seen or "^" in sym:
                    continue
                q_type = str(item.get("quoteType") or "EQUITY")
                if q_type not in {"EQUITY", "ETF"}:
                    continue
                seen.add(sym)
                results.append(
                    StockSearchResult(
                        ticker=sym,
                        name=str(item.get("shortname") or item.get("longname") or sym),
                        exchange=str(item.get("exchDisp") or item.get("exchange") or ""),
                        sector=str(item.get("sectorDisp") or item.get("sector") or ""),
                        quote_type=q_type,
                    )
                )
            return results[:12]
        except Exception as exc:
            logger.debug("Yahoo Search fallback used for '%s': %s", q, exc)
            return local_matches[:12]

    def get_stock_history(self, ticker: str, timeframe: str = "6M") -> StockHistoryResponse:
        symbol = ticker.strip().upper()
        tf = timeframe.upper()
        if tf not in TIMEFRAME_BAR_WINDOWS:
            tf = "6M"

        # Always fetch at least 2y (or 5y for 5Y) so SMA-200, SMA-50, and RSI have clean warm-up values
        fetch_period = "5y" if tf in {"2Y", "5Y"} else "2y"
        df, as_of = self.fetch_historical_ohlcv(symbol, period=fetch_period)
        enriched = compute_chart_indicators(df)

        window = TIMEFRAME_BAR_WINDOWS[tf]
        sliced = enriched.tail(window)

        def _opt(val: Any) -> Optional[float]:
            if pd.isna(val) or not np.isfinite(float(val)):
                return None
            return round(float(val), 4)

        bars = [
            OHLCVBar(
                date=idx.strftime("%Y-%m-%d"),
                open=round(float(row["Open"]), 2),
                high=round(float(row["High"]), 2),
                low=round(float(row["Low"]), 2),
                close=round(float(row["Close"]), 2),
                volume=int(row["Volume"]),
                sma_20=_opt(row["sma_20"]),
                sma_50=_opt(row["sma_50"]),
                sma_200=_opt(row["sma_200"]),
                ema_12=_opt(row["ema_12"]),
                ema_26=_opt(row["ema_26"]),
                bb_upper=_opt(row["bb_upper"]),
                bb_middle=_opt(row["bb_middle"]),
                bb_lower=_opt(row["bb_lower"]),
                rsi_14=_opt(row["rsi_14"]),
                macd=_opt(row["macd"]),
                macd_signal=_opt(row["macd_signal"]),
                macd_hist=_opt(row["macd_hist"]),
            )
            for idx, row in sliced.iterrows()
        ]

        status, delay_min, disclaimer = self._classify_data_status(df.index[-1], "CLOSED")
        return StockHistoryResponse(
            ticker=symbol,
            timeframe=tf,
            interval="1d",
            provenance=DataProvenance(
                data_status=status,
                source="Yahoo Finance (yfinance)",
                as_of=as_of,
                delay_minutes=delay_min,
                market_state="Daily OHLCV",
                disclaimer=disclaimer,
            ),
            bars=bars,
        )

    def get_stock_detail(self, ticker: str) -> StockDetailResponse:
        symbol = ticker.strip().upper()
        df, as_of = self.fetch_historical_ohlcv(symbol, period="5y")
        enriched = compute_chart_indicators(df)
        info = self._safe_ticker_info(symbol)

        quote = self._build_quote_from_df(symbol, enriched, meta=info)
        latest = enriched.iloc[-1]
        close = enriched["Close"]

        def _pct_ago(days: int) -> Optional[float]:
            if len(close) <= days:
                return None
            prev = float(close.iloc[-1 - days])
            if prev <= 0:
                return None
            return round((float(close.iloc[-1]) / prev - 1.0) * 100.0, 2)

        def _safe_float(v: Any) -> Optional[float]:
            if v is None or pd.isna(v) or not np.isfinite(float(v)):
                return None
            return round(float(v), 2)

        sma20 = _safe_float(latest["sma_20"])
        sma50 = _safe_float(latest["sma_50"])
        sma200 = _safe_float(latest["sma_200"])
        bb_upper = _safe_float(latest["bb_upper"])
        bb_lower = _safe_float(latest["bb_lower"])
        bb_pct_b = None
        if bb_upper is not None and bb_lower is not None and (bb_upper - bb_lower) > 0:
            bb_pct_b = round((float(latest["Close"]) - bb_lower) / (bb_upper - bb_lower), 3)

        log_ret = np.log(close / close.shift(1)).dropna()
        vol_20d = round(float(log_ret.tail(20).std() * np.sqrt(252) * 100.0), 2) if len(log_ret) >= 20 else None
        avg_vol_20 = float(enriched["Volume"].tail(20).mean())
        vol_ratio = round(float(latest["Volume"]) / avg_vol_20, 2) if avg_vol_20 > 0 else None

        regime = "Neutral"
        if sma20 and sma50:
            if float(latest["Close"]) > sma20 > sma50:
                regime = "Bullish"
            elif float(latest["Close"]) < sma20 < sma50:
                regime = "Bearish"

        hi_52 = quote.fifty_two_week_high or round(float(enriched["High"].tail(252).max()), 2)
        lo_52 = quote.fifty_two_week_low or round(float(enriched["Low"].tail(252).min()), 2)
        quote.fifty_two_week_high = hi_52
        quote.fifty_two_week_low = lo_52

        fundamentals = StockFundamentals(
            ticker=symbol,
            name=quote.name,
            sector=quote.sector,
            industry=str(info.get("industry") or "Public Equity"),
            exchange=quote.exchange,
            currency=quote.currency,
            website=info.get("website"),
            summary=info.get("longBusinessSummary"),
            market_cap=quote.market_cap,
            pe_ratio=quote.pe_ratio,
            forward_pe=round(float(info["forwardPE"]), 2) if info.get("forwardPE") else None,
            beta=round(float(info["beta"]), 2) if info.get("beta") else None,
            dividend_yield=round(float(info["dividendYield"]) * 100.0, 2)
            if info.get("dividendYield") and float(info["dividendYield"]) < 1
            else (round(float(info["dividendYield"]), 2) if info.get("dividendYield") else None),
            fifty_two_week_high=hi_52,
            fifty_two_week_low=lo_52,
            avg_volume=quote.avg_volume,
        )

        technicals = TechnicalSummary(
            latest_close=round(float(latest["Close"]), 2),
            return_1d_pct=_pct_ago(1),
            return_7d_pct=_pct_ago(5),
            return_30d_pct=_pct_ago(21),
            return_90d_pct=_pct_ago(63),
            return_1y_pct=_pct_ago(252),
            sma_20=sma20,
            sma_50=sma50,
            sma_200=sma200,
            rsi_14=_safe_float(latest["rsi_14"]),
            macd=_safe_float(latest["macd"]),
            macd_signal=_safe_float(latest["macd_signal"]),
            macd_hist=_safe_float(latest["macd_hist"]),
            bb_upper=bb_upper,
            bb_lower=bb_lower,
            bb_pct_b=bb_pct_b,
            volatility_20d_annualized=vol_20d,
            volume_ratio_20d=vol_ratio,
            trend_regime=regime,
        )

        status, delay_min, disclaimer = self._classify_data_status(
            df.index[-1], str(info.get("marketState") or "CLOSED")
        )
        provenance = DataProvenance(
            data_status=status,
            source="Yahoo Finance (yfinance)",
            as_of=as_of,
            delay_minutes=delay_min,
            market_state=str(info.get("marketState") or "EOD"),
            disclaimer=disclaimer,
        )

        return StockDetailResponse(
            quote=quote,
            fundamentals=fundamentals,
            technicals=technicals,
            provenance=provenance,
        )

    def get_quotes_for_tickers(self, tickers: List[str]) -> Dict[str, StockQuote]:
        """Batch fetch latest StockQuotes for watchlist items."""
        cleaned = sorted({t.strip().upper() for t in tickers if t.strip()})
        if not cleaned:
            return {}
        results: Dict[str, StockQuote] = {}
        try:
            batch = yf.download(
                cleaned,
                period="2mo",
                interval="1d",
                group_by="ticker",
                auto_adjust=False,
                threads=True,
                progress=False,
            )
            single = len(cleaned) == 1
            for sym in cleaned:
                df = self._extract_ticker_df(batch, sym, single_symbol=single)
                if len(df) >= 2:
                    results[sym] = self._build_quote_from_df(sym, df)
        except Exception as exc:
            logger.warning("Watchlist batch quote fetch error: %s", exc)
        return results


market_data_service = MarketDataService()
