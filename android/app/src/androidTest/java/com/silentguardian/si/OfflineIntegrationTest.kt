package com.silentguardian.si

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.json.JSONObject
import org.vosk.Recognizer
import kotlin.math.sin
import androidx.test.core.app.ActivityScenario
import androidx.lifecycle.Lifecycle
import org.junit.Assume.assumeTrue
import com.silentguardian.MainActivity
import android.content.Intent

@RunWith(AndroidJUnit4::class)
class OfflineIntegrationTest {
    @Test fun microphoneServiceKeepsCapturingWhenActivityIsInBackground() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val store = SecureStore(context)
        // Never replace a real person's existing profile or evaluation history.
        assumeTrue(store.profile() == null && store.read("evaluations") == null)
        instrumentation.uiAutomation.executeShellCommand("pm grant ${context.packageName} android.permission.RECORD_AUDIO").close()
        instrumentation.uiAutomation.executeShellCommand("pm grant ${context.packageName} android.permission.POST_NOTIFICATIONS").close()
        val profile = SiEngine(context).use { engine ->
            engine.embedding(FloatArray(32000) { (0.1 * sin(2 * Math.PI * 170 * it / 16000)).toFloat() })
        }
        store.saveProfile(profile)
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                scenario.onActivity { it.startForegroundService(Intent(it, SiService::class.java)) }
                val deadline = System.currentTimeMillis() + 30000
                while (SiRuntime.state != "listening" && System.currentTimeMillis() < deadline) {
                    check(SiRuntime.state != "error") { SiRuntime.message }
                    Thread.sleep(100)
                }
                assertEquals(SiRuntime.message, "listening", SiRuntime.state)
                scenario.moveToState(Lifecycle.State.CREATED)
                val before = SiRuntime.audioSamplesCaptured
                Thread.sleep(2000)
                assertEquals("listening", SiRuntime.state)
                assertTrue(SiRuntime.audioSamplesCaptured > before)
            }
        } finally {
            SiService.stopAndWait()
            store.deleteAll()
        }
        assertEquals("stopped", SiRuntime.state)
    }
    @Test fun packagedModelsLoadAndProduceFiniteEmbeddingsWithoutDownloads() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        SiEngine(context).use { engine ->
            val signal = FloatArray(32000) { (0.1 * sin(2 * Math.PI * 170 * it / 16000)).toFloat() }
            val a = engine.embedding(signal)
            val b = engine.embedding(signal)
            assertEquals(512, a.size)
            assertTrue(a.all { it.isFinite() })
            assertEquals(1f, VoiceCore.similarity(a, b), 0.001f)
            Recognizer(engine.vosk(), 16000f, "[\"auxilio\", \"[unk]\"]").use { recognizer ->
                recognizer.acceptWaveForm(ShortArray(32000), 32000)
                assertFalse(JSONObject(recognizer.finalResult).getString("text").contains("auxilio"))
            }
        }
    }
    @Test fun profileIsEncryptedPersistentAndDeletable() {
        // Use the test package storage, never the person's target-app profile.
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val store = SecureStore(context, "si-test")
        val vector = FloatArray(512) { if (it == 0) 1f else 0f }
        try {
            store.saveProfile(vector)
            assertArrayEquals(vector, SecureStore(context, "si-test").profile(), 0.00001f)
            val bytes = java.io.File(context.noBackupFilesDir, "si-test/profile").readBytes()
            assertFalse(String(bytes).contains("vector"))
            store.log(JSONObject().put("outcome", "doubtful"))
            assertNotNull(store.read("evaluations"))
        } finally { store.deleteAll() }
        assertNull(store.profile())
        assertNull(store.read("evaluations"))
    }
}
