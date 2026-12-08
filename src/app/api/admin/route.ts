import { NextResponse } from 'next/server';
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  auditLogs,
  companies,
  forecastingModels,
  sales,
  salesImports,
  subscriptions,
  usageRecords,
  users,
} from '@/lib/db/schema';
import { handleApiError, requirePlatformAdmin } from '@/lib/permissions';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    await requirePlatformAdmin();

    const [
      userCountRes,
      companyCountRes,
      salesCountRes,
      forecastCountRes,
      aiUsageRes,
      recentUsers,
      recentCompanies,
      recentLogs,
      errorLogs,
    ] = await Promise.all([
      db.select({ count: sql<number>`count(*)::int` }).from(users),
      db.select({ count: sql<number>`count(*)::int` }).from(companies),
      db.select({ count: sql<number>`count(*)::int` }).from(sales),
      db.select({ count: sql<number>`count(*)::int` }).from(forecastingModels),
      db.select({ totalAi: sql<number>`coalesce(sum(${usageRecords.aiRequestsCount}), 0)::int` }).from(usageRecords),
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          emailVerified: users.emailVerified,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(desc(users.createdAt))
        .limit(50),
      db
        .select({
          id: companies.id,
          name: companies.name,
          industry: companies.industry,
          currency: companies.currency,
          createdAt: companies.createdAt,
          plan: subscriptions.plan,
        })
        .from(companies)
        .leftJoin(subscriptions, eq(companies.id, subscriptions.companyId))
        .orderBy(desc(companies.createdAt))
        .limit(50),
      db
        .select()
        .from(auditLogs)
        .orderBy(desc(auditLogs.createdAt))
        .limit(40),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.status, 'error'))
        .orderBy(desc(auditLogs.createdAt))
        .limit(20),
    ]);

    const importsCountRes = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(salesImports);

    return NextResponse.json({
      totals: {
        users: userCountRes[0]?.count ?? 0,
        companies: companyCountRes[0]?.count ?? 0,
        salesRecords: salesCountRes[0]?.count ?? 0,
        importsCount: importsCountRes[0]?.count ?? 0,
        forecastsGenerated: forecastCountRes[0]?.count ?? 0,
        aiRequestsTotal: aiUsageRes[0]?.totalAi ?? 0,
        systemErrorsCount: errorLogs.length,
      },
      users: recentUsers,
      companies: recentCompanies,
      activityLogs: recentLogs,
      systemErrors: errorLogs,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const AdminUserUpdateSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(['user', 'super_admin']),
});

export async function PATCH(request: Request) {
  try {
    const adminCtx = await requirePlatformAdmin();
    const body = await request.json();
    const parsed = AdminUserUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid admin user update.' }, { status: 400 });
    }

    if (parsed.data.userId === adminCtx.user.id && parsed.data.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'You cannot demote your own platform administrator account.' },
        { status: 400 },
      );
    }

    const [updated] = await db
      .update(users)
      .set({ role: parsed.data.role })
      .where(eq(users.id, parsed.data.userId))
      .returning({
        id: users.id,
        email: users.email,
        role: users.role,
      });

    if (!updated) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    await recordAuditLog({
      userId: adminCtx.user.id,
      action: 'admin.user_role_updated',
      resourceType: 'user',
      resourceId: updated.id,
      metadata: { newRole: updated.role },
    });

    return NextResponse.json({ user: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
