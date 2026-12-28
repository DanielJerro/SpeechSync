"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, FlaskConical, Lock, Mic, Play, Radio, ShieldCheck, Users } from "lucide-react";
import { api } from "@/services/api";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";

export default function CreateMeetingPage() {
  const router = useRouter();
  const { pushToast } = useToast();

  const [title, setTitle] = useState("Galène Multi-Speaker Audio Sync");
  const [description, setDescription] = useState("Real-time 5–10 participant speech recognition evaluation");
  const [hostName, setHostName] = useState("Daniel");
  const [maxParticipants, setMaxParticipants] = useState(10);
  const [language, setLanguage] = useState("en");
  const [privacy, setPrivacy] = useState<"public" | "private">("public");
  const [roomPassword, setRoomPassword] = useState("");
  const [mode, setMode] = useState<"live" | "demo">("live");
  const [invitesRaw, setInvitesRaw] = useState("alice@team.local, bob@team.local");
  const [recordingConsent, setRecordingConsent] = useState(true);

  const [micPermission, setMicPermission] = useState<"unknown" | "granted" | "denied">("unknown");
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");

  const [createdMeetingId, setCreatedMeetingId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const checkMicrophone = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      setMicPermission("granted");
      const devs = await navigator.mediaDevices.enumerateDevices();
      const inputs = devs.filter((d) => d.kind === "audioinput");
      setAudioDevices(inputs);
      if (inputs[0] && !selectedDeviceId) setSelectedDeviceId(inputs[0].deviceId);
      pushToast("Microphone Ready", "success", `${inputs.length} audio input device(s) detected.`);
    } catch {
      setMicPermission("denied");
      pushToast("Microphone Blocked", "error", "Grant browser microphone access or use Demo Mode.");
    }
  };

  useEffect(() => {
    if (typeof navigator !== "undefined" && navigator.mediaDevices?.enumerateDevices) {
      navigator.mediaDevices.enumerateDevices().then((devs) => {
        const inputs = devs.filter((d) => d.kind === "audioinput");
        setAudioDevices(inputs);
        if (inputs[0]) setSelectedDeviceId(inputs[0].deviceId);
      });
    }
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const invited_emails = invitesRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await api.createMeeting({
        title: title.trim(),
        description: description.trim(),
        host_name: hostName.trim(),
        max_participants: maxParticipants,
        language,
        privacy,
        mode,
        invited_emails,
        recording_consent: recordingConsent,
        room_password: privacy === "private" ? roomPassword : undefined,
      });
      setCreatedMeetingId(res.meeting.id);
      if (mode === "demo") {
        await api.startDemo(res.meeting.id);
      }
      pushToast(
        "Meeting Created",
        "success",
        `ID ${res.meeting.id} provisioned (${mode === "demo" ? "Demo Mode" : "Live Galène Mode"})`
      );
      router.push(
        `/meeting/${res.meeting.id}?name=${encodeURIComponent(hostName.trim())}&mode=${mode}${
          selectedDeviceId ? `&device=${encodeURIComponent(selectedDeviceId)}` : ""
        }`
      );
    } catch (err) {
      pushToast("Create Failed", "error", err instanceof Error ? err.message : "Could not create meeting");
    } finally {
      setSubmitting(false);
    }
  };

  const shareLink =
    createdMeetingId && typeof window !== "undefined"
      ? `${window.location.origin}/meeting/${createdMeetingId}`
      : typeof window !== "undefined"
        ? `${window.location.origin}/meetings/create`
        : "";

  const copyLink = async () => {
    if (!shareLink) return;
    await navigator.clipboard.writeText(shareLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    pushToast("Link Copied", "info", shareLink);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Create Meeting Room</h1>
          <p className="text-sm text-slate-400">
            Configure Live Galène SFU WebRTC audio or launch an isolated Demo Mode session.
          </p>
        </div>
        <StatusBadge
          label={mode === "live" ? "MODE: LIVE GALÈNE SFU" : "MODE: DEMO SIMULATION"}
          variant={mode === "live" ? "cyan" : "amber"}
        />
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => setMode("live")}
          className={`glass-card flex items-start gap-3 rounded-2xl p-4 text-left transition ${
            mode === "live" ? "border-cyan-400/60 ring-1 ring-cyan-400/40" : "opacity-75 hover:opacity-100"
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-100">A. Live Mode (Galène SFU + WebRTC)</div>
            <p className="mt-1 text-xs text-slate-400">
              Connects to Galène SFU, establishes real WebRTC microphone streams, and pipes audio into Faster-Whisper.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMode("demo")}
          className={`glass-card flex items-start gap-3 rounded-2xl p-4 text-left transition ${
            mode === "demo" ? "border-amber-400/60 ring-1 ring-amber-400/40" : "opacity-75 hover:opacity-100"
          }`}
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
            <FlaskConical className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-100">B. Demo Mode (Simulated Streams)</div>
            <p className="mt-1 text-xs text-slate-400">
              Test multi-participant transcripts, AI assistant, and charts without needing a live Galène server.
            </p>
          </div>
        </button>
      </div>

      <form onSubmit={handleCreate}>
        <GlassCard className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">Meeting Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">Meeting Description</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Host Name</label>
              <input
                type="text"
                required
                value={hostName}
                onChange={(e) => setHostName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Maximum Participants (2–10)</label>
              <select
                value={maxParticipants}
                onChange={(e) => setMaxParticipants(Number(e.target.value))}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value={5}>5 Participants</option>
                <option value={6}>6 Participants</option>
                <option value={8}>8 Participants</option>
                <option value={10}>10 Participants (Max)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Transcription Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="en">English (en)</option>
                <option value="es">Spanish (es)</option>
                <option value="fr">French (fr)</option>
                <option value="de">German (de)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">Privacy Setting</label>
              <select
                value={privacy}
                onChange={(e) => setPrivacy(e.target.value as "public" | "private")}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                <option value="public">Public Room (Link Join)</option>
                <option value="private">Private Room (Password Required)</option>
              </select>
            </div>

            {privacy === "private" ? (
              <div className="sm:col-span-2">
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                  Room Access Password
                </label>
                <input
                  type="password"
                  value={roomPassword}
                  onChange={(e) => setRoomPassword(e.target.value)}
                  placeholder="Optional Galène room password"
                  className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
                />
              </div>
            ) : null}

            <div className="sm:col-span-2">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
                <Users className="h-3.5 w-3.5 text-indigo-400" />
                Participant Invitations (comma-separated)
              </label>
              <input
                type="text"
                value={invitesRaw}
                onChange={(e) => setInvitesRaw(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2.5 text-sm text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          {/* Microphone Permission & Device Selector */}
          <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Mic className="h-4 w-4 text-cyan-400" />
                <div>
                  <div className="text-xs font-semibold text-slate-200">Audio Input & Microphone Permission</div>
                  <div className="text-[11px] text-slate-400">
                    Status:{" "}
                    <span className={micPermission === "granted" ? "text-emerald-400" : "text-slate-300"}>
                      {micPermission === "granted"
                        ? "Permission Granted"
                        : micPermission === "denied"
                          ? "Permission Denied"
                          : "Not Checked Yet"}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void checkMicrophone()}
                className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-300 hover:bg-cyan-500/25"
              >
                Test Microphone Access
              </button>
            </div>

            {audioDevices.length > 0 ? (
              <div className="mt-3">
                <select
                  value={selectedDeviceId}
                  onChange={(e) => setSelectedDeviceId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-200"
                >
                  {audioDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Microphone ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          {/* Recording Consent */}
          <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={recordingConsent}
              onChange={(e) => setRecordingConsent(e.target.checked)}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-indigo-500"
            />
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            <span>Require participant recording & live speech transcription consent before recording</span>
          </label>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-cyan-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-600/25 transition hover:opacity-95 disabled:opacity-50"
            >
              <Play className="h-4 w-4" />
              <span>{submitting ? "Starting Meeting..." : "Start Meeting"}</span>
            </button>

            <button
              type="button"
              onClick={() => void copyLink()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-3 text-sm font-medium text-slate-200 hover:bg-slate-800"
            >
              {copied ? <Check className="h-4 w-4 text-emerald-400" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? "Copied!" : "Copy Meeting Link"}</span>
            </button>
          </div>
        </GlassCard>
      </form>
    </div>
  );
}
