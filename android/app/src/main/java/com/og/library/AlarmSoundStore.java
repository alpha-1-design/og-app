package com.og.library;

import android.content.Context;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;
import android.net.Uri;

import java.io.File;
import java.io.IOException;
import java.nio.ByteBuffer;

/**
 * Snapshots a note's chosen alarm audio into app-private storage so the alarm
 * can play it weeks later — after reboots, force kills, or whenever the
 * original content:// grant has quietly expired (which is why custom alarm
 * sounds used to fall back to the default tone). The selected portion is
 * decoded and re-encoded to AAC in an .m4a container, a format every
 * MediaPlayer can play on the alarm stream.
 */
public final class AlarmSoundStore {
    static final String DIR = "alarm-sounds";
    private static final String CODEC = MediaFormat.MIMETYPE_AUDIO_AAC;
    private static final int BIT_RATE = 128_000;
    /** Alarm clips longer than five minutes are pointless; bound the file size. */
    private static final long MAX_CLIP_MS = 5 * 60_000L;
    private static final long TIMEOUT_US = 10_000L;

    private AlarmSoundStore() {}

    static File soundFile(Context context, String id) {
        return new File(new File(context.getFilesDir(), DIR), safeId(id) + ".m4a");
    }

    static void clear(Context context, String id) {
        //noinspection ResultOfMethodCallIgnored
        soundFile(context, id).delete();
    }

    private static String safeId(String id) {
        return (id == null || id.isEmpty() ? "alarm" : id).replaceAll("[^A-Za-z0-9._-]", "_");
    }

