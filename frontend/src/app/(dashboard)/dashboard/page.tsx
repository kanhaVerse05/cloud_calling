'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  PhoneIncoming,
  PhoneOutgoing,
  PhoneCall,
  PhoneMissed,
  PhoneOff,
  Users,
  Clock,
  Activity,
  Server,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { apiFetch } from '@/lib/api';

const PIE_COLORS = ['#10b981', '#ef4444', '#f59e0b', '#3b82f6'];

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState<'today' | '7d' | '30d'>('today');

  const fetchStats = useCallback(async () => {
    setLoading(true);
    try {
      const now = new Date();
      let from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      if (range === '7d') from = new Date(Date.now() - 7 * 86400 * 1000);
      if (range === '30d') from = new Date(Date.now() - 30 * 86400 * 1000);
      const res = await apiFetch(
        `/analytics/dashboard?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(now.toISOString())}`,
      );
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    fetchStats();
    const timer = setInterval(fetchStats, 15000);
    return () => clearInterval(timer);
  }, [fetchStats]);

  const k = data?.kpis || {
    totalIncoming: 0,
    totalOutgoing: 0,
    answeredCalls: 0,
    missedCalls: 0,
    abandonedCalls: 0,
    activeCalls: 0,
    waitingCalls: 0,
    availableAgents: 0,
    busyAgents: 0,
    offlineAgents: 0,
    avgWaitTime: 0,
    avgTalkTime: 0,
    answerRate: 0,
    peakConcurrentCalls: 0,
  };

  const kpiCards = [
    { label: 'Incoming Calls', value: k.totalIncoming, icon: PhoneIncoming, accent: 'text-emerald-500' },
    { label: 'Outgoing Calls', value: k.totalOutgoing, icon: PhoneOutgoing, accent: 'text-sky-400' },
    { label: 'Answered Calls', value: k.answeredCalls, icon: PhoneCall, accent: 'text-emerald-400' },
    { label: 'Missed Calls', value: k.missedCalls, icon: PhoneMissed, accent: 'text-red-400' },
    { label: 'Abandoned Calls', value: k.abandonedCalls, icon: PhoneOff, accent: 'text-amber-400' },
    { label: 'Active Calls', value: k.activeCalls, icon: Activity, accent: 'text-emerald-500' },
    { label: 'Waiting Calls', value: k.waitingCalls, icon: Clock, accent: 'text-blue-400' },
    { label: 'Available Agents', value: k.availableAgents, icon: Users, accent: 'text-emerald-500' },
    { label: 'Busy Agents', value: k.busyAgents, icon: Users, accent: 'text-red-400' },
    { label: 'Offline Agents', value: k.offlineAgents, icon: Users, accent: 'text-slate-400' },
    { label: 'Avg Wait Time', value: `${k.avgWaitTime}s`, icon: Clock, accent: 'text-indigo-400' },
    { label: 'Avg Talk Time', value: `${k.avgTalkTime}s`, icon: Clock, accent: 'text-teal-400' },
    { label: 'Answer Rate', value: `${k.answerRate}%`, icon: Activity, accent: 'text-emerald-500' },
    { label: 'Peak Concurrent', value: k.peakConcurrentCalls, icon: Server, accent: 'text-purple-400' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Operations Dashboard</h1>
          <p className="text-xs text-slate-400">
            Real-time telephony metrics calculated strictly from Asterisk call events
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border ${
              data?.serverConnectivity?.asteriskAmi
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            Asterisk AMI: {data?.serverConnectivity?.asteriskAmi ? 'Connected' : 'Standby / Offline'}
          </span>
          <div className="flex rounded-lg border border-slate-200 dark:border-charcoal-700 overflow-hidden text-xs">
            {(['today', '7d', '30d'] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-3 py-1.5 ${
                  range === r
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white dark:bg-charcoal-900 hover:bg-slate-100 dark:hover:bg-charcoal-800'
                }`}
              >
                {r === 'today' ? 'Today' : r === '7d' ? '7 Days' : '30 Days'}
              </button>
            ))}
          </div>
          <button
            onClick={fetchStats}
            className="p-2 rounded-lg border border-slate-200 dark:border-charcoal-700 hover:bg-slate-100 dark:hover:bg-charcoal-800"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* 14 Real-time KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        {kpiCards.map((c) => {
          const Icon = c.icon;
          return (
            <div key={c.label} className="glass-card p-3.5">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] text-slate-400 truncate">{c.label}</span>
                <Icon className={`w-3.5 h-3.5 ${c.accent} shrink-0`} />
              </div>
              <p className="text-xl font-bold tracking-tight">{c.value}</p>
            </div>
          );
        })}
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="glass-card p-4 lg:col-span-2">
          <h2 className="text-sm font-semibold mb-3">Hourly Call Volume</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.hourlyVolume || []}>
                <XAxis dataKey="hour" tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111820',
                    border: '1px solid #24303f',
                    borderRadius: '8px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="answered" name="Answered" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="missed" name="Missed/Abandoned" fill="#ef4444" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-4">
          <h2 className="text-sm font-semibold mb-3">Call Distribution</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data?.callDistribution || []}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                >
                  {(data?.callDistribution || []).map((_: any, idx: number) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Department Performance & Agent Leaderboard */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="glass-card p-4">
          <h2 className="text-sm font-semibold mb-3">Department Performance</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
                  <th className="py-2">Department</th>
                  <th>Total</th>
                  <th>Answered</th>
                  <th>Missed</th>
                  <th>Answer %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
                {(data?.departmentPerformance || []).map((d: any) => (
                  <tr key={d.departmentId}>
                    <td className="py-2.5 font-medium">{d.name}</td>
                    <td>{d.totalCalls}</td>
                    <td className="text-emerald-500">{d.answeredCalls}</td>
                    <td className="text-red-400">{d.missedCalls}</td>
                    <td>{d.answerRate}%</td>
                  </tr>
                ))}
                {(!data?.departmentPerformance || data.departmentPerformance.length === 0) && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No department call activity in selected range
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="glass-card p-4">
          <h2 className="text-sm font-semibold mb-3">Agent Leaderboard</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
                  <th className="py-2">Agent</th>
                  <th>Ext</th>
                  <th>Status</th>
                  <th>Handled</th>
                  <th>Avg Handle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
                {(data?.agentLeaderboard || []).map((a: any) => (
                  <tr key={a.agentId}>
                    <td className="py-2.5 font-medium">{a.name}</td>
                    <td className="font-mono">{a.extension}</td>
                    <td>
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-slate-100 dark:bg-charcoal-800">
                        {a.status}
                      </span>
                    </td>
                    <td>{a.handledCalls}</td>
                    <td>{a.avgHandleTimeSec}s</td>
                  </tr>
                ))}
                {(!data?.agentLeaderboard || data.agentLeaderboard.length === 0) && (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">
                      No agents registered yet
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Missed Calls */}
      <div className="glass-card p-4">
        <h2 className="text-sm font-semibold mb-3">Recent Missed &amp; Abandoned Calls</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
                <th className="py-2">Caller</th>
                <th>Destination</th>
                <th>Status</th>
                <th>Wait Duration</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
              {(data?.recentMissedCalls || []).map((c: any) => (
                <tr key={c.id}>
                  <td className="py-2 font-mono">{c.callerNumber}</td>
                  <td className="font-mono">{c.destinationNumber}</td>
                  <td className="text-red-400">{c.status}</td>
                  <td>{c.waitDuration}s</td>
                  <td className="text-slate-400">{new Date(c.startTime).toLocaleString()}</td>
                </tr>
              ))}
              {(!data?.recentMissedCalls || data.recentMissedCalls.length === 0) && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No missed or abandoned calls recorded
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
