'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Calendar, DollarSign, Package, ShoppingCart, TrendingUp } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState, LoadingCards } from '@/components/dashboard/EmptyState';
import { formatCurrency, formatNumber } from '@/lib/utils';

const PRESETS = [
  { id: 'all', label: 'All Time' },
  { id: 'today', label: 'Today' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: '90d', label: 'Last 90 Days' },
  { id: '12m', label: 'Last 12 Months' },
  { id: 'custom', label: 'Custom Range' },
] as const;

const CHART_COLORS = ['#2563eb', '#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899'];

interface AnalyticsResponse {
  hasData: boolean;
  company: { name: string; currency: string };
  kpis: {
    totalRevenue: number;
    totalOrders: number;
    totalProductsSold: number;
    averageOrderValue: number;
    salesGrowthPct: number | null;
  };
  dailySales: Array<{ date: string; revenue: number; orders: number; units: number }>;
  monthlyRevenue: Array<{ month: string; revenue: number; orders: number; units: number }>;
  bestSellingProducts: Array<{ productId: string; name: string; category: string; quantity: number; revenue: number }>;
  revenueByCategory: Array<{ category: string; revenue: number; quantity: number; sharePct: number }>;
  revenueByRegion: Array<{ region: string; revenue: number; orders: number; sharePct: number }>;
  customerTrends: Array<{ month: string; newCustomers: number; returningCustomers: number; avgSpend: number }>;
  filterOptions: {
    categories: string[];
    regions: string[];
  };
}

export default function AnalyticsPage() {
  const [preset, setPreset] = useState<string>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('all');
  const [region, setRegion] = useState('all');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ preset, category, region });
      if (preset === 'custom') {
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
      }
      const res = await fetch(`/api/analytics?${params.toString()}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [preset, startDate, endDate, category, region]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const currency = data?.company?.currency || 'USD';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Sales Analytics</h1>
        <p className="text-sm text-slate-500">
          Explore historical revenue, order trends, product winners, category share, and regional performance.
        </p>
      </div>

      {/* Filters Toolbar */}
      <Card>
        <CardContent className="flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Calendar className="h-4 w-4 text-slate-400" />
            {PRESETS.map((p) => (
              <Button
                key={p.id}
                size="sm"
                variant={preset === p.id ? 'default' : 'outline'}
                onClick={() => setPreset(p.id)}
              >
                {p.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap items-end gap-3">
            {preset === 'custom' && (
              <>
                <div>
                  <label className="text-xs font-medium text-slate-500">Start Date</label>
                  <Input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 h-9 w-40"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-500">End Date</label>
                  <Input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="mt-1 h-9 w-40"
                  />
                </div>
              </>
            )}

            <div>
              <label className="text-xs font-medium text-slate-500">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 block h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
              >
                <option value="all">All Categories</option>
                {(data?.filterOptions.categories || []).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-medium text-slate-500">Region</label>
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="mt-1 block h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700"
              >
                <option value="all">All Regions</option>
                {(data?.filterOptions.regions || []).map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {loading ? (
        <LoadingCards count={4} />
      ) : !data || !data.hasData ? (
        <EmptyState
          title="No analytics available yet"
          description="Import your CSV or XLSX sales history to inspect revenue trends, best-selling products, and customer purchase behavior."
        />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Total Revenue</span>
                  <DollarSign className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-2 text-xl font-bold">
                  {formatCurrency(data.kpis.totalRevenue, currency)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Total Orders</span>
                  <ShoppingCart className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-2 text-xl font-bold">
                  {formatNumber(data.kpis.totalOrders)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Products Sold</span>
                  <Package className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-2 text-xl font-bold">
                  {formatNumber(data.kpis.totalProductsSold)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Avg Order Value</span>
                  <DollarSign className="h-4 w-4 text-blue-600" />
                </div>
                <p className="tabular-mono mt-2 text-xl font-bold">
                  {formatCurrency(data.kpis.averageOrderValue, currency)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Sales Growth</span>
                  <TrendingUp className="h-4 w-4 text-blue-600" />
                </div>
                <p
                  className={`tabular-mono mt-2 text-xl font-bold ${
                    (data.kpis.salesGrowthPct ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'
                  }`}
                >
                  {data.kpis.salesGrowthPct !== null
                    ? `${data.kpis.salesGrowthPct >= 0 ? '+' : ''}${data.kpis.salesGrowthPct}%`
                    : 'N/A'}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Monthly & Daily Charts */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Monthly Revenue</CardTitle>
                <CardDescription>Total revenue grouped by calendar month</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.monthlyRevenue}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip formatter={(v) => formatCurrency(Number(v), currency)} />
                    <Bar dataKey="revenue" fill="#2563eb" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Daily Sales Trend</CardTitle>
                <CardDescription>Daily revenue trajectory across selected range</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.dailySales}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip formatter={(v) => formatCurrency(Number(v), currency)} />
                    <Line
                      type="monotone"
                      dataKey="revenue"
                      stroke="#0ea5e9"
                      strokeWidth={2}
                      dot={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Category & Region */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Revenue by Category</CardTitle>
                <CardDescription>Catalog category contribution</CardDescription>
              </CardHeader>
              <CardContent className="grid items-center gap-4 md:grid-cols-2">
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.revenueByCategory}
                        dataKey="revenue"
                        nameKey="category"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={80}
                      >
                        {data.revenueByCategory.map((_, i) => (
                          <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(v) => formatCurrency(Number(v), currency)} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {data.revenueByCategory.map((c, idx) => (
                    <div key={c.category} className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 text-slate-700">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                        />
                        {c.category}
                      </span>
                      <span className="tabular-mono font-medium text-slate-900">
                        {c.sharePct}%
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Revenue by Region</CardTitle>
                <CardDescription>Geographic order volume and revenue share</CardDescription>
              </CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.revenueByRegion} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis type="number" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis
                      type="category"
                      dataKey="region"
                      width={110}
                      tick={{ fontSize: 12, fill: '#475569' }}
                    />
                    <Tooltip formatter={(v) => formatCurrency(Number(v), currency)} />
                    <Bar dataKey="revenue" fill="#10b981" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>

          {/* Best-Selling Products & Customer Purchase Trends */}
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Best-Selling Products</CardTitle>
                <CardDescription>Top 10 products ranked by revenue</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Product</th>
                        <th className="py-2 pr-3">Category</th>
                        <th className="py-2 pr-3 text-right">Units</th>
                        <th className="py-2 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.bestSellingProducts.map((p) => (
                        <tr key={p.productId}>
                          <td className="py-2.5 pr-3 font-medium text-slate-900">{p.name}</td>
                          <td className="py-2.5 pr-3 text-slate-500">{p.category}</td>
                          <td className="tabular-mono py-2.5 pr-3 text-right">
                            {formatNumber(p.quantity)}
                          </td>
                          <td className="tabular-mono py-2.5 text-right font-medium text-slate-900">
                            {formatCurrency(p.revenue, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Customer Purchase Trends</CardTitle>
                <CardDescription>New vs returning customer activity by month</CardDescription>
              </CardHeader>
              <CardContent className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.customerTrends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} />
                    <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="newCustomers" name="New Customers" stackId="a" fill="#2563eb" />
                    <Bar
                      dataKey="returningCustomers"
                      name="Returning Customers"
                      stackId="a"
                      fill="#10b981"
                    />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
