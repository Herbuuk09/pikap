package com.pikap.player;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.util.function.IntConsumer;

/** Yeni sürümü indirip Android'in kurulum ekranına verir. Android yalnızca aynı imzalı APK'yı kabul eder. */
public class Installer extends BroadcastReceiver {
    /** Arka plan iş parçacığında çağrılır; progress yüzde olarak bildirilir. */
    static void install(Context context, String version, IntConsumer progress) throws IOException {
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        HttpURLConnection connection = Updates.openApk(version);
        int id = -1;
        try {
            long length = connection.getContentLengthLong();
            id = installer.createSession(params);
            try (PackageInstaller.Session session = installer.openSession(id)) {
                try (InputStream in = connection.getInputStream(); OutputStream out = session.openWrite("Pikap.apk", 0, length)) {
                    Updates.copy(in, out, length, progress);
                    session.fsync(out);
                }
                int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                session.commit(PendingIntent.getBroadcast(context, id, new Intent(context, Installer.class), flags).getIntentSender());
            }
        } catch (IOException | RuntimeException error) {
            if (id != -1) try { installer.abandonSession(id); } catch (RuntimeException ignored) { }
            throw error;
        } finally {
            connection.disconnect();
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        MainActivity activity = MainActivity.current;
        if (activity == null || status == PackageInstaller.STATUS_SUCCESS) return;
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) activity.startActivity(confirm);
            return;
        }
        android.util.Log.w("Pikap", "Kurulum tamamlanmadı: " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        activity.updater().state("failed", status == PackageInstaller.STATUS_FAILURE_ABORTED ? "Kurulum iptal edildi." : "Android güncellemeyi kuramadı.");
    }
}
