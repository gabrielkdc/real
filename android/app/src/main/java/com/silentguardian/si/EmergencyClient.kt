package com.silentguardian.si

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.os.BatteryManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.DataOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.UUID

data class AlertConfig(
    val backendUrl: String = DEFAULT_BACKEND_URL,
    val alias: String = "Usuario ChromaTap",
    val tactile3Tap: Boolean = true,
    val sensitivity: String = "Media",
    val sendGps: Boolean = true,
    val sendAudio: Boolean = true,
    val sendText: Boolean = true,
    val audioWindowSeconds: Int = 30,
) {
    companion object {
        const val DEFAULT_BACKEND_URL = "https://165-22-152-237.nip.io"
    }

    fun toJson(): JSONObject = JSONObject()
        .put("backendUrl", backendUrl)
        .put("alias", alias)
        .put("tactile3Tap", tactile3Tap)
        .put("sensitivity", sensitivity)
        .put("sendGps", sendGps)
        .put("sendAudio", sendAudio)
        .put("sendText", sendText)
        .put("audioWindowSeconds", audioWindowSeconds)
}

data class DeviceIdentity(
    val userId: String,
    val deviceToken: String?,
)

class AlertConfigRepository(private val store: SecureStore) {
    fun load(): AlertConfig {
        val raw = store.read("alert-config") ?: return AlertConfig()
        val json = JSONObject(raw)
        return AlertConfig(
            backendUrl = json.optString("backendUrl", AlertConfig.DEFAULT_BACKEND_URL).trim().trimEnd('/').ifEmpty { AlertConfig.DEFAULT_BACKEND_URL },
            alias = json.optString("alias", "Usuario ChromaTap").ifBlank { "Usuario ChromaTap" },
            tactile3Tap = json.optBoolean("tactile3Tap", true),
            sensitivity = json.optString("sensitivity", "Media").takeIf { it in setOf("Baja", "Media", "Alta") } ?: "Media",
            sendGps = json.optBoolean("sendGps", true),
            sendAudio = json.optBoolean("sendAudio", true),
            sendText = json.optBoolean("sendText", true),
            audioWindowSeconds = json.optInt("audioWindowSeconds", 30).coerceIn(10, 120),
        )
    }

    fun save(config: AlertConfig): AlertConfig {
        val clean = config.copy(
            backendUrl = config.backendUrl.trim().trimEnd('/').ifEmpty { AlertConfig.DEFAULT_BACKEND_URL },
            alias = config.alias.trim().ifEmpty { "Usuario ChromaTap" },
            sensitivity = config.sensitivity.takeIf { it in setOf("Baja", "Media", "Alta") } ?: "Media",
            audioWindowSeconds = config.audioWindowSeconds.coerceIn(10, 120),
        )
        store.write("alert-config", clean.toJson().toString())
        return clean
    }

    fun loadIdentity(forBackendUrl: String? = null): DeviceIdentity? {
        val raw = store.read("device-identity") ?: return null
        val json = JSONObject(raw)
        val savedUrl = json.optString("backendUrl", "").trim().trimEnd('/')
        if (!forBackendUrl.isNullOrBlank() && savedUrl.isNotEmpty() && savedUrl != forBackendUrl.trim().trimEnd('/')) {
            return null
        }
        val userId = json.optString("userId", "").trim()
        if (userId.isEmpty()) return null
        val token = json.optString("deviceToken", "").trim().ifEmpty { null }
        return DeviceIdentity(userId = userId, deviceToken = token)
    }

    fun saveIdentity(identity: DeviceIdentity, backendUrl: String) {
        val json = JSONObject()
            .put("userId", identity.userId)
            .put("backendUrl", backendUrl.trim().trimEnd('/'))
        if (!identity.deviceToken.isNullOrBlank()) {
            json.put("deviceToken", identity.deviceToken)
        }
        store.write("device-identity", json.toString())
    }
}

object WavEncoder {
    /** Encodes 16-bit mono PCM samples into a standard 44-byte RIFF/WAVE file in memory. */
    fun encodePcm16Mono(samples: ShortArray, sampleRate: Int = 16000): ByteArray {
        val dataSize = samples.size * 2
        val byteRate = sampleRate * 2
        val buf = ByteBuffer.allocate(44 + dataSize).order(ByteOrder.LITTLE_ENDIAN)
        buf.put("RIFF".toByteArray(Charsets.US_ASCII))
        buf.putInt(36 + dataSize)
        buf.put("WAVE".toByteArray(Charsets.US_ASCII))
        buf.put("fmt ".toByteArray(Charsets.US_ASCII))
        buf.putInt(16) // PCM chunk size
        buf.putShort(1) // PCM format
        buf.putShort(1) // Mono
        buf.putInt(sampleRate)
        buf.putInt(byteRate)
        buf.putShort(2) // Block align
        buf.putShort(16) // Bits per sample
        buf.put("data".toByteArray(Charsets.US_ASCII))
        buf.putInt(dataSize)
        for (s in samples) buf.putShort(s)
        return buf.array()
    }
}

