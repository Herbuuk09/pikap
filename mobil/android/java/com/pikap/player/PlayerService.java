package com.pikap.player;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.drawable.Icon;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

/** Ekran kapalıyken müziği sürdürür; bildirim, kilit ekranı ve kulaklık kontrollerini sağlar. */
public class PlayerService extends Service {
    private static final String CHANNEL = "player";
    private static final long IDLE_STOP_MS = 10 * 60 * 1000;
    private static final long WAKE_RELEASE_MS = 15 * 1000; // Parça geçişinde işlemci uyumasın.

    private static PlayerService instance;
    private static String title = "", artist = "";
    private static boolean playing, canNavigate;
    private static long position, duration, updatedAt;
    private static Bitmap cover;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable idleStop = this::stopSelf;
    private final Runnable wakeRelease = this::releaseWake;
    private MediaSession session;
    private PowerManager.WakeLock wake;

    private final BroadcastReceiver noisy = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (playing) MainActivity.command("stop", 0); // Kulaklık çıkarıldı: kısılmadan hemen susar.
        }
    };

    static void update(Context context, String newTitle, String newArtist, boolean nowPlaying, boolean navigate, long newPosition, long newDuration) {
        title = newTitle;
        artist = newArtist;
        playing = nowPlaying;
        canNavigate = navigate;
        position = newPosition;
        duration = newDuration;
        updatedAt = SystemClock.elapsedRealtime();
        Widget.track(context, title, artist, playing);
        if (instance != null) instance.refresh();
        else if (nowPlaying) {
            try {
                context.startForegroundService(new Intent(context, PlayerService.class));
            } catch (IllegalStateException error) {
                android.util.Log.w("Pikap", "Arka plan servisi başlatılamadı", error);
            }
        }
    }

    /** Dil değişince düğme adlarını yeniler. */
    static void languageChanged() {
        if (instance != null) instance.refresh();
    }

    /** Bildirimde görünen kapak; sayfa çizer. */
    static void setCover(Bitmap picture) {
        cover = picture;
        if (instance != null) instance.refresh();
    }

    @Override
    public void onCreate() {
        instance = this;
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel(CHANNEL, Words.of(this, "Oynatıcı", "Player"), NotificationManager.IMPORTANCE_LOW));
        wake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Pikap:player");
        wake.setReferenceCounted(false);
        session = new MediaSession(this, "Pikap");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { if (!playing) MainActivity.command("toggle", 0); }
            @Override public void onPause() { if (playing) MainActivity.command("toggle", 0); }
            @Override public void onStop() { onPause(); }
            @Override public void onSkipToNext() { MainActivity.command("next", 0); }
            @Override public void onSkipToPrevious() { MainActivity.command("previous", 0); }
            @Override public void onSeekTo(long target) { MainActivity.command("seek", target / 1000.0); }
        });
        session.setActive(true);
        registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        refresh();
        if (action != null) MainActivity.command(action, 0);
        return START_NOT_STICKY;
    }

    private void refresh() {
        long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SEEK_TO;
        if (canNavigate) actions |= PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(actions)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, position, playing ? 1f : 0f, updatedAt)
            .build());
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist)
            .putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, cover)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, duration > 0 ? duration : -1)
            .build());

        handler.removeCallbacks(idleStop);
        handler.removeCallbacks(wakeRelease);
        if (playing) wake.acquire(6 * 60 * 60 * 1000L);
        else {
            handler.postDelayed(idleStop, IDLE_STOP_MS);
            handler.postDelayed(wakeRelease, WAKE_RELEASE_MS);
        }

        if (Build.VERSION.SDK_INT >= 29) startForeground(1, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
        else startForeground(1, notification());
    }

    private Notification notification() {
        Notification.MediaStyle style = new Notification.MediaStyle().setMediaSession(session.getSessionToken());
        Notification.Builder builder = new Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.note)
            .setLargeIcon(cover)
            .setColor(getColor(R.color.notification))
            .setColorized(true)
            .setContentTitle(title)
            .setContentText(artist)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setOngoing(playing)
            .setShowWhen(false)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE));
        if (canNavigate) builder.addAction(action("previous", Words.of(this, "Önceki", "Previous"), R.drawable.previous));
        builder.addAction(action("toggle", playing ? Words.of(this, "Duraklat", "Pause") : Words.of(this, "Çal", "Play"), playing ? R.drawable.pause : R.drawable.play));
        if (canNavigate) builder.addAction(action("next", Words.of(this, "Sonraki", "Next"), R.drawable.next));
        style.setShowActionsInCompactView(canNavigate ? new int[] { 0, 1, 2 } : new int[] { 0 });
        return builder.setStyle(style).build();
    }

    private Notification.Action action(String name, String label, int icon) {
        PendingIntent intent = PendingIntent.getService(this, 0, new Intent(this, PlayerService.class).setAction(name), PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Action.Builder(Icon.createWithResource(this, icon), label, intent).build();
    }

    private void releaseWake() {
        if (wake.isHeld()) wake.release();
    }

    @Override
    public void onDestroy() {
        instance = null;
        handler.removeCallbacksAndMessages(null);
        unregisterReceiver(noisy);
        releaseWake();
        session.release();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
