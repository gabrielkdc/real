import { describe, expect, it } from "vitest";
import { parseMonitorEvent } from "./parse-monitor-event";

describe("parseMonitorEvent", () => {
  it("parses a known event envelope", () => {
    const raw = JSON.stringify({
      event: "emergency.coercion",
      data: { emergency_id: "emg_101", coercion_detected: true },
    });

    expect(parseMonitorEvent(raw)).toEqual({
      event: "emergency.coercion",
      data: { emergency_id: "emg_101", coercion_detected: true },
    });
  });

  it.each([
    ["invalid JSON", "{not json"],
    ["a non-object", "42"],
    ["a missing data object", JSON.stringify({ event: "emergency.created" })],
    ["an unknown event name", JSON.stringify({ event: "user.login", data: {} })],
    [
      "an emergency event without emergency_id",
      JSON.stringify({ event: "emergency.resolved", data: { status: "RESOLVED" } }),
    ],
  ])("returns null for %s", (_label, raw) => {
    expect(parseMonitorEvent(raw)).toBeNull();
  });

  it("parses iot.updated, which carries zone_id instead of emergency_id", () => {
    const raw = JSON.stringify({
      event: "iot.updated",
      data: { zone_id: "z1", exterior_lights_on: true, community_siren_on: false },
    });

    expect(parseMonitorEvent(raw)?.event).toBe("iot.updated");
  });
});