object EmergencyClient {
    data class TriggerResult(val emergencyId: String, val userId: String)
    data class GpsPoint(val lat: Double, val lng: Double, val accuracyM: Double?)

    fun captureLastLocation(context: Context): GpsPoint? {
        val fine = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val coarse = context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!fine && !coarse) return null
        return try {
            val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
            val providers = lm.getProviders(true)
            var best: Location? = null
            for (provider in providers) {
                val loc = try { lm.getLastKnownLocation(provider) } catch (_: SecurityException) { null } ?: continue
                if (best == null || loc.accuracy < best.accuracy) best = loc
            }
            best?.let { GpsPoint(it.latitude, it.longitude, if (it.hasAccuracy()) it.accuracy.toDouble() else null) }
        } catch (_: Exception) {
            null
        }
    }

    fun captureBatteryPct(context: Context): Int? = try {
        val bm = context.getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val pct = bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        if (pct != null && pct in 0..100) pct else null
    } catch (_: Exception) {
        null
    }

    fun ensureRegistered(repo: AlertConfigRepository, config: AlertConfig): DeviceIdentity {
        repo.loadIdentity(config.backendUrl)?.let { return it }
        val body = JSONObject()
            .put("alias", config.alias)
            .put("role", "PROTECTED")
        val response = postJson("${config.backendUrl}/api/v1/users/register", body, null)
        val userId = response.getString("id")
        val token = if (response.isNull("device_token")) null else response.optString("device_token", "").ifBlank { null }
        return DeviceIdentity(userId, token).also { repo.saveIdentity(it, config.backendUrl) }
    }

    fun syncAlias(repo: AlertConfigRepository, config: AlertConfig): DeviceIdentity {
        val existing = repo.loadIdentity(config.backendUrl)
        if (existing == null) return ensureRegistered(repo, config)
        val body = JSONObject()
            .put("alias", config.alias)
            .put("role", "PROTECTED")
        if (existing.deviceToken == null) {
            body.put("id", existing.userId)
        }
        postJson("${config.backendUrl}/api/v1/users/register", body, existing.deviceToken)
        return existing
    }

    fun triggerEmergency(
        context: Context,
        repo: AlertConfigRepository,
        config: AlertConfig,
        triggerType: String,
        confidence: Float,
        matchedKeyword: String? = null,
        tactileIntervalsMs: List<Long>? = null,
        accelRms: Double? = null,
        coercionDetected: Boolean = false,
    ): TriggerResult {
        val identity = ensureRegistered(repo, config)
        val loc = if (config.sendGps) captureLastLocation(context) else null
        val battery = captureBatteryPct(context)

        val payload = JSONObject()
            .put("user_id", identity.userId)
            .put("victim_alias", config.alias)
            .put("trigger_type", triggerType)
            .put("confidence", confidence.toDouble().coerceIn(0.0, 1.0))
            .put("coercion_detected", coercionDetected)

        if (loc != null) {
            val locJson = JSONObject().put("lat", loc.lat).put("lng", loc.lng)
            if (loc.accuracyM != null) locJson.put("accuracy_m", loc.accuracyM)
            payload.put("location", locJson)
        }
        if (battery != null) {
            payload.put("device_state", JSONObject().put("battery_pct", battery).put("pocket_mode", true))
        }
        payload.put(
            "payload_config",
            JSONObject()
                .put("send_gps", config.sendGps)
                .put("send_audio", config.sendAudio)
                .put("send_text", config.sendText)
                .put("audio_window_seconds", config.audioWindowSeconds),
        )
        val summary = JSONObject().put("sensitivity", config.sensitivity)
        if (!matchedKeyword.isNullOrBlank()) summary.put("matched_keyword", matchedKeyword)
        if (tactileIntervalsMs != null) summary.put("tactile_intervals_ms", JSONArray(tactileIntervalsMs))
        if (accelRms != null) summary.put("accel_rms", accelRms)
        payload.put("sensor_summary", summary)

        val resp = postJson("${config.backendUrl}/api/v1/emergencies/trigger", payload, identity.deviceToken)
        // Intentionally ignore resp.optString("ephemeral_token") on the protected device (auth-contract §7).
        return TriggerResult(emergencyId = resp.getString("emergency_id"), userId = identity.userId)
    }

    fun sendTelemetry(
        context: Context,
        config: AlertConfig,
        identity: DeviceIdentity,
        emergencyId: String,
    ) {
        val loc = captureLastLocation(context) ?: return
        val battery = captureBatteryPct(context)
        val body = JSONObject().put("lat", loc.lat).put("lng", loc.lng)
        if (loc.accuracyM != null) body.put("accuracy_m", loc.accuracyM)
        if (battery != null) body.put("battery_pct", battery)
        postJson("${config.backendUrl}/api/v1/emergencies/$emergencyId/telemetry", body, identity.deviceToken)
    }

    fun uploadWavChunk(
        config: AlertConfig,
        identity: DeviceIdentity,
        emergencyId: String,
        seq: Int,
        pcmSamples: ShortArray,
        durationMs: Int = 2500,
    ) {
        val wavBytes = WavEncoder.encodePcm16Mono(pcmSamples, 16000)
        val boundary = "----AegisBoundary${UUID.randomUUID().toString().replace("-", "")}"
        val url = URL("${config.backendUrl}/api/v1/emergencies/$emergencyId/audio-chunks")
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 8000
            readTimeout = 10000
            setRequestProperty("Content-Type", "multipart/form-data; boundary=$boundary")
            if (!identity.deviceToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer ${identity.deviceToken}")
            }
        }
        try {
            val out = ByteArrayOutputStream()
            val dos = DataOutputStream(out)
            fun writeField(name: String, value: String) {
                dos.writeBytes("--$boundary\r\n")
                dos.writeBytes("Content-Disposition: form-data; name=\"$name\"\r\n\r\n")
                dos.writeBytes("$value\r\n")
            }
            writeField("seq", seq.toString())
            writeField("duration_ms", durationMs.toString())
            dos.writeBytes("--$boundary\r\n")
            dos.writeBytes("Content-Disposition: form-data; name=\"file\"; filename=\"chunk_${"%04d".format(seq)}.wav\"\r\n")
            dos.writeBytes("Content-Type: audio/wav\r\n\r\n")
            dos.write(wavBytes)
            dos.writeBytes("\r\n--$boundary--\r\n")
            dos.flush()

            val bodyBytes = out.toByteArray()
            conn.setFixedLengthStreamingMode(bodyBytes.size)
            conn.outputStream.use { it.write(bodyBytes) }
            val code = conn.responseCode
            check(code in 200..299) { "Audio upload HTTP $code" }
        } finally {
            conn.disconnect()
        }
    }

    fun resolveEmergency(
        config: AlertConfig,
        identity: DeviceIdentity?,
        emergencyId: String,
        isDuress: Boolean = false,
    ) {
        val body = JSONObject().put("is_duress", isDuress)
        postJson("${config.backendUrl}/api/v1/emergencies/$emergencyId/resolve", body, identity?.deviceToken)
    }

    fun createTelegramInvite(repo: AlertConfigRepository, config: AlertConfig): JSONObject {
        val identity = ensureRegistered(repo, config)
        val body = JSONObject()
            .put("user_id", identity.userId)
            .put("victim_alias", config.alias)
            .put("max_uses", 10)
        return postJson("${config.backendUrl}/api/v1/telegram/invites", body, identity.deviceToken)
    }

    fun checkHealth(backendUrl: String): Boolean {
        val conn = (URL("${backendUrl.trim().trimEnd('/')}/api/v1/health").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 5000
            readTimeout = 5000
        }
        return try {
            conn.responseCode in 200..299
        } catch (_: Exception) {
            false
        } finally {
            conn.disconnect()
        }
    }

    private fun postJson(urlStr: String, body: JSONObject, bearerToken: String?): JSONObject {
        val conn = (URL(urlStr).openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 8000
            readTimeout = 10000
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
            setRequestProperty("Accept", "application/json")
            if (!bearerToken.isNullOrBlank()) {
                setRequestProperty("Authorization", "Bearer $bearerToken")
            }
        }
        try {
            val bytes = body.toString().toByteArray(Charsets.UTF_8)
            conn.setFixedLengthStreamingMode(bytes.size)
            conn.outputStream.use { it.write(bytes) }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: "{}"
            check(code in 200..299) { "Error del servidor ($code)" }
            return if (text.isBlank()) JSONObject() else JSONObject(text)
        } finally {
            conn.disconnect()
        }
    }
}
