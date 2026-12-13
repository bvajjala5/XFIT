package com.uttar.fitness.focus

import android.app.AppOpsManager
import android.content.Context
import android.content.SharedPreferences
import android.os.Process

/**
 * On-device-only state for Focus Mode locking. Selected apps and session
 * state never leave the device: no Firestore, no analytics, no upload.
 * The web layer mirrors the selected-packages list in localStorage; this
 * store is the native mirror the service actually enforces.
 */
object FocusGuardPrefs {
    private const val NAME = "uttar_focus_guard"
    private const val KEY_PACKAGES = "locked_packages"
    private const val KEY_LABEL = "session_label"
    private const val KEY_ACTIVE = "session_active"
    private const val KEY_UNLOCK_UNTIL = "unlock_until_ms"

    private fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(NAME, Context.MODE_PRIVATE)

    fun hasUsageAccess(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager
            ?: return false
        val mode = appOps.checkOpNoThrow(
            AppOpsManager.OPSTR_GET_USAGE_STATS,
            Process.myUid(),
            context.packageName,
        )
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun hasOverlayAccess(context: Context): Boolean =
        android.provider.Settings.canDrawOverlays(context)

    fun lockedPackages(context: Context): Set<String> =
        prefs(context).getStringSet(KEY_PACKAGES, emptySet()) ?: emptySet()

    fun sessionLabel(context: Context): String =
        prefs(context).getString(KEY_LABEL, "") ?: ""

    fun isSessionActive(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ACTIVE, false)

    fun unlockUntilMs(context: Context): Long =
        prefs(context).getLong(KEY_UNLOCK_UNTIL, 0L)

    fun isLockedNow(context: Context): Boolean =
        isSessionActive(context) && System.currentTimeMillis() >= unlockUntilMs(context)

    fun armSession(context: Context, packages: Collection<String>, label: String) {
        prefs(context).edit()
            .putStringSet(KEY_PACKAGES, HashSet(packages))
            .putString(KEY_LABEL, label)
            .putBoolean(KEY_ACTIVE, true)
            .putLong(KEY_UNLOCK_UNTIL, 0L)
            .apply()
    }

    fun completeSession(context: Context, unlockWindowMinutes: Int) {
        // The session is over: clear ACTIVE so the guard cannot re-lock after
        // the unlock window elapses. Keep the timestamp for status/copy.
        val until = System.currentTimeMillis() + unlockWindowMinutes.coerceIn(0, 24 * 60) * 60_000L
        prefs(context).edit()
            .putBoolean(KEY_ACTIVE, false)
            .putLong(KEY_UNLOCK_UNTIL, until)
            .apply()
    }

    fun stopSession(context: Context) {
        prefs(context).edit()
            .putBoolean(KEY_ACTIVE, false)
            .putLong(KEY_UNLOCK_UNTIL, 0L)
            .apply()
    }
}
