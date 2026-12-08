"""
SalesPredict AI - Optional Python ML & Prophet Worker Service

Provides Pandas, NumPy, Scikit-learn (Ridge & GradientBoosting), and optional Prophet
forecasting via HTTP (FastAPI) or CLI JSON stdin/stdout.
Note: Standard Vercel Serverless Functions have a 250 MB uncompressed size limit,
which Prophet + CmdStan exceeds. Deploy this service as a separate Python worker
and set ML_WORKER_URL in Vercel if you want Prophet enabled alongside the built-in
TypeScript forecasting engine.
"""

from __future__ import annotations
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Literal
import math

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error

try:
    from prophet import Prophet  # type: ignore
    HAS_PROPHET = True
except Exception:
    HAS_PROPHET = False


def build_continuous_series(points: list[dict]) -> pd.DataFrame:
    df = pd.DataFrame(points)
    df["ds"] = pd.to_datetime(df["date"], utc=True).dt.tz_localize(None)
    df["y"] = pd.to_numeric(df["value"], errors="coerce").fillna(0.0)
    daily = df.groupby("ds", as_index=False)["y"].sum().sort_values("ds")
    full_idx = pd.date_range(daily["ds"].min(), daily["ds"].max(), freq="D")
    daily = daily.set_index("ds").reindex(full_idx, fill_value=0.0).rename_axis("ds").reset_index()
    return daily


def _make_features(df_len: int, y_vals: np.ndarray, t_idx: int) -> np.ndarray:
    t_norm = t_idx / max(1, df_len)
    lag1 = y_vals[t_idx - 1] if t_idx >= 1 else 0.0
    lag7 = y_vals[t_idx - 7] if t_idx >= 7 else lag1
    rolling7 = float(np.mean(y_vals[max(0, t_idx - 7):t_idx])) if t_idx > 0 else 0.0
    angle = 2.0 * math.pi * (t_idx % 7) / 7.0
    return np.array(
        [t_norm, lag1, lag7, rolling7, math.sin(angle), math.cos(angle), math.sin(2 * angle), math.cos(2 * angle)],
        dtype=float,
    )


