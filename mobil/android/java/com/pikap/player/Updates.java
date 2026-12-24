package com.pikap.player;

import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** GitHub'daki son sürüm numarası. Cihaz veya kullanıcı bilgisi gönderilmez. */
final class Updates {
    private static final String RELEASES = "https://github.com/Herbuuk09/pikap/releases/latest";
    static final String APK = RELEASES + "/download/Pikap.apk";
    private static final Pattern TAG = Pattern.compile("/releases/tag/v(\\d{1,4}\\.\\d{1,4}\\.\\d{1,4})$");

    private Updates() {}

    /** Yüklü olandan yeni sürüm varsa numarası, yoksa null. */
    static String newerThan(String installed) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(RELEASES).openConnection();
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

    static int compare(String a, String b) {
        String[] left = a.split("\\."), right = b.split("\\.");
        for (int i = 0; i < 3; i++) {
            int order = Integer.compare(Integer.parseInt(left[i]), Integer.parseInt(right[i]));
            if (order != 0) return order;
        }
        return 0;
    }
}
