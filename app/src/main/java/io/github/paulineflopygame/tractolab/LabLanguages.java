package io.github.paulineflopygame.tractolab;

import android.app.LocaleManager;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.os.Build;
import android.os.LocaleList;
import android.webkit.JavascriptInterface;

import java.util.Locale;

/** The packaged page can read the device languages and choose one of the two app translations. */
public final class LabLanguages {
    private static final String SYSTEM = "system";
    private static final String KEY = "language";
    private final LabActivity activity;
    private final SharedPreferences preferences;

    LabLanguages(LabActivity activity) {
        this.activity = activity;
        preferences = activity.getSharedPreferences("lab", 0);
        // Carry an explicit choice across a device upgrade to Android 13.
        if (Build.VERSION.SDK_INT >= 33 && preferences.contains(KEY)) {
            LocaleManager manager = activity.getSystemService(LocaleManager.class);
            String previous = preferences.getString(KEY, SYSTEM);
            if (manager.getApplicationLocales().isEmpty() && isLanguage(previous)) {
                manager.setApplicationLocales(LocaleList.forLanguageTags(previous));
            }
            preferences.edit().remove(KEY).apply();
        }
    }

    private static boolean isLanguage(String value) {
        return "en".equals(value) || "es".equals(value);
    }

    @JavascriptInterface
    public String getPreference() {
        if (Build.VERSION.SDK_INT >= 33) {
            LocaleList locales = activity.getSystemService(LocaleManager.class).getApplicationLocales();
            return locales.isEmpty() ? SYSTEM : locales.get(0).getLanguage();
        }
        return preferences.getString(KEY, SYSTEM);
    }

    @JavascriptInterface
    public String getSystemLanguages() {
        if (Build.VERSION.SDK_INT >= 33) {
            return activity.getSystemService(LocaleManager.class).getSystemLocales().toLanguageTags();
        }
        return activity.getResources().getConfiguration().getLocales().toLanguageTags();
    }

    @JavascriptInterface
    public void setPreference(String choice) {
        if (!isLanguage(choice) && !SYSTEM.equals(choice)) return;
        activity.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 33) {
                LocaleList locales = SYSTEM.equals(choice) ? LocaleList.getEmptyLocaleList()
                        : LocaleList.forLanguageTags(choice);
                activity.getSystemService(LocaleManager.class).setApplicationLocales(locales);
            } else {
                preferences.edit().putString(KEY, choice).apply();
            }
        });
    }

    CharSequence localizedText(int resourceId) {
        String language = getPreference();
        if (!isLanguage(language)) return activity.getText(resourceId);
        Configuration config = new Configuration(activity.getResources().getConfiguration());
        config.setLocale(Locale.forLanguageTag(language));
        return activity.createConfigurationContext(config).getText(resourceId);
    }
}
