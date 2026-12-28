"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { api } from "@/services/api";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

type SystemStatusPayload = Awaited<ReturnType<typeof api.systemStatus>>;

export default function SystemMonitoringPage() {
  const [status, setStatus] = useState<SystemStatusPayload | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await api.systemStatus();
      setStatus(s);
    } catch {
      setStatus(null);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), 5000);
    return () => clearInterval(timer);
  }, [load]);

  const services = [
    {
      name: "Backend FastAPI",
      ok: status?.backend.status === "healthy",
      warn: false,
      detail: status ? `Active WS clients: ${status.backend.active_ws_clients}` : "Unreachable",
    },
    {
      name: "Galène SFU",
      ok: Boolean(status?.galene.connected),
      warn: Boolean(status && !status.galene.connected),
      detail: status?.galene.connected ? status.galene.url : status?.galene.error || "Disconnected",
    },
    {
      name: "WebRTC Audio Streams",
      ok: Boolean(status),
      warn: false,
      detail: `${status?.webrtc.active_audio_streams ?? 0} active stream(s) • Failed: ${status?.galene.failed_connections ?? 0}`,
    },
    {
      name: "WebSocket Hub",
      ok: status?.websocket.status === "healthy",
      warn: false,
      detail: `${status?.websocket.active_connections ?? 0} active connection(s)`,
    },
    {
      name: "Faster-Whisper Engine",
      ok: Boolean(status?.faster_whisper.ready),
      warn: Boolean(status && !status.faster_whisper.ready),
      detail: status?.faster_whisper.ready
        ? `${status.faster_whisper.model} (${status.faster_whisper.device}/${status.faster_whisper.compute_type})`
        : status?.faster_whisper.error || "Unavailable",
    },
    {
      name: "Database (SQLite / PG)",
      ok: Boolean(status?.database.connected),
      warn: false,
      detail: status?.database.engine || "Checking",
    },
    {
      name: "Redis Cache",
      ok: Boolean(status?.redis.connected),
      warn: Boolean(status && !status.redis.connected),
      detail: status?.redis.connected ? status.redis.url : `Mode: ${status?.redis.mode || "in-memory-fallback"}`,
    },
    {
      name: "GPU (CUDA)",
      ok: Boolean(status?.host.gpu),
      warn: Boolean(status && !status.host.gpu),
      detail: status?.host.gpu
        ? `${status.host.gpu.name} (${status.host.gpu.gpu_percent}%, ${status.host.gpu.vram_used_mb}/${status.host.gpu.vram_total_mb} MB)`
        : "No CUDA GPU active (CPU fallback)",
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">System Monitoring</h1>
          <p className="text-sm text-slate-400">Live health telemetry across Galène SFU, Faster-Whisper, WebRTC, and host compute.</p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Now
        </button>
      </div>

      {/* Health Indicators Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {services.map((svc) => (
          <GlassCard key={svc.name}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-200">{svc.name}</span>
              <StatusBadge
                label={svc.ok ? "Healthy" : svc.warn ? "Degraded" : "Offline"}
                variant={svc.ok ? "green" : svc.warn ? "amber" : "red"}
              />
            </div>
            <p className="mt-2 truncate text-xs text-slate-400" title={svc.detail}>
              {svc.detail}
            </p>
          </GlassCard>
        ))}
      </div>

      {/* Host Load Summary */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <GlassCard>
          <div className="text-xs text-slate-400">CPU Load</div>
          <div className="mt-1 text-2xl font-bold text-indigo-400">{status?.host.cpu_percent ?? 0}%</div>
        </GlassCard>
        <GlassCard>
          <div className="text-xs text-slate-400">Memory Usage</div>
          <div className="mt-1 text-2xl font-bold text-cyan-400">
            {status?.host.ram_percent ?? 0}% ({Math.round(status?.host.ram_mb ?? 0)} MB)
          </div>
        </GlassCard>
        <GlassCard>
          <div className="text-xs text-slate-400">Worker Queue & Completed Jobs</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400">
            {status?.worker.queue_depth ?? 0} queued / {status?.worker.jobs_completed ?? 0} done
          </div>
        </GlassCard>
      </div>

      {/* Error & System Logs */}
      <GlassCard>
        <h2 className="mb-3 text-base font-semibold text-slate-100">System & Error Logs</h2>
        <div className="max-h-72 space-y-2 overflow-y-auto pr-1 font-mono text-xs">
          {(status?.logs || []).length === 0 ? (
            <div className="text-slate-500">No log entries recorded yet.</div>
          ) : (
            status?.logs.map((log) => (
              <div
                key={log.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-900/60 px-3 py-2"
              >
                <div className="min-w-0">
                  <span
                    className={`mr-2 font-bold ${
                      log.level === "ERROR"
                        ? "text-rose-400"
                        : log.level === "WARN"
                          ? "text-amber-400"
                          : "text-cyan-400"
                    }`}
                  >
                    [{log.level}]
                  </span>
                  <span className="mr-2 text-indigo-300">{log.service}:</span>
                  <span className="text-slate-200">{log.message}</span>
                  {log.details ? <div className="mt-0.5 text-[11px] text-slate-400">{log.details}</div> : null}
                </div>
                <span className="shrink-0 text-[10px] text-slate-500">
                  {new Date(log.created_at * 1000).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      </GlassCard>
    </div>
  );
}
