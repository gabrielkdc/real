import type {
  AppSettings,
  BackendContact,
  ContactKind,
  DeviceRole,
  SensitivityLevel,
  SilentTriggerType,
} from '../types/app';

export class ApiHttpError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiHttpError';
    this.status = status;
  }
}

/**
 * Per auth-contract.md & Issue #29:
 * 403, 409, 410, 413 on upload indicate a terminal condition — stop retrying.
 */
export function isTerminalUploadStatus(status: number): boolean {
  return status === 403 || status === 409 || status === 410 || status === 413;
}

export interface LocationSnapshot {
  readonly lat: number;
  readonly lng: number;
  readonly accuracy_m: number;
}

export interface TriggerEmergencyRequest {
  readonly user_id?: string;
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

/**
 * Intentionally omits ephemeral_token so the protected device never stores
 * or displays the live listening link token.
 */
export interface TriggerEmergencyResponse {
  readonly emergency_id: string;
  readonly status?: string;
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

export interface RegisterUserRequest {
  readonly alias: string;
  readonly role: 'PROTECTED' | 'GUARDIAN';
}

export interface RegisterUserResponse {
  readonly id: string;
  readonly alias: string;
  readonly role: 'PROTECTED' | 'GUARDIAN';
  readonly device_token: string | null;
}

export interface TelegramInviteResponse {
  readonly deep_link: string;
  readonly code?: string;
  readonly expires_at?: string;
}

export interface GuardianInviteResponse {
  readonly code: string;
  readonly expires_at?: string;
}

export interface AcceptGuardianInviteResponse {
  readonly protected_alias: string;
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

export function toBackendRole(role: DeviceRole): 'PROTECTED' | 'GUARDIAN' {
  return role === 'guardian' ? 'GUARDIAN' : 'PROTECTED';
}

export function buildAuthHeaders(
  deviceToken?: string | null,
  jsonContent = true
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (jsonContent) {
    headers['Content-Type'] = 'application/json';
  }
  if (deviceToken) {
    headers.Authorization = `Bearer ${deviceToken}`;
  }
  return headers;
}

export function buildTriggerPayload(params: {
  readonly userId?: string | null;
  readonly settings: Pick<
    AppSettings,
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
    ...(params.userId ? { user_id: params.userId } : {}),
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

/**
 * POST /api/v1/users/register
 * - Without deviceToken: creates a new device user (never sends id).
 * - With deviceToken: updates alias and role of the authenticated user.
 */
export async function registerUser(
  baseUrl: string,
  payload: RegisterUserRequest,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<RegisterUserResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/users/register`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify({
      alias: payload.alias.trim() || 'Usuario',
      role: payload.role,
    }),
  });

  if (!res.ok) {
    throw new ApiHttpError(res.status, `Register failed with HTTP ${res.status}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  return {
    id: String(data.id ?? ''),
    alias: String(data.alias ?? payload.alias),
    role: data.role === 'GUARDIAN' ? 'GUARDIAN' : 'PROTECTED',
    device_token:
      typeof data.device_token === 'string' ? data.device_token : null,
  };
}

export async function triggerEmergency(
  baseUrl: string,
  payload: TriggerEmergencyRequest,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<TriggerEmergencyResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/trigger`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new ApiHttpError(res.status, `Trigger failed with HTTP ${res.status}`);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const emergencyId =
    typeof data.emergency_id === 'string'
      ? data.emergency_id
      : typeof data.id === 'string'
        ? data.id
        : `emg_local_${Date.now()}`;

  // Intentionally drop ephemeral_token on the protected phone.
  return {
    emergency_id: emergencyId,
    status: typeof data.status === 'string' ? data.status : undefined,
  };
}

export async function sendTelemetry(
  baseUrl: string,
  emergencyId: string,
  payload: TelemetryRequest,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/telemetry`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Telemetry failed with HTTP ${res.status}`
    );
  }
}

export async function uploadAudioChunk(
  baseUrl: string,
  emergencyId: string,
  chunk: AudioChunkUploadParams,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/audio-chunks`;
  const form = new FormData();
  form.append('seq', String(chunk.seq));
  form.append('duration_ms', String(chunk.durationMs));
  form.append('file', {
    uri: chunk.uri,
    name: `chunk_${chunk.seq}.m4a`,
    type: 'audio/mp4',
  } as unknown as Blob);

  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, false),
    body: form,
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Audio chunk upload failed with HTTP ${res.status}`
    );
  }
}

export async function resolveEmergency(
  baseUrl: string,
  emergencyId: string,
  isDuress: boolean,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/resolve`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify({ is_duress: isDuress }),
  });

