/**
 * Pure TypeScript coordinator for device registration & single-flight identity.
 * Storage is injected so production uses expo-secure-store while unit tests run in Node.
 * Never logs or exposes device_token outside Authorization headers.
 */

export interface StoredDeviceIdentity {
  readonly userId: string;
  readonly deviceToken: string;
}

export interface SecureIdentityStore {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

export const SECURE_USER_ID_KEY = 'chromatap.user_id';
export const SECURE_DEVICE_TOKEN_KEY = 'chromatap.device_token';

export async function loadStoredIdentity(
  store: SecureIdentityStore
): Promise<StoredDeviceIdentity | null> {
  const [userId, deviceToken] = await Promise.all([
    store.getItem(SECURE_USER_ID_KEY),
    store.getItem(SECURE_DEVICE_TOKEN_KEY),
  ]);

  if (!userId || !deviceToken) {
    return null;
  }

  return { userId, deviceToken };
}

export async function saveStoredIdentity(
  store: SecureIdentityStore,
  identity: StoredDeviceIdentity
): Promise<void> {
  await Promise.all([
    store.setItem(SECURE_USER_ID_KEY, identity.userId),
    store.setItem(SECURE_DEVICE_TOKEN_KEY, identity.deviceToken),
  ]);
}

/**
 * Guarantees that concurrent callers on first launch share a single
 * POST /api/v1/users/register request and never create duplicate users.
 */
export class DeviceRegistrationCoordinator {
  private inFlight: Promise<StoredDeviceIdentity> | null = null;

  public async ensureRegistered(
    store: SecureIdentityStore,
    registerFn: () => Promise<StoredDeviceIdentity>
  ): Promise<StoredDeviceIdentity> {
    const existing = await loadStoredIdentity(store);
    if (existing) {
      return existing;
    }

    if (this.inFlight) {
      return this.inFlight;
    }

    this.inFlight = (async () => {
      const created = await registerFn();
      await saveStoredIdentity(store, created);
      return created;
    })();

    try {
      return await this.inFlight;
    } finally {
      this.inFlight = null;
    }
  }
}
