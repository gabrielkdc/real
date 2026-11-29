import * as Brightness from 'expo-brightness';
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from 'expo-keep-awake';
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const KEEP_AWAKE_TAG = 'chromatap-pocket-mode';
const EXIT_LONG_PRESS_MS = 1500;

interface PocketModeOverlayProps {
  readonly visible: boolean;
  readonly onExit: () => void;
}

/**
 * Tier-1 Expo Go Pocket Mode:
 * Renders a 100% pure-black OLED overlay, dims brightness to minimum,
 * and keeps the screen/JS thread awake so accelerometer DSP keeps running in a pocket.
 * Hold anywhere for 1.5s to return to ChromaTap (prevents rhythmic pocket taps from exiting).
 */
export function PocketModeOverlay({ visible, onExit }: PocketModeOverlayProps) {
  const previousBrightnessRef = useRef<number | null>(null);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    let cancelled = false;

    activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {
      // Ignore on unsupported platforms.
    });

    Brightness.getBrightnessAsync()
      .then((current) => {
        if (!cancelled) {
          previousBrightnessRef.current = current;
          return Brightness.setBrightnessAsync(0.01);
        }
        return undefined;
      })
      .catch(() => {
        // Ignore brightness permission/platform errors in simulators.
      });

    return () => {
      cancelled = true;
      deactivateKeepAwake(KEEP_AWAKE_TAG);
      const restore = previousBrightnessRef.current;
      previousBrightnessRef.current = null;
      if (restore !== null) {
        Brightness.setBrightnessAsync(restore).catch(() => {
          // Ignore restore errors.
        });
      }
    };
  }, [visible]);

  if (!visible) {
    return null;
  }

  return (
    <Pressable
      style={[StyleSheet.absoluteFill, styles.overlay]}
      onLongPress={onExit}
      delayLongPress={EXIT_LONG_PRESS_MS}
      accessibilityLabel="Modo bolsillo activo. Mantén presionado 1.5 segundos para salir."
    >
      <View style={styles.hintWrap}>
        <Text style={styles.hintText}>··</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  overlay: {
    backgroundColor: '#000000',
    zIndex: 999,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 24,
  },
  hintWrap: {
    opacity: 0.18,
  },
  hintText: {
    color: '#222222',
    fontSize: 12,
    letterSpacing: 4,
  },
});
