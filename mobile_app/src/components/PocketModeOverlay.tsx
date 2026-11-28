import * as Brightness from 'expo-brightness';
import {
  activateKeepAwakeAsync,
  deactivateKeepAwake,
} from 'expo-keep-awake';
import React, { useCallback, useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

const KEEP_AWAKE_TAG = 'chromatap-pocket-mode';
const DOUBLE_TAP_WINDOW_MS = 380;

interface PocketModeOverlayProps {
  readonly visible: boolean;
  readonly onExit: () => void;
}

/**
 * Tier-1 Expo Go Pocket Mode:
 * Renders a 100% pure-black OLED overlay, dims brightness to minimum,
 * and keeps the screen/JS thread awake so accelerometer DSP keeps running in a pocket.
 * Double-tap anywhere to return to ChromaTap.
 */
export function PocketModeOverlay({ visible, onExit }: PocketModeOverlayProps) {
  const previousBrightnessRef = useRef<number | null>(null);
  const lastTapMsRef = useRef(0);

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

  const handlePress = useCallback(() => {
    const now = Date.now();
    if (now - lastTapMsRef.current <= DOUBLE_TAP_WINDOW_MS) {
      lastTapMsRef.current = 0;
      onExit();
      return;
    }
    lastTapMsRef.current = now;
  }, [onExit]);

  if (!visible) {
    return null;
  }

  return (
    <Pressable
      style={[StyleSheet.absoluteFill, styles.overlay]}
      onPress={handlePress}
      accessibilityLabel="Modo bolsillo activo. Toca dos veces para salir."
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
