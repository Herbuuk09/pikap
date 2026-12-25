package com.pikap.player;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.Locale;

/** Sayfanın dışında görünen yazılar: bildirim ve widget. Dili Hesap'taki seçim belirler. */
final class Words {
    private Words() {}

    static SharedPreferences store(Context context) {
        return context.getSharedPreferences("pikap", Context.MODE_PRIVATE);
    }

    static String of(Context context, String turkish, String english) {
        String language = store(context).getString("language", Locale.getDefault().getLanguage());
        return "tr".equals(language) ? turkish : english;
    }
}
