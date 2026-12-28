import type {
  AnalyticsOverview,
  ChatMessage,
  HealthResponse,
  MeetingRecord,
  ParticipantRecord,
  PerformanceTestRun,
  SystemLogEntry,
  SystemSettings,
  TranscriptSegment,
} from "@/types/speechsync";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
export const WS_URL = (process.env.NEXT_PUBLIC_WS_URL || API_URL.replace(/^http/, "ws")).replace(/\/$/, "");
export const GALENE_URL = (process.env.NEXT_PUBLIC_GALENE_URL || "http://localhost:8443").replace(/\/$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = typeof window !== "undefined" ? localStorage.getItem("speechsync_token") : null;
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) detail = String(body.detail);
    } catch {
      // ignore non-json
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<HealthResponse>("/api/health"),

  systemStatus: () =>
    request<{
      backend: { status: string; active_ws_clients: number };
      galene: {
        connected: boolean;
        url: string;
        error: string | null;
        active_sessions: unknown[];
        failed_connections: number;
      };
      webrtc: {
        stun_servers: string[];
        active_audio_streams: number;
        streams: {
          meeting_id: string;
          speaker_id: string;
          speaker_name: string;
          frames_received: number;
          dropped_frames: number;
          audio_level: number;
        }[];
      };
      websocket: { status: string; active_connections: number };
      faster_whisper: {
        ready: boolean;
        status: string;
        model: string;
        device: string;
        compute_type: string;
        beam_size: number;
        cuda_available: boolean;
        processed_chunks: number;
        last_processing_ms: number;
        error: string | null;
      };
      worker: { running: boolean; queue_depth: number; jobs_completed: number; jobs_dropped: number };
      database: { engine: string; connected: boolean; postgres_configured: boolean; path: string };
      redis: { connected: boolean; configured: boolean; mode: string; url: string };
      host: HealthResponse["host"];
      logs: SystemLogEntry[];
    }>("/api/system/status"),

  getSettings: () => request<SystemSettings>("/api/system/settings"),
  updateSettings: (payload: Partial<SystemSettings>) =>
    request<SystemSettings>("/api/system/settings", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  listMeetings: (status?: string) =>
    request<{ meetings: MeetingRecord[] }>(`/api/meetings${status ? `?status=${status}` : ""}`),

  listAllParticipants: () =>
    request<{ participants: ParticipantRecord[] }>("/api/meetings/participants/all"),

  createMeeting: (payload: {
    title: string;
    description?: string;
    host_name: string;
    max_participants: number;
    language: string;
    privacy?: "public" | "private";
    mode?: "live" | "demo";
    invited_emails?: string[];
    recording_consent?: boolean;
    room_password?: string;
  }) =>
    request<{ meeting: MeetingRecord; galene: { connected: boolean; url: string; error?: string | null } }>(
      "/api/meetings",
      { method: "POST", body: JSON.stringify(payload) }
    ),

  getMeeting: (meetingId: string) =>
    request<{ meeting: MeetingRecord; galene: { connected: boolean; url: string; error?: string | null } }>(
      `/api/meetings/${meetingId}`
    ),

  joinMeeting: (meetingId: string, payload: { participant_name: string; client_id?: string; role?: "host" | "participant" }) =>
    request<{ participant: ParticipantRecord; meeting: MeetingRecord }>(
      `/api/meetings/${meetingId}/join`,
      { method: "POST", body: JSON.stringify(payload) }
    ),

  leaveMeeting: (meetingId: string, participantId: string) =>
    request<{ participant: ParticipantRecord; meeting: MeetingRecord }>(
      `/api/meetings/${meetingId}/leave`,
      { method: "POST", body: JSON.stringify({ participant_id: participantId }) }
    ),

  updateParticipant: (
    meetingId: string,
    participantId: string,
    payload: { connection_status?: string; is_muted?: boolean; audio_level?: number; is_speaking?: boolean }
  ) =>
    request(`/api/meetings/${meetingId}/participants/${participantId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  stopMeeting: (meetingId: string) =>
    request<{ meeting: MeetingRecord }>(`/api/meetings/${meetingId}/stop`, { method: "POST" }),

  deleteMeeting: (meetingId: string) =>
    request<{ deleted: boolean }>(`/api/meetings/${meetingId}`, { method: "DELETE" }),

  startStt: (meetingId: string) =>
    request(`/api/meetings/${meetingId}/stt/start`, { method: "POST" }),

  stopStt: (meetingId: string) =>
    request(`/api/meetings/${meetingId}/stt/stop`, { method: "POST" }),

  startDemo: (meetingId: string) =>
    request<{ demo_mode: boolean; meeting: MeetingRecord }>(`/api/meetings/${meetingId}/demo/start`, {
      method: "POST",
    }),

  stopDemo: (meetingId: string) =>
    request(`/api/meetings/${meetingId}/demo/stop`, { method: "POST" }),

  startRecording: (meetingId: string) =>
    request<{ recording_active: boolean; meeting: MeetingRecord }>(
      `/api/meetings/${meetingId}/recording/start`,
      { method: "POST" }
    ),

  stopRecording: (meetingId: string) =>
    request<{ recording_active: boolean; meeting: MeetingRecord }>(
      `/api/meetings/${meetingId}/recording/stop`,
      { method: "POST" }
    ),

  listTranscriptions: (params?: { meeting_id?: string; search?: string; speaker?: string; final_only?: boolean }) => {
    const q = new URLSearchParams();
    if (params?.meeting_id) q.set("meeting_id", params.meeting_id);
    if (params?.search) q.set("search", params.search);
    if (params?.speaker) q.set("speaker", params.speaker);
    if (params?.final_only) q.set("final_only", "true");
    return request<{ segments: TranscriptSegment[] }>(`/api/transcription?${q.toString()}`);
  },

  transcriptionHistory: (search?: string) =>
    request<{ meetings: MeetingRecord[]; segments: TranscriptSegment[] }>(
      `/api/transcription/history${search ? `?search=${encodeURIComponent(search)}` : ""}`
    ),

  transcriptExportUrl: (meetingId: string, format: "txt" | "json" | "srt") =>
    `${API_URL}/api/meetings/${meetingId}/transcripts/export?format=${format}`,

  queryAssistant: (meetingId: string, prompt: string) =>
    request<{ reply: string; mode: string; citations: string[]; segment_count: number }>("/api/chat", {
      method: "POST",
      body: JSON.stringify({ meeting_id: meetingId, prompt }),
    }),

  sendChatMessage: (meetingId: string, payload: { sender_id: string; sender_name: string; message: string }) =>
    request<{ message: ChatMessage }>(`/api/meetings/${meetingId}/chat`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  analyticsOverview: (meetingId?: string) =>
    request<AnalyticsOverview>(
      `/api/analytics${meetingId ? `?meeting_id=${encodeURIComponent(meetingId)}` : ""}`
    ),

  analyticsExportUrl: (dataset: "meetings" | "transcripts" | "metrics" | "performance") =>
    `${API_URL}/api/analytics/export?dataset=${dataset}`,

  listPerformance: () =>
    request<{
      runs: PerformanceTestRun[];
      active: { id: string; test_name: string; progress: number; participant_count: number; status: string }[];
      comparison: {
        participant_count: number;
        test_mode: string;
        run_count: number;
        avg_latency_ms: number;
        p95_latency_ms: number;
        avg_wer_percent: number | null;
        avg_cer_percent: number | null;
        avg_cpu_percent: number;
        avg_gpu_percent: number | null;
        avg_ram_mb: number;
        avg_packet_loss_percent: number;
        avg_jitter_ms: number;
      }[];
      by_model: {
        whisper_model: string;
        runs: number;
        avg_latency_ms: number;
        avg_accuracy_percent: number | null;
      }[];
    }>("/api/performance"),

  runPerformanceTest: (payload: {
    test_name: string;
    participant_count: number;
    whisper_model: string;
    compute_device: string;
    duration_seconds: number;
    test_mode: "real_stt_pipeline" | "real_webrtc" | "simulated_demo";
    reference_text?: string;
    notes?: string;
  }) =>
    request<{ started: boolean; run: { id: string; status: string } }>("/api/performance/run", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  stopPerformanceTest: (runId: string) =>
    request<{ stopped: boolean }>(`/api/performance/stop/${runId}`, { method: "POST" }),

  evaluateWer: (referenceText: string, hypothesisText: string) =>
    request<{
      substitutions: number;
      deletions: number;
      insertions: number;
      reference_words: number;
      wer_percent: number;
      cer_percent: number;
    }>("/api/performance/wer", {
      method: "POST",
      body: JSON.stringify({ reference_text: referenceText, hypothesis_text: hypothesisText }),
    }),

  performanceExportUrl: () => `${API_URL}/api/performance/export`,

  login: (username: string, password: string) =>
    request<{ access_token: string; user: { id: string; username: string; full_name: string; role: string } }>(
      "/api/auth/login",
      { method: "POST", body: JSON.stringify({ username, password }) }
    ),
};
