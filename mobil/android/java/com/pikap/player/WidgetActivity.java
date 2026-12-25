package com.pikap.player;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/** Widget düğmeleri. Görünmez: uygulama açıksa komutu ona iletir, kapalıysa açıp çaldırır. */
public class WidgetActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String action = getIntent().getAction();
        if (MainActivity.current != null && MainActivity.current.pageReady && action != null) MainActivity.command(action, 0);
        else startActivity(new Intent(this, MainActivity.class).putExtra(MainActivity.PLAY, true).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        finish();
    }
}
