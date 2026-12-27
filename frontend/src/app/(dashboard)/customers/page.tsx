'use client';

import React, { useEffect, useState } from 'react';
import { Contact, UserPlus } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function CustomersPage() {
  const [customers, setCustomers] = useState<any[]>([]);
  const [form, setForm] = useState({ name: '', mobileNumber: '', email: '', customerCompany: '' });

  const load = async () => {
    try {
      setCustomers(await apiFetch('/customers'));
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.mobileNumber) return;
    await apiFetch('/customers', { method: 'POST', body: JSON.stringify(form) });
    setForm({ name: '', mobileNumber: '', email: '', customerCompany: '' });
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Contact className="w-5 h-5 text-emerald-500" /> Customer Management (Built-in CRM)
        </h1>
        <p className="text-xs text-slate-400">
          Automatically matches incoming callers during ringing to populate the Incoming Call Popup.
        </p>
      </div>

      <form onSubmit={create} className="glass-card p-4 grid grid-cols-1 md:grid-cols-5 gap-3">
        <input
          required
          placeholder="Customer Name"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          required
          placeholder="Mobile / Ext (e.g. 100)"
          value={form.mobileNumber}
          onChange={(e) => setForm({ ...form, mobileNumber: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2 font-mono"
        />
        <input
          placeholder="Email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          placeholder="Company"
          value={form.customerCompany}
          onChange={(e) => setForm({ ...form, customerCompany: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium py-2 px-3"
        >
          <UserPlus className="w-4 h-4" /> Add Customer
        </button>
      </form>

      <div className="glass-card p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
              <th className="py-2">Name</th>
              <th>Mobile / Ext</th>
              <th>Company</th>
              <th>Assigned Agent</th>
              <th>Total Calls</th>
              <th>Last Interaction</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
            {customers.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 font-medium">{c.name}</td>
                <td className="font-mono text-emerald-400">{c.mobileNumber}</td>
                <td>{c.customerCompany || '-'}</td>
                <td>{c.assignedAgent?.user?.fullName || 'Unassigned'}</td>
                <td>{c.totalCalls}</td>
                <td className="text-slate-400">
                  {c.lastInteractionAt ? new Date(c.lastInteractionAt).toLocaleString() : 'Never'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
