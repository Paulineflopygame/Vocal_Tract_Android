package io.github.paulineflopygame.tractolab;

import android.annotation.SuppressLint;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.SystemClock;
import android.util.Log;

import java.io.IOException;

final class MicrophoneCapture implements Runnable {
    interface Listener {
        void started();
        void finished(RecordingStore.Take take, String message);
    }

    private static final int CHANNEL = AudioFormat.CHANNEL_IN_MONO;
    private static final int FORMAT = AudioFormat.ENCODING_PCM_16BIT;
    private static final int LIMIT_SECONDS = 20;
    private final RecordingStore store;
    private final Listener listener;
    private volatile boolean stopping;

    MicrophoneCapture(RecordingStore store, Listener listener) {
        this.store = store;
        this.listener = listener;
    }

    void stop() {
        stopping = true;
    }

    @SuppressLint("MissingPermission") // The activity checks RECORD_AUDIO before starting this worker.
    private AudioRecord open() {
        for (int rate : new int[]{44100, 48000, 16000}) {
            AudioRecord input = null;
            try {
                int minimum = AudioRecord.getMinBufferSize(rate, CHANNEL, FORMAT);
                if (minimum <= 0) continue;
                input = new AudioRecord(MediaRecorder.AudioSource.MIC, rate, CHANNEL, FORMAT,
                        Math.max(minimum, rate / 5 * 2));
                if (input.getState() == AudioRecord.STATE_INITIALIZED) {
                    input.startRecording();
                    if (input.getRecordingState() == AudioRecord.RECORDSTATE_RECORDING) return input;
                }
            } catch (IllegalArgumentException | IllegalStateException e) {
                Log.w("TractoLab", "Microphone rejected sample rate " + rate, e);
            }
            if (input != null) input.release();
        }
        throw new IllegalStateException("No supported microphone input");
    }

    @Override
    public void run() {
        AudioRecord input = null;
        short[] samples = null;
        int rate = 0;
        int count = 0;
        long date = System.currentTimeMillis();
        String message = null;
        try {
            if (!stopping) {
                input = open();
                rate = input.getSampleRate();
                samples = new short[rate * LIMIT_SECONDS];
                long deadline = SystemClock.elapsedRealtime() + LIMIT_SECONDS * 1000L;
                listener.started();
                while (!stopping && count < samples.length && SystemClock.elapsedRealtime() < deadline) {
                    int size = Math.min(2048, samples.length - count);
                    int read = input.read(samples, count, size, AudioRecord.READ_NON_BLOCKING);
                    if (read < 0) throw new IllegalStateException("AudioRecord.read: " + read);
                    if (read == 0) SystemClock.sleep(10);
                    else count += read;
                }
                if (count == 0) message = "micEmpty";
            } else {
                message = "captureCancelled";
            }
        } catch (SecurityException e) {
            message = "micDenied";
        } catch (RuntimeException e) {
            Log.w("TractoLab", "Microphone input failed", e);
            message = count > 0 ? "inputInterrupted" : "micUnavailable";
        } finally {
            if (input != null) input.release();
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
