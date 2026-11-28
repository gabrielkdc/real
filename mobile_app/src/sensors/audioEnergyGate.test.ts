import assert from 'node:assert/strict';
import test from 'node:test';
import { AudioEnergyGate } from './audioEnergyGate.ts';

test('ignores quiet ambient noise below threshold', () => {
  const gate = new AudioEnergyGate('Media'); // -16 dBFS
  for (let t = 0; t < 2000; t += 200) {
    const evt = gate.processMetering({ dbfs: -35, timestampMs: t });
    assert.equal(evt, null);
  }
});

test('ignores single borderline peak but triggers on sustained acoustic stress', () => {
  const gate = new AudioEnergyGate('Media'); // -16 dBFS
  const first = gate.processMetering({ dbfs: -14, timestampMs: 1000 });
  assert.equal(first, null);
  assert.equal(gate.hasRecentAcousticPeak(1500), true);

  const second = gate.processMetering({ dbfs: -13, timestampMs: 1300 });
  assert.ok(second);
  assert.equal(second.type, 'AUDIO_ENERGY_SPIKE');
  assert.equal(second.peakDbfs, -13);
});

test('respects cooldown after firing', () => {
  const gate = new AudioEnergyGate('Alta'); // -22 dBFS, 10s cooldown
  const evt1 = gate.processMetering({ dbfs: -12, timestampMs: 1000 }); // extreme spike
  assert.ok(evt1);

  const duringCooldown = gate.processMetering({ dbfs: -10, timestampMs: 5000 });
  assert.equal(duringCooldown, null);

  const afterCooldown = gate.processMetering({ dbfs: -10, timestampMs: 12_000 });
  assert.ok(afterCooldown);
});
