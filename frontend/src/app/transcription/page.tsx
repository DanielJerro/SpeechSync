"use client";

import React, { useEffect, useState } from "react";
import { api } from "@/services/api";
import type { MeetingRecord } from "@/types/speechsync";
import { useMeetingSocket } from "@/hooks/useMeetingSocket";
import { GlassCard } from "@/components/ui/GlassCard";
import { TranscriptPanel } from "@/components/meeting/TranscriptPanel";

export default function LiveTranscriptionPage() {
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { transcripts } = useMeetingSocket(selectedId);

  useEffect(() => {
    api
      .listMeetings()
      .then((res) => {
        setMeetings(res.meetings);
        if (res.meetings[0]) setSelectedId(res.meetings[0].id);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Live Transcription Workspace</h1>
          <p className="text-sm text-slate-400">
            Real-time partial & finalized speaker-attributed Faster-Whisper transcripts.
          </p>
        </div>

        <select
          value={selectedId || ""}
          onChange={(e) => setSelectedId(e.target.value)}
          className="rounded-xl border border-slate-700 bg-slate-900/80 px-3.5 py-2 text-xs text-slate-100"
        >
          {meetings.length === 0 ? <option value="">No meetings available</option> : null}
          {meetings.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title} ({m.id})
            </option>
          ))}
        </select>
      </div>

      <GlassCard className="h-[620px]">
        {selectedId ? (
          <TranscriptPanel meetingId={selectedId} transcripts={transcripts} />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            Create or start a meeting to stream live transcriptions here.
          </div>
        )}
      </GlassCard>
    </div>
  );
}
