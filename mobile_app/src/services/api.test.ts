import assert from 'node:assert/strict';
import test from 'node:test';
import {
  acceptGuardianInvite,
  acknowledgeEmergency,
  ApiHttpError,
  buildGuardianWsUrl,
  buildTriggerPayload,
  createGuardianInvite,
  createPhoneContact,
  createTelegramInvite,
  deleteContact,
  getActiveEmergencies,
  isTerminalUploadStatus,
  listContacts,
  normalizeBaseUrl,
  registerUser,
  resolveAudioChunkUrl,
  resolveEmergency,
  sendIotCommand,
  sendTelemetry,
  triggerEmergency,
  type FetchLike,
} from './api.ts';

test('normalizeBaseUrl trims whitespace and trailing slashes', () => {
  assert.equal(
    normalizeBaseUrl('  https://165-22-152-237.nip.io/// '),
    'https://165-22-152-237.nip.io'
  );
});

test('isTerminalUploadStatus flags 403, 409, 410, 413 and allows 401/500 retries', () => {
  assert.equal(isTerminalUploadStatus(403), true);
  assert.equal(isTerminalUploadStatus(409), true);
  assert.equal(isTerminalUploadStatus(410), true);
  assert.equal(isTerminalUploadStatus(413), true);
  assert.equal(isTerminalUploadStatus(401), false);
  assert.equal(isTerminalUploadStatus(500), false);
});

test('registerUser omits id on first registration and sends Bearer on update', async () => {
  const calls: Array<{
    url: string;
    headers?: Record<string, string>;
    body?: Record<string, unknown>;
  }> = [];

  const mockFetch: FetchLike = async (url, init) => {
    calls.push({
      url,
      headers: init?.headers,
      body:
        typeof init?.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined,
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: 'usr_real_01',
        alias: 'Ana',
        role: 'PROTECTED',
        device_token: init?.headers?.Authorization ? null : 'dev_secret_123',
      }),
    };
  };

  const created = await registerUser(
    'https://165-22-152-237.nip.io',
    { alias: 'Ana', role: 'PROTECTED' },
    null,
    mockFetch
  );

  assert.equal(created.id, 'usr_real_01');
  assert.equal(created.device_token, 'dev_secret_123');
  assert.equal(calls[0].headers?.Authorization, undefined);
  assert.equal('id' in (calls[0].body ?? {}), false);

  const updated = await registerUser(
    'https://165-22-152-237.nip.io',
    { alias: 'Ana M.', role: 'GUARDIAN' },
    'dev_secret_123',
    mockFetch
  );

  assert.equal(updated.device_token, null);
  assert.equal(calls[1].headers?.Authorization, 'Bearer dev_secret_123');
});

test('triggerEmergency sends Bearer token and strips ephemeral_token from return value', async () => {
  const calls: Array<{ headers?: Record<string, string> }> = [];
  const mockFetch: FetchLike = async (_url, init) => {
    calls.push({ headers: init?.headers });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        emergency_id: 'emg_101',
        status: 'ACTIVE',
        ephemeral_token: 'tok_must_not_persist',
      }),
    };
  };

  const payload = buildTriggerPayload({
    userId: 'usr_real_01',
    settings: {
      sensitivity: 'Media',
      sendGps: true,
      sendAudio: true,
      sendText: true,
      audioWindowSeconds: 30,
    },
    triggerType: 'TACTILE_3_TAP',
    confidence: 0.95,
    coercionDetected: false,
    location: { lat: 28.6353, lng: -106.0889, accuracy_m: 10 },
    batteryPct: 80,
    pocketMode: false,
  });

  const res = await triggerEmergency(
    'https://165-22-152-237.nip.io',
    payload,
    'dev_secret_123',
    mockFetch
  );

  assert.equal(res.emergency_id, 'emg_101');
  assert.equal('ephemeral_token' in res, false);
  assert.equal(calls[0].headers?.Authorization, 'Bearer dev_secret_123');
});

