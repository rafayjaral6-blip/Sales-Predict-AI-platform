'use client';

import React, { useEffect, useState } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, Loader2, Play, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/dashboard/EmptyState';
import { formatNumber } from '@/lib/utils';

interface ForecastPoint {
  date: string;
  value: number;
  lowerBound: number | null;
  upperBound: number | null;
  isActual: boolean;
}

interface ForecastState {
  hasForecasts: boolean;
  models: Array<{
    id: string;
    name: string;
    algorithm: string;
    targetMetric: string;
    horizonDays: number;
    createdAt: string;
    evaluation: {
      mae: string;
      rmse: string;
      mape: string | null;
      r2Score: string | null;
      trainSize: number;
      testSize: number;
      notes: string | null;
    } | null;
  }>;
  latest: {
    model: {
      id: string;
      name: string;
      algorithm: string;
      targetMetric: string;
      horizonDays: number;
      createdAt: string;
    };
    evaluation: {
      mae: string;
      rmse: string;
      mape: string | null;
      r2Score: string | null;
      trainSize: number;
      testSize: number;
      notes: string | null;
    } | null;
    points: ForecastPoint[];
  } | null;
}

interface FilterOptions {
  categories: string[];
  regions: string[];
  products: Array<{ id: string; name: string }>;
}

