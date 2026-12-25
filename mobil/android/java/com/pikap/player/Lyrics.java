package com.pikap.player;

import java.io.EOFException;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Şarkı dosyasının içindeki sözleri okur: MP3 (ID3v2), FLAC, M4A ve Ogg/Opus. */
final class Lyrics {
    private static final int MAX = 2 * 1024 * 1024;

    private Lyrics() {}

    /** Söz yoksa null. */
    static String read(String path) throws IOException {
        try (RandomAccessFile file = new RandomAccessFile(path, "r")) {
            byte[] head = new byte[12];
            try { file.readFully(head); } catch (EOFException tooShort) { return null; }
            String type = new String(head, StandardCharsets.ISO_8859_1);
            if (type.startsWith("ID3")) {
                String text = id3(file, head);
                if (text != null) return text;
                long end = 10L + safe(head, 6);
                file.seek(end);
                byte[] next = new byte[4];
                try { file.readFully(next); } catch (EOFException none) { return null; }
                return new String(next, StandardCharsets.ISO_8859_1).equals("fLaC") ? flac(file, end + 4) : null;
            }
            if (type.startsWith("fLaC")) return flac(file, 4);
            if (type.startsWith("OggS")) return ogg(file);
            if (type.startsWith("ftyp", 4)) return mp4(file, 0, file.length(), 0);
            return null;
        }
    }

    private static int safe(byte[] data, int at) {
        return (data[at] & 127) << 21 | (data[at + 1] & 127) << 14 | (data[at + 2] & 127) << 7 | data[at + 3] & 127;
    }

    private static int big(byte[] data, int at, int count) {
        int value = 0;
        for (int i = 0; i < count; i++) value = value << 8 | data[at + i] & 255;
        return value;
    }

    private static String id3(RandomAccessFile file, byte[] head) throws IOException {
        int version = head[3], names = version == 2 ? 3 : 4, header = version == 2 ? 6 : 10;
        if (version < 2 || version > 4) return null;
        boolean mixed = (head[5] & 128) != 0;
        long at = 10, end = Math.min(file.length(), 10L + safe(head, 6));
        if (version > 2 && (head[5] & 64) != 0) {
            byte[] size = new byte[4];
            file.seek(at);
            file.readFully(size);
            at += version == 4 ? safe(size, 0) : 4L + big(size, 0, 4);
        }
        byte[] frame = new byte[header];
        while (at + header <= end) {
            file.seek(at);
            file.readFully(frame);
            if (frame[0] == 0) return null;
            int size = version == 2 ? big(frame, 3, 3) : version == 3 ? big(frame, 4, 4) : safe(frame, 4);
            if (size <= 0 || at + header + size > end) return null;
            String name = new String(frame, 0, names, StandardCharsets.ISO_8859_1);
            boolean packed = version == 3 && (frame[9] & 0xC0) != 0 || version == 4 && (frame[9] & 0x0C) != 0; // Sıkıştırılmış ya da şifreli
            if ((name.equals("USLT") || name.equals("ULT")) && size <= MAX && !packed) {
                byte[] data = new byte[size];
                file.readFully(data);
                if (mixed || version == 4 && (frame[9] & 2) != 0) data = joined(data);
                String text = unsynced(data, version == 4 && (frame[9] & 1) != 0 ? 4 : 0);
                if (!text.trim().isEmpty()) return text;
            }
            at += header + size;
        }
        return null;
    }

    /** ID3 "unsynchronisation": FF 00 ikilisindeki 00 atılır. */
    private static byte[] joined(byte[] data) {
        int count = 0;
        for (int i = 0; i < data.length; i++) {
            if (i > 0 && data[i] == 0 && data[i - 1] == (byte) 255) continue;
            data[count++] = data[i];
        }
        return java.util.Arrays.copyOf(data, count);
    }

    /** Kodlama (1 bayt), dil (3 bayt), açıklama, ayraç, sözler. */
    private static String unsynced(byte[] data, int from) {
        if (data.length < from + 5) return "";
        int code = data[from], at = from + 4, step = code == 1 || code == 2 ? 2 : 1;
        while (at + step <= data.length && (data[at] != 0 || step == 2 && data[at + 1] != 0)) at += step;
        at += step;
        if (at >= data.length) return "";
        Charset charset = code == 3 ? StandardCharsets.UTF_8 : code == 2 ? StandardCharsets.UTF_16BE : StandardCharsets.UTF_16LE;
        if (step == 2 && at + 1 < data.length) {
            int mark = big(data, at, 2);
            if (mark == 0xFEFF || mark == 0xFFFE) {
                charset = mark == 0xFEFF ? StandardCharsets.UTF_16BE : StandardCharsets.UTF_16LE;
                at += 2;
            }
        } else if (step == 1 && code == 0) charset = legacy(data, at);
        return new String(data, at, data.length - at, charset);
    }

