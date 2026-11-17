package com.og.library;

import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Read-only install metadata used by the About/Updates screen. */
@CapacitorPlugin(name = "AppInfo")
public class AppInfoPlugin extends Plugin {

    @PluginMethod()
    public void getInstallInfo(PluginCall call) {
        try {
            String packageName = getContext().getPackageName();
            PackageManager manager = getContext().getPackageManager();
            PackageInfo info = manager.getPackageInfo(packageName, 0);

            String installer = manager.getInstallerPackageName(packageName);
            JSObject result = new JSObject();
            result.put("installer", installer == null ? "" : installer);
            result.put("version", info.versionName == null ? "" : info.versionName);
            result.put("versionCode", info.versionCode);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("Unable to read install information", error);
        }
    }
}
