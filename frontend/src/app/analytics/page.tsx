"use client";

import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api } from "@/services/api";
import type { AnalyticsOverview } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";
import { OverviewCharts } from "@/components/dashboard/OverviewCharts";

export default function AnalyticsReportsPage() {
  const [data, setData] = useState<AnalyticsOverview | null>(null);

  useEffect(() => {
    api.analyticsOverview().then(setData).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Analytics & Reports</h1>
          <p className="text-sm text-slate-400">
            Export raw telemetry CSV datasets and inspect measured latency, packet loss, and compute utilization.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(["meetings", "transcripts", "metrics", "performance"] as const).map((ds) => (
            <a
              key={ds}
              href={api.analyticsExportUrl(ds)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs font-medium capitalize text-slate-200 hover:border-indigo-500/40"
            >
              <Download className="h-3.5 w-3.5 text-cyan-400" />
              Export {ds} CSV
            </a>
          ))}
        </div>
      </div>

      <OverviewCharts analytics={data} demoPreview={false} />

      <GlassCard>
        <h2 className="mb-3 text-base font-semibold text-slate-100">Latest Telemetry Samples</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-4">Time</th>
                <th className="py-2 pr-4">Participants</th>
                <th className="py-2 pr-4">Latency (ms)</th>
                <th className="py-2 pr-4">CPU %</th>
                <th className="py-2 pr-4">RAM (MB)</th>
                <th className="py-2 pr-4">Packet Loss %</th>
                <th className="py-2 pr-4">Jitter (ms)</th>
                <th className="py-2">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {(data?.series || []).slice(-15).reverse().map((s) => (
                <tr key={s.id}>
                  <td className="py-2 pr-4 text-slate-400">
                    {new Date(s.timestamp * 1000).toLocaleTimeString()}
                  </td>
                  <td className="py-2 pr-4 text-slate-200">{s.connected_participants}</td>
                  <td className="py-2 pr-4 text-amber-300">{s.avg_latency_ms ?? "—"}</td>
                  <td className="py-2 pr-4 text-indigo-300">{s.cpu_percent}%</td>
                  <td className="py-2 pr-4 text-cyan-300">{s.ram_mb} MB</td>
                  <td className="py-2 pr-4 text-slate-300">{s.packet_loss_percent ?? "—"}</td>
                  <td className="py-2 pr-4 text-slate-300">{s.jitter_ms ?? "—"}</td>
                  <td className="py-2 font-mono text-slate-400">{s.source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </div>
  );
}
