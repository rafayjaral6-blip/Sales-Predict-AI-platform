'use client';

import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { RefreshCw, UsersRound } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState, LoadingCards } from '@/components/dashboard/EmptyState';
import { formatCurrency } from '@/lib/utils';

interface SegmentItem {
  id: string;
  name: string;
  description: string;
  customerCount: number;
  totalRevenue: number;
  avgRevenue: number;
  avgFrequency: number;
  avgRecencyDays: number;
}

interface MemberItem {
  customerId: string;
  externalCustomerId: string;
  customerName: string;
  region: string;
  segmentName: string;
  recencyDays: number;
  frequencyCount: number;
  monetaryValue: number;
  rScore: number;
  fScore: number;
  mScore: number;
  rfmScore: number;
}

interface SegmentsResponse {
  hasData: boolean;
  segments: SegmentItem[];
  members: MemberItem[];
  disclaimer: string;
}

export default function CustomerSegmentationPage() {
  const [data, setData] = useState<SegmentsResponse | null>(null);
  const [selectedSegment, setSelectedSegment] = useState<string>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  async function loadSegments(recompute = false) {
    if (recompute) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await fetch('/api/customers/segments', {
        method: recompute ? 'POST' : 'GET',
      });
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => {
    loadSegments(false);
  }, []);

  const filteredMembers = (data?.members || []).filter(
    (m) => selectedSegment === 'all' || m.segmentName === selectedSegment,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            RFM Customer Segmentation
          </h1>
          <p className="text-sm text-slate-500">
            Group customers by Recency, Frequency, and Monetary Value across your imported sales history.
          </p>
        </div>
        <Button variant="outline" onClick={() => loadSegments(true)} disabled={refreshing}>
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          Recompute RFM Scores
        </Button>
      </div>

      {loading ? (
        <LoadingCards count={6} />
      ) : !data || !data.hasData ? (
        <EmptyState
          icon={UsersRound}
          title="No customer purchase history found"
          description="Upload historical sales data with Customer ID or Customer Name columns to segment Champions, Loyal Customers, and At-Risk accounts."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.segments.map((seg) => (
              <Card
                key={seg.id}
                onClick={() =>
                  setSelectedSegment((prev) => (prev === seg.name ? 'all' : seg.name))
                }
                className={`cursor-pointer transition-all ${
                  selectedSegment === seg.name ? 'ring-2 ring-blue-600' : 'hover:border-blue-300'
                }`}
              >
                <CardContent className="p-5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold text-slate-900">{seg.name}</h3>
                    <Badge>{seg.customerCount} customers</Badge>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">{seg.description}</p>
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                    <div>
                      <span className="text-slate-400">Avg Rev</span>
                      <p className="tabular-mono font-semibold text-slate-800">
                        {formatCurrency(seg.avgRevenue)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Avg Orders</span>
                      <p className="tabular-mono font-semibold text-slate-800">
                        {seg.avgFrequency.toFixed(1)}
                      </p>
                    </div>
                    <div>
                      <span className="text-slate-400">Recency</span>
                      <p className="tabular-mono font-semibold text-slate-800">
                        {Math.round(seg.avgRecencyDays)}d
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Segment Revenue & Customer Comparison</CardTitle>
              <CardDescription>{data.disclaimer}</CardDescription>
            </CardHeader>
            <CardContent className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.segments}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} />
                  <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                  <Bar dataKey="totalRevenue" name="Total Segment Revenue" fill="#2563eb" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
              <div>
                <CardTitle>
                  Customers ({filteredMembers.length})
                  {selectedSegment !== 'all' ? ` — ${selectedSegment}` : ''}
                </CardTitle>
                <CardDescription>Click a segment card above or use the filter to drill down.</CardDescription>
              </div>
              <select
                value={selectedSegment}
                onChange={(e) => setSelectedSegment(e.target.value)}
                className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">All Segments</option>
                {data.segments.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name} ({s.customerCount})
                  </option>
                ))}
              </select>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Region</th>
                      <th className="py-2 pr-3">Segment</th>
                      <th className="py-2 pr-3 text-right">Recency</th>
                      <th className="py-2 pr-3 text-right">Frequency</th>
                      <th className="py-2 pr-3 text-right">Monetary</th>
                      <th className="py-2 text-right">RFM (R/F/M)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredMembers.slice(0, 100).map((m) => (
                      <tr key={m.customerId}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900">
                          {m.customerName}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">{m.region}</td>
                        <td className="py-2.5 pr-3">
                          <Badge variant="secondary">{m.segmentName}</Badge>
                        </td>
                        <td className="tabular-mono py-2.5 pr-3 text-right">{m.recencyDays}d</td>
                        <td className="tabular-mono py-2.5 pr-3 text-right">{m.frequencyCount}</td>
                        <td className="tabular-mono py-2.5 pr-3 text-right font-medium">
                          {formatCurrency(m.monetaryValue)}
                        </td>
                        <td className="tabular-mono py-2.5 text-right text-xs text-slate-500">
                          {m.rfmScore} ({m.rScore}/{m.fScore}/{m.mScore})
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
