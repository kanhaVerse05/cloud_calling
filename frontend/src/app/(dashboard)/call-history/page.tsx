'use client';

import React, { useEffect, useState } from 'react';
import { History, Search } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function CallHistoryPage() {
  const [calls, setCalls] = useState<any[]>([]);
  const [search, setSearch] = useState('');

  const load = async (q = '') => {
    try {
      const res = await apiFetch(`/calls/history${q ? `?search=${encodeURIComponent(q)}` : ''}`);
      setCalls(res);
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <History className="w-5 h-5 text-emerald-500" /> Call History (Correlated CDR/CEL)
          </h1>
          <p className="text-xs text-slate-400">
            Multi-leg Asterisk channels are correlated by Linkedid into accurate single customer call records.
          </p>
        </div>
        <div className="flex gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && load(search)}
              placeholder="Search caller / ext..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800"
            />
          </div>
          <button onClick={() => load(search)} className="px-3 py-1.5 text-xs rounded-lg bg-emerald-600 text-white">
            Filter
          </button>
        </div>
      </div>

      <div className="glass-card p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
              <th className="py-2">Start Time</th>
              <th>Direction</th>
              <th>Caller</th>
              <th>Destination</th>
              <th>Agent / Ext</th>
              <th>Status</th>
              <th>Wait / Talk</th>
              <th>IVR</th>
              <th>Disposition</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
            {calls.map((c) => (
              <tr key={c.id}>
                <td className="py-2.5 text-slate-400">{new Date(c.startTime).toLocaleString()}</td>
                <td>{c.direction}</td>
                <td className="font-mono font-medium">{c.callerNumber}</td>
                <td className="font-mono">{c.destinationNumber}</td>
                <td>{c.agent?.user?.fullName || c.extensionNumber || '-'}</td>
                <td>
                  <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-charcoal-800">
                    {c.status}
                  </span>
                </td>
                <td className="font-mono">
                  {c.waitDuration}s / {c.talkDuration}s
                </td>
                <td>{c.ivrSelection || '-'}</td>
                <td>{c.disposition?.name || '-'}</td>
              </tr>
            ))}
            {calls.length === 0 && (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  No call history recorded yet. Place a call via the WebRTC Softphone to see correlated CDRs here.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
