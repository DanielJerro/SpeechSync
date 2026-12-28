"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Clock,
  Eye,
  FlaskConical,
  Mic,
  Radio,
  RefreshCw,
  ShieldCheck,
  Timer,
  Users,
} from "lucide-react";
import { api } from "@/services/api";
import type { AnalyticsOverview } from "@/types/speechsync";
import { KpiCard } from "@/components/ui/KpiCard";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Skeleton } from "@/components/ui/Skeleton";
import { OverviewCharts } from "@/components/dashboard/OverviewCharts";

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

export default function OverviewDashboardPage() {
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [demoPreview, setDemoPreview] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api.analyticsOverview();
      setAnalytics(data);
    } catch {
      // handled in UI
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 8000);
    return () => clearInterval(t);
  }, [load]);

  const kpis = analytics?.kpis;
  const meetings = analytics?.recent_meetings || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-50">SpeechSync AI Overview</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            Real-time multi-participant Galène SFU audio & Faster-Whisper speech intelligence telemetry.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setDemoPreview((d) => !d)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-medium transition ${
              demoPreview
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-900/70 text-slate-300 hover:border-slate-600"
            }`}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            <span>{demoPreview ? "Demo Preview Active" : "Preview Demo Charts"}</span>
          </button>

          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* 6 KPI Cards */}
      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <KpiCard
            label="Total Meetings"
            value={demoPreview ? 24 : (kpis?.total_meetings ?? 0)}
            subtitle={demoPreview ? "Demo sample" : "Stored in database"}
            icon={<Mic className="h-5 w-5" />}
            accent="indigo"
          />
          <KpiCard
            label="Active Meetings"
            value={demoPreview ? 3 : (kpis?.active_meetings ?? 0)}
            subtitle="Live SFU or Demo rooms"
            icon={<Radio className="h-5 w-5" />}
            accent="cyan"
          />
          <KpiCard
            label="Total Participants"
            value={demoPreview ? 148 : (kpis?.total_participants ?? 0)}
            subtitle="5–10 per room target"
            icon={<Users className="h-5 w-5" />}
            accent="indigo"
          />
          <KpiCard
            label="Transcribed Minutes"
            value={demoPreview ? 412.5 : (kpis?.total_transcribed_minutes ?? 0)}
            suffix="m"
            subtitle="Cumulative meeting time"
            icon={<Clock className="h-5 w-5" />}
            accent="emerald"
          />
          <KpiCard
            label="Avg Accuracy"
            value={demoPreview ? 95.4 : (kpis?.avg_transcription_accuracy ?? null)}
            suffix={demoPreview || kpis?.avg_transcription_accuracy !== null ? "%" : ""}
            subtitle={demoPreview ? "Demo sample" : "From WER ground truth"}
            icon={<ShieldCheck className="h-5 w-5" />}
            accent="emerald"
          />
          <KpiCard
            label="Avg E2E Latency"
            value={demoPreview ? 418 : (kpis?.avg_end_to_end_latency_ms ?? null)}
            suffix={demoPreview || kpis?.avg_end_to_end_latency_ms !== null ? " ms" : ""}
            subtitle={demoPreview ? "Demo sample" : "Audio capture to UI"}
            icon={<Timer className="h-5 w-5" />}
            accent="amber"
          />
        </div>
      )}

      {/* 8 Visualizations */}
      <OverviewCharts analytics={analytics} demoPreview={demoPreview} />

      {/* Recent Meetings Table */}
      <GlassCard>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">Recent Meetings</h2>
            <p className="text-xs text-slate-400">Live and completed meetings tracked in SpeechSync AI</p>
          </div>
          <Link
            href="/meetings/create"
            className="rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 hover:bg-indigo-500/25"
          >
            + Create Meeting
          </Link>
        </div>

        {meetings.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-sm text-slate-400">
            No meetings recorded yet. Start a Live or Demo meeting from{" "}
            <Link href="/meetings/create" className="text-cyan-400 underline">
              Create Meeting
            </Link>
            .
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Meeting ID</th>
                  <th className="py-3 pr-4">Meeting Name</th>
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 pr-4">Participants</th>
                  <th className="py-3 pr-4">Duration</th>
                  <th className="py-3 pr-4">Transcription Status</th>
                  <th className="py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {meetings.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4 font-mono text-xs text-cyan-400">{m.id}</td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-100">{m.title}</div>
                      <div className="text-xs text-slate-400">
                        Host: {m.host_name} • {m.mode === "demo" ? "Demo Mode" : "Live SFU"}
                      </div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-400">
                      {new Date(m.created_at * 1000).toLocaleString()}
                    </td>
                    <td className="py-3 pr-4 text-slate-200">
                      {m.active_participants} / {m.max_participants}
                    </td>
                    <td className="py-3 pr-4 text-slate-300">{fmtDuration(m.duration_seconds)}</td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={m.transcription_status}
                        variant={
                          m.transcription_status === "active"
                            ? "green"
                            : m.transcription_status === "demo"
                              ? "amber"
                              : "slate"
                        }
                      />
                    </td>
                    <td className="py-3 text-right">
                      <Link
                        href={`/meeting/${m.id}?name=${encodeURIComponent(m.host_name)}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/70 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-indigo-500/40 hover:text-white"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Details</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </div>
  );
}
