import { NextResponse } from 'next/server';
import { z } from 'zod';
import { and, eq } from 'drizzle-orm';
import { db } from '@/lib/db';
import {
  companies,
  companyMembers,
  notifications,
  subscriptions,
  users,
  verifications,
} from '@/lib/db/schema';
import { getSessionUser, handleApiError } from '@/lib/permissions';
import { recordAuditLog } from '@/lib/audit';

const BootstrapSchema = z.object({
  companyName: z.string().min(2).max(120).optional(),
  industry: z.string().max(80).optional(),
  currency: z.string().min(3).max(6).default('USD'),
  inviteToken: z.string().optional(),
});

const SwitchCompanySchema = z.object({
  companyId: z.string().uuid(),
});

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);
  return `${base || 'company'}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function POST(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = BootstrapSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid workspace input.' },
        { status: 400 },
      );
    }

    const { companyName, industry, currency, inviteToken } = parsed.data;

    // Check if user is joining via an invitation token
    if (inviteToken) {
      const [invite] = await db
        .select()
        .from(verifications)
        .where(eq(verifications.id, inviteToken))
        .limit(1);

      if (invite && invite.expiresAt > new Date()) {
        const prefix = 'invite:';
        if (invite.identifier.startsWith(prefix)) {
          const parts = invite.identifier.slice(prefix.length).split(':');
          const invitedCompanyId = parts[0];
          const invitedEmail = parts.slice(1).join(':').toLowerCase();
          if (invitedEmail === user.email.toLowerCase()) {
            const payload = JSON.parse(invite.value) as {
              role?: string;
              invitedBy?: string;
            };
            const role = payload.role || 'employee';

            await db.transaction(async (tx) => {
              await tx
                .insert(companyMembers)
                .values({
                  companyId: invitedCompanyId,
                  userId: user.id,
                  role,
                  status: 'active',
                  invitedBy: payload.invitedBy ?? null,
                })
                .onConflictDoNothing();

              await tx
                .update(users)
                .set({ activeCompanyId: invitedCompanyId })
                .where(eq(users.id, user.id));

              await tx.delete(verifications).where(eq(verifications.id, invite.id));
            });

            await recordAuditLog({
              companyId: invitedCompanyId,
              userId: user.id,
              action: 'company.invite_accepted',
              resourceType: 'company_member',
              metadata: { role },
            });

            return NextResponse.json({ joinedCompanyId: invitedCompanyId });
          }
        }
      }
    }

    const finalName = companyName?.trim() || `${user.name.split(' ')[0] || 'My'}'s Company`;

    const company = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(companies)
        .values({
          name: finalName,
          slug: slugify(finalName),
          industry: industry?.trim() || null,
          currency: currency.toUpperCase(),
          timezone: 'UTC',
          ownerId: user.id,
        })
        .returning();

      await tx.insert(companyMembers).values({
        companyId: created.id,
        userId: user.id,
        role: 'owner',
        status: 'active',
      });

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      await tx.insert(subscriptions).values({
        companyId: created.id,
        plan: 'free',
        status: 'active',
        billingCycle: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
      });

      await tx
        .update(users)
        .set({ activeCompanyId: created.id })
        .where(eq(users.id, user.id));

      await tx.insert(notifications).values({
        companyId: created.id,
        userId: user.id,
        title: `Welcome to ${created.name}`,
        message: 'Upload a CSV or XLSX sales dataset to unlock analytics, forecasts, and AI recommendations.',
        type: 'info',
        link: '/import',
      });

      return created;
    });

    await recordAuditLog({
      companyId: company.id,
      userId: user.id,
      action: 'company.create',
      resourceType: 'company',
      resourceId: company.id,
    });

    return NextResponse.json({ company }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await getSessionUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
    }

    const body = await request.json();
    const parsed = SwitchCompanySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid company ID.' }, { status: 400 });
    }

    const [membership] = await db
      .select()
      .from(companyMembers)
      .where(
        and(
          eq(companyMembers.companyId, parsed.data.companyId),
          eq(companyMembers.userId, user.id),
          eq(companyMembers.status, 'active'),
        ),
      )
      .limit(1);

    if (!membership) {
      return NextResponse.json({ error: 'Not a member of the requested workspace.' }, { status: 403 });
    }

    await db
      .update(users)
      .set({ activeCompanyId: parsed.data.companyId })
      .where(eq(users.id, user.id));

    return NextResponse.json({ activeCompanyId: parsed.data.companyId });
  } catch (err) {
    return handleApiError(err);
  }
}
