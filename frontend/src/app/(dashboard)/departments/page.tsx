'use client';

import React, { useEffect, useState } from 'react';
import { Building2, Plus } from 'lucide-react';
import { apiFetch } from '@/lib/api';

export default function DepartmentsPage() {
  const [departments, setDepartments] = useState<any[]>([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');

  const load = async () => {
    try {
      setDepartments(await apiFetch('/departments'));
    } catch {}
  };

  useEffect(() => {
    load();
  }, []);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !code) return;
    await apiFetch('/departments', { method: 'POST', body: JSON.stringify({ name, code }) });
    setName('');
    setCode('');
    load();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold flex items-center gap-2">
        <Building2 className="w-5 h-5 text-emerald-500" /> Departments
      </h1>

      <form onSubmit={create} className="glass-card p-4 flex flex-wrap gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Department Name"
          className="flex-1 min-w-[200px] text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2"
        />
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Code (e.g. SUPPORT)"
          className="w-44 text-xs rounded-lg border border-slate-200 dark:border-charcoal-700 bg-slate-50 dark:bg-charcoal-800 px-3 py-2 font-mono uppercase"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium"
        >
          <Plus className="w-4 h-4" /> Add Department
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {departments.map((d) => (
          <div key={d.id} className="glass-card p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{d.name}</h3>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400">
                {d.code}
              </span>
            </div>
            <p className="text-xs text-slate-400">{d.description || 'Active company department'}</p>
            <div className="flex gap-4 text-xs text-slate-400 pt-2 border-t border-slate-100 dark:border-charcoal-800">
              <span>Agents: {d._count?.agents ?? 0}</span>
              <span>Queues: {d._count?.queues ?? 0}</span>
              <span>Calls: {d._count?.calls ?? 0}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
