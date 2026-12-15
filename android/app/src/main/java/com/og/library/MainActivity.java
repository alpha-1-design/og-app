package com.og.library;

import android.content.Intent;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.view.WindowManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(android.os.Bundle savedInstanceState) {
        // Chosen before the window exists: a dark theme must never show the cream splash
        // while the WebView is still loading. The saved colour is written by WindowChrome.
        setTheme(
            WindowChromePlugin.isStoredThemeLight(this)
                ? R.style.AppTheme_NoActionBarLaunch
                : R.style.AppTheme_NoActionBarLaunchNight
        );
        NativeCrashHandler.install(this);
        registerPlugin(DeviceScannerPlugin.class);
        registerPlugin(IntentRouterPlugin.class);
        registerPlugin(NearbyTransferPlugin.class);
        registerPlugin(NativeMediaPlayerPlugin.class);
        registerPlugin(AudioOutputPlugin.class);
        registerPlugin(ReminderStorePlugin.class);
        registerPlugin(AlarmService.Plugin.class);
        registerPlugin(PrivacyPlugin.class);
        registerPlugin(BiometricPlugin.class);
        registerPlugin(WindowChromePlugin.class);
        registerPlugin(MicrophonePlugin.class);
        registerPlugin(AppInfoPlugin.class);
        registerPlugin(DiagnosticsPlugin.class);
        super.onCreate(savedInstanceState);
        // The WebView is created but empty here; painting it with the app colour removes
        // the white frame that used to sit between the splash and the first app paint.
        final int background = WindowChromePlugin.storedBackground(this);
        getWindow().setBackgroundDrawable(new ColorDrawable(background));
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().setBackgroundColor(background);
        }
        if (PrivacyPlugin.shouldBlockScreenshots(this)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        AlarmService.handleNotificationIntent(this, getIntent());
    }

    @Override
    public void onResume() {
        super.onResume();
        // Android can freeze the WebView while OG is in the background and hand
        // the activity a blank surface on return. Ask for a frame at once so the
        // last screen reappears instead of a few seconds of nothing.
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().postInvalidateOnAnimation();
        }
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        AlarmService.handleNotificationIntent(this, intent);
    }
}
