package com.silentguardian.si

import kotlin.math.sqrt

object VoiceCore {
    val KEYWORDS = listOf("auxilio", "ayuda", "detente")
    fun isKeyword(word: String) = word in KEYWORDS
    const val MODEL = "campplus-en-voxceleb-16k-v1"
    const val EMBEDDING_SIZE = 512
    // Experimental, deliberately not presented as calibrated emergency thresholds.
    const val ACCEPT = 0.65f
    const val REJECT = 0.35f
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
    fun centroid(vectors: List<FloatArray>): FloatArray {
        require(vectors.isNotEmpty())
        val normalized = vectors.map(::normalize)
        require(normalized.all { it.size == normalized.first().size })
        return normalize(FloatArray(normalized.first().size) { i -> normalized.map { it[i] }.average().toFloat() })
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
            sqrt((n * frame until (n + 1) * frame).sumOf { samples[it].toDouble() * samples[it] } / frame) >= 0.008
        }
        require(voiced.size * 0.02f >= minVoiceSeconds) { "Voz insuficiente o demasiado baja" }
        val from = (voiced.first() * frame - 1600).coerceAtLeast(0)
        val to = ((voiced.last() + 1) * frame + 1600).coerceAtMost(samples.size)
        return samples.copyOfRange(from, to)
    }
}

class AudioRing(private val capacity: Int = 80000) {
    private val data = FloatArray(capacity)
    var total: Long = 0; private set
    fun append(samples: FloatArray) {
        samples.forEach { data[(total++ % capacity).toInt()] = it }
    }
    fun range(start: Long, end: Long): FloatArray {
        require(start >= (total - capacity).coerceAtLeast(0) && end <= total && end > start) {
            "Fragmento de voz fuera del búfer"
        }
        return FloatArray((end - start).toInt()) { data[((start + it) % capacity).toInt()] }
    }
}
