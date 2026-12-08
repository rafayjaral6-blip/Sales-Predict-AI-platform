# Optional Python ML & Prophet Worker Service

Vercel Serverless Functions impose a **250 MB uncompressed bundle limit**. Compiling `prophet` + `cmdstanpy` + `pandas` + `scikit-learn` exceeds that limit on standard Vercel deployments.

SalesPredict AI therefore includes:
1. **Built-in TypeScript ML & Statistical Engine (`src/lib/forecasting/engine.ts`)**: Runs natively inside Next.js on Vercel (Holt-Winters Seasonal Exponential Smoothing, Ridge Autoregressive + Fourier ML, Linear Trend baseline, chronological train/test evaluation, empirical 95% confidence bounds) with zero external server required.
2. **Optional Python Worker (`ml/forecast_service.py`)**: Uses Pandas, NumPy, Scikit-learn, and optional Prophet. Deploy this container separately (e.g., Railway, Fly.io, Render, or Cloud Run) and set `ML_WORKER_URL=https://your-worker.example.com` in Vercel environment variables to delegate forecasting to Python/Prophet automatically.

## Local Run

```bash
cd ml
python -m venv .venv
source .venv/bin/activate  # or .venv\Scripts\activate on Windows
pip install -r requirements.txt
uvicorn forecast_service:app --host 0.0.0.0 --port 8001
```
