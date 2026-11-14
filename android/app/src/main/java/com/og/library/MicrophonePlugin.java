package com.og.library;

import android.Manifest;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * The WebView can record audio through getUserMedia, but only once the app itself
 * holds RECORD_AUDIO. Capacitor grants the WebView request from the app's runtime
 * permission, so this plugin exists to ask the user for it and report the result.
 */
@CapacitorPlugin(
    name = "Microphone",
    permissions = {
        @Permission(alias = "microphone", strings = { Manifest.permission.RECORD_AUDIO })
    }
)
public class MicrophonePlugin extends Plugin {
    @PluginMethod
    public void check(PluginCall call) {
        resolve(call, hasPermission(Manifest.permission.RECORD_AUDIO));
    }

    @PluginMethod
    public void request(PluginCall call) {
        if (hasPermission(Manifest.permission.RECORD_AUDIO)) {
            resolve(call, true);
            return;
        }
        requestPermissionForAlias("microphone", call, "microphoneResult");
    }

    @PermissionCallback
    private void microphoneResult(PluginCall call) {
        resolve(call, hasPermission(Manifest.permission.RECORD_AUDIO));
    }

    private void resolve(PluginCall call, boolean granted) {
        JSObject result = new JSObject();
        result.put("granted", granted);
        call.resolve(result);
    }
}
