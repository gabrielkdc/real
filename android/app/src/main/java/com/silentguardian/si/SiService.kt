package com.silentguardian.si

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioRecord
import android.media.AudioManager
import android.media.AudioRecordingConfiguration
import android.os.*
import org.json.JSONObject
import org.json.JSONArray
import org.vosk.Recognizer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.Executors

class SiService : Service() {
    @Volatile private var running = false
    @Volatile private var recorder: AudioRecord? = null
    private val finished = CountDownLatch(1)
    private val verifier = Executors.newSingleThreadExecutor()
    private var wakeLock: PowerManager.WakeLock? = null
    private val recordingCallback = object : AudioManager.AudioRecordingCallback() {
        override fun onRecordingConfigChanged(configs: MutableList<AudioRecordingConfiguration>) {
            if (Build.VERSION.SDK_INT >= 29 && configs.any {
                it.clientAudioSessionId == recorder?.audioSessionId && it.isClientSilenced
            }) fail("El sistema interrumpió el micrófono; vuelve a activar la escucha")
        }
    }
    override fun onBind(intent: Intent?) = null
    override fun onCreate() { super.onCreate(); instance = this }
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "STOP") { requestStop(); return START_NOT_STICKY }
        if (running) return START_NOT_STICKY
        try {
            val notifications = getSystemService(NotificationManager::class.java)
            notifications.createNotificationChannel(NotificationChannel("si-listening", "Escucha de protección", NotificationManager.IMPORTANCE_LOW)
                .apply { setSound(null, null); enableVibration(false) })
            val open = packageManager.getLaunchIntentForPackage(packageName)!!
            val pending = PendingIntent.getActivity(this, 1, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            val stop = PendingIntent.getService(this, 2, Intent(this, SiService::class.java).setAction("STOP"), PendingIntent.FLAG_IMMUTABLE)
            val notification = Notification.Builder(this, "si-listening")
                .setSmallIcon(android.R.drawable.ic_lock_silent_mode_off).setContentTitle("Silent Guardian")
                .setContentText("Escucha de protección activa").setContentIntent(pending).setOngoing(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE).setOnlyAlertOnce(true)
                .addAction(Notification.Action.Builder(null, "Detener", stop).build()).build()
            if (Build.VERSION.SDK_INT >= 29) startForeground(41, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
            else startForeground(41, notification)
            running = true
            SiRuntime.status("starting", "Preparando el motor SI")
            Thread({ listen() }, "si-audio").start()
        } catch (e: Exception) { finished.countDown(); fail(e.message ?: "No se pudo iniciar la escucha") }
        return START_NOT_STICKY
    }
    private fun listen() {
        var engine: SiEngine? = null
        var recognizer: Recognizer? = null
        val manager = getSystemService(AudioManager::class.java)
        try {
            val store = SecureStore(this)
            check(ProtectionRepository(store).config().voice) { "Ayuda por voz está desactivada" }
            val profileTemplates = store.profileTemplates() ?: error("Primero registra tu voz")
            engine = SiEngine(this)
            // Initialize both models before reporting that protection is listening.
            engine.embedding(FloatArray(16000) { 0.01f })
            recognizer = Recognizer(engine.vosk(), 16000f, JSONArray(VoiceCore.KEYWORDS + "[unk]").toString())
            recognizer.setWords(true)
            if (!running) return
            wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:si-listening")
                .apply { setReferenceCounted(false); acquire() }
            val input = AudioInput.open(this)
            recorder = input
            manager.registerAudioRecordingCallback(recordingCallback, Handler(Looper.getMainLooper()))
            input.startRecording()
            check(input.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "El micrófono no está grabando" }
            SiRuntime.status("listening", "Escuchando palabras clave en este celular")
            val buffer = ShortArray(1600)
            val ring = AudioRing()
            SiRuntime.audioSamplesCaptured = 0
            var lastActivation = -160000L
            SiRuntime.lastVoice = null
            while (running) {
                val count = input.read(buffer, 0, buffer.size)
                check(count > 0) { "El micrófono dejó de entregar audio" }
                val floats = FloatArray(count) { buffer[it] / 32768f }
                ring.append(floats)
                SiRuntime.audioSamplesCaptured = ring.total
                if (recognizer.acceptWaveForm(buffer, count)) {
                    val result = JSONObject(recognizer.result)
                    val words = result.optJSONArray("result")
                    if (words != null && words.length() > 0) {
                        val utteranceStart = (words.getJSONObject(0).getDouble("start") * 16000).toLong()
                        val utteranceEnd = (words.getJSONObject(words.length() - 1).getDouble("end") * 16000).toLong()
                        for (i in 0 until words.length()) {
                            val word = words.getJSONObject(i)
                            val keyword = word.optString("word")
                            if (!VoiceCore.isKeyword(keyword)) continue
                            // Vosk word timestamps remain absolute across endpoint results.
                            val start = (word.getDouble("start") * 16000).toLong()
                            val end = (word.getDouble("end") * 16000).toLong()
                            if (start - lastActivation < 32000) continue
                            lastActivation = start
                            val fragment = VoiceCore.extractContextWindow(
                                ring = ring,
                                wordStart = start,
                                wordEnd = end,
                                utteranceStart = utteranceStart,
                                utteranceEnd = utteranceEnd,
                            )
                            val verificationEngine = checkNotNull(engine)
                            verifier.execute {
                            try {
                            var score: Float? = null
                            var reason = "voice_match"
                            var quality = true
                            try {
                                val prepared = VoiceCore.prepare(fragment, 0.16f)
                                score = VoiceCore.bestSimilarity(profileTemplates, verificationEngine.embedding(prepared))
                            } catch (e: IllegalArgumentException) { quality = false; reason = "insufficient_audio" }
                            val outcome = VoiceCore.classify(score, quality)
                            if (quality && outcome == "doubtful") reason = "ambiguous_voice"
                            if (outcome == "rejected") reason = "different_voice"
                            val event = JSONObject().put("timestamp", System.currentTimeMillis()).put("outcome", outcome)
                                .put("keyword", keyword)
                                .put("similarity", score?.toDouble() ?: JSONObject.NULL).put("reason", reason)
                                .put("experimental", true)
                            if (!running || !ProtectionRepository(store).config().voice) return@execute
                            store.log(event)
                            SiRuntime.lastResult = event
                            SiRuntime.lastVoice = event
                            SiRuntime.emit("SiEvaluation", event)
                            if (outcome == "confirmed") SiRuntime.emit("SiActivation", event)
                            } catch (e: Exception) { if (running) fail(e.message ?: "Falló la verificación SI") }
                            }
                        }
                    }
                }
            }
        } catch (e: Exception) { if (running) fail(e.message ?: "Se interrumpió la escucha") }
        finally {
            running = false
            SiRuntime.lastVoice = null
            manager.unregisterAudioRecordingCallback(recordingCallback)
            try { recorder?.stop() } catch (_: Exception) { }
            recorder?.release(); recorder = null
            recognizer?.close()
            val closingEngine = engine
            verifier.execute { closingEngine?.close() }
            verifier.shutdown()
            verifier.awaitTermination(30, TimeUnit.SECONDS)
            wakeLock?.let { if (it.isHeld) it.release() }; wakeLock = null
            if (instance === this) instance = null
            if (SiRuntime.state != "error") SiRuntime.status("stopped", "La escucha está detenida")
            finished.countDown()
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
        }
    }
    private fun fail(detail: String) { SiRuntime.status("error", detail); requestStop() }
    fun requestStop() {
        running = false
        try { recorder?.stop() } catch (_: Exception) { }
        stopSelf()
    }
    override fun onDestroy() {
        running = false
        try { recorder?.stop() } catch (_: Exception) { }
        super.onDestroy()
    }
    companion object {
        @Volatile private var instance: SiService? = null
        fun stopAndWait() {
            val service = instance ?: return
            Handler(Looper.getMainLooper()).post { service.requestStop() }
            check(service.finished.await(15, TimeUnit.SECONDS)) { "Espera a que se detenga el micrófono" }
        }
    }
}
