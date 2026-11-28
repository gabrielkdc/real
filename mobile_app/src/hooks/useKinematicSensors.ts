import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef } from 'react';
import {
  KinematicDspEngine,
  type KinematicTriggerEvent,
} from '../sensors/kinematicDsp';
import type { SensitivityLevel } from '../types/app';

const SAMPLE_INTERVAL_MS = 20; // 50 Hz
const FLUSH_INTERVAL_MS = 250;

interface UseKinematicSensorsOptions {
  readonly masterOn: boolean;
  readonly sensitivity: SensitivityLevel;
  readonly enableTactile3Tap: boolean;
  readonly enableFall: boolean;
  readonly enableStruggle: boolean;
  readonly onTrigger: (event: KinematicTriggerEvent) => void;
}

/**
 * Connects expo-sensors Accelerometer (50 Hz) to the pure-TS KinematicDspEngine.
 * Runs 100% on-device with zero visible UI changes on trigger.
 */
export function useKinematicSensors({
  masterOn,
  sensitivity,
  enableTactile3Tap,
  enableFall,
  enableStruggle,
  onTrigger,
}: UseKinematicSensorsOptions): void {
  const onTriggerRef = useRef(onTrigger);
  onTriggerRef.current = onTrigger;

  const engineRef = useRef<KinematicDspEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new KinematicDspEngine({
      sensitivity,
      enableTactile3Tap,
      enableFall,
      enableStruggle,
    });
  }

  useEffect(() => {
    engineRef.current?.updateConfig({
      sensitivity,
      enableTactile3Tap,
      enableFall,
      enableStruggle,
    });
  }, [sensitivity, enableTactile3Tap, enableFall, enableStruggle]);

  const anySensorEnabled =
    masterOn && (enableTactile3Tap || enableFall || enableStruggle);

  useEffect(() => {
    if (!anySensorEnabled) {
      engineRef.current?.reset();
      return undefined;
    }

    const engine = engineRef.current;
    if (!engine) {
      return undefined;
    }

    Accelerometer.setUpdateInterval(SAMPLE_INTERVAL_MS);

    const subscription = Accelerometer.addListener((reading) => {
      const event = engine.processSample({
        x: reading.x,
        y: reading.y,
        z: reading.z,
        timestampMs: Date.now(),
      });
      if (event) {
        onTriggerRef.current(event);
      }
    });

    const flushTimer = setInterval(() => {
      const event = engine.flushPending(Date.now());
      if (event) {
        onTriggerRef.current(event);
      }
    }, FLUSH_INTERVAL_MS);

    return () => {
      subscription.remove();
      clearInterval(flushTimer);
    };
  }, [anySensorEnabled]);
}
