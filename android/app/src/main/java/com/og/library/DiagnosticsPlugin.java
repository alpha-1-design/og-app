package com.og.library;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/**
 * Device/report plumbing for the in-app issue reporter. Read-only except for
 * the report file and crash files it writes inside the app's private storage
 * before handing a URI to the user's chosen email app.
 */
@CapacitorPlugin(name = "Diagnostics")
public class DiagnosticsPlugin extends Plugin {

    @PluginMethod()
    public void getDeviceInfo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        result.put("model", Build.MODEL == null ? "" : Build.MODEL);
        result.put("brand", Build.BRAND == null ? "" : Build.BRAND);
        result.put("osRelease", Build.VERSION.RELEASE == null ? "" : Build.VERSION.RELEASE);
        result.put("sdkInt", Build.VERSION.SDK_INT);
        result.put("appVersion", "");
        result.put("versionCode", 0);
        result.put("installer", "");
        try {
            PackageManager manager = getContext().getPackageManager();
            String packageName = getContext().getPackageName();
            PackageInfo info = manager.getPackageInfo(packageName, 0);
            result.put("appVersion", info.versionName == null ? "" : info.versionName);
            result.put("versionCode", info.versionCode);
            String installer = manager.getInstallerPackageName(packageName);
            result.put("installer", installer == null ? "" : installer);
        } catch (Exception error) {
            // Version facts stay blank; device facts above are still useful.
        }
        call.resolve(result);
    }

    /**
     * Writes the report into the cache dir (shared through the existing
     * FileProvider cache path) and opens an email chooser with the recipient,
     * subject, body and file pre-filled. OG cannot know whether a mail was
     * actually sent; launching the chooser is all we confirm.
     */
    @PluginMethod()
    public void composeReportEmail(PluginCall call) {
        String fileName = call.getString("fileName", "og-issue-report.txt");
        String content = call.getString("content", "");
        File reports = new File(getContext().getCacheDir(), "reports");
        if (!reports.exists() && !reports.mkdirs()) {
            call.reject("Could not create the report folder.");
            return;
        }
        File file = new File(reports, fileName.replaceAll("[^A-Za-z0-9._-]", "_"));
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(content.getBytes(StandardCharsets.UTF_8));
        } catch (IOException | RuntimeException error) {
            call.reject("Could not write the report file.", error);
            return;
        }

        Uri uri = FileProvider.getUriForFile(
            getContext(), getContext().getPackageName() + ".fileprovider", file);
        Intent intent = new Intent(Intent.ACTION_SEND);
        intent.setType("text/plain");
        intent.putExtra(Intent.EXTRA_EMAIL, new String[] { call.getString("recipient", "") });
        intent.putExtra(Intent.EXTRA_SUBJECT, call.getString("subject", "OG issue report"));
        intent.putExtra(Intent.EXTRA_TEXT, call.getString("body", ""));
        intent.putExtra(Intent.EXTRA_STREAM, uri);
        // Grants must ride on both: some Android versions drop them across
        // createChooser otherwise.
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        Intent chooser = Intent.createChooser(intent, "Send issue report");
        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try {
            startActivityForResult(call, chooser, "reportEmailResult");
        } catch (RuntimeException error) {
            call.reject("No email app could be opened.", error);
        }
    }

    @ActivityCallback
    private void reportEmailResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject response = new JSObject();
        response.put("started", true);
        call.resolve(response);
    }

    /** Returns every stored native crash (NativeCrashHandler), oldest first. */
    @PluginMethod()
    public void readNativeCrashes(PluginCall call) {
        JSArray reports = new JSArray();
        File dir = new File(getContext().getFilesDir(), NativeCrashHandler.REPORTS_DIR);
        File[] files = dir.listFiles();
        if (files != null) {
            Arrays.sort(files, (a, b) -> a.getName().compareTo(b.getName()));
            for (File file : files) {
                String text = readTextCapped(file);
                if (!text.isEmpty()) reports.put(text);
            }
        }
        JSObject result = new JSObject();
        result.put("reports", reports);
        call.resolve(result);
    }

    /** Deletes stored native crash files; called after a report was emailed. */
    @PluginMethod()
    public void clearNativeCrashes(PluginCall call) {
        File dir = new File(getContext().getFilesDir(), NativeCrashHandler.REPORTS_DIR);
        File[] files = dir.listFiles();
        if (files != null) {
            for (File file : files) {
                //noinspection ResultOfMethodCallIgnored
                file.delete();
            }
        }
        call.resolve();
    }

    /** Reads up to 12k chars per file; java.nio.file.Files is unavailable below API 26. */
    private String readTextCapped(File file) {
        StringBuilder builder = new StringBuilder();
        try (FileInputStream in = new FileInputStream(file);
             BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            char[] buffer = new char[4096];
            int read;
            while ((read = reader.read(buffer)) != -1) {
                builder.append(buffer, 0, read);
                if (builder.length() >= 12000) {
                    builder.append("\n…(truncated)");
                    break;
                }
            }
        } catch (IOException | RuntimeException error) {
            return "";
        }
        return builder.toString();
    }
}
