'use client';

import React, { useEffect, useState } from 'react';
import { Disc, Download, Shield } from 'lucide-react';
import { apiFetch, getApiBase, getAccessToken } from '@/lib/api';

export default function RecordingsPage() {
  const [data, setData] = useState<{ recordings: any[]; totalBytes: number; count: number }>({
    recordings: [],
    totalBytes: 0,
    count: 0,
  });

  useEffect(() => {
    apiFetch('/recordings')
      .then(setData)
      .catch(() => {});
  }, []);

  const downloadAuthenticated = async (id: string, format: string) => {
    const token = getAccessToken();
    const res = await fetch(`${getApiBase()}/recordings/${id}/download`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `augnexis-recording-${id}.${format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Disc className="w-5 h-5 text-emerald-500" /> Call Recordings (MixMonitor)
          </h1>
          <p className="text-xs text-slate-400 flex items-center gap-1.5">
            <Shield className="w-3.5 h-3.5 text-emerald-500" />
            Protected behind authenticated endpoints with access audit logging. Zero public URLs.
          </p>
        </div>
        <div className="text-xs px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-charcoal-800">
          Storage: {(data.totalBytes / (1024 * 1024)).toFixed(2)} MB ({data.count} files)
        </div>
      </div>

      <div className="glass-card p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
              <th className="py-2">Recorded At</th>
              <th>Caller</th>
              <th>Agent</th>
              <th>Department</th>
              <th>Duration</th>
              <th>Retention Until</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
            {data.recordings.map((r) => (
              <tr key={r.id}>
                <td className="py-2.5 text-slate-400">{new Date(r.createdAt).toLocaleString()}</td>
                <td className="font-mono">{r.call?.callerNumber || '-'}</td>
                <td>{r.call?.agent?.user?.fullName || '-'}</td>
                <td>{r.call?.department?.name || '-'}</td>
                <td>{r.durationSec}s</td>
                <td className="text-slate-400">{new Date(r.retentionUntil).toLocaleDateString()}</td>
                <td>
                  <button
                    onClick={() => downloadAuthenticated(r.id, r.format)}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                  >
                    <Download className="w-3.5 h-3.5" /> Download
                  </button>
                </td>
              </tr>
            ))}
            {data.recordings.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  No call recordings yet. Asterisk MixMonitor automatically stores recordings here when calls are answered.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
