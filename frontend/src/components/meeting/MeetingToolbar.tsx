"use client";

import React from "react";
import {
  Check,
  CircleDot,
  Copy,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Settings2,
} from "lucide-react";

interface MeetingToolbarProps {
  muted: boolean;
  onToggleMute: () => void;
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  onDeviceChange: (id: string) => void;
  screenSharing: boolean;
  onToggleScreenShare: () => void;
  recording: boolean;
  onToggleRecording: () => void;
  copied: boolean;
  onCopyInvite: () => void;
  onLeave: () => void;
}

export function MeetingToolbar({
  muted,
  onToggleMute,
  devices,
  selectedDeviceId,
  onDeviceChange,
  screenSharing,
  onToggleScreenShare,
  recording,
  onToggleRecording,
  copied,
  onCopyInvite,
  onLeave,
}: MeetingToolbarProps) {
  return (
    <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={onToggleMute}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition ${
            muted
              ? "bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30"
              : "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40 hover:bg-emerald-500/30"
          }`}
        >
          {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          <span>{muted ? "Mic OFF" : "Mic ON"}</span>
        </button>

        <div className="flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-slate-900/80 px-2.5 py-1.5">
          <Settings2 className="h-3.5 w-3.5 text-slate-400" />
          <select
            value={selectedDeviceId}
            onChange={(e) => onDeviceChange(e.target.value)}
            className="max-w-[160px] bg-transparent text-xs text-slate-200 focus:outline-none"
          >
            {devices.length === 0 ? <option value="">Default Audio Device</option> : null}
            {devices.map((d, idx) => (
              <option key={d.deviceId || idx} value={d.deviceId} className="bg-slate-900">
                {d.label || `Audio Input ${idx + 1}`}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onToggleScreenShare}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
            screenSharing
              ? "border-cyan-500/50 bg-cyan-500/20 text-cyan-300"
              : "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
          }`}
        >
          <MonitorUp className="h-3.5 w-3.5" />
          <span>{screenSharing ? "Stop Share" : "Share Screen"}</span>
        </button>

        <button
          type="button"
          onClick={onToggleRecording}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
            recording
              ? "border-rose-500/50 bg-rose-500/20 text-rose-300"
              : "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
          }`}
        >
          <CircleDot className={`h-3.5 w-3.5 ${recording ? "animate-pulse text-rose-400" : ""}`} />
          <span>{recording ? "Stop Recording" : "Record"}</span>
        </button>
      </div>

      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onCopyInvite}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? "Copied" : "Copy Invite"}</span>
        </button>

        <button
          type="button"
          onClick={onLeave}
          className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
        >
          <PhoneOff className="h-3.5 w-3.5" />
          <span>Leave Meeting</span>
        </button>
      </div>
    </div>
  );
}