    /**
     * Extracts the audio track between startMs and endMs and writes the clip.
     * endMs <= startMs means "until the track ends". Returns the produced
     * length in milliseconds. Throws IOException with a user-readable message
     * when the source cannot be read or decoded.
     */
    static long prepare(Context context, String id, String uriValue, long startMs, long endMs) throws IOException {
        Uri source = uriValue == null ? null : Uri.parse(uriValue);
        if (source == null) throw new IOException("No alarm sound source was given.");
        startMs = Math.max(0L, startMs);
        long clipMs = endMs > startMs ? Math.min(endMs - startMs, MAX_CLIP_MS) : MAX_CLIP_MS;
        long endUs = startMs * 1000L + clipMs * 1000L;

        File dir = new File(context.getFilesDir(), DIR);
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("Could not create the alarm sound folder.");
        File output = soundFile(context, id);
        File temp = new File(dir, safeId(id) + ".part.m4a");

        MediaExtractor extractor = new MediaExtractor();
        MediaMuxer muxer = null;
        MediaCodec decoder = null;
        MediaCodec encoder = null;
        long producedMs;
        try {
            try {
                extractor.setDataSource(context, source, null);
            } catch (Exception error) {
                throw new IOException("The chosen audio is no longer readable on this device.");
            }
            MediaFormat inputFormat = null;
            for (int index = 0; index < extractor.getTrackCount(); index++) {
                MediaFormat format = extractor.getTrackFormat(index);
                String mime = format.getString(MediaFormat.KEY_MIME);
                if (mime != null && mime.startsWith("audio/")) {
                    inputFormat = format;
                    extractor.selectTrack(index);
                    break;
                }
            }
            if (inputFormat == null) throw new IOException("The chosen file has no audio track.");

            MediaFormat aacFormat = new MediaFormat();
            aacFormat.setString(MediaFormat.KEY_MIME, CODEC);
            aacFormat.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            aacFormat.setInteger(MediaFormat.KEY_BIT_RATE, BIT_RATE);
            aacFormat.setInteger(MediaFormat.KEY_SAMPLE_RATE, inputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE));
            aacFormat.setInteger(MediaFormat.KEY_CHANNEL_COUNT, inputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT));
            aacFormat.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 65536);

            decoder = MediaCodec.createDecoderByType(inputFormat.getString(MediaFormat.KEY_MIME));
            decoder.configure(inputFormat, null, null, 0);
            decoder.start();

            encoder = MediaCodec.createEncoderByType(CODEC);
            encoder.configure(aacFormat, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            encoder.start();

            muxer = new MediaMuxer(temp.getAbsolutePath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            int muxTrack = -1;
            boolean extractorDone = false;
            boolean decoderEosSeen = false;
            boolean encoderDone = false;
            long basePtsUs = -1L;
            long lastPtsUs = 0L;

            MediaCodec.BufferInfo decoderInfo = new MediaCodec.BufferInfo();
            MediaCodec.BufferInfo encoderInfo = new MediaCodec.BufferInfo();

            while (!encoderDone) {
                if (!extractorDone) {
                    int inIndex = decoder.dequeueInputBuffer(TIMEOUT_US);
                    if (inIndex >= 0) {
                        ByteBuffer buffer = decoder.getInputBuffer(inIndex);
                        int size = buffer == null ? -1 : extractor.readSampleData(buffer, 0);
                        long sampleUs = extractor.getSampleTime();
                        if (size < 0 || sampleUs >= endUs) {
                            decoder.queueInputBuffer(inIndex, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                            extractorDone = true;
                        } else {
                            buffer.position(0);
                            buffer.limit(size);
                            decoder.queueInputBuffer(inIndex, 0, size, sampleUs, extractor.getSampleFlags());
                            extractor.advance();
                        }
                    }
                }

                if (!decoderEosSeen) {
                    int outIndex = decoder.dequeueOutputBuffer(decoderInfo, extractorDone ? TIMEOUT_US : 0L);
                    while (outIndex >= 0) {
                        ByteBuffer pcm = decoder.getOutputBuffer(outIndex);
                        int size = decoderInfo.size;
                        long ptsUs = decoderInfo.presentationTimeUs;
                        if (basePtsUs < 0 && size > 0) basePtsUs = ptsUs;
                        boolean eos = (decoderInfo.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0;
                        if (pcm != null || eos) {
                            if (pcm != null) {
                                pcm.position(decoderInfo.offset);
                                pcm.limit(decoderInfo.offset + size);
                            }
                            queuePcm(encoder, pcm, size, Math.max(0L, ptsUs - basePtsUs), eos);
                        }
                        decoder.releaseOutputBuffer(outIndex, false);
                        if (eos) {
                            decoderEosSeen = true;
                            break;
                        }
                        outIndex = decoder.dequeueOutputBuffer(decoderInfo, 0L);
                    }
                }

                int encIndex = encoder.dequeueOutputBuffer(encoderInfo, TIMEOUT_US);
                if (encIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    muxTrack = muxer.addTrack(encoder.getOutputFormat());
                    muxer.start();
                } else if (encIndex >= 0) {
                    ByteBuffer chunk = encoder.getOutputBuffer(encIndex);
                    if (chunk != null && muxTrack >= 0 && encoderInfo.size > 0) {
                        chunk.position(encoderInfo.offset);
                        chunk.limit(encoderInfo.offset + encoderInfo.size);
                        muxer.writeSampleData(muxTrack, chunk, encoderInfo);
                        lastPtsUs = Math.max(lastPtsUs, encoderInfo.presentationTimeUs);
                    }
                    encoder.releaseOutputBuffer(encIndex, false);
                    if ((encoderInfo.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) {
                        encoderDone = true;
                    }
                }
            }

            muxer.stop();
            producedMs = lastPtsUs / 1000L;
        } catch (IOException error) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            throw error;
        } catch (RuntimeException error) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            throw new IOException("This audio could not be prepared as an alarm sound.", error);
        } finally {
            try {
                if (decoder != null) decoder.release();
            } catch (RuntimeException ignored) {
            }
            try {
                if (encoder != null) encoder.release();
            } catch (RuntimeException ignored) {
            }
            try {
                if (muxer != null) muxer.release();
            } catch (RuntimeException ignored) {
            }
            extractor.release();
        }

        if (temp.length() == 0) {
            //noinspection ResultOfMethodCallIgnored
            temp.delete();
            throw new IOException("The alarm clip came out empty.");
        }
        //noinspection ResultOfMethodCallIgnored
        output.delete();
        if (!temp.renameTo(output)) throw new IOException("Could not finalize the alarm clip.");
        return Math.max(1L, producedMs);
    }

    /** Hands one PCM buffer (or an EOS marker) to the AAC encoder. */
    private static void queuePcm(MediaCodec encoder, ByteBuffer pcm, int size, long ptsUs, boolean eos) {
        int inIndex = encoder.dequeueInputBuffer(TIMEOUT_US * 10);
        if (inIndex < 0) throw new IllegalStateException("AAC encoder stalled.");
        if (eos) {
            encoder.queueInputBuffer(inIndex, 0, 0, ptsUs, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            return;
        }
        ByteBuffer buffer = encoder.getInputBuffer(inIndex);
        if (buffer == null) throw new IllegalStateException("AAC encoder input unavailable.");
        buffer.clear();
        buffer.put(pcm);
        encoder.queueInputBuffer(inIndex, 0, size, ptsUs, 0);
    }
}
