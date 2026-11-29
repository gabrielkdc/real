package com.silentguardian.si

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import com.facebook.react.bridge.*
import com.facebook.react.common.LifecycleState
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Recognizer
import java.security.MessageDigest
import java.util.concurrent.Executors

class SiModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val worker = Executors.newSingleThreadExecutor()
    private val vectors = mutableListOf<FloatArray>()
    private val hashes = mutableSetOf<String>()
    private val keywordMatches = mutableListOf<Boolean>()
    private var enrolling = false
    @Volatile private var cancelled = false
    private var engine: SiEngine? = null
    init { SiRuntime.react = java.lang.ref.WeakReference(context) }
    override fun getName() = "SiVoice"
    private fun run(promise: Promise, work: () -> Any?) {
        worker.execute {
            try { promise.resolve(work()) }
            catch (e: Exception) { promise.reject("SI_ERROR", e.message ?: "No se pudo completar la operación", e) }
        }
    }
    private fun foreground() = check(context.lifecycleState == LifecycleState.RESUMED) { "Abre la app para iniciar el micrófono" }

    @ReactMethod fun getStatus(promise: Promise) = run(promise) {
        val store = SecureStore(context)
        JSONObject().put("state", SiRuntime.state).put("message", SiRuntime.message)
            .put("protections", ProtectionRepository(store).json())
            .put("voice", SiRuntime.lastVoice ?: JSONObject.NULL)
            .put("keywords", JSONArray(VoiceCore.KEYWORDS))
            .put("hasProfile", store.profile() != null).put("enrolling", enrolling).put("samples", vectors.size)
            .put("activeEmergencyId", SiRuntime.activeEmergencyId ?: JSONObject.NULL)
            .put("chunksUploaded", SiRuntime.chunksUploaded)
            .put("evaluations", JSONArray(store.read("evaluations") ?: "[]")).toString()
    }

    @ReactMethod fun beginEnrollment(consent: Boolean, promise: Promise) = run(promise) {
        check(consent) { "Necesitamos tu consentimiento para registrar la voz" }
        foreground(); SiService.stopAndWait()
        engine?.close(); engine = SiEngine(context)
        vectors.clear(); hashes.clear(); keywordMatches.clear(); enrolling = true; cancelled = false
        SiRuntime.status("enrolling", "Registro de voz en curso")
        true
    }

    @ReactMethod fun captureSample(promise: Promise) = run(promise) {
        foreground(); check(enrolling && !cancelled) { "Inicia primero el registro" }
        check(vectors.size < 9) { "Ya están completas las muestras" }
        val seconds = if (vectors.size < 3) 6 else 3
        val input = AudioInput.open(context)
        val samples = FloatArray(seconds * 16000)
        var position = 0
        try {
            input.startRecording()
            val chunk = ShortArray(1600)
            while (position < samples.size && !cancelled) {
                check(context.lifecycleState == LifecycleState.RESUMED) { "Mantén abierta la app durante el registro" }
                val n = input.read(chunk, 0, minOf(chunk.size, samples.size - position))
                check(n > 0) { "Se interrumpió el micrófono" }
                for (i in 0 until n) samples[position++] = chunk[i] / 32768f
            }
        } finally { try { input.stop() } finally { input.release() } }
        check(!cancelled) { "Registro cancelado" }
        val prepared = VoiceCore.prepare(samples, if (vectors.size < 3) 1f else 0.3f)
        val hash = MessageDigest.getInstance("SHA-256").digest(java.nio.ByteBuffer.allocate(prepared.size * 4).apply {
            prepared.forEach { putFloat(it) }
        }.array()).joinToString("") { "%02x".format(it) }
        check(!hashes.contains(hash)) { "La muestra está duplicada; repite la grabación" }
        val activeEngine = checkNotNull(engine)
        val keywordMatched = if (vectors.size >= 3) {
            Recognizer(activeEngine.vosk(), 16000f, "[\"auxilio\", \"[unk]\"]").use { recognizer ->
                val pcm = ShortArray(prepared.size) { (prepared[it] * 32767).toInt().toShort() }
                recognizer.acceptWaveForm(pcm, pcm.size)
                JSONObject(recognizer.finalResult).optString("text").split(" ").contains("auxilio")
            }
        } else true
        val embedding = activeEngine.embedding(prepared)
        vectors.add(embedding); hashes.add(hash); keywordMatches.add(keywordMatched)
        vectors.size
    }

    @ReactMethod fun finishEnrollment(promise: Promise) = run(promise) {
        check(enrolling && !cancelled && vectors.size == 9) { "Completa las nueve muestras" }
        val centroid = VoiceCore.centroid(vectors)
        val inconsistent = vectors.count { VoiceCore.similarity(centroid, it) < VoiceCore.REJECT }
        check(inconsistent == 0) {
            "La voz no fue consistente en $inconsistent de ${vectors.size} muestras; repite el registro"
        }
        val missingKeyword = keywordMatches.take(9).mapIndexedNotNull { index, matched ->
            if (index >= 3 && !matched) index + 1 else null
        }
        check(missingKeyword.isEmpty()) {
            "No se reconoció «auxilio» en la muestra ${missingKeyword.joinToString(", ")}; repite el registro"
        }
        val templates = VoiceCore.buildTemplates(vectors)
        SecureStore(context).saveProfile(centroid, templates)
        resetEnrollment(); SiRuntime.status("stopped", "Perfil registrado; puedes activar la escucha")
        true
    }

    @ReactMethod fun cancelEnrollment(promise: Promise) {
        cancelled = true
        run(promise) { resetEnrollment(); SiRuntime.status("stopped", "Registro cancelado"); true }
    }

    private fun resetEnrollment() {
        vectors.clear(); hashes.clear(); keywordMatches.clear(); enrolling = false; engine?.close(); engine = null
    }

    @ReactMethod fun startListening(promise: Promise) = run(promise) {
        val store = SecureStore(context)
        val config = ProtectionRepository(store).config()
        val alertConfig = AlertConfigRepository(store).load()
        val voiceReady = config.voice && store.profile() != null
        val motionReady = alertConfig.tactile3Tap || config.home || config.bicycle
        check(voiceReady || motionReady) { "Registra tu voz o activa Código táctil (3 golpes) en Mis protecciones" }
        foreground(); check(!enrolling) { "Termina o cancela el registro" }
        context.startForegroundService(Intent(context, SiService::class.java))
        true
    }

    @ReactMethod fun getProtectionSettings(promise: Promise) = run(promise) {
        val repository = ProtectionRepository(SecureStore(context))
        JSONObject().put("settings", repository.json()).put("simulations", repository.history()).toString()
    }

    @ReactMethod fun setProtectionEnabled(mode: String, enabled: Boolean, promise: Promise) = run(promise) {
        val store = SecureStore(context)
        val repository = ProtectionRepository(store)
        val next = repository.config().updated(mode, enabled)
        if (mode == "voice" && !enabled) SiService.stopAndWait()
        repository.save(next)
        SiService.refreshConfig()
        if (mode == "voice" && enabled && !enrolling && store.profile() != null) {
            try { foreground(); context.startForegroundService(Intent(context, SiService::class.java)) }
            catch (e: Exception) { SiRuntime.status("error", e.message ?: "No se pudo iniciar el micrófono"); throw e }
        }
        repository.json(next).toString()
    }

    @ReactMethod fun simulateProtectionEvent(mode: String, signal: String, promise: Promise) = run(promise) {
        val result = ProtectionRepository(SecureStore(context)).simulate(mode, signal)
        // Simulations never pass through the real voice activation emitter.
        result.toString()
    }

    @ReactMethod fun getAlertConfig(promise: Promise) = run(promise) {
        val repo = AlertConfigRepository(SecureStore(context))
        val cfg = repo.load()
        val identity = repo.getOrCreateIdentity()
        JSONObject()
            .put("config", cfg.toJson())
            .put("userId", identity.userId)
            .put("activeEmergencyId", SiRuntime.activeEmergencyId ?: JSONObject.NULL)
            .put("chunksUploaded", SiRuntime.chunksUploaded)
            .put("lastAlertError", SiRuntime.lastAlertError ?: JSONObject.NULL)
            .toString()
    }

    @ReactMethod fun copyDeviceId(promise: Promise) = run(promise) {
        val repo = AlertConfigRepository(SecureStore(context))
        val userId = repo.getOrCreateIdentity().userId
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        clipboard?.setPrimaryClip(ClipData.newPlainText("ChromaTap Device ID", userId))
        userId
    }

    @ReactMethod fun updateAlertConfig(jsonStr: String, promise: Promise) = run(promise) {
        val repo = AlertConfigRepository(SecureStore(context))
        val current = repo.load()
        val patch = JSONObject(jsonStr)
        val updated = repo.save(
            current.copy(
                backendUrl = patch.optString("backendUrl", current.backendUrl),
                alias = patch.optString("alias", current.alias),
                tactile3Tap = patch.optBoolean("tactile3Tap", current.tactile3Tap),
                sensitivity = patch.optString("sensitivity", current.sensitivity),
                sendGps = patch.optBoolean("sendGps", current.sendGps),
                sendAudio = patch.optBoolean("sendAudio", current.sendAudio),
                sendText = patch.optBoolean("sendText", current.sendText),
                audioWindowSeconds = patch.optInt("audioWindowSeconds", current.audioWindowSeconds),
            )
        )
        SiService.refreshConfig()
        updated.toJson().toString()
    }

    @ReactMethod fun createTelegramInvite(promise: Promise) = run(promise) {
        val repo = AlertConfigRepository(SecureStore(context))
        val config = repo.load()
        EmergencyClient.createTelegramInvite(repo, config).toString()
    }

    @ReactMethod fun triggerManualAlert(promise: Promise) = run(promise) {
        val repo = AlertConfigRepository(SecureStore(context))
        val config = repo.load()
        val result = EmergencyClient.triggerEmergency(
            context = context,
            repo = repo,
            config = config,
            triggerType = "MANUAL_TEST",
            confidence = 1.0f,
        )
        val identity = repo.loadIdentity() ?: DeviceIdentity(result.userId, null)
        SiRuntime.updateEmergency(result.emergencyId, chunks = 0, error = null)
        SiService.attachEmergencyStreaming(result.emergencyId, identity, config)
        JSONObject().put("emergency_id", result.emergencyId).put("user_id", result.userId).toString()
    }

    @ReactMethod fun resolveActiveAlert(isDuress: Boolean, promise: Promise) = run(promise) {
        val emergencyId = SiRuntime.activeEmergencyId ?: return@run true
        val repo = AlertConfigRepository(SecureStore(context))
        val config = repo.load()
        val identity = repo.loadIdentity()
        EmergencyClient.resolveEmergency(config, identity, emergencyId, isDuress)
        if (!isDuress) {
            SiService.detachEmergencyStreaming()
            SiRuntime.updateEmergency(null, chunks = 0, error = null)
        }
        true
    }

    @ReactMethod fun checkBackendHealth(url: String, promise: Promise) = run(promise) {
        EmergencyClient.checkHealth(url)
    }

    @ReactMethod fun stopListening(promise: Promise) = run(promise) { SiService.stopAndWait(); true }
    @ReactMethod fun deleteProfile(promise: Promise) = run(promise) {
        SiService.stopAndWait(); resetEnrollment(); SecureStore(context).deleteAll(); SiRuntime.lastResult = null
        SiRuntime.status("stopped", "Perfil eliminado"); true
    }
    @ReactMethod fun addListener(eventName: String) { }
    @ReactMethod fun removeListeners(count: Double) { }
    override fun invalidate() { cancelled = true; worker.execute { resetEnrollment() }; worker.shutdown(); super.invalidate() }
}
