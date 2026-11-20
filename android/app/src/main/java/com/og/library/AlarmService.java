package com.og.library;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

import com.capacitorjs.plugins.localnotifications.LocalNotification;
import com.capacitorjs.plugins.localnotifications.LocalNotificationManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.util.Date;
import java.util.Map;

public class AlarmService extends Service {
    static final String ACTION_START = "com.og.library.action.START_ALARM";
    static final String ACTION_STOP = "com.og.library.action.STOP_ALARM";
    static final String EXTRA_ID = "com.og.library.extra.ALARM_ID";
    static final String EXTRA_URI = "com.og.library.extra.ALARM_URI";
    static final String EXTRA_TITLE = "com.og.library.extra.ALARM_TITLE";

    private static final String CHANNEL_ID = "og-alarms";
    private static final String PREFS = "og_alarm";
    private static final String KEY_VOLUME = "saved_volume";
    private static final int ALARM_NOTIFICATION_ID = 0x4c41;
    private static final long ESCALATION_MS = 15_000L;
    private static final long SWELL_CYCLE_MS = 3_000L;
    private static final long TICK_MS = 250L;
    static final long AUTO_STOP_MS = 10 * 60_000L;
    private static final int VOLUME_STEPS = 10;

    private static boolean sounding = false;

    private MediaPlayer player;
    private AudioFocusRequest focusRequest;
    private AudioManager audioManager;
    private Handler handler;
    private int maxVolume;
    private long startedAt;
    private String currentId;
    private String currentUri;
    private String currentTitle;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (!sounding) return;
            long elapsed = System.currentTimeMillis() - startedAt;
            float gain = volumeSteps(elapsed) * patternGain(elapsed);
            if (player != null) {
                try {
                    player.setVolume(gain, gain);
                } catch (IllegalStateException ignored) {
                }
            }
            handler.postDelayed(this, TICK_MS);
        }
    };

    private final Runnable autoStop = () -> {
        stopAlarm();
        stopSelf();
    };

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        handler = new Handler(Looper.getMainLooper());
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopAlarm();
            stopSelf();
            return START_NOT_STICKY;
        }
        startAlarm(
            intent.getStringExtra(EXTRA_ID),
            intent.getStringExtra(EXTRA_URI),
            intent.getStringExtra(EXTRA_TITLE)
        );
        return START_NOT_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        releasePlayer();
        abandonAudioFocus();
        super.onDestroy();
    }

    private void startAlarm(String id, String uri, String title) {
        if (sounding) return;
        currentId = id;
        currentUri = uri;
        currentTitle = title;
        startedAt = System.currentTimeMillis();
        maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM);
        if (maxVolume <= 0) maxVolume = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        saveVolume();
        audioManager.setStreamVolume(AudioManager.STREAM_ALARM, maxVolume, 0);
        requestAudioFocus();
        sounding = true;
        try {
            startForegroundCompat(buildNotification());
        } catch (Exception exception) {
            stopAlarm();
            stopSelf();
            return;
        }
        startPlayback(uri);
        handler.post(tick);
        handler.postDelayed(autoStop, AUTO_STOP_MS);
    }

    private void stopAlarm() {
        sounding = false;
        handler.removeCallbacksAndMessages(null);
        releasePlayer();
        abandonAudioFocus();
        restoreVolume();
        stopForeground(STOP_FOREGROUND_REMOVE);
    }

    private void startPlayback(String uri) {
        Uri sound = resolveSoundUri(uri);
        if (sound == null) return;
        try {
            player = new MediaPlayer();
            player.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build());
            player.setDataSource(this, sound);
            player.setLooping(true);
            player.setVolume(0f, 0f);
            player.setOnPreparedListener(prepared -> prepared.start());
            player.setOnErrorListener((mediaPlayer, what, extra) -> {
                stopAlarm();
                stopSelf();
                return true;
            });
            player.prepareAsync();
        } catch (Exception exception) {
            releasePlayer();
        }
    }

    private Uri resolveSoundUri(String uri) {
        if (uri != null && !uri.isEmpty() && !"none".equals(uri)) return Uri.parse(uri);
        if ("none".equals(uri)) return null;
        Uri fallback = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (fallback == null) fallback = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        if (fallback == null) fallback = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        return fallback;
    }

    private void releasePlayer() {
        if (player == null) return;
        try {
            if (player.isPlaying()) player.stop();
        } catch (IllegalStateException ignored) {
        }
        player.release();
        player = null;
    }

    private void requestAudioFocus() {
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ALARM)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attributes)
                .build();
            audioManager.requestAudioFocus(focusRequest);
        } else {
            audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN);
        }
    }

    private void abandonAudioFocus() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (focusRequest != null) {
                audioManager.abandonAudioFocusRequest(focusRequest);
                focusRequest = null;
            }
        } else {
            audioManager.abandonAudioFocus(null);
        }
    }

    private void saveVolume() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        if (!prefs.contains(KEY_VOLUME)) {
            prefs.edit().putInt(KEY_VOLUME, audioManager.getStreamVolume(AudioManager.STREAM_ALARM)).apply();
        }
    }

    private void restoreVolume() {
        SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
        int saved = prefs.getInt(KEY_VOLUME, -1);
        if (saved < 0) return;
        int max = Math.max(0, audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM));
        audioManager.setStreamVolume(AudioManager.STREAM_ALARM, Math.min(saved, max), 0);
        prefs.edit().remove(KEY_VOLUME).apply();
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "OG alarms",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Louder alarms that must not be missed");
        manager.createNotificationChannel(channel);
    }

    private Notification buildNotification() {
        Intent intent = new Intent(this, AlarmActivity.class);
        intent.putExtra(EXTRA_ID, currentId);
        intent.putExtra(EXTRA_URI, currentUri);
        intent.putExtra(EXTRA_TITLE, currentTitle);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(this, 0, intent, flags);
        PendingIntent fullScreen = PendingIntent.getActivity(this, 1, intent, flags);
        String title = currentTitle == null || currentTitle.isEmpty() ? "OG alarm" : currentTitle;
        return new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setContentTitle(title)
            .setContentText("Tap to turn off or snooze")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setContentIntent(content)
            .setFullScreenIntent(fullScreen, true)
            .build();
    }

    private void startForegroundCompat(Notification notification) {
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(ALARM_NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        } else {
            startForeground(ALARM_NOTIFICATION_ID, notification);
        }
    }

    private static float volumeSteps(long elapsedMs) {
        if (elapsedMs <= 0) return 0f;
        float t = Math.min(1f, elapsedMs / (float) ESCALATION_MS);
        return Math.round(t * VOLUME_STEPS) / (float) VOLUME_STEPS;
    }

    private static float patternGain(long elapsedMs) {
        if (elapsedMs < ESCALATION_MS) return 1f;
        long phase = (elapsedMs - ESCALATION_MS) % SWELL_CYCLE_MS;
        return phase < 2_000L ? 1f : 0.5f;
    }

    static boolean isSounding() {
        return sounding;
    }

    static void start(Context context, String uri, String title) {
        Intent intent = new Intent(context, AlarmService.class);
        intent.setAction(ACTION_START);
        if (uri != null) intent.putExtra(EXTRA_URI, uri);
        if (title != null) intent.putExtra(EXTRA_TITLE, title);
        ContextCompat.startForegroundService(context, intent);
    }

    static void stop(Context context) {
        Intent intent = new Intent(context, AlarmService.class);
        intent.setAction(ACTION_STOP);
        try {
            context.startService(intent);
        } catch (IllegalStateException ignored) {
            // Already backgrounded and stopped; nothing to do.
        }
    }

    static void scheduleTrigger(Context context, String id, long atMillis, String uri, String title) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null || id == null) return;
        PendingIntent pending = triggerPendingIntent(context, id, uri, title);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !manager.canScheduleExactAlarms()) {
            manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending);
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMillis, pending);
        } else {
            manager.setExact(AlarmManager.RTC_WAKEUP, atMillis, pending);
        }
    }

    static void cancelTrigger(Context context, String id) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null || id == null) return;
        manager.cancel(triggerPendingIntent(context, id, null, null));
    }

    private static PendingIntent triggerPendingIntent(Context context, String id, String uri, String title) {
        Intent intent = new Intent(context, TriggerReceiver.class);
        intent.setAction(ACTION_START);
        intent.putExtra(EXTRA_ID, id);
        if (uri != null) intent.putExtra(EXTRA_URI, uri);
        if (title != null) intent.putExtra(EXTRA_TITLE, title);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, id.hashCode(), intent, flags);
    }

    static void cancelReminder(Context context, String noteId) {
        if (noteId == null) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) manager.cancel(notificationId(noteId));
    }

    static void snoozeReminder(Context context, String noteId) {
        if (noteId == null) return;
        int id = notificationId(noteId);
        SharedPreferences prefs = context.getSharedPreferences(ReminderStorePlugin.PREFS, Context.MODE_PRIVATE);
        String source = prefs.getString(String.valueOf(id), null);
        if (source == null) source = minimalReminderSource(noteId);
        if (source == null) return;
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_MAIN);
        intent.addCategory(Intent.CATEGORY_LAUNCHER);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        intent.putExtra(LocalNotificationManager.NOTIFICATION_INTENT_KEY, id);
        intent.putExtra(LocalNotificationManager.ACTION_INTENT_KEY, "snooze");
        intent.putExtra(LocalNotificationManager.NOTIFICATION_OBJ_INTENT_KEY, source);
        try {
            context.startActivity(intent);
        } catch (Exception ignored) {
        }
    }

    private static String minimalReminderSource(String noteId) {
        try {
            JSONObject extra = new JSONObject();
            extra.put("noteId", noteId);
            JSONObject source = new JSONObject();
            source.put("title", "Reminder");
            source.put("extra", extra);
            return source.toString();
        } catch (JSONException exception) {
            return null;
        }
    }

    static void handleNotificationIntent(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getStringExtra(LocalNotificationManager.ACTION_INTENT_KEY);
        if (action == null) return;
        if ("dismiss".equals(action) || "snooze".equals(action)) {
            stop(context);
            return;
        }
        if (!"tap".equals(action) || isSounding()) return;
        String source = intent.getStringExtra(LocalNotificationManager.NOTIFICATION_OBJ_INTENT_KEY);
        if (source == null) return;
        try {
            JSONObject json = new JSONObject(source);
            JSONObject extra = json.optJSONObject("extra");
            String uri = extra == null ? null : extra.optString("alarmSoundUri", null);
            start(context, uri, json.optString("title", "OG alarm"));
        } catch (JSONException ignored) {
        }
    }

    static int notificationId(String noteId) {
        int hash = 0x811c9dc5;
        for (int index = 0; index < noteId.length(); index++) {
            hash = (hash ^ noteId.charAt(index)) * 0x01000193;
        }
        return hash & 0x7fffffff;
    }

    public static class TriggerReceiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            Intent service = new Intent(context, AlarmService.class);
            service.setAction(ACTION_START);
            service.putExtra(EXTRA_ID, intent.getStringExtra(EXTRA_ID));
            service.putExtra(EXTRA_URI, intent.getStringExtra(EXTRA_URI));
            service.putExtra(EXTRA_TITLE, intent.getStringExtra(EXTRA_TITLE));
            try {
                ContextCompat.startForegroundService(context, service);
            } catch (Exception exception) {
                try {
                    context.startService(service);
                } catch (Exception backgroundException) {
                    // Background start is blocked; the notification still fired.
                }
            }
        }
    }

    public static class BootReceiver extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
            SharedPreferences prefs = context.getSharedPreferences(ReminderStorePlugin.PREFS, Context.MODE_PRIVATE);
            long now = System.currentTimeMillis();
            for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
                if (!(entry.getValue() instanceof String)) continue;
                try {
                    LocalNotification notification = LocalNotification.Companion
                        .buildNotificationFromJSObject(new JSObject((String) entry.getValue()));
                    Date at = notification.getSchedule() == null ? null : notification.getSchedule().getAt();
                    if (at == null || at.getTime() <= now) continue;
                    String noteId = noteIdOf(notification.getExtra());
                    if (noteId == null) continue;
                    scheduleTrigger(context, noteId, at.getTime(), soundUriOf(notification.getExtra()), notification.getTitle());
                } catch (Exception ignored) {
                }
            }
        }

        private String noteIdOf(Object extra) {
            JSONObject json = extra instanceof JSONObject ? (JSONObject) extra : null;
            return json == null ? null : json.optString("noteId", null);
        }

        private String soundUriOf(Object extra) {
            JSONObject json = extra instanceof JSONObject ? (JSONObject) extra : null;
            return json == null ? null : json.optString("alarmSoundUri", null);
        }
    }

    @CapacitorPlugin(name = "Alarm")
    public static class Plugin extends com.getcapacitor.Plugin {
        @PluginMethod
        public void start(PluginCall call) {
            AlarmService.start(getContext(), call.getString("uri"), call.getString("title", "OG alarm"));
            call.resolve();
        }

        @PluginMethod
        public void stop(PluginCall call) {
            AlarmService.stop(getContext());
            call.resolve();
        }

        @PluginMethod
        public void isSounding(PluginCall call) {
            JSObject result = new JSObject();
            result.put("sounding", AlarmService.isSounding());
            call.resolve(result);
        }

        @PluginMethod
        public void schedule(PluginCall call) {
            String id = call.getString("id");
            Double at = call.getDouble("at");
            if (id == null || at == null) {
                call.reject("Missing alarm id or time.");
                return;
            }
            AlarmService.scheduleTrigger(getContext(), id, at.longValue(), call.getString("uri"), call.getString("title", "OG alarm"));
            call.resolve();
        }

        @PluginMethod
        public void cancelSchedule(PluginCall call) {
            AlarmService.cancelTrigger(getContext(), call.getString("id"));
            call.resolve();
        }

        /** Snapshots the chosen audio (optionally a portion) into private storage. */
        @PluginMethod
        public void prepareSound(PluginCall call) {
            String id = call.getString("id");
            String uri = call.getString("uri");
            if (id == null || uri == null) {
                call.reject("Missing alarm sound id or source.");
                return;
            }
            long startMs = call.getDouble("startMs", 0d).longValue();
            long endMs = call.getDouble("endMs", 0d).longValue();
            prepareExecutor.execute(() -> {
                try {
                    long producedMs = AlarmSoundStore.prepare(getContext(), id, uri, startMs, endMs);
                    JSObject result = new JSObject();
                    result.put("uri", Uri.fromFile(AlarmSoundStore.soundFile(getContext(), id)).toString());
                    result.put("durationMs", producedMs);
                    call.resolve(result);
                } catch (IOException error) {
                    call.reject(error.getMessage(), error);
                }
            });
        }

        /** Deletes the snapshot when the note switches back to the default tone or None. */
        @PluginMethod
        public void clearSound(PluginCall call) {
            AlarmSoundStore.clear(getContext(), call.getString("id"));
            call.resolve();
        }
    }

    /** One clip at a time keeps the codec pipeline simple and predictable. */
    private static final java.util.concurrent.ExecutorService prepareExecutor =
        java.util.concurrent.Executors.newSingleThreadExecutor();
}