  if (!res.ok) {
    throw new ApiHttpError(res.status, `Resolve failed with HTTP ${res.status}`);
  }
}

function normalizeContactKind(raw: unknown): ContactKind {
  if (raw === 'TELEGRAM' || raw === 'GUARDIAN' || raw === 'PHONE') {
    return raw;
  }
  return 'PHONE';
}

export async function listContacts(
  baseUrl: string,
  userId: string,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<BackendContact[]> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/users/${encodeURIComponent(userId)}/contacts`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: buildAuthHeaders(deviceToken, false),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `List contacts failed with HTTP ${res.status}`
    );
  }

  const raw = (await res.json()) as unknown;
  const items = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { contacts?: unknown })?.contacts)
      ? ((raw as { contacts: unknown[] }).contacts)
      : [];

  return items.map((item) => {
    const rec = item as Record<string, unknown>;
    return {
      id: String(rec.id ?? ''),
      name: String(rec.name ?? 'Contacto'),
      kind: normalizeContactKind(rec.kind),
      phone: typeof rec.phone === 'string' ? rec.phone : null,
      created_at:
        typeof rec.created_at === 'string' ? rec.created_at : undefined,
    };
  });
}

export async function createPhoneContact(
  baseUrl: string,
  userId: string,
  contact: { readonly name: string; readonly phone: string },
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<BackendContact> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/users/${encodeURIComponent(userId)}/contacts`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify({
      name: contact.name.trim(),
      phone: contact.phone.trim(),
    }),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Create contact failed with HTTP ${res.status}`
    );
  }

  const rec = (await res.json()) as Record<string, unknown>;
  return {
    id: String(rec.id ?? `c_${Date.now()}`),
    name: String(rec.name ?? contact.name.trim()),
    kind: normalizeContactKind(rec.kind),
    phone: typeof rec.phone === 'string' ? rec.phone : contact.phone.trim(),
    created_at: typeof rec.created_at === 'string' ? rec.created_at : undefined,
  };
}

export async function deleteContact(
  baseUrl: string,
  userId: string,
  contactId: string,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/users/${encodeURIComponent(userId)}/contacts/${encodeURIComponent(contactId)}`;
  const res = await fetchImpl(url, {
    method: 'DELETE',
    headers: buildAuthHeaders(deviceToken, false),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Delete contact failed with HTTP ${res.status}`
    );
  }
}

export async function createTelegramInvite(
  baseUrl: string,
  deviceToken?: string | null,
  userId?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<TelegramInviteResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/telegram/invites`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify(userId ? { user_id: userId } : {}),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Create Telegram invite failed with HTTP ${res.status}`
    );
  }

  const rec = (await res.json()) as Record<string, unknown>;
  return {
    deep_link: String(rec.deep_link ?? ''),
    code: typeof rec.code === 'string' ? rec.code : undefined,
    expires_at: typeof rec.expires_at === 'string' ? rec.expires_at : undefined,
  };
}

export async function createGuardianInvite(
  baseUrl: string,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<GuardianInviteResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/guardian-invites`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify({}),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Create guardian invite failed with HTTP ${res.status}`
    );
  }

  const rec = (await res.json()) as Record<string, unknown>;
  return {
    code: String(rec.code ?? ''),
    expires_at: typeof rec.expires_at === 'string' ? rec.expires_at : undefined,
  };
}

export async function acceptGuardianInvite(
  baseUrl: string,
  code: string,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<AcceptGuardianInviteResponse> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/guardian-invites/accept`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify({ code: code.trim() }),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Accept guardian invite failed with HTTP ${res.status}`
    );
  }

  const rec = (await res.json()) as Record<string, unknown>;
  return {
    protected_alias: String(rec.protected_alias ?? 'Contacto protegido'),
  };
}

export async function getActiveEmergencies(
  baseUrl: string,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<Record<string, unknown>[]> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/active`;
  const res = await fetchImpl(url, {
    method: 'GET',
    headers: buildAuthHeaders(deviceToken, false),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Get active emergencies failed with HTTP ${res.status}`
    );
  }

  const raw = (await res.json()) as unknown;
  if (Array.isArray(raw)) {
    return raw as Record<string, unknown>[];
  }
  if (
    raw &&
    typeof raw === 'object' &&
    Array.isArray((raw as { emergencies?: unknown }).emergencies)
  ) {
    return (raw as { emergencies: Record<string, unknown>[] }).emergencies;
  }
  return [];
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
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/emergencies/${encodeURIComponent(emergencyId)}/acknowledge`;
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify({}),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `Acknowledge failed with HTTP ${res.status}`
    );
  }
}

export async function sendIotCommand(
  baseUrl: string,
  zoneId: string,
  command: 'ACTIVATE' | 'DEACTIVATE',
  emergencyId?: string,
  deviceToken?: string | null,
  fetchImpl: FetchLike = fetch
): Promise<void> {
  const url = `${normalizeBaseUrl(baseUrl)}/api/v1/iot/${encodeURIComponent(zoneId)}/command`;
  const active = command === 'ACTIVATE';
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: buildAuthHeaders(deviceToken, true),
    body: JSON.stringify({
      command,
      emergency_id: emergencyId ?? null,
      exterior_lights_on: active,
      community_siren_on: active,
    }),
  });

  if (!res.ok) {
    throw new ApiHttpError(
      res.status,
      `IoT command failed with HTTP ${res.status}`
    );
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

export function resolveAudioChunkUrl(
  baseUrl: string,
  chunkUrl: string
): string {
  if (chunkUrl.startsWith('http://') || chunkUrl.startsWith('https://')) {
    return chunkUrl;
  }
  const normalized = normalizeBaseUrl(baseUrl);
  const path = chunkUrl.startsWith('/') ? chunkUrl : `/${chunkUrl}`;
  return `${normalized}${path}`;
}