export default function ForecastingPage() {
  const [targetMetric, setTargetMetric] = useState<'revenue' | 'quantity' | 'orders'>('revenue');
  const [horizonDays, setHorizonDays] = useState<7 | 30 | 60 | 90>(30);
  const [productId, setProductId] = useState('all');
  const [category, setCategory] = useState('all');
  const [region, setRegion] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    categories: [],
    regions: [],
    products: [],
  });
  const [hasSalesData, setHasSalesData] = useState(true);
  const [state, setState] = useState<ForecastState | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [fcRes, anRes] = await Promise.all([
        fetch('/api/forecasts'),
        fetch('/api/analytics?preset=all'),
      ]);
      if (fcRes.ok) {
        setState(await fcRes.json());
      }
      if (anRes.ok) {
        const an = await anRes.json();
        setHasSalesData(Boolean(an.hasData));
        setFilterOptions(
          an.filterOptions || { categories: [], regions: [], products: [] },
        );
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleRunForecast() {
    setError(null);
    setRunning(true);
    try {
      const res = await fetch('/api/forecasts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetMetric,
          horizonDays,
          productId: productId !== 'all' ? productId : undefined,
          category: category !== 'all' ? category : undefined,
          region: region !== 'all' ? region : undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Forecast pipeline failed.');
        return;
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run forecast.');
    } finally {
      setRunning(false);
    }
  }

  const chartData = (state?.latest?.points || []).map((pt) => ({
    date: pt.date,
    actual: pt.isActual ? pt.value : null,
    predicted: !pt.isActual ? pt.value : null,
    bandRange:
      !pt.isActual && pt.lowerBound !== null && pt.upperBound !== null
        ? [pt.lowerBound, pt.upperBound]
        : null,
    lowerBound: pt.lowerBound,
    upperBound: pt.upperBound,
  }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">AI Sales Forecasting</h1>
        <p className="text-sm text-slate-500">
          Train time-series ML models on your historical sales, inspect validation accuracy, and project 7 to 90-day demand.
        </p>
      </div>

      {/* Configurator */}
      <Card>
        <CardHeader>
          <CardTitle>Forecast Configuration</CardTitle>
          <CardDescription>
            Select your target metric, forecast horizon, historical window, and optional segment filters.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="text-xs font-medium text-slate-600">Forecast Target</label>
              <select
                value={targetMetric}
                onChange={(e) => setTargetMetric(e.target.value as 'revenue' | 'quantity' | 'orders')}
                className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="revenue">Revenue</option>
                <option value="quantity">Units Sold</option>
                <option value="orders">Order Volume</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600">Forecast Horizon</label>
              <select
                value={horizonDays}
                onChange={(e) => setHorizonDays(Number(e.target.value) as 7 | 30 | 60 | 90)}
                className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value={7}>7 Days</option>
                <option value={30}>30 Days</option>
                <option value={60}>60 Days</option>
                <option value={90}>90 Days</option>
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600">Category Filter</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">All Categories</option>
                {filterOptions.categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600">Region Filter</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">All Regions</option>
                {filterOptions.regions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600">Product Filter</label>
              <select
                value={productId}
                onChange={(e) => setProductId(e.target.value)}
                className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">All Products</option>
                {filterOptions.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600">History Start (Optional)</label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600">History End (Optional)</label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1"
              />
            </div>

            <div className="flex items-end">
              <Button
                className="w-full"
                onClick={handleRunForecast}
                disabled={running || !hasSalesData}
              >
                {running ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                Train & Generate Forecast
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {!loading && !hasSalesData ? (
        <EmptyState
          icon={TrendingUp}
          title="Import historical sales to generate forecasts"
          description="Our forecasting models require at least 3 distinct days of sales records in PostgreSQL."
        />
      ) : state?.hasForecasts && state.latest ? (
        <>
          {/* Evaluation Metrics & Metadata */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Selected Model</p>
                <p className="mt-1 text-sm font-semibold text-slate-900">
                  {state.latest.model.name}
                </p>
                <Badge className="mt-2">{state.latest.model.horizonDays}-Day Horizon</Badge>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Validation MAE</p>
                <p className="tabular-mono mt-1 text-xl font-bold">
                  {Number(state.latest.evaluation?.mae || 0).toFixed(2)}
                </p>
                <p className="text-[11px] text-slate-400">Mean Absolute Error</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Validation RMSE</p>
                <p className="tabular-mono mt-1 text-xl font-bold">
                  {Number(state.latest.evaluation?.rmse || 0).toFixed(2)}
                </p>
                <p className="text-[11px] text-slate-400">Root Mean Squared Error</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Validation MAPE</p>
                <p className="tabular-mono mt-1 text-xl font-bold">
                  {state.latest.evaluation?.mape
                    ? `${Number(state.latest.evaluation.mape).toFixed(1)}%`
                    : 'N/A'}
                </p>
                <p className="text-[11px] text-slate-400">Holdout Percentage Error</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Projected Total</p>
                <p className="tabular-mono mt-1 text-xl font-bold text-blue-700">
                  {formatNumber(
                    Math.round(
                      state.latest.points
                        .filter((p) => !p.isActual)
                        .reduce((s, p) => s + p.value, 0),
                    ),
                  )}
                </p>
                <p className="text-[11px] text-slate-400">
                  Updated {new Date(state.latest.model.createdAt).toLocaleDateString()}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Historical Actuals vs Predicted Forecast (95% Confidence Band)</CardTitle>
              <CardDescription>
                Solid navy line shows actual historical observations; dashed blue line and shaded region show predicted values and empirical 95% confidence bounds.
              </CardDescription>
            </CardHeader>
            <CardContent className="h-96">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="upperBound"
                    name="Upper 95% Bound"
                    stroke="none"
                    fill="#93c5fd"
                    fillOpacity={0.25}
                  />
                  <Line
                    type="monotone"
                    dataKey="actual"
                    name="Historical Actual"
                    stroke="#0f172a"
                    strokeWidth={2.2}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted"
                    name="Predicted Forecast"
                    stroke="#2563eb"
                    strokeWidth={2.5}
                    strokeDasharray="6 4"
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <p className="rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-500">
            Disclaimer: Statistical forecasts are estimates derived from historical sales patterns (
            {state.latest.evaluation?.notes || 'chronological validation split'}) and are not guaranteed future outcomes.
          </p>

          {/* Previous Forecast Runs */}
          <Card>
            <CardHeader>
              <CardTitle>Forecast Run History</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Model</th>
                      <th className="py-2 pr-3">Target</th>
                      <th className="py-2 pr-3">Horizon</th>
                      <th className="py-2 pr-3 text-right">MAE</th>
                      <th className="py-2 pr-3 text-right">RMSE</th>
                      <th className="py-2 text-right">Generated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {state.models.map((m) => (
                      <tr key={m.id}>
                        <td className="py-2.5 pr-3 font-medium">{m.name}</td>
                        <td className="py-2.5 pr-3 capitalize">{m.targetMetric}</td>
                        <td className="py-2.5 pr-3">{m.horizonDays} days</td>
                        <td className="tabular-mono py-2.5 pr-3 text-right">
                          {m.evaluation ? Number(m.evaluation.mae).toFixed(2) : '—'}
                        </td>
                        <td className="tabular-mono py-2.5 pr-3 text-right">
                          {m.evaluation ? Number(m.evaluation.rmse).toFixed(2) : '—'}
                        </td>
                        <td className="py-2.5 text-right text-xs text-slate-500">
                          {new Date(m.createdAt).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardContent className="py-12 text-center text-sm text-slate-500">
            Click &ldquo;Train & Generate Forecast&rdquo; above to build your first sales forecast.
          </CardContent>
        </Card>
      )}
    </div>
  );
}
