package com.pikap.player;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.widget.RemoteViews;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;

/** Ana ekran widget'ı: çalan ya da son dinlenen parça ve düğmeler. */
public class Widget extends AppWidgetProvider {
    private static final int COVER_SIZE = 256;
    private static boolean playing;

    private static File coverFile(Context context) {
        return new File(context.getFilesDir(), "widget.jpg");
    }

    /** Çalan parça değişince çağrılır; uygulama kapansa da son parça görünsün diye saklanır. */
    static void track(Context context, String title, String artist, boolean nowPlaying) {
        playing = nowPlaying;
        Words.store(context).edit().putString("title", title).putString("artist", artist).apply();
        redraw(context);
    }

    static void cover(Context context, byte[] picture) {
        try {
            if (picture.length == 0) Files.deleteIfExists(coverFile(context).toPath());
            else Files.write(coverFile(context).toPath(), picture);
        } catch (IOException error) {
            android.util.Log.w("Pikap", "Widget kapağı yazılamadı", error);
        }
        redraw(context);
    }

    static void stopped(Context context) {
        playing = false;
        redraw(context);
    }

    static void redraw(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return; // Widget desteklemeyen cihaz
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, Widget.class));
        if (ids.length > 0) manager.updateAppWidget(ids, views(context));
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        manager.updateAppWidget(ids, views(context));
    }

    private static RemoteViews views(Context context) {
        SharedPreferences store = Words.store(context);
        String title = store.getString("title", "");
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget);
        views.setTextViewText(R.id.title, title.isEmpty() ? "Pikap" : title);
        views.setTextViewText(R.id.artist, title.isEmpty() ? Words.of(context, "Çalmak için dokun", "Tap to play") : store.getString("artist", ""));
        Bitmap cover = null;
        BitmapFactory.Options half = new BitmapFactory.Options();
        half.inSampleSize = 2; // Kapak 512 piksel; widget'a 256 yeter.
        if (coverFile(context).exists()) cover = BitmapFactory.decodeFile(coverFile(context).getPath(), half);
        if (cover == null || cover.getWidth() > COVER_SIZE) views.setImageViewResource(R.id.cover, R.drawable.record);
        else views.setImageViewBitmap(R.id.cover, cover);
        views.setImageViewResource(R.id.toggle, playing ? R.drawable.pause : R.drawable.play);
        views.setContentDescription(R.id.previous, Words.of(context, "Önceki", "Previous"));
        views.setContentDescription(R.id.toggle, playing ? Words.of(context, "Duraklat", "Pause") : Words.of(context, "Çal", "Play"));
        views.setContentDescription(R.id.next, Words.of(context, "Sonraki", "Next"));
        views.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        views.setOnClickPendingIntent(R.id.previous, button(context, "previous"));
        views.setOnClickPendingIntent(R.id.toggle, button(context, "toggle"));
        views.setOnClickPendingIntent(R.id.next, button(context, "next"));
        return views;
    }

    private static PendingIntent button(Context context, String action) {
        Intent intent = new Intent(context, WidgetActivity.class).setAction(action).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE);
    }
}
