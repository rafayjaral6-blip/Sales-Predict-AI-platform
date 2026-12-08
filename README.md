# SalesPredict AI

**Understand Your Sales. Predict Your Future. Grow Smarter.**

SalesPredict AI is a multi-tenant, production-oriented AI Sales & Business Prediction SaaS platform built with Next.js App Router, TypeScript, Tailwind CSS, Better Auth, Drizzle ORM, PostgreSQL (Neon), Recharts, and OpenAI.

---

## Core Capabilities

- **Authentication & Multi-Tenant RBAC**: Better Auth email/password sign-up, login, password reset, secure cookies, company workspace creation, and server-enforced roles (`owner`, `admin`, `manager`, `employee`, plus `super_admin` platform admin).
- **Flexible CSV & XLSX Sales Import**: Parse `.csv` and `.xlsx` datasets, preview headers, map arbitrary columns to canonical fields, validate dates/numbers, detect duplicates, store every invalid row in `sales_import_errors`, and export downloadable error CSV reports inside PostgreSQL transactions.
- **Sales Analytics**: KPI metrics (Revenue, Orders, Units Sold, AOV, Sales Growth), daily/monthly revenue charts, best-selling products, category & region breakdowns, and new vs returning customer trends with date presets (`Today`, `7D`, `30D`, `90D`, `12M`, `Custom`).
- **AI Sales Forecasting**: Chronological train/holdout backtesting across Holt-Winters Seasonal Exponential Smoothing, Ridge Autoregressive + Fourier ML, and Linear Trend baselines with MAE, RMSE, MAPE, and 95% empirical confidence intervals across `7`, `30`, `60`, and `90`-day horizons.
- **Product Demand Prediction**: Per-product unit demand forecasts, increasing/declining velocity flags, and inventory planning insights.
- **RFM Customer Segmentation**: Quintile Recency, Frequency, and Monetary scoring classifying customers into Champions, Loyal Customers, Potential Loyalists, New Customers, At Risk, and Lost Customers.
- **AI Business Recommendations**: Server-side OpenAI integration strictly grounded in verified PostgreSQL metrics, with a transparent deterministic rule-engine fallback if `OPENAI_API_KEY` is omitted.
- **Business Reports**: Interactive previews plus downloadable **PDF** and **CSV** exports for Daily Sales, Weekly Sales, Monthly Revenue, Product Performance, Customer Segmentation, and Sales Forecast reports.
- **Admin Dashboard & Usage Metering**: Monthly usage tracking (`uploadedRecordsCount`, `forecastGenerationsCount`, `aiRequestsCount`, `reportsGeneratedCount`), subscription tiers (`Free`, `Starter`, `Professional`, `Enterprise`), and platform admin observability.

---

## Environment Variables

Copy `.env.example` to `.env.local` for local development:

```env
DATABASE_URL=
BETTER_AUTH_SECRET=
BETTER_AUTH_URL=http://localhost:3000
OPENAI_API_KEY=
ML_WORKER_URL=
```

- `DATABASE_URL`: PostgreSQL connection string (Neon via Vercel Marketplace recommended).
- `BETTER_AUTH_SECRET`: 32+ byte secret (`openssl rand -base64 32`).
- `BETTER_AUTH_URL`: Public app origin (`http://localhost:3000` locally, or `https://your-domain.vercel.app` in production).
- `OPENAI_API_KEY`: Optional server-side OpenAI API key for natural-language recommendations.
- `ML_WORKER_URL`: Optional URL to the external Python Pandas/Scikit-learn/Prophet service in `ml/`.

---

## Local Development Setup

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure `.env.local`**:
   Create `.env.local` from `.env.example` and supply your PostgreSQL `DATABASE_URL` and `BETTER_AUTH_SECRET`.
3. **Run Drizzle migrations**:
   ```bash
   npm run db:migrate
   ```
4. **Start the development server**:
   ```bash
   npm run dev
   ```
5. **Run verification checks**:
   ```bash
   npm run typecheck
   npm run lint
   npm run build
   ```

---

## Neon PostgreSQL & Vercel Deployment

1. Push this repository to **GitHub**.
2. In the **Vercel Dashboard**, import your GitHub repository as a new Next.js project.
3. Open **Vercel Marketplace → Storage → Neon** and connect a Neon PostgreSQL database to the project (this automatically provisions `DATABASE_URL` across Production and Preview environments).
4. Add `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and optional `OPENAI_API_KEY` in **Vercel Project Settings → Environment Variables**.
5. Apply migrations against your Neon database before opening traffic:
   ```bash
   npx drizzle-kit migrate
   ```
6. Trigger deployment in Vercel (`vercel --prod` or git push to `main`).

### Optional Python / Prophet ML Worker

Vercel Serverless Functions enforce a 250 MB uncompressed bundle limit, which `prophet` + `cmdstanpy` exceeds. Therefore, SalesPredict AI runs its core statistical and ML forecasting engine natively in TypeScript (`src/lib/forecasting/engine.ts`) with zero external dependencies, while providing `ml/forecast_service.py` (Pandas, NumPy, Scikit-learn, optional Prophet) as an optional external worker via `ML_WORKER_URL`.
