package com.og.library;

import android.content.Context;
import android.net.Uri;
import android.util.Log;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Pulls the lyrics that are already stored in a track's tags — the same
 * source desktop taggers and players like Lark read. Supported: ID3v2
 * USLT/SYLT frames (mp3, v2.2/2.3/2.4), FLAC Vorbis comments
 * (LYRICS / UNSYNCEDLYRICS) and MP4 ©lyr atoms (m4a).
 * No network access happens here; online lookup stays in the JS layer.
 */
public final class EmbeddedLyrics {
    private static final String TAG = "OGLyrics";
    /** Tag headers live at the file head; moov atoms can sit at the tail. */
    private static final int MAX_HEAD_BYTES = 16 * 1024 * 1024;
    private static final int MAX_TAIL_BYTES = 16 * 1024 * 1024;

    private EmbeddedLyrics() {}

    /** Returns lyric text (LRC-timed or plain) or null when the file has none. */
    public static String extract(Context context, Uri uri) {
        try {
            byte[] head = readRange(context, uri, 0, MAX_HEAD_BYTES);
            String lyrics = extractFromHead(head);
            if (lyrics != null) return lyrics;
            // MP4 writers may put moov after the audio; fall back to the tail.
            long size = fileSize(context, uri);
            if (size > MAX_HEAD_BYTES) {
                byte[] tail = readRange(context, uri, Math.max(0, size - MAX_TAIL_BYTES), MAX_TAIL_BYTES);
                return tail == null ? null : extractFromHead(tail);
            }
            return null;
        } catch (Exception exception) {
            Log.w(TAG, "Could not read embedded lyrics", exception);
            return null;
        }
    }

    private static String extractFromHead(byte[] data) {
        if (data == null || data.length < 4) return null;
        if (data[0] == 'I' && data[1] == 'D' && data[2] == '3') return extractId3(data);
        if (data[0] == 'f' && data[1] == 'L' && data[2] == 'a' && data[3] == 'C') return extractFlac(data);
        return extractMp4(data);
    }

    // ------------------------------------------------------------------ ID3

    private static String extractId3(byte[] data) {
        int version = data[3] & 0xFF;
        int flags = data[5] & 0xFF;
        int tagSize = syncsafe(data, 6);
        int end = Math.min(10 + tagSize, data.length);
        int cursor = 10;
        if ((flags & 0x40) != 0 && cursor + 4 <= end) {
            // Extended header: v2.3 sizes are plain ints, v2.4 syncsafe.
            int extSize = version >= 4 ? syncsafe(data, cursor) : plainInt(data, cursor);
            cursor += extSize + 4;
        }
        boolean globalUnsync = (flags & 0x80) != 0 && version < 4;
        int idLength = version <= 2 ? 3 : 4;
        while (cursor + idLength + (version <= 2 ? 3 : 6) <= end) {
            String id = ascii(data, cursor, idLength);
            if (id.isEmpty() || id.charAt(0) == 0) break; // padding
            int frameSize;
            if (version <= 2) {
                frameSize = (data[cursor + 3] & 0xFF) << 16 | (data[cursor + 4] & 0xFF) << 8 | (data[cursor + 5] & 0xFF);
            } else {
                frameSize = version >= 4 ? syncsafe(data, cursor + 4) : plainInt(data, cursor + 4);
            }
            int headerLength = version <= 2 ? 6 : 10;
            int bodyStart = cursor + headerLength;
            int bodyEnd = Math.min(bodyStart + frameSize, end);
            if (frameSize <= 0 || bodyEnd <= bodyStart) break;
            if (("USLT".equals(id) || "ULT".equals(id)) && bodyEnd - bodyStart > 7) {
                String text = sanitizeLyricsText(usltText(data, bodyStart, bodyEnd));
                if (text != null) return text;
            } else if (("SYLT".equals(id) || "SLT".equals(id)) && bodyEnd - bodyStart > 9) {
                String text = sanitizeLyricsText(syltText(data, bodyStart, bodyEnd));
                if (text != null) return text;
            }
            cursor = bodyEnd;
        }
        // Some writers (and a mis-sized extended header) make the frame walk
        // drift into binary payloads. Recover by scanning for real frame ids.
        return scanForLyricFrames(data, end);
    }

