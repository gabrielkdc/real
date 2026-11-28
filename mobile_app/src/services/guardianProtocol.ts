/**
 * Pure TypeScript Guardian WebSocket auth & event state machine.
 * Aligned with docs/tech/auth-contract.md Section 3 & Section 5.
 */

export interface GuardianAudioChunk {
  readonly seq: number;
  readonly url: string;
  readonly durationMs: number;
}

export interface GuardianActiveAlert {
  readonly emergencyId: string;
  readonly victimAlias: string;
  readonly triggerType: string;
  readonly coercionDetected: boolean;
  readonly coercionMessage: string | null;
  readonly location: { readonly lat: number; readonly lng: number } | null;
  readonly batteryPct: number | null;
  readonly iotZone: string;
  readonly ephemeralToken: string | null;
  readonly acknowledged: boolean;
  readonly alarmActive: boolean;
  readonly audioChunks: readonly GuardianAudioChunk[];
  readonly receivedAt: string;
}

export const TERMINAL_WS_CLOSE_CODES: ReadonlySet<number> = new Set([
  4401, 4403, 4410,
]);

export function shouldReconnectGuardianWs(closeCode: number): boolean {
  return !TERMINAL_WS_CLOSE_CODES.has(closeCode);
}

export function buildGuardianAuthFrame(token: string): string {
  return JSON.stringify({ type: 'auth', token });
}

export function formatGuardianInviteAcceptError(status: number): string {
  if (status === 404) {
    return 'Código no encontrado. Verifica que esté bien escrito.';
  }
  if (status === 410) {
    return 'Este código ya fue usado o expiró.';
  }
  if (status === 409) {
    return 'No puedes aceptar tu propia invitación.';
  }
  return 'No se pudo aceptar la invitación. Intenta de nuevo.';
}

export function parseActiveEmergencyRecord(
  data: Record<string, unknown>
): GuardianActiveAlert {
  const loc = data.location as { lat?: number; lng?: number } | undefined;
  const lat =
    typeof loc?.lat === 'number'
      ? loc.lat
      : typeof data.lat === 'number'
        ? data.lat
        : null;
  const lng =
    typeof loc?.lng === 'number'
      ? loc.lng
      : typeof data.lng === 'number'
        ? data.lng
        : null;

  const status = String(data.status ?? 'ACTIVE').toUpperCase();

  return {
    emergencyId: String(data.emergency_id ?? data.id ?? `emg_${Date.now()}`),
    victimAlias: String(data.victim_alias ?? data.alias ?? 'Contacto protegido'),
    triggerType: String(data.trigger_type ?? 'MANUAL_TEST'),
    coercionDetected: Boolean(data.coercion_detected),
    coercionMessage: data.coercion_detected
      ? 'Alerta iniciada bajo coacción'
      : null,
    location: lat !== null && lng !== null ? { lat, lng } : null,
    batteryPct:
      typeof data.battery_pct === 'number' ? data.battery_pct : null,
    iotZone: String(
      data.iot_zone ?? data.neighborhood_zone_id ?? 'cuadra_chihuahua_01'
    ),
    ephemeralToken:
      typeof data.ephemeral_token === 'string' ? data.ephemeral_token : null,
    acknowledged: status === 'ACKNOWLEDGED' || Boolean(data.acknowledged),
    alarmActive: true,
    audioChunks: [],
    receivedAt:
      typeof data.created_at === 'string'
        ? data.created_at
        : new Date().toISOString(),
  };
}

export function applyGuardianWsEvent(
  prev: GuardianActiveAlert | null,
  eventName: string,
  data: Record<string, unknown>,
  resolveAudioUrl: (rawUrl: string) => string
): {
  readonly nextAlert: GuardianActiveAlert | null;
  readonly isNewAlert: boolean;
  readonly wasResolved: boolean;
} {
  if (eventName === 'emergency.created') {
    return {
      nextAlert: parseActiveEmergencyRecord(data),
      isNewAlert: true,
      wasResolved: false,
    };
  }

  if (eventName === 'emergency.resolved') {
    const resolvedId = String(data.emergency_id ?? data.id ?? '');
    if (prev && (!resolvedId || prev.emergencyId === resolvedId)) {
      return { nextAlert: null, isNewAlert: false, wasResolved: true };
    }
    return { nextAlert: prev, isNewAlert: false, wasResolved: false };
  }

  if (eventName === 'emergency.acknowledged') {
    const ackId = String(data.emergency_id ?? data.id ?? '');
    if (prev && (!ackId || prev.emergencyId === ackId)) {
      return {
        nextAlert: { ...prev, acknowledged: true },
        isNewAlert: false,
        wasResolved: false,
      };
    }
    return { nextAlert: prev, isNewAlert: false, wasResolved: false };
  }

  if (eventName === 'emergency.coercion' && prev) {
    return {
      nextAlert: {
        ...prev,
        coercionDetected: true,
        coercionMessage: String(
          data.message ?? 'Intento de cancelación bajo coacción detectado'
        ),
      },
      isNewAlert: false,
      wasResolved: false,
    };
  }

  if (eventName === 'emergency.telemetry' && prev) {
    const lat = typeof data.lat === 'number' ? data.lat : prev.location?.lat;
    const lng = typeof data.lng === 'number' ? data.lng : prev.location?.lng;
    return {
      nextAlert: {
        ...prev,
        location:
          typeof lat === 'number' && typeof lng === 'number'
            ? { lat, lng }
            : prev.location,
        batteryPct:
          typeof data.battery_pct === 'number'
            ? data.battery_pct
            : prev.batteryPct,
      },
      isNewAlert: false,
      wasResolved: false,
    };
  }

  if (eventName === 'emergency.audio_chunk' && prev) {
    const seq = Number(data.seq ?? 0);
    const rawUrl = String(data.url ?? '');
    const durationMs = Number(data.duration_ms ?? 2500);
    if (!rawUrl || prev.audioChunks.some((chunk) => chunk.seq === seq)) {
      return { nextAlert: prev, isNewAlert: false, wasResolved: false };
    }
    return {
      nextAlert: {
        ...prev,
        audioChunks: [
          ...prev.audioChunks,
          { seq, url: resolveAudioUrl(rawUrl), durationMs },
        ],
      },
      isNewAlert: false,
      wasResolved: false,
    };
  }

  if (eventName === 'iot.updated' && prev) {
    return {
      nextAlert: {
        ...prev,
        alarmActive: Boolean(
          data.exterior_lights_on || data.community_siren_on
        ),
      },
      isNewAlert: false,
      wasResolved: false,
    };
  }

  return { nextAlert: prev, isNewAlert: false, wasResolved: false };
}
