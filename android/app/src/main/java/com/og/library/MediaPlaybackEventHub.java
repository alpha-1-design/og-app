package com.og.library;

import java.lang.ref.WeakReference;

final class MediaPlaybackEventHub {
    interface Listener {
        void onPlaybackPosition(String uri, long positionMs, long durationMs, boolean isPlaying);

        default void onPlaybackState(String uri, String state) {}

        default void onPlaybackAction(String action) {}
    }

    private static WeakReference<Listener> listener = new WeakReference<>(null);

    private MediaPlaybackEventHub() {}

    static synchronized void setListener(Listener next) {
        listener = new WeakReference<>(next);
    }

    static synchronized void clearListener(Listener expected) {
        if (listener.get() == expected) listener.clear();
    }

    static void publish(String uri, long positionMs, long durationMs, boolean isPlaying) {
        Listener current;
        synchronized (MediaPlaybackEventHub.class) {
            current = listener.get();
        }
        if (current != null) current.onPlaybackPosition(uri, positionMs, durationMs, isPlaying);
    }

    static void publishState(String uri, String state) {
        Listener current;
        synchronized (MediaPlaybackEventHub.class) {
            current = listener.get();
        }
        if (current != null) current.onPlaybackState(uri, state);
    }

    static void publishAction(String action) {
        Listener current;
        synchronized (MediaPlaybackEventHub.class) {
            current = listener.get();
        }
        if (current != null) current.onPlaybackAction(action);
    }
}
