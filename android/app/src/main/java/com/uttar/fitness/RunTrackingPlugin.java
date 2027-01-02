package com.uttar.fitness;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

@CapacitorPlugin(
        name = "RunTracking",
        permissions = {
                @Permission(strings = { Manifest.permission.ACCESS_FINE_LOCATION }, alias = "location"),
                @Permission(strings = { Manifest.permission.ACCESS_COARSE_LOCATION }, alias = "coarseLocation")
        }
)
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

    public static void emitLocation(Location loc) {
        RunTrackingPlugin p = instance;
        if (p == null || loc == null) return;
        JSObject data = new JSObject();
        data.put("lat", loc.getLatitude());
        data.put("lng", loc.getLongitude());
        if (loc.hasAccuracy()) data.put("accuracy", loc.getAccuracy());
        if (loc.hasAltitude()) data.put("altitude", loc.getAltitude());
        if (loc.hasSpeed()) data.put("speed", loc.getSpeed());
        data.put("timestamp", loc.getTime());
        try { p.notifyListeners("locationUpdate", data); } catch (Exception ignored) {}
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        try {
            // Clear old points for a fresh run session.
            RunTrackingService.clearStoredPoints(ctx);
            Intent intent = new Intent(ctx, RunTrackingService.class);
            intent.setAction(RunTrackingService.ACTION_START);
            ContextCompat.startForegroundService(ctx, intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not start run tracking: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        try {
            Intent intent = new Intent(ctx, RunTrackingService.class);
            intent.setAction(RunTrackingService.ACTION_STOP);
            ctx.startService(intent);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not stop run tracking: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void updateNotification(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        try {
            Intent intent = new Intent(ctx, RunTrackingService.class);
            intent.setAction(RunTrackingService.ACTION_UPDATE);
            intent.putExtra(RunTrackingService.EXTRA_TITLE, call.getString("title", "Run in progress"));
            intent.putExtra(RunTrackingService.EXTRA_TEXT, call.getString("text", "Tracking your route"));
            ctx.startService(intent);
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) {
            call.reject("Could not update notification: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void getState(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        JSObject ret = new JSObject();
        ret.put("running", RunTrackingService.isRunning(ctx));
        ret.put("pointsJson", RunTrackingService.getStoredPointsJson(ctx));
        call.resolve(ret);
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Context ctx = getContext();
        if (ctx == null) { call.reject("No context"); return; }
        RunTrackingService.clearStoredPoints(ctx);
        call.resolve(new JSObject().put("ok", true));
    }
}
