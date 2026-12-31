package com.uttar.fitness.focus

import android.app.ActivityManager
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
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.net.Uri
import android.provider.Settings
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import com.uttar.fitness.MainActivity

/**
 * Foreground service that watches the foreground app (UsageStats) while a
 * Focus session is armed and shows a full-screen overlay over chosen apps.
 *
 * The overlay is used instead of an activity because Android 10+ blocks
 * background activity starts (verified on API 36: BAL_BLOCK). A
 * TYPE_APPLICATION_OVERLAY window is the supported way to gate another app
 * from a service; it needs the "Display over other apps" permission.
 *
 * Safety: the default dialer, the launcher, Settings, system UI, the active
 * call screen and Uttar Fitness itself are never gated. A 10-second hold on
 * the overlay ends the session (secondary escape hatch; emergency calling is
 * already reachable through the un-gated dialer).
 */
class FocusGuardService : Service() {
    private var workerThread: HandlerThread? = null
    private var handler: Handler? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var alwaysAllowed: Set<String> = emptySet()
    private var homePackages: Set<String> = emptySet()
    private var overlay: View? = null
    private var seenResumeEvent = false
    private var lastForeground: String? = null
    private var lastPermissionPromptAt = 0L
    @Volatile private var overlayShown = false
    @Volatile private var lockActivityShown = false
    private var lastLockLaunchAt = 0L
    private var exitSinceMs = 0L
    private var lastPollForeground: String? = null
    // Set when the user deliberately leaves the lock screen (Home):
    // suppress re-covering launcher/SystemUI until they next enter a
    // locked app, or recentLockedUse would instantly relaunch the gate.
    private var suppressExitCover = false
    private var lastResumedClass: String? = null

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
        // Always go foreground first: the service may be started with
        // startForegroundService(), and skipping this crashes the system
        // with ForegroundServiceDidNotStartInTime if a precondition is missing.
        startForegroundCompat(buildNotification())
        if (!Settings.canDrawOverlays(this)) {
            // Without overlay access the gate cannot be shown; do not leave a
            // pointless foreground notification running.
            stopSelf()
            return
        }
        alwaysAllowed = computeAlwaysAllowed()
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
        hideOverlay()
        super.onDestroy()
    }

    private fun startForegroundCompat(notification: Notification) {
        // SPECIAL_USE exists from API 34; older platforms ignore the manifest
        // subtype, so pass the explicit type only where it is defined.
        if (Build.VERSION.SDK_INT >= 34) {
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
            "com.android.phone",
            // In-call UI must never be covered (callState reads need
            // READ_PHONE_STATE, which this app intentionally does not hold).
            "com.android.incallui",
            "com.google.android.incallui",
            "com.android.server.telecom",
            "com.google.android.dialer",
            "com.android.dialer",
            "com.android.emergency",
        )
        // Default dialer (emergency calling must never be gated).
        try {
            val dialIntent = Intent(Intent.ACTION_DIAL)
            packageManager.resolveActivity(dialIntent, 0)?.activityInfo?.packageName?.let { allowed.add(it) }
        } catch (_: Exception) {
        }
        // Current home launcher(s) (blocking the launcher would strand
        // the user). resolveActivity can return a FallbackHome stub
        // instead of the real launcher, so collect every HOME candidate;
        // the set doubles as the "foreground is launcher/Recents host"
        // signal in pollOnce (Pixel hosts Recents in the launcher).
        try {
            val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            @Suppress("DEPRECATION")
            val homes = packageManager.queryIntentActivities(homeIntent, 0)
                .mapNotNull { it.activityInfo?.packageName }
                .toSet()
            allowed.addAll(homes)
            homePackages = homes
        } catch (_: Exception) {
        }
        return allowed
    }

    private fun foregroundPackage(): String? {
        val stats = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return null
        val now = System.currentTimeMillis()
        val events = stats.queryEvents(now - POLL_WINDOW_MS, now)
        var lastResumed: String? = null
        if (events != null) {
            val event = UsageEvents.Event()
            while (events.hasNextEvent()) {
                events.getNextEvent(event)
                if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED) {
                    lastResumed = event.packageName
                    lastResumedClass = event.className
                }
            }
        }
        if (lastResumed != null) {
            seenResumeEvent = true
            lastForeground = lastResumed
            return lastResumed
        }
        // No resume event inside the window. The interval-stats fallback is
        // only trustworthy before we have ever observed a resume (session
        // armed while the locked app was already in front); afterwards it
        // would resurrect stale "most recently used" apps over the launcher,
        // so keep reporting the last actually-observed foreground instead.
        if (seenResumeEvent) return lastForeground
        return try {
            @Suppress("DEPRECATION")
            stats.queryUsageStats(UsageStatsManager.INTERVAL_DAILY, now - FALLBACK_WINDOW_MS, now)
                ?.filter { it.lastTimeUsed in 1..now }
                ?.maxByOrNull { it.lastTimeUsed }
                ?.packageName
        } catch (_: Exception) {
            null
        }
    }

    private fun pollOnce() {
        if (!FocusGuardPrefs.isLockedNow(this)) {
            lockActivityShown = false
            suppressExitCover = false
            exitSinceMs = 0L
            FocusLockActivity.dismissFromService()
            hideOverlay()
            return
        }
        if (!Settings.canDrawOverlays(this)) {
            // Overlay permission revoked mid-session: fail closed by sending
            // the user to re-grant it (throttled), not by silently un-gating.
            val now = System.currentTimeMillis()
            if (now - lastPermissionPromptAt > 15000) {
                lastPermissionPromptAt = now
                try {
                    startActivity(
                        Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName"))
                            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                    )
                } catch (_: Exception) {
                }
            }
            return
        }
        val foreground = foregroundPackage()
        val previousForeground = lastPollForeground
        lastPollForeground = foreground
        val locked = FocusGuardPrefs.lockedPackages(this)
        val lockedForeground = foreground != null && foreground != packageName &&
            foreground !in alwaysAllowed && foreground in locked
        // Secondary signal: a locked app was used within the last 2.5s but
        // its resume event has not flushed into the event stream yet (this
        // is the Recents-tap gap). Only consulted when the foreground is
        // unknown or SystemUI, never over a known-allowed app like the
        // launcher, so the overlay does not flash over Home.
        // Recents and Home both resume the launcher (Pixel hosts Recents
        // in the launcher activity), so package-level foreground cannot
        // tell them apart. The locked app's lifecycle can: going Home
        // stops it within ~2s, while opening Recents only pauses it (the
        // task stays alive under the overview). `exitSinceMs` anchors the
        // current exit-from-a-locked-app so a STOPPED event at/after it
        // means the Home route.
        val launcherForeground = foreground != null && foreground in homePackages
        val systemUiForeground = foreground == null || foreground == "com.android.systemui" || launcherForeground
        val recentLockedUse = systemUiForeground && recentLockedUse(locked)
        if (lockedForeground) {
            suppressExitCover = false
            // Back inside the locked app: any exit episode is over, so the
            // next exit re-anchors (a stale anchor would misread the next
            // Recents visit as the Home route).
            exitSinceMs = 0L
            // The locked app resumed (possibly tapped from Recents):
            // cover it with the overlay, and bring the lock activity's
            // task back in front too if it was covering Recents before.
            if (lockActivityShown && !FocusLockActivity.isResumed) raiseLockActivity()
            showOverlay()
            return
        }
        // Recents / shade / Home while this session has gated an app.
        // An overlay window cannot draw over SystemUI or the Recents UI,
        // so the locked app's Recents card would show its contents bare.
        // Cover with the lock activity right away; if the locked app
        // then reports STOPPED, the user actually went Home (the
        // launcher must never be blocked) \u2014 dismiss the lock gate
        // and drop the overlay.
        if (systemUiForeground) {
            // The user left the lock screen itself for the launcher /
            // SystemUI (Home or Recents key while the lock gate was
            // front). Honour the exit: dismiss the gate instead of
            // trapping them over Home. Tapping the locked app's card
            // afterwards re-covers immediately (lockedForeground above).
            if (lockActivityShown && previousForeground == packageName) {
                lockActivityShown = false
                suppressExitCover = true
                exitSinceMs = 0L
                FocusLockActivity.dismissFromService()
                hideOverlay()
                return
            }
            if (!suppressExitCover && (overlayShown || lockActivityShown || recentLockedUse)) {
                if (exitSinceMs == 0L) exitSinceMs = System.currentTimeMillis()
                val stoppedAt = lastLockedEventMs(locked, UsageEvents.Event.ACTIVITY_STOPPED)
                if (stoppedAt >= exitSinceMs - 1000) {
                    exitSinceMs = 0L
                    lockActivityShown = false
                    FocusLockActivity.dismissFromService()
                    hideOverlay()
                } else {
                    showLockActivity()
                }
            }
            return
        }
        exitSinceMs = 0L
        if (foreground == packageName && FocusLockActivity.currentInstance == null) {
            lockActivityShown = false
        }
        hideOverlay()
    }

    /**
     * Brings the lock activity to the front over Recents/SystemUI. The
     * start is throttled; if Android blocks the background start (BAL),
     * the overlay remains as the fallback cover for the locked app and
     * the next poll retries.
     */
    private fun showLockActivity() {
        if (FocusLockActivity.isResumed) {
            lockActivityShown = true
            return
        }
        val now = System.currentTimeMillis()
        if (now - lastLockLaunchAt < 2000) return
        lastLockLaunchAt = now
        try {
            startActivity(
                Intent(this, FocusLockActivity::class.java).apply {
                    addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                            Intent.FLAG_ACTIVITY_SINGLE_TOP or
                            Intent.FLAG_ACTIVITY_CLEAR_TOP,
                    )
                },
            )
            lockActivityShown = true
        } catch (_: Exception) {
        }
    }

    private fun raiseLockActivity() {
        try {
            val id = FocusLockActivity.lockTaskId
            if (id > 0) {
                (getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager)
                    ?.moveTaskToFront(id, 0)
            }
        } catch (_: Exception) {
        }
    }

    /**
     * Latest STOPPED time (ms) for the activity that most recently resumed
     * for any locked package, or 0. Transient trampoline activities (e.g.
     * Chrome's document launcher) stop routinely while the real activity
     * keeps running and must not read as "went Home", so only a STOPPED
     * for the latest-resumed locked class, at/after that resume, counts.
     */
    private fun lastLockedEventMs(locked: Set<String>, eventType: Int): Long {
        if (locked.isEmpty()) return 0L
        val stats = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return 0L
        val now = System.currentTimeMillis()
        val events = try {
            stats.queryEvents(now - 30000, now)
        } catch (_: Exception) {
            null
        } ?: return 0L
        val resumeByClass = mutableMapOf<String, Long>()
        val stopEntries = mutableListOf<Pair<Long, String>>()
        val event = UsageEvents.Event()
        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            if (event.packageName !in locked) continue
            val cls = event.className ?: continue
            if (event.eventType == UsageEvents.Event.ACTIVITY_RESUMED) {
                val prev = resumeByClass[cls] ?: 0L
                if (event.timeStamp > prev) resumeByClass[cls] = event.timeStamp
            } else if (event.eventType == eventType) {
                stopEntries.add(event.timeStamp to cls)
            }
        }
        return stopEntries
            .filter { (time, cls) -> time >= (resumeByClass[cls] ?: Long.MAX_VALUE) }
            .maxOfOrNull { it.first } ?: 0L
    }

    private fun recentLockedUse(locked: Set<String>): Boolean {
        if (locked.isEmpty()) return false
        val stats = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return false
        val now = System.currentTimeMillis()
        return try {
            stats.queryUsageStats(UsageStatsManager.INTERVAL_BEST, now - 3000, now)
                ?.any { it.packageName in locked && it.lastTimeUsed > now - 2500 } ?: false
        } catch (_: Exception) {
            false
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Best-effort resurrection if the user swipes the app from Recents
        // mid-session; START_STICKY also covers system kills.
        try {
            val restart = Intent(this, FocusGuardService::class.java)
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(restart) else startService(restart)
        } catch (_: Exception) {
        }
        super.onTaskRemoved(rootIntent)
    }

    @Suppress("DEPRECATION")
    private fun showOverlay() {
        if (overlay != null) return
        mainHandler.post {
            if (overlay != null || !FocusGuardPrefs.isLockedNow(this)) return@post
            val windowManager = getSystemService(WINDOW_SERVICE) as? WindowManager ?: return@post
            val view = FocusLockView.build(
                this,
                onOpenCheckIn = {
                    hideOverlay()
                    val open = Intent(this, MainActivity::class.java).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                        putExtra(MainActivity.EXTRA_OPEN_FOCUS, true)
                    }
                    try {
                        startActivity(open)
                    } catch (_: Exception) {
                        // The next poll re-raises the overlay.
                    }
                },
                onEmergencyUnlock = { emergencyUnlock() },
            )
            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                WindowManager.LayoutParams.TYPE_PHONE
            }
            @Suppress("DEPRECATION")
            val legacyFullscreenFlags =
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                    WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                        WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                } else {
                    0
                }
            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                type,
                legacyFullscreenFlags or WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                PixelFormat.TRANSLUCENT,
            ).apply {
                gravity = Gravity.TOP or Gravity.START
                // Fill the entire display, including behind the system bars
                // and display cutout. Without this, the default fit-insets
                // (system bars) shrink the MATCH_PARENT frame by the nav-bar
                // inset, leaving a strip of the gated app showing at the
                // bottom (and top, on cutout devices).
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    layoutInDisplayCutoutMode =
                        WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    setFitInsetsTypes(0)
                    setFitInsetsSides(0)
                }
            }
            try {
                windowManager.addView(view, params)
                overlay = view
                overlayShown = true
            } catch (_: Exception) {
                // Permission revoked or window rejected: fail open, never trap.
                overlay = null
                overlayShown = false
            }
        }
    }

    private fun hideOverlay() {
        overlayShown = false
        val view = overlay ?: return
        overlay = null
        mainHandler.post {
            try {
                (getSystemService(WINDOW_SERVICE) as? WindowManager)?.removeViewImmediate(view)
            } catch (_: Exception) {
            }
        }
    }

    private fun emergencyUnlock() {
        FocusGuardPrefs.stopSession(this)
        hideOverlay()
        stopSelf()
    }

    companion object {
        private const val NOTIFICATION_ID = 4201
        private const val POLL_MS = 300L
        private const val POLL_WINDOW_MS = 15000L
        private const val FALLBACK_WINDOW_MS = 120_000L
        private const val EMERGENCY_HOLD_MS = 10_000L
    }
}
