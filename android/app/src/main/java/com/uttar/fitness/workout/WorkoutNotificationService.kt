package com.uttar.fitness.workout

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.SystemClock
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.uttar.fitness.MainActivity
import com.uttar.fitness.R
import kotlin.math.ceil
import kotlin.math.max

/**
 * Foreground service that keeps an ongoing workout notification alive while
 * the phone is locked. It uses the system Chronometer as the timer, which is
 * native and continues without the web layer running.
 */
class WorkoutNotificationService : Service() {

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onDestroy() {
        clearState()
        super.onDestroy()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            clearState()
            stopForegroundCompat()
            stopSelf()
            return START_NOT_STICKY
        }

        if (intent != null) {
            saveState(intent)
        } else if (!hasState()) {
            stopSelf()
            return START_NOT_STICKY
        }

        val notification = buildNotification()
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
            } else {
                startForeground(NOTIFICATION_ID, notification)
            }
        } catch (_: Exception) {
            stopSelf()
            return START_NOT_STICKY
        }
        return START_STICKY
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Active workout",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Live workout timer and current exercise"
            lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            setShowBadge(false)
        }
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        val prefs = getSharedPreferences(PREFS, MODE_PRIVATE)
        val workoutTitle = prefs.getString("workoutTitle", "Workout") ?: "Workout"
        val exerciseName = prefs.getString("exerciseName", "Workout") ?: "Workout"
        val detail = prefs.getString("detail", "") ?: ""
        val phase = prefs.getString("phase", "work") ?: "work"
        val isPaused = prefs.getBoolean("isPaused", false)
        val timerMode = prefs.getString("timerMode", "countdown") ?: "countdown"
        val timerSeconds = prefs.getFloat("timerSeconds", 0f).toDouble()

        val now = SystemClock.elapsedRealtime()
        val running = !isPaused
        val countDown = timerMode == "countdown"
        val base: Long = if (countDown) {
            now + max(0L, (timerSeconds * 1000).toLong())
        } else {
            now - max(0L, (timerSeconds * 1000).toLong())
        }

        val stateLabel = when {
            isPaused -> "Paused · ${formatSeconds(timerSeconds)}"
            phase == "rest" -> "Rest"
            phase == "transition" -> "Up next"
            phase == "prepare" -> "Get ready"
            else -> detail
        }
        val contentText = if (isPaused) {
            listOf(detail, stateLabel).filter { it.isNotBlank() }.joinToString(" · ")
        } else {
            detail.ifBlank { stateLabel }
        }

        val launchIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val pauseActionIntent = PendingIntent.getActivity(
            this,
            10,
            Intent(Intent.ACTION_VIEW, android.net.Uri.parse("xfit://workout-action?action=toggle_pause"), this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val nextActionIntent = PendingIntent.getActivity(
            this,
            11,
            Intent(Intent.ACTION_VIEW, android.net.Uri.parse("xfit://workout-action?action=complete"), this, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val builder = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_notification)
            .setContentTitle(exerciseName)
            .setContentText(contentText)
            .setSubText(workoutTitle)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setShowWhen(running)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(0, if (isPaused) "Resume" else "Pause", pauseActionIntent)
            .addAction(0, if (phase == "rest" || phase == "transition") "Skip" else "Done", nextActionIntent)

        if (running) {
            builder.setUsesChronometer(true)
                .setChronometerCountDown(countDown)
                .setWhen(base)
        } else {
            builder.setUsesChronometer(false)
        }
        return builder.build()
    }

    private fun formatSeconds(seconds: Double): String {
        val total = max(0, ceil(seconds).toInt())
        val hours = total / 3600
        val minutes = (total % 3600) / 60
        val secs = total % 60
        return if (hours > 0) String.format("%d:%02d:%02d", hours, minutes, secs)
        else String.format("%d:%02d", minutes, secs)
    }

    private fun saveState(intent: Intent) {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
            .putString("workoutTitle", intent.getStringExtra("workoutTitle") ?: "Workout")
            .putString("exerciseName", intent.getStringExtra("exerciseName") ?: "Workout")
            .putString("detail", intent.getStringExtra("detail") ?: "")
            .putString("phase", intent.getStringExtra("phase") ?: "work")
            .putBoolean("isPaused", intent.getBooleanExtra("isPaused", false))
            .putString("timerMode", intent.getStringExtra("timerMode") ?: "countdown")
            .putFloat("timerSeconds", (intent.getDoubleExtra("timerSeconds", 0.0)).toFloat())
            .apply()
    }

    private fun hasState(): Boolean {
        return getSharedPreferences(PREFS, MODE_PRIVATE).contains("exerciseName")
    }

    private fun clearState() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().clear().apply()
    }

    private fun stopForegroundCompat() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
    }

    companion object {
        const val ACTION_START = "com.uttar.fitness.workout.START"
        const val ACTION_UPDATE = "com.uttar.fitness.workout.UPDATE"
        const val ACTION_STOP = "com.uttar.fitness.workout.STOP"
        const val CHANNEL_ID = "workout_live_activity"
        const val NOTIFICATION_ID = 7411
        const val PREFS = "workout_live_activity_state"

        fun notificationsEnabled(context: Context): Boolean =
            NotificationManagerCompat.from(context).areNotificationsEnabled()
    }
}
