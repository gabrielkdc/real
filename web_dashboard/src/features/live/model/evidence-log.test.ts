import { describe, expect, it } from "vitest";
import type { EmergencyDetail } from "@/features/emergencies/model/contracts";
import { selectEvidenceLog, selectSensorEvidence } from "./evidence-log";
import { createLiveEmergencyState, liveEmergencyReducer } from "./live-emergency-reducer";

const detail: EmergencyDetail = {
  emergency_id: "emg_101",
  user_id: "usr_demo_01",
  victim_alias: "María G.",
  trigger_type: "TACTILE_3_TAP",
  status: "ACKNOWLEDGED",
  coercion_detected: false,
  confidence: 0.95,
  ephemeral_token: "tok",
  iot_zone: "cuadra_chihuahua_01",
  iot_state: null,
  sensor_summary: {
    sensitivity: "Media",
    matched_keyword: "auxilio",
    tactile_intervals_ms: [340, 365],
    accel_rms: 6.8,
  },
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
      recorded_at: "2026-11-28T22:10:05.000Z",
    },
  ],
  audio_chunks: [{ seq: 1, url: "/a/1", duration_ms: 2500, created_at: "2026-11-28T22:10:03.000Z" }],
  created_at: "2026-11-28T22:10:00.000Z",
  acknowledged_at: "2026-11-28T22:12:00.000Z",
  acknowledged_by: "Central Vecinal",
  resolved_at: null,
};

const hydrated = () =>
  liveEmergencyReducer(createLiveEmergencyState("emg_101"), { type: "hydrate", detail, at: 0 });

describe("selectSensorEvidence", () => {
  it("lists the sensor data the trigger reported", () => {
    expect(selectSensorEvidence(hydrated())).toEqual([
      { label: "Intervalos táctiles", value: "340 ms · 365 ms" },
      { label: "Aceleración RMS", value: "6.8 m/s²" },
      { label: "Palabra clave", value: "auxilio" },
      { label: "Sensibilidad", value: "Media" },
    ]);
  });

  it("shows a dash for data the trigger did not include", () => {
    const state = liveEmergencyReducer(createLiveEmergencyState("emg_101"), {
      type: "hydrate",
      detail: { ...detail, sensor_summary: {} },
      at: 0,
    });

    expect(selectSensorEvidence(state).map((row) => row.value)).toEqual(["—", "—", "—", "—"]);
  });
});

describe("selectEvidenceLog", () => {
  it("builds a chronological log from the detail", () => {
    expect(selectEvidenceLog(hydrated()).map((e) => [e.at, e.label])).toEqual([
      ["2026-11-28T22:10:00.000Z", "Emergencia disparada (3 Golpes)"],
      ["2026-11-28T22:10:03.000Z", "Bloque de audio #1 recibido"],
      ["2026-11-28T22:10:05.000Z", "GPS 28.63530, -106.08890 · batería 78%"],
      ["2026-11-28T22:12:00.000Z", "Atención confirmada"],
    ]);
  });

  it("adds coercion and resolution from live events with their arrival time", () => {
    let state = hydrated();
    state = liveEmergencyReducer(state, {
      type: "event",
      message: { event: "emergency.coercion", data: { emergency_id: "emg_101", coercion_detected: true } },
      at: Date.parse("2026-11-28T22:13:00.000Z"),
    });
    state = liveEmergencyReducer(state, {
      type: "event",
      message: { event: "emergency.resolved", data: { emergency_id: "emg_101", status: "RESOLVED" } },
      at: Date.parse("2026-11-28T22:20:00.000Z"),
    });

    expect(selectEvidenceLog(state).slice(-2).map((e) => e.label)).toEqual([
      "Coacción detectada",
      "Emergencia resuelta",
    ]);
  });
});
