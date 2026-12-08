'use client';

import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

const REPORT_TYPES = [
  { id: 'daily_sales', label: 'Daily Sales Report' },
  { id: 'weekly_sales', label: 'Weekly Sales Report' },
  { id: 'monthly_revenue', label: 'Monthly Revenue Report' },
  { id: 'product_performance', label: 'Product Performance Report' },
  { id: 'customer_segmentation', label: 'Customer Segmentation Report' },
  { id: 'sales_forecast', label: 'Sales Forecast Report' },
] as const;

interface PreviewPayload {
  reportId: string;
  title: string;
  generatedAt: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  summary: Record<string, string | number>;
}

interface ReportHistoryRow {
  id: string;
  title: string;
  reportType: string;
  format: string;
  createdAt: string;
}

export default function ReportsPage() {
  const [reportType, setReportType] = useState<string>('monthly_revenue');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [preview, setPreview] = useState<PreviewPayload | null>(null);
  const [history, setHistory] = useState<ReportHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadHistory() {
    const res = await fetch('/api/reports');
    if (res.ok) {
      const json = await res.json();
      setHistory(json.reports || []);
    }
  }

  useEffect(() => {
    loadHistory();
  }, []);

  async function handleGeneratePreview() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportType,
          format: 'json',
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not generate report.');
        return;
      }
      setPreview(json);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report generation failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDownload(format: 'csv' | 'pdf') {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportType,
          format,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || `Failed to export ${format.toUpperCase()}.`);
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${reportType}-${new Date().toISOString().slice(0, 10)}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
      await loadHistory();
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Business Reports</h1>
        <p className="text-sm text-slate-500">
          Generate interactive previews and export presentation-ready PDF or CSV reports from live PostgreSQL records.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Generate Report</CardTitle>
          <CardDescription>Choose report type and optional date filter range.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="text-xs font-medium text-slate-600">Report Type</label>
              <select
                value={reportType}
                onChange={(e) => setReportType(e.target.value)}
                className="mt-1 block h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                {REPORT_TYPES.map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {rt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">Start Date (Optional)</label>
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">End Date (Optional)</label>
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button onClick={handleGeneratePreview} disabled={loading}>
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Preview Report
            </Button>
            <Button variant="outline" onClick={() => handleDownload('csv')} disabled={loading}>
              <FileSpreadsheet className="h-4 w-4" />
              Download CSV
            </Button>
            <Button variant="outline" onClick={() => handleDownload('pdf')} disabled={loading}>
              <FileText className="h-4 w-4" />
              Download PDF
            </Button>
          </div>
        </CardContent>
      </Card>

      {preview && (
        <Card>
          <CardHeader>
            <CardTitle>{preview.title}</CardTitle>
            <CardDescription>
              Generated {new Date(preview.generatedAt).toLocaleString()}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {Object.entries(preview.summary).map(([k, v]) => (
                <div key={k} className="rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <span className="text-slate-500">{k}: </span>
                  <span className="tabular-mono font-semibold text-slate-900">{String(v)}</span>
                </div>
              ))}
            </div>

            {preview.rows.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">
                No rows available for this report configuration yet.
              </p>
            ) : (
              <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-sm">
                  <thead className="sticky top-0 bg-slate-100 text-xs uppercase text-slate-600">
                    <tr>
                      {preview.columns.map((c) => (
                        <th key={c} className="px-3 py-2">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.rows.map((r, i) => (
                      <tr key={i}>
                        {r.map((cell, j) => (
                          <td key={j} className="px-3 py-2 text-slate-700">
                            {String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="h-4 w-4 text-blue-600" />
            Generated Report History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-slate-500">No reports generated yet.</p>
          ) : (
            <div className="space-y-2">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
                >
                  <div>
                    <p className="font-medium text-slate-900">{item.title}</p>
                    <p className="text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <Badge variant="secondary" className="uppercase">
                    {item.format}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
