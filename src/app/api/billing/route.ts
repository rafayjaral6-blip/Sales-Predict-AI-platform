import { NextResponse } from 'next/server';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { subscriptions, usageRecords } from '@/lib/db/schema';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { getCompanyPlanAndUsage, PLAN_CATALOG, recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await requirePermission('billing:read');
    const [current, history] = await Promise.all([
      getCompanyPlanAndUsage(ctx.company.id),
      db
        .select()
        .from(usageRecords)
        .where(eq(usageRecords.companyId, ctx.company.id))
        .orderBy(desc(usageRecords.periodMonth))
        .limit(12),
    ]);

    return NextResponse.json({
      ...current,
      catalog: PLAN_CATALOG,
      usageHistory: history,
      paymentProviderConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const ChangePlanSchema = z.object({
  targetPlan: z.enum(['free', 'starter', 'professional', 'enterprise']),
  billingCycle: z.enum(['monthly', 'annual']).default('monthly'),
});

export async function POST(request: Request) {
  try {
    const ctx = await requirePermission('billing:manage');
    const body = await request.json();
    const parsed = ChangePlanSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid subscription plan selection.' }, { status: 400 });
    }

    const { targetPlan, billingCycle } = parsed.data;

    // Never simulate a paid checkout without a verified payment provider.
    if (targetPlan !== 'free' && !process.env.STRIPE_SECRET_KEY?.trim()) {
      await recordAuditLog({
        companyId: ctx.company.id,
        userId: ctx.user.id,
        action: 'billing.checkout_blocked_unconfigured',
        resourceType: 'subscription',
        metadata: { targetPlan, billingCycle },
      });

      return NextResponse.json(
        {
          error:
            'Paid plan checkout requires a verified payment provider (e.g., STRIPE_SECRET_KEY and webhook verification). Paid subscriptions are never simulated without provider verification.',
          paymentProviderRequired: true,
        },
        { status: 501 },
      );
    }

    if (targetPlan === 'free') {
      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      await db
        .update(subscriptions)
        .set({
          plan: 'free',
          status: 'active',
          billingCycle,
          currentPeriodStart: new Date(),
          currentPeriodEnd: periodEnd,
        })
        .where(eq(subscriptions.companyId, ctx.company.id));

      await recordAuditLog({
        companyId: ctx.company.id,
        userId: ctx.user.id,
        action: 'billing.downgrade_to_free',
        resourceType: 'subscription',
        metadata: { billingCycle },
      });

      return NextResponse.json({ updated: true, plan: 'free' });
    }

    return NextResponse.json(
      {
        error: 'Payment checkout session handler not yet connected to a live webhook endpoint.',
      },
      { status: 501 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}
