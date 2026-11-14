package com.og.library;

import android.content.Context;
import android.net.Uri;

import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

/**
 * Lock-screen and Bluetooth transport controls backed by MediaSessionCompat.
 * Mirrors whatever the active NativeMediaPlayerActivity session is doing.
 */
public final class MediaSessionHolder {
    private static MediaSessionCompat session;
    private static String currentTitle = "";
    private static String currentArtist = "";
    private static android.content.Context appContext;

    private MediaSessionHolder() {}

    static void attach(Context context, Uri uri, String title, String artist) {
        appContext = context.getApplicationContext();
        currentTitle = title == null ? "" : title;
        currentArtist = artist == null ? "" : artist;
        if (session != null && session.isActive()) return;
        session = new MediaSessionCompat(context.getApplicationContext(), "OG");
        session.setActive(true);
        session.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() {
                NativeMediaPlayerActivity.command("play", 0);
            }

            @Override
            public void onPause() {
                NativeMediaPlayerActivity.command("pause", 0);
            }

            @Override
            public void onSeekTo(long pos) {
                NativeMediaPlayerActivity.command("seekTo", pos);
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
                NativeMediaPlayerActivity.command("pause", 0);
            }
        });
        session.setFlags(MediaSessionCompat.FLAG_HANDLES_MEDIA_BUTTONS
            | MediaSessionCompat.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setMetadata(new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title == null ? "" : title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putString(MediaMetadataCompat.METADATA_KEY_MEDIA_URI, uri == null ? "" : uri.toString())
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
                | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS)
            .setState(state, positionMs, isPlaying ? 1f : 0f)
            .build());
        session.setMetadata(new MediaMetadataCompat.Builder()
            .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title == null ? "" : title)
            .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, currentArtist)
            .putLong(MediaMetadataCompat.METADATA_KEY_DURATION, Math.max(0, durationMs))
            .build());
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