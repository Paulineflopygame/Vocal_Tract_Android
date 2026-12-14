const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const assets = path.join(__dirname, '../app/src/main/assets');
const context = vm.createContext({ setTimeout });
for (const file of ['dsp.js', 'nasal-model.js']) {
  vm.runInContext(readFileSync(path.join(assets, file), 'utf8'), context, { filename: file });
}
const dsp = vm.runInContext('DSP', context);

test('detecta 220 Hz tras convertir audio de 48 a 16 kHz', async () => {
  const rate = 48000;
  const samples = Float32Array.from({ length: rate }, (_, i) => {
    const phase = 2 * Math.PI * 220 * i / rate;
    return 0.6 * Math.sin(phase) + 0.2 * Math.sin(2 * phase);
  });
  const mono = dsp.resample(samples, rate);
  assert.equal(mono.length, dsp.FS);
  const analysis = await dsp.analyze(mono);
  const f = Math.floor(analysis.nF / 2);
  assert.equal(analysis.voiced[f], 1);
  assert.ok(Math.abs(analysis.f0[f] - 220) < 3, String(analysis.f0[f]));
});

test('el silencio no se clasifica como voz ni como nasal', async () => {
  const analysis = await dsp.analyze(new Float32Array(dsp.FS));
  assert.ok(analysis.voiced.every(value => value === 0));
  assert.ok(analysis.nasal.every(value => value < 0.5));
});

test('la demo activa formantes, el detector nasal y las 16 secciones del tubo', async () => {
  const samples = dsp.synthDemo();
  const a = await dsp.analyze(samples);
  assert.ok(samples.length > dsp.FS && samples.length <= 20 * dsp.FS);
  assert.ok(a.nasal.some(value => value > 0.5));
  assert.equal(a.area.length, a.nF * 16);
  assert.ok(a.area.every(value => value > 0 && Number.isFinite(value)));
  assert.ok(a.voiced.some((v, i) => v && a.formants[i * 4] > 150 && a.formants[i * 4 + 1] > 500));
});

function translations(languages) {
  let pref = 'system';
  const native = {
    getSystemLanguages: () => languages.value,
    getPreference: () => pref,
    setPreference: value => { pref = value; }
  };
  const page = vm.createContext({window: { LabLanguages: native }, navigator: {languages: ['es-MX']}});
  vm.runInContext(readFileSync(path.join(assets, 'i18n.js'), 'utf8'), page);
  return vm.runInContext('LabI18n', page);
}

test('device language follows Android priority, including region tags and changes on resume', () => {
  const locales = {value: 'fr-CA,es-MX,en-US'};
  const ui = translations(locales);
  assert.equal(ui.text('record'), 'Grabar');
  assert.equal(ui.number(0.5, 1), '0,5');
  locales.value = 'en-GB,es-ES';
  ui.refresh();
  assert.equal(ui.text('record'), 'Record');
  assert.equal(ui.number(0.5, 1), '0.5');
  locales.value = 'de-DE';
  ui.refresh();
  assert.equal(ui.language, 'en');
  locales.value = '';
  ui.refresh();
  assert.equal(ui.language, 'es');
});

test('explicit language can be reset and save messages show the real destination', () => {
  const locales = {value: 'es-ES'};
  const ui = translations(locales);
  ui.choose('en');
  ui.refresh();
  assert.equal(ui.text('savedPublic', {folder: 'Music/TractoLab'}), 'Saved to Music/TractoLab.');
  ui.choose('system');
  assert.equal(ui.text('savedPublic', {folder: 'Recordings/TractoLab'}), 'Guardada en Recordings/TractoLab.');
  assert.equal(ui.text('appSettings'), 'Ajustes de la app');
  assert.match(ui.text('micMuted'), /silenciado/);
});
