package com.silentguardian.si

import kotlin.math.acos
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.sqrt

data class KinematicSensitivityProfile(
    val tapThresholdMps2: Float,
    val fallImpactG: Float,
    val struggleRmsMps2: Float,
    val cooldownMs: Long,
)

data class KinematicConfig(
    val sensitivity: String = "Media",
    val enableTactile3Tap: Boolean = true,
    val enableFall: Boolean = false,
    val enableStruggle: Boolean = false,
)

data class KinematicEvent(
    val type: String, // TACTILE_3_TAP | KINEMATIC_FALL | KINEMATIC_STRUGGLE
    val timestampMs: Long,
    val confidence: Float,
    val tactileIntervalsMs: List<Long>? = null,
    val accelRms: Double? = null,
    val peakMps2: Double? = null,
)

/**
 * Pure Kotlin on-device kinematic DSP engine for Android Sensor.TYPE_ACCELEROMETER (in m/s^2).
 * Detects 3 rhythmic pocket taps (with anti-walking filter), free-fall + impact, and struggle.
 */
class KinematicCore(private var config: KinematicConfig = KinematicConfig()) {
    companion object {
        const val GRAVITY_MPS2 = 9.80665f
        private const val GRAVITY_ALPHA = 0.85f

        private const val TAP_MIN_INTERVAL_MS = 220L
        private const val TAP_MAX_INTERVAL_MS = 750L
        private const val TAP_MAX_DELTA_MS = 200L
        private const val TAP_REFRACTORY_MS = 160L
        private const val TAP_ANTI_WALK_WINDOW_MS = 650L

        private const val FALL_FREEFALL_THRESHOLD_G = 0.35f
        private const val FALL_FREEFALL_MIN_MS = 80L
        private const val FALL_IMPACT_WINDOW_MS = 1200L
        private const val FALL_ANGLE_WINDOW_MS = 1500L
        private const val FALL_MIN_ANGLE_DEG = 45.0

        private const val STRUGGLE_WINDOW_MS = 1500L
        private const val STRUGGLE_MIN_SAMPLES = 10

        fun profileFor(sensitivity: String): KinematicSensitivityProfile = when (sensitivity) {
            "Baja" -> KinematicSensitivityProfile(
                tapThresholdMps2 = 6.5f,
                fallImpactG = 3.2f,
                struggleRmsMps2 = 10.5f,
                cooldownMs = 30_000L,
            )
            "Alta" -> KinematicSensitivityProfile(
                tapThresholdMps2 = 3.5f,
                fallImpactG = 2.4f,
                struggleRmsMps2 = 6.5f,
                cooldownMs = 10_000L,
            )
            else -> KinematicSensitivityProfile(
                tapThresholdMps2 = 4.2f,
                fallImpactG = 2.8f,
                struggleRmsMps2 = 8.5f,
                cooldownMs = 20_000L,
            )
        }
    }

    private data class Vec3(val x: Float, val y: Float, val z: Float)
    private data class LinearSample(val ax: Float, val ay: Float, val az: Float, val ts: Long)
    private data class PendingThreeTap(
        val t3Ms: Long,
        val confirmAtMs: Long,
        val dt1Ms: Long,
        val dt2Ms: Long,
        val peakMps2: Float,
    )

    private var gravity: Vec3? = null
    private var preFallGravity: Vec3? = null

    private val tapPeaks = mutableListOf<Long>()
    private var lastTapPeakMs = Long.MIN_VALUE / 4
    private var lastTapPeakMps2 = 0f
    private var pendingTap: PendingThreeTap? = null

    private var freeFallStartMs: Long? = null
    private var freeFallConfirmedAtMs: Long? = null
    private var impactDetectedAtMs: Long? = null
    private var impactPeakG = 0f

    private val linearWindow = ArrayDeque<LinearSample>()
    private val lastTriggerMs = mutableMapOf(
        "TACTILE_3_TAP" to Long.MIN_VALUE / 4,
        "KINEMATIC_FALL" to Long.MIN_VALUE / 4,
        "KINEMATIC_STRUGGLE" to Long.MIN_VALUE / 4,
    )

    @Synchronized fun updateConfig(next: KinematicConfig) {
        config = next
    }

    @Synchronized fun reset() {
        gravity = null
        preFallGravity = null
        tapPeaks.clear()
        lastTapPeakMs = Long.MIN_VALUE / 4
        lastTapPeakMps2 = 0f
        pendingTap = null
        freeFallStartMs = null
        freeFallConfirmedAtMs = null
        impactDetectedAtMs = null
        impactPeakG = 0f
        linearWindow.clear()
    }

