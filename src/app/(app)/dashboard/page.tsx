'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  BarChart3,
  DollarSign,
  FileSpreadsheet,
  Lightbulb,
  Package,
  ShoppingCart,
  TrendingUp,
  UploadCloud,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState, LoadingCards } from '@/components/dashboard/EmptyState';
import { formatCurrency, formatNumber } from '@/lib/utils';

interface DashboardData {
  analytics: {
    hasData: boolean;
    company: { name: string; currency: string };
    kpis: {
      totalRevenue: number;
      totalOrders: number;
      totalProductsSold: number;
      averageOrderValue: number;
      salesGrowthPct: number | null;
      uniqueCustomers: number;
    };
    monthlyRevenue: Array<{ month: string; revenue: number; orders: number }>;
    bestSellingProducts: Array<{ productId: string; name: string; category: string; revenue: number; quantity: number }>;
  };
  latestForecast: {
    hasForecasts: boolean;
    latest: {
      model: { name: string; horizonDays: number; targetMetric: string; createdAt: string };
      points: Array<{ date: string; value: number; isActual: boolean }>;
    } | null;
  };
  recommendations: Array<{
    id: string;
    title: string;
    priority: string;
    category: string;
    explanation: string;
  }>;
}

export default function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const [analyticsRes, forecastRes, recRes] = await Promise.all([
          fetch('/api/analytics?preset=all'),
          fetch('/api/forecasts'),
          fetch('/api/recommendations'),
        ]);
        if (!analyticsRes.ok) {
          throw new Error('Failed to load workspace dashboard.');
        }
        const analytics = await analyticsRes.json();
        const latestForecast = forecastRes.ok
          ? await forecastRes.json()
          : { hasForecasts: false, latest: null };
        const recJson = recRes.ok ? await recRes.json() : { recommendations: [] };

        setData({
          analytics,
          latestForecast,
          recommendations: (recJson.recommendations || []).slice(0, 4),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load dashboard.');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-56 animate-pulse rounded bg-slate-200" />
        <LoadingCards count={4} />
        <div className="h-80 animate-pulse rounded-xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-rose-600">
          {error || 'Dashboard failed to load.'}
        </CardContent>
      </Card>
    );
  }

  const { analytics, latestForecast, recommendations } = data;
  const currency = analytics.company?.currency || 'USD';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Executive Overview
          </h1>
          <p className="text-sm text-slate-500">
            Real-time sales intelligence, revenue forecasts, and AI recommendations for{' '}
            <span className="font-medium text-slate-700">{analytics.company?.name}</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/reports">
              <FileSpreadsheet className="h-4 w-4" />
              Export Report
            </Link>
          </Button>
          <Button asChild>
            <Link href="/forecasting">
              <TrendingUp className="h-4 w-4" />
              Run Forecast
            </Link>
          </Button>
        </div>
      </div>

      {!analytics.hasData ? (
        <EmptyState
          icon={UploadCloud}
          title="No historical sales data imported yet"
          description="Upload a CSV or Excel (.xlsx) sales dataset to activate revenue analytics, ML forecasting, product demand predictions, RFM segmentation, and AI recommendations."
          actionLabel="Upload First Sales Dataset"
          actionHref="/import"
        />
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Total Revenue
                  </span>
                  <DollarSign className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-3 text-2xl font-bold text-slate-900">
                  {formatCurrency(analytics.kpis.totalRevenue, currency)}
                </p>
                {analytics.kpis.salesGrowthPct !== null && (
                  <p
                    className={`mt-1 text-xs font-medium ${
                      analytics.kpis.salesGrowthPct >= 0 ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {analytics.kpis.salesGrowthPct >= 0 ? '+' : ''}
                    {analytics.kpis.salesGrowthPct}% vs previous period
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Total Orders
                  </span>
                  <ShoppingCart className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-3 text-2xl font-bold text-slate-900">
                  {formatNumber(analytics.kpis.totalOrders)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {formatNumber(analytics.kpis.uniqueCustomers)} active customers
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Products Sold
                  </span>
                  <Package className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-3 text-2xl font-bold text-slate-900">
                  {formatNumber(analytics.kpis.totalProductsSold)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Total units across all orders</p>
              </CardContent>
            </Card>

            <Card>
              <CardContent className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    Average Order Value
                  </span>
                  <BarChart3 className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-3 text-2xl font-bold text-slate-900">
                  {formatCurrency(analytics.kpis.averageOrderValue, currency)}
                </p>
                <p className="mt-1 text-xs text-slate-500">Per completed order</p>
              </CardContent>
            </Card>
          </div>

          {/* Main Charts Row */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-8">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Monthly Revenue Performance</CardTitle>
                  <CardDescription>Aggregated from validated PostgreSQL sales orders</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/analytics">
                    Detailed Analytics
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={analytics.monthlyRevenue}>
                    <defs>
                      <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#2563eb" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#2563eb" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip
                      formatter={(value) => formatCurrency(Number(value), currency)}
                    />
                    <Area
                      type="monotone"
                      dataKey="revenue"
                      stroke="#2563eb"
                      strokeWidth={2.2}
                      fill="url(#revGrad)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card className="lg:col-span-4">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Top Products</CardTitle>
                  <CardDescription>Highest revenue generators</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/demand">Demand</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-3">
                {analytics.bestSellingProducts.slice(0, 5).map((p) => (
                  <div
                    key={p.productId}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50/70 px-3 py-2.5"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
                      <p className="text-xs text-slate-500">
                        {p.category} · {formatNumber(p.quantity)} units
                      </p>
                    </div>
                    <span className="tabular-mono text-sm font-semibold text-slate-900">
                      {formatCurrency(p.revenue, currency)}
                    </span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Forecast & AI Recommendations Row */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle>Latest Forecast Snapshot</CardTitle>
                  <CardDescription>
                    {latestForecast.hasForecasts && latestForecast.latest
                      ? `${latestForecast.latest.model.name} (${latestForecast.latest.model.horizonDays}-day ${latestForecast.latest.model.targetMetric})`
                      : 'No forecast run saved yet'}
                  </CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/forecasting">Open Forecasting</Link>
                </Button>
              </CardHeader>
              <CardContent>
                {latestForecast.hasForecasts && latestForecast.latest ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg bg-slate-50 p-3">
                        <p className="text-xs text-slate-500">Horizon</p>
                        <p className="text-lg font-semibold text-slate-900">
                          {latestForecast.latest.model.horizonDays} Days
                        </p>
                      </div>
                      <div className="rounded-lg bg-blue-50 p-3">
                        <p className="text-xs text-blue-700">Projected Total</p>
                        <p className="tabular-mono text-lg font-semibold text-blue-900">
                          {formatNumber(
                            Math.round(
                              latestForecast.latest.points
                                .filter((p) => !p.isActual)
                                .reduce((s, p) => s + p.value, 0),
                            ),
                          )}
                        </p>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500">
                      Generated {new Date(latestForecast.latest.model.createdAt).toLocaleString()}.
                      Forecasts are statistical estimates, not guaranteed outcomes.
                    </p>
                  </div>
                ) : (
                  <div className="py-6 text-center text-sm text-slate-500">
                    Run your first ML forecast to view projected revenue and evaluation metrics.
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Lightbulb className="h-4 w-4 text-blue-600" />
                    AI Business Recommendations
                  </CardTitle>
                  <CardDescription>Grounded in validated workspace metrics</CardDescription>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link href="/recommendations">View All</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {recommendations.length === 0 ? (
                  <div className="py-6 text-center text-sm text-slate-500">
                    No recommendations generated yet. Visit AI Recommendations to generate insights.
                  </div>
                ) : (
                  recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-lg border border-slate-100 bg-slate-50/60 p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900">{rec.title}</p>
                        <Badge
                          variant={
                            rec.priority === 'high'
                              ? 'destructive'
                              : rec.priority === 'medium'
                                ? 'warning'
                                : 'secondary'
                          }
                        >
                          {rec.priority}
                        </Badge>
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-slate-600">{rec.explanation}</p>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
