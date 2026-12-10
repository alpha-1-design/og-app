package com.og.library;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;

import androidx.appcompat.app.AppCompatActivity;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Privacy")
public class PrivacyPlugin extends Plugin {
    private static final String PREFS = "og_privacy";
    private static final String KEY_SECURE = "block_screenshots";

    @PluginMethod
    public void setSecure(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"));
        AppCompatActivity activity = getActivity();
        if (activity == null) {
            call.reject("No activity is attached.");
            return;
        }
        activity.runOnUiThread(() -> {
            if (enabled) {
                activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            } else {
                activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            }
        });
        prefs(activity).edit().putBoolean(KEY_SECURE, enabled).apply();
        call.resolve();
    }

    @PluginMethod
    public void isSecure(PluginCall call) {
        boolean enabled = getActivity() != null && prefs(getActivity()).getBoolean(KEY_SECURE, false);
        JSObject result = new JSObject();
        result.put("enabled", enabled);
        call.resolve(result);
    }

    static boolean shouldBlockScreenshots(Context context) {
        return prefs(context).getBoolean(KEY_SECURE, false);
    }

    private static android.content.SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    @PluginMethod
    public void exposureWarnings(PluginCall call) {
        Context context = getContext();
        JSObject result = new JSObject();
        boolean adbEnabled = Settings.Global.getInt(
            context.getContentResolver(),
            Settings.Global.ADB_ENABLED,
            0
        ) == 1;
        boolean debuggable = (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        boolean overlaysGranted = Settings.canDrawOverlays(context);

        JSArray services = new JSArray();
        String enabledServices = Settings.Secure.getString(
            context.getContentResolver(),
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        );
        if (enabledServices != null && !enabledServices.isEmpty()) {
            for (String service : enabledServices.split(":")) {
                if (!service.trim().isEmpty()) services.put(service.trim());
            }
        }

        result.put("adbEnabled", adbEnabled);
        result.put("debuggable", debuggable);
        result.put("overlaysGranted", overlaysGranted);
        result.put("accessibilityServices", services);
        call.resolve(result);
    }

    @PluginMethod
    public void listPermissions(PluginCall call) {
        Context context = getContext();
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(
                context.getPackageName(),
                PackageManager.GET_PERMISSIONS
            );
            JSArray permissions = new JSArray();
            if (info.requestedPermissions != null) {
                for (String permission : info.requestedPermissions) permissions.put(permission);
            }
            JSObject result = new JSObject();
            result.put("permissions", permissions);
            call.resolve(result);
        } catch (PackageManager.NameNotFoundException exception) {
            call.reject("Could not read the app's declared permissions.", exception);
        }
    }

    @PluginMethod
    public void openPermissionSettings(PluginCall call) {
        Context context = getContext();
        String target = call.getString("target");
        Intent intent;
        if ("allFiles".equals(target) && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            intent = new Intent(
                Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
                Uri.parse("package:" + context.getPackageName())
            );
        } else {
            intent = new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.parse("package:" + context.getPackageName())
            );
        }
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(intent);
            call.resolve();
        } catch (Exception exception) {
            call.reject("Could not open Android settings.", exception);
        }
    }
}
