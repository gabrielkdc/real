package com.silentguardian.si

import org.junit.Assert.*
import org.junit.Test

class ProtectionPolicyTest {
    @Test fun defaultConfigurationPreservesVoiceOnly() {
        val config = ProtectionConfig()
        assertTrue(config.voice); assertFalse(config.home); assertFalse(config.bicycle)
    }
    @Test fun protectionsAreIndependentInEveryCombination() {
        for (voice in listOf(false, true)) for (home in listOf(false, true)) for (bicycle in listOf(false, true)) {
            val config = ProtectionConfig(voice, home, bicycle)
            assertEquals(voice, ProtectionPolicy.responds(config, "voice", "voice_keyword"))
            assertEquals(home, ProtectionPolicy.responds(config, "home", "scream"))
            assertEquals(home, ProtectionPolicy.responds(config, "home", "impact"))
            assertEquals(bicycle, ProtectionPolicy.responds(config, "bicycle", "fall"))
        }
    }
    @Test fun changingOneProtectionKeepsTheOthers() {
        val config = ProtectionConfig().updated("bicycle", true).updated("home", true).updated("voice", false)
        assertEquals(ProtectionConfig(false, true, true), config)
        assertEquals(ProtectionConfig(false, true, false), config.updated("bicycle", false))
    }
    @Test(expected = IllegalArgumentException::class) fun unknownModeIsNotAccepted() {
        ProtectionConfig().updated("unknown", true)
    }
    @Test(expected = IllegalArgumentException::class) fun signalsCannotBeMisrouted() {
        ProtectionPolicy.responds(ProtectionConfig(), "bicycle", "scream")
    }
}
