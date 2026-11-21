package com.og.library;

import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.os.Handler;
import android.os.Looper;
import android.service.wallpaper.WallpaperService;
import android.view.SurfaceHolder;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Live wallpaper that fades through the photos picked in OG.
 *
 * Frames are pre-scaled copies inside the app's private files directory, so
 * the service never depends on MediaStore grants and cannot be starved by a
 * photo the user later moves. With no frames it paints a calm dark backdrop
 * instead of crashing, which is what the system preview does before the first
 * selection exists.
 */
public class OGLiveWallpaperService extends WallpaperService {
    static final String PREFS = "og_wallpaper";
    static final String KEY_FRAMES = "frame_count";
    private static final String FRAME_FOLDER = "live-wallpaper";
    private static final long HOLD_MS = 12_000L;
    private static final long FADE_MS = 1_600L;
    private static final long TICK_MS = 40L;
    private static final int MAX_EDGE = 2048;
    private static final int BACKDROP = Color.rgb(20, 22, 20);

    @Override
    public Engine onCreateEngine() {
        return new SlideshowEngine();
    }

    private final class SlideshowEngine extends Engine {
        private final Handler handler = new Handler(Looper.getMainLooper());
        private final ExecutorService decoder = Executors.newSingleThreadExecutor(r -> {
            Thread thread = new Thread(r, "og-wallpaper");
            thread.setDaemon(true);
            return thread;
        });
        private final Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG | Paint.ANTI_ALIAS_FLAG);
        private final RectF destination = new RectF();
        private final List<File> frames = new ArrayList<>();

        private Bitmap current;
        private Bitmap incoming;
        private int index;
        private boolean visible;
        private boolean fading;
        private boolean loading;
        private boolean destroyed;
        private long fadeStartedAt;

        private final Runnable advance = new Runnable() {
            @Override
            public void run() {
                if (!visible || destroyed) return;
                loadNext();
            }
        };

        private final Runnable animate = new Runnable() {
            @Override
            public void run() {
                if (!visible || destroyed) return;
                drawFrame();
                if (!fading) {
                    handler.postDelayed(advance, HOLD_MS);
                    return;
                }
                if (System.currentTimeMillis() - fadeStartedAt >= FADE_MS) {
                    promoteIncoming();
                    drawFrame();
                    handler.postDelayed(advance, HOLD_MS);
                    return;
                }
                handler.postDelayed(this, TICK_MS);
            }
        };

        @Override
        public void onVisibilityChanged(boolean isVisible) {
            visible = isVisible;
            handler.removeCallbacks(advance);
            handler.removeCallbacks(animate);
            if (!isVisible) return;
            if (frames.isEmpty() || index >= frames.size()) reloadFrames();
            if (frames.isEmpty()) {
                drawFrame();
                return;
            }
            if (current == null) {
                loadFrame(index, true);
            } else {
                // Coming back mid-fade must not leave two frames stacked.
                if (incoming != null) promoteIncoming();
                drawFrame();
                handler.postDelayed(advance, HOLD_MS);
            }
        }

        @Override
        public void onSurfaceChanged(SurfaceHolder holder, int format, int width, int height) {
            super.onSurfaceChanged(holder, format, width, height);
            drawFrame();
        }

        @Override
        public void onSurfaceDestroyed(SurfaceHolder holder) {
            visible = false;
            handler.removeCallbacks(advance);
            handler.removeCallbacks(animate);
            super.onSurfaceDestroyed(holder);
        }

        @Override
        public void onDestroy() {
            destroyed = true;
            visible = false;
            handler.removeCallbacks(advance);
            handler.removeCallbacks(animate);
            decoder.shutdownNow();
            release(current);
            release(incoming);
            current = null;
            incoming = null;
            super.onDestroy();
        }

        private void reloadFrames() {
            frames.clear();
            SharedPreferences prefs = getSharedPreferences(PREFS, MODE_PRIVATE);
            int count = prefs.getInt(KEY_FRAMES, 0);
            File folder = new File(getFilesDir(), FRAME_FOLDER);
            for (int slot = 0; slot < count; slot++) {
                File file = new File(folder, String.format(Locale.ROOT, "frame_%02d.jpg", slot));
                if (file.exists() && file.length() > 0) frames.add(file);
            }
            if (frames.isEmpty()) {
                File[] found = folder.listFiles();
                if (found != null) {
                    for (File file : found) {
                        if (file.getName().toLowerCase(Locale.ROOT).endsWith(".jpg") && file.length() > 0) frames.add(file);
                    }
                }
                Collections.sort(frames);
            }
            if (index >= frames.size()) index = 0;
        }

