package com.silentguardian.si

import android.content.Context
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractor
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractorConfig
import org.vosk.Model
import java.io.File

class SiEngine(private val context: Context) : AutoCloseable {
    private var extractor: SpeakerEmbeddingExtractor? = null
    private var wordModel: Model? = null
    fun embedding(audio: FloatArray): FloatArray {
        val engine = extractor ?: SpeakerEmbeddingExtractor(context.assets,
            SpeakerEmbeddingExtractorConfig(model = "si/campplus.onnx", numThreads = 2)).also { extractor = it }
        val stream = engine.createStream()
        try {
            stream.acceptWaveform(audio, 16000)
            stream.inputFinished()
            require(engine.isReady(stream)) { "Fragmento demasiado corto para verificar la voz" }
            val vector = engine.compute(stream)
            require(vector.size == VoiceCore.EMBEDDING_SIZE) { "Modelo SI incompatible con esta versión" }
            return VoiceCore.normalize(vector)
        } finally { stream.release() }
    }
    fun vosk(): Model {
        wordModel?.let { return it }
        val target = File(context.noBackupFilesDir, "vosk-es-0.42")
        val marker = File(target, ".complete")
        if (!marker.exists()) {
            copyAsset("si/vosk", target)
            marker.writeText("0.42")
        }
        return Model(target.absolutePath).also { wordModel = it }
    }
    private fun copyAsset(source: String, destination: File) {
        val children = context.assets.list(source) ?: emptyArray()
        if (children.isEmpty()) {
            destination.parentFile?.mkdirs()
            context.assets.open(source).use { input -> destination.outputStream().use { input.copyTo(it) } }
        } else {
            destination.mkdirs()
            children.forEach { copyAsset("$source/$it", File(destination, it)) }
        }
    }
    override fun close() { extractor?.release(); wordModel?.close(); extractor = null; wordModel = null }
}
