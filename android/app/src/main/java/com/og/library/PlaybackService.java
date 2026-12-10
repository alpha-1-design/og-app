package com.og.library;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.audiofx.BassBoost;
import android.media.audiofx.Equalizer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.audiofx.PresetReverb;
import android.media.audiofx.Virtualizer;
import android.media.audiofx.Visualizer;
import android.net.Uri;
import android.os.Binder;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Base64;
import android.util.Log;
import android.support.v4.media.session.MediaSessionCompat;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.media.app.NotificationCompat.MediaStyle;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;

import java.io.File;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Owns the single ExoPlayer and MediaSession for OG playback. Keeping the
 * player here (instead of in the Activity) lets audio continue when the user
 * leaves the app, backed by a media-playback foreground service and an
 * ongoing media notification. The Activity binds to this service purely as a
 * UI controller.
 */
public class PlaybackService extends Service {
    static final String EXTRA_URI = "og.playback.uri";
    private static final String TAG = "OGPlayback";
    static final String EXTRA_TITLE = "og.playback.title";
    static final String EXTRA_ARTIST = "og.playback.artist";
    static final String EXTRA_MIME = "og.playback.mime";
    static final String EXTRA_START_POSITION_MS = "og.playback.startPositionMs";
    static final String EXTRA_QUEUE = "og.playback.queue";
    static final String EXTRA_QUEUE_TOKEN = "og.playback.queueToken";
    static final String EXTRA_ACTION_ARGUMENT = "og.playback.argument";
    static final String EXTRA_SHUFFLE = "og.playback.shuffle";
    static final String EXTRA_REPEAT = "og.playback.repeat";
    static final String EXTRA_SPEED = "og.playback.speed";

    private static final String ACTION_PLAY = "play";
    private static final String ACTION_PAUSE = "pause";
    private static final String ACTION_NEXT = "next";
    private static final String ACTION_PREVIOUS = "previous";
    private static final String ACTION_STOP = "stop";
    private static final String ACTION_SET_SHUFFLE = "setShuffle";
    private static final String ACTION_SET_REPEAT = "setRepeat";

    private static final String CHANNEL_ID = "og-playback";
    private static final int NOTIFICATION_ID = 0x504C;
    private static final long END_STOP_DELAY_MS = 1500L;
    private static final long POSITION_INTERVAL_MS = 500L;

    private static PlaybackService instance;
    private static final ConcurrentHashMap<String, String> stagedQueues = new ConcurrentHashMap<>();
    /** Queues still arriving in pieces, keyed by the token the pieces name. */
    private static final ConcurrentHashMap<String, StringBuilder> incomingQueues = new ConcurrentHashMap<>();

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final IBinder binder = new LocalBinder();

    /** Feeds the React player while no Activity is bound (audio-only playback). */
    private final Runnable positionPublisher = new Runnable() {
        @Override
        public void run() {
            publishPosition();
            handler.postDelayed(this, POSITION_INTERVAL_MS);
        }
    };

    private AudioManager audioManager;
    private AudioFocusRequest audioFocusRequest;
    private AudioManager.OnAudioFocusChangeListener focusListener;
    private boolean audioFocusRequested;

    private ExoPlayer player;
    private Player.Listener playerListener;
    private Runnable stopIdle;

    /** Android audio effects, all attached to the same playback session. */
    private Equalizer equalizer;
    private BassBoost bassBoost;
    private Virtualizer virtualizer;
    private LoudnessEnhancer loudness;
    private PresetReverb reverb;
    private Visualizer visualizer;
    private int visualizerSession;
    private static final int SPECTRUM_BINS = 64;
    private static final float[] spectrumLevels = new float[SPECTRUM_BINS];
    private static final Object spectrumLock = new Object();
    private int equalizerSession;
    private static boolean equalizerEnabled;
    private static double[] equalizerGains = {0, 0, 0, 0, 0, 0, 0, 0, 0, 0};
    /** Output trim from the equalizer's auto-headroom, kept separate from sleep fades. */
    private static float headroomGain = 1f;
    private static boolean sleepFading;
    private static int bassBoostStrength;
    private static int virtualizerStrength;
    private static int loudnessGain;
    private static short reverbPreset = PresetReverb.PRESET_NONE;
    private static final double[] EQUALIZER_BANDS = {31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000};

