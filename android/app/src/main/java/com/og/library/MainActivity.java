package com.og.library;

import android.content.Intent;
import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(android.os.Bundle savedInstanceState) {
        NativeCrashHandler.install(this);
        registerPlugin(DeviceScannerPlugin.class);
        registerPlugin(IntentRouterPlugin.class);
        registerPlugin(NativeMediaPlayerPlugin.class);
        registerPlugin(ReminderStorePlugin.class);
        registerPlugin(AlarmService.Plugin.class);
        registerPlugin(PrivacyPlugin.class);
        registerPlugin(BiometricPlugin.class);
        registerPlugin(WindowChromePlugin.class);
        registerPlugin(MicrophonePlugin.class);
        registerPlugin(AppInfoPlugin.class);
        registerPlugin(DiagnosticsPlugin.class);
        super.onCreate(savedInstanceState);
        if (PrivacyPlugin.shouldBlockScreenshots(this)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        AlarmService.handleNotificationIntent(this, getIntent());
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        AlarmService.handleNotificationIntent(this, intent);
    }
}
