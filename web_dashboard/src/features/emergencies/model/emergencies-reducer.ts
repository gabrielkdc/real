import type { EmergencyCreatedData, EmergencySummary, MonitorEvent } from "./contracts";

/** Emergency as tracked by the dashboard; `updatedAt` is client time (ms) of the last change. */
export interface TrackedEmergency extends EmergencySummary {
  updatedAt: number;
}

export interface EmergenciesState {
  byId: Record<string, TrackedEmergency>;
}

export type EmergenciesAction =
  /** Initial or resync load. `requestedAt` is when the GET request started. */
  | { type: "hydrate"; emergencies: EmergencySummary[]; requestedAt: number; at: number }
  | { type: "event"; message: MonitorEvent; at: number }
  /** REST response from /acknowledge or /resolve. */
  | { type: "upsert"; emergency: EmergencySummary; at: number };

export const initialEmergenciesState: EmergenciesState = { byId: {} };

function fromCreatedEvent(data: EmergencyCreatedData, at: number): EmergencySummary {
  return {
    emergency_id: data.emergency_id,
    victim_alias: data.victim_alias,
    trigger_type: data.trigger_type,
    status: data.status ?? "ACTIVE",
    coercion_detected: data.coercion_detected,
    confidence: data.confidence ?? null,
    battery_pct: data.battery_pct ?? null,
    location: data.location ?? null,
    ephemeral_token: data.ephemeral_token,
    iot_zone: data.iot_zone ?? null,
    created_at: data.created_at ?? new Date(at).toISOString(),
  };
}

/** Coercion is sticky: once detected it never goes back to false on the dashboard. */
function merge(
  existing: TrackedEmergency | undefined,
  incoming: EmergencySummary,
  at: number,
): TrackedEmergency {
  return {
    ...existing,
    ...incoming,
    coercion_detected: Boolean(existing?.coercion_detected) || incoming.coercion_detected,
    updatedAt: at,
  };
}

function upsert(state: EmergenciesState, incoming: EmergencySummary, at: number): EmergenciesState {
  if (incoming.status === "RESOLVED") return remove(state, incoming.emergency_id);
  const existing = state.byId[incoming.emergency_id];
  return { byId: { ...state.byId, [incoming.emergency_id]: merge(existing, incoming, at) } };
}

function remove(state: EmergenciesState, id: string): EmergenciesState {
  if (!(id in state.byId)) return state;
  const byId = { ...state.byId };
  delete byId[id];
  return { byId };
}

function patch(
  state: EmergenciesState,
  id: string,
  changes: Partial<EmergencySummary>,
  at: number,
): EmergenciesState {
  const existing = state.byId[id];
  if (!existing) return state;
  return { byId: { ...state.byId, [id]: { ...existing, ...changes, updatedAt: at } } };
}

function applyEvent(state: EmergenciesState, message: MonitorEvent, at: number): EmergenciesState {
  switch (message.event) {
    case "emergency.created":
      return upsert(state, fromCreatedEvent(message.data, at), at);
    case "emergency.telemetry": {
      const { emergency_id, lat, lng, battery_pct } = message.data;
      const existing = state.byId[emergency_id];
      if (!existing) return state;
      return patch(
        state,
        emergency_id,
        { location: { lat, lng }, battery_pct: battery_pct ?? existing.battery_pct },
        at,
      );
    }
    case "emergency.coercion":
      return patch(state, message.data.emergency_id, { coercion_detected: true }, at);
    case "emergency.acknowledged":
      return patch(state, message.data.emergency_id, { status: "ACKNOWLEDGED" }, at);
    case "emergency.resolved":
      return remove(state, message.data.emergency_id);
    default:
      return state;
  }
}

/**
 * Replaces the list with the server snapshot, except for local items that changed
 * after the request started: those came over the WebSocket and are newer than the snapshot.
 */
function hydrate(
  state: EmergenciesState,
  emergencies: EmergencySummary[],
  requestedAt: number,
  at: number,
): EmergenciesState {
  const byId: Record<string, TrackedEmergency> = {};

  for (const local of Object.values(state.byId)) {
    if (local.updatedAt > requestedAt) byId[local.emergency_id] = local;
  }

  for (const incoming of emergencies) {
    if (incoming.status === "RESOLVED") continue;
    const newerLocal = byId[incoming.emergency_id];
    byId[incoming.emergency_id] = newerLocal
      ? { ...newerLocal, coercion_detected: newerLocal.coercion_detected || incoming.coercion_detected }
      : merge(state.byId[incoming.emergency_id], incoming, at);
  }

  return { byId };
}

export function emergenciesReducer(
  state: EmergenciesState,
  action: EmergenciesAction,
): EmergenciesState {
  switch (action.type) {
    case "hydrate":
      return hydrate(state, action.emergencies, action.requestedAt, action.at);
    case "event":
      return applyEvent(state, action.message, action.at);
    case "upsert":
      return upsert(state, action.emergency, action.at);
  }
}

const rank = (e: EmergencySummary) => (e.coercion_detected ? 0 : e.status === "ACTIVE" ? 1 : 2);

export function selectSortedEmergencies(state: EmergenciesState): TrackedEmergency[] {
  return Object.values(state.byId).toSorted(
    (a, b) => rank(a) - rank(b) || b.created_at.localeCompare(a.created_at),
  );
}

export function selectActiveCount(state: EmergenciesState): number {
  return Object.keys(state.byId).length;
}

export function selectHasCoercion(state: EmergenciesState): boolean {
  return Object.values(state.byId).some((e) => e.coercion_detected);
}
