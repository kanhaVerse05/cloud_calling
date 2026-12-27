'use client';

import React, { useState } from 'react';
import { BarChart3, Download, FileSpreadsheet } from 'lucide-react';
import { getApiBase, getAccessToken } from '@/lib/api';

export default function ReportsPage() {
  const [from, setFrom] = useState(new Date(Date.now() - 30 * 86400 * 1000).toISOString().slice(0, 10));
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));

  const downloadExport = async (format: 'csv' | 'xlsx') => {
    const token = getAccessToken();
    const res = await fetch(
      `${getApiBase()}/analytics/export?format=${format}&from=${from}&to=${to}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `augnexis-report-${from}-to-${to}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-emerald-500" /> Call Reports &amp; Exports
        </h1>
        <p className="text-xs text-slate-400">
          Export daily, monthly, agent performance, department, queue, and missed/abandoned call reports.
        </p>
      </div>

      <div className="glass-card p-6 space-y-4">
        <div className="flex flex-wrap gap-4 items-end">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">From Date</label>
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">To Date</label>
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
            />
          </div>
          <button
            onClick={() => downloadExport('csv')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            onClick={() => downloadExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium"
          >
            <FileSpreadsheet className="w-4 h-4" /> Export Excel (.xlsx)
          </button>
        </div>
      </div>
    </div>
  );
}
