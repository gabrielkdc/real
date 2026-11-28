import { describe, expect, it } from "vitest";
import type { EmergencyDetail, MonitorEvent } from "@/features/emergencies/model/contracts";
import {
  createLiveEmergencyState,
  liveEmergencyReducer,
  selectMapCenter,
  DEFAULT_MAP_CENTER,
  type LiveEmergencyState,
} from "./live-emergency-reducer";

const detail = (overrides: Partial<EmergencyDetail> = {}): EmergencyDetail => ({
  emergency_id: "emg_101",
  user_id: "usr_demo_01",
  victim_alias: "María G.",
  trigger_type: "TACTILE_3_TAP",
  status: "ACTIVE",
  coercion_detected: false,
  confidence: 0.95,
  ephemeral_token: "tok_abc123",
  iot_zone: "cuadra_chihuahua_01",
  iot_state: null,
  sensor_summary: {},
  payload_config: {},
  latest_location: null,
  telemetry: [
    {
      id: 1,
      emergency_id: "emg_101",
      lat: 28.6353,
      lng: -106.0889,
      accuracy_m: 10,
      battery_pct: 78,
      recorded_at: "2026-11-28T22:10:00.000Z",
    },
  ],
  audio_chunks: [
    { seq: 1, url: "/a/1?token=tok", duration_ms: 2500, created_at: "2026-11-28T22:10:03.000Z" },
  ],
  created_at: "2026-11-28T22:10:00.000Z",
  acknowledged_at: null,
  acknowledged_by: null,
  resolved_at: null,
  ...overrides,
});

const event = (state: LiveEmergencyState, message: MonitorEvent) =>
  liveEmergencyReducer(state, { type: "event", message, at: 0 });

const telemetry = (recorded_at: string, lat: number): MonitorEvent => ({
  event: "emergency.telemetry",
  data: { emergency_id: "emg_101", lat, lng: -106.0889, battery_pct: 70, recorded_at },
});

describe("liveEmergencyReducer", () => {
  it("hydrates emergency, track and audio chunks from the REST detail", () => {
    const state = liveEmergencyReducer(createLiveEmergencyState("emg_101"), {
      type: "hydrate",
      detail: detail(),
      at: 0,
    });

    expect(state.hydrated).toBe(true);
    expect(state.emergency?.victim_alias).toBe("María G.");
    expect(state.track).toEqual([
      { lat: 28.6353, lng: -106.0889, recorded_at: "2026-11-28T22:10:00.000Z", battery_pct: 78 },
    ]);
    expect(state.chunks.map((c) => c.seq)).toEqual([1]);
  });

  it("ignores a detail for another emergency (stale request after re-selection)", () => {
    const initial = createLiveEmergencyState("emg_202");
    expect(liveEmergencyReducer(initial, { type: "hydrate", detail: detail(), at: 0 })).toBe(initial);
  });

  it("appends telemetry to the track and updates battery and location", () => {
    const hydrated = liveEmergencyReducer(createLiveEmergencyState("emg_101"), {
      type: "hydrate",
      detail: detail(),
      at: 0,
    });

    const state = event(hydrated, telemetry("2026-11-28T22:10:05.000Z", 28.6354));

    expect(state.track.map((p) => p.lat)).toEqual([28.6353, 28.6354]);
    expect(state.emergency?.location).toEqual({ lat: 28.6354, lng: -106.0889 });
    expect(state.emergency?.battery_pct).toBe(70);
  });

  it("does not duplicate a telemetry point already loaded by the detail", () => {
    const hydrated = liveEmergencyReducer(createLiveEmergencyState("emg_101"), {
      type: "hydrate",
      detail: detail(),
      at: 0,
    });

    const state = event(hydrated, telemetry("2026-11-28T22:10:00.000Z", 28.6353));

    expect(state.track).toHaveLength(1);
  });

  it("keeps chunks and telemetry that arrived before the detail finished loading", () => {
    let state = createLiveEmergencyState("emg_101");
    state = event(state, {
      event: "emergency.audio_chunk",
      data: { emergency_id: "emg_101", seq: 2, url: "/a/2?token=tok", duration_ms: 2500 },
    });
    state = event(state, telemetry("2026-11-28T22:10:05.000Z", 28.6354));

    state = liveEmergencyReducer(state, { type: "hydrate", detail: detail(), at: 0 });

    expect(state.chunks.map((c) => c.seq)).toEqual([1, 2]);
    expect(state.track.map((p) => p.recorded_at)).toEqual([
      "2026-11-28T22:10:00.000Z",
      "2026-11-28T22:10:05.000Z",
    ]);
  });

  it("ignores events for other emergencies on the shared monitor socket", () => {
    const hydrated = liveEmergencyReducer(createLiveEmergencyState("emg_101"), {
      type: "hydrate",
      detail: detail(),
      at: 0,
    });

    expect(
      event(hydrated, {
        event: "emergency.audio_chunk",
        data: { emergency_id: "emg_999", seq: 9, url: "/x", duration_ms: 2500 },
      }),
    ).toBe(hydrated);
  });

  it("accepts any emergency event before the id is known (token-scoped /ws/live socket)", () => {
    const state = event(createLiveEmergencyState(null), {
      event: "emergency.audio_chunk",
      data: { emergency_id: "emg_101", seq: 1, url: "/a/1", duration_ms: 2500 },
    });

    expect(state.chunks).toHaveLength(1);
  });

  it("tracks coercion, acknowledgement and resolution of the emergency", () => {
    let state = liveEmergencyReducer(createLiveEmergencyState("emg_101"), {
      type: "hydrate",
      detail: detail(),
      at: 0,
    });
    state = event(state, {
      event: "emergency.coercion",
      data: { emergency_id: "emg_101", coercion_detected: true },
    });
    expect(state.emergency?.coercion_detected).toBe(true);

    state = event(state, {
      event: "emergency.acknowledged",
      data: { emergency_id: "emg_101", status: "ACKNOWLEDGED" },
    });
    expect(state.emergency?.status).toBe("ACKNOWLEDGED");

    state = event(state, {
      event: "emergency.resolved",
      data: { emergency_id: "emg_101", status: "RESOLVED" },
    });
    expect(state.emergency?.status).toBe("RESOLVED");
  });
});

describe("selectMapCenter", () => {
  it("defaults to the Chihuahua demo location before any GPS fix", () => {
    expect(selectMapCenter(createLiveEmergencyState("emg_101"))).toEqual(DEFAULT_MAP_CENTER);
    expect(DEFAULT_MAP_CENTER).toEqual({ lat: 28.6353, lng: -106.0889 });
  });

  it("centers on the latest track point", () => {
    const hydrated = liveEmergencyReducer(createLiveEmergencyState("emg_101"), {
      type: "hydrate",
      detail: detail(),
      at: 0,
    });
    const state = event(hydrated, telemetry("2026-11-28T22:10:05.000Z", 28.7));

    expect(selectMapCenter(state)).toEqual({ lat: 28.7, lng: -106.0889 });
  });
});
