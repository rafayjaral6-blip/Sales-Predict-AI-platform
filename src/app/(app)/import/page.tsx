'use client';

import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  UploadCloud,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

const CANONICAL_FIELD_LABELS: Array<{
  key: string;
  label: string;
  required?: boolean;
}> = [
  { key: 'orderDate', label: 'Order Date', required: true },
  { key: 'orderId', label: 'Order ID' },
  { key: 'productId', label: 'Product ID / SKU' },
  { key: 'productName', label: 'Product Name' },
  { key: 'category', label: 'Category' },
  { key: 'quantity', label: 'Quantity' },
  { key: 'unitPrice', label: 'Unit Price' },
  { key: 'revenue', label: 'Revenue / Line Total' },
  { key: 'customerId', label: 'Customer ID' },
  { key: 'customerName', label: 'Customer Name' },
  { key: 'region', label: 'Region' },
];

interface PreviewResponse {
  fileName: string;
  fileType: 'csv' | 'xlsx';
  fileSizeBytes: number;
  totalRows: number;
  headers: string[];
  suggestedMapping: Record<string, string>;
  previewRows: Array<Record<string, unknown>>;
}

interface CommitResponse {
  importId: string;
  fileName: string;
  status: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  totalRevenueImported: number;
  errorsPreview: Array<{
    rowNumber: number;
    errorType: string;
    field: string;
    message: string;
  }>;
}

interface ImportHistoryItem {
  id: string;
  fileName: string;
  fileType: string;
  status: string;
  totalRows: number;
  validRows: number;
  errorRows: number;
  duplicateRows: number;
  createdAt: string;
}

