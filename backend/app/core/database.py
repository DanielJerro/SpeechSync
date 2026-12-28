from __future__ import annotations

import json
import sqlite3
import threading
import time
import uuid
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator, Optional

from .config import settings
from .security import hash_password


class Database:
    """
    Thread-safe SQLite repository implementing all 10 SpeechSync AI tables:
    users, meetings, participants, meeting_sessions, transcripts,
    transcript_segments, chat_messages, performance_tests,
    performance_metrics, system_logs.
    """

    def __init__(self, db_path: Path | None = None) -> None:
        self.db_path = db_path or settings.database_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init_schema()
        self._seed_default_admin()

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        with self._lock:
            conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
            conn.row_factory = sqlite3.Row
            conn.execute("PRAGMA journal_mode=WAL;")
            conn.execute("PRAGMA foreign_keys=ON;")
            try:
                yield conn
                conn.commit()
            except Exception:
                conn.rollback()
                raise
            finally:
                conn.close()

    def _init_schema(self) -> None:
        with self.connection() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE,
                    email TEXT NOT NULL UNIQUE,
                    full_name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'host',
                    password_hash TEXT NOT NULL,
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS meetings (
                    id TEXT PRIMARY KEY,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL DEFAULT '',
                    host_name TEXT NOT NULL,
                    galene_group TEXT NOT NULL,
                    max_participants INTEGER NOT NULL DEFAULT 10,
                    language TEXT NOT NULL DEFAULT 'en',
                    privacy TEXT NOT NULL DEFAULT 'public',
                    mode TEXT NOT NULL DEFAULT 'live',
                    status TEXT NOT NULL DEFAULT 'active',
                    invited_emails TEXT NOT NULL DEFAULT '[]',
                    recording_consent INTEGER NOT NULL DEFAULT 1,
                    recording_active INTEGER NOT NULL DEFAULT 0,
                    stt_active INTEGER NOT NULL DEFAULT 0,
                    demo_mode INTEGER NOT NULL DEFAULT 0,
                    created_at REAL NOT NULL,
                    started_at REAL NOT NULL,
                    ended_at REAL
                );

                CREATE TABLE IF NOT EXISTS participants (
                    id TEXT PRIMARY KEY,
                    meeting_id TEXT NOT NULL,
                    name TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'participant',
                    avatar_color TEXT NOT NULL DEFAULT '#6366F1',
                    connection_status TEXT NOT NULL DEFAULT 'connecting',
                    connection_quality TEXT NOT NULL DEFAULT 'good',
                    is_muted INTEGER NOT NULL DEFAULT 0,
                    audio_level REAL NOT NULL DEFAULT 0.0,
                    is_speaking INTEGER NOT NULL DEFAULT 0,
                    joined_at REAL NOT NULL,
                    left_at REAL,
                    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS meeting_sessions (
                    id TEXT PRIMARY KEY,
                    meeting_id TEXT NOT NULL,
                    mode TEXT NOT NULL DEFAULT 'live',
                    galene_group TEXT NOT NULL,
                    recording_active INTEGER NOT NULL DEFAULT 0,
                    recording_consent INTEGER NOT NULL DEFAULT 1,
                    started_at REAL NOT NULL,
                    ended_at REAL,
                    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS transcripts (
                    id TEXT PRIMARY KEY,
                    meeting_id TEXT NOT NULL UNIQUE,
                    language TEXT NOT NULL DEFAULT 'en',
                    status TEXT NOT NULL DEFAULT 'active',
                    segment_count INTEGER NOT NULL DEFAULT 0,
                    word_count INTEGER NOT NULL DEFAULT 0,
                    updated_at REAL NOT NULL,
                    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS transcript_segments (
                    id TEXT PRIMARY KEY,
                    transcript_id TEXT NOT NULL,
                    meeting_id TEXT NOT NULL,
                    segment_id TEXT NOT NULL,
                    speaker_id TEXT NOT NULL,
                    speaker_name TEXT NOT NULL,
                    text TEXT NOT NULL,
                    is_final INTEGER NOT NULL DEFAULT 1,
                    start_ts REAL NOT NULL DEFAULT 0.0,
                    end_ts REAL NOT NULL DEFAULT 0.0,
                    audio_captured_at_ms INTEGER,
                    transcript_displayed_at_ms INTEGER,
                    processing_time_ms REAL,
                    latency_ms REAL,
                    confidence REAL,
                    language TEXT NOT NULL DEFAULT 'en',
                    source TEXT NOT NULL DEFAULT 'faster-whisper',
                    created_at REAL NOT NULL,
                    FOREIGN KEY (transcript_id) REFERENCES transcripts(id) ON DELETE CASCADE,
                    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS chat_messages (
                    id TEXT PRIMARY KEY,
                    meeting_id TEXT NOT NULL,
                    sender_id TEXT NOT NULL,
                    sender_name TEXT NOT NULL,
                    sender_avatar TEXT NOT NULL DEFAULT '',
                    message TEXT NOT NULL,
                    message_type TEXT NOT NULL DEFAULT 'chat',
                    delivery_status TEXT NOT NULL DEFAULT 'delivered',
                    created_at REAL NOT NULL,
                    FOREIGN KEY (meeting_id) REFERENCES meetings(id) ON DELETE CASCADE
                );

                CREATE TABLE IF NOT EXISTS performance_tests (
                    id TEXT PRIMARY KEY,
                    test_name TEXT NOT NULL,
                    test_mode TEXT NOT NULL,
                    whisper_model TEXT NOT NULL DEFAULT 'tiny.en',
                    compute_device TEXT NOT NULL DEFAULT 'cpu',
                    participant_count INTEGER NOT NULL,
                    connection_success_rate REAL NOT NULL DEFAULT 100.0,
                    avg_connection_time_ms REAL NOT NULL DEFAULT 0.0,
                    audio_stability_percent REAL NOT NULL DEFAULT 100.0,
                    avg_latency_ms REAL NOT NULL DEFAULT 0.0,
                    partial_latency_ms REAL NOT NULL DEFAULT 0.0,
                    final_latency_ms REAL NOT NULL DEFAULT 0.0,
                    p95_latency_ms REAL NOT NULL DEFAULT 0.0,
                    reference_text TEXT NOT NULL DEFAULT '',
                    hypothesis_text TEXT NOT NULL DEFAULT '',
                    wer_percent REAL,
                    cer_percent REAL,
                    speaker_accuracy_percent REAL,
                    substitutions INTEGER NOT NULL DEFAULT 0,
                    deletions INTEGER NOT NULL DEFAULT 0,
                    insertions INTEGER NOT NULL DEFAULT 0,
                    reference_words INTEGER NOT NULL DEFAULT 0,
                    cpu_percent REAL NOT NULL DEFAULT 0.0,
                    gpu_percent REAL,
                    ram_mb REAL NOT NULL DEFAULT 0.0,
                    bandwidth_kbps REAL NOT NULL DEFAULT 0.0,
                    packet_loss_percent REAL NOT NULL DEFAULT 0.0,
                    jitter_ms REAL NOT NULL DEFAULT 0.0,
                    duration_seconds REAL NOT NULL DEFAULT 0.0,
                    status TEXT NOT NULL DEFAULT 'completed',
                    notes TEXT NOT NULL DEFAULT '',
                    created_at REAL NOT NULL
                );

                CREATE TABLE IF NOT EXISTS performance_metrics (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    meeting_id TEXT,
                    timestamp REAL NOT NULL,
                    connected_participants INTEGER NOT NULL DEFAULT 0,
                    audio_streaming_active INTEGER NOT NULL DEFAULT 0,
                    avg_latency_ms REAL,
                    processing_time_ms REAL,
                    wer_percent REAL,
                    cpu_percent REAL NOT NULL DEFAULT 0.0,
                    gpu_percent REAL,
                    ram_percent REAL NOT NULL DEFAULT 0.0,
                    ram_mb REAL NOT NULL DEFAULT 0.0,
                    packet_loss_percent REAL,
                    jitter_ms REAL,
                    bitrate_kbps REAL,
                    source TEXT NOT NULL DEFAULT 'system'
                );

                CREATE TABLE IF NOT EXISTS system_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    level TEXT NOT NULL DEFAULT 'INFO',
                    service TEXT NOT NULL DEFAULT 'backend',
                    message TEXT NOT NULL,
                    details TEXT NOT NULL DEFAULT '',
                    created_at REAL NOT NULL
                );
                """
            )

    def _seed_default_admin(self) -> None:
        with self.connection() as conn:
            existing = conn.execute("SELECT id FROM users WHERE username = ?", ("admin",)).fetchone()
            if not existing:
                conn.execute(
                    """
                    INSERT INTO users (id, username, email, full_name, role, password_hash, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        "user-admin-01",
                        "admin",
                        "admin@speechsync.ai",
                        "SpeechSync Operator",
                        "admin",
                        hash_password("speechsync-admin"),
                        time.time(),
                    ),
                )

    # ---- Users ----
    def create_user(self, username: str, email: str, full_name: str, password: str, role: str = "host") -> dict[str, Any]:
        uid = f"usr-{uuid.uuid4().hex[:8]}"
        now = time.time()
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO users (id, username, email, full_name, role, password_hash, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (uid, username, email, full_name, role, hash_password(password), now),
            )
            row = conn.execute("SELECT id, username, email, full_name, role, created_at FROM users WHERE id = ?", (uid,)).fetchone()
        return dict(row)

    def get_user_by_username(self, username: str) -> Optional[dict[str, Any]]:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM users WHERE username = ? OR email = ?", (username, username)).fetchone()
        return dict(row) if row else None

    def get_user_public(self, user_id: str) -> Optional[dict[str, Any]]:
        with self.connection() as conn:
            row = conn.execute("SELECT id, username, email, full_name, role, created_at FROM users WHERE id = ?", (user_id,)).fetchone()
        return dict(row) if row else None

    # ---- System Logs ----
    def add_log(self, level: str, service: str, message: str, details: str = "") -> dict[str, Any]:
        now = time.time()
        with self.connection() as conn:
            cur = conn.execute(
                "INSERT INTO system_logs (level, service, message, details, created_at) VALUES (?, ?, ?, ?, ?)",
                (level.upper(), service, message, details, now),
            )
            row = conn.execute("SELECT * FROM system_logs WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)

    def list_logs(self, limit: int = 100, level: Optional[str] = None) -> list[dict[str, Any]]:
        with self.connection() as conn:
            if level:
                rows = conn.execute(
                    "SELECT * FROM system_logs WHERE level = ? ORDER BY created_at DESC LIMIT ?",
                    (level.upper(), limit),
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM system_logs ORDER BY created_at DESC LIMIT ?", (limit,)).fetchall()
        return [dict(r) for r in rows]

    # ---- Meetings & Sessions ----
    def create_meeting(
        self,
        title: str,
        host_name: str,
        max_participants: int = 10,
        language: str = "en",
        description: str = "",
        privacy: str = "public",
        mode: str = "live",
        invited_emails: Optional[list[str]] = None,
        recording_consent: bool = True,
        meeting_id: Optional[str] = None,
    ) -> dict[str, Any]:
        now = time.time()
        mid = meeting_id or f"sync-{uuid.uuid4().hex[:6]}"
        tid = f"tr-{uuid.uuid4().hex[:8]}"
        sid = f"sess-{uuid.uuid4().hex[:8]}"
        demo_flag = 1 if mode == "demo" else 0
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO meetings (
                    id, title, description, host_name, galene_group, max_participants,
                    language, privacy, mode, status, invited_emails, recording_consent,
                    demo_mode, created_at, started_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?)
                """,
                (
                    mid,
                    title,
                    description,
                    host_name,
                    mid,
                    max_participants,
                    language,
                    privacy,
                    mode,
                    json.dumps(invited_emails or []),
                    1 if recording_consent else 0,
                    demo_flag,
                    now,
                    now,
                ),
            )
            conn.execute(
                """
                INSERT INTO meeting_sessions (id, meeting_id, mode, galene_group, recording_consent, started_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (sid, mid, mode, mid, 1 if recording_consent else 0, now),
            )
            conn.execute(
                """
                INSERT INTO transcripts (id, meeting_id, language, status, updated_at)
                VALUES (?, ?, ?, 'active', ?)
                """,
                (tid, mid, language, now),
            )
        return self.get_meeting(mid)  # type: ignore[return-value]

    def _hydrate_meeting(self, conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
        meeting = dict(row)
        try:
            meeting["invited_emails"] = json.loads(meeting.get("invited_emails") or "[]")
        except Exception:
            meeting["invited_emails"] = []
        participants = conn.execute(
            "SELECT * FROM participants WHERE meeting_id = ? ORDER BY joined_at ASC",
            (meeting["id"],),
        ).fetchall()
        tr_row = conn.execute(
            "SELECT status, segment_count, word_count FROM transcripts WHERE meeting_id = ?",
            (meeting["id"],),
        ).fetchone()
        meeting["participants"] = [dict(p) for p in participants]
        meeting["active_participants"] = sum(
            1
            for p in meeting["participants"]
            if p["connection_status"] != "disconnected" and p["left_at"] is None
        )
        meeting["transcript_count"] = tr_row["segment_count"] if tr_row else 0
        meeting["word_count"] = tr_row["word_count"] if tr_row else 0
        meeting["transcription_status"] = (
            "active"
            if meeting["stt_active"]
            else ("demo" if meeting["demo_mode"] else ("completed" if meeting["status"] == "ended" else "idle"))
        )
        meeting["duration_seconds"] = round(
            (meeting["ended_at"] or time.time()) - meeting["started_at"], 1
        )
        return meeting

    def get_meeting(self, meeting_id: str) -> Optional[dict[str, Any]]:
        with self.connection() as conn:
            row = conn.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
            if not row:
                return None
            return self._hydrate_meeting(conn, row)

    def list_meetings(self, status: Optional[str] = None) -> list[dict[str, Any]]:
        with self.connection() as conn:
            if status:
                rows = conn.execute(
                    "SELECT * FROM meetings WHERE status = ? ORDER BY created_at DESC", (status,)
                ).fetchall()
            else:
                rows = conn.execute("SELECT * FROM meetings ORDER BY created_at DESC").fetchall()
            return [self._hydrate_meeting(conn, r) for r in rows]

    def set_meeting_flags(
        self,
        meeting_id: str,
        *,
        status: Optional[str] = None,
        stt_active: Optional[bool] = None,
        demo_mode: Optional[bool] = None,
        recording_active: Optional[bool] = None,
        mode: Optional[str] = None,
    ) -> Optional[dict[str, Any]]:
        with self.connection() as conn:
            existing = conn.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
            if not existing:
                return None
            fields: list[str] = []
            params: list[Any] = []
            if status is not None:
                fields.append("status = ?")
                params.append(status)
                if status == "ended":
                    fields.append("ended_at = ?")
                    params.append(time.time())
                    conn.execute(
                        "UPDATE transcripts SET status = 'completed', updated_at = ? WHERE meeting_id = ?",
                        (time.time(), meeting_id),
                    )
                    conn.execute(
                        "UPDATE meeting_sessions SET ended_at = ? WHERE meeting_id = ? AND ended_at IS NULL",
                        (time.time(), meeting_id),
                    )
                elif status == "active":
                    fields.append("ended_at = NULL")
            if stt_active is not None:
                fields.append("stt_active = ?")
                params.append(1 if stt_active else 0)
            if demo_mode is not None:
                fields.append("demo_mode = ?")
                params.append(1 if demo_mode else 0)
            if recording_active is not None:
                fields.append("recording_active = ?")
                params.append(1 if recording_active else 0)
            if mode is not None:
                fields.append("mode = ?")
                params.append(mode)
            if fields:
                params.append(meeting_id)
                conn.execute(f"UPDATE meetings SET {', '.join(fields)} WHERE id = ?", params)
        return self.get_meeting(meeting_id)

    def delete_meeting(self, meeting_id: str) -> bool:
        with self.connection() as conn:
            cur = conn.execute("DELETE FROM meetings WHERE id = ?", (meeting_id,))
            return cur.rowcount > 0

    # ---- Participants ----
    AVATAR_PALETTE = ["#6366F1", "#06B6D4", "#22C55E", "#F59E0B", "#EC4899", "#8B5CF6", "#14B8A6", "#F97316"]

    def join_meeting(
        self,
        meeting_id: str,
        participant_name: str,
        client_id: Optional[str] = None,
        role: str = "participant",
    ) -> dict[str, Any]:
        with self.connection() as conn:
            meeting = conn.execute("SELECT * FROM meetings WHERE id = ?", (meeting_id,)).fetchone()
            if not meeting:
                raise ValueError(f"Meeting '{meeting_id}' does not exist")
            active_rows = conn.execute(
                "SELECT * FROM participants WHERE meeting_id = ? AND connection_status != 'disconnected' AND left_at IS NULL",
                (meeting_id,),
            ).fetchall()
            for r in active_rows:
                if r["name"].lower() == participant_name.lower() or (client_id and r["id"] == client_id):
                    return dict(r)
            if len(active_rows) >= meeting["max_participants"]:
                raise OverflowError(
                    f"Meeting capacity reached ({meeting['max_participants']} participants max)."
                )
            pid = client_id or f"part-{uuid.uuid4().hex[:8]}"
            resolved_role = "host" if participant_name.strip().lower() == meeting["host_name"].strip().lower() else role
            color = self.AVATAR_PALETTE[len(active_rows) % len(self.AVATAR_PALETTE)]
            now = time.time()
            conn.execute(
                """
                INSERT INTO participants (id, meeting_id, name, role, avatar_color, connection_status, connection_quality, is_muted, joined_at)
                VALUES (?, ?, ?, ?, ?, 'connected', 'excellent', 0, ?)
                """,
                (pid, meeting_id, participant_name, resolved_role, color, now),
            )
            row = conn.execute("SELECT * FROM participants WHERE id = ?", (pid,)).fetchone()
        return dict(row)

    def update_participant(
        self,
        meeting_id: str,
        participant_id: str,
        *,
        connection_status: Optional[str] = None,
        connection_quality: Optional[str] = None,
        is_muted: Optional[bool] = None,
        audio_level: Optional[float] = None,
        is_speaking: Optional[bool] = None,
    ) -> Optional[dict[str, Any]]:
        with self.connection() as conn:
            existing = conn.execute(
                "SELECT * FROM participants WHERE id = ? AND meeting_id = ?",
                (participant_id, meeting_id),
            ).fetchone()
            if not existing:
                return None
            fields: list[str] = []
            params: list[Any] = []
            if connection_status is not None:
                fields.append("connection_status = ?")
                params.append(connection_status)
                if connection_status == "disconnected":
                    fields.append("left_at = ?")
                    params.append(time.time())
                else:
                    fields.append("left_at = NULL")
            if connection_quality is not None:
                fields.append("connection_quality = ?")
                params.append(connection_quality)
            if is_muted is not None:
                fields.append("is_muted = ?")
                params.append(1 if is_muted else 0)
            if audio_level is not None:
                fields.append("audio_level = ?")
                params.append(audio_level)
            if is_speaking is not None:
                fields.append("is_speaking = ?")
                params.append(1 if is_speaking else 0)
            if fields:
                params.extend([participant_id, meeting_id])
                conn.execute(
                    f"UPDATE participants SET {', '.join(fields)} WHERE id = ? AND meeting_id = ?",
                    params,
                )
            row = conn.execute("SELECT * FROM participants WHERE id = ?", (participant_id,)).fetchone()
        return dict(row)

    def list_all_participants(self, limit: int = 100) -> list[dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                """
                SELECT p.*, m.title AS meeting_title, m.mode AS meeting_mode, m.status AS meeting_status
                FROM participants p
                JOIN meetings m ON p.meeting_id = m.id
                ORDER BY p.joined_at DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]

    # ---- Transcripts & Segments ----
    def upsert_transcript_segment(self, data: dict[str, Any]) -> dict[str, Any]:
        now = time.time()
        mid = data["meeting_id"]
        with self.connection() as conn:
            tr = conn.execute("SELECT id FROM transcripts WHERE meeting_id = ?", (mid,)).fetchone()
            if not tr:
                tid = f"tr-{uuid.uuid4().hex[:8]}"
                conn.execute(
                    "INSERT INTO transcripts (id, meeting_id, language, status, updated_at) VALUES (?, ?, ?, 'active', ?)",
                    (tid, mid, data.get("language", "en"), now),
                )
            else:
                tid = tr["id"]

            existing = conn.execute(
                "SELECT id FROM transcript_segments WHERE meeting_id = ? AND segment_id = ?",
                (mid, data["segment_id"]),
            ).fetchone()
            if existing:
                row_id = existing["id"]
                conn.execute(
                    """
                    UPDATE transcript_segments
                    SET text = ?, is_final = ?, end_ts = ?,
                        transcript_displayed_at_ms = ?, processing_time_ms = ?, latency_ms = ?, confidence = ?
                    WHERE id = ?
                    """,
                    (
                        data["text"],
                        1 if data.get("is_final", True) else 0,
                        float(data.get("end_ts", 0.0)),
                        data.get("transcript_displayed_at_ms"),
                        data.get("processing_time_ms"),
                        data.get("latency_ms"),
                        data.get("confidence"),
                        row_id,
                    ),
                )
            else:
                row_id = f"seg-{uuid.uuid4().hex[:10]}"
                conn.execute(
                    """
                    INSERT INTO transcript_segments (
                        id, transcript_id, meeting_id, segment_id, speaker_id, speaker_name,
                        text, is_final, start_ts, end_ts, audio_captured_at_ms,
                        transcript_displayed_at_ms, processing_time_ms, latency_ms,
                        confidence, language, source, created_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        row_id,
                        tid,
                        mid,
                        data["segment_id"],
                        data.get("speaker_id", "unknown"),
                        data.get("speaker_name", "Unknown"),
                        data["text"],
                        1 if data.get("is_final", True) else 0,
                        float(data.get("start_ts", 0.0)),
                        float(data.get("end_ts", 0.0)),
                        data.get("audio_captured_at_ms"),
                        data.get("transcript_displayed_at_ms"),
                        data.get("processing_time_ms"),
                        data.get("latency_ms"),
                        data.get("confidence"),
                        data.get("language", "en"),
                        data.get("source", "faster-whisper"),
                        now,
                    ),
                )

            finals = conn.execute(
                "SELECT text FROM transcript_segments WHERE transcript_id = ? AND is_final = 1",
                (tid,),
            ).fetchall()
            seg_cnt = len(finals)
            word_cnt = sum(len(r["text"].split()) for r in finals)
            conn.execute(
                "UPDATE transcripts SET segment_count = ?, word_count = ?, updated_at = ? WHERE id = ?",
                (seg_cnt, word_cnt, now, tid),
            )
            saved = conn.execute("SELECT * FROM transcript_segments WHERE id = ?", (row_id,)).fetchone()
        return dict(saved)

    def list_transcript_segments(
        self,
        meeting_id: Optional[str] = None,
        final_only: bool = False,
        search: Optional[str] = None,
        speaker: Optional[str] = None,
        limit: int = 300,
    ) -> list[dict[str, Any]]:
        clauses: list[str] = []
        params: list[Any] = []
        if meeting_id:
            clauses.append("meeting_id = ?")
            params.append(meeting_id)
        if final_only:
            clauses.append("is_final = 1")
        if speaker:
            clauses.append("LOWER(speaker_name) = LOWER(?)")
            params.append(speaker)
        if search:
            clauses.append("LOWER(text) LIKE ?")
            params.append(f"%{search.lower()}%")
        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        order = "ASC" if meeting_id else "DESC"
        params.append(limit)
        with self.connection() as conn:
            rows = conn.execute(
                f"SELECT * FROM transcript_segments {where_sql} ORDER BY created_at {order} LIMIT ?",
                params,
            ).fetchall()
        return [dict(r) for r in rows]

    # ---- Chat Messages ----
    def insert_chat_message(
        self,
        meeting_id: str,
        sender_id: str,
        sender_name: str,
        message: str,
        sender_avatar: str = "",
        message_type: str = "chat",
    ) -> dict[str, Any]:
        cid = f"msg-{uuid.uuid4().hex[:10]}"
        now = time.time()
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO chat_messages (id, meeting_id, sender_id, sender_name, sender_avatar, message, message_type, delivery_status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'delivered', ?)
                """,
                (cid, meeting_id, sender_id, sender_name, sender_avatar, message, message_type, now),
            )
            row = conn.execute("SELECT * FROM chat_messages WHERE id = ?", (cid,)).fetchone()
        return dict(row)

    def list_chat_messages(self, meeting_id: str, limit: int = 200) -> list[dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                "SELECT * FROM chat_messages WHERE meeting_id = ? ORDER BY created_at ASC LIMIT ?",
                (meeting_id, limit),
            ).fetchall()
        return [dict(r) for r in rows]

    # ---- Performance Metrics & Tests ----
    def insert_metric(self, data: dict[str, Any]) -> dict[str, Any]:
        now = float(data.get("timestamp") or time.time())
        with self.connection() as conn:
            cur = conn.execute(
                """
                INSERT INTO performance_metrics (
                    meeting_id, timestamp, connected_participants, audio_streaming_active,
                    avg_latency_ms, processing_time_ms, wer_percent, cpu_percent, gpu_percent,
                    ram_percent, ram_mb, packet_loss_percent, jitter_ms, bitrate_kbps, source
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    data.get("meeting_id"),
                    now,
                    int(data.get("connected_participants", 0)),
                    1 if data.get("audio_streaming_active") else 0,
                    data.get("avg_latency_ms"),
                    data.get("processing_time_ms"),
                    data.get("wer_percent"),
                    float(data.get("cpu_percent", 0.0)),
                    data.get("gpu_percent"),
                    float(data.get("ram_percent", 0.0)),
                    float(data.get("ram_mb", 0.0)),
                    data.get("packet_loss_percent"),
                    data.get("jitter_ms"),
                    data.get("bitrate_kbps"),
                    data.get("source", "system"),
                ),
            )
            row = conn.execute("SELECT * FROM performance_metrics WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)

    def list_metrics(self, meeting_id: Optional[str] = None, limit: int = 200) -> list[dict[str, Any]]:
        with self.connection() as conn:
            if meeting_id:
                rows = conn.execute(
                    "SELECT * FROM performance_metrics WHERE meeting_id = ? ORDER BY timestamp DESC LIMIT ?",
                    (meeting_id, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT * FROM performance_metrics ORDER BY timestamp DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        return [dict(r) for r in reversed(rows)]

    def insert_performance_test(self, data: dict[str, Any]) -> dict[str, Any]:
        tid = data.get("id") or f"perf-{uuid.uuid4().hex[:8]}"
        now = time.time()
        with self.connection() as conn:
            conn.execute(
                """
                INSERT INTO performance_tests (
                    id, test_name, test_mode, whisper_model, compute_device,
                    participant_count, connection_success_rate, avg_connection_time_ms,
                    audio_stability_percent, avg_latency_ms, partial_latency_ms,
                    final_latency_ms, p95_latency_ms, reference_text, hypothesis_text,
                    wer_percent, cer_percent, speaker_accuracy_percent,
                    substitutions, deletions, insertions, reference_words,
                    cpu_percent, gpu_percent, ram_mb, bandwidth_kbps,
                    packet_loss_percent, jitter_ms, duration_seconds, status, notes, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    tid,
                    data["test_name"],
                    data["test_mode"],
                    data.get("whisper_model", "tiny.en"),
                    data.get("compute_device", "cpu"),
                    int(data["participant_count"]),
                    float(data.get("connection_success_rate", 100.0)),
                    float(data.get("avg_connection_time_ms", 0.0)),
                    float(data.get("audio_stability_percent", 100.0)),
                    float(data.get("avg_latency_ms", 0.0)),
                    float(data.get("partial_latency_ms", 0.0)),
                    float(data.get("final_latency_ms", 0.0)),
                    float(data.get("p95_latency_ms", 0.0)),
                    data.get("reference_text", ""),
                    data.get("hypothesis_text", ""),
                    data.get("wer_percent"),
                    data.get("cer_percent"),
                    data.get("speaker_accuracy_percent"),
                    int(data.get("substitutions", 0)),
                    int(data.get("deletions", 0)),
                    int(data.get("insertions", 0)),
                    int(data.get("reference_words", 0)),
                    float(data.get("cpu_percent", 0.0)),
                    data.get("gpu_percent"),
                    float(data.get("ram_mb", 0.0)),
                    float(data.get("bandwidth_kbps", 0.0)),
                    float(data.get("packet_loss_percent", 0.0)),
                    float(data.get("jitter_ms", 0.0)),
                    float(data.get("duration_seconds", 0.0)),
                    data.get("status", "completed"),
                    data.get("notes", ""),
                    now,
                ),
            )
            row = conn.execute("SELECT * FROM performance_tests WHERE id = ?", (tid,)).fetchone()
        return dict(row)

    def list_performance_tests(self, limit: int = 100) -> list[dict[str, Any]]:
        with self.connection() as conn:
            rows = conn.execute(
                "SELECT * FROM performance_tests ORDER BY created_at DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in rows]

    def dashboard_overview_stats(self) -> dict[str, Any]:
        with self.connection() as conn:
            total_meetings = conn.execute("SELECT COUNT(*) AS c FROM meetings").fetchone()["c"]
            active_meetings = conn.execute("SELECT COUNT(*) AS c FROM meetings WHERE status = 'active'").fetchone()["c"]
            total_participants = conn.execute("SELECT COUNT(*) AS c FROM participants").fetchone()["c"]
            dur_sum = conn.execute(
                "SELECT COALESCE(SUM(COALESCE(ended_at, ?) - started_at), 0) AS s FROM meetings",
                (time.time(),),
            ).fetchone()["s"]
            lat_row = conn.execute(
                "SELECT AVG(latency_ms) AS avg_lat FROM transcript_segments WHERE is_final = 1 AND latency_ms IS NOT NULL"
            ).fetchone()
            wer_row = conn.execute(
                "SELECT AVG(wer_percent) AS avg_wer FROM performance_tests WHERE wer_percent IS NOT NULL"
            ).fetchone()
            daily_rows = conn.execute(
                """
                SELECT strftime('%Y-%m-%d', created_at, 'unixepoch', 'localtime') AS day,
                       COUNT(*) AS segments,
                       COALESCE(AVG(latency_ms), 0) AS avg_latency_ms
                FROM transcript_segments
                WHERE is_final = 1
                GROUP BY day
                ORDER BY day ASC
                LIMIT 14
                """
            ).fetchall()
        avg_wer = wer_row["avg_wer"]
        return {
            "total_meetings": total_meetings,
            "active_meetings": active_meetings,
            "total_participants": total_participants,
            "total_transcribed_minutes": round(float(dur_sum) / 60.0, 1),
            "avg_transcription_accuracy": round(max(0.0, 100.0 - float(avg_wer)), 2) if avg_wer is not None else None,
            "avg_end_to_end_latency_ms": round(float(lat_row["avg_lat"]), 1) if lat_row["avg_lat"] is not None else None,
            "daily_volume": [dict(r) for r in daily_rows],
        }


db = Database()
