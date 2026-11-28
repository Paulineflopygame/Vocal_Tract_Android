package io.github.paulineflopygame.tractolab;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import android.os.SystemClock;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.ArrayBlockingQueue;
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
                assertEquals("\"Demo de vocales\"", js(scenario, "document.querySelector('#fileName').textContent"));
                js(scenario, "document.querySelector('#nextFrame').click()");
                await(scenario, "document.querySelector('#tNow').textContent === '0,010'");
                js(scenario, "window.sessionMarker = 42; document.querySelector('[data-cam=profile]').click()");
                chooseLanguage(scenario, "en");
                await(scenario, "document.querySelector('#tNow').textContent === '0.010'");
                assertEquals("42", js(scenario, "window.sessionMarker"));
                assertEquals("\"true\"", js(scenario, "document.querySelector('[data-cam=profile]').getAttribute('aria-pressed')"));
                assertEquals("\"Vowel demo\"", js(scenario, "document.querySelector('#fileName').textContent"));
                assertEquals("\"Tongue\"", js(scenario, "document.querySelector('#labels [data-i18n=tongue]').textContent"));
                scenario.recreate();
                await(scenario, "document.documentElement.lang === 'en' && document.querySelector('#language')?.value === 'en'");
                assertEquals("\"Close guide\"", js(scenario, "document.querySelector('#btnHelpClose').getAttribute('aria-label')"));
                chooseLanguage(scenario, "system");
                await(scenario, "document.querySelector('#language').value === 'system'");
            } finally {
                chooseLanguage(scenario, previous);
            }
        }
    }

    @Test
    public void packagedDemoAndControlsWorkInWebView() throws Exception {
        try (ActivityScenario<LabActivity> scenario = ActivityScenario.launch(LabActivity.class)) {
            await(scenario, "Number(document.querySelector('#lanes')?.getAttribute('aria-valuemax')) > 0");
            assertTrue("Se necesita un origen seguro para el micrófono",
                    Boolean.parseBoolean(js(scenario, "isSecureContext && !!navigator.mediaDevices?.getUserMedia")));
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
