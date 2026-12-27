'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Radio, Disc, PhoneCall, RefreshCw } from 'lucide-react';
import { io } from 'socket.io-client';
import { apiFetch, getAccessToken } from '@/lib/api';

const STATUS_STYLE: Record<string, { dot: string; badge: string; label: string }> = {
  AVAILABLE: { dot: 'bg-emerald-500', badge: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', label: 'Available' },
  ON_CALL: { dot: 'bg-red-500', badge: 'bg-red-500/15 text-red-400 border-red-500/30', label: 'On Call' },
  RINGING: { dot: 'bg-yellow-400', badge: 'bg-yellow-500/15 text-yellow-400 border-yellow-500/30', label: 'Ringing' },
  ON_HOLD: { dot: 'bg-blue-400', badge: 'bg-blue-500/15 text-blue-400 border-blue-500/30', label: 'On Hold' },
  BREAK: { dot: 'bg-orange-500', badge: 'bg-orange-500/15 text-orange-400 border-orange-500/30', label: 'Break' },
  ACW: { dot: 'bg-purple-500', badge: 'bg-purple-500/15 text-purple-400 border-purple-500/30', label: 'After Call Work' },
  OFFLINE: { dot: 'bg-slate-500', badge: 'bg-slate-500/15 text-slate-400 border-slate-500/30', label: 'Offline' },
};

export default function LiveCallsPage() {
  const [liveCalls, setLiveCalls] = useState<any[]>([]);
  const [agents, setAgents] = useState<any[]>([]);

  const loadData = useCallback(async () => {
    try {
      const [callsRes, agentsRes] = await Promise.all([apiFetch('/calls/live'), apiFetch('/agents')]);
      setLiveCalls(callsRes);
      setAgents(agentsRes);
    } catch {
      // ignore if backend offline
    }
  }, []);

  useEffect(() => {
    loadData();
    const wsUrl = process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:4000';
    const token = getAccessToken();
    const socket = io(wsUrl, { auth: { token }, transports: ['websocket'] });

    const refresh = () => loadData();
    socket.on('call:started', refresh);
    socket.on('call:queued', refresh);
    socket.on('call:answered', refresh);
    socket.on('call:ended', refresh);
    socket.on('agent:status_changed', refresh);

    const interval = setInterval(loadData, 5000);
    return () => {
      socket.disconnect();
      clearInterval(interval);
    };
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Radio className="w-5 h-5 text-emerald-500" /> Supervisor Live Call Monitor
          </h1>
          <p className="text-xs text-slate-400">
            Synchronized in real time with Asterisk AMI events &amp; PJSIP device states
          </p>
        </div>
        <button
          onClick={loadData}
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-charcoal-700 hover:bg-slate-100 dark:hover:bg-charcoal-800"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refresh
        </button>
      </div>

      {/* Live Agent Grid */}
      <div className="glass-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-semibold">Live Agent Availability Grid</h2>
          <div className="flex flex-wrap gap-2 text-[11px]">
            {Object.entries(STATUS_STYLE).map(([k, v]) => (
              <span key={k} className="inline-flex items-center gap-1 text-slate-400">
                <span className={`w-2 h-2 rounded-full ${v.dot}`} />
                {v.label}
              </span>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
          {agents.map((ag) => {
            const st = STATUS_STYLE[ag.status] || STATUS_STYLE.OFFLINE;
            return (
              <div
                key={ag.id}
                className="p-3.5 rounded-xl border border-slate-200 dark:border-charcoal-700 bg-slate-50/70 dark:bg-charcoal-800/50 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-emerald-500">
                    Ext {ag.extension?.number || '---'}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-[10px] px-2 py-0.5 rounded-full border ${st.badge}`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                    {st.label}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-semibold truncate">{ag.user?.fullName}</p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {ag.department?.name || 'Unassigned'} • {ag.user?.employeeId}
                  </p>
                </div>
                <div className="text-[10px] text-slate-400 flex justify-between pt-1 border-t border-slate-200 dark:border-charcoal-700">
                  <span>SIP Device</span>
                  <span className={ag.sipRegistered ? 'text-emerald-400' : 'text-slate-500'}>
                    {ag.sipRegistered ? 'Registered' : 'Not Registered'}
                  </span>
                </div>
              </div>
            );
          })}
          {agents.length === 0 && (
            <p className="col-span-full text-center text-xs text-slate-400 py-6">
              No agents configured yet.
            </p>
          )}
        </div>
      </div>

      {/* Live Active & Waiting Calls Table */}
      <div className="glass-card p-4">
        <h2 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <PhoneCall className="w-4 h-4 text-emerald-500" /> Active &amp; Waiting Calls ({liveCalls.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
                <th className="py-2">Caller</th>
                <th>Called</th>
                <th>Agent / Ext</th>
                <th>Department / Queue</th>
                <th>State</th>
                <th>Wait (s)</th>
                <th>Recording</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
              {liveCalls.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 font-mono font-medium">{c.callerNumber}</td>
                  <td className="font-mono">{c.destinationNumber}</td>
                  <td>
                    {c.agent?.user?.fullName || 'Unassigned'}{' '}
                    {c.extensionNumber ? `(${c.extensionNumber})` : ''}
                  </td>
                  <td>{c.department?.name || c.queue?.name || '-'}</td>
                  <td>
                    <span className="px-2 py-0.5 rounded-full text-[10px] bg-emerald-500/15 text-emerald-400">
                      {c.status}
                    </span>
                  </td>
                  <td>{c.waitDuration}s</td>
                  <td>
                    {c.recordings?.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-red-400">
                        <Disc className="w-3 h-3 animate-pulse" /> REC
                      </span>
                    ) : (
                      <span className="text-slate-500">Off</span>
                    )}
                  </td>
                </tr>
              ))}
              {liveCalls.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No active or waiting calls right now. Dial 1000 from extension 100 to test live queue routing.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
