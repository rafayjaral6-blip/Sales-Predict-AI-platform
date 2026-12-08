'use client';

import React, { useEffect, useState } from 'react';
import { Bell, Building2, CheckCircle2, Loader2, Shield } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';

interface SettingsPayload {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    role: string;
  };
  company: {
    id: string;
    name: string;
    industry: string | null;
    currency: string;
    timezone: string;
  };
  memberRole: string;
  notifications: Array<{
    id: string;
    title: string;
    message: string;
    type: string;
    isRead: boolean;
    createdAt: string;
  }>;
}

export default function SettingsPage() {
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [userName, setUserName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState('UTC');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    const res = await fetch('/api/settings');
    if (res.ok) {
      const json: SettingsPayload = await res.json();
      setData(json);
      setUserName(json.user.name);
      setCompanyName(json.company.name);
      setIndustry(json.company.industry || '');
      setCurrency(json.company.currency || 'USD');
      setTimezone(json.company.timezone || 'UTC');
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setError(null);

    try {
      const canEditCompany =
        data?.memberRole === 'owner' || data?.memberRole === 'admin';
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userName,
          ...(canEditCompany
            ? { companyName, industry: industry || null, currency, timezone }
            : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not update settings.');
        return;
      }
      setStatusMsg('Settings updated successfully.');
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function markAllRead() {
    await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ markNotificationsRead: true }),
    });
    load();
  }

  if (!data) {
    return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  }

  const canEditCompany = data.memberRole === 'owner' || data.memberRole === 'admin';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings</h1>
        <p className="text-sm text-slate-500">
          Manage your user profile, company workspace configuration, and notifications.
        </p>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4" />
          {statusMsg}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-blue-600" />
              Account & Workspace Profile
            </CardTitle>
            <CardDescription>
              Company settings require Owner or Admin permissions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-4">
              <div className="space-y-1.5">
                <Label>Your Name</Label>
                <Input value={userName} onChange={(e) => setUserName(e.target.value)} required />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <span className="text-slate-600">{data.user.email}</span>
                <Badge variant={data.user.emailVerified ? 'success' : 'warning'}>
                  {data.user.emailVerified ? 'Email Verified' : 'Unverified'}
                </Badge>
              </div>

              <div className="space-y-1.5">
                <Label>Company Name</Label>
                <Input
                  value={companyName}
                  disabled={!canEditCompany}
                  onChange={(e) => setCompanyName(e.target.value)}
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Industry</Label>
                  <Input
                    value={industry}
                    disabled={!canEditCompany}
                    onChange={(e) => setIndustry(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Currency</Label>
                  <select
                    value={currency}
                    disabled={!canEditCompany}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm disabled:opacity-50"
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                    <option value="CAD">CAD</option>
                    <option value="AUD">AUD</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Timezone</Label>
                <Input
                  value={timezone}
                  disabled={!canEditCompany}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>

              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Settings
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Bell className="h-4 w-4 text-blue-600" />
                Notifications
              </CardTitle>
              <CardDescription>Recent workspace alerts and import updates</CardDescription>
            </div>
            <Button size="sm" variant="outline" onClick={markAllRead}>
              Mark All Read
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.notifications.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">No notifications yet.</p>
            ) : (
              data.notifications.map((n) => (
                <div
                  key={n.id}
                  className={`rounded-lg border p-3 text-sm ${
                    n.isRead ? 'border-slate-100 bg-white' : 'border-blue-200 bg-blue-50/50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-medium text-slate-900">{n.title}</p>
                    {!n.isRead && <Badge>New</Badge>}
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{n.message}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-blue-600" />
            Security & Tenant Isolation
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-slate-600">
          Your workspace role is <strong className="capitalize text-slate-900">{data.memberRole}</strong>.
          All database queries, exports, forecasts, and AI recommendations are scoped to company{' '}
          <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{data.company.id}</code>.
        </CardContent>
      </Card>
    </div>
  );
}
