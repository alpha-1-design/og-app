package com.og.library;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.Window;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Makes the WebView truly edge to edge on every WebView version.
 *
 * Capacitor's own inset handling pads the whole window on older WebViews (below 140), which
 * leaves flat bars above and below the app. Here the window always draws behind the system bars
 * and the real insets are handed to the page as CSS variables instead.
 */
@CapacitorPlugin(name = "WindowChrome")
public class WindowChromePlugin extends Plugin {
    static final String PREFS = "og.window-chrome";
    private static final String PREF_BACKGROUND = "background";

    private float topDp;
    private float rightDp;
    private float bottomDp;
    private float leftDp;

    @Override
    public void load() {
        super.load();
        final Window window = getActivity().getWindow();
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setNavigationBarContrastEnforced(false);
        }

        final View decor = window.getDecorView();
        ViewCompat.setOnApplyWindowInsetsListener(decor, (view, insets) -> {
            final int bars = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();
            final Insets barInsets = insets.getInsets(bars);
            final Insets imeInsets = insets.getInsets(WindowInsetsCompat.Type.ime());
            final boolean imeVisible = insets.isVisible(WindowInsetsCompat.Type.ime());

            // The keyboard shrinks the page by padding the window; the bars never do.
            view.setPadding(0, 0, 0, imeVisible ? imeInsets.bottom : 0);

            final float density = view.getResources().getDisplayMetrics().density;
            topDp = barInsets.top / density;
            leftDp = barInsets.left / density;
            rightDp = barInsets.right / density;
            bottomDp = (imeVisible ? Math.max(0, barInsets.bottom - imeInsets.bottom) : barInsets.bottom) / density;
            notifyListeners("insets", currentInsets());

            // Hand the WebView zeroed insets so it does not apply them a second time.
            return new WindowInsetsCompat.Builder(insets)
                .setInsets(bars, Insets.NONE)
                .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
                .setVisible(WindowInsetsCompat.Type.ime(), false)
                .build();
        });
        ViewCompat.requestApplyInsets(decor);
    }

    private JSObject currentInsets() {
        final JSObject result = new JSObject();
        result.put("top", Math.round(topDp));
        result.put("right", Math.round(rightDp));
        result.put("bottom", Math.round(bottomDp));
        result.put("left", Math.round(leftDp));
        return result;
    }

    @PluginMethod
    public void getInsets(PluginCall call) {
        call.resolve(currentInsets());
    }

    /**
     * The colour the window and WebView must show before the page paints. Windows that are
     * recreated while music keeps playing (recents cleared, task restored) get their first
     * frame from here, so no white flash appears between the splash and the app.
     */
    static int storedBackground(Context context) {
        final String stored = prefs(context).getString(PREF_BACKGROUND, null);
        if (stored != null) {
            try {
                return Color.parseColor(stored);
            } catch (IllegalArgumentException ignored) {
                // A corrupt value falls back to the system theme.
            }
        }
        return isSystemNight(context) ? 0xFF121311 : 0xFFF3F1EA;
    }

    /** True when the saved theme is light, which decides the launch theme MainActivity uses. */
    static boolean isStoredThemeLight(Context context) {
        final String stored = prefs(context).getString(PREF_BACKGROUND, null);
        if (stored != null) {
            try {
                final int color = Color.parseColor(stored);
                return (0.299 * Color.red(color) + 0.587 * Color.green(color) + 0.114 * Color.blue(color)) / 255d > 0.55;
            } catch (IllegalArgumentException ignored) {
                // Fall through to the system theme.
            }
        }
        return !isSystemNight(context);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static boolean isSystemNight(Context context) {
        final int mode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return mode == Configuration.UI_MODE_NIGHT_YES;
    }

    /** Paints the window behind the bars and picks light or dark status/navigation icons. */
    @PluginMethod
    public void setTheme(PluginCall call) {
        final String background = call.getString("background");
        final boolean darkIcons = Boolean.TRUE.equals(call.getBoolean("darkIcons", false));
        getActivity().runOnUiThread(() -> {
            final Window window = getActivity().getWindow();
            if (background != null) {
                try {
                    final int color = Color.parseColor(background);
                    window.getDecorView().setBackgroundColor(color);
                    if (getBridge() != null && getBridge().getWebView() != null) {
                        getBridge().getWebView().setBackgroundColor(color);
                    }
                    // Remembered for the next cold start, before the bundle can run.
                    prefs(getContext()).edit().putString(PREF_BACKGROUND, background).apply();
                } catch (IllegalArgumentException ignored) {
                    // An unparseable colour keeps the previous background.
                }
            }
            final WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
            controller.setAppearanceLightStatusBars(darkIcons);
            controller.setAppearanceLightNavigationBars(darkIcons);
            call.resolve();
        });
    }
}
