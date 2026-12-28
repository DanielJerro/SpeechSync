"use client";

import React, { useEffect, useRef } from "react";
import { Crown, Mic, MicOff, Signal, WifiOff } from "lucide-react";
import type { ParticipantRecord } from "@/types/speechsync";
import type { GaleneRemoteStream } from "@/services/galeneProtocol";

interface ParticipantGridProps {
  participants: ParticipantRecord[];
  localParticipantId: string | null;
  localLevel: number;
  remoteStreams: GaleneRemoteStream[];
  audioLevels: Record<string, { level: number; speaking: boolean }>;
  activeSpeakerName: string | null;
}

function RemoteAudioElement({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}

export function ParticipantGrid({
  participants,
  localParticipantId,
  localLevel,
  remoteStreams,
  audioLevels,
  activeSpeakerName,
}: ParticipantGridProps) {
  const activeList = participants.filter((p) => p.connection_status !== "disconnected" && !p.left_at);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Participants ({activeList.length})
        </h2>
        <span className="text-[11px] text-slate-500">Real-time Audio Tracks</span>
      </div>

      {activeList.length === 0 ? (
        <div className="glass-card rounded-2xl p-6 text-center text-xs text-slate-400">
          Waiting for participants to join...
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {activeList.map((p) => {
            const isLocal = p.id === localParticipantId;
            const live = audioLevels[p.id];
            const level = isLocal ? localLevel : (live?.level ?? p.audio_level ?? 0);
            const isSpeaking =
              !p.is_muted &&
              (level > 0.08 || live?.speaking || (activeSpeakerName && activeSpeakerName === p.name));
            const initials = p.name
              .split(" ")
              .map((w) => w[0])
              .join("")
              .slice(0, 2)
              .toUpperCase();

            return (
              <div
                key={p.id}
                className={`glass-card relative flex flex-col justify-between rounded-2xl p-3.5 transition-all ${
                  isSpeaking ? "active-speaker-glow border-indigo-400/60" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 overflow-hidden">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                        isSpeaking ? "mic-pulse" : ""
                      }`}
                      style={{ backgroundColor: p.avatar_color || "#6366F1" }}
                    >
                      {initials || "P"}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-slate-100">{p.name}</span>
                        {p.role === "host" ? (
                          <span title="Host" className="text-amber-400">
                            <Crown className="h-3 w-3" />
                          </span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                        {p.connection_status === "connected" ? (
                          <Signal className="h-3 w-3 text-emerald-400" />
                        ) : (
                          <WifiOff className="h-3 w-3 text-amber-400" />
                        )}
                        <span className="capitalize">{p.connection_quality || "good"}</span>
                        {isLocal ? <span className="text-cyan-400">• You</span> : null}
                      </div>
                    </div>
                  </div>

                  <div
                    className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                      p.is_muted
                        ? "bg-rose-500/15 text-rose-400"
                        : isSpeaking
                          ? "bg-emerald-500/20 text-emerald-400"
                          : "bg-slate-800/80 text-slate-400"
                    }`}
                  >
                    {p.is_muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                  </div>
                </div>

                {/* Audio activity level bar */}
                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-800/90">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, Math.round((p.is_muted ? 0 : level) * 100))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Hidden audio playback elements for remote Galène tracks */}
      {remoteStreams.map((rs) => (
        <RemoteAudioElement key={rs.streamId} stream={rs.mediaStream} />
      ))}
    </div>
  );
}
