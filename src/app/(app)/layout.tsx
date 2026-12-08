import React from 'react';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { Database } from 'lucide-react';
import { isDatabaseConfigured } from '@/lib/db';
import { getAuthContext } from '@/lib/permissions';
import { AppShell } from '@/components/dashboard/AppShell';

export const dynamic = 'force-dynamic';

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isDatabaseConfigured()) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="max-w-lg rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Database className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            PostgreSQL Database Setup Required
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            SalesPredict AI requires a PostgreSQL database (Neon via Vercel Marketplace recommended)
            configured via the <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">DATABASE_URL</code>{' '}
            environment variable.
          </p>
          <ol className="mt-4 list-decimal space-y-2 pl-5 text-sm text-slate-600">
            <li>Provision Neon Postgres in your Vercel Dashboard → Storage / Marketplace.</li>
            <li>Run <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">npm run db:migrate</code> to apply the Drizzle schema.</li>
            <li>Restart the server and sign in to your workspace.</li>
          </ol>
          <div className="mt-6 flex gap-3">
            <Link
              href="/"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  let ctx = null;
  try {
    ctx = await getAuthContext();
  } catch {
    ctx = null;
  }

  if (!ctx) {
    redirect('/login');
  }

  return (
    <AppShell
      user={ctx.user}
      company={ctx.company}
      memberRole={ctx.memberRole}
      allCompanies={ctx.allCompanies}
    >
      {children}
    </AppShell>
  );
}
