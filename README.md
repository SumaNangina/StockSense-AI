# StockSense AI — Quantitative Stock Market Prediction & Analysis Platform

StockSense AI is a full-stack financial intelligence and machine learning platform built with **FastAPI**, **React + TypeScript**, **Tailwind CSS**, **TradingView Lightweight Charts**, **Scikit-Learn**, **XGBoost**, and **PyTorch LSTM**, backed by **PostgreSQL** (with automatic local SQLite fallback) and real historical/delayed market data via **Yahoo Finance (`yfinance`)**.

---

## Key Capabilities

- **Market Overview & Stock Explorer**: Real benchmark indices (`^GSPC`, `^IXIC`, `^DJI`, `^RUT`, `^VIX`), dynamic Top Gainers / Top Losers / Most Active rankings, sector filtering, and global Yahoo Finance ticker lookup (`⌘K`).
- **Explicit Data Provenance**: Every view displays whether data is a delayed quote, latest market close, historical end-of-day bar, or cached snapshot—never presenting simulated prices as live market quotes.
- **Interactive Technical Terminal**: TradingView Lightweight Charts (OHLC candlesticks or close area) with interactive crosshair scrubbing, SMA (20/50/200), EMA (12/26), Bollinger Bands (20,2), Volume, RSI (14), and MACD (12,26,9).
- **Leakage-Free ML Forecasting Pipeline**:
  - Engineers **29 strictly causal features** using only historical data `<= t` to predict next-day log return `ln(Close_{t+1} / Close_t)`.
  - Uses a strict chronological **70% Train / 15% Validation / 15% Test** split with **Train-only `StandardScaler`** fitting.
  - Compares **Naive Persistence** & **5-Day Drift** baselines against **Ridge Linear Regression**, **Random Forest**, **XGBoost** (validation early stopping), and a **2-Layer PyTorch LSTM** sequence model.
  - Produces **Next-Day**, **7-Day**, and **30-Day Experimental** recursive forecasts with validation-calibrated `68%` and `95%` confidence cones and **Bullish / Bearish / Neutral** classifications.
- **Data-Grounded AI Stock Analysis**: Explains current trend structure, historical returns, technical oscillators, benchmark comparison, top feature drivers, and honest statistical limitations derived directly from calculated metrics.
- **Watchlist & Settings Persistence**: Track symbols with custom research notes, target prices, and workspace preferences stored in PostgreSQL/SQLite.

---

## Architecture

```text
stockPriceDetection/
├── backend/
│   ├── api/                 # FastAPI REST routers (market, predictions, watchlist, settings)
│   ├── ml/                  # Chronological pipeline, PyTorch LSTM, AI analysis generator
│   ├── models/              # SQLAlchemy ORM models & Pydantic v2 schemas
│   ├── services/            # yfinance ingestion, multi-tier caching, prediction persistence
│   ├── utils/               # Leakage-free technical indicators & feature matrix builder
│   ├── tests/               # Pytest unit & integration tests
│   ├── config.py
│   ├── database.py
│   ├── main.py
│   └── requirements.txt
├── frontend/
│   └── src/
│       ├── charts/          # TradingView Lightweight Charts & Recharts visualizations
│       ├── components/      # Reusable terminal UI primitives & provenance bar
│       ├── hooks/           # Settings & active ticker context
│       ├── layouts/         # Terminal sidebar + command header (⌘K search)
│       ├── pages/           # Overview, Explore, Stock Details, AI Predictions, Model Insights, Watchlist, Settings
│       ├── services/        # Typed REST client
│       ├── types/           # TypeScript domain contracts
│       └── utils/           # Tabular numeric & currency formatters
├── notebooks/
│   ├── exploratory_data_analysis.ipynb
│   ├── feature_engineering.ipynb
│   ├── model_training.ipynb
│   └── model_evaluation.ipynb
├── datasets/                # Downloaded historical CSV snapshots
├── docker-compose.yml       # Optional PostgreSQL 16 + Redis services
└── .env.example
```

---

## Local Setup & Running

### 1. Environment Configuration
```bash
cp .env.example .env
```

*(Optional)* Start PostgreSQL (and Redis) with Docker:
```bash
docker compose up -d postgres
# Then set DATABASE_URL=postgresql+psycopg2://stocksense:stocksense@localhost:5432/stocksense in .env
```
If PostgreSQL is not running locally, StockSense AI automatically uses SQLite at `backend/data/stocksense.db`.

### 2. Backend (FastAPI + ML Pipeline)
```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt

uvicorn backend.main:app --reload --port 8000
```

### 3. Frontend (React + Vite + TypeScript)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

### 4. Run Tests
```bash
pytest backend/tests -v
```

---

## Disclaimer

StockSense AI is an educational and quantitative data science portfolio project. Model forecasts and technical signals are statistical estimates based on historical market data and do not constitute financial or investment advice.
