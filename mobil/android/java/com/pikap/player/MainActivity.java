package com.pikap.player;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Insets;
import android.media.MediaMetadataRetriever;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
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
import java.io.InputStream;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Arayüzü WebView içinde açar ve telefona özgü işleri sağlar. */
public class MainActivity extends Activity {
    private static final int REQUEST_AUDIO = 1, REQUEST_SONGS = 2, REQUEST_INSTALL = 3;
    private static final String STORAGE = "com.android.externalstorage.documents";
    static MainActivity current;
    private final Handler main = new Handler(Looper.getMainLooper());
    /** Eklenen şarkıların kopyalandığı, dosya yöneticisinde görünen klasör. */
    @SuppressWarnings("deprecation")
    private final File folder = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "Pikap");
    private final ExecutorService copier = Executors.newSingleThreadExecutor();
    private WebView web;
    private boolean pageReady;
    private boolean updating;
    private final List<String> waiting = new ArrayList<>(); // Sayfa açılırken gelen çağrılar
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
                waiting.forEach(MainActivity.this::js);
                waiting.clear();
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
        checkUpdate(false);
    }

    /** report: sonucu Hesap penceresine de bildirir. */
    private void checkUpdate(boolean report) {
        String installed = installedVersion();
        new Thread(() -> {
            try {
                String version = Updates.newerThan(installed);
                main.post(() -> {
                    newVersion = version;
                    if (report) {
                        askedVersion = null;
                        js("PikapMobile.updateChecked(" + (version == null) + ")");
                    }
                    offerUpdate();
                });
            } catch (IOException | RuntimeException error) {
                android.util.Log.i("Pikap", "Güncelleme kontrol edilemedi: " + error);
                if (report) main.post(() -> js("PikapMobile.updateChecked(null)"));
            }
        }).start();
    }

    /** Yeni sürümü indirip kurulum ekranını açar; gerekiyorsa önce Android'in kurulum iznini ister. */
    private void startUpdate() {
        String version = newVersion;
        if (updating || version == null) return;
        if (!getPackageManager().canRequestPackageInstalls()) {
            updateState("permission", "");
            try {
                startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.fromParts("package", getPackageName(), null)), REQUEST_INSTALL);
            } catch (ActivityNotFoundException error) {
                updateState("failed", "Kurulum izni ekranı açılamadı.");
            }
            return;
        }
        updating = true;
        new Thread(() -> {
            String state = "confirm", detail = "";
            try {
                Installer.install(getApplicationContext(), version, percent -> main.post(() -> updateState("progress", String.valueOf(percent))));
            } catch (IOException | RuntimeException error) {
                android.util.Log.e("Pikap", "Güncelleme indirilemedi", error);
                state = "failed";
                detail = "Güncelleme indirilemedi. İnternet bağlantını kontrol et.";
            }
            String finalState = state, finalDetail = detail;
            main.post(() -> {
                updating = false;
                updateState(finalState, finalDetail);
            });
        }).start();
    }

    void updateState(String state, String detail) {
        js("PikapMobile.updateState('" + state + "'," + JSONObject.quote(detail) + ")");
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
        if (!pageReady) waiting.add(code);
        else if (web != null) web.evaluateJavascript(code, null);
    }

    /** Bildirim, kilit ekranı ve kulaklık düğmelerinden gelen komutlar. */
    static void command(String name, double value) {
        if (current != null && current.pageReady) current.js("PikapMobile.command('" + name + "'," + value + ")");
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
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) openPicker();
        else js("PikapMobile.songs(null)");
    }

    /** Şarkıyı (dosya yolu veya content adresi) klasöre kopyalar. Aynı ad ve boyutta dosya varsa onu kullanır. */
    private File copy(String source, String name, long size) throws IOException {
        if (folder.equals(new File(source).getParentFile())) return new File(source);
        if (!folder.isDirectory() && !folder.mkdirs()) throw new IOException("Klasör oluşturulamadı: " + folder);
        String safe = name.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1f]", "_");
        int dot = safe.lastIndexOf('.');
        String base = dot > 0 ? safe.substring(0, dot) : safe, extension = dot > 0 ? safe.substring(dot) : "";
        File target = new File(folder, safe);
        for (int i = 2; target.exists(); i++) {
            if (target.length() == size) return target;
            target = new File(folder, base + " (" + i + ")" + extension);
        }
        try (InputStream in = getContentResolver().openInputStream(Uri.parse(source))) {
            if (in == null) throw new IOException("Dosya açılamadı: " + source);
            Files.copy(in, target.toPath());
        } catch (IOException | RuntimeException error) {
            target.delete(); // Yarım kopya kalmasın.
            throw error;
        }
        MediaScannerConnection.scanFile(this, new String[] { target.getPath() }, null, null);
        return target;
    }

    /** Telefonun dosya ekranını Pikap klasöründe açar. */
    private void openPicker() {
        folder.mkdirs();
        Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "audio/*", "application/ogg" })
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
            .putExtra(DocumentsContract.EXTRA_INITIAL_URI, DocumentsContract.buildDocumentUri(STORAGE, "primary:" + Environment.DIRECTORY_MUSIC + "/Pikap"));
        try {
            startActivityForResult(picker, REQUEST_SONGS);
        } catch (ActivityNotFoundException error) {
            android.util.Log.e("Pikap", "Dosya ekranı bulunamadı", error);
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == REQUEST_INSTALL) {
            if (getPackageManager().canRequestPackageInstalls()) startUpdate();
            else updateState("failed", "Kurulum için izin verilmedi.");
        } else if (request == REQUEST_SONGS && result == RESULT_OK && data != null) {
            List<Uri> chosen = new ArrayList<>();
            ClipData clip = data.getClipData();
            if (clip != null) for (int i = 0; i < clip.getItemCount(); i++) chosen.add(clip.getItemAt(i).getUri());
            else if (data.getData() != null) chosen.add(data.getData());
            new Thread(() -> {
                JSONArray songs = new JSONArray();
                for (Uri uri : chosen) {
                    try {
                        songs.put(describe(uri));
                    } catch (JSONException | RuntimeException error) {
                        android.util.Log.e("Pikap", "Şarkı okunamadı", error);
                    }
                }
                main.post(() -> js("PikapMobile.songs(" + songs + ")"));
            }).start();
        }
    }

    /** Seçilen dosyanın adı, boyutu ve etiketleri. Pikap klasöründekiler yoluyla, ötekiler adresiyle verilir. */
    private JSONObject describe(Uri uri) throws JSONException {
        String name = null, path = uri.toString();
        long size = -1;
        String id = STORAGE.equals(uri.getAuthority()) ? DocumentsContract.getDocumentId(uri) : "";
        File file = id.startsWith("primary:") ? new File(Environment.getExternalStorageDirectory(), id.substring(8)) : null;
        if (file != null && folder.equals(file.getParentFile()) && file.canRead()) {
            name = file.getName();
            path = file.getPath();
            size = file.length();
        } else {
            try (Cursor c = getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE }, null, null, null)) {
                if (c != null && c.moveToFirst()) {
                    name = c.getString(0);
                    if (!c.isNull(1)) size = c.getLong(1);
                }
            }
        }
        JSONObject song = new JSONObject().put("name", name == null ? "Adsız" : name).put("size", size).put("path", path);
        MediaMetadataRetriever tags = new MediaMetadataRetriever();
        try {
            tags.setDataSource(this, uri);
            String duration = tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            song.put("title", known(tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE)))
                .put("artist", known(tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST)))
                .put("album", known(tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ALBUM)))
                .put("duration", duration == null ? 0 : Long.parseLong(duration) / 1000.0);
        } catch (RuntimeException error) {
            android.util.Log.w("Pikap", "Etiketler okunamadı: " + name, error);
        } finally {
            try { tags.release(); } catch (IOException | RuntimeException ignored) { }
        }
        return song;
    }

    private static String known(String value) {
        return value == null ? "" : value.trim();
    }

    /** JavaScript tarafında window.PikapNative. Yalnızca paketteki sayfa erişebilir. */
    class Bridge {
        @JavascriptInterface
        public void requestSongs() {
            main.post(() -> {
                if (checkSelfPermission(audioPermission()) == PackageManager.PERMISSION_GRANTED) openPicker();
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
        public void copySong(int id, String path, String name, double size) {
            copier.execute(() -> {
                String result = "null";
                try {
                    result = JSONObject.quote(copy(path, name, (long) size).getPath());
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

        @JavascriptInterface
        public void checkForUpdate() {
            main.post(() -> checkUpdate(true));
        }

        @JavascriptInterface
        public void startUpdate() {
            main.post(MainActivity.this::startUpdate);
        }

        /** En son APK'yı tarayıcıda indirir; uygulama içi kurulum olmazsa kullanılır. */
        @JavascriptInterface
        public void openUpdate() {
            main.post(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Updates.APK)));
                } catch (ActivityNotFoundException error) {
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
