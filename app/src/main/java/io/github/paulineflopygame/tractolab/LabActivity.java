package io.github.paulineflopygame.tractolab;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import org.json.JSONArray;
import java.util.Collections;

public final class LabActivity extends Activity {
    private static final String DOMAIN = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START_URL = "https://" + DOMAIN + "/assets/index.html";
    private static final int PICK_AUDIO = 1;

    private WebView lab;
    private LabLanguages languages;
    private LabAudio audio;
    private ValueCallback<Uri[]> fileSelection;

    @Override
    @SuppressLint("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout content = new FrameLayout(this);
        content.setBackgroundColor(Color.rgb(18, 38, 35));
        // The drawing surface and its controls must stay outside system bars and cutouts.
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            content.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        } else {
            content.setFitsSystemWindows(true);
        }

        languages = new LabLanguages(this);
        lab = new WebView(this);
        lab.setId(R.id.lab);
        lab.setBackgroundColor(Color.rgb(18, 38, 35));
        WebSettings settings = lab.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // Only the theme preference is stored.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // Input streams chosen via the document picker.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);

        RecordingStore recordings = new RecordingStore(this);
        audio = new LabAudio(this, recordings);
        if (state != null) audio.exporting = state.getString("exporting");
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
                .addPathHandler("/recordings/", id -> {
                    try {
                        return new WebResourceResponse(RecordingStore.MIME, null, recordings.open(recordings.find(id)));
                    } catch (IOException | RuntimeException e) {
                        return null;
                    }
                })
                .build();
        lab.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                WebResourceResponse response = assets.shouldInterceptRequest(request.getUrl());
                if (response != null) return response;
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String url = uri.toString();
                if (request.isForMainFrame() && request.hasGesture()
                        && (url.equals("https://play.google.com/store/apps/details?id=" + getPackageName())
                        || url.equals("https://github.com/Paulineflopygame/Vocal_Tract_Android/issues"))) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException e) {
                        showMessage(R.string.no_link_handler);
                    }
                }
                return true; // Contact links open outside the lab. Never navigate the WebView.
            }
        });
        // Only the packaged page is loaded. Navigation and external subresources are blocked.
        lab.addJavascriptInterface(languages, "LabLanguages");
        lab.addJavascriptInterface(audio, "LabAudio");
        lab.setWebChromeClient(new LabChromeClient());
        content.addView(lab);
        setContentView(content);
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        lab.loadUrl(START_URL);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        refreshLanguage();
    }

    private void refreshLanguage() {
        if (lab != null) lab.evaluateJavascript("window.dispatchEvent(new Event('lab-language'))", null);
    }

    @Override public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && audio != null) audio.startIfReady();
    }

    private final class LabChromeClient extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result,
                                         FileChooserParams params) {
            finishFileSelection(null);
            fileSelection = result;
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*");
            try {
                startActivityForResult(intent, PICK_AUDIO);
            } catch (ActivityNotFoundException e) {
                finishFileSelection(null);
                Toast.makeText(LabActivity.this, languages.localizedText(R.string.no_picker), Toast.LENGTH_LONG).show();
            }
            return true;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == LabAudio.MICROPHONE) {
            audio.permissionResult();
        }
    }

    void audioEvent(JSONArray detail) {
        if (!isDestroyed() && !isFinishing()) {
            lab.evaluateJavascript("window.dispatchEvent(new CustomEvent('lab-capture',{detail:" + detail + "}))", null);
        }
    }

    void showMessage(int resourceId) {
        runOnUiThread(() -> Toast.makeText(this, languages.localizedText(resourceId), Toast.LENGTH_LONG).show());
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("exporting", audio.exporting);
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (requestCode == LabAudio.EXPORT) audio.exportResult(uri);
        if (requestCode != PICK_AUDIO) return;
        finishFileSelection(uri != null && "content".equals(uri.getScheme()) ? new Uri[] {uri} : null);
    }

    private void finishFileSelection(Uri[] files) {
        ValueCallback<Uri[]> pending = fileSelection;
        fileSelection = null;
        if (pending != null) pending.onReceiveValue(files);
    }

    private void handleBack() {
        lab.evaluateJavascript("typeof closeLabHelp === 'function' && closeLabHelp()", closed -> {
            if (!"true".equals(closed)) finish();
        });
    }

    @Override
    public void onBackPressed() {
        handleBack();
    }

    @Override
    protected void onPause() {
        audio.pause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        audio.resume();
        // Catch locale changes made in Settings while this WebView was suspended.
        refreshLanguage();
    }

    @Override
    protected void onStop() {
        lab.evaluateJavascript("window.dispatchEvent(new Event('lab-background'))", null);
        lab.onPause();
        super.onStop();
    }

    @Override
    protected void onStart() {
        super.onStart();
        lab.onResume();
    }

    @Override
    protected void onDestroy() {
        finishFileSelection(null);
        ((FrameLayout) lab.getParent()).removeView(lab);
        lab.destroy();
        super.onDestroy();
    }
}
