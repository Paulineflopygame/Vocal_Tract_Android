package io.github.paulineflopygame.tractolab;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.PermissionRequest;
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
import java.util.Arrays;
import java.util.Collections;

public final class LabActivity extends Activity {
    private static final String DOMAIN = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START_URL = "https://" + DOMAIN + "/assets/index.html";
    private static final int PICK_AUDIO = 1;
    private static final int MICROPHONE = 2;

    private WebView lab;
    private LabLanguages languages;
    private PermissionRequest microphone;
    private boolean permissionDialogOpen;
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

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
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
                return true; // All lab controls operate within the packaged page.
            }
        });
        // Only the packaged page is loaded. Navigation and external subresources are blocked.
        lab.addJavascriptInterface(languages, "LabLanguages");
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
        if (lab != null) {
            lab.evaluateJavascript("window.dispatchEvent(new Event('lab-language'))", null);
        }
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

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            Uri origin = request.getOrigin();
            if (!"https".equals(origin.getScheme()) || !DOMAIN.equals(origin.getHost())
                    || (origin.getPort() != -1 && origin.getPort() != 443)
                    || !Arrays.asList(request.getResources()).contains(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) {
                request.deny();
                return;
            }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                request.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            } else if (permissionDialogOpen) {
                request.deny();
            } else {
                microphone = request;
                permissionDialogOpen = true;
                requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, MICROPHONE);
            }
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (microphone == request) microphone = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != MICROPHONE) return;
        permissionDialogOpen = false;
        PermissionRequest pending = microphone;
        microphone = null;
        if (pending == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED && !isFinishing()) {
            pending.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            pending.deny();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_AUDIO) return;
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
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
    protected void onStop() {
        if (!permissionDialogOpen) {
            lab.evaluateJavascript("window.dispatchEvent(new Event('lab-background'))", null);
        }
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
        if (microphone != null) microphone.deny();
        microphone = null;
        ((FrameLayout) lab.getParent()).removeView(lab);
        lab.destroy();
        super.onDestroy();
    }
}
