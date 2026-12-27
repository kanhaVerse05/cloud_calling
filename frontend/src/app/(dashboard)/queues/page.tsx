'use client';

import React, { useEffect, useState } from 'react';
import { Layers, Plus, PauseCircle, PlayCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';

const STRATEGIES = ['RINGALL', 'RRMEMORY', 'LEASTRECENT', 'FEWESTCALLS', 'RANDOM', 'LINEAR'];

export default function QueuesPage() {
  const [queues, setQueues] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [strategy, setStrategy] = useState('RINGALL');
  const [ringTimeout, setRingTimeout] = useState(25);
  const [maxWaitTime, setMaxWaitTime] = useState(300);

  const load = async () => {
    try {
      setQueues(await apiFetch('/queues'));
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const createQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await apiFetch('/queues', {
      method: 'POST',
      body: JSON.stringify({ name, strategy, ringTimeout, maxWaitTime, skipBusyAgents: true, announcePosition: true }),
    });
    setName('');
    load();
  };

  const togglePause = async (queueId: string, agentId: string, paused: boolean) => {
    await apiFetch(`/queues/${queueId}/members/${agentId}/pause`, {
      method: 'POST',
      body: JSON.stringify({ paused, reason: paused ? 'Supervisor Pause' : 'Resumed' }),
    });
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Layers className="w-5 h-5 text-emerald-500" /> Call Queues &amp; ACD
        </h1>
        <p className="text-xs text-slate-400">
          Asterisk-native Automatic Call Distribution. Default strategy: Ring All with skip-busy-agents enabled.
        </p>
      </div>

      <form onSubmit={createQueue} className="glass-card p-4 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="block text-[11px] text-slate-400 mb-1">Queue Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Priority Support"
            className="w-full text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">ACD Strategy</label>
          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value)}
            className="w-full text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
          >
            {STRATEGIES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Ring Timeout (s)</label>
          <input
            type="number"
            value={ringTimeout}
            onChange={(e) => setRingTimeout(Number(e.target.value))}
            className="w-full text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
        >
          <Plus className="w-4 h-4" /> Create Queue
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {queues.map((q) => (
          <div key={q.id} className="glass-card p-5 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-semibold text-base">{q.name}</h3>
                <p className="text-xs font-mono text-slate-400">{q.asteriskQueueName}</p>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-400 font-semibold">
                {q.strategy}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 text-xs bg-slate-50 dark:bg-charcoal-800/60 p-3 rounded-lg">
              <div>
                <span className="text-slate-400 block text-[10px]">Ring Timeout</span>
                {q.ringTimeout}s
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Max Wait</span>
                {q.maxWaitTime}s
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Wrap-up</span>
                {q.wrapUpTime}s
              </div>
              <div>
                <span className="text-slate-400 block text-[10px]">Skip Busy</span>
                {q.skipBusyAgents ? 'Yes' : 'No'}
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-slate-400 uppercase">Assigned Agents ({q.members?.length || 0})</p>
              {(q.members || []).map((m: any) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-slate-50 dark:bg-charcoal-800/40"
                >
                  <span>
                    {m.agent?.user?.fullName}{' '}
                    <span className="font-mono text-emerald-400">({m.agent?.extension?.number})</span>
                  </span>
                  <button
                    onClick={() => togglePause(q.id, m.agentId, !m.paused)}
                    className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded ${
                      m.paused ? 'bg-amber-500/20 text-amber-400' : 'bg-emerald-500/15 text-emerald-400'
                    }`}
                  >
                    {m.paused ? <PlayCircle className="w-3 h-3" /> : <PauseCircle className="w-3 h-3" />}
                    {m.paused ? 'Paused (Resume)' : 'Active (Pause)'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
