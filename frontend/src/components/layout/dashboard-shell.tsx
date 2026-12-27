'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Radio,
  Phone,
  Users,
  Building2,
  Hash,
  GitBranch,
  Layers,
  PhoneIncoming,
  History,
  Disc,
  Contact,
  BarChart3,
  Clock,
  Server,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Bell,
  LogOut,
  Wifi,
  WifiOff,
  PhoneCall,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useSoftphone } from '@/components/softphone/softphone-context';
import { IncomingCallPopup } from '@/components/softphone/incoming-call-popup';
import { apiFetch } from '@/lib/api';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/live-calls', label: 'Live Calls', icon: Radio },
  { href: '/softphone', label: 'Softphone', icon: Phone },
  { href: '/agents', label: 'Agents', icon: Users },
  { href: '/departments', label: 'Departments', icon: Building2 },
  { href: '/extensions', label: 'Extensions', icon: Hash },
  { href: '/ivr-builder', label: 'IVR Builder', icon: GitBranch },
  { href: '/queues', label: 'Call Queues', icon: Layers },
  { href: '/phone-numbers', label: 'Phone Numbers', icon: PhoneIncoming },
  { href: '/call-history', label: 'Call History', icon: History },
  { href: '/recordings', label: 'Recordings', icon: Disc },
  { href: '/customers', label: 'Customers', icon: Contact },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/business-hours', label: 'Business Hours', icon: Clock },
  { href: '/telecom-settings', label: 'Telecom Settings', icon: Server },
  { href: '/system-settings', label: 'System Settings', icon: Settings },
];

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const { registrationStatus, extensionNumber, reconnectSip } = useSoftphone();

  const [collapsed, setCollapsed] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const [agentStatus, setAgentStatus] = useState<string>('OFFLINE');
  const [statusError, setStatusError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  const handleAvailabilityChange = async (next: string) => {
    setStatusError(null);
    if (!user?.agentId) {
      setAgentStatus(next);
      return;
    }
    try {
      await apiFetch(`/agents/${user.agentId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      setAgentStatus(next);
    } catch (err) {
      setStatusError((err as Error).message);
      setTimeout(() => setStatusError(null), 4000);
    }
  };

  if (loading || !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-charcoal-950 text-slate-400 text-sm">
        Loading workspace...
      </div>
    );
  }

  const sipBadgeColor =
    registrationStatus === 'REGISTERED'
      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      : registrationStatus === 'CONNECTING'
        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
        : 'bg-red-500/15 text-red-400 border-red-500/30';

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-charcoal-950 text-slate-900 dark:text-slate-100">
      {/* Collapsible Sidebar */}
      <aside
        className={`${
          collapsed ? 'w-16' : 'w-60'
        } shrink-0 border-r border-slate-200 dark:border-charcoal-800 bg-white dark:bg-charcoal-900 flex flex-col transition-all duration-200`}
      >
        <div className="h-14 px-3 flex items-center justify-between border-b border-slate-200 dark:border-charcoal-800">
          {!collapsed && (
            <div className="flex items-center gap-2 overflow-hidden">
              <div className="w-7 h-7 rounded-lg bg-emerald-600 flex items-center justify-center text-white shrink-0">
                <PhoneCall className="w-4 h-4" />
              </div>
              <span className="font-bold text-sm tracking-tight truncate">Augnexis Connect</span>
            </div>
          )}
          <button
            onClick={() => setCollapsed((v) => !v)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-charcoal-800 text-slate-500"
            title="Toggle sidebar"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + '/');
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-500 dark:text-emerald-400 border border-emerald-500/20'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-charcoal-800 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-2 border-t border-slate-200 dark:border-charcoal-800">
          <button
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
            className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs text-slate-500 hover:bg-red-500/10 hover:text-red-400 transition"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation Bar */}
        <header className="h-14 px-4 border-b border-slate-200 dark:border-charcoal-800 bg-white/80 dark:bg-charcoal-900/80 backdrop-blur-md flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-slate-100 dark:bg-charcoal-800 border border-slate-200 dark:border-charcoal-700 truncate">
              {user.companyName}
            </span>
            <span className="hidden sm:inline-flex text-[11px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
              {user.telephonyMode === 'INTERNAL_TESTING' ? 'Mode 1: Internal Testing' : 'Mode 2: Production'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {statusError && (
              <span className="hidden lg:inline text-[11px] text-amber-400 bg-amber-500/10 px-2 py-1 rounded">
                {statusError}
              </span>
            )}

            {/* Agent Availability Selector */}
            <select
              value={agentStatus}
              onChange={(e) => handleAvailabilityChange(e.target.value)}
              className="text-xs rounded-lg bg-slate-100 dark:bg-charcoal-800 border border-slate-200 dark:border-charcoal-700 px-2.5 py-1.5 focus:outline-none"
              title="Agent Availability"
            >
              <option value="AVAILABLE">Available</option>
              <option value="BREAK">Break</option>
              <option value="ACW">After Call Work</option>
              <option value="OFFLINE">Offline</option>
            </select>

            {/* SIP Registration Status Indicator */}
            <button
              onClick={reconnectSip}
              title="Click to reconnect WebRTC SIP"
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg border ${sipBadgeColor}`}
            >
              {registrationStatus === 'REGISTERED' ? (
                <Wifi className="w-3.5 h-3.5" />
              ) : (
                <WifiOff className="w-3.5 h-3.5" />
              )}
              <span className="hidden md:inline">
                {extensionNumber ? `Ext ${extensionNumber}: ` : ''}
                {registrationStatus}
              </span>
            </button>

            <button
              onClick={() => setDarkMode((v) => !v)}
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-charcoal-800 text-slate-500"
              title="Toggle theme"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              className="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-charcoal-800 text-slate-500"
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
            </button>

            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-slate-200 dark:border-charcoal-700">
              <div className="w-7 h-7 rounded-full bg-emerald-600/20 text-emerald-500 flex items-center justify-center text-xs font-bold">
                {user.fullName.slice(0, 1).toUpperCase()}
              </div>
              <div className="leading-tight">
                <p className="text-xs font-medium">{user.fullName}</p>
                <p className="text-[10px] text-slate-400">{user.role.replace('_', ' ')}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 p-5 pb-24 overflow-x-hidden">{children}</main>
      </div>

      {/* Persistent Global Incoming Call Popup & Active Call Workspace */}
      <IncomingCallPopup />
    </div>
  );
}
