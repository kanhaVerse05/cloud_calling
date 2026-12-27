'use client';

import React, { useEffect, useState } from 'react';
import { Server, ShieldAlert, Plus, Activity } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function TelecomSettingsPage() {
  const [overview, setOverview] = useState<any>(null);
  const [form, setForm] = useState({
    providerName: '',
    trunkName: '',
    sipServer: '',
    port: 5060,
    username: '',
    password: '',
    channelLimit: 10,
  });
  const [msg, setMsg] = useState('');

  const load = async () => {
    try {
      setOverview(await apiFetch('/telecom/overview'));
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const addTrunk = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg('');
    try {
      await apiFetch('/telecom/trunks', { method: 'POST', body: JSON.stringify(form) });
      setMsg('Authorized SIP trunk saved (credentials encrypted with AES-256-GCM).');
      setForm({ providerName: '', trunkName: '', sipServer: '', port: 5060, username: '', password: '', channelLimit: 10 });
      load();
    } catch (err) {
      setMsg(`Error: ${(err as Error).message}`);
    }
  };

  const testTrunk = async (id: string) => {
    const res = await apiFetch(`/telecom/trunks/${id}/test`, { method: 'POST' });
    setMsg(`Health test for ${res.sipServer}:${res.port} -> ${res.healthStatus}`);
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Server className="w-5 h-5 text-emerald-500" /> Telecom Connection Management
        </h1>
        <p className="text-xs text-slate-400">
          Mode 1 (Internal Testing) vs Mode 2 (Authorized SIP Trunk Production Telephony). External calling stays disabled until an authorized telecom provider is configured.
        </p>
      </div>

      {msg && <div className="text-xs text-emerald-400 bg-emerald-500/10 p-3 rounded-lg">{msg}</div>}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div
          className={`glass-card p-5 border-2 ${
            overview?.telephonyMode !== 'PRODUCTION' ? 'border-emerald-500' : 'border-transparent'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-500">Active Default</span>
          <h3 className="text-base font-bold mt-1">MODE 1 — Internal Testing</h3>
          <ul className="text-xs text-slate-400 mt-2 space-y-1 list-disc pl-4">
            <li>No external telecom provider required</li>
            <li>Test Customer Ext 100 • Agent Exts 101–105 • Test IVR 1000</li>
            <li>Full WebRTC audio, Ring All queues &amp; MixMonitor recording</li>
            <li>External PSTN outbound dialing strictly blocked</li>
          </ul>
        </div>

        <div
          className={`glass-card p-5 border-2 ${
            overview?.telephonyMode === 'PRODUCTION' ? 'border-emerald-500' : 'border-transparent'
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Authorized PSTN</span>
          <h3 className="text-base font-bold mt-1">MODE 2 — Production Telephony</h3>
          <ul className="text-xs text-slate-400 mt-2 space-y-1 list-disc pl-4">
            <li>Authorized SIP trunk (Airtel, Jio, Tata, BSNL, or licensed carrier)</li>
            <li>Public DID mapped to IVR &amp; approved outgoing Caller ID</li>
            <li>Mobile forwarding to carrier-issued DID where supported</li>
            <li>International &amp; premium-rate prefixes blocked by default</li>
          </ul>
        </div>
      </div>

      <div className="glass-card p-4 flex items-center gap-3 text-xs text-amber-400 bg-amber-500/5 border-amber-500/20">
        <ShieldAlert className="w-4 h-4 shrink-0" />
        <span>
          Security Policy: Anonymous SIP is disabled. AMI (5038) &amp; ARI (8088) are isolated to the private Docker network.
        </span>
      </div>

      <form onSubmit={addTrunk} className="glass-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <input
          required
          placeholder="Provider Name (e.g. Tata SIP)"
          value={form.providerName}
          onChange={(e) => setForm({ ...form, providerName: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          required
          placeholder="Trunk ID (e.g. tata-primary)"
          value={form.trunkName}
          onChange={(e) => setForm({ ...form, trunkName: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2 font-mono"
        />
        <input
          required
          placeholder="SIP Server Host / IP"
          value={form.sipServer}
          onChange={(e) => setForm({ ...form, sipServer: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2 font-mono"
        />
        <input
          type="number"
          placeholder="Port (5060)"
          value={form.port}
          onChange={(e) => setForm({ ...form, port: Number(e.target.value) })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2 font-mono"
        />
        <input
          placeholder="SIP Username"
          value={form.username}
          onChange={(e) => setForm({ ...form, username: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          type="password"
          placeholder="SIP Password (Encrypted at Rest)"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          type="number"
          placeholder="Channel Limit"
          value={form.channelLimit}
          onChange={(e) => setForm({ ...form, channelLimit: Number(e.target.value) })}
          className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium py-2"
        >
          <Plus className="w-4 h-4" /> Add SIP Trunk
        </button>
      </form>

      <div className="glass-card p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
              <th className="py-2">Provider</th>
              <th>SIP Server</th>
              <th>Channels</th>
              <th>Health</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
            {(overview?.trunks || []).map((t: any) => (
              <tr key={t.id}>
                <td className="py-2.5 font-medium">{t.providerName}</td>
                <td className="font-mono">
                  {t.sipServer}:{t.port}
                </td>
                <td>{t.channelLimit}</td>
                <td>{t.healthStatus}</td>
                <td>
                  <button
                    onClick={() => testTrunk(t.id)}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                  >
                    <Activity className="w-3.5 h-3.5" /> Test Connection
                  </button>
                </td>
              </tr>
            ))}
            {(!overview?.trunks || overview.trunks.length === 0) && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">
                  No external SIP trunks configured. Operating safely in Mode 1 (Internal Testing).
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
