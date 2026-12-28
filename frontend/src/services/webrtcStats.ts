export interface WebRtcAudioStats {
  packetLossPercent: number;
  jitterMs: number;
  bitrateKbps: number;
}

export async function collectPeerAudioStats(
  pcs: RTCPeerConnection[],
  prevBytes: Map<string, { bytes: number; ts: number }>
): Promise<WebRtcAudioStats> {
  let packetsLost = 0;
  let packetsReceived = 0;
  let jitterSum = 0;
  let jitterCount = 0;
  let totalKbps = 0;

  for (const pc of pcs) {
    try {
      const stats = await pc.getStats();
      stats.forEach((report) => {
        if (report.type === "inbound-rtp" && report.kind === "audio") {
          packetsLost += Number(report.packetsLost || 0);
          packetsReceived += Number(report.packetsReceived || 0);
          if (typeof report.jitter === "number") {
            jitterSum += report.jitter * 1000;
            jitterCount += 1;
          }
          const bytes = Number(report.bytesReceived || 0);
          const now = Number(report.timestamp || Date.now());
          const prev = prevBytes.get(report.id);
          if (prev && now > prev.ts) {
            totalKbps += ((bytes - prev.bytes) * 8) / (now - prev.ts);
          }
          prevBytes.set(report.id, { bytes, ts: now });
        }
      });
    } catch {
      // ignore closed pc
    }
  }

  const totalPkts = packetsLost + packetsReceived;
  return {
    packetLossPercent: totalPkts > 0 ? Number(((packetsLost / totalPkts) * 100).toFixed(2)) : 0,
    jitterMs: jitterCount > 0 ? Number((jitterSum / jitterCount).toFixed(2)) : 0,
    bitrateKbps: Number(totalKbps.toFixed(1)),
  };
}
