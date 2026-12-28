"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Pause, Play, Search } from "lucide-react";
import type { TranscriptSegment } from "@/types/speechsync";
import { api } from "@/services/api";
import { useToast } from "@/components/ui/ToastProvider";

interface TranscriptPanelProps {
  meetingId: string;
  transcripts: TranscriptSegment[];
}

const SPEAKER_COLORS = [
  "text-indigo-400",
  "text-cyan-400",
  "text-emerald-400",
  "text-amber-400",
  "text-pink-400",
  "text-violet-400",
];

function speakerColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return SPEAKER_COLORS[Math.abs(hash) % SPEAKER_COLORS.length];
}

function fmtClock(tsSec: number): string {
  const s = Math.max(0, Math.floor(tsSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function TranscriptPanel({ meetingId, transcripts }: TranscriptPanelProps) {
  const { pushToast } = useToast();
  const [search, setSearch] = useState("");
  const [speakerFilter, setSpeakerFilter] = useState("all");
  const [autoScroll, setAutoScroll] = useState(true);
  const [paused, setPaused] = useState(false);
  const [snapshotList, setSnapshotList] = useState<TranscriptSegment[] | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const sourceList = paused && snapshotList ? snapshotList : transcripts;

  const speakers = useMemo(
    () => Array.from(new Set(sourceList.map((s) => s.speaker_name))).sort(),
    [sourceList]
  );

  const filtered = useMemo(() => {
    return sourceList.filter((s) => {
      if (speakerFilter !== "all" && s.speaker_name !== speakerFilter) return false;
      if (search.trim() && !s.text.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [sourceList, speakerFilter, search]);

  useEffect(() => {
    if (autoScroll && !paused && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [filtered, autoScroll, paused]);

  const togglePause = () => {
    if (!paused) {
      setSnapshotList(transcripts);
      setPaused(true);
    } else {
      setSnapshotList(null);
      setPaused(false);
    }
  };

  const copyAll = async () => {
    const text = filtered.map((s) => `[${fmtClock(s.start_ts)}] ${s.speaker_name}: ${s.text}`).join("\n");
    await navigator.clipboard.writeText(text);
    pushToast("Transcript Copied", "success", `${filtered.length} segments copied to clipboard.`);
  };

  return (
    <div className="flex h-full flex-col">
      {/* Search + Controls */}
      <div className="space-y-2 border-b border-slate-800/80 pb-3">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transcript..."
              className="w-full rounded-lg border border-slate-700 bg-slate-900/80 py-1.5 pl-8 pr-3 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <select
            value={speakerFilter}
            onChange={(e) => setSpeakerFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900/80 px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Speakers</option>
            {speakers.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePause}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${
                paused
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                  : "border-slate-700 bg-slate-900/60 text-slate-300"
              }`}
            >
              {paused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
              <span>{paused ? "Resume" : "Pause"}</span>
            </button>
            <label className="flex cursor-pointer items-center gap-1 text-slate-400">
              <input
                type="checkbox"
                checked={autoScroll}
                onChange={(e) => setAutoScroll(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900"
              />
              Auto-scroll
            </label>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void copyAll()}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
            >
              <Copy className="h-3 w-3" />
              Copy
            </button>
            <a
              href={api.transcriptExportUrl(meetingId, "txt")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
            >
              <Download className="h-3 w-3" />
              TXT
            </a>
            <a
              href={api.transcriptExportUrl(meetingId, "json")}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2 py-1 text-slate-300 hover:bg-slate-800"
            >
              JSON
            </a>
          </div>
        </div>
      </div>

      {/* Live Segment Stream */}
      <div ref={scrollRef} className="mt-3 flex-1 space-y-2.5 overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-500">
            Waiting for speech recognition updates...
          </div>
        ) : (
          filtered.map((seg) => {
            const isFinal = Boolean(seg.is_final);
            return (
              <div
                key={seg.segment_id}
                className={`transcript-new rounded-xl border px-3 py-2.5 text-xs ${
                  isFinal
                    ? "border-slate-800/80 bg-slate-900/60"
                    : "border-indigo-500/30 bg-indigo-500/10 italic"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-slate-500">[{fmtClock(seg.start_ts)}]</span>
                    <span className={`font-semibold ${speakerColor(seg.speaker_name)}`}>{seg.speaker_name}</span>
                    {!isFinal ? (
                      <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                        partial
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2 text-[10px] text-slate-500">
                    {seg.confidence != null ? <span>{Math.round(seg.confidence * 100)}%</span> : null}
                    {seg.latency_ms != null ? <span>{Math.round(seg.latency_ms)} ms</span> : null}
                  </div>
                </div>
                <p className="mt-1 leading-relaxed text-slate-200">{seg.text}</p>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
