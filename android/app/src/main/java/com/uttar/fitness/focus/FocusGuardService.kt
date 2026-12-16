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
import android.graphics.Color
import android.graphics.PixelFormat
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.net.Uri
import android.provider.Settings
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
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
    private var overlay: View? = null
    private var seenResumeEvent = false
    private var lastForeground: String? = null
    private var lastPermissionPromptAt = 0L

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
        // Current home launcher (blocking the launcher would strand the user).
        try {
            val homeIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            packageManager.resolveActivity(homeIntent, 0)?.activityInfo?.packageName?.let { allowed.add(it) }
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
        val locked = FocusGuardPrefs.lockedPackages(this)
        val lockedForeground = foreground != null && foreground != packageName &&
            foreground !in alwaysAllowed && foreground in locked
        // Secondary signal: a locked app was used within the last 2.5s but
        // its resume event has not flushed into the event stream yet (this
        // is the Recents-tap gap). Only consulted when the foreground is
        // unknown or SystemUI, never over a known-allowed app like the
        // launcher, so the overlay does not flash over Home.
        val recentLockedUse = (foreground == null || foreground == "com.android.systemui") &&
            recentLockedUse(locked)
        if (lockedForeground || recentLockedUse) {
            showOverlay()
            return
        }
        // Recents / notification shade: keep whatever overlay state we
        // have. Hiding here opened a bypass window \u2014 tapping the locked
        // app in Recents resumed it before the next stats poll could
        // re-raise the overlay, and the usage-stats event for that
        // resume can lag seconds behind the tap.
        if (foreground == null || foreground == "com.android.systemui") return
        hideOverlay()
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
            val view = buildOverlayView()
            val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            } else {
                WindowManager.LayoutParams.TYPE_PHONE
            }
            val params = WindowManager.LayoutParams(
                WindowManager.LayoutParams.MATCH_PARENT,
                WindowManager.LayoutParams.MATCH_PARENT,
                type,
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                    WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS or
                    WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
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
            } catch (_: Exception) {
                // Permission revoked or window rejected: fail open, never trap.
                overlay = null
            }
        }
    }

    private fun hideOverlay() {
        val view = overlay ?: return
        overlay = null
        mainHandler.post {
            try {
                (getSystemService(WINDOW_SERVICE) as? WindowManager)?.removeViewImmediate(view)
            } catch (_: Exception) {
            }
        }
    }

    private fun buildOverlayView(): View {
        val density = resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#141414"))
            setPadding(dp(32), dp(32), dp(32), dp(32))
            // Consume touches so the gated app cannot be used underneath.
            isClickable = true
            setOnTouchListener { _, _ -> true }
        }

        val logo = ImageView(this).apply {
            setImageResource(com.uttar.fitness.R.mipmap.ic_launcher)
            layoutParams = LinearLayout.LayoutParams(dp(64), dp(64)).apply {
                bottomMargin = dp(18)
            }
            contentDescription = "Uttar Fitness"
        }
        val title = TextView(this).apply {
            text = "Focus Mode is on"
            textSize = 26f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        }
        val label = FocusGuardPrefs.sessionLabel(this)
        val message = TextView(this).apply {
            text = if (label.isNotBlank()) {
                "Complete $label in Uttar to unlock your apps."
            } else {
                "Complete your activity in Uttar to unlock your apps."
            }
            textSize = 16f
            setTextColor(Color.parseColor("#C9C9C9"))
            gravity = Gravity.CENTER
            setPadding(0, dp(12), 0, dp(28))
        }
        val openButton = Button(this).apply {
            text = "Open focus check-in"
            setOnClickListener {
                hideOverlay()
                val open = Intent(this@FocusGuardService, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    putExtra(MainActivity.EXTRA_OPEN_FOCUS, true)
                }
                try {
                    startActivity(open)
                } catch (_: Exception) {
                    // The next poll re-raises the overlay.
                }
            }
        }
        val emergencyText = TextView(this).apply {
            text = "Emergency? Hold for 10 seconds to unlock"
            textSize = 13f
            setTextColor(Color.parseColor("#9A9A9A"))
            gravity = Gravity.CENTER
            setPadding(0, dp(20), 0, 0)
        }
        var holdStart = 0L
        var holding = false
        val holdTicker = object : Runnable {
            override fun run() {
                if (!holding) return
                val remaining = EMERGENCY_HOLD_MS - (System.currentTimeMillis() - holdStart)
                if (remaining <= 0) {
                    holding = false
                    emergencyUnlock()
                    return
                }
                emergencyText.text = "Emergency unlock — keep holding (${(remaining + 999) / 1000}s)"
                mainHandler.postDelayed(this, 120)
            }
        }
        emergencyText.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    holding = true
                    holdStart = System.currentTimeMillis()
                    mainHandler.post(holdTicker)
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    holding = false
                    mainHandler.removeCallbacks(holdTicker)
                    emergencyText.text = "Emergency? Hold for 10 seconds to unlock"
                    true
                }
                else -> false
            }
        }

        root.addView(logo)
        root.addView(title)
        root.addView(message)
        root.addView(openButton)
        root.addView(emergencyText)
        return root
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
