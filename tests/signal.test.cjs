const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const assets = path.join(__dirname, '../app/src/main/assets');
const context = vm.createContext({ setTimeout });
for (const file of ['dsp.js', 'nasal-weights.js']) {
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
