package com.silentguardian.si

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class SecureStore(context: Context, namespace: String = "si") {
    private val directory = File(context.noBackupFilesDir, namespace).apply { mkdirs() }
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey("si-profile-v1", null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(KeyGenParameterSpec.Builder("si-profile-v1", KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
        }.generateKey()
    }
    @Synchronized fun write(name: String, value: String) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key())
        cipher.updateAAD(name.toByteArray())
        val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        val file = AtomicFile(File(directory, name))
        val stream = file.startWrite()
        try { stream.write(cipher.iv + encrypted); file.finishWrite(stream) }
        catch (e: Exception) { file.failWrite(stream); throw e }
    }
    @Synchronized fun read(name: String): String? {
        val file = AtomicFile(File(directory, name))
        if (!file.baseFile.exists() && !File(directory, "$name.bak").exists()) return null
        val bytes = file.openRead().use { it.readBytes() }
        require(bytes.size > 28) { "Archivo de perfil inválido" }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
        cipher.updateAAD(name.toByteArray())
        return String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8)
    }
    @Synchronized fun deleteAll() {
        AtomicFile(File(directory, "profile")).delete()
        AtomicFile(File(directory, "evaluations")).delete()
    }
    private fun parseVector(array: JSONArray): FloatArray {
        require(array.length() == VoiceCore.EMBEDDING_SIZE) { "Perfil de voz incompatible; vuelve a registrarlo" }
        return VoiceCore.normalize(FloatArray(array.length()) { array.getDouble(it).toFloat() })
    }
    fun profile(): FloatArray? {
        val json = read("profile")?.let(::JSONObject) ?: return null
        require(json.getString("model") == VoiceCore.MODEL) { "Vuelve a registrar tu voz: modelo incompatible" }
        return parseVector(json.getJSONArray("vector"))
    }
    fun profileTemplates(): List<FloatArray>? {
        val json = read("profile")?.let(::JSONObject) ?: return null
        require(json.getString("model") == VoiceCore.MODEL) { "Vuelve a registrar tu voz: modelo incompatible" }
        val primary = parseVector(json.getJSONArray("vector"))
        val rawTemplates = json.optJSONArray("templates") ?: return listOf(primary)
        if (rawTemplates.length() == 0) return listOf(primary)
        return List(rawTemplates.length()) { i -> parseVector(rawTemplates.getJSONArray(i)) }
    }
    fun saveProfile(vector: FloatArray, templates: List<FloatArray> = emptyList()) {
        require(vector.size == VoiceCore.EMBEDDING_SIZE) { "Vector de voz incompatible" }
        val payload = JSONObject()
            .put("model", VoiceCore.MODEL)
            .put("createdAt", System.currentTimeMillis())
            .put("vector", JSONArray(VoiceCore.normalize(vector).toList()))
        if (templates.isNotEmpty()) {
            val array = JSONArray()
            templates.forEach { t ->
                require(t.size == VoiceCore.EMBEDDING_SIZE) { "Plantilla de voz incompatible" }
                array.put(JSONArray(VoiceCore.normalize(t).toList()))
            }
            payload.put("templates", array)
        }
        write("profile", payload.toString())
    }
    @Synchronized fun log(result: JSONObject) {
        val previous = JSONArray(read("evaluations") ?: "[]")
        val next = JSONArray()
        for (i in (previous.length() - 99).coerceAtLeast(0) until previous.length()) next.put(previous.get(i))
        next.put(result)
        write("evaluations", next.toString())
    }
}
