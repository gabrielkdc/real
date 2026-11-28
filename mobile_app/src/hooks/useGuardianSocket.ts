import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildGuardianWsUrl,
  getActiveEmergencies,
  resolveAudioChunkUrl,
} from '../services/api';
import {
  applyGuardianWsEvent,
  buildGuardianAuthFrame,
  parseActiveEmergencyRecord,
  shouldReconnectGuardianWs,
  type GuardianActiveAlert,
  type GuardianAudioChunk,
} from '../services/guardianProtocol';

export type { GuardianActiveAlert, GuardianAudioChunk };

export type GuardianWsState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'auth_error';

interface UseGuardianSocketOptions {
  readonly enabled: boolean;
  readonly backendUrl: string;
  readonly userId: string;
  readonly deviceToken: string | null;
  readonly onAlertReceived?: (alert: GuardianActiveAlert) => void;
  readonly onAlertResolved?: () => void;
}

const RECONNECT_DELAY_MS = 3000;

/**
 * Authenticated Guardian WebSocket client (/ws/guardian/{user_id}):
 * - Sends {"type":"auth","token":"..."} immediately on open.
 * - Transitions to 'connected' ONLY after receiving {"event":"auth.ok"}.
 * - Loads GET /api/v1/emergencies/active upon auth.ok so no alerts are missed.
 * - Never reconnects after terminal close codes 4401, 4403, or 4410.
 * - Handles emergency.created, emergency.coercion, emergency.telemetry,
 *   emergency.audio_chunk, emergency.acknowledged, emergency.resolved, and iot.updated.
 */
export function useGuardianSocket({
  enabled,
  backendUrl,
  userId,
  deviceToken,
  onAlertReceived,
  onAlertResolved,
}: UseGuardianSocketOptions) {
  const [connectionState, setConnectionState] =
    useState<GuardianWsState>('disconnected');
  const [activeAlert, setActiveAlert] = useState<GuardianActiveAlert | null>(
    null
  );

  const onAlertRef = useRef(onAlertReceived);
  onAlertRef.current = onAlertReceived;

  const onResolvedRef = useRef(onAlertResolved);
  onResolvedRef.current = onAlertResolved;

  const backendUrlRef = useRef(backendUrl);
  backendUrlRef.current = backendUrl;

  const deviceTokenRef = useRef(deviceToken);
  deviceTokenRef.current = deviceToken;

  const recoverActiveEmergencies = useCallback(async () => {
    const token = deviceTokenRef.current;
    if (!token) {
      return;
    }
    try {
      const records = await getActiveEmergencies(backendUrlRef.current, token);
      if (records.length > 0) {
        const latest = parseActiveEmergencyRecord(records[0]);
        setActiveAlert((prev) => {
          if (prev && prev.emergencyId === latest.emergencyId) {
            return {
              ...prev,
              acknowledged: prev.acknowledged || latest.acknowledged,
              coercionDetected: prev.coercionDetected || latest.coercionDetected,
              location: latest.location ?? prev.location,
            };
          }
          onAlertRef.current?.(latest);
          return latest;
        });
      }
    } catch {
      // Silent fallback; WS events continue to flow.
    }
  }, []);

  useEffect(() => {
    if (!enabled || !backendUrl.trim() || !userId.trim() || !deviceToken) {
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
        if (closedByCleanup || !socket) {
          return;
        }
        const token = deviceTokenRef.current;
        if (token) {
          socket.send(buildGuardianAuthFrame(token));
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

          if (!eventName) {
            return;
          }

          if (eventName === 'auth.ok') {
            setConnectionState('connected');
            void recoverActiveEmergencies();
            return;
          }

          setActiveAlert((prev) => {
            const transition = applyGuardianWsEvent(
              prev,
              eventName,
              data,
              (rawUrl) => resolveAudioChunkUrl(backendUrlRef.current, rawUrl)
            );
            if (transition.isNewAlert && transition.nextAlert) {
              onAlertRef.current?.(transition.nextAlert);
            }
            if (transition.wasResolved) {
              onResolvedRef.current?.();
            }
            return transition.nextAlert;
          });
        } catch {
          // Ignore malformed WS frames.
        }
      };

      socket.onerror = () => {
        socket?.close();
      };

      socket.onclose = (closeEvent) => {
        if (closedByCleanup) {
          return;
        }
        const code = typeof closeEvent?.code === 'number' ? closeEvent.code : 1006;
        if (!shouldReconnectGuardianWs(code)) {
          setConnectionState('auth_error');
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
  }, [enabled, backendUrl, userId, deviceToken, recoverActiveEmergencies]);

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