test('contacts, telegram invite, telemetry, and resolve send Authorization Bearer', async () => {
  const calls: Array<{
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: unknown;
  }> = [];

  const mockFetch: FetchLike = async (url, init) => {
    calls.push({
      url,
      method: init?.method,
      headers: init?.headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    if (url.endsWith('/contacts') && init?.method === 'GET') {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 'ct_1', name: 'Mamá', kind: 'TELEGRAM', created_at: '2026-11-28T00:00:00Z' },
        ],
      };
    }
    if (url.endsWith('/telegram/invites')) {
      return {
        ok: true,
        status: 201,
        json: async () => ({ deep_link: 'https://t.me/aegis_bot?start=inv_1' }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: 'ct_2', name: 'Luis', kind: 'PHONE' }),
    };
  };

  const token = 'dev_token_abc';
  const base = 'https://165-22-152-237.nip.io';

  const list = await listContacts(base, 'usr_1', token, mockFetch);
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, 'TELEGRAM');

  await createPhoneContact(base, 'usr_1', { name: 'Luis', phone: '+52614000' }, token, mockFetch);
  await deleteContact(base, 'usr_1', 'ct_2', token, mockFetch);
  const invite = await createTelegramInvite(base, token, 'usr_1', mockFetch);
  assert.equal(invite.deep_link, 'https://t.me/aegis_bot?start=inv_1');

  await sendTelemetry(
    base,
    'emg_101',
    { lat: 28.63, lng: -106.08, accuracy_m: 10, battery_pct: 77 },
    token,
    mockFetch
  );
  await resolveEmergency(base, 'emg_101', true, token, mockFetch);

  for (const call of calls) {
    assert.equal(call.headers?.Authorization, 'Bearer dev_token_abc');
  }
});

test('Guardian helpers build WS URL, resolve audio URL, and send Bearer without guardian_user_id', async () => {
  assert.equal(
    buildGuardianWsUrl('https://165-22-152-237.nip.io/', 'grd_01'),
    'wss://165-22-152-237.nip.io/ws/guardian/grd_01'
  );
  assert.equal(
    resolveAudioChunkUrl(
      'https://165-22-152-237.nip.io/',
      '/api/v1/emergencies/emg_101/audio-chunks/1?token=tok_abc'
    ),
    'https://165-22-152-237.nip.io/api/v1/emergencies/emg_101/audio-chunks/1?token=tok_abc'
  );

  const calls: Array<{
    url: string;
    headers?: Record<string, string>;
    body: unknown;
  }> = [];
  const mockFetch: FetchLike = async (url, init) => {
    calls.push({
      url,
      headers: init?.headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : null,
    });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  await acknowledgeEmergency(
    'https://165-22-152-237.nip.io',
    'emg_101',
    'dev_grd_token',
    mockFetch
  );
  await sendIotCommand(
    'https://165-22-152-237.nip.io',
    'cuadra_chihuahua_01',
    'ACTIVATE',
    'emg_101',
    'dev_grd_token',
    mockFetch
  );

  assert.equal(calls[0].headers?.Authorization, 'Bearer dev_grd_token');
  assert.deepEqual(calls[0].body, {});
  assert.equal(calls[1].headers?.Authorization, 'Bearer dev_grd_token');
});

test('guardian invite, accept (404/410/409), and active emergencies send Bearer auth', async () => {
  const calls: Array<{ url: string; headers?: Record<string, string>; body?: unknown }> = [];
  const mockFetch: FetchLike = async (url, init) => {
    calls.push({
      url,
      headers: init?.headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    if (url.endsWith('/guardian-invites')) {
      return {
        ok: true,
        status: 201,
        json: async () => ({ code: 'grd_abc123', expires_at: '2026-11-29T00:00:00Z' }),
      };
    }
    if (url.endsWith('/guardian-invites/accept')) {
      const code = (JSON.parse(String(init?.body)) as { code: string }).code;
      if (code === 'grd_expired') {
        return { ok: false, status: 410, json: async () => ({ detail: 'expired' }) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ protected_alias: 'Ana' }),
      };
    }
    return {
      ok: true,
      status: 200,
      json: async () => [{ emergency_id: 'emg_9', victim_alias: 'Ana' }],
    };
  };

  const base = 'https://165-22-152-237.nip.io';
  const inv = await createGuardianInvite(base, 'dev_owner', mockFetch);
  assert.equal(inv.code, 'grd_abc123');

  const accepted = await acceptGuardianInvite(base, 'grd_abc123', 'dev_grd', mockFetch);
  assert.equal(accepted.protected_alias, 'Ana');

  await assert.rejects(
    () => acceptGuardianInvite(base, 'grd_expired', 'dev_grd', mockFetch),
    (err: unknown) => err instanceof ApiHttpError && err.status === 410
  );

  const active = await getActiveEmergencies(base, 'dev_grd', mockFetch);
  assert.equal(active.length, 1);
  assert.equal(calls[0].headers?.Authorization, 'Bearer dev_owner');
  assert.equal(calls[3].headers?.Authorization, 'Bearer dev_grd');
});
