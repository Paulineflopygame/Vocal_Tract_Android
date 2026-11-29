/* ===== Speech analysis engine (pure functions, no DOM) ===== */
const DSP = (() => {
  const FS = 16000;        // analysis rate
  const HOP = 80;          // 5 ms
  const WIN = 400;         // 25 ms
  const NFFT = 512;
  const NB = NFFT / 2 + 1; // 257 bins, 0..8 kHz
  const ORDER = 16;        // 16 tube sections x 1.09 cm = 17.5 cm tract at c = 350 m/s
  const PRE = 0.97;
  /* bands for the nasal detector (Hz edges) */
  const BAND_EDGES = [80, 200, 320, 450, 600, 800, 1000, 1250, 1550, 1900, 2300, 2800, 3400, 4200, 5200], NBAND = BAND_EDGES.length - 1, CTX = [0, -4, 4, -8, 8, -16, 16], NFEAT = (CTX.length + 1) * NBAND + 4;
  const bandOf = new Int8Array(NB).fill(-1);
  for (let b = 0; b < NB; b++) { const hz = b * FS / NFFT; for (let k = 0; k < NBAND; k++) if (hz >= BAND_EDGES[k] && hz < BAND_EDGES[k + 1]) bandOf[b] = k; }

  /* --- radix-2 FFT, in place --- */
  const cosT = new Float64Array(NFFT / 2), sinT = new Float64Array(NFFT / 2);
  for (let i = 0; i < NFFT / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / NFFT); sinT[i] = Math.sin(2 * Math.PI * i / NFFT); }
  const rev = new Uint16Array(NFFT);
  for (let i = 0, bits = Math.log2(NFFT); i < NFFT; i++) { let r = 0; for (let b = 0; b < bits; b++) if (i & (1 << b)) r |= 1 << (bits - 1 - b); rev[i] = r; }
  function fft(re, im) {
    for (let i = 0; i < NFFT; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= NFFT; size <<= 1) {
      const half = size >> 1, step = NFFT / size;
      for (let s = 0; s < NFFT; s += size) {
        for (let k = 0, t = 0; k < half; k++, t += step) {
          const c = cosT[t], sn = sinT[t], a = s + k, b = a + half;
          const xr = re[b] * c + im[b] * sn, xi = im[b] * c - re[b] * sn;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
  }

  /* --- windowed-sinc low-pass + linear resample to 16 kHz --- */
  function resample(x, sr) {
    if (sr === FS) return Float32Array.from(x);
    let y = x;
    if (sr > FS) {
      const fc = 0.46 * FS / sr, M = 32, N = 2 * M + 1, h = new Float32Array(N);
      let sum = 0;
      for (let n = 0; n < N; n++) {
        const k = n - M, w = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / (N - 1));
        h[n] = (k === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * k) / (Math.PI * k)) * w; sum += h[n];
      }
      for (let n = 0; n < N; n++) h[n] /= sum;
      y = new Float32Array(x.length);
      for (let i = 0; i < x.length; i++) {
        let acc = 0; const lo = Math.max(0, i - M), hi = Math.min(x.length - 1, i + M);
        for (let j = lo; j <= hi; j++) acc += x[j] * h[j - i + M];
        y[i] = acc;
      }
    }
    const ratio = sr / FS, n = Math.max(1, Math.floor(y.length / ratio)), out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = i * ratio, i0 = Math.floor(p), f = p - i0;
      out[i] = y[i0] * (1 - f) + (y[Math.min(i0 + 1, y.length - 1)]) * f;
    }
    return out;
  }

  /* --- Levinson-Durbin: returns a[0..p] (a[0]=1), PARCOR k[1..p], residual energy --- */
  function levinson(R, p, a, k) {
    let E = R[0]; a.fill(0); a[0] = 1;
    const tmp = new Float64Array(p + 1);
    for (let i = 1; i <= p; i++) {
      let acc = R[i];
      for (let j = 1; j < i; j++) acc += a[j] * R[i - j];
      let ki = -acc / E;
      if (ki > 0.999) ki = 0.999; else if (ki < -0.999) ki = -0.999;
      k[i] = ki;
      for (let j = 1; j < i; j++) tmp[j] = a[j] + ki * a[i - j];
      for (let j = 1; j < i; j++) a[j] = tmp[j];
      a[i] = ki;
      E *= (1 - ki * ki);
    }
    return E;
  }

  /* Wakita (1973) inverse-filter tube: section 1 at the lips (short-circuit), matched loss at the glottis.
     With A(z)=1+sum a_i z^-i and k_i as above: A_{m+1} = A_m (1 - k_m) / (1 + k_m) (verified against a Kelly-Lochbaum simulation). Writes log-areas, lips -> glottis. */
  function areasFromK(k, out, off) {
    let la = 0;
    for (let m = 1; m <= ORDER; m++) {
      out[off + m - 1] = la;
      la += Math.log((1 - k[m]) / (1 + k[m]));
    }
  }

  function median5(src, n, valid) {
    const out = new Float32Array(n), buf = [];
    for (let i = 0; i < n; i++) {
      if (valid && !valid[i]) { out[i] = src[i]; continue; }
      buf.length = 0;
      for (let j = i - 2; j <= i + 2; j++) if (j >= 0 && j < n && (!valid || valid[j])) buf.push(src[j]);
      buf.sort((a, b) => a - b); out[i] = buf[buf.length >> 1];
    }
    return out;
  }

  const tick = () => new Promise(r => setTimeout(r, 0));

  /* Features for the nasal detector, per frame (units: bels = 10 dB):
     7 x 14 band energies minus the recording's average speech spectrum (removes microphone colour and gain),
            at the frame itself and 20, 40 and 80 ms before and after (what the sound is coming from and going to);
     14     band energies minus their own mean (spectral shape alone, for recordings too short to average);
     4      voiced, periodicity, level re the loudest nearby 250 ms, level re the recording's loud frames. */
  function nasalFeatures(bandE, level, voiced, corr, nF, mu0, mu1) {
    const X = new Float32Array(nF * NFEAT), mu = new Float64Array(NBAND), NC = CTX.length;
    const r0 = mu0 == null ? 0 : Math.max(0, mu0), r1 = mu1 == null ? nF : Math.min(nF, mu1);
    let cnt = 0;
    for (let f = r0; f < r1; f++) if (level[f] > -30) { cnt++; for (let k = 0; k < NBAND; k++) mu[k] += bandE[f * NBAND + k]; }
    if (cnt < 5) { cnt = 0; mu.fill(0); for (let f = r0; f < r1; f++) { cnt++; for (let k = 0; k < NBAND; k++) mu[k] += bandE[f * NBAND + k]; } }
    for (let k = 0; k < NBAND; k++) mu[k] /= Math.max(1, cnt);
    const cl = v => v < -4 ? -4 : v > 4 ? 4 : v, sm = new Float32Array(nF * NBAND);
    for (let f = 0; f < nF; f++) { const a = Math.max(0, f - 1), b = Math.min(nF - 1, f + 1); for (let k = 0; k < NBAND; k++) sm[f * NBAND + k] = (bandE[a * NBAND + k] + bandE[f * NBAND + k] + bandE[b * NBAND + k]) / 3; }
    for (let f = 0; f < nF; f++) {
      const o = f * NFEAT; let mean = 0;
      for (let k = 0; k < NBAND; k++) mean += sm[f * NBAND + k]; mean /= NBAND;
      for (let c = 0; c < NC; c++) { const g = Math.min(nF - 1, Math.max(0, f + CTX[c])); for (let k = 0; k < NBAND; k++) X[o + c * NBAND + k] = cl(sm[g * NBAND + k] - mu[k]); }
      for (let k = 0; k < NBAND; k++) X[o + NC * NBAND + k] = cl(sm[f * NBAND + k] - mean);
      let lm = -200; for (let g = Math.max(0, f - 50); g <= Math.min(nF - 1, f + 50); g += 2) if (level[g] > lm) lm = level[g];
      const a = Math.max(0, f - 1), b = Math.min(nF - 1, f + 1), s = o + (NC + 1) * NBAND;
      X[s] = (voiced[a] + voiced[f] + voiced[b]) / 3; X[s + 1] = corr[f]; X[s + 2] = cl((level[f] - Math.max(lm, level[f])) / 20); X[s + 3] = cl(level[f] / 20);
    }
    return X;
  }
  /* Nasal network: selected features -> H (ReLU) -> 4 classes [not nasal, m, n, ng]; NASAL_W.nets are averaged. Weights are fitted offline. */
  function nasalNet(X, nF, level, voiced) {
    const nasal = new Float32Array(nF), place = new Float32Array(nF * 3), W = NASAL_W;
    if (!W) return { nasal, place };
    const sel = W.sel, NI = sel.length, raw = new Float32Array(nF), o = new Float64Array(4), acc = new Float64Array(4), xin = new Float64Array(NI);
    for (let f = 0; f < nF; f++) {
      acc.fill(0); for (let i = 0; i < NI; i++) xin[i] = X[f * NFEAT + sel[i]];
      for (const N of W.nets) {
        const H = N.b1.length; if (!N.h) N.h = new Float64Array(H); const h = N.h;
        for (let j = 0; j < H; j++) { let s = N.b1[j]; const wo = j * NI; for (let i = 0; i < NI; i++) s += N.w1[wo + i] * (xin[i] - N.mean[i]) * N.istd[i]; h[j] = s > 0 ? s : 0; }
        let mx = -1e9; for (let c = 0; c < 4; c++) { let s = N.b2[c]; for (let j = 0; j < H; j++) s += N.w2[c * H + j] * h[j]; o[c] = s; if (s > mx) mx = s; }
        let z = 0; for (let c = 0; c < 4; c++) { o[c] = Math.exp(o[c] - mx); z += o[c]; }
        for (let c = 0; c < 4; c++) acc[c] += o[c] / z / W.nets.length;
      }
      raw[f] = 1 - acc[0]; const pn = Math.max(1e-6, 1 - acc[0]); for (let c = 0; c < 3; c++) place[f * 3 + c] = acc[c + 1] / pn;
    }
    // temporal clean-up: silence gate, 15 ms smoothing, then hysteresis: a stretch counts if it stays above W.lo,
    // peaks above W.hi and lasts at least W.minRun frames. Output is remapped so that 0.5 is the decision point.
    const g = new Float32Array(nF), s = new Float32Array(nF);
    for (let f = 0; f < nF; f++) { // nasals are voiced: require some voicing within 20 ms, and a level above the noise floor
      let v = 0, c = 0; for (let q = Math.max(0, f - 4); q <= Math.min(nF - 1, f + 4); q++) { v += voiced[q]; c++; }
      g[f] = raw[f] * Math.min(1, Math.max(0, (level[f] + 40) / 10)) * Math.min(1, 2.5 * v / c);
    }
    for (let f = 0; f < nF; f++) s[f] = (g[Math.max(0, f - 1)] + g[f] + g[Math.min(nF - 1, f + 1)]) / 3;
    for (let f = 0; f < nF;) {
      if (s[f] < W.lo) { nasal[f] = 0.5 * s[f] / W.lo; f++; continue; }
      let e = f, mx = 0; while (e < nF && s[e] >= W.lo) { if (s[e] > mx) mx = s[e]; e++; }
      const ok = (mx >= W.hi && e - f >= W.minRun) || (mx >= W.hi2 && e - f >= W.minRun2); // short stretches need a stronger peak
      for (let q = f; q < e; q++) nasal[q] = ok ? 0.5 + 0.5 * Math.min(1, (s[q] - W.lo) / (W.hi - W.lo + 1e-6) * 0.6 + 0.4 * (mx - W.lo) / (1 - W.lo)) : 0.45;
      f = e;
    }
    { const t = Float32Array.from(nasal); for (let f = 1; f < nF - 1; f++) nasal[f] = 0.25 * t[f - 1] + 0.5 * t[f] + 0.25 * t[f + 1]; }
    // one place-of-closure estimate per nasal stretch (m / n / ng), averaged over the stretch
    for (let f = 0; f < nF;) {
      if (nasal[f] <= 0.5) { f++; continue; }
      let e = f; const acc3 = [0, 0, 0]; let ws = 0; while (e < nF && nasal[e] > 0.5) { for (let c = 0; c < 3; c++) acc3[c] += place[e * 3 + c] * raw[e]; ws += raw[e]; e++; }
      for (let q = Math.max(0, f - 6); q < Math.min(nF, e + 6); q++) if (q < f ? nasal[q] <= 0.5 : true) for (let c = 0; c < 3; c++) place[q * 3 + c] = acc3[c] / (ws + 1e-9);
      f = e;
    }
    return { nasal, place, raw };
  }
  let NASAL_W = null;
  function setNasalWeights(w) { NASAL_W = w; }

  /* --- full analysis; x is mono @16 kHz --- */
  async function analyze(xIn, onProgress, opt) {
    // work on a level-normalised copy so that results do not depend on how loud the recording is
    let x = xIn; { const mags = []; for (let i = 0; i < xIn.length; i += 4) mags.push(Math.abs(xIn[i])); mags.sort((p, q) => p - q);
      const pk = mags.length ? mags[Math.min(mags.length - 1, Math.floor(mags.length * 0.999))] : 0; if (pk > 1e-7) { x = new Float32Array(xIn.length); const g = 0.5 / pk; for (let i = 0; i < xIn.length; i++) x[i] = xIn[i] * g; } }
    const n = x.length, nF = Math.max(2, Math.floor(n / HOP) + 1);
    const spec = new Float32Array(nF * NB), env = new Float32Array(nF * NB);
    const rms = new Float32Array(nF), f0 = new Float32Array(nF), voiced = new Uint8Array(nF), corr = new Float32Array(nF);
    const larea = new Float32Array(nF * ORDER), fm = new Float32Array(nF * 4), bandE = new Float32Array(nF * NBAND), be = new Float64Array(NBAND);
    const deemph = new Float64Array(NB); for (let b = 0; b < NB; b++) deemph[b] = 1 / (1 + PRE * PRE - 2 * PRE * Math.cos(Math.PI * b / (NB - 1)) + 1e-4);
    const ham = new Float64Array(WIN); for (let i = 0; i < WIN; i++) ham[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (WIN - 1));
    const fr = new Float64Array(WIN), re = new Float64Array(NFFT), im = new Float64Array(NFFT);
    const R = new Float64Array(ORDER + 1), a = new Float64Array(ORDER + 1), k = new Float64Array(ORDER + 1);
    const e = new Float64Array(NB);

    for (let f = 0; f < nF; f++) {
      const c = f * HOP, s0 = c - WIN / 2;
      let en = 0;
      for (let i = 0; i < WIN; i++) {
        const j = s0 + i, v = j >= 0 && j < n ? x[j] : 0, pv = j - 1 >= 0 && j - 1 < n ? x[j - 1] : 0;
        en += v * v; fr[i] = (v - PRE * pv) * ham[i];
      }
      rms[f] = Math.sqrt(en / WIN);
      re.fill(0); im.fill(0); for (let i = 0; i < WIN; i++) re[i] = fr[i];
      fft(re, im);
      be.fill(0);
      for (let b = 0; b < NB; b++) { const p = re[b] * re[b] + im[b] * im[b]; spec[f * NB + b] = 10 * Math.log10(p + 1e-12); const k = bandOf[b]; if (k >= 0) be[k] += p * deemph[b]; }
      for (let k = 0; k < NBAND; k++) bandE[f * NBAND + k] = Math.log10(be[k] + 1e-13);
      for (let l = 0; l <= ORDER; l++) { let acc = 0; for (let i = l; i < WIN; i++) acc += fr[i] * fr[i - l]; R[l] = acc; }
      R[0] = R[0] * 1.0005 + 1e-9;
      const E = levinson(R, ORDER, a, k);
      areasFromK(k, larea, f * ORDER);
      re.fill(0); im.fill(0); for (let i = 0; i <= ORDER; i++) re[i] = a[i];
      fft(re, im);
      for (let b = 0; b < NB; b++) { e[b] = 10 * Math.log10(E / (re[b] * re[b] + im[b] * im[b] + 1e-12) + 1e-12); env[f * NB + b] = e[b]; }
      // formants = peaks of the LPC envelope
      let nf = 0; const hz = FS / NFFT;
      for (let b = 5; b < NB - 2 && nf < 4; b++) {
        if (e[b] > e[b - 1] && e[b] >= e[b + 1]) {
          const d = 0.5 * (e[b - 1] - e[b + 1]) / (e[b - 1] - 2 * e[b] + e[b + 1] || 1);
          const fz = (b + d) * hz;
          if (fz > 180 && fz < 5200) fm[f * 4 + nf++] = fz;
        }
      }
      if ((f & 255) === 0) { onProgress && onProgress(0.6 * f / nF); await tick(); }
    }

    /* --- pitch: normalised cross-correlation on a 2x decimated signal, every other frame --- */
    const m = n >> 1, d = new Float32Array(m);
    for (let i = 0; i < m; i++) d[i] = 0.25 * (x[2 * i - 1] || 0) + 0.5 * x[2 * i] + 0.25 * (x[2 * i + 1] || 0);
    const W = 240, L0 = 16, L1 = 133, nc = new Float64Array(L1 + 2);
    const sorted = Float32Array.from(rms).sort(); const maxRms = Math.max(1e-9, sorted[Math.min(nF - 1, Math.floor(nF * 0.97))]); // robust to clicks and pops
    const level = new Float32Array(nF);
    for (let f = 0; f < nF; f++) level[f] = 20 * Math.log10(rms[f] / maxRms + 1e-6);
    for (let f = 0; f < nF; f += 2) {
      const s = ((f * HOP) >> 1) - ((W + L1) >> 1);
      if (level[f] > -42 && s >= 0 && s + W + L1 < m) {
        let e0 = 0; for (let i = 0; i < W; i++) e0 += d[s + i] * d[s + i];
        let et = 0; for (let i = 0; i < W; i++) et += d[s + L0 - 1 + i] * d[s + L0 - 1 + i];
        let best = 0;
        for (let t = L0 - 1; t <= L1 + 1; t++) {
          if (t > L0 - 1) et += d[s + t + W - 1] * d[s + t + W - 1] - d[s + t - 1] * d[s + t - 1];
          let num = 0; for (let i = 0; i < W; i++) num += d[s + i] * d[s + i + t];
          nc[t] = num / Math.sqrt(e0 * et + 1e-12);
          if (t >= L0 && t <= L1 && nc[t] > best) best = nc[t];
        }
        let pick = -1;
        for (let t = L0; t <= L1; t++) if (nc[t] > nc[t - 1] && nc[t] >= nc[t + 1] && nc[t] >= 0.88 * best) { pick = t; break; }
        corr[f] = best;
        if (pick > 0 && best > 0.5) {
          const dd = 0.5 * (nc[pick - 1] - nc[pick + 1]) / (nc[pick - 1] - 2 * nc[pick] + nc[pick + 1] || 1);
          f0[f] = (FS / 2) / (pick + dd); voiced[f] = 1;
        }
      }
      if ((f & 255) === 0) { onProgress && onProgress(0.6 + 0.35 * f / nF); await tick(); }
    }
    // remove isolated voiced blips, median-smooth, then fill odd frames
    for (let f = 0; f < nF; f += 2) {
      if (voiced[f] && !(f >= 2 && voiced[f - 2]) && !(f + 2 < nF && voiced[f + 2])) { voiced[f] = 0; f0[f] = 0; }
    }
    { const ev = [], ei = []; for (let f = 0; f < nF; f += 2) { ev.push(f0[f]); ei.push(voiced[f]); }
      const sm = median5(Float32Array.from(ev), ev.length, Uint8Array.from(ei));
      for (let i = 0; i < sm.length; i++) f0[i * 2] = sm[i]; }
    for (let f = 1; f < nF; f += 2) {
      const a0 = voiced[f - 1], b0 = f + 1 < nF ? voiced[f + 1] : 0;
      if (a0 && b0) { voiced[f] = 1; f0[f] = 0.5 * (f0[f - 1] + f0[f + 1]); }
      else if (a0 || b0) { voiced[f] = 1; f0[f] = a0 ? f0[f - 1] : f0[f + 1]; }
    }

    /* --- nasal detector: small neural net on band-energy features (see nasalFeatures / nasalNet) --- */
    for (let f = 1; f < nF; f += 2) corr[f] = f + 1 < nF ? 0.5 * (corr[f - 1] + corr[f + 1]) : corr[f - 1];
    const nfeat = nasalFeatures(bandE, level, voiced, corr, nF, opt && opt.mu0, opt && opt.mu1);
    const nas = nasalNet(nfeat, nF, level, voiced), nasal = nas.nasal, place = nas.place;

    /* --- formant median, area-function smoothing + normalisation --- */
    const fmS = new Float32Array(nF * 4), col = new Float32Array(nF);
    for (let j = 0; j < 4; j++) { for (let f = 0; f < nF; f++) col[f] = fm[f * 4 + j]; const s = median5(col, nF); for (let f = 0; f < nF; f++) fmS[f * 4 + j] = s[f]; }
    const area = new Float32Array(nF * ORDER);
    const LMIN = Math.log(0.12), LMAX = Math.log(9), LREF = Math.log(2.2);
    for (let f = 0; f < nF; f++) {
      let mean = 0;
      for (let j = 0; j < ORDER; j++) {
        let acc = 0, cnt = 0;
        for (let g = f - 3; g <= f + 3; g++) if (g >= 0 && g < nF) { acc += larea[g * ORDER + j]; cnt++; }
        area[f * ORDER + j] = acc / cnt; mean += acc / cnt;
      }
      mean /= ORDER;
      for (let j = 0; j < ORDER; j++) {
        const v = area[f * ORDER + j] - mean + LREF;
        area[f * ORDER + j] = Math.exp(Math.min(LMAX, Math.max(LMIN, v)));
      }
    }
    onProgress && onProgress(1);
    return { nasal, place, nfeat: opt && opt.keepFeat ? nfeat : null, bandE: opt && opt.keepFeat ? bandE : null, nF, hop: HOP / FS, fs: FS, nb: NB, order: ORDER, spec, env, rms, level, f0, voiced, corr, area, formants: fmS, x };
  }

  /* --- built-in demo: Kelly-Lochbaum tube synthesis from known area functions, Rosenberg-style glottal source --- */
  const VOWEL_TUBES = { // areas in cm2, lips -> glottis, 16 sections
    a: [5, 6.5, 8, 8, 7, 5, 3.2, 2, 1.2, 0.9, 0.7, 0.65, 0.8, 1.2, 1.6, 2.0],
    i: [2.2, 1.4, 0.8, 0.6, 0.65, 1.0, 1.8, 3.2, 5, 7, 8.5, 9, 8, 6, 4, 2.5],
    u: [0.4, 0.6, 3, 6, 8, 7, 5, 2.5, 1, 0.6, 0.8, 2, 4, 5, 4, 2],
    e: [3, 2.5, 1.6, 1.2, 1.2, 1.6, 2.5, 4, 5.5, 6.5, 7, 6.5, 5, 3.5, 2.5, 2],
    o: [0.8, 1.2, 4, 6.5, 7.5, 6.5, 4.5, 2.5, 1.2, 0.8, 0.8, 1.2, 2, 3, 3, 2],
    x: [2.6, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2.6, 2.2, 1.8],
    m: [0.004, 0.4, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2.6, 2.2, 1.8],   // lips closed
    n: [1.5, 1.5, 0.5, 0.004, 0.5, 2, 3, 3, 3, 3, 3, 3, 3, 2.6, 2.2, 1.8], // tongue tip closed
    ng: [1.5, 2, 2.5, 2.2, 1.8, 0.9, 0.3, 0.004, 0.5, 2, 2.7, 3, 3, 2.6, 2.2, 1.8] // tongue back closed
  };
  const NASAL_TUBE = [1.6, 1.6, 2.5, 4, 5, 5, 4.5, 3.5, 2.5, 1.5, 0.8, 0.6]; // velum port -> nostrils
  function synthDemo() {
    // [duration s, tube, voicing, frication, f0, velum opening]
    const seg = [
      [0.20, 'x', 0, 0, 118, 0], [0.50, 'a', 1, 0, 118, 0], [0.48, 'i', 1, 0, 134, 0], [0.48, 'u', 1, 0, 124, 0],
      [0.46, 'e', 1, 0, 142, 0], [0.50, 'o', 1, 0, 110, 0], [0.16, 'x', 0, 0, 108, 0], [0.30, 'i', 0, 1, 110, 0],
      [0.10, 'a', 1, 0, 150, 0], [0.42, 'a', 1, 0, 170, 0], [0.30, 'n', 1, 0, 150, 1], [0.42, 'a', 1, 0, 140, 0],
      [0.30, 'n', 1, 0, 128, 1], [0.42, 'e', 1, 0, 122, 0], [0.30, 'm', 1, 0, 108, 1], [0.40, 'x', 1, 0, 98, 0], [0.28, 'x', 0, 0, 92, 0]
    ];
    return synthesize(seg, 12345);
  }

  function synthesize(seg, seed) {
    const NG = 0.7, NA = 0.045, NDIR = 0.15; // nasal murmur level, wall absorption and direct-path mix, set so the murmurs resemble real ones
    const CD = 0.08; // closing phase of the glottal pulse, as a fraction of the period
    const N = 16, NN = NASAL_TUBE.length, JV = 8, SR2 = 32000, WL = 0.9955; // WL: wall loss per section, widens formants by about 45 Hz   // velum junction between sections 7 and 8 (from the glottis)
    let total = 0; for (const s of seg) total += s[0];
    const T = Math.floor(total * SR2), y = new Float32Array(T >> 1);
    const cen = []; let acc = 0; for (const s of seg) { cen.push(acc + s[0] / 2); acc += s[0]; }
    const logT = {}; for (const k in VOWEL_TUBES) logT[k] = VOWEL_TUBES[k].map(Math.log);
    const GAIN = { a: 3.2, i: 1.5, u: 0.45, e: 1.7, o: 0.8, x: 1.6, m: NG, n: NG, ng: NG }; let gn = 1;
    const A = new Float64Array(N), f = new Float64Array(N), b = new Float64Array(N), fo = new Float64Array(N), bo = new Float64Array(N);
    const An = new Float64Array(NN), nf = new Float64Array(NN), nb = new Float64Array(NN), nfo = new Float64Array(NN), nbo = new Float64Array(NN);
    let ph = 0, prev = 0, last = 0, n1 = 0, n2 = 0, si = 0, v = 0, fr = 0, f0 = 118, vel = 0, nlp = 0, nlp2 = 0, oralGate = 1;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 - 0.5; };
    const ease = (u, w) => { u = Math.min(1, Math.max(0, (u - 0.5) / w + 0.5)); return u * u * (3 - 2 * u); };
    const Cn = -Math.exp(-2 * Math.PI * 1800 / FS), Bn = 2 * Math.exp(-Math.PI * 1800 / FS) * Math.cos(2 * Math.PI * 5500 / FS);
    for (let t = 0; t < T; t++) {
      if ((t & 31) === 0) { // control rate 1 kHz
        const ts = t / SR2; while (si < seg.length - 2 && ts > cen[si + 1]) si++;
        const j = Math.min(si + 1, seg.length - 1), u = Math.min(1, Math.max(0, (ts - cen[si]) / (cen[j] - cen[si] || 1)));
        const ua = ease(u, 0.4), ug = ease(u, 0.12), uc = ease(u, 0.2), la = logT[seg[si][1]], lb = logT[seg[j][1]];
        for (let m = 0; m < N; m++) A[N - 1 - m] = Math.exp(la[m] + (lb[m] - la[m]) * (m < 5 ? uc : ua)); // A[] runs glottis -> lips; closures move fast
        v = seg[si][2] + (seg[j][2] - seg[si][2]) * ug; fr = seg[si][3] + (seg[j][3] - seg[si][3]) * ug;
        vel = seg[si][5] + (seg[j][5] - seg[si][5]) * uc;
        gn = GAIN[seg[si][1]] + (GAIN[seg[j][1]] - GAIN[seg[si][1]]) * ua;
        f0 = (seg[si][4] + (seg[j][4] - seg[si][4]) * ua) * (1 + 0.012 * Math.sin(2 * Math.PI * 5.2 * ts));
        oralGate = 1; for (let m = 0; m < N; m++) oralGate = Math.min(oralGate, A[m] * 2); // a closure anywhere in the front of the mouth silences the lips
        for (let m = 0; m < NN; m++) An[m] = m < 2 ? Math.max(1e-4, NASAL_TUBE[m] * vel) : NASAL_TUBE[m];
      }
      ph += f0 / SR2; if (ph >= 1) ph -= 1;
      let flow = 0;
      if (ph < 0.4) flow = 0.5 * (1 - Math.cos(Math.PI * ph / 0.4)); else if (ph < 0.4 + CD) flow = Math.cos(Math.PI * (ph - 0.4) / (2 * CD));
      const src = ((flow - prev) * 40 + rnd() * 0.03) * v * gn; prev = flow;
      fo.set(f); bo.set(b); nfo.set(nf); nbo.set(nb);
      f[0] = src + (A[0] - 0.35) / (A[0] + 0.35) * bo[0];
      for (let i = 0; i < N - 1; i++) {
        if (i === JV - 1) { // three-port junction: pharynx, mouth, nose
          const p = 2 * (A[i] * fo[i] + A[i + 1] * bo[i + 1] + An[0] * nbo[0]) / (A[i] + A[i + 1] + An[0]);
          b[i] = WL * (p - fo[i]); f[i + 1] = WL * (p - bo[i + 1]); nf[0] = p - nbo[0];
        } else {
          const r = (A[i] - A[i + 1]) / (A[i] + A[i + 1]);
          f[i + 1] = WL * ((1 + r) * fo[i] - r * bo[i + 1]); b[i] = WL * (r * fo[i] + (1 - r) * bo[i + 1]);
        }
      }
      b[N - 1] = -0.85 * fo[N - 1];
      for (let i = 0; i < NN - 1; i++) { // nasal tract, slightly lossy walls
        const r = (An[i] - An[i + 1]) / (An[i] + An[i + 1]);
        nf[i + 1] = 0.992 * ((1 + r) * nfo[i] - r * nbo[i + 1]); nb[i] = 0.992 * (r * nfo[i] + (1 - r) * nbo[i + 1]);
      }
      nb[NN - 1] = -0.8 * nfo[NN - 1];
      nlp += NA * (nfo[NN - 1] - nlp); nlp2 += NA * (nlp - nlp2); // soft nasal walls absorb the highs: two-pole low-pass near 500 Hz
      const out = fo[N - 1] * oralGate + (nlp2 * 1.3 + nfo[NN - 1] * NDIR) * vel;
      if (t & 1) {
        const nz = rnd() * fr * 0.5 + Bn * n1 + Cn * n2; n2 = n1; n1 = nz;
        y[t >> 1] = 0.5 * (out + last) + nz * 0.9;
      }
      last = out;
    }
    let pk = 1e-9; for (let i = 0; i < y.length; i++) pk = Math.max(pk, Math.abs(y[i]));
    for (let i = 0; i < y.length; i++) y[i] *= 0.8 / pk;
    return y;
  }

  return { NFEAT, NBAND, nasalFeatures, nasalNet, setNasalWeights, FS, HOP, WIN, NFFT, NB, ORDER, fft, resample, levinson, areasFromK, analyze, synthDemo, synthesize };
})();
if (typeof module !== 'undefined') module.exports = DSP;