    /** Frame-walk fallback: finds USLT/SYLT and accepts only readable text. */
    private static String scanForLyricFrames(byte[] data, int end) {
        for (int index = 10; index + 10 <= end; index++) {
            String id = ascii(data, index, 4);
            if (!"USLT".equals(id) && !"SYLT".equals(id)) continue;
            int size = plainInt(data, index + 4);
            if (size <= 0 || index + 10 + size > end) size = syncsafe(data, index + 4);
            if (size <= 0 || index + 10 + size > end) continue;
            int start = index + 10;
            int bodyEnd = start + size;
            String text = "USLT".equals(id) ? usltText(data, start, bodyEnd) : syltText(data, start, bodyEnd);
            String clean = sanitizeLyricsText(text);
            if (clean != null) return clean;
        }
        return null;
    }

    /**
     * Rejects binary or mis-decoded payloads: a lyric with NULs, control
     * characters or replacement symbols is not shown at all.
     */
    private static String sanitizeLyricsText(String value) {
        if (value == null) return null;
        String cleaned = value.replace("\u0000", "").replace("\r\n", "\n").replace('\r', '\n').trim();
        if (cleaned.isEmpty()) return null;
        int bad = 0;
        int total = Math.min(cleaned.length(), 8192);
        for (int index = 0; index < total; index++) {
            char ch = cleaned.charAt(index);
            if (ch == '\n' || ch == '\t') continue;
            if (Character.isISOControl(ch) || ch == '\uFFFD') bad++;
        }
        if (total == 0 || bad > total * 0.02) return null;
        if (looksScrambled(cleaned)) return null;
        return cleaned;
    }

    /**
     * Bytes pulled from the wrong frame offset decode into plausible Unicode:
     * Han, kana, Greek, Cyrillic and box-drawing all at once. No lyric does
     * that, so treat such a payload as "no lyrics" instead of showing soup.
     */
    private static boolean looksScrambled(String value) {
        int sample = Math.min(value.length(), 4000);
        if (sample < 12) return false;
        int latin = 0, cjk = 0, kana = 0, hangul = 0, cyrillic = 0, greek = 0, arabic = 0, hebrew = 0, indic = 0, thai = 0, decorative = 0;
        for (int index = 0; index < sample; index++) {
            char ch = value.charAt(index);
            int code = ch;
            if (code < 0x0250) latin++;
            else if (code >= 0x0370 && code <= 0x03ff) greek++;
            else if (code >= 0x0400 && code <= 0x052f) cyrillic++;
            else if (code >= 0x0590 && code <= 0x05ff) hebrew++;
            else if (code >= 0x0600 && code <= 0x06ff) arabic++;
            else if (code >= 0x0900 && code <= 0x097f) indic++;
            else if (code >= 0x0e00 && code <= 0x0e7f) thai++;
            else if (code >= 0x3040 && code <= 0x30ff) kana++;
            else if (code >= 0xac00 && code <= 0xd7af) hangul++;
            else if (code >= 0x4e00 && code <= 0x9fff) cjk++;
            else if (code >= 0x2500 && code <= 0x25ff) decorative++;
        }
        if (decorative > sample * 0.02) return true;
        int active = 0;
        int[] groups = {latin, cjk, kana, hangul, cyrillic, greek, arabic, hebrew, indic, thai};
        for (int count : groups) if (count >= sample * 0.01) active++;
        return active >= 4;
    }

    /** [encoding][language 3][descriptor terminated][text]. */
    private static String usltText(byte[] data, int start, int end) {
        int encoding = data[start] & 0xFF;
        int[] afterDescriptor = skipTerminatedString(data, start + 4, end, encoding);
        if (afterDescriptor == null) return null;
        int textStart = afterDescriptor[0];
        Charset charset = charsetFor(encoding);
        byte[] body = maybeDeUnsync(data, textStart, end, encoding);
        return decodeText(body, 0, body.length, charset, encoding).trim();
    }