export default function ImportSalesDataPage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [commitResult, setCommitResult] = useState<CommitResponse | null>(null);
  const [history, setHistory] = useState<ImportHistoryItem[]>([]);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadHistory() {
    const res = await fetch('/api/imports');
    if (res.ok) {
      const json = await res.json();
      setHistory(json.imports || []);
    }
  }

  useEffect(() => {
    loadHistory();
  }, []);

  async function handleFileSelect(file: File) {
    setError(null);
    setCommitResult(null);
    setSelectedFile(file);
    setLoadingPreview(true);

    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch('/api/imports/preview', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to parse file.');
        setPreview(null);
        return;
      }
      setPreview(json);
      setMapping(json.suggestedMapping || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to parse dataset.');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleCommit() {
    if (!selectedFile || !preview) return;
    if (!mapping.orderDate) {
      setError('Please map the Order Date column before importing.');
      return;
    }
    if (!mapping.productName && !mapping.productId) {
      setError('Please map either Product Name or Product ID.');
      return;
    }
    if (!mapping.revenue && !mapping.unitPrice) {
      setError('Please map either Revenue or Unit Price.');
      return;
    }

    setError(null);
    setCommitting(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      fd.append('mapping', JSON.stringify(mapping));
      const res = await fetch('/api/imports/commit', {
        method: 'POST',
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Import failed.');
        return;
      }
      setCommitResult(json);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import request failed.');
    } finally {
      setCommitting(false);
    }
  }

  function downloadSampleTemplate() {
    const headers = [
      'Order ID',
      'Order Date',
      'Product ID',
      'Product Name',
      'Category',
      'Quantity',
      'Unit Price',
      'Revenue',
      'Customer ID',
      'Customer Name',
      'Region',
    ];
    const sampleRows = [
      ['ORD-1001', '2026-10-01', 'SKU-A1', 'Cloud Analytics Suite', 'Software', '2', '299.00', '598.00', 'CUST-01', 'Apex Corp', 'North America'],
      ['ORD-1002', '2026-10-02', 'SKU-B2', 'Smart POS Terminal', 'Hardware', '1', '450.00', '450.00', 'CUST-02', 'BlueWave Retail', 'Europe'],
      ['ORD-1003', '2026-10-03', 'SKU-A1', 'Cloud Analytics Suite', 'Software', '3', '299.00', '897.00', 'CUST-01', 'Apex Corp', 'North America'],
    ];
    const csv = [headers.join(','), ...sampleRows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'salespredict-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Import Sales Data</h1>
          <p className="text-sm text-slate-500">
            Upload CSV or Excel (.xlsx) sales exports, map columns flexibly, and validate every row.
          </p>
        </div>
        <Button variant="outline" onClick={downloadSampleTemplate}>
          <Download className="h-4 w-4" />
          Download CSV Template
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Step 1: Upload File */}
      <Card>
        <CardHeader>
          <CardTitle>1. Upload Sales Dataset (CSV or XLSX)</CardTitle>
          <CardDescription>Maximum 15 MB and up to 50,000 rows per import batch.</CardDescription>
        </CardHeader>
        <CardContent>
          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-10 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/30">
            <UploadCloud className="h-9 w-9 text-blue-600" />
            <p className="mt-3 text-sm font-medium text-slate-800">
              {selectedFile ? selectedFile.name : 'Click to choose a CSV or XLSX file'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Supports flexible header names and validates dates, quantities, prices, and duplicates
            </p>
            <input
              type="file"
              accept=".csv,.xlsx"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelect(file);
              }}
            />
          </label>
          {loadingPreview && (
            <div className="mt-4 flex items-center gap-2 text-sm text-blue-600">
              <Loader2 className="h-4 w-4 animate-spin" />
              Parsing dataset and detecting column headers...
            </div>
          )}
        </CardContent>
      </Card>

      {/* Step 2: Column Mapping + Preview */}
      {preview && (
        <Card>
          <CardHeader>
            <CardTitle>2. Map Columns & Preview ({preview.totalRows} rows detected)</CardTitle>
            <CardDescription>
              Match your file headers to SalesPredict AI fields. Never worry if column names differ.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {CANONICAL_FIELD_LABELS.map((field) => (
                <div key={field.key}>
                  <label className="text-xs font-medium text-slate-700">
                    {field.label}{' '}
                    {field.required && <span className="text-rose-600">*</span>}
                  </label>
                  <select
                    value={mapping[field.key] || ''}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                    className="mt-1 block h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 text-sm text-slate-800"
                  >
                    <option value="">-- Not Mapped --</option>
                    {preview.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                Dataset Preview (First {preview.previewRows.length} rows)
              </p>
              <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 text-slate-600">
                    <tr>
                      {preview.headers.map((h) => (
                        <th key={h} className="whitespace-nowrap px-3 py-2 font-semibold">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.previewRows.map((row, idx) => (
                      <tr key={idx}>
                        {preview.headers.map((h) => (
                          <td key={h} className="whitespace-nowrap px-3 py-2 text-slate-700">
                            {String(row[h] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex justify-end">
              <Button onClick={handleCommit} disabled={committing}>
                {committing && <Loader2 className="h-4 w-4 animate-spin" />}
                Validate & Save to PostgreSQL
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Import Summary & Error Report */}
      {commitResult && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                Import Summary: {commitResult.fileName}
              </CardTitle>
              <CardDescription>
                Validated inside a PostgreSQL transaction. Status: {commitResult.status}
              </CardDescription>
            </div>
            {commitResult.errorRows > 0 && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/imports/${commitResult.importId}/errors?format=csv`}>
                  <Download className="h-4 w-4" />
                  Download Error Report (CSV)
                </a>
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              <div className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs text-slate-500">Total Rows</p>
                <p className="tabular-mono text-xl font-bold">{commitResult.totalRows}</p>
              </div>
              <div className="rounded-lg bg-emerald-50 p-3">
                <p className="text-xs text-emerald-700">Valid Imported</p>
                <p className="tabular-mono text-xl font-bold text-emerald-800">
                  {commitResult.validRows}
                </p>
              </div>
              <div className="rounded-lg bg-amber-50 p-3">
                <p className="text-xs text-amber-700">Duplicates Flagged</p>
                <p className="tabular-mono text-xl font-bold text-amber-800">
                  {commitResult.duplicateRows}
                </p>
              </div>
              <div className="rounded-lg bg-rose-50 p-3">
                <p className="text-xs text-rose-700">Total Flagged Errors</p>
                <p className="tabular-mono text-xl font-bold text-rose-800">
                  {commitResult.errorRows}
                </p>
              </div>
            </div>

            {commitResult.errorsPreview.length > 0 && (
              <div className="max-h-60 overflow-auto rounded-lg border border-rose-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-rose-50 text-rose-800">
                    <tr>
                      <th className="px-3 py-2">Row</th>
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Field</th>
                      <th className="px-3 py-2">Message</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-100">
                    {commitResult.errorsPreview.map((err, i) => (
                      <tr key={i}>
                        <td className="tabular-mono px-3 py-2">{err.rowNumber}</td>
                        <td className="px-3 py-2">{err.errorType}</td>
                        <td className="px-3 py-2 font-medium">{err.field}</td>
                        <td className="px-3 py-2 text-slate-700">{err.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Import History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-blue-600" />
            Import History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-4 text-sm text-slate-500">No imports recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">File</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3 text-right">Valid</th>
                    <th className="py-2 pr-3 text-right">Errors</th>
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 text-right">Error CSV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{item.fileName}</td>
                      <td className="py-2.5 pr-3">
                        <Badge
                          variant={
                            item.status === 'completed'
                              ? 'success'
                              : item.status === 'completed_with_errors'
                                ? 'warning'
                                : 'destructive'
                          }
                        >
                          {item.status}
                        </Badge>
                      </td>
                      <td className="tabular-mono py-2.5 pr-3 text-right">{item.validRows}</td>
                      <td className="tabular-mono py-2.5 pr-3 text-right">{item.errorRows}</td>
                      <td className="py-2.5 pr-3 text-xs text-slate-500">
                        {new Date(item.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 text-right">
                        {item.errorRows > 0 ? (
                          <a
                            href={`/api/imports/${item.id}/errors?format=csv`}
                            className="text-xs font-medium text-blue-600 hover:underline"
                          >
                            Download
                          </a>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
