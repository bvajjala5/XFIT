package com.uttar.fitness;

import android.content.Context;
import android.content.Intent;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "RunTracking")
public class RunTrackingPlugin extends Plugin {
    private static RunTrackingPlugin instance;

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        super.handleOnDestroy();
    }

    public static void emitState(String json) {
        RunTrackingPlugin p = instance;
        if (p == null || json == null) return;
        try {
            JSObject data = new JSObject(json);
            p.notifyListeners("stateUpdate", data);
        } catch (Exception ignored) {}
    }

    public static void emitLocation(double lat, double lng, double accuracy, long timestamp) {
        RunTrackingPlugin p = instance;
        if (p == null) return;
        try {
            JSObject data = new JSObject();
            data.put("lat", lat);
            data.put("lng", lng);
            data.put("accuracy", accuracy);
            data.put("timestamp", timestamp);
            p.notifyListeners("locationUpdate", data);
        } catch (Exception ignored) {}
    }

    private void startServiceAction(String action, PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        try {
            Intent intent = new Intent(ctx, RunTrackingService.class);
            intent.setAction(action);
            if (call != null) {
                if (call.getData().has("weightKg")) intent.putExtra(RunTrackingService.EXTRA_WEIGHT_KG, call.getDouble("weightKg", 75.0));
                if (call.getData().has("profileFactor")) intent.putExtra(RunTrackingService.EXTRA_PROFILE_FACTOR, call.getDouble("profileFactor", 1.0));
            }
            ContextCompat.startForegroundService(ctx, intent);
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) {
            call.reject("Run tracking failed: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void start(PluginCall call) { startServiceAction(RunTrackingService.ACTION_START, call); }

    @PluginMethod
    public void pause(PluginCall call) { startServiceAction(RunTrackingService.ACTION_PAUSE, call); }

    @PluginMethod
    public void resume(PluginCall call) { startServiceAction(RunTrackingService.ACTION_RESUME, call); }

    @PluginMethod
    public void stop(PluginCall call) { startServiceAction(RunTrackingService.ACTION_STOP, call); }

    @PluginMethod
    public void updateNotification(PluginCall call) { startServiceAction(RunTrackingService.ACTION_UPDATE, call); }

    @PluginMethod
    public void getState(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        try {
            JSObject ret = new JSObject(RunTrackingService.getStateJson(ctx));
            call.resolve(ret);
        } catch (Exception e) {
            call.resolve(new JSObject().put("status", "idle"));
        }
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        RunTrackingService.clearState(ctx);
        call.resolve(new JSObject().put("ok", true));
    }
}
