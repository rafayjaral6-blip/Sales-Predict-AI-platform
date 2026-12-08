import { headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { auth } from '@/lib/auth';
import { db, isDatabaseConfigured } from '@/lib/db';
import { companies, companyMembers, subscriptions, users } from '@/lib/db/schema';

export type CompanyRole = 'owner' | 'admin' | 'manager' | 'employee';
export type PlatformRole = 'user' | 'super_admin';

export type Permission =
  | 'analytics:read'
  | 'sales:import'
  | 'sales:delete'
  | 'forecast:run'
  | 'demand:read'
  | 'customers:read'
  | 'recommendations:read'
  | 'recommendations:generate'
  | 'reports:read'
  | 'reports:create'
  | 'team:read'
  | 'team:manage'
  | 'company:settings'
  | 'billing:read'
  | 'billing:manage';

const ROLE_PERMISSIONS: Record<CompanyRole, Set<Permission>> = {
  owner: new Set<Permission>([
    'analytics:read',
    'sales:import',
    'sales:delete',
    'forecast:run',
    'demand:read',
    'customers:read',
    'recommendations:read',
    'recommendations:generate',
    'reports:read',
    'reports:create',
    'team:read',
    'team:manage',
    'company:settings',
    'billing:read',
    'billing:manage',
  ]),
  admin: new Set<Permission>([
    'analytics:read',
    'sales:import',
    'sales:delete',
    'forecast:run',
    'demand:read',
    'customers:read',
    'recommendations:read',
    'recommendations:generate',
    'reports:read',
    'reports:create',
    'team:read',
    'team:manage',
    'company:settings',
    'billing:read',
  ]),
  manager: new Set<Permission>([
    'analytics:read',
    'sales:import',
    'forecast:run',
    'demand:read',
    'customers:read',
    'recommendations:read',
    'recommendations:generate',
    'reports:read',
    'reports:create',
    'team:read',
    'billing:read',
  ]),
  employee: new Set<Permission>([
    'analytics:read',
    'demand:read',
    'customers:read',
    'recommendations:read',
    'reports:read',
    'reports:create',
    'team:read',
  ]),
};

export function hasPermission(role: CompanyRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export interface AuthContext {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    role: PlatformRole;
    activeCompanyId: string | null;
  };
  company: {
    id: string;
    name: string;
    slug: string;
    industry: string | null;
    currency: string;
    timezone: string;
    ownerId: string;
  };
  memberRole: CompanyRole;
  membershipId: string;
  allCompanies: Array<{
    id: string;
    name: string;
    slug: string;
    role: CompanyRole;
  }>;
}

function slugify(input: string): string {
  const base = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40);
  return `${base || 'workspace'}-${Math.random().toString(36).slice(2, 7)}`;
}

export async function getSessionUser() {
  if (!isDatabaseConfigured()) {
    return null;
  }
  const reqHeaders = await headers();
  const session = await auth.api.getSession({ headers: reqHeaders });
  if (!session?.user) {
    return null;
  }
  const [dbUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!dbUser) {
    return null;
  }

  return {
    id: dbUser.id,
    name: dbUser.name,
    email: dbUser.email,
    emailVerified: dbUser.emailVerified,
    role: (dbUser.role === 'super_admin' ? 'super_admin' : 'user') as PlatformRole,
    activeCompanyId: dbUser.activeCompanyId ?? null,
  };
}

export async function getAuthContext(): Promise<AuthContext | null> {
  const user = await getSessionUser();
  if (!user) return null;

  let memberships = await db
    .select({
      membershipId: companyMembers.id,
      role: companyMembers.role,
      status: companyMembers.status,
      company: companies,
    })
    .from(companyMembers)
    .innerJoin(companies, eq(companyMembers.companyId, companies.id))
    .where(and(eq(companyMembers.userId, user.id), eq(companyMembers.status, 'active')));

  // Auto-provision default workspace if user signed up without calling bootstrap yet
  if (memberships.length === 0) {
    const created = await db.transaction(async (tx) => {
      const companyName = `${user.name.split(' ')[0] || 'My'}'s Workspace`;
      const [company] = await tx
        .insert(companies)
        .values({
          name: companyName,
          slug: slugify(companyName),
          currency: 'USD',
          timezone: 'UTC',
          ownerId: user.id,
        })
        .returning();

      const [membership] = await tx
        .insert(companyMembers)
        .values({
          companyId: company.id,
          userId: user.id,
          role: 'owner',
          status: 'active',
        })
        .returning();

      const periodEnd = new Date();
      periodEnd.setMonth(periodEnd.getMonth() + 1);
      await tx.insert(subscriptions).values({
        companyId: company.id,
        plan: 'free',
        status: 'active',
        billingCycle: 'monthly',
        currentPeriodStart: new Date(),
        currentPeriodEnd: periodEnd,
      });

      await tx.update(users).set({ activeCompanyId: company.id }).where(eq(users.id, user.id));

      return { company, membership };
    });

    memberships = [
      {
        membershipId: created.membership.id,
        role: created.membership.role,
        status: created.membership.status,
        company: created.company,
      },
    ];
    user.activeCompanyId = created.company.id;
  }

  const active =
    memberships.find((m) => m.company.id === user.activeCompanyId) ?? memberships[0];

  if (!user.activeCompanyId || user.activeCompanyId !== active.company.id) {
    await db.update(users).set({ activeCompanyId: active.company.id }).where(eq(users.id, user.id));
  }

  return {
    user,
    company: {
      id: active.company.id,
      name: active.company.name,
      slug: active.company.slug,
      industry: active.company.industry,
      currency: active.company.currency,
      timezone: active.company.timezone,
      ownerId: active.company.ownerId,
    },
    memberRole: active.role as CompanyRole,
    membershipId: active.membershipId,
    allCompanies: memberships.map((m) => ({
      id: m.company.id,
      name: m.company.name,
      slug: m.company.slug,
      role: m.role as CompanyRole,
    })),
  };
}

export class AuthorizationError extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}

export async function requirePermission(permission: Permission): Promise<AuthContext> {
  if (!isDatabaseConfigured()) {
    throw new AuthorizationError(
      'Database is not configured. Please set DATABASE_URL to connect PostgreSQL.',
      503,
    );
  }
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new AuthorizationError('Authentication required.', 401);
  }
  if (!hasPermission(ctx.memberRole, permission)) {
    throw new AuthorizationError(
      `Forbidden: role "${ctx.memberRole}" lacks "${permission}" permission.`,
      403,
    );
  }
  return ctx;
}

export async function requirePlatformAdmin(): Promise<AuthContext> {
  if (!isDatabaseConfigured()) {
    throw new AuthorizationError('Database is not configured.', 503);
  }
  const ctx = await getAuthContext();
  if (!ctx) {
    throw new AuthorizationError('Authentication required.', 401);
  }
  const adminEmails = (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const isSuperAdmin =
    ctx.user.role === 'super_admin' || adminEmails.includes(ctx.user.email.toLowerCase());

  if (!isSuperAdmin) {
    throw new AuthorizationError('Platform administrator access required.', 403);
  }
  return ctx;
}

export function handleApiError(err: unknown) {
  if (err instanceof AuthorizationError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  console.error('[SalesPredict API Error]', err);
  const message =
    process.env.NODE_ENV === 'production'
      ? 'An unexpected server error occurred.'
      : err instanceof Error
        ? err.message
        : 'Unknown server error';
  return NextResponse.json({ error: message }, { status: 500 });
}
