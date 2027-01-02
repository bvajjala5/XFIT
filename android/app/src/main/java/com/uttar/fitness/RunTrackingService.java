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
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

import org.json.JSONObject;

import java.util.Locale;

/**
 * Foreground location service that owns run tracking state. It receives GPS updates,
 * computes distance/pace/calories/elapsed using the same rules as the web tracker,
 * persists state, and emits updates to the Capacitor plugin.
 */
public class RunTrackingService extends Service implements LocationListener {
    public static final String ACTION_START = "com.uttar.fitness.run.START";
    public static final String ACTION_PAUSE = "com.uttar.fitness.run.PAUSE";
    public static final String ACTION_RESUME = "com.uttar.fitness.run.RESUME";
    public static final String ACTION_STOP = "com.uttar.fitness.run.STOP";
    public static final String ACTION_UPDATE = "com.uttar.fitness.run.UPDATE";
    public static final String EXTRA_WEIGHT_KG = "weightKg";
    public static final String EXTRA_PROFILE_FACTOR = "profileFactor";

    private static final String CHANNEL_ID = "uttar_run_tracking";
    private static final int NOTIFICATION_ID = 42041;
    private static final String PREFS = "uttar_run_tracking";
    private static final String KEY_STATE = "state_json";

    private static final double RUN_MET = 10.0;
    private static final double REST_MET = 1.5;
    private static final double RUN_REST_FRACTION = 0.02;
    private static final double EFFECTIVE_RUN_MET = RUN_MET * (1 - RUN_REST_FRACTION) + REST_MET * RUN_REST_FRACTION; // 9.83

    private LocationManager locationManager;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable ticker = new Runnable() {
        @Override public void run() {
            if (!"running".equals(status)) return;
            tick();
            handler.postDelayed(this, 1000);
        }
    };

    // State
    private static String status = "idle"; // idle|running|paused
    private static long startEpochMs = 0;
    private static long accumulatedActiveMs = 0;
    private static long lastResumeEpochMs = 0;
    private static double distanceMeters = 0;
    private static int elapsedSeconds = 0;
    private static int calories = 0;
    private static double currentPaceMinPerKm = 0; // min/km, 0 = unknown
    private static double weightKg = 75.0;
    private static double profileFactor = 1.0;
    private static long lastFixEpochMs = 0;

    // last accepted point
    private static boolean hasLastPoint = false;
    private static double lastLat = 0, lastLng = 0;
    private static long lastTimestamp = 0;
    private static double lastAccuracy = 0;
    private static boolean segmentStart = true;

    // rolling pace window
    private static final double[] winMeters = new double[60];
    private static final long[] winTs = new long[60];
    private static final boolean[] winSegStart = new boolean[60];
    private static int winSize = 0;

