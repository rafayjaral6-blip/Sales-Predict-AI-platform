'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, CreditCard } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatNumber } from '@/lib/utils';

interface PlanDef {
  name: string;
  priceMonthly: number | null;
  maxSalesRecordsPerMonth: number;
  maxForecastsPerMonth: number;
  maxAiRequestsPerMonth: number;
  maxReportsPerMonth: number;
  maxTeamMembers: number;
  features: string[];
}

interface BillingResponse {
  plan: string;
  limits: PlanDef;
  usage: {
    periodMonth: string;
    uploadedRecordsCount: number;
    forecastGenerationsCount: number;
    aiRequestsCount: number;
    reportsGeneratedCount: number;
  };
  catalog: Record<string, PlanDef>;
  paymentProviderConfigured: boolean;
}

export default function SubscriptionBillingPage() {
  const [data, setData] = useState<BillingResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadBilling() {
    setLoading(true);
    try {
      const res = await fetch('/api/billing');
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadBilling();
  }, []);

  async function handleSelectPlan(targetPlan: string) {
    setMessage(null);
    const res = await fetch('/api/billing', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetPlan, billingCycle: 'monthly' }),
    });
    const json = await res.json();
    if (!res.ok) {
      setMessage(json.error || 'Could not switch plan.');
      return;
    }
    setMessage(`Subscription updated to ${targetPlan}.`);
    loadBilling();
  }

  if (loading || !data) {
    return <div className="h-64 animate-pulse rounded-xl bg-white" />;
  }

  const meters = [
    {
      label: 'Uploaded Sales Records',
      used: data.usage.uploadedRecordsCount,
      limit: data.limits.maxSalesRecordsPerMonth,
    },
    {
      label: 'Forecast Generations',
      used: data.usage.forecastGenerationsCount,
      limit: data.limits.maxForecastsPerMonth,
    },
    {
      label: 'AI Recommendation Requests',
      used: data.usage.aiRequestsCount,
      limit: data.limits.maxAiRequestsPerMonth,
    },
    {
      label: 'Reports Generated',
      used: data.usage.reportsGeneratedCount,
      limit: data.limits.maxReportsPerMonth,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Subscription & Usage
        </h1>
        <p className="text-sm text-slate-500">
          Monitor monthly workspace quotas and manage your SalesPredict AI plan.
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {message}
        </div>
      )}

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-blue-600" />
              Current Plan: {data.limits.name}
            </CardTitle>
            <CardDescription>
              Billing Month: {data.usage.periodMonth} · Payment Provider:{' '}
              {data.paymentProviderConfigured ? 'Connected' : 'Modular (Stripe not yet connected)'}
            </CardDescription>
          </div>
          <Badge variant="default" className="uppercase">
            {data.plan}
          </Badge>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {meters.map((m) => {
            const pct = Math.min(100, Math.round((m.used / Math.max(1, m.limit)) * 100));
            return (
              <div key={m.label} className="rounded-lg border border-slate-100 bg-slate-50 p-4">
                <div className="flex justify-between text-xs font-medium text-slate-700">
                  <span>{m.label}</span>
                  <span className="tabular-mono">
                    {formatNumber(m.used)} / {formatNumber(m.limit)}
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-blue-600 transition-all"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </CardContent>
      </Card>

      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        {Object.entries(data.catalog).map(([key, plan]) => {
          const isCurrent = data.plan === key;
          return (
            <Card
              key={key}
              className={isCurrent ? 'border-blue-600 ring-2 ring-blue-600/20' : ''}
            >
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>{plan.name}</CardTitle>
                  {isCurrent && <Badge>Current</Badge>}
                </div>
                <p className="mt-2 text-2xl font-bold text-slate-900">
                  {plan.priceMonthly === null ? 'Custom' : `$${plan.priceMonthly}/mo`}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-2 text-xs text-slate-600">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="w-full"
                  variant={isCurrent ? 'secondary' : 'outline'}
                  disabled={isCurrent}
                  onClick={() => handleSelectPlan(key)}
                >
                  {isCurrent ? 'Active Plan' : `Select ${plan.name}`}
                </Button>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
