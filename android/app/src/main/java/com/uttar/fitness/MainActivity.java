package com.uttar.fitness;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.uttar.fitness.focus.UttarFocusGuardPlugin;
import com.uttar.fitness.workout.WorkoutLiveActivityPlugin;

// Edge-to-edge and window insets are handled by Capacitor's SystemBars
// plugin (capacitor.config.json: insetsHandling "css"). Do not call
// EdgeToEdge.enable() here: both register an OnApplyWindowInsetsListener
// on the decor view and the second registration silently wins, which
// left the status bar painted over the app with ghost icons.
public class MainActivity extends BridgeActivity {
    // Set by the Focus lock overlay so "Open focus check-in" lands on the
    // check-in page instead of the home screen.
    public static final String EXTRA_OPEN_FOCUS = "com.uttar.fitness.OPEN_FOCUS";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UttarFocusGuardPlugin.class);
        registerPlugin(NavModePlugin.class);
        registerPlugin(WorkoutLiveActivityPlugin.class);
        super.onCreate(savedInstanceState);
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
