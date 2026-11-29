package com.silentguardian.si

import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONObject
import java.lang.ref.WeakReference

object SiRuntime {
    @Volatile var state = "stopped"
    @Volatile var message = "La escucha está detenida"
    @Volatile var lastResult: JSONObject? = null
    @Volatile var lastVoice: JSONObject? = null
    @Volatile var audioSamplesCaptured: Long = 0
    @Volatile var activeEmergencyId: String? = null
    @Volatile var chunksUploaded: Int = 0
    @Volatile var lastAlertError: String? = null
    var react = WeakReference<ReactApplicationContext>(null)

    @Synchronized fun status(value: String, detail: String) {
        state = value; message = detail
        emit("SiStatus", JSONObject().put("state", value).put("message", detail))
    }

    @Synchronized fun updateEmergency(emergencyId: String?, chunks: Int = chunksUploaded, error: String? = null) {
        activeEmergencyId = emergencyId
        chunksUploaded = if (emergencyId == null) 0 else chunks
        lastAlertError = error
        emit(
            "SiStatus",
            JSONObject()
                .put("state", state)
                .put("message", message)
                .put("activeEmergencyId", emergencyId ?: JSONObject.NULL)
                .put("chunksUploaded", chunksUploaded),
        )
    }

    fun emit(event: String, value: JSONObject) {
        val context = react.get() ?: return
        if (context.hasActiveReactInstance()) context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(event, value.toString())
    }
}
