package com.og.library;

import android.Manifest;
import android.app.PendingIntent;
import android.app.WallpaperManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.ClipData;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.database.ContentObserver;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaCodec;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMetadataRetriever;
import android.media.MediaMuxer;
import android.net.Uri;
import android.webkit.MimeTypeMap;
import android.graphics.pdf.PdfRenderer;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.os.StatFs;
import android.os.storage.StorageManager;
import android.os.storage.StorageVolume;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Base64;

import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

@CapacitorPlugin(
    name = "DeviceScanner",
    permissions = {
        @Permission(alias = "legacyStorage", strings = { Manifest.permission.READ_EXTERNAL_STORAGE }),
        @Permission(alias = "images", strings = { Manifest.permission.READ_MEDIA_IMAGES }),
        @Permission(alias = "video", strings = { Manifest.permission.READ_MEDIA_VIDEO }),
        @Permission(alias = "audio", strings = { Manifest.permission.READ_MEDIA_AUDIO }),
        @Permission(alias = "selectedVisual", strings = { Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED })
    }
)
public class DeviceScannerPlugin extends Plugin {
    private static final String FOLDERS_PREFS = "device_scanner";
    private static final String FOLDERS_KEY = "document_trees";
    private static final String SAVE_FOLDER_KEY = "save_folder";
    /** Filled by listStorageVolumes so scanned items can carry a human label, never a UUID. */
    private static final Map<String, String> volumeLabels = new HashMap<>();
    private static final String COLUMN_TITLE = "title";
    private static final String COLUMN_ARTIST = "artist";
    private static final String COLUMN_ALBUM = "album";
    private static final String COLUMN_DURATION = "duration";
    private static final String COLUMN_WIDTH = "width";
    private static final String COLUMN_HEIGHT = "height";
    /** Document MIME types surfaced from MediaStore's Files collection without any SAF grant. */
    private static final String[] DOCUMENT_MIMES = {
        "application/pdf",
        "application/epub+zip",
        "application/x-mobipocket-ebook",
        "application/vnd.comicbook+zip",
        "application/x-cbz",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "application/vnd.ms-powerpoint",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "application/rtf",
        "text/plain",
        "text/csv",
        "text/markdown",
    };
    private static final int ARTWORK_MAX_PX = 512;
    private final ExecutorService scanner = Executors.newSingleThreadExecutor(r -> {
        Thread thread = new Thread(r, "og-device-scanner");
        thread.setDaemon(true);
        return thread;
    });
    /**
     * Artwork and thumbnails decode on their own pool. Sharing the scanner's
     * single thread meant every cover request queued behind the launch scan,
     * so the library showed generated placeholders for seconds.
     */
    private final ExecutorService artwork = Executors.newFixedThreadPool(2, r -> {
        Thread thread = new Thread(r, "og-artwork");
        thread.setDaemon(true);
        return thread;
    });
    private static final int PROGRESS_STEP = 40;
    /** Safety caps so one pathological folder tree cannot exhaust memory. */
    private static final int ALL_FILES_MAX_ITEMS = 60_000;
    private static final int ALL_FILES_MAX_DEPTH = 24;
    /** A book bigger than this goes to another app; base64 over the bridge would stall. */
    private static final int READ_FILE_MAX_BYTES = 96 * 1024 * 1024;
    private String pendingDeleteCallbackId;
    private List<String> pendingDeleteIds = Collections.emptyList();
    private ActivityResultLauncher<IntentSenderRequest> deleteRequestLauncher;
    private boolean storageReceiverRegistered;
    private Set<String> lastMountedVolumes = Collections.emptySet();
    /** Watches MediaStore so a newly landed photo/video/download is not waiting for a manual scan. */
    private ContentObserver mediaObserver;
    private boolean mediaObserverRegistered;
    private final Handler libraryHandler = new Handler(Looper.getMainLooper());
    private final Runnable libraryChanged = () -> {
        JSObject event = new JSObject();
        event.put("source", "mediaStore");
        try {
            notifyListeners("libraryChanged", event);
        } catch (Exception ignored) {
            // A missed live notice only falls back to the existing scan on resume.
        }
    };
    /** Tells the web layer when a removable volume appears or disappears. */
    private final BroadcastReceiver storageReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String action = intent == null ? null : intent.getAction();
            if (action == null) return;
            JSObject event = new JSObject();
            boolean mounted = Intent.ACTION_MEDIA_MOUNTED.equals(action);
            event.put("event", mounted ? "mounted" : "unmounted");
            event.put("action", action);
            if (intent.getData() != null && intent.getData().getPath() != null) {
                event.put("path", intent.getData().getPath());
            }
            lastMountedVolumes = currentMountedVolumeIds();
            notifyListeners("storageVolumesChanged", event);
        }
    };

    private Set<String> currentMountedVolumeIds() {
        Set<String> mounted = new HashSet<>();
        try {
            StorageManager manager = (StorageManager) getContext().getSystemService(Context.STORAGE_SERVICE);
            if (manager == null) return mounted;
            File primary = Environment.getExternalStorageDirectory();
            String primaryPath = primary == null ? "" : primary.getAbsolutePath();
            for (StorageVolume volume : manager.getStorageVolumes()) {
                if (!Environment.MEDIA_MOUNTED.equals(volume.getState())) continue;
                File dir = volume.getDirectory();
                String path = dir == null ? "" : dir.getAbsolutePath();
                String name = dir == null ? "" : dir.getName();
                boolean isPrimary = volume.isPrimary() || (!path.isEmpty() && path.equals(primaryPath));
                String id = isPrimary ? "internal" : (!name.isEmpty() ? name : (!path.isEmpty() ? path : volume.getUuid()));
                if (id != null && !id.isEmpty()) mounted.add(id);
            }
        } catch (RuntimeException ignored) {
            // Volume inspection is best effort.
        }
        return mounted;
    }

    @Override
    public void load() {
        deleteRequestLauncher = getBridge().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> completeMediaDelete(result.getResultCode())
        );
        lastMountedVolumes = currentMountedVolumeIds();
        registerStorageReceiver();
        registerMediaObserver();
    }

    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        Set<String> current = currentMountedVolumeIds();
        boolean added = false;
        for (String id : current) {
            if (!lastMountedVolumes.contains(id)) {
                added = true;
                break;
            }
        }
        boolean removed = !added && !current.equals(lastMountedVolumes);
        lastMountedVolumes = current;
        if (added || removed) {
            JSObject event = new JSObject();
            event.put("event", added ? "mounted" : "unmounted");
            event.put("action", "resumeVolumeDiff");
            try {
                notifyListeners("storageVolumesChanged", event);
            } catch (Exception ignored) {
                // JS listener may not be attached yet; resume auto-scan covers it.
            }
        }
    }

    @Override
    public void handleOnDestroy() {
        unregisterStorageReceiver();
        unregisterMediaObserver();
        libraryHandler.removeCallbacks(libraryChanged);
        super.handleOnDestroy();
    }

    private void registerMediaObserver() {
        if (mediaObserverRegistered) return;
        mediaObserver = new ContentObserver(new Handler(Looper.getMainLooper())) {
            @Override
            public void onChange(boolean selfChange) {
                scheduleLibraryChange();
            }

            @Override
            public void onChange(boolean selfChange, Uri uri) {
                scheduleLibraryChange();
            }
        };
        try {
            // MediaStore's Files URI includes images, video, audio and indexed
            // documents. Descendants make a new download trigger this too.
            getContext().getContentResolver().registerContentObserver(
                MediaStore.Files.getContentUri("external"), true, mediaObserver);
            mediaObserverRegistered = true;
        } catch (RuntimeException ignored) {
            // Older/odd devices can refuse the observer; resume/unlock scans still work.
        }
    }

    private void unregisterMediaObserver() {
        if (!mediaObserverRegistered || mediaObserver == null) return;
        try {
            getContext().getContentResolver().unregisterContentObserver(mediaObserver);
        } catch (RuntimeException ignored) {
            // Already gone with the process.
        } finally {
            mediaObserverRegistered = false;
        }
    }

    /** Collapses a burst of inserts into one refresh, so a batch copy is not a scan per file. */
    private void scheduleLibraryChange() {
        libraryHandler.removeCallbacks(libraryChanged);
        libraryHandler.postDelayed(libraryChanged, 900L);
    }

    private void registerStorageReceiver() {
        if (storageReceiverRegistered) return;
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_MEDIA_MOUNTED);
        filter.addAction(Intent.ACTION_MEDIA_UNMOUNTED);
        filter.addAction(Intent.ACTION_MEDIA_REMOVED);
        filter.addAction(Intent.ACTION_MEDIA_BAD_REMOVAL);
        filter.addAction("android.intent.action.MEDIA_EJECTING");
        filter.addDataScheme("file");
        try {
            if (Build.VERSION.SDK_INT >= 33) {
                // ACTION_MEDIA_* are protected system broadcasts; RECEIVER_EXPORTED
                // ensures reliable delivery across Android 13/14+ OEM builds.
                getContext().registerReceiver(storageReceiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                getContext().registerReceiver(storageReceiver, filter);
            }
            storageReceiverRegistered = true;
        } catch (RuntimeException ignored) {
            // Volume events are a convenience; listStorageVolumes still works.
        }
    }

    private void unregisterStorageReceiver() {
        if (!storageReceiverRegistered) return;
        try {
            getContext().unregisterReceiver(storageReceiver);
        } catch (RuntimeException ignored) {
            // Already unregistered by Android.
        } finally {
            storageReceiverRegistered = false;
        }
    }

    @PluginMethod
    public void scanMedia(PluginCall call) {
        String[] permissions = mediaPermissionAliases();
        if (permissions.length > 0) {
            requestPermissionForAliases(permissions, call, "mediaPermissionResult");
        } else {
            scanMediaAsync(call);
        }
    }

    @PermissionCallback
    private void mediaPermissionResult(PluginCall call) {
        scanMediaAsync(call);
    }

    @PluginMethod
    public void chooseDocumentFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        // Land the picker in Download: saved PDFs and office files pile up
        // there, and it is the folder people mean when they say "my documents".
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI,
                DocumentsContract.buildDocumentUri("com.android.externalstorage.documents",
                    "primary:" + Environment.DIRECTORY_DOWNLOADS));
        }
        startActivityForResult(call, intent, "documentFolderResult");
    }

    @ActivityCallback
    private void documentFolderResult(PluginCall call, ActivityResult result) {
        JSObject response = new JSObject();
        response.put("added", false);
        response.put("granted", false);
        Uri treeUri = result.getResultCode() == android.app.Activity.RESULT_OK && result.getData() != null
            ? result.getData().getData()
            : null;
        if (treeUri == null) {
            // Backing out of the picker is not a failure; say so instead of a silent zero.
            response.put("cancelled", true);
            call.resolve(response);
            return;
        }

        int grantFlags = result.getData().getFlags()
            & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if ((grantFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) {
            response.put("error", "Android did not grant permission to read that folder.");
            call.resolve(response);
            return;
        }

        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, grantFlags);
            Set<String> folders = new HashSet<>(folderPreferences().getStringSet(FOLDERS_KEY, Collections.emptySet()));
            boolean added = folders.add(treeUri.toString());
            folderPreferences().edit().putStringSet(FOLDERS_KEY, folders).apply();
            // `added` only means "new to OG"; the scan must run either way so a
            // retry after a failed first scan is not silently ignored.
            response.put("added", added);
            response.put("granted", true);
            response.put("folder", treeUri.toString());
            response.put("label", folderLabel(treeUri));
            call.resolve(response);
        } catch (SecurityException exception) {
            call.reject("Document folder access could not be persisted", exception);
        }
    }

    /** Picks a folder OG may write to, typically a folder on an SD card. */
    @PluginMethod
    public void chooseWritableFolder(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION
            | Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, intent, "writableFolderResult");
    }

    @ActivityCallback
    private void writableFolderResult(PluginCall call, ActivityResult result) {
        JSObject response = new JSObject();
        response.put("granted", false);
        Uri treeUri = result.getResultCode() == android.app.Activity.RESULT_OK && result.getData() != null
            ? result.getData().getData()
            : null;
        if (treeUri == null) {
            response.put("cancelled", true);
            call.resolve(response);
            return;
        }
        int flags = result.getData().getFlags()
            & (Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if ((flags & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0) {
            response.put("error", "Android did not grant write access to that folder.");
            call.resolve(response);
            return;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(treeUri, flags);
            folderPreferences().edit().putString(SAVE_FOLDER_KEY, treeUri.toString()).apply();
            response.put("granted", true);
            response.put("folder", treeUri.toString());
            response.put("label", folderLabel(treeUri));
            call.resolve(response);
        } catch (SecurityException exception) {
            call.reject("Save folder access could not be persisted", exception);
        }
    }

    /** Streams selected library files into a SAF folder without loading them into JS. */
    @PluginMethod
    public void copyToFolder(PluginCall call) {
        String folder = call.getString("folder");
        JSArray files = call.getArray("files");
        if (folder == null || !folder.startsWith("content://") || files == null || files.length() == 0) {
            call.reject("A writable folder and at least one file are required.");
            return;
        }
        scanner.execute(() -> {
            int copied = 0;
            long bytes = 0;
            JSArray copiedIndexes = new JSArray();
            JSArray errors = new JSArray();
            for (int index = 0; index < files.length(); index++) {
                String name = "file";
                try {
                    JSONObject file = files.getJSONObject(index);
                    String uri = file.optString("uri", "");
                    name = file.optString("name", "file");
                    String mime = file.optString("mime", "application/octet-stream");
                    if (uri.isEmpty()) throw new IOException("No readable device location.");
                    String displayName = uniqueDisplayName(folder, sanitizeFileName(name));
                    Uri treeUri = Uri.parse(folder);
                    Uri parent = DocumentsContract.buildDocumentUriUsingTree(
                        treeUri, DocumentsContract.getTreeDocumentId(treeUri));
                    Uri target = DocumentsContract.createDocument(
                        getContext().getContentResolver(), parent, mime, displayName);
                    if (target == null) throw new IOException("Android could not create the file.");
                    try (InputStream input = openSource(uri);
                         OutputStream output = getContext().getContentResolver().openOutputStream(target, "w")) {
                        if (input == null || output == null) throw new IOException("Android could not open that file.");
                        byte[] buffer = new byte[64 * 1024];
                        int read;
                        while ((read = input.read(buffer)) != -1) {
                            output.write(buffer, 0, read);
                            bytes += read;
                        }
                    }
                    copied++;
                    copiedIndexes.put(index);
                } catch (Exception exception) {
                    String message = exception.getMessage();
                    errors.put(name + ": " + (message == null ? "copy failed" : message));
                }
            }
            JSObject result = new JSObject();
            result.put("copied", copied);
            result.put("bytes", bytes);
            result.put("copiedIndexes", copiedIndexes);
            result.put("errors", errors);
            call.resolve(result);
        });
    }

    private InputStream openSource(String source) throws IOException {
        if (source.startsWith("content://")) {
            InputStream stream = getContext().getContentResolver().openInputStream(Uri.parse(source));
            if (stream == null) throw new IOException("Android could not read that file.");
            return stream;
        }
        String path = source.startsWith("file://") ? Uri.parse(source).getPath() : source;
        if (path == null || !path.startsWith("/")) throw new IOException("That file has no readable device location.");
        return new FileInputStream(path);
    }

    private static String sanitizeFileName(String name) {
        String safe = name == null ? "" : name.trim();
        safe = safe.replace('\\', '_').replace('/', '_').replace('\r', ' ').replace('\n', ' ').replace('\t', ' ');
        return TextUtils.isEmpty(safe) ? "OG file" : safe;
    }

    /** Avoid silently overwriting a file the user already keeps in that folder. */
    private String uniqueDisplayName(String folder, String name) {
        Set<String> existing = new HashSet<>();
        try {
            Uri treeUri = Uri.parse(folder);
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(
                treeUri, DocumentsContract.getTreeDocumentId(treeUri));
            Cursor cursor = getContext().getContentResolver().query(
                children,
                new String[]{DocumentsContract.Document.COLUMN_DISPLAY_NAME},
                null, null, null);
            if (cursor != null) {
                try {
                    int column = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                    while (column >= 0 && cursor.moveToNext()) {
                        String found = cursor.getString(column);
                        if (found != null) existing.add(found.toLowerCase(Locale.ROOT));
                    }
                } finally {
                    cursor.close();
                }
            }
        } catch (RuntimeException ignored) {
            // A provider may hide its child list; createDocument still reports conflicts.
        }
        if (!existing.contains(name.toLowerCase(Locale.ROOT))) return name;
        String base = name;
        String extension = "";
        int dot = name.lastIndexOf('.');
        if (dot > 0 && dot < name.length() - 1) {
            base = name.substring(0, dot);
            extension = name.substring(dot);
        }
        for (int attempt = 2; attempt <= 99; attempt++) {
            String candidate = base + " (" + attempt + ")" + extension;
            if (!existing.contains(candidate.toLowerCase(Locale.ROOT))) return candidate;
        }
        return base + " (" + System.currentTimeMillis() + ")" + extension;
    }

    /** True on Android 11+ once the user granted "All files access" to OG. */
    private static boolean allFilesAccessGranted() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return false;
        return Environment.isExternalStorageManager();
    }

    @PluginMethod
    public void hasAllFilesAccess(PluginCall call) {
        JSObject response = new JSObject();
        response.put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R);
        response.put("granted", allFilesAccessGranted());
        call.resolve(response);
    }

    /** Sends the user to Android's "All files access" screen for OG. */
    /** Friendly storage locations for the chip row. Never exposes a UUID as a label. */
    @PluginMethod
    public void listStorageVolumes(PluginCall call) {
        JSArray volumes = new JSArray();
        boolean found = false;
        File primary = Environment.getExternalStorageDirectory();
        String primaryPath = primary == null ? "" : primary.getAbsolutePath();
        synchronized (volumeLabels) {
            volumeLabels.clear();
            volumeLabels.put("internal", "Internal storage");
        }
        try {
            StorageManager manager = (StorageManager) getContext().getSystemService(Context.STORAGE_SERVICE);
            if (manager != null) {
                for (StorageVolume volume : manager.getStorageVolumes()) {
                    File dir = volume.getDirectory();
                    String path = dir == null ? "" : dir.getAbsolutePath();
                    String name = dir == null ? "" : dir.getName();
                    boolean isPrimary = volume.isPrimary() || (!path.isEmpty() && path.equals(primaryPath));
                    String id = isPrimary ? "internal" : (name.isEmpty() ? path : name);
                    String label = isPrimary ? "Internal storage" : friendlyVolumeLabel(volume, name);
                    JSObject info = new JSObject();
                    info.put("id", id);
                    info.put("label", label);
                    info.put("kind", isPrimary ? "internal" : "sd");
                    info.put("state", normalizeVolumeState(volume.getState()));
                    info.put("isPrimary", isPrimary);
                    addCapacity(info, dir);
                    if (!path.isEmpty()) info.put("rootPath", path);
                    volumes.put(info);
                    found = true;
                    synchronized (volumeLabels) {
                        if (!name.isEmpty()) volumeLabels.put(name, label);
                        volumeLabels.put(id, label);
                    }
                }
            }
        } catch (Exception ignored) {
            // StorageVolume is best effort; the fallback below keeps the app usable.
        }
        if (!found) {
            JSObject info = new JSObject();
            info.put("id", "internal");
            info.put("label", "Internal storage");
            info.put("kind", "internal");
            info.put("state", "mounted");
            info.put("isPrimary", true);
            addCapacity(info, primary);
            if (!primaryPath.isEmpty()) info.put("rootPath", primaryPath);
            volumes.put(info);
        }
        Set<String> folders = new HashSet<>(folderPreferences().getStringSet(FOLDERS_KEY, Collections.emptySet()));
        for (String folder : folders) {
            try {
                Uri uri = Uri.parse(folder);
                JSObject info = new JSObject();
                info.put("id", "allowed-folder:" + folder);
                info.put("label", folderLabel(uri));
                info.put("kind", "allowed-folder");
                info.put("state", "mounted");
                info.put("isPrimary", false);
                info.put("rootPath", folder);
                volumes.put(info);
            } catch (RuntimeException ignored) {
                // A revoked grant is still listed by the UI as a stale item shell.
            }
        }
        JSObject response = new JSObject();
        response.put("volumes", volumes);
        call.resolve(response);
    }

    private String friendlyVolumeLabel(StorageVolume volume, String fallback) {
        try {
            String description = volume.getDescription(getContext());
            if (description != null && !description.trim().isEmpty()) return description.trim();
        } catch (RuntimeException ignored) {
            // Some devices hide the description; fall back to a plain label.
        }
        return fallback == null || fallback.trim().isEmpty() ? "SD card" : "SD card";
    }

    /** Real used/free space, not just the size of OG's index. */
    private static void addCapacity(JSObject info, File directory) {
        if (directory == null) return;
        try {
            StatFs stat = new StatFs(directory.getAbsolutePath());
            long total = stat.getTotalBytes();
            long free = stat.getAvailableBytes();
            if (total <= 0) return;
            info.put("totalBytes", total);
            info.put("freeBytes", free);
            info.put("usedBytes", Math.max(0, total - free));
        } catch (RuntimeException ignored) {
            // Some volumes refuse StatFs without all-files access.
        }
    }

    private static String normalizeVolumeState(String state) {
        if (Environment.MEDIA_MOUNTED.equals(state)) return "mounted";
        if (Environment.MEDIA_UNMOUNTED.equals(state) || Environment.MEDIA_REMOVED.equals(state)
            || Environment.MEDIA_BAD_REMOVAL.equals(state) || Environment.MEDIA_EJECTING.equals(state)) return "unmounted";
        return "unreadable";
    }

    /** Tags a scan result with a stable id and a human label for the location chips. */
    private static void putVolumeMetadata(JSObject metadata, String volume) {
        String raw = volume == null ? "" : volume.trim();
        boolean internal = raw.isEmpty() || "primary".equals(raw)
            || "external_primary".equals(raw) || raw.startsWith("external_primary/");
        String id = internal ? "internal" : raw;
        String label = internal ? "Internal storage" : "SD card";
        if (!internal) {
            synchronized (volumeLabels) {
                String known = volumeLabels.get(id);
                if (known != null) label = known;
            }
        }
        metadata.put("volumeId", id);
        metadata.put("volumeKind", internal ? "internal" : "sd");
        metadata.put("volumeLabel", label);
    }

    @PluginMethod
    public void requestAllFilesAccess(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            JSObject response = new JSObject();
            response.put("supported", false);
            response.put("granted", false);
            call.resolve(response);
            return;
        }
        Intent intent = new Intent(
            Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION,
            Uri.parse("package:" + getContext().getPackageName())
        );
        try {
            startActivityForResult(call, intent, "allFilesAccessResult");
        } catch (android.content.ActivityNotFoundException exception) {
            try {
                startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION), "allFilesAccessResult");
            } catch (android.content.ActivityNotFoundException ignored) {
                call.reject("This device has no All files access settings screen.");
            }
        }
    }

    @ActivityCallback
    private void allFilesAccessResult(PluginCall call, ActivityResult result) {
        JSObject response = new JSObject();
        response.put("supported", true);
        response.put("granted", allFilesAccessGranted());
        call.resolve(response);
    }

    /**
     * Walks every shared-storage volume at the filesystem level. MediaStore only knows
     * media that something indexed; this is what makes OG a file manager — ebooks,
     * PDFs, office files and archives under Download/Books/Documents and app folders
     * all come from here. Android/data and Android/obb stay blocked by the OS.
     */
    @PluginMethod
    public void scanAllFiles(PluginCall call) {
        if (!allFilesAccessGranted()) {
            call.reject("All files access is off. Turn it on for OG in Android settings, then scan again.");
            return;
        }
        scanner.execute(() -> {
            List<JSObject> items = new ArrayList<>();
            List<String> warnings = new ArrayList<>();
            Set<String> visited = new HashSet<>();
            notifyScanProgress("files", 0);
            List<File> roots = sharedStorageRoots();
            if (roots.isEmpty()) warnings.add("No shared storage volume is mounted.");
            for (File root : roots) walkStorage(root, root, 0, items, warnings, visited);
            notifyScanProgress("files", items.size());
            resolveItemsWithWarnings(call, items, warnings);
        });
    }

    /** Primary shared storage plus every mounted SD card root. */
    private List<File> sharedStorageRoots() {
        List<File> roots = new ArrayList<>();
        File primary = Environment.getExternalStorageDirectory();
        if (primary != null) roots.add(primary);
        File[] appDirs = getContext().getExternalFilesDirs(null);
        if (appDirs != null) {
            for (File appDir : appDirs) {
                if (appDir == null) continue;
                String path = appDir.getAbsolutePath();
                int marker = path.indexOf("/Android/");
                if (marker <= 0) continue;
                File root = new File(path.substring(0, marker));
                if (!roots.contains(root) && root.isDirectory()) roots.add(root);
            }
        }
        return roots;
    }

    private void walkStorage(File root, File dir, int depth, List<JSObject> items, List<String> warnings, Set<String> visited) {
        if (depth > ALL_FILES_MAX_DEPTH || items.size() >= ALL_FILES_MAX_ITEMS) return;
        String canonical;
        try {
            canonical = dir.getCanonicalPath();
        } catch (IOException ignored) {
            return;
        }
        if (!visited.add(canonical)) return;
        File[] children = dir.listFiles();
        if (children == null) {
            if (depth <= 1) warnings.add(dir.getAbsolutePath() + " could not be listed.");
            return;
        }
        for (File child : children) {
            if (items.size() >= ALL_FILES_MAX_ITEMS) {
                warnings.add("Stopped after " + ALL_FILES_MAX_ITEMS + " files. Allow narrower folders for a larger library.");
                return;
            }
            if (child.isDirectory()) {
                if (!skippableDirectory(child)) walkStorage(root, child, depth + 1, items, warnings, visited);
                continue;
            }
            if (!child.isFile()) continue;
            String title = child.getName();
            String mime = mimeForFile(title);
            String kind = kindForFile(mime, title);
            String rootPath = root.getAbsolutePath();
            File parent = child.getParentFile();
            String parentPath = parent == null ? rootPath : parent.getAbsolutePath();
            String relativePath = parentPath.length() > rootPath.length()
                ? parentPath.substring(rootPath.length() + 1).replace('\\', '/')
                : "";
            JSObject metadata = new JSObject();
            metadata.put("source", "fileSystem");
            metadata.put("volume", volumeName(root));
            putVolumeMetadata(metadata, volumeName(root));
            metadata.put("relativePath", relativePath);
            metadata.put("createdAtSource", "lastModifiedFallback");
            long modifiedAt = child.lastModified();
            items.add(toItem(readableUri(child), title, mime, kind, child.length(), modifiedAt, modifiedAt, metadata));
            // Files run in the thousands here; progress every 400 keeps the bridge quiet.
            if (items.size() % 400 == 0) notifyScanProgress("files", items.size());
        }
    }

    /** Hidden dirs and the two OS-blocked Android subfolders; everything else is walked. */
    private static boolean skippableDirectory(File dir) {
        String name = dir.getName();
        if (name.startsWith(".")) return true;
        File parent = dir.getParentFile();
        boolean underAndroid = parent != null && "Android".equals(parent.getName());
        return underAndroid && (name.equals("data") || name.equals("obb"));
    }

    /** A read-only content:// URI for any shared-storage file (file:// crashes on API 24+). */
    private Uri readableUri(File file) {
        try {
            return FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        } catch (Exception ignored) {
            return Uri.fromFile(file);
        }
    }

    private static String mimeForFile(String title) {
        int dot = title.lastIndexOf('.');
        if (dot < 0 || dot == title.length() - 1) return "application/octet-stream";
        String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(title.substring(dot + 1).toLowerCase(Locale.ROOT));
        return mime == null ? "application/octet-stream" : mime;
    }

    /** MediaStore calls the primary volume `external_primary`; SD cards use their UUID. */
    private static String volumeName(File root) {
        File primary = Environment.getExternalStorageDirectory();
        return primary != null && primary.getAbsolutePath().equals(root.getAbsolutePath())
            ? "external_primary"
            : root.getName();
    }

    /** Human name for a tree URI: `primary:Download/eBooks` becomes `Download/eBooks`. */
    private static String folderLabel(Uri treeUri) {
        try {
            String documentId = DocumentsContract.getTreeDocumentId(treeUri);
            int separator = documentId.indexOf(':');
            String volume = separator >= 0 ? documentId.substring(0, separator) : "";
            String path = separator >= 0 ? documentId.substring(separator + 1) : documentId;
            if (!path.isEmpty()) return path;
            return volume.isEmpty() || volume.equals("primary") ? "Internal storage" : volume;
        } catch (Exception ignored) {
            String segment = treeUri.getLastPathSegment();
            return segment == null ? treeUri.toString() : segment;
        }
    }

    @PluginMethod
    public void getArtwork(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || !"content".equals(uri.getScheme())) {
            call.reject("Artwork requires a readable content:// media URI.");
            return;
        }
        artwork.execute(() -> {
            String dataUrl = null;
            MediaMetadataRetriever retriever = new MediaMetadataRetriever();
            try {
                retriever.setDataSource(getContext(), uri);
                Bitmap bitmap = null;
                byte[] embedded = retriever.getEmbeddedPicture();
                if (embedded != null && embedded.length > 0) {
                    bitmap = BitmapFactory.decodeByteArray(embedded, 0, embedded.length);
                }
                if (bitmap == null) {
                    bitmap = retriever.getFrameAtTime(1_000_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                }
                if (bitmap != null) {
                    bitmap = scaleToFit(bitmap, ARTWORK_MAX_PX);
                    ByteArrayOutputStream output = new ByteArrayOutputStream();
                    bitmap.compress(Bitmap.CompressFormat.JPEG, 86, output);
                    dataUrl = "data:image/jpeg;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
                }
            } catch (Exception ignored) {
                // Missing or undecodable artwork falls back to the app's own placeholder.
            } finally {
                try {
                    retriever.release();
                } catch (Exception ignored) {
                }
            }
            final String artwork = dataUrl;
            getBridge().executeOnMainThread(() -> {
                JSObject response = new JSObject();
                response.put("dataUrl", artwork == null ? JSONObject.NULL : artwork);
                call.resolve(response);
            });
        });
    }

    /**
     * Thumbnails for anything the player artwork path does not cover: photos are
     * sampled down from the original, PDFs render page one, and videos fall back
     * to a decoded frame.
     */
    @PluginMethod
    public void getThumbnail(PluginCall call) {
        String uriValue = call.getString("uri");
        String mime = call.getString("mime", "");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null) {
            call.reject("A thumbnail needs a file URI.");
            return;
        }
        // The grid asks for small thumbnails; the full-screen photo viewer
        // asks for a larger decode so the picture is sharp on a phone screen.
        Integer requestedMax = call.getInt("maxPx");
        final int maxPx = requestedMax == null
            ? ARTWORK_MAX_PX
            : Math.max(256, Math.min(2048, requestedMax));
        artwork.execute(() -> {
            Bitmap bitmap = null;
            String normalized = mime == null ? "" : mime.toLowerCase(Locale.ROOT);
            if (isGenericMime(normalized)) {
                // Rare formats often arrive with only a generic mime; ContentResolver
                // and the filename know the real type for decodable candidates.
                String resolved = null;
                try {
                    resolved = getContext().getContentResolver().getType(uri);
                } catch (Exception ignored) {
                    // Probe failures keep the generic type; decoding just skips.
                }
                if (resolved == null) {
                    String segment = uri.getLastPathSegment();
                    int dot = segment == null ? -1 : segment.lastIndexOf('.');
                    if (dot >= 0) {
                        resolved = MimeTypeMap.getSingleton()
                            .getMimeTypeFromExtension(segment.substring(dot + 1).toLowerCase(Locale.ROOT));
                    }
                }
                if (resolved != null) normalized = resolved.toLowerCase(Locale.ROOT);
            }
            try {
                if (normalized.startsWith("image/")) {
                    bitmap = decodeSampledImage(uri, maxPx);
                } else if (normalized.startsWith("application/pdf")
                    || uri.toString().toLowerCase(Locale.ROOT).endsWith(".pdf")) {
                    bitmap = renderPdfFirstPage(uri);
                } else if (normalized.startsWith("video/")) {
                    MediaMetadataRetriever retriever = new MediaMetadataRetriever();
                    try {
                        retriever.setDataSource(getContext(), uri);
                        bitmap = retriever.getFrameAtTime(1_000_000L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC);
                    } finally {
                        try {
                            retriever.release();
                        } catch (Exception ignored) {
                        }
                    }
                }
            } catch (Exception ignored) {
                // Undecodable files keep the app's own placeholder.
            }

            String dataUrl = null;
            if (bitmap != null) {
                Bitmap scaled = scaleToFit(bitmap, maxPx);
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                scaled.compress(Bitmap.CompressFormat.JPEG, 88, output);
                dataUrl = "data:image/jpeg;base64," + Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
                if (scaled != bitmap) scaled.recycle();
                bitmap.recycle();
            }
            final String result = dataUrl;
            getBridge().executeOnMainThread(() -> {
                JSObject response = new JSObject();
                response.put("dataUrl", result == null ? JSONObject.NULL : result);
                call.resolve(response);
            });
        });
    }

    /** True when the mime says "some file" rather than a real type (rare formats). */
    private static boolean isGenericMime(String mime) {
        if (mime == null || mime.isEmpty()) return true;
        return mime.equals("application/octet-stream")
            || mime.equals("application/binary")
            || mime.equals("application/unknown")
            || mime.equals("application/x-unknown")
            || mime.equals("binary/octet-stream")
            || mime.equals("*/*");
    }

    private Bitmap decodeSampledImage(Uri uri, int targetMaxPx) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
            BitmapFactory.decodeStream(input, null, bounds);
        }
        int sample = 1;
        while (bounds.outWidth > 0 && bounds.outHeight > 0
            && Math.max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= targetMaxPx) {
            sample *= 2;
        }
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
            return BitmapFactory.decodeStream(input, null, options);
        }
    }

    private Bitmap renderPdfFirstPage(Uri uri) throws IOException {
        try (ParcelFileDescriptor descriptor = getContext().getContentResolver().openFileDescriptor(uri, "r")) {
            if (descriptor == null) return null;
            try (PdfRenderer renderer = new PdfRenderer(descriptor)) {
                if (renderer.getPageCount() == 0) return null;
                try (PdfRenderer.Page page = renderer.openPage(0)) {
                    float ratio = (float) ARTWORK_MAX_PX / (float) Math.max(page.getWidth(), page.getHeight());
                    float scale = Math.min(1f, ratio);
                    int width = Math.max(1, Math.round(page.getWidth() * scale));
                    int height = Math.max(1, Math.round(page.getHeight() * scale));
                    Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
                    bitmap.eraseColor(android.graphics.Color.WHITE);
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
                    return bitmap;
                }
            }
        }
    }

    private Bitmap scaleToFit(Bitmap source, int maxPx) {
        int width = source.getWidth();
        int height = source.getHeight();
        if (width <= 0 || height <= 0 || Math.max(width, height) <= maxPx) return source;
        float ratio = (float) maxPx / (float) Math.max(width, height);
        return Bitmap.createScaledBitmap(source, Math.max(1, Math.round(width * ratio)),
            Math.max(1, Math.round(height * ratio)), true);
    }

    @PluginMethod
    public void scanDocuments(PluginCall call) {
        scanner.execute(() -> {
            try {
                List<String> warnings = new ArrayList<>();
                notifyScanProgress("documents", 0);
                List<JSObject> items = scanGrantedDocuments(warnings);
                notifyScanProgress("documents", items.size());
                // An empty result is a normal answer, not an error: the UI needs the
                // warnings to explain why nothing was found (private folder, revoked grant).
                resolveItemsWithWarnings(call, items, warnings);
            } catch (Exception exception) {
                rejectOnMainThread(call, "Granted document folders could not be scanned", exception);
            }
        });
    }

    @PluginMethod
    public void openFile(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null) {
            call.reject("Opening requires a readable content:// device file.");
            return;
        }
        String mime = call.getString("mime", "");
        if (mime == null || mime.trim().isEmpty() || isGenericMime(mime.trim().toLowerCase(Locale.ROOT))) {
            // Providers often hand back octet-stream for .epub/.docx/.blend; the
            // resolver or the file name usually knows the real type.
            mime = resolveMime(uri);
        }
        if ("application/pdf".equalsIgnoreCase(mime) || uri.toString().toLowerCase(Locale.ROOT).endsWith(".pdf")) {
            call.reject("PDF files should be opened in OG's document reader.");
            return;
        }
        try {
            Intent view = new Intent(Intent.ACTION_VIEW);
            view.setDataAndType(uri, mime);
            view.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            view.setClipData(ClipData.newRawUri("Open file", uri));
            // A chooser with no matching activity only shows Android's own "no apps"
            // sheet; checking first gives the user a clear, in-app message instead.
            if (view.resolveActivity(getContext().getPackageManager()) == null) {
                call.reject("No installed app can open this file format.");
                return;
            }
            getActivity().startActivity(Intent.createChooser(view, "Open with"));
            call.resolve();
        } catch (android.content.ActivityNotFoundException notFound) {
            call.reject("No installed app can open this file format.", notFound);
        } catch (Exception exception) {
            call.reject("No installed app could open this file.", exception);
        }
    }

    /**
     * One user-initiated https GET for the artwork and lyrics pickers. The
     * WebView's own fetch is subject to CORS; this stays on the native side so
     * a chosen cover can be downloaded and stored on the device. Nothing calls
     * it on its own: only an explicit search or cover tap does.
     */
    @PluginMethod
    public void httpGet(PluginCall call) {
        String urlValue = call.getString("url", "");
        if (urlValue == null || !urlValue.startsWith("https://")) {
            call.reject("Online lookups use https only.");
            return;
        }
        Integer requestedValue = call.getInt("maxBytes", 1500000);
        final int maxBytes = Math.max(1024, Math.min(requestedValue == null ? 1500000 : requestedValue, 8388608));
        new Thread(() -> {
            java.net.HttpURLConnection connection = null;
            try {
                connection = (java.net.HttpURLConnection) new java.net.URL(urlValue).openConnection();
                connection.setConnectTimeout(12000);
                connection.setReadTimeout(20000);
                connection.setInstanceFollowRedirects(true);
                connection.setRequestProperty("Accept", "*/*");
                connection.setRequestProperty("User-Agent", "OG/1.0 (Android; local library)");
                int status = connection.getResponseCode();
                if (status < 200 || status >= 300) {
                    call.reject("The lookup service answered " + status + ".");
                    return;
                }
                String contentType = connection.getContentType();
                String mime = contentType == null ? "" : contentType.split(";")[0].trim().toLowerCase(java.util.Locale.US);
                InputStream stream = connection.getInputStream();
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                int read;
                int total = 0;
                while ((read = stream.read(chunk)) != -1) {
                    total += read;
                    if (total > maxBytes) {
                        call.reject("The lookup answer was too large.");
                        return;
                    }
                    buffer.write(chunk, 0, read);
                }
                byte[] bytes = buffer.toByteArray();
                JSObject result = new JSObject();
                result.put("status", status);
                result.put("contentType", mime);
                if (mime.startsWith("image/")) {
                    result.put("base64", Base64.encodeToString(bytes, Base64.NO_WRAP));
                } else {
                    result.put("text", new String(bytes, StandardCharsets.UTF_8));
                }
                call.resolve(result);
            } catch (Exception exception) {
                String message = exception.getMessage();
                call.reject(message == null || message.isEmpty() ? "The online lookup failed." : message);
            } finally {
                if (connection != null) connection.disconnect();
            }
        }, "og-http-get").start();
    }

    /**
     * Opens an http(s) link in the user's browser. OG itself has no network
     * stack; this hands the URL to Android so lookups happen in a browser the
     * user already trusts and never inside the library.
     */
    @PluginMethod
    public void openExternal(PluginCall call) {
        String value = call.getString("url", "");
        Uri uri = value == null ? null : Uri.parse(value);
        String scheme = uri == null ? null : uri.getScheme();
        if (scheme == null || !("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme))) {
            call.reject("Only http and https links can be opened.");
            return;
        }
        try {
            Intent view = new Intent(Intent.ACTION_VIEW, uri);
            view.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (view.resolveActivity(getContext().getPackageManager()) == null) {
                call.reject("No installed app can open links.");
                return;
            }
            getContext().startActivity(view);
            call.resolve();
        } catch (Exception exception) {
            call.reject("The link could not be opened.", exception);
        }
    }

    /** Shares several selected files through Android's own share chooser. */
    @PluginMethod
    public void shareFiles(PluginCall call) {
        JSArray sourceUris = call.getArray("uris");
        if (sourceUris == null || sourceUris.length() == 0) {
            call.reject("Select at least one file to share.");
            return;
        }
        String mime = call.getString("mime", "*/*");
        String type = mime == null || mime.trim().isEmpty() ? "*/*" : mime;
        ArrayList<Uri> uris = new ArrayList<>();
        ClipData clip = null;
        try {
            for (int index = 0; index < sourceUris.length(); index++) {
                Uri uri = Uri.parse(sourceUris.getString(index));
                if (!"content".equals(uri.getScheme()) || uri.getAuthority() == null) continue;
                uris.add(uri);
                ClipData.Item item = new ClipData.Item(uri);
                if (clip == null) {
                    clip = new ClipData("Shared files", new String[]{ type }, item);
                } else {
                    clip.addItem(item);
                }
            }
        } catch (JSONException exception) {
            call.reject("The selected file locations are invalid.", exception);
            return;
        }
        if (uris.isEmpty()) {
            call.reject("Android sharing requires readable device files.");
            return;
        }
        try {
            Intent send = new Intent(Intent.ACTION_SEND_MULTIPLE);
            send.setType(type);
            send.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            if (clip != null) send.setClipData(clip);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Share files");
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception exception) {
            call.reject("Android could not open the file share chooser.", exception);
        }
    }

    /** Writes a photo to the home screen, lock screen or both. */
    @PluginMethod
    public void setWallpaper(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null) {
            call.reject("Choose a photo first.");
            return;
        }
        String target = call.getString("target", "both");
        int which;
        if ("home".equals(target)) {
            which = WallpaperManager.FLAG_SYSTEM;
        } else if ("lock".equals(target)) {
            which = WallpaperManager.FLAG_LOCK;
        } else {
            which = WallpaperManager.FLAG_SYSTEM | WallpaperManager.FLAG_LOCK;
        }
        final int flags = which;
        scanner.execute(() -> {
            InputStream input = null;
            try {
                WallpaperManager manager = WallpaperManager.getInstance(getContext());
                if (!manager.isWallpaperSupported()) {
                    rejectOnMainThread(call, "This device does not let apps change the wallpaper", new IllegalStateException("Wallpaper not supported"));
                    return;
                }
                input = openReadableStream(uri);
                if (input == null) throw new IOException("The photo could not be read");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                    manager.setStream(input, null, true, flags);
                } else {
                    manager.setStream(input);
                }
                getBridge().executeOnMainThread(() -> call.resolve());
            } catch (SecurityException exception) {
                rejectOnMainThread(call, "Android refused the wallpaper change", exception);
            } catch (Exception exception) {
                rejectOnMainThread(call, "The wallpaper could not be set", exception);
            } finally {
                if (input != null) {
                    try {
                        input.close();
                    } catch (Exception ignored) {
                        // The write already finished.
                    }
                }
            }
        });
    }

    /**
     * Copies the picked photos into private wallpaper frames and opens
     * Android's live wallpaper preview for the OG slideshow service.
     */
    @PluginMethod
    public void setLiveWallpaper(PluginCall call) {
        JSArray sourceUris = call.getArray("uris");
        if (sourceUris == null || sourceUris.length() == 0) {
            call.reject("Choose at least one photo for the live wallpaper.");
            return;
        }
        List<Uri> requested = new ArrayList<>();
        try {
            for (int index = 0; index < sourceUris.length() && requested.size() < 24; index++) {
                requested.add(Uri.parse(sourceUris.getString(index)));
            }
        } catch (JSONException exception) {
            call.reject("The selected files could not be found.", exception);
            return;
        }

        scanner.execute(() -> {
            // Frames are staged first: a failed re-selection must not wipe the
            // wallpaper that is currently on screen.
            File root = new File(getContext().getFilesDir(), "live-wallpaper");
            File staging = new File(getContext().getFilesDir(), "live-wallpaper-staging");
            deleteRecursively(staging);
            if (!staging.mkdirs()) {
                rejectOnMainThread(call, "OG could not prepare the live wallpaper folder", new IOException("Cannot create frame folder"));
                return;
            }

            int written = 0;
            for (int index = 0; index < requested.size(); index++) {
                Bitmap frame = null;
                try {
                    frame = decodeWallpaperFrame(requested.get(index), 1800);
                    if (frame == null) continue;
                    File target = new File(staging, String.format(Locale.ROOT, "frame_%02d.jpg", written));
                    try (FileOutputStream out = new FileOutputStream(target)) {
                        frame.compress(Bitmap.CompressFormat.JPEG, 86, out);
                    }
                    written++;
                } catch (Exception ignored) {
                    // One unreadable photo should not cancel the whole slideshow.
                } finally {
                    if (frame != null && !frame.isRecycled()) frame.recycle();
                }
            }

            if (written == 0) {
                deleteRecursively(staging);
                rejectOnMainThread(call, "None of the selected photos could be read", new IOException("No decodable frames"));
                return;
            }
            File previous = new File(getContext().getFilesDir(), "live-wallpaper-previous");
            deleteRecursively(previous);
            if (root.exists() && !root.renameTo(previous)) {
                deleteRecursively(staging);
                rejectOnMainThread(call, "OG could not replace the live wallpaper frames", new IOException("Cannot move old frame folder"));
                return;
            }
            if (!staging.renameTo(root)) {
                if (previous.exists()) previous.renameTo(root);
                deleteRecursively(staging);
                rejectOnMainThread(call, "OG could not save the live wallpaper frames", new IOException("Cannot replace frame folder"));
                return;
            }
            deleteRecursively(previous);

            getContext().getSharedPreferences("og_wallpaper", android.content.Context.MODE_PRIVATE)
                .edit()
                .putInt("frame_count", written)
                .apply();

            getBridge().executeOnMainThread(() -> {
                try {
                    Intent preview = new Intent(WallpaperManager.ACTION_CHANGE_LIVE_WALLPAPER);
                    preview.putExtra(
                        WallpaperManager.EXTRA_LIVE_WALLPAPER_COMPONENT,
                        new ComponentName(getContext(), OGLiveWallpaperService.class)
                    );
                    preview.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(preview);
                    call.resolve();
                } catch (Exception exception) {
                    call.reject("Android could not open the live wallpaper preview.", exception);
                }
            });
        });
    }

    private void deleteRecursively(File target) {
        if (target == null || !target.exists()) return;
        File[] children = target.listFiles();
        if (children != null) {
            for (File child : children) deleteRecursively(child);
        }
        if (!target.delete()) target.deleteOnExit();
    }

    /** Opens a provider, FileProvider or plain file location for reading. */
    private InputStream openReadableStream(Uri uri) throws IOException {
        if ("file".equals(uri.getScheme())) {
            String path = uri.getPath();
            return path == null ? null : new FileInputStream(path);
        }
        File direct = fileFromProviderUri(uri);
        if (direct != null && direct.exists()) return new FileInputStream(direct);
        try {
            return getContext().getContentResolver().openInputStream(uri);
        } catch (SecurityException exception) {
            throw new IOException("Android denied access to this photo", exception);
        }
    }

    /** Decodes a photo at a wallpaper-friendly size. */
    private Bitmap decodeWallpaperFrame(Uri uri, int maxEdge) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream probe = openReadableStream(uri)) {
            if (probe != null) BitmapFactory.decodeStream(probe, null, bounds);
        }
        int sample = 1;
        int longest = Math.max(bounds.outWidth, bounds.outHeight);
        while (longest / sample > maxEdge * 2) sample *= 2;

        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        Bitmap decoded;
        try (InputStream input = openReadableStream(uri)) {
            if (input == null) return null;
            decoded = BitmapFactory.decodeStream(input, null, options);
        }
        if (decoded == null) return null;
        int edge = Math.max(decoded.getWidth(), decoded.getHeight());
        if (edge <= maxEdge) return decoded;
        float scale = (float) maxEdge / (float) edge;
        Bitmap scaled = Bitmap.createScaledBitmap(
            decoded,
            Math.max(1, Math.round(decoded.getWidth() * scale)),
            Math.max(1, Math.round(decoded.getHeight() * scale)),
            true
        );
        if (scaled != decoded) decoded.recycle();
        return scaled;
    }

    /** Real mime from the provider, then the file extension, then octet-stream. */
    private String resolveMime(Uri uri) {
        try {
            String type = getContext().getContentResolver().getType(uri);
            if (type != null && !isGenericMime(type)) return type.toLowerCase(Locale.ROOT);
        } catch (Exception ignored) {
            // A provider that cannot answer falls through to the extension.
        }
        String segment = uri.getLastPathSegment();
        int dot = segment == null ? -1 : segment.lastIndexOf('.');
        if (dot >= 0 && dot < segment.length() - 1) {
            String mime = MimeTypeMap.getSingleton()
                .getMimeTypeFromExtension(segment.substring(dot + 1).toLowerCase(Locale.ROOT));
            if (mime != null) return mime;
        }
        return "application/octet-stream";
    }

    /**
     * Extracts a ZIP next to itself (or into Download/OG when the source is a
     * SAF document). Entry paths are checked against zip-slip. RAR/7z are not
     * supported in-app; the caller says so instead of pretending.
     */
    @PluginMethod
    public void extractArchive(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || uri.getScheme() == null) {
            call.reject("A readable archive URI is required.");
            return;
        }
        artwork.execute(() -> {
            try (InputStream raw = getContext().getContentResolver().openInputStream(uri)) {
                if (raw == null) throw new IOException("The archive could not be opened.");
                File source = fileFromProviderUri(uri);
                String stem = "Archive";
                File parent = null;
                if (source != null) {
                    String name = source.getName();
                    int dot = name.lastIndexOf('.');
                    stem = dot > 0 ? name.substring(0, dot) : name;
                    parent = source.getParentFile();
                }
                if (parent == null) {
                    parent = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), "OG");
                }
                if (!parent.exists() && !parent.mkdirs()) throw new IOException("Could not create the destination folder.");
                File target = uniqueDirectory(parent, stem);
                if (!target.mkdirs()) throw new IOException("Could not create " + target.getName());
                String root = target.getCanonicalPath();
                int count = 0;
                long bytes = 0;
                byte[] buffer = new byte[64 * 1024];
                try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(raw))) {
                    ZipEntry entry;
                    while ((entry = zip.getNextEntry()) != null) {
                        if (count >= 5000 || bytes >= 4L * 1024 * 1024 * 1024) break;
                        String entryName = entry.getName();
                        if (entryName == null || entryName.isEmpty()) continue;
                        File destination = new File(target, entryName);
                        if (!destination.getCanonicalPath().startsWith(root + File.separator)) continue;
                        if (entry.isDirectory()) {
                            destination.mkdirs();
                            continue;
                        }
                        File folder = destination.getParentFile();
                        if (folder != null && !folder.exists()) folder.mkdirs();
                        try (FileOutputStream out = new FileOutputStream(destination)) {
                            int read;
                            while ((read = zip.read(buffer)) != -1) {
                                out.write(buffer, 0, read);
                                bytes += read;
                            }
                        }
                        count++;
                    }
                }
                final int fileCount = count;
                final long totalBytes = bytes;
                final String folder = target.getAbsolutePath();
                getBridge().executeOnMainThread(() -> {
                    JSObject response = new JSObject();
                    response.put("folder", folder);
                    response.put("count", fileCount);
                    response.put("bytes", totalBytes);
                    call.resolve(response);
                });
            } catch (Exception exception) {
                rejectOnMainThread(call, "The archive could not be extracted", exception);
            }
        });
    }

    /** `Photos (2)` rather than overwriting an existing extraction folder. */
    private static File uniqueDirectory(File parent, String stem) {
        File candidate = new File(parent, stem);
        int suffix = 2;
        while (candidate.exists() && suffix < 1000) {
            candidate = new File(parent, stem + " (" + suffix + ")");
            suffix++;
        }
        return candidate;
    }

    /**
     * Deletes a file we can address directly: FileProvider paths from the
     * all-files scan and SAF document URIs from a granted folder. Gallery media
     * stays on requestMediaDelete so Android shows its own confirmation.
     */
    @PluginMethod
    public void deleteFile(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || uri.getScheme() == null) {
            call.reject("A device file URI is required.");
            return;
        }
        artwork.execute(() -> {
            try {
                File target = resolveFileForUri(uri);
                boolean deleted = false;
                if (target != null) {
                    if (!target.exists()) throw new IOException("The file no longer exists.");
                    deleted = target.delete();
                    // A provider-managed entry can still allow its own delete call.
                    if (!deleted && "content".equals(uri.getScheme())) deleted = deleteThroughProvider(uri);
                    if (!deleted && !hasAllFilesAccess()) throw allFilesAccessError(null);
                } else {
                    deleted = deleteThroughProvider(uri);
                }
                final boolean wasDeleted = deleted;
                getBridge().executeOnMainThread(() -> {
                    JSObject response = new JSObject();
                    response.put("deleted", wasDeleted);
                    call.resolve(response);
                });
            } catch (SecurityException denied) {
                rejectOnMainThread(call,
                    denied.getMessage() == null ? "Android did not allow this deletion." : denied.getMessage(), denied);
            } catch (Exception exception) {
                rejectOnMainThread(call, "The file could not be deleted", exception);
            }
        });
    }

    /** True when OG can write outside its own folders (Android 11+ all-files access). */
    private boolean hasAllFilesAccess() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.R || Environment.isExternalStorageManager();
    }

    private static SecurityException allFilesAccessError(Exception cause) {
        return new SecurityException(
            "Android only lets OG delete files outside its own folders with All files access. "
                + "Turn it on in Settings, then try again.", cause);
    }

    /**
     * Finds the real file behind any URI the scanner can produce: our own
     * FileProvider, file://, a SAF document id (`primary:Download/x.pdf`) or a
     * MediaStore row's data column. Deletion through a resolved path works even
     * for providers that refuse to delete their own documents.
     */
    private File resolveFileForUri(Uri uri) {
        String scheme = uri.getScheme();
        if ("file".equals(scheme)) {
            String path = uri.getPath();
            return path == null ? null : new File(path);
        }
        if (!"content".equals(scheme)) return null;
        File own = fileFromProviderUri(uri);
        if (own != null) return own;
        try (Cursor cursor = getContext().getContentResolver().query(
            uri, new String[]{MediaStore.MediaColumns.DATA}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(MediaStore.MediaColumns.DATA);
                if (index >= 0) {
                    String path = cursor.getString(index);
                    if (path != null && !path.isEmpty()) return new File(path);
                }
            }
        } catch (Exception ignored) {
            // Not a MediaStore row, or the provider hides its data column.
        }
        String documentPath = pathFromDocumentUri(uri);
        return documentPath == null ? null : new File(documentPath);
    }

    /** `primary:Download/x.pdf`, `home:...` and `raw:/storage/...` document ids. */
    private String pathFromDocumentUri(Uri uri) {
        try {
            if (!DocumentsContract.isDocumentUri(getContext(), uri)) return null;
            String documentId = DocumentsContract.getDocumentId(uri);
            if (documentId == null || documentId.isEmpty()) return null;
            if (documentId.startsWith("raw:")) return documentId.substring(4);
            int colon = documentId.indexOf(':');
            if (colon <= 0) return null;
            String volume = documentId.substring(0, colon);
            String relative = documentId.substring(colon + 1);
            String root;
            if ("primary".equalsIgnoreCase(volume) || "home".equalsIgnoreCase(volume)) {
                File base = Environment.getExternalStorageDirectory();
                root = base == null ? null : base.getAbsolutePath();
            } else if ("msf".equalsIgnoreCase(volume) || "image".equalsIgnoreCase(volume)
                || "video".equalsIgnoreCase(volume) || "audio".equalsIgnoreCase(volume)
                || "document".equalsIgnoreCase(volume) || "downloads".equalsIgnoreCase(volume)) {
                root = null;
            } else {
                root = "/storage/" + volume;
            }
            if (root == null) return null;
            File candidate = new File(root, relative);
            return candidate.exists() ? candidate.getAbsolutePath() : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    /** Provider-side delete, used when no path is expressible or the file is managed. */
    private boolean deleteThroughProvider(Uri uri) {
        ContentResolver resolver = getContext().getContentResolver();
        try {
            if (DocumentsContract.isDocumentUri(getContext(), uri)) {
                return DocumentsContract.deleteDocument(resolver, uri);
            }
            return resolver.delete(uri, null, null) > 0;
        } catch (SecurityException denied) {
            throw allFilesAccessError(denied);
        } catch (Exception unsupported) {
            throw new IllegalStateException(
                "This file is managed by another app and does not allow deletion from OG.", unsupported);
        }
    }

    /** Maps `content://<pkg>.fileprovider/root/...` back to the real file. */
    private File fileFromProviderUri(Uri uri) {
        if (!"content".equals(uri.getScheme())) return null;
        String authority = getContext().getPackageName() + ".fileprovider";
        if (!authority.equals(uri.getAuthority())) return null;
        String path = uri.getPath();
        if (path == null || !path.startsWith("/root/")) return null;
        return new File(path.substring("/root".length()));
    }

    /**
     * Text entries of a ZIP container (EPUB: META-INF/container.xml, the OPF
     * package and the XHTML chapters). Read natively so the EPUB reader needs no
     * unzip dependency in the web bundle.
     */
    @PluginMethod
    public void readArchiveText(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || uri.getScheme() == null) {
            call.reject("A readable archive URI is required.");
            return;
        }
        Integer requested = call.getInt("maxBytes");
        final int maxBytes = requested == null
            ? 16 * 1024 * 1024
            : Math.max(64 * 1024, Math.min(64 * 1024 * 1024, requested));
        artwork.execute(() -> {
            try (InputStream raw = getContext().getContentResolver().openInputStream(uri)) {
                if (raw == null) throw new IOException("The archive could not be opened.");
                try (ZipInputStream zip = new ZipInputStream(new BufferedInputStream(raw))) {
                    JSArray entries = new JSArray();
                    byte[] buffer = new byte[32 * 1024];
                    int total = 0;
                    boolean truncated = false;
                    ZipEntry entry;
                    while ((entry = zip.getNextEntry()) != null) {
                        if (entries.length() >= 4000) {
                            truncated = true;
                            break;
                        }
                        if (entry.isDirectory() || !isArchiveTextEntry(entry.getName())) continue;
                        ByteArrayOutputStream output = new ByteArrayOutputStream();
                        int count;
                        int entryBytes = 0;
                        while ((count = zip.read(buffer)) != -1) {
                            entryBytes += count;
                            if (entryBytes > 2 * 1024 * 1024 || total + entryBytes > maxBytes) {
                                truncated = true;
                                break;
                            }
                            output.write(buffer, 0, count);
                        }
                        total += entryBytes;
                        JSObject item = new JSObject();
                        item.put("name", entry.getName());
                        item.put("data", Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP));
                        entries.put(item);
                        if (total >= maxBytes) {
                            truncated = true;
                            break;
                        }
                    }
                    final boolean wasTruncated = truncated;
                    getBridge().executeOnMainThread(() -> {
                        JSObject response = new JSObject();
                        response.put("entries", entries);
                        response.put("truncated", wasTruncated);
                        call.resolve(response);
                    });
                }
            } catch (Exception exception) {
                rejectOnMainThread(call, "The archive could not be read", exception);
            }
        });
    }

    private static boolean isArchiveTextEntry(String name) {
        String lower = name == null ? "" : name.toLowerCase(Locale.ROOT);
        return lower.endsWith(".xml") || lower.endsWith(".opf") || lower.endsWith(".xhtml")
            || lower.endsWith(".html") || lower.endsWith(".htm") || lower.endsWith(".ncx");
    }

    /**
     * Reads any readable URI (MediaStore, SAF tree, FileProvider) as base64.
     * The document reader and the text viewer use this instead of the Filesystem
     * plugin, so a content:// file always opens even when its provider is unusual.
     */
    @PluginMethod
    public void readFileBytes(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || uri.getScheme() == null) {
            call.reject("A readable file URI is required.");
            return;
        }
        artwork.execute(() -> {
            try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
                if (input == null) throw new IOException("The provider returned no readable stream.");
                ByteArrayOutputStream output = new ByteArrayOutputStream();
                byte[] buffer = new byte[64 * 1024];
                int count;
                long total = 0;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > READ_FILE_MAX_BYTES) {
                        throw new IOException("This file is larger than " + (READ_FILE_MAX_BYTES / (1024 * 1024)) + " MB. Share it or open it in another app instead.");
                    }
                    output.write(buffer, 0, count);
                }
                String encoded = Base64.encodeToString(output.toByteArray(), Base64.NO_WRAP);
                getBridge().executeOnMainThread(() -> {
                    JSObject response = new JSObject();
                    response.put("data", encoded);
                    call.resolve(response);
                });
            } catch (Exception exception) {
                rejectOnMainThread(call, "The file could not be read", exception);
            }
        });
    }

    @PluginMethod
    public void shareFile(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null) {
            call.reject("Sharing requires a readable content:// device file.");
            return;
        }
        String title = call.getString("title", "Share file");
        String mime = call.getString("mime", "application/octet-stream");
        try {
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime == null || mime.trim().isEmpty() ? "application/octet-stream" : mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_TITLE, title);
            send.setClipData(ClipData.newRawUri(title == null || title.trim().isEmpty() ? "Shared file" : title, uri));
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, title == null || title.trim().isEmpty() ? "Share file" : title);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().startActivity(chooser);
            call.resolve();
        } catch (Exception exception) {
            call.reject("Android could not open the file share chooser.", exception);
        }
    }

    /**
     * Writes an edited photo (base64 JPEG from the canvas editor) into
     * Pictures/OG through MediaStore, so the copy shows up in the gallery and
     * carries a normal content:// URI that sharing understands.
     */
    @PluginMethod
    public void saveImage(PluginCall call) {
        String dataUrl = call.getString("dataUrl");
        if (dataUrl == null || !dataUrl.startsWith("data:image/")) {
            call.reject("Saving an edited photo requires a base64 image payload.");
            return;
        }
        int comma = dataUrl.indexOf(',');
        if (comma < 0) {
            call.reject("The edited photo payload is invalid.");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("Saving edited photos needs Android 10 or later.");
            return;
        }
        String requested = call.getString("name", "");
        String name = requested == null || requested.trim().isEmpty()
            ? "OG_" + System.currentTimeMillis() + ".jpg"
            : requested.trim().replaceAll("[^A-Za-z0-9_.-]", "_");
        if (!name.toLowerCase(Locale.ROOT).endsWith(".jpg")) name = name + ".jpg";

        byte[] bytes;
        try {
            bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
        } catch (IllegalArgumentException exception) {
            call.reject("The edited photo could not be decoded.", exception);
            return;
        }
        if (bytes.length == 0) {
            call.reject("The edited photo was empty.");
            return;
        }

        ContentResolver resolver = getContext().getContentResolver();
        ContentValues values = new ContentValues();
        values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
        values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
        values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/OG");
        values.put(MediaStore.Images.Media.IS_PENDING, 1);

        Uri target = null;
        try {
            target = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            if (target == null) {
                call.reject("Android could not create the edited photo.");
                return;
            }
            try (java.io.OutputStream out = resolver.openOutputStream(target)) {
                if (out == null) throw new IOException("No output stream for " + target);
                out.write(bytes);
            }
            ContentValues finished = new ContentValues();
            finished.put(MediaStore.Images.Media.IS_PENDING, 0);
            resolver.update(target, finished, null, null);

            JSObject result = new JSObject();
            result.put("id", stableId(target));
            result.put("uri", target.toString());
            result.put("name", name);
            result.put("size", bytes.length);
            call.resolve(result);
        } catch (Exception exception) {
            if (target != null) {
                try {
                    resolver.delete(target, null, null);
                } catch (Exception ignored) {
                    // The insert is already failing; leave the partial row alone.
                }
            }
            call.reject("The edited photo could not be saved.", exception);
        }
    }

    /**
     * Trims a video without re-encoding: samples between the two times are
     * remuxed into a new MP4 under Movies/OG through MediaStore. The cut starts
     * at the closest keyframe before the requested point, which is why the UI
     * reports the exact start it used.
     */
    @PluginMethod
    public void trimVideo(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri source = uriValue == null ? null : Uri.parse(uriValue);
        double startMs = call.getDouble("startMs", 0.0);
        double endMs = call.getDouble("endMs", 0.0);
        if (source == null || !"content".equals(source.getScheme())) {
            call.reject("Trimming needs a readable device video.");
            return;
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            call.reject("Trimming videos needs Android 10 or later.");
            return;
        }
        if (startMs < 0 || endMs <= startMs + 500) {
            call.reject("Choose a range at least half a second long.");
            return;
        }
        String requested = call.getString("name", "");
        String name = requested == null || requested.trim().isEmpty()
            ? "OG_trim_" + System.currentTimeMillis() + ".mp4"
            : requested.trim().replaceAll("[^A-Za-z0-9_.-]", "_");
        if (!name.toLowerCase(Locale.ROOT).endsWith(".mp4")) name = name + ".mp4";
        final String outputName = name;

        scanner.execute(() -> {
            File temp = new File(getContext().getCacheDir(), "og-trim-" + System.currentTimeMillis() + ".mp4");
            MediaExtractor extractor = new MediaExtractor();
            MediaMuxer muxer = null;
            try {
                extractor.setDataSource(getContext(), source, null);
                int trackCount = extractor.getTrackCount();
                muxer = new MediaMuxer(temp.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
                int[] muxerTrack = new int[trackCount];
                for (int index = 0; index < trackCount; index++) muxerTrack[index] = -1;
                int usedTracks = 0;
                for (int index = 0; index < trackCount; index++) {
                    MediaFormat format = extractor.getTrackFormat(index);
                    String mime = format.getString(MediaFormat.KEY_MIME);
                    if (mime == null) continue;
                    if (!mime.startsWith("video/") && !mime.startsWith("audio/")) continue;
                    extractor.selectTrack(index);
                    muxerTrack[index] = muxer.addTrack(format);
                    usedTracks++;
                }
                if (usedTracks == 0) {
                    rejectOnMainThread(call, "This video has no audio or video track to trim", new IllegalStateException("No muxable tracks"));
                    return;
                }

                long startUs = Math.round(startMs * 1000.0);
                long endUs = Math.round(endMs * 1000.0);
                muxer.start();
                extractor.seekTo(startUs, MediaExtractor.SEEK_TO_PREVIOUS_SYNC);

                ByteBuffer buffer = ByteBuffer.allocateDirect(4 * 1024 * 1024);
                MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
                long baseUs = -1;
                while (true) {
                    int size = extractor.readSampleData(buffer, 0);
                    if (size < 0) break;
                    long time = extractor.getSampleTime();
                    if (time < 0) break;
                    if (time >= endUs) break;
                    if (time < startUs) {
                        extractor.advance();
                        continue;
                    }
                    int trackIndex = extractor.getSampleTrackIndex();
                    if (trackIndex < 0 || trackIndex >= trackCount || muxerTrack[trackIndex] < 0) {
                        extractor.advance();
                        continue;
                    }
                    if (baseUs < 0) baseUs = time;
                    int flags = extractor.getSampleFlags();
                    info.offset = 0;
                    info.size = size;
                    info.presentationTimeUs = time - baseUs;
                    info.flags = (flags & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0;
                    muxer.writeSampleData(muxerTrack[trackIndex], buffer, info);
                    extractor.advance();
                }
                long producedMs = baseUs < 0 ? 0 : Math.max(0, (endUs - baseUs) / 1000);
                muxer.stop();
                muxer.release();
                muxer = null;
                extractor.release();
                extractor = null;

                if (temp.length() == 0) {
                    rejectOnMainThread(call, "The trimmed video came out empty", new IllegalStateException("Empty output"));
                    return;
                }

                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Video.Media.DISPLAY_NAME, outputName);
                values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
                values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/OG");
                values.put(MediaStore.Video.Media.IS_PENDING, 1);
                Uri target = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
                if (target == null) {
                    rejectOnMainThread(call, "Android could not create the trimmed video", new IllegalStateException("Insert failed"));
                    return;
                }
                try (InputStream in = new FileInputStream(temp); java.io.OutputStream out = resolver.openOutputStream(target)) {
                    if (out == null) throw new IOException("No output stream for " + target);
                    byte[] chunk = new byte[64 * 1024];
                    int read;
                    while ((read = in.read(chunk)) > 0) out.write(chunk, 0, read);
                }
                ContentValues finished = new ContentValues();
                finished.put(MediaStore.Video.Media.IS_PENDING, 0);
                resolver.update(target, finished, null, null);

                JSObject result = new JSObject();
                result.put("id", stableId(target));
                result.put("uri", target.toString());
                result.put("name", outputName);
                result.put("size", temp.length());
                result.put("durationMs", producedMs);
                call.resolve(result);
            } catch (Exception exception) {
                rejectOnMainThread(call, "The video could not be trimmed", exception);
            } finally {
                if (muxer != null) {
                    try { muxer.release(); } catch (Exception ignored) { /* already failing */ }
                }
                if (extractor != null) {
                    try { extractor.release(); } catch (Exception ignored) { /* already failing */ }
                }
                if (temp.exists() && !temp.delete()) temp.deleteOnExit();
            }
        });
    }

    @PluginMethod
    public void requestMediaDelete(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            call.reject("This device cannot confirm photo deletion.");
            return;
        }
        JSArray sourceUris = call.getArray("uris");
        if (sourceUris == null || sourceUris.length() == 0) {
            call.reject("Select at least one photo to delete.");
            return;
        }

        List<Uri> uris = new ArrayList<>();
        List<String> ids = new ArrayList<>();
        try {
            for (int index = 0; index < sourceUris.length(); index++) {
                Uri uri = Uri.parse(sourceUris.getString(index));
                List<String> segments = uri.getPathSegments();
                boolean supportedMedia = segments.contains("images") || segments.contains("video") || segments.contains("audio");
                if (!"content".equals(uri.getScheme()) || !"media".equals(uri.getAuthority())
                    || !segments.contains("media") || !supportedMedia) {
                    call.reject("This item cannot be deleted from the device here.");
                    return;
                }
                uris.add(uri);
                ids.add(stableId(uri));
            }
        } catch (JSONException | IllegalArgumentException exception) {
            call.reject("The selected files could not be found.", exception);
            return;
        }

        if (pendingDeleteCallbackId != null) {
            call.reject("Another deletion is already open. Try again.");
            return;
        }

        try {
            PendingIntent request = MediaStore.createDeleteRequest(getContext().getContentResolver(), uris);
            if (deleteRequestLauncher == null) {
                call.reject("Couldn't open Android's confirmation. Nothing was deleted.");
                return;
            }
            pendingDeleteCallbackId = call.getCallbackId();
            pendingDeleteIds = ids;
            getBridge().saveCall(call);
            deleteRequestLauncher.launch(new IntentSenderRequest.Builder(request.getIntentSender()).build());
        } catch (Exception exception) {
            getBridge().releaseCall(call);
            pendingDeleteCallbackId = null;
            pendingDeleteIds = Collections.emptyList();
            call.reject("Couldn't open Android's confirmation. Nothing was deleted.", exception);
        }
    }

    private void completeMediaDelete(int resultCode) {
        PluginCall call = getBridge().getSavedCall(pendingDeleteCallbackId);
        boolean deleted = resultCode == android.app.Activity.RESULT_OK;
        if (call != null) {
            JSObject response = new JSObject();
            response.put("deleted", deleted);
            response.put("ids", deleted ? new JSArray(pendingDeleteIds) : new JSArray());
            call.resolve(response);
            getBridge().releaseCall(call);
        }
        pendingDeleteCallbackId = null;
        pendingDeleteIds = Collections.emptyList();
    }

    /** Reports how many items are indexed so far, so the UI can show motion. */
    private void notifyScanProgress(String phase, int count) {
        JSObject payload = new JSObject();
        payload.put("phase", phase);
        payload.put("count", count);
        try {
            notifyListeners("scanProgress", payload);
        } catch (Exception ignored) {
            // Progress is best-effort; a failed event must never fail the scan.
        }
    }

    private void scanMediaAsync(PluginCall call) {
        scanner.execute(() -> {
            try {
                notifyScanProgress("media", 0);
                List<String> warnings = new ArrayList<>();
                List<JSObject> items = scanMediaItems(warnings);
                notifyScanProgress("media", items.size());
                attachWarningsOrReject(items, warnings, call, "No accessible media locations could be scanned.");
                resolveItems(call, items);
            } catch (Exception exception) {
                rejectOnMainThread(call, "Media could not be scanned", exception);
            }
        });
    }

    private String[] mediaPermissionAliases() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return new String[0];
        List<String> aliases = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 33) {
            if (!hasPermission(Manifest.permission.READ_MEDIA_IMAGES)
                && !(Build.VERSION.SDK_INT >= 34 && hasPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED))) {
                aliases.add("images");
            }
            if (!hasPermission(Manifest.permission.READ_MEDIA_VIDEO)
                && !(Build.VERSION.SDK_INT >= 34 && hasPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED))) {
                aliases.add("video");
            }
            if (!hasPermission(Manifest.permission.READ_MEDIA_AUDIO)) aliases.add("audio");
            if (Build.VERSION.SDK_INT >= 34
                && !hasPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED)
                && (aliases.contains("images") || aliases.contains("video"))) {
                aliases.add("selectedVisual");
            }
        } else if (!hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE)) {
            aliases.add("legacyStorage");
        }
        return aliases.toArray(new String[0]);
    }

    private List<JSObject> scanMediaItems(List<String> warnings) {
        List<JSObject> items = new ArrayList<>();
        if (Build.VERSION.SDK_INT < 33) {
            if (!hasPermission(Manifest.permission.READ_EXTERNAL_STORAGE)) {
                throw new SecurityException("Media access was denied. Allow media access in Android settings and scan again.");
            }
            scanMediaCollection(items, "image", externalImageCollections(warnings), warnings);
            notifyScanProgress("images", items.size());
            scanMediaCollection(items, "audio", externalAudioCollections(warnings), warnings);
            notifyScanProgress("audio", items.size());
            scanMediaCollection(items, "video", externalVideoCollections(warnings), warnings);
            notifyScanProgress("videos", items.size());
            return items;
        }

        boolean selectedVisual = Build.VERSION.SDK_INT >= 34
            && hasPermission(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED);
        if (hasPermission(Manifest.permission.READ_MEDIA_IMAGES) || selectedVisual) {
            scanMediaCollection(items, "image", externalImageCollections(warnings), warnings);
            notifyScanProgress("images", items.size());
        } else {
            warnings.add("Photo access was denied; photos were not scanned.");
        }
        if (hasPermission(Manifest.permission.READ_MEDIA_AUDIO)) {
            scanMediaCollection(items, "audio", externalAudioCollections(warnings), warnings);
            notifyScanProgress("audio", items.size());
        } else {
            warnings.add("Audio access was denied; audio was not scanned.");
        }
        if (hasPermission(Manifest.permission.READ_MEDIA_VIDEO) || selectedVisual) {
            scanMediaCollection(items, "video", externalVideoCollections(warnings), warnings);
            notifyScanProgress("videos", items.size());
        } else {
            warnings.add("Video access was denied; videos were not scanned.");
        }
        if (selectedVisual && (!hasPermission(Manifest.permission.READ_MEDIA_IMAGES)
            || !hasPermission(Manifest.permission.READ_MEDIA_VIDEO))) {
            warnings.add("Android granted access to selected photos/videos only; other media may be inaccessible.");
        }
        if (items.isEmpty() && !warnings.isEmpty()) throw new SecurityException(TextUtils.join(" ", warnings));
        return items;
    }

    private List<Uri> externalImageCollections(List<String> warnings) {
        List<Uri> collections = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                for (String volume : MediaStore.getExternalVolumeNames(getContext())) {
                    collections.add(MediaStore.Images.Media.getContentUri(volume));
                }
            } catch (Exception exception) {
                warnings.add("External photo volumes are not accessible: " + exception.getMessage());
            }
        } else {
            collections.add(MediaStore.Images.Media.EXTERNAL_CONTENT_URI);
        }
        return collections;
    }

    private List<Uri> externalAudioCollections(List<String> warnings) {
        List<Uri> collections = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                for (String volume : MediaStore.getExternalVolumeNames(getContext())) {
                    collections.add(MediaStore.Audio.Media.getContentUri(volume));
                }
            } catch (Exception exception) {
                warnings.add("External audio volumes are not accessible: " + exception.getMessage());
            }
        } else {
            collections.add(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI);
        }
        return collections;
    }

    private List<Uri> externalVideoCollections(List<String> warnings) {
        List<Uri> collections = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                for (String volume : MediaStore.getExternalVolumeNames(getContext())) {
                    collections.add(MediaStore.Video.Media.getContentUri(volume));
                }
            } catch (Exception exception) {
                warnings.add("External video volumes are not accessible: " + exception.getMessage());
            }
        } else {
            collections.add(MediaStore.Video.Media.EXTERNAL_CONTENT_URI);
        }
        return collections;
    }

    private void scanMediaCollection(List<JSObject> items, String kind, List<Uri> collections, List<String> warnings) {
        ContentResolver resolver = getContext().getContentResolver();
        List<String> columnList = new ArrayList<>();
        Collections.addAll(columnList,
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_ADDED,
            MediaStore.MediaColumns.DATE_MODIFIED);
        if (kind.equals("image")) columnList.add(MediaStore.Images.ImageColumns.DATE_TAKEN);
        if (kind.equals("audio")) {
            Collections.addAll(columnList, COLUMN_TITLE, COLUMN_ARTIST, COLUMN_ALBUM, COLUMN_DURATION);
        }
        if (kind.equals("video")) {
            Collections.addAll(columnList, COLUMN_TITLE, COLUMN_DURATION, COLUMN_WIDTH, COLUMN_HEIGHT);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) columnList.add(MediaStore.MediaColumns.RELATIVE_PATH);
        String[] columns = columnList.toArray(new String[0]);
        for (Uri collection : collections) {
            try (Cursor cursor = resolver.query(collection, columns, null, null, null)) {
                if (cursor == null) {
                    warnings.add("Media location " + collection.getLastPathSegment() + " returned no scan results.");
                    continue;
                }
                int idColumn = cursor.getColumnIndex(MediaStore.MediaColumns._ID);
                int nameColumn = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME);
                int mimeColumn = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE);
                int sizeColumn = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE);
                int addedColumn = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED);
                int modifiedColumn = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED);
                int relativePathColumn = cursor.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH);
                int takenColumn = kind.equals("image")
                    ? cursor.getColumnIndex(MediaStore.Images.ImageColumns.DATE_TAKEN)
                    : -1;
                int tagTitleColumn = cursor.getColumnIndex(COLUMN_TITLE);
                int artistColumn = cursor.getColumnIndex(COLUMN_ARTIST);
                int albumColumn = cursor.getColumnIndex(COLUMN_ALBUM);
                int durationColumn = cursor.getColumnIndex(COLUMN_DURATION);
                int widthColumn = cursor.getColumnIndex(COLUMN_WIDTH);
                int heightColumn = cursor.getColumnIndex(COLUMN_HEIGHT);
                int added = 0;
                while (cursor.moveToNext()) {
                    if (idColumn < 0) continue;
                    long rowId = cursor.getLong(idColumn);
                    Uri itemUri = ContentUris.withAppendedId(collection, rowId);
                    String displayName = stringValue(cursor, nameColumn, "Untitled");
                    String tagTitle = stringValue(cursor, tagTitleColumn, "").trim();
                    String artist = stringValue(cursor, artistColumn, "").trim();
                    String album = stringValue(cursor, albumColumn, "").trim();
                    long durationSeconds = longValue(cursor, durationColumn, 0);
                    String title = displayName;
                    if ((kind.equals("audio") || kind.equals("video"))
                        && !tagTitle.isEmpty() && !tagTitle.equalsIgnoreCase("<unknown>")) {
                        title = tagTitle;
                    }
                    String mime = stringValue(cursor, mimeColumn, "application/octet-stream");
                    long size = longValue(cursor, sizeColumn, 0);
                    long modifiedAt = secondsToMillis(longValue(cursor, modifiedColumn, 0));
                    long addedAt = secondsToMillis(longValue(cursor, addedColumn, 0));
                    long dateTaken = longValue(cursor, takenColumn, 0);
                    String relativePath = stringValue(cursor, relativePathColumn, "");
                    long createdAt = modifiedAt;
                    String createdAtSource = "dateModifiedFallback";
                    if (addedAt > 0) {
                        createdAt = addedAt;
                        createdAtSource = "dateAdded";
                    }
                    if (dateTaken > 0) {
                        createdAt = dateTaken;
                        createdAtSource = "dateTaken";
                    }

                    JSObject metadata = new JSObject();
                    metadata.put("source", "mediaStore");
                    metadata.put("createdAtSource", createdAtSource);
                    String volumeName = collection.getLastPathSegment();
                    metadata.put("volume", volumeName);
                    putVolumeMetadata(metadata, volumeName);
                    if (!relativePath.isEmpty()) metadata.put("relativePath", relativePath);
                    if (!title.equals(displayName)) metadata.put("fileName", displayName);
                    if (!artist.isEmpty() && !artist.equalsIgnoreCase("<unknown>")) metadata.put("artist", artist);
                    if (!album.isEmpty() && !album.equalsIgnoreCase("<unknown>")) metadata.put("album", album);
                    if (durationSeconds > 0) metadata.put("duration", durationSeconds);
                    if (kind.equals("video")) {
                        long width = longValue(cursor, widthColumn, 0);
                        long height = longValue(cursor, heightColumn, 0);
                        if (width > 0 && height > 0) {
                            metadata.put("width", width);
                            metadata.put("height", height);
                            metadata.put("resolution", width + "×" + height);
                        }
                    }
                    String hiddenReason = hiddenReason(title, relativePath, null);
                    if (hiddenReason != null) metadata.put("hiddenReason", hiddenReason);
                    if (kind.equals("image")) {
                        try {
                            metadata.put("sha256", sha256(itemUri));
                        } catch (IOException exception) {
                            warnings.add("Could not fingerprint " + title + " (" + itemUri + "): " + exception.getMessage());
                        }
                    }
                    if (dateTaken > 0) metadata.put("dateTaken", dateTaken);
                    items.add(toItem(itemUri, title, mime, kind, size, createdAt, modifiedAt, metadata));
                    added += 1;
                    if (added % PROGRESS_STEP == 0) notifyScanProgress(kind, items.size());
                }
            } catch (SecurityException ignored) {
                warnings.add("Media location " + collection + " became inaccessible during the scan.");
            } catch (Exception exception) {
                warnings.add("Media location " + collection + " could not be scanned: " + exception.getMessage());
            }
        }
    }

    private List<JSObject> scanGrantedDocuments(List<String> warnings) {
        List<JSObject> items = new ArrayList<>();
        ContentResolver resolver = getContext().getContentResolver();
        Set<String> persisted = new HashSet<>();
        for (android.content.UriPermission permission : resolver.getPersistedUriPermissions()) {
            if (permission.isReadPermission()) persisted.add(permission.getUri().toString());
        }

        notifyScanProgress("documents", 0);
        Set<String> folders = new HashSet<>(folderPreferences().getStringSet(FOLDERS_KEY, Collections.emptySet()));
        Set<String> staleFolders = new HashSet<>();
        for (String folder : folders) {
            if (!persisted.contains(folder)) {
                staleFolders.add(folder);
                warnings.add("Document folder access was revoked: " + folder);
                continue;
            }
            Uri treeUri = Uri.parse(folder);
            String rootDocumentId;
            try {
                rootDocumentId = DocumentsContract.getTreeDocumentId(treeUri);
                int storageSeparator = rootDocumentId.indexOf(':');
                String rootPath = storageSeparator >= 0 ? rootDocumentId.substring(storageSeparator + 1).replace('\\', '/') : "";
                int before = items.size();
                indexDocumentFolder(treeUri, rootDocumentId, rootPath, items, warnings);
                if (items.size() == before) warnings.add(emptyFolderWarning(rootPath));
            } catch (Exception exception) {
                warnings.add("Document folder " + folder + " could not be read: " + exception.getMessage());
            }
        }
        folders.removeAll(staleFolders);
        folderPreferences().edit().putStringSet(FOLDERS_KEY, folders).apply();
        scanVisibleStoreDocuments(items, warnings);
        return items;
    }

    private void indexDocumentFolder(Uri treeUri, String rootDocumentId, String rootPath, List<JSObject> items, List<String> warnings) {
        ContentResolver resolver = getContext().getContentResolver();
        ArrayDeque<DocumentNode> pending = new ArrayDeque<>();
        Set<String> visited = new HashSet<>();
        pending.add(new DocumentNode(rootDocumentId, rootPath, null));
        while (!pending.isEmpty()) {
            DocumentNode parent = pending.removeFirst();
            if (!visited.add(parent.id)) continue;
            Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parent.id);
            String[] columns = {
                DocumentsContract.Document.COLUMN_DOCUMENT_ID,
                DocumentsContract.Document.COLUMN_DISPLAY_NAME,
                DocumentsContract.Document.COLUMN_MIME_TYPE,
                DocumentsContract.Document.COLUMN_SIZE,
                DocumentsContract.Document.COLUMN_LAST_MODIFIED,
                DocumentsContract.Document.COLUMN_FLAGS
            };
            List<DocumentEntry> children = new ArrayList<>();
            try (Cursor cursor = resolver.query(childrenUri, columns, null, null, null)) {
                if (cursor == null) {
                    warnings.add("Document folder " + parent.path + " could not be listed (" + childrenUri + ").");
                    continue;
                }
                int idColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
                int nameColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
                int mimeColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
                int sizeColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
                int modifiedColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
                int flagsColumn = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_FLAGS);
                while (cursor.moveToNext()) {
                    if (idColumn < 0) continue;
                    String documentId = cursor.getString(idColumn);
                    if (documentId == null) continue;
                    children.add(new DocumentEntry(
                        documentId,
                        stringValue(cursor, nameColumn, "Untitled"),
                        stringValue(cursor, mimeColumn, "application/octet-stream"),
                        longValue(cursor, sizeColumn, 0),
                        longValue(cursor, modifiedColumn, 0),
                        longValue(cursor, flagsColumn, 0)
                    ));
                }
            } catch (Exception exception) {
                warnings.add("Document folder " + parent.path + " could not be read (" + childrenUri + "): " + exception.getMessage());
                continue;
            }

            boolean hasNoMedia = children.stream().anyMatch((child) -> child.title.equalsIgnoreCase(".nomedia"));
            if (parent.hiddenReason == null && hasNoMedia) {
                String reason = parent.hiddenReason != null ? parent.hiddenReason : "no-media-dir";
                Uri directoryUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, parent.id);
                addHiddenDirectory(items, treeUri, directoryUri, directoryTitle(parent.path), parent.path, reason);
            }

            for (DocumentEntry child : children) {
                String path = parent.path.isEmpty() ? child.title : parent.path + "/" + child.title;
                Uri documentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, child.id);
                boolean directory = DocumentsContract.Document.MIME_TYPE_DIR.equals(child.mime);
                String hiddenReason = parent.hiddenReason;
                if (hiddenReason == null && hasNoMedia) hiddenReason = "no-media-dir";
                if (hiddenReason == null && child.title.startsWith(".")) {
                    hiddenReason = directory ? "dot-directory" : "dotfile";
                }

                if (directory) {
                    if (hiddenReason != null) {
                        addHiddenDirectory(items, treeUri, documentUri, child.title, path, hiddenReason);
                    }
                    pending.addLast(new DocumentNode(child.id, path, hiddenReason));
                    continue;
                }

                JSObject metadata = documentMetadata(treeUri, child.id, child.flags, hiddenReason);
                metadata.put("relativePath", parent.path);
                String kind = kindForFile(child.mime, child.title);
                if (kindWasInferred(child.mime, child.title)) metadata.put("kindInferredFromExtension", true);
                if (kind.equals("image")) {
                    try {
                        metadata.put("sha256", sha256(documentUri));
                    } catch (IOException exception) {
                        warnings.add("Could not fingerprint " + path + " (" + documentUri + "): " + exception.getMessage());
                    }
                }
                items.add(toItem(documentUri, child.title, child.mime, kind, child.size, child.modifiedAt, child.modifiedAt, metadata));
                if (items.size() % PROGRESS_STEP == 0) notifyScanProgress("documents", items.size());
            }
        }
    }

    /**
     * Adds every document the OS already exposes through MediaStore's Files
     * collection: the app's own saved files on any device, and on older or more
     * permissive devices the whole visible document set. Rows already indexed
     * from a granted SAF tree are skipped by path so the same file never lands
     * twice under different URIs. Android 11+ hides other apps' non-media files
     * here — no permission short of All-Files-Access changes that, which this
     * app deliberately does not request.
     */
    private void scanVisibleStoreDocuments(List<JSObject> items, List<String> warnings) {
        Set<String> seen = new HashSet<>();
        for (JSObject item : items) {
            String title = item.optString("title", "");
            JSObject metadata = item.getJSObject("metadata");
            if (metadata == null || title.isEmpty()) continue;
            seen.add(documentKey(metadata.optString("relativePath", ""), title));
        }
        List<String> columnList = new ArrayList<>();
        Collections.addAll(columnList,
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.MIME_TYPE,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.DATE_ADDED,
            MediaStore.MediaColumns.DATE_MODIFIED);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) columnList.add(MediaStore.MediaColumns.RELATIVE_PATH);
        String[] columns = columnList.toArray(new String[0]);
        List<Uri> collections = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                for (String volume : MediaStore.getExternalVolumeNames(getContext())) {
                    collections.add(MediaStore.Files.getContentUri(volume));
                }
            } catch (Exception exception) {
                warnings.add("Device document volumes are not accessible: " + exception.getMessage());
            }
        } else {
            collections.add(MediaStore.Files.getContentUri("external"));
        }
        ContentResolver resolver = getContext().getContentResolver();
        StringBuilder placeholders = new StringBuilder();
        for (int index = 0; index < DOCUMENT_MIMES.length; index++) {
            placeholders.append(index == 0 ? "?" : ",?");
        }
        String selection = "mime_type IN (" + placeholders + ")";
        int added = 0;
        for (Uri collection : collections) {
            try (Cursor cursor = resolver.query(collection, columns, selection, DOCUMENT_MIMES, null)) {
                if (cursor == null) {
                    warnings.add("Device document location " + collection.getLastPathSegment() + " returned no scan results.");
                    continue;
                }
                int idColumn = cursor.getColumnIndex(MediaStore.MediaColumns._ID);
                int nameColumn = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME);
                int mimeColumn = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE);
                int sizeColumn = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE);
                int addedColumn = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_ADDED);
                int modifiedColumn = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED);
                int relativePathColumn = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    ? cursor.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH)
                    : -1;
                while (cursor.moveToNext()) {
                    if (idColumn < 0) continue;
                    Uri itemUri = ContentUris.withAppendedId(collection, cursor.getLong(idColumn));
                    String displayName = stringValue(cursor, nameColumn, "Untitled");
                    String mime = stringValue(cursor, mimeColumn, "application/octet-stream");
                    String relativePath = stringValue(cursor, relativePathColumn, "");
                    if (seen.contains(documentKey(relativePath, displayName))) continue;
                    long size = longValue(cursor, sizeColumn, 0);
                    long modifiedAt = secondsToMillis(longValue(cursor, modifiedColumn, 0));
                    long addedAt = secondsToMillis(longValue(cursor, addedColumn, 0));
                    long createdAt = addedAt > 0 ? addedAt : modifiedAt;
                    JSObject metadata = new JSObject();
                    metadata.put("source", "mediaStoreFiles");
                    metadata.put("createdAtSource", addedAt > 0 ? "dateAdded" : "dateModifiedFallback");
                    metadata.put("volume", collection.getLastPathSegment());
                    putVolumeMetadata(metadata, collection.getLastPathSegment());
                    if (!relativePath.isEmpty()) metadata.put("relativePath", relativePath);
                    String hiddenReason = hiddenReason(displayName, relativePath, null);
                    if (hiddenReason != null) metadata.put("hiddenReason", hiddenReason);
                    items.add(toItem(itemUri, displayName, mime, kindForFile(mime, displayName), size, createdAt, modifiedAt, metadata));
                    added += 1;
                    if (added % PROGRESS_STEP == 0) notifyScanProgress("documents", items.size());
                }
            } catch (SecurityException ignored) {
                warnings.add("Device document location " + collection + " became inaccessible during the scan.");
            } catch (Exception exception) {
                warnings.add("Device document location " + collection + " could not be scanned: " + exception.getMessage());
            }
        }
    }

    private String documentKey(String relativePath, String title) {
        String path = relativePath.replace('\\', '/');
        while (path.endsWith("/")) path = path.substring(0, path.length() - 1);
        return path.toLowerCase(Locale.ROOT) + "/" + title.toLowerCase(Locale.ROOT);
    }

    private void addHiddenDirectory(List<JSObject> items, Uri treeUri, Uri directoryUri, String title, String path, String reason) {
        JSObject metadata = documentMetadata(treeUri, DocumentsContract.getDocumentId(directoryUri), 0, reason);
        metadata.put("relativePath", path);
        items.add(toItem(directoryUri, title, DocumentsContract.Document.MIME_TYPE_DIR, "document", 0, 0, 0, metadata));
    }

    private JSObject documentMetadata(Uri treeUri, String documentId, long documentFlags, String hiddenReason) {
        JSObject metadata = new JSObject();
        metadata.put("source", "documentTree");
        metadata.put("volumeId", "allowed-folder");
        metadata.put("volumeKind", "allowed-folder");
        metadata.put("volumeLabel", "Allowed folders");
        metadata.put("folderUri", treeUri.toString());
        metadata.put("documentId", documentId);
        metadata.put("createdAtSource", "lastModifiedFallback");
        metadata.put("documentFlags", documentFlags);
        if (hiddenReason != null) metadata.put("hiddenReason", hiddenReason);
        return metadata;
    }

    private String directoryTitle(String path) {
        if (path.isEmpty()) return "Selected folder";
        int separator = path.lastIndexOf('/');
        return separator >= 0 ? path.substring(separator + 1) : path;
    }

    private JSObject toItem(Uri uri, String title, String mime, String kind, long size,
                            long createdAt, long modifiedAt, JSObject metadata) {
        JSObject item = new JSObject();
        item.put("id", stableId(uri));
        item.put("kind", kind);
        item.put("title", title);
        item.put("mime", mime);
        item.put("size", size);
        item.put("blobKey", JSONObject.NULL);
        item.put("sourcePath", uri.toString());
        item.put("sourceDevice", "android");
        item.put("createdAt", createdAt);
        item.put("modifiedAt", modifiedAt);
        item.put("tags", new JSArray());
        item.put("collections", new JSArray());
        JSObject flags = new JSObject();
        flags.put("pinned", false);
        flags.put("hidden", title.startsWith(".") || metadata.has("hiddenReason"));
        flags.put("vault", false);
        item.put("flags", flags);
        item.put("metadata", metadata);
        return item;
    }

    private String hiddenReason(String title, String relativePath, String inheritedReason) {
        if (inheritedReason != null) return inheritedReason;
        if (title.startsWith(".")) return "dotfile";
        String normalized = relativePath.replace('\\', '/');
        for (String segment : normalized.split("/")) {
            if (segment.equalsIgnoreCase(".nomedia")) return "no-media-dir";
            if (segment.startsWith(".")) return "dot-directory";
        }
        return null;
    }

    private String sha256(Uri uri) throws IOException {
        MessageDigest digest;
        try {
            digest = MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException exception) {
            throw new IllegalStateException("SHA-256 is unavailable", exception);
        }
        try (InputStream input = getContext().getContentResolver().openInputStream(uri)) {
            if (input == null) throw new IOException("provider returned no readable stream");
            byte[] buffer = new byte[32 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) digest.update(buffer, 0, count);
        }
        byte[] bytes = digest.digest();
        StringBuilder result = new StringBuilder(bytes.length * 2);
        for (byte value : bytes) result.append(String.format(java.util.Locale.ROOT, "%02x", value & 0xff));
        return result.toString();
    }

    private void attachWarningsOrReject(List<JSObject> items, List<String> warnings, PluginCall call, String emptyMessage) throws IOException {
        LinkedHashSet<String> uniqueWarnings = new LinkedHashSet<>(warnings);
        List<String> report = new ArrayList<>(uniqueWarnings);
        if (report.size() > 20) {
            report = new ArrayList<>(report.subList(0, 20));
            report.add("Additional scan issues were omitted.");
        }
        if (items.isEmpty() && !report.isEmpty()) throw new IOException(emptyMessage + " " + TextUtils.join(" ", report));
        if (report.isEmpty()) return;

        JSArray warningArray = new JSArray(report);
        for (JSObject item : items) {
            JSObject metadata = item.getJSObject("metadata");
            if (metadata != null) metadata.put("scanWarnings", warningArray);
        }
    }

    private String stableId(Uri uri) {
        String source = uri.toString();
        return UUID.nameUUIDFromBytes(source.getBytes(StandardCharsets.UTF_8)).toString();
    }

    private String kindForFile(String mime, String title) {
        String normalizedMime = mime == null ? "" : mime.trim().toLowerCase(java.util.Locale.ROOT);
        if (normalizedMime.startsWith("image/")) return "image";
        if (normalizedMime.startsWith("audio/")) return "audio";
        if (normalizedMime.startsWith("video/")) return "video";
        if (!isGenericMime(normalizedMime) && !normalizedMime.equals("application/x-matroska")) return "document";
        String kind = kindForExtension(title);
        return kind == null ? "document" : kind;
    }

    private boolean kindWasInferred(String mime, String title) {
        String normalizedMime = mime == null ? "" : mime.trim().toLowerCase(java.util.Locale.ROOT);
        return !normalizedMime.startsWith("image/") && !normalizedMime.startsWith("audio/")
            && !normalizedMime.startsWith("video/")
            && (isGenericMime(normalizedMime) || normalizedMime.equals("application/x-matroska"))
            && kindForExtension(title) != null;
    }

    private String kindForExtension(String title) {
        int dot = title.lastIndexOf('.');
        String extension = dot >= 0 ? title.substring(dot).toLowerCase(java.util.Locale.ROOT) : "";
        switch (extension) {
            case ".m4v":
            case ".mkv":
            case ".avi":
            case ".webm":
            case ".mp4":
            case ".mov":
            case ".mpeg":
            case ".mpg":
            case ".3gp":
                return "video";
            case ".flac":
            case ".ogg":
            case ".oga":
            case ".opus":
            case ".wav":
            case ".wave":
            case ".m4a":
            case ".aac":
            case ".mp3":
            case ".aiff":
                return "audio";
            default:
                return null;
        }
    }

    private String stringValue(Cursor cursor, int column, String fallback) {
        return column >= 0 && !cursor.isNull(column) ? cursor.getString(column) : fallback;
    }

    private long longValue(Cursor cursor, int column, long fallback) {
        return column >= 0 && !cursor.isNull(column) ? cursor.getLong(column) : fallback;
    }

    private long secondsToMillis(long seconds) {
        return seconds > 0 ? seconds * 1000 : 0;
    }

    private SharedPreferences folderPreferences() {
        return getContext().getSharedPreferences(FOLDERS_PREFS, android.content.Context.MODE_PRIVATE);
    }

    private void resolveItems(PluginCall call, List<JSObject> items) {
        JSArray resultItems = new JSArray(items);
        JSObject response = new JSObject();
        response.put("items", resultItems);
        getBridge().executeOnMainThread(() -> call.resolve(response));
    }

    /** Resolves a scan even when it found nothing, carrying the reasons back to the UI. */
    private void resolveItemsWithWarnings(PluginCall call, List<JSObject> items, List<String> warnings) {
        List<String> report = new ArrayList<>(new LinkedHashSet<>(warnings));
        if (report.size() > 20) {
            report = new ArrayList<>(report.subList(0, 20));
            report.add("Additional scan issues were omitted.");
        }
        JSObject response = new JSObject();
        response.put("items", new JSArray(items));
        response.put("warnings", new JSArray(report));
        getBridge().executeOnMainThread(() -> call.resolve(response));
    }

    /**
     * Explains an empty folder in terms the user can act on. Android hides other
     * apps' private storage from SAF entirely, so a book that a file manager shows
     * under Android/data cannot be indexed no matter which folder is granted.
     */
    private static String emptyFolderWarning(String rootPath) {
        String path = rootPath == null ? "" : rootPath.replace('\\', '/');
        if (path.startsWith("Android/data") || path.startsWith("Android/obb")) {
            return "Android blocks app-private folders such as " + path + ". Move the file to Download or Documents, then allow that folder.";
        }
        String label = path.isEmpty() ? "That folder" : path;
        return label + " has no readable files. If the file sits inside another app's storage (Kindle, Play Books, Adobe), copy it to Download first.";
    }

    private void rejectOnMainThread(PluginCall call, String message, Exception exception) {
        String detail = exception.getMessage();
        getBridge().executeOnMainThread(() -> call.reject(detail == null ? message : detail, exception));
    }

    private static final class DocumentNode {
        final String id;
        final String path;
        final String hiddenReason;

        DocumentNode(String id, String path, String hiddenReason) {
            this.id = id;
            this.path = path;
            this.hiddenReason = hiddenReason;
        }
    }

    private static final class DocumentEntry {
        final String id;
        final String title;
        final String mime;
        final long size;
        final long modifiedAt;
        final long flags;

        DocumentEntry(String id, String title, String mime, long size, long modifiedAt, long flags) {
            this.id = id;
            this.title = title;
            this.mime = mime;
            this.size = size;
            this.modifiedAt = modifiedAt;
            this.flags = flags;
        }
    }
}
