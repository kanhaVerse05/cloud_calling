'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { PhoneCall, ShieldCheck, Lock, Building2, User } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [companySlug, setCompanySlug] = useState('augnexis');
  const [identifier, setIdentifier] = useState('ADMIN001');
  const [password, setPassword] = useState('Augnexis@2026');
  const [totpCode, setTotpCode] = useState('');
  const [requires2fa, setRequires2fa] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await login({
        companySlug,
        identifier,
        password,
        totpCode: requires2fa ? totpCode : undefined,
      });
      if (res.requiresTwoFactor) {
        setRequires2fa(true);
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      setError((err as Error).message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-charcoal-950 px-4">
      <div className="w-full max-w-md glass-card p-8 border-charcoal-700">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500">
            <PhoneCall className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Augnexis Cloud Connect</h1>
            <p className="text-xs text-slate-400">Self-Hosted Enterprise Cloud Telephony &amp; IVR</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Company Workspace</label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                value={companySlug}
                onChange={(e) => setCompanySlug(e.target.value)}
                required
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-charcoal-800 border border-charcoal-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                placeholder="augnexis"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Employee ID or Email</label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-charcoal-800 border border-charcoal-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                placeholder="ADMIN001 or EMP101"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1.5">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-charcoal-800 border border-charcoal-700 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {requires2fa && (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1.5">2FA Authenticator Code</label>
              <input
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                required
                maxLength={6}
                className="w-full px-3 py-2 rounded-lg bg-charcoal-800 border border-charcoal-700 text-sm text-white font-mono tracking-widest"
                placeholder="000000"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-sm transition disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign In to Cloud Connect'}
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-charcoal-800 flex items-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          <span>Argon2id + Rotating JWT Sessions + Self-Hosted Asterisk PJSIP</span>
        </div>
      </div>
    </div>
  );
}
