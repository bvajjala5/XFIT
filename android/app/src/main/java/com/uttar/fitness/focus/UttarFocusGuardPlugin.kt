package com.uttar.fitness.focus

import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * Capacitor bridge for Focus Mode locking (Android-only, skeleton).
 * Selections and session state stay on-device in FocusGuardPrefs.
 */
@CapacitorPlugin(name = "UttarFocusGuard")
class UttarFocusGuardPlugin : Plugin() {

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val ret = JSObject()
        ret.put("usageAccessGranted", FocusGuardPrefs.hasUsageAccess(context))
        ret.put("overlayAccessGranted", FocusGuardPrefs.hasOverlayAccess(context))
        ret.put("locking", FocusGuardPrefs.isSessionActive(context))
        val packages = JSArray()
        FocusGuardPrefs.lockedPackages(context).forEach { packages.put(it) }
        ret.put("lockedPackages", packages)
        ret.put("unlockUntil", FocusGuardPrefs.unlockUntilMs(context))
        call.resolve(ret)
    }

    @PluginMethod
    fun openUsageAccessSettings(call: PluginCall) {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        call.resolve(JSObject().put("opened", true))
    }

    @PluginMethod
    fun openOverlaySettings(call: PluginCall) {
        // "Display over other apps": draws the full-screen lock over the
        // chosen apps (an activity cannot be started from the background on
        // Android 10+). Scoped to this package.
        val intent = Intent(
            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
            Uri.parse("package:${context.packageName}"),
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            context.startActivity(intent)
            call.resolve(JSObject().put("opened", true))
        } catch (_: Exception) {
            call.resolve(JSObject().put("opened", false))
        }
    }

    @PluginMethod
    fun listLaunchableApps(call: PluginCall) {
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        @Suppress("DEPRECATION")
        val resolved = context.packageManager.queryIntentActivities(intent, PackageManager.MATCH_ALL)
        val byPackage = LinkedHashMap<String, String>()
        for (info in resolved) {
            val pkg = info.activityInfo.packageName
            if (pkg == context.packageName) continue
            if (!byPackage.containsKey(pkg)) {
                byPackage[pkg] = info.loadLabel(context.packageManager).toString()
            }
        }
        val apps = JSArray()
        byPackage.entries
            .sortedBy { it.value.lowercase() }
            .take(MAX_APPS)
            .forEach { (pkg, label) ->
                val entry = JSObject()
                entry.put("packageName", pkg)
                entry.put("label", label)
                apps.put(entry)
            }
        call.resolve(JSObject().put("apps", apps))
    }

    @PluginMethod
    fun startLocking(call: PluginCall) {
        val raw = call.getArray("packages") ?: run {
            call.resolve(JSObject().put("started", false).put("reason", "no_packages"))
            return
        }
        val packages = ArrayList<String>()
        for (i in 0 until raw.length()) {
            val pkg = raw.optString(i).trim()
            if (pkg.isNotEmpty() && pkg.length <= 200) packages.add(pkg)
        }
        if (packages.isEmpty()) {
            call.resolve(JSObject().put("started", false).put("reason", "no_packages"))
            return
        }
        if (!FocusGuardPrefs.hasUsageAccess(context)) {
            call.resolve(JSObject().put("started", false).put("reason", "no_usage_access"))
            return
        }
        if (!FocusGuardPrefs.hasOverlayAccess(context)) {
            call.resolve(JSObject().put("started", false).put("reason", "no_overlay_access"))
            return
        }
        val label = call.getString("label", "") ?: ""
        val unlockMinutes = call.getInt("unlockWindowMinutes", 60) ?: 60
        FocusGuardPrefs.armSession(context, packages, label)
        val serviceIntent = Intent(context, FocusGuardService::class.java)
        ContextCompat.startForegroundService(context, serviceIntent)
        call.resolve(
            JSObject()
                .put("started", true)
                .put("unlockWindowMinutes", unlockMinutes.coerceIn(0, 24 * 60)),
        )
    }

    @PluginMethod
    fun stopLocking(call: PluginCall) {
        FocusGuardPrefs.stopSession(context)
        context.stopService(Intent(context, FocusGuardService::class.java))
        call.resolve(JSObject().put("stopped", true))
    }

    @PluginMethod
    fun completeSession(call: PluginCall) {
        val unlockMinutes = call.getInt("unlockWindowMinutes", 60) ?: 60
        FocusGuardPrefs.completeSession(context, unlockMinutes)
        // Session ended: stop polling and drop the ongoing notification. The
        // service removes its overlay in onDestroy.
        context.stopService(Intent(context, FocusGuardService::class.java))
        call.resolve(
            JSObject()
                .put("unlockedUntil", FocusGuardPrefs.unlockUntilMs(context)),
        )
    }

    companion object {
        private const val MAX_APPS = 300
    }
}
