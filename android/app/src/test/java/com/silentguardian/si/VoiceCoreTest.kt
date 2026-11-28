package com.silentguardian.si

import org.junit.Assert.*
import org.junit.Test

class VoiceCoreTest {
    @Test fun activationRequiresAnExactSupportedWord() {
        listOf("auxilio", "ayuda", "detente").forEach { assertTrue(VoiceCore.isKeyword(it)) }
        listOf("[unk]", "", "ayudante", "detener", "hola").forEach { assertFalse(VoiceCore.isKeyword(it)) }
    }
    @Test fun normalizedSimilarityIgnoresVolume() {
        assertEquals(1f, VoiceCore.similarity(floatArrayOf(1f, 2f), floatArrayOf(3f, 6f)), 1e-6f)
        assertEquals(0f, VoiceCore.similarity(floatArrayOf(1f, 0f), floatArrayOf(0f, 1f)), 1e-6f)
    }
    @Test fun centroidNormalizesEachEnrollmentSample() {
        val centroid = VoiceCore.centroid(listOf(floatArrayOf(100f, 0f), floatArrayOf(0f, 1f)))
        assertEquals(centroid[0], centroid[1], 1e-6f)
    }
    @Test fun ambiguousOrInvalidAudioCannotActivate() {
        assertEquals("doubtful", VoiceCore.classify(0.99f, false))
        assertEquals("doubtful", VoiceCore.classify(null, true))
        assertEquals("doubtful", VoiceCore.classify(Float.NaN, true))
        assertEquals("doubtful", VoiceCore.classify(0.5f, true))
        assertEquals("confirmed", VoiceCore.classify(VoiceCore.ACCEPT, true))
        assertEquals("rejected", VoiceCore.classify(0.1f, true))
    }
    @Test(expected = IllegalArgumentException::class) fun silentAudioIsRejected() {
        VoiceCore.prepare(FloatArray(16000), 0.3f)
    }
    @Test(expected = IllegalArgumentException::class) fun clippedAudioIsRejected() {
        VoiceCore.prepare(FloatArray(16000) { 1f }, 0.3f)
    }
    @Test(expected = IllegalArgumentException::class) fun tooLittleVoiceIsRejected() {
        VoiceCore.prepare(FloatArray(3200) { 0.1f }, 0.3f)
    }
    @Test fun silenceIsTrimmedWithoutRequiringMoreSpeech() {
        val audio = FloatArray(48000) { if (it in 16000 until 24000) 0.1f else 0f }
        assertEquals(11200, VoiceCore.prepare(audio, 0.3f).size)
    }
    @Test(expected = IllegalArgumentException::class) fun incompatibleProfileIsRejected() {
        VoiceCore.similarity(floatArrayOf(1f), floatArrayOf(1f, 0f))
    }
    @Test(expected = IllegalArgumentException::class) fun corruptEmbeddingIsRejected() {
        VoiceCore.normalize(floatArrayOf(Float.NaN))
    }
    @Test fun ringPreservesTheDetectedWordAcrossWraparound() {
        val ring = AudioRing(5)
        ring.append(floatArrayOf(0f, 1f, 2f, 3f))
        ring.append(floatArrayOf(4f, 5f, 6f))
        assertArrayEquals(floatArrayOf(3f, 4f, 5f), ring.range(3, 6), 0f)
    }
    @Test(expected = IllegalArgumentException::class) fun expiredAudioIsNotReplacedWithUnrelatedAudio() {
        val ring = AudioRing(3)
        ring.append(FloatArray(8))
        ring.range(1, 3)
    }
}
