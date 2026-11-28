import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyGuardianWsEvent,
  buildGuardianAuthFrame,
  formatGuardianInviteAcceptError,
  shouldReconnectGuardianWs,
} from './guardianProtocol.ts';

test('buildGuardianAuthFrame serializes auth handshake payload', () => {
  assert.equal(
    buildGuardianAuthFrame('dev_secret_tok'),
    '{"type":"auth","token":"dev_secret_tok"}'
  );
});

test('shouldReconnectGuardianWs blocks reconnect on 4401, 4403, 4410 and allows network drops', () => {
  assert.equal(shouldReconnectGuardianWs(4401), false);
  assert.equal(shouldReconnectGuardianWs(4403), false);
  assert.equal(shouldReconnectGuardianWs(4410), false);
  assert.equal(shouldReconnectGuardianWs(1006), true);
  assert.equal(shouldReconnectGuardianWs(1001), true);
});

test('formatGuardianInviteAcceptError maps 404, 410, and 409 clearly', () => {
  assert.match(formatGuardianInviteAcceptError(404), /no encontrado/i);
  assert.match(formatGuardianInviteAcceptError(410), /usado o expiró/i);
  assert.match(formatGuardianInviteAcceptError(409), /propia invitación/i);
});

test('applyGuardianWsEvent handles created, acknowledged, and resolved lifecycle', () => {
  const created = applyGuardianWsEvent(
    null,
    'emergency.created',
    {
      emergency_id: 'emg_55',
      victim_alias: 'Ana',
      trigger_type: 'TACTILE_3_TAP',
      coercion_detected: false,
      location: { lat: 28.63, lng: -106.08 },
      iot_zone: 'cuadra_chihuahua_01',
    },
    (u) => u
  );

  assert.equal(created.isNewAlert, true);
  assert.equal(created.nextAlert?.emergencyId, 'emg_55');
  assert.equal(created.nextAlert?.acknowledged, false);

  const acked = applyGuardianWsEvent(
    created.nextAlert,
    'emergency.acknowledged',
    { emergency_id: 'emg_55' },
    (u) => u
  );
  assert.equal(acked.nextAlert?.acknowledged, true);
  assert.equal(acked.wasResolved, false);

  const resolved = applyGuardianWsEvent(
    acked.nextAlert,
    'emergency.resolved',
    { emergency_id: 'emg_55' },
    (u) => u
  );
  assert.equal(resolved.nextAlert, null);
  assert.equal(resolved.wasResolved, true);
});
