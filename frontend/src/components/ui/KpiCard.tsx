"use client";

import React, { useEffect, useState } from "react";
import { GlassCard } from "./GlassCard";

interface KpiCardProps {
  label: string;
  value: number | string | null;
  suffix?: string;
  subtitle?: string;
  icon: React.ReactNode;
  accent?: "indigo" | "cyan" | "emerald" | "amber" | "rose";
}

const ACCENTS: Record<string, string> = {
  indigo: "from-indigo-500/20 to-indigo-500/5 text-indigo-400 border-indigo-500/30",
  cyan: "from-cyan-500/20 to-cyan-500/5 text-cyan-400 border-cyan-500/30",
  emerald: "from-emerald-500/20 to-emerald-500/5 text-emerald-400 border-emerald-500/30",
  amber: "from-amber-500/20 to-amber-500/5 text-amber-400 border-amber-500/30",
  rose: "from-rose-500/20 to-rose-500/5 text-rose-400 border-rose-500/30",
};

export function KpiCard({ label, value, suffix = "", subtitle, icon, accent = "indigo" }: KpiCardProps) {
  const [displayNum, setDisplayNum] = useState<number>(typeof value === "number" ? value : 0);

  useEffect(() => {
    if (typeof value !== "number" || Number.isNaN(value)) return;
    const start = displayNum;
    const target = value;
    if (start === target) return;
    const startTime = performance.now();
    const duration = 450;
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const next = start + (target - start) * eased;
      setDisplayNum(Number.isInteger(target) ? Math.round(next) : Number(next.toFixed(1)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  const formatted =
    value === null || value === undefined
      ? "Unavailable"
      : typeof value === "number"
        ? `${displayNum}${suffix}`
        : `${value}${suffix}`;

  return (
    <GlassCard hover className="relative overflow-hidden">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-slate-50">{formatted}</p>
          {subtitle ? <p className="mt-1 text-xs text-slate-400">{subtitle}</p> : null}
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border bg-gradient-to-br ${ACCENTS[accent]}`}
        >
          {icon}
        </div>
      </div>
    </GlassCard>
  );
}
