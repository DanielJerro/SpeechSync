"use client";

import React, { useEffect, useState } from "react";
import { api } from "@/services/api";
import type { MeetingRecord } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";
import { AiAssistantPanel } from "@/components/meeting/AiAssistantPanel";

export default function AssistantPage() {
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
          <h1 className="text-2xl font-bold text-slate-50">AI Chat Assistant</h1>
          <p className="text-sm text-slate-400">
            Query summaries, action items, decisions, and speaker statements grounded strictly in meeting transcripts.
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
              {m.title} ({m.id}) — {m.transcript_count} segments
            </option>
          ))}
        </select>
      </div>

      <GlassCard className="h-[620px]">
        {selectedId ? (
          <AiAssistantPanel meetingId={selectedId} />
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-slate-400">
            Create a meeting with recorded transcripts to query the AI assistant.
          </div>
        )}
      </GlassCard>
    </div>
  );
}
