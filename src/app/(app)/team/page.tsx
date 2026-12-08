'use client';

import React, { useEffect, useState } from 'react';
import { Copy, Loader2, Trash2, UserPlus, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface TeamMember {
  id: string;
  userId: string;
  role: 'owner' | 'admin' | 'manager' | 'employee';
  status: string;
  name: string;
  email: string;
  createdAt: string;
}

interface PendingInvite {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
}

export default function TeamManagementPage() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [pendingInvites, setPendingInvites] = useState<PendingInvite[]>([]);
  const [currentRole, setCurrentRole] = useState<string>('employee');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'manager' | 'employee'>('employee');
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canManage = currentRole === 'owner' || currentRole === 'admin';

  async function loadTeam() {
    setLoading(true);
    try {
      const res = await fetch('/api/team');
      if (res.ok) {
        const json = await res.json();
        setMembers(json.members || []);
        setPendingInvites(json.pendingInvites || []);
        setCurrentRole(json.currentRole || 'employee');
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTeam();
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInviteLink(null);
    setSubmitting(true);

    try {
      const res = await fetch('/api/team', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || 'Could not invite team member.');
        return;
      }
      if (json.mode === 'invite_link' && json.invitePath) {
        setInviteLink(`${window.location.origin}${json.invitePath}`);
      }
      setInviteEmail('');
      await loadTeam();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRoleChange(memberId: string, role: string) {
    setError(null);
    const res = await fetch('/api/team', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ memberId, role }),
    });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error || 'Failed to update role.');
      return;
    }
    loadTeam();
  }

  async function handleRemove(payload: { memberId?: string; inviteId?: string }) {
    setError(null);
    const res = await fetch('/api/team', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error || 'Failed to remove member.');
      return;
    }
    loadTeam();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Team Management</h1>
        <p className="text-sm text-slate-500">
          Manage company collaborators and server-enforced roles (Owner, Admin, Manager, Employee).
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
        </div>
      )}

      {inviteLink && (
        <div className="flex flex-col justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-blue-900">Invitation Link Created</p>
            <p className="truncate text-xs text-blue-700">{inviteLink}</p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => navigator.clipboard?.writeText(inviteLink)}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy Invite Link
          </Button>
        </div>
      )}

      {canManage && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-blue-600" />
              Add or Invite Team Member
            </CardTitle>
            <CardDescription>
              Existing SalesPredict AI users are added immediately; new users receive a registration invite link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleInvite} className="flex flex-col gap-3 sm:flex-row">
              <Input
                type="email"
                required
                placeholder="teammate@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                className="flex-1"
              />
              <select
                value={inviteRole}
                onChange={(e) =>
                  setInviteRole(e.target.value as 'admin' | 'manager' | 'employee')
                }
                className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="employee">Employee (Read & Reports)</option>
                <option value="manager">Manager (Import, Forecast, AI)</option>
                <option value="admin">Admin (Team & Data Delete)</option>
              </select>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                Invite Member
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-4 w-4 text-blue-600" />
            Workspace Members ({members.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-4 text-sm text-slate-500">Loading team...</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Email</th>
                    <th className="py-2 pr-3">Role</th>
                    <th className="py-2 pr-3">Status</th>
                    {canManage && <th className="py-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">{m.name}</td>
                      <td className="py-2.5 pr-3 text-slate-600">{m.email}</td>
                      <td className="py-2.5 pr-3">
                        {canManage && m.role !== 'owner' ? (
                          <select
                            value={m.role}
                            onChange={(e) => handleRoleChange(m.id, e.target.value)}
                            className="h-8 rounded border border-slate-200 bg-white px-2 text-xs capitalize"
                          >
                            <option value="admin">admin</option>
                            <option value="manager">manager</option>
                            <option value="employee">employee</option>
                          </select>
                        ) : (
                          <Badge variant={m.role === 'owner' ? 'default' : 'secondary'} className="capitalize">
                            {m.role}
                          </Badge>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        <Badge variant="success">{m.status}</Badge>
                      </td>
                      {canManage && (
                        <td className="py-2.5 text-right">
                          {m.role !== 'owner' && (
                            <button
                              onClick={() => handleRemove({ memberId: m.id })}
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                              title="Remove member"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {pendingInvites.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Pending Invitations</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingInvites.map((inv) => (
              <div
                key={inv.id}
                className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-sm"
              >
                <div>
                  <span className="font-medium text-slate-900">{inv.email}</span>
                  <span className="ml-2 text-xs capitalize text-slate-500">({inv.role})</span>
                </div>
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-rose-600"
                    onClick={() => handleRemove({ inviteId: inv.id })}
                  >
                    Revoke
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
