package com.og.library;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ReminderStore")
public class ReminderStorePlugin extends Plugin {
    static final String PREFS = "og_reminders";

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void put(PluginCall call) {
        String key = call.getString("key");
        JSObject notification = call.getObject("notification");
        if (key == null || notification == null) {
            call.reject("Missing reminder key or notification.");
            return;
        }
        prefs().edit().putString(key, notification.toString()).apply();
        call.resolve();
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String key = call.getString("key");
        if (key != null) prefs().edit().remove(key).apply();
        call.resolve();
    }

    @PluginMethod
    public void actionLabels(PluginCall call) {
        JSObject labels = new JSObject();
        labels.put("snooze", getContext().getString(R.string.notification_action_snooze));
        labels.put("dismiss", getContext().getString(R.string.notification_action_dismiss));
        call.resolve(labels);
    }
}