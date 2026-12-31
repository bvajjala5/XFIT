package com.uttar.fitness.focus

import android.content.Intent
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.uttar.fitness.MainActivity

/**
 * Full-screen lock gate shown over the Recents screen while a Focus
 * session is active.
 *
 * The service overlay (TYPE_APPLICATION_OVERLAY) covers the locked app
 * itself but cannot draw over SystemUI's Recents activity, so without
 * this activity the locked app's task card (and its contents) stays
 * visible — and tappable-looking — in the overview. The guard service
 * starts this activity whenever SystemUI comes to the front during a
 * session; its own task (excluded from Recents) then sits in front.
 */
class FocusLockActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.enableEdgeToEdge(window)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        lockTaskId = this.taskId
        val root = FocusLockView.build(
            this,
            onOpenCheckIn = {
                val open = Intent(this, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
                    putExtra(MainActivity.EXTRA_OPEN_FOCUS, true)
                }
                try {
                    startActivity(open)
                } catch (_: Exception) {
                    // The guard re-raises the overlay/lock as needed.
                }
                finish()
            },
            onEmergencyUnlock = {
                FocusGuardPrefs.stopSession(this)
                try {
                    stopService(Intent(this, FocusGuardService::class.java))
                } catch (_: Exception) {
                }
                finish()
            },
        )
        // Keep the lock controls clear of the status/navigation bars and cutout
        // now that the activity draws edge-to-edge on every Android version.
        val basePadding = (32 * resources.displayMetrics.density).toInt()
        ViewCompat.setOnApplyWindowInsetsListener(root) { view, insets ->
            val bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
            )
            view.setPadding(
                basePadding + bars.left,
                basePadding + bars.top,
                basePadding + bars.right,
                basePadding + bars.bottom,
            )
            insets
        }
        setContentView(root)
        ViewCompat.requestApplyInsets(root)
    }

    override fun onResume() {
        super.onResume()
        currentInstance = this
        isResumed = true
        lockTaskId = this.taskId
        if (!FocusGuardPrefs.isLockedNow(this)) {
            finish()
        }
    }

    override fun onPause() {
        isResumed = false
        super.onPause()
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        // Back must not drop the user onto the gated app underneath.
    }

    override fun onDestroy() {
        if (currentInstance === this) currentInstance = null
        isResumed = false
        super.onDestroy()
    }

    companion object {
        @Volatile
        var isResumed: Boolean = false

        @Volatile
        var lockTaskId: Int = -1

        @Volatile
        var currentInstance: FocusLockActivity? = null

        /** Dismisses the lock gate (service-side: Home route / session end). */
        fun dismissFromService() {
            val activity = currentInstance ?: return
            activity.runOnUiThread { activity.finish() }
        }
    }
}
