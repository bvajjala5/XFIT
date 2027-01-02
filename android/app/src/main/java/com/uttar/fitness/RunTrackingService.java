package com.uttar.fitness;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.Looper;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Foreground location service for run tracking. Keeps GPS updates flowing when the
 * screen is off by owning a persistent notification (required for FGS type=location).
 * It persists raw points/state to SharedPreferences so the UI can restore state.
 * Distance/pace filtering is applied in JS; this service guarantees delivery.
 */
public class RunTrackingService extends Service implements LocationListener {
    public static final String ACTION_START = "com.uttar.fitness.run.START";
    public static final String ACTION_STOP = "com.uttar.fitness.run.STOP";
    public static final String ACTION_UPDATE = "com.uttar.fitness.run.UPDATE";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_TEXT = "text";

    private static final String CHANNEL_ID = "uttar_run_tracking";
    private static final int NOTIFICATION_ID = 42041;
    private static final String PREFS = "uttar_run_tracking";
    private static final String KEY_POINTS = "points_json";
    private static final String KEY_RUNNING = "running";

    private LocationManager locationManager;
    private boolean running = false;

    @Override
    public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? ACTION_START : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopTracking();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_UPDATE.equals(action)) {
            String title = intent.getStringExtra(EXTRA_TITLE);
            String text = intent.getStringExtra(EXTRA_TEXT);
            updateNotification(title != null ? title : "Run in progress", text != null ? text : "Tracking your route");
            return START_STICKY;
        }
        startForeground(NOTIFICATION_ID, buildNotification("Run in progress", "Tracking your route"));
        startTracking();
        return START_STICKY;
    }

    private void startTracking() {
        if (running) return;
        running = true;
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(KEY_RUNNING, true).apply();
        try {
            if (locationManager == null) return;
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 2f, this, Looper.getMainLooper());
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000L, 5f, this, Looper.getMainLooper());
            }
            // If neither explicitly enabled, still try GPS.
            if (!locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                    && !locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 2f, this, Looper.getMainLooper());
            }
        } catch (SecurityException ignored) {
            stopTracking();
        } catch (Exception ignored) {
            stopTracking();
        }
    }

    private void stopTracking() {
        running = false;
        try { if (locationManager != null) locationManager.removeUpdates(this); } catch (Exception ignored) {}
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean(KEY_RUNNING, false).apply();
    }

    @Override
    public void onLocationChanged(Location loc) {
        if (loc == null) return;
        persistPoint(loc);
        RunTrackingPlugin.emitLocation(loc);
        updateNotification("Run in progress", "Tracking your route");
    }

    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onProviderDisabled(String provider) {}

    private void persistPoint(Location loc) {
        try {
            JSONObject p = new JSONObject();
            p.put("lat", loc.getLatitude());
            p.put("lng", loc.getLongitude());
            p.put("accuracy", loc.hasAccuracy() ? (double) loc.getAccuracy() : JSONObject.NULL);
            p.put("altitude", loc.hasAltitude() ? loc.getAltitude() : JSONObject.NULL);
            p.put("speed", loc.hasSpeed() ? (double) loc.getSpeed() : JSONObject.NULL);
            p.put("timestamp", loc.getTime());
            android.content.SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            JSONArray arr;
            try { arr = new JSONArray(prefs.getString(KEY_POINTS, "[]")); } catch (Exception e) { arr = new JSONArray(); }
            arr.put(p);
            // keep last 5000 points max
            if (arr.length() > 5000) {
                JSONArray trimmed = new JSONArray();
                for (int i = arr.length() - 5000; i < arr.length(); i++) trimmed.put(arr.get(i));
                arr = trimmed;
            }
            prefs.edit().putString(KEY_POINTS, arr.toString()).apply();
        } catch (Exception ignored) {}
    }

    public static void clearStoredPoints(Context context) {
        context.getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_POINTS, "[]").putBoolean(KEY_RUNNING, false).apply();
    }

    public static String getStoredPointsJson(Context context) {
        return context.getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_POINTS, "[]");
    }

    public static boolean isRunning(Context context) {
        return context.getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean(KEY_RUNNING, false);
    }

    private void updateNotification(String title, String text) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        nm.notify(NOTIFICATION_ID, buildNotification(title, text));
    }

    private Notification buildNotification(String title, String text) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Run tracking", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Shows while Uttar tracks your run.");
            if (nm != null) nm.createNotificationChannel(ch);
        }
        Intent launch = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (launch == null) launch = new Intent(this, MainActivity.class);
        launch.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        launch.putExtra("openRun", true);
        PendingIntent pi = PendingIntent.getActivity(this, 100, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(text)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(pi)
                .setCategory(NotificationCompat.CATEGORY_WORKOUT)
                .build();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        stopTracking();
        super.onDestroy();
    }
}
