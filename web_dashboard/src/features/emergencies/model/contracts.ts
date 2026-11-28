// Shared contracts mirrored from docs/tech/SDD.md Section 6.
// Update the SDD first before changing any of these shapes.

export const TRIGGER_TYPES = [
  "TACTILE_3_TAP",
  "VOICE_KEYWORD",
  "KINEMATIC_FALL",
  "KINEMATIC_STRUGGLE",
  "MULTIMODAL",
  "COERCION_SEQUENCE",
  "MANUAL_TEST",
] as const;

export type TriggerType = (typeof TRIGGER_TYPES)[number];

export type EmergencyStatus = "ACTIVE" | "ACKNOWLEDGED" | "RESOLVED";

export interface GeoPoint {
  lat: number;
  lng: number;
}

/** Response item of GET /api/v1/emergencies/active, /acknowledge and /resolve. */
export interface EmergencySummary {
  emergency_id: string;
  victim_alias: string;
  trigger_type: TriggerType;
  status: EmergencyStatus;
  coercion_detected: boolean;
  confidence: number | null;
  battery_pct: number | null;
  location: GeoPoint | null;
  ephemeral_token: string;
  iot_zone: string | null;
  created_at: string;
}

/** `emergency.created` data. Newer fields are optional so older backends still parse. */
export type EmergencyCreatedData = Pick<
  EmergencySummary,
  "emergency_id" | "victim_alias" | "trigger_type" | "coercion_detected" | "ephemeral_token"
> &
  Partial<
    Pick<EmergencySummary, "status" | "confidence" | "battery_pct" | "location" | "iot_zone" | "created_at">
  >;

export type MonitorEvent =
  | { event: "emergency.created"; data: EmergencyCreatedData }
  | {
      event: "emergency.telemetry";
      data: { emergency_id: string; lat: number; lng: number; battery_pct?: number };
    }
  | {
      event: "emergency.coercion";
      data: { emergency_id: string; coercion_detected: true; message?: string };
    }
  | { event: "emergency.acknowledged"; data: { emergency_id: string; status: "ACKNOWLEDGED" } }
  | {
      event: "emergency.resolved";
      data: { emergency_id: string; status: "RESOLVED"; resolved_at?: string };
    }
  | {
      event: "emergency.audio_chunk";
      data: { emergency_id: string; seq: number; url: string; duration_ms: number };
    }
  | {
      event: "iot.updated";
      data: { zone_id: string; exterior_lights_on: boolean; community_siren_on: boolean };
    };

export type MonitorEventName = MonitorEvent["event"];
