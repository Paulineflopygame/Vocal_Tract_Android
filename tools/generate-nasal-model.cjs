// SPDX-License-Identifier: MIT
// Rebuild with Node.js: node tools/generate-nasal-model.cjs
// The only audio source is the MIT-licensed tube synthesizer in dsp.js.
const fs = require('node:fs');
const path = require('node:path');
const assets = path.join(__dirname, '../app/src/main/assets');
const dsp = require(path.join(assets, 'dsp.js'));
let seed = 19401;
function random() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const vowels = ['a', 'i', 'u', 'e', 'o', 'x'];
const nasals = ['m', 'n', 'ng'];
// Per-frame spectrum relative to the utterance and to the frame, plus voicing and relative level.
const features = [...Array(14).keys(), ...Array.from({length: 18}, (_, i) => dsp.NFEAT - 18 + i)];

async function examples(pitch, color, rows) {
  const segments = [];
  function add(phone, duration, voiced = true, hiss = false) {
    segments.push([duration, phone, Number(voiced), Number(hiss),
      pitch * (0.88 + 0.24 * random()), Number(nasals.includes(phone))]);
  }
  add('x', 0.12, false);
  for (let i = 0; i < 12; i++) {
    add(vowels[(i + Math.floor(random() * 6)) % 6], 0.23 + random() * 0.23);
    add(nasals[i % 3], 0.10 + random() * 0.22);
    if (i % 4 === 1) add('i', 0.16, false, true);
  }
  add('a', 0.32);
  add('x', 0.12, false);
  const wave = dsp.synthesize(segments, Math.floor(random() * 0xffffffff));
  let previous = 0;
  for (let i = 0; i < wave.length; i++) {
    const current = wave[i];
    wave[i] = current - color * previous + (random() - 0.5) * 0.001;
    previous = current;
  }
  const analysis = await dsp.analyze(wave, null, {keepFeat: true});
  let start = 0;
  for (const [duration, phone] of segments) {
    // Use the stable center. The tube interpolates between adjacent phones near their boundaries.
    const first = Math.ceil((start + duration * 0.25) / analysis.hop);
    const last = Math.floor((start + duration * 0.75) / analysis.hop);
    for (let frame = first; frame < last; frame += 3) {
      rows.push({x: features.map(i => analysis.nfeat[frame * dsp.NFEAT + i]), label: nasals.indexOf(phone) + 1});
    }
    start += duration;
  }
}

async function main() {
  const train = [], validation = [];
  for (const pitch of [84, 102, 122, 144, 169, 198, 230, 266, 308, 345]) {
    for (const color of [-0.38, 0.36, 0.76]) await examples(pitch, color, train);
  }
  for (const pitch of [95, 155, 210, 285]) await examples(pitch, 0.16, validation);

  const inputs = features.length, hidden = 20;
  const mean = features.map((_, i) => train.reduce((sum, row) => sum + row.x[i], 0) / train.length);
  const istd = features.map((_, i) => 1 / Math.max(0.05,
    Math.sqrt(train.reduce((sum, row) => sum + (row.x[i] - mean[i]) ** 2, 0) / train.length)));
  for (const row of [...train, ...validation]) row.x = row.x.map((v, i) => (v - mean[i]) * istd[i]);
  const weights = n => Array.from({length: n}, () => (random() - 0.5) * 0.24);
  const w1 = weights(inputs * hidden), w2 = weights(hidden * 4);
  const b1 = Array(hidden).fill(0), b2 = Array(4).fill(0);
  const h = Array(hidden), logits = Array(4);
  function forward(x) {
    for (let j = 0; j < hidden; j++) {
      let sum = b1[j];
      for (let i = 0; i < inputs; i++) sum += w1[j * inputs + i] * x[i];
      h[j] = Math.max(0, sum);
    }
    for (let c = 0; c < 4; c++) {
      let sum = b2[c];
      for (let j = 0; j < hidden; j++) sum += w2[c * hidden + j] * h[j];
      logits[c] = sum;
    }
  }
  for (let epoch = 0; epoch < 32; epoch++) {
    const rate = 0.012 / (1 + epoch / 12);
    for (let j = train.length - 1; j > 0; j--) {
      const k = Math.floor(random() * (j + 1));
      [train[j], train[k]] = [train[k], train[j]];
    }
    for (const {x, label} of train) {
      forward(x);
      const max = Math.max(...logits);
      const errors = logits.map(score => Math.exp(score - max));
      const total = errors.reduce((a, b) => a + b);
      for (let c = 0; c < 4; c++) errors[c] = errors[c] / total - Number(c === label);
      for (let j = 0; j < hidden; j++) {
        if (!h[j]) continue;
        let gradient = 0;
        for (let c = 0; c < 4; c++) {
          gradient += errors[c] * w2[c * hidden + j];
          w2[c * hidden + j] -= rate * errors[c] * h[j];
        }
        b1[j] -= rate * gradient;
        for (let i = 0; i < inputs; i++) w1[j * inputs + i] -= rate * gradient * x[i];
      }
      for (let c = 0; c < 4; c++) b2[c] -= rate * errors[c];
    }
  }
  const confusion = Array.from({length: 4}, () => Array(4).fill(0));
  for (const {x, label} of validation) {
    forward(x);
    confusion[label][logits.indexOf(Math.max(...logits))]++;
  }
  console.table(confusion);
  const model = {sel: features, lo: 0.4, hi: 0.65, minRun: 6, hi2: 0.8, minRun2: 3,
    nets: [{mean, istd, w1, b1, w2, b2}]};
  const json = JSON.stringify(model, (_, v) => typeof v === 'number' ? Number(v.toFixed(5)) : v);
  fs.writeFileSync(path.join(assets, 'nasal-model.js'),
    '// SPDX-License-Identifier: MIT\n// Generated by tools/generate-nasal-model.cjs from synthesized audio only.\n' +
    'DSP.setNasalWeights(' + json + ');\n');
}
main().catch(error => { console.error(error); process.exitCode = 1; });
