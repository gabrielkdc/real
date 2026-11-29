package com.silentguardian.si

import android.Manifest
import android.app.*
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioRecordingConfiguration
import android.os.*
import org.json.JSONArray
import org.json.JSONObject
import org.vosk.Recognizer
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

class SiService : Service() {
    @Volatile private var running = false
    @Volatile private var recorder: AudioRecord? = null
    private val finished = CountDownLatch(1)
    private val verifier = Executors.newSingleThreadExecutor()
    private val networkExecutor = Executors.newSingleThreadExecutor()
    private var flushScheduler: ScheduledExecutorService? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private var sensorManager: SensorManager? = null
    private val kinematicCore = KinematicCore()

    // Active emergency rolling WAV chunk state (2.5s @ 16kHz = 40,000 PCM shorts)
    private val chunkLock = Any()
    @Volatile private var streamingEmergencyId: String? = null
    @Volatile private var streamingIdentity: DeviceIdentity? = null
    @Volatile private var streamingConfig: AlertConfig? = null
    private var chunkSeq = 0
    private var maxChunksToUpload = 12
    private var chunkBuffer = ShortArray(CHUNK_SAMPLES)
    private var chunkBufferPos = 0

    private val accelerometerListener = object : SensorEventListener {
        override fun onSensorChanged(event: SensorEvent) {
            if (!running) return
            val triggered = kinematicCore.processSampleMps2(
                event.values[0],
                event.values[1],
                event.values[2],
                System.currentTimeMillis(),
            )
            if (triggered != null) {
                dispatchRealEmergency(
                    triggerType = triggered.type,
                    confidence = triggered.confidence,
                    tactileIntervalsMs = triggered.tactileIntervalsMs,
                    accelRms = triggered.accelRms,
                )
            }
        }
        override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) { }
    }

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
        if (running) {
            syncKinematicConfig()
            return START_NOT_STICKY
        }
        try {
            val notifications = getSystemService(NotificationManager::class.java)
            notifications.createNotificationChannel(
                NotificationChannel("si-listening", "Escucha de protección", NotificationManager.IMPORTANCE_LOW)
                    .apply { setSound(null, null); enableVibration(false) }
            )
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
            SiRuntime.status("starting", "Preparando sensores y motor SI")
            Thread({ listen() }, "si-audio").start()
        } catch (e: Exception) { finished.countDown(); fail(e.message ?: "No se pudo iniciar la escucha") }
        return START_NOT_STICKY
    }

    private fun syncKinematicConfig() {
        try {
            val store = SecureStore(this)
            val prot = ProtectionRepository(store).config()
            val alert = AlertConfigRepository(store).load()
            kinematicCore.updateConfig(
                KinematicConfig(
                    sensitivity = alert.sensitivity,
                    enableTactile3Tap = alert.tactile3Tap,
                    enableFall = prot.bicycle,
                    enableStruggle = prot.home,
                )
            )
        } catch (_: Exception) { }
    }

    private fun startAccelerometer() {
        syncKinematicConfig()
        val sm = getSystemService(SensorManager::class.java) ?: return
        val accel = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER) ?: return
        sensorManager = sm
        sm.registerListener(accelerometerListener, accel, SensorManager.SENSOR_DELAY_GAME)
        flushScheduler = Executors.newSingleThreadScheduledExecutor().also { sched ->
            sched.scheduleAtFixedRate({
                if (!running) return@scheduleAtFixedRate
                val flushed = kinematicCore.flushPending(System.currentTimeMillis())
                if (flushed != null) {
                    dispatchRealEmergency(
                        triggerType = flushed.type,
                        confidence = flushed.confidence,
                        tactileIntervalsMs = flushed.tactileIntervalsMs,
                        accelRms = flushed.accelRms,
                    )
                }
            }, 250L, 250L, TimeUnit.MILLISECONDS)
        }
    }

    private fun stopAccelerometer() {
        try { sensorManager?.unregisterListener(accelerometerListener) } catch (_: Exception) { }
        sensorManager = null
        try { flushScheduler?.shutdownNow() } catch (_: Exception) { }
        flushScheduler = null
        kinematicCore.reset()
    }

    fun startAudioStreamingForEmergency(emergencyId: String, identity: DeviceIdentity, config: AlertConfig) {
        synchronized(chunkLock) {
            streamingEmergencyId = emergencyId
            streamingIdentity = identity
            streamingConfig = config
            chunkSeq = 0
            maxChunksToUpload = if (config.sendAudio) (config.audioWindowSeconds * 1000 / CHUNK_DURATION_MS).coerceAtLeast(1) else 0
            chunkBufferPos = 0
        }
        SiRuntime.updateEmergency(emergencyId, chunks = 0, error = null)
    }

    fun stopAudioStreaming() {
        synchronized(chunkLock) {
            streamingEmergencyId = null
            streamingIdentity = null
            streamingConfig = null
            chunkSeq = 0
            chunkBufferPos = 0
        }
    }

    private fun dispatchRealEmergency(
        triggerType: String,
        confidence: Float,
        matchedKeyword: String? = null,
        tactileIntervalsMs: List<Long>? = null,
        accelRms: Double? = null,
    ) {
        networkExecutor.execute {
            try {
                // Avoid duplicate triggers while an emergency is already active
                if (SiRuntime.activeEmergencyId != null) return@execute
                val store = SecureStore(this)
                val repo = AlertConfigRepository(store)
                val config = repo.load()
                val result = EmergencyClient.triggerEmergency(
                    context = this,
                    repo = repo,
                    config = config,
                    triggerType = triggerType,
                    confidence = confidence,
                    matchedKeyword = matchedKeyword,
                    tactileIntervalsMs = tactileIntervalsMs,
                    accelRms = accelRms,
                )
                val identity = repo.loadIdentity() ?: DeviceIdentity(result.userId, null)
                startAudioStreamingForEmergency(result.emergencyId, identity, config)
            } catch (e: Exception) {
                SiRuntime.updateEmergency(SiRuntime.activeEmergencyId, error = e.message ?: "Error al enviar alerta")
            }
        }
    }

    private fun feedAudioChunkBuffer(samples: ShortArray, count: Int) {
        var readySamples: ShortArray? = null
        var seqToSend = 0
        var emgId: String? = null
        var ident: DeviceIdentity? = null
        var cfg: AlertConfig? = null

        synchronized(chunkLock) {
            val activeId = streamingEmergencyId ?: return
            if (chunkSeq >= maxChunksToUpload) {
                streamingEmergencyId = null
                return
            }
            var offset = 0
            while (offset < count) {
                val space = CHUNK_SAMPLES - chunkBufferPos
                val toCopy = minOf(space, count - offset)
                System.arraycopy(samples, offset, chunkBuffer, chunkBufferPos, toCopy)
                chunkBufferPos += toCopy
                offset += toCopy
                if (chunkBufferPos >= CHUNK_SAMPLES) {
                    chunkSeq += 1
                    readySamples = chunkBuffer.copyOf()
                    seqToSend = chunkSeq
                    emgId = activeId
                    ident = streamingIdentity
                    cfg = streamingConfig
                    chunkBufferPos = 0
                    break
                }
            }
        }

        val pcm = readySamples ?: return
        val emergencyId = emgId ?: return
        val identity = ident ?: return
        val config = cfg ?: return
        networkExecutor.execute {
            try {
                EmergencyClient.uploadWavChunk(
                    config = config,
                    identity = identity,
                    emergencyId = emergencyId,
                    seq = seqToSend,
                    pcmSamples = pcm,
                    durationMs = CHUNK_DURATION_MS,
                )
                SiRuntime.updateEmergency(emergencyId, chunks = seqToSend, error = null)
                // Send GPS + battery telemetry every 5s (every 2 audio chunks)
                if (config.sendGps && seqToSend % 2 == 0) {
                    EmergencyClient.sendTelemetry(this, config, identity, emergencyId)
                }
            } catch (e: Exception) {
                SiRuntime.updateEmergency(emergencyId, chunks = SiRuntime.chunksUploaded, error = e.message)
            }
        }
    }

    private fun listen() {
        var engine: SiEngine? = null
        var recognizer: Recognizer? = null
        val manager = getSystemService(AudioManager::class.java)
        try {
            val store = SecureStore(this)
            val protConfig = ProtectionRepository(store).config()
            val alertConfig = AlertConfigRepository(store).load()
            val profileTemplates = store.profileTemplates()
            val voiceEnabled = protConfig.voice && profileTemplates != null
            val motionEnabled = alertConfig.tactile3Tap || protConfig.home || protConfig.bicycle
            check(voiceEnabled || motionEnabled) { "Activa Ayuda por voz o un sensor en Mis protecciones" }

            if (voiceEnabled) {
                engine = SiEngine(this)
                // Initialize both models before reporting that protection is listening.
                engine.embedding(FloatArray(16000) { 0.01f })
                recognizer = Recognizer(engine.vosk(), 16000f, JSONArray(VoiceCore.KEYWORDS + "[unk]").toString())
                recognizer.setWords(true)
            }
            if (!running) return

            wakeLock = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "$packageName:si-listening")
                .apply { setReferenceCounted(false); acquire() }

            startAccelerometer()

            val hasMicPermission = checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            val openMic = voiceEnabled || (hasMicPermission && alertConfig.sendAudio)

            if (!openMic) {
                SiRuntime.status("listening", "Sensores de movimiento activos (3 golpes)")
                while (running) {
                    Thread.sleep(200)
                }
                return
            }

            val input = AudioInput.open(this)
            recorder = input
            manager.registerAudioRecordingCallback(recordingCallback, Handler(Looper.getMainLooper()))
            input.startRecording()
            check(input.recordingState == AudioRecord.RECORDSTATE_RECORDING) { "El micrófono no está grabando" }
            val statusDetail = if (voiceEnabled) "Escuchando palabras clave y 3 golpes en bolsillo" else "Monitoreo activo (3 golpes + audio de respaldo)"
            SiRuntime.status("listening", statusDetail)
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

                // Feed post-trigger 2.5s WAV chunk uploader when an emergency is active (sendonly).
                if (streamingEmergencyId != null) {
                    feedAudioChunkBuffer(buffer, count)
                }

                val activeRecognizer = recognizer ?: continue
                val activeTemplates = profileTemplates ?: continue
                if (activeRecognizer.acceptWaveForm(buffer, count)) {
                    val result = JSONObject(activeRecognizer.result)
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
                                        score = VoiceCore.bestSimilarity(activeTemplates, verificationEngine.embedding(prepared))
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
                                    if (outcome == "confirmed") {
                                        SiRuntime.emit("SiActivation", event)
                                        dispatchRealEmergency(
                                            triggerType = "VOICE_KEYWORD",
                                            confidence = score ?: 0.9f,
                                            matchedKeyword = keyword,
                                        )
                                    }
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
            stopAccelerometer()
            stopAudioStreaming()
            manager.unregisterAudioRecordingCallback(recordingCallback)
            try { recorder?.stop() } catch (_: Exception) { }
            recorder?.release(); recorder = null
            recognizer?.close()
            val closingEngine = engine
            verifier.execute { closingEngine?.close() }
            verifier.shutdown()
            verifier.awaitTermination(30, TimeUnit.SECONDS)
            networkExecutor.shutdown()
            networkExecutor.awaitTermination(5, TimeUnit.SECONDS)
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
        private const val CHUNK_DURATION_MS = 2500
        private const val CHUNK_SAMPLES = 40000 // 2.5s @ 16kHz
        @Volatile private var instance: SiService? = null

        fun refreshConfig() {
            instance?.syncKinematicConfig()
        }

        fun attachEmergencyStreaming(emergencyId: String, identity: DeviceIdentity, config: AlertConfig) {
            instance?.startAudioStreamingForEmergency(emergencyId, identity, config)
        }

        fun detachEmergencyStreaming() {
            instance?.stopAudioStreaming()
        }

        fun stopAndWait() {
            val service = instance ?: return
            Handler(Looper.getMainLooper()).post { service.requestStop() }
            check(service.finished.await(15, TimeUnit.SECONDS)) { "Espera a que se detenga el micrófono" }
        }
    }
}
