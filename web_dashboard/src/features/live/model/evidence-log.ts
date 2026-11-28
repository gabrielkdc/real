import { TRIGGER_LABELS } from "@/features/emergencies/model/trigger-labels";
import type { LiveEmergencyState, MilestoneKind } from "./live-emergency-reducer";

export interface EvidenceRow {
  label: string;
  value: string;
}

export interface EvidenceLogEntry {
  /** Stable key for rendering. */
  id: string;
  at: string;
  label: string;
}

const DASH = "—";

/** Sensor data reported by the trigger (sensor_summary), formatted for the evidence panel. */
export function selectSensorEvidence(state: LiveEmergencyState): EvidenceRow[] {
  const { tactile_intervals_ms, accel_rms, matched_keyword, sensitivity } = state.sensorSummary;
  return [
    {
      label: "Intervalos táctiles",
      value: tactile_intervals_ms?.length
        ? tactile_intervals_ms.map((ms) => `${ms} ms`).join(" · ")
        : DASH,
    },
    { label: "Aceleración RMS", value: typeof accel_rms === "number" ? `${accel_rms} m/s²` : DASH },
    { label: "Palabra clave", value: matched_keyword || DASH },
    { label: "Sensibilidad", value: sensitivity || DASH },
  ];
}

const MILESTONE_LABELS: Record<Exclude<MilestoneKind, "created">, string> = {
  coercion: "Coacción detectada",
  acknowledged: "Atención confirmada",
  resolved: "Emergencia resuelta",
};

/** Chronological log of everything known about the emergency: milestones, GPS fixes and audio. */
export function selectEvidenceLog(state: LiveEmergencyState): EvidenceLogEntry[] {
  const trigger = state.emergency ? ` (${TRIGGER_LABELS[state.emergency.trigger_type]})` : "";

  const milestones = state.milestones.map((m) => ({
    id: `milestone-${m.kind}`,
    at: m.at,
    label: m.kind === "created" ? `Emergencia disparada${trigger}` : MILESTONE_LABELS[m.kind],
  }));

  const fixes = state.track.map((p) => ({
    id: `gps-${p.recorded_at}`,
    at: p.recorded_at,
    label: `GPS ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}${
      p.battery_pct !== null ? ` · batería ${p.battery_pct}%` : ""
    }`,
  }));

  const audio = state.chunks.map((c) => ({
    id: `audio-${c.seq}`,
    at: c.created_at,
    label: `Bloque de audio #${c.seq} recibido`,
  }));

  return [...milestones, ...fixes, ...audio].toSorted((a, b) => a.at.localeCompare(b.at));
}
