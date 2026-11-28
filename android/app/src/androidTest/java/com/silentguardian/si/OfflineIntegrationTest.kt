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
    @Test fun preferencesAndSimulationHistoryPersistSeparatelyFromTheVoiceProfile() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val store = SecureStore(context, "si-modes-test")
        try {
            val repository = ProtectionRepository(store)
            repository.save(ProtectionConfig(voice = false, home = true, bicycle = true))
            val before = SiRuntime.lastResult
            assertEquals("ignored_disabled", repository.simulate("voice", "voice_keyword").getString("outcome"))
            assertEquals("would_respond", repository.simulate("home", "scream").getString("outcome"))
            repeat(55) { repository.simulate("bicycle", "fall") }
            val reloaded = ProtectionRepository(SecureStore(context, "si-modes-test"))
            assertEquals(ProtectionConfig(false, true, true), reloaded.config())
            assertEquals(50, reloaded.history().length())
            assertTrue(reloaded.history().getJSONObject(0).getBoolean("simulated"))
            assertSame(before, SiRuntime.lastResult)
            store.saveProfile(FloatArray(512) { if (it == 0) 1f else 0f })
            store.deleteAll()
            assertNull(store.profile())
            assertTrue(reloaded.config().bicycle)
            assertEquals(50, reloaded.history().length())
        } finally {
            store.deleteAll()
            for (name in listOf("protection-settings", "mode-tests")) {
                android.util.AtomicFile(java.io.File(context.noBackupFilesDir, "si-modes-test/$name")).delete()
            }
        }
    }
    @Test fun microphoneServiceKeepsCapturingWhenActivityIsInBackground() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val store = SecureStore(context)
        // Never replace a real person's existing profile or evaluation history.
        assumeTrue(store.profile() == null && store.read("evaluations") == null)
        val originalConfig = ProtectionRepository(store).config()
        assumeTrue(originalConfig.voice)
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
                // Exercise the same native method used by the configuration switch.
                val latch = java.util.concurrent.CountDownLatch(1)
                var failure: String? = null
                val promise = java.lang.reflect.Proxy.newProxyInstance(
                    com.facebook.react.bridge.Promise::class.java.classLoader,
                    arrayOf(com.facebook.react.bridge.Promise::class.java)
                ) { _, method, args ->
                    if (method.name == "reject") failure = args?.joinToString()
                    if (method.name == "resolve" || method.name == "reject") latch.countDown()
                    null
                } as com.facebook.react.bridge.Promise
                val module = SiModule(checkNotNull(SiRuntime.react.get()))
                try {
                    module.setProtectionEnabled("voice", false, promise)
                    assertTrue(latch.await(20, java.util.concurrent.TimeUnit.SECONDS))
                    assertNull(failure)
                    assertFalse(ProtectionRepository(store).config().voice)
                    assertEquals("stopped", SiRuntime.state)
                } finally { module.invalidate() }
            }
        } finally {
            SiService.stopAndWait()
            store.deleteAll()
            ProtectionRepository(store).save(originalConfig)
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
