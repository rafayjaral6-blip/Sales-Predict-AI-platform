'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  Database,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface AdminPayload {
  totals: {
    users: number;
    companies: number;
    salesRecords: number;
    importsCount: number;
    forecastsGenerated: number;
    aiRequestsTotal: number;
    systemErrorsCount: number;
  };
  users: Array<{
    id: string;
    name: string;
    email: string;
    role: 'user' | 'super_admin';
    createdAt: string;
  }>;
  companies: Array<{
    id: string;
    name: string;
    industry: string | null;
    currency: string;
    plan: string | null;
    createdAt: string;
  }>;
  activityLogs: Array<{
    id: string;
    action: string;
    resourceType: string;
    status: string;
    createdAt: string;
  }>;
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<AdminPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadAdmin() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin');
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Platform administrator access required.');
        return;
      }
      setData(json);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAdmin();
  }, []);

  async function handleRoleToggle(userId: string, role: 'user' | 'super_admin') {
    const res = await fetch('/api/admin', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId, role }),
    });
    if (res.ok) {
      loadAdmin();
    } else {
      const json = await res.json().catch(() => ({}));
      setError(json.error || 'Failed to update user role.');
    }
  }

  if (loading) {
    return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  }

  if (error && !data) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center py-12 text-center">
          <ShieldCheck className="h-10 w-10 text-rose-500" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">Restricted Access</h2>
          <p className="mt-1 max-w-md text-sm text-slate-500">{error}</p>
        </CardContent>
      </Card>
    );
  }

  if (!data) return null;

  const stats = [
    { label: 'Registered Users', value: data.totals.users, icon: Users },
    { label: 'Companies', value: data.totals.companies, icon: Building2 },
    { label: 'Imported Sales Orders', value: data.totals.salesRecords, icon: Database },
    { label: 'Forecasts Generated', value: data.totals.forecastsGenerated, icon: TrendingUp },
    { label: 'AI Requests Used', value: data.totals.aiRequestsTotal, icon: Sparkles },
    { label: 'System Error Events', value: data.totals.systemErrorsCount, icon: AlertTriangle },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Platform Admin Dashboard
        </h1>
        <p className="text-sm text-slate-500">
          Monitor tenant adoption, platform activity, AI consumption, and audit events without exposing private company sales datasets.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label}>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
                    {s.label}
                  </p>
                  <p className="tabular-mono mt-2 text-2xl font-bold text-slate-900">{s.value}</p>
                </div>
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Registered Users</CardTitle>
            <CardDescription>Manage platform-level administrator access</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2">Platform Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.users.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-3 font-medium">{u.name}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{u.email}</td>
                    <td className="py-2.5">
                      <select
                        value={u.role}
                        onChange={(e) =>
                          handleRoleToggle(u.id, e.target.value as 'user' | 'super_admin')
                        }
                        className="h-8 rounded border border-slate-200 bg-white px-2 text-xs"
                      >
                        <option value="user">user</option>
                        <option value="super_admin">super_admin</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Registered Companies</CardTitle>
            <CardDescription>Tenant workspaces and subscription tiers</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Company</th>
                  <th className="py-2 pr-3">Currency</th>
                  <th className="py-2">Plan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.companies.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3 font-medium">{c.name}</td>
                    <td className="py-2.5 pr-3 text-slate-600">{c.currency}</td>
                    <td className="py-2.5">
                      <Badge variant="secondary" className="uppercase">
                        {c.plan || 'free'}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-blue-600" />
            Recent Platform Audit Activity
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {data.activityLogs.map((log) => (
            <div
              key={log.id}
              className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
            >
              <div>
                <span className="font-semibold text-slate-800">{log.action}</span>
                <span className="ml-2 text-slate-500">({log.resourceType})</span>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant={log.status === 'error' ? 'destructive' : 'success'}>
                  {log.status}
                </Badge>
                <span className="text-slate-400">
                  {new Date(log.createdAt).toLocaleString()}
                </span>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
