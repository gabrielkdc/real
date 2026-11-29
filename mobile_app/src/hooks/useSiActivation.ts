import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { events, getStatus, isSiAvailable, si } from '../si/si';

interface UseSiActivationOptions {
  readonly enabled: boolean;
  readonly onActivation: (keyword: string) => void;
}

/**
 * Bridges the on-device SI speaker-verified activation event into the app.
 * When `enabled` and a voice profile already exists, it also starts the
 * native foreground listening service on launch (best effort).
 */
export function useSiActivation({
  enabled,
  onActivation,
}: UseSiActivationOptions): void {
  const onActivationRef = useRef(onActivation);
  onActivationRef.current = onActivation;

  useEffect(() => {
    if (!enabled || !events) {
      return undefined;
    }
    const subscription = events.addListener('SiActivation', (raw: unknown) => {
      try {
        if (typeof raw !== 'string') return;
        const event = JSON.parse(raw);
        if (event.outcome === 'confirmed' && ['auxilio', 'ayuda', 'detente'].includes(event.keyword)) {
          onActivationRef.current(event.keyword);
        }
      } catch { /* Ignore malformed native events. */ }
    });
    return () => subscription.remove();
  }, [enabled]);

  useEffect(() => {
    if (!isSiAvailable()) {
      return undefined;
    }
    if (!enabled) {
      void si.stopListening().catch(() => {});
      return undefined;
    }

    let active = true;
    const start = async () => {
      try {
        const status = await getStatus();
        if (
          active &&
          status.hasProfile &&
          !status.enrolling &&
          status.state === 'stopped' && AppState.currentState === 'active'
        ) {
          if (status.protections?.voice === false) {
            await si.setProtectionEnabled('voice', true);
            return;
          }
          await si.startListening();
        }
      } catch {
        // No profile, no permission, or module unavailable: stay silent.
      }
    };
    void start();
    const foreground = AppState.addEventListener('change', state => {
      if (state === 'active') void start();
    });

    return () => {
      active = false;
      foreground.remove();
    };
  }, [enabled]);
}
