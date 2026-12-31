package com.uttar.fitness.workout

import android.content.Intent
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Native bridge for the ongoing workout notification (the Android equivalent
 * of an iOS Live Activity). The system Chronometer in the notification owns
 * the countdown/elapsed timer, so locking the phone does not freeze it.
 */
@CapacitorPlugin(name = "WorkoutLiveActivity")
class WorkoutLiveActivityPlugin : Plugin() {

    @PluginMethod
    fun isSupported(call: PluginCall) {
        call.resolve(
            JSObject()
                .put("supported", true)
                .put("enabled", WorkoutNotificationService.notificationsEnabled(context)),
        )
    }

    @PluginMethod
    fun start(call: PluginCall) = pushState(call, WorkoutNotificationService.ACTION_START)

    @PluginMethod
    fun update(call: PluginCall) = pushState(call, WorkoutNotificationService.ACTION_UPDATE)

    @PluginMethod
    fun end(call: PluginCall) {
        context.stopService(Intent(context, WorkoutNotificationService::class.java))
        call.resolve(JSObject().put("ended", true))
    }

    private fun pushState(call: PluginCall, action: String) {
        val exerciseName = call.getString("exerciseName").orEmpty()
        if (exerciseName.isBlank()) {
            call.reject("Missing workout activity state")
            return
        }
        val intent = Intent(context, WorkoutNotificationService::class.java).apply {
            this.action = action
            putExtra("workoutTitle", call.getString("workoutTitle", "Workout"))
            putExtra("exerciseName", exerciseName)
            putExtra("detail", call.getString("detail", ""))
            putExtra("phase", call.getString("phase", "work"))
            putExtra("isPaused", call.getBoolean("isPaused", false) == true)
            putExtra("timerMode", call.getString("timerMode", "countdown"))
            putExtra("timerSeconds", call.getDouble("timerSeconds", 0.0) ?: 0.0)
            putExtra("timerTotalSeconds", call.getDouble("timerTotalSeconds", 1.0) ?: 1.0)
            putExtra("exerciseIndex", call.getInt("exerciseIndex", 0) ?: 0)
            putExtra("exerciseCount", call.getInt("exerciseCount", 1) ?: 1)
            putExtra("setNumber", call.getInt("setNumber", 1) ?: 1)
            putExtra("setCount", call.getInt("setCount", 1) ?: 1)
        }
        ContextCompat.startForegroundService(context, intent)
        call.resolve(
            JSObject()
                .put("started", action == WorkoutNotificationService.ACTION_START)
                .put("updated", action == WorkoutNotificationService.ACTION_UPDATE)
                .put("supported", true),
        )
    }
}
