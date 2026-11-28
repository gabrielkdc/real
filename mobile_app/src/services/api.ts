import type {
  AppSettings,
  SensitivityLevel,
  SilentTriggerType,
} from '../types/app';

export interface LocationSnapshot {
  readonly lat: number;
  readonly lng: number;
  readonly accuracy_m: number;
}

export interface TriggerEmergencyRequest {
  readonly user_id: string;
  readonly trigger_type: SilentTriggerType;
  readonly confidence: number;
  readonly timestamp_utc: string;
  readonly coercion_detected: boolean;
  readonly location: LocationSnapshot | null;
  readonly device_state: {
    readonly battery_pct: number;
    readonly pocket_mode: boolean;
  };
  readonly payload_config: {
    readonly send_gps: boolean;
    readonly send_audio: boolean;
    readonly send_text: boolean;
    readonly audio_window_seconds: number;
  };
  readonly sensor_summary: {
    readonly sensitivity: SensitivityLevel;
    readonly matched_keyword: string | null;
    readonly tactile_intervals_ms: readonly number[];
    readonly accel_rms: number | null;
    readonly audio_peak_db: number | null;
  };
}

export interface TriggerEmergencyResponse {
  readonly emergency_id: string;
  readonly status?: string;
  readonly ephemeral_token?: string;
}

export interface TelemetryRequest {
  readonly lat: number;
  readonly lng: number;
  readonly accuracy_m: number;
  readonly battery_pct: number;
  readonly recorded_at?: string;
}

export interface AudioChunkUploadParams {
  readonly uri: string;
  readonly seq: number;
  readonly durationMs: number;
}

export type FetchLike = (
  input: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | FormData;
  }
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

export function normalizeBaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '');
}

export function buildTriggerPayload(params: {
  readonly settings: Pick<
    AppSettings,
    | 'userId'
    | 'sensitivity'
    | 'sendGps'
    | 'sendAudio'
    | 'sendText'
    | 'audioWindowSeconds'
  >;
  readonly triggerType: SilentTriggerType;
  readonly confidence: number;
  readonly coercionDetected: boolean;
  readonly location: LocationSnapshot | null;
  readonly batteryPct: number;
  readonly pocketMode: boolean;
  readonly matchedKeyword?: string | null;
  readonly tactileIntervalsMs?: readonly number[];
  readonly accelRms?: number | null;
  readonly audioPeakDb?: number | null;
  readonly timestampUtc?: string;
}): TriggerEmergencyRequest {
  return {
    user_id: params.settings.userId,
    trigger_type: params.triggerType,
    confidence: params.confidence,
    timestamp_utc: params.timestampUtc ?? new Date().toISOString(),
    coercion_detected: params.coercionDetected,
    location: params.settings.sendGps ? params.location : null,
    device_state: {
      battery_pct: Math.max(0, Math.min(100, Math.round(params.batteryPct))),
      pocket_mode: params.pocketMode,
    },
    payload_config: {
      send_gps: params.settings.sendGps,
      send_audio: params.settings.sendAudio,
      send_text: params.settings.sendText,
      audio_window_seconds: params.settings.audioWindowSeconds,
    },
    sensor_summary: {
      sensitivity: params.settings.sensitivity,
      matched_keyword: params.matchedKeyword ?? null,
      tactile_intervals_ms: params.tactileIntervalsMs ?? [],
      accel_rms: params.accelRms ?? null,
      audio_peak_db: params.audioPeakDb ?? null,
    },
  };
}

export async function triggerEmergency(
  baseUrl: string,
  payload: TriggerEmergencyRequest,
  fetchImpl: FetchLike = fetch
): Promise<TriggerEmergencyResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/trigger`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Trigger failed with HTTP ${res.status}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const emergencyId =
    typeof data.emergency_id === 'string'
      ? data.emergency_id
      : typeof data.id === 'string'
        ? data.id
        : `emg_local_${Date.now()}`;

  return {
    emergency_id: emergencyId,
    status: typeof data.status === 'string' ? data.status : undefined,
    ephemeral_token:
      typeof data.ephemeral_token === 'string'
        ? data.ephemeral_token
        : undefined,
  };
}

export async function sendTelemetry(
  baseUrl: string,
  emergencyId: string,
  payload: TelemetryRequest,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/telemetry`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new Error(`Telemetry failed with HTTP ${res.status}`);
  }
}

export async function uploadAudioChunk(
  baseUrl: string,
  emergencyId: string,
  chunk: AudioChunkUploadParams,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/audio-chunks`;
  const form = new FormData();
  form.append('seq', String(chunk.seq));
  form.append('duration_ms', String(chunk.durationMs));
  // React Native FormData file descriptor for multipart upload.
  form.append('file', {
    uri: chunk.uri,
    name: `chunk_${chunk.seq}.m4a`,
    type: 'audio/mp4',
  } as unknown as Blob);

  const res = await fetchImpl(url, {
    method: 'POST',
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Audio chunk upload failed with HTTP ${res.status}`);
  }
}

export async function resolveEmergency(
  baseUrl: string,
  emergencyId: string,
  isDuress: boolean,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/resolve`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ is_duress: isDuress }),
  });

  if (!res.ok) {
    throw new Error(`Resolve failed with HTTP ${res.status}`);
  }
}

export async function checkBackendHealth(
  baseUrl: string,
  fetchImpl: FetchLike = fetch
): Promise<boolean> {
  try {
    const url = `${normalizeBaseUrl(baseUrl)}/api/v1/health`;
    const res = await fetchImpl(url, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}

export async function acknowledgeEmergency(
  baseUrl: string,
  emergencyId: string,
  guardianUserId: string,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/acknowledge`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ guardian_user_id: guardianUserId }),
  });

  if (!res.ok) {
    throw new Error(`Acknowledge failed with HTTP ${res.status}`);
  }
}

export async function sendIotCommand(
  baseUrl: string,
  zoneId: string,
  command: 'ACTIVATE' | 'DEACTIVATE',
  emergencyId?: string,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/iot/${encodeURIComponent(zoneId)}/command`;
  const active = command === 'ACTIVATE';
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      command,
      emergency_id: emergencyId ?? null,
      exterior_lights_on: active,
      community_siren_on: active,
    }),
  });

  if (!res.ok) {
    throw new Error(`IoT command failed with HTTP ${res.status}`);
  }
}

export function buildGuardianWsUrl(baseUrl: string, userId: string): string {
  const normalized = normalizeBaseUrl(baseUrl);
  const wsBase = normalized.startsWith('https://')
    ? `wss://${normalized.slice('https://'.length)}`
    : normalized.startsWith('http://')
      ? `ws://${normalized.slice('http://'.length)}`
      : `wss://${normalized}`;
  return `${wsBase}/ws/guardian/${encodeURIComponent(userId)}`;
}

export function resolveAudioChunkUrl(baseUrl: string, chunkUrl: string): string {
  if (chunkUrl.startsWith('http://') || chunkUrl.startsWith('https://')) {
    return chunkUrl;
  }
  const normalized = normalizeBaseUrl(baseUrl);
  const path = chunkUrl.startsWith('/') ? chunkUrl : `/${chunkUrl}`;
  return `${normalized}${path}`;
}
