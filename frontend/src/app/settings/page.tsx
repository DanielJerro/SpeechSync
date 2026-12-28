"use client";

import React, { useEffect, useState } from "react";
import { KeyRound, Save } from "lucide-react";
import { api } from "@/services/api";
import type { SystemSettings } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";
import { useToast } from "@/components/ui/ToastProvider";

export default function SettingsPage() {
  const { pushToast } = useToast();
  const [cfg, setCfg] = useState<SystemSettings | null>(null);
  const [saving, setSaving] = useState(false);

  // Operator Auth
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("speechsync-admin");
  const [authUser, setAuthUser] = useState<string | null>(null);

  useEffect(() => {
    api.getSettings().then(setCfg).catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg) return;
    setSaving(true);
    try {
      const updated = await api.updateSettings(cfg);
      setCfg(updated);
      pushToast("Settings Saved", "success", `Whisper: ${updated.whisper_model} (${updated.whisper_device})`);
    } catch (err) {
      pushToast("Save Failed", "error", err instanceof Error ? err.message : "Failed");
    } finally {
      setSaving(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.login(username, password);
      localStorage.setItem("speechsync_token", res.access_token);
      setAuthUser(`${res.user.full_name} (${res.user.role})`);
      pushToast("Authenticated", "success", `Signed in as ${res.user.username}`);
    } catch (err) {
      pushToast("Login Failed", "error", err instanceof Error ? err.message : "Invalid credentials");
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-50">Platform Settings</h1>
        <p className="text-sm text-slate-400">
          Configure Faster-Whisper model parameters, VAD chunking, Galène SFU URL, data retention, and operator auth.
        </p>
      </div>

      {cfg ? (
        <form onSubmit={handleSave}>
          <GlassCard className="space-y-4">
            <h2 className="text-base font-semibold text-slate-100">Faster-Whisper & Audio Pipeline</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-300">Whisper Model</label>
                <select
                  value={cfg.whisper_model}
                  onChange={(e) => setCfg({ ...cfg, whisper_model: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="tiny.en">tiny.en</option>
                  <option value="tiny">tiny</option>
                  <option value="base.en">base.en</option>
                  <option value="base">base</option>
                  <option value="small.en">small.en</option>
                  <option value="small">small</option>
                  <option value="medium">medium</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Compute Device</label>
                <select
                  value={cfg.whisper_device}
                  onChange={(e) => setCfg({ ...cfg, whisper_device: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="auto">Auto ({cfg.cuda_available ? "CUDA ready" : "CPU fallback"})</option>
                  <option value="cpu">CPU</option>
                  <option value="cuda">CUDA GPU</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Language</label>
                <input
                  type="text"
                  value={cfg.whisper_language}
                  onChange={(e) => setCfg({ ...cfg, whisper_language: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Beam Size (1–5)</label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={cfg.whisper_beam_size}
                  onChange={(e) => setCfg({ ...cfg, whisper_beam_size: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">VAD Mode</label>
                <select
                  value={cfg.whisper_vad_mode}
                  onChange={(e) => setCfg({ ...cfg, whisper_vad_mode: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                >
                  <option value="auto">Auto (WebRTC VAD + Fallback)</option>
                  <option value="webrtcvad">WebRTC VAD</option>
                  <option value="energy">Adaptive Energy + ZCR</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Chunk Duration (seconds)</label>
                <input
                  type="number"
                  step={0.5}
                  min={0.5}
                  max={10}
                  value={cfg.whisper_chunk_seconds}
                  onChange={(e) => setCfg({ ...cfg, whisper_chunk_seconds: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Partial Update Interval (ms)</label>
                <input
                  type="number"
                  step={100}
                  min={250}
                  max={3000}
                  value={cfg.whisper_update_interval_ms}
                  onChange={(e) => setCfg({ ...cfg, whisper_update_interval_ms: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Galène SFU URL</label>
                <input
                  type="text"
                  value={cfg.galene_url}
                  onChange={(e) => setCfg({ ...cfg, galene_url: e.target.value })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300">Data Retention (Days)</label>
                <input
                  type="number"
                  min={1}
                  max={3650}
                  value={cfg.retention_days}
                  onChange={(e) => setCfg({ ...cfg, retention_days: Number(e.target.value) })}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-6 pt-1 text-xs text-slate-300">
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={cfg.enable_diarization}
                  onChange={(e) => setCfg({ ...cfg, enable_diarization: e.target.checked })}
                />
                Enable mixed-stream speaker diarization fallback
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={cfg.require_recording_consent}
                  onChange={(e) => setCfg({ ...cfg, require_recording_consent: e.target.checked })}
                />
                Enforce recording consent policy
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? "Applying Configuration..." : "Save & Apply Settings"}</span>
            </button>
          </GlassCard>
        </form>
      ) : null}

      {/* Operator Auth */}
      <GlassCard>
        <div className="mb-3 flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-cyan-400" />
          <h2 className="text-base font-semibold text-slate-100">Operator Authentication (RBAC)</h2>
        </div>
        <form onSubmit={handleLogin} className="flex flex-wrap items-end gap-3">
          <div>
            <label className="block text-xs text-slate-400">Username</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mt-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
            />
          </div>
          <button
            type="submit"
            className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/25"
          >
            Sign In
          </button>
          {authUser ? <span className="text-xs text-emerald-400">Active: {authUser}</span> : null}
        </form>
      </GlassCard>
    </div>
  );
}
