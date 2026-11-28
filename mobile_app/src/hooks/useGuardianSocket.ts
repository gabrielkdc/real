import { useCallback, useEffect, useRef, useState } from 'react';
import { buildGuardianWsUrl, resolveAudioChunkUrl } from '../services/api';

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

export type GuardianWsState = 'disconnected' | 'connecting' | 'connected';

interface UseGuardianSocketOptions {
  readonly enabled: boolean;
  readonly backendUrl: string;
  readonly userId: string;
  readonly onAlertReceived?: (alert: GuardianActiveAlert) => void;
}

const RECONNECT_DELAY_MS = 3000;

/**
 * Connects to /ws/guardian/{user_id} when the device is in Guardian role.
 * Receives emergency.created, emergency.coercion, emergency.telemetry,
 * emergency.audio_chunk, and iot.updated events per SDD Section 6.3.
 */
export function useGuardianSocket({
  enabled,
  backendUrl,
  userId,
  onAlertReceived,
}: UseGuardianSocketOptions) {
  const [connectionState, setConnectionState] =
    useState<GuardianWsState>('disconnected');
  const [activeAlert, setActiveAlert] = useState<GuardianActiveAlert | null>(
    null
  );

  const onAlertRef = useRef(onAlertReceived);
  onAlertRef.current = onAlertReceived;

  const backendUrlRef = useRef(backendUrl);
  backendUrlRef.current = backendUrl;

  useEffect(() => {
    if (!enabled || !backendUrl.trim() || !userId.trim()) {
      setConnectionState('disconnected');
      return undefined;
    }

    let closedByCleanup = false;
    let socket: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closedByCleanup) {
        return;
      }

      setConnectionState('connecting');
      try {
        const wsUrl = buildGuardianWsUrl(backendUrl, userId);
        socket = new WebSocket(wsUrl);
      } catch {
        setConnectionState('disconnected');
        return;
      }

      socket.onopen = () => {
        if (!closedByCleanup) {
          setConnectionState('connected');
        }
      };

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as {
            event?: string;
            data?: Record<string, unknown>;
          };
          const eventName = parsed.event;
          const data = parsed.data ?? {};

          if (eventName === 'emergency.created') {
            const loc = data.location as
              | { lat?: number; lng?: number }
              | undefined;
            const nextAlert: GuardianActiveAlert = {
              emergencyId: String(data.emergency_id ?? `emg_${Date.now()}`),
              victimAlias: String(data.victim_alias ?? 'Contacto protegido'),
              triggerType: String(data.trigger_type ?? 'MANUAL_TEST'),
              coercionDetected: Boolean(data.coercion_detected),
              coercionMessage: data.coercion_detected
                ? 'Alerta iniciada bajo coacción'
                : null,
              location:
                loc && typeof loc.lat === 'number' && typeof loc.lng === 'number'
                  ? { lat: loc.lat, lng: loc.lng }
                  : null,
              batteryPct: null,
              iotZone: String(data.iot_zone ?? 'cuadra_chihuahua_01'),
              ephemeralToken:
                typeof data.ephemeral_token === 'string'
                  ? data.ephemeral_token
                  : null,
              acknowledged: false,
              alarmActive: true,
              audioChunks: [],
              receivedAt: new Date().toISOString(),
            };
            setActiveAlert(nextAlert);
            onAlertRef.current?.(nextAlert);
          } else if (eventName === 'emergency.coercion') {
            setActiveAlert((prev) => {
              if (!prev) {
                return prev;
              }
              return {
                ...prev,
                coercionDetected: true,
                coercionMessage: String(
                  data.message ??
                    'Intento de cancelación bajo coacción detectado'
                ),
              };
            });
          } else if (eventName === 'emergency.telemetry') {
            setActiveAlert((prev) => {
              if (!prev) {
                return prev;
              }
              const lat =
                typeof data.lat === 'number' ? data.lat : prev.location?.lat;
              const lng =
                typeof data.lng === 'number' ? data.lng : prev.location?.lng;
              return {
                ...prev,
                location:
                  typeof lat === 'number' && typeof lng === 'number'
                    ? { lat, lng }
                    : prev.location,
                batteryPct:
                  typeof data.battery_pct === 'number'
                    ? data.battery_pct
                    : prev.batteryPct,
              };
            });
          } else if (eventName === 'emergency.audio_chunk') {
            const seq = Number(data.seq ?? 0);
            const rawUrl = String(data.url ?? '');
            const durationMs = Number(data.duration_ms ?? 2500);
            if (!rawUrl) {
              return;
            }
            const fullUrl = resolveAudioChunkUrl(
              backendUrlRef.current,
              rawUrl
            );
            setActiveAlert((prev) => {
              if (!prev) {
                return prev;
              }
              if (prev.audioChunks.some((chunk) => chunk.seq === seq)) {
                return prev;
              }
              return {
                ...prev,
                audioChunks: [
                  ...prev.audioChunks,
                  { seq, url: fullUrl, durationMs },
                ],
              };
            });
          } else if (eventName === 'iot.updated') {
            setActiveAlert((prev) => {
              if (!prev) {
                return prev;
              }
              return {
                ...prev,
                alarmActive: Boolean(
                  data.exterior_lights_on || data.community_siren_on
                ),
              };
            });
          }
        } catch {
          // Ignore malformed WS frames.
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = () => {
        if (closedByCleanup) {
          return;
        }
        setConnectionState('disconnected');
        reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS);
      };
    };

    connect();

    return () => {
      closedByCleanup = true;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
      }
      socket?.close();
    };
  }, [enabled, backendUrl, userId]);

  const markAcknowledged = useCallback(() => {
    setActiveAlert((prev) => (prev ? { ...prev, acknowledged: true } : prev));
  }, []);

  const setAlarmActive = useCallback((active: boolean) => {
    setActiveAlert((prev) => (prev ? { ...prev, alarmActive: active } : prev));
  }, []);

  const dismissAlert = useCallback(() => {
    setActiveAlert(null);
  }, []);

  return {
    connectionState,
    activeAlert,
    markAcknowledged,
    setAlarmActive,
    dismissAlert,
  };
}
