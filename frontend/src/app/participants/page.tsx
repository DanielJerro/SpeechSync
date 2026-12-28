"use client";

import React, { useEffect, useState } from "react";
import { Mic, MicOff, Users } from "lucide-react";
import { api } from "@/services/api";
import type { ParticipantRecord } from "@/types/speechsync";
import { GlassCard } from "@/components/ui/GlassCard";
import { StatusBadge } from "@/components/ui/StatusBadge";

export default function ParticipantsPage() {
  const [participants, setParticipants] = useState<ParticipantRecord[]>([]);

  useEffect(() => {
    api.listAllParticipants().then((r) => setParticipants(r.participants)).catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-50">Participants</h1>
        <p className="text-sm text-slate-400">Live and historical participant audio stream states across meetings.</p>
      </div>

      <GlassCard>
        {participants.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            <Users className="mx-auto mb-2 h-8 w-8 text-slate-600" />
            No participants recorded yet. Join or start a meeting to monitor participant audio tracks.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs uppercase text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Participant</th>
                  <th className="py-3 pr-4">Meeting</th>
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4">Audio Quality</th>
                  <th className="py-3">Mic</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {participants.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/30">
                    <td className="py-3 pr-4 font-medium text-slate-100">{p.name}</td>
                    <td className="py-3 pr-4 text-xs text-slate-300">
                      {p.meeting_title || p.meeting_id}
                    </td>
                    <td className="py-3 pr-4 text-xs capitalize text-slate-400">{p.role}</td>
                    <td className="py-3 pr-4">
                      <StatusBadge
                        label={p.connection_status}
                        variant={p.connection_status === "connected" ? "green" : "slate"}
                      />
                    </td>
                    <td className="py-3 pr-4 text-xs capitalize text-cyan-400">{p.connection_quality}</td>
                    <td className="py-3">
                      {p.is_muted ? (
                        <MicOff className="h-4 w-4 text-rose-400" />
                      ) : (
                        <Mic className="h-4 w-4 text-emerald-400" />
                      )}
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
