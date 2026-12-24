package com.pikap.player;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.function.IntConsumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** GitHub'daki son sürüm numarası. Cihaz veya kullanıcı bilgisi gönderilmez. */
final class Updates {
    private static final String RELEASES = "https://github.com/Herbuuk09/pikap/releases";
    static final String APK = RELEASES + "/latest/download/Pikap.apk"; // Tarayıcıda indirmek için
    private static final Pattern TAG = Pattern.compile("/releases/tag/v(\\d{1,4}\\.\\d{1,4}\\.\\d{1,4})$");

    private Updates() {}

    /** Yüklü olandan yeni sürüm varsa numarası, yoksa null. */
    static String newerThan(String installed) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(RELEASES + "/latest").openConnection();
        try {
            // Son sürümün adresi yönlendirme başlığındadır; sayfanın kendisi indirilmez.
            connection.setRequestMethod("HEAD");
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            String location = connection.getHeaderField("Location");
            if (location == null) throw new IOException("GitHub yanıtı: " + connection.getResponseCode());
            Matcher tag = TAG.matcher(location);
            return tag.find() && compare(tag.group(1), installed) > 0 ? tag.group(1) : null;
        } finally {
            connection.disconnect();
        }
    }

    /** Verilen sürümün APK'sına bağlanır. */
    static HttpURLConnection openApk(String version) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(RELEASES + "/download/v" + version + "/Pikap.apk").openConnection();
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(20000);
        if (connection.getResponseCode() != 200) throw new IOException("GitHub yanıtı: " + connection.getResponseCode());
        return connection;
    }

    static void copy(InputStream in, OutputStream out, long length, IntConsumer progress) throws IOException {
        byte[] buffer = new byte[16384];
        long total = 0;
        int shown = -1;
        for (int count; (count = in.read(buffer)) != -1; ) {
            out.write(buffer, 0, count);
            total += count;
            int percent = length > 0 ? (int) (total * 100 / length) : 0;
            if (percent != shown) progress.accept(shown = percent);
        }
        if (length > 0 && total != length) throw new IOException("Dosya eksik indi");
    }

    static int compare(String a, String b) {
        String[] left = a.split("\\."), right = b.split("\\.");
        for (int i = 0; i < 3; i++) {
            int order = Integer.compare(Integer.parseInt(left[i]), Integer.parseInt(right[i]));
            if (order != 0) return order;
        }
        return 0;
    }
}