    /** [encoding][language 3][tsFormat][contentType][descriptor][text ts]* → LRC text. */
    private static String syltText(byte[] data, int start, int end) {
        int encoding = data[start] & 0xFF;
        if ((data[start + 4] & 0xFF) != 1) return null; // only millisecond stamps convert
        int[] afterDescriptor = skipTerminatedString(data, start + 6, end, encoding);
        if (afterDescriptor == null) return null;
        Charset charset = charsetFor(encoding);
        byte[] body = maybeDeUnsync(data, afterDescriptor[0], end, encoding);
        StringBuilder out = new StringBuilder();
        int cursor = 0;
        while (cursor + 5 <= body.length) {
            int[] textEnd = terminatorIn(body, cursor, body.length, encoding);
            if (textEnd == null) break;
            String line = decodeText(body, cursor, textEnd[0], charset, encoding).trim();
            long stampMs = ((body[textEnd[1]] & 0xFFL) << 24) | ((body[textEnd[1] + 1] & 0xFFL) << 16)
                | ((body[textEnd[1] + 2] & 0xFFL) << 8) | (body[textEnd[1] + 3] & 0xFFL);
            if (!line.isEmpty()) {
                out.append('[').append(String.format("%02d:%02d.%02d", stampMs / 60000, (stampMs / 1000) % 60, (stampMs % 1000) / 10))
                    .append(']').append(line).append('\n');
            }
            cursor = textEnd[1] + 4;
        }
        return out.length() == 0 ? null : out.toString();
    }

    private static byte[] maybeDeUnsync(byte[] data, int start, int end, int encoding) {
        int length = end - start;
        for (int index = start; index < end - 1; index++) {
            if ((data[index] & 0xFF) == 0xFF && data[index + 1] == 0) {
                // Unsynchronised stream: 0xFF 0x00 hides a real 0xFF.
                byte[] out = new byte[length];
                int write = 0;
                for (int read = start; read < end; read++) {
                    out[write++] = data[read];
                    if ((data[read] & 0xFF) == 0xFF && read + 1 < end && data[read + 1] == 0) read++;
                }
                byte[] trimmed = new byte[write];
                System.arraycopy(out, 0, trimmed, 0, write);
                return trimmed;
            }
        }
        byte[] copy = new byte[length];
        System.arraycopy(data, start, copy, 0, length);
        return copy;
    }

    // ------------------------------------------------------------------ FLAC

    private static String extractFlac(byte[] data) {
        int cursor = 4;
        while (cursor + 4 <= data.length) {
            int header = data[cursor] & 0xFF;
            boolean last = (header & 0x80) != 0;
            int type = header & 0x7F;
            int size = (data[cursor + 1] & 0xFF) << 16 | (data[cursor + 2] & 0xFF) << 8 | (data[cursor + 3] & 0xFF);
            int bodyStart = cursor + 4;
            int bodyEnd = Math.min(bodyStart + size, data.length);
            if (type == 4) {
                String found = vorbisLyrics(data, bodyStart, bodyEnd);
                if (found != null) return found;
            }
            if (last) return null;
            cursor = bodyEnd;
        }
        return null;
    }

    /** [LE32 vendorLen][vendor][LE32 count]{ [LE32 len][KEY=value] }. */
    private static String vorbisLyrics(byte[] data, int start, int end) {
        int cursor = start + 4;
        if (cursor > end) return null;
        cursor += (data[start] & 0xFF) | (data[start + 1] & 0xFF) << 8 | (data[start + 2] & 0xFF) << 16 | (data[start + 3] & 0xFF) << 24;
        if (cursor + 4 > end) return null;
        int count = (data[cursor] & 0xFF) | (data[cursor + 1] & 0xFF) << 8 | (data[cursor + 2] & 0xFF) << 16 | (data[cursor + 3] & 0xFF) << 24;
        cursor += 4;
        for (int index = 0; index < count && cursor + 4 <= end; index++) {
            int length = (data[cursor] & 0xFF) | (data[cursor + 1] & 0xFF) << 8 | (data[cursor + 2] & 0xFF) << 16 | (data[cursor + 3] & 0xFF) << 24;
            cursor += 4;
            if (length < 0 || cursor + length > end) return null;
            String entry = new String(data, cursor, length, StandardCharsets.UTF_8);
            cursor += length;
            int equals = entry.indexOf('=');
            if (equals <= 0) continue;
            String key = entry.substring(0, equals).trim().toUpperCase(Locale.ROOT);
            if (key.equals("LYRICS") || key.equals("UNSYNCEDLYRICS") || key.equals("UNSYNCED LYRICS")) {
                String value = entry.substring(equals + 1).trim();
                if (!value.isEmpty()) return value;
            }
        }
        return null;
    }

    // ------------------------------------------------------------------ MP4

    private static String extractMp4(byte[] data) {
        int moov = findAtom(data, 0, data.length, "moov");
        if (moov < 0) return null;
        return walkAtomChain(data, moov, 0);
    }

