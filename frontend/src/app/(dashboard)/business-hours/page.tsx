'use client';

import React, { useEffect, useState } from 'react';
import { Clock, Save, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function BusinessHoursPage() {
  const [hours, setHours] = useState<any[]>([]);
  const [holidays, setHolidays] = useState<any[]>([]);
  const [liveStatus, setLiveStatus] = useState<any>(null);
  const [holName, setHolName] = useState('');
  const [holDate, setHolDate] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const load = async () => {
    try {
      const [sched, st] = await Promise.all([apiFetch('/business-hours'), apiFetch('/business-hours/status')]);
      setHours(sched.hours || []);
      setHolidays(sched.holidays || []);
      setLiveStatus(st);
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const saveHours = async () => {
    await apiFetch('/business-hours', { method: 'PUT', body: JSON.stringify({ hours }) });
    setSavedMsg('Business hours saved (Asia/Kolkata).');
    load();
  };

  const addHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!holName || !holDate) return;
    await apiFetch('/business-hours/holidays', {
      method: 'POST',
      body: JSON.stringify({ name: holName, date: holDate }),
    });
    setHolName('');
    setHolDate('');
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Clock className="w-5 h-5 text-emerald-500" /> Business Hours &amp; Holidays
          </h1>
          <p className="text-xs text-slate-400">Default Timezone: Asia/Kolkata • Controls IVR after-hours &amp; holiday routing</p>
        </div>
        {liveStatus && (
          <span
            className={`text-xs px-3 py-1.5 rounded-lg border ${
              liveStatus.isOpen
                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
            }`}
          >
            Current Status: {liveStatus.isOpen ? 'OPEN' : 'CLOSED'} ({liveStatus.reason} • {liveStatus.currentTime}{' '}
            {liveStatus.timezone})
          </span>
        )}
      </div>

      {savedMsg && <div className="text-xs text-emerald-400 bg-emerald-500/10 p-2.5 rounded-lg">{savedMsg}</div>}

      <div className="glass-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Weekly Schedule</h2>
          <button
            onClick={saveHours}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs"
          >
            <Save className="w-3.5 h-3.5" /> Save Schedule
          </button>
        </div>
        <div className="space-y-2">
          {hours.map((h, idx) => (
            <div
              key={h.dayOfWeek}
              className="grid grid-cols-2 sm:grid-cols-6 gap-2 items-center text-xs p-2 rounded-lg bg-slate-50 dark:bg-charcoal-800/60"
            >
              <span className="font-medium">{DAYS[h.dayOfWeek]}</span>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={h.isOpen}
                  onChange={(e) => {
                    const next = [...hours];
                    next[idx] = { ...h, isOpen: e.target.checked };
                    setHours(next);
                  }}
                />
                {h.isOpen ? 'Open' : 'Weekly Off'}
              </label>
              <input
                type="time"
                value={h.openTime}
                onChange={(e) => {
                  const next = [...hours];
                  next[idx] = { ...h, openTime: e.target.value };
                  setHours(next);
                }}
                className="rounded border border-slate-200 dark:border-charcoal-700 bg-white dark:bg-charcoal-900 px-2 py-1"
              />
              <input
                type="time"
                value={h.closeTime}
                onChange={(e) => {
                  const next = [...hours];
                  next[idx] = { ...h, closeTime: e.target.value };
                  setHours(next);
                }}
                className="rounded border border-slate-200 dark:border-charcoal-700 bg-white dark:bg-charcoal-900 px-2 py-1"
              />
              <input
                type="time"
                value={h.lunchStart || ''}
                onChange={(e) => {
                  const next = [...hours];
                  next[idx] = { ...h, lunchStart: e.target.value };
                  setHours(next);
                }}
                className="rounded border border-slate-200 dark:border-charcoal-700 bg-white dark:bg-charcoal-900 px-2 py-1"
              />
              <input
                type="time"
                value={h.lunchEnd || ''}
                onChange={(e) => {
                  const next = [...hours];
                  next[idx] = { ...h, lunchEnd: e.target.value };
                  setHours(next);
                }}
                className="rounded border border-slate-200 dark:border-charcoal-700 bg-white dark:bg-charcoal-900 px-2 py-1"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="glass-card p-4 space-y-3">
        <h2 className="text-sm font-semibold">Public &amp; Custom Holidays</h2>
        <form onSubmit={addHoliday} className="flex flex-wrap gap-2">
          <input
            value={holName}
            onChange={(e) => setHolName(e.target.value)}
            placeholder="Holiday Name (e.g. Republic Day)"
            className="flex-1 text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
          />
          <input
            type="date"
            value={holDate}
            onChange={(e) => setHolDate(e.target.value)}
            className="text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
          />
          <button type="submit" className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs">
            <Plus className="w-3.5 h-3.5" /> Add Holiday
          </button>
        </form>
        <div className="space-y-1 text-xs">
          {holidays.map((hol) => (
            <div key={hol.id} className="flex justify-between py-1.5 border-b border-slate-100 dark:border-charcoal-800">
              <span>{hol.name}</span>
              <span className="font-mono text-slate-400">{new Date(hol.date).toLocaleDateString()}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
