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
    @Test fun buildTemplatesProducesStyleSubCentroidsForNineSamples() {
        val phrases = List(3) { floatArrayOf(1f, 0f, 0f) }
        val normal = List(3) { floatArrayOf(0f, 1f, 0f) }
        val soft = List(3) { floatArrayOf(0f, 0f, 1f) }
        val templates = VoiceCore.buildTemplates(phrases + normal + soft)
        assertEquals(4, templates.size)
        assertEquals(1f, VoiceCore.bestSimilarity(templates, floatArrayOf(0f, 1f, 0f)), 1e-6f)
        assertEquals(1f, VoiceCore.bestSimilarity(templates, floatArrayOf(0f, 0f, 1f)), 1e-6f)
    }
    @Test fun ambiguousOrInvalidAudioCannotActivate() {
        assertEquals("doubtful", VoiceCore.classify(0.99f, false))
        assertEquals("doubtful", VoiceCore.classify(null, true))
        assertEquals("doubtful", VoiceCore.classify(Float.NaN, true))
        assertEquals("doubtful", VoiceCore.classify(0.39f, true))
        assertEquals("confirmed", VoiceCore.classify(VoiceCore.ACCEPT, true))
        assertEquals("confirmed", VoiceCore.classify(0.55f, true))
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
    @Test fun shortSingleWordAbove160msIsAcceptedForVerification() {
        val word = FloatArray(4000) { 0.05f } // 250ms
        val prepared = VoiceCore.prepare(word, 0.16f)
        assertTrue(prepared.size >= 3200)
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
    @Test fun contextWindowPadsShortKeywordAndIncludesUtteranceContext() {
        val ring = AudioRing(160000)
        ring.append(FloatArray(60000) { it.toFloat() })
        val fragment = VoiceCore.extractContextWindow(
            ring = ring,
            wordStart = 30000,
            wordEnd = 36400,
            utteranceStart = 20000,
            utteranceEnd = 36400,
            padSamples = 4800,
        )
        assertEquals(26000, fragment.size)
        assertEquals(15200f, fragment.first(), 0f)
        assertEquals(41199f, fragment.last(), 0f)
    }
    @Test fun contextWindowFallsBackWhenTimestampsExpired() {
        val ring = AudioRing(1000)
        ring.append(FloatArray(5000) { 0.1f })
        val fragment = VoiceCore.extractContextWindow(ring, wordStart = 100, wordEnd = 400)
        assertEquals(1000, fragment.size)
    }
    @Test(expected = IllegalArgumentException::class) fun expiredAudioIsNotReplacedWithUnrelatedAudio() {
        val ring = AudioRing(3)
        ring.append(FloatArray(8))
        ring.range(1, 3)
    }
}