    /** Depth-first walk for the ©lyr atom inside moov→udta→meta→ilst. */
    private static String walkAtomChain(byte[] data, int atomStart, int depth) {
        if (depth > 6) return null;
        int[] atom = atomHeader(data, atomStart);
        if (atom == null) return null;
        String name = ascii(data, atomStart + 4, 4);
        if (name.equals("©lyr")) return mp4DataPayload(data, atomStart);
        boolean container = name.equals("moov") || name.equals("udta") || name.equals("meta")
            || name.equals("ilst") || name.equals("trak") || name.equals("mdia");
        if (container) {
            int child = atomStart + 8 + (name.equals("meta") ? 4 : 0);
            int childEnd = atomStart + atom[0];
            while (child + 8 <= childEnd && child + 8 <= data.length) {
                int[] header = atomHeader(data, child);
                if (header == null || header[0] <= 0) break;
                String found = walkAtomChain(data, child, depth + 1);
                if (found != null) return found;
                child += header[0];
            }
        }
        return null;
    }

    /** ©lyr → data atom: [type 4][locale 4][utf-8 payload]. */
    private static String mp4DataPayload(byte[] data, int lyrStart) {
        int[] lyr = atomHeader(data, lyrStart);
        if (lyr == null) return null;
        int child = lyrStart + 8;
        int end = lyrStart + lyr[0];
        while (child + 8 <= end && child + 8 <= data.length) {
            int[] header = atomHeader(data, child);
            if (header == null || header[0] <= 0) break;
            if (ascii(data, child + 4, 4).equals("data") && header[0] >= 16) {
                int payloadStart = child + 16;
                int payloadEnd = child + header[0];
                if (payloadEnd > data.length) payloadEnd = data.length;
                return new String(data, payloadStart, payloadEnd - payloadStart, StandardCharsets.UTF_8).trim();
            }
            child += header[0];
        }
        return null;
    }

    private static int[] atomHeader(byte[] data, int start) {
        if (start + 8 > data.length) return null;
        long size = plainInt(data, start) & 0xFFFFFFFFL;
        if (size == 1) {
            if (start + 16 > data.length) return null;
            size = ((data[start + 8] & 0xFFL) << 56) | ((data[start + 9] & 0xFFL) << 48)
                | ((data[start + 10] & 0xFFL) << 40) | ((data[start + 11] & 0xFFL) << 32)
                | ((data[start + 12] & 0xFFL) << 24) | ((data[start + 13] & 0xFFL) << 16)
                | ((data[start + 14] & 0xFFL) << 8) | (data[start + 15] & 0xFFL);
        } else if (size == 0) {
            size = data.length - start;
        }
        if (size < 8 || start + size > data.length) return null;
        return new int[]{(int) size};
    }

    private static int findAtom(byte[] data, int start, int end, String name) {
        int cursor = start;
        while (cursor + 8 <= end) {
            if (ascii(data, cursor + 4, 4).equals(name)) return cursor;
            int[] header = atomHeader(data, cursor);
            if (header == null) return -1;
            cursor += header[0];
        }
        return -1;
    }

    // ------------------------------------------------------------- helpers

    private static int syncsafe(byte[] data, int offset) {
        return (data[offset] & 0x7F) << 21 | (data[offset + 1] & 0x7F) << 14
            | (data[offset + 2] & 0x7F) << 7 | (data[offset + 3] & 0x7F);
    }

    private static int plainInt(byte[] data, int offset) {
        return (data[offset] & 0xFF) << 24 | (data[offset + 1] & 0xFF) << 16
            | (data[offset + 2] & 0xFF) << 8 | (data[offset + 3] & 0xFF);
    }

    private static String ascii(byte[] data, int offset, int length) {
        if (offset + length > data.length) return "";
        StringBuilder out = new StringBuilder(length);
        for (int index = 0; index < length; index++) out.append((char) (data[offset + index] & 0xFF));
        return out.toString();
    }

    private static Charset charsetFor(int encoding) {
        switch (encoding) {
            case 1: return StandardCharsets.UTF_16;
            case 2: return StandardCharsets.UTF_16BE;
            case 3: return StandardCharsets.UTF_8;
            default: return StandardCharsets.ISO_8859_1;
        }
    }

