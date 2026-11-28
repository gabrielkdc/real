import type { SensitivityLevel } from '../types/app';

const AUDIO_GATE_PROFILES: Readonly<
  Record<SensitivityLevel, { readonly audioPeakDbfs: number; readonly cooldownMs: number }>
> = {
  Baja: { audioPeakDbfs: -10, cooldownMs: 30_000 },
  Media: { audioPeakDbfs: -16, cooldownMs: 20_000 },
  Alta: { audioPeakDbfs: -22, cooldownMs: 10_000 },
};

export interface AudioMeteringSample {
  /** Instantaneous microphone level in dBFS (typically -160 to 0). */
  readonly dbfs: number;
  /** Monotonic sample timestamp in milliseconds. */
  readonly timestampMs: number;
}

export interface AudioEnergyEvent {
  readonly type: 'AUDIO_ENERGY_SPIKE';
  readonly timestampMs: number;
  readonly peakDbfs: number;
  readonly thresholdDbfs: number;
}

const SUSTAINED_WINDOW_MS = 800;
const MIN_PEAKS_IN_WINDOW = 2;
const EXTREME_SPIKE_MARGIN_DB = 6;

/**
 * Pure TypeScript local dBFS energy gate for Expo Go (Tier 1).
 * Evaluates metering levels completely on-device without recording or transmitting audio.
 */
export class AudioEnergyGate {
  private sensitivity: SensitivityLevel;
  private peakTimestamps: number[] = [];
  private lastSpikeMs = -Infinity;
  private lastTriggerMs = -Infinity;

  constructor(sensitivity: SensitivityLevel = 'Media') {
    this.sensitivity = sensitivity;
  }

  public setSensitivity(sensitivity: SensitivityLevel): void {
    this.sensitivity = sensitivity;
  }

  public reset(): void {
    this.peakTimestamps = [];
    this.lastSpikeMs = -Infinity;
    this.lastTriggerMs = -Infinity;
  }

  /**
   * Used for multimodal correlation (e.g. fall + acoustic stress within 5 seconds).
   */
  public hasRecentAcousticPeak(nowMs: number, withinMs = 5000): boolean {
    return nowMs - this.lastSpikeMs <= withinMs;
  }

  public processMetering(
    sample: AudioMeteringSample
  ): AudioEnergyEvent | null {
    const profile = AUDIO_GATE_PROFILES[this.sensitivity];
    const threshold = profile.audioPeakDbfs;

    if (sample.dbfs < threshold) {
      return null;
    }

    this.lastSpikeMs = sample.timestampMs;

    this.peakTimestamps = this.peakTimestamps
      .filter((t) => sample.timestampMs - t <= SUSTAINED_WINDOW_MS)
      .concat(sample.timestampMs);

    const isExtremeSpike = sample.dbfs >= threshold + EXTREME_SPIKE_MARGIN_DB;
    const isSustained = this.peakTimestamps.length >= MIN_PEAKS_IN_WINDOW;

    if (!isExtremeSpike && !isSustained) {
      return null;
    }

    if (sample.timestampMs - this.lastTriggerMs < profile.cooldownMs) {
      return null;
    }

    this.lastTriggerMs = sample.timestampMs;
    this.peakTimestamps = [];

    return {
      type: 'AUDIO_ENERGY_SPIKE',
      timestampMs: sample.timestampMs,
      peakDbfs: Number(sample.dbfs.toFixed(1)),
      thresholdDbfs: threshold,
    };
  }
}
