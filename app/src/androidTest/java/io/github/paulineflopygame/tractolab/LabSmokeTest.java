package io.github.paulineflopygame.tractolab;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import android.Manifest;
import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.concurrent.ArrayBlockingQueue;
import org.json.JSONObject;
import java.util.concurrent.TimeUnit;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class LabSmokeTest {
    private String js(ActivityScenario<LabActivity> scenario, String expression) throws Exception {
        ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
        scenario.onActivity(activity -> {
            WebView lab = activity.findViewById(R.id.lab);
            lab.evaluateJavascript(expression, result::add);
        });
        return result.poll(20, TimeUnit.SECONDS);
    }

    private void await(ActivityScenario<LabActivity> scenario, String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 90000;
        do {
            if ("true".equals(js(scenario, expression))) return;
            SystemClock.sleep(150);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("El laboratorio no alcanzó el estado esperado: " + expression);
    }

    private void chooseLanguage(ActivityScenario<LabActivity> scenario, String language) throws Exception {
        js(scenario, "(() => { const choice = document.querySelector('#language'); choice.value = '"
                + language + "'; choice.dispatchEvent(new Event('change')); })()");
        await(scenario, "LabLanguages.getPreference() === '" + language + "'");
    }

    @Test
    public void switchingLanguageKeepsTheSessionAndPersists() throws Exception {
        try (ActivityScenario<LabActivity> scenario = ActivityScenario.launch(LabActivity.class)) {
            await(scenario, "Number(document.querySelector('#lanes')?.getAttribute('aria-valuemax')) > 0");
            String previous = new org.json.JSONTokener(js(scenario, "LabLanguages.getPreference()")).nextValue().toString();
            try {
                chooseLanguage(scenario, "es");
                await(scenario, "document.documentElement.lang === 'es'");
                assertEquals("\"Guía\"", js(scenario, "document.querySelector('#btnHelp').textContent"));
                js(scenario, "document.querySelector('#btnHelp').click(); document.querySelector('#privacy summary').click()");
                await(scenario, "document.querySelector('#privacyText').innerText.includes('Consultas de privacidad')");
                assertEquals("false", js(scenario, "document.querySelector('#privacyText').innerText.includes('Privacy questions')"));
                js(scenario, "document.querySelector('#btnHelpClose').click()");
                assertEquals("\"Demo de vocales\"", js(scenario, "document.querySelector('#fileName').textContent"));
                js(scenario, "document.querySelector('#nextFrame').click()");
                await(scenario, "document.querySelector('#tNow').textContent === '0,010'");
                js(scenario, "window.sessionMarker = 42; document.querySelector('[data-cam=profile]').click()");
                chooseLanguage(scenario, "en");
                await(scenario, "document.querySelector('#tNow').textContent === '0.010'");
                js(scenario, "document.querySelector('#btnHelp').click()");
                await(scenario, "document.querySelector('#privacyText').innerText.includes('Privacy questions')");
                assertEquals("false", js(scenario, "document.querySelector('#privacyText').innerText.includes('Consultas de privacidad')"));
                js(scenario, "document.querySelector('#btnHelpClose').click()");
                assertEquals("42", js(scenario, "window.sessionMarker"));
                assertEquals("\"true\"", js(scenario, "document.querySelector('[data-cam=profile]').getAttribute('aria-pressed')"));
                assertEquals("\"Vowel demo\"", js(scenario, "document.querySelector('#fileName').textContent"));
                assertEquals("\"Tongue\"", js(scenario, "document.querySelector('#labels [data-i18n=tongue]').textContent"));
                scenario.recreate();
                await(scenario, "document.documentElement.lang === 'en' && document.querySelector('#language')?.value === 'en'");
                assertEquals("\"Close guide\"", js(scenario, "document.querySelector('#btnHelpClose').getAttribute('aria-label')"));
                js(scenario, "window.sessionMarker = 73");
                chooseLanguage(scenario, "system");
                await(scenario, "document.querySelector('#language').value === 'system'");
                await(scenario, "document.documentElement.lang === (LabLanguages.getSystemLanguages().split(',')" +
                        ".map(tag => tag.split('-')[0]).find(lang => ['es','en'].includes(lang)) || 'en')");
                assertEquals("73", js(scenario, "window.sessionMarker"));
            } finally {
                chooseLanguage(scenario, previous);
            }
        }
    }

    @Test
    public void nativeCapturePersistsAndSharesAReadableWav() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();
        instrumentation.getUiAutomation().grantRuntimePermission(context.getPackageName(), Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT < 29) {
            instrumentation.getUiAutomation().grantRuntimePermission(context.getPackageName(), Manifest.permission.WRITE_EXTERNAL_STORAGE);
        }
        RecordingStore store = new RecordingStore(context);
        RecordingStore.Take take = null;
        try (ActivityScenario<LabActivity> scenario = ActivityScenario.launch(LabActivity.class)) {
            await(scenario, "document.querySelector('#lanes')?.getAttribute('aria-valuemax') > 0");
            js(scenario, "window.captureResult = null; addEventListener('lab-capture', e => { " +
                    "if (e.detail[0] === 'finished') window.captureResult = e.detail; }); " +
                    "document.querySelector('#btnRec').click()");
            await(scenario, "document.querySelector('#btnRec').getAttribute('aria-pressed') === 'true' || !!window.captureResult");
            assertEquals("null", js(scenario, "window.captureResult"));
            SystemClock.sleep(1100);
            js(scenario, "document.querySelector('#btnRec').click()");
            await(scenario, "!!window.captureResult");
            String result = js(scenario, "window.captureResult");
            org.json.JSONArray detail = new org.json.JSONArray(result);
            assertTrue("Missing saved WAV: " + result, !detail.isNull(1));
            JSONObject item = detail.getJSONObject(1);
            take = store.find(item.getString("id"));
            String folder = Build.VERSION.SDK_INT >= 31 ? "Recordings/TractoLab/" : "Music/TractoLab/";
            assertEquals(folder, item.getString("folder"));
            assertEquals(folder, take.folder);
            assertTrue(take.id.startsWith(Build.VERSION.SDK_INT >= 29 ? "m" : "l"));
            try (InputStream stream = store.open(take)) {
                ByteArrayOutputStream copy = new ByteArrayOutputStream();
                byte[] chunk = new byte[8192];
                for (int n; (n = stream.read(chunk)) != -1;) copy.write(chunk, 0, n);
                ByteBuffer wav = ByteBuffer.wrap(copy.toByteArray()).order(ByteOrder.LITTLE_ENDIAN);
                assertEquals(0x46464952, wav.getInt(0));
                assertEquals(0x45564157, wav.getInt(8));
                assertEquals(16, wav.getShort(34));
                assertEquals(wav.capacity() - 44, wav.getInt(40));
                assertTrue(wav.getInt(40) > 0);
            }
            scenario.recreate();
            await(scenario, "document.querySelector('#lanes')?.getAttribute('aria-valuemax') > 0");
            js(scenario, "document.querySelector('#btnTakes').click()");
            String row = "Array.from(document.querySelectorAll('#takeList li')).find(li => li.querySelector('strong').textContent === " +
                    JSONObject.quote(take.name) + ")";
            await(scenario, "!!(" + row + ")");
            assertEquals(folder.substring(0, folder.length() - 1),
                    new org.json.JSONTokener(js(scenario, row + ".querySelector('small').textContent")).nextValue());
            js(scenario, row + ".querySelector('button').click()");
            await(scenario, "document.querySelector('#fileName').textContent === " + JSONObject.quote(take.name));
            js(scenario, "document.querySelector('#btnTakes').click()");
            ArrayBlockingQueue<Intent> intents = new ArrayBlockingQueue<>(1);
            Instrumentation.ActivityMonitor monitor = new Instrumentation.ActivityMonitor() {
                @Override public Instrumentation.ActivityResult onStartActivity(Intent intent) {
                    if (!Intent.ACTION_CHOOSER.equals(intent.getAction())) return null;
                    intents.offer(intent);
                    return new Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null);
                }
            };
            instrumentation.addMonitor(monitor);
            try {
                js(scenario, row + ".querySelectorAll('button')[1].click()");
                Intent chooser = intents.poll(10, TimeUnit.SECONDS);
                assertTrue("Expected an Android share sheet", chooser != null);
                Intent share = chooser.getParcelableExtra(Intent.EXTRA_INTENT);
                assertEquals(Intent.ACTION_SEND, share.getAction());
                assertEquals("audio/wav", share.getType());
                assertEquals(take.uri, (Uri) share.getParcelableExtra(Intent.EXTRA_STREAM));
                assertTrue((share.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0);
                assertEquals(take.uri, share.getClipData().getItemAt(0).getUri());
            } finally {
                instrumentation.removeMonitor(monitor);
            }
        } finally {
            if (take != null) context.getContentResolver().delete(take.uri, null, null);
        }
    }

    @Test
    public void pausingTheActivitySavesAndReleasesTheMic() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context context = instrumentation.getTargetContext();
        instrumentation.getUiAutomation().grantRuntimePermission(context.getPackageName(), Manifest.permission.RECORD_AUDIO);
        if (Build.VERSION.SDK_INT < 29) {
            instrumentation.getUiAutomation().grantRuntimePermission(context.getPackageName(), Manifest.permission.WRITE_EXTERNAL_STORAGE);
        }
        RecordingStore store = new RecordingStore(context);
        try (ActivityScenario<LabActivity> scenario = ActivityScenario.launch(LabActivity.class)) {
            await(scenario, "document.querySelector('#lanes')?.getAttribute('aria-valuemax') > 0");
            js(scenario, "addEventListener('lab-capture', e => { if (e.detail[0] === 'finished') " +
                    "window.lastTake = e.detail[1]; }); document.querySelector('#btnRec').click()");
            await(scenario, "document.querySelector('#btnRec').getAttribute('aria-pressed') === 'true'");
            SystemClock.sleep(400);
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.STARTED);
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED);
            await(scenario, "!!window.lastTake && !document.querySelector('#btnRec').disabled");
            RecordingStore.Take take = store.find(new JSONObject(js(scenario, "window.lastTake")).getString("id"));
            try (InputStream stream = store.open(take)) {
                assertEquals('R', stream.read());
                assertEquals("false", js(scenario, "document.querySelector('#btnRec').getAttribute('aria-pressed')"));
            } finally {
                context.getContentResolver().delete(take.uri, null, null);
            }
        }
    }

    @Test
    public void previousMusicTakesStayAccessibleWithoutMovingThem() throws Exception {
        org.junit.Assume.assumeTrue(Build.VERSION.SDK_INT >= 31);
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        android.content.ContentResolver resolver = context.getContentResolver();
        android.content.ContentValues meta = new android.content.ContentValues();
        meta.put(android.provider.MediaStore.Audio.Media.DISPLAY_NAME, "TractoLab_" + System.currentTimeMillis() + ".wav");
        meta.put(android.provider.MediaStore.Audio.Media.MIME_TYPE, "audio/wav");
        meta.put(android.provider.MediaStore.Audio.Media.RELATIVE_PATH, "Music/TractoLab/");
        Uri uri = resolver.insert(android.provider.MediaStore.Audio.Media.getContentUri(
                android.provider.MediaStore.VOLUME_EXTERNAL_PRIMARY), meta);
        org.junit.Assert.assertNotNull(uri);
        try {
            try (java.io.OutputStream out = resolver.openOutputStream(uri)) {
                RecordingStore.writeWav(out, new short[]{0, 7}, 2, 16000);
            }
            RecordingStore store = new RecordingStore(context);
            String id = "m" + android.content.ContentUris.parseId(uri);
            assertEquals("Music/TractoLab/", store.find(id).folder);
            assertTrue(store.list().toString().contains(id));
        } finally {
            resolver.delete(uri, null, null);
        }
    }

    @Test
    public void wavWriterPreservesOriginalSamplesAndShortSilentTakes() throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        short[] samples = {0, Short.MIN_VALUE, Short.MAX_VALUE, 0, 77};
        RecordingStore.writeWav(bytes, samples, 4, 16000);
        ByteBuffer wav = ByteBuffer.wrap(bytes.toByteArray()).order(ByteOrder.LITTLE_ENDIAN);
        assertEquals(52, wav.capacity());
        assertEquals(16000, wav.getInt(24));
        assertEquals(8, wav.getInt(40));
        for (int i = 0; i < 4; i++) assertEquals(samples[i], wav.getShort(44 + 2 * i));
        bytes.reset();
        RecordingStore.writeWav(bytes, new short[]{0}, 1, 44100);
        assertEquals(46, bytes.size());
    }

    @Test
    public void packagedDemoAndControlsWorkInWebView() throws Exception {
        try (ActivityScenario<LabActivity> scenario = ActivityScenario.launch(LabActivity.class)) {
            await(scenario, "Number(document.querySelector('#lanes')?.getAttribute('aria-valuemax')) > 0");
            assertEquals("true", js(scenario, "isSecureContext && typeof LabAudio.start === 'function'"));
            assertEquals("true", js(scenario, "document.querySelector('#glFallback').hidden"));
            js(scenario, "document.querySelector('[data-cam=profile]').click()");
            assertEquals("\"true\"", js(scenario, "document.querySelector('[data-mode=cut]').getAttribute('aria-pressed')"));
            js(scenario, "document.querySelector('#nextFrame').click()");
            await(scenario, "Number(document.querySelector('#lanes').getAttribute('aria-valuenow')) === 0.01");
            js(scenario, "document.querySelector('#btnHelp').click()");
            assertEquals("true", js(scenario, "document.querySelector('#help').open"));
            scenario.onActivity(LabActivity::onBackPressed);
            await(scenario, "!document.querySelector('#help').open");
        }
    }
}
