'use client';

import React, { useEffect, useState } from 'react';
import { Users, UserPlus, Wifi, WifiOff } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function AgentsPage() {
  const [agents, setAgents] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [form, setForm] = useState({
    employeeId: '',
    fullName: '',
    email: '',
    mobileNumber: '',
    departmentId: '',
    designation: 'Support Executive',
    extensionNumber: '',
    password: '',
    role: 'AGENT',
  });
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      const [a, d] = await Promise.all([apiFetch('/agents'), apiFetch('/departments')]);
      setAgents(a);
      setDepartments(d);
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const createAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/agents', { method: 'POST', body: JSON.stringify(form) });
      setMsg(`Provisioned ${form.fullName} with SIP extension ${form.extensionNumber}`);
      setForm({
        employeeId: '',
        fullName: '',
        email: '',
        mobileNumber: '',
        departmentId: '',
        designation: 'Support Executive',
        extensionNumber: '',
        password: '',
        role: 'AGENT',
      });
      load();
    } catch (err) {
      setMsg(`Error: ${(err as Error).message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Users className="w-5 h-5 text-emerald-500" /> Agent &amp; Employee Management
        </h1>
        <p className="text-xs text-slate-400">
          Automatically provisions unique encrypted Asterisk PJSIP WebRTC credentials for every agent.
        </p>
      </div>

      {msg && (
        <div className="text-xs px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
          {msg}
        </div>
      )}

      <form onSubmit={createAgent} className="glass-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <input
          required
          placeholder="Employee ID (e.g. EMP106)"
          value={form.employeeId}
          onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          required
          placeholder="Full Name"
          value={form.fullName}
          onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          required
          type="email"
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          required
          placeholder="Extension (e.g. 106)"
          value={form.extensionNumber}
          onChange={(e) => setForm({ ...form, extensionNumber: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2 font-mono"
        />
        <select
          value={form.departmentId}
          onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        >
          <option value="">Select Department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <input
          placeholder="Mobile Number"
          value={form.mobileNumber}
          onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          required
          type="password"
          placeholder="Login Password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium py-2 px-3"
        >
          <UserPlus className="w-4 h-4" /> Provision Agent
        </button>
      </form>

      <div className="glass-card p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
              <th className="py-2">Employee ID</th>
              <th>Name</th>
              <th>Department</th>
              <th>Extension</th>
              <th>SIP Registration</th>
              <th>Live State</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
            {agents.map((a) => (
              <tr key={a.id}>
                <td className="py-2.5 font-mono">{a.user?.employeeId}</td>
                <td className="font-medium">
                  {a.user?.fullName}
                  <div className="text-[11px] text-slate-400">{a.user?.email}</div>
                </td>
                <td>{a.department?.name || '-'}</td>
                <td className="font-mono font-bold text-emerald-400">{a.extension?.number || '-'}</td>
                <td>
                  {a.sipRegistered ? (
                    <span className="inline-flex items-center gap-1 text-emerald-400">
                      <Wifi className="w-3.5 h-3.5" /> Registered
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <WifiOff className="w-3.5 h-3.5" /> Unregistered
                    </span>
                  )}
                </td>
                <td>
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-charcoal-800">
                    {a.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
