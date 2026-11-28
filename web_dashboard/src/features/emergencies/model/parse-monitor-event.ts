import type { MonitorEvent, MonitorEventName } from "./contracts";

const KNOWN_EVENTS = new Set<MonitorEventName>([
  "emergency.created",
  "emergency.telemetry",
  "emergency.coercion",
  "emergency.acknowledged",
  "emergency.resolved",
  "emergency.audio_chunk",
  "iot.updated",
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Parses a raw WebSocket frame into a known event, or null when it does not match the contract. */
export function parseMonitorEvent(raw: string): MonitorEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isRecord(parsed) || !isRecord(parsed.data)) return null;
  const { event, data } = parsed;
  if (typeof event !== "string" || !KNOWN_EVENTS.has(event as MonitorEventName)) return null;

  const idKey = event === "iot.updated" ? "zone_id" : "emergency_id";
  if (typeof data[idKey] !== "string") return null;

  return parsed as unknown as MonitorEvent;
}