def run_sklearn_ridge(daily: pd.DataFrame, horizon_days: int) -> dict:
    values = daily["y"].to_numpy(dtype=float)
    n = len(values)
    test_size = min(21, max(2, int(n * 0.2)))
    train_size = n - test_size
    train_vals = values[:train_size]
    test_vals = values[train_size:]

    def fit_predict(series_vals: np.ndarray, steps: int) -> tuple[np.ndarray, float]:
        m = len(series_vals)
        start = min(7, max(1, m // 4))
        if m - start < 3:
            mean_val = float(np.mean(series_vals))
            return np.full(steps, max(0.0, mean_val)), max(1.0, mean_val * 0.15)
        X = np.vstack([_make_features(m, series_vals, t) for t in range(start, m)])
        y = series_vals[start:]
        model = Ridge(alpha=2.5)
        model.fit(X, y)
        residuals = y - model.predict(X)
        resid_std = float(np.std(residuals)) if len(residuals) > 1 else 1.0

        extended = list(series_vals)
        preds = []
        max_obs = max(float(np.max(series_vals)), 1.0)
        for h in range(steps):
            feats = _make_features(m, np.array(extended), m + h).reshape(1, -1)
            raw = float(model.predict(feats)[0])
            bounded = max(0.0, min(max_obs * 3.5, raw))
            extended.append(bounded)
            preds.append(round(bounded, 2))
        return np.array(preds), resid_std

    val_preds, _ = fit_predict(train_vals, test_size)
    mae = float(mean_absolute_error(test_vals, val_preds))
    rmse = float(math.sqrt(mean_squared_error(test_vals, val_preds)))
    non_zero = test_vals > 1e-4
    mape = float(np.mean(np.abs((test_vals[non_zero] - val_preds[non_zero]) / test_vals[non_zero])) * 100.0) if np.any(non_zero) else None

    full_preds, resid_std = fit_predict(values, horizon_days)
    last_date = daily["ds"].max()
    predictions = []
    for h in range(1, horizon_days + 1):
        pred_val = float(full_preds[h - 1])
        margin = 1.96 * max(resid_std, rmse * 0.85, 0.5) * math.sqrt(1.0 + 0.05 * h)
        predictions.append({
            "date": (last_date + timedelta(days=h)).strftime("%Y-%m-%d"),
            "predictedValue": round(pred_val, 2),
            "lowerBound": round(max(0.0, pred_val - margin), 2),
            "upperBound": round(pred_val + margin, 2),
        })

    return {
        "modelName": "Scikit-Learn Ridge Autoregressive ML",
        "algorithm": "ridge_ar",
        "predictions": predictions,
        "metrics": {
            "mae": round(mae, 4),
            "rmse": round(rmse, 4),
            "mape": round(mape, 2) if mape is not None else None,
            "r2Score": None,
            "trainSize": int(train_size),
            "testSize": int(test_size),
            "notes": f"Evaluated on {test_size}-day chronological split using Scikit-Learn Ridge.",
        },
    }


def run_forecast(series_points: list[dict], horizon_days: int, target_metric: str) -> dict:
    daily = build_continuous_series(series_points)
    if len(daily) < 3:
        raise ValueError("At least 3 days of historical observations are required.")

    best = run_sklearn_ridge(daily, horizon_days)

    if HAS_PROPHET and len(daily) >= 14:
        n = len(daily)
        test_size = min(21, max(3, int(n * 0.2)))
        train_df = daily.iloc[: n - test_size][["ds", "y"]]
        test_df = daily.iloc[n - test_size :][["ds", "y"]]

        m_eval = Prophet(daily_seasonality=False, weekly_seasonality=True, yearly_seasonality=len(daily) >= 365)
        m_eval.fit(train_df)
        future_eval = m_eval.make_future_dataframe(periods=test_size)
        fc_eval = m_eval.predict(future_eval).tail(test_size)
        y_true = test_df["y"].to_numpy(dtype=float)
        y_pred = np.maximum(0.0, fc_eval["yhat"].to_numpy(dtype=float))
        p_rmse = float(math.sqrt(mean_squared_error(y_true, y_pred)))

        if p_rmse < best["metrics"]["rmse"]:
            p_mae = float(mean_absolute_error(y_true, y_pred))
            non_zero = y_true > 1e-4
            p_mape = float(np.mean(np.abs((y_true[non_zero] - y_pred[non_zero]) / y_true[non_zero])) * 100.0) if np.any(non_zero) else None

            m_full = Prophet(daily_seasonality=False, weekly_seasonality=True, yearly_seasonality=len(daily) >= 365)
            m_full.fit(daily[["ds", "y"]])
            future = m_full.make_future_dataframe(periods=horizon_days)
            fc = m_full.predict(future).tail(horizon_days)
            best = {
                "modelName": "Prophet Additive Trend & Seasonality",
                "algorithm": "prophet",
                "predictions": [
                    {
                        "date": row["ds"].strftime("%Y-%m-%d"),
                        "predictedValue": round(max(0.0, float(row["yhat"])), 2),
                        "lowerBound": round(max(0.0, float(row["yhat_lower"])), 2),
                        "upperBound": round(max(0.0, float(row["yhat_upper"])), 2),
                    }
                    for _, row in fc.iterrows()
                ],
                "metrics": {
                    "mae": round(p_mae, 4),
                    "rmse": round(p_rmse, 4),
                    "mape": round(p_mape, 2) if p_mape is not None else None,
                    "r2Score": None,
                    "trainSize": int(n - test_size),
                    "testSize": int(test_size),
                    "notes": f"Prophet outperformed baseline on {test_size}-day holdout split.",
                },
            }

    values = daily["y"].to_numpy(dtype=float)
    half = max(1, len(values) // 2)
    first_avg = float(np.mean(values[:half]))
    second_avg = float(np.mean(values[half:]))
    pct = (second_avg - first_avg) / first_avg if first_avg > 0 else 0.0
    trend_dir = "upward" if pct > 0.05 else "downward" if pct < -0.05 else "stable"

    return {
        "modelName": best["modelName"],
        "algorithm": best["algorithm"],
        "targetMetric": target_metric,
        "horizonDays": horizon_days,
        "historicalSeries": [
            {"date": row["ds"].strftime("%Y-%m-%d"), "value": round(float(row["y"]), 2)}
            for _, row in daily.iterrows()
        ],
        "predictions": best["predictions"],
        "metrics": best["metrics"],
        "trendDirection": trend_dir,
        "seasonalityStrength": 0.0,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "disclaimer": "Forecasts are statistical estimates derived from historical sales patterns and are not guaranteed outcomes.",
    }


try:
    from fastapi import FastAPI
    from pydantic import BaseModel

    app = FastAPI(title="SalesPredict AI ML Worker")

    class SeriesPointIn(BaseModel):
        date: str
        value: float

    class ForecastRequest(BaseModel):
        series: List[SeriesPointIn]
        horizon_days: int = 30
        target_metric: Literal["revenue", "quantity", "orders"] = "revenue"

    @app.get("/health")
    def health():
        return {"status": "ok", "prophet_enabled": HAS_PROPHET}

    @app.post("/forecast")
    def forecast_endpoint(req: ForecastRequest):
        return run_forecast([p.model_dump() for p in req.series], req.horizon_days, req.target_metric)
except ImportError:
    app = None
