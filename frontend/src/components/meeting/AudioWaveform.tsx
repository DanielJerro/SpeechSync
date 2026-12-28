"use client";

import React from "react";
import { motion } from "framer-motion";

interface AudioWaveformProps {
  level: number;
  active: boolean;
  label?: string;
}

const BARS = 28;

export function AudioWaveform({ level, active, label }: AudioWaveformProps) {
  const effective = active ? Math.max(0.12, level) : 0.04;

  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-slate-800/80 bg-slate-950/60 px-6 py-8">
      <div className="flex h-24 items-center gap-1.5">
        {Array.from({ length: BARS }).map((_, i) => {
          const centerDist = Math.abs(i - BARS / 2) / (BARS / 2);
          const shape = 1 - centerDist * 0.65;
          const heightPct = Math.max(10, Math.min(100, Math.round(effective * shape * 100)));
          return (
            <motion.div
              key={i}
              animate={{
                height: `${heightPct}%`,
                opacity: active ? 0.85 : 0.35,
              }}
              transition={{ duration: 0.14 }}
              className="w-1.5 rounded-full bg-gradient-to-t from-indigo-500 via-cyan-400 to-emerald-400"
            />
          );
        })}
      </div>
      {label ? <p className="mt-4 text-xs font-medium text-slate-400">{label}</p> : null}
    </div>
  );
}