    @Override
    public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        restoreState();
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
        if (ACTION_PAUSE.equals(action)) {
            pauseTracking();
            return START_STICKY;
        }
        if (ACTION_RESUME.equals(action)) {
            startForeground(NOTIFICATION_ID, buildNotification("Run in progress", notificationText()));
            resumeTracking();
            return START_STICKY;
        }
        if (ACTION_UPDATE.equals(action)) {
            updateNotification();
            return START_STICKY;
        }
        // START
        if (intent != null) {
            double w = intent.getDoubleExtra(EXTRA_WEIGHT_KG, weightKg);
            double pf = intent.getDoubleExtra(EXTRA_PROFILE_FACTOR, profileFactor);
            if (w > 0) weightKg = w;
            if (pf > 0) profileFactor = pf;
        }
        startForeground(NOTIFICATION_ID, buildNotification("Run in progress", "Starting GPS…"));
        beginTracking();
        return START_STICKY;
    }

    private void resetState() {
        startEpochMs = 0; accumulatedActiveMs = 0; lastResumeEpochMs = 0;
        distanceMeters = 0; elapsedSeconds = 0; calories = 0; currentPaceMinPerKm = 0;
        lastFixEpochMs = 0; hasLastPoint = false; lastLat = 0; lastLng = 0; lastTimestamp = 0; lastAccuracy = 0;
        segmentStart = true; winSize = 0;
    }

    private void beginTracking() {
        resetState();
        status = "running";
        startEpochMs = System.currentTimeMillis();
        lastResumeEpochMs = startEpochMs;
        persistState();
        requestLocationUpdates();
        handler.removeCallbacks(ticker);
        handler.postDelayed(ticker, 1000);
        emitState();
    }

    private void resumeTracking() {
        if ("running".equals(status)) return;
        status = "running";
        lastResumeEpochMs = System.currentTimeMillis();
        segmentStart = true;
        currentPaceMinPerKm = 0;
        persistState();
        requestLocationUpdates();
        handler.removeCallbacks(ticker);
        handler.postDelayed(ticker, 1000);
        updateNotification();
        emitState();
    }

    private void pauseTracking() {
        if (!"running".equals(status)) return;
        accumulatedActiveMs += Math.max(0, System.currentTimeMillis() - lastResumeEpochMs);
        lastResumeEpochMs = 0;
        elapsedSeconds = (int) (accumulatedActiveMs / 1000);
        status = "paused";
        currentPaceMinPerKm = 0;
        handler.removeCallbacks(ticker);
        removeLocationUpdates();
        persistState();
        updateNotification();
        emitState();
    }

    private void stopTracking() {
        if ("running".equals(status)) {
            accumulatedActiveMs += Math.max(0, System.currentTimeMillis() - lastResumeEpochMs);
            lastResumeEpochMs = 0;
            elapsedSeconds = (int) (accumulatedActiveMs / 1000);
        }
        status = "idle";
        currentPaceMinPerKm = 0;
        handler.removeCallbacks(ticker);
        removeLocationUpdates();
        persistState();
        emitState();
    }

    private void requestLocationUpdates() {
        try {
            if (locationManager == null) return;
            removeLocationUpdates();
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 2f, this, Looper.getMainLooper());
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 3000L, 5f, this, Looper.getMainLooper());
            }
            if (!locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)
                    && !locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 2000L, 2f, this, Looper.getMainLooper());
            }
        } catch (Exception ignored) {}
    }

    private void removeLocationUpdates() {
        try { if (locationManager != null) locationManager.removeUpdates(this); } catch (Exception ignored) {}
    }

    private void tick() {
        if (!"running".equals(status)) return;
        long now = System.currentTimeMillis();
        elapsedSeconds = (int) ((accumulatedActiveMs + Math.max(0, now - lastResumeEpochMs)) / 1000);
        calories = computeCalories(distanceMeters, elapsedSeconds);
        if (lastFixEpochMs > 0 && (now - lastFixEpochMs) > 15000) currentPaceMinPerKm = 0;
        persistState();
        updateNotification();
        emitState();
    }

    @Override
    public void onLocationChanged(Location loc) {
        if (loc == null || !"running".equals(status)) return;
        handleFix(loc.getLatitude(), loc.getLongitude(), loc.hasAccuracy() ? loc.getAccuracy() : -1,
                loc.getTime(), System.currentTimeMillis());
    }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onProviderDisabled(String provider) {}

    private synchronized void handleFix(double lat, double lng, double accuracy, long timestamp, long now) {
        if (accuracy < 0 || accuracy > 60 || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            lastFixEpochMs = now;
            persistState(); emitState();
            return;
        }
        if (hasLastPoint && timestamp <= lastTimestamp) return;
        int elapsed = (int) ((accumulatedActiveMs + Math.max(0, now - lastResumeEpochMs)) / 1000);

        if (segmentStart || !hasLastPoint) {
            acceptPoint(lat, lng, timestamp, accuracy, 0, true);
            segmentStart = false;
            lastFixEpochMs = now;
            currentPaceMinPerKm = 0;
            persistState(); emitState();
            return;
        }

        double meters = haversine(lastLat, lastLng, lat, lng);
        double seconds = (timestamp - lastTimestamp) / 1000.0;
        if (seconds <= 0) return;
        double prevAcc = lastAccuracy > 0 ? lastAccuracy : accuracy;
        double deadband = Math.max(3.0, Math.min(10.0, Math.min(accuracy, prevAcc) * 0.5));
        double speed = meters / seconds;
        if (meters < deadband || speed < 0.5 || speed > 18 || (meters > 80 && speed > 12)) {
            lastFixEpochMs = now; // fresh fix but filtered (stationary/drift)
            if (distanceMeters <= 0) currentPaceMinPerKm = 0;
            persistState(); emitState();
            return;
        }

        acceptPoint(lat, lng, timestamp, accuracy, meters, false);
        distanceMeters += meters;
        lastFixEpochMs = now;
        elapsedSeconds = elapsed;
        calories = computeCalories(distanceMeters, elapsedSeconds);
        currentPaceMinPerKm = paceFromWindow();
        persistState();
        updateNotification();
        emitState();
    }

    private void acceptPoint(double lat, double lng, long timestamp, double accuracy, double meters, boolean segStart) {
        lastLat = lat; lastLng = lng; lastTimestamp = timestamp; lastAccuracy = accuracy;
        hasLastPoint = true;
        if (winSize < winMeters.length) {
            winMeters[winSize] = meters; winTs[winSize] = timestamp; winSegStart[winSize] = segStart; winSize++;
        } else {
            for (int i = 1; i < winMeters.length; i++) { winMeters[i-1]=winMeters[i]; winTs[i-1]=winTs[i]; winSegStart[i-1]=winSegStart[i]; }
            winMeters[winMeters.length-1]=meters; winTs[winMeters.length-1]=timestamp; winSegStart[winMeters.length-1]=segStart;
        }
    }

    private double paceFromWindow() {
        if (winSize < 2) return 0;
        long endTs = winTs[winSize - 1];
        double meters = 0;
        long ms = 0;
        for (int i = winSize - 1; i > 0; i--) {
            if (winSegStart[i]) break;
            long age = endTs - winTs[i - 1];
            if (age > 20000) break;
            ms = age;
            meters += winMeters[i];
        }
        if (ms < 5000 || meters < 5) return 0;
        if (meters / (ms / 1000.0) < 0.5) return 0;
        return ms / (60.0 * meters); // min/km
    }

    private static double haversine(double lat1, double lon1, double lat2, double lon2) {
        double R = 6371000.0;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
    }

    private static int computeCalories(double distanceMeters, int elapsedSeconds) {
        if (distanceMeters <= 0 || elapsedSeconds <= 0) return 0;
        double minutes = elapsedSeconds / 60.0;
        double kcal = EFFECTIVE_RUN_MET * 3.5 * (weightKg * profileFactor) / 200.0 * minutes;
        if (!Double.isFinite(kcal) || kcal < 0) return 0;
        return (int) Math.round(Math.min(kcal, minutes * 25.0));
    }

    private String notificationText() {
        double km = distanceMeters / 1000.0;
        String dist = String.format(Locale.US, "%.2f km", km);
        int s = Math.max(0, elapsedSeconds);
        int h = s / 3600; int m = (s % 3600) / 60; int sec = s % 60;
        String time = h > 0 ? String.format(Locale.US, "%d:%02d:%02d", h, m, sec) : String.format(Locale.US, "%02d:%02d", m, sec);
        return dist + " • " + time + (calories > 0 ? " • " + calories + " kcal" : "");
    }

    private void updateNotification() {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        nm.notify(NOTIFICATION_ID, buildNotification("Run in progress", notificationText()));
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

    private void persistState() {
        try {
            JSONObject o = new JSONObject();
            o.put("status", status);
            o.put("distanceMeters", distanceMeters);
            o.put("elapsedSeconds", elapsedSeconds);
            o.put("calories", calories);
            o.put("currentPaceMinPerKm", currentPaceMinPerKm);
            o.put("lastFixEpochMs", lastFixEpochMs);
            o.put("startEpochMs", startEpochMs);
            o.put("running", "running".equals(status));
            o.put("paused", "paused".equals(status));
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_STATE, o.toString()).apply();
        } catch (Exception ignored) {}
    }

    private void restoreState() {
        try {
            String json = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_STATE, null);
            if (json == null) return;
            JSONObject o = new JSONObject(json);
            status = o.optString("status", "idle");
            distanceMeters = o.optDouble("distanceMeters", 0);
            elapsedSeconds = o.optInt("elapsedSeconds", 0);
            calories = o.optInt("calories", 0);
            currentPaceMinPerKm = o.optDouble("currentPaceMinPerKm", 0);
            lastFixEpochMs = o.optLong("lastFixEpochMs", 0);
            startEpochMs = o.optLong("startEpochMs", 0);
        } catch (Exception ignored) {}
    }

    public static String getStateJson(Context context) {
        String json = context.getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_STATE, null);
        if (json != null) return json;
        return "{\"status\":\"idle\",\"distanceMeters\":0,\"elapsedSeconds\":0,\"calories\":0,\"currentPaceMinPerKm\":0,\"lastFixEpochMs\":0,\"startEpochMs\":0,\"running\":false,\"paused\":false}";
    }

    public static void clearState(Context context) {
        status = "idle"; startEpochMs = 0; accumulatedActiveMs = 0; lastResumeEpochMs = 0;
        distanceMeters = 0; elapsedSeconds = 0; calories = 0; currentPaceMinPerKm = 0;
        lastFixEpochMs = 0; hasLastPoint = false; segmentStart = true; winSize = 0;
        context.getSharedPreferences(PREFS, MODE_PRIVATE).edit().remove(KEY_STATE).apply();
    }

    private void emitState() {
        RunTrackingPlugin.emitState(getStateJson(this));
        // also emit a location-like update for compatibility
        if (hasLastPoint) {
            RunTrackingPlugin.emitLocation(lastLat, lastLng, lastAccuracy, lastTimestamp);
        }
    }

    @Nullable @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onDestroy() {
        handler.removeCallbacks(ticker);
        removeLocationUpdates();
        super.onDestroy();
    }
}
