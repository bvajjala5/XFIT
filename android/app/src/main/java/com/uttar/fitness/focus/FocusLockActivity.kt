package com.uttar.fitness.focus

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.uttar.fitness.MainActivity

/**
 * Full-screen gate shown over locked apps. It contains no camera and no
 * counting logic — verification always happens in the main app's existing
 * Focus Mode flow. Back exits to the launcher (where the guard service
 * will simply re-raise this screen if a locked app is opened again).
 */
class FocusLockActivity : Activity() {
    private val unlockReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            finish()
        }
    }
    private val handler = Handler(Looper.getMainLooper())
    private var emergencyText: TextView? = null
    private var holdStartMs = 0L
    private var holding = false

    private val holdTicker = object : Runnable {
        override fun run() {
            if (!holding) return
            val elapsed = System.currentTimeMillis() - holdStartMs
            val remaining = EMERGENCY_HOLD_MS - elapsed
            if (remaining <= 0) {
                emergencyUnlock()
                return
            }
            emergencyText?.text = "Emergency unlock — keep holding (${(remaining + 999) / 1000}s)"
            handler.postDelayed(this, 120)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (!FocusGuardPrefs.isLockedNow(this)) {
            finish()
            return
        }
        val label = intent.getStringExtra(EXTRA_LABEL).orEmpty()
        setContentView(buildContent(label))
        registerUnlockReceiver()
    }

    override fun onDestroy() {
        try {
            unregisterReceiver(unlockReceiver)
        } catch (_: Exception) {
        }
        handler.removeCallbacks(holdTicker)
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        moveTaskToBack(true)
    }

    private fun registerUnlockReceiver() {
        val filter = IntentFilter(ACTION_UNLOCK)
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(unlockReceiver, filter, RECEIVER_NOT_EXPORTED)
        } else {
            registerReceiver(unlockReceiver, filter)
        }
    }

    private fun buildContent(label: String): LinearLayout {
        val density = resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#141414"))
            setPadding(dp(32), dp(32), dp(32), dp(32))
        }

        val title = TextView(this).apply {
            text = "Focus Mode is on"
            textSize = 26f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        }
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
            text = "Open Uttar to complete activity"
            setOnClickListener {
                val open = Intent(this@FocusLockActivity, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                }
                startActivity(open)
            }
        }
        val emergencyTextView = TextView(this).apply {
            text = "Emergency? Hold for 10 seconds to unlock"
            textSize = 13f
            setTextColor(Color.parseColor("#9A9A9A"))
            gravity = Gravity.CENTER
            setPadding(0, dp(20), 0, 0)
        }
        emergencyText = emergencyTextView
        emergencyTextView.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    holding = true
                    holdStartMs = System.currentTimeMillis()
                    handler.post(holdTicker)
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    holding = false
                    handler.removeCallbacks(holdTicker)
                    emergencyTextView.text = "Emergency? Hold for 10 seconds to unlock"
                    true
                }
                else -> false
            }
        }

        root.addView(title)
        root.addView(message)
        root.addView(openButton)
        root.addView(emergencyTextView)
        return root
    }

    private fun emergencyUnlock() {
        holding = false
        FocusGuardPrefs.stopSession(this)
        val stop = Intent(this, FocusGuardService::class.java)
        stopService(stop)
        sendBroadcast(Intent(ACTION_UNLOCK).setPackage(packageName))
        finish()
    }

    companion object {
        const val EXTRA_LABEL = "focus_label"
        const val ACTION_UNLOCK = "com.uttar.fitness.focus.UNLOCK"
        private const val EMERGENCY_HOLD_MS = 10_000L
    }
}
