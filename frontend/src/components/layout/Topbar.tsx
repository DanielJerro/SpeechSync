"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bell, Moon, Plus, Sun, UserCheck, Wifi, WifiOff } from "lucide-react";
import { StatusBadge } from "@/components/ui/StatusBadge";

interface TopbarProps {
  backendOnline: boolean;
  galeneConnected: boolean;
  sttReady: boolean;
  darkMode: boolean;
  onToggleTheme: () => void;
}

export function Topbar({
  backendOnline,
  galeneConnected,
  sttReady,
  darkMode,
  onToggleTheme,
}: TopbarProps) {
  const [notifOpen, setNotifOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-800/80 bg-[#080D1A]/85 px-6 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <StatusBadge
          label={backendOnline ? "API Online" : "API Offline"}
          variant={backendOnline ? "green" : "red"}
          pulse={backendOnline}
        />
        <span className="hidden items-center gap-1.5 text-xs text-slate-400 sm:inline-flex">
          {galeneConnected ? (
            <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-amber-400" />
          )}
          Galène: {galeneConnected ? "Connected" : "Disconnected (Demo Available)"}
        </span>
        <span className="hidden text-xs text-slate-500 md:inline">•</span>
        <span className="hidden text-xs text-slate-400 md:inline">
          STT: {sttReady ? "Faster-Whisper Ready" : "Checking"}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <Link
          href="/meetings/create"
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Meeting</span>
        </Link>

        {/* Dark / Light Mode Toggle */}
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Toggle dark or light theme"
          className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 transition hover:border-slate-700 hover:text-white"
        >
          {darkMode ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-indigo-400" />}
        </button>

        {/* Notifications */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="Notifications"
            className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 transition hover:border-slate-700 hover:text-white"
          >
            <Bell className="h-4 w-4" />
            <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-cyan-400" />
          </button>
          {notifOpen ? (
            <div className="glass-card absolute right-0 mt-2 w-72 rounded-xl p-3 text-xs shadow-2xl">
              <div className="mb-2 font-semibold text-slate-200">System Notifications</div>
              <div className="space-y-2 text-slate-400">
                <div className="rounded-lg bg-slate-900/60 p-2">
                  Backend FastAPI control plane {backendOnline ? "connected" : "offline"}.
                </div>
                <div className="rounded-lg bg-slate-900/60 p-2">
                  Galène SFU is {galeneConnected ? "connected on :8443" : "not running — use Demo Mode or start Galène"}.
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* User Profile */}
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-500 text-[11px] font-bold text-white">
            <UserCheck className="h-3.5 w-3.5" />
          </div>
          <div className="hidden text-left sm:block">
            <div className="text-xs font-semibold text-slate-100">Operator</div>
            <div className="text-[10px] text-slate-400">Admin</div>
          </div>
        </div>
      </div>
    </header>
  );
}
