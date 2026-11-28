import type {
  AudioChunkMetadata,
  Emergency,
  EmergencyDetail,
  GeoPoint,
  MonitorEvent,
  SensorSummary,
} from "@/features/emergencies/model/contracts";
import { fromDetail } from "@/features/emergencies/model/from-detail";
import { mergeChunks } from "./audio-queue";

export const DEFAULT_MAP_CENTER: GeoPoint = { lat: 28.6353, lng: -106.0889 };

export interface TrackPoint extends GeoPoint {
  recorded_at: string;
  battery_pct: number | null;
}

export type MilestoneKind = "created" | "coercion" | "acknowledged" | "resolved";

export interface Milestone {
  kind: MilestoneKind;
  at: string;
}

/** Live view of one emergency: used by the Central detail panel and by /live/[token]. */
export interface LiveEmergencyState {
  /** Null on /live/[token] until the detail loads; that socket is already scoped to one emergency. */
  emergencyId: string | null;
  hydrated: boolean;
  emergency: Emergency | null;
  sensorSummary: SensorSummary;
  track: TrackPoint[];
  chunks: AudioChunkMetadata[];
  /** One entry per kind; the first known time wins. */
  milestones: Milestone[];
}

/** `at` is the client time (ms) the action happened; used when the payload carries no timestamp. */
export type LiveEmergencyAction =
  | { type: "hydrate"; detail: EmergencyDetail; at: number }
  | { type: "event"; message: MonitorEvent; at: number };

export function createLiveEmergencyState(emergencyId: string | null): LiveEmergencyState {
  return {
    emergencyId,
    hydrated: false,
    emergency: null,
    sensorSummary: {},
    track: [],
    chunks: [],
    milestones: [],
  };
}

const iso = (ms: number) => new Date(ms).toISOString();

function mergeTrack(existing: TrackPoint[], incoming: TrackPoint[]): TrackPoint[] {
  const known = new Set(existing.map((p) => p.recorded_at));
  const fresh = incoming.filter((p) => !known.has(p.recorded_at));
  if (fresh.length === 0) return existing;
  return [...existing, ...fresh].toSorted((a, b) => a.recorded_at.localeCompare(b.recorded_at));
}

function mergeMilestones(existing: Milestone[], incoming: Milestone[]): Milestone[] {
  const known = new Set(existing.map((m) => m.kind));
  const fresh = incoming.filter((m) => !known.has(m.kind));
  return fresh.length === 0 ? existing : [...existing, ...fresh];
}

function patchEmergency(state: LiveEmergencyState, changes: Partial<Emergency>): LiveEmergencyState {
  if (!state.emergency) return state;
  return { ...state, emergency: { ...state.emergency, ...changes } };
}

function withMilestone(state: LiveEmergencyState, milestone: Milestone): LiveEmergencyState {
  const milestones = mergeMilestones(state.milestones, [milestone]);
  return milestones === state.milestones ? state : { ...state, milestones };
}

function hydrate(state: LiveEmergencyState, detail: EmergencyDetail): LiveEmergencyState {
  if (state.emergencyId !== null && state.emergencyId !== detail.emergency_id) return state;
  const track = detail.telemetry.map(({ lat, lng, recorded_at, battery_pct }) => ({
    lat,
    lng,
    recorded_at,
    battery_pct,
  }));
  const milestones: Milestone[] = [{ kind: "created", at: detail.created_at }];
  if (detail.acknowledged_at) milestones.push({ kind: "acknowledged", at: detail.acknowledged_at });
  if (detail.resolved_at) milestones.push({ kind: "resolved", at: detail.resolved_at });
  const emergency = fromDetail(detail);

  return {
    emergencyId: detail.emergency_id,
    hydrated: true,
    emergency: {
      ...emergency,
      coercion_detected: emergency.coercion_detected || Boolean(state.emergency?.coercion_detected),
    },
    sensorSummary: detail.sensor_summary,
    track: mergeTrack(state.track, track),
    chunks: mergeChunks(state.chunks, detail.audio_chunks),
    milestones: mergeMilestones(state.milestones, milestones),
  };
}

function applyEvent(state: LiveEmergencyState, message: MonitorEvent, at: number): LiveEmergencyState {
  if (message.event === "iot.updated") return state;
  if (state.emergencyId !== null && message.data.emergency_id !== state.emergencyId) return state;

  switch (message.event) {
    case "emergency.telemetry": {
      const { lat, lng, battery_pct, recorded_at } = message.data;
      const point = { lat, lng, recorded_at: recorded_at ?? iso(at), battery_pct: battery_pct ?? null };
      const next = { ...state, track: mergeTrack(state.track, [point]) };
      return patchEmergency(next, {
        location: { lat, lng },
        ...(battery_pct != null ? { battery_pct } : {}),
      });
    }
    case "emergency.audio_chunk": {
      const { seq, url, duration_ms } = message.data;
      const chunks = mergeChunks(state.chunks, [{ seq, url, duration_ms, created_at: iso(at) }]);
      return chunks === state.chunks ? state : { ...state, chunks };
    }
    case "emergency.coercion":
      return withMilestone(patchEmergency(state, { coercion_detected: true }), {
        kind: "coercion",
        at: iso(at),
      });
    case "emergency.acknowledged":
      return withMilestone(patchEmergency(state, { status: "ACKNOWLEDGED" }), {
        kind: "acknowledged",
        at: message.data.acknowledged_at ?? iso(at),
      });
    case "emergency.resolved":
      return withMilestone(patchEmergency(state, { status: "RESOLVED" }), {
        kind: "resolved",
        at: iso(at),
      });
    default:
      return state;
  }
}

export function liveEmergencyReducer(
  state: LiveEmergencyState,
  action: LiveEmergencyAction,
): LiveEmergencyState {
  switch (action.type) {
    case "hydrate":
      return hydrate(state, action.detail);
    case "event":
      return applyEvent(state, action.message, action.at);
  }
}

export function selectMapCenter(state: LiveEmergencyState): GeoPoint {
  const last = state.track.at(-1);
  if (last) return { lat: last.lat, lng: last.lng };
  return state.emergency?.location ?? DEFAULT_MAP_CENTER;
}
