(() => {
'use strict';
const {text, number} = LabI18n;
const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const TAU = Math.PI * 2, root = document.documentElement;

/* ================= theme ================= */
let TH = {};
const isDark = () => { const t = root.getAttribute('data-theme'); return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };
function hex(h) { h = h.trim().replace('#', ''); if (h.length === 3) h = h.replace(/./g, c => c + c); const n = parseInt(h, 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; }
function readTheme() {
  const cs = getComputedStyle(root), v = n => cs.getPropertyValue(n).trim();
  TH = { dark: isDark() };
  for (const k of ['bg', 'panel', 'raise', 'line', 'ink', 'dim', 'accent', 'tract', 'source', 'hot', 'stage']) { TH[k] = v('--' + k); TH[k + 'N'] = hex(TH[k]); }
  TH.mono = '10px ' + v('--mono');
}

/* ================= state ================= */
const S = { A: null, buffer: null, source: null, dur: 0, t: 0, playing: false, startCtx: 0, startT: 0, rate: 1, loop: false,
  v0: 0, v1: 1, mode: 'xray', labels: !matchMedia('(max-width: 750px)').matches, strobe: 80, dirty: true, hover: -1 };
// smoothed display state
const D = { area: new Float32Array(16).fill(2.2), lev: 0, voiced: 0, jaw: 0, abd: 0.8, amp: 0, f0: 0, phase: 0, fr: 0, nas: 0, pl: 1, plc: 0 };
const REST = [0.45, 1.4, 2.4, 2.9, 3, 3, 2.7, 2.3, 2, 2, 2.2, 2.5, 2.5, 2.2, 1.8, 1.5];
// mouth shapes drawn during a nasal (areas in cm2, lips -> glottis): closed at the lips, the tongue tip, or the tongue back
const NASAL_SHAPES = [
  [0.02, 0.5, 2, 2.8, 3, 3, 2.7, 2.3, 2, 2, 2.2, 2.5, 2.5, 2.2, 1.8, 1.5],
  [1.2, 0.4, 0.02, 0.5, 1.8, 2.6, 2.7, 2.3, 2, 2, 2.2, 2.5, 2.5, 2.2, 1.8, 1.5],
  [1.4, 2.0, 2.4, 2.2, 1.2, 0.3, 0.02, 0.4, 1.4, 2, 2.2, 2.5, 2.5, 2.2, 1.8, 1.5]];
const PLACE_NAME = ['labial', 'alveolar', 'velar'];
const REGION = j => j < 1 ? 'lips' : j < 3 ? 'alveolarRidge' : j < 6 ? 'hardPalate' : j < 9 ? 'velum' : j < 13 ? 'pharynx' : 'larynx';
const VOWELS = [['i', 270, 2290], ['ɪ', 390, 1990], ['ɛ', 530, 1840], ['æ', 660, 1720], ['ɑ', 730, 1090], ['ɔ', 570, 840], ['ʊ', 440, 1020], ['u', 300, 870], ['ʌ', 640, 1190], ['ɝ', 490, 1350]];

/* ================= audio ================= */
let actx = null, node = null, gain = null, playTok = 0, lastGrain = 0;
function ctx() { if (!actx) { actx = new (window.AudioContext || window.webkitAudioContext)(); gain = actx.createGain(); gain.connect(actx.destination); } return actx; }
function now() { if (!S.playing) return S.t; return S.startT + (actx.currentTime - S.startCtx) * S.rate; }
function stopNode() { if (node) { try { node.onended = null; node.stop(); } catch (e) {} node = null; } }
function play() {
  if (!S.buffer || REC.on || REC.pending || loading || document.hidden) return;
  const c = ctx(); if (c.state === 'suspended') c.resume();
  if (S.t >= S.dur - 0.005) S.t = 0;
  stopNode(); node = c.createBufferSource(); node.buffer = S.buffer; node.playbackRate.value = S.rate; node.connect(gain);
  const tok = ++playTok;
  node.onended = () => { if (tok !== playTok || !S.playing) return; if (S.loop) { S.t = 0; S.playing = false; play(); } else { S.playing = false; S.t = S.dur; setIcon(); } };
  node.start(0, S.t); S.startCtx = c.currentTime; S.startT = S.t; S.playing = true; setIcon();
}
function pause() { if (!S.playing) return; S.t = clamp(now(), 0, S.dur); S.playing = false; playTok++; stopNode(); setIcon(); updatePosition(S.t); }
function seek(t, scrub) {
  t = clamp(t, 0, S.dur);
  updatePosition(t);
  if (S.playing) { S.t = t; S.playing = false; play(); return; }
  S.t = t;
  if (scrub && S.buffer && performance.now() - lastGrain > 45 && t < S.dur - 0.08) { // audible scrubbing
    lastGrain = performance.now(); const c = ctx(); if (c.state === 'suspended') c.resume();
    const g = c.createGain(), n = c.createBufferSource(); n.buffer = S.buffer; n.connect(g); g.connect(c.destination);
    const t0 = c.currentTime; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(0.9, t0 + 0.012); g.gain.linearRampToValueAtTime(0, t0 + 0.075);
    n.start(t0, t, 0.08);
  }
}
function setIcon() {
  $('#btnPlay').setAttribute('aria-label', text(S.playing ? 'pause' : 'play'));
  $('#icoPlay').innerHTML = S.playing ? '<path d="M3.5 2.5h3v11h-3zM9.5 2.5h3v11h-3z"/>' : '<path d="M4 2.5v11l9-5.5z"/>'; }
function makeBuffer(ch, len, sr) { try { return new AudioBuffer({ numberOfChannels: ch, length: len, sampleRate: sr }); } catch (e) { return ctx().createBuffer(ch, len, sr); } }
function decode(ab) { const c = ctx(); return new Promise((res, rej) => { const p = c.decodeAudioData(ab, res, rej); if (p && p.catch) p.catch(rej); }); }

let toastKey = null, toastParams;
let busyKey = 'analyzing', busyParams;
function toast(key, params) {
  toastKey = key;
  toastParams = params;
  $('#toastText').textContent = text(key, params);
  $('#appSettings').hidden = key !== 'micDenied';
  const el = $('#toast');
  el.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('on'), key === 'micDenied' ? 12000 : 5000);
}
let loading = false;
function updateControls() {
  const locked = loading || REC.pending || REC.on;
  $('#btnRec').disabled = loading || REC.pending;
  $('#btnDemo').disabled = $('#btnOpen').disabled = $('#btnTakes').disabled = locked;
  $('#btnPlay').disabled = !S.buffer || locked;
}
function busy(on, key, params) {
  if (on) $('#toast').classList.remove('on');
  loading = on;
  $('#busy').classList.toggle('on', on);
  if (key) {
    busyKey = key;
    busyParams = params;
    $('#busyTxt').textContent = text(key, params);
  }
  updateControls();
}

function renderAudioInfo() {
  const {source, buffer, dur} = S;
  if (!source) return;
  let name = source.name;
  let note = '';
  if (source.kind === 'demo') {
    name = text('demoTitle');
    note = text('demoNote');
  } else if (source.kind === 'recording') {
    const time = source.date.toLocaleTimeString(LabI18n.language, {hour:'2-digit', minute:'2-digit', second:'2-digit'});
    name = source.name || text('recordingName', {time});
    if (source.boosted) note = text('boosted');
  } else if (source.originalDuration > dur) {
    note = text('clipped', {duration: number(source.originalDuration, 1)});
  }
  const channels = buffer.numberOfChannels === 1 ? 'mono' : text('channels', {count: buffer.numberOfChannels});
  const metadata = [number(dur, 2) + ' s', number(buffer.sampleRate / 1000, 1) + ' kHz', channels];
  if (note) metadata.push(note);
  $('#fileName').textContent = name;
  $('#fileMeta').textContent = metadata.join(' · ');
  $('#tDur').textContent = number(dur, 3);
}
async function setAudio(buffer, source) {
  pause(); busy(true, 'analyzingAudio'); $('#busyBar').value = 0;
  await new Promise(r => setTimeout(r, 30));
  const len = buffer.length, mono = new Float32Array(len);
  for (let c = 0; c < buffer.numberOfChannels; c++) { const d = buffer.getChannelData(c); for (let i = 0; i < len; i++) mono[i] += d[i] / buffer.numberOfChannels; }
  const x = DSP.resample(mono, buffer.sampleRate);
  const A = await DSP.analyze(x, p => { $('#busyBar').value = p; });
  let mx = -200; for (let i = 0; i < A.spec.length; i += 7) if (A.spec[i] > mx) mx = A.spec[i];
  A.top = mx + 4;
  S.A = A; S.buffer = buffer; S.dur = buffer.duration; S.t = 0; S.v0 = 0; S.v1 = S.dur; S.dirty = true;
  buildSpectrogram();
  S.source = source;
  renderAudioInfo();
  $('#lanes').setAttribute('aria-valuemax', S.dur.toFixed(3));
  busy(false);
}
async function loadFile(file) {
  if (!file || REC.on || REC.pending || loading) return;
  try {
    busy(true, 'opening', {name: file.name});
    let buf = await decode(await file.arrayBuffer());
    const originalDuration = buf.duration;
    if (buf.duration > 20) {
      const n = Math.floor(20 * buf.sampleRate), b2 = makeBuffer(buf.numberOfChannels, n, buf.sampleRate);
      for (let c = 0; c < buf.numberOfChannels; c++) b2.getChannelData(c).set(buf.getChannelData(c).subarray(0, n));
      buf = b2;
    }
    if (buf.duration < 0.05) throw new Error('too short');
    await setAudio(buf, {kind: 'file', name: file.name, originalDuration});
  } catch (e) { busy(false); toast('unreadable'); }
}
/* ---------- Android captures and saves the original PCM before analysis ---------- */
const REC = {on: false, pending: false, timer: 0, started: 0, autoplay: false};
function recUI() {
  const button = $('#btnRec');
  button.classList.toggle('rec', REC.on);
  button.setAttribute('aria-pressed', REC.on);
  const elapsed = Math.min(20, (performance.now() - REC.started) / 1000);
  $('#recTxt').textContent = REC.pending ? text(REC.on ? 'savingTake' : 'startingMic')
      : REC.on ? text('stopTimer', {time: number(elapsed, 1)}) : text('record');
  updateControls();
}
function recStart() {
  if (REC.on || REC.pending || loading) return;
  if (!window.LabAudio) { toast('micUnsupported'); return; }
  pause();
  REC.pending = true;
  REC.autoplay = true;
  $('#toast').classList.remove('on');
  recUI();
  LabAudio.start();
}
function recStop() {
  if (!REC.on || REC.pending) return;
  REC.pending = true;
  recUI();
  LabAudio.stop();
}

async function openTake(take, justRecorded = false, warning = null) {
  pause();
  busy(true, 'opening', {name: take.name});
  try {
    const response = await fetch('/recordings/' + encodeURIComponent(take.id), {cache: 'no-store'});
    if (!response.ok) throw new Error('Recording unavailable');
    const data = await response.arrayBuffer();
    // The recorder writes a 44-byte PCM header. Keep its sampling rate even on a 48 kHz playback device.
    const header = new DataView(data);
    let buffer;
    if (data.byteLength >= 46 && header.getUint32(0) === 0x52494646 &&
        header.getUint32(36) === 0x64617461 && header.getUint32(20, true) === 0x00010001 &&
        header.getUint16(34, true) === 16 && header.getUint32(40, true) === data.byteLength - 44) {
      const pcm = new Int16Array(data, 44);
      buffer = makeBuffer(1, pcm.length, header.getUint32(24, true));
      const samples = buffer.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = pcm[i] / 32768;
    } else {
      buffer = await decode(data);
    }
    const samples = buffer.getChannelData(0);
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
    const boosted = peak >= 0.0001 && peak < 0.25;
    if (boosted) for (let i = 0; i < samples.length; i++) samples[i] *= 0.7 / peak;
    await setAudio(buffer, {kind: 'recording', name: take.name, date: new Date(take.date), boosted});
    if (justRecorded && REC.autoplay && !document.hidden && peak >= 0.0001) play();
    if (warning) toast(warning);
    else if (peak < 0.0001) toast('savedSilent');
    else if (buffer.duration < 0.3) toast('savedShort');
    else if (justRecorded) toast(take.privateFile ? 'savedInApp' : 'savedPublic', {folder: displayFolder(take.folder)});
  } catch (error) {
    busy(false);
    toast(justRecorded ? 'savedAnalysisFailed' : 'unreadableTake');
  }
}

function captureEvent(event) {
  const [state, take, message] = event.detail;
  REC.pending = false;
  clearInterval(REC.timer);
  REC.on = state === 'started';
  if (REC.on) {
    REC.started = performance.now();
    REC.timer = setInterval(recUI, 150);
  }
  recUI();
  if (take) openTake(take, true, message);
  else if (message && message !== 'captureCancelled') toast(message);
}

function displayFolder(path) {
  return path ? path.replace(/\/$/, '') : text('inApp');
}

function renderTakes() {
  const list = $('#takeList');
  list.textContent = '';
  const folder = LabAudio.recordingFolder();
  $('#takesLocation').textContent = folder ? text('sharedLocation', {folder: displayFolder(folder)}) : text('privateLocation');
  const takes = JSON.parse(LabAudio.list());
  $('#takesStatus').textContent = !takes ? text('listFailed') : takes.length ? '' : text('noTakes');
  function action(label, callback) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text(label);
    button.onclick = callback;
    return button;
  }
  for (const take of takes || []) {
    const row = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = take.name;
    const controls = document.createElement('div');
    controls.className = 'take-actions';
    controls.append(action('openTake', () => {
      $('#takes').close();
      openTake(take);
    }), action('shareTake', () => LabAudio.share(take.id)));
    if (take.privateFile) controls.append(action('saveCopy', () => LabAudio.saveCopy(take.id)));
    const location = document.createElement('small');
    location.textContent = displayFolder(take.folder);
    row.append(title, location, controls);
    list.append(row);
  }
}

function background() {
  REC.autoplay = false;
  pause();
}

async function loadDemo() {
  if (REC.on || REC.pending || loading) return;
  try {
    const signal = DSP.synthDemo(), buffer = makeBuffer(1, signal.length, DSP.FS);
    buffer.getChannelData(0).set(signal);
    await setAudio(buffer, {kind: 'demo'});
  } catch (error) {
    busy(false);
    toast('demoError');
  }
}

/* ================= tiny matrix kit ================= */
function persp(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2), o = new Float32Array(16); o[0] = t / asp; o[5] = t; o[10] = (f + n) / (n - f); o[11] = -1; o[14] = 2 * f * n / (n - f); return o; }
function lookAt(e, c) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2], l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l;            // up = +y
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1]);
}
function mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }

/* ================= WebGL ================= */
const glc = $('#gl');
const gl = glc.getContext('webgl', { antialias: true, alpha: false }) || glc.getContext('experimental-webgl');
const VS = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec4 aCol; attribute vec2 aExt;
uniform mat4 uVP; uniform mediump vec3 uEye; uniform float uJaw; uniform float uPx; uniform mediump float uStyle;
varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec2 vExt; varying float vMx;
void main(){
  vec3 p=aPos, n=aNor; vMx=aPos.x;
  float a=uJaw*aExt.x;
  if(uStyle<0.5 || uStyle>3.5){ float c=cos(a), s=sin(a); vec2 q=p.yz-vec2(-2.5,-1.5);
    p.yz=vec2(-2.5,-1.5)+vec2(q.x*c-q.y*s, q.x*s+q.y*c); n.yz=vec2(n.y*c-n.z*s, n.y*s+n.z*c); }
  vPos=p; vNor=n; vCol=aCol; vExt=aExt;
  gl_Position=uVP*vec4(p,1.0);
  float sz=aExt.y;
  if(uStyle>3.5){ float f=dot(normalize(n),normalize(uEye-p)); vCol.a*= f>0.0 ? 0.35+0.65*f : 0.12; sz=0.085; }
  gl_PointSize=max(1.0, sz*uPx/gl_Position.w);
}`;
const FS = `
precision mediump float;
uniform vec3 uEye; uniform float uStyle; uniform vec3 uTint; uniform float uAlpha; uniform float uCut; uniform float uTime; uniform float uDark;
varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec2 vExt; varying float vMx;
void main(){
  if(uCut>0.5 && vMx>0.0) discard;
  vec3 V=normalize(uEye-vPos); vec3 N=normalize(vNor); float nv=dot(N,V); float back=0.0; if(nv<0.0){ N=-N; nv=-nv; back=1.0; }
  float fres=pow(1.0-nv,2.4);
  if(uStyle<0.5){                      // hologram shell
    float scan=smoothstep(0.86,1.0,sin(vPos.y*4.2-uTime*1.4)*0.5+0.5);
    gl_FragColor=vec4(uTint, uAlpha*(0.03+0.8*fres+0.07*scan));
  } else if(uStyle<1.5){               // glass tube
    float a=uAlpha*(0.2+0.65*fres)+vExt.y*0.4;
    vec3 c=vCol.rgb*(0.8+0.5*fres)+vCol.rgb*vExt.y*0.7;
    gl_FragColor=vec4(c, clamp(a,0.0,1.0));
  } else if(uStyle<2.5){               // lit solid
    float d=dot(N,normalize(vec3(0.35,0.8,0.45)))*0.5+0.5;
    vec3 c=vCol.rgb*(0.3+0.8*d)+vec3(fres*0.22)+vCol.rgb*vExt.y;
    gl_FragColor=vec4(c,1.0);
  } else {                             // point sprites (particles, head point cloud)
    vec2 q=gl_PointCoord-0.5; float r=dot(q,q); if(r>0.25) discard;
    gl_FragColor=vec4(vCol.rgb*uTint, vCol.a*uAlpha*(1.0-r*3.2));
  }
}`;
let prog, U = {}, AT = {}, glOK = false;
function initGL() {
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  for (const n of ['uVP', 'uEye', 'uJaw', 'uPx', 'uStyle', 'uTint', 'uAlpha', 'uCut', 'uTime', 'uDark']) U[n] = gl.getUniformLocation(prog, n);
  for (const n of ['aPos', 'aNor', 'aCol', 'aExt']) { AT[n] = gl.getAttribLocation(prog, n); gl.enableVertexAttribArray(AT[n]); }
}
const STRIDE = 12;
function makeGrid(nu, nv, wrap, dynamic) {
  const g = { nu, nv, wrap, n: nu * nv, data: new Float32Array(nu * nv * STRIDE), dynamic };
  const idx = new Uint16Array((nu - 1) * (nv - 1) * 6); let k = 0;
  for (let v = 0; v < nv - 1; v++) for (let u = 0; u < nu - 1; u++) { const a = v * nu + u, b = a + 1, c = a + nu, d = c + 1; idx[k++] = a; idx[k++] = b; idx[k++] = c; idx[k++] = b; idx[k++] = d; idx[k++] = c; }
  g.count = k; g.vbo = gl.createBuffer(); g.ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  return g;
}
function put(g, i, x, y, z, nx, ny, nz, r, gg, b, a, e0, e1) { const d = g.data, o = i * STRIDE; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = nx; d[o + 4] = ny; d[o + 5] = nz; d[o + 6] = r; d[o + 7] = gg; d[o + 8] = b; d[o + 9] = a; d[o + 10] = e0; d[o + 11] = e1; }
function normals(g) {
  const d = g.data, { nu, nv } = g;
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
    let u0 = u - 1, u1 = u + 1; if (g.wrap) { if (u0 < 0) u0 = nu - 2; if (u1 > nu - 1) u1 = 1; } else { u0 = Math.max(0, u0); u1 = Math.min(nu - 1, u1); }
    const v0 = Math.max(0, v - 1), v1 = Math.min(nv - 1, v + 1);
    const a = (v * nu + u0) * STRIDE, b = (v * nu + u1) * STRIDE, c = (v0 * nu + u) * STRIDE, e = (v1 * nu + u) * STRIDE;
    const ax = d[b] - d[a], ay = d[b + 1] - d[a + 1], az = d[b + 2] - d[a + 2], bx = d[e] - d[c], by = d[e + 1] - d[c + 1], bz = d[e + 2] - d[c + 2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1;
    const o = (v * nu + u) * STRIDE; d[o + 3] = nx / l; d[o + 4] = ny / l; d[o + 5] = nz / l;
  }
}
function upload(g) { gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo); gl.bufferData(gl.ARRAY_BUFFER, g.data, g.dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW); }
function draw(g, points) {
  gl.bindBuffer(gl.ARRAY_BUFFER, g.vbo);
  gl.vertexAttribPointer(AT.aPos, 3, gl.FLOAT, false, 48, 0); gl.vertexAttribPointer(AT.aNor, 3, gl.FLOAT, false, 48, 12);
  gl.vertexAttribPointer(AT.aCol, 4, gl.FLOAT, false, 48, 24); gl.vertexAttribPointer(AT.aExt, 2, gl.FLOAT, false, 48, 40);
  if (points) gl.drawArrays(gl.POINTS, 0, g.n);
  else { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.ibo); gl.drawElements(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0); }
}

/* ---------- anatomy: head shell ---------- */
const HEAD_TAB = [ // y, front z, back z, half width (cm)
  [-24, 5.4, -8.2, 9.6], [-22, 4.3, -7.0, 6.6], [-19, 3.9, -6.3, 5.3], [-15.5, 4.5, -6.0, 4.9], [-13, 4.3, -5.8, 4.8], [-12, 5.3, -5.8, 4.9],
  [-11.2, 7.2, -5.8, 4.7], [-10.2, 8.3, -5.9, 5.0], [-9, 8.5, -6.1, 5.5], [-6.5, 8.9, -6.8, 6.3], [-4.5, 8.9, -7.9, 6.9], [-2, 8.6, -9.3, 7.3], [1, 8.4, -10.1, 7.5], [3.5, 8.8, -10.4, 7.6]];
function crom(p0, p1, p2, p3, t) { return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t); }
function headProfile(y) {
  const T = HEAD_TAB;
  if (y >= 3.5) { const s = Math.sqrt(Math.max(0, 1 - ((y - 3.5) / 8.8) ** 2)); return [8.8 * Math.pow(s, 0.8), -10.4 * s, 7.6 * s]; }
  let i = 0; while (i < T.length - 2 && y > T[i + 1][0]) i++;
  const t = (y - T[i][0]) / (T[i + 1][0] - T[i][0]), a = T[Math.max(0, i - 1)], b = T[i], c = T[i + 1], d = T[Math.min(T.length - 1, i + 2)];
  return [crom(a[1], b[1], c[1], d[1], t), crom(a[2], b[2], c[2], d[2], t), crom(a[3], b[3], c[3], d[3], t)];
}
function faceRelief(x, y) {
  const ax = Math.abs(x), g = (v, s) => Math.exp(-(v / s) * (v / s));
  let f = 0;
  if (y < 1.9 && y > -4.9) { const k = clamp((1.9 - y) / 5.3, 0, 1), h = y > -3.4 ? lerp(0.2, 3.0, k) : 3.0 * smooth(-4.9, -3.4, y); f += h * g(x, lerp(0.7, 1.4, k)); }
  f += 0.55 * g(y - 2.7, 0.9) * Math.exp(-Math.pow(ax / 5.6, 4));                 // brow
  f -= 1.0 * g(ax - 3.1, 1.5) * g(y - 1.0, 0.85);                                  // eye sockets
  f += 0.45 * g(ax - 4.4, 1.8) * g(y + 2.2, 1.7);                                  // cheekbones
  f += 0.55 * g(y + 6.0, 0.45) * g(x, 2.3) + 0.5 * g(y + 7.25, 0.5) * g(x, 2.0);   // lips
  f -= 0.25 * g(y + 8.4, 0.6) * g(x, 2.2);                                         // mentolabial crease
  f += 0.6 * g(y + 10.0, 1.0) * g(x, 2.2);                                         // chin
  return f;
}
let head;
function buildHead() {
  const NU = 120, NV = 132, NV1 = 98; head = makeGrid(NU + 1, NV, true, false);
  for (let v = 0; v < NV; v++) {
    const y = v < NV1 ? lerp(-24, 3.5, v / (NV1 - 1)) : 3.5 + 8.8 * Math.sin((v - NV1 + 1) / (NV - NV1) * Math.PI / 2 * 0.985);
    const [zf, zb, w] = headProfile(y);
    for (let u = 0; u <= NU; u++) {
      const th = u / NU * TAU, c = Math.cos(th), s = Math.sin(th);
      let x = w * s, z = c >= 0 ? zf * c : -zb * c;
      z += faceRelief(x, y) * smooth(0.05, 0.55, c) * smooth(11.5, 6, y);
      const ear = 1.4 * Math.exp(-(((y - 0.2) / 2.4) ** 2) - (((z + 1.6) / 1.4) ** 2)); x += Math.sign(s) * ear * Math.abs(s);
      const wj = smooth(-6.5, -7.7, y) * smooth(-14.5, -11.6, y) * smooth(-4.5, 1.5, z);
      put(head, v * (NU + 1) + u, x, y, z, 0, 0, 1, 1, 1, 1, 1, wj, 1);
    }
  }
  normals(head); upload(head);
}

/* ---------- anatomy: tract centreline (outer wall = pharynx back wall + palate; inner wall = tongue) ---------- */
const TR = { zb: 0.2, yG: -15, L1: 5.0, R: 4.2, L3: 5.2 }; TR.L2 = TR.R * Math.PI / 2; TR.L = TR.L1 + TR.L2 + TR.L3;
function wall(u, o) { // u in 0..1 glottis -> lips; returns outer wall point (y,z) and inner normal (ny,nz)
  const s = u * TR.L;
  if (s <= TR.L1) { o.y = TR.yG + s; o.z = TR.zb; o.ny = 0; o.nz = 1; }
  else if (s <= TR.L1 + TR.L2) { const th = (s - TR.L1) / TR.R, cy = TR.yG + TR.L1, cz = TR.zb + TR.R; o.y = cy + TR.R * Math.sin(th); o.z = cz - TR.R * Math.cos(th); o.ny = -Math.sin(th); o.nz = Math.cos(th); }
  else { o.y = TR.yG + TR.L1 + TR.R - 0.45 * smooth(0.9, 1, u); o.z = TR.zb + TR.R + (s - TR.L1 - TR.L2); o.ny = -1; o.nz = 0; }
}
const NT = 76, NTR = 22, NS = 30, RLAR = 0.8, UV = 0.53; // UV: where the nasal passage leaves the main tube (behind the velum), as a fraction of tract length
const ring = { cy: new Float32Array(NT), cz: new Float32Array(NT), ny: new Float32Array(NT), nz: new Float32Array(NT), rx: new Float32Array(NT), rn: new Float32Array(NT), a: new Float32Array(NT) };
let tube, nasal, foldL, foldR, parts, velum, tongue;
const tmp = { y: 0, z: 0, ny: 0, nz: 0 };
function areaAt(u) { const p = (1 - u) * 15, i = clamp(Math.floor(p), 0, 14), t = p - i, a = D.area; return Math.max(0.02, crom(a[Math.max(0, i - 1)], a[i], a[i + 1], a[Math.min(15, i + 2)], t)); }
function updateTube(time) {
  const T = TH.tractN, H = TH.hotN, AC = TH.accentN;
  // trachea
  for (let i = 0; i < NTR; i++) {
    const y = lerp(-23.6, TR.yG, i / (NTR - 1)), band = (i % 3 === 1) ? 0.22 : 0.0, r = 0.86 - 0.08 * smooth(NTR - 5, NTR - 1, i);
    for (let j = 0; j <= NS; j++) { const ph = j / NS * TAU, c = Math.cos(ph), s = Math.sin(ph); put(tube, i * (NS + 1) + j, r * c, y, TR.zb + RLAR + r * s, c, 0, s, AC[0], AC[1], AC[2], 1, 0, band); }
  }
  for (let i = 0; i < NT; i++) {
    const u = i / (NT - 1); wall(u, tmp);
    const a = areaAt(u); let r = Math.sqrt(a / Math.PI); r = lerp(RLAR, r, smooth(0.03, 0.15, u));
    const ex = lerp(1, 1.45, smooth(0.3, 0.62, u)), rx = r * ex, rn = r / ex;
    const cy = tmp.y + tmp.ny * rn, cz = tmp.z + tmp.nz * rn;
    ring.cy[i] = cy; ring.cz[i] = cz; ring.ny[i] = tmp.ny; ring.nz[i] = tmp.nz; ring.rx[i] = rx; ring.rn[i] = rn; ring.a[i] = a;
    const blocked = D.nas * smooth(UV - 0.02, UV + 0.06, u), DMc = TH.dimN, hot = smooth(1.1, 0.22, a) * smooth(0.1, 0.2, u) * (1 - blocked);
    const cr = lerp(lerp(T[0], H[0], hot), DMc[0], blocked * 0.9), cg = lerp(lerp(T[1], H[1], hot), DMc[1], blocked * 0.9), cb = lerp(lerp(T[2], H[2], hot), DMc[2], blocked * 0.9);
    const pulse = (D.amp * Math.pow(Math.max(0, Math.cos(TAU * 1.15 * u - D.phase + 2.2)), 6) * 0.8 + (i >= NT - 3 ? 0.3 : 0)) * (1 - blocked) + D.fr * hot * (0.4 + 0.4 * Math.sin(time * 40 + i)) + hot * 0.25;
    for (let j = 0; j <= NS; j++) {
      const ph = j / NS * TAU, c = Math.cos(ph), s = Math.sin(ph);
      let nx = c / rx, ny = tmp.ny * s / rn, nz = tmp.nz * s / rn; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const tongue = s > 0 ? s * smooth(0.25, 0.5, u) * 0.18 : 0;                // tint the tongue side slightly warmer
      put(tube, (NTR + i) * (NS + 1) + j, rx * c, cy + tmp.ny * rn * s, cz + tmp.nz * rn * s, nx, ny, nz, lerp(cr, H[0], tongue), lerp(cg, H[1], tongue), lerp(cb, H[2], tongue), 1, 0, pulse);
    }
  }
  upload(tube);
}
const NNR = 40, NNS = 20; // UV: where the nasal passage leaves the main tube (velum), as a fraction of tract length
const nring = { cy: new Float32Array(NNR), cz: new Float32Array(NNR), ny: new Float32Array(NNR), nz: new Float32Array(NNR), r: new Float32Array(NNR), ty: 0, tz: 1 };
function buildNasal() {
  const P = [[-6.6, 1.5], [-4.6, 2.4], [-3.1, 4.4], [-2.9, 6.8], [-3.5, 9.0], [-4.3, 10.4]]; nasal = makeGrid(NNS + 1, NNR, true, true);
  const pt = t => { const p = t * (P.length - 1), i = clamp(Math.floor(p), 0, P.length - 2), f = p - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(P.length - 1, i + 2)]; return [crom(a[0], b[0], c[0], d[0], f), crom(a[1], b[1], c[1], d[1], f)]; };
  for (let i = 0; i < NNR; i++) {
    const t = i / (NNR - 1), p = pt(t), q = pt(Math.min(1, t + 0.01)), q0 = pt(Math.max(0, t - 0.01));
    let ty = q[0] - q0[0], tz = q[1] - q0[1]; const l = Math.hypot(ty, tz); ty /= l; tz /= l;
    nring.cy[i] = p[0]; nring.cz[i] = p[1]; nring.ny[i] = -tz; nring.nz[i] = ty; nring.r[i] = 0.35 + 0.6 * Math.sin(Math.PI * t) ** 0.8; nring.ty = ty; nring.tz = tz;
  }
}
function updateNasal() { // the velum end of the passage opens with the nasal score; the passage lights up when sound goes through the nose
  const T = TH.tractN, Dm = TH.dimN, n = D.nas, cr = lerp(Dm[0], T[0], n), cg = lerp(Dm[1], T[1], n), cb = lerp(Dm[2], T[2], n);
  for (let i = 0; i < NNR; i++) {
    const t = i / (NNR - 1), r = nring.r[i] * lerp(lerp(0.1, 1, n), 1, smooth(0.04, 0.32, t));
    const pulse = n * (0.22 + 0.7 * D.amp * Math.pow(Math.max(0, Math.cos(TAU * 1.15 * (UV + t * 0.65) - D.phase + 2.2)), 6));
    for (let j = 0; j <= NNS; j++) { const ph = j / NNS * TAU, c = Math.cos(ph), sn = Math.sin(ph); put(nasal, i * (NNS + 1) + j, r * 1.25 * c, nring.cy[i] + nring.ny[i] * r * sn, nring.cz[i] + nring.nz[i] * r * sn, c, nring.ny[i] * sn, nring.nz[i] * sn, cr, cg, cb, 1, 0, pulse); }
  }
  upload(nasal);
}

/* ---------- tongue: a solid body whose upper surface is the lower wall of the airway, so it follows the estimated tube shape.
   Its root is the front wall of the pharynx, its body fills the inside of the bend, its tip ends behind the teeth. ---------- */
const TG = { i0: 8, i1: 70, NC: 18, fy: -11.0, fz: 4.7 };
function updateTongue() {
  const n = TG.i1 - TG.i0 + 1, base = TH.dark ? [0.82, 0.36, 0.45] : [0.86, 0.43, 0.5], H = TH.hotN;
  for (let k = 0; k < n; k++) {
    const i = TG.i0 + k, u = i / (NT - 1), ty = ring.cy[i] + ring.ny[i] * ring.rn[i], tz = ring.cz[i] + ring.nz[i] * ring.rn[i];
    const body = smooth(0.08, 0.26, u) * smooth(0.96, 0.7, u);
    const by = lerp(ty + ring.ny[i] * 0.55, lerp(ty, TG.fy, 0.68), body), bz = lerp(tz + ring.nz[i] * 0.55, lerp(tz, TG.fz, 0.68), body);
    const e0 = Math.min(1, k / 3), e1 = Math.min(1, (n - 1 - k) / 3), cap = Math.sqrt(1 - (1 - e0) ** 2) * Math.sqrt(1 - (1 - e1) ** 2);
    const w = lerp(0.8, 1.9, smooth(0.08, 0.38, u)) * lerp(1, 0.62, smooth(0.76, 0.94, u)) * (0.12 + 0.88 * cap), my = (ty + by) / 2, mz = (tz + bz) / 2;
    const touch = smooth(0.5, 0.06, ring.a[i]) * smooth(0.14, 0.24, u), cr = lerp(base[0], H[0], touch * 0.45), cg = lerp(base[1], H[1], touch * 0.45), cb = lerp(base[2], H[2], touch * 0.45);
    for (let j = 0; j <= TG.NC; j++) {
      const ph = j / TG.NC * TAU, c = Math.cos(ph), sn = Math.sin(ph), t = (1 - sn) / 2, sq = Math.sign(c) * Math.pow(Math.abs(c), 0.8);
      const y = lerp(ty, by, t), z = lerp(tz, bz, t), sh = 0.25 + 0.75 * cap;
      put(tongue, k * (TG.NC + 1) + j, w * sq, my + (y - my) * sh + (ty - my) * (1 - sh), mz + (z - mz) * sh + (tz - mz) * (1 - sh), 0, 1, 0, cr, cg, cb, 1, 0, touch * 0.3);
    }
  }
  normals(tongue); upload(tongue);
}

/* ---------- velum: a flap hinged at the back of the hard palate. Raised it seals the nose; lowered it opens the nasal port ---------- */
const VEL = { NU: 7, NV: 12, th0: 1.5, th1: 0.72 };
function updateVelum() {
  const cy = TR.yG + TR.L1, cz = TR.zb + TR.R, a = -0.5 * D.nas, ca = Math.cos(a), sa = Math.sin(a), base = TH.dark ? [0.85, 0.5, 0.56] : [0.86, 0.5, 0.55];
  const hy = cy + TR.R * Math.sin(VEL.th0), hz = cz - TR.R * Math.cos(VEL.th0);
  for (let j = 0; j < VEL.NV; j++) {
    const th = lerp(VEL.th0, VEL.th1, j / (VEL.NV - 1)), off = 0.1 + 0.1 * Math.sin(Math.PI * j / (VEL.NV - 1));
    const py = cy + (TR.R - off) * Math.sin(th) - hy, pz = cz - (TR.R - off) * Math.cos(th) - hz, y = hy + py * ca - pz * sa, z = hz + py * sa + pz * ca;
    for (let i = 0; i < VEL.NU; i++) { const x = lerp(-0.8, 0.8, i / (VEL.NU - 1)) * (1 - 0.35 * (j / (VEL.NV - 1)) ** 2), bow = 0.12 * (1 - (x / 0.8) ** 2); put(velum, j * VEL.NU + i, x, y - bow * 0.4, z + bow * 0.3, 0, 1, 0, base[0], base[1], base[2], 1, 0, 0.25 * D.nas); }
  }
  normals(velum); upload(velum);
}

/* ---------- vocal fold model (shared by the 3D folds and the scope view) ---------- */
const FOLD = { zA: TR.zb + RLAR + 0.74, zP: TR.zb + RLAR - 0.6, NL: 24, NC: 8 };
const gapOut = [0, 0];
function foldGap(t, phase, amp, abd) { // half-gap (cm) of upper and lower fold margins at position t (0 anterior .. 1 posterior)
  const ab = abd * 0.55 * t + 0.004, env = Math.pow(Math.sin(Math.PI * (0.06 + 0.86 * t)), 0.8) * amp * 0.11, k = 1.1 * t;
  gapOut[0] = Math.max(0.004, ab + env * (Math.sin(phase - k - 1.15) + 0.3));
  gapOut[1] = Math.max(0.004, ab + env * (Math.sin(phase - k) + 0.3));
  return gapOut;
}
function updateFolds() {
  const zc = TR.zb + RLAR, yG = TR.yG, base = TH.dark ? [0.74, 0.66, 0.64] : [0.93, 0.76, 0.74];
  for (let side = 0; side < 2; side++) {
    const g = side ? foldR : foldL, sg = side ? 1 : -1;
    for (let i = 0; i < FOLD.NL; i++) {
      const t = i / (FOLD.NL - 1), z = lerp(FOLD.zA, FOLD.zP, t), xl = Math.sqrt(Math.max(0.02, RLAR * RLAR - (z - zc) * (z - zc))) * 0.99;
      const gp = foldGap(t, D.phase, D.amp, D.abd), gu = Math.min(gp[0], xl - 0.02), gl2 = Math.min(gp[1], xl - 0.02);
      const xs = [xl, lerp(xl, gu, 0.55), gu + 0.03, gu, lerp(gu, gl2, 0.5), gl2, lerp(gl2, xl, 0.5), xl], ys = [0.14, 0.09, 0.03, -0.06, -0.2, -0.36, -0.62, -0.98];
      for (let j = 0; j < FOLD.NC; j++) { const edge = j >= 2 && j <= 5 ? 1 : 0.78; put(g, i * FOLD.NC + j, sg * xs[j], yG + ys[j], z, 0, 1, 0, base[0] * edge, base[1] * edge, base[2] * edge, 1, 0, 0); }
    }
    normals(g); upload(g);
  }
}

/* ---------- airflow particles ---------- */
const NP = 260, pu = new Float32Array(NP), pa = new Float32Array(NP), pr = new Float32Array(NP), ps = new Float32Array(NP), pn = new Uint8Array(NP), pw = new Float32Array(NP);
function initParts() { parts = { n: NP, data: new Float32Array(NP * STRIDE), vbo: gl.createBuffer(), dynamic: true }; for (let i = 0; i < NP; i++) { pu[i] = Math.random() * 1.7 - 0.45; pa[i] = Math.random() * TAU; pr[i] = Math.sqrt(Math.random()) * 0.8; ps[i] = 0.6 + Math.random() * 0.8; } }
function updateParts(dt, time) {
  const flow = (0.12 + 1.1 * D.lev) * dt, src = TH.sourceN, tr = TH.dark ? [1, 1, 1] : TH.inkN;
  for (let i = 0; i < NP; i++) {
    const c = Math.cos(pa[i]), s = Math.sin(pa[i]); let x, y, z, al = 0.25 + 0.75 * D.lev, u;
    if (pn[i]) { // travelling through the nose
      pw[i] += flow * ps[i] * 1.5; u = UV + pw[i] * 0.65;
      if (pw[i] > 1.3) { pn[i] = 0; pu[i] = -0.45; pa[i] = Math.random() * TAU; pr[i] = Math.sqrt(Math.random()) * 0.8; }
      if (pw[i] <= 1) { const k = Math.min(NNR - 1, Math.round(pw[i] * (NNR - 1))), r = nring.r[k] * pr[i]; x = r * 1.25 * c; y = nring.cy[k] + nring.ny[k] * r * s; z = nring.cz[k] + nring.nz[k] * r * s; }
      else { const k = NNR - 1, d = (pw[i] - 1) * 12, r = nring.r[k] * pr[i] * (1 + d * 0.6); x = r * 1.25 * c; y = nring.cy[k] + nring.ty * d + nring.ny[k] * r * s; z = nring.cz[k] + nring.tz * d + nring.nz[k] * r * s; al *= Math.max(0, 1 - (pw[i] - 1) / 0.3); }
      al *= 1.2;
    } else {
      const before = pu[i];
      pu[i] += flow * ps[i] * (pu[i] > 1 ? 1.6 : 1) * (pu[i] > UV ? 1 - 0.8 * D.nas : 1);
      if (before < UV && pu[i] >= UV && Math.random() < D.nas * 0.95) { pn[i] = 1; pw[i] = 0; }
      if (pu[i] > 1.25) { pu[i] = -0.45; pa[i] = Math.random() * TAU; pr[i] = Math.sqrt(Math.random()) * 0.8; }
      u = pu[i];
      if (u < 0) { y = TR.yG + u / 0.45 * 8.6; x = 0.8 * pr[i] * c; z = TR.zb + RLAR + 0.8 * pr[i] * s; al *= 0.5; }
      else if (u <= 1) { const f = u * (NT - 1), k = Math.min(NT - 1, Math.round(f)); x = ring.rx[k] * pr[i] * c; y = ring.cy[k] + ring.ny[k] * ring.rn[k] * pr[i] * s; z = ring.cz[k] + ring.nz[k] * ring.rn[k] * pr[i] * s; }
      else { const k = NT - 1, d = (u - 1) * 16, sp = 1 + d * 0.55; x = ring.rx[k] * pr[i] * c * sp; y = ring.cy[k] + ring.rn[k] * pr[i] * s * sp; z = ring.cz[k] + d; al *= 1 - (u - 1) / 0.25; }
      if (u > UV) al *= 1 - 0.75 * D.nas; // mouth is blocked during a nasal
    }
    const pulse = D.amp * Math.pow(Math.max(0, Math.cos(TAU * 1.15 * Math.max(0, u) - D.phase + 2.2)), 4), fl = D.fr * (0.5 + 0.5 * Math.sin(time * 50 + i * 7));
    const m = smooth(0, 0.6, u), br = clamp(0.3 + pulse + fl, 0, 1.3);
    put(parts, i, x, y, z, 0, 0, 1, lerp(src[0], tr[0], m), lerp(src[1], tr[1], m), lerp(src[2], tr[2], m), al * br * 0.85, 0, 0.11 + 0.09 * pulse);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, parts.vbo); gl.bufferData(gl.ARRAY_BUFFER, parts.data, gl.DYNAMIC_DRAW);
}

/* ---------- camera ---------- */
const CAMS = { head: { yaw: 1.08, pitch: 0.08, dist: 76, t: [0, -5.2, 0.5] }, profile: { yaw: Math.PI / 2, pitch: 0, dist: 72, t: [0, -5.5, 0.5] }, larynx: { yaw: Math.PI - 0.25, pitch: 1.0, dist: 12, t: [0, -14.8, 1.0] } };
const cam = JSON.parse(JSON.stringify(CAMS.head)), goal = JSON.parse(JSON.stringify(CAMS.head));
let VP = null, eye = [0, 0, 0];
function markCamera(name) {
  for (const b of $$('[data-cam]')) b.setAttribute('aria-pressed', b.dataset.cam === name);
}
function setCam(name) { markCamera(name); const c = CAMS[name]; goal.yaw = c.yaw; goal.pitch = c.pitch; goal.dist = c.dist; goal.t = c.t.slice(); }
const LABELS = [['lips', 0, -6.9, 10.3], ['tongue', 0, -9.3, 5.2], ['palate', 0, -5.3, 7.4], ['velum', 0, -6.2, 2.4], ['nasalCavity', 0, -2.6, 5.6], ['pharynx', 0, -11.2, 0.5], ['vocalFolds', 0, -15, 1.9], ['trachea', 0, -20.5, 1.9]];
function buildLabels() {
  const box = $('#labels');
  for (const label of LABELS) {
    const node = document.createElement('div'), caption = document.createElement('span');
    node.className = 'lbl';
    caption.dataset.i18n = label[0];
    node.append(document.createElement('i'), caption);
    box.appendChild(node);
    label[4] = node;
  }
}

/* ---------- frame render ---------- */
function renderGL(dt, time) {
  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(glc.clientWidth * dpr), h = Math.round(glc.clientHeight * dpr);
  if (!w || !h) return;
  if (glc.width !== w || glc.height !== h) { glc.width = w; glc.height = h; }
  const k = 1 - Math.exp(-dt * 9);
  cam.yaw += (goal.yaw - cam.yaw) * k; cam.pitch += (goal.pitch - cam.pitch) * k; cam.dist += (goal.dist - cam.dist) * k; for (let i = 0; i < 3; i++) cam.t[i] += (goal.t[i] - cam.t[i]) * k;
  const cp = Math.cos(cam.pitch); eye = [cam.t[0] + cam.dist * Math.sin(cam.yaw) * cp, cam.t[1] + cam.dist * Math.sin(cam.pitch), cam.t[2] + cam.dist * Math.cos(cam.yaw) * cp];
  const fov = 0.52; VP = mul(persp(fov, w / h, 0.5, 400), lookAt(eye, cam.t));
  gl.viewport(0, 0, w, h); const bg = TH.stageN; gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(U.uVP, false, VP); gl.uniform3fv(U.uEye, eye); gl.uniform1f(U.uTime, time); gl.uniform1f(U.uPx, h / (2 * Math.tan(fov / 2))); gl.uniform1f(U.uDark, TH.dark ? 1 : 0);
  const cut = S.mode === 'cut' ? 1 : 0, zoomIn = smooth(40, 16, cam.dist);

  updateTube(time); updateTongue(); updateNasal(); updateVelum(); updateFolds(); updateParts(dt, time);
  // solids
  gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.uniform1f(U.uStyle, 2); gl.uniform1f(U.uCut, 0); gl.uniform1f(U.uJaw, 0); gl.uniform1f(U.uAlpha, 1); gl.uniform3f(U.uTint, 1, 1, 1);
  draw(foldL); draw(foldR); draw(velum);
  gl.uniform1f(U.uCut, cut); draw(tongue); gl.uniform1f(U.uCut, 0);
  // translucent passes
  gl.enable(gl.BLEND); gl.depthMask(false);
  if (TH.dark) gl.blendFunc(gl.SRC_ALPHA, gl.ONE); else gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  if (S.mode !== 'tract') {
    gl.disable(gl.DEPTH_TEST);
    gl.uniform1f(U.uCut, cut); gl.uniform1f(U.uJaw, D.jaw * 0.2); gl.uniform3fv(U.uTint, TH.accentN);
    gl.uniform1f(U.uStyle, 0); gl.uniform1f(U.uAlpha, (TH.dark ? 0.5 : 0.42) * (1 - 0.6 * zoomIn)); draw(head);
    gl.uniform1f(U.uStyle, 4); gl.uniform1f(U.uAlpha, (TH.dark ? 0.5 : 0.55) * (1 - 0.7 * zoomIn)); draw(head, true);
    gl.enable(gl.DEPTH_TEST);
  }
  gl.uniform1f(U.uJaw, 0); gl.uniform1f(U.uCut, cut);
  gl.uniform1f(U.uStyle, 1); gl.uniform1f(U.uAlpha, lerp(0.4, 0.85, D.nas)); draw(nasal);
  gl.uniform1f(U.uStyle, 1); gl.uniform1f(U.uAlpha, (TH.dark ? 0.75 : 0.9) * (1 - 0.45 * zoomIn)); draw(tube);
  gl.uniform1f(U.uCut, 0); gl.uniform1f(U.uStyle, 3); gl.uniform3f(U.uTint, 1, 1, 1); gl.uniform1f(U.uAlpha, 1); draw(parts, true);

  // labels
  const lw = glc.clientWidth, lh = glc.clientHeight;
  for (const l of LABELS) {
    const el = l[4]; if (!S.labels) { el.style.display = 'none'; continue; }
    const x = l[1], y = l[2], z = l[3], cw = VP[3] * x + VP[7] * y + VP[11] * z + VP[15];
    const sx = (VP[0] * x + VP[4] * y + VP[8] * z + VP[12]) / cw, sy = (VP[1] * x + VP[5] * y + VP[9] * z + VP[13]) / cw;
    if (cw <= 0 || Math.abs(sx) > 1 || Math.abs(sy) > 1) { el.style.display = 'none'; continue; }
    el.style.display = ''; el.style.transform = `translate(${((sx * 0.5 + 0.5) * lw - 3).toFixed(1)}px,${((0.5 - sy * 0.5) * lh - 8).toFixed(1)}px)`;
  }
}

/* ================= signal -> display state ================= */
const cur = { f: 0, f0: 0, voiced: 0, level: -120, F: [0, 0, 0, 0], nasal: 0, place: [0, 0, 0] };
function updateState(t, dt) {
  const A = S.A; if (!A) return;
  const fp = clamp(t / A.hop, 0, A.nF - 1), f = Math.round(fp), i0 = Math.floor(fp), i1 = Math.min(A.nF - 1, i0 + 1), fr = fp - i0;
  cur.f = f; cur.level = A.level[f]; cur.voiced = A.voiced[f]; cur.f0 = A.voiced[i0] && A.voiced[i1] ? lerp(A.f0[i0], A.f0[i1], fr) : A.f0[f];
  for (let j = 0; j < 4; j++) cur.F[j] = A.formants[f * 4 + j];
  const lev = smooth(-46, -6, cur.level), gate = smooth(0.04, 0.3, lev), speech = lev > 0.06;
  const kA = 1 - Math.exp(-dt / 0.035), kS = 1 - Math.exp(-dt / 0.06), kF = 1 - Math.exp(-dt / 0.025);
  const nz = smooth(0.4, 0.6, lerp(A.nasal[i0], A.nasal[i1], fr));
  if (A.nasal[f] > 0.5) { const p0 = A.place[f * 3], p1 = A.place[f * 3 + 1], p2 = A.place[f * 3 + 2]; D.pl = p0 >= p1 ? (p0 >= p2 ? 0 : 2) : (p1 >= p2 ? 1 : 2); D.plc = Math.max(p0, p1, p2); }
  const NS_ = NASAL_SHAPES[D.pl];
  for (let j = 0; j < 16; j++) { const est = lerp(lerp(A.area[i0 * 16 + j], A.area[i1 * 16 + j], fr), NS_[j], nz); D.area[j] += (lerp(REST[j], est, gate) - D.area[j]) * kA; }
  D.lev += (lev - D.lev) * kF;
  const jawT = gate * (cur.voiced ? clamp((cur.F[0] - 260) / 480, 0.08, 1) : 0.15) * (1 - nz) + gate * nz * (D.pl === 0 ? 0 : 0.16); // lips shut for m, slightly open for n and ng
  D.jaw += (jawT - D.jaw) * kS;
  D.abd += ((cur.voiced ? 0.03 : speech ? 0.5 : 0.85) - D.abd) * kS;
  D.amp += ((cur.voiced ? 0.45 + 0.55 * lev : 0) - D.amp) * kF;
  D.fr += ((!cur.voiced && speech ? lev : 0) - D.fr) * kF;
  cur.nasal = lerp(A.nasal[i0], A.nasal[i1], fr); for (let c = 0; c < 3; c++) cur.place[c] = A.place[f * 3 + c];
  D.nas += (nz - D.nas) * (nz > D.nas ? 1 - Math.exp(-dt / 0.02) : 1 - Math.exp(-dt / 0.11)); // quick to open, slower to close, so short nasals are still seen
  if (cur.voiced) D.f0 = cur.f0;
  D.phase = (D.phase + TAU * (D.f0 || 120) / S.strobe * dt) % TAU;
}

/* ================= 2D scopes ================= */
function fit(c) { const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr); let ch = false; if (c.width !== w || c.height !== h) { c.width = w; c.height = h; ch = true; } const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g, w: c.clientWidth, h: c.clientHeight, ch, dpr }; }
function alpha(c, a) { return `rgba(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)},${a})`; }

/* --- timeline: waveform + spectrogram --- */
const cT = $('#cTime'), layer = document.createElement('canvas'), sg = document.createElement('canvas');
function buildSpectrogram() {
  const A = S.A; if (!A) return; sg.width = A.nF; sg.height = A.nb;
  const g = sg.getContext('2d'), im = g.createImageData(A.nF, A.nb), d = im.data;
  const st = TH.dark ? [[0, 6, 9, 13], [.3, 18, 44, 104], [.6, 36, 160, 184], [.84, 255, 196, 108], [1, 255, 250, 236]] : [[0, 232, 236, 241], [.35, 158, 190, 226], [.7, 44, 92, 186], [1, 14, 18, 46]];
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) { const v = i / 255; let k = 0; while (k < st.length - 2 && v > st[k + 1][0]) k++; const a = st[k], b = st[k + 1], t = clamp((v - a[0]) / (b[0] - a[0]), 0, 1); for (let c = 0; c < 3; c++) lut[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * t; }
  for (let f = 0; f < A.nF; f++) for (let b = 0; b < A.nb; b++) { const v = clamp((A.spec[f * A.nb + b] - (A.top - 72)) / 72, 0, 1) * 255 | 0, o = ((A.nb - 1 - b) * A.nF + f) * 4; d[o] = lut[v * 3]; d[o + 1] = lut[v * 3 + 1]; d[o + 2] = lut[v * 3 + 2]; d[o + 3] = 255; }
  g.putImageData(im, 0, 0); S.dirty = true;
}
const WAVE_FR = 0.4, FMAX_SG = 6000;
function drawLayer(w, h, dpr) {
  const A = S.A; layer.width = Math.round(w * dpr); layer.height = Math.round(h * dpr); const g = layer.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = TH.stage; g.fillRect(0, 0, w, h); if (!A) return;
  const hw = Math.round(h * WAVE_FR), hs = h - hw, span = S.v1 - S.v0, x2t = x => S.v0 + x / w * span, t2x = t => (t - S.v0) / span * w;
  // voicing ribbon + waveform
  g.fillStyle = alpha(TH.sourceN, 0.16);
  for (let x = 0; x < w; x++) { const f = clamp(Math.round(x2t(x + 0.5) / A.hop), 0, A.nF - 1); if (A.voiced[f]) g.fillRect(x, 0, 1, hw); }
  g.fillStyle = TH.tract;
  for (let x = 0; x < w; x++) { const f = clamp(Math.round(x2t(x + 0.5) / A.hop), 0, A.nF - 1); if (A.nasal[f] > 0.5) g.fillRect(x, hw - 6, 1, 6); }
  g.fillStyle = TH.ink; const x0s = A.x, mid = hw / 2, amp = hw / 2 - 3;
  let pk = 0.05; for (let i = 0; i < x0s.length; i += 16) { const v = Math.abs(x0s[i]); if (v > pk) pk = v; }
  for (let x = 0; x < w; x++) {
    let a = Math.floor(x2t(x) * A.fs), b = Math.floor(x2t(x + 1) * A.fs); a = clamp(a, 0, x0s.length - 1); b = clamp(Math.max(b, a + 1), 0, x0s.length);
    let lo = 1, hi = -1; const step = Math.max(1, (b - a) >> 8); for (let i = a; i < b; i += step) { const v = x0s[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi < lo) continue; g.fillRect(x, mid - hi / pk * amp, 1, Math.max(1, (hi - lo) / pk * amp));
  }
  // spectrogram
  const sx = S.v0 / S.dur * (A.nF - 1), sw = Math.max(1, span / S.dur * (A.nF - 1)), rows = Math.round(FMAX_SG / (A.fs / 2) * (A.nb - 1));
  g.imageSmoothingEnabled = true; g.drawImage(sg, sx, A.nb - 1 - rows, sw, rows, 0, hw, w, hs);
  // formant dots + F0 track
  const stepF = Math.max(1, Math.floor(span / A.hop / w));
  g.fillStyle = TH.hot;
  for (let f = Math.max(0, Math.floor(S.v0 / A.hop)); f < Math.min(A.nF, S.v1 / A.hop); f += stepF) { if (!A.voiced[f]) continue; const x = t2x(f * A.hop); for (let j = 0; j < 3; j++) { const fz = A.formants[f * 4 + j]; if (fz > 0 && fz < FMAX_SG) g.fillRect(x - 0.8, hw + hs * (1 - fz / FMAX_SG) - 0.8, 1.8, 1.8); } }
  g.strokeStyle = TH.source; g.lineWidth = 2; g.beginPath(); let pen = false;
  for (let f = Math.max(0, Math.floor(S.v0 / A.hop)); f < Math.min(A.nF, S.v1 / A.hop + 1); f += stepF) { if (!A.voiced[f]) { pen = false; continue; } const x = t2x(f * A.hop), y = hw + hs * (1 - clamp((A.f0[f] - 50) / 350, 0, 1)); if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }
  g.stroke();
  // axes
  g.strokeStyle = TH.line; g.lineWidth = 1; g.beginPath(); g.moveTo(0, hw + 0.5); g.lineTo(w, hw + 0.5); g.stroke();
  g.font = TH.mono; g.fillStyle = TH.dim; g.textBaseline = 'top';
  const steps = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5]; let st = steps.find(s => span / s <= w / 70) || 5;
  for (let t = Math.ceil(S.v0 / st) * st; t < S.v1; t += st) { const x = t2x(t); g.fillStyle = alpha(TH.dimN, 0.35); g.fillRect(x, 0, 1, 5); g.fillStyle = TH.dim; g.fillText(number(t, st < 0.1 ? 2 : st < 1 ? 1 : 0) + ' s', x + 3, 2); }
  const lab = (txt, y, col, right) => { g.font = TH.mono; const tw = g.measureText(txt).width + 6, x = right ? w - tw - 3 : 3; g.fillStyle = alpha(TH.stageN, 0.72); g.fillRect(x, y - 1, tw, 13); g.fillStyle = col; g.fillText(txt, x + 3, y + 1); };
  for (const kz of [2, 4]) { const y = hw + hs * (1 - kz * 1000 / FMAX_SG); g.fillStyle = alpha(TH.dimN, 0.25); g.fillRect(0, y, w, 1); lab(kz + ' kHz', y + 2, TH.ink); }
  lab('F0 50–400 Hz', hw + 3, TH.source, true); lab(text('formants'), hw + 17, TH.hot, true); lab(text('waveformKey'), hw - 21, TH.dim, true);
}
function drawTimeline(t) {
  const { g, w, h, ch, dpr } = fit(cT); if (!w) return;
  if (ch || S.dirty) { drawLayer(w, h, dpr); S.dirty = false; }
  g.drawImage(layer, 0, 0, w, h);
  const span = S.v1 - S.v0, x = (t - S.v0) / span * w;
  if (S.hover >= 0) { g.fillStyle = alpha(TH.inkN, 0.3); g.fillRect(S.hover, 0, 1, h); }
  g.fillStyle = alpha(TH.accentN, 0.14); g.fillRect(x - 6, 0, 12, h);
  g.fillStyle = TH.accent; g.fillRect(x - 1, 0, 2, h); g.beginPath(); g.moveTo(x - 6, 0); g.lineTo(x + 6, 0); g.lineTo(x, 8); g.fill();
}

/* --- spectrum: source x filter --- */
function drawSpectrum() {
  const { g, w, h } = fit($('#cSpec')), A = S.A; g.clearRect(0, 0, w, h); if (!A || !w) return;
  const L = 30, B = 15, pw = w - L - 6, ph = h - B - 4, FM = 8000, top = A.top, rng = 80, f = cur.f, nb = A.nb;
  const X = hz => L + hz / FM * pw, Y = db => 4 + clamp((top - db) / rng, 0, 1) * ph;
  g.font = TH.mono; g.textBaseline = 'middle'; g.lineWidth = 1;
  for (let d = 0; d <= rng; d += 20) { const y = Y(top - d); g.fillStyle = alpha(TH.dimN, 0.18); g.fillRect(L, y, pw, 1); g.fillStyle = TH.dim; g.textAlign = 'right'; g.fillText(-d, L - 4, y); }
  g.textAlign = 'center'; g.textBaseline = 'top';
  for (let k = 0; k <= 8; k += 2) { const x = X(k * 1000); g.fillStyle = alpha(TH.dimN, 0.18); g.fillRect(x, 4, 1, ph); g.fillStyle = TH.dim; g.fillText(k ? k + 'k' : '0 Hz', x + (k ? 0 : 8), 4 + ph + 3); }
  // harmonics of F0 (the source)
  if (cur.voiced && cur.f0 > 0) { g.fillStyle = alpha(TH.sourceN, 0.5); for (let k = 1; k * cur.f0 < FM && k < 90; k++) g.fillRect(X(k * cur.f0), 4 + ph - 7, 1, 7); }
  // signal spectrum
  g.beginPath(); g.moveTo(L, 4 + ph); for (let b = 0; b < nb; b++) g.lineTo(X(b * FM / (nb - 1)), Y(A.spec[f * nb + b])); g.lineTo(L + pw, 4 + ph); g.closePath();
  g.fillStyle = alpha(TH.dimN, 0.2); g.fill(); g.strokeStyle = alpha(TH.dimN, 0.9); g.stroke();
  // LPC envelope (the filter)
  g.beginPath(); for (let b = 0; b < nb; b++) { const x = X(b * FM / (nb - 1)), y = Y(A.env[f * nb + b]); b ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.strokeStyle = TH.tract; g.lineWidth = 2.2; g.stroke();
  // formants
  g.textBaseline = 'top'; g.textAlign = 'left';
  if (cur.level > -45) for (let j = 0; j < 3; j++) { const fz = cur.F[j]; if (!fz) continue; const x = X(fz), b = Math.round(fz / FM * (nb - 1)), y = Y(A.env[f * nb + b]); g.fillStyle = alpha(TH.hotN, 0.55); g.fillRect(x, y, 1, 4 + ph - y); g.fillStyle = TH.hot; g.beginPath(); g.arc(x + 0.5, y, 3, 0, TAU); g.fill(); g.fillText('F' + (j + 1), x + 5, Math.max(4, y - 12)); }
}

/* --- vocal folds from above + one glottal cycle --- */
function drawGlottis() {
  const { g, w, h } = fit($('#cGlot')); g.clearRect(0, 0, w, h); if (!w) return;
  const stripH = Math.min(46, h * 0.24), R = Math.max(20, Math.min(w * 0.5 - 60, (h - stripH - 12) / 2)), cx = w / 2, cy = (h - stripH) / 2;
  g.save(); g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.clip();
  let gr = g.createRadialGradient(cx, cy - R * 0.1, R * 0.1, cx, cy, R); gr.addColorStop(0, '#c9626c'); gr.addColorStop(1, '#6d2733'); g.fillStyle = gr; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  const yA = cy - R * 0.66, yP = cy + R * 0.52, sc = (yP - yA) / 1.34 * 1.5, N = 28, up = [], lo = [];
  for (let i = 0; i <= N; i++) { const t = i / N, gp = foldGap(t, D.phase, D.amp, D.abd); up.push(gp[0] * sc); lo.push(gp[1] * sc); }
  const yy = i => lerp(yA, yP, i / N), latW = i => R * (0.1 + 0.3 * Math.sin(Math.PI * (0.06 + 0.8 * i / N)));
  for (const sgn of [-1, 1]) {
    // false fold shadow, then the true fold
    g.beginPath(); g.moveTo(cx, yA - 2); for (let i = 0; i <= N; i++) g.lineTo(cx + sgn * (up[i] + latW(i)), yy(i)); g.lineTo(cx + sgn * up[N], yP + R * 0.12); for (let i = N; i >= 0; i--) g.lineTo(cx + sgn * up[i], yy(i)); g.closePath();
    gr = g.createLinearGradient(cx, 0, cx + sgn * R * 0.6, 0); gr.addColorStop(0, '#f6efe8'); gr.addColorStop(1, '#d6b9b4'); g.fillStyle = gr; g.fill();
    // lower margin showing under the upper one (mucosal wave)
    g.beginPath(); g.moveTo(cx, yA); for (let i = 0; i <= N; i++) g.lineTo(cx + sgn * up[i], yy(i)); for (let i = N; i >= 0; i--) g.lineTo(cx + sgn * Math.min(up[i], lo[i]), yy(i)); g.closePath(); g.fillStyle = '#c9a39d'; g.fill();
    g.beginPath(); g.ellipse(cx + sgn * R * 0.72, cy - R * 0.05, R * 0.34, R * 0.8, sgn * 0.16, 0, TAU); g.fillStyle = 'rgba(150,62,74,.92)'; g.fill();
  }
  // glottis (airway)
  g.beginPath(); g.moveTo(cx, yA); for (let i = 0; i <= N; i++) g.lineTo(cx + Math.min(up[i], lo[i]), yy(i)); g.lineTo(cx, yP + R * 0.1); for (let i = N; i >= 0; i--) g.lineTo(cx - Math.min(up[i], lo[i]), yy(i)); g.closePath(); g.fillStyle = '#16040a'; g.fill();
  for (const sgn of [-1, 1]) { g.beginPath(); g.arc(cx + sgn * (up[N] + R * 0.15), yP + R * 0.16, R * 0.19, 0, TAU); g.fillStyle = '#d17a80'; g.fill(); }
  gr = g.createRadialGradient(cx, cy, R * 0.6, cx, cy, R); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.5)'); g.fillStyle = gr; g.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  g.restore();
  g.strokeStyle = TH.line; g.lineWidth = 1; g.beginPath(); g.arc(cx, cy, R + 0.5, 0, TAU); g.stroke();
  g.font = TH.mono; g.fillStyle = TH.dim; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text('anterior'), cx + R + 8, cy - R * 0.66); g.fillText(text('posterior'), cx + R + 8, cy + R * 0.62);
  g.textAlign = 'right'; g.fillStyle = cur.voiced ? TH.source : TH.dim; g.fillText(text(cur.voiced ? 'vibrating' : D.abd > 0.65 ? 'breathing' : 'noise'), cx - R - 8, cy - 7);
  g.fillStyle = TH.dim; g.fillText(cur.voiced ? text('cycles', {count: Math.round(cur.f0)}) : text('noVibration'), cx - R - 8, cy + 7);
  // one cycle of glottal area
  const sy = h - stripH, L = 8, pw = w - 16, M = 72; g.fillStyle = alpha(TH.dimN, 0.25); g.fillRect(L, h - 6, pw, 1);
  g.beginPath(); let mx = 1e-6; const vals = [];
  for (let i = 0; i <= M; i++) { const p = i / M * TAU; let a = 0; for (let j = 1; j < 10; j++) { const gp = foldGap(j / 10, p, D.amp, D.abd); a += Math.min(gp[0], gp[1]); } vals.push(a); }
  mx = Math.max(0.35, ...vals);
  g.moveTo(L, h - 6); for (let i = 0; i <= M; i++) g.lineTo(L + i / M * pw, h - 6 - vals[i] / mx * (stripH - 16)); g.lineTo(L + pw, h - 6); g.closePath(); g.fillStyle = alpha(TH.sourceN, 0.22); g.fill(); g.strokeStyle = TH.source; g.lineWidth = 1.5; g.stroke();
  const px = L + D.phase / TAU * pw; g.fillStyle = TH.accent; g.fillRect(px - 1, sy + 6, 2, stripH - 12);
  g.fillStyle = TH.dim; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(text('glottalCycle'), L, sy - 2);
}

/* --- tube model + vowel space --- */
function drawArea() {
  const { g, w, h } = fit($('#cArea')); g.clearRect(0, 0, w, h); if (!w) return;
  const L = 6, pw = w - 12, mid = (h - 14) / 2 + 1, sc = (h - 22) / 2 / 1.75, N = 64;
  g.beginPath(); for (let i = 0; i <= N; i++) { const r = Math.sqrt(areaAt(i / N) / Math.PI) * sc; g.lineTo(L + i / N * pw, mid - r); } for (let i = N; i >= 0; i--) { const r = Math.sqrt(areaAt(i / N) / Math.PI) * sc; g.lineTo(L + i / N * pw, mid + r); } g.closePath();
  const gr = g.createLinearGradient(L, 0, L + pw, 0); gr.addColorStop(0, alpha(TH.sourceN, 0.35)); gr.addColorStop(0.25, alpha(TH.tractN, 0.3)); gr.addColorStop(1, alpha(TH.tractN, 0.3)); g.fillStyle = gr; g.fill(); g.strokeStyle = TH.tract; g.lineWidth = 1.6; g.stroke();
  g.fillStyle = alpha(TH.dimN, 0.3); for (let j = 0; j <= 16; j++) g.fillRect(L + j / 16 * pw, mid - 2, 1, 4);
  let mn = 1e9, mi = 0; for (let j = 1; j < 15; j++) if (D.area[j] < mn) { mn = D.area[j]; mi = j; }
  if (mn < 1.1 && D.lev > 0.1) { const x = L + (1 - mi / 15) * pw; g.fillStyle = TH.hot; g.beginPath(); g.moveTo(x - 4, 2); g.lineTo(x + 4, 2); g.lineTo(x, 8); g.fill(); }
  g.font = TH.mono; g.fillStyle = TH.dim; g.textBaseline = 'bottom'; g.textAlign = 'left'; g.fillText(text('glottis'), L, h - 1); g.textAlign = 'right'; g.fillText(text('lips'), L + pw, h - 1); g.textAlign = 'center'; g.fillText(number(17.5, 1) + ' cm', L + pw / 2, h - 1);
  if (D.nas > 0.4) { g.fillStyle = TH.tract; g.textAlign = 'left'; g.textBaseline = 'top'; g.fillText(text('nasalClosure'), L, 1); }
}
function drawVowel() {
  const { g, w, h } = fit($('#cVow')), A = S.A; g.clearRect(0, 0, w, h); if (!w) return;
  const X = f2 => 6 + (1 - (Math.log(f2) - Math.log(600)) / (Math.log(2700) - Math.log(600))) * (w - 12), Y = f1 => 6 + (f1 - 200) / 700 * (h - 22);
  g.strokeStyle = alpha(TH.dimN, 0.35); g.lineWidth = 1; g.beginPath(); g.moveTo(X(2290), Y(270)); g.lineTo(X(1720), Y(660)); g.lineTo(X(1090), Y(730)); g.lineTo(X(870), Y(300)); g.closePath(); g.stroke();
  g.font = '12px ' + getComputedStyle(root).getPropertyValue('--display'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = TH.dim; for (const v of VOWELS) g.fillText(v[0], X(v[2]), Y(v[1]));
  if (A) { for (let k = 24; k >= 0; k--) { const f = cur.f - k * 2; if (f < 0 || !A.voiced[f]) continue; const f1 = A.formants[f * 4], f2 = A.formants[f * 4 + 1]; if (f1 < 150 || f2 < 500) continue; g.fillStyle = alpha(TH.hotN, k ? 0.5 * (1 - k / 25) : 1); g.beginPath(); g.arc(X(clamp(f2, 600, 2700)), Y(clamp(f1, 200, 900)), k ? 2.2 : 5, 0, TAU); g.fill(); } }
  g.font = TH.mono; g.fillStyle = TH.dim; g.textBaseline = 'bottom'; g.textAlign = 'center'; g.fillText('← F2      F1 ↓', w / 2, h - 1);
}

/* --- HUD --- */
const NOTE = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'], hudCache = {};
function setTxt(id, html) { if (hudCache[id] !== html) { hudCache[id] = html; $(id).innerHTML = html; } }
function updatePosition(t) {
  const position = t.toFixed(3);
  if (hudCache.position !== position) {
    hudCache.position = position;
    const display = number(t, 3);
    $('#lanes').setAttribute('aria-valuenow', position);
    $('#lanes').setAttribute('aria-valuetext', display + ' s');
    setTxt('#tNow', display);
  }
}
function drawHud(t) {
  updatePosition(t);
  const speech = cur.level > -42, chip = $('#chip'), st = cur.nasal > 0.5 ? 'nasal' : cur.voiced ? 'voiced' : speech ? 'unvoiced' : '';
  if (hudCache.st !== st) { hudCache.st = st; chip.className = 'chip ' + st; chip.textContent = text(st === 'nasal' ? 'voicedNasal' : st || 'silence'); }
  if (cur.voiced && cur.f0 > 0) { const m = Math.round(69 + 12 * Math.log2(cur.f0 / 440)); setTxt('#rF0', Math.round(cur.f0) + '<small>Hz · ' + NOTE[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1) + '</small>'); } else setTxt('#rF0', '–');
  for (let j = 0; j < 3; j++) setTxt('#rF' + (j + 1), speech && cur.F[j] ? Math.round(cur.F[j] / 10) * 10 + '<small>Hz</small>' : '–');
  setTxt('#rLv', cur.level > -100 ? Math.round(cur.level) + '<small>' + text('relativeDb') + '</small>' : '–');
  setTxt('#rNa', cur.nasal > 0.5 ? text('yes') + '<small>' + text('index', {value: Math.round(cur.nasal * 100)}) + '</small>' : cur.level > -42 ? text('no') : '–');
  { let mn = 1e9, mi = 0; for (let j = 0; j < 13; j++) if (D.area[j] < mn) { mn = D.area[j]; mi = j; }
    setTxt('#rCo', cur.level > -42 ? text(REGION(mi)) + '<small>' + (mn < 0.08 ? text('closed') : number(mn, 1) + ' cm²') + (cur.nasal > 0.5 ? ' · ' + text('estimated') : '') + '</small>' : '–'); }
  let vw = '';
  if (cur.nasal > 0.5) vw = text('nasal') + '<small>' + text(PLACE_NAME[D.pl]) + ' (' + text('confidence', {value: Math.round(D.plc * 100)}) + ')</small>';
  else if (cur.voiced && cur.F[0] > 150 && cur.F[1] > 500) { let best = 1e9, bi = 0; VOWELS.forEach((v, i) => { const d = Math.hypot(Math.log(cur.F[0] / v[1]) * 1.3, Math.log(cur.F[1] / v[2])); if (d < best) { best = d; bi = i; } }); vw = '/' + VOWELS[bi][0] + '/<small>' + text('nearestVowel') + '</small>'; }
  setTxt('#rVow', vw);
}

/* ================= main loop ================= */
const surfaces = $$('canvas');
const visible = new Set(surfaces);
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
  }, { rootMargin: '40px' });
  surfaces.forEach(surface => observer.observe(surface));
}
let lastT = performance.now();
function frame(tn) {
  requestAnimationFrame(frame);
  if (document.hidden || tn - lastT < 1000 / 32) return;
  const dt = Math.min(0.05, (tn - lastT) / 1000); lastT = tn;
  let t = now();
  if (S.playing && t >= S.dur) { t = S.dur; }
  t = clamp(t, 0, S.dur);
  if (S.playing) { const span = S.v1 - S.v0; if (span < S.dur - 1e-3 && (t > S.v1 - span * 0.04 || t < S.v0)) { S.v0 = clamp(t - span * 0.08, 0, S.dur - span); S.v1 = S.v0 + span; S.dirty = true; } }
  updateState(t, dt);
  if (glOK && visible.has(glc)) renderGL(dt, tn / 1000);
  if (visible.has(cT)) drawTimeline(t);
  if (visible.has($('#cSpec'))) drawSpectrum();
  if (visible.has($('#cGlot'))) drawGlottis();
  if (visible.has($('#cArea'))) drawArea();
  if (visible.has($('#cVow'))) drawVowel();
  drawHud(t);
}

/* ================= interaction ================= */
// Convert pointer capture into tap, drag and two-finger gestures. A finished pinch
// never becomes a seek when the second finger lifts.
function gestures(surface, handlers) {
  const points = new Map();
  let moved = false, multiple = false;
  surface.addEventListener('pointerdown', event => {
    if (!points.size) { moved = false; multiple = false; }
    const point = { x: event.clientX, y: event.clientY };
    points.set(event.pointerId, point);
    surface.setPointerCapture(event.pointerId);
    if (points.size > 1) multiple = true;
  });
  surface.addEventListener('pointermove', event => {
    const prior = points.get(event.pointerId);
    if (!prior) return;
    const next = { x: event.clientX, y: event.clientY };
    const dx = next.x - prior.x, dy = next.y - prior.y;
    if (!dx && !dy) return;
    moved = true;
    points.set(event.pointerId, next);
    if (points.size === 2) {
      const other = [...points.entries()].find(([id]) => id !== event.pointerId)[1];
      const before = Math.hypot(prior.x - other.x, prior.y - other.y);
      const after = Math.hypot(next.x - other.x, next.y - other.y);
      if (before >= 2 && after >= 2) handlers.pair(
        (prior.x + other.x) / 2, (next.x + other.x) / 2, dx / 2, dy / 2, before / after);
    } else if (!multiple) {
      handlers.drag(event, dx, dy);
    }
  });
  surface.addEventListener('pointerup', event => {
    if (points.delete(event.pointerId) && !multiple && !moved && handlers.tap) handlers.tap(event);
  });
  const cancel = event => points.delete(event.pointerId);
  surface.addEventListener('pointercancel', cancel);
  surface.addEventListener('lostpointercapture', cancel);
}
function setTimeWindow(span, anchor, fraction) {
  if (!S.dur) return;
  span = clamp(span, Math.min(0.12, S.dur), S.dur);
  S.v0 = clamp(anchor - fraction * span, 0, S.dur - span);
  S.v1 = S.v0 + span;
  S.dirty = true;
}
function stepTime(seconds) {
  if (REC.on || REC.pending || loading || !S.buffer) return;
  pause();
  seek(S.t + seconds, true);
  if (S.t < S.v0 || S.t > S.v1) setTimeWindow(S.v1 - S.v0, S.t, 0.5);
}
function bindTimeline() {
  const lanes = $('#lanes');
  const fraction = x => {
    const bounds = lanes.getBoundingClientRect();
    return clamp((x - bounds.left) / bounds.width, 0, 1);
  };
  const timeAt = x => S.v0 + fraction(x) * (S.v1 - S.v0);
  const scrub = event => { if (!loading && !REC.on && !REC.pending) seek(timeAt(event.clientX), true); };
  const reset = () => setTimeWindow(S.dur, 0, 0);
  gestures(lanes, {
    tap: scrub, drag: scrub,
    pair: (oldX, newX, dx, dy, scale) => setTimeWindow((S.v1 - S.v0) * scale, timeAt(oldX), fraction(newX))
  });
  lanes.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') S.hover = e.clientX - lanes.getBoundingClientRect().left; });
  lanes.addEventListener('pointerleave', () => { S.hover = -1; });
  lanes.addEventListener('dblclick', reset);
  lanes.addEventListener('wheel', event => {
    event.preventDefault();
    const span = S.v1 - S.v0;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
      setTimeWindow(span, S.v0 + event.deltaX / lanes.clientWidth * span, 0);
    } else {
      setTimeWindow(span * Math.exp(event.deltaY * 0.0015), timeAt(event.clientX), fraction(event.clientX));
    }
  }, { passive: false });
  $('#prevFrame').onclick = () => stepTime(-0.01);
  $('#nextFrame').onclick = () => stepTime(0.01);
  $('#zoomReset').onclick = reset;
  $('#zoomIn').onclick = () => setTimeWindow((S.v1 - S.v0) / 2, clamp(now(), S.v0, S.v1), 0.5);
  $('#zoomOut').onclick = () => setTimeWindow((S.v1 - S.v0) * 2, clamp(now(), S.v0, S.v1), 0.5);
}
function bindCamera() {
  function pan(dx, dy) {
    const scale = goal.dist * 0.0012;
    goal.t[0] -= dx * scale * Math.cos(goal.yaw);
    goal.t[2] += dx * scale * Math.sin(goal.yaw);
    goal.t[1] += dy * scale;
  }
  gestures(glc, {
    drag: (event, dx, dy) => {
      markCamera(null);
      if (event.shiftKey || event.buttons === 2 || event.buttons === 4) pan(dx, dy);
      else {
        goal.yaw -= dx * 0.007;
        goal.pitch = clamp(goal.pitch + dy * 0.006, -1.45, 1.45);
      }
    },
    pair: (oldX, newX, dx, dy, scale) => {
      markCamera(null);
      goal.dist = clamp(goal.dist * scale, 5, 160);
      pan(dx, dy);
    }
  });
  glc.addEventListener('wheel', e => {
    e.preventDefault();
    markCamera(null);
    goal.dist = clamp(goal.dist * Math.exp(e.deltaY * 0.0012), 5, 160);
  }, { passive: false });
  glc.addEventListener('contextmenu', e => e.preventDefault());
  glc.addEventListener('dblclick', () => setCam('head'));
}

function renderLanguage() {
  LabI18n.applyDocument();
  renderAudioInfo();
  setIcon();
  recUI();
  if (loading) $('#busyTxt').textContent = text(busyKey, busyParams);
  if (toastKey) $('#toastText').textContent = text(toastKey, toastParams);
  if ($('#takes').open) renderTakes();
  delete hudCache.st;
  delete hudCache.position;
  S.dirty = true;
  drawHud(clamp(now(), 0, S.dur));
}
function bind() {
  $('#language').onchange = event => {
    LabI18n.choose(event.target.value);
    renderLanguage();
  };
  function refreshLanguage() {
    LabI18n.refresh();
    renderLanguage();
  }
  addEventListener('languagechange', refreshLanguage);
  addEventListener('lab-language', refreshLanguage);
  addEventListener('lab-capture', captureEvent);
  $('#appSettings').onclick = () => {
    $('#toast').classList.remove('on');
    LabAudio.openAppSettings();
  };
  $('#btnTakes').hidden = !window.LabAudio;
  $('#btnTakes').onclick = () => {
    pause();
    renderTakes();
    $('#takes').showModal();
  };
  $('#closeTakes').onclick = () => $('#takes').close();
  $('#btnOpen').onclick = () => $('#fileIn').click();
  $('#fileIn').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
  $('#btnDemo').onclick = () => { if (REC.on) return; loadDemo(); };
  $('#btnRec').onclick = () => REC.on ? recStop() : recStart();
  $('#btnPlay').onclick = () => { if (REC.on) return; S.playing ? pause() : play(); };
  $('#btnLoop').onclick = e => { S.loop = !S.loop; e.currentTarget.setAttribute('aria-pressed', S.loop); };
  $('#btnLabels').onclick = e => { S.labels = !S.labels; e.currentTarget.setAttribute('aria-pressed', S.labels); };
  const help = $('#help');
  $('#btnHelp').onclick = () => help.showModal();
  $('#privacy').ontoggle = async event => {
    const body = $('#privacyText');
    if (!event.target.open || body.childElementCount) return;
    try {
      const response = await fetch('privacy/README.md');
      if (!response.ok) throw new Error('privacy policy');
      const policy = new DOMParser().parseFromString(await response.text(), 'text/html');
      const translations = policy.querySelectorAll('div[lang]');
      if (translations.length !== 2) throw new Error('missing translation');
      body.textContent = '';
      body.append(...translations);
    } catch (_) { body.textContent = text('privacyError'); }
  };
  $('#licences').ontoggle = async event => {
    if (!event.target.open || $('#licenceText').textContent) return;
    try {
      const notices = await Promise.all(['LICENSE.txt', 'NOTICES.txt'].map(async path => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(path);
        return response.text();
      }));
      $('#licenceText').textContent = notices.join('\n');
    } catch (_) { toast('noticeError'); }
  };
  $('#btnHelpClose').onclick = event => { event.preventDefault(); help.close(); };
  help.onclick = event => {
    if (event.target !== help) return;
    const bounds = help.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) help.close();
  };
  window.closeLabHelp = () => {
    if ($('#takes').open) { $('#takes').close(); return true; }
    if (!help.open) return false;
    help.close();
    return true;
  };
  $('#btnTheme').onclick = () => {
    const theme = isDark() ? 'light' : 'dark';
    root.dataset.theme = theme;
    try { localStorage.setItem('theme', theme); } catch (e) {}
    refreshTheme();
  };
  function refreshTheme() { readTheme(); buildSpectrogram(); S.dirty = true; }
  const scheme = matchMedia('(prefers-color-scheme: dark)');
  if (scheme.addEventListener) scheme.addEventListener('change', refreshTheme);
  else scheme.addListener(refreshTheme);
  $('#btnLabels').setAttribute('aria-pressed', S.labels);
  addEventListener('lab-background', background);
  document.addEventListener('visibilitychange', () => { if (document.hidden && !REC.pending) background(); });

  $('#strobe').oninput = e => { S.strobe = +e.target.value; $('#strobeOut').textContent = '÷' + S.strobe; };
  $$('[data-rate]').forEach(b => b.onclick = () => { const was = S.playing; if (was) pause(); S.rate = +b.dataset.rate; $$('[data-rate]').forEach(o => o.setAttribute('aria-pressed', o === b)); if (was) play(); });
  $$('[data-mode]').forEach(b => b.onclick = () => { S.mode = b.dataset.mode; $$('[data-mode]').forEach(o => o.setAttribute('aria-pressed', o === b)); });
  $$('[data-cam]').forEach(b => b.onclick = () => { setCam(b.dataset.cam); if (b.dataset.cam === 'profile') $('[data-mode="cut"]').click(); });

  bindTimeline();
  bindCamera();
  addEventListener('keydown', event => {
    if (event.defaultPrevented || $('#help').open || $('#takes').open || event.ctrlKey || event.metaKey || event.altKey || ['INPUT', 'SELECT', 'OPTION'].includes(event.target.tagName)) return;
    if (event.code === 'KeyR') { if (!event.repeat) $('#btnRec').click(); return; }
    if (REC.on || REC.pending || loading) return;
    if (event.code === 'Space' && event.target.tagName !== 'BUTTON') {
      event.preventDefault();
      $('#btnPlay').click();
    } else if (event.code === 'ArrowLeft' || event.code === 'ArrowRight') {
      event.preventDefault();
      stepTime((event.shiftKey ? 0.1 : 0.01) * (event.code === 'ArrowLeft' ? -1 : 1));
    } else if (event.code === 'Home') {
      event.preventDefault();
      seek(0);
      setTimeWindow(S.v1 - S.v0, 0, 0);
    }
  });
  // drag and drop
  let dc = 0; const drop = $('#drop');
  addEventListener('dragenter', e => { e.preventDefault(); dc++; drop.classList.add('on'); });
  addEventListener('dragleave', e => { e.preventDefault(); if (--dc <= 0) { dc = 0; drop.classList.remove('on'); } });
  addEventListener('dragover', e => e.preventDefault());
  addEventListener('drop', e => { e.preventDefault(); dc = 0; drop.classList.remove('on'); const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) loadFile(f); });
  addEventListener('resize', () => { S.dirty = true; });
}

/* ================= boot ================= */
try {
  const theme = localStorage.getItem('theme');
  if (theme === 'light' || theme === 'dark') root.dataset.theme = theme;
} catch (error) {}
readTheme(); bind(); buildLabels(); renderLanguage();
if (gl) {
  try { initGL(); buildHead(); buildNasal(); tube = makeGrid(NS + 1, NTR + NT, true, true); foldL = makeGrid(FOLD.NC, FOLD.NL, false, true); foldR = makeGrid(FOLD.NC, FOLD.NL, false, true); velum = makeGrid(VEL.NU, VEL.NV, false, true); tongue = makeGrid(TG.NC + 1, TG.i1 - TG.i0 + 1, true, true); initParts(); glOK = true; }
  catch (e) { console.error(e); }
}
$('#glFallback').hidden = glOK;
requestAnimationFrame(frame);
loadDemo();
})();
