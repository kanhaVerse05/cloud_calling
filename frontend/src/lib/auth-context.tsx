'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, clearAuthTokens, setAuthTokens } from '@/lib/api';

export interface UserProfile {
  id: string;
  employeeId: string;
  fullName: string;
  email: string;
  role: 'SUPER_ADMIN' | 'COMPANY_ADMIN' | 'SUPERVISOR' | 'AGENT';
  companyId: string;
  companyName: string;
  companySlug: string;
  telephonyMode: 'INTERNAL_TESTING' | 'PRODUCTION';
  agentId: string | null;
  extensionNumber: string | null;
  departmentName: string | null;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  login: (params: { companySlug: string; identifier: string; password: string; totpCode?: string }) => Promise<{ requiresTwoFactor?: boolean }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem('augnexis_user') : null;
    if (stored) {
      try {
        setUser(JSON.parse(stored));
      } catch {
        clearAuthTokens();
      }
    }
    setLoading(false);
  }, []);

  async function login(params: { companySlug: string; identifier: string; password: string; totpCode?: string }) {
    const res = await apiFetch<any>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ ...params, deviceName: navigator.userAgent.slice(0, 60) }),
    });
    if (res.requiresTwoFactor) {
      return { requiresTwoFactor: true };
    }
    setAuthTokens(res.accessToken, res.refreshToken);
    localStorage.setItem('augnexis_user', JSON.stringify(res.user));
    setUser(res.user);
    return {};
  }

  async function logout() {
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => {});
    clearAuthTokens();
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, loading, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
