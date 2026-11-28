import type { Emergency, EmergencyDetail } from "./contracts";

/** Maps the backend EmergencyDetailResponse into the dashboard model. */
export function fromDetail(detail: EmergencyDetail): Emergency {
  const latest = detail.latest_location;
  return {
    emergency_id: detail.emergency_id,
    victim_alias: detail.victim_alias,
    trigger_type: detail.trigger_type,
    status: detail.status,
    coercion_detected: detail.coercion_detected,
    confidence: detail.confidence,
    battery_pct: latest?.battery_pct ?? null,
    location: latest ? { lat: latest.lat, lng: latest.lng } : null,
    ephemeral_token: detail.ephemeral_token,
    iot_zone: detail.iot_zone,
    created_at: detail.created_at,
  };
}
