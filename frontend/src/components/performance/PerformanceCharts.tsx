"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { GlassCard } from "@/components/ui/GlassCard";

interface ComparisonRow {
  participant_count: number;
  test_mode: string;
  avg_latency_ms: number;
  p95_latency_ms: number;
  avg_cpu_percent: number;
  avg_gpu_percent: number | null;
  avg_ram_mb: number;
  avg_packet_loss_percent: number;
}

interface ModelRow {
  whisper_model: string;
  runs: number;
  avg_latency_ms: number;
  avg_accuracy_percent: number | null;
}

export function PerformanceCharts({
  comparison,
  byModel,
}: {
  comparison: ComparisonRow[];
  byModel: ModelRow[];
}) {
  const byCount = [...comparison].sort((a, b) => a.participant_count - b.participant_count);

  const empty = (
    <div className="flex h-48 items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
      Run a 5, 6, 8, or 10 participant test above to populate measured charts.
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      {/* Latency vs participant count */}
      <GlassCard>
        <h3 className="mb-1 text-sm font-semibold text-slate-100">Latency vs Participant Count</h3>
        <p className="mb-3 text-[11px] text-slate-400">Average & P95 end-to-end latency (ms)</p>
        {byCount.length === 0 ? empty : (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={byCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="participant_count" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
                <Line type="monotone" dataKey="avg_latency_ms" name="Avg Latency (ms)" stroke="#06B6D4" strokeWidth={2} />
                <Line type="monotone" dataKey="p95_latency_ms" name="P95 Latency (ms)" stroke="#F59E0B" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>

      {/* Accuracy vs model size */}
      <GlassCard>
        <h3 className="mb-1 text-sm font-semibold text-slate-100">Accuracy & Latency vs Model</h3>
        <p className="mb-3 text-[11px] text-slate-400">Evaluated across Whisper tiny / base / small / medium</p>
        {byModel.length === 0 ? empty : (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byModel}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="whisper_model" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="avg_accuracy_percent" name="Accuracy (%)" fill="#22C55E" radius={[4, 4, 0, 0]} />
                <Bar dataKey="avg_latency_ms" name="Avg Latency (ms)" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>

      {/* CPU vs participant count */}
      <GlassCard>
        <h3 className="mb-1 text-sm font-semibold text-slate-100">CPU Utilization vs Participants</h3>
        <p className="mb-3 text-[11px] text-slate-400">Measured host CPU load (%)</p>
        {byCount.length === 0 ? empty : (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="participant_count" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="avg_cpu_percent" name="CPU (%)" fill="#6366F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>

      {/* RAM vs participant count */}
      <GlassCard>
        <h3 className="mb-1 text-sm font-semibold text-slate-100">RAM Consumption vs Participants</h3>
        <p className="mb-3 text-[11px] text-slate-400">Memory footprint (MB)</p>
        {byCount.length === 0 ? empty : (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={byCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="participant_count" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
                <Line type="monotone" dataKey="avg_ram_mb" name="RAM (MB)" stroke="#06B6D4" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>

      {/* GPU vs participant count */}
      <GlassCard>
        <h3 className="mb-1 text-sm font-semibold text-slate-100">GPU Utilization vs Participants</h3>
        <p className="mb-3 text-[11px] text-slate-400">CUDA GPU % when available</p>
        {byCount.length === 0 ? empty : (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="participant_count" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="avg_gpu_percent" name="GPU (%)" fill="#A855F7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>

      {/* Packet loss vs participant count */}
      <GlassCard>
        <h3 className="mb-1 text-sm font-semibold text-slate-100">Packet Loss vs Participants</h3>
        <p className="mb-3 text-[11px] text-slate-400">Measured RTP packet loss (%)</p>
        {byCount.length === 0 ? empty : (
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={byCount}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="participant_count" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} />
                <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
                <Line type="monotone" dataKey="avg_packet_loss_percent" name="Packet Loss (%)" stroke="#EF4444" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
