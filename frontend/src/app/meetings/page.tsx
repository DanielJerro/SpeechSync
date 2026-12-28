"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Plus, Radio, Users } from "lucide-react";
import { api } from "@/services/api";
import type { MeetingRecord } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

export default function LiveMeetingsPage() {
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [joinName, setJoinName] = useState("Participant");

  useEffect(() => {
    api.listMeetings().then((res) => setMeetings(res.meetings)).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Live Meetings</h1>
          <p className="text-sm text-slate-400">Active and recent Galène WebRTC & Demo audio rooms (5–10 participants).</p>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="text"
            value={joinName}
            onChange={(e) => setJoinName(e.target.value)}
            placeholder="Your display name"
            className="rounded-xl border border-slate-700 bg-slate-900/80 px-3 py-2 text-xs text-slate-100"
          />
          <Link
            href="/meetings/create"
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" /> Create Meeting
          </Link>
        </div>
      </div>

      {meetings.length === 0 ? (
        <GlassCard className="p-10 text-center text-sm text-slate-400">
          No meetings created yet. Click <strong>Create Meeting</strong> to start a Live or Demo room.
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {meetings.map((m) => (
            <GlassCard key={m.id} hover className="flex flex-col justify-between space-y-4">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-cyan-400">{m.id}</span>
                  <StatusBadge
                    label={m.status === "active" ? (m.demo_mode ? "Demo Active" : "Live") : "Ended"}
                    variant={m.status === "active" ? (m.demo_mode ? "amber" : "green") : "slate"}
                  />
                </div>
                <h2 className="mt-2 text-base font-semibold text-slate-100">{m.title}</h2>
                <p className="mt-1 text-xs text-slate-400">{m.description || `Hosted by ${m.host_name}`}</p>
              </div>

              <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-xs text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-indigo-400" />
                  {m.active_participants} / {m.max_participants}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Radio className="h-3.5 w-3.5 text-cyan-400" />
                  {m.transcript_count} segments
                </span>
                <Link
                  href={`/meeting/${m.id}?name=${encodeURIComponent(joinName || m.host_name)}`}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600/20 px-3 py-1.5 font-medium text-indigo-300 hover:bg-indigo-600/35"
                >
                  <span>Enter</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </div>
  );
}
