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

    @Test
    public void packagedDemoAndControlsWorkInWebView() throws Exception {
        try (ActivityScenario<LabActivity> scenario = ActivityScenario.launch(LabActivity.class)) {
            await(scenario, "Number(document.querySelector('#tDur')?.textContent) > 0");
            assertTrue("Se necesita un origen seguro para el micrófono",
                    Boolean.parseBoolean(js(scenario, "isSecureContext && !!navigator.mediaDevices?.getUserMedia")));
            assertEquals("true", js(scenario, "document.querySelector('#glFallback').hidden"));
            js(scenario, "document.querySelector('[data-cam=profile]').click()");
            assertEquals("\"true\"", js(scenario, "document.querySelector('[data-mode=cut]').getAttribute('aria-pressed')"));
            js(scenario, "document.querySelector('#nextFrame').click()");
            await(scenario, "Number(document.querySelector('#tNow').textContent) === 0.01");
            js(scenario, "document.querySelector('#btnHelp').click()");
            assertEquals("true", js(scenario, "document.querySelector('#help').open"));
            scenario.onActivity(LabActivity::onBackPressed);
            await(scenario, "!document.querySelector('#help').open");
        }
    }
}
