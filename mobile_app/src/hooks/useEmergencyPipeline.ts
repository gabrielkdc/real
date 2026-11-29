import {
  AudioQuality,
  IOSOutputFormat,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type RecordingOptions,
} from 'expo-audio';
import * as Battery from 'expo-battery';
import { File } from 'expo-file-system';
import * as Location from 'expo-location';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildTriggerPayload,
  resolveEmergency,
  sendTelemetry,
  triggerEmergency,
  uploadAudioChunk,
  type LocationSnapshot,
} from '../services/api';
import type { AppSettings, SilentTriggerType } from '../types/app';
import { prepareDevice } from '../services/deviceSetup';
import { isSiAvailable, si } from '../si/si';

const TELEMETRY_INTERVAL_MS = 5000;
const AUDIO_CHUNK_DURATION_MS = 2500;

/**
 * Compact mono AAC (.m4a) preset (~15 KB per 2.5s chunk) for near-live ambient upload.
 * Strictly sendonly: playback is never enabled on the victim device.
 */
const AMBIENT_CHUNK_OPTIONS: RecordingOptions = {
  extension: '.m4a',
  sampleRate: 16000,
  numberOfChannels: 1,
  bitRate: 32000,
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.LOW,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 32000,
  },
};

export interface EmergencyTriggerInput {
  readonly triggerType: SilentTriggerType;
  readonly confidence: number;
  readonly coercionDetected: boolean;
  readonly matchedKeyword?: string | null;
  readonly tactileIntervalsMs?: readonly number[];
  readonly accelRms?: number | null;
  readonly audioPeakDb?: number | null;
}

interface UseEmergencyPipelineOptions {
  readonly settings: AppSettings;
  readonly pocketModeActive: boolean;
  readonly onSilentPulse: () => void;
}

async function captureLocationSafe(): Promise<LocationSnapshot | null> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted) {
      const requested = await Location.requestForegroundPermissionsAsync();
      if (!requested.granted) {
        return null;
      }
    }

    const lastKnown = await Location.getLastKnownPositionAsync();
    if (lastKnown) {
      return {
        lat: lastKnown.coords.latitude,
        lng: lastKnown.coords.longitude,
        accuracy_m: lastKnown.coords.accuracy ?? 15,
      };
    }

    const current = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      lat: current.coords.latitude,
      lng: current.coords.longitude,
      accuracy_m: current.coords.accuracy ?? 15,
    };
  } catch {
    return null;
  }
}

async function captureBatteryPctSafe(): Promise<number> {
  try {
    const level = await Battery.getBatteryLevelAsync();
    if (level >= 0 && level <= 1) {
      return Math.round(level * 100);
    }
    return 100;
  } catch {
    return 100;
  }
}

