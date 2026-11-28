package com.silentguardian.si

data class ProtectionConfig(val voice: Boolean = true, val home: Boolean = false, val bicycle: Boolean = false) {
    fun enabled(mode: String): Boolean = when (mode) {
        "voice" -> voice
        "home" -> home
        "bicycle" -> bicycle
        else -> throw IllegalArgumentException("Protección desconocida")
    }
    fun updated(mode: String, enabled: Boolean): ProtectionConfig = when (mode) {
        "voice" -> copy(voice = enabled)
        "home" -> copy(home = enabled)
        "bicycle" -> copy(bicycle = enabled)
        else -> throw IllegalArgumentException("Protección desconocida")
    }
}

object ProtectionPolicy {
    fun responds(config: ProtectionConfig, mode: String, signal: String): Boolean {
        val allowed = when (mode) {
            "voice" -> setOf("voice_keyword")
            "home" -> setOf("scream", "impact")
            "bicycle" -> setOf("fall")
            else -> throw IllegalArgumentException("Protección desconocida")
        }
        require(signal in allowed) { "Señal no válida para esta protección" }
        return config.enabled(mode)
    }
}
