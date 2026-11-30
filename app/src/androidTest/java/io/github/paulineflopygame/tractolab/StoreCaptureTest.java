package io.github.paulineflopygame.tractolab;

import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

import android.app.Instrumentation;
import android.app.UiAutomation;
import android.content.Context;
import android.graphics.Bitmap;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.time.Instant;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class StoreCaptureTest {
    private final Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
    private ActivityScenario<LabActivity> scenario;
    private File output;
    private int width, height;

    private String js(String expression) throws Exception {
        ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
        scenario.onActivity(activity -> ((WebView) activity.findViewById(R.id.lab))
                .evaluateJavascript(expression, result::add));
        String value = result.poll(20, TimeUnit.SECONDS);
        assertNotNull(expression, value);
        return value;
    }

    private void waitFor(String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 70000;
        do {
            if ("true".equals(js(expression))) return;
            SystemClock.sleep(200);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail(expression);
    }

    private void click(String selector) throws Exception {
        js("document.querySelector(" + org.json.JSONObject.quote(selector) + ").click()");
    }

    private void setTheme(boolean dark) throws Exception {
        String current = "((document.documentElement.dataset.theme || " +
                "(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light')) === 'dark')";
        if (Boolean.parseBoolean(js(current)) != dark) click("#btnTheme");
    }

    private void labels(boolean enabled) throws Exception {
        if (Boolean.parseBoolean(js("document.querySelector('#btnLabels').getAttribute('aria-pressed')==='true'")) != enabled) {
            click("#btnLabels");
        }
    }

    private void frame(int centiseconds) throws Exception {
        js("(() => { const now=Math.round(100*Number(document.querySelector('#lanes').getAttribute('aria-valuenow'))); " +
                "const target=" + centiseconds + "; const b=document.querySelector(target>=now?'#nextFrame':'#prevFrame'); " +
                "for(let i=0;i<Math.abs(target-now);i++) b.click(); })()");
        waitFor("Math.abs(Number(document.querySelector('#lanes').getAttribute('aria-valuenow'))-" + centiseconds + "/100)<0.006");
    }

    private void scrollTo(String selector) throws Exception {
        js("window.scrollBy(0, document.querySelector(" + org.json.JSONObject.quote(selector)
                + ").getBoundingClientRect().top - document.querySelector('.transport').offsetHeight - 8)");
    }

    private void capture(String name) throws Exception {
        SystemClock.sleep(1200);
        Bitmap screen = instrumentation.getUiAutomation().takeScreenshot();
        assertNotNull(screen);
        try (FileOutputStream out = new FileOutputStream(new File(output, name + ".png"))) {
            assertEquals("Screen width", width, screen.getWidth());
            assertEquals("Screen height", height, screen.getHeight());
            assertTrue(screen.compress(Bitmap.CompressFormat.PNG, 100, out));
        } finally {
            screen.recycle();
        }
    }

    private void seedExamples(Context context) throws Exception {
        RecordingStore store = new RecordingStore(context);
        if (store.list().length() >= 2) return;
        // The input comes from DSP.synthDemo() in this checkout, packaged only in the test APK.
        byte[] raw = new byte[4 * 16000 * 2];
        try (DataInputStream in = new DataInputStream(instrumentation.getContext().getAssets().open("store-demo.pcm"))) {
            in.readFully(raw);
        }
        short[] samples = new short[2 * 16000];
        ByteBuffer pcm = ByteBuffer.wrap(raw).order(ByteOrder.LITTLE_ENDIAN);
        pcm.asShortBuffer().get(samples);
        store.save(samples, samples.length, 16000, Instant.parse("2026-11-26T10:10:00Z").toEpochMilli());
        pcm.position(samples.length * 2);
        pcm.asShortBuffer().get(samples);
        store.save(samples, samples.length, 16000, Instant.parse("2026-11-26T10:12:00Z").toEpochMilli());
    }

    private void tapPlay() throws Exception {
        JSONArray xy = new JSONArray(js("(() => {const r=document.querySelector('#btnPlay').getBoundingClientRect(); " +
                "return [(r.x+r.width/2)*devicePixelRatio,(r.y+r.height/2)*devicePixelRatio];})()"));
        int[] origin = new int[2];
        scenario.onActivity(a -> a.findViewById(R.id.lab).getLocationOnScreen(origin));
        float x = origin[0] + (float)xy.getDouble(0), y = origin[1] + (float)xy.getDouble(1);
        long start = SystemClock.uptimeMillis();
        for (int action : new int[]{MotionEvent.ACTION_DOWN, MotionEvent.ACTION_UP}) {
            MotionEvent e = MotionEvent.obtain(start, SystemClock.uptimeMillis(), action, x, y, 0);
            instrumentation.sendPointerSync(e);
            e.recycle();
            SystemClock.sleep(75);
        }
    }

    private void recordPreview(String language) throws Exception {
        setTheme(true);
        js("window.scrollTo(0,0)");
        labels(false);
        click("[data-cam=head]");
        click("[data-mode=xray]");
        click("[data-rate='0.5']");
        click("#btnLoop");
        frame(45);
        SystemClock.sleep(1200);
        UiAutomation ui = instrumentation.getUiAutomation();
        String dest = "/sdcard/Download/TractoLab-" + language + ".mp4";
        try (ParcelFileDescriptor.AutoCloseInputStream recording = new ParcelFileDescriptor.AutoCloseInputStream(
                ui.executeShellCommand("screenrecord --size 1920x1080 --bit-rate 7000000 --time-limit 20 " + dest))) {
            SystemClock.sleep(850);
            tapPlay();
            waitFor("Number(document.querySelector('#lanes').getAttribute('aria-valuenow'))>0.55");
            SystemClock.sleep(3800);
            click("[data-cam=profile]");
            labels(true);
            SystemClock.sleep(4300);
            scrollTo(".timeline");
            SystemClock.sleep(4500);
            click("#zoomIn");
            SystemClock.sleep(3000);
            byte[] chunk = new byte[1024];
            while (recording.read(chunk) != -1) { /* Wait for the MP4 trailer. */ }
        }
    }

    @Test public void captureStoreMedia() throws Exception {
        Bundle args = InstrumentationRegistry.getArguments();
        String device = args.getString("storeDevice"), language = args.getString("storeLocale");
        assumeTrue(device != null && language != null);
        width = Integer.parseInt(args.getString("storeWidth"));
        height = Integer.parseInt(args.getString("storeHeight"));
        Context context = instrumentation.getTargetContext();
        output = new File(context.getFilesDir(), "store-media/" + device + "/" + language);
        assertTrue(output.isDirectory() || output.mkdirs());
        seedExamples(context);
        try (ActivityScenario<LabActivity> lab = ActivityScenario.launch(LabActivity.class)) {
            scenario = lab;
            waitFor("Number(document.querySelector('#lanes')?.getAttribute('aria-valuemax')) > 4 && document.querySelector('#glFallback').hidden");
            js("(() => { const s=document.querySelector('#language'); s.value='" + language + "'; s.dispatchEvent(new Event('change')); })()");
            waitFor("document.documentElement.lang==='" + language + "'");
            setTheme(true);
            labels(false);
            frame(45);
            js("window.scrollTo(0,0)");
            capture("01-model");
            click("[data-cam=profile]");
            labels(true);
            frame(94);
            scrollTo(".model");
            capture("02-profile");
            frame(375);
            scrollTo(".timeline");
            capture("03-timeline");
            setTheme(false);
            frame(141);
            scrollTo(".scopes .card:nth-child(2)");
            capture("04-spectrum");
            js("window.scrollTo(0,0)");
            setTheme(true);
            click("#btnTakes");
            waitFor("document.querySelectorAll('#takeList li').length >= 2");
            capture("05-recordings");
            click("#closeTakes");
            if (device.equals("tablet10")) recordPreview(language);
        }
    }
}
