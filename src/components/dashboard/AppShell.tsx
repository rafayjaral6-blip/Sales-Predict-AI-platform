'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  BrainCircuit,
  Building2,
  CreditCard,
  Database,
  FileSpreadsheet,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Menu,
  PackageSearch,
  Settings,
  ShieldCheck,
  TrendingUp,
  UploadCloud,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { signOut } from '@/lib/auth/client';
import { cn } from '@/lib/utils';

interface CompanyOption {
  id: string;
  name: string;
  slug: string;
  role: string;
}

interface AppShellProps {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    emailVerified: boolean;
  };
  company: {
    id: string;
    name: string;
    currency: string;
  };
  memberRole: string;
  allCompanies: CompanyOption[];
  children: React.ReactNode;
}

const PRIMARY_NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/analytics', label: 'Sales Analytics', icon: BarChart3 },
  { href: '/forecasting', label: 'Sales Forecasting', icon: TrendingUp },
  { href: '/demand', label: 'Product Demand', icon: PackageSearch },
  { href: '/customers', label: 'Customer Segments', icon: UsersRound },
  { href: '/recommendations', label: 'AI Recommendations', icon: Lightbulb },
  { href: '/reports', label: 'Reports', icon: FileSpreadsheet },
];

const WORKSPACE_NAV = [
  { href: '/import', label: 'Import Sales Data', icon: UploadCloud },
  { href: '/data', label: 'Data Management', icon: Database },
  { href: '/team', label: 'Team Management', icon: Users },
  { href: '/billing', label: 'Subscription & Usage', icon: CreditCard },
  { href: '/settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  user,
  company,
  memberRole,
  allCompanies,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [switching, setSwitching] = useState(false);

  async function handleSignOut() {
    await signOut();
    router.push('/login');
    router.refresh();
  }

  async function handleSwitchCompany(companyId: string) {
    setSwitching(true);
    try {
      const res = await fetch('/api/companies/bootstrap', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId }),
      });
      if (res.ok) {
        router.refresh();
        window.location.reload();
      }
    } finally {
      setSwitching(false);
    }
  }

  const renderNavLinks = () => (
    <div className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
      <div>
        <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Intelligence
        </p>
        <nav className="mt-2 space-y-1">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div>
        <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Data & Workspace
        </p>
        <nav className="mt-2 space-y-1">
          {WORKSPACE_NAV.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                  active
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {user.role === 'super_admin' && (
        <div>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Platform
          </p>
          <nav className="mt-2 space-y-1">
            <Link
              href="/admin"
              onClick={() => setMobileOpen(false)}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                pathname === '/admin'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white',
              )}
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>Admin Dashboard</span>
            </Link>
          </nav>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop Dark Navy Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col bg-[#0b1220] text-slate-100 lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-slate-800 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white shadow-sm">
            <BrainCircuit className="h-5 w-5" />
          </div>
          <div>
            <Link href="/dashboard" className="text-sm font-bold tracking-tight text-white">
              SalesPredict AI
            </Link>
            <p className="text-[11px] text-slate-400">Enterprise BI & ML</p>
          </div>
        </div>

        {/* Workspace Switcher */}
        <div className="border-b border-slate-800/80 px-4 py-3">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Building2 className="h-3.5 w-3.5 text-blue-400" />
            <span className="truncate font-medium text-slate-200">{company.name}</span>
          </div>
          {allCompanies.length > 1 && (
            <select
              aria-label="Switch active workspace"
              value={company.id}
              disabled={switching}
              onChange={(e) => handleSwitchCompany(e.target.value)}
              className="mt-2 w-full rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              {allCompanies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.role})
                </option>
              ))}
            </select>
          )}
        </div>

        {renderNavLinks()}

        {/* User Footer */}
        <div className="border-t border-slate-800 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-white">{user.name}</p>
              <p className="truncate text-xs text-slate-400">
                {user.email} · <span className="capitalize text-blue-400">{memberRole}</span>
              </p>
            </div>
            <button
              onClick={handleSignOut}
              title="Sign out"
              className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 flex-col bg-[#0b1220] text-slate-100 shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                  <BrainCircuit className="h-4 w-4" />
                </div>
                <span className="text-sm font-bold text-white">SalesPredict AI</span>
              </div>
              <button
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {renderNavLinks()}
            <div className="border-t border-slate-800 p-4">
              <button
                onClick={handleSignOut}
                className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-slate-800"
              >
                <LogOut className="h-4 w-4" />
                Sign Out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden sm:block">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                Active Workspace
              </span>
              <p className="text-sm font-semibold text-slate-800">{company.name}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/import"
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              Import Data
            </Link>
            <Link
              href="/settings"
              className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium capitalize text-slate-700 hover:bg-slate-100"
            >
              {memberRole}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
