"use client";

import React from "react";

interface StatusBadgeProps {
  label: string;
  variant?: "green" | "amber" | "red" | "indigo" | "cyan" | "slate";
  pulse?: boolean;
}

const STYLES: Record<string, string> = {
  green: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  red: "bg-rose-500/15 text-rose-400 border-rose-500/30",
  indigo: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  cyan: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  slate: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

const DOTS: Record<string, string> = {
  green: "bg-emerald-400",
  amber: "bg-amber-400",
  red: "bg-rose-400",
  indigo: "bg-indigo-400",
  cyan: "bg-cyan-400",
  slate: "bg-slate-400",
};

export function StatusBadge({ label, variant = "slate", pulse = false }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STYLES[variant]}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${DOTS[variant]} ${pulse ? "animate-ping" : ""}`} />
      <span>{label}</span>
    </span>
  );
}
