import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPayloadPreviewLines,
  COERCION_SEQUENCE,
  evaluateIdlePadSequence,
  REAL_VAULT_SEQUENCE,
  shouldAutoHideVault,
} from './stealthSequences.ts';

test('opens real vault on 1 -> 3 -> 4 -> 2 sequence', () => {
  let buffer: number[] = [];
  let action = 'none';

  for (const pad of REAL_VAULT_SEQUENCE) {
    const res = evaluateIdlePadSequence(buffer, pad);
    buffer = res.nextBuffer;
    action = res.action;
  }

  assert.equal(action, 'open_real_vault');
  assert.deepEqual(buffer, []);
});

test('opens coercion vault on 4 -> 2 -> 3 -> 1 sequence', () => {
  let buffer: number[] = [];
  let action = 'none';

  for (const pad of COERCION_SEQUENCE) {
    const res = evaluateIdlePadSequence(buffer, pad);
    buffer = res.nextBuffer;
    action = res.action;
  }

  assert.equal(action, 'open_coercion_vault');
  assert.deepEqual(buffer, []);
});

test('matches real vault sequence even after unrelated preceding taps', () => {
  const taps = [1, 1, 2, ...REAL_VAULT_SEQUENCE];
  let buffer: number[] = [];
  let lastAction = 'none';

  for (const pad of taps) {
    const res = evaluateIdlePadSequence(buffer, pad);
    buffer = res.nextBuffer;
    lastAction = res.action;
  }

  assert.equal(lastAction, 'open_real_vault');
  assert.deepEqual(buffer, []);
});

test('ignores incomplete or unrelated sequences', () => {
  const taps = [0, 1, 2, 3, 0, 0];
  let buffer: number[] = [];

  for (const pad of taps) {
    const res = evaluateIdlePadSequence(buffer, pad);
    buffer = res.nextBuffer;
    assert.equal(res.action, 'none');
  }
});

test('auto-hides vault whenever app state is not active', () => {
  assert.equal(shouldAutoHideVault('active'), false);
  assert.equal(shouldAutoHideVault('inactive'), true);
  assert.equal(shouldAutoHideVault('background'), true);
  assert.equal(shouldAutoHideVault('unknown'), true);
});

test('builds payload preview lines according to enabled flags', () => {
  assert.equal(
    buildPayloadPreviewLines({ sendText: true, sendGps: true, sendAudio: true })
      .length,
    3
  );
  assert.equal(
    buildPayloadPreviewLines({
      sendText: false,
      sendGps: false,
      sendAudio: false,
    }).length,
    0
  );
});