    /** Process a sample in Android accelerometer units (m/s^2). */
    @Synchronized fun processSampleMps2(x: Float, y: Float, z: Float, timestampMs: Long): KinematicEvent? {
        val profile = profileFor(config.sensitivity)
        val prevG = gravity
        if (prevG == null) {
            gravity = Vec3(x, y, z)
            preFallGravity = Vec3(x, y, z)
            return null
        }

        val gx = GRAVITY_ALPHA * prevG.x + (1f - GRAVITY_ALPHA) * x
        val gy = GRAVITY_ALPHA * prevG.y + (1f - GRAVITY_ALPHA) * y
        val gz = GRAVITY_ALPHA * prevG.z + (1f - GRAVITY_ALPHA) * z
        val currentGravity = Vec3(gx, gy, gz)
        gravity = currentGravity

        val ax = x - gx
        val ay = y - gy
        val az = z - gz
        val linearMag = mag(ax, ay, az)
        val totalG = mag(x, y, z) / GRAVITY_MPS2

        if (config.enableTactile3Tap) {
            evaluateTactile3Tap(timestampMs, linearMag, profile)?.let { return it }
        }
        if (config.enableFall) {
            evaluateFall(timestampMs, totalG, Vec3(x, y, z), currentGravity, profile)?.let { return it }
        }
        if (config.enableStruggle) {
            evaluateStruggle(timestampMs, ax, ay, az, profile)?.let { return it }
        }
        return null
    }

    @Synchronized fun flushPending(nowMs: Long): KinematicEvent? {
        val pending = pendingTap ?: return null
        if (!config.enableTactile3Tap || nowMs < pending.confirmAtMs) return null
        pendingTap = null
        tapPeaks.clear()
        lastTapPeakMps2 = 0f

        val profile = profileFor(config.sensitivity)
        if (!canFire("TACTILE_3_TAP", nowMs, profile.cooldownMs)) return null
        lastTriggerMs["TACTILE_3_TAP"] = nowMs
        return KinematicEvent(
            type = "TACTILE_3_TAP",
            timestampMs = nowMs,
            confidence = 0.95f,
            tactileIntervalsMs = listOf(pending.dt1Ms, pending.dt2Ms),
            peakMps2 = pending.peakMps2.toDouble(),
        )
    }

    private fun canFire(type: String, nowMs: Long, cooldownMs: Long): Boolean {
        val last = lastTriggerMs[type] ?: (Long.MIN_VALUE / 4)
        return nowMs - last >= cooldownMs
    }

    private fun evaluateTactile3Tap(
        timestampMs: Long,
        linearMagMps2: Float,
        profile: KinematicSensitivityProfile,
    ): KinematicEvent? {
        pendingTap?.let { pending ->
            if (timestampMs >= pending.confirmAtMs) {
                return flushPending(timestampMs)
            }
        }

        val isPeak = linearMagMps2 >= profile.tapThresholdMps2 &&
            timestampMs - lastTapPeakMs >= TAP_REFRACTORY_MS
        if (!isPeak) return null

        lastTapPeakMs = timestampMs

        pendingTap?.let { pending ->
            val sinceThird = timestampMs - pending.t3Ms
            if (sinceThird in TAP_MIN_INTERVAL_MS..TAP_ANTI_WALK_WINDOW_MS) {
                // 4th periodic peak inside anti-walking window -> cancel pending trigger.
                pendingTap = null
                tapPeaks.clear()
                tapPeaks.add(timestampMs)
                lastTapPeakMps2 = linearMagMps2
                return null
            }
        }

        tapPeaks.removeAll { timestampMs - it > TAP_MAX_INTERVAL_MS * 2L }
        if (tapPeaks.isEmpty()) {
            lastTapPeakMps2 = linearMagMps2
        } else {
            lastTapPeakMps2 = max(lastTapPeakMps2, linearMagMps2)
        }
        tapPeaks.add(timestampMs)
        while (tapPeaks.size > 3) tapPeaks.removeAt(0)

        if (tapPeaks.size == 3) {
            val dt1 = tapPeaks[1] - tapPeaks[0]
            val dt2 = tapPeaks[2] - tapPeaks[1]
            val valid = dt1 in TAP_MIN_INTERVAL_MS..TAP_MAX_INTERVAL_MS &&
                dt2 in TAP_MIN_INTERVAL_MS..TAP_MAX_INTERVAL_MS &&
                abs(dt1 - dt2) <= TAP_MAX_DELTA_MS
            if (valid) {
                pendingTap = PendingThreeTap(
                    t3Ms = tapPeaks[2],
                    confirmAtMs = tapPeaks[2] + TAP_ANTI_WALK_WINDOW_MS,
                    dt1Ms = dt1,
                    dt2Ms = dt2,
                    peakMps2 = lastTapPeakMps2,
                )
            }
        }
        return null
    }

