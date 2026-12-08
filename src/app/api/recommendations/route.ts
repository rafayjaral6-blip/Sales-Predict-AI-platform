import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { recommendations } from '@/lib/db/schema';
import { handleApiError, requirePermission } from '@/lib/permissions';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { getCompanyPlanAndUsage } from '@/lib/audit';
import { generateBusinessRecommendations } from '@/lib/ai/recommendations';

export async function GET() {
  try {
    const ctx = await requirePermission('recommendations:read');
    const items = await db
      .select()
      .from(recommendations)
      .where(eq(recommendations.companyId, ctx.company.id))
      .orderBy(desc(recommendations.createdAt))
      .limit(50);

    return NextResponse.json({
      openaiConfigured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      recommendations: items,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST() {
  try {
    const ctx = await requirePermission('recommendations:generate');

    const rl = checkRateLimit(`ai-rec:${ctx.company.id}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for AI recommendation requests.' },
        { status: 429 },
      );
    }

    const planUsage = await getCompanyPlanAndUsage(ctx.company.id);
    if (planUsage.usage.aiRequestsCount >= planUsage.limits.maxAiRequestsPerMonth) {
      return NextResponse.json(
        {
          error: `Monthly AI recommendation quota reached for ${planUsage.limits.name} (${planUsage.usage.aiRequestsCount}/${planUsage.limits.maxAiRequestsPerMonth}).`,
        },
        { status: 403 },
      );
    }

    const result = await generateBusinessRecommendations({
      companyId: ctx.company.id,
      userId: ctx.user.id,
      companyName: ctx.company.name,
      currency: ctx.company.currency,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof Error && !('status' in err)) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    return handleApiError(err);
  }
}

const UpdateStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['active', 'acknowledged', 'dismissed']),
});

export async function PATCH(request: Request) {
  try {
    const ctx = await requirePermission('recommendations:read');
    const body = await request.json();
    const parsed = UpdateStatusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid recommendation status update.' }, { status: 400 });
    }

    const [updated] = await db
      .update(recommendations)
      .set({ status: parsed.data.status })
      .where(
        and(
          eq(recommendations.id, parsed.data.id),
          eq(recommendations.companyId, ctx.company.id),
        ),
      )
      .returning();

    if (!updated) {
      return NextResponse.json({ error: 'Recommendation not found.' }, { status: 404 });
    }

    return NextResponse.json({ recommendation: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
