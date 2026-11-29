import type { SensitivityLevel } from '../types/app';

export const GRAVITY_MPS2 = 9.80665;
export const GRAVITY_ALPHA = 0.85;

export interface SensitivityProfile {
  readonly tapThresholdMps2: number;
  readonly fallImpactG: number;
  readonly struggleRmsMps2: number;
  readonly audioPeakDbfs: number;
  readonly cooldownMs: number;
}

export const SENSITIVITY_PROFILES: Readonly<
  Record<SensitivityLevel, SensitivityProfile>
> = {
  Baja: {
    tapThresholdMps2: 6.5,
    fallImpactG: 3.2,
    struggleRmsMps2: 10.5,
    audioPeakDbfs: -10,
    cooldownMs: 30_000,
  },
  Media: {
    tapThresholdMps2: 4.2,
    fallImpactG: 2.8,
    struggleRmsMps2: 8.5,
    audioPeakDbfs: -16,
    cooldownMs: 20_000,
  },
  Alta: {
    tapThresholdMps2: 3.5,
    fallImpactG: 2.4,
    struggleRmsMps2: 6.5,
    audioPeakDbfs: -22,
    cooldownMs: 10_000,
  },
};

export interface AccelerometerSample {
  /** Acceleration along X axis in g units (1g = 9.80665 m/s^2). */
  readonly x: number;
  /** Acceleration along Y axis in g units. */
  readonly y: number;
  /** Acceleration along Z axis in g units. */
  readonly z: number;
  /** Monotonic sample timestamp in milliseconds. */
  readonly timestampMs: number;
}

export type KinematicTriggerType =
  | 'TACTILE_3_TAP'
  | 'KINEMATIC_FALL'
  | 'KINEMATIC_STRUGGLE';

export interface KinematicTriggerEvent {
  readonly type: KinematicTriggerType;
  readonly timestampMs: number;
  readonly confidence: number;
  readonly metrics: Readonly<Record<string, number>>;
}

export interface KinematicDspConfig {
  readonly sensitivity: SensitivityLevel;
  readonly enableTactile3Tap: boolean;
  readonly enableFall: boolean;
  readonly enableStruggle: boolean;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface LinearWindowSample {
  readonly ax: number;
  readonly ay: number;
  readonly az: number;
  readonly timestampMs: number;
}

interface PendingThreeTap {
  readonly t3Ms: number;
  readonly confirmAtMs: number;
  readonly dt1Ms: number;
  readonly dt2Ms: number;
  readonly peakMps2: number;
}

const TAP_MIN_INTERVAL_MS = 220;
const TAP_MAX_INTERVAL_MS = 750;
const TAP_MAX_DELTA_MS = 200;
const TAP_REFRACTORY_MS = 160;
const TAP_ANTI_WALK_WINDOW_MS = 650;

const FALL_FREEFALL_THRESHOLD_G = 0.35;
const FALL_FREEFALL_MIN_MS = 80;
const FALL_IMPACT_WINDOW_MS = 1200;
const FALL_ANGLE_WINDOW_MS = 1500;
const FALL_MIN_ANGLE_DEG = 45;

const STRUGGLE_WINDOW_MS = 1500;
const STRUGGLE_MIN_SAMPLES = 10;

function magnitude(x: number, y: number, z: number): number {
  return Math.sqrt(x * x + y * y + z * z);
}

function normalize(v: Vec3): Vec3 | null {
  const mag = magnitude(v.x, v.y, v.z);
  if (mag < 1e-6) {
    return null;
  }
  return { x: v.x / mag, y: v.y / mag, z: v.z / mag };
}

function angleBetweenDeg(a: Vec3, b: Vec3): number {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) {
    return 0;
  }
  const dot = Math.max(-1, Math.min(1, na.x * nb.x + na.y * nb.y + na.z * nb.z));
  return (Math.acos(dot) * 180) / Math.PI;
}

/**
 * Pure TypeScript on-device kinematic DSP engine.
 * Processes 3-axis accelerometer samples (in g) with zero UI or native dependencies.
 */
export class KinematicDspEngine {
  private config: KinematicDspConfig;
  private gravity: Vec3 | null = null;
  private prevLinearMagMps2 = 0;
  private prevTimestampMs: number | null = null;

  // Tap detector state
  private tapPeakTimestamps: number[] = [];
  private lastTapPeakMs = -Infinity;
  private lastTapPeakMps2 = 0;
  private pendingTap: PendingThreeTap | null = null;

