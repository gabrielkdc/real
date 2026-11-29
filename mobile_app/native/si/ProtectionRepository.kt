package com.silentguardian.si

import org.json.JSONArray
import org.json.JSONObject

class ProtectionRepository(private val store: SecureStore) {
    fun config(): ProtectionConfig {
        val json = store.read("protection-settings")?.let(::JSONObject) ?: return ProtectionConfig()
        require(json.getInt("version") == 1) { "Versión de preferencias incompatible" }
        return ProtectionConfig(json.getBoolean("voice"), json.getBoolean("home"), json.getBoolean("bicycle"))
    }
    fun json(config: ProtectionConfig = config()): JSONObject = JSONObject().put("version", 1)
        .put("voice", config.voice).put("home", config.home).put("bicycle", config.bicycle)
    fun save(config: ProtectionConfig) = store.write("protection-settings", json(config).toString())
    fun history() = JSONArray(store.read("mode-tests") ?: "[]")
    fun simulate(mode: String, signal: String): JSONObject {
        val responds = ProtectionPolicy.responds(config(), mode, signal)
        val result = JSONObject().put("timestamp", System.currentTimeMillis()).put("mode", mode)
            .put("signal", signal).put("simulated", true).put("outcome", if (responds) "would_respond" else "ignored_disabled")
        val previous = history()
        val next = JSONArray()
        for (i in (previous.length() - 49).coerceAtLeast(0) until previous.length()) next.put(previous.get(i))
        next.put(result)
        store.write("mode-tests", next.toString())
        return result
    }
}
