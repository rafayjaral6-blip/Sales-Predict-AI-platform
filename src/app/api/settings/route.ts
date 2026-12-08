import { NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { companies, notifications, users } from '@/lib/db/schema';
import { getAuthContext, handleApiError, requirePermission } from '@/lib/permissions';
import { recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await getAuthContext();
    if (!ctx) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const userNotifications = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, ctx.user.id))
      .orderBy(desc(notifications.createdAt))
      .limit(20);

    return NextResponse.json({
      user: ctx.user,
      company: ctx.company,
      memberRole: ctx.memberRole,
      allCompanies: ctx.allCompanies,
      notifications: userNotifications,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const UpdateSettingsSchema = z.object({
  companyName: z.string().min(2).max(120).optional(),
  industry: z.string().max(80).nullable().optional(),
  currency: z.string().min(3).max(6).optional(),
  timezone: z.string().min(2).max(60).optional(),
  userName: z.string().min(2).max(100).optional(),
  markNotificationsRead: z.boolean().optional(),
});

export async function PATCH(request: Request) {
  try {
    const ctx = await getAuthContext();
    if (!ctx) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = UpdateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid settings update.' },
        { status: 400 },
      );
    }

    const data = parsed.data;

    if (data.markNotificationsRead) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.userId, ctx.user.id), eq(notifications.isRead, false)));
    }

    if (data.userName) {
      await db
        .update(users)
        .set({ name: data.userName.trim() })
        .where(eq(users.id, ctx.user.id));
    }

    if (
      data.companyName !== undefined ||
      data.industry !== undefined ||
      data.currency !== undefined ||
      data.timezone !== undefined
    ) {
      await requirePermission('company:settings');
      await db
        .update(companies)
        .set({
          ...(data.companyName ? { name: data.companyName.trim() } : {}),
          ...(data.industry !== undefined ? { industry: data.industry } : {}),
          ...(data.currency ? { currency: data.currency.toUpperCase() } : {}),
          ...(data.timezone ? { timezone: data.timezone } : {}),
        })
        .where(eq(companies.id, ctx.company.id));

      await recordAuditLog({
        companyId: ctx.company.id,
        userId: ctx.user.id,
        action: 'company.settings_updated',
        resourceType: 'company',
        resourceId: ctx.company.id,
      });
    }

    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
