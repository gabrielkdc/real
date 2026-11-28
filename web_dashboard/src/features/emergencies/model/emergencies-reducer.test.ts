import { describe, expect, it } from "vitest";
import type { Emergency, MonitorEvent } from "./contracts";
import {
  emergenciesReducer,
  initialEmergenciesState,
  selectActiveCount,
  selectHasCoercion,
  selectSortedEmergencies,
  type EmergenciesState,
} from "./emergencies-reducer";

const summary = (overrides: Partial<Emergency> = {}): Emergency => ({
  emergency_id: "emg_101",
  victim_alias: "María G.",
  trigger_type: "TACTILE_3_TAP",
  status: "ACTIVE",
  coercion_detected: false,
  confidence: 0.95,
  battery_pct: 78,
  location: { lat: 28.6353, lng: -106.0889 },
  ephemeral_token: "tok_abc123",
  iot_zone: "cuadra_chihuahua_01",
  created_at: "2026-11-28T22:10:00.000Z",
  ...overrides,
});

const applyEvent = (state: EmergenciesState, message: MonitorEvent, at = 1_000) =>
  emergenciesReducer(state, { type: "event", message, at });

const hydrate = (state: EmergenciesState, emergencies: Emergency[], requestedAt = 500) =>
  emergenciesReducer(state, { type: "hydrate", emergencies, requestedAt, at: requestedAt + 100 });

