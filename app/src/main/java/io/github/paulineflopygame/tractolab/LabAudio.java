package io.github.paulineflopygame.tractolab;

import android.Manifest;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.webkit.JavascriptInterface;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;

public final class LabAudio {
    static final int MICROPHONE = 2;
    static final int EXPORT = 3;
    private final LabActivity activity;
    private final RecordingStore store;
    private MicrophoneCapture capture;
    private boolean resumed;
    private boolean requesting;
    private boolean awaitingStart;
    String exporting;

    LabAudio(LabActivity activity, RecordingStore store) {
        this.activity = activity;
        this.store = store;
    }

    @JavascriptInterface
    public void start() {
        activity.runOnUiThread(() -> {
            if (!resumed || capture != null || requesting) {
                event("finished", null, "captureCancelled");
                return;
            }
            awaitingStart = true;
            ArrayList<String> permissions = new ArrayList<>();
            if (!canRecord()) permissions.add(Manifest.permission.RECORD_AUDIO);
            // Android 8–9 only. Declining public storage must never block the mic.
            if (Build.VERSION.SDK_INT < 29 && !store.canWriteLegacy()
                    && !activity.getPreferences(0).getBoolean("askedForFolder", false)) {
                permissions.add(Manifest.permission.READ_EXTERNAL_STORAGE);
                permissions.add(Manifest.permission.WRITE_EXTERNAL_STORAGE);
                activity.getPreferences(0).edit().putBoolean("askedForFolder", true).apply();
            }
            if (permissions.isEmpty()) {
                startIfReady();
            } else {
                requesting = true;
                activity.requestPermissions(permissions.toArray(new String[0]), MICROPHONE);
            }
        });
    }

    private boolean canRecord() {
        return activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
    }

    void permissionResult() {
        if (!requesting) return;
        requesting = false;
        startIfReady();
    }

    // Some permission controllers return the result before the activity regains focus.
    void startIfReady() {
        if (!resumed || requesting || !awaitingStart || !activity.hasWindowFocus()) return;
        awaitingStart = false;
        if (!canRecord()) {
            event("finished", null, "micDenied");
            return;
        }
        capture = new MicrophoneCapture(store, activity.getSystemService(AudioManager.class), new MicrophoneCapture.Listener() {
            @Override public void started() {
                activity.runOnUiThread(() -> event("started", null, null));
            }

            @Override public void finished(RecordingStore.Take take, String message) {
                activity.runOnUiThread(() -> {
                    capture = null;
                    event("finished", take, message);
                });
            }
        });
        new Thread(capture, "TractoLab microphone").start();
    }

    void resume() {
        resumed = true;
        startIfReady();
    }

    void pause() {
        resumed = false;
        if (capture != null) capture.stop();
        if (awaitingStart && !requesting) {
            awaitingStart = false;
            event("finished", null, "captureCancelled");
        }
    }

    @JavascriptInterface
    public void stop() {
        activity.runOnUiThread(() -> {
            awaitingStart = false;
            if (capture != null) capture.stop();
        });
    }

    private void event(String state, RecordingStore.Take take, String message) {
        try {
            JSONArray detail = new JSONArray().put(state).put(take == null ? JSONObject.NULL : take.json())
                    .put(message == null ? JSONObject.NULL : message);
            activity.audioEvent(detail);
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    @JavascriptInterface
    public String recordingFolder() {
        return store.preferredFolder();
    }

    @JavascriptInterface
    public void openAppSettings() {
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.fromParts("package", activity.getPackageName(), null)));
            } catch (RuntimeException e) {
                activity.showMessage(R.string.no_link_handler);
            }
        });
    }

    @JavascriptInterface
    public String list() {
        try {
            return store.list().toString();
        } catch (IOException | JSONException | RuntimeException e) {
            Log.w("TractoLab", "Cannot list recordings", e);
            return "null";
        }
    }

    @JavascriptInterface
    public void share(String id) {
        try {
            RecordingStore.Take take = store.find(id);
            Intent send = new Intent(Intent.ACTION_SEND).setType(RecordingStore.MIME)
                    .putExtra(Intent.EXTRA_STREAM, take.uri)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            send.setClipData(ClipData.newRawUri(take.name, take.uri));
            activity.runOnUiThread(() -> {
                try {
                    activity.startActivity(Intent.createChooser(send, null));
                } catch (RuntimeException e) {
                    activity.showMessage(R.string.share_failed);
                }
            });
        } catch (IOException | RuntimeException e) {
            activity.showMessage(R.string.recording_missing);
        }
    }

    @JavascriptInterface
    public void saveCopy(String id) {
        try {
            RecordingStore.Take take = store.find(id);
            activity.runOnUiThread(() -> {
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType(RecordingStore.MIME).putExtra(Intent.EXTRA_TITLE, take.name);
                try {
                    exporting = id;
                    activity.startActivityForResult(save, EXPORT);
                } catch (RuntimeException e) {
                    exporting = null;
                    activity.showMessage(R.string.copy_failed);
                }
            });
        } catch (IOException | RuntimeException e) {
            activity.showMessage(R.string.recording_missing);
        }
    }

    void exportResult(Uri destination) {
        String id = exporting;
        exporting = null;
        if (id == null || destination == null || !"content".equals(destination.getScheme())) return;
        new Thread(() -> {
            try (InputStream in = store.open(store.find(id));
                 OutputStream out = activity.getContentResolver().openOutputStream(destination, "wt")) {
                if (out == null) throw new IOException("No output stream");
                byte[] buffer = new byte[8192];
                for (int n; (n = in.read(buffer)) != -1;) out.write(buffer, 0, n);
            } catch (IOException | RuntimeException e) {
                activity.showMessage(R.string.copy_failed);
                return;
            }
            activity.showMessage(R.string.copy_saved);
        }, "TractoLab export").start();
    }
}
