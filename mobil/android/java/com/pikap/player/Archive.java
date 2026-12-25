package com.pikap.player;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

/** Söz arşivinde (lrclib.net) arama. Sayfa internete çıkamaz; yalnızca bu adrese, buradan bağlanılır. */
final class Archive {
    private static final String ADDRESS = "https://lrclib.net/api/search?";
    private static final int MAX = 4 * 1024 * 1024;

    final int status, wait; // wait: yeniden denemeden önce beklenecek saniye
    final String body;

    private Archive(int status, int wait, String body) {
        this.status = status;
        this.wait = wait;
        this.body = body;
    }

    /** query: kodlanmış "track_name=…&artist_name=…" */
    static Archive search(String query) throws IOException {
        if (!query.matches("[A-Za-z0-9_.!~*'()%&=+-]{1,2000}")) throw new IOException("Geçersiz arama");
        HttpURLConnection connection = (HttpURLConnection) new URL(ADDRESS + query).openConnection();
        try {
            connection.setConnectTimeout(10_000);
            connection.setReadTimeout(20_000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("User-Agent", "AndroidMusicPlayer/1.0");
            connection.setRequestProperty("Accept", "application/json");
            int status = connection.getResponseCode();
            if (status != 200) return new Archive(status, seconds(connection.getHeaderField("Retry-After")), "");
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            try (InputStream input = connection.getInputStream()) {
                byte[] part = new byte[16384];
                for (int count; (count = input.read(part)) > 0; ) {
                    body.write(part, 0, count);
                    if (body.size() > MAX) throw new IOException("Yanıt çok büyük");
                }
            }
            return new Archive(status, 0, new String(body.toByteArray(), StandardCharsets.UTF_8));
        } finally {
            connection.disconnect();
        }
    }

    private static int seconds(String value) {
        try {
            return Math.max(0, Integer.parseInt(value.trim()));
        } catch (NullPointerException | NumberFormatException none) {
            return 0;
        }
    }
}
