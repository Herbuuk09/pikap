package com.pikap.player;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import java.io.IOException;

import org.json.JSONObject;

/** GitHub sürümünün kendini güncellemesi. Play Store sürümünde bu dosya yerine android-play/ kullanılır. */
final class Updater {
    static final boolean ENABLED = true;
    private static String askedVersion; // Uygulama kapanana kadar aynı sürüm yeniden sorulmaz
    private final MainActivity activity;
    private boolean updating;
    private String newVersion;          // Sayfa hazır olunca sorulacak sürüm

    Updater(MainActivity activity) {
        this.activity = activity;
    }

    /** Arka planda yeni sürüme bakar; internet yoksa sessizce geçer. report: sonucu Hesap penceresine de bildirir. */
    void check(boolean report) {
        String installed = activity.installedVersion();
        new Thread(() -> {
            try {
                String version = Updates.newerThan(installed);
                activity.main.post(() -> {
                    newVersion = version;
                    if (report) {
                        askedVersion = null;
                        activity.js("PikapMobile.updateChecked(" + (version == null) + ")");
                    }
                    offer();
                });
            } catch (IOException | RuntimeException error) {
                android.util.Log.i("Pikap", "Güncelleme kontrol edilemedi: " + error);
                if (report) activity.main.post(() -> activity.js("PikapMobile.updateChecked(null)"));
            }
        }).start();
    }

    void offer() {
        if (activity.isDestroyed() || !activity.pageReady || newVersion == null || newVersion.equals(askedVersion)) return;
        askedVersion = newVersion;
        activity.js("PikapMobile.updateAvailable(" + JSONObject.quote(newVersion) + ")");
    }

    /** Yeni sürümü indirip kurulum ekranını açar; gerekiyorsa önce Android'in kurulum iznini ister. */
    void start() {
        String version = newVersion;
        if (updating || version == null) return;
        if (!activity.getPackageManager().canRequestPackageInstalls()) {
            state("permission", "");
            try {
                activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.fromParts("package", activity.getPackageName(), null)), MainActivity.REQUEST_INSTALL);
            } catch (ActivityNotFoundException error) {
                state("failed", "Kurulum izni ekranı açılamadı.");
            }
            return;
        }
        updating = true;
        new Thread(() -> {
            String result = "confirm", detail = "";
            try {
                Installer.install(activity.getApplicationContext(), version, percent -> activity.main.post(() -> state("progress", String.valueOf(percent))));
            } catch (IOException | RuntimeException error) {
                android.util.Log.e("Pikap", "Güncelleme indirilemedi", error);
                result = "failed";
                detail = "Güncelleme indirilemedi. İnternet bağlantını kontrol et.";
            }
            String finalResult = result, finalDetail = detail;
            activity.main.post(() -> {
                updating = false;
                state(finalResult, finalDetail);
            });
        }).start();
    }

    void onPermissionResult() {
        if (activity.getPackageManager().canRequestPackageInstalls()) start();
        else state("failed", "Kurulum için izin verilmedi.");
    }

    /** En son APK'yı tarayıcıda indirir; uygulama içi kurulum olmazsa kullanılır. */
    void openBrowser() {
        try {
            activity.startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(Updates.APK)));
        } catch (ActivityNotFoundException error) {
            android.util.Log.e("Pikap", "Tarayıcı bulunamadı", error);
        }
    }

    void state(String state, String detail) {
        activity.js("PikapMobile.updateState('" + state + "'," + JSONObject.quote(detail) + ")");
    }
}
