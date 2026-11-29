package com.silentguardian.si

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

class KinematicCoreTest {
    private val g = KinematicCore.GRAVITY_MPS2

    @Test fun walkingProducesZeroFalsePositivesOver10Seconds() {
        val engine = KinematicCore(
            KinematicConfig(sensitivity = "Media", enableTactile3Tap = true, enableFall = true, enableStruggle = true)
        )
        val events = mutableListOf<KinematicEvent>()
        var t = 0L
        while (t <= 10_000L) {
            val phase = (2.0 * PI * t) / 500.0
            val stepImpulse = if (sin(phase) > 0.92) 0.72f else (0.12 * sin(phase)).toFloat()
            val x = (0.08 * sin(phase * 0.5)).toFloat() * g
            val y = (0.10 * cos(phase)).toFloat() * g
            val z = (1.0f + stepImpulse) * g
            engine.processSampleMps2(x, y, z, t)?.let(events::add)
            t += 20L
        }
        engine.flushPending(10_800L)?.let(events::add)
        assertTrue(events.isEmpty())
    }

    @Test fun threeRhythmicPocketTapsTriggerAfterQuietWindow() {
        val engine = KinematicCore(
            KinematicConfig(sensitivity = "Media", enableTactile3Tap = true, enableFall = true, enableStruggle = true)
        )
        val tapTimes = setOf(1000L, 1400L, 1800L)
        val events = mutableListOf<KinematicEvent>()
        var t = 0L
        while (t <= 3000L) {
            val z = if (t in tapTimes) 1.85f * g else 1.0f * g
            engine.processSampleMps2(0f, 0f, z, t)?.let(events::add)
            t += 20L
        }
        engine.flushPending(3800L)?.let(events::add)
        assertEquals(1, events.size)
        assertEquals("TACTILE_3_TAP", events[0].type)
        assertEquals(listOf(400L, 400L), events[0].tactileIntervalsMs)
    }

    @Test fun fourthPeriodicTapCancelsThreeTapTrigger() {
        val engine = KinematicCore(KinematicConfig(sensitivity = "Media", enableTactile3Tap = true))
        val tapTimes = setOf(1000L, 1400L, 1800L, 2200L)
        val events = mutableListOf<KinematicEvent>()
        var t = 0L
        while (t <= 3200L) {
            val z = if (t in tapTimes) 1.85f * g else 1.0f * g
            engine.processSampleMps2(0f, 0f, z, t)?.let(events::add)
            t += 20L
        }
        engine.flushPending(4000L)?.let(events::add)
        assertTrue(events.isEmpty())
    }

    @Test fun freeFallImpactAndRotationTriggersFall() {
        val engine = KinematicCore(
            KinematicConfig(sensitivity = "Media", enableTactile3Tap = false, enableFall = true, enableStruggle = false)
        )
        val events = mutableListOf<KinematicEvent>()
        for (t in 0L..500L step 20L) engine.processSampleMps2(0f, 0f, 1.0f * g, t)?.let(events::add)
        for (t in 520L..640L step 20L) engine.processSampleMps2(0.05f * g, 0.05f * g, 0.1f * g, t)?.let(events::add)
        engine.processSampleMps2(3.1f * g, 1.4f * g, 0.2f * g, 660L)?.let(events::add)
        for (t in 680L..1000L step 20L) engine.processSampleMps2(1.0f * g, 0f, 0.05f * g, t)?.let(events::add)
        assertEquals(1, events.size)
        assertEquals("KINEMATIC_FALL", events[0].type)
    }

    @Test fun sustainedMultiAxisShakingTriggersStruggle() {
        val engine = KinematicCore(
            KinematicConfig(sensitivity = "Media", enableTactile3Tap = false, enableFall = false, enableStruggle = true)
        )
        val events = mutableListOf<KinematicEvent>()
        for (t in 0L..400L step 20L) engine.processSampleMps2(0f, 0f, 1.0f * g, t)?.let(events::add)
        for (t in 420L..2400L step 20L) {
            val sign = if (((t / 20L) % 2L) == 0L) 1f else -1f
            engine.processSampleMps2(sign * 1.5f * g, -sign * 1.4f * g, (1.0f + sign * 0.4f) * g, t)?.let(events::add)
        }
        assertEquals(1, events.size)
        assertEquals("KINEMATIC_STRUGGLE", events[0].type)
    }

    @Test fun wavEncoderProducesValidRiffHeaderAndSize() {
        val samples = ShortArray(40000) { (it % 1000).toShort() } // 2.5s @ 16kHz
        val wav = WavEncoder.encodePcm16Mono(samples, 16000)
        assertEquals(44 + 80000, wav.size)
        assertEquals("RIFF", String(wav, 0, 4, Charsets.US_ASCII))
        assertEquals("WAVE", String(wav, 8, 4, Charsets.US_ASCII))
        assertEquals("data", String(wav, 36, 4, Charsets.US_ASCII))
    }
}
