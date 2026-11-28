// Contract test against a running FastAPI backend. Skipped unless NEXT_PUBLIC_API_BASE_URL is set:
//   NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 npm run test:contract
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { MonitorEvent, MonitorEventName } from "../model/contracts";
import { emergenciesReducer, initialEmergenciesState } from "../model/emergencies-reducer";
import { fromDetail } from "../model/from-detail";
import { parseMonitorEvent } from "../model/parse-monitor-event";
import { acknowledgeEmergency, fetchActiveEmergencies, resolveEmergency } from "./emergencies-api";
import { API_BASE_URL, resolveApiUrl } from "./endpoints";

const backend = API_BASE_URL;

describe.skipIf(!backend)("backend contract", () => {
  const received: MonitorEvent[] = [];
  let socket: WebSocket;
  let emergencyId: string;

  const waitFor = async (name: MonitorEventName, withinMs = 1_000) => {
    const deadline = Date.now() + withinMs;
    while (Date.now() < deadline) {
      const match = received.find(
        (m) => m.event === name && "emergency_id" in m.data && m.data.emergency_id === emergencyId,
      );
      if (match) return match;
      await new Promise((r) => setTimeout(r, 20));
    }
    throw new Error(`${name} not received within ${withinMs} ms`);
  };

  const post = (path: string, body: unknown) =>
    fetch(resolveApiUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json());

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

  afterAll(() => socket?.close());

  it("broadcasts emergency.created in under 1 s and the reducer shows it", async () => {
    const started = Date.now();
    const created = await post("/api/v1/emergencies/trigger", {
      user_id: "usr_contract_test",
      victim_alias: "Contrato",
      trigger_type: "KINEMATIC_STRUGGLE",
      confidence: 0.81,
      location: { lat: 28.6353, lng: -106.0889, accuracy_m: 10 },
      device_state: { battery_pct: 64 },
    });
    emergencyId = created.emergency_id;

    const message = await waitFor("emergency.created");
    expect(Date.now() - started).toBeLessThan(1_000);

    const state = emergenciesReducer(initialEmergenciesState, { type: "event", message, at: 1 });
    expect(state.byId[emergencyId]).toMatchObject({
      trigger_type: "KINEMATIC_STRUGGLE",
      confidence: 0.81,
      location: { lat: 28.6353, lng: -106.0889 },
    });
  });

  it("returns location and battery through GET /active after telemetry", async () => {
    await post(`/api/v1/emergencies/${emergencyId}/telemetry`, {
      lat: 28.6354,
      lng: -106.089,
      accuracy_m: 8,
      battery_pct: 63,
    });
    await waitFor("emergency.telemetry");

    const active = (await fetchActiveEmergencies()).map(fromDetail);
    expect(active.find((e) => e.emergency_id === emergencyId)).toMatchObject({
      battery_pct: 63,
      location: { lat: 28.6354, lng: -106.089 },
    });
  });

  it("acknowledges through the dashboard client", async () => {
    const detail = await acknowledgeEmergency(emergencyId);

    expect(detail.status).toBe("ACKNOWLEDGED");
    await waitFor("emergency.acknowledged");
  });

  it("resolves through the dashboard client and drops it from GET /active", async () => {
    const response = await resolveEmergency(emergencyId);

    expect(response).toMatchObject({ ok: true, status: "RESOLVED", emergency_id: emergencyId });
    await waitFor("emergency.resolved");
    const active = await fetchActiveEmergencies();
    expect(active.some((e) => e.emergency_id === emergencyId)).toBe(false);
  });
});
