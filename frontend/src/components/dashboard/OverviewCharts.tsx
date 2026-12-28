"use client";

import React from "react";
import {
  Area,
  AreaChart,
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
import type { AnalyticsOverview } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";

interface OverviewChartsProps {
  analytics: AnalyticsOverview | null;
  demoPreview: boolean;
}

const DEMO_SERIES = [
  { label: "10:00", audioStreams: 5, participants: 5, accuracy: 95.4, latency: 380, packetLoss: 0.08, cpu: 28, ram: 42, gpu: 34 },
  { label: "10:05", audioStreams: 6, participants: 6, accuracy: 95.8, latency: 405, packetLoss: 0.11, cpu: 33, ram: 44, gpu: 39 },
  { label: "10:10", audioStreams: 8, participants: 8, accuracy: 95.2, latency: 445, packetLoss: 0.15, cpu: 41, ram: 47, gpu: 46 },
  { label: "10:15", audioStreams: 10, participants: 10, accuracy: 94.9, latency: 490, packetLoss: 0.19, cpu: 48, ram: 51, gpu: 54 },
  { label: "10:20", audioStreams: 8, participants: 8, accuracy: 95.7, latency: 425, packetLoss: 0.09, cpu: 37, ram: 48, gpu: 42 },
];

const DEMO_DAILY = [
  { day: "Mon", segments: 142 },
  { day: "Tue", segments: 218 },
  { day: "Wed", segments: 185 },
  { day: "Thu", segments: 290 },
  { day: "Fri", segments: 340 },
];

function ChartBox({ title, subtitle, badge, children }: { title: string; subtitle: string; badge?: string; children: React.ReactNode }) {
  return (
    <GlassCard className="flex flex-col">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          <p className="text-[11px] text-slate-400">{subtitle}</p>
        </div>
        {badge ? (
          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300">
            {badge}
          </span>
        ) : null}
      </div>
      <div className="h-48 w-full">{children}</div>
    </GlassCard>
  );
}

export function OverviewCharts({ analytics, demoPreview }: OverviewChartsProps) {
  const realSeries = (analytics?.series || []).map((s) => ({
    label: new Date(s.timestamp * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    audioStreams: s.audio_streaming_active ? Math.max(1, s.connected_participants) : 0,
    participants: s.connected_participants,
    accuracy: s.wer_percent !== null && s.wer_percent !== undefined ? Number((100 - s.wer_percent).toFixed(1)) : null,
    latency: s.avg_latency_ms ?? 0,
    packetLoss: s.packet_loss_percent ?? 0,
    cpu: s.cpu_percent,
    ram: s.ram_percent,
    gpu: s.gpu_percent ?? 0,
  }));

  const chartData = demoPreview ? DEMO_SERIES : realSeries;
  const dailyData = demoPreview ? DEMO_DAILY : analytics?.kpis.daily_volume || [];
  const badge = demoPreview ? "DEMO PREVIEW" : undefined;

  const emptyPlaceholder = (
    <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-800 text-xs text-slate-500">
      No measured telemetry yet — run a live meeting or toggle Demo Preview.
    </div>
  );

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      {/* 1. Live audio stream activity */}
      <ChartBox title="Live Audio Stream Activity" subtitle="Active participant audio tracks" badge={badge}>
        {chartData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Area type="monotone" dataKey="audioStreams" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.25} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </ChartBox>

      {/* 2. Participant connection statistics */}
      <ChartBox title="Participant Connections" subtitle="Simultaneous connected users" badge={badge}>
        {chartData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="participants" fill="#6366F1" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartBox>

      {/* 3. Transcription accuracy over time */}
      <ChartBox title="Transcription Accuracy" subtitle="100% - WER over evaluated runs" badge={badge}>
        {chartData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
              <YAxis domain={[80, 100]} stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Line type="monotone" dataKey="accuracy" stroke="#22C55E" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </ChartBox>

      {/* 4. Average latency trend */}
      <ChartBox title="Average Latency Trend" subtitle="End-to-end audio-to-text (ms)" badge={badge}>
        {chartData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Line type="monotone" dataKey="latency" stroke="#F59E0B" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </ChartBox>

      {/* 5. Audio packet loss monitoring */}
      <ChartBox title="Audio Packet Loss" subtitle="WebRTC inbound RTP loss (%)" badge={badge}>
        {chartData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Area type="monotone" dataKey="packetLoss" stroke="#EF4444" fill="#EF4444" fillOpacity={0.2} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </ChartBox>

      {/* 6. CPU and RAM utilization */}
      <ChartBox title="CPU & RAM Utilization" subtitle="Host compute load (%)" badge={badge}>
        {chartData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
              <YAxis domain={[0, 100]} stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Line type="monotone" dataKey="cpu" name="CPU %" stroke="#6366F1" strokeWidth={2} dot={false} />
              <Line type="monotone" dataKey="ram" name="RAM %" stroke="#06B6D4" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </ChartBox>

      {/* 7. GPU utilization */}
      <ChartBox title="GPU Utilization" subtitle={analytics?.kpis.gpu_info?.name || "CUDA / Fallback telemetry"} badge={badge}>
        {chartData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="label" stroke="#64748b" fontSize={10} />
              <YAxis domain={[0, 100]} stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Area type="monotone" dataKey="gpu" stroke="#A855F7" fill="#A855F7" fillOpacity={0.22} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </ChartBox>

      {/* 8. Daily transcription volume */}
      <ChartBox title="Daily Transcription Volume" subtitle="Finalized transcript segments per day" badge={badge}>
        {dailyData.length === 0 ? emptyPlaceholder : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dailyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
              <XAxis dataKey="day" stroke="#64748b" fontSize={10} />
              <YAxis stroke="#64748b" fontSize={10} />
              <Tooltip contentStyle={{ background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 12 }} />
              <Bar dataKey="segments" fill="#22C55E" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartBox>
    </div>
  );
}
