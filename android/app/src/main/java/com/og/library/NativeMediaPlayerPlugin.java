package com.og.library;

import android.content.Intent;
import android.net.Uri;
import android.util.Log;

import java.util.Locale;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeMediaPlayer")
public class NativeMediaPlayerPlugin extends Plugin implements MediaPlaybackEventHub.Listener {
    private static final String TAG = "OGMedia";
    private boolean playerActive;
    private String activeUri;
    private final java.util.concurrent.ExecutorService lyricsExecutor = java.util.concurrent.Executors.newSingleThreadExecutor();

    @PluginMethod
    public void readEmbeddedLyrics(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null) {
            call.reject("Android lyrics extraction requires a readable URI.");
            return;
        }
        lyricsExecutor.execute(() -> {
            String text = EmbeddedLyrics.extract(getContext(), uri);
            JSObject response = new JSObject();
            response.put("text", text == null ? "" : text);
            call.resolve(response);
        });
    }

    @PluginMethod
    public void open(PluginCall call) {
        String uriValue = call.getString("uri");
        Uri uri = uriValue == null ? null : Uri.parse(uriValue);
        if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null) {
            PlaybackService.discardStagedQueue(call.getData().optString("queueToken", ""));
            call.reject("Android playback requires a readable content:// media URI.");
            return;
        }
        if (playerActive) {
            PlaybackService.discardStagedQueue(call.getData().optString("queueToken", ""));
            call.reject("The native media player is already open.");
            return;
        }

        // Audio is owned by the React player surface; only the background
        // service is started here. Launching NativeMediaPlayerActivity for a
        // song put a second, unrelated player screen on top of it.
        String mimeValue = call.getData().optString("mime", "");
        boolean audioOnly = "audio".equals(call.getData().optString("mode", ""))
            || mimeValue.toLowerCase(Locale.ROOT).startsWith("audio/");
        if (audioOnly) {
            MediaPlaybackEventHub.setListener(this);
            String audioQueueToken = queueToken(call.getData());
            long audioStartPosition = Math.max(0, call.getData().optLong("startPositionMs", 0));
            PlaybackService.start(
                getContext(),
                uri,
                call.getData().optString("title", "Now playing"),
                call.getData().optString("artist", ""),
                mimeValue,
                audioStartPosition,
                audioQueueToken,
                call.getData().optBoolean("shuffle", false),
                call.getData().optString("repeat", "off"),
                (float) call.getData().optDouble("speed", 1)
            );
            JSObject audioResponse = new JSObject();
            audioResponse.put("uri", uriValue);
            audioResponse.put("positionMs", audioStartPosition);
            audioResponse.put("durationMs", 0);
            call.resolve(audioResponse);
            return;
        }

        playerActive = true;
        activeUri = uriValue;
        MediaPlaybackEventHub.setListener(this);
        Intent intent = new Intent(getContext(), NativeMediaPlayerActivity.class);
        intent.setData(uri);
        intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_TITLE, call.getData().optString("title", "Now playing"));
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_ARTIST, call.getData().optString("artist", ""));
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_MIME, call.getData().optString("mime", ""));
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_START_POSITION_MS, Math.max(0, call.getData().optLong("startPositionMs", 0)));
        String queueToken = queueToken(call.getData());
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_QUEUE_TOKEN, queueToken);
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_SHUFFLE, call.getData().optBoolean("shuffle", false));
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_REPEAT, call.getData().optString("repeat", "off"));
        intent.putExtra(NativeMediaPlayerActivity.EXTRA_SPEED, (float) call.getData().optDouble("speed", 1));
        try {
            startActivityForResult(call, intent, "playerResult");
        } catch (RuntimeException exception) {
            PlaybackService.discardStagedQueue(queueToken);
            playerActive = false;
            activeUri = null;
            MediaPlaybackEventHub.clearListener(this);
            call.reject("The Android media player could not be opened.", exception);
        }
    }

    @ActivityCallback
    private void playerResult(PluginCall call, ActivityResult result) {
        playerActive = false;
        MediaPlaybackEventHub.clearListener(this);
        JSObject response = new JSObject();
        String resultUri = result.getData() == null
            ? activeUri
            : result.getData().getStringExtra(NativeMediaPlayerActivity.EXTRA_URI);
        response.put("uri", resultUri == null ? "" : resultUri);
        if (result.getData() != null) {
            response.put("positionMs", result.getData().getLongExtra(NativeMediaPlayerActivity.EXTRA_POSITION_MS, 0));
            response.put("durationMs", result.getData().getLongExtra(NativeMediaPlayerActivity.EXTRA_DURATION_MS, 0));
        } else {
            response.put("positionMs", 0);
            response.put("durationMs", 0);
        }
        activeUri = null;
        call.resolve(response);
    }

    @Override
    public void onPlaybackPosition(String uri, long positionMs, long durationMs, boolean isPlaying) {
        JSObject event = new JSObject();
        event.put("uri", uri);
        event.put("positionMs", positionMs);
        event.put("durationMs", durationMs);
        event.put("isPlaying", isPlaying);
        notifyListeners("position", event);
    }

    @Override
    public void onPlaybackState(String uri, String state) {
        JSObject event = new JSObject();
        event.put("uri", uri);
        event.put("state", state);
        notifyListeners("state", event);
    }

    @Override
    public void onPlaybackAction(String action) {
        JSObject event = new JSObject();
        event.put("action", action);
        notifyListeners("state", event);
    }

    private void dispatch(PluginCall call, String action, double argument) {
        if (NativeMediaPlayerActivity.command(action, argument)) {
            call.resolve();
        } else {
            call.reject("No active playback session.");
        }
    }

    @PluginMethod
    public void toggle(PluginCall call) {
        dispatch(call, "toggle", 0);
    }

    @PluginMethod
    public void play(PluginCall call) {
        dispatch(call, "play", 0);
    }

    @PluginMethod
    public void pause(PluginCall call) {
        dispatch(call, "pause", 0);
    }

    @PluginMethod
    public void seekTo(PluginCall call) {
        dispatch(call, "seekTo", Math.max(0, call.getDouble("positionMs", 0.0)));
    }

    @PluginMethod
    public void setSpeed(PluginCall call) {
        double speed = call.getDouble("speed", 1.0);
        dispatch(call, "setSpeed", Math.min(4.0, Math.max(0.25, speed)));
    }

    /** Sleep timer: fade the last 15 s and pause; 0 cancels. */
    @PluginMethod
    public void setSleepFade(PluginCall call) {
        Double ms = call.getDouble("delayMs", 0.0);
        PlaybackService.setSleepFade(ms == null ? 0L : Math.max(0L, Math.round(ms)));
        call.resolve();
    }

    /** Applies the curve and effects the player sound studio sends. */
    @PluginMethod
    public void setEqualizer(PluginCall call) {
        Boolean enabled = call.getBoolean("enabled", false);
        JSArray gainsArray = call.getArray("gains");
        double[] gains = new double[]{0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
        try {
            if (gainsArray != null) {
                for (int index = 0; index < gains.length && index < gainsArray.length(); index++) {
                    Double value = gainsArray.getDouble(index);
                    gains[index] = value == null ? 0 : value;
                }
            }
        } catch (Exception ignored) {
            // A malformed curve still leaves a flat, safe equalizer.
        }
        Integer bass = call.getInt("bassBoost", 0);
        Integer space = call.getInt("virtualizer", 0);
        Integer loud = call.getInt("loudness", 0);
        Double headroom = call.getDouble("headroomDb", 0d);
        short room = PlaybackService.reverbPresetFor(call.getString("reverb"));
        PlaybackService.setEqualizer(
            Boolean.TRUE.equals(enabled),
            gains,
            bass == null ? 0 : bass,
            space == null ? 0 : space,
            loud == null ? 0 : loud,
            room,
            headroom == null ? 0d : headroom
        );
        call.resolve();
    }

    /** Latest 0–1 output levels from the Android Visualizer, for the sound studio. */
    @PluginMethod
    public void getSpectrum(PluginCall call) {
        JSArray levels = new JSArray();
        try {
            for (float level : PlaybackService.spectrum()) levels.put(level);
        } catch (Exception ignored) {
            // A spectrum snapshot is a nicety; an empty frame is safe.
        }
        JSObject result = new JSObject();
        result.put("levels", levels);
        call.resolve(result);
    }

    @PluginMethod
    public void setShuffle(PluginCall call) {
        dispatch(call, "setShuffle", call.getBoolean("enabled", false) ? 1 : 0);
    }

    @PluginMethod
    public void setRepeat(PluginCall call) {
        String mode = call.getString("mode", "off");
        double value = "one".equals(mode) ? 1 : "all".equals(mode) ? 2 : 0;
        dispatch(call, "setRepeat", value);
    }

    /**
     * Names the queue this call plays. A short queue travels inside the call and
     * is staged here; a long one was handed over in pieces beforehand and is
     * already waiting under its token. Either way the call itself stays small:
     * Capacitor saves the last call's options with the activity, and Android
     * kills the app rather than save about a megabyte of them.
     */
    private static String queueToken(JSObject data) {
        String token = data.optString("queueToken", "");
        return token == null || token.isEmpty()
            ? PlaybackService.stageQueue(data.optString("queue", "[]"))
            : token;
    }

    @PluginMethod
    public void stageQueueChunk(PluginCall call) {
        String token = call.getString("token");
        String chunk = call.getString("chunk");
        Integer index = call.getInt("index");
        Integer count = call.getInt("count");
        if (token == null || token.isEmpty() || chunk == null || index == null || count == null
            || index < 0 || count < 1 || index >= count) {
            call.reject("token, chunk, index and count are required.");
            return;
        }
        PlaybackService.appendQueueChunk(token, chunk, index, count);
        call.resolve();
    }

    @PluginMethod
    public void setQueue(PluginCall call) {
        String token = call.getString("queueToken", "");
        String queue = token != null && !token.isEmpty()
            ? PlaybackService.takeStagedQueue(token)
            : call.getString("queue", "[]");
        if (!PlaybackService.updateQueue(queue)) {
            call.reject("No active playback session.");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void next(PluginCall call) {
        dispatch(call, "next", 0);
    }

    @PluginMethod
    public void previous(PluginCall call) {
        dispatch(call, "previous", 0);
    }

    @PluginMethod
    public void skipTo(PluginCall call) {
        Integer index = call.getInt("index");
        if (index == null || index < 0) {
            call.reject("A non-negative queue index is required.");
            return;
        }
        dispatch(call, "skipTo", index);
    }

    @PluginMethod
    public void enterPictureInPicture(PluginCall call) {
        if (NativeMediaPlayerActivity.enterPictureInPicture()) {
            call.resolve();
        } else {
            call.reject("Picture-in-picture is not available for the active session.");
        }
    }

    @PluginMethod
    public void listTracks(PluginCall call) {
        JSArray tracks = new JSArray();
        try {
            for (String[] track : NativeMediaPlayerActivity.describeActiveTracks()) {
                JSObject entry = new JSObject();
                entry.put("type", track[0]);
                entry.put("groupId", track[1]);
                entry.put("label", track[2]);
                entry.put("selected", Boolean.parseBoolean(track[3]));
                entry.put("trackIndex", Integer.parseInt(track[4]));
                tracks.put(entry);
            }
        } catch (RuntimeException exception) {
            // A track descriptor the bridge cannot serialise must never take
            // the whole app down; an empty list degrades to the "no alternate
            // tracks" message.
            Log.w(TAG, "Could not describe active tracks", exception);
        }
        JSObject result = new JSObject();
        result.put("tracks", tracks);
        call.resolve(result);
    }

    @PluginMethod
    public void clearTrackOverride(PluginCall call) {
        String type = call.getString("type");
        if (type == null || !NativeMediaPlayerActivity.clearActiveTrackOverride(type)) {
            call.reject("The selected track override could not be cleared.");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void selectTrack(PluginCall call) {
        String type = call.getString("type");
        String groupId = call.getString("groupId");
        Integer trackIndex = call.getInt("trackIndex");
        if (type == null || groupId == null || trackIndex == null) {
            call.reject("type, groupId and trackIndex are required.");
            return;
        }
        if (!NativeMediaPlayerActivity.selectActiveTrack(type, groupId, trackIndex)) {
            call.reject("That track could not be selected on this media session.");
            return;
        }
        call.resolve();
    }
}