    /** Headphones out, Bluetooth gone: pause immediately. */
    private final BroadcastReceiver becomingNoisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (player != null) player.pause();
        }
    };

    private String currentUri;
    private String currentTitle = "Now playing";
    private String currentArtist = "";
    private String currentMime = "";
    private long startPositionMs;
    private boolean ended;
    private boolean pendingShuffle;
    private int pendingRepeat = Player.REPEAT_MODE_OFF;
    private String currentQueueJson = "[]";
    private float currentSpeed = 1f;
    private int sleepFadeToken;

    public final class LocalBinder extends Binder {
        PlaybackService getService() {
            return PlaybackService.this;
        }

        ExoPlayer getPlayer() {
            return player;
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        focusListener = focusChange -> {
            if (player == null) return;
            if (focusChange == AudioManager.AUDIOFOCUS_LOSS
                || focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
                // A call, the assistant or another player: stop instead of
                // playing into a conversation.
                player.pause();
            } else if (focusChange == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) {
                player.setVolume(0.25f * headroomGain);
            } else if (focusChange == AudioManager.AUDIOFOCUS_GAIN) {
                player.setVolume(headroomGain);
            }
        };
        createChannel();
        // Pulling headphones or disconnecting Bluetooth must never leave the
        // phone playing out loud.
        registerReceiver(becomingNoisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
        MediaSessionHolder.getOrCreate(getApplicationContext());
        // Vendor hardware decoders sometimes fail to initialise for a single
        // file. Without a fallback ExoPlayer keeps the audio renderer running
        // and leaves the picture black; with it the video is retried on the
        // next available decoder instead of dying silently.
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(getApplicationContext())
            .setEnableDecoderFallback(true);
        player = new ExoPlayer.Builder(getApplicationContext(), renderers).build();
        applyEqualizer();
        playerListener = new Player.Listener() {
            @Override
            public void onMediaMetadataChanged(MediaMetadata mediaMetadata) {
                if (mediaMetadata.title != null) currentTitle = mediaMetadata.title.toString();
                if (mediaMetadata.artist != null) currentArtist = mediaMetadata.artist.toString();
                Uri uri = player.getCurrentMediaItem() != null && player.getCurrentMediaItem().localConfiguration != null
                    ? player.getCurrentMediaItem().localConfiguration.uri : null;
                if (uri != null) MediaSessionHolder.attach(getApplicationContext(), uri, currentTitle, currentArtist);
                refreshSessionAndNotification();
            }

            @Override
            public void onPlaybackStateChanged(int playbackState) {
                refreshSessionAndNotification();
                // The audio session exists once the renderer is ready; attach then.
                if (playbackState == Player.STATE_READY) applyEqualizer();
                if (playbackState == Player.STATE_ENDED) {
                    // Keep the session alive so play/next still work after the
                    // last item instead of leaving a dead button behind.
                    ended = true;
                    cancelStopIdle();
                    if (currentUri != null) MediaPlaybackEventHub.publishState(currentUri, "ended");
                } else {
                    cancelStopIdle();
                }
            }

            @Override
            public void onMediaItemTransition(MediaItem mediaItem, int reason) {
                if (mediaItem != null && mediaItem.localConfiguration != null) {
                    currentUri = mediaItem.localConfiguration.uri.toString();
                    MediaMetadata metadata = mediaItem.mediaMetadata;
                    if (metadata.title != null) currentTitle = metadata.title.toString();
                    if (metadata.artist != null) currentArtist = metadata.artist.toString();
                    if (mediaItem.localConfiguration.mimeType != null) currentMime = mediaItem.localConfiguration.mimeType;
                    startPositionMs = 0;
                    MediaSessionHolder.attach(getApplicationContext(), mediaItem.localConfiguration.uri, currentTitle, currentArtist);
                    MediaPlaybackEventHub.publishState(currentUri, player != null && player.isPlaying() ? "playing" : "paused");
                }
                MediaSessionHolder.updateModes(pendingShuffle, pendingRepeat);
                refreshSessionAndNotification();
            }

            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                refreshSessionAndNotification();
                if (currentUri != null) {
                    MediaPlaybackEventHub.publishState(currentUri, isPlaying ? "playing" : "paused");
                }
            }
        };
        player.addListener(playerListener);
        handler.post(positionPublisher);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        String action = intent.getAction();
        if (action != null && !action.isEmpty()) {
            if (ACTION_STOP.equals(action)) {
                stop();
                return START_NOT_STICKY;
            }
            command(action, intent.getDoubleExtra(EXTRA_ACTION_ARGUMENT, 0));
            return START_STICKY;
        }

        String uriValue = intent.getStringExtra(EXTRA_URI);
        String queueJson = intent.getStringExtra(EXTRA_QUEUE);
        String stagedQueue = takeStagedQueue(intent.getStringExtra(EXTRA_QUEUE_TOKEN));
        if (queueJson == null) queueJson = stagedQueue;
        if (uriValue == null || uriValue.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        open(
            uriValue,
            intent.getStringExtra(EXTRA_TITLE),
            intent.getStringExtra(EXTRA_ARTIST),
            intent.getStringExtra(EXTRA_MIME),
            Math.max(0, intent.getLongExtra(EXTRA_START_POSITION_MS, 0)),
            queueJson,
            intent.getBooleanExtra(EXTRA_SHUFFLE, false),
            intent.getStringExtra(EXTRA_REPEAT),
            (float) intent.getDoubleExtra(EXTRA_SPEED, 1)
        );
        startForegroundWithNotification();
        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return binder;
    }

    @Override
    public void onDestroy() {
        if (instance == this) instance = null;
        try {
            unregisterReceiver(becomingNoisy);
        } catch (IllegalArgumentException ignored) {
            // Never registered (service died unusually early).
        }
        cancelStopIdle();
        handler.removeCallbacksAndMessages(null);
        releaseEqualizer();
        releaseVisualizer();
        if (player != null) {
            player.removeListener(playerListener);
            try {
                player.stop();
            } catch (RuntimeException ignored) {
            }
            player.release();
            player = null;
        }
        MediaSessionHolder.release();
        abandonAudioFocus();
        super.onDestroy();
    }

    /** Opens a new item, or resumes the current one when the same URI is requested. */
    private void open(String uriValue, String title, String artist, String mime, long startAt,
                      String queueJson, boolean shuffle, String repeat, float speed) {
        Uri uri = Uri.parse(uriValue);
        boolean same = uriValue.equals(currentUri);
        currentUri = uriValue;
        currentTitle = title == null || title.trim().isEmpty() ? "Now playing" : title;
        currentArtist = artist == null ? "" : artist;
        currentMime = mime == null ? "" : mime;
        startPositionMs = startAt;
        boolean queueChanged = !currentQueueJson.equals(queueJson == null ? "[]" : queueJson);
        currentQueueJson = queueJson == null ? "[]" : queueJson;
        pendingShuffle = shuffle;
        pendingRepeat = "one".equals(repeat) ? Player.REPEAT_MODE_ONE : "all".equals(repeat) ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF;
        currentSpeed = Math.max(0.25f, Math.min(4f, speed));
        cancelStopIdle();
        MediaSessionHolder.attach(getApplicationContext(), uri, currentTitle, currentArtist);

        if (same && ended) {
            // Re-opening a finished item starts it again from the beginning.
            ended = false;
        }
        if (same && player.getMediaItemCount() > 0 && !ended && startAt <= 0) {
            if (queueChanged) applyQueue(currentQueueJson);
            player.setShuffleModeEnabled(pendingShuffle);
            player.setRepeatMode(pendingRepeat);
            player.setPlaybackSpeed(currentSpeed);
            syncModesToJs();
            requestAudioFocus();
            refreshSessionAndNotification();
            return;
        }

        ended = false;
        player.stop();
        player.clearMediaItems();
        List<MediaItem> playlist = parseQueue(currentQueueJson, uriValue);
        int startIndex = 0;
        for (int index = 0; index < playlist.size(); index++) {
            if (uriValue.equals(playlist.get(index).localConfiguration.uri.toString())) { startIndex = index; break; }
        }
        player.setMediaItems(playlist, startIndex, startAt);
        player.setShuffleModeEnabled(pendingShuffle);
        player.setRepeatMode(pendingRepeat);
        player.setPlaybackSpeed(currentSpeed);
        requestAudioFocus();
        player.prepare();
        player.play();
        refreshSessionAndNotification();
    }

    static boolean updateQueue(String queueJson) {
        PlaybackService service = instance;
        if (service == null || service.player == null) return false;
        service.handler.post(() -> service.applyQueue(queueJson));
        return true;
    }

    private void applyQueue(String queueJson) {
        if (player == null || currentUri == null) return;
        String normalized = queueJson == null ? "[]" : queueJson;
        try {
            List<MediaItem> items = parseQueue(normalized, currentUri);
            int index = -1;
            for (int itemIndex = 0; itemIndex < items.size(); itemIndex++) {
                MediaItem item = items.get(itemIndex);
                if (item.localConfiguration != null && currentUri.equals(item.localConfiguration.uri.toString())) {
                    index = itemIndex;
                    break;
                }
            }
            if (index < 0) return;
            currentQueueJson = normalized;
            if (patchQueueAroundCurrent(items)) return;
            long position = Math.max(0, player.getCurrentPosition());
            boolean resume = player.getPlayWhenReady();
            player.setMediaItems(items, index, position);
            player.setShuffleModeEnabled(pendingShuffle);
            player.setRepeatMode(pendingRepeat);
            player.setPlaybackSpeed(currentSpeed);
            player.prepare();
            // Never force playback on: a queue edit made while paused stays paused.
            player.setPlayWhenReady(resume);
        } catch (RuntimeException exception) {
            Log.w("OGPlayback", "Could not update playback queue", exception);
        }
    }

    /**
     * Adds, removes and reorders entries around the item that is playing. Replacing
     * the whole playlist re-prepares the current track, which is heard as the song
     * dropping out whenever "Play next" or "Add to queue" is tapped.
     *
     * @return true when the change was applied without touching the playing item.
     */
    private boolean patchQueueAroundCurrent(List<MediaItem> items) {
        int oldCount = player.getMediaItemCount();
        int prefix = 0;
        while (prefix < oldCount && prefix < items.size()
            && sameMediaItem(player.getMediaItemAt(prefix), items.get(prefix))) {
            prefix++;
        }
        int suffix = 0;
        while (suffix < oldCount - prefix && suffix < items.size() - prefix
            && sameMediaItem(player.getMediaItemAt(oldCount - 1 - suffix), items.get(items.size() - 1 - suffix))) {
            suffix++;
        }
        int playing = player.getCurrentMediaItemIndex();
        // The playing item has to sit outside the range being replaced, or removing
        // that range would take it off the playlist.
        if (playing < prefix || playing >= oldCount - suffix) return false;
        int removed = oldCount - prefix - suffix;
        for (int offset = removed - 1; offset >= 0; offset--) {
            player.removeMediaItem(prefix + offset);
        }
        int added = items.size() - prefix - suffix;
        for (int offset = 0; offset < added; offset++) {
            player.addMediaItem(prefix + offset, items.get(prefix + offset));
        }
        player.setShuffleModeEnabled(pendingShuffle);
        player.setRepeatMode(pendingRepeat);
        return true;
    }

    private static boolean sameMediaItem(MediaItem first, MediaItem second) {
        String left = first.localConfiguration == null ? null : first.localConfiguration.uri.toString();
        String right = second.localConfiguration == null ? null : second.localConfiguration.uri.toString();
        return left != null && left.equals(right);
    }

    static String stageQueue(String queueJson) {
        String token = UUID.randomUUID().toString();
        stagedQueues.put(token, queueJson == null ? "[]" : queueJson);
        return token;
    }

    static void discardStagedQueue(String token) {
        if (token != null) {
            stagedQueues.remove(token);
            incomingQueues.remove(token);
        }
    }

    /**
     * Appends one piece of a queue that is too large to send as a single bridge
     * call. Capacitor keeps the last call's options in the activity's saved
     * state, and Android kills the app rather than saving about a megabyte of
     * it, so long queues arrive in pieces and are joined here. The last piece
     * moves the finished queue next to the ones staged in one go.
     */
    static void appendQueueChunk(String token, String chunk, int index, int count) {
        if (token == null || token.isEmpty() || chunk == null || count < 1 || index < 0 || index >= count) return;
        StringBuilder buffer = incomingQueues.get(token);
        if (buffer == null) {
            buffer = new StringBuilder();
            incomingQueues.put(token, buffer);
        }
        buffer.append(chunk);
        if (index == count - 1) {
            incomingQueues.remove(token);
            stagedQueues.put(token, buffer.toString());
        }
    }

    /**
     * Finds .srt/.vtt/.ass files sitting next to a downloaded video with the
     * same base name and hands them to ExoPlayer, so downloaded subtitles show
     * up in the player's subtitle menu without any extra step.
     */
    private List<MediaItem.SubtitleConfiguration> sidecarSubtitles(Uri videoUri) {
        List<MediaItem.SubtitleConfiguration> subtitles = new ArrayList<>();
        File video = fileFromProviderUri(videoUri);
        if (video == null) return subtitles;
        File directory = video.getParentFile();
        if (directory == null) return subtitles;
        String name = video.getName();
        int dot = name.lastIndexOf('.');
        String stem = (dot > 0 ? name.substring(0, dot) : name).toLowerCase(Locale.ROOT);
        File[] siblings = directory.listFiles();
        if (siblings == null) return subtitles;
        for (File sibling : siblings) {
            String siblingName = sibling.getName().toLowerCase(Locale.ROOT);
            if (!siblingName.startsWith(stem + ".")) continue;
            String mime;
            if (siblingName.endsWith(".srt")) mime = MimeTypes.APPLICATION_SUBRIP;
            else if (siblingName.endsWith(".vtt")) mime = MimeTypes.TEXT_VTT;
            else if (siblingName.endsWith(".ass") || siblingName.endsWith(".ssa")) mime = MimeTypes.TEXT_SSA;
            else continue;
            try {
                Uri subtitleUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", sibling);
                subtitles.add(new MediaItem.SubtitleConfiguration.Builder(subtitleUri)
                    .setMimeType(mime)
                    .setLanguage(languageForSubtitle(siblingName))
                    .build());
            } catch (Exception ignored) {
                // Not shareable through our provider; skip that file.
            }
        }
        return subtitles;
    }

    /** `movie.en.srt` becomes `en`; unknown names stay undetermined. */
    private static String languageForSubtitle(String fileName) {
        String base = fileName.substring(0, fileName.lastIndexOf('.'));
        int dot = base.lastIndexOf('.');
        if (dot < 0) return "und";
        String tag = base.substring(dot + 1);
        return tag.length() >= 2 && tag.length() <= 3 ? tag : "und";
    }

    /** Maps `content://<pkg>.fileprovider/root/...` back to the real file. */
    private static File fileFromProviderUri(Uri uri) {
        if (!"content".equals(uri.getScheme())) return null;
        String path = uri.getPath();
        if (path == null || !path.startsWith("/root/")) return null;
        return new File(path.substring("/root".length()));
    }

    static String takeStagedQueue(String token) {
        String queue = token == null ? null : stagedQueues.remove(token);
        return queue == null ? "[]" : queue;
    }

    private List<MediaItem> parseQueue(String queueJson, String fallbackUri) {
        List<MediaItem> result = new ArrayList<>();
        try {
            JSONArray entries = new JSONArray(queueJson == null ? "[]" : queueJson);
            for (int index = 0; index < entries.length(); index++) {
                JSONObject entry = entries.optJSONObject(index);
                if (entry == null) continue;
                Uri itemUri = Uri.parse(entry.optString("uri", ""));
                if (!"content".equals(itemUri.getScheme()) || itemUri.getAuthority() == null) continue;
                MediaItem.Builder builder = new MediaItem.Builder().setUri(itemUri);
                String mediaId = entry.optString("id", itemUri.toString());
                String itemTitle = entry.optString("title", "");
                String itemArtist = entry.optString("artist", "");
                MediaMetadata.Builder metadata = new MediaMetadata.Builder();
                if (!itemTitle.isEmpty()) metadata.setTitle(itemTitle);
                if (!itemArtist.isEmpty()) metadata.setArtist(itemArtist);
                byte[] artwork = artworkBytes(entry.optString("artwork", ""));
                if (artwork != null) metadata.setArtworkData(artwork, MediaMetadata.PICTURE_TYPE_FRONT_COVER);
                builder.setMediaId(mediaId).setMediaMetadata(metadata.build());
                String entryMime = entry.optString("mime", "");
                if (!entryMime.isEmpty()) builder.setMimeType(entryMime);
                if (entryMime.startsWith("video/")) {
                    List<MediaItem.SubtitleConfiguration> subtitles = sidecarSubtitles(itemUri);
                    if (!subtitles.isEmpty()) builder.setSubtitleConfigurations(subtitles);
                }
                result.add(builder.build());
            }
        } catch (Exception exception) {
            Log.w("OGPlayback", "Could not parse playback queue; using current item only", exception);
        }
        boolean containsCurrent = false;
        for (MediaItem item : result) {
            if (item.localConfiguration != null && fallbackUri.equals(item.localConfiguration.uri.toString())) {
                containsCurrent = true;
                break;
            }
        }
        if (!containsCurrent) result.add(0, MediaItem.fromUri(Uri.parse(fallbackUri)));
        return result;
    }

    /** Rebuilds and replays the current item after a playback error. */
    static void restart() {
        PlaybackService svc = instance;
        if (svc == null || svc.currentUri == null) return;
        svc.handler.post(() -> {
            if (svc.player == null) return;
            svc.ended = false;
            svc.cancelStopIdle();
            svc.player.stop();
            svc.player.clearMediaItems();
            List<MediaItem> playlist = svc.parseQueue(svc.currentQueueJson, svc.currentUri);
            int startIndex = 0;
            for (int index = 0; index < playlist.size(); index++) {
                if (svc.currentUri.equals(playlist.get(index).localConfiguration.uri.toString())) { startIndex = index; break; }
            }
            svc.player.setMediaItems(playlist, startIndex, svc.startPositionMs);
            svc.player.setShuffleModeEnabled(svc.pendingShuffle);
            svc.player.setRepeatMode(svc.pendingRepeat);
            svc.player.setPlaybackSpeed(svc.currentSpeed);
            svc.syncModesToJs();
            svc.requestAudioFocus();
            svc.player.prepare();
            svc.player.play();
            svc.refreshSessionAndNotification();
        });
    }

    /**
     * Applies the saved five-band curve to the current audio session. Safe to
     * call before playback: it simply does nothing until a session exists.
     */
    private void applyEqualizer() {
        if (player == null) return;
        try {
            int session = player.getAudioSessionId();
            if (session == 0) return;
            applyVisualizer(session);
            if (equalizer == null || equalizerSession != session) {
                releaseEqualizer();
                equalizer = new Equalizer(0, session);
                bassBoost = new BassBoost(0, session);
                virtualizer = new Virtualizer(0, session);
                loudness = new LoudnessEnhancer(session);
                reverb = new PresetReverb(0, session);
                equalizerSession = session;
            }
            equalizer.setEnabled(equalizerEnabled);
            applySoundEffects(equalizerEnabled);
            if (!equalizerEnabled) return;
            short bands = equalizer.getNumberOfBands();
            short[] range = equalizer.getBandLevelRange();
            for (short band = 0; band < bands; band++) {
                float hz = equalizer.getCenterFreq(band) / 1000f;
                double gain = gainForFrequency(hz);
                int millibels = (int) Math.round(gain * 100);
                millibels = Math.max(range[0], Math.min(range[1], millibels));
                equalizer.setBandLevel(band, (short) millibels);
            }
        } catch (RuntimeException ignored) {
            // No audio effect engine on this device (or the session went away).
        }
        if (!sleepFading) player.setVolume(headroomGain);
    }

    /** Applies the extra effects one by one: one unsupported effect must not kill the curve. */
    private void applySoundEffects(boolean on) {
        try {
            if (bassBoost != null) {
                bassBoost.setEnabled(on);
                if (on) bassBoost.setStrength((short) Math.max(0, Math.min(1000, bassBoostStrength * 10)));
            }
        } catch (RuntimeException ignored) { }
        try {
            if (virtualizer != null) {
                virtualizer.setEnabled(on);
                if (on) virtualizer.setStrength((short) Math.max(0, Math.min(1000, virtualizerStrength * 10)));
            }
        } catch (RuntimeException ignored) { }
        try {
            if (loudness != null) {
                loudness.setEnabled(on);
                if (on) loudness.setTargetGain(Math.max(0, Math.min(2000, loudnessGain * 20)));
            }
        } catch (RuntimeException ignored) { }
        try {
            if (reverb != null) {
                reverb.setEnabled(on);
                if (on) reverb.setPreset(reverbPreset);
            }
        } catch (RuntimeException ignored) { }
    }

    /** Our five bands mapped onto whatever band count the device exposes. */
    private static double gainForFrequency(float hz) {
        double best = 0;
        double bestDistance = Double.MAX_VALUE;
        double safeHz = Math.max(20, hz);
        for (int index = 0; index < EQUALIZER_BANDS.length && index < equalizerGains.length; index++) {
            double distance = Math.abs(Math.log(safeHz / EQUALIZER_BANDS[index]));
            if (distance < bestDistance) {
                bestDistance = distance;
                best = equalizerGains[index];
            }
        }
        return Math.max(-12, Math.min(12, best));
    }

    /** Attaches a Visualizer to the same session so the studio can show real output levels. */
    private void applyVisualizer(int session) {
        if (visualizer != null && visualizerSession == session) return;
        releaseVisualizer();
        try {
            visualizer = new Visualizer(session);
            int[] range = Visualizer.getCaptureSizeRange();
            visualizer.setCaptureSize(range[0]);
            visualizer.setDataCaptureListener(new Visualizer.OnDataCaptureListener() {
                @Override
                public void onWaveFormDataCapture(Visualizer visualizer, byte[] waveform, int samplingRate) {
                    // Frequency data is the useful half for the studio.
                }

                @Override
                public void onFftDataCapture(Visualizer visualizer, byte[] fft, int samplingRate) {
                    int bins = Math.max(1, fft.length / 2);
                    float[] next = new float[SPECTRUM_BINS];
                    for (int index = 0; index < SPECTRUM_BINS; index++) {
                        int source = Math.min(bins - 1, index * bins / SPECTRUM_BINS) * 2;
                        int magnitude = source < fft.length ? Math.abs(fft[source]) : 0;
                        next[index] = Math.min(1f, magnitude / 128f);
                    }
                    synchronized (spectrumLock) {
                        System.arraycopy(next, 0, spectrumLevels, 0, SPECTRUM_BINS);
                    }
                }
            }, Visualizer.getMaxCaptureRate() / 2, false, true);
            visualizer.setEnabled(true);
            visualizerSession = session;
        } catch (RuntimeException ignored) {
            // Some devices or audio paths refuse the Visualizer; the EQ still works.
        }
    }

    private void releaseVisualizer() {
        try {
            if (visualizer != null) {
                visualizer.setEnabled(false);
                visualizer.release();
            }
        } catch (RuntimeException ignored) {
            // Already released by the framework.
        }
        visualizer = null;
        visualizerSession = 0;
        synchronized (spectrumLock) {
            for (int index = 0; index < SPECTRUM_BINS; index++) spectrumLevels[index] = 0f;
        }
    }

    static float[] spectrum() {
        float[] copy = new float[SPECTRUM_BINS];
        synchronized (spectrumLock) {
            System.arraycopy(spectrumLevels, 0, copy, 0, SPECTRUM_BINS);
        }
        return copy;
    }

    private void releaseEqualizer() {
        try {
            if (equalizer != null) {
                equalizer.setEnabled(false);
                equalizer.release();
            }
            if (bassBoost != null) {
                bassBoost.setEnabled(false);
                bassBoost.release();
            }
            if (virtualizer != null) {
                virtualizer.setEnabled(false);
                virtualizer.release();
            }
            if (loudness != null) {
                loudness.setEnabled(false);
                loudness.release();
            }
            if (reverb != null) {
                reverb.setEnabled(false);
                reverb.release();
            }
        } catch (RuntimeException ignored) {
            // Already released by the framework.
        }
        equalizer = null;
        bassBoost = null;
        virtualizer = null;
        loudness = null;
        reverb = null;
    }

    /**
     * Sleep timer: fade the last 15 seconds down and pause. A later call
     * replaces the schedule, and 0 cancels it (pause, seek, new track).
     */
    static boolean setSleepFade(long delayMs) {
        PlaybackService svc = instance;
        if (svc == null || svc.player == null) return false;
        svc.handler.post(() -> svc.startSleepFade(delayMs));
        return true;
    }

    private void startSleepFade(long delayMs) {
        sleepFadeToken++;
        final int token = sleepFadeToken;
        if (player != null) player.setVolume(headroomGain);
        if (delayMs <= 0) return;
        sleepFading = true;
        long fadeMs = Math.min(15_000L, delayMs);
        long startAt = Math.max(0L, delayMs - fadeMs);
        handler.postDelayed(() -> sleepFadeStep(token, fadeMs, fadeMs), startAt);
    }

    private void sleepFadeStep(int token, long remainingMs, long fadeMs) {
        if (token != sleepFadeToken || player == null) return;
        if (remainingMs <= 0) {
            sleepFading = false;
            player.setVolume(headroomGain);
            player.pause();
            return;
        }
        float volume = (float) Math.max(0.04, remainingMs / (double) fadeMs);
        player.setVolume(Math.min(1f, volume * headroomGain));
        handler.postDelayed(() -> sleepFadeStep(token, remainingMs - 500L, fadeMs), 500L);
    }

    /** Stops a fade in progress and puts the volume back. */
    private void cancelSleepFade() {
        sleepFadeToken++;
        sleepFading = false;
        if (player != null) player.setVolume(headroomGain);
    }

    /** Maps the JS reverb names onto Android's PresetReverb constants. */
    static short reverbPresetFor(String name) {
        if (name == null) return PresetReverb.PRESET_NONE;
        switch (name) {
            case "smallRoom": return PresetReverb.PRESET_SMALLROOM;
            case "mediumRoom": return PresetReverb.PRESET_MEDIUMROOM;
            case "largeRoom": return PresetReverb.PRESET_LARGEROOM;
            case "hall": return PresetReverb.PRESET_LARGEHALL;
            default: return PresetReverb.PRESET_NONE;
        }
    }

    /** Called by the JS bridge; the sound is remembered even with no session yet. */
    static boolean setEqualizer(boolean enabled, double[] gains, int bass, int space, int loud, short room, double trimDb) {
        equalizerEnabled = enabled;
        double[] next = new double[EQUALIZER_BANDS.length];
        for (int index = 0; index < next.length; index++) {
            next[index] = gains != null && index < gains.length && Double.isFinite(gains[index])
                ? Math.max(-12, Math.min(12, gains[index]))
                : 0;
        }
        equalizerGains = next;
        bassBoostStrength = Math.max(0, Math.min(100, bass));
        virtualizerStrength = Math.max(0, Math.min(100, space));
        loudnessGain = Math.max(0, Math.min(100, loud));
        reverbPreset = room;
        double safeTrim = Double.isFinite(trimDb) ? Math.max(0, Math.min(12, trimDb)) : 0;
        headroomGain = (float) Math.pow(10, -safeTrim / 20);
        PlaybackService svc = instance;
        if (svc == null || svc.player == null) return false;
        svc.handler.post(svc::applyEqualizer);
        return true;
    }

    /**
     * Single entry point for the JS bridge (via NativeMediaPlayerActivity),
     * the lock-screen session and the notification actions.
     */
    static boolean command(String action, double argument) {
        final PlaybackService svc = instance;
        if (svc == null || svc.player == null) return false;
        svc.handler.post(() -> {
            if (svc.player == null) return;
            try {
                switch (action) {
                    case ACTION_PLAY:
                        svc.requestAudioFocus();
                        if (svc.player.getPlaybackState() == Player.STATE_ENDED) svc.player.seekToDefaultPosition();
                        svc.player.play();
                        break;
                    case ACTION_PAUSE:
                        svc.cancelSleepFade();
                        svc.player.pause();
                        break;
                    case "toggle":
                        if (svc.player.isPlaying()) {
                            svc.player.pause();
                        } else {
                            svc.requestAudioFocus();
                            if (svc.player.getPlaybackState() == Player.STATE_ENDED) svc.player.seekToDefaultPosition();
                            svc.player.play();
                        }
                        break;
                    case "seekTo":
                        svc.player.seekTo((long) argument);
                        break;
                    case "setSpeed":
                        svc.currentSpeed = (float) argument;
                        svc.player.setPlaybackSpeed(svc.currentSpeed);
                        break;
                    case ACTION_SET_SHUFFLE:
                        svc.pendingShuffle = argument > 0;
                        svc.player.setShuffleModeEnabled(svc.pendingShuffle);
                        MediaSessionHolder.updateModes(svc.pendingShuffle, svc.pendingRepeat);
                        MediaPlaybackEventHub.publishAction(svc.pendingShuffle ? "shuffle-on" : "shuffle-off");
                        break;
                    case ACTION_SET_REPEAT:
                        int repeatMode = (int) argument;
                        svc.pendingRepeat = repeatMode == 1 ? Player.REPEAT_MODE_ONE : repeatMode == 2 ? Player.REPEAT_MODE_ALL : Player.REPEAT_MODE_OFF;
                        svc.player.setRepeatMode(svc.pendingRepeat);
                        MediaSessionHolder.updateModes(svc.pendingShuffle, svc.pendingRepeat);
                        MediaPlaybackEventHub.publishAction(repeatMode == 1 ? "repeat-one" : repeatMode == 2 ? "repeat-all" : "repeat-off");
                        break;
                    case "skipTo":
                        int index = (int) argument;
                        if (index >= 0 && index < svc.player.getMediaItemCount()) {
                            svc.ended = false;
                            svc.cancelStopIdle();
                            svc.player.seekToDefaultPosition(index);
                            svc.requestAudioFocus();
                            svc.player.play();
                        }
                        break;
                    case ACTION_NEXT:
                        if (svc.pendingShuffle && svc.player.getMediaItemCount() > 1) {
                            svc.player.seekToNextMediaItem();
                            svc.player.play();
                        } else if (svc.player.hasNextMediaItem()) {
                            svc.player.seekToNextMediaItem();
                            svc.player.play();
                        } else if (svc.pendingRepeat == Player.REPEAT_MODE_ALL && svc.player.getMediaItemCount() > 0) {
                            svc.player.seekToDefaultPosition(0);
                            svc.player.play();
                        } else {
                            svc.player.pause();
                        }
                        break;
                    case ACTION_PREVIOUS:
                        if (svc.player.getCurrentPosition() > 4000) {
                            svc.player.seekTo(0);
                        } else if (svc.pendingShuffle) {
                            svc.player.seekToPreviousMediaItem();
                        } else if (svc.player.hasPreviousMediaItem()) {
                            svc.player.seekToPreviousMediaItem();
                        } else if (svc.pendingRepeat == Player.REPEAT_MODE_ALL && svc.player.getMediaItemCount() > 0) {
                            svc.player.seekToDefaultPosition(svc.player.getMediaItemCount() - 1);
                        } else {
                            svc.player.seekTo(0);
                        }
                        svc.player.play();
                        break;
                    case ACTION_STOP:
                        svc.stop();
                        return;
                    default:
                        return;
                }
                svc.refreshSessionAndNotification();
            } catch (RuntimeException ignored) {
                // A stale command must never take down the service.
            }
        });
        return true;
    }

    static List<String[]> describeTracks() {
        PlaybackService svc = instance;
        List<String[]> tracks = new ArrayList<>();
        if (svc == null || svc.player == null) return tracks;
        try {
            for (Tracks.Group group : svc.player.getCurrentTracks().getGroups()) {
                for (int index = 0; index < group.length; index++) {
                    Format format = group.getTrackFormat(index);
                    String type = group.getType() == C.TRACK_TYPE_TEXT
                        || (format.sampleMimeType != null && format.sampleMimeType.startsWith("text/"))
                        ? "text"
                        : group.getType() == C.TRACK_TYPE_VIDEO ? "video" : "audio";
                    String label = format.language == null ? type : type + " · " + format.language;
                    if (format.width > 0 && format.height > 0) label += " · " + format.width + "×" + format.height;
                    if (format.bitrate > 0) label += " · " + (format.bitrate / 1000) + " kbps";
                    tracks.add(new String[]{
                        type,
                        String.valueOf(group.getMediaTrackGroup()),
                        label,
                        String.valueOf(group.isTrackSelected(index)),
                        String.valueOf(index),
                    });
                }
            }
        } catch (RuntimeException exception) {
            // A released or mid-transition player must degrade to an empty
            // list instead of crashing the caller's process.
            Log.w(TAG, "Track enumeration failed", exception);
        }
        return tracks;
    }

    static boolean clearTrackOverride(String expectedType) {
        PlaybackService svc = instance;
        if (svc == null || svc.player == null || !("video".equals(expectedType) || "audio".equals(expectedType) || "text".equals(expectedType))) return false;
        int trackType = "video".equals(expectedType)
            ? C.TRACK_TYPE_VIDEO
            : "audio".equals(expectedType) ? C.TRACK_TYPE_AUDIO : C.TRACK_TYPE_TEXT;
        svc.player.setTrackSelectionParameters(
            svc.player.getTrackSelectionParameters().buildUpon()
                .clearOverridesOfType(trackType)
                .build()
        );
        return true;
    }

    static boolean selectTrack(String expectedType, String mediaTrackGroupId, int trackIndex) {
        PlaybackService svc = instance;
        if (svc == null || svc.player == null) return false;
        for (Tracks.Group group : svc.player.getCurrentTracks().getGroups()) {
            if (!String.valueOf(group.getMediaTrackGroup()).equals(mediaTrackGroupId)) continue;
            for (int index = 0; index < group.length; index++) {
                if (index != trackIndex) continue;
                Format format = group.getTrackFormat(index);
                String type = group.getType() == C.TRACK_TYPE_TEXT
                    || (format.sampleMimeType != null && format.sampleMimeType.startsWith("text/"))
                    ? "text"
                    : group.getType() == C.TRACK_TYPE_VIDEO ? "video" : "audio";
                if (!type.equals(expectedType)) return false;
                svc.player.setTrackSelectionParameters(
                    svc.player.getTrackSelectionParameters().buildUpon()
                        .addOverride(new TrackSelectionOverride(group.getMediaTrackGroup(), index))
                        .build()
                );
                return true;
            }
        }
        return false;
    }

    private void syncModesToJs() {
        MediaSessionHolder.updateModes(pendingShuffle, pendingRepeat);
        MediaPlaybackEventHub.publishAction(pendingShuffle ? "shuffle-on" : "shuffle-off");
        MediaPlaybackEventHub.publishAction(pendingRepeat == Player.REPEAT_MODE_ONE ? "repeat-one" : pendingRepeat == Player.REPEAT_MODE_ALL ? "repeat-all" : "repeat-off");
    }

    /** Streams position/duration to JS so the React player stays in sync. */
    private void publishPosition() {
        if (player == null || currentUri == null) return;
        MediaPlaybackEventHub.publish(
            currentUri,
            Math.max(0, player.getCurrentPosition()),
            Math.max(0, player.getDuration()),
            player.isPlaying()
        );
    }

    private void refreshSessionAndNotification() {
        if (player == null) return;
        MediaSessionHolder.updateModes(pendingShuffle, pendingRepeat);
        MediaSessionHolder.update(
            currentTitle,
            Math.max(0, player.getCurrentPosition()),
            Math.max(0, player.getDuration()),
            player.isPlaying()
        );
        updateNotification();
    }

    private void scheduleStopIdle() {
        cancelStopIdle();
        stopIdle = () -> {
            // A queued next item may already have replaced this player.
            if (player != null && player.isPlaying()) return;
            stop();
        };
        handler.postDelayed(stopIdle, END_STOP_DELAY_MS);
    }

    private void cancelStopIdle() {
        if (stopIdle != null) {
            handler.removeCallbacks(stopIdle);
            stopIdle = null;
        }
    }

    private void stop() {
        cancelStopIdle();
        NativeMediaPlayerActivity.finishActiveInstance();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    private void startForegroundWithNotification() {
        Notification notification = buildNotification();
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception exception) {
            // Even if the notification cannot be shown, playback in the service continues.
            stopSelf();
        }
    }

    private void updateNotification() {
        try {
            NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.notify(NOTIFICATION_ID, buildNotification());
        } catch (Exception ignored) {
            // POST_NOTIFICATIONS may be denied; background audio must still work.
        }
    }

    private Notification buildNotification() {
        boolean audioOnly = currentMime != null && currentMime.toLowerCase(Locale.ROOT).startsWith("audio/");
        Intent open;
        if (audioOnly) {
            // Songs belong to the in-app React player, never the native screen.
            open = new Intent(this, MainActivity.class);
        } else {
            open = new Intent(this, NativeMediaPlayerActivity.class);
            if (currentUri != null) {
                Uri uri = Uri.parse(currentUri);
                open.setData(uri);
                open.putExtra(NativeMediaPlayerActivity.EXTRA_TITLE, currentTitle);
                open.putExtra(NativeMediaPlayerActivity.EXTRA_ARTIST, currentArtist);
                open.putExtra(NativeMediaPlayerActivity.EXTRA_MIME, currentMime);
            }
            open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        open.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent content = PendingIntent.getActivity(this, 0, open, pendingFlags);

        boolean playing = player != null && player.isPlaying();
        String subtitle = currentArtist == null || currentArtist.isEmpty() ? "OG player" : currentArtist;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_play)
            .setContentTitle(currentTitle)
            .setContentText(subtitle)
            .setContentIntent(content)
            .setOnlyAlertOnce(true)
            .setOngoing(true)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setCategory(NotificationCompat.CATEGORY_TRANSPORT)
            .addAction(R.drawable.ic_player_skip_previous, "Previous", actionIntent(ACTION_PREVIOUS, 1))
            .addAction(
                playing ? R.drawable.ic_player_pause : R.drawable.ic_player_play,
                playing ? "Pause" : "Play",
                actionIntent(playing ? ACTION_PAUSE : ACTION_PLAY, 2)
            )
            .addAction(R.drawable.ic_player_skip_next, "Next", actionIntent(ACTION_NEXT, 3))
            .addAction(R.drawable.ic_player_close, "Stop", actionIntent(ACTION_STOP, 4));

        MediaSessionCompat session = MediaSessionHolder.getSession();
        if (session != null) {
            builder.setStyle(new MediaStyle()
                .setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0, 1, 2));
        }
        if (player != null && player.getCurrentMediaItem() != null) {
            byte[] artwork = player.getCurrentMediaItem().mediaMetadata.artworkData;
            if (artwork != null && artwork.length > 0) {
                Bitmap icon = BitmapFactory.decodeByteArray(artwork, 0, artwork.length);
                if (icon != null) builder.setLargeIcon(icon);
            }
        }
        return builder.build();
    }

    /** Scanner artwork arrives as a data:image/...;base64 data URL. */
    private static byte[] artworkBytes(String value) {
        if (value == null || !value.startsWith("data:image/")) return null;
        int comma = value.indexOf(',');
        if (comma < 0 || comma + 1 >= value.length()) return null;
        try {
            return Base64.decode(value.substring(comma + 1), Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            return null;
        }
    }

    private PendingIntent actionIntent(String action, int requestCode) {
        Intent intent = new Intent(this, PlaybackService.class).setAction(action);
        return PendingIntent.getService(this, requestCode, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "OG playback",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Music and video playing in the background");
        channel.setShowBadge(false);
        manager.createNotificationChannel(channel);
    }

    private void requestAudioFocus() {
        if (audioFocusRequested || audioManager == null) return;
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
            .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioFocusRequest request = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                .setAudioAttributes(attributes)
                .setOnAudioFocusChangeListener(focusListener)
                .build();
            audioFocusRequest = audioManager.requestAudioFocus(request) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
                ? request
                : null;
        } else {
            audioManager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
        audioFocusRequested = true;
    }

    private void abandonAudioFocus() {
        if (!audioFocusRequested || audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            if (audioFocusRequest != null) audioManager.abandonAudioFocusRequest(audioFocusRequest);
        } else {
            audioManager.abandonAudioFocus(focusListener);
        }
        audioFocusRequest = null;
        audioFocusRequested = false;
    }

    static void start(Context context, Uri uri, String title, String artist, String mime, long startPositionMs,
                      String queueToken, boolean shuffle, String repeat, float speed) {
        Intent intent = new Intent(context, PlaybackService.class);
        intent.putExtra(EXTRA_URI, uri.toString());
        intent.putExtra(EXTRA_TITLE, title);
        intent.putExtra(EXTRA_ARTIST, artist);
        intent.putExtra(EXTRA_MIME, mime);
        intent.putExtra(EXTRA_START_POSITION_MS, Math.max(0, startPositionMs));
        intent.putExtra(EXTRA_QUEUE_TOKEN, queueToken);
        intent.putExtra(EXTRA_SHUFFLE, shuffle);
        intent.putExtra(EXTRA_REPEAT, repeat == null ? "off" : repeat);
        intent.putExtra(EXTRA_SPEED, speed);
        try {
            ContextCompat.startForegroundService(context, intent);
        } catch (RuntimeException exception) {
            try {
                context.startService(intent);
            } catch (RuntimeException ignored) {
                // Foreground start is blocked; the Activity still reports the failure via its player.
            }
        }
    }

    static void stop(Context context) {
        Intent intent = new Intent(context, PlaybackService.class).setAction(ACTION_STOP);
        try {
            context.startService(intent);
        } catch (RuntimeException ignored) {
            // Service already stopped.
        }
    }
}
