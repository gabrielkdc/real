// Contract test for the live view against a running FastAPI backend. Skipped unless
// NEXT_PUBLIC_API_BASE_URL is set: NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 npm run test:contract
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fetchLiveEmergency } from "@/features/emergencies/api/emergencies-api";
import { API_BASE_URL, resolveApiUrl } from "@/features/emergencies/api/endpoints";
import type { MonitorEvent } from "@/features/emergencies/model/contracts";
import { parseMonitorEvent } from "@/features/emergencies/model/parse-monitor-event";
import { pickNext } from "./model/audio-queue";
import { createLiveEmergencyState, liveEmergencyReducer } from "./model/live-emergency-reducer";

const backend = API_BASE_URL;
const CHUNK_MS = 2500;

/** Silent 8 kHz mono 16-bit WAV of the given length. */
function silentWav(durationMs: number): Blob {
  const samples = Math.round((8000 * durationMs) / 1000);
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const ascii = (offset: number, text: string) =>
    [...text].forEach((ch, i) => view.setUint8(offset + i, ch.charCodeAt(0)));
  ascii(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  ascii(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 16000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, "data");
  view.setUint32(40, samples * 2, true);
  return new Blob([buffer], { type: "audio/wav" });
}

describe.skipIf(!backend)("live view contract", () => {
  const received: MonitorEvent[] = [];
  let socket: WebSocket;
  let emergencyId: string;
  let token: string;

  beforeAll(async () => {
    const created = await fetch(resolveApiUrl("/api/v1/emergencies/trigger"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: "usr_contract_live",
        trigger_type: "TACTILE_3_TAP",
        location: { lat: 28.6353, lng: -106.0889 },
        payload_config: { send_text: false },
      }),
    }).then((r) => r.json());
    emergencyId = created.emergency_id;
    token = created.ephemeral_token;

    socket = new WebSocket(`${backend.replace(/^http/, "ws")}/ws/live/${token}`);
    socket.onmessage = (frame) => {
      const message = parseMonitorEvent(String(frame.data));
      if (message) received.push(message);
    };
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
  });

  afterAll(async () => {
    socket?.close();
    await fetch(resolveApiUrl(`/api/v1/emergencies/${emergencyId}/resolve`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_duress: false }),
    });
  });

  it("delivers 4 consecutive 2.5 s chunks over /ws/live in order and the queue plays 1-4", async () => {
    for (const seq of [1, 2, 3, 4]) {
      const form = new FormData();
      form.append("file", silentWav(CHUNK_MS), `chunk-${seq}.wav`);
      form.append("seq", String(seq));
      form.append("duration_ms", String(CHUNK_MS));
      const response = await fetch(resolveApiUrl(`/api/v1/emergencies/${emergencyId}/audio-chunks`), {
        method: "POST",
        body: form,
      });
      expect(response.ok).toBe(true);
    }

    const deadline = Date.now() + 2_000;
    while (received.filter((m) => m.event === "emergency.audio_chunk").length < 4) {
      if (Date.now() > deadline) throw new Error("audio chunks not received over /ws/live");
      await new Promise((r) => setTimeout(r, 20));
    }

    let state = createLiveEmergencyState(null);
    for (const message of received) {
      state = liveEmergencyReducer(state, { type: "event", message, at: Date.now() });
    }

    const played: number[] = [];
    for (let cursor = 0, next = pickNext(state.chunks, 0); next; next = pickNext(state.chunks, cursor)) {
      played.push(next.seq);
      cursor = next.seq;
    }
    expect(played).toEqual([1, 2, 3, 4]);
  });

  it("lists the chunks in the /live/{token} detail and serves them only with the token", async () => {
    const detail = await fetchLiveEmergency(token);
    expect(detail.audio_chunks.map((c) => c.seq)).toEqual([1, 2, 3, 4]);

    const withToken = await fetch(resolveApiUrl(detail.audio_chunks[0].url));
    expect(withToken.status).toBe(200);
    expect((await withToken.arrayBuffer()).byteLength).toBeGreaterThan(44);

    const withoutToken = await fetch(resolveApiUrl(detail.audio_chunks[0].url.split("?")[0]));
    expect(withoutToken.status).toBe(403);
  });

  it("rejects an unknown token on both REST and WebSocket", async () => {
    await expect(fetchLiveEmergency("tok_does_not_exist")).rejects.toMatchObject({ status: 404 });

    // The backend closes before accepting, so the handshake fails and the socket never opens.
    const opened = await new Promise<boolean>((resolve) => {
      const ws = new WebSocket(`${backend.replace(/^http/, "ws")}/ws/live/tok_does_not_exist`);
      ws.onopen = () => resolve(true);
      ws.onclose = () => resolve(false);
    });
    expect(opened).toBe(false);
  });
});