    /**
     * Decodes one text frame. Encoding 0 is specified as ISO-8859-1, but real
     * taggers often store UTF-8 under it; UTF-16 without a BOM also needs an
     * endianness guess. Getting this wrong is what looks like binary lyrics.
     */
    private static String decodeText(byte[] data, int start, int end, Charset charset, int encoding) {
        int length = end - start;
        if (length <= 0) return "";
        if (encoding == 0) {
            String utf8 = strictUtf8(data, start, length);
            if (utf8 != null) return utf8;
            // Chinese taggers routinely store GBK under the Latin-1 flag.
            String gbk = new String(data, start, length, Charset.forName("GBK"));
            if (gbk.indexOf('\uFFFD') < 0 && gbk.codePoints().anyMatch(code -> code >= 0x4e00 && code <= 0x9fff)) {
                return gbk;
            }
            return new String(data, start, length, StandardCharsets.ISO_8859_1);
        }
        if ((encoding == 1 || encoding == 2) && length >= 2) {
            boolean bom = (data[start] == (byte) 0xFF && data[start + 1] == (byte) 0xFE)
                || (data[start] == (byte) 0xFE && data[start + 1] == (byte) 0xFF);
            if (bom) return new String(data, start, length, StandardCharsets.UTF_16);
            // Plenty of writers keep the UTF-16 flag but write UTF-8. Decoding
            // those bytes as UTF-16 is exactly how lyrics became CJK soup.
            String utf8 = strictUtf8(data, start, length);
            if (utf8 != null) return utf8;
            int evenZeros = 0;
            int oddZeros = 0;
            int stop = Math.min(end, start + 400);
            for (int index = start; index < stop; index++) {
                if (data[index] != 0) continue;
                if ((index - start) % 2 == 0) evenZeros++;
                else oddZeros++;
            }
            return new String(data, start, length, evenZeros > oddZeros ? StandardCharsets.UTF_16BE : StandardCharsets.UTF_16LE);
        }
        return new String(data, start, length, charset);
    }

    /**
     * UTF-8 decode that refuses rather than substituting: NULs mean this is
     * UTF-16, and a payload without any multi-byte sequence is plain ASCII.
     */
    private static String strictUtf8(byte[] data, int start, int length) {
        boolean multiByte = false;
        for (int index = start; index < start + length; index++) {
            int value = data[index] & 0xFF;
            if (value == 0) return null;
            if (value >= 0x80) multiByte = true;
        }
        if (!multiByte) return null;
        try {
            return StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(data, start, length))
                .toString();
        } catch (CharacterCodingException exception) {
            return null;
        }
    }

    /** Skips one encoding-aware terminated string; returns {contentEnd, valueEnd}. */
    private static int[] skipTerminatedString(byte[] data, int start, int end, int encoding) {
        int[] found = terminatorIn(data, start, end, encoding);
        return found == null ? null : new int[]{found[1]};
    }

    /** {textEnd, terminatorEnd} for the given encoding. */
    private static int[] terminatorIn(byte[] data, int start, int end, int encoding) {
        boolean wide = encoding == 1 || encoding == 2;
        for (int index = start; index < end; index++) {
            if (!wide && data[index] == 0) return new int[]{index, index + 1};
            if (wide && data[index] == 0 && index + 1 < end && data[index + 1] == 0 && (index - start) % 2 == 0) {
                return new int[]{index, index + 2};
            }
        }
        return null;
    }

    private static long fileSize(Context context, Uri uri) {
        try {
            android.os.ParcelFileDescriptor descriptor = context.getContentResolver().openFileDescriptor(uri, "r");
            if (descriptor == null) return -1;
            long length = descriptor.getStatSize();
            descriptor.close();
            return length;
        } catch (Exception ignored) {
            return -1;
        }
    }

    private static byte[] readRange(Context context, Uri uri, long from, int maxBytes) throws Exception {
        try (InputStream in = context.getContentResolver().openInputStream(uri)) {
            if (in == null) return null;
            long skipped = in.skip(from);
            while (skipped < from) {
                long more = in.skip(from - skipped);
                if (more <= 0) break;
                skipped += more;
            }
            if (skipped < from) return null;
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[64 * 1024];
            int total = 0;
            int read;
            while (total < maxBytes && (read = in.read(buffer, 0, Math.min(buffer.length, maxBytes - total))) > 0) {
                out.write(buffer, 0, read);
                total += read;
            }
            return out.toByteArray();
        }
    }
}
