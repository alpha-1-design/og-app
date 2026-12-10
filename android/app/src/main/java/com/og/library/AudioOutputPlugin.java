package com.og.library;

import android.content.Context;
import android.media.AudioDeviceInfo;
import android.media.AudioManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Reports which listening setup Android is using so OG can restore its sound. */
@CapacitorPlugin(name = "AudioOutput")
public class AudioOutputPlugin extends Plugin {
    private AudioManager manager;
    private AudioDeviceCallbackBridge callback;
    private boolean registered;
    private String lastProfile = "";

    @Override
    public void load() {
        manager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (manager == null) return;
        callback = new AudioDeviceCallbackBridge();
        try {
            manager.registerAudioDeviceCallback(callback, new Handler(Looper.getMainLooper()));
            registered = true;
        } catch (RuntimeException ignored) {
            // Some devices refuse the callback; the current() call still works.
        }
    }

    @Override
    public void handleOnDestroy() {
        unregister();
        super.handleOnDestroy();
    }

    private void unregister() {
        if (!registered || manager == null || callback == null) return;
        try {
            manager.unregisterAudioDeviceCallback(callback);
        } catch (RuntimeException ignored) {
            // Already removed by Android.
        } finally {
            registered = false;
        }
    }

    @PluginMethod
    public void current(PluginCall call) {
        JSObject result = new JSObject();
        result.put("profile", currentProfile());
        call.resolve(result);
    }

    private String currentProfile() {
        if (manager == null) return "speaker";
        AudioDeviceInfo[] devices = manager.getDevices(AudioDeviceInfo.GET_DEVICES_OUTPUTS);
        boolean wired = false;
        for (AudioDeviceInfo device : devices) {
            if (!device.isConnected()) continue;
            int type = device.getType();
            if (type == AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO) {
                return "bluetooth";
            }
            if (type == AudioDeviceInfo.TYPE_WIRED_HEADSET || type == AudioDeviceInfo.TYPE_WIRED_HEADPHONES
                || type == AudioDeviceInfo.TYPE_USB_DEVICE
                || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && type == AudioDeviceInfo.TYPE_USB_HEADSET)) {
                wired = true;
            }
        }
        return wired ? "headphones" : "speaker";
    }

    private void emitIfChanged() {
        String profile = currentProfile();
        if (profile.equals(lastProfile)) return;
        lastProfile = profile;
        JSObject event = new JSObject();
        event.put("profile", profile);
        notifyListeners("outputChanged", event);
    }

    private class AudioDeviceCallbackBridge extends AudioManager.AudioDeviceCallback {
        @Override
        public void onAudioDevicesAdded(AudioDeviceInfo[] addedDevices) {
            emitIfChanged();
        }

        @Override
        public void onAudioDevicesRemoved(AudioDeviceInfo[] removedDevices) {
            emitIfChanged();
        }
    }
}