    /** "Latin" denen eski etiketler çoğu zaman UTF-8 ya da Türkçe Windows kodlamasıdır. */
    private static Charset legacy(byte[] data, int at) {
        try {
            StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(data, at, data.length - at));
            return StandardCharsets.UTF_8;
        } catch (java.nio.charset.CharacterCodingException error) {
            return Charset.isSupported("windows-1254") ? Charset.forName("windows-1254") : StandardCharsets.ISO_8859_1;
        }
    }

    private static String flac(RandomAccessFile file, long at) throws IOException {
        byte[] head = new byte[4];
        while (at + 4 <= file.length()) {
            file.seek(at);
            file.readFully(head);
            int size = big(head, 1, 3);
            if ((head[0] & 127) == 4) {
                if (at + 4 + size > file.length()) return null;
                byte[] data = new byte[size];
                file.readFully(data);
                return comments(data, 0);
            }
            if (head[0] < 0) return null; // Son bölüm
            at += 4 + size;
        }
        return null;
    }

    /** Vorbis açıklamaları: AD=değer satırları. */
    private static String comments(byte[] data, int from) {
        ByteBuffer buffer = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);
        buffer.position(from);
        if (buffer.remaining() < 8) return null;
        int vendor = buffer.getInt();
        if (vendor < 0 || vendor > buffer.remaining() - 4) return null;
        buffer.position(buffer.position() + vendor);
        String found = null;
        for (int count = buffer.getInt(); count > 0 && buffer.remaining() >= 4; count--) {
            int size = buffer.getInt();
            if (size < 0 || size > buffer.remaining()) break;
            String entry = new String(data, buffer.position(), size, StandardCharsets.UTF_8);
            buffer.position(buffer.position() + size);
            int split = entry.indexOf('=');
            if (split < 0 || entry.substring(split + 1).trim().isEmpty()) continue;
            String name = entry.substring(0, split).toUpperCase(Locale.ROOT);
            if (name.equals("SYNCEDLYRICS")) return entry.substring(split + 1);
            if (name.equals("LYRICS") || name.equals("UNSYNCEDLYRICS")) found = entry.substring(split + 1);
        }
        return found;
    }

    /** Açıklamalar akışın ikinci paketindedir ve birkaç sayfaya yayılabilir. */
    private static String ogg(RandomAccessFile file) throws IOException {
        java.io.ByteArrayOutputStream packet = new java.io.ByteArrayOutputStream();
        byte[] head = new byte[27];
        int index = 0;
        long at = 0;
        while (at + 27 <= file.length() && packet.size() <= MAX) {
            file.seek(at);
            file.readFully(head);
            if (big(head, 0, 4) != 0x4F676753) return null;
            byte[] sizes = new byte[head[26] & 255];
            file.readFully(sizes);
            int total = 0;
            for (byte size : sizes) {
                byte[] part = new byte[size & 255];
                file.readFully(part);
                total += part.length;
                if (index == 1) packet.write(part);
                if (part.length < 255 && index++ == 1) {
                    byte[] data = packet.toByteArray();
                    String type = new String(data, 0, Math.min(8, data.length), StandardCharsets.ISO_8859_1);
                    return type.equals("OpusTags") ? comments(data, 8) : type.startsWith("\u0003vorbis") ? comments(data, 7) : null;
                }
            }
            at += 27 + sizes.length + total;
        }
        return null;
    }

    /** moov › udta › meta › ilst › ©lyr › data */
    private static String mp4(RandomAccessFile file, long at, long end, int depth) throws IOException {
        String[] way = { "moov", "udta", "meta", "ilst", "\u00a9lyr", "data" };
        byte[] head = new byte[8];
        while (at + 8 <= end) {
            file.seek(at);
            file.readFully(head);
            long size = big(head, 0, 4) & 0xFFFFFFFFL, start = at + 8;
            if (size == 1) { size = file.readLong(); start += 8; }
            else if (size == 0) size = end - at;
            if (size < start - at || size > end - at) return null;
            if (new String(head, 4, 4, StandardCharsets.ISO_8859_1).equals(way[depth])) {
                if (depth == 5) {
                    long count = at + size - start - 8;
                    if (count <= 0 || count > MAX) return null;
                    byte[] data = new byte[(int) count];
                    file.seek(start + 8);
                    file.readFully(data);
                    return new String(data, StandardCharsets.UTF_8);
                }
                if (depth == 2) { // iTunes "meta" bölümünde 4 baytlık sürüm bilgisi vardır, QuickTime'ınkinde yoktur.
                    file.seek(start);
                    if (file.readInt() == 0) start += 4;
                }
                String text = mp4(file, start, at + size, depth + 1);
                if (text != null) return text;
            }
            at += size;
        }
        return null;
    }
}
