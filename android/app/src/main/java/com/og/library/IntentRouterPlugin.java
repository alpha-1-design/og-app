package com.og.library;

import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

/**
 * Hands media that other apps send OG to the web layer, so the app can act as
 * an "Open with" viewer: photo/video/audio apps and file managers list OG for
 * ACTION_VIEW (and ACTION_SEND shares) because the manifest claims
 * image/*, video/*, audio/* and the matroska container. The web side decides
 * whether the payload is routable; this plugin only reports what arrived.
 */
@CapacitorPlugin(name = "IntentRouter")
public class IntentRouterPlugin extends Plugin {

    /**
     * Intents that arrived while the app was locked (or before the web layer
     * was listening). Capacitor does not copy onNewIntent into Activity.getIntent,
     * so without this a file shared into a locked OG would be lost.
     */
    private static JSObject pending;

    @PluginMethod
    public void getIncomingMedia(PluginCall call) {
        JSObject queued = takePending();
        call.resolve(queued != null ? queued : payload(bridge.getActivity().getIntent()));
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        JSObject incoming = payload(intent);
        pending = incoming;
        // Keep the activity's notion of "the" intent current for cold restarts.
        if (getActivity() != null) getActivity().setIntent(intent);
        notifyListeners("incomingMedia", incoming);
    }

    private static JSObject takePending() {
        JSObject queued = pending;
        pending = null;
        return queued;
    }

    private JSObject payload(Intent intent) {
        JSObject payload = new JSObject();
        String action = intent == null ? null : intent.getAction();
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(action)) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(action)) {
            Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            uri = stream instanceof Uri ? (Uri) stream : null;
        }
        String mime = (intent == null || uri == null) ? null : intent.getType();
        if ((mime == null || mime.isEmpty()) && uri != null) {
            try {
                mime = getContext().getContentResolver().getType(uri);
            } catch (Exception ignored) {
                // The grant may not cover probing; the web side falls back to the title.
            }
        }
        payload.put("action", action == null ? "" : action);
        payload.put("uri", uri == null ? JSONObject.NULL : uri.toString());
        payload.put("mime", mime == null ? "" : mime);
        payload.put("title", uri == null ? "" : displayName(uri));
        return payload;
    }

    /** Best-effort display name so the viewer can title a file OG did not scan itself. */
    private String displayName(Uri uri) {
        try (Cursor cursor = getContext().getContentResolver().query(uri, null, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (index >= 0 && !cursor.isNull(index)) return cursor.getString(index);
            }
        } catch (Exception ignored) {
            // Not queryable (plain file scheme, revoked grant) — fall through.
        }
        String last = uri.getLastPathSegment();
        return last == null ? "" : last;
    }
}
