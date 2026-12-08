'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Database, Search, Trash2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmptyState } from '@/components/dashboard/EmptyState';
import { formatCurrency } from '@/lib/utils';

interface SaleRow {
  id: string;
  externalOrderId: string;
  orderDate: string;
  region: string;
  totalRevenue: string;
  totalQuantity: number;
  currency: string;
  customerName: string | null;
}

interface ImportBatch {
  id: string;
  fileName: string;
  validRows: number;
  createdAt: string;
}

export default function DataManagementPage() {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [sales, setSales] = useState<SaleRow[]>([]);
  const [total, setTotal] = useState(0);
  const [imports, setImports] = useState<ImportBatch[]>([]);
  const [counts, setCounts] = useState({ products: 0, customers: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ page: String(page), pageSize: '25' });
      if (query.trim()) params.set('q', query.trim());
      const res = await fetch(`/api/sales?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to load sales records.');
      const json = await res.json();
      setSales(json.sales || []);
      setTotal(json.total || 0);
      setImports(json.imports || []);
      setCounts(json.counts || { products: 0, customers: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    } finally {
      setLoading(false);
    }
  }, [page, query]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleDeleteSale(saleId: string) {
    setError(null);
    const res = await fetch('/api/sales', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ saleId }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error || 'Only Owners and Admins can delete sales records.');
      return;
    }
    loadData();
  }

  async function handleDeleteImport(importId: string) {
    setError(null);
    const res = await fetch('/api/sales', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ importId }),
    });
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setError(j.error || 'Only Owners and Admins can delete import batches.');
      return;
    }
    loadData();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Data Management</h1>
        <p className="text-sm text-slate-500">
          Inspect imported PostgreSQL orders, products, customers, and manage upload batches.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Sales Orders</p>
            <p className="tabular-mono mt-1 text-2xl font-bold">{total}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Unique Products</p>
            <p className="tabular-mono mt-1 text-2xl font-bold">{counts.products}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">Unique Customers</p>
            <p className="tabular-mono mt-1 text-2xl font-bold">{counts.customers}</p>
          </CardContent>
        </Card>
      </div>

      {!loading && total === 0 && !query ? (
        <EmptyState
          icon={Database}
          title="No sales records in database"
          description="Once you import a CSV or XLSX dataset, all validated orders, products, and customers will appear here."
        />
      ) : (
        <>
          <Card>
            <CardHeader className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <CardTitle>Imported Sales Orders</CardTitle>
                <CardDescription>Showing page {page} ({total} total orders)</CardDescription>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-3 top-3 h-4 w-4 text-slate-400" />
                <Input
                  placeholder="Search Order ID or Region..."
                  value={query}
                  onChange={(e) => {
                    setPage(1);
                    setQuery(e.target.value);
                  }}
                  className="pl-9"
                />
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Order ID</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Region</th>
                      <th className="py-2 pr-3 text-right">Units</th>
                      <th className="py-2 pr-3 text-right">Revenue</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sales.map((s) => (
                      <tr key={s.id}>
                        <td className="tabular-mono py-2.5 pr-3 font-medium text-slate-900">
                          {s.externalOrderId}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {new Date(s.orderDate).toISOString().slice(0, 10)}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-700">{s.customerName || 'Guest'}</td>
                        <td className="py-2.5 pr-3 text-slate-600">{s.region}</td>
                        <td className="tabular-mono py-2.5 pr-3 text-right">{s.totalQuantity}</td>
                        <td className="tabular-mono py-2.5 pr-3 text-right font-medium">
                          {formatCurrency(Number(s.totalRevenue), s.currency)}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            onClick={() => handleDeleteSale(s.id)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Delete order"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="mt-4 flex items-center justify-between">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <span className="text-xs text-slate-500">Page {page}</span>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page * 25 >= total}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </CardContent>
          </Card>

          {imports.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Import Batches</CardTitle>
                <CardDescription>Remove an entire uploaded batch if needed (Owner/Admin only)</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {imports.map((imp) => (
                  <div
                    key={imp.id}
                    className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2"
                  >
                    <div>
                      <p className="text-sm font-medium text-slate-900">{imp.fileName}</p>
                      <p className="text-xs text-slate-500">
                        {imp.validRows} rows · {new Date(imp.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-rose-600 hover:bg-rose-50"
                      onClick={() => handleDeleteImport(imp.id)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Batch
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
