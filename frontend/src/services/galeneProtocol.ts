export type GaleneConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting" | "error";

export interface GaleneUser {
  id: string;
  username: string;
  permissions: string[];
}

export interface GaleneRemoteStream {
  streamId: string;
  sourceUserId: string;
  username: string;
  mediaStream: MediaStream;
  pc: RTCPeerConnection;
  remoteIceQueue: RTCIceCandidateInit[];
}

export interface GaleneClientCallbacks {
  onStateChange: (state: GaleneConnectionState, detail?: string) => void;
  onUsersChange: (users: GaleneUser[]) => void;
  onRemoteAudioStream: (stream: GaleneRemoteStream) => void;
  onRemoteStreamClosed: (streamId: string) => void;
  onServerError: (message: string) => void;
}

function randomId(prefix: string): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  }
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export class GaleneRoomClient {
  private readonly galeneUrl: string;
  private readonly statusProxyUrl?: string;
  private readonly group: string;
  private readonly username: string;
  private readonly password: string;
  private readonly callbacks: GaleneClientCallbacks;

  public readonly clientId: string = randomId("sync");
  private ws: WebSocket | null = null;
  private rtcConfig: RTCConfiguration = { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] };
  private users = new Map<string, GaleneUser>();

  private upPc: RTCPeerConnection | null = null;
  private upStreamId: string | null = null;
  private upRemoteIceQueue: RTCIceCandidateInit[] = [];
  private localStream: MediaStream | null = null;
  private downStreams = new Map<string, GaleneRemoteStream>();

  private reconnectAttempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private manuallyClosed = false;

  constructor(
    options: { galeneUrl: string; statusProxyUrl?: string; group: string; username: string; password?: string },
    callbacks: GaleneClientCallbacks
  ) {
    this.galeneUrl = options.galeneUrl.replace(/\/$/, "");
    this.statusProxyUrl = options.statusProxyUrl?.replace(/\/$/, "");
    this.group = options.group;
    this.username = options.username;
    this.password = options.password || "";
    this.callbacks = callbacks;
  }

  public async connect(): Promise<void> {
    this.manuallyClosed = false;
    this.callbacks.onStateChange(
      this.reconnectAttempt > 0 ? "reconnecting" : "connecting",
      `Querying Galène group ${this.group}...`
    );
    const statusUrl =
      this.statusProxyUrl || `${this.galeneUrl}/group/${encodeURIComponent(this.group)}/.status`;
    let endpoint = "";
    try {
      const res = await fetch(statusUrl, { cache: "no-store" });
      if (!res.ok) throw new Error(`Galène status HTTP ${res.status}`);
      const status = (await res.json()) as { endpoint?: string };
      endpoint = status.endpoint || "";
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Galène SFU unreachable";
      this.callbacks.onStateChange("disconnected", msg);
      this.callbacks.onServerError(msg);
      return;
    }

    const wsUrl = endpoint.startsWith("ws")
      ? endpoint
      : `${this.galeneUrl.replace(/^http/, "ws")}${endpoint.startsWith("/") ? endpoint : `/${endpoint}`}`;

    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      ws.send(JSON.stringify({ type: "handshake", version: ["2"], id: this.clientId }));
      this.pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ping" }));
      }, 25000);
    };

    ws.onmessage = async (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        await this.handleMessage(msg);
      } catch {
        // ignore malformed frame
      }
    };

    ws.onclose = () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.cleanupPeers();
      if (!this.manuallyClosed) {
        this.scheduleReconnect();
      } else {
        this.callbacks.onStateChange("disconnected", "Disconnected from Galène");
      }
    };
  }

  private scheduleReconnect(): void {
    this.reconnectAttempt += 1;
    const delayMs = Math.min(10000, 1000 * 2 ** Math.min(this.reconnectAttempt - 1, 3));
    this.callbacks.onStateChange("reconnecting", `Reconnecting in ${(delayMs / 1000).toFixed(1)}s...`);
    this.reconnectTimer = setTimeout(() => void this.connect(), delayMs);
  }

  private async handleMessage(msg: Record<string, unknown>): Promise<void> {
    const type = String(msg.type || "");
    if (type === "handshake") {
      this.ws?.send(
        JSON.stringify({
          type: "join",
          kind: "join",
          group: this.group,
          username: this.username,
          password: this.password,
        })
      );
    } else if (type === "joined") {
      if (msg.kind === "fail") {
        const errText = String(msg.value || "Failed to join Galène room");
        this.callbacks.onStateChange("error", errText);
        this.callbacks.onServerError(errText);
        return;
      }
      if (msg.rtcConfiguration) {
        this.rtcConfig = msg.rtcConfiguration as RTCConfiguration;
      }
      this.callbacks.onStateChange("connected", `Connected to Galène room ${this.group}`);
      this.ws?.send(JSON.stringify({ type: "request", request: { "": ["audio"] } }));
      if (this.localStream) {
        await this.publishLocalAudio(this.localStream);
      }
    } else if (type === "user") {
      const id = String(msg.id || "");
      if (msg.kind === "delete") {
        this.users.delete(id);
      } else if (id) {
        this.users.set(id, {
          id,
          username: String(msg.username || id),
          permissions: Array.isArray(msg.permissions) ? (msg.permissions as string[]) : [],
        });
      }
      this.callbacks.onUsersChange(Array.from(this.users.values()));
    } else if (type === "offer") {
      await this.handleRemoteOffer(msg);
    } else if (type === "answer" && this.upPc && msg.id === this.upStreamId) {
      await this.upPc.setRemoteDescription({ type: "answer", sdp: String(msg.sdp) });
      for (const cand of this.upRemoteIceQueue.splice(0)) {
        await this.upPc.addIceCandidate(cand);
      }
    } else if (type === "ice") {
      const id = String(msg.id || "");
      const cand = msg.candidate as RTCIceCandidateInit | undefined;
      if (!cand) return;
      if (id === this.upStreamId && this.upPc) {
        if (this.upPc.remoteDescription) await this.upPc.addIceCandidate(cand);
        else this.upRemoteIceQueue.push(cand);
      } else {
        const down = this.downStreams.get(id);
        if (down) {
          if (down.pc.remoteDescription) await down.pc.addIceCandidate(cand);
          else down.remoteIceQueue.push(cand);
        }
      }
    } else if (type === "close") {
      const id = String(msg.id || "");
      const down = this.downStreams.get(id);
      if (down) {
        down.pc.close();
        this.downStreams.delete(id);
        this.callbacks.onRemoteStreamClosed(id);
      }
    }
  }

  public async publishLocalAudio(stream: MediaStream): Promise<void> {
    this.localStream = stream;
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    if (this.upPc) this.upPc.close();

    const streamId = randomId("up");
    this.upStreamId = streamId;
    const pc = new RTCPeerConnection(this.rtcConfig);
    this.upPc = pc;
    stream.getAudioTracks().forEach((track) => pc.addTrack(track, stream));

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "ice", id: streamId, candidate: ev.candidate.toJSON() }));
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    this.ws.send(
      JSON.stringify({
        type: "offer",
        id: streamId,
        label: "microphone",
        username: this.username,
        sdp: offer.sdp,
      })
    );
  }

  private async handleRemoteOffer(msg: Record<string, unknown>): Promise<void> {
    const streamId = String(msg.id || "");
    const sourceUserId = String(msg.source || streamId);
    const username = String(msg.username || this.users.get(sourceUserId)?.username || "Participant");
    const sdp = String(msg.sdp || "");

    const pc = new RTCPeerConnection(this.rtcConfig);
    const mediaStream = new MediaStream();
    const entry: GaleneRemoteStream = {
      streamId,
      sourceUserId,
      username,
      mediaStream,
      pc,
      remoteIceQueue: [],
    };
    this.downStreams.set(streamId, entry);

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "ice", id: streamId, candidate: ev.candidate.toJSON() }));
      }
    };

    pc.ontrack = (ev) => {
      mediaStream.addTrack(ev.track);
      this.callbacks.onRemoteAudioStream(entry);
    };

    await pc.setRemoteDescription({ type: "offer", sdp });
    for (const cand of entry.remoteIceQueue.splice(0)) {
      await pc.addIceCandidate(cand);
    }
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    this.ws?.send(JSON.stringify({ type: "answer", id: streamId, sdp: answer.sdp }));
  }

  public getPeerConnections(): RTCPeerConnection[] {
    const list: RTCPeerConnection[] = [];
    if (this.upPc) list.push(this.upPc);
    this.downStreams.forEach((d) => list.push(d.pc));
    return list;
  }

  private cleanupPeers(): void {
    this.upPc?.close();
    this.upPc = null;
    this.downStreams.forEach((d) => d.pc.close());
    this.downStreams.clear();
  }

  public disconnect(): void {
    this.manuallyClosed = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.cleanupPeers();
    this.ws?.close();
    this.ws = null;
    this.callbacks.onStateChange("disconnected", "Left room");
  }
}
