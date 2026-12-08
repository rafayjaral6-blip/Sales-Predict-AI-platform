import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/lib/db';
import { auditLogs, subscriptions, usageRecords } from '@/lib/db/schema';

export type PlanTier = 'free' | 'starter' | 'professional' | 'enterprise';

export interface PlanLimits {
  name: string;
  priceMonthly: number | null;
  maxSalesRecordsPerMonth: number;
  maxForecastsPerMonth: number;
  maxAiRequestsPerMonth: number;
  maxReportsPerMonth: number;
  maxTeamMembers: number;
  features: string[];
}

export const PLAN_CATALOG: Record<PlanTier, PlanLimits> = {
  free: {
    name: 'Free',
    priceMonthly: 0,
    maxSalesRecordsPerMonth: 2_500,
    maxForecastsPerMonth: 15,
    maxAiRequestsPerMonth: 10,
    maxReportsPerMonth: 10,
    maxTeamMembers: 2,
    features: [
      'Up to 2,500 sales rows / month',
      '15 AI sales forecasts / month',
      'RFM customer segmentation',
      'CSV & PDF exports',
    ],
  },
  starter: {
    name: 'Starter',
    priceMonthly: 49,
    maxSalesRecordsPerMonth: 25_000,
    maxForecastsPerMonth: 100,
    maxAiRequestsPerMonth: 75,
    maxReportsPerMonth: 100,
    maxTeamMembers: 5,
    features: [
      'Up to 25,000 sales rows / month',
      '100 forecasts / month',
      '75 OpenAI recommendations / month',
      '5 team members & RBAC',
    ],
  },
  professional: {
    name: 'Professional',
    priceMonthly: 149,
    maxSalesRecordsPerMonth: 250_000,
    maxForecastsPerMonth: 1_000,
    maxAiRequestsPerMonth: 500,
    maxReportsPerMonth: 1_000,
    maxTeamMembers: 25,
    features: [
      'Up to 250,000 sales rows / month',
      '1,000 forecasts / month',
      '500 OpenAI insights / month',
      '25 team members & full audit logs',
    ],
  },
  enterprise: {
    name: 'Enterprise',
    priceMonthly: null,
    maxSalesRecordsPerMonth: 5_000_000,
    maxForecastsPerMonth: 50_000,
    maxAiRequestsPerMonth: 10_000,
    maxReportsPerMonth: 50_000,
    maxTeamMembers: 500,
    features: [
      'Custom high-volume ingestion',
      'Dedicated Prophet ML worker support',
      'Unlimited workspaces & priority SLA',
      'Custom security & audit exports',
    ],
  },
};

export function getCurrentPeriodMonth(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export async function recordAuditLog(params: {
  companyId?: string | null;
  userId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  status?: 'success' | 'error';
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}) {
  try {
    await db.insert(auditLogs).values({
      companyId: params.companyId ?? null,
      userId: params.userId ?? null,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId ?? null,
      status: params.status ?? 'success',
      metadata: params.metadata ?? {},
      ipAddress: params.ipAddress ?? null,
    });
  } catch (err) {
    console.error('[AuditLog Error]', err);
  }
}

export type UsageMetricField =
  | 'uploadedRecordsCount'
  | 'forecastGenerationsCount'
  | 'aiRequestsCount'
  | 'reportsGeneratedCount';

export async function incrementUsage(
  companyId: string,
  metric: UsageMetricField,
  delta = 1,
) {
  const periodMonth = getCurrentPeriodMonth();
  try {
    const existing = await db
      .select()
      .from(usageRecords)
      .where(
        and(eq(usageRecords.companyId, companyId), eq(usageRecords.periodMonth, periodMonth)),
      )
      .limit(1);

    if (existing.length === 0) {
      await db.insert(usageRecords).values({
        companyId,
        periodMonth,
        uploadedRecordsCount: metric === 'uploadedRecordsCount' ? delta : 0,
        forecastGenerationsCount: metric === 'forecastGenerationsCount' ? delta : 0,
        aiRequestsCount: metric === 'aiRequestsCount' ? delta : 0,
        reportsGeneratedCount: metric === 'reportsGeneratedCount' ? delta : 0,
      });
      return;
    }

    const colMap = {
      uploadedRecordsCount: usageRecords.uploadedRecordsCount,
      forecastGenerationsCount: usageRecords.forecastGenerationsCount,
      aiRequestsCount: usageRecords.aiRequestsCount,
      reportsGeneratedCount: usageRecords.reportsGeneratedCount,
    };

    const targetCol = colMap[metric];
    await db
      .update(usageRecords)
      .set({
        [metric]: sql`${targetCol} + ${delta}`,
      })
      .where(eq(usageRecords.id, existing[0].id));
  } catch (err) {
    console.error('[Usage Tracking Error]', err);
  }
}

export async function getCompanyPlanAndUsage(companyId: string) {
  const periodMonth = getCurrentPeriodMonth();
  const [sub] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.companyId, companyId))
    .limit(1);

  const [usage] = await db
    .select()
    .from(usageRecords)
    .where(
      and(eq(usageRecords.companyId, companyId), eq(usageRecords.periodMonth, periodMonth)),
    )
    .limit(1);

  const planKey = ((sub?.plan as PlanTier) ?? 'free') in PLAN_CATALOG
    ? ((sub?.plan as PlanTier) ?? 'free')
    : 'free';

  return {
    plan: planKey,
    limits: PLAN_CATALOG[planKey],
    subscription: sub ?? null,
    usage: usage ?? {
      periodMonth,
      uploadedRecordsCount: 0,
      forecastGenerationsCount: 0,
      aiRequestsCount: 0,
      reportsGeneratedCount: 0,
    },
  };
}
