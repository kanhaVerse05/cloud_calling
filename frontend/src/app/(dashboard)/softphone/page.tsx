'use client';

import React, { useState } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Pause,
  Play,
  Delete,
  Wifi,
  Volume2,
  RefreshCw,
  ArrowRightLeft,
} from 'lucide-react';
import { useSoftphone } from '@/components/softphone/softphone-context';

export default function SoftphonePage() {
  const {
    registrationStatus,
    callState,
    remoteNumber,
    callDurationSec,
    isMuted,
    isHeld,
    micPermission,
    audioInputs,
    audioOutputs,
    selectedInputId,
    selectedOutputId,
    extensionNumber,
    errorMessage,
    setSelectedInputId,
    setSelectedOutputId,
    dial,
    hangup,
    toggleMute,
    toggleHold,
    sendDtmf,
    blindTransfer,
    reconnectSip,
  } = useSoftphone();

  const [number, setNumber] = useState('');
  const [transferExt, setTransferExt] = useState('');

  const pressKey = (k: string) => {
    if (callState === 'ACTIVE') {
      sendDtmf(k);
    } else {
      setNumber((prev) => prev + k);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">WebRTC Browser Softphone</h1>
          <p className="text-xs text-slate-400">
            Powered by SIP.js + Asterisk PJSIP WSS + DTLS-SRTP. Remains active while navigating dashboard pages.
          </p>
        </div>
        <button
          onClick={reconnectSip}
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Reconnect SIP
        </button>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Dialpad Card */}
        <div className="glass-card p-6 space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="inline-flex items-center gap-1.5">
              <Wifi className={`w-4 h-4 ${registrationStatus === 'REGISTERED' ? 'text-emerald-500' : 'text-red-400'}`} />
              {registrationStatus}
            </span>
            <span className="font-mono text-slate-400">Ext: {extensionNumber || 'Not Assigned'}</span>
          </div>

          <div className="flex items-center gap-2">
            <input
              value={callState === 'IDLE' ? number : remoteNumber}
              onChange={(e) => setNumber(e.target.value)}
              placeholder="Enter ext (1000, 101...)"
              className="w-full text-center text-xl font-mono tracking-wider py-3 px-3 rounded-xl bg-slate-100 dark:bg-charcoal-800 border border-slate-200 dark:border-charcoal-700 focus:outline-none focus:border-emerald-500"
            />
            {callState === 'IDLE' && number && (
              <button
                onClick={() => setNumber((p) => p.slice(0, -1))}
                className="p-3 rounded-xl bg-slate-100 dark:bg-charcoal-800 hover:text-red-400"
              >
                <Delete className="w-5 h-5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
              <button
                key={k}
                onClick={() => pressKey(k)}
                className="py-3.5 rounded-xl bg-slate-100 dark:bg-charcoal-800 hover:bg-emerald-500/20 hover:text-emerald-400 font-mono text-lg font-semibold transition"
              >
                {k}
              </button>
            ))}
          </div>

          {callState === 'IDLE' ? (
            <button
              onClick={() => number && dial(number)}
              disabled={!number}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-2 disabled:opacity-40"
            >
              <Phone className="w-5 h-5" /> Call
            </button>
          ) : (
            <div className="space-y-2.5">
              <div className="text-center text-xs font-mono text-emerald-400">
                {callState} • {Math.floor(callDurationSec / 60)}:{String(callDurationSec % 60).padStart(2, '0')}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={toggleMute}
                  className="py-2 rounded-lg border border-slate-200 dark:border-charcoal-700 text-xs flex items-center justify-center gap-1.5"
                >
                  {isMuted ? <MicOff className="w-4 h-4 text-amber-400" /> : <Mic className="w-4 h-4" />}
                  {isMuted ? 'Unmute' : 'Mute'}
                </button>
                <button
                  onClick={toggleHold}
                  className="py-2 rounded-lg border border-slate-200 dark:border-charcoal-700 text-xs flex items-center justify-center gap-1.5"
                >
                  {isHeld ? <Play className="w-4 h-4 text-blue-400" /> : <Pause className="w-4 h-4" />}
                  {isHeld ? 'Resume' : 'Hold'}
                </button>
              </div>
              <button
                onClick={hangup}
                className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-semibold flex items-center justify-center gap-2"
              >
                <PhoneOff className="w-5 h-5" /> End Call
              </button>
            </div>
          )}
        </div>

        {/* Mode 1 Quick Dial & Transfer + Audio Settings */}
        <div className="lg:col-span-2 space-y-4">
          <div className="glass-card p-5 space-y-3">
            <h2 className="text-sm font-semibold">Mode 1 — Internal Testing Quick Dial</h2>
            <p className="text-xs text-slate-400">
              Test internal IVR, Ring All queues, and extension-to-extension WebRTC audio without an external PSTN trunk.
            </p>
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Main IVR (1000)', num: '1000' },
                { label: 'Support Queue (2001)', num: '2001' },
                { label: 'Agent 101', num: '101' },
                { label: 'Agent 102', num: '102' },
                { label: 'Agent 103', num: '103' },
                { label: 'Customer Test (100)', num: '100' },
              ].map((q) => (
                <button
                  key={q.num}
                  onClick={() => {
                    setNumber(q.num);
                    dial(q.num);
                  }}
                  className="px-3 py-2 rounded-lg text-xs border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          <div className="glass-card p-5 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-emerald-500" /> Call Transfer
            </h2>
            <div className="flex gap-2">
              <input
                value={transferExt}
                onChange={(e) => setTransferExt(e.target.value)}
                placeholder="Destination extension (e.g., 103)"
                className="flex-1 text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
              />
              <button
                onClick={() => transferExt && blindTransfer(transferExt)}
                disabled={callState !== 'ACTIVE'}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium disabled:opacity-40"
              >
                Blind Transfer
              </button>
            </div>
          </div>

          <div className="glass-card p-5 space-y-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-emerald-500" /> Audio Devices &amp; Microphone Permissions
            </h2>
            <div className="text-xs text-slate-400">
              Microphone Permission: <span className="font-semibold text-emerald-400 uppercase">{micPermission}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Microphone Input</label>
                <select
                  value={selectedInputId}
                  onChange={(e) => setSelectedInputId(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-2.5 py-2"
                >
                  <option value="">System Default Microphone</option>
                  {audioInputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Mic ${d.deviceId.slice(0, 8)}`}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Speaker Output</label>
                <select
                  value={selectedOutputId}
                  onChange={(e) => setSelectedOutputId(e.target.value)}
                  className="w-full text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-2.5 py-2"
                >
                  <option value="">System Default Speaker</option>
                  {audioOutputs.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Speaker ${d.deviceId.slice(0, 8)}`}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
