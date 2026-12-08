import { NextResponse } from 'next/server';
import { and, eq, like } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/lib/db';
import { companyMembers, notifications, users, verifications } from '@/lib/db/schema';
import { CompanyRole, handleApiError, requirePermission } from '@/lib/permissions';
import { getCompanyPlanAndUsage, recordAuditLog } from '@/lib/audit';

export async function GET() {
  try {
    const ctx = await requirePermission('team:read');

    const [members, pendingInvites] = await Promise.all([
      db
        .select({
          id: companyMembers.id,
          userId: companyMembers.userId,
          role: companyMembers.role,
          status: companyMembers.status,
          createdAt: companyMembers.createdAt,
          name: users.name,
          email: users.email,
        })
        .from(companyMembers)
        .innerJoin(users, eq(companyMembers.userId, users.id))
        .where(eq(companyMembers.companyId, ctx.company.id)),
      db
        .select()
        .from(verifications)
        .where(like(verifications.identifier, `invite:${ctx.company.id}:%`)),
    ]);

    return NextResponse.json({
      currentRole: ctx.memberRole,
      members,
      pendingInvites: pendingInvites
        .filter((inv) => inv.expiresAt > new Date())
        .map((inv) => {
          const email = inv.identifier.replace(`invite:${ctx.company.id}:`, '');
          let role = 'employee';
          try {
            role = (JSON.parse(inv.value) as { role?: string }).role || 'employee';
          } catch {
            role = 'employee';
          }
          return {
            id: inv.id,
            email,
            role,
            expiresAt: inv.expiresAt,
          };
        }),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const InviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(['admin', 'manager', 'employee']).default('employee'),
});

export async function POST(request: Request) {
  try {
    const ctx = await requirePermission('team:manage');
    const body = await request.json();
    const parsed = InviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid team invitation payload.' },
        { status: 400 },
      );
    }

    const emailLower = parsed.data.email.trim().toLowerCase();

    const [currentMembers, planUsage] = await Promise.all([
      db
        .select()
        .from(companyMembers)
        .where(eq(companyMembers.companyId, ctx.company.id)),
      getCompanyPlanAndUsage(ctx.company.id),
    ]);

    if (currentMembers.length >= planUsage.limits.maxTeamMembers) {
      return NextResponse.json(
        {
          error: `Team member limit reached for the ${planUsage.limits.name} plan (${currentMembers.length}/${planUsage.limits.maxTeamMembers}).`,
        },
        { status: 403 },
      );
    }

    const [existingUser] = await db
      .select()
      .from(users)
      .where(eq(users.email, emailLower))
      .limit(1);

    if (existingUser) {
      const existingMember = currentMembers.find((m) => m.userId === existingUser.id);
      if (existingMember) {
        return NextResponse.json(
          { error: 'This user is already a member of your workspace.' },
          { status: 409 },
        );
      }

      const [added] = await db
        .insert(companyMembers)
        .values({
          companyId: ctx.company.id,
          userId: existingUser.id,
          role: parsed.data.role,
          status: 'active',
          invitedBy: ctx.user.id,
        })
        .returning();

      await db.insert(notifications).values({
        companyId: ctx.company.id,
        userId: existingUser.id,
        title: `Added to ${ctx.company.name}`,
        message: `You were added as ${parsed.data.role} to ${ctx.company.name}.`,
        type: 'info',
        link: '/dashboard',
      });

      await recordAuditLog({
        companyId: ctx.company.id,
        userId: ctx.user.id,
        action: 'team.member_added',
        resourceType: 'company_member',
        resourceId: added.id,
        metadata: { email: emailLower, role: parsed.data.role },
      });

      return NextResponse.json({ mode: 'added_directly', member: added }, { status: 201 });
    }

    // Store pending invite token for unregistered user
    const expiresAt = new Date(Date.now() + 7 * 86400 * 1000);
    const [invite] = await db
      .insert(verifications)
      .values({
        identifier: `invite:${ctx.company.id}:${emailLower}`,
        value: JSON.stringify({ role: parsed.data.role, invitedBy: ctx.user.id }),
        expiresAt,
      })
      .returning();

    await recordAuditLog({
      companyId: ctx.company.id,
      userId: ctx.user.id,
      action: 'team.invite_created',
      resourceType: 'verification',
      resourceId: invite.id,
      metadata: { email: emailLower, role: parsed.data.role },
    });

    return NextResponse.json(
      {
        mode: 'invite_link',
        inviteId: invite.id,
        invitePath: `/register?invite=${invite.id}&email=${encodeURIComponent(emailLower)}`,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleApiError(err);
  }
}

const UpdateRoleSchema = z.object({
  memberId: z.string().uuid(),
  role: z.enum(['admin', 'manager', 'employee']),
});

export async function PATCH(request: Request) {
  try {
    const ctx = await requirePermission('team:manage');
    const body = await request.json();
    const parsed = UpdateRoleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid role update payload.' }, { status: 400 });
    }

    const [target] = await db
      .select()
      .from(companyMembers)
      .where(
        and(
          eq(companyMembers.id, parsed.data.memberId),
          eq(companyMembers.companyId, ctx.company.id),
        ),
      )
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: 'Team member not found.' }, { status: 404 });
    }
    if (target.role === 'owner') {
      return NextResponse.json({ error: 'Cannot reassign the workspace Owner role.' }, { status: 400 });
    }
    if (ctx.memberRole === 'admin' && (target.role as CompanyRole) === 'admin' && target.userId !== ctx.user.id) {
      return NextResponse.json({ error: 'Only Owners can modify another Admin.' }, { status: 403 });
    }

    const [updated] = await db
      .update(companyMembers)
      .set({ role: parsed.data.role })
      .where(eq(companyMembers.id, target.id))
      .returning();

    await recordAuditLog({
      companyId: ctx.company.id,
      userId: ctx.user.id,
      action: 'team.role_updated',
      resourceType: 'company_member',
      resourceId: target.id,
      metadata: { previousRole: target.role, newRole: parsed.data.role },
    });

    return NextResponse.json({ member: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

const DeleteMemberSchema = z.object({
  memberId: z.string().uuid().optional(),
  inviteId: z.string().uuid().optional(),
});

export async function DELETE(request: Request) {
  try {
    const ctx = await requirePermission('team:manage');
    const body = await request.json();
    const parsed = DeleteMemberSchema.safeParse(body);
    if (!parsed.success || (!parsed.data.memberId && !parsed.data.inviteId)) {
      return NextResponse.json({ error: 'Provide memberId or inviteId.' }, { status: 400 });
    }

    if (parsed.data.inviteId) {
      await db
        .delete(verifications)
        .where(
          and(
            eq(verifications.id, parsed.data.inviteId),
            like(verifications.identifier, `invite:${ctx.company.id}:%`),
          ),
        );
      return NextResponse.json({ removed: true });
    }

    const [target] = await db
      .select()
      .from(companyMembers)
      .where(
        and(
          eq(companyMembers.id, parsed.data.memberId!),
          eq(companyMembers.companyId, ctx.company.id),
        ),
      )
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: 'Member not found.' }, { status: 404 });
    }
    if (target.role === 'owner') {
      return NextResponse.json({ error: 'Workspace Owner cannot be removed.' }, { status: 400 });
    }

    await db.delete(companyMembers).where(eq(companyMembers.id, target.id));

    await recordAuditLog({
      companyId: ctx.company.id,
      userId: ctx.user.id,
      action: 'team.member_removed',
      resourceType: 'company_member',
      resourceId: target.id,
    });

    return NextResponse.json({ removed: true });
  } catch (err) {
    return handleApiError(err);
  }
}