function deleteLocalFileSafe(uri: string | null): void {
  if (!uri) {
    return;
  }
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Best-effort cleanup of temporary chunk.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Silent end-to-end emergency pipeline (Protected Mode):
 * - Calls POST /api/v1/emergencies/trigger with GPS + battery + sensor summary.
 * - Streams GPS + battery telemetry every 5 s while active.
 * - Records rolling 2.5 s .m4a mono chunks (strictly sendonly), uploads each
 *   to POST /audio-chunks, and deletes the temporary local file immediately.
 * - Supports real resolution (is_duress: false) and coercion duress (is_duress: true)
 *   which silently keeps telemetry and audio streaming active.
 */
export function useEmergencyPipeline({
  settings,
  pocketModeActive,
  onSilentPulse,
}: UseEmergencyPipelineOptions) {
  const recorder = useAudioRecorder(AMBIENT_CHUNK_OPTIONS);

  const [activeEmergencyId, setActiveEmergencyId] = useState<string | null>(
    null
  );
  const [chunksUploaded, setChunksUploaded] = useState(0);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const pocketModeRef = useRef(pocketModeActive);
  pocketModeRef.current = pocketModeActive;

  const activeIdRef = useRef<string | null>(null);
  const telemetryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioLoopActiveRef = useRef(false);
  const chunkSeqRef = useRef(0);

  const stopBackgroundLoops = useCallback(() => {
    if (telemetryTimerRef.current) {
      clearInterval(telemetryTimerRef.current);
      telemetryTimerRef.current = null;
    }
    audioLoopActiveRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      stopBackgroundLoops();
    };
  }, [stopBackgroundLoops]);

  const startTelemetryLoop = useCallback((emergencyId: string) => {
    if (telemetryTimerRef.current) {
      clearInterval(telemetryTimerRef.current);
    }

    telemetryTimerRef.current = setInterval(async () => {
      const currentSettings = settingsRef.current;
      if (!activeIdRef.current || !currentSettings.sendGps) {
        return;
      }

      const [location, batteryPct] = await Promise.all([
        captureLocationSafe(),
        captureBatteryPctSafe(),
      ]);

      if (!location || activeIdRef.current !== emergencyId) {
        return;
      }

      sendTelemetry(currentSettings.backendUrl, emergencyId, {
        lat: location.lat,
        lng: location.lng,
        accuracy_m: location.accuracy_m,
        battery_pct: batteryPct,
        recorded_at: new Date().toISOString(),
      }).catch(() => {
        // Silent retry on next 5s tick; never surface errors on the victim screen.
      });
    }, TELEMETRY_INTERVAL_MS);
  }, []);

  const startAudioChunkLoop = useCallback(
    async (emergencyId: string) => {
      if (audioLoopActiveRef.current) {
        return;
      }

      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          return;
        }
        await setAudioModeAsync({
          allowsRecording: true,
          playsInSilentMode: false,
        });
      } catch {
        return;
      }

      audioLoopActiveRef.current = true;
      chunkSeqRef.current = 0;

      while (audioLoopActiveRef.current && activeIdRef.current === emergencyId) {
        const currentSettings = settingsRef.current;
        if (!currentSettings.sendAudio) {
          break;
        }

        let chunkUri: string | null = null;
        const seq = chunkSeqRef.current + 1;
        chunkSeqRef.current = seq;

        try {
          await recorder.prepareToRecordAsync();
          recorder.record();
          await sleep(AUDIO_CHUNK_DURATION_MS);

          if (!audioLoopActiveRef.current) {
            await recorder.stop();
            deleteLocalFileSafe(recorder.uri);
            break;
          }

          await recorder.stop();
          chunkUri = recorder.uri;

          if (chunkUri) {
            await uploadAudioChunk(currentSettings.backendUrl, emergencyId, {
              uri: chunkUri,
              seq,
              durationMs: AUDIO_CHUNK_DURATION_MS,
            });
            setChunksUploaded((count) => count + 1);
          }
        } catch {
          // Never interrupt the loop or show alerts if a single upload fails.
        } finally {
          // Non-negotiable Edge-First rule: delete local temp audio immediately.
          deleteLocalFileSafe(chunkUri);
        }
      }

      audioLoopActiveRef.current = false;
    },
    [recorder]
  );

  const startEmergency = useCallback(
    async (input: EmergencyTriggerInput) => {
      const currentSettings = settingsRef.current;
      if (isSiAvailable()) await si.stopListening().catch(() => {});

      // Subtle micro-pulse on the ChromaTap• dot only (zero footprint).
      onSilentPulse();

      const [location, batteryPct] = await Promise.all([
        currentSettings.sendGps ? captureLocationSafe() : Promise.resolve(null),
        captureBatteryPctSafe(),
      ]);

      const payload = buildTriggerPayload({
        settings: currentSettings,
        triggerType: input.triggerType,
        confidence: input.confidence,
        coercionDetected: input.coercionDetected,
        location,
        batteryPct,
        pocketMode: pocketModeRef.current,
        matchedKeyword: input.matchedKeyword,
        tactileIntervalsMs: input.tactileIntervalsMs,
        accelRms: input.accelRms,
        audioPeakDb: input.audioPeakDb,
      });

      let emergencyId = activeIdRef.current;
      try {
        await prepareDevice(currentSettings);
        const created = await triggerEmergency(
          currentSettings.backendUrl,
          payload
        );
        emergencyId = created.emergency_id;
      } catch {
        // Keep a local fallback ID so UI state reflects active status in Vault even offline.
        emergencyId = emergencyId ?? `emg_offline_${Date.now()}`;
      }

      activeIdRef.current = emergencyId;
      setActiveEmergencyId(emergencyId);
      setChunksUploaded(0);

      startTelemetryLoop(emergencyId);
      if (currentSettings.sendAudio) {
        void startAudioChunkLoop(emergencyId);
      }
    },
    [onSilentPulse, startAudioChunkLoop, startTelemetryLoop]
  );

  /**
   * Real cancellation from the authentic Vault (is_duress: false).
   */
  const resolveRealEmergency = useCallback(async () => {
    const emergencyId = activeIdRef.current;
    stopBackgroundLoops();
    activeIdRef.current = null;
    setActiveEmergencyId(null);

    if (!emergencyId || emergencyId.startsWith('emg_offline_')) {
      return;
    }

    try {
      await resolveEmergency(settingsRef.current.backendUrl, emergencyId, false);
    } catch {
      // Ignore network errors on resolve.
    }
  }, [stopBackgroundLoops]);

  /**
   * Coercion / Duress sequence (4 -> 2 -> 3 -> 1):
   * - If an emergency is already active, notifies backend with is_duress: true
   *   while keeping GPS + audio streaming silently.
   * - Otherwise opens a new coercion-flagged emergency immediately.
   */
  const sendCoercionDuress = useCallback(async () => {
    const existingId = activeIdRef.current;
    if (existingId && !existingId.startsWith('emg_offline_')) {
      onSilentPulse();
      try {
        await resolveEmergency(
          settingsRef.current.backendUrl,
          existingId,
          true
        );
      } catch {
        // Silent failure; streaming continues uninterrupted.
      }
      return;
    }

    await startEmergency({
      triggerType: 'COERCION_SEQUENCE',
      confidence: 1.0,
      coercionDetected: true,
    });
  }, [onSilentPulse, startEmergency]);

  return {
    activeEmergencyId,
    chunksUploaded,
    startEmergency,
    resolveRealEmergency,
    sendCoercionDuress,
  };
}
