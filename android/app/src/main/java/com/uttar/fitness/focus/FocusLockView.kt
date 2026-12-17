package com.uttar.fitness.focus

import android.content.Context
import android.graphics.Color
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView

/**
 * The Focus Mode lock gate UI, shared by the service overlay window
 * (covers the locked app itself) and [FocusLockActivity] (covers the
 * Recents screen, which overlays cannot draw over).
 */
object FocusLockView {
    private const val EMERGENCY_HOLD_MS = 10_000L

    fun build(
        context: Context,
        onOpenCheckIn: () -> Unit,
        onEmergencyUnlock: () -> Unit,
    ): View {
        val density = context.resources.displayMetrics.density
        fun dp(value: Int) = (value * density).toInt()
        val mainHandler = Handler(Looper.getMainLooper())

        val root = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#141414"))
            setPadding(dp(32), dp(32), dp(32), dp(32))
            // Consume touches so the gated app cannot be used underneath.
            isClickable = true
            setOnTouchListener { _, _ -> true }
        }

        val logo = ImageView(context).apply {
            setImageResource(com.uttar.fitness.R.mipmap.ic_launcher)
            layoutParams = LinearLayout.LayoutParams(dp(64), dp(64)).apply {
                bottomMargin = dp(18)
            }
            contentDescription = "Uttar Fitness"
        }
        val title = TextView(context).apply {
            text = "Focus Mode is on"
            textSize = 26f
            setTextColor(Color.WHITE)
            gravity = Gravity.CENTER
        }
        val label = FocusGuardPrefs.sessionLabel(context)
        val message = TextView(context).apply {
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
        val openButton = Button(context).apply {
            text = "Open focus check-in"
            setOnClickListener { onOpenCheckIn() }
        }
        val emergencyText = TextView(context).apply {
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
                    onEmergencyUnlock()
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
}
