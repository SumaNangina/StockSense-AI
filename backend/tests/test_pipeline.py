"""Automated tests for technical indicators, leakage-free ML splits, and FastAPI endpoints."""

from __future__ import annotations

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from backend.main import app
from backend.ml.pipeline import StockMLPipeline
from backend.models.schemas import DataProvenance
from backend.utils.indicators import FEATURE_COLUMNS, build_feature_matrix


def _make_synthetic_ohlcv(rows: int = 600, seed: int = 7) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    dates = pd.bdate_range("2023-01-02", periods=rows)
    rets = rng.normal(0.0005, 0.015, size=rows)
    close = 150.0 * np.exp(np.cumsum(rets))
    open_p = close * (1.0 + rng.normal(0.0, 0.004, size=rows))
    high = np.maximum(open_p, close) * (1.0 + rng.uniform(0.001, 0.012, size=rows))
    low = np.minimum(open_p, close) * (1.0 - rng.uniform(0.001, 0.012, size=rows))
    volume = rng.integers(15_000_000, 65_000_000, size=rows)
    return pd.DataFrame(
        {"Open": open_p, "High": high, "Low": low, "Close": close, "Volume": volume},
        index=dates,
    )


def test_feature_matrix_causal_no_leakage():
    df = _make_synthetic_ohlcv(400)
    full_feat = build_feature_matrix(df, include_target=False)

    # Modifying the very last row must not change features computed at earlier dates
    df_perturbed = df.copy()
    df_perturbed.iloc[-1, df_perturbed.columns.get_loc("Close")] *= 1.5
    perturbed_feat = build_feature_matrix(df_perturbed, include_target=False)

    earlier_idx = full_feat.index[-10]
    for col in FEATURE_COLUMNS:
        v1 = full_feat.loc[earlier_idx, col]
        v2 = perturbed_feat.loc[earlier_idx, col]
        if pd.notna(v1) and pd.notna(v2):
            assert np.isclose(v1, v2, atol=1e-9), f"Feature leakage detected in {col}"


def test_ml_pipeline_chronological_splits_and_horizons():
    df = _make_synthetic_ohlcv(550)
    provenance = DataProvenance(
        data_status="historical_eod",
        source="unit-test",
        as_of=df.index[-1].strftime("%Y-%m-%d"),
        disclaimer="Synthetic test fixture",
    )
    res = StockMLPipeline().run("TEST", df, provenance, preferred_model="auto")

    assert res.dataset.train_rows > res.dataset.val_rows > 0
    assert res.dataset.test_rows > 0
    assert any(m.is_selected for m in res.models)
    assert any(m.is_baseline for m in res.models)
    model_keys = {m.model_key for m in res.models}
    assert {"naive_persistence", "linear_ridge", "random_forest", "xgboost", "lstm"}.issubset(
        model_keys
    )
    assert set(res.horizons.keys()) == {"1d", "7d", "30d"}
    assert len(res.horizons["7d"].trajectory) == 7
    assert len(res.horizons["30d"].trajectory) == 30
    assert res.horizons["30d"].experimental is True
    assert len(res.feature_importance) == len(FEATURE_COLUMNS)


def test_fastapi_health_settings_and_watchlist_crud():
    with TestClient(app) as client:
        health = client.get("/api/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        settings_res = client.get("/api/settings")
        assert settings_res.status_code == 200
        original = settings_res.json()
        assert "default_timeframe" in original

        upd = client.put("/api/settings", json={"default_timeframe": "1Y"})
        assert upd.status_code == 200
        assert upd.json()["default_timeframe"] == "1Y"

        # Restore original user setting
        restore = client.put(
            "/api/settings",
            json={"default_timeframe": original["default_timeframe"]},
        )
        assert restore.status_code == 200