    private fun evaluateFall(
        timestampMs: Long,
        totalG: Float,
        raw: Vec3,
        currentGravity: Vec3,
        profile: KinematicSensitivityProfile,
    ): KinematicEvent? {
        if (freeFallStartMs == null && freeFallConfirmedAtMs == null && impactDetectedAtMs == null &&
            totalG in 0.75f..1.35f
        ) {
            preFallGravity = currentGravity
        }

        if (totalG < FALL_FREEFALL_THRESHOLD_G) {
            val start = freeFallStartMs
            if (start == null) {
                freeFallStartMs = timestampMs
            } else if (timestampMs - start >= FALL_FREEFALL_MIN_MS) {
                freeFallConfirmedAtMs = timestampMs
            }
            return null
        } else {
            freeFallStartMs = null
        }

        val ffAt = freeFallConfirmedAtMs
        if (ffAt != null && impactDetectedAtMs == null) {
            if (timestampMs - ffAt > FALL_IMPACT_WINDOW_MS) {
                freeFallConfirmedAtMs = null
            } else if (totalG >= profile.fallImpactG) {
                impactDetectedAtMs = timestampMs
                impactPeakG = totalG
            }
        }

        val impAt = impactDetectedAtMs
        val baseline = preFallGravity
        if (impAt != null && baseline != null) {
            if (timestampMs - impAt > FALL_ANGLE_WINDOW_MS) {
                freeFallConfirmedAtMs = null
                impactDetectedAtMs = null
                impactPeakG = 0f
                return null
            }
            val candidate = if (totalG in 0.6f..1.5f) raw else currentGravity
            val angle = angleBetweenDeg(baseline, candidate)
            if (angle > FALL_MIN_ANGLE_DEG) {
                val peak = impactPeakG
                freeFallConfirmedAtMs = null
                impactDetectedAtMs = null
                impactPeakG = 0f
                if (!canFire("KINEMATIC_FALL", timestampMs, profile.cooldownMs)) return null
                lastTriggerMs["KINEMATIC_FALL"] = timestampMs
                return KinematicEvent(
                    type = "KINEMATIC_FALL",
                    timestampMs = timestampMs,
                    confidence = 0.90f,
                    peakMps2 = (peak * GRAVITY_MPS2).toDouble(),
                )
            }
        }
        return null
    }

    private fun evaluateStruggle(
        timestampMs: Long,
        ax: Float,
        ay: Float,
        az: Float,
        profile: KinematicSensitivityProfile,
    ): KinematicEvent? {
        linearWindow.addLast(LinearSample(ax, ay, az, timestampMs))
        val cutoff = timestampMs - STRUGGLE_WINDOW_MS
        while (linearWindow.isNotEmpty() && linearWindow.first().ts < cutoff) {
            linearWindow.removeFirst()
        }
        if (linearWindow.size < STRUGGLE_MIN_SAMPLES) return null
        if (timestampMs - linearWindow.first().ts < STRUGGLE_WINDOW_MS - 40L) return null

        var sx = 0.0; var sy = 0.0; var sz = 0.0
        for (s in linearWindow) {
            sx += s.ax * s.ax; sy += s.ay * s.ay; sz += s.az * s.az
        }
        val n = linearWindow.size.toDouble()
        val rmsX = sqrt(sx / n).toFloat()
        val rmsY = sqrt(sy / n).toFloat()
        val rmsZ = sqrt(sz / n).toFloat()
        val activeAxes = listOf(rmsX, rmsY, rmsZ).count { it >= profile.struggleRmsMps2 }
        if (activeAxes >= 2) {
            linearWindow.clear()
            if (!canFire("KINEMATIC_STRUGGLE", timestampMs, profile.cooldownMs)) return null
            lastTriggerMs["KINEMATIC_STRUGGLE"] = timestampMs
            return KinematicEvent(
                type = "KINEMATIC_STRUGGLE",
                timestampMs = timestampMs,
                confidence = 0.88f,
                accelRms = maxOf(rmsX, rmsY, rmsZ).toDouble(),
            )
        }
        return null
    }

    private fun mag(x: Float, y: Float, z: Float): Float =
        sqrt((x * x + y * y + z * z).toDouble()).toFloat()

    private fun angleBetweenDeg(a: Vec3, b: Vec3): Double {
        val ma = mag(a.x, a.y, a.z)
        val mb = mag(b.x, b.y, b.z)
        if (ma < 1e-6f || mb < 1e-6f) return 0.0
        val dot = ((a.x * b.x + a.y * b.y + a.z * b.z) / (ma * mb)).toDouble().coerceIn(-1.0, 1.0)
        return Math.toDegrees(acos(dot))
    }
}
