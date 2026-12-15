package com.og.library;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

/**
 * Keeps an active nearby transfer alive while the user looks elsewhere or the
 * screen turns off. Android 14+ requires a foreground service type, and
 * "connectedDevice" is the type Google names for transferring data to a locally
 * connected device. It has no daily time cap, unlike dataSync.
 */
public class NearbyTransferService extends Service {

    private static final String CHANNEL_ID = "og_nearby_transfer";
    private static final int NOTIFICATION_ID = 4419;
    private static final String EXTRA_TITLE = "title";

    /** Starts (or refreshes) the transfer service with a short status line. */
    static void start(Context context, String title) {
        Intent intent = new Intent(context, NearbyTransferService.class);
        intent.putExtra(EXTRA_TITLE, title);
        try {
            ContextCompat.startForegroundService(context, intent);
        } catch (Exception ignored) {
            // A transfer must never crash the app because the OS refused the
            // service start; the sockets still work while the app is visible.
        }
    }

    /** Stops the service once the last byte is written or the user cancels. */
    static void stop(Context context) {
        try {
            context.stopService(new Intent(context, NearbyTransferService.class));
        } catch (Exception ignored) {
            // Already stopped.
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String title = intent == null ? null : intent.getStringExtra(EXTRA_TITLE);
        Notification notification = buildNotification(title);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception exception) {
            // Missing permission or a refused start: stop quietly instead of
            // killing the process.
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private Notification buildNotification(String title) {
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "Nearby transfer",
                NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Sending or receiving files to a nearby phone");
            manager.createNotificationChannel(channel);
        }
        String text = title == null || title.trim().isEmpty() ? "Transferring files" : title;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle("OG")
            .setContentText(text)
            .setOngoing(true)
            .setSilent(true);
        NotificationManager fallback = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (fallback == null) {
            // No manager means no notification, but the service still needs one
            // object; salience does not matter here.
            return builder.build();
        }
        return builder.build();
    }
}
