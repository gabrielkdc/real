import assert from 'node:assert/strict';
import test from 'node:test';
import {
  KinematicDspEngine,
  type AccelerometerSample,
  type KinematicTriggerEvent,
} from './kinematicDsp.ts';

function runTrace(
  engine: KinematicDspEngine,
  samples: readonly AccelerometerSample[]
): KinematicTriggerEvent[] {
  const events: KinematicTriggerEvent[] = [];
  for (const sample of samples) {
    const evt = engine.processSample(sample);
    if (evt) {
      events.push(evt);
    }
  }
  const lastTs = samples.length > 0 ? samples[samples.length - 1].timestampMs : 0;
  const flushed = engine.flushPending(lastTs + 800);
  if (flushed) {
    events.push(flushed);
  }
  return events;
}

test('walking trace produces zero false positives across 10 seconds', () => {
  const engine = new KinematicDspEngine({
    sensitivity: 'Media',
    enableTactile3Tap: true,
    enableFall: true,
    enableStruggle: true,
  });

  // Synthetic walking at 50 Hz (~2 steps/sec = 500 ms period, 0.7g Z-axis cadence).
  const samples: AccelerometerSample[] = [];
  for (let t = 0; t <= 10_000; t += 20) {
    const phase = (2 * Math.PI * t) / 500;
    const stepImpulse = Math.sin(phase) > 0.92 ? 0.72 : 0.12 * Math.sin(phase);
    samples.push({
      x: 0.08 * Math.sin(phase * 0.5),
      y: 0.1 * Math.cos(phase),
      z: 1.0 + stepImpulse,
      timestampMs: t,
    });
  }

  const events = runTrace(engine, samples);
  assert.equal(events.length, 0);
});

test('3 rhythmic pocket taps trigger TACTILE_3_TAP after 650 ms quiet window', () => {
  const engine = new KinematicDspEngine({
    sensitivity: 'Media',
    enableTactile3Tap: true,
    enableFall: true,
    enableStruggle: true,
  });

  // 50 Hz baseline with 3 sharp taps at t = 1000, 1400, 1800 ms (dt = 400 ms).
  const tapTimes = new Set([1000, 1400, 1800]);
  const samples: AccelerometerSample[] = [];
  for (let t = 0; t <= 3000; t += 20) {
    const isTap = tapTimes.has(t);
    samples.push({
      x: 0,
      y: 0,
      z: isTap ? 1.85 : 1.0,
      timestampMs: t,
    });
  }

  const events = runTrace(engine, samples);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'TACTILE_3_TAP');
  assert.equal(events[0].metrics.dt1Ms, 400);
  assert.equal(events[0].metrics.dt2Ms, 400);
});

test('4th periodic tap inside 650 ms anti-walking window cancels TACTILE_3_TAP', () => {
  const engine = new KinematicDspEngine({
    sensitivity: 'Media',
    enableTactile3Tap: true,
    enableFall: false,
    enableStruggle: false,
  });

  // 4 evenly spaced taps at 1000, 1400, 1800, 2200 ms -> looks like walking!
  const tapTimes = new Set([1000, 1400, 1800, 2200]);
  const samples: AccelerometerSample[] = [];
  for (let t = 0; t <= 3200; t += 20) {
    samples.push({
      x: 0,
      y: 0,
      z: tapTimes.has(t) ? 1.85 : 1.0,
      timestampMs: t,
    });
  }

  const events = runTrace(engine, samples);
  assert.equal(events.length, 0);
});

test('free-fall + high-G impact + >45 deg orientation shift triggers KINEMATIC_FALL', () => {
  const engine = new KinematicDspEngine({
    sensitivity: 'Media',
    enableTactile3Tap: false,
    enableFall: true,
    enableStruggle: false,
  });

  const samples: AccelerometerSample[] = [];
  // 0..500 ms: upright (gravity on +Z)
  for (let t = 0; t <= 500; t += 20) {
    samples.push({ x: 0, y: 0, z: 1.0, timestampMs: t });
  }
  // 520..640 ms: free-fall (< 0.35g for 120 ms)
  for (let t = 520; t <= 640; t += 20) {
    samples.push({ x: 0.05, y: 0.05, z: 0.1, timestampMs: t });
  }
  // 660 ms: impact spike (3.4g > 2.8g Media threshold)
  samples.push({ x: 3.1, y: 1.4, z: 0.2, timestampMs: 660 });
  // 680..1000 ms: resting horizontally (+X = 1.0g -> 90 deg rotation)
  for (let t = 680; t <= 1000; t += 20) {
    samples.push({ x: 1.0, y: 0, z: 0.05, timestampMs: t });
  }

  const events = runTrace(engine, samples);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'KINEMATIC_FALL');
  assert.ok(events[0].metrics.angleChangeDeg > 45);
});

test('sustained high-RMS multi-axis shaking for >= 1.5s triggers KINEMATIC_STRUGGLE', () => {
  const engine = new KinematicDspEngine({
    sensitivity: 'Media',
    enableTactile3Tap: false,
    enableFall: false,
    enableStruggle: true,
  });

  const samples: AccelerometerSample[] = [];
  // 0..400 ms: calm
  for (let t = 0; t <= 400; t += 20) {
    samples.push({ x: 0, y: 0, z: 1.0, timestampMs: t });
  }
  // 420..2400 ms: violent alternating struggle on X and Y (~1.5g amplitude -> RMS > 10 m/s^2)
  for (let t = 420; t <= 2400; t += 20) {
    const sign = (t / 20) % 2 === 0 ? 1 : -1;
    samples.push({
      x: sign * 1.5,
      y: -sign * 1.4,
      z: 1.0 + sign * 0.4,
      timestampMs: t,
    });
  }

  const events = runTrace(engine, samples);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'KINEMATIC_STRUGGLE');
  assert.ok(events[0].metrics.activeAxes >= 2);
});
