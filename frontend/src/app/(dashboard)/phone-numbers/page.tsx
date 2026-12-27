'use client';

import React, { useEffect, useState } from 'react';
import { PhoneIncoming, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function PhoneNumbersPage() {
  const [overview, setOverview] = useState<any>(null);
  const [number, setNumber] = useState('');
  const [friendlyName, setFriendlyName] = useState('');

  const load = async () => {
    try {
      setOverview(await apiFetch('/telecom/overview'));
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const addNumber = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!number) return;
    await apiFetch('/telecom/phone-numbers', {
      method: 'POST',
      body: JSON.stringify({ number, friendlyName, isInternal: number.length <= 4 }),
    });
    setNumber('');
    setFriendlyName('');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <PhoneIncoming className="w-5 h-5 text-emerald-500" /> Phone Numbers &amp; Inbound Routes
        </h1>
        <p className="text-xs text-slate-400">
          Map internal IVR test numbers (e.g. 1000) or Mode 2 authorized telecom DID numbers to IVR flows and queues.
        </p>
      </div>

      <form onSubmit={addNumber} className="glass-card p-4 flex flex-wrap gap-3">
        <input
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          placeholder="DID / Internal Number (e.g. 1000 or +918045678900)"
          className="flex-1 min-w-[220px] text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2 font-mono"
        />
        <input
          value={friendlyName}
          onChange={(e) => setFriendlyName(e.target.value)}
          placeholder="Friendly Label (e.g. Customer Care IVR)"
          className="flex-1 min-w-[200px] text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium"
        >
          <Plus className="w-4 h-4" /> Add Number
        </button>
      </form>

      <div className="glass-card p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
              <th className="py-2">Number</th>
              <th>Label</th>
              <th>Type</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
            {(overview?.phoneNumbers || []).map((p: any) => (
              <tr key={p.id}>
                <td className="py-2.5 font-mono font-semibold text-emerald-400">{p.number}</td>
                <td>{p.friendlyName || '-'}</td>
                <td>{p.isInternal ? 'Mode 1 Internal' : 'Mode 2 PSTN DID'}</td>
                <td>{p.isActive ? 'Active' : 'Inactive'}</td>
              </tr>
            ))}
            {(!overview?.phoneNumbers || overview.phoneNumbers.length === 0) && (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-400">
                  Internal Test IVR 1000 is active by default in Mode 1. Add DID numbers here when connecting a SIP trunk.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
