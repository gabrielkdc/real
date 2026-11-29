import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import { registerUser, toBackendRole } from '../services/api';
import {
  DeviceRegistrationCoordinator,
  loadStoredIdentity,
  type SecureIdentityStore,
  type StoredDeviceIdentity,
} from '../services/deviceIdentity';
import type { DeviceRole } from '../types/app';

const secureStoreAdapter: SecureIdentityStore = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
};

// Module-level coordinator guarantees single-flight registration across the app.
const registrationCoordinator = new DeviceRegistrationCoordinator();

const RETRY_DELAYS_MS = [5000, 10_000, 20_000];

export type RegistrationState = 'loading' | 'registered' | 'pending';

interface UseDeviceIdentityOptions {
  readonly backendUrl: string;
  readonly alias: string;
  readonly role: DeviceRole;
}

/**
 * Manages per-installation device identity stored strictly in expo-secure-store.
 * - Never stores device_token in AsyncStorage or logs.
 * - Never deletes stored identity on HTTP 401.
 * - Automatically retries registration when offline, without parallel duplicates.
 */
export function useDeviceIdentity({
  backendUrl,
  alias,
  role,
}: UseDeviceIdentityOptions) {
  const [identity, setIdentity] = useState<StoredDeviceIdentity | null>(null);
  const [registrationState, setRegistrationState] =
    useState<RegistrationState>('loading');

  const backendUrlRef = useRef(backendUrl);
  backendUrlRef.current = backendUrl;
  const aliasRef = useRef(alias);
  aliasRef.current = alias;
  const roleRef = useRef(role);
  roleRef.current = role;

  const attemptRegistration = useCallback(async (): Promise<StoredDeviceIdentity | null> => {
    try {
      const ensured = await registrationCoordinator.ensureRegistered(
        secureStoreAdapter,
        async () => {
          const response = await registerUser(backendUrlRef.current, {
            alias: aliasRef.current.trim() || 'Usuario',
            role: toBackendRole(roleRef.current),
          });
          if (!response.id || !response.device_token) {
            throw new Error('Incomplete registration response');
          }
          return {
            userId: response.id,
            deviceToken: response.device_token,
          };
        }
      );
      setIdentity(ensured);
      setRegistrationState('registered');
      return ensured;
    } catch {
      setRegistrationState('pending');
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let attemptIndex = 0;

    const run = async () => {
      try {
        const stored = await loadStoredIdentity(secureStoreAdapter);
        if (cancelled) {
          return;
        }
        if (stored) {
          setIdentity(stored);
          setRegistrationState('registered');
          return;
        }
      } catch {
        // Proceed to register if SecureStore read fails transiently.
      }

      const registered = await attemptRegistration();
      if (cancelled || registered) {
        return;
      }

      const scheduleRetry = () => {
        if (cancelled) {
          return;
        }
        const delay =
          RETRY_DELAYS_MS[Math.min(attemptIndex, RETRY_DELAYS_MS.length - 1)];
        attemptIndex += 1;
        retryTimer = setTimeout(async () => {
          const next = await attemptRegistration();
          if (!cancelled && !next) {
            scheduleRetry();
          }
        }, delay);
      };

      scheduleRetry();
    };

    void run();

    return () => {
      cancelled = true;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
    };
  }, [attemptRegistration, backendUrl]);

  /**
   * Updates alias and role via authenticated POST /api/v1/users/register.
   * Keeps existing device_token intact and never erases identity on 401.
   */
  const syncProfile = useCallback(
    async (params: { alias: string; role: DeviceRole }): Promise<boolean> => {
      const current = identity ?? (await attemptRegistration());
      if (!current) {
        return false;
      }
      try {
        await registerUser(
          backendUrlRef.current,
          {
            alias: params.alias.trim() || 'Usuario',
            role: toBackendRole(params.role),
          },
          current.deviceToken
        );
        return true;
      } catch {
        // Never wipe identity on 401 or network error.
        return false;
      }
    },
    [attemptRegistration, identity]
  );

  return {
    userId: identity?.userId ?? null,
    deviceToken: identity?.deviceToken ?? null,
    registrationState,
    retryRegistration: attemptRegistration,
    syncProfile,
  };
}
