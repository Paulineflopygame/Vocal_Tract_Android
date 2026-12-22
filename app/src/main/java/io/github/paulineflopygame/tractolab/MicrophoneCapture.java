package io.github.paulineflopygame.tractolab;

import android.annotation.SuppressLint;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioRecord;
import android.media.AudioRecordingConfiguration;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;

import java.io.IOException;

/** One foreground take. A recorder is only usable once it delivers PCM frames. */
final class MicrophoneCapture implements Runnable {
    interface Listener {
        void started();
        void finished(RecordingStore.Take take, String message);
    }

    private static final int CHANNEL = AudioFormat.CHANNEL_IN_MONO;
    private static final int FORMAT = AudioFormat.ENCODING_PCM_16BIT;
    private static final int LIMIT_SECONDS = 20;
    private static final int READ_TIMEOUT_MS = 1500;
    private static final int MIC = MediaRecorder.AudioSource.MIC;
    private static final int SPEECH = MediaRecorder.AudioSource.VOICE_RECOGNITION;
    private static final int DEFAULT = MediaRecorder.AudioSource.DEFAULT;
    private static final int[][] INPUTS = {
            {MIC, 48000}, {MIC, 44100}, {MIC, 16000},
            {SPEECH, 16000}, {SPEECH, 48000}, {DEFAULT, 44100}, {DEFAULT, 48000}
    };

    private final RecordingStore store;
    private final AudioManager manager;
    private final Listener listener;
    private volatile boolean stopping;
    private short[] samples;
    private int count;
    private int rate;
    private long date;

    MicrophoneCapture(RecordingStore store, AudioManager manager, Listener listener) {
        this.store = store;
        this.manager = manager;
        this.listener = listener;
    }

    void stop() {
        stopping = true;
    }

    private boolean muted(AudioRecord input) {
        if (manager != null && manager.isMicrophoneMute()) return true;
        if (input != null && Build.VERSION.SDK_INT >= 29) {
            AudioRecordingConfiguration config = input.getActiveRecordingConfiguration();
            return config != null && config.isClientSilenced();
        }
        return false;
    }

    // The UI thread checks RECORD_AUDIO. Do not retry a revoked permission or override a privacy mute.
    @SuppressLint("MissingPermission")
    private String capture() {
        if (muted(null)) return "micMuted";
        long startDeadline = SystemClock.elapsedRealtime() + 6000;
        boolean stalled = false;
        for (int[] config : INPUTS) {
            if (stopping) return "captureCancelled";
            if (SystemClock.elapsedRealtime() >= startDeadline) break;
            int source = config[0], hz = config[1];
            AudioRecord input = null;
            try {
                int minimum = AudioRecord.getMinBufferSize(hz, CHANNEL, FORMAT);
                if (minimum <= 0) continue;
                input = new AudioRecord(source, hz, CHANNEL, FORMAT, Math.max(minimum, hz / 5 * 2));
                if (input.getState() != AudioRecord.STATE_INITIALIZED || stopping) continue;
                input.startRecording();
                if (input.getRecordingState() != AudioRecord.RECORDSTATE_RECORDING) continue;
                rate = input.getSampleRate();
                samples = new short[rate * LIMIT_SECONDS];
                date = System.currentTimeMillis();
                long lastFrame = SystemClock.elapsedRealtime();
                long deadline = lastFrame + LIMIT_SECONDS * 1000L;
                while (!stopping && count < samples.length && SystemClock.elapsedRealtime() < deadline) {
                    int size = Math.min(2048, samples.length - count);
                    int n = input.read(samples, count, size, AudioRecord.READ_NON_BLOCKING);
                    if (n < 0) throw new IllegalStateException("AudioRecord.read: " + n);
                    if (n == 0) {
                        if (SystemClock.elapsedRealtime() - lastFrame >= READ_TIMEOUT_MS) {
                            if (muted(input)) return "micMuted";
                            if (count > 0) return "inputInterrupted";
                            stalled = true;
                            break;
                        }
                        SystemClock.sleep(10);
                        continue;
                    }
                    lastFrame = SystemClock.elapsedRealtime();
                    count += n;
                    if (count == n) listener.started();
                }
                // Never combine two formats or throw away a short, interrupted or silent take.
                if (count > 0) return muted(input) ? "micMuted" : null;
            } catch (SecurityException e) {
                return "micDenied";
            } catch (RuntimeException e) {
                Log.w("TractoLab", "Audio input failed, source=" + source + " rate=" + hz, e);
                if (count > 0) return "inputInterrupted";
            } finally {
                if (input != null) input.release();
            }
        }
        if (stopping) return "captureCancelled";
        return stalled ? "micEmpty" : "micUnavailable";
    }

    @Override public void run() {
        String message;
        try {
            message = capture();
        } catch (SecurityException e) {
            message = "micDenied";
        } catch (RuntimeException e) {
            Log.w("TractoLab", "Microphone input failed", e);
            message = count > 0 ? "inputInterrupted" : "micUnavailable";
        }
        RecordingStore.Take take = null;
        if (count > 0) {
            try {
                take = store.save(samples, count, rate, date);
            } catch (IOException | RuntimeException e) {
                Log.e("TractoLab", "Could not save recording", e);
                message = "saveFailed";
            }
        }
        listener.finished(take, message);
    }
}
