package com.uttar.fitness;

import android.content.Intent;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.uttar.fitness.billing.UttarBillingPlugin;
import com.uttar.fitness.focus.UttarFocusGuardPlugin;
import com.uttar.fitness.workout.WorkoutLiveActivityPlugin;

// Edge-to-edge on Android 15+ and earlier versions. Window insets and
// safe-area CSS are handled by Capacitor's SystemBars plugin
// (capacitor.config.json: insetsHandling "css"). WindowCompat.enableEdgeToEdge
// configures the window for backward compatibility; SystemBars owns insets.
public class MainActivity extends BridgeActivity {
    // Set by the Focus lock overlay so "Open focus check-in" lands on the
    // check-in page instead of the home screen.
    public static final String EXTRA_OPEN_FOCUS = "com.uttar.fitness.OPEN_FOCUS";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UttarFocusGuardPlugin.class);
        registerPlugin(NavModePlugin.class);
        registerPlugin(WorkoutLiveActivityPlugin.class);
        registerPlugin(UttarBillingPlugin.class);
        registerPlugin(RunTrackingPlugin.class);
        super.onCreate(savedInstanceState);
        WindowCompat.enableEdgeToEdge(getWindow());
        getWindow().getDecorView().requestApplyInsets();
        openFocusIfRequested(getIntent());
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        openFocusIfRequested(intent);
    }

    private void openFocusIfRequested(Intent intent) {
        if (intent == null || !intent.getBooleanExtra(EXTRA_OPEN_FOCUS, false)) return;
        intent.removeExtra(EXTRA_OPEN_FOCUS);
        final Bridge bridge = getBridge();
        if (bridge == null || bridge.getWebView() == null) return;
        // Load the route directly. Capacitor's local server is in HTML5 mode,
        // so /focus serves index.html and the router renders the check-in.
        bridge.getWebView().post(() -> {
            String localUrl = bridge.getLocalUrl();
            if (localUrl == null) return;
            bridge.getWebView().loadUrl(localUrl + "/focus");
        });
    }
}
