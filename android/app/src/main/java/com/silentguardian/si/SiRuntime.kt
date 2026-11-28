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
    var react = WeakReference<ReactApplicationContext>(null)
    @Synchronized fun status(value: String, detail: String) {
        state = value; message = detail
        emit("SiStatus", JSONObject().put("state", value).put("message", detail))
    }
    fun emit(event: String, value: JSONObject) {
        val context = react.get() ?: return
        if (context.hasActiveReactInstance()) context.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit(event, value.toString())
    }
}
