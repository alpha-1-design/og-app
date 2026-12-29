package com.og.library;

import android.content.Intent;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.ImageView;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** Branded frame shown while a backgrounded WebView prepares its first frame on return. */
    private ImageView resumeCover;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable pendingReveal;
    private long visualStateToken;

    private void cancelPendingReveal() {
        visualStateToken += 1;
        if (pendingReveal != null) {
            mainHandler.removeCallbacks(pendingReveal);
            pendingReveal = null;
        }
    }

    private void buildResumeCover(boolean light) {
        ImageView cover = new ImageView(this);
        cover.setImageResource(light ? R.drawable.splash : R.drawable.splash_night);
        cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
        cover.setBackgroundColor(WindowChromePlugin.storedBackground(this));
        cover.setVisibility(View.GONE);
        ViewGroup decor = (ViewGroup) getWindow().getDecorView();
        decor.addView(cover, new ViewGroup.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT));
        resumeCover = cover;
    }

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
        buildResumeCover(WindowChromePlugin.isStoredThemeLight(this));
        if (PrivacyPlugin.shouldBlockScreenshots(this)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        AlarmService.handleNotificationIntent(this, getIntent());
    }

    @Override
    public void onPause() {
        cancelPendingReveal();
        // Put the branded frame up before Android freezes the WebView. On return
        // the first visible frame is the mark, never a blank/black WebView surface.
        if (resumeCover != null) {
            resumeCover.bringToFront();
            resumeCover.setVisibility(View.VISIBLE);
        }
        super.onPause();
    }

    @Override
    public void onResume() {
        super.onResume();
        cancelPendingReveal();
        final int background = WindowChromePlugin.storedBackground(this);
        getWindow().setBackgroundDrawable(new ColorDrawable(background));
        final WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.setBackgroundColor(background);
            webView.setVisibility(View.VISIBLE);
            webView.resumeTimers();
            webView.postInvalidateOnAnimation();
        }
        if (resumeCover != null) {
            resumeCover.bringToFront();
            resumeCover.setVisibility(View.VISIBLE);
            final long token = visualStateToken;
            final Runnable reveal = () -> {
                if (token != visualStateToken || resumeCover == null) return;
                resumeCover.setVisibility(View.GONE);
                pendingReveal = null;
            };
            pendingReveal = reveal;
            // Wait for Chromium's actual next painted frame (API 23+), with a
            // tight 600ms ceiling so a slow renderer never stalls the screen.
            if (webView != null && android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
                webView.postVisualStateCallback(token, new WebView.VisualStateCallback() {
                    @Override
                    public void onComplete(long requestId) {
                        if (requestId == visualStateToken) mainHandler.post(reveal);
                    }
                });
            } else if (webView != null) {
                webView.post(() -> webView.post(reveal));
            } else {
                mainHandler.post(reveal);
            }
            mainHandler.postDelayed(reveal, 600);
        }
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        AlarmService.handleNotificationIntent(this, intent);
    }
}
