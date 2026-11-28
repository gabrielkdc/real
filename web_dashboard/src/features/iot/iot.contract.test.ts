// Contract test for the IoT simulator against a running FastAPI backend. Skipped unless
// NEXT_PUBLIC_API_BASE_URL is set: NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 npm run test:contract
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { API_BASE_URL, resolveApiUrl } from "@/features/emergencies/api/endpoints";
import type { IoTZoneState, MonitorEvent } from "@/features/emergencies/model/contracts";
import { parseMonitorEvent } from "@/features/emergencies/model/parse-monitor-event";
import { fetchIotZone, sendIotCommand } from "./api/iot-api";
import { applyIotEvent, buildIotCommand } from "./model/iot-zone";

const backend = API_BASE_URL;
// Dedicated zone so other contract suites triggering the default zone cannot interfere.
const ZONE = "zona_contract_iot";

describe.skipIf(!backend)("IoT simulator contract", () => {
  const received: MonitorEvent[] = [];
  let socket: WebSocket;
  let emergencyId: string;

  const nextZoneUpdate = async (after: number, withinMs = 1_000) => {
    const deadline = Date.now() + withinMs;
    while (Date.now() < deadline) {
      const update = received
        .slice(after)
        .find((m) => m.event === "iot.updated" && m.data.zone_id === ZONE);
      if (update) return update;
      await new Promise((r) => setTimeout(r, 10));
    }
    throw new Error(`iot.updated for ${ZONE} not received within ${withinMs} ms`);
  };

  beforeAll(async () => {
    socket = new WebSocket(`${backend.replace(/^http/, "ws")}/ws/monitor`);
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
    if (emergencyId) {
      await fetch(resolveApiUrl(`/api/v1/emergencies/${emergencyId}/resolve`), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_duress: false }),
      });
    }
  });

  it("turns the block lights and siren on in under 1 s when an emergency is triggered", async () => {
    const mark = received.length;
    const started = Date.now();
    const created = await fetch(resolveApiUrl("/api/v1/emergencies/trigger"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        user_id: `usr_contract_iot_${started}`,
        neighborhood_zone_id: ZONE,
        trigger_type: "TACTILE_3_TAP",
        payload_config: { send_text: false },
      }),
    }).then((r) => r.json());
    emergencyId = created.emergency_id;

    const update = await nextZoneUpdate(mark);
    expect(Date.now() - started).toBeLessThan(1_000);

    const state = applyIotEvent(null, ZONE, update, new Date().toISOString());
    expect(state).toMatchObject({ exterior_lights_on: true, community_siren_on: true });
  });

  it("turns them off from the Central and keeps one device when toggling the other", async () => {
    let mark = received.length;
    const off: IoTZoneState = await sendIotCommand(
      ZONE,
      buildIotCommand({ lights: false, siren: false }, emergencyId),
    );
    expect(off).toMatchObject({ exterior_lights_on: false, community_siren_on: false });
    expect((await nextZoneUpdate(mark)).data).toMatchObject({
      exterior_lights_on: false,
      community_siren_on: false,
    });

    mark = received.length;
    const lightsOnly = await sendIotCommand(ZONE, buildIotCommand({ lights: true, siren: false }, null));
    expect(lightsOnly).toMatchObject({ exterior_lights_on: true, community_siren_on: false });
    await nextZoneUpdate(mark);

    expect(await fetchIotZone(ZONE)).toMatchObject({
      zone_id: ZONE,
      exterior_lights_on: true,
      community_siren_on: false,
    });
  });
});
