import { useEffect, useRef } from 'react';
import { matchVoiceKeyword } from '../sensors/keywordMatcher';
import { SENSITIVITY_PROFILES } from '../sensors/kinematicDsp';
import type { SensitivityLevel } from '../types/app';

interface SpeechRecognitionModuleLike {
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (options: {
    lang: string;
    interimResults: boolean;
    continuous: boolean;
    requiresOnDeviceRecognition?: boolean;
  }) => void;
  stop: () => void;
  addListener: (
    eventName: 'result' | 'end' | 'error',
    listener: (event: unknown) => void
  ) => { remove: () => void };
}

function getSpeechModuleSafe(): SpeechRecognitionModuleLike | null {
  try {
    // Dynamically resolved so Expo Go does not crash when native speech module is absent.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('expo-speech-recognition') as {
      ExpoSpeechRecognitionModule?: SpeechRecognitionModuleLike;
    };
    return mod.ExpoSpeechRecognitionModule ?? null;
  } catch {
    return null;
  }
}

interface UseVoiceKeywordDetectorOptions {
  readonly enabled: boolean;
  readonly keywords: readonly string[];
  readonly sensitivity: SensitivityLevel;
  readonly onKeywordMatched: (keyword: string) => void;
}

/**
 * Tier-2 (EAS Dev Build Android) continuous on-device es-MX keyword detector.
 * Gracefully no-ops in Expo Go when native expo-speech-recognition is unavailable.
 */
export function useVoiceKeywordDetector({
  enabled,
  keywords,
  sensitivity,
  onKeywordMatched,
}: UseVoiceKeywordDetectorOptions): void {
  const keywordsRef = useRef(keywords);
  keywordsRef.current = keywords;

  const sensitivityRef = useRef(sensitivity);
  sensitivityRef.current = sensitivity;

  const onMatchRef = useRef(onKeywordMatched);
  onMatchRef.current = onKeywordMatched;

  const lastTriggerMsRef = useRef(-Infinity);

  useEffect(() => {
    if (!enabled) {
      return undefined;
    }

    const speech = getSpeechModuleSafe();
    if (!speech) {
      return undefined;
    }

    let active = true;
    let resultSub: { remove: () => void } | null = null;
    let endSub: { remove: () => void } | null = null;

    const startRecognition = () => {
      if (!active) {
        return;
      }
      try {
        speech.start({
          lang: 'es-MX',
          interimResults: true,
          continuous: true,
          requiresOnDeviceRecognition: true,
        });
      } catch {
        // Ignore start errors on unsupported devices.
      }
    };

    speech
      .requestPermissionsAsync()
      .then((perm) => {
        if (!active || !perm.granted) {
          return;
        }

        resultSub = speech.addListener('result', (rawEvent) => {
          const event = rawEvent as {
            results?: Array<{ transcript?: string }>;
          };
          const transcript = event.results?.[0]?.transcript ?? '';
          const matched = matchVoiceKeyword(transcript, keywordsRef.current);
          if (!matched) {
            return;
          }

          const now = Date.now();
          const cooldown =
            SENSITIVITY_PROFILES[sensitivityRef.current].cooldownMs;
          if (now - lastTriggerMsRef.current < cooldown) {
            return;
          }

          lastTriggerMsRef.current = now;
          onMatchRef.current(matched);
        });

        endSub = speech.addListener('end', () => {
          if (active) {
            setTimeout(startRecognition, 600);
          }
        });

        startRecognition();
      })
      .catch(() => {
        // Ignore permission errors silently.
      });

    return () => {
      active = false;
      resultSub?.remove();
      endSub?.remove();
      try {
        speech.stop();
      } catch {
        // Ignore cleanup stop errors.
      }
    };
  }, [enabled]);
}
