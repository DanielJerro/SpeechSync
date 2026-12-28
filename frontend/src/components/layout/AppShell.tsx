"use client";

import React, { useEffect, useState } from "react";
import { api } from "@/services/api";
import type { HealthResponse } from "@/types/speechsync";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";

export function AppShell({ children }: { children: React.ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [darkMode, setDarkMode] = useState(true);
  const [health, setHealth] = useState<HealthResponse | null>(null);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const h = await api.health();
        if (active) setHealth(h);
      } catch {
        if (active) setHealth(null);
      }
    };
    void poll();
    const timer = setInterval(() => void poll(), 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const toggleTheme = () => {
    setDarkMode((prev) => {
      const next = !prev;
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("light", !next);
      }
      return next;
    });
  };

  return (
    <div className="flex min-h-screen bg-[#080D1A] text-slate-50">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        galeneConnected={Boolean(health?.galene.connected)}
        sttReady={Boolean(health?.stt_service.connected)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          backendOnline={Boolean(health)}
          galeneConnected={Boolean(health?.galene.connected)}
          sttReady={Boolean(health?.stt_service.connected)}
          darkMode={darkMode}
          onToggleTheme={toggleTheme}
        />
        <main className="mx-auto w-full max-w-[1600px] flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
