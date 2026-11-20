package com.og.library;

import android.content.Context;
import android.content.pm.PackageInfo;
import android.os.Build;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;

/**
 * Writes an uncaught Java exception to filesDir/crash-reports before the
 * process dies, so the next session's issue report can include it. Chains to
 * the previous handler, so normal crash handling (system dialog, process kill)
 * is untouched. JS-side crashes go through services/crashCapture.ts; this
 * covers what the WebView cannot see (plugins, services, receivers).
 */
public final class NativeCrashHandler implements Thread.UncaughtExceptionHandler {
    /** Referenced by DiagnosticsPlugin when reading and clearing reports. */
    public static final String REPORTS_DIR = "crash-reports";
    private static final int MAX_FILES = 5;
    private static final int MAX_REPORT_CHARS = 12000;

    private final Context context;
    private final Thread.UncaughtExceptionHandler previous;

    private NativeCrashHandler(Context context, Thread.UncaughtExceptionHandler previous) {
        this.context = context.getApplicationContext();
        this.previous = previous;
    }

    public static void install(Context context) {
        Thread.UncaughtExceptionHandler current = Thread.getDefaultUncaughtExceptionHandler();
        if (current instanceof NativeCrashHandler) return;
        Thread.setDefaultUncaughtExceptionHandler(new NativeCrashHandler(context, current));
    }

    @Override
    public void uncaughtException(Thread thread, Throwable throwable) {
        try {
            writeReport(thread, throwable);
        } catch (Throwable ignored) {
            // Reporting must never worsen the crash.
        }
        if (previous != null) {
            previous.uncaughtException(thread, throwable);
            return;
        }
        android.os.Process.killProcess(android.os.Process.myPid());
        System.exit(10);
    }

    private void writeReport(Thread thread, Throwable throwable) throws IOException {
        File dir = new File(context.getFilesDir(), REPORTS_DIR);
        if (!dir.exists() && !dir.mkdirs()) return;

        StringWriter stack = new StringWriter();
        throwable.printStackTrace(new PrintWriter(stack));
        String trace = stack.toString();
        if (trace.length() > MAX_REPORT_CHARS) {
            trace = trace.substring(0, MAX_REPORT_CHARS) + "\n…(truncated)";
        }

        StringBuilder body = new StringBuilder();
        body.append("OG native (Java) crash\n");
        body.append("======================\n");
        body.append("Caught at: ").append(new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US).format(new Date())).append('\n');
        body.append("Thread: ").append(thread.getName()).append('\n');
        body.append("Device: ").append(Build.MANUFACTURER).append(' ').append(Build.MODEL)
            .append(" (Android ").append(Build.VERSION.RELEASE).append(", API ")
            .append(Build.VERSION.SDK_INT).append(")\n");
        body.append("App version: ").append(appVersion()).append('\n');
        body.append('\n').append(trace);

        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        File file = new File(dir, "native-crash-" + stamp + ".txt");
        try (FileOutputStream out = new FileOutputStream(file)) {
            out.write(body.toString().getBytes(StandardCharsets.UTF_8));
        }
        pruneOldReports(dir);
    }

    /** Keeps only the newest MAX_FILES reports so the folder cannot grow forever. */
    private void pruneOldReports(File dir) {
        File[] files = dir.listFiles();
        if (files == null || files.length <= MAX_FILES) return;
        Arrays.sort(files, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        for (int i = MAX_FILES; i < files.length; i++) {
            //noinspection ResultOfMethodCallIgnored
            files[i].delete();
        }
    }

    private String appVersion() {
        try {
            PackageInfo info = context.getPackageManager().getPackageInfo(context.getPackageName(), 0);
            return (info.versionName == null ? "" : info.versionName) + " (" + info.versionCode + ")";
        } catch (Exception error) {
            return "unknown";
        }
    }
}