  // Fall detector state
  private preFallGravity: Vec3 | null = null;
  private freeFallStartMs: number | null = null;
  private freeFallConfirmedAtMs: number | null = null;
  private impactDetectedAtMs: number | null = null;
  private impactPeakG = 0;

  // Struggle detector state
  private linearWindow: LinearWindowSample[] = [];

  // Cooldown tracking per trigger type
  private lastTriggerMs: Record<KinematicTriggerType, number> = {
    TACTILE_3_TAP: -Infinity,
    KINEMATIC_FALL: -Infinity,
    KINEMATIC_STRUGGLE: -Infinity,
  };

  // Latest computed telemetry (useful for unit tests & diagnostics)
  private lastLinearMagMps2 = 0;
  private lastJerkMps3 = 0;

  constructor(config: KinematicDspConfig) {
    this.config = { ...config };
  }

  public updateConfig(patch: Partial<KinematicDspConfig>): void {
    this.config = { ...this.config, ...patch };
  }

  public getDiagnostics(): { linearMagMps2: number; jerkMps3: number } {
    return {
      linearMagMps2: this.lastLinearMagMps2,
      jerkMps3: this.lastJerkMps3,
    };
  }

  public reset(): void {
    this.gravity = null;
    this.prevLinearMagMps2 = 0;
    this.prevTimestampMs = null;
    this.tapPeakTimestamps = [];
    this.lastTapPeakMs = -Infinity;
    this.lastTapPeakMps2 = 0;
    this.pendingTap = null;
    this.preFallGravity = null;
    this.freeFallStartMs = null;
    this.freeFallConfirmedAtMs = null;
    this.impactDetectedAtMs = null;
    this.impactPeakG = 0;
    this.linearWindow = [];
    this.lastLinearMagMps2 = 0;
    this.lastJerkMps3 = 0;
  }

  /**
   * Confirms any pending 3-tap event whose 650 ms anti-walking window has elapsed.
   */
  public flushPending(nowMs: number): KinematicTriggerEvent | null {
    if (!this.pendingTap || !this.config.enableTactile3Tap) {
      return null;
    }
    if (nowMs < this.pendingTap.confirmAtMs) {
      return null;
    }

    const pending = this.pendingTap;
    this.pendingTap = null;
    this.tapPeakTimestamps = [];

    if (!this.canFire('TACTILE_3_TAP', nowMs)) {
      return null;
    }

    this.lastTriggerMs.TACTILE_3_TAP = nowMs;
    return {
      type: 'TACTILE_3_TAP',
      timestampMs: nowMs,
      confidence: 0.95,
      metrics: {
        dt1Ms: pending.dt1Ms,
        dt2Ms: pending.dt2Ms,
        peakMps2: Number(pending.peakMps2.toFixed(2)),
      },
    };
  }

  public processSample(
    sample: AccelerometerSample
  ): KinematicTriggerEvent | null {
    const profile = SENSITIVITY_PROFILES[this.config.sensitivity];
    const { x, y, z, timestampMs } = sample;

    if (!this.gravity) {
      this.gravity = { x, y, z };
      this.preFallGravity = { x, y, z };
      this.prevTimestampMs = timestampMs;
      return null;
    }

    // 1. High-pass gravity isolation (alpha = 0.85)
    this.gravity = {
      x: GRAVITY_ALPHA * this.gravity.x + (1 - GRAVITY_ALPHA) * x,
      y: GRAVITY_ALPHA * this.gravity.y + (1 - GRAVITY_ALPHA) * y,
      z: GRAVITY_ALPHA * this.gravity.z + (1 - GRAVITY_ALPHA) * z,
    };

    const ax = (x - this.gravity.x) * GRAVITY_MPS2;
    const ay = (y - this.gravity.y) * GRAVITY_MPS2;
    const az = (z - this.gravity.z) * GRAVITY_MPS2;

    const linearMagMps2 = magnitude(ax, ay, az);
    const totalG = magnitude(x, y, z);

    const dtMs =
      this.prevTimestampMs !== null ? timestampMs - this.prevTimestampMs : 0;
    const jerkMps3 =
      dtMs > 0
        ? Math.abs(linearMagMps2 - this.prevLinearMagMps2) / (dtMs / 1000)
        : 0;

    this.lastLinearMagMps2 = linearMagMps2;
    this.lastJerkMps3 = jerkMps3;
    this.prevLinearMagMps2 = linearMagMps2;
    this.prevTimestampMs = timestampMs;

    // 2. Evaluate Tactile 3-Tap detector (highest priority intentional trigger)
    if (this.config.enableTactile3Tap) {
      const tapEvent = this.evaluateTactile3Tap(
        timestampMs,
        linearMagMps2,
        profile
      );
      if (tapEvent) {
        return tapEvent;
      }
    }

    // 3. Evaluate Kinematic Fall detector
    if (this.config.enableFall) {
      const fallEvent = this.evaluateFall(
        timestampMs,
        totalG,
        { x, y, z },
        profile
      );
      if (fallEvent) {
        return fallEvent;
      }
    }

    // 4. Evaluate Sustained Struggle detector
    if (this.config.enableStruggle) {
      const struggleEvent = this.evaluateStruggle(
        timestampMs,
        ax,
        ay,
        az,
        profile
      );
      if (struggleEvent) {
        return struggleEvent;
      }
    }

    return null;
  }

