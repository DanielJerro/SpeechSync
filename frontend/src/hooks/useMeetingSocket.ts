"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { WS_URL } from "@/services/api";
import type { ChatMessage, MeetingRecord, TranscriptSegment } from "@/types/speechsync";

export function useMeetingSocket(meetingId: string | null) {
  const [meeting, setMeeting] = useState<MeetingRecord | null>(null);
  const [transcripts, setTranscripts] = useState<TranscriptSegment[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [audioLevels, setAudioLevels] = useState<Record<string, { level: number; speaking: boolean }>>({});
  const wsRef = useRef<WebSocket | null>(null);

  const upsertTranscript = useCallback((seg: TranscriptSegment) => {
    setTranscripts((prev) => {
      const idx = prev.findIndex((item) => item.segment_id === seg.segment_id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = seg;
        return next;
      }
      return [...prev, seg];
    });
  }, []);

  useEffect(() => {
    if (!meetingId) return;
    const ws = new WebSocket(`${WS_URL}/ws/meetings/${encodeURIComponent(meetingId)}`);
    wsRef.current = ws;

    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { type: string; data: unknown };
        if (msg.type === "snapshot") {
          const snap = msg.data as {
            meeting?: MeetingRecord;
            transcripts?: TranscriptSegment[];
            chat_messages?: ChatMessage[];
          };
          if (snap.meeting) setMeeting(snap.meeting);
          if (snap.transcripts) setTranscripts(snap.transcripts);
          if (snap.chat_messages) setChatMessages(snap.chat_messages);
        } else if (msg.type === "transcript.partial" || msg.type === "transcript.final") {
          upsertTranscript(msg.data as TranscriptSegment);
        } else if (msg.type === "participants.update") {
          setMeeting((prev) => (prev ? { ...prev, participants: msg.data as MeetingRecord["participants"] } : prev));
        } else if (msg.type === "meeting.updated" || msg.type === "meeting.ended") {
          setMeeting(msg.data as MeetingRecord);
        } else if (msg.type === "chat.message") {
          const cm = msg.data as ChatMessage;
          setChatMessages((prev) => (prev.some((m) => m.id === cm.id) ? prev : [...prev, cm]));
        } else if (msg.type === "audio.activity") {
          const act = msg.data as { participant_id: string; audio_level: number; is_speaking: boolean };
          setAudioLevels((prev) => ({
            ...prev,
            [act.participant_id]: { level: act.audio_level, speaking: act.is_speaking },
          }));
        }
      } catch {
        // ignore malformed frames
      }
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [meetingId, upsertTranscript]);

  const sendWs = useCallback((type: string, data: Record<string, unknown>) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type, data }));
    }
  }, []);

  return {
    meeting,
    setMeeting,
    transcripts,
    chatMessages,
    wsConnected,
    audioLevels,
    sendWs,
  };
}
