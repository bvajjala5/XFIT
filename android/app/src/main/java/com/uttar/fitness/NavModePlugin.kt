package com.uttar.fitness

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Reports the system navigation mode so the web layer can decide whether
 * to paint a solid strip behind the navigation bar (3-button phones: the
 * bar reads as one themed bar, Google-app style) or leave the gesture
 * area clean. config_navBarInteractionMode: 0 = 3-button, 1 = 2-button,
 * 2 = gesture (Android 10+).
 */
@CapacitorPlugin(name = "NavMode")
class NavModePlugin : Plugin() {

    @PluginMethod
    fun getNavMode(call: PluginCall) {
        val mode = try {
            val resId = context.resources.getIdentifier(
                "config_navBarInteractionMode", "integer", "android",
            )
            when (if (resId != 0) context.resources.getInteger(resId) else -1) {
                0 -> "buttons"
                1 -> "twoButtons"
                2 -> "gesture"
                else -> "unknown"
            }
        } catch (_: Exception) {
            "unknown"
        }
        call.resolve(JSObject().put("mode", mode))
    }
}
