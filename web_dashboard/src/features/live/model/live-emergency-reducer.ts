import type {
  AudioChunkMetadata,
  Emergency,
  EmergencyDetail,
  GeoPoint,
  MonitorEvent,
} from "@/features/emergencies/model/contracts";
import { fromDetail } from "@/features/emergencies/model/from-detail";
import { mergeChunks } from "./audio-queue";

export const DEFAULT_MAP_CENTER: GeoPoint = { lat: 28.6353, lng: -106.0889 };

export interface TrackPoint extends GeoPoint {
  recorded_at: string;
}

/** Live view of one emergency: used by the Central detail panel and by /live/[token]. */
export interface LiveEmergencyState {
  /** Null on /live/[token] until the detail loads; that socket is already scoped to one emergency. */
  emergencyId: string | null;
  hydrated: boolean;
  emergency: Emergency | null;
  track: TrackPoint[];
  chunks: AudioChunkMetadata[];
}

export type LiveEmergencyAction =
  | { type: "hydrate"; detail: EmergencyDetail }
  | { type: "event"; message: MonitorEvent };

export function createLiveEmergencyState(emergencyId: string | null): LiveEmergencyState {
  return { emergencyId, hydrated: false, emergency: null, track: [], chunks: [] };
}

function mergeTrack(existing: TrackPoint[], incoming: TrackPoint[]): TrackPoint[] {
  const known = new Set(existing.map((p) => p.recorded_at));
  const fresh = incoming.filter((p) => !known.has(p.recorded_at));
  if (fresh.length === 0) return existing;
  return [...existing, ...fresh].toSorted((a, b) => a.recorded_at.localeCompare(b.recorded_at));
}

function patchEmergency(state: LiveEmergencyState, changes: Partial<Emergency>): LiveEmergencyState {
  if (!state.emergency) return state;
  return { ...state, emergency: { ...state.emergency, ...changes } };
}

function hydrate(state: LiveEmergencyState, detail: EmergencyDetail): LiveEmergencyState {
  if (state.emergencyId !== null && state.emergencyId !== detail.emergency_id) return state;
  const track = detail.telemetry.map(({ lat, lng, recorded_at }) => ({ lat, lng, recorded_at }));
  const emergency = fromDetail(detail);
  return {
    emergencyId: detail.emergency_id,
    hydrated: true,
    emergency: {
      ...emergency,
      coercion_detected: emergency.coercion_detected || Boolean(state.emergency?.coercion_detected),
    },
    track: mergeTrack(state.track, track),
    chunks: mergeChunks(state.chunks, detail.audio_chunks),
  };
}

function applyEvent(state: LiveEmergencyState, message: MonitorEvent): LiveEmergencyState {
  if (message.event === "iot.updated") return state;
  if (state.emergencyId !== null && message.data.emergency_id !== state.emergencyId) return state;

  switch (message.event) {
    case "emergency.telemetry": {
      const { lat, lng, battery_pct, recorded_at } = message.data;
      const point = { lat, lng, recorded_at: recorded_at ?? new Date().toISOString() };
      const next = { ...state, track: mergeTrack(state.track, [point]) };
      return patchEmergency(next, {
        location: { lat, lng },
        ...(battery_pct != null ? { battery_pct } : {}),
      });
    }
    case "emergency.audio_chunk": {
      const { seq, url, duration_ms } = message.data;
      const created_at = new Date().toISOString();
      const chunks = mergeChunks(state.chunks, [{ seq, url, duration_ms, created_at }]);
      return chunks === state.chunks ? state : { ...state, chunks };
    }
    case "emergency.coercion":
      return patchEmergency(state, { coercion_detected: true });
    case "emergency.acknowledged":
      return patchEmergency(state, { status: "ACKNOWLEDGED" });
    case "emergency.resolved":
      return patchEmergency(state, { status: "RESOLVED" });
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
      return applyEvent(state, action.message);
  }
}

export function selectMapCenter(state: LiveEmergencyState): GeoPoint {
  const last = state.track.at(-1);
  if (last) return { lat: last.lat, lng: last.lng };
  return state.emergency?.location ?? DEFAULT_MAP_CENTER;
}
