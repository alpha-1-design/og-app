package com.og.library;

import android.content.Context;
import android.net.Uri;

import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

import androidx.media3.common.Player;

/**
 * Lock-screen, Bluetooth and notification transport controls backed by a
 * single MediaSessionCompat. The session is created by PlaybackService and its
 * callbacks delegate back to that service so controls work even when no
 * Activity is alive. Also caches the title used by the home-screen widget.
 */
public final class MediaSessionHolder {
    private static MediaSessionCompat session;
    private static String currentTitle = "";
    private static String currentArtist = "";
    private static boolean shuffleEnabled;
    private static int repeatMode = PlaybackStateCompat.REPEAT_MODE_NONE;
    private static Context appContext;

    private MediaSessionHolder() {}

    /** Returns the one session, creating it on first use. */
    static synchronized MediaSessionCompat getOrCreate(Context context) {
        if (session == null) {
            appContext = context.getApplicationContext();
            session = new MediaSessionCompat(appContext, "OG");
            session.setFlags(MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS
                | MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS);
            session.setCallback(new MediaSessionCompat.Callback() {
                @Override
                public void onPlay() {
                    PlaybackService.command("play", 0);
                }

                @Override
                public void onPause() {
                    PlaybackService.command("pause", 0);
                }

                @Override
                public void onSeekTo(long pos) {
                    PlaybackService.command("seekTo", pos);
                }

                @Override
                public void onSkipToNext() {
                    PlaybackService.command("next", 0);
                }

                @Override
                public void onSkipToPrevious() {
                    PlaybackService.command("previous", 0);
                }

                @Override
                public void onSetShuffleMode(int shuffleMode) {
                    PlaybackService.command("setShuffle", shuffleMode == PlaybackStateCompat.SHUFFLE_MODE_NONE ? 0 : 1);
                }

                @Override
                public void onSetRepeatMode(int repeatMode) {
                    PlaybackService.command("setRepeat", repeatMode == PlaybackStateCompat.REPEAT_MODE_ONE ? 1 : repeatMode == PlaybackStateCompat.REPEAT_MODE_ALL || repeatMode == PlaybackStateCompat.REPEAT_MODE_GROUP ? 2 : 0);
                }

                @Override
                public void onStop() {
                    PlaybackService.command("stop", 0);
                }
            });
        }
        session.setActive(true);
        return session;
    }

    static MediaSessionCompat getSession() {
        return session;
    }

    static void attach(Context context, Uri uri, String title, String artist) {
        getOrCreate(context);
        currentTitle = title == null ? "" : title;
        currentArtist = artist == null ? "" : artist;
        setMetadata(uri, 0);
    }

    static void updateModes(boolean shuffle, int repeat) {
        shuffleEnabled = shuffle;
        repeatMode = repeat == Player.REPEAT_MODE_ONE ? PlaybackStateCompat.REPEAT_MODE_ONE
            : repeat == Player.REPEAT_MODE_ALL ? PlaybackStateCompat.REPEAT_MODE_ALL : PlaybackStateCompat.REPEAT_MODE_NONE;
        if (session == null || !session.isActive()) return;
        PlaybackStateCompat state = session.getController().getPlaybackState();
        if (state == null) return;
        session.setPlaybackState(new PlaybackStateCompat.Builder()
            .setState(state.getState(), state.getPosition(), state.getPlaybackSpeed())
            .setActions(state.getActions())
            .setShuffleMode(shuffleEnabled ? PlaybackStateCompat.SHUFFLE_MODE_ALL : PlaybackStateCompat.SHUFFLE_MODE_NONE)
            .setRepeatMode(repeatMode)
            .build());
    }

    static void update(String title, long positionMs, long durationMs, boolean isPlaying) {
        if (title != null) currentTitle = title;
        if (appContext != null) NowPlayingWidgetProvider.refresh(appContext);
        if (session == null || !session.isActive()) return;
        int state = isPlaying
            ? PlaybackStateCompat.STATE_PLAYING
            : (positionMs > 0 ? PlaybackStateCompat.STATE_PAUSED : PlaybackStateCompat.STATE_NONE);
        session.setPlaybackState(new PlaybackStateCompat.Builder()
            .setActions(PlaybackStateCompat.ACTION_PLAY
                | PlaybackStateCompat.ACTION_PAUSE
                | PlaybackStateCompat.ACTION_PLAY_PAUSE
                | PlaybackStateCompat.ACTION_SEEK_TO
                | PlaybackStateCompat.ACTION_SKIP_TO_NEXT
                | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS
                | PlaybackStateCompat.ACTION_SET_SHUFFLE_MODE
                | PlaybackStateCompat.ACTION_SET_REPEAT_MODE)
            .setState(state, positionMs, isPlaying ? 1f : 0f)
            .setShuffleMode(shuffleEnabled ? PlaybackStateCompat.SHUFFLE_MODE_ALL : PlaybackStateCompat.SHUFFLE_MODE_NONE)
            .setRepeatMode(repeatMode)
            .build());
        setMetadata(null, durationMs);
    }

    private static void setMetadata(Uri uri, long durationMs) {
        if (session == null) return;
        MediaMetadataCompat.Builder builder = new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, Math.max(0, durationMs));
        if (uri != null) builder.putString(MediaMetadataCompat.METADATA_KEY_MEDIA_URI, uri.toString());
        session.setMetadata(builder.build());
    }

    static String getCurrentTitle() {
        return currentTitle;
    }

    static void release() {
        if (session != null) {
            session.setActive(false);
            session.release();
            session = null;
        }
    }
}
