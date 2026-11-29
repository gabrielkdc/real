import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DeviceRegistrationCoordinator,
  loadStoredIdentity,
  SECURE_DEVICE_TOKEN_KEY,
  SECURE_USER_ID_KEY,
  type SecureIdentityStore,
} from './deviceIdentity.ts';

function createMemoryStore(): SecureIdentityStore & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>();
  return {
    data,
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
  };
}

test('ensureRegistered deduplicates parallel registrations on first launch', async () => {
  const store = createMemoryStore();
  const coordinator = new DeviceRegistrationCoordinator();
  let registerCalls = 0;

  const registerFn = async () => {
    registerCalls += 1;
    await new Promise((resolve) => setTimeout(resolve, 25));
    return { userId: 'usr_abc123', deviceToken: 'dev_secret_xyz' };
  };

  const [a, b, c] = await Promise.all([
    coordinator.ensureRegistered(store, registerFn),
    coordinator.ensureRegistered(store, registerFn),
    coordinator.ensureRegistered(store, registerFn),
  ]);

  assert.equal(registerCalls, 1);
  assert.deepEqual(a, { userId: 'usr_abc123', deviceToken: 'dev_secret_xyz' });
  assert.deepEqual(b, a);
  assert.deepEqual(c, a);
  assert.equal(store.data.get(SECURE_USER_ID_KEY), 'usr_abc123');
  assert.equal(store.data.get(SECURE_DEVICE_TOKEN_KEY), 'dev_secret_xyz');
});

test('ensureRegistered reuses persisted identity without calling register again', async () => {
  const store = createMemoryStore();
  store.data.set(SECURE_USER_ID_KEY, 'usr_existing');
  store.data.set(SECURE_DEVICE_TOKEN_KEY, 'dev_existing');

  const coordinator = new DeviceRegistrationCoordinator();
  let registerCalls = 0;

  const result = await coordinator.ensureRegistered(store, async () => {
    registerCalls += 1;
    return { userId: 'usr_new', deviceToken: 'dev_new' };
  });

  assert.equal(registerCalls, 0);
  assert.deepEqual(result, {
    userId: 'usr_existing',
    deviceToken: 'dev_existing',
  });
  assert.deepEqual(await loadStoredIdentity(store), result);
});

test('ensureRegistered allows retry after a failed first attempt', async () => {
  const store = createMemoryStore();
  const coordinator = new DeviceRegistrationCoordinator();
  let attempts = 0;

  await assert.rejects(() =>
    coordinator.ensureRegistered(store, async () => {
      attempts += 1;
      throw new Error('Network offline');
    })
  );

  const recovered = await coordinator.ensureRegistered(store, async () => {
    attempts += 1;
    return { userId: 'usr_retry_ok', deviceToken: 'dev_retry_ok' };
  });

  assert.equal(attempts, 2);
  assert.equal(recovered.userId, 'usr_retry_ok');
});
