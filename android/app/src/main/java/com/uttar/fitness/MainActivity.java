package com.uttar.fitness;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.uttar.fitness.focus.UttarFocusGuardPlugin;

// Edge-to-edge and window insets are handled by Capacitor's SystemBars
// plugin (capacitor.config.json: insetsHandling "css"). Do not call
// EdgeToEdge.enable() here: both register an OnApplyWindowInsetsListener
// on the decor view and the second registration silently wins, which
// left the status bar painted over the app with ghost icons.
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(UttarFocusGuardPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
