package com.og.library;

import android.app.PictureInPictureParams;
import android.content.ComponentName;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Outline;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.media.AudioManager;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.Log;
import android.util.Size;
import android.content.pm.ActivityInfo;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.Window;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.annotation.Nullable;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.graphics.Insets;
import androidx.core.content.ContextCompat;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.C;
import androidx.media3.common.Format;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.TrackSelectionOverride;
import androidx.media3.common.Tracks;
import androidx.media3.common.VideoSize;
import androidx.media3.exoplayer.ExoPlayer;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class NativeMediaPlayerActivity extends AppCompatActivity {
    private static final String TAG = "OGPlayer";
    static final String EXTRA_URI = "mediaUri";
    static final String EXTRA_TITLE = "mediaTitle";
    static final String EXTRA_ARTIST = "mediaArtist";
    static final String EXTRA_MIME = "mediaMime";
    static final String EXTRA_START_POSITION_MS = "startPositionMs";
    static final String EXTRA_QUEUE_TOKEN = PlaybackService.EXTRA_QUEUE_TOKEN;
    static final String EXTRA_SHUFFLE = "shuffle";
    static final String EXTRA_REPEAT = "repeat";
    static final String EXTRA_SPEED = "speed";
    static final String EXTRA_POSITION_MS = "positionMs";
    static final String EXTRA_DURATION_MS = "durationMs";
    private static final long POSITION_INTERVAL_MS = 1000;
    private static final long BARS_HIDE_DELAY_MS = 3500;

    private static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT;
    private static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
    private static final int ACCENT = 0xFF8FBF8F;
    private static final int ON_ACCENT = 0xFF14180F;
    private static final int TEXT_PRIMARY = 0xFFF4F1E8;
    private static final int TEXT_SECONDARY = 0xFFB8C4B5;
    private static final int SURFACE_TINT = 0x24FFFFFF;

    private static NativeMediaPlayerActivity activeInstance;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();

    /** Applies the window insets to whichever layout is showing. */
    private interface InsetsTarget {
        void apply(Insets bars);
    }

    private ExoPlayer player;
    private LinearLayout videoTopBar;
    private LinearLayout videoBottomBar;
    private boolean barsVisible = true;
    private boolean inPictureInPicture;
    /** Fullscreen is a real landscape mode, not just hidden chrome. */
    private boolean fullscreen;
    /** Screen lock: taps must not reveal controls or seek while watching. */
    private boolean controlsLocked;
    private ImageButton unlockButton;
    private final Runnable hideUnlockRunnable = new Runnable() {
        @Override
        public void run() {
            if (unlockButton != null) unlockButton.setVisibility(View.GONE);
        }
    };
    private boolean boundToService;
    private View rootView;
    private SurfaceView surfaceView;
    private TextView videoStatusView;
    private ImageButton qualityButton;
    private SeekBar seekBar;
    private TextView elapsedView;
    private TextView durationView;
    private TextView errorMessageView;
    private FrameLayout errorPanel;
    private ImageButton playPauseButton;
    private TextView shuffleButton;
    private TextView repeatButton;
    private TextView speedButton;
    private LinearLayout audioOptionsRow;
    private FrameLayout artworkFrame;
    private ImageView artworkImage;
    private ImageView artworkFallback;
    private TextView audioTitleView;
    private TextView audioArtistView;
    private InsetsTarget insetsTarget;
    private Uri mediaUri;
    private String mediaTitle;
    private String mediaArtist = "";
    private boolean audioOnly;
    private boolean manualVideoSelection;
    private boolean iconInitialized;
    private boolean showingPause;
    private float titleHue;
    private long startPositionMs;
    private long scrubStartPositionMs;
    private boolean seeking;
    private boolean released;
    private boolean closing;

    /** Attaches this Activity's UI to the player owned by PlaybackService. */
    private final ServiceConnection serviceConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            if (released) return;
            PlaybackService.LocalBinder binder = (PlaybackService.LocalBinder) service;
            player = binder.getPlayer();
            boundToService = true;
            if (player != null) {
                try {
                    if (surfaceView != null) player.setVideoSurfaceView(surfaceView);
                    player.addListener(uiListener);
                    updateControls();
                    updateQualityLabel();
                    updateVideoSurfaceSize(player.getVideoSize());
                    publishPosition();
                } catch (RuntimeException error) {
                    // A rejected surface must not take the whole app down; the
                    // error panel explains the failure and Retry rebuilds it.
                    Log.w(TAG, "Player UI could not attach to the playback service", error);
                    showPlaybackError(error);
                }
            }
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            boundToService = false;
            player = null;
        }
    };

    /** UI + JS-event listener; position/state events stay owned by the Activity as before. */
    private final Player.Listener uiListener = new Player.Listener() {
        @Override
        public void onMediaItemTransition(@Nullable MediaItem mediaItem, int reason) {
            if (mediaItem == null || mediaItem.localConfiguration == null) return;
            mediaUri = mediaItem.localConfiguration.uri;
            MediaMetadata metadata = mediaItem.mediaMetadata;
            CharSequence title = metadata.title;
            CharSequence artist = metadata.artist;
            if (title != null && title.length() > 0) mediaTitle = title.toString();
            if (artist != null) mediaArtist = artist.toString();
            if (audioTitleView != null) audioTitleView.setText(mediaTitle);
            if (audioArtistView != null) {
                audioArtistView.setText(mediaArtist);
                audioArtistView.setVisibility(mediaArtist.isEmpty() ? View.GONE : View.VISIBLE);
            }
            titleHue = Math.abs(mediaTitle.hashCode() % 360);
            float[] top = {titleHue, 0.40f, 0.30f};
            if (rootView != null) rootView.setBackground(new GradientDrawable(
                GradientDrawable.Orientation.TOP_BOTTOM,
                new int[]{Color.HSVToColor(top), 0xFF0C0F0B}
            ));
            if (artworkImage != null) {
                artworkImage.setImageDrawable(null);
                artworkImage.setVisibility(View.GONE);
                if (artworkFallback != null) artworkFallback.setVisibility(View.VISIBLE);
                loadArtwork();
            }
            MediaPlaybackEventHub.publishState(mediaUri.toString(), player != null && player.isPlaying() ? "playing" : "paused");
            updateControls();
        }

        @Override
        public void onIsPlayingChanged(boolean isPlaying) {
            updateControls();
            if (!isPlaying) {
                handler.removeCallbacks(hideBarsRunnable);
                barsVisible = true;
                applyBarsVisibility();
            } else {
                scheduleBarHide();
            }
            if (mediaUri != null) {
                MediaPlaybackEventHub.publishState(mediaUri.toString(), isPlaying ? "playing" : "paused");
            }
        }

        @Override
        public void onVideoSizeChanged(VideoSize videoSize) {
            updateVideoSurfaceSize(videoSize);
            updateQualityLabel();
        }

        @Override
        public void onRenderedFirstFrame() {
            setVideoStatus(null);
        }

        @Override
        public void onTracksChanged(Tracks tracks) {
            updateQualityLabel();
        }

        @Override
        public void onPlaybackStateChanged(int playbackState) {
            updateControls();
            if (playbackState == Player.STATE_BUFFERING) {
                setVideoStatus("Preparing video…");
            } else if (playbackState == Player.STATE_READY && !hasSelectedVideoTrack()) {
                // Audio-only content opened as video: nothing will ever draw.
                setVideoStatus(null);
            }
            if (playbackState == Player.STATE_ENDED && mediaUri != null) {
                MediaPlaybackEventHub.publishState(mediaUri.toString(), "ended");
            }
        }

        @Override
        public void onPlayerError(PlaybackException error) {
            showPlaybackError(error);
        }
    };

    private final Runnable positionUpdater = new Runnable() {
        @Override
        public void run() {
            if (released) return;
            try {
                updateControls();
                publishPosition();
            } catch (RuntimeException error) {
                // A transient media session failure must not kill playback.
                Log.w(TAG, "Position update failed", error);
            }
            handler.postDelayed(this, POSITION_INTERVAL_MS);
        }
    };

    /** Fades the chrome away so subtitles and the picture are unobstructed while watching. */
    private final Runnable hideBarsRunnable = new Runnable() {
        @Override
        public void run() {
            if (released || audioOnly || !barsVisible || inPictureInPicture) return;
            if (player == null || !player.isPlaying()) return;
            barsVisible = false;
            applyBarsVisibility();
        }
    };

    private void scheduleBarHide() {
        handler.removeCallbacks(hideBarsRunnable);
        if (audioOnly || !barsVisible || player == null || !player.isPlaying()) return;
        handler.postDelayed(hideBarsRunnable, BARS_HIDE_DELAY_MS);
    }

    private void revealBars() {
        if (controlsLocked) {
            showUnlockHint();
            return;
        }
        handler.removeCallbacks(hideBarsRunnable);
        barsVisible = true;
        applyBarsVisibility();
        scheduleBarHide();
    }

    /** Freezes the controls so a stray tap in bed cannot pause, seek or close. */
    private void lockControls() {
        controlsLocked = true;
        barsVisible = false;
        applyBarsVisibility();
        showUnlockHint();
    }

    private void unlockControls() {
        controlsLocked = false;
        handler.removeCallbacks(hideUnlockRunnable);
        if (unlockButton != null) unlockButton.setVisibility(View.GONE);
        revealBars();
    }

    /** Locked taps only surface a small unlock target for a few seconds. */
    private void showUnlockHint() {
        if (unlockButton == null) return;
        unlockButton.setVisibility(View.VISIBLE);
        handler.removeCallbacks(hideUnlockRunnable);
        handler.postDelayed(hideUnlockRunnable, 3000);
    }

    @Override
    protected void onCreate(@Nullable Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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
        titleHue = Math.abs(mediaTitle.hashCode() % 360);

        configureWindow();
        if (PrivacyPlugin.shouldBlockScreenshots(this)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
        buildPlayerUi();
        configureSystemBars();
        startPlaybackService();
        if (audioOnly) loadArtwork();
        handler.post(positionUpdater);
        activeInstance = this;
    }

    /** The window draws behind the system bars; real insets are applied to the layout instead. */
    private void configureWindow() {
        final Window window = getWindow();
        if (!audioOnly) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setNavigationBarContrastEnforced(false);
        }
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams attributes = window.getAttributes();
            attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(attributes);
        }
    }

    /** Video hides the bars (swipe to reveal); audio keeps them visible over the artwork backdrop. */
    private void configureSystemBars() {
        final Window window = getWindow();
        final WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);
        if (!audioOnly) {
            controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    /** Control surface for the JS bridge while playback is active; false when no session exists. */
    static boolean command(String action, double argument) {
        return PlaybackService.command(action, argument);
    }

    static boolean enterPictureInPicture() {
        NativeMediaPlayerActivity instance = activeInstance;
        if (instance == null || instance.released || instance.audioOnly) return false;
        instance.runOnUiThread(instance::enterPip);
        return true;
    }

    static void finishActiveInstance() {
        NativeMediaPlayerActivity instance = activeInstance;
        if (instance != null && !instance.released) instance.runOnUiThread(instance::closePlayer);
    }

    private void buildPlayerUi() {
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        if (audioOnly) {
            buildAudioLayout(root);
        } else {
            buildVideoLayout(root);
        }
        buildErrorPanel(root);

        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
            );
            if (insetsTarget != null) insetsTarget.apply(bars);
            return WindowInsetsCompat.CONSUMED;
        });

        setContentView(root);
        rootView = root;
        if (!audioOnly) {
            root.addOnLayoutChangeListener((view, left, top, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
                if (right != oldRight || bottom != oldBottom || left != oldLeft || top != oldTop) {
                    if (player != null) updateVideoSurfaceSize(player.getVideoSize());
                }
            });
        }
        ViewCompat.requestApplyInsets(root);
        if (!audioOnly) installGestureOverlay();
    }

    // ---------------------------------------------------------------- audio

    private void buildAudioLayout(FrameLayout root) {
        float[] top = {titleHue, 0.40f, 0.30f};
        root.setBackground(new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{Color.HSVToColor(top), 0xFF0C0F0B}
        ));

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setVerticalScrollBarEnabled(false);
        scroll.setOverScrollMode(View.OVER_SCROLL_NEVER);

        final LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER_HORIZONTAL);

        FrameLayout topBar = new FrameLayout(this);
        topBar.addView(
            iconButton(R.drawable.ic_player_close, 44, 22, SURFACE_TINT, TEXT_PRIMARY, "Close player", view -> closePlayer()),
            new FrameLayout.LayoutParams(dp(44), dp(44), Gravity.START | Gravity.CENTER_VERTICAL)
        );
        TextView caption = new TextView(this);
        caption.setText("NOW PLAYING");
        caption.setTextColor(TEXT_SECONDARY);
        caption.setTextSize(12);
        caption.setTypeface(Typeface.DEFAULT_BOLD);
        caption.setLetterSpacing(0.14f);
        topBar.addView(caption, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));
        content.addView(topBar, new LinearLayout.LayoutParams(MATCH, dp(52)));

        content.addView(spacer(), new LinearLayout.LayoutParams(MATCH, 0, 1f));

        artworkFrame = new FrameLayout(this);
        GradientDrawable artworkBackground = new GradientDrawable(
            GradientDrawable.Orientation.TL_BR,
            new int[]{
                Color.HSVToColor(new float[]{titleHue, 0.45f, 0.52f}),
                Color.HSVToColor(new float[]{(titleHue + 24f) % 360f, 0.55f, 0.30f}),
            }
        );
        artworkFrame.setBackground(artworkBackground);
        final int radius = dp(24);
        artworkFrame.setClipToOutline(true);
        artworkFrame.setOutlineProvider(new ViewOutlineProvider() {
            @Override
            public void getOutline(View view, Outline outline) {
                outline.setRoundRect(0, 0, view.getWidth(), view.getHeight(), radius);
            }
        });
        artworkFallback = new ImageView(this);
        artworkFallback.setImageResource(R.drawable.ic_player_music);
        artworkFallback.setColorFilter(0x99FFFFFF);
        artworkFallback.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        artworkFrame.addView(artworkFallback, new FrameLayout.LayoutParams(dp(72), dp(72), Gravity.CENTER));
        artworkImage = new ImageView(this);
        artworkImage.setScaleType(ImageView.ScaleType.CENTER_CROP);
        artworkImage.setVisibility(View.GONE);
        artworkImage.setContentDescription("Album art");
        artworkFrame.addView(artworkImage, new FrameLayout.LayoutParams(MATCH, MATCH));
        content.addView(artworkFrame, new LinearLayout.LayoutParams(dp(280), dp(280)));
        applyArtworkSize();

        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        titleParams.topMargin = dp(32);
        LinearLayout titleColumn = buildTitleColumn(Gravity.CENTER_HORIZONTAL, 22, 2);
        audioTitleView = (TextView) titleColumn.getChildAt(0);
        if (titleColumn.getChildCount() > 1) audioArtistView = (TextView) titleColumn.getChildAt(1);
        content.addView(titleColumn, titleParams);

        content.addView(spacer(), new LinearLayout.LayoutParams(MATCH, 0, 1f));

        content.addView(buildSeekBar(), new LinearLayout.LayoutParams(MATCH, WRAP));
        LinearLayout.LayoutParams timeParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        timeParams.setMargins(dp(8), 0, dp(8), 0);
        content.addView(buildTimeRow(), timeParams);
        LinearLayout.LayoutParams transportParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        transportParams.topMargin = dp(12);
        content.addView(buildTransport(), transportParams);
        LinearLayout.LayoutParams optionsParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        optionsParams.topMargin = dp(12);
        audioOptionsRow = buildAudioOptions();
        content.addView(audioOptionsRow, optionsParams);

        scroll.addView(content, new FrameLayout.LayoutParams(MATCH, WRAP));
        root.addView(scroll, new FrameLayout.LayoutParams(MATCH, MATCH));
        scroll.addOnLayoutChangeListener((view, left, scrollTop, right, bottom, oldLeft, oldTop, oldRight, oldBottom) -> {
            int viewportHeight = bottom - scrollTop;
            ViewGroup.LayoutParams artworkParams = artworkFrame.getLayoutParams();
            if (artworkParams != null && viewportHeight > 0) {
                int availableWidth = Math.max(0, right - left - dp(48));
                int proposed = Math.min(Math.min(dp(320), (int) (viewportHeight * 0.36f)), availableWidth);
                artworkParams.width = Math.max(dp(120), proposed);
                artworkParams.height = artworkParams.width;
                artworkFrame.setLayoutParams(artworkParams);
            }
            if (audioOptionsRow != null) audioOptionsRow.setVisibility(viewportHeight < dp(560) ? View.GONE : View.VISIBLE);
        });

        insetsTarget = bars -> content.setPadding(
            bars.left + dp(24),
            bars.top + dp(8),
            bars.right + dp(24),
            bars.bottom + dp(24)
        );
    }

    private View spacer() {
        return new View(this);
    }

    /** Keeps the artwork square and sized to the screen, including after a rotation. */
    private void applyArtworkSize() {
        if (artworkFrame == null) return;
        DisplayMetrics metrics = getResources().getDisplayMetrics();
        int size = Math.min(metrics.widthPixels - dp(48), Math.min(dp(320), (int) (metrics.heightPixels * 0.40f)));
        size = Math.max(dp(120), size);
        ViewGroup.LayoutParams params = artworkFrame.getLayoutParams();
        if (params == null) return;
        params.width = size;
        params.height = size;
        artworkFrame.setLayoutParams(params);
    }

    /**
     * Reattaches the video surface after a rotation, PiP round trip or a trip
     * to another app. Without this the player keeps playing audio into a
     * surface it no longer owns, which looks like a black video.
     */
    @Override
    protected void onResume() {
        super.onResume();
        if (player != null && surfaceView != null) {
            try {
                player.setVideoSurfaceView(surfaceView);
                updateVideoSurfaceSize(player.getVideoSize());
            } catch (RuntimeException error) {
                Log.w(TAG, "Could not reattach the video surface", error);
            }
        }
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applyArtworkSize();
        applyBarsVisibility();
        if (rootView != null) ViewCompat.requestApplyInsets(rootView);
    }

    @Override
    public void onPictureInPictureModeChanged(boolean isInPictureInPictureMode, Configuration newConfig) {
        super.onPictureInPictureModeChanged(isInPictureInPictureMode, newConfig);
        inPictureInPicture = isInPictureInPictureMode;
        applyBarsVisibility();
        if (rootView != null) rootView.post(() -> ViewCompat.requestApplyInsets(rootView));
    }

    private void applyBarsVisibility() {
        if (audioOnly || videoTopBar == null || videoBottomBar == null) return;
        int visibility = (inPictureInPicture || !barsVisible) ? View.GONE : View.VISIBLE;
        videoTopBar.setVisibility(visibility);
        videoBottomBar.setVisibility(visibility);
    }

    /** Enters PiP only on capable devices, and never for audio-only playback. */
    private void enterPip() {
        if (Build.VERSION.SDK_INT < 26 || audioOnly || !getPackageManager()
            .hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) return;
        try {
            enterPictureInPictureMode(new PictureInPictureParams.Builder().build());
        } catch (RuntimeException ignored) {
            // Some OEMs reject PiP in transient states; playback continues in place.
        }
    }

    /**
     * Real fullscreen: enters sensor landscape and hides the chrome; leaving it
     * returns the activity to the device's own orientation setting.
     */
    private void toggleFullscreen() {
        fullscreen = !fullscreen;
        setRequestedOrientation(fullscreen
            ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        if (fullscreen) {
            barsVisible = false;
            applyBarsVisibility();
        } else {
            revealBars();
        }
    }

    /** Reads embedded cover art (then the system thumbnail) off the main thread. */
    private void loadArtwork() {
        final Uri uri = mediaUri;
        artworkExecutor.execute(() -> {
            Bitmap bitmap = null;
            MediaMetadataRetriever retriever = new MediaMetadataRetriever();
            try {
                retriever.setDataSource(this, uri);
                byte[] embedded = retriever.getEmbeddedPicture();
                if (embedded != null && embedded.length > 0) bitmap = decodeSampled(embedded, 900);
            } catch (Exception ignored) {
                // Files without readable artwork keep the designed placeholder.
            } finally {
                try {
                    retriever.release();
                } catch (Exception ignored) {
                }
            }
            if (bitmap == null && Build.VERSION.SDK_INT >= 29) {
                try {
                    bitmap = getContentResolver().loadThumbnail(uri, new Size(600, 600), null);
                } catch (Exception ignored) {
                }
            }
            final Bitmap result = bitmap;
            if (result == null) return;
            runOnUiThread(() -> {
                if (released || artworkImage == null || artworkFallback == null) return;
                artworkImage.setImageBitmap(result);
                artworkImage.setVisibility(View.VISIBLE);
                artworkFallback.setVisibility(View.GONE);
            });
        });
    }

    private Bitmap decodeSampled(byte[] data, int target) {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, bounds);
        int sample = 1;
        while (bounds.outWidth / (sample * 2) >= target && bounds.outHeight / (sample * 2) >= target) {
            sample *= 2;
        }
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = sample;
        return BitmapFactory.decodeByteArray(data, 0, data.length, options);
    }

    // ---------------------------------------------------------------- video

    /** Fits the video surface to its real aspect ratio, including portrait and rotated clips. */
    private void updateVideoSurfaceSize(VideoSize videoSize) {
        if (surfaceView == null || rootView == null || videoSize == null
            || videoSize.width <= 0 || videoSize.height <= 0) return;
        int availableWidth = rootView.getWidth();
        int availableHeight = rootView.getHeight();
        if (availableWidth <= 0 || availableHeight <= 0) return;
        double videoWidth = videoSize.width * Math.max(0.01f, videoSize.pixelWidthHeightRatio);
        double rotation = videoSize.unappliedRotationDegrees;
        if (rotation == 90 || rotation == 270) {
            double swap = videoWidth;
            videoWidth = videoSize.height;
            double videoHeight = swap;
            double scale = Math.min(availableWidth / videoWidth, availableHeight / videoHeight);
            int width = Math.max(1, (int) Math.round(videoWidth * scale));
            int height = Math.max(1, (int) Math.round(videoHeight * scale));
            FrameLayout.LayoutParams params = new FrameLayout.LayoutParams(width, height, Gravity.CENTER);
            surfaceView.setLayoutParams(params);
            return;
        }
        double aspectRatio = videoWidth / videoSize.height;
        int width = availableWidth;
        int height = (int) Math.round(width / aspectRatio);
        if (height > availableHeight) {
            height = availableHeight;
            width = (int) Math.round(height * aspectRatio);
        }
        surfaceView.setLayoutParams(new FrameLayout.LayoutParams(Math.max(1, width), Math.max(1, height), Gravity.CENTER));
    }

    private void buildVideoLayout(FrameLayout root) {
        surfaceView = new SurfaceView(this);
        root.addView(surfaceView, new FrameLayout.LayoutParams(MATCH, MATCH));

        // Audio can start seconds before the first video frame; without a
        // status the screen looks broken instead of loading.
        videoStatusView = new TextView(this);
        videoStatusView.setTextColor(0xCCFFFFFF);
        videoStatusView.setTextSize(14);
        videoStatusView.setGravity(Gravity.CENTER);
        videoStatusView.setText("Preparing video…");
        root.addView(videoStatusView, new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.CENTER));

        final LinearLayout topBar = new LinearLayout(this);
        topBar.setOrientation(LinearLayout.HORIZONTAL);
        topBar.setGravity(Gravity.CENTER_VERTICAL);
        topBar.setBackground(new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0xB3000000, 0x00000000}
        ));
        topBar.addView(
            iconButton(R.drawable.ic_player_close, 44, 22, 0x66000000, Color.WHITE, "Close player", view -> closePlayer()),
            new LinearLayout.LayoutParams(dp(44), dp(44))
        );
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(0, WRAP, 1f);
        titleParams.leftMargin = dp(12);
        // Two lines keeps long filenames readable instead of chopping them
        // mid-word with a single "..." in the cramped top bar.
        topBar.addView(buildTitleColumn(Gravity.START, 15, 2), titleParams);

        topBar.addView(
            iconButton(R.drawable.ic_player_lock, 44, 20, 0x66000000, Color.WHITE, "Lock controls", view -> lockControls()),
            new LinearLayout.LayoutParams(dp(44), dp(44))
        );

        ImageButton pipButton = iconButton(
            R.drawable.ic_player_pip, 44, 22, 0x66000000, Color.WHITE, "Picture in picture", view -> enterPip()
        );
        LinearLayout.LayoutParams pipParams = new LinearLayout.LayoutParams(dp(44), dp(44));
        pipParams.leftMargin = dp(6);
        topBar.addView(pipButton, pipParams);

        qualityButton = iconButton(
            R.drawable.ic_player_settings, 44, 22, 0x66000000, Color.WHITE, "Video quality", view -> showQualityMenu(view)
        );
        LinearLayout.LayoutParams qualityParams = new LinearLayout.LayoutParams(dp(44), dp(44));
        qualityParams.leftMargin = dp(6);
        topBar.addView(qualityButton, qualityParams);

        ImageButton fullscreenButton = iconButton(
            R.drawable.ic_player_fullscreen, 44, 22, 0x66000000, Color.WHITE, "Toggle fullscreen", view -> toggleFullscreen()
        );
        LinearLayout.LayoutParams fullscreenParams = new LinearLayout.LayoutParams(dp(44), dp(44));
        fullscreenParams.leftMargin = dp(6);
        fullscreenParams.rightMargin = dp(12);
        topBar.addView(fullscreenButton, fullscreenParams);
        root.addView(topBar, new FrameLayout.LayoutParams(MATCH, WRAP, Gravity.TOP));

        // Only appears while controls are locked, and only for a few seconds.
        unlockButton = iconButton(
            R.drawable.ic_player_lock, 44, 20, 0x99000000, Color.WHITE, "Unlock controls", view -> unlockControls()
        );
        unlockButton.setVisibility(View.GONE);
        FrameLayout.LayoutParams unlockParams = new FrameLayout.LayoutParams(dp(44), dp(44), Gravity.TOP | Gravity.END);
        unlockParams.topMargin = dp(8);
        unlockParams.rightMargin = dp(12);
        root.addView(unlockButton, unlockParams);

        final LinearLayout bottomBar = new LinearLayout(this);
        bottomBar.setOrientation(LinearLayout.VERTICAL);
        // A three-stop scrim holds captions and controls apart: it stays clear
        // over the picture, darkens behind the seek row, and is strongest at
        // the very bottom where the transport buttons sit.
        bottomBar.setBackground(new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{0x00000000, 0x8C000000, 0xF2000000}
        ));
        bottomBar.addView(buildSeekBar(), new LinearLayout.LayoutParams(MATCH, WRAP));
        LinearLayout.LayoutParams timeParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        timeParams.setMargins(dp(12), 0, dp(12), 0);
        bottomBar.addView(buildTimeRow(), timeParams);
        LinearLayout.LayoutParams transportParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        transportParams.topMargin = dp(14);
        bottomBar.addView(buildTransport(), transportParams);
        root.addView(bottomBar, new FrameLayout.LayoutParams(MATCH, WRAP, Gravity.BOTTOM));

        videoTopBar = topBar;
        videoBottomBar = bottomBar;
        insetsTarget = bars -> {
            topBar.setPadding(bars.left + dp(12), bars.top + dp(8), bars.right + dp(12), dp(24));
            bottomBar.setPadding(bars.left + dp(20), dp(40), bars.right + dp(20), bars.bottom + dp(20));
        };
    }

    // ------------------------------------------------------- shared pieces

    private LinearLayout buildTitleColumn(int gravity, int titleSp, int maxLines) {
        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);

        TextView title = new TextView(this);
        title.setText(mediaTitle);
        title.setTextColor(TEXT_PRIMARY);
        title.setTextSize(titleSp);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(gravity);
        title.setMaxLines(maxLines);
        title.setEllipsize(TextUtils.TruncateAt.END);
        column.addView(title, new LinearLayout.LayoutParams(MATCH, WRAP));

        if (!mediaArtist.isEmpty()) {
            TextView artist = new TextView(this);
            artist.setText(mediaArtist);
            artist.setTextColor(TEXT_SECONDARY);
            artist.setTextSize(titleSp >= 20 ? 15 : 13);
            artist.setGravity(gravity);
            artist.setMaxLines(1);
            artist.setEllipsize(TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams artistParams = new LinearLayout.LayoutParams(MATCH, WRAP);
            artistParams.topMargin = dp(4);
            column.addView(artist, artistParams);
        }
        return column;
    }

    private SeekBar buildSeekBar() {
        seekBar = new SeekBar(this);
        seekBar.setMax(1000);
        seekBar.setPadding(dp(8), dp(14), dp(8), dp(14));
        seekBar.setProgressTintList(ColorStateList.valueOf(ACCENT));
        seekBar.setThumbTintList(ColorStateList.valueOf(ACCENT));
        seekBar.setProgressBackgroundTintList(ColorStateList.valueOf(0x40FFFFFF));
        seekBar.setContentDescription("Seek");
        seekBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override
            public void onProgressChanged(SeekBar bar, int progress, boolean fromUser) {
                if (fromUser && player != null && player.getDuration() > 0 && elapsedView != null) {
                    elapsedView.setText(formatTime(player.getDuration() * progress / bar.getMax()));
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
                scheduleBarHide();
            }
        });
        return seekBar;
    }

    private LinearLayout buildTimeRow() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        elapsedView = timeLabel(Gravity.START);
        durationView = timeLabel(Gravity.END);
        row.addView(elapsedView, new LinearLayout.LayoutParams(0, WRAP, 1f));
        row.addView(durationView, new LinearLayout.LayoutParams(0, WRAP, 1f));
        return row;
    }

    private TextView timeLabel(int gravity) {
        TextView label = new TextView(this);
        label.setTextColor(TEXT_SECONDARY);
        label.setTextSize(12);
        label.setGravity(gravity | Gravity.CENTER_VERTICAL);
        label.setText("0:00");
        return label;
    }

    private LinearLayout buildTransport() {
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER);

        playPauseButton = iconButton(
            R.drawable.ic_player_play, 72, 32, ACCENT, ON_ACCENT, "Play", view -> togglePlayback()
        );
        LinearLayout.LayoutParams playParams = new LinearLayout.LayoutParams(dp(72), dp(72));
        playParams.width = dp(64);
        playParams.height = dp(64);
        playParams.setMargins(dp(12), 0, dp(12), 0);

        row.addView(iconButton(R.drawable.ic_player_skip_previous, 44, 22, SURFACE_TINT, TEXT_PRIMARY, "Previous track", view -> requestTrackChange(false)), new LinearLayout.LayoutParams(dp(44), dp(44)));
        row.addView(skipButton("−10", "Back 10 seconds", -10_000), new LinearLayout.LayoutParams(dp(40), dp(40)));
        row.addView(playPauseButton, playParams);
        row.addView(skipButton("+10", "Forward 10 seconds", 10_000), new LinearLayout.LayoutParams(dp(40), dp(40)));
        row.addView(iconButton(R.drawable.ic_player_skip_next, 44, 22, SURFACE_TINT, TEXT_PRIMARY, "Next track", view -> requestTrackChange(true)), new LinearLayout.LayoutParams(dp(44), dp(44)));
        return row;
    }

    private LinearLayout buildAudioOptions() {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER);
        row.setOrientation(LinearLayout.HORIZONTAL);
        shuffleButton = optionButton("Shuffle", "Toggle shuffle", view -> {
            boolean next = !getIntent().getBooleanExtra(EXTRA_SHUFFLE, false);
            getIntent().putExtra(EXTRA_SHUFFLE, next);
            PlaybackService.command("setShuffle", next ? 1 : 0);
            updateAudioOptions();
        });
        repeatButton = optionButton("Repeat off", "Cycle repeat mode", view -> {
            int mode = (repeatModeFromIntent() + 1) % 3;
            getIntent().putExtra(EXTRA_REPEAT, mode == 1 ? "one" : mode == 2 ? "all" : "off");
            PlaybackService.command("setRepeat", mode);
            updateAudioOptions();
        });
        speedButton = optionButton("1×", "Change playback speed", view -> {
            float[] speeds = {1f, 1.25f, 1.5f, 2f, 0.75f};
            float current = getIntent().getFloatExtra(EXTRA_SPEED, 1f);
            int index = 0;
            for (int i = 0; i < speeds.length; i++) if (Math.abs(speeds[i] - current) < 0.01f) index = i;
            float next = speeds[(index + 1) % speeds.length];
            getIntent().putExtra(EXTRA_SPEED, next);
            PlaybackService.command("setSpeed", next);
            updateAudioOptions();
        });
        row.addView(shuffleButton, new LinearLayout.LayoutParams(0, dp(48), 1f));
        row.addView(repeatButton, new LinearLayout.LayoutParams(0, dp(48), 1f));
        row.addView(speedButton, new LinearLayout.LayoutParams(0, dp(48), 1f));
        updateAudioOptions();
        return row;
    }

    private TextView optionButton(String text, String description, View.OnClickListener listener) {
        TextView button = new TextView(this);
        button.setText(text);
        button.setTextColor(TEXT_SECONDARY);
        button.setTextSize(12);
        button.setGravity(Gravity.CENTER);
        button.setContentDescription(description);
        button.setBackground(pressable(pill(SURFACE_TINT), pill(Color.WHITE)));
        button.setOnClickListener(listener);
        return button;
    }

    private int repeatModeFromIntent() {
        String mode = getIntent().getStringExtra(EXTRA_REPEAT);
        return "one".equals(mode) ? 1 : "all".equals(mode) ? 2 : 0;
    }

    private void updateAudioOptions() {
        if (shuffleButton == null) return;
        boolean shuffled = getIntent().getBooleanExtra(EXTRA_SHUFFLE, false);
        int repeatMode = repeatModeFromIntent();
        float speed = getIntent().getFloatExtra(EXTRA_SPEED, 1f);
        shuffleButton.setText(shuffled ? "Shuffle on" : "Shuffle off");
        shuffleButton.setTextColor(shuffled ? ACCENT : TEXT_SECONDARY);
        repeatButton.setText(repeatMode == 1 ? "Repeat one" : repeatMode == 2 ? "Repeat all" : "Repeat off");
        repeatButton.setTextColor(repeatMode == 0 ? TEXT_SECONDARY : ACCENT);
        speedButton.setText((speed == (int) speed ? Integer.toString((int) speed) : Float.toString(speed)) + "×");
    }

    private void requestTrackChange(boolean next) {
        MediaPlaybackEventHub.publishAction(next ? "next" : "previous");
    }

    private ImageButton iconButton(
        int iconRes,
        int sizeDp,
        int iconSizeDp,
        int backgroundColor,
        int iconColor,
        String description,
        View.OnClickListener onClick
    ) {
        ImageButton button = new ImageButton(this);
        button.setImageResource(iconRes);
        button.setColorFilter(iconColor);
        button.setScaleType(ImageView.ScaleType.CENTER_INSIDE);
        int padding = Math.max(0, (dp(sizeDp) - dp(iconSizeDp)) / 2);
        button.setPadding(padding, padding, padding, padding);
        button.setBackground(pressable(oval(backgroundColor), oval(Color.WHITE)));
        button.setContentDescription(description);
        button.setOnClickListener(onClick);
        return button;
    }

    private TextView skipButton(String label, String description, final long deltaMs) {
        TextView button = new TextView(this);
        button.setText(label);
        button.setTextColor(TEXT_PRIMARY);
        button.setTextSize(14);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        button.setGravity(Gravity.CENTER);
        button.setBackground(pressable(oval(SURFACE_TINT), oval(Color.WHITE)));
        button.setContentDescription(description);
        button.setClickable(true);
        button.setFocusable(true);
        button.setOnClickListener(view -> seekBy(deltaMs));
        return button;
    }

    private TextView pillButton(String label, boolean primary, View.OnClickListener onClick) {
        TextView button = new TextView(this);
        button.setText(label);
        button.setTextSize(15);
        button.setTypeface(Typeface.DEFAULT_BOLD);
        button.setGravity(Gravity.CENTER);
        button.setTextColor(primary ? ON_ACCENT : TEXT_PRIMARY);
        button.setMinHeight(dp(48));
        button.setMinWidth(dp(120));
        button.setPadding(dp(24), 0, dp(24), 0);
        button.setBackground(pressable(pill(primary ? ACCENT : SURFACE_TINT), pill(Color.WHITE)));
        button.setClickable(true);
        button.setFocusable(true);
        button.setOnClickListener(onClick);
        return button;
    }

    private GradientDrawable oval(int color) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setShape(GradientDrawable.OVAL);
        drawable.setColor(color);
        return drawable;
    }

    private GradientDrawable pill(int color) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setShape(GradientDrawable.RECTANGLE);
        drawable.setCornerRadius(dp(28));
        drawable.setColor(color);
        return drawable;
    }

    private Drawable pressable(Drawable content, Drawable mask) {
        return new RippleDrawable(ColorStateList.valueOf(0x33FFFFFF), content, mask);
    }

    private void buildErrorPanel(FrameLayout root) {
        errorPanel = new FrameLayout(this);
        errorPanel.setBackgroundColor(0xF2101410);
        errorPanel.setClickable(true);
        errorPanel.setVisibility(View.GONE);

        LinearLayout errorContent = new LinearLayout(this);
        errorContent.setOrientation(LinearLayout.VERTICAL);
        errorContent.setGravity(Gravity.CENTER_HORIZONTAL);
        errorContent.setPadding(dp(32), dp(24), dp(32), dp(24));

        TextView errorTitle = new TextView(this);
        errorTitle.setText("Can't play this file");
        errorTitle.setTextColor(TEXT_PRIMARY);
        errorTitle.setTextSize(20);
        errorTitle.setTypeface(Typeface.DEFAULT_BOLD);
        errorTitle.setGravity(Gravity.CENTER);
        errorContent.addView(errorTitle, new LinearLayout.LayoutParams(MATCH, WRAP));

        errorMessageView = new TextView(this);
        errorMessageView.setTextColor(TEXT_SECONDARY);
        errorMessageView.setTextSize(15);
        errorMessageView.setGravity(Gravity.CENTER);
        errorMessageView.setLineSpacing(dp(3), 1f);
        LinearLayout.LayoutParams messageParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        messageParams.topMargin = dp(10);
        errorContent.addView(errorMessageView, messageParams);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(WRAP, WRAP);
        closeParams.rightMargin = dp(12);
        actions.addView(pillButton("Close", false, view -> closePlayer()), closeParams);
        actions.addView(pillButton("Try again", true, view -> retryPlayback()), new LinearLayout.LayoutParams(WRAP, WRAP));
        LinearLayout.LayoutParams actionsParams = new LinearLayout.LayoutParams(MATCH, WRAP);
        actionsParams.topMargin = dp(24);
        errorContent.addView(actions, actionsParams);

        errorPanel.addView(errorContent, new FrameLayout.LayoutParams(MATCH, WRAP, Gravity.CENTER));
        root.addView(errorPanel, new FrameLayout.LayoutParams(MATCH, MATCH));
    }

    /** Shows or clears the centred loading note drawn over the video surface. */
    private void setVideoStatus(String message) {
        if (videoStatusView == null) return;
        if (message == null || message.isEmpty()) {
            videoStatusView.setVisibility(View.GONE);
        } else {
            videoStatusView.setText(message);
            videoStatusView.setVisibility(View.VISIBLE);
        }
    }

    /** True when the current item has a video track that will render frames. */
    private boolean hasSelectedVideoTrack() {
        if (player == null) return false;
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != C.TRACK_TYPE_VIDEO) continue;
            for (int index = 0; index < group.length; index++) {
                if (group.isTrackSelected(index)) return true;
            }
        }
        return false;
    }

    private void togglePlayback() {
        if (player == null) return;
        if (player.isPlaying()) player.pause();
        else player.play();
        updateControls();
        publishPosition();
        scheduleBarHide();
    }

    private void seekBy(long deltaMs) {
        if (player == null) return;
        long duration = player.getDuration();
        long target = player.getCurrentPosition() + deltaMs;
        if (duration > 0) target = Math.min(duration, target);
        player.seekTo(Math.max(0, target));
        updateControls();
        publishPosition();
        scheduleBarHide();
    }

    private void installGestureOverlay() {
        final AudioManager audio = getSystemService(AudioManager.class);
        final float[] verticalAcc = {0f};
        final GestureDetector gestures = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onSingleTapConfirmed(MotionEvent event) {
                if (audioOnly) return false;
                if (controlsLocked) {
                    showUnlockHint();
                    return true;
                }
                if (barsVisible) {
                    barsVisible = false;
                    applyBarsVisibility();
                } else {
                    revealBars();
                }
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent event) {
                if (player == null || controlsLocked) return true;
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
                if (player == null || controlsLocked) return false;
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
        // Claim touches no control handles so double-tap, scrub and the brightness/volume swipes get the whole gesture.
        findViewById(android.R.id.content).setOnTouchListener((view, event) -> {
            gestures.onTouchEvent(event);
            return true;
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
                    : group.getType() == C.TRACK_TYPE_VIDEO ? "video" : "audio";
                String label = format.language == null ? type : type + " · " + format.language;
                if (format.width > 0 && format.height > 0) label += " · " + format.width + "×" + format.height;
                if (format.bitrate > 0) label += " · " + (format.bitrate / 1000) + " kbps";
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

    boolean clearTrackOverride(String expectedType) {
        if (player == null || !("video".equals(expectedType) || "audio".equals(expectedType) || "text".equals(expectedType))) return false;
        int trackType = "video".equals(expectedType)
            ? C.TRACK_TYPE_VIDEO
            : "audio".equals(expectedType) ? C.TRACK_TYPE_AUDIO : C.TRACK_TYPE_TEXT;
        player.setTrackSelectionParameters(
            player.getTrackSelectionParameters().buildUpon()
                .clearOverridesOfType(trackType)
                .build()
        );
        return true;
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
                    : group.getType() == C.TRACK_TYPE_VIDEO ? "video" : "audio";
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
        return PlaybackService.describeTracks();
    }

    static boolean selectActiveTrack(String expectedType, String mediaTrackGroupId, int trackIndex) {
        boolean selected = PlaybackService.selectTrack(expectedType, mediaTrackGroupId, trackIndex);
        NativeMediaPlayerActivity instance = activeInstance;
        if (selected && "video".equals(expectedType) && instance != null) {
            instance.manualVideoSelection = true;
            instance.runOnUiThread(instance::updateQualityLabel);
        }
        return selected;
    }

    static boolean clearActiveTrackOverride(String expectedType) {
        boolean cleared = PlaybackService.clearTrackOverride(expectedType);
        NativeMediaPlayerActivity instance = activeInstance;
        if (cleared && "video".equals(expectedType) && instance != null) {
            instance.manualVideoSelection = false;
            instance.runOnUiThread(instance::updateQualityLabel);
        }
        return cleared;
    }

    /** Starts the foreground playback service, then binds to obtain its player. */
    private void startPlaybackService() {
        try {
            PlaybackService.start(
                this,
                mediaUri,
                mediaTitle,
                mediaArtist,
                getIntent().getStringExtra(EXTRA_MIME),
                startPositionMs,
                getIntent().getStringExtra(EXTRA_QUEUE_TOKEN),
                getIntent().getBooleanExtra(EXTRA_SHUFFLE, false),
                getIntent().getStringExtra(EXTRA_REPEAT),
                getIntent().getFloatExtra(EXTRA_SPEED, 1f)
            );
            bindService(new Intent(this, PlaybackService.class), serviceConnection, 0);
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
            message = "OG can no longer read this file. Rescan your device to restore access.";
        } else if (errorName.contains("UNSUPPORTED") || errorName.contains("DECODER")) {
            message = "This phone can't play this file's format. Try a different file.";
        } else {
            message = "Playback failed. Make sure the file is still on your device, then try again.";
        }

        setVideoStatus(null);
        if (errorMessageView != null) errorMessageView.setText(message);
        if (errorPanel != null) errorPanel.setVisibility(View.VISIBLE);
    }

    private void retryPlayback() {
        errorPanel.setVisibility(View.GONE);
        PlaybackService.restart();
    }

    private void updateQualityLabel() {
        if (qualityButton == null || player == null) return;
        boolean hasVideo = false;
        int width = 0;
        int height = 0;
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != C.TRACK_TYPE_VIDEO) continue;
            hasVideo = true;
            for (int index = 0; index < group.length; index++) {
                if (!group.isTrackSelected(index)) continue;
                Format format = group.getTrackFormat(index);
                width = format.width;
                height = format.height;
                break;
            }
        }
        qualityButton.setVisibility(hasVideo ? View.VISIBLE : View.GONE);
        if (manualVideoSelection && width > 0 && height > 0) {
            qualityButton.setContentDescription("Video quality, selected " + width + " by " + height);
        } else {
            qualityButton.setContentDescription("Video quality, automatic highest available");
        }
    }

    private void showQualityMenu(View anchor) {
        if (player == null) return;
        List<Format> formats = new ArrayList<>();
        List<Tracks.Group> groups = new ArrayList<>();
        List<Integer> indices = new ArrayList<>();
        for (Tracks.Group group : player.getCurrentTracks().getGroups()) {
            if (group.getType() != C.TRACK_TYPE_VIDEO) continue;
            for (int index = 0; index < group.length; index++) {
                Format format = group.getTrackFormat(index);
                if (format.width <= 0 || format.height <= 0) continue;
                formats.add(format);
                groups.add(group);
                indices.add(index);
            }
        }
        if (formats.isEmpty()) return;
        PopupMenu menu = new PopupMenu(this, anchor);
        menu.getMenu().add(0, -1, 0, "Auto · highest available").setCheckable(true).setChecked(!manualVideoSelection);
        for (int choice = 0; choice < formats.size(); choice++) {
            Format format = formats.get(choice);
            int id = choice;
            String label = format.width + "×" + format.height
                + (format.bitrate > 0 ? " · " + (format.bitrate / 1000) + " kbps" : "");
            menu.getMenu().add(0, id, choice + 1, label).setCheckable(true)
                .setChecked(groups.get(choice).isTrackSelected(indices.get(choice)));
        }
        menu.setOnMenuItemClickListener(item -> {
            if (item.getItemId() == -1) {
                clearActiveTrackOverride("video");
            } else {
                int choice = item.getItemId();
                if (choice < 0 || choice >= groups.size()) return false;
                Tracks.Group group = groups.get(choice);
                int trackIndex = indices.get(choice);
                TrackSelectionOverride override = new TrackSelectionOverride(group.getMediaTrackGroup(), trackIndex);
                player.setTrackSelectionParameters(
                    player.getTrackSelectionParameters().buildUpon()
                        .setOverrideForType(override)
                        .build()
                );
                manualVideoSelection = true;
            }
            updateQualityLabel();
            return true;
        });
        menu.show();
    }

    private void updateControls() {
        if (player == null || elapsedView == null || durationView == null || seekBar == null || playPauseButton == null) {
            return;
        }
        long reportedDuration = player.getDuration();
        // C.TIME_UNSET means "not known yet"; showing 0:00 there made a
        // playing video look broken on both ends of the timeline.
        long duration = reportedDuration > 0 ? reportedDuration : 0;
        long position = Math.max(0, player.getCurrentPosition());
        if (!seeking) {
            seekBar.setProgress(duration > 0 ? (int) Math.min(seekBar.getMax(), position * seekBar.getMax() / duration) : 0);
            elapsedView.setText(formatTime(position));
        }
        durationView.setText(duration > 0 ? formatTime(duration) : "--:--");
        boolean playing = player.isPlaying();
        if (!iconInitialized || playing != showingPause) {
            iconInitialized = true;
            showingPause = playing;
            playPauseButton.setImageResource(playing ? R.drawable.ic_player_pause : R.drawable.ic_player_play);
            playPauseButton.setContentDescription(playing ? "Pause" : "Play");
        }
    }

    private void publishPosition() {
        if (player == null || mediaUri == null) return;
        MediaItem currentMediaItem = player.getCurrentMediaItem();
        if (currentMediaItem != null && currentMediaItem.localConfiguration != null) {
            mediaUri = currentMediaItem.localConfiguration.uri;
        }
        long positionMs = Math.max(0, player.getCurrentPosition());
        long durationMs = Math.max(0, player.getDuration());
        boolean isPlaying = player.isPlaying();
        MediaPlaybackEventHub.publish(mediaUri.toString(), positionMs, durationMs, isPlaying);
        MediaSessionHolder.update(mediaTitle, positionMs, durationMs, isPlaying);
    }

    private void closePlayer() {
        if (closing) {
            finish();
            return;
        }
        closing = true;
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
        PlaybackService.stop(this);
        finish();
    }

    private String formatTime(long timeMs) {
        long totalSeconds = timeMs / 1000;
        long hours = totalSeconds / 3600;
        long minutes = (totalSeconds % 3600) / 60;
        long seconds = totalSeconds % 60;
        if (hours > 0) {
            return String.format(Locale.getDefault(), "%d:%02d:%02d", hours, minutes, seconds);
        }
        return String.format(Locale.getDefault(), "%d:%02d", minutes, seconds);
    }

    private int dp(int value) {
        return (int) (value * getResources().getDisplayMetrics().density + 0.5f);
    }

    @Override
    protected void onDestroy() {
        released = true;
        if (activeInstance == this) activeInstance = null;
        handler.removeCallbacks(positionUpdater);
        handler.removeCallbacks(hideBarsRunnable);
        artworkExecutor.shutdownNow();
        if (boundToService) {
            try {
                unbindService(serviceConnection);
            } catch (IllegalArgumentException ignored) {
                // Service already disconnected.
            }
            boundToService = false;
        }
        if (player != null) {
            try {
                player.removeListener(uiListener);
                if (surfaceView != null) player.setVideoSurfaceView(null);
            } catch (RuntimeException ignored) {
            }
            // The player belongs to PlaybackService; it is released only when the service stops.
            player = null;
        }
        super.onDestroy();
    }
}
