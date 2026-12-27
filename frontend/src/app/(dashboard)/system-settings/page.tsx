'use client';

import React, { useEffect, useState } from 'react';
import { Settings, Shield, Laptop, Trash2 } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function SystemSettingsPage() {
  const [sessions, setSessions] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const load = async () => {
    try {
      const [s, a] = await Promise.all([apiFetch('/auth/sessions'), apiFetch('/system/audit-logs')]);
      setSessions(s);
      setAuditLogs(a);
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const revoke = async (id: string) => {
    await apiFetch(`/auth/sessions/${id}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Settings className="w-5 h-5 text-emerald-500" /> System &amp; Security Settings
        </h1>
        <p className="text-xs text-slate-400">Active sessions, device management, login history, and immutable security audit logs.</p>
      </div>

      <div className="glass-card p-4 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Laptop className="w-4 h-4 text-emerald-500" /> Active Devices &amp; Login Sessions
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
                <th className="py-2">Device</th>
                <th>IP Address</th>
                <th>Created</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td className="py-2">{s.deviceName || 'Browser'}</td>
                  <td className="font-mono">{s.ipAddress || '-'}</td>
                  <td className="text-slate-400">{new Date(s.createdAt).toLocaleString()}</td>
                  <td>{s.isRevoked ? 'Revoked' : 'Active'}</td>
                  <td>
                    {!s.isRevoked && (
                      <button onClick={() => revoke(s.id)} className="text-red-400 hover:underline inline-flex items-center gap-1">
                        <Trash2 className="w-3 h-3" /> Revoke
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="glass-card p-4 space-y-3">
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Shield className="w-4 h-4 text-emerald-500" /> Security &amp; Compliance Audit Logs
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
                <th className="py-2">Timestamp</th>
                <th>Action</th>
                <th>Resource</th>
                <th>Actor</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2 text-slate-400">{new Date(l.createdAt).toLocaleString()}</td>
                  <td className="font-mono text-emerald-400">{l.action}</td>
                  <td>{l.resource}</td>
                  <td>{l.user?.fullName || 'System'}</td>
                  <td className="font-mono">{l.ipAddress || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
