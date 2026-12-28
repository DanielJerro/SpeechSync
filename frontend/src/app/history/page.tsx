"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, Eye, Search, Trash2 } from "lucide-react";
import { api } from "@/services/api";
import type { MeetingRecord } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/ToastProvider";

export default function MeetingHistoryPage() {
  const { pushToast } = useToast();
  const [meetings, setMeetings] = useState<MeetingRecord[]>([]);
  const [search, setSearch] = useState("");

  const load = async (q?: string) => {
    const res = await api.transcriptionHistory(q);
    setMeetings(res.meetings);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleDelete = async (id: string) => {
    await api.deleteMeeting(id);
    pushToast("Meeting Deleted", "info", id);
    void load(search);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-50">Meeting History & Transcripts</h1>
          <p className="text-sm text-slate-400">Search recorded meetings and download TXT, JSON, or SRT transcripts.</p>
        </div>

        <div className="relative w-72">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              void load(e.target.value);
            }}
            placeholder="Search by meeting title or ID..."
            className="w-full rounded-xl border border-slate-700 bg-slate-900/80 py-2 pl-9 pr-3 text-xs text-slate-100"
          />
        </div>
      </div>

      <GlassCard>
        {meetings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">No recorded meetings match your filter.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Meeting</th>
                  <th className="py-3 pr-4">Mode</th>
                  <th className="py-3 pr-4">Participants</th>
                  <th className="py-3 pr-4">Segments / Words</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">Exports & Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {meetings.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4">
                      <div className="font-medium text-slate-100">{m.title}</div>
                      <div className="font-mono text-[11px] text-cyan-400">{m.id}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs capitalize text-slate-300">{m.mode}</td>
                    <td className="py-3 pr-4 text-xs text-slate-300">
                      {m.active_participants} / {m.max_participants}
                    </td>
                    <td className="py-3 pr-4 text-xs text-slate-300">
                      {m.transcript_count} segs • {m.word_count} words
                    </td>
                    <td className="py-3 pr-4">
                      <StatusBadge label={m.status} variant={m.status === "active" ? "green" : "slate"} />
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <a
                          href={api.transcriptExportUrl(m.id, "txt")}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          <Download className="h-3 w-3" /> TXT
                        </a>
                        <a
                          href={api.transcriptExportUrl(m.id, "json")}
                          className="rounded-lg border border-slate-700 px-2 py-1 text-xs text-slate-300 hover:bg-slate-800"
                        >
                          JSON
                        </a>
                        <Link
                          href={`/meeting/${m.id}?name=${encodeURIComponent(m.host_name)}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-xs text-indigo-300 hover:bg-indigo-500/25"
                        >
                          <Eye className="h-3 w-3" /> Open
                        </Link>
                        <button
                          type="button"
                          onClick={() => void handleDelete(m.id)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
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