describe("emergenciesReducer", () => {
  it("adds an emergency from emergency.created with every field the feed shows", () => {
    const state = applyEvent(initialEmergenciesState, {
      event: "emergency.created",
      data: {
        emergency_id: "emg_101",
        victim_alias: "María G.",
        trigger_type: "KINEMATIC_STRUGGLE",
        coercion_detected: false,
        confidence: 0.81,
        battery_pct: 64,
        location: { lat: 28.6353, lng: -106.0889 },
        ephemeral_token: "tok_abc123",
        iot_zone: "cuadra_chihuahua_01",
        created_at: "2026-11-28T22:10:00.000Z",
      },
    });

    expect(selectSortedEmergencies(state)).toEqual([
      expect.objectContaining({
        emergency_id: "emg_101",
        trigger_type: "KINEMATIC_STRUGGLE",
        status: "ACTIVE",
        confidence: 0.81,
        battery_pct: 64,
      }),
    ]);
    expect(selectActiveCount(state)).toBe(1);
  });

  it("accepts the original emergency.created payload without the optional fields", () => {
    const state = applyEvent(initialEmergenciesState, {
      event: "emergency.created",
      data: {
        emergency_id: "emg_101",
        victim_alias: "María G.",
        trigger_type: "TACTILE_3_TAP",
        coercion_detected: false,
        ephemeral_token: "tok_abc123",
      },
    });

    expect(state.byId.emg_101).toMatchObject({
      status: "ACTIVE",
      confidence: null,
      battery_pct: null,
      location: null,
      iot_zone: null,
    });
    expect(typeof state.byId.emg_101.created_at).toBe("string");
  });

  it("updates battery and location on emergency.telemetry", () => {
    const state = applyEvent(hydrate(initialEmergenciesState, [summary()]), {
      event: "emergency.telemetry",
      data: { emergency_id: "emg_101", lat: 28.6354, lng: -106.089, battery_pct: 77 },
    });

    expect(state.byId.emg_101.battery_pct).toBe(77);
    expect(state.byId.emg_101.location).toEqual({ lat: 28.6354, lng: -106.089 });
  });

  it("ignores telemetry for an unknown emergency", () => {
    const before = hydrate(initialEmergenciesState, [summary()]);
    const after = applyEvent(before, {
      event: "emergency.telemetry",
      data: { emergency_id: "emg_999", lat: 1, lng: 2 },
    });

    expect(after).toBe(before);
  });

  it("flags coercion on emergency.coercion and keeps the alert active", () => {
    const state = applyEvent(hydrate(initialEmergenciesState, [summary()]), {
      event: "emergency.coercion",
      data: { emergency_id: "emg_101", coercion_detected: true },
    });

    expect(state.byId.emg_101.coercion_detected).toBe(true);
    expect(state.byId.emg_101.status).toBe("ACTIVE");
    expect(selectHasCoercion(state)).toBe(true);
  });

  it("never clears coercion when a later created event says false", () => {
    const flagged = hydrate(initialEmergenciesState, [summary({ coercion_detected: true })]);
    const state = applyEvent(flagged, {
      event: "emergency.created",
      data: { ...summary(), coercion_detected: false },
    });

    expect(state.byId.emg_101.coercion_detected).toBe(true);
  });

  it("marks the emergency as attended on emergency.acknowledged", () => {
    const state = applyEvent(hydrate(initialEmergenciesState, [summary()]), {
      event: "emergency.acknowledged",
      data: { emergency_id: "emg_101", status: "ACKNOWLEDGED" },
    });

    expect(state.byId.emg_101.status).toBe("ACKNOWLEDGED");
    expect(selectActiveCount(state)).toBe(1);
  });

  it("removes the emergency on emergency.resolved", () => {
    const state = applyEvent(hydrate(initialEmergenciesState, [summary()]), {
      event: "emergency.resolved",
      data: { emergency_id: "emg_101", status: "RESOLVED" },
    });

    expect(selectSortedEmergencies(state)).toEqual([]);
    expect(selectActiveCount(state)).toBe(0);
  });

  it("returns the same state for events the feed does not track", () => {
    const before = hydrate(initialEmergenciesState, [summary()]);

    expect(
      applyEvent(before, {
        event: "iot.updated",
        data: { zone_id: "z", exterior_lights_on: true, community_siren_on: true },
      }),
    ).toBe(before);
    expect(
      applyEvent(before, {
        event: "emergency.audio_chunk",
        data: { emergency_id: "emg_101", seq: 1, url: "/x", duration_ms: 2500 },
      }),
    ).toBe(before);
  });

  it("applies REST responses through upsert and drops RESOLVED ones", () => {
    const base = hydrate(initialEmergenciesState, [summary()]);
    const acked = emergenciesReducer(base, {
      type: "upsert",
      emergency: summary({ status: "ACKNOWLEDGED" }),
      at: 2_000,
    });
    const resolved = emergenciesReducer(acked, {
      type: "upsert",
      emergency: summary({ status: "RESOLVED" }),
      at: 3_000,
    });

    expect(acked.byId.emg_101.status).toBe("ACKNOWLEDGED");
    expect(resolved.byId.emg_101).toBeUndefined();
  });

  it("removes the emergency on a remove action (POST /resolve returns no detail)", () => {
    const state = emergenciesReducer(hydrate(initialEmergenciesState, [summary()]), {
      type: "remove",
      emergencyId: "emg_101",
    });

    expect(state.byId.emg_101).toBeUndefined();
  });

  describe("hydrate", () => {
    it("loads the active list from GET /emergencies/active, skipping RESOLVED items", () => {
      const state = hydrate(initialEmergenciesState, [
        summary(),
        summary({ emergency_id: "emg_102", status: "RESOLVED" }),
      ]);

      expect(Object.keys(state.byId)).toEqual(["emg_101"]);
    });

    it("drops local items the server no longer lists when they are older than the request", () => {
      const stale = applyEvent(
        initialEmergenciesState,
        { event: "emergency.created", data: summary({ emergency_id: "emg_old" }) },
        100,
      );

      const state = hydrate(stale, [summary()], 500);

      expect(Object.keys(state.byId)).toEqual(["emg_101"]);
    });

    it("keeps items that arrived over WebSocket after the request started", () => {
      const fresh = applyEvent(
        initialEmergenciesState,
        { event: "emergency.created", data: summary({ emergency_id: "emg_new" }) },
        550,
      );

      const state = hydrate(fresh, [summary()], 500);

      expect(Object.keys(state.byId).sort()).toEqual(["emg_101", "emg_new"]);
    });

    it("keeps a coercion flag that arrived over WebSocket after the request started", () => {
      const base = hydrate(initialEmergenciesState, [summary()], 100);
      const flagged = applyEvent(
        base,
        { event: "emergency.coercion", data: { emergency_id: "emg_101", coercion_detected: true } },
        550,
      );

      const state = hydrate(flagged, [summary({ coercion_detected: false })], 500);

      expect(state.byId.emg_101.coercion_detected).toBe(true);
    });
  });
});

describe("selectSortedEmergencies", () => {
  it("puts coercion first, then active before attended, then newest first", () => {
    const state = hydrate(initialEmergenciesState, [
      summary({ emergency_id: "old_active", created_at: "2026-11-28T22:00:00.000Z" }),
      summary({ emergency_id: "new_active", created_at: "2026-11-28T22:20:00.000Z" }),
      summary({
        emergency_id: "acked",
        status: "ACKNOWLEDGED",
        created_at: "2026-11-28T22:30:00.000Z",
      }),
      summary({
        emergency_id: "coerced",
        coercion_detected: true,
        status: "ACKNOWLEDGED",
        created_at: "2026-11-28T21:00:00.000Z",
      }),
    ]);

    expect(selectSortedEmergencies(state).map((e) => e.emergency_id)).toEqual([
      "coerced",
      "new_active",
      "old_active",
      "acked",
    ]);
  });
});
