package com.pikap.player;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.IntConsumer;
import java.util.zip.Deflater;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;

/** Yedek dosyası: önce sayfanın verisi (yedek.json), istenirse ardından "sarkilar/boyut/ad" olarak şarkılar. */
final class Backup {
    private static final String DATA = "yedek.json", SONGS = "sarkilar/";
    private static final int MAX_DATA = 64 << 20;

    private Backup() {}

    static void write(File target, String data, List<File> songs, IntConsumer progress) throws IOException {
        long total = 0, done = 0;
        for (File song : songs) total += song.length();
        if (target.getParentFile().getUsableSpace() < total + (50 << 20)) throw new IOException("Telefonda yedek için yeterli boş yer yok.");
        try (ZipOutputStream zip = new ZipOutputStream(new FileOutputStream(target))) {
            zip.putNextEntry(new ZipEntry(DATA));
            zip.write(data.getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
            zip.setLevel(Deflater.NO_COMPRESSION); // Şarkılar zaten sıkıştırılmıştır.
            for (File song : songs) {
                zip.putNextEntry(new ZipEntry(SONGS + song.length() + "/" + song.getName()));
                try (InputStream in = Files.newInputStream(song.toPath())) {
                    done = copy(in, zip, done, total, progress);
                }
                zip.closeEntry();
            }
        } catch (IOException | RuntimeException error) {
            target.delete();
            throw error;
        }
    }

    /** Yedeğin verisi; dosya Pikap yedeği değilse null. */
    static String readData(InputStream source) throws IOException {
        try (ZipInputStream zip = new ZipInputStream(source)) {
            ZipEntry entry = zip.getNextEntry();
            if (entry == null || !DATA.equals(entry.getName())) return null;
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            byte[] buffer = new byte[65536];
            for (int count; (count = zip.read(buffer)) != -1; ) {
                data.write(buffer, 0, count);
                if (data.size() > MAX_DATA) return null;
            }
            return new String(data.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    /** Şarkıları klasöre çıkarır; yedekteki ad → telefondaki yol. Telefonda zaten olanlara dokunmaz. */
    static Map<String, String> readSongs(InputStream source, File folder, IntConsumer onSong) throws IOException {
        Map<String, String> paths = new LinkedHashMap<>();
        try (ZipInputStream zip = new ZipInputStream(source)) {
            for (ZipEntry entry; (entry = zip.getNextEntry()) != null; ) {
                String[] parts = entry.getName().split("/");
                if (parts.length != 3 || !entry.getName().startsWith(SONGS) || !parts[1].matches("\\d{1,15}")
                    || parts[2].startsWith(".") || parts[2].matches(".*[\\\\:*?\"<>|\\x00-\\x1f].*")) continue;
                long size = Long.parseLong(parts[1]);
                if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Klasör oluşturulamadı: " + folder);
                File target = free(folder, parts[2], size);
                if (!target.exists()) {
                    try (OutputStream out = new FileOutputStream(target)) {
                        copy(zip, out, 0, 0, null);
                    } catch (IOException | RuntimeException error) {
                        target.delete(); // Yarım kopya kalmasın.
                        throw error;
                    }
                    if (target.length() != size) {
                        target.delete();
                        throw new IOException("Yedekteki şarkı eksik: " + parts[2]);
                    }
                }
                paths.put(parts[2], target.getPath());
                onSong.accept(paths.size());
            }
        }
        return paths;
    }

    /** Aynı ad ve boyutta dosya varsa o, yoksa boş bir ad. */
    static File free(File folder, String name, long size) {
        int dot = name.lastIndexOf('.');
        String base = dot > 0 ? name.substring(0, dot) : name, extension = dot > 0 ? name.substring(dot) : "";
        File target = new File(folder, name);
        for (int i = 2; target.exists() && target.length() != size; i++) target = new File(folder, base + " (" + i + ")" + extension);
        return target;
    }

    private static long copy(InputStream in, OutputStream out, long done, long total, IntConsumer progress) throws IOException {
        byte[] buffer = new byte[65536];
        int shown = -1;
        for (int count; (count = in.read(buffer)) != -1; ) {
            out.write(buffer, 0, count);
            done += count;
            int percent = total > 0 ? (int) (done * 100 / total) : 0;
            if (progress != null && percent != shown) progress.accept(shown = percent);
        }
        return done;
    }
}
