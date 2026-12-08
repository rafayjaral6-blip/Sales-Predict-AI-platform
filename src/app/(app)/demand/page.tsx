'use client';

import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDownRight, ArrowUpRight, Minus, PackageSearch } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { EmptyState, LoadingCards } from '@/components/dashboard/EmptyState';
import { formatNumber } from '@/lib/utils';

interface DemandItem {
  productId: string;
  productName: string;
  category: string;
  historicalQuantity: number;
  predictedQuantity: number;
  forecastHorizonDays: number;
  dailyRunRate: number;
  projectedDailyRate: number;
  changePct: number;
  trendDirection: 'increasing' | 'declining' | 'stable';
  mae: number;
  rmse: number;
  modelName: string;
  inventoryInsight: string;
}

interface DemandResponse {
  hasData: boolean;
  predictions: DemandItem[];
  summary: {
    totalProductsAnalyzed: number;
    increasingCount: number;
    decliningCount: number;
    stableCount: number;
    totalPredictedUnits: number;
  };
  disclaimer: string;
}

export default function ProductDemandPage() {
  const [horizonDays, setHorizonDays] = useState<7 | 30 | 60 | 90>(30);
  const [data, setData] = useState<DemandResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/demand?horizonDays=${horizonDays}`);
        if (res.ok) setData(await res.json());
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [horizonDays]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Product Demand Prediction
          </h1>
          <p className="text-sm text-slate-500">
            Per-product unit demand forecasts, growth velocity trends, and inventory planning insights.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-500">Forecast Period:</span>
          <select
            value={horizonDays}
            onChange={(e) => setHorizonDays(Number(e.target.value) as 7 | 30 | 60 | 90)}
            className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"
          >
            <option value={7}>7 Days</option>
            <option value={30}>30 Days</option>
            <option value={60}>60 Days</option>
            <option value={90}>90 Days</option>
          </select>
        </div>
      </div>

      {loading ? (
        <LoadingCards count={4} />
      ) : !data || !data.hasData ? (
        <EmptyState
          icon={PackageSearch}
          title="No product sales available for demand prediction"
          description="Import historical order line items to predict future unit demand and identify rising or declining products."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-slate-500">Products Analyzed</p>
                <p className="tabular-mono mt-1 text-2xl font-bold">
                  {data.summary.totalProductsAnalyzed}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-emerald-700">Increasing Demand</p>
                <p className="tabular-mono mt-1 text-2xl font-bold text-emerald-700">
                  {data.summary.increasingCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-rose-700">Declining Demand</p>
                <p className="tabular-mono mt-1 text-2xl font-bold text-rose-700">
                  {data.summary.decliningCount}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <p className="text-xs text-blue-700">Total Predicted Units ({horizonDays}d)</p>
                <p className="tabular-mono mt-1 text-2xl font-bold text-blue-700">
                  {formatNumber(data.summary.totalPredictedUnits)}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Historical vs Predicted Unit Demand (Top 10 Products)</CardTitle>
              <CardDescription>
                Comparing total historical units sold against {horizonDays}-day projected unit demand
              </CardDescription>
            </CardHeader>
            <CardContent className="h-80">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.predictions.slice(0, 10)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="productName" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="historicalQuantity"
                    name="Historical Units"
                    fill="#94a3b8"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="predictedQuantity"
                    name={`Predicted (${horizonDays}d)`}
                    fill="#2563eb"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Inventory Planning Breakdown</CardTitle>
              <CardDescription>{data.disclaimer}</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Product</th>
                      <th className="py-2 pr-3 text-right">Historical Qty</th>
                      <th className="py-2 pr-3 text-right">Predicted ({horizonDays}d)</th>
                      <th className="py-2 pr-3">Trend</th>
                      <th className="py-2 pr-3 text-right">Accuracy (MAE / RMSE)</th>
                      <th className="py-2">Planning Insight</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.predictions.map((item) => (
                      <tr key={item.productId} className="align-top">
                        <td className="py-3 pr-3">
                          <p className="font-medium text-slate-900">{item.productName}</p>
                          <p className="text-xs text-slate-500">{item.category}</p>
                        </td>
                        <td className="tabular-mono py-3 pr-3 text-right">
                          {formatNumber(item.historicalQuantity)}
                        </td>
                        <td className="tabular-mono py-3 pr-3 text-right font-semibold text-blue-700">
                          {formatNumber(item.predictedQuantity)}
                        </td>
                        <td className="py-3 pr-3">
                          {item.trendDirection === 'increasing' ? (
                            <Badge variant="success" className="gap-1">
                              <ArrowUpRight className="h-3 w-3" />+{item.changePct}%
                            </Badge>
                          ) : item.trendDirection === 'declining' ? (
                            <Badge variant="destructive" className="gap-1">
                              <ArrowDownRight className="h-3 w-3" />
                              {item.changePct}%
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="gap-1">
                              <Minus className="h-3 w-3" />
                              Stable
                            </Badge>
                          )}
                        </td>
                        <td className="tabular-mono py-3 pr-3 text-right text-xs text-slate-600">
                          {item.mae} / {item.rmse}
                        </td>
                        <td className="max-w-xs py-3 text-xs text-slate-600">
                          {item.inventoryInsight}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
