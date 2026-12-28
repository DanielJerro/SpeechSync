"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bot,
  Clock,
  FileText,
  FlaskConical,
  MessageSquare,
  Radio,
  Sparkles,
  Users,
} from "lucide-react";
import { API_URL, GALENE_URL, WS_URL, api } from "@/services/api";
import {
  GaleneRoomClient,
  type GaleneConnectionState,
  type GaleneRemoteStream,
} from "@/services/galeneProtocol";
import { collectPeerAudioStats } from "@/services/webrtcStats";
import { useMeetingSocket } from "@/hooks/useMeetingSocket";
import { useToast } from "@/components/ui/ToastProvider";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { GlassCard } from "@/components/ui/GlassCard";
import { ParticipantGrid } from "@/components/meeting/ParticipantGrid";
import { AudioWaveform } from "@/components/meeting/AudioWaveform";
import { TranscriptPanel } from "@/components/meeting/TranscriptPanel";
import { AiAssistantPanel } from "@/components/meeting/AiAssistantPanel";
import { MeetingChatPanel } from "@/components/meeting/MeetingChatPanel";
import { MeetingToolbar } from "@/components/meeting/MeetingToolbar";

function fmtTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export default function LiveMeetingRoomPage() {
  const params = useParams<{ id: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { pushToast } = useToast();
  const meetingId = params.id;

  const initialName = searchParams.get("name")?.trim() || "";
  const [participantName, setParticipantName] = useState(initialName);
  const [joined, setJoined] = useState(Boolean(initialName));
  const [participantId, setParticipantId] = useState<string | null>(null);

  const { meeting, setMeeting, transcripts, chatMessages, wsConnected, audioLevels, sendWs } =
    useMeetingSocket(meetingId);

  const [durationSec, setDurationSec] = useState(0);
  const [rightTab, setRightTab] = useState<"transcript" | "assistant" | "chat">("transcript");
  const [unreadChat, setUnreadChat] = useState(0);
  const [copied, setCopied] = useState(false);

  // Audio + Galène WebRTC state
  const [galeneState, setGaleneState] = useState<GaleneConnectionState>("disconnected");
  const [galeneError, setGaleneError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<GaleneRemoteStream[]>([]);
  const [muted, setMuted] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState(searchParams.get("device") || "");
  const [localLevel, setLocalLevel] = useState(0);
  const [screenSharing, setScreenSharing] = useState(false);
  const [directMicStt, setDirectMicStt] = useState(false);

  const galeneRef = useRef<GaleneRoomClient | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const pcmWsRef = useRef<WebSocket | null>(null);
  const pcmProcRef = useRef<{ ctx: AudioContext; node: ScriptProcessorNode } | null>(null);
  const prevBytesRef = useRef(new Map<string, { bytes: number; ts: number }>());

  useEffect(() => {
    if (meeting) setDurationSec(meeting.duration_seconds);
  }, [meeting?.id]);

  useEffect(() => {
    if (!meeting || meeting.status === "ended") return;
    const t = setInterval(() => setDurationSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [meeting?.status]);

  useEffect(() => {
    if (rightTab !== "chat" && chatMessages.length > 0) {
      setUnreadChat((c) => c + 1);
    }
  }, [chatMessages.length]);

  useEffect(() => {
    if (rightTab === "chat") setUnreadChat(0);
  }, [rightTab]);

  const activeSpeaker = useMemo(() => {
    const finals = transcripts.filter((s) => Boolean(s.is_final));
    if (finals.length > 0) return finals[finals.length - 1].speaker_name;
    return null;
  }, [transcripts]);

  const acquireMic = useCallback(
    async (deviceId?: string) => {
      if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
      try {
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: deviceId ? { deviceId: { exact: deviceId } } : true,
          video: false,
        });
        localStreamRef.current = stream;
        const devs = await navigator.mediaDevices.enumerateDevices();
        setDevices(devs.filter((d) => d.kind === "audioinput"));

        // Real Web Audio AnalyserNode level meter
        const ctx = new AudioContext();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        const arr = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!localStreamRef.current) return;
          analyser.getByteFrequencyData(arr);
          const avg = arr.reduce((a, b) => a + b, 0) / arr.length / 255;
          const level = Number(Math.min(1, avg * 2.4).toFixed(2));
          setLocalLevel(level);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        return stream;
      } catch (err) {
        setGaleneError(err instanceof Error ? err.message : "Microphone unavailable");
        return null;
      }
    },
    []
  );

  // Join meeting & connect Galène in Live Mode
  useEffect(() => {
    if (!joined || !participantName.trim()) return;
    let active = true;

    async function connectRoom() {
      try {
        const res = await api.joinMeeting(meetingId, { participant_name: participantName.trim() });
        if (!active) return;
        setParticipantId(res.participant.id);
        setMeeting(res.meeting);

        const stream = await acquireMic(selectedDeviceId || undefined);
        if (!active) return;

        if (res.meeting.mode === "live") {
          const client = new GaleneRoomClient(
            {
              galeneUrl: GALENE_URL,
              statusProxyUrl: `${API_URL}/api/meetings/galene/status/${encodeURIComponent(res.meeting.galene_group)}`,
              group: res.meeting.galene_group,
              username: participantName.trim(),
            },
            {
              onStateChange: (state, detail) => {
                setGaleneState(state);
                if (state === "error" || state === "disconnected") {
                  if (detail) setGaleneError(detail);
                } else {
                  setGaleneError(null);
                }
              },
              onUsersChange: () => {},
              onRemoteAudioStream: (rs) => {
                setRemoteStreams((prev) =>
                  prev.some((x) => x.streamId === rs.streamId) ? prev : [...prev, rs]
                );
              },
              onRemoteStreamClosed: (streamId) => {
                setRemoteStreams((prev) => prev.filter((x) => x.streamId !== streamId));
              },
              onServerError: (msg) => setGaleneError(msg),
            }
          );
          galeneRef.current = client;
          if (stream) await client.publishLocalAudio(stream);
          await client.connect();
        }
      } catch (err) {
        pushToast("Join Failed", "error", err instanceof Error ? err.message : "Could not join room");
      }
    }

    void connectRoom();

    const statsInterval = setInterval(async () => {
      const pcs = galeneRef.current?.getPeerConnections() || [];
      if (pcs.length === 0) return;
      const stats = await collectPeerAudioStats(pcs, prevBytesRef.current);
      sendWs("metrics.sample", {
        connected_participants: meeting?.active_participants || 1,
        audio_streaming_active: true,
        packet_loss_percent: stats.packetLossPercent,
        jitter_ms: stats.jitterMs,
        bitrate_kbps: stats.bitrateKbps,
        source: "webrtc-getstats",
      });
    }, 5000);

    return () => {
      active = false;
      clearInterval(statsInterval);
      galeneRef.current?.disconnect();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcmWsRef.current?.close();
      pcmProcRef.current?.ctx.close().catch(() => {});
    };
  }, [joined, meetingId]);

  const toggleMute = async () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    if (participantId) {
      await api.updateParticipant(meetingId, participantId, { is_muted: nextMuted });
    }
  };

  const toggleDirectMicStt = async () => {
    if (directMicStt) {
      pcmWsRef.current?.send("flush");
      pcmWsRef.current?.close();
      pcmWsRef.current = null;
      pcmProcRef.current?.ctx.close().catch(() => {});
      pcmProcRef.current = null;
      setDirectMicStt(false);
      pushToast("Mic STT Stopped", "info");
      return;
    }
    const stream = localStreamRef.current || (await acquireMic(selectedDeviceId || undefined));
    if (!stream) {
      pushToast("No Microphone", "error", "Allow microphone access first.");
      return;
    }
    const ctx = new AudioContext({ sampleRate: 16000 });
    const src = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const ws = new WebSocket(
      `${WS_URL}/ws/pcm/${encodeURIComponent(meetingId)}?speaker_name=${encodeURIComponent(
        participantName || "Host"
      )}&speaker_id=${encodeURIComponent(participantId || "local")}&sample_rate=${ctx.sampleRate}`
    );
    ws.binaryType = "arraybuffer";
    ws.onopen = () => {
      src.connect(proc);
      proc.connect(ctx.destination);
      setDirectMicStt(true);
      pushToast("Live Mic -> Faster-Whisper Active", "success", "Speak into your microphone.");
    };
    proc.onaudioprocess = (ev) => {
      if (ws.readyState !== WebSocket.OPEN || muted) return;
      const f32 = ev.inputBuffer.getChannelData(0);
      const i16 = new Int16Array(f32.length);
      for (let i = 0; i < f32.length; i++) {
        const s = Math.max(-1, Math.min(1, f32[i]));
        i16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      ws.send(i16.buffer);
    };
    pcmWsRef.current = ws;
    pcmProcRef.current = { ctx, node: proc };
  };

  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenSharing(false);
      return;
    }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      pushToast("Screen Share Unavailable", "error", "Browser does not support getDisplayMedia.");
      return;
    }
    try {
      const ds = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      screenStreamRef.current = ds;
      setScreenSharing(true);
      ds.getVideoTracks()[0].onended = () => setScreenSharing(false);
      pushToast("Screen Sharing Started", "success");
    } catch {
      pushToast("Screen Share Cancelled", "info");
    }
  };

  const toggleRecording = async () => {
    if (!meeting) return;
    try {
      if (meeting.recording_active) {
        const res = await api.stopRecording(meetingId);
        setMeeting(res.meeting);
        pushToast("Recording Stopped", "info");
      } else {
        const res = await api.startRecording(meetingId);
        setMeeting(res.meeting);
        pushToast("Recording Active", "success");
      }
    } catch (err) {
      pushToast("Recording Error", "error", err instanceof Error ? err.message : "Failed");
    }
  };

  const toggleDemoMode = async () => {
    if (!meeting) return;
    if (meeting.demo_mode) {
      await api.stopDemo(meetingId);
      pushToast("Demo Mode Stopped", "info");
    } else {
      await api.startDemo(meetingId);
      pushToast("Demo Mode Started", "success", "Streaming simulated 5-participant transcripts.");
    }
  };

  const handleLeave = async () => {
    if (participantId) {
      await api.leaveMeeting(meetingId, participantId).catch(() => {});
    }
    galeneRef.current?.disconnect();
    router.push("/");
  };

  if (!joined) {
    return (
      <div className="mx-auto max-w-md pt-12">
        <GlassCard>
          <h1 className="text-lg font-bold text-slate-100">Join Meeting {meetingId}</h1>
          <p className="mt-1 text-xs text-slate-400">Enter your display name to join audio and transcription.</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (participantName.trim()) setJoined(true);
            }}
            className="mt-4 space-y-3"
          >
            <input
              type="text"
              required
              value={participantName}
              onChange={(e) => setParticipantName(e.target.value)}
              placeholder="Your name"
              className="w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              Enter Meeting Room
            </button>
          </form>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Top Status Strip */}
      <GlassCard className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-50">{meeting?.title || meetingId}</h1>
              <StatusBadge
                label={meeting?.demo_mode ? "DEMO MODE" : "LIVE MODE"}
                variant={meeting?.demo_mode ? "amber" : "cyan"}
              />
              {meeting?.recording_active ? <StatusBadge label="REC" variant="red" pulse /> : null}
            </div>
            <p className="text-xs text-slate-400">Room ID: {meetingId}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5 font-mono text-xs text-slate-200">
            <Clock className="h-3.5 w-3.5 text-cyan-400" />
            {fmtTimer(durationSec)}
          </div>
          <div className="flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs text-slate-200">
            <Users className="h-3.5 w-3.5 text-indigo-400" />
            {meeting?.active_participants || 0} / {meeting?.max_participants || 10}
          </div>
          <StatusBadge
            label={wsConnected ? "WS Live" : "WS Reconnecting"}
            variant={wsConnected ? "green" : "amber"}
          />
          <StatusBadge
            label={`Galène: ${galeneState}`}
            variant={galeneState === "connected" ? "green" : "amber"}
          />
        </div>
      </GlassCard>

      {galeneError && !meeting?.demo_mode ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>
              Galène SFU unavailable ({galeneError}). You can stream your microphone directly to Faster-Whisper or enable Demo Mode.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleDirectMicStt()}
              className="rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
            >
              {directMicStt ? "Stop Mic -> Whisper" : "Stream Mic -> Whisper"}
            </button>
            <button
              type="button"
              onClick={() => void toggleDemoMode()}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              Enable Demo Mode
            </button>
          </div>
        </div>
      ) : null}

      {/* 3-Column Live Meeting Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* LEFT SECTION: Participant Cards (5-10) */}
        <div className="lg:col-span-3">
          <GlassCard className="h-[580px] overflow-y-auto">
            <ParticipantGrid
              participants={meeting?.participants || []}
              localParticipantId={participantId}
              localLevel={localLevel}
              remoteStreams={remoteStreams}
              audioLevels={audioLevels}
              activeSpeakerName={activeSpeaker}
            />
          </GlassCard>
        </div>

        {/* CENTER SECTION: Live Audio Waveform & Active Speaker */}
        <div className="lg:col-span-5">
          <GlassCard className="flex h-[580px] flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-cyan-400" />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live Audio Stream Monitor
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void toggleDirectMicStt()}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                    directMicStt
                      ? "border-emerald-500/40 bg-emerald-500/20 text-emerald-300"
                      : "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {directMicStt ? "Mic STT: ON" : "Direct Mic STT"}
                </button>
                <button
                  type="button"
                  onClick={() => void toggleDemoMode()}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium ${
                    meeting?.demo_mode
                      ? "border-amber-500/40 bg-amber-500/20 text-amber-300"
                      : "border-slate-700 bg-slate-900/70 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <FlaskConical className="h-3 w-3" />
                  {meeting?.demo_mode ? "Stop Demo" : "Demo"}
                </button>
              </div>
            </div>

            <AudioWaveform
              level={meeting?.demo_mode ? 0.62 : localLevel}
              active={Boolean(meeting?.demo_mode || directMicStt || (!muted && localLevel > 0.05))}
              label={
                activeSpeaker
                  ? `Latest Speech Track: ${activeSpeaker}`
                  : meeting?.demo_mode
                    ? "Simulated 5-Participant Demo Stream"
                    : "Listening for WebRTC / Microphone Audio..."
              }
            />

            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="text-[11px] text-slate-400">Segments</div>
                <div className="mt-1 text-lg font-bold text-slate-100">{transcripts.length}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="text-[11px] text-slate-400">Language</div>
                <div className="mt-1 text-lg font-bold uppercase text-cyan-400">{meeting?.language || "en"}</div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div className="text-[11px] text-slate-400">Active Speaker</div>
                <div className="mt-1 truncate text-xs font-semibold text-emerald-400">
                  {activeSpeaker || "Idle"}
                </div>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* RIGHT SECTION: Live Transcription / AI Assistant / Meeting Chatbox */}
        <div className="lg:col-span-4">
          <GlassCard className="flex h-[580px] flex-col">
            <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl bg-slate-900/80 p-1">
              <button
                type="button"
                onClick={() => setRightTab("transcript")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                  rightTab === "transcript" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Transcript</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab("assistant")}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                  rightTab === "assistant" ? "bg-cyan-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Bot className="h-3.5 w-3.5" />
                <span>AI Assistant</span>
              </button>
              <button
                type="button"
                onClick={() => setRightTab("chat")}
                className={`relative flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition ${
                  rightTab === "chat" ? "bg-indigo-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Chat</span>
                {unreadChat > 0 ? (
                  <span className="rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{unreadChat}</span>
                ) : null}
              </button>
            </div>

            <div className="min-h-0 flex-1">
              {rightTab === "transcript" ? (
                <TranscriptPanel meetingId={meetingId} transcripts={transcripts} />
              ) : rightTab === "assistant" ? (
                <AiAssistantPanel meetingId={meetingId} />
              ) : (
                <MeetingChatPanel
                  messages={chatMessages}
                  senderName={participantName || "Participant"}
                  onSend={(msg) =>
                    sendWs("chat.send", {
                      sender_id: participantId || "local",
                      sender_name: participantName || "Participant",
                      message: msg,
                    })
                  }
                />
              )}
            </div>
          </GlassCard>
        </div>
      </div>

      {/* Bottom Toolbar */}
      <MeetingToolbar
        muted={muted}
        onToggleMute={() => void toggleMute()}
        devices={devices}
        selectedDeviceId={selectedDeviceId}
        onDeviceChange={(id) => {
          setSelectedDeviceId(id);
          void acquireMic(id);
        }}
        screenSharing={screenSharing}
        onToggleScreenShare={() => void toggleScreenShare()}
        recording={Boolean(meeting?.recording_active)}
        onToggleRecording={() => void toggleRecording()}
        copied={copied}
        onCopyInvite={() => {
          void navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
          pushToast("Meeting Link Copied", "info");
        }}
        onLeave={() => void handleLeave()}
      />

      {/* Floating AI Assistant Quick Button */}
      <button
        type="button"
        onClick={() => setRightTab("assistant")}
        title="Open AI Meeting Assistant"
        className="fixed bottom-20 right-6 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-cyan-500 text-white shadow-xl shadow-cyan-500/30 transition hover:scale-105"
      >
        <Sparkles className="h-5 w-5" />
      </button>
    </div>
  );
}
