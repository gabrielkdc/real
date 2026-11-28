// Shared contracts mirrored from docs/tech/SDD.md Section 6 and backend/app/schemas.py.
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

export interface TelemetryPoint {
  id: number;
  emergency_id: string;
  lat: number;
  lng: number;
  accuracy_m: number | null;
  battery_pct: number | null;
  recorded_at: string;
}

export interface AudioChunkMetadata {
  seq: number;
  url: string;
  duration_ms: number;
  created_at: string;
}

export interface IoTZoneState {
  zone_id: string;
  exterior_lights_on: boolean;
  community_siren_on: boolean;
  updated_at: string;
}

export interface SensorSummary {
  sensitivity?: string;
  matched_keyword?: string | null;
  tactile_intervals_ms?: number[];
  accel_rms?: number;
  audio_peak_db?: number;
  [key: string]: unknown;
}

/** Backend `EmergencyDetailResponse`: GET /active (array), GET /live/{token}, POST /acknowledge. */
export interface EmergencyDetail {
  emergency_id: string;
  user_id: string;
  victim_alias: string;
  trigger_type: TriggerType;
  status: EmergencyStatus;
  coercion_detected: boolean;
  confidence: number;
  ephemeral_token: string;
  iot_zone: string;
  iot_state: IoTZoneState | null;
  sensor_summary: SensorSummary;
  payload_config: Record<string, unknown>;
  latest_location: TelemetryPoint | null;
  telemetry: TelemetryPoint[];
  audio_chunks: AudioChunkMetadata[];
  created_at: string;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  resolved_at: string | null;
}

/** Backend `ResolveResponse`: POST /resolve. */
export interface ResolveResponse {
  ok: boolean;
  emergency_id: string;
  status: "RESOLVED";
  message: string;
}

/** Dashboard model of one emergency, built from either a REST detail or WebSocket events. */
export interface Emergency {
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

/** `emergency.created` data as broadcast by backend/app/services/hooks.py. */
export interface EmergencyCreatedData {
  emergency_id: string;
  victim_alias: string;
  trigger_type: TriggerType;
  coercion_detected: boolean;
  ephemeral_token: string;
  location?: (GeoPoint & { accuracy_m?: number | null }) | null;
  iot_zone?: string | null;
  confidence?: number | null;
  created_at?: string | null;
  status?: EmergencyStatus;
  battery_pct?: number | null;
}

export type MonitorEvent =
  | { event: "emergency.created"; data: EmergencyCreatedData }
  | {
      event: "emergency.telemetry";
      data: {
        emergency_id: string;
        lat: number;
        lng: number;
        battery_pct?: number | null;
        accuracy_m?: number | null;
        recorded_at?: string | null;
      };
    }
  | {
      event: "emergency.coercion";
      data: { emergency_id: string; coercion_detected: true; message?: string };
    }
  | {
      event: "emergency.acknowledged";
      data: {
        emergency_id: string;
        status: "ACKNOWLEDGED";
        acknowledged_by?: string | null;
        acknowledged_at?: string | null;
      };
    }
  | { event: "emergency.resolved"; data: { emergency_id: string; status: "RESOLVED" } }
  | {
      event: "emergency.audio_chunk";
      data: { emergency_id: string; seq: number; url: string; duration_ms: number };
    }
  | {
      event: "iot.updated";
      data: { zone_id: string; exterior_lights_on: boolean; community_siren_on: boolean };
    };

export type MonitorEventName = MonitorEvent["event"];
