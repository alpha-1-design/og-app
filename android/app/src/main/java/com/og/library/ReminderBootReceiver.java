package com.og.library;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import com.capacitorjs.plugins.localnotifications.LocalNotification;
import com.capacitorjs.plugins.localnotifications.LocalNotificationManager;
import com.capacitorjs.plugins.localnotifications.NotificationStorage;
import com.getcapacitor.CapConfig;
import com.getcapacitor.JSObject;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Map;

public class ReminderBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;

        SharedPreferences prefs = context.getSharedPreferences(ReminderStorePlugin.PREFS, Context.MODE_PRIVATE);
        SharedPreferences.Editor editor = prefs.edit();
        List<LocalNotification> pending = new ArrayList<>();
        long now = System.currentTimeMillis();

        for (Map.Entry<String, ?> entry : prefs.getAll().entrySet()) {
            Object value = entry.getValue();
            if (!(value instanceof String)) continue;
            try {
                LocalNotification notification = LocalNotification.Companion
                    .buildNotificationFromJSObject(new JSObject((String) value));
                Date at = notification.getSchedule() == null ? null : notification.getSchedule().getAt();
                if (at != null && at.getTime() > now) pending.add(notification);
                else editor.remove(entry.getKey());
            } catch (Exception exception) {
                editor.remove(entry.getKey());
            }
        }
        editor.apply();
        if (pending.isEmpty()) return;

        LocalNotificationManager manager = new LocalNotificationManager(
            new NotificationStorage(context), null, context, CapConfig.loadDefault(context));
        manager.schedule(null, pending);
    }
}