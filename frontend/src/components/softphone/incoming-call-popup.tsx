'use client';

import React, { useState } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Pause,
  Play,
  ArrowRightLeft,
  User,
  Building2,
  Clock,
  FileText,
  X,
} from 'lucide-react';
import { useSoftphone } from './softphone-context';
import { apiFetch } from '@/lib/api';

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function IncomingCallPopup() {
  const {
    callState,
    remoteNumber,
    remoteName,
    callDurationSec,
    isMuted,
    isHeld,
    customerInfo,
    answer,
    reject,
    hangup,
    toggleMute,
    toggleHold,
    sendDtmf,
    blindTransfer,
  } = useSoftphone();

  const [transferTarget, setTransferTarget] = useState('');
  const [showDtmf, setShowDtmf] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);

  if (callState === 'IDLE') return null;

  const customer = customerInfo?.customer;

  const saveQuickNote = async () => {
    if (!noteText.trim() || !customer?.id) return;
    await apiFetch(`/customers/${customer.id}/notes`, {
      method: 'POST',
      body: JSON.stringify({ content: noteText }),
    }).catch(() => {});
    setNoteText('');
    setNoteSaved(true);
    setTimeout(() => setNoteSaved(false), 2000);
  };

  // Floating Incoming Call Popup
  if (callState === 'INCOMING') {
    return (
      <div className="fixed bottom-6 right-6 z-50 w-96 glass-card border-emerald-500/60 shadow-2xl p-5">
        <div className="flex items-center justify-between mb-3">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-500">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
            Incoming Call
          </span>
          <span className="text-xs px-2 py-0.5 rounded bg-slate-100 dark:bg-charcoal-800 text-slate-600 dark:text-slate-300">
            Internal / IVR Queue
          </span>
        </div>

        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-full bg-emerald-500/15 text-emerald-500 flex items-center justify-center">
            <User className="w-6 h-6" />
          </div>
          <div>
            <h4 className="font-semibold text-base">{customer?.name || remoteName || 'Unknown Caller'}</h4>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-mono">{remoteNumber}</p>
          </div>
        </div>

        <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 mb-5 bg-slate-50 dark:bg-charcoal-800/70 p-3 rounded-lg">
          <div className="flex justify-between">
            <span className="text-slate-400">Company</span>
            <span>{customer?.customerCompany || 'New Caller'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Previous Agent</span>
            <span>{customer?.assignedAgent?.user?.fullName || 'Unassigned'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-400">Previous Calls</span>
            <span>{customer?.totalCalls ?? 0}</span>
          </div>
          {customer?.notes?.[0] && (
            <div className="pt-1.5 border-t border-slate-200 dark:border-charcoal-700">
              <span className="text-slate-400 block mb-0.5">Last Note:</span>
              <p className="line-clamp-2">{customer.notes[0].content}</p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={answer}
            className="flex items-center justify-center gap-2 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium transition"
          >
            <Phone className="w-4 h-4" /> Answer
          </button>
          <button
            onClick={reject}
            className="flex items-center justify-center gap-2 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-medium transition"
          >
            <PhoneOff className="w-4 h-4" /> Decline
          </button>
        </div>
      </div>
    );
  }

  // Expanded Split Active Call Workspace (CRM Left | Controls Right)
  return (
    <div className="fixed bottom-4 right-4 z-50 w-[680px] max-w-[calc(100vw-2rem)] glass-card border-emerald-500/40 shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2.5 bg-emerald-600/10 border-b border-slate-200 dark:border-charcoal-700">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          <span className="text-sm font-semibold">
            {callState === 'DIALING' ? 'Dialing...' : callState === 'HELD' ? 'Call On Hold' : 'Active Call'}
          </span>
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-500">
            {formatDuration(callDurationSec)}
          </span>
        </div>
        <span className="text-xs text-slate-400">{remoteNumber}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 dark:divide-charcoal-700">
        {/* Left: Customer CRM & Notes */}
        <div className="p-4 space-y-3">
          <div className="flex items-center gap-2.5">
            <Building2 className="w-4 h-4 text-emerald-500" />
            <div>
              <p className="text-sm font-semibold">{customer?.name || remoteName}</p>
              <p className="text-xs text-slate-400">{customer?.customerCompany || 'Unregistered Caller'}</p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5" /> Calls: {customer?.totalCalls ?? 0}
            </span>
            <span className="inline-flex items-center gap-1">
              <FileText className="w-3.5 h-3.5" /> Notes: {customer?.notes?.length ?? 0}
            </span>
          </div>
          <div className="space-y-2">
            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={3}
              placeholder="Add call notes or disposition remarks..."
              className="w-full text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 p-2 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <button
              onClick={saveQuickNote}
              disabled={!customer?.id || !noteText.trim()}
              className="text-xs px-3 py-1.5 rounded-md bg-emerald-600 text-white disabled:opacity-40"
            >
              {noteSaved ? 'Saved!' : 'Save Customer Note'}
            </button>
          </div>
        </div>

        {/* Right: Calling Controls */}
        <div className="p-4 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <button
              onClick={toggleMute}
              className={`flex flex-col items-center gap-1 py-2.5 rounded-lg border text-xs transition ${
                isMuted
                  ? 'bg-amber-500/15 border-amber-500 text-amber-500'
                  : 'border-slate-200 dark:border-charcoal-700 hover:bg-slate-100 dark:hover:bg-charcoal-800'
              }`}
            >
              {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              {isMuted ? 'Unmute' : 'Mute'}
            </button>
            <button
              onClick={toggleHold}
              className={`flex flex-col items-center gap-1 py-2.5 rounded-lg border text-xs transition ${
                isHeld
                  ? 'bg-blue-500/15 border-blue-500 text-blue-400'
                  : 'border-slate-200 dark:border-charcoal-700 hover:bg-slate-100 dark:hover:bg-charcoal-800'
              }`}
            >
              {isHeld ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              {isHeld ? 'Resume' : 'Hold'}
            </button>
            <button
              onClick={() => setShowDtmf((v) => !v)}
              className="flex flex-col items-center gap-1 py-2.5 rounded-lg border border-slate-200 dark:border-charcoal-700 hover:bg-slate-100 dark:hover:bg-charcoal-800 text-xs"
            >
              <span className="font-mono font-bold text-sm">#</span>
              Keypad
            </button>
          </div>

          {showDtmf && (
            <div className="grid grid-cols-3 gap-1.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => (
                <button
                  key={d}
                  onClick={() => sendDtmf(d)}
                  className="py-1.5 text-xs font-mono rounded bg-slate-100 dark:bg-charcoal-800 hover:bg-emerald-500/20"
                >
                  {d}
                </button>
              ))}
            </div>
          )}

          <div className="flex gap-1.5">
            <input
              value={transferTarget}
              onChange={(e) => setTransferTarget(e.target.value)}
              placeholder="Transfer ext (e.g. 102)"
              className="flex-1 text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-2.5 py-1.5"
            />
            <button
              onClick={() => transferTarget && blindTransfer(transferTarget)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg bg-slate-800 dark:bg-charcoal-700 text-white hover:bg-emerald-600"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer
            </button>
          </div>

          <button
            onClick={hangup}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-medium"
          >
            <PhoneOff className="w-4 h-4" /> End Call
          </button>
        </div>
      </div>
    </div>
  );
}
