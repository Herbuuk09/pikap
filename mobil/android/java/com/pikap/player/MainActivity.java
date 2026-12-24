package com.pikap.player;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Insets;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Arayüzü WebView içinde açar ve telefona özgü işleri sağlar. */
public class MainActivity extends Activity {
    private static final int REQUEST_AUDIO = 1;
    static MainActivity current;
    private final Handler main = new Handler(Looper.getMainLooper());
    /** Eklenen şarkıların kopyalandığı, dosya yöneticisinde görünen klasör. */
    @SuppressWarnings("deprecation")
    private final File folder = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "Pikap");
    private final ExecutorService copier = Executors.newSingleThreadExecutor();
    private WebView web;
    private boolean pageReady;
    private String newVersion;           // Sayfa hazır olunca sorulacak sürüm
    private static String askedVersion;  // Uygulama kapanana kadar aynı sürüm yeniden sorulmaz

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        folder.mkdirs(); // Android 10 ve öncesinde izin gerekir; orada ilk şarkı eklenirken oluşur.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true); // Şarkılar Music/Pikap klasöründen çalınır.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBlockNetworkLoads(true); // Sayfa internete çıkmaz; izin yalnızca güncelleme kontrolü içindir.
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.addJavascriptInterface(new Bridge(), "PikapNative");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true; // Yalnızca uygulamanın kendi sayfası açılır.
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageReady = true;
                offerUpdate();
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                recreate();
                return true;
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(getColor(R.color.bg));
        root.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(root);
        web.loadUrl("file:///android_asset/index.html");
    }

    /** Uygulamaya her girişte arka planda yeni sürüme bakar. İnternet yoksa sessizce geçer. */
    @Override
    protected void onStart() {
        super.onStart();
        String installed = installedVersion();
        new Thread(() -> {
            try {
                String version = Updates.newerThan(installed);
                main.post(() -> {
                    newVersion = version;
                    offerUpdate();
                });
            } catch (IOException | RuntimeException error) {
                android.util.Log.i("Pikap", "Güncelleme kontrol edilemedi: " + error);
            }
        }).start();
    }

    private void offerUpdate() {
        if (web == null || !pageReady || newVersion == null || newVersion.equals(askedVersion)) return;
        askedVersion = newVersion;
        js("PikapMobile.updateAvailable(" + JSONObject.quote(newVersion) + ")");
    }

    private String installedVersion() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException error) {
            throw new IllegalStateException(error);
        }
    }

    void js(String code) {
        if (web != null) web.evaluateJavascript(code, null);
    }

    /** Bildirim, kilit ekranı ve kulaklık düğmelerinden gelen komutlar. */
    static void command(String name, double value) {
        if (current != null) current.js("PikapMobile.command('" + name + "'," + value + ")");
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("PikapMobile.back()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        if (current == this) {
            current = null;
            stopService(new Intent(this, PlayerService.class));
        }
        copier.shutdown();
        WebView old = web;
        web = null;
        ((FrameLayout) old.getParent()).removeView(old);
        old.destroy();
        super.onDestroy();
    }

    private static String audioPermission() {
        return Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        // Boş sonuç, izin penceresinin yanıt verilmeden kapandığı anlamına gelir.
        if (request != REQUEST_AUDIO) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) sendSongs();
        else js("PikapMobile.songs(null)");
    }

    /** Şarkıyı klasöre kopyalar. Aynı ad ve boyutta dosya varsa onu kullanır. */
    private File copy(File source, String name) throws IOException {
        if (folder.equals(source.getParentFile())) return source;
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Klasör oluşturulamadı: " + folder);
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
        int dot = safe.lastIndexOf('.');
        String base = dot > 0 ? safe.substring(0, dot) : safe, extension = dot > 0 ? safe.substring(dot) : "";
        File target = new File(folder, safe);
        for (int i = 2; target.exists(); i++) {
            if (target.length() == source.length()) return target;
            target = new File(folder, base + " (" + i + ")" + extension);
        }
        try {
            Files.copy(source.toPath(), target.toPath());
        } catch (IOException | RuntimeException error) {
            target.delete(); // Yarım kopya kalmasın.
            throw error;
        }
        MediaScannerConnection.scanFile(this, new String[] { target.getPath() }, null, null);
        return target;
    }

    private void sendSongs() {
        new Thread(() -> {
            String songs = querySongs().toString();
            main.post(() -> js("PikapMobile.songs(" + songs + ")"));
        }).start();
    }

    private JSONArray querySongs() {
        JSONArray songs = new JSONArray();
        String[] columns = {
            MediaStore.Audio.Media.DISPLAY_NAME, MediaStore.Audio.Media.SIZE, MediaStore.Audio.Media.DATA,
            MediaStore.Audio.Media.MIME_TYPE, MediaStore.Audio.Media.TITLE, MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM, MediaStore.Audio.Media.DURATION
        };
        try (Cursor c = getContentResolver().query(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, columns,
                MediaStore.Audio.Media.IS_MUSIC + " != 0", null, MediaStore.Audio.Media.TITLE + " COLLATE LOCALIZED")) {
            while (c != null && c.moveToNext()) {
                String path = c.getString(2);
                if (path == null || c.getString(0) == null) continue;
                songs.put(new JSONObject()
                    .put("name", c.getString(0)).put("size", c.getLong(1)).put("path", path)
                    .put("type", known(c.getString(3))).put("title", known(c.getString(4)))
                    .put("artist", known(c.getString(5))).put("album", known(c.getString(6)))
                    .put("duration", c.getLong(7) / 1000.0));
            }
        } catch (JSONException | RuntimeException error) {
            android.util.Log.e("Pikap", "Müzikler okunamadı", error);
        }
        return songs;
    }

    private static String known(String value) {
        return value == null || value.equals(MediaStore.UNKNOWN_STRING) ? "" : value;
    }

    /** JavaScript tarafında window.PikapNative. Yalnızca paketteki sayfa erişebilir. */
    class Bridge {
        @JavascriptInterface
        public void requestSongs() {
            main.post(() -> {
                if (checkSelfPermission(audioPermission()) == PackageManager.PERMISSION_GRANTED) sendSongs();
                else requestPermissions(Build.VERSION.SDK_INT <= 29
                    ? new String[] { audioPermission(), Manifest.permission.WRITE_EXTERNAL_STORAGE }
                    : new String[] { audioPermission() }, REQUEST_AUDIO);
            });
        }

        @JavascriptInterface
        public String exists(String paths) throws JSONException {
            JSONArray input = new JSONArray(paths), output = new JSONArray();
            for (int i = 0; i < input.length(); i++) output.put(new File(input.getString(i)).canRead());
            return output.toString();
        }

        @JavascriptInterface
        public void copySong(int id, String path, String name) {
            copier.execute(() -> {
                String result = "null";
                try {
                    result = JSONObject.quote(copy(new File(path), name).getPath());
                } catch (IOException | RuntimeException error) {
                    android.util.Log.e("Pikap", "Şarkı kopyalanamadı", error);
                }
                String code = "PikapMobile.copied(" + id + "," + result + ")";
                main.post(() -> js(code));
            });
        }

        /** Yalnızca Pikap klasöründeki dosyaları siler. */
        @JavascriptInterface
        public boolean removeSong(String path) {
            File file = new File(path);
            if (path.contains("/../") || !folder.equals(file.getParentFile()) || !file.exists()) return true;
            if (!file.delete()) return false;
            MediaScannerConnection.scanFile(MainActivity.this, new String[] { path }, null, null);
            return true;
        }

        @JavascriptInterface
        public String version() {
            return installedVersion();
        }

        /** En son APK'yı tarayıcıda indirir. */
        @JavascriptInterface
        public void openUpdate() {
            main.post(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Updates.APK)));
                } catch (android.content.ActivityNotFoundException error) {
                    android.util.Log.e("Pikap", "Tarayıcı bulunamadı", error);
                }
            });
        }

        @JavascriptInterface
        public void openSettings() {
            main.post(() -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))));
        }

        @JavascriptInterface
        public void state(String title, String artist, boolean playing, boolean canNavigate, double position, double duration) {
            main.post(() -> {
                if (current == MainActivity.this) PlayerService.update(MainActivity.this, title, artist, playing, canNavigate, (long) (position * 1000), (long) (duration * 1000));
            });
        }
    }
}
