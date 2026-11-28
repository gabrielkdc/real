import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import React, { useEffect, useRef, useState } from 'react';
import {
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { GuardianActiveAlert } from '../hooks/useGuardianSocket';
import { radius, spacing, themes } from '../theme/tokens';

const V = themes.vaultDark;

interface GuardianViewerModalProps {
  readonly visible: boolean;
  readonly alert: GuardianActiveAlert | null;
  readonly onClose: () => void;
  readonly onAcknowledge: (emergencyId: string) => Promise<void>;
  readonly onToggleAlarm: (
    zoneId: string,
    activate: boolean,
    emergencyId: string
  ) => Promise<void>;
}

export function GuardianViewerModal({
  visible,
  alert,
  onClose,
  onAcknowledge,
  onToggleAlarm,
}: GuardianViewerModalProps) {
  const [autoPlayEnabled, setAutoPlayEnabled] = useState(true);
  const [playingSeq, setPlayingSeq] = useState<number | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const playedSeqsRef = useRef<Set<number>>(new Set());
  const playerRef = useRef<AudioPlayer | null>(null);

  // Reset played queue whenever a new emergency arrives.
  useEffect(() => {
    playedSeqsRef.current.clear();
    setPlayingSeq(null);
    return () => {
      try {
        playerRef.current?.remove();
      } catch {
        // Ignore cleanup errors.
      }
      playerRef.current = null;
    };
  }, [alert?.emergencyId]);

  // Sequential queue player for rolling 2-3 s ambient audio chunks.
  useEffect(() => {
    if (!visible || !alert || !autoPlayEnabled || playingSeq !== null) {
      return;
    }

    const nextChunk = alert.audioChunks.find(
      (chunk) => !playedSeqsRef.current.has(chunk.seq)
    );
    if (!nextChunk) {
      return;
    }

    let cancelled = false;
    playedSeqsRef.current.add(nextChunk.seq);
    setPlayingSeq(nextChunk.seq);

    setAudioModeAsync({
      allowsRecording: false,
      playsInSilentMode: true,
    })
      .then(() => {
        if (cancelled) {
          return;
        }
        try {
          playerRef.current?.remove();
        } catch {
          // Ignore previous player cleanup errors.
        }
        const player = createAudioPlayer(nextChunk.url);
        playerRef.current = player;
        player.play();

        const duration = Math.max(1500, nextChunk.durationMs + 250);
        setTimeout(() => {
          if (!cancelled) {
            setPlayingSeq((current) =>
              current === nextChunk.seq ? null : current
            );
          }
        }, duration);
      })
      .catch(() => {
        if (!cancelled) {
          setPlayingSeq(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [visible, alert, autoPlayEnabled, playingSeq]);

  if (!alert) {
    return null;
  }

  const handleOpenMap = () => {
    if (!alert.location) {
      return;
    }
    const url = `https://www.google.com/maps/search/?api=1&query=${alert.location.lat},${alert.location.lng}`;
    Linking.openURL(url).catch(() => {
      // Ignore URL errors.
    });
  };

  const handleAck = async () => {
    setBusyAction('ack');
    try {
      await onAcknowledge(alert.emergencyId);
    } finally {
      setBusyAction(null);
    }
  };

  const handleAlarm = async () => {
    setBusyAction('alarm');
    try {
      await onToggleAlarm(alert.iotZone, !alert.alarmActive, alert.emergencyId);
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <View style={styles.topBar}>
          <View>
            <Text style={styles.title}>Visor de Emergencia · Guardián</Text>
            <Text style={styles.subtitle}>
              {alert.victimAlias} · {alert.triggerType}
            </Text>
          </View>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeBtnText}>Cerrar</Text>
          </Pressable>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
        >
          {alert.coercionDetected ? (
            <View style={styles.coercionBanner}>
              <Text style={styles.coercionTitle}>COACCIÓN DETECTADA</Text>
              <Text style={styles.coercionBody}>
                {alert.coercionMessage ??
                  'El usuario ingresó secuencia de coacción. Mantén la alerta activa y no llames directamente.'}
              </Text>
            </View>
          ) : null}

          {/* Location Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Ubicación en vivo</Text>
            {alert.location ? (
              <>
                <Text style={styles.coords}>
                  {alert.location.lat.toFixed(5)}, {alert.location.lng.toFixed(5)}
                </Text>
                <Text style={styles.meta}>
                  Zona IoT: {alert.iotZone}
                  {alert.batteryPct !== null
                    ? ` · Batería: ${alert.batteryPct}%`
                    : ''}
                </Text>
                <Pressable onPress={handleOpenMap} style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>
                    Abrir ubicación en Google Maps
                  </Text>
                </Pressable>
              </>
            ) : (
              <Text style={styles.meta}>Esperando coordenadas GPS...</Text>
            )}
          </View>

          {/* Audio Queue Card */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.cardTitle}>Audio ambiental en cola (2-3 s)</Text>
              <Pressable
                onPress={() => setAutoPlayEnabled((v) => !v)}
                style={styles.pillBtn}
              >
                <Text style={styles.pillBtnText}>
                  {autoPlayEnabled ? 'Auto-play ON' : 'Pausado'}
                </Text>
              </Pressable>
            </View>
            <Text style={styles.meta}>
              Bloques recibidos: {alert.audioChunks.length}
              {playingSeq !== null
                ? ` · Reproduciendo bloque #${playingSeq}`
                : ' · En espera de siguiente bloque'}
            </Text>
          </View>

          {/* Actions Card */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Respuesta inmediata</Text>
            <View style={styles.actionsWrap}>
              <Pressable
                onPress={handleAck}
                disabled={alert.acknowledged || busyAction === 'ack'}
                style={[
                  styles.actionBtn,
                  alert.acknowledged ? styles.successBtn : styles.primaryBtn,
                ]}
              >
                <Text style={styles.primaryBtnText}>
                  {alert.acknowledged
                    ? 'Atención confirmada'
                    : busyAction === 'ack'
                      ? 'Confirmando...'
                      : 'Confirmar atención'}
                </Text>
              </Pressable>

              <Pressable
                onPress={handleAlarm}
                disabled={busyAction === 'alarm'}
                style={[
                  styles.actionBtn,
                  alert.alarmActive ? styles.dangerBtn : styles.warningBtn,
                ]}
              >
                <Text style={styles.primaryBtnText}>
                  {busyAction === 'alarm'
                    ? 'Enviando comando...'
                    : alert.alarmActive
                      ? 'Apagar alarma vecinal'
                      : 'Activar alarma vecinal'}
                </Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: V.background,
  },
  topBar: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: V.border,
  },
  title: {
    color: V.textPrimary,
    fontSize: 16,
    fontWeight: '800',
  },
  subtitle: {
    color: V.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    backgroundColor: V.surfaceElevated,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  closeBtnText: {
    color: V.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 18,
    gap: 14,
  },
  coercionBanner: {
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 1,
    borderColor: V.danger,
    borderRadius: radius.md,
    padding: 14,
  },
  coercionTitle: {
    color: '#FCA5A5',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  coercionBody: {
    color: '#FEE2E2',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 4,
  },
  card: {
    backgroundColor: V.surface,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.md,
    padding: 14,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  coords: {
    color: V.textPrimary,
    fontSize: 18,
    fontWeight: '700',
  },
  meta: {
    color: V.textSecondary,
    fontSize: 12,
    lineHeight: 18,
  },
  pillBtn: {
    backgroundColor: V.surfaceElevated,
    borderWidth: 1,
    borderColor: V.border,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pillBtnText: {
    color: V.textPrimary,
    fontSize: 11,
    fontWeight: '600',
  },
  actionsWrap: {
    gap: 10,
    marginTop: spacing.xs,
  },
  actionBtn: {
    borderRadius: radius.sm,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtn: {
    backgroundColor: V.accent,
    borderRadius: radius.sm,
    paddingVertical: 12,
    alignItems: 'center',
  },
  successBtn: {
    backgroundColor: V.success,
  },
  warningBtn: {
    backgroundColor: V.warning,
  },
  dangerBtn: {
    backgroundColor: V.danger,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