        private void loadNext() {
            if (frames.isEmpty()) {
                reloadFrames();
                if (frames.isEmpty()) {
                    drawFrame();
                    return;
                }
            }
            int next = (index + 1) % frames.size();
            loadFrame(next, false);
        }

        private void loadFrame(int slot, boolean first) {
            if (slot < 0 || slot >= frames.size() || loading) return;
            loading = true;
            final File file = frames.get(slot);
            decoder.execute(() -> {
                final Bitmap decoded = decodeFrame(file);
                handler.post(() -> {
                    loading = false;
                    if (destroyed || decoded == null) {
                        if (first) drawFrame();
                        return;
                    }
                    if (first || current == null) {
                        release(current);
                        current = decoded;
                        index = slot;
                        drawFrame();
                        if (visible) handler.postDelayed(advance, HOLD_MS);
                        return;
                    }
                    release(incoming);
                    incoming = decoded;
                    index = slot;
                    fading = true;
                    fadeStartedAt = System.currentTimeMillis();
                    handler.removeCallbacks(advance);
                    handler.post(animate);
                });
            });
        }

        private void promoteIncoming() {
            fading = false;
            if (incoming == null) return;
            release(current);
            current = incoming;
            incoming = null;
            paint.setAlpha(255);
        }

        private Bitmap decodeFrame(File file) {
            try {
                BitmapFactory.Options bounds = new BitmapFactory.Options();
                bounds.inJustDecodeBounds = true;
                BitmapFactory.decodeFile(file.getAbsolutePath(), bounds);
                int sample = 1;
                int longest = Math.max(bounds.outWidth, bounds.outHeight);
                while (longest / sample > MAX_EDGE * 2) sample *= 2;
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inSampleSize = sample;
                return BitmapFactory.decodeFile(file.getAbsolutePath(), options);
            } catch (Throwable ignored) {
                return null;
            }
        }

        private void drawFrame() {
            SurfaceHolder holder = getSurfaceHolder();
            Canvas canvas = null;
            try {
                canvas = holder.lockCanvas();
                if (canvas == null) return;
                canvas.drawColor(BACKDROP);
                float progress = fading
                    ? Math.min(1f, (System.currentTimeMillis() - fadeStartedAt) / (float) FADE_MS)
                    : 0f;
                if (current != null) {
                    paint.setAlpha(255);
                    drawCover(canvas, current, 1f + 0.03f * progress);
                }
                if (incoming != null) {
                    paint.setAlpha(Math.max(0, Math.min(255, Math.round(255 * progress))));
                    drawCover(canvas, incoming, 1f + 0.03f * (1f - progress));
                }
                paint.setAlpha(255);
            } catch (Throwable ignored) {
                // A surface can disappear mid-frame when the launcher changes;
                // the next visibility change redraws.
            } finally {
                if (canvas != null) {
                    try {
                        holder.unlockCanvasAndPost(canvas);
                    } catch (Throwable ignored) {
                        // Surface already gone.
                    }
                }
            }
        }

        private void drawCover(Canvas canvas, Bitmap bitmap, float zoom) {
            if (bitmap == null || bitmap.isRecycled()) return;
            float width = canvas.getWidth();
            float height = canvas.getHeight();
            if (width <= 0 || height <= 0) return;
            float scale = Math.max(width / bitmap.getWidth(), height / bitmap.getHeight()) * zoom;
            float drawnWidth = bitmap.getWidth() * scale;
            float drawnHeight = bitmap.getHeight() * scale;
            destination.set(
                (width - drawnWidth) / 2f,
                (height - drawnHeight) / 2f,
                (width + drawnWidth) / 2f,
                (height + drawnHeight) / 2f
            );
            canvas.drawBitmap(bitmap, null, destination, paint);
        }

        private void release(Bitmap bitmap) {
            if (bitmap != null && !bitmap.isRecycled()) {
                try {
                    bitmap.recycle();
                } catch (Throwable ignored) {
                    // Already released elsewhere.
                }
            }
        }
    }
}
