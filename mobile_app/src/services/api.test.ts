import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildTriggerPayload,
  normalizeBaseUrl,
  resolveEmergency,
  sendTelemetry,
  triggerEmergency,
  type FetchLike,
} from './api.ts';

test('normalizeBaseUrl trims whitespace and trailing slashes', () => {
  assert.equal(
    normalizeBaseUrl('  https://aegis.example.com/// '),
    'https://aegis.example.com'
  );
});

test('buildTriggerPayload matches SDD Section 6.3 canonical JSON shape', () => {
  const payload = buildTriggerPayload({
    settings: {
      userId: 'usr_demo_01',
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
    batteryPct: 78.4,
    pocketMode: true,
    tactileIntervalsMs: [340, 365],
    timestampUtc: '2026-11-28T22:10:00.000Z',
  });

  assert.equal(payload.user_id, 'usr_demo_01');
  assert.equal(payload.trigger_type, 'TACTILE_3_TAP');
  assert.equal(payload.coercion_detected, false);
  assert.deepEqual(payload.location, {
    lat: 28.6353,
    lng: -106.0889,
    accuracy_m: 10,
  });
  assert.deepEqual(payload.device_state, {
    battery_pct: 78,
    pocket_mode: true,
  });
  assert.deepEqual(payload.payload_config, {
    send_gps: true,
    send_audio: true,
    send_text: true,
    audio_window_seconds: 30,
  });
  assert.deepEqual(payload.sensor_summary.tactile_intervals_ms, [340, 365]);
});

test('buildTriggerPayload omits location when sendGps is false', () => {
  const payload = buildTriggerPayload({
    settings: {
      userId: 'usr_demo_01',
      sensitivity: 'Alta',
      sendGps: false,
      sendAudio: false,
      sendText: true,
      audioWindowSeconds: 30,
    },
    triggerType: 'MANUAL_TEST',
    confidence: 1,
    coercionDetected: false,
    location: { lat: 28.6353, lng: -106.0889, accuracy_m: 10 },
    batteryPct: 50,
    pocketMode: false,
  });

  assert.equal(payload.location, null);
});

test('triggerEmergency, sendTelemetry, and resolveEmergency hit exact SDD endpoints', async () => {
  const calls: Array<{ url: string; method?: string; body?: unknown }> = [];

  const mockFetch: FetchLike = async (url, init) => {
    calls.push({
      url,
      method: init?.method,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
    });
    return {
      ok: true,
      status: 200,
      json: async () => ({
        emergency_id: 'emg_101',
        status: 'ACTIVE',
        ephemeral_token: 'tok_abc',
      }),
    };
  };

  const payload = buildTriggerPayload({
    settings: {
      userId: 'usr_demo_01',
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

  const created = await triggerEmergency(
    'https://aegis.example.com/',
    payload,
    mockFetch
  );
  assert.equal(created.emergency_id, 'emg_101');

  await sendTelemetry(
    'https://aegis.example.com',
    'emg_101',
    { lat: 28.6354, lng: -106.089, accuracy_m: 8, battery_pct: 79 },
    mockFetch
  );

  // Coercion resolve sends is_duress: true
  await resolveEmergency('https://aegis.example.com', 'emg_101', true, mockFetch);
  // Real resolve sends is_duress: false
  await resolveEmergency('https://aegis.example.com', 'emg_101', false, mockFetch);

  assert.equal(calls[0].url, 'https://aegis.example.com/api/v1/emergencies/trigger');
  assert.equal(calls[1].url, 'https://aegis.example.com/api/v1/emergencies/emg_101/telemetry');
  assert.equal(calls[2].url, 'https://aegis.example.com/api/v1/emergencies/emg_101/resolve');
  assert.deepEqual(calls[2].body, { is_duress: true });
  assert.deepEqual(calls[3].body, { is_duress: false });
});
