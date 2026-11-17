package com.og.library;

import android.content.Context;
import android.net.Uri;

import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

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
                    MediaPlaybackEventHub.publishAction("next");
                }

                @Override
                public void onSkipToPrevious() {
                    MediaPlaybackEventHub.publishAction("previous");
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
                | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS)
            .setState(state, positionMs, isPlaying ? 1f : 0f)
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
