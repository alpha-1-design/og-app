package com.og.library;

import android.content.Intent;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.SurfaceView;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.exoplayer.ExoPlayer;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public class NativeMediaPlayerActivity extends AppCompatActivity {
    static final String EXTRA_URI = "mediaUri";
    static final String EXTRA_TITLE = "mediaTitle";
    static final String EXTRA_ARTIST = "mediaArtist";
    static final String EXTRA_MIME = "mediaMime";
    static final String EXTRA_START_POSITION_MS = "startPositionMs";
    static final String EXTRA_POSITION_MS = "positionMs";
    static final String EXTRA_DURATION_MS = "durationMs";
    private static final long POSITION_INTERVAL_MS = 1000;
    private static NativeMediaPlayerActivity activeInstance;
    private final Handler handler = new Handler(Looper.getMainLooper());

    private ExoPlayer player;
    private SurfaceView surfaceView;
    private SeekBar seekBar;
    private TextView timeView;
    private TextView errorMessageView;
    private FrameLayout errorPanel;
    private Button playPauseButton;
    private Uri mediaUri;
    private String mediaTitle;
    private String mediaArtist = "";
    private boolean audioOnly;
    private long startPositionMs;
    private long scrubStartPositionMs;
    private boolean seeking;
    private boolean released;

    private final Runnable positionUpdater = new Runnable() {
        @Override
        public void run() {
            if (released) return;
            updateControls();
            publishPosition();
            handler.postDelayed(this, POSITION_INTERVAL_MS);
        }
    };

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_FULLSCREEN,
            WindowManager.LayoutParams.FLAG_FULLSCREEN
        );
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                closePlayer();
            }
        });

        mediaUri = getIntent().getData();
        mediaTitle = getIntent().getStringExtra(EXTRA_TITLE);
        if (mediaTitle == null || mediaTitle.trim().isEmpty()) mediaTitle = "Now playing";
        String artistExtra = getIntent().getStringExtra(EXTRA_ARTIST);
        mediaArtist = artistExtra == null ? "" : artistExtra.trim();
        String mimeExtra = getIntent().getStringExtra(EXTRA_MIME);
        audioOnly = mimeExtra != null && mimeExtra.toLowerCase(Locale.ROOT).startsWith("audio/");
        startPositionMs = Math.max(0, getIntent().getLongExtra(EXTRA_START_POSITION_MS, 0));
        if (mediaUri == null || !"content".equals(mediaUri.getScheme())) {
            finish();
            return;
        }

        buildPlayerUi();
        initializePlayer();
        handler.post(positionUpdater);
        activeInstance = this;
    }

    /** Control surface for the JS bridge while playback is active; false when no session exists. */
    static boolean command(String action, double argument) {
        final NativeMediaPlayerActivity instance = activeInstance;
        if (instance == null || instance.released || instance.player == null) return false;
        instance.handler.post(() -> {
            if (instance.player == null) return;
            switch (action) {
                case "play":
                    instance.player.play();
                    break;
                case "pause":
                    instance.player.pause();
                    break;
                case "toggle":
                    if (instance.player.isPlaying()) instance.player.pause();
                    else instance.player.play();
                    break;
                case "seekTo":
                    instance.player.seekTo((long) argument);
                    break;
                case "setSpeed":
                    instance.player.setPlaybackSpeed((float) argument);
                    break;
                default:
                    return;
            }
            instance.updateControls();
            instance.publishPosition();
        });
        return true;
    }

    private void buildPlayerUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        if (!audioOnly) {
            surfaceView = new SurfaceView(this);
            root.addView(surfaceView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            ));
        } else {
            // Audio has no video surface; keep a calm branded backdrop instead of a black void.
            root.setBackgroundColor(0xFF14180F);
            View glow = new View(this);
            glow.setBackgroundColor(0x1F8FBF8F);
            FrameLayout.LayoutParams glowLayout = new FrameLayout.LayoutParams(dp(240), dp(240), Gravity.CENTER);
            root.addView(glow, glowLayout);
        }

        LinearLayout controls = new LinearLayout(this);
        controls.setOrientation(LinearLayout.VERTICAL);
        controls.setGravity(Gravity.CENTER_VERTICAL);
        controls.setPadding(dp(20), dp(12), dp(20), dp(16));
        controls.setBackgroundColor(0xCC000000);
        FrameLayout.LayoutParams controlsLayout = new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.BOTTOM
        );

        LinearLayout topRow = new LinearLayout(this);
        topRow.setGravity(Gravity.CENTER_VERTICAL);
        Button closeButton = new Button(this);
        closeButton.setText("Close");
        closeButton.setOnClickListener(view -> closePlayer());
        TextView title = new TextView(this);
        String mediaTitle = getIntent().getStringExtra(EXTRA_TITLE);
        title.setText(mediaTitle == null || mediaTitle.trim().isEmpty() ? "Now playing" : mediaTitle);
        title.setTextColor(Color.WHITE);
        title.setTextSize(18);
        title.setPadding(dp(12), 0, 0, 0);
        topRow.addView(closeButton);
        topRow.addView(title);
        controls.addView(topRow);

        if (!mediaArtist.isEmpty()) {
            TextView artist = new TextView(this);
            artist.setText(mediaArtist);
            artist.setTextColor(0xFFBDBDB2);
            artist.setTextSize(13);
            artist.setPadding(dp(12), dp(2), 0, dp(6));
            controls.addView(artist);
        }

        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser && player != null && player.getDuration() > 0) {
                    timeView.setText(formatTime(player.getDuration() * progress / bar.getMax())
                        + " / " + formatTime(player.getDuration()));
                }
            }

            @Override
            public void onStartTrackingTouch(SeekBar bar) {
                seeking = true;
            }

            @Override
            public void onStopTrackingTouch(SeekBar bar) {
                if (player != null && player.getDuration() > 0) {
                    player.seekTo(player.getDuration() * bar.getProgress() / bar.getMax());
                }
                seeking = false;
                updateControls();
                publishPosition();
            }
        });
        controls.addView(seekBar, new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT
        ));

        LinearLayout transport = new LinearLayout(this);
        transport.setGravity(Gravity.CENTER_VERTICAL);
        timeView = new TextView(this);
        timeView.setTextColor(Color.WHITE);
        timeView.setTextSize(14);
        playPauseButton = new Button(this);
        playPauseButton.setText("Play");
        playPauseButton.setOnClickListener(view -> {
            if (player == null) return;
            if (player.isPlaying()) player.pause();
            else player.play();
            updateControls();
            publishPosition();
        });
        transport.addView(timeView, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1));
        transport.addView(playPauseButton);
        controls.addView(transport);
        root.addView(controls, controlsLayout);

        errorPanel = new FrameLayout(this);
        errorPanel.setBackgroundColor(0xF0000000);
        errorPanel.setVisibility(View.GONE);
        LinearLayout errorContent = new LinearLayout(this);
        errorContent.setOrientation(LinearLayout.VERTICAL);
        errorContent.setGravity(Gravity.CENTER);
        errorContent.setPadding(dp(32), dp(24), dp(32), dp(24));
        errorMessageView = new TextView(this);
        errorMessageView.setTextColor(Color.WHITE);
        errorMessageView.setTextSize(17);
        Button retryButton = new Button(this);
        retryButton.setText("Retry");
        retryButton.setOnClickListener(view -> retryPlayback());
        Button errorCloseButton = new Button(this);
        errorCloseButton.setText("Close");
        errorCloseButton.setOnClickListener(view -> closePlayer());
        errorContent.addView(errorMessageView);
        errorContent.addView(retryButton);
        errorContent.addView(errorCloseButton);
        errorPanel.addView(errorContent, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.WRAP_CONTENT,
            Gravity.CENTER
        ));
        root.addView(errorPanel, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT,
            FrameLayout.LayoutParams.MATCH_PARENT
        ));

        setContentView(root);
        installGestureOverlay();
    }

    private void installGestureOverlay() {
        final AudioManager audio = getSystemService(AudioManager.class);
        final float[] verticalAcc = {0f};
        final GestureDetector gestures = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDoubleTap(MotionEvent event) {
                if (player == null) return true;
                int third = findViewById(android.R.id.content).getWidth() / 3;
                if (event.getX() < third) {
                    player.seekTo(Math.max(0, player.getCurrentPosition() - 10_000));
                } else if (event.getX() > 2 * third) {
                    player.seekTo(player.getCurrentPosition() + 10_000);
                } else if (player.isPlaying()) {
                    player.pause();
                } else {
                    player.play();
                }
                updateControls();
                publishPosition();
                return true;
            }

            @Override
            public boolean onDown(MotionEvent event) {
                scrubStartPositionMs = player == null ? 0 : player.getCurrentPosition();
                verticalAcc[0] = 0;
                return false;
            }

            @Override
            public boolean onScroll(MotionEvent start, MotionEvent current, float distanceX, float distanceY) {
                if (player == null) return false;
                float dx = Math.abs(current.getX() - start.getX());
                float dy = Math.abs(current.getY() - start.getY());
                if (dy > dx && dy > 60) {
                    verticalAcc[0] += distanceY;
                    if (Math.abs(verticalAcc[0]) >= 40) {
                        float step = verticalAcc[0] > 0 ? -0.05f : 0.05f;
                        if (start.getX() < findViewById(android.R.id.content).getWidth() / 2f) {
                            WindowManager.LayoutParams params = getWindow().getAttributes();
                            float brightness = params.screenBrightness;
                            if (brightness < 0) brightness = 0.7f;
                            params.screenBrightness = Math.min(1f, Math.max(0.01f, brightness + step));
                            getWindow().setAttributes(params);
                        } else if (audio != null) {
                            int max = Math.max(1, audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC));
                            int next = audio.getStreamVolume(AudioManager.STREAM_MUSIC) + (step > 0 ? 1 : -1);
                            audio.setStreamVolume(AudioManager.STREAM_MUSIC, Math.min(max, Math.max(0, next)), 0);
                        }
                        verticalAcc[0] = 0;
                    }
                    return true;
                }
                player.seekTo(Math.max(0, Math.min(
                    Math.max(0, player.getDuration()),
                    scrubStartPositionMs + (long) ((start.getX() - current.getX()) * 60)
                )));
                updateControls();
                publishPosition();
                return true;
            }
        });
        findViewById(android.R.id.content).setOnTouchListener((view, event) -> {
            gestures.onTouchEvent(event);
            return false;
        });
    }

    List<String[]> describeTracks() {
        List<String[]> tracks = new ArrayList<>();
        if (player == null) return tracks;
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            for (int trackIndex = 0; trackIndex < group.length; trackIndex++) {
                Format format = group.getTrackFormat(trackIndex);
                String type = group.getType() == C.TRACK_TYPE_TEXT
                    || (format.sampleMimeType != null && format.sampleMimeType.startsWith("text/"))
                    ? "text"
                    : "audio";
                String label = format.language == null ? type : type + " · " + format.language;
                tracks.add(new String[]{
                    type,
                    String.valueOf(group.getMediaTrackGroup()),
                    label,
                    String.valueOf(group.isTrackSelected(trackIndex)),
                    String.valueOf(trackIndex),
                });
            }
        }
        return tracks;
    }

    boolean selectTrack(String expectedType, String mediaTrackGroupId, int trackIndex) {
        if (player == null) return false;
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            String id = String.valueOf(group.getMediaTrackGroup());
            if (!id.equals(mediaTrackGroupId)) continue;
            for (int index = 0; index < group.length; index++) {
                if (index != trackIndex) continue;
                Format format = group.getTrackFormat(index);
                String type = group.getType() == C.TRACK_TYPE_TEXT
                    || (format.sampleMimeType != null && format.sampleMimeType.startsWith("text/"))
                    ? "text"
                    : "audio";
                if (!type.equals(expectedType)) return false;
                player.setTrackSelectionParameters(
                    player.getTrackSelectionParameters().buildUpon()
                        .addOverride(new TrackSelectionOverride(group.getMediaTrackGroup(), index))
                        .build()
                );
                return true;
            }
        }
        return false;
    }

    static List<String[]> describeActiveTracks() {
        NativeMediaPlayerActivity instance = activeInstance;
        return instance == null ? new ArrayList<>() : instance.describeTracks();
    }

    static boolean selectActiveTrack(String expectedType, String mediaTrackGroupId, int trackIndex) {
        NativeMediaPlayerActivity instance = activeInstance;
        return instance != null && instance.selectTrack(expectedType, mediaTrackGroupId, trackIndex);
    }

    private void initializePlayer() {
        try {
            player = new ExoPlayer.Builder(this).build();
            if (surfaceView != null) player.setVideoSurfaceView(surfaceView);
            player.addListener(new Player.Listener() {
                @Override
                public void onIsPlayingChanged(boolean isPlaying) {
                    updateControls();
                    publishPosition();
                    if (mediaUri != null) {
                        MediaPlaybackEventHub.publishState(mediaUri.toString(), isPlaying ? "playing" : "paused");
                    }
                }

                @Override
                public void onPlaybackStateChanged(int playbackState) {
                    updateControls();
                    publishPosition();
                    if (playbackState == Player.STATE_ENDED && mediaUri != null) {
                        MediaPlaybackEventHub.publishState(mediaUri.toString(), "ended");
                    }
                }

                @Override
                public void onPlayerError(PlaybackException error) {
                    showPlaybackError(error);
                }
            });
            player.setMediaItem(MediaItem.fromUri(mediaUri));
            if (startPositionMs > 0) player.seekTo(startPositionMs);
            player.prepare();
            player.play();
            MediaSessionHolder.attach(this, mediaUri, mediaTitle, mediaArtist);
            updateControls();
        } catch (RuntimeException error) {
            showPlaybackError(error);
        }
    }

    private void showPlaybackError(Throwable error) {
        if (player != null) player.pause();
        String message;
        String errorName = error instanceof PlaybackException
            ? ((PlaybackException) error).getErrorCodeName()
            : "";
        if (error instanceof SecurityException || errorName.contains("IO_NO_PERMISSION")) {
            message = "Android can no longer read this item. Reopen or rescan it in the library to restore access.";
        } else if (errorName.contains("UNSUPPORTED") || errorName.contains("DECODER")) {
            message = "This device could not decode the media's container or audio/video codec. Try a different file, such as MP4 with H.264/AAC; support varies by device.";
        } else {
            message = "Playback failed. Check that the library item is still available and readable, then try another file.";
        }

        errorMessageView.setText(message);
        errorPanel.setVisibility(View.VISIBLE);
    }

    private void retryPlayback() {
        errorPanel.setVisibility(View.GONE);
        if (player == null) {
            initializePlayer();
            return;
        }
        player.stop();
        player.clearMediaItems();
        player.setMediaItem(MediaItem.fromUri(mediaUri));
        if (startPositionMs > 0) player.seekTo(startPositionMs);
        player.prepare();
        player.play();
        updateControls();
    }

    private void updateControls() {
        if (player == null || timeView == null || seekBar == null || playPauseButton == null) return;
        long duration = Math.max(0, player.getDuration());
        long position = Math.max(0, player.getCurrentPosition());
        if (!seeking) {
            seekBar.setProgress(duration > 0 ? (int) Math.min(seekBar.getMax(), position * seekBar.getMax() / duration) : 0);
        }
        timeView.setText(formatTime(position) + " / " + formatTime(duration));
        playPauseButton.setText(player.isPlaying() ? "Pause" : "Play");
    }

    private void publishPosition() {
        if (player == null || mediaUri == null) return;
        long positionMs = Math.max(0, player.getCurrentPosition());
        long durationMs = Math.max(0, player.getDuration());
        boolean isPlaying = player.isPlaying();
        MediaPlaybackEventHub.publish(mediaUri.toString(), positionMs, durationMs, isPlaying);
        MediaSessionHolder.update(mediaTitle, positionMs, durationMs, isPlaying);
    }

    private void closePlayer() {
        Intent result = new Intent();
        result.putExtra(EXTRA_URI, mediaUri == null ? "" : mediaUri.toString());
        if (player != null) {
            result.putExtra(EXTRA_POSITION_MS, Math.max(0, player.getCurrentPosition()));
            result.putExtra(EXTRA_DURATION_MS, Math.max(0, player.getDuration()));
        } else {
            result.putExtra(EXTRA_POSITION_MS, 0);
            result.putExtra(EXTRA_DURATION_MS, 0);
        }
        publishPosition();
        setResult(RESULT_OK, result);
        MediaSessionHolder.release();
        finish();
    }

    private String formatTime(long timeMs) {
        long seconds = timeMs / 1000;
        return String.format(Locale.getDefault(), "%d:%02d", seconds / 60, seconds % 60);
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    @Override
    protected void onDestroy() {
        released = true;
        if (activeInstance == this) activeInstance = null;
        MediaSessionHolder.release();
        handler.removeCallbacks(positionUpdater);
        if (player != null) {
            if (surfaceView != null) player.setVideoSurfaceView(null);
            player.release();
            player = null;
        }
        super.onDestroy();
    }
}
