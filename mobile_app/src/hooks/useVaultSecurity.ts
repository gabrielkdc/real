import * as ScreenCapture from 'expo-screen-capture';
import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { shouldAutoHideVault } from '../logic/stealthSequences';

const SCREEN_CAPTURE_KEY = 'chromatap-vault';

interface UseVaultSecurityOptions {
  readonly vaultVisible: boolean;
  readonly onForceCloseVault: () => void;
}

/**
 * Enforces non-negotiable Vault stealth protections:
 * 1. Immediately hides the Vault whenever the app moves to inactive/background.
 * 2. Enables FLAG_SECURE / screen-capture blocking while the Vault is visible.
 */
export function useVaultSecurity({
  vaultVisible,
  onForceCloseVault,
}: UseVaultSecurityOptions): void {
  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (shouldAutoHideVault(nextState)) {
          onForceCloseVault();
        }
      }
    );

    return () => {
      subscription.remove();
    };
  }, [onForceCloseVault]);

  useEffect(() => {
    if (vaultVisible) {
      ScreenCapture.preventScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => {
        // Some simulators or web targets do not support screen capture locking.
      });
      return () => {
        ScreenCapture.allowScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => {
          // Ignore cleanup errors on unsupported targets.
        });
      };
    }

    ScreenCapture.allowScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => {
      // Ignore on unsupported targets.
    });
    return undefined;
  }, [vaultVisible]);
}