  private canFire(type: KinematicTriggerType, nowMs: number): boolean {
    const cooldownMs = SENSITIVITY_PROFILES[this.config.sensitivity].cooldownMs;
    return nowMs - this.lastTriggerMs[type] >= cooldownMs;
  }

  private evaluateTactile3Tap(
    timestampMs: number,
    linearMagMps2: number,
    profile: SensitivityProfile
  ): KinematicTriggerEvent | null {
    // Check if an existing 3-tap passed its 650 ms anti-walking quiet window.
    if (this.pendingTap && timestampMs >= this.pendingTap.confirmAtMs) {
      return this.flushPending(timestampMs);
    }

    const isPeak =
      linearMagMps2 >= profile.tapThresholdMps2 &&
      timestampMs - this.lastTapPeakMs >= TAP_REFRACTORY_MS;

    if (!isPeak) {
      return null;
    }

    this.lastTapPeakMs = timestampMs;
    this.lastTapPeakMps2 = Math.max(this.lastTapPeakMps2, linearMagMps2);

    // If a 4th periodic peak arrives inside the 650 ms anti-walking window,
    // classify as periodic walking/jogging and discard the pending trigger.
    if (this.pendingTap) {
      const sinceThird = timestampMs - this.pendingTap.t3Ms;
      if (sinceThird >= TAP_MIN_INTERVAL_MS && sinceThird <= TAP_ANTI_WALK_WINDOW_MS) {
        this.pendingTap = null;
        this.tapPeakTimestamps = [timestampMs];
        this.lastTapPeakMps2 = linearMagMps2;
        return null;
      }
    }

    // Keep only recent peaks within 2 * max interval.
    this.tapPeakTimestamps = this.tapPeakTimestamps
      .filter((t) => timestampMs - t <= TAP_MAX_INTERVAL_MS * 2)
      .concat(timestampMs);

    if (this.tapPeakTimestamps.length > 3) {
      this.tapPeakTimestamps = this.tapPeakTimestamps.slice(-3);
    }

    if (this.tapPeakTimestamps.length === 3) {
      const [t1, t2, t3] = this.tapPeakTimestamps;
      const dt1 = t2 - t1;
      const dt2 = t3 - t2;

      const validIntervals =
        dt1 >= TAP_MIN_INTERVAL_MS &&
        dt1 <= TAP_MAX_INTERVAL_MS &&
        dt2 >= TAP_MIN_INTERVAL_MS &&
        dt2 <= TAP_MAX_INTERVAL_MS &&
        Math.abs(dt1 - dt2) <= TAP_MAX_DELTA_MS;

      if (validIntervals) {
        this.pendingTap = {
          t3Ms: t3,
          confirmAtMs: t3 + TAP_ANTI_WALK_WINDOW_MS,
          dt1Ms: dt1,
          dt2Ms: dt2,
          peakMps2: this.lastTapPeakMps2,
        };
      }
    }

    return null;
  }

