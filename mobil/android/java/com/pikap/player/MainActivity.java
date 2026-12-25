package com.pikap.player;

import android.Manifest;
import android.app.Activity;
import android.app.KeyguardManager;
import android.appwidget.AppWidgetManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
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
import android.util.Base64;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedDispatcher;

import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Arayüzü WebView içinde açar ve telefona özgü işleri sağlar. */
public class MainActivity extends Activity {
    private static final int REQUEST_AUDIO = 1, REQUEST_SONGS = 2, REQUEST_IMAGE = 4, REQUEST_BACKUP = 5, REQUEST_OWNER = 6;
    private static final String ONEDRIVE = "com.microsoft.skydrive", DRIVE = "com.google.android.apps.docs";
    static final int REQUEST_INSTALL = 3;
    private static final String STORAGE = "com.android.externalstorage.documents";
    private static final String PAGE = "file:///android_asset/index.html";
    static final String PLAY = "play"; // Widget'tan gelen açılış: çalmaya başla
    static MainActivity current;
    final Handler main = new Handler(Looper.getMainLooper());
    /** Eklenen şarkıların kopyalandığı, dosya yöneticisinde görünen klasör. */
    @SuppressWarnings("deprecation")
    private final File folder = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC), "Pikap");
    private final ExecutorService copier = Executors.newSingleThreadExecutor();
    private final ExecutorService measurer = Executors.newSingleThreadExecutor(work -> {
        Thread thread = new Thread(work, "ses-olcumu");
        thread.setPriority(Thread.MIN_PRIORITY);
        return thread;
    });
    private WebView web;
    boolean pageReady;
    private ValueCallback<Uri[]> imageCallback; // Sayfanın beklediği görsel seçimi
    private String backupApp; // Yedeğin gideceği uygulamanın paketi
    private File backupFile; // Hazırlanan yedek
    private Uri backupSource; // Geri yüklenecek yedek
    private boolean visible, sendWhenVisible;
    private final Updater updater = new Updater(this);
    private final List<String> waiting = new ArrayList<>(); // Sayfa açılırken gelen çağrılar

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        current = this;
        copier.execute(this::cleanBackups);
        folder.mkdirs(); // Android 10 ve öncesinde izin gerekir; orada ilk şarkı eklenirken oluşur.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(true); // Şarkılar Music/Pikap klasöründen çalınır.
        settings.setAllowFileAccessFromFileURLs(true); // Ekolayzer şarkının sesini işleyebilsin; sayfa yalnızca paketten açılır.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setBlockNetworkLoads(true); // Sayfa internete çıkmaz; güncellemeye Updater, sözlere Archive bakar.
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
                updater.offer();
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                recreate();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            /** Grup görseli seçimi: sayfadaki dosya girişi telefonun görsel ekranını açar. */
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (imageCallback != null) imageCallback.onReceiveValue(null);
                imageCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), REQUEST_IMAGE);
                    return true;
                } catch (ActivityNotFoundException error) {
                    android.util.Log.e("Pikap", "Görsel ekranı bulunamadı", error);
                    imageCallback = null;
                    return false;
                }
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
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        web.loadUrl(PAGE);
        if (state == null) playIfAsked(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        playIfAsked(intent);
    }

    private void playIfAsked(Intent intent) {
        if (!intent.getBooleanExtra(PLAY, false)) return;
        intent.removeExtra(PLAY);
        js("PikapMobile.startPlaying()");
    }

    @Override
    protected void onStart() {
        super.onStart();
        updater.check(false);
        visible = true;
        if (sendWhenVisible) sendBackup(backupApp);
    }

    @Override
    protected void onStop() {
        super.onStop();
        visible = false;
    }

    String installedVersion() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
        } catch (PackageManager.NameNotFoundException error) {
            throw new IllegalStateException(error);
        }
    }

    Updater updater() {
        return updater;
    }

    void js(String code) {
        if (!pageReady) waiting.add(code);
        else if (web != null) web.evaluateJavascript(code, null);
    }

    /** Bildirim, kilit ekranı ve kulaklık düğmelerinden gelen komutlar. */
    static void command(String name, double value) {
        if (current != null && current.pageReady) current.js("PikapMobile.command('" + name + "'," + value + ")");
    }

    /** Android 12 ve öncesi. Sonrasında geri hareketi onCreate'te kaydedilen işlevle gelir. */
    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        goBack();
    }

    private void goBack() {
        if (!pageReady) {
            moveTaskToBack(true);
            return;
        }
        web.evaluateJavascript("PikapMobile.back()", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() {
        if (current == this) {
            current = null;
            stopService(new Intent(this, PlayerService.class));
            Widget.stopped(this);
        }
        copier.shutdown();
        measurer.shutdownNow();
        WebView old = web;
        web = null;
        ((FrameLayout) old.getParent()).removeView(old);
        old.destroy();
        super.onDestroy();
    }

    private static String audioPermission() {
        return Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO : Manifest.permission.READ_EXTERNAL_STORAGE;
    }

    private void askPermission(int request) {
        requestPermissions(Build.VERSION.SDK_INT <= 29
            ? new String[] { audioPermission(), Manifest.permission.WRITE_EXTERNAL_STORAGE }
            : new String[] { audioPermission() }, request);
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        if (request == REQUEST_BACKUP) openBackup(); // İzin verilmese de listeler geri yüklenebilir.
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
        File target = Backup.free(folder, safe, size);
        if (target.exists()) return target;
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

    private void backupState(String state, String detail) {
        main.post(() -> js("PikapMobile.backupState('" + state + "'," + JSONObject.quote(detail) + ")"));
    }

    /** Bir günden eski yedek kopyalarını siler. Yenileri kalır: OneDrive ya da Drive hâlâ yüklüyor olabilir. */
    private void cleanBackups() {
        File[] files = BackupProvider.folder(this).listFiles();
        if (files == null) return;
        for (File file : files) if (System.currentTimeMillis() - file.lastModified() > 24 * 60 * 60 * 1000L) file.delete();
    }

    private void writeBackup(String app, String data, List<File> songs) {
        File cache = BackupProvider.folder(this);
        cache.mkdirs();
        File target = new File(cache, "Pikap-yedek-" + new SimpleDateFormat("yyyy-MM-dd-HHmmss", Locale.ROOT).format(new Date()) + ".zip");
        try {
            Backup.write(target, data, songs, percent -> backupState("progress", String.valueOf(percent)));
        } catch (IOException | RuntimeException error) {
            android.util.Log.e("Pikap", "Yedek hazırlanamadı", error);
            backupState("failed", "Yedek hazırlanamadı. Telefonda yeterli boş yer olduğundan emin ol.");
            return;
        }
        main.post(() -> {
            backupFile = target;
            backupApp = app;
            if (visible) sendBackup(app);
            else sendWhenVisible = true; // Android arka plandan ekran açtırmaz.
        });
    }

    /** Yedeği verilen uygulamanın yükleme ekranına, null ise kullanıcının seçeceği uygulamaya verir. */
    private void sendBackup(String app) {
        sendWhenVisible = false;
        if (backupFile == null) return;
        Uri uri = BackupProvider.uri(this, backupFile);
        Intent send = new Intent(Intent.ACTION_SEND).setType("application/zip").putExtra(Intent.EXTRA_STREAM, uri)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        send.setClipData(ClipData.newRawUri(null, uri));
        try {
            startActivity(app != null ? send.setPackage(app) : Intent.createChooser(send, null));
            backupState("sent", "");
        } catch (ActivityNotFoundException error) {
            backupState("missing", "");
        }
    }

    /** Yedeği seçtirir: OneDrive, Google Drive, telefon ya da dosya veren başka bir uygulama. */
    private void openBackup() {
        try {
            startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), REQUEST_BACKUP);
        } catch (ActivityNotFoundException error) {
            android.util.Log.e("Pikap", "Dosya ekranı bulunamadı", error);
        }
    }

    private void readBackup() {
        String data = null;
        try (InputStream in = getContentResolver().openInputStream(backupSource)) {
            if (in != null) data = Backup.readData(in);
        } catch (IOException | RuntimeException error) {
            android.util.Log.e("Pikap", "Yedek okunamadı", error);
        }
        String code = "PikapMobile.backupChosen(" + (data == null ? "''" : JSONObject.quote(data)) + ")";
        main.post(() -> js(code));
    }

    private void restoreSongs() {
        String result = "null";
        try (InputStream in = getContentResolver().openInputStream(backupSource)) {
            Map<String, String> paths = Backup.readSongs(in, folder, count -> main.post(() -> js("PikapMobile.backupRestoring(" + count + ")")));
            result = new JSONObject(paths).toString();
            if (!paths.isEmpty()) MediaScannerConnection.scanFile(this, paths.values().toArray(new String[0]), null, null);
        } catch (IOException | RuntimeException error) {
            android.util.Log.e("Pikap", "Şarkılar geri yüklenemedi", error);
        }
        String code = "PikapMobile.backupRestored(" + result + ")";
        main.post(() -> js(code));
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
            updater.onPermissionResult();
        } else if (request == REQUEST_IMAGE) {
            if (imageCallback != null) imageCallback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            imageCallback = null;
        } else if (request == REQUEST_OWNER) {
            js("PikapMobile.ownerConfirmed('" + (result == RESULT_OK ? "yes" : "no") + "')");
        } else if (request == REQUEST_BACKUP) {
            if (result != RESULT_OK || data == null || data.getData() == null) return;
            backupSource = data.getData();
            copier.execute(this::readBackup);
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
                else askPermission(REQUEST_AUDIO);
            });
        }

        /** cloud: "onedrive" ya da "drive". paths: yedeğe girecek şarkıların yolları; yalnızca Pikap klasöründekiler alınır. */
        @JavascriptInterface
        public void backup(String cloud, String data, String paths) throws JSONException {
            JSONArray input = new JSONArray(paths);
            List<File> songs = new ArrayList<>();
            for (int i = 0; i < input.length(); i++) {
                File song = new File(input.getString(i));
                if (folder.equals(song.getParentFile()) && song.isFile() && song.canRead()) songs.add(song);
            }
            copier.execute(() -> writeBackup("drive".equals(cloud) ? DRIVE : ONEDRIVE, data, songs));
        }

        @JavascriptInterface
        public void shareBackup() {
            main.post(() -> sendBackup(null));
        }

        @JavascriptInterface
        public void chooseBackup() {
            main.post(() -> {
                if (checkSelfPermission(audioPermission()) == PackageManager.PERMISSION_GRANTED) openBackup();
                else askPermission(REQUEST_BACKUP);
            });
        }

        @JavascriptInterface
        public void restoreSongs() {
            copier.execute(MainActivity.this::restoreSongs);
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

        /** Ses eşitleme için şarkının ses düzeyini ölçer; sonuç PikapMobile.measured ile döner. */
        @JavascriptInterface
        public void measure(int id, String path) {
            measurer.execute(() -> {
                double level = Double.NaN;
                try {
                    level = Loudness.measure(path);
                } catch (IOException | RuntimeException error) {
                    android.util.Log.w("Pikap", "Ses düzeyi ölçülemedi", error);
                }
                String code = "PikapMobile.measured(" + id + "," + (Double.isNaN(level) ? "null" : String.valueOf(level)) + ")";
                main.post(() -> js(code));
            });
        }

        /** Şarkı dosyasının içindeki sözler; yoksa null döner. */
        @JavascriptInterface
        public void readLyrics(int id, String path) {
            new Thread(() -> {
                String text = null;
                try {
                    text = Lyrics.read(path);
                } catch (IOException | RuntimeException error) {
                    android.util.Log.w("Pikap", "Sözler okunamadı", error);
                }
                String code = "PikapMobile.lyricsRead(" + id + "," + (text == null ? "null" : JSONObject.quote(text)) + ")";
                main.post(() -> js(code));
            }).start();
        }

        /** Pikap şifresini unutan kişiden telefonun kendi kilidini açmasını ister. */
        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void confirmOwner(String title, String message) {
            main.post(() -> {
                Intent lock = getSystemService(KeyguardManager.class).createConfirmDeviceCredentialIntent(title, message);
                if (lock == null) js("PikapMobile.ownerConfirmed('missing')");
                else startActivityForResult(lock, REQUEST_OWNER);
            });
        }

        /** Söz arşivinde arar; bağlantı yoksa durum 0 döner. */
        @JavascriptInterface
        public void searchLyrics(int id, String query) {
            new Thread(() -> {
                String result = "0,'',0";
                try {
                    Archive answer = Archive.search(query);
                    result = answer.status + "," + JSONObject.quote(answer.body) + "," + answer.wait;
                } catch (IOException | RuntimeException error) {
                    android.util.Log.i("Pikap", "Söz arşivine bağlanılamadı: " + error);
                }
                String code = "PikapMobile.lyricsSearched(" + id + "," + result + ")";
                main.post(() -> js(code));
            }).start();
        }

        /** Sayfayı yeniden açar. location.reload() burada işlemez: shouldOverrideUrlLoading onu da durdurur. */
        @JavascriptInterface
        public void reload() {
            main.post(() -> {
                if (web == null) return;
                pageReady = false;
                web.loadUrl(PAGE);
            });
        }

        /** Bildirim ve widget yazılarının dili: "tr" ya da "en". */
        @JavascriptInterface
        public void language(String code) {
            Words.store(MainActivity.this).edit().putString("language", code).apply();
            main.post(() -> {
                PlayerService.languageChanged();
                Widget.redraw(MainActivity.this);
            });
        }

        @JavascriptInterface
        public boolean canAddWidget() {
            AppWidgetManager manager = getSystemService(AppWidgetManager.class);
            return manager != null && manager.isRequestPinAppWidgetSupported();
        }

        /** Telefonun "ana ekrana ekle" penceresini açar. */
        @JavascriptInterface
        public void addWidget() {
            main.post(() -> getSystemService(AppWidgetManager.class).requestPinAppWidget(new ComponentName(MainActivity.this, Widget.class), null, null));
        }

        @JavascriptInterface
        public String version() {
            return installedVersion();
        }

        @JavascriptInterface
        public void checkForUpdate() {
            main.post(() -> updater.check(true));
        }

        @JavascriptInterface
        public void startUpdate() {
            main.post(updater::start);
        }

        @JavascriptInterface
        public void openUpdate() {
            main.post(updater::openBrowser);
        }

        /** Play Store sürümünde false: güncelleme düğmesi gösterilmez. */
        @JavascriptInterface
        public boolean selfUpdates() {
            return Updater.ENABLED;
        }

        @JavascriptInterface
        public void openSettings() {
            main.post(() -> startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))));
        }

        /** Bildirimin kapağı: "data:image/jpeg;base64,…" ya da boş. */
        @JavascriptInterface
        public void cover(String picture) {
            byte[] data = Base64.decode(picture.substring(picture.indexOf(',') + 1), Base64.DEFAULT);
            Bitmap bitmap = data.length == 0 ? null : BitmapFactory.decodeByteArray(data, 0, data.length);
            Widget.cover(MainActivity.this, data);
            main.post(() -> {
                if (current == MainActivity.this) PlayerService.setCover(bitmap);
            });
        }

        @JavascriptInterface
        public void state(String title, String artist, boolean playing, boolean canNavigate, double position, double duration) {
            main.post(() -> {
                if (current == MainActivity.this) PlayerService.update(MainActivity.this, title, artist, playing, canNavigate, (long) (position * 1000), (long) (duration * 1000));
            });
        }
    }
}
