"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AudioWaveform,
  Bot,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileText,
  Gauge,
  History,
  LayoutDashboard,
  PlusCircle,
  Radio,
  Settings,
  Users,
} from "lucide-react";

const NAV_ITEMS = [
  { href: "/", label: "Overview Dashboard", icon: LayoutDashboard },
  { href: "/meetings", label: "Live Meetings", icon: Radio },
  { href: "/meetings/create", label: "Create Meeting", icon: PlusCircle },
  { href: "/participants", label: "Participants", icon: Users },
  { href: "/transcription", label: "Live Transcription", icon: FileText },
  { href: "/assistant", label: "AI Chat Assistant", icon: Bot },
  { href: "/history", label: "Meeting History", icon: History },
  { href: "/analytics", label: "Analytics & Reports", icon: Activity },
  { href: "/performance", label: "Performance Testing", icon: Gauge },
  { href: "/monitoring", label: "System Monitoring", icon: Cpu },
  { href: "/settings", label: "Settings", icon: Settings },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  galeneConnected: boolean;
  sttReady: boolean;
}

export function Sidebar({ collapsed, onToggleCollapse, galeneConnected, sttReady }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside
      className={`sticky top-0 flex h-screen shrink-0 flex-col border-r border-slate-800/80 bg-[#10182A] transition-all duration-300 ${
        collapsed ? "w-20" : "w-64"
      }`}
    >
      {/* Brand Header */}
      <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-4">
        <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-lg shadow-indigo-500/25">
            <AudioWaveform className="h-5 w-5" />
          </div>
          {!collapsed && (
            <div className="truncate">
              <div className="text-sm font-bold tracking-tight text-slate-50">SpeechSync AI</div>
              <div className="text-[10px] font-medium uppercase tracking-wider text-cyan-400">
                Speech Intelligence
              </div>
            </div>
          )}
        </Link>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Toggle sidebar"
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-slate-100"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/"
              ? pathname === "/"
              : item.href === "/meetings"
                ? pathname === "/meetings" || pathname.startsWith("/meeting/")
                : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              title={collapsed ? item.label : undefined}
              className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                active
                  ? "bg-gradient-to-r from-indigo-600/25 to-cyan-500/10 text-white ring-1 ring-indigo-500/40"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-100"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  active ? "text-cyan-400" : "text-slate-400 group-hover:text-slate-200"
                }`}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Engine Status Footer */}
      <div className="border-t border-slate-800/80 p-3">
        {collapsed ? (
          <div className="flex flex-col items-center gap-2">
            <span
              title={`Galène SFU: ${galeneConnected ? "Connected" : "Disconnected"}`}
              className={`h-2.5 w-2.5 rounded-full ${galeneConnected ? "bg-emerald-400" : "bg-amber-400"}`}
            />
            <span
              title={`Faster-Whisper: ${sttReady ? "Ready" : "Unavailable"}`}
              className={`h-2.5 w-2.5 rounded-full ${sttReady ? "bg-emerald-400" : "bg-rose-400"}`}
            />
          </div>
        ) : (
          <div className="space-y-2 rounded-xl bg-slate-900/70 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Galène SFU</span>
              <span className={`font-medium ${galeneConnected ? "text-emerald-400" : "text-amber-400"}`}>
                {galeneConnected ? "Connected" : "Disconnected"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400">Faster-Whisper</span>
              <span className={`font-medium ${sttReady ? "text-emerald-400" : "text-rose-400"}`}>
                {sttReady ? "Ready" : "Unavailable"}
              </span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
