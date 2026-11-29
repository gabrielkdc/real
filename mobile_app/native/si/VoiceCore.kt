package com.silentguardian.si

import kotlin.math.sqrt

object VoiceCore {
    val KEYWORDS = listOf("auxilio", "ayuda", "detente")
    fun isKeyword(word: String) = word in KEYWORDS
    const val MODEL = "campplus-en-voxceleb-16k-v1"
    const val EMBEDDING_SIZE = 512
    // Calibrated for CAM++ VoxCeleb embeddings on short Spanish keyword utterances (0.4-3.5s).
    const val ACCEPT = 0.48f
    const val REJECT = 0.30f
    private const val VOICED_RMS_THRESHOLD = 0.005

    fun normalize(v: FloatArray): FloatArray {
        require(v.isNotEmpty() && v.all { it.isFinite() }) { "Vector de voz inválido" }
        val norm = sqrt(v.sumOf { it.toDouble() * it }).toFloat()
        require(norm > 1e-8f) { "Vector de voz vacío" }
        return FloatArray(v.size) { v[it] / norm }
    }

    fun similarity(a: FloatArray, b: FloatArray): Float {
        require(a.size == b.size) { "Perfil incompatible" }
        val x = normalize(a); val y = normalize(b)
        return x.indices.sumOf { x[it].toDouble() * y[it] }.toFloat().coerceIn(-1f, 1f)
    }

    fun bestSimilarity(templates: List<FloatArray>, probe: FloatArray): Float {
        require(templates.isNotEmpty()) { "Perfil vacío" }
        val normalizedProbe = normalize(probe)
        return templates.maxOf { similarity(it, normalizedProbe) }
    }

    fun centroid(vectors: List<FloatArray>): FloatArray {
        require(vectors.isNotEmpty())
        val normalized = vectors.map(::normalize)
        require(normalized.all { it.size == normalized.first().size })
        return normalize(FloatArray(normalized.first().size) { i -> normalized.map { it[i] }.average().toFloat() })
    }

    fun buildTemplates(vectors: List<FloatArray>): List<FloatArray> {
        require(vectors.isNotEmpty())
        val global = centroid(vectors)
        if (vectors.size < 9) return listOf(global)
        return listOf(
            global,
            centroid(vectors.subList(0, 3)), // Frases naturales
            centroid(vectors.subList(3, 6)), // Palabra clave normal
            centroid(vectors.subList(6, 9)), // Palabra clave con voz suave
        )
    }

    fun classify(score: Float?, quality: Boolean): String = when {
        !quality || score == null || !score.isFinite() -> "doubtful"
        score >= ACCEPT -> "confirmed"
        score < REJECT -> "rejected"
        else -> "doubtful"
    }

    fun prepare(samples: FloatArray, minVoiceSeconds: Float): FloatArray {
        require(samples.isNotEmpty()) { "No se recibió audio" }
        require(samples.all { it.isFinite() && it in -1f..1f }) { "Audio inválido" }
        require(samples.count { kotlin.math.abs(it) >= 0.99f }.toFloat() / samples.size < 0.02f) {
            "Audio saturado; aleja un poco el teléfono y repite"
        }
        val frame = 320
        val voiced = (0 until samples.size / frame).filter { n ->
            sqrt((n * frame until (n + 1) * frame).sumOf { samples[it].toDouble() * samples[it] } / frame) >= VOICED_RMS_THRESHOLD
        }
        require(voiced.size * 0.02f >= minVoiceSeconds) { "Voz insuficiente o demasiado baja" }
        val from = (voiced.first() * frame - 1600).coerceAtLeast(0)
        val to = ((voiced.last() + 1) * frame + 1600).coerceAtMost(samples.size)
        return samples.copyOfRange(from, to)
    }

    fun extractContextWindow(
        ring: AudioRing,
        wordStart: Long,
        wordEnd: Long,
        utteranceStart: Long = wordStart,
        utteranceEnd: Long = wordEnd,
        padSamples: Long = 4800L,
        maxWindowSamples: Long = 64000L,
    ): FloatArray {
        if (ring.available <= 0L) return FloatArray(0)
        var rawStart = minOf(wordStart, utteranceStart) - padSamples
        var rawEnd = maxOf(wordEnd, utteranceEnd) + padSamples
        if (rawEnd - rawStart > maxWindowSamples) {
            val center = (wordStart + wordEnd) / 2L
            rawStart = center - maxWindowSamples / 2L
            rawEnd = rawStart + maxWindowSamples
        }
        val clampedStart = rawStart.coerceIn(ring.oldest, ring.total)
        val clampedEnd = rawEnd.coerceIn(ring.oldest, ring.total)
        if (clampedEnd > clampedStart) {
            return ring.range(clampedStart, clampedEnd)
        }
        // Fallback if Vosk timestamps drifted behind ring.oldest: use most recent 2.5s in buffer.
        val fallbackStart = (ring.total - minOf(40000L, ring.available)).coerceAtLeast(ring.oldest)
        return if (ring.total > fallbackStart) ring.range(fallbackStart, ring.total) else FloatArray(0)
    }
}

class AudioRing(private val capacity: Int = 160000) {
    private val data = FloatArray(capacity)
    var total: Long = 0; private set
    val oldest: Long get() = (total - capacity).coerceAtLeast(0)
    val available: Long get() = total - oldest

    fun append(samples: FloatArray) {
        samples.forEach { data[(total++ % capacity).toInt()] = it }
    }

    fun range(start: Long, end: Long): FloatArray {
        require(start >= oldest && end <= total && end > start) {
            "Fragmento de voz fuera del búfer"
        }
        return FloatArray((end - start).toInt()) { data[((start + it) % capacity).toInt()] }
    }
}
