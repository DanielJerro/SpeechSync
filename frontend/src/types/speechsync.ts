export type ConnectionStatus = "connecting" | "connected" | "reconnecting" | "disconnected";
export type ConnectionQuality = "excellent" | "good" | "fair" | "poor";

export interface ParticipantRecord {
  id: string;
  meeting_id: string;
  name: string;
  role: "host" | "participant";
  avatar_color: string;
  connection_status: ConnectionStatus;
  connection_quality: ConnectionQuality;
  is_muted: number;
  audio_level: number;
  is_speaking: number;
  joined_at: number;
  left_at: number | null;
  meeting_title?: string;
  meeting_mode?: string;
  meeting_status?: string;
}

export interface MeetingRecord {
  id: string;
  title: string;
  description: string;
  host_name: string;
  galene_group: string;
  max_participants: number;
  language: string;
  privacy: "public" | "private";
  mode: "live" | "demo";
  status: "active" | "ended";
  invited_emails: string[];
  recording_consent: number;
  recording_active: number;
  stt_active: number;
  demo_mode: number;
  created_at: number;
  started_at: number;
  ended_at: number | null;
  participants: ParticipantRecord[];
  active_participants: number;
  transcript_count: number;
  word_count: number;
  transcription_status: string;
  duration_seconds: number;
}

export interface TranscriptSegment {
  id: string;
  transcript_id: string;
  meeting_id: string;
  segment_id: string;
  speaker_id: string;
  speaker_name: string;
  text: string;
  is_final: number | boolean;
  start_ts: number;
  end_ts: number;
  audio_captured_at_ms?: number | null;
  transcript_displayed_at_ms?: number | null;
  processing_time_ms?: number | null;
  latency_ms?: number | null;
  confidence?: number | null;
  language: string;
  source: string;
  created_at: number;
}

export interface ChatMessage {
  id: string;
  meeting_id: string;
  sender_id: string;
  sender_name: string;
  sender_avatar: string;
  message: string;
  message_type: string;
  delivery_status: string;
  created_at: number;
}

export interface MetricSample {
  id: number;
  meeting_id: string | null;
  timestamp: number;
  connected_participants: number;
  audio_streaming_active: number;
  avg_latency_ms: number | null;
  processing_time_ms: number | null;
  wer_percent: number | null;
  cpu_percent: number;
  gpu_percent: number | null;
  ram_percent: number;
  ram_mb: number;
  packet_loss_percent: number | null;
  jitter_ms: number | null;
  bitrate_kbps: number | null;
  source: string;
}

export interface HealthResponse {
  status: string;
  database: { connected: boolean; engine: string; path: string };
  redis: { connected: boolean; configured: boolean; mode: string; url: string };
  galene: { connected: boolean; provider: string; url: string; error: string | null };
  stt_service: {
    connected: boolean;
    model: string;
    device: string;
    compute_type: string;
    status: string;
    error: string | null;
  };
  host: {
    cpu_percent: number;
    ram_percent: number;
    ram_mb: number;
    ram_total_mb: number;
    gpu_percent: number | null;
    gpu: { name: string; gpu_percent: number; vram_used_mb: number; vram_total_mb: number } | null;
  };
}

export interface AnalyticsOverview {
  kpis: {
    total_meetings: number;
    active_meetings: number;
    total_participants: number;
    total_transcribed_minutes: number;
    avg_transcription_accuracy: number | null;
    avg_end_to_end_latency_ms: number | null;
    avg_latency_ms: number | null;
    p95_latency_ms: number | null;
    cpu_percent: number;
    ram_percent: number;
    ram_mb: number;
    gpu_percent: number | null;
    gpu_info: HealthResponse["host"]["gpu"];
    packet_loss_percent: number | null;
    jitter_ms: number | null;
    daily_volume: { day: string; segments: number; avg_latency_ms: number }[];
  };
  series: MetricSample[];
  recent_meetings: MeetingRecord[];
  performance_runs: PerformanceTestRun[];
}

export interface PerformanceTestRun {
  id: string;
  test_name: string;
  test_mode: "real_stt_pipeline" | "real_webrtc" | "simulated_demo";
  whisper_model: string;
  compute_device: string;
  participant_count: number;
  connection_success_rate: number;
  avg_connection_time_ms: number;
  audio_stability_percent: number;
  avg_latency_ms: number;
  partial_latency_ms: number;
  final_latency_ms: number;
  p95_latency_ms: number;
  reference_text: string;
  hypothesis_text: string;
  wer_percent: number | null;
  cer_percent: number | null;
  speaker_accuracy_percent: number | null;
  substitutions: number;
  deletions: number;
  insertions: number;
  reference_words: number;
  cpu_percent: number;
  gpu_percent: number | null;
  ram_mb: number;
  bandwidth_kbps: number;
  packet_loss_percent: number;
  jitter_ms: number;
  duration_seconds: number;
  status: string;
  notes: string;
  created_at: number;
}

export interface SystemLogEntry {
  id: number;
  level: string;
  service: string;
  message: string;
  details: string;
  created_at: number;
}

export interface SystemSettings {
  whisper_model: string;
  whisper_language: string;
  whisper_device: string;
  whisper_compute_type: string;
  whisper_beam_size: number;
  whisper_vad_mode: string;
  whisper_chunk_seconds: number;
  whisper_update_interval_ms: number;
  enable_diarization: boolean;
  galene_url: string;
  stun_servers: string[];
  retention_days: number;
  require_recording_consent: boolean;
  cuda_available: boolean;
}
