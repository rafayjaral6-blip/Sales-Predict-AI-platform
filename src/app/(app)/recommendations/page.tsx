'use client';

import React, { useEffect, useState } from 'react';
import { Check, Lightbulb, Loader2, Sparkles, X } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/dashboard/EmptyState';

interface RecommendationItem {
  id: string;
  title: string;
  category: string;
  priority: 'high' | 'medium' | 'low';
  explanation: string;
  supportingData: Record<string, unknown>;
  suggestedAction: string;
  source: 'openai' | 'rule_engine';
  status: 'active' | 'acknowledged' | 'dismissed';
  createdAt: string;
}

export default function RecommendationsPage() {
  const [items, setItems] = useState<RecommendationItem[]>([]);
  const [openaiConfigured, setOpenaiConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadRecommendations() {
    setLoading(true);
    try {
      const res = await fetch('/api/recommendations');
      if (res.ok) {
        const json = await res.json();
        setItems(json.recommendations || []);
        setOpenaiConfigured(Boolean(json.openaiConfigured));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRecommendations();
  }, []);

  async function handleGenerate() {
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch('/api/recommendations', { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Failed to generate recommendations.');
        return;
      }
      await loadRecommendations();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setGenerating(false);
    }
  }

  async function updateStatus(id: string, status: 'acknowledged' | 'dismissed') {
    const res = await fetch('/api/recommendations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status }),
    });
    if (res.ok) {
      setItems((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Business Recommendations
          </h1>
          <p className="text-sm text-slate-500">
            Actionable growth and risk guidance strictly grounded in your validated PostgreSQL metrics.
          </p>
        </div>

        <Button onClick={handleGenerate} disabled={generating}>
          {generating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Generate New Recommendations
        </Button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600">
        {openaiConfigured
          ? 'OpenAI server integration active: explanations are generated via OpenAI strictly constrained to verified database metrics.'
          : 'OPENAI_API_KEY is not configured — using transparent deterministic rule-based recommendations derived directly from your database analytics and forecasts.'}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {!loading && items.length === 0 ? (
        <EmptyState
          icon={Lightbulb}
          title="No recommendations generated yet"
          description="Click Generate New Recommendations above once you have imported sales data."
          actionLabel="Import Sales Data"
          actionHref="/import"
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {items.map((rec) => (
            <Card key={rec.id} className={rec.status === 'dismissed' ? 'opacity-60' : ''}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="text-base leading-snug">{rec.title}</CardTitle>
                  <div className="flex shrink-0 items-center gap-1.5">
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
                    <Badge variant="default">
                      {rec.source === 'openai' ? 'OpenAI' : 'Rule Engine'}
                    </Badge>
                  </div>
                </div>
                <CardDescription className="capitalize">
                  {rec.category} · {new Date(rec.createdAt).toLocaleString()}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm leading-relaxed text-slate-700">{rec.explanation}</p>

                <div className="rounded-lg bg-blue-50/70 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-blue-800">
                    Suggested Action
                  </p>
                  <p className="mt-1 text-sm text-blue-950">{rec.suggestedAction}</p>
                </div>

                <div className="rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Supporting Database Metrics
                  </p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {Object.entries(rec.supportingData || {}).map(([k, v]) => (
                      <span
                        key={k}
                        className="tabular-mono rounded bg-white px-2 py-0.5 text-xs text-slate-700 shadow-sm"
                      >
                        {k}: {String(v)}
                      </span>
                    ))}
                  </div>
                </div>

                {rec.status === 'active' ? (
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => updateStatus(rec.id, 'acknowledged')}
                    >
                      <Check className="h-3.5 w-3.5" />
                      Acknowledge
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => updateStatus(rec.id, 'dismissed')}
                    >
                      <X className="h-3.5 w-3.5" />
                      Dismiss
                    </Button>
                  </div>
                ) : (
                  <Badge variant="secondary" className="capitalize">
                    Status: {rec.status}
                  </Badge>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
