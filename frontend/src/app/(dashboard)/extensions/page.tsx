'use client';

import React, { useEffect, useState } from 'react';
import { Hash, RefreshCw } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function ExtensionsPage() {
  const [extensions, setExtensions] = useState<any[]>([]);
  const [syncMsg, setSyncMsg] = useState('');

  const load = async () => {
    try {
      setExtensions(await apiFetch('/agents/extensions'));
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const syncAsterisk = async () => {
    const res = await apiFetch('/telephony/sync', { method: 'POST' });
    setSyncMsg(`Synced ${res.pjsip?.count ?? 0} PJSIP endpoints to Asterisk.`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Hash className="w-5 h-5 text-emerald-500" /> SIP Extensions &amp; PJSIP Endpoints
          </h1>
          <p className="text-xs text-slate-400">
            WebRTC WSS + DTLS-SRTP provisioned endpoints managed by Asterisk PJSIP.
          </p>
        </div>
        <button
          onClick={syncAsterisk}
          className="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-emerald-600 text-white"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Sync PJSIP Config
        </button>
      </div>

      {syncMsg && <div className="text-xs text-emerald-400 bg-emerald-500/10 p-2.5 rounded-lg">{syncMsg}</div>}

      <div className="glass-card p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-left text-slate-400 border-b border-slate-200 dark:border-charcoal-800">
              <th className="py-2">Extension</th>
              <th>Display Name</th>
              <th>Type</th>
              <th>Transport</th>
              <th>Codecs</th>
              <th>Contact Status</th>
              <th>Registered IP</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-charcoal-800">
            {extensions.map((ext) => (
              <tr key={ext.id}>
                <td className="py-2.5 font-mono font-bold text-emerald-400">{ext.number}</td>
                <td className="font-medium">{ext.displayName}</td>
                <td>{ext.type}</td>
                <td className="font-mono">{ext.sipEndpoint?.transport || 'transport-wss'}</td>
                <td className="font-mono">{ext.sipEndpoint?.codecs || 'opus,ulaw,alaw'}</td>
                <td>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] ${
                      ext.sipEndpoint?.contactStatus === 'Reachable'
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-slate-500/15 text-slate-400'
                    }`}
                  >
                    {ext.sipEndpoint?.contactStatus || 'Unavailable'}
                  </span>
                </td>
                <td className="font-mono text-slate-400">{ext.sipEndpoint?.registeredIp || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
