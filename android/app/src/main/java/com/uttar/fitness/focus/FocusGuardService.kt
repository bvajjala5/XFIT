package com.uttar.fitness.focus

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.telephony.TelephonyManager
import androidx.core.app.NotificationCompat
import com.uttar.fitness.MainActivity

/**
 * Foreground service that watches the foreground app (UsageStats) while a
 * Focus session is armed and raises the lock screen over chosen apps.
 *
 * Skeleton notes (Gate C device testing will refine):
 * - Launching FocusLockActivity from a service is subject to Android 10+
 *   background-activity-start restrictions. The service is started from the
 *   foreground app at session start, which covers the common path; if the
 *   platform blocks the launch on some OEMs, the fallback is a
 *   SYSTEM_ALERT_WINDOW overlay (needs its own permission + Play review).
 * - Polling at 750 ms is a battery/UX compromise; UsageEvents compaction
 *   on some OEMs can delay detection by a few seconds.
 */
class FocusGuardService : Service() {
    private var workerThread: HandlerThread? = null
    private var handler: Handler? = null
    private var alwaysAllowed: Set<String> = emptySet()

    private val pollRunnable = object : Runnable {
        override fun run() {
            try {
                pollOnce()
            } catch (_: Exception) {
                // Never let the watcher die on a transient stats failure.
            }
            handler?.postDelayed(this, POLL_MS)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        alwaysAllowed = computeAlwaysAllowed()
        startForegroundCompat(buildNotification())
        workerThread = HandlerThread("focus-guard").also { it.start() }
        handler = Handler(workerThread!!.looper)
        handler?.post(pollRunnable)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return START_STICKY
    }

    override fun onDestroy() {
        handler?.removeCallbacks(pollRunnable)
        workerThread?.quitSafely()
        super.onDestroy()
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= 29) {
            startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(): Notification {
        val channelId = "focus_mode"
        val manager = getSystemService(NotificationManager::class.java)
        if (Build.VERSION.SDK_INT >= 26) {
            val channel = NotificationChannel(
                channelId,
                "Focus Mode",
                NotificationManager.IMPORTANCE_LOW,
            ).apply { description = "Shows while a Focus Mode session is locking your chosen apps." }
            manager.createNotificationChannel(channel)
        }
        val openApp = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        return NotificationCompat.Builder(this, channelId)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle("Focus Mode is on")
            .setContentText("Complete your activity in Uttar to unlock your apps.")
            .setOngoing(true)
            .setContentIntent(openApp)
            .build()
    }

    private fun computeAlwaysAllowed(): Set<String> {
        val allowed = mutableSetOf(
            packageName,
            "android",
            "com.android.systemui",
            "com.android.settings",
            FocusLockActivity::class.java.name,
        )
        // Default dialer (emergency calling must never be gated).
        try {
            val dialIntent = Intent(Intent.ACTION_DIAL)
            packageManager.resolveActivity(dialIntent, 0)?.activityInfo?.packageName?.let { allowed.add(it) }
        } catch (_: Exception) {
        }
        // Current home launcher (blocking the launcher would strand the user).
        try {
            val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            packageManager.resolveActivity(homeIntent, 0)?.activityInfo?.packageName?.let { allowed.add(it) }
        } catch (_: Exception) {
        }
        return allowed
    }

    private fun isCallActive(): Boolean {
        return try {
            val telephony = getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
            telephony?.callState != TelephonyManager.CALL_STATE_IDLE
        } catch (_: Exception) {
            false
        }
    }

    private fun foregroundPackage(): String? {
        val stats = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
        val now = System.currentTimeMillis()
        val events = stats.queryEvents(now - POLL_WINDOW_MS, now) ?: return null
        val event = UsageEvents.Event()
        var lastResumed: String? = null
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED) {
                lastResumed = event.packageName
            }
        }
        return lastResumed
    }

    private fun pollOnce() {
        if (!FocusGuardPrefs.isLockedNow(this)) return
        if (isCallActive()) return
        val foreground = foregroundPackage() ?: return
        if (foreground in alwaysAllowed) return
        if (foreground !in FocusGuardPrefs.lockedPackages(this)) return

        val intent = Intent(this, FocusLockActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            putExtra(FocusLockActivity.EXTRA_LABEL, FocusGuardPrefs.sessionLabel(this@FocusGuardService))
        }
        try {
            startActivity(intent)
        } catch (_: Exception) {
            // Background-start blocked on this OEM/build: the next poll
            // retries for as long as the locked app stays in front.
        }
    }

    companion object {
        private const val NOTIFICATION_ID = 4201
        private const val POLL_MS = 750L
        private const val POLL_WINDOW_MS = 3000L
    }
}