  private evaluateFall(
    timestampMs: number,
    totalG: number,
    rawSample: Vec3,
    profile: SensitivityProfile
  ): KinematicTriggerEvent | null {
    // Update baseline orientation when device is in normal 1g posture.
    if (
      this.freeFallStartMs === null &&
      this.freeFallConfirmedAtMs === null &&
      this.impactDetectedAtMs === null &&
      totalG >= 0.75 &&
      totalG <= 1.35 &&
      this.gravity
    ) {
      this.preFallGravity = { ...this.gravity };
    }

    // Stage 1: Free-fall (< 0.35g for >= 80 ms)
    if (totalG < FALL_FREEFALL_THRESHOLD_G) {
      if (this.freeFallStartMs === null) {
        this.freeFallStartMs = timestampMs;
      } else if (timestampMs - this.freeFallStartMs >= FALL_FREEFALL_MIN_MS) {
        this.freeFallConfirmedAtMs = timestampMs;
      }
      return null;
    } else {
      this.freeFallStartMs = null;
    }

    // Stage 2: High-G impact within 1200 ms of free-fall
    if (
      this.freeFallConfirmedAtMs !== null &&
      this.impactDetectedAtMs === null
    ) {
      if (timestampMs - this.freeFallConfirmedAtMs > FALL_IMPACT_WINDOW_MS) {
        this.freeFallConfirmedAtMs = null;
      } else if (totalG >= profile.fallImpactG) {
        this.impactDetectedAtMs = timestampMs;
        this.impactPeakG = totalG;
      }
    }

    // Stage 3: Angular orientation change > 45 deg after impact
    if (this.impactDetectedAtMs !== null && this.preFallGravity) {
      if (timestampMs - this.impactDetectedAtMs > FALL_ANGLE_WINDOW_MS) {
        this.freeFallConfirmedAtMs = null;
        this.impactDetectedAtMs = null;
        this.impactPeakG = 0;
        return null;
      }

      // Check settled posture (near 1g) or low-pass gravity angle shift.
      const candidateVector =
        totalG >= 0.6 && totalG <= 1.5 ? rawSample : this.gravity ?? rawSample;
      const angleDeg = angleBetweenDeg(this.preFallGravity, candidateVector);

      if (angleDeg > FALL_MIN_ANGLE_DEG) {
        const peakG = this.impactPeakG;
        this.freeFallConfirmedAtMs = null;
        this.impactDetectedAtMs = null;
        this.impactPeakG = 0;

        if (!this.canFire('KINEMATIC_FALL', timestampMs)) {
          return null;
        }

        this.lastTriggerMs.KINEMATIC_FALL = timestampMs;
        return {
          type: 'KINEMATIC_FALL',
          timestampMs,
          confidence: 0.9,
          metrics: {
            impactPeakG: Number(peakG.toFixed(2)),
            angleChangeDeg: Number(angleDeg.toFixed(1)),
          },
        };
      }
    }

    return null;
  }

  private evaluateStruggle(
    timestampMs: number,
    ax: number,
    ay: number,
    az: number,
    profile: SensitivityProfile
  ): KinematicTriggerEvent | null {
    this.linearWindow.push({ ax, ay, az, timestampMs });

    const cutoff = timestampMs - STRUGGLE_WINDOW_MS;
    while (
      this.linearWindow.length > 0 &&
      this.linearWindow[0].timestampMs < cutoff
    ) {
      this.linearWindow.shift();
    }

    if (this.linearWindow.length < STRUGGLE_MIN_SAMPLES) {
      return null;
    }

    const spanMs =
      timestampMs - this.linearWindow[0].timestampMs;
    if (spanMs < STRUGGLE_WINDOW_MS - 40) {
      return null;
    }

    let sumX2 = 0;
    let sumY2 = 0;
    let sumZ2 = 0;
    for (const s of this.linearWindow) {
      sumX2 += s.ax * s.ax;
      sumY2 += s.ay * s.ay;
      sumZ2 += s.az * s.az;
    }

    const count = this.linearWindow.length;
    const rmsX = Math.sqrt(sumX2 / count);
    const rmsY = Math.sqrt(sumY2 / count);
    const rmsZ = Math.sqrt(sumZ2 / count);

    const activeAxes = [rmsX, rmsY, rmsZ].filter(
      (rms) => rms >= profile.struggleRmsMps2
    ).length;

    if (activeAxes >= 2) {
      this.linearWindow = [];
      if (!this.canFire('KINEMATIC_STRUGGLE', timestampMs)) {
        return null;
      }
      this.lastTriggerMs.KINEMATIC_STRUGGLE = timestampMs;
      return {
        type: 'KINEMATIC_STRUGGLE',
        timestampMs,
        confidence: 0.88,
        metrics: {
          activeAxes,
          rmsX: Number(rmsX.toFixed(2)),
          rmsY: Number(rmsY.toFixed(2)),
          rmsZ: Number(rmsZ.toFixed(2)),
        },
      };
    }

    return null;
  }
}
