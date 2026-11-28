import { describe, expect, it } from "vitest";
import type { EmergencyDetail } from "./contracts";
import { fromDetail } from "./from-detail";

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
  telemetry: [],
  audio_chunks: [],
  created_at: "2026-11-28T22:10:00.000Z",
  acknowledged_at: null,
  acknowledged_by: null,
  resolved_at: null,
  ...overrides,
});

describe("fromDetail", () => {
  it("takes location and battery from latest_location", () => {
    const emergency = fromDetail(
      detail({
        latest_location: {
          id: 7,
          emergency_id: "emg_101",
          lat: 28.6354,
          lng: -106.089,
          accuracy_m: 10,
          battery_pct: 77,
          recorded_at: "2026-11-28T22:10:05.000Z",
        },
      }),
    );

    expect(emergency.location).toEqual({ lat: 28.6354, lng: -106.089 });
    expect(emergency.battery_pct).toBe(77);
  });

  it("uses null location and battery when no telemetry arrived yet", () => {
    const emergency = fromDetail(detail());

    expect(emergency.location).toBeNull();
    expect(emergency.battery_pct).toBeNull();
  });

  it("keeps the identity, status, coercion and confidence fields", () => {
    expect(fromDetail(detail({ status: "ACKNOWLEDGED", coercion_detected: true }))).toEqual({
      emergency_id: "emg_101",
      victim_alias: "María G.",
      trigger_type: "TACTILE_3_TAP",
      status: "ACKNOWLEDGED",
      coercion_detected: true,
      confidence: 0.95,
      battery_pct: null,
      location: null,
      ephemeral_token: "tok_abc123",
      iot_zone: "cuadra_chihuahua_01",
      created_at: "2026-11-28T22:10:00.000Z",
    });
  });
});
