import { describe, expect, it } from "vitest";
import type { IoTZoneState } from "@/features/emergencies/model/contracts";
import { applyIotEvent, buildIotCommand } from "./iot-zone";

const zone = (overrides: Partial<IoTZoneState> = {}): IoTZoneState => ({
  zone_id: "cuadra_chihuahua_01",
  exterior_lights_on: false,
  community_siren_on: false,
  updated_at: "2026-11-28T22:00:00.000Z",
  ...overrides,
});

describe("applyIotEvent", () => {
  it("turns lights and siren on when iot.updated arrives for the zone", () => {
    const next = applyIotEvent(
      zone(),
      "cuadra_chihuahua_01",
      {
        event: "iot.updated",
        data: { zone_id: "cuadra_chihuahua_01", exterior_lights_on: true, community_siren_on: true },
      },
      "2026-11-28T22:10:01.000Z",
    );

    expect(next).toEqual(
      zone({ exterior_lights_on: true, community_siren_on: true, updated_at: "2026-11-28T22:10:01.000Z" }),
    );
  });

  it("creates the state when the first update arrives before the initial GET", () => {
    const next = applyIotEvent(
      null,
      "cuadra_chihuahua_01",
      {
        event: "iot.updated",
        data: { zone_id: "cuadra_chihuahua_01", exterior_lights_on: true, community_siren_on: false },
      },
      "2026-11-28T22:10:01.000Z",
    );

    expect(next?.exterior_lights_on).toBe(true);
  });

  it("ignores updates for other zones and non-IoT events", () => {
    const current = zone();

    expect(
      applyIotEvent(current, "cuadra_chihuahua_01", {
        event: "iot.updated",
        data: { zone_id: "otra_cuadra", exterior_lights_on: true, community_siren_on: true },
      }, "x"),
    ).toBe(current);
    expect(
      applyIotEvent(current, "cuadra_chihuahua_01", {
        event: "emergency.resolved",
        data: { emergency_id: "emg_101", status: "RESOLVED" },
      }, "x"),
    ).toBe(current);
  });
});

describe("buildIotCommand", () => {
  it("uses ACTIVATE when both devices turn on", () => {
    expect(buildIotCommand({ lights: true, siren: true }, "emg_101")).toEqual({
      command: "ACTIVATE",
      exterior_lights_on: true,
      community_siren_on: true,
      emergency_id: "emg_101",
    });
  });

  it("uses DEACTIVATE when both devices turn off", () => {
    expect(buildIotCommand({ lights: false, siren: false }, null)).toEqual({
      command: "DEACTIVATE",
      exterior_lights_on: false,
      community_siren_on: false,
      emergency_id: null,
    });
  });

  it("uses SET with both values so toggling one device keeps the other as it is", () => {
    expect(buildIotCommand({ lights: false, siren: true }, null)).toEqual({
      command: "SET",
      exterior_lights_on: false,
      community_siren_on: true,
      emergency_id: null,
    });
  });
});
