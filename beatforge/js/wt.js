// wt.js — band-limited wavetable generation. Shared by the UI (for drawing) and the
// audio worklet (prepended to worklet.js at load time, with `export` stripped). No DOM use.
export const WT_N = 1024;              // samples per frame
export const WT_F = 16;                // frames per table (WT position)
export const WT_H = [511, 256, 128, 64, 32, 16, 8, 4, 2, 1]; // harmonics kept per mip level
export const WT_NAMES = ['Basic Shapes', 'PWM', 'Vowel', 'Hyper Saw', 'FM Growl', 'Sync Sweep', 'Organ', 'Digital', 'Wavefold'];

export function wtFFT(re, im, inv) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let j = 0; j < half; j++) {
        const a = i + j, b = a + half;
        const br = re[b] * cr - im[b] * ci, bi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - br; im[b] = im[a] - bi; re[a] += br; im[a] += bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}

function _wtRng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

function _wtFromSine(a) { // a[h] = sine amplitude of harmonic h
  const N = WT_N, re = new Float64Array(N), im = new Float64Array(N);
  for (let h = 1; h < N / 2 && h < a.length; h++) { const v = a[h]; if (!v) continue; im[h] = -v * N / 2; im[N - h] = v * N / 2; }
  wtFFT(re, im, true); return re;
}

let _wtDigital = null;
function _wtFrame(idx, p) {
  const N = WT_N, TWO = Math.PI * 2, x = new Float64Array(N);
  switch (idx) {
    case 0: { // sine -> triangle -> saw -> square
      const a = new Float64Array(512), seg = Math.min(2.999, p * 3), s = Math.floor(seg), f = seg - s;
      const sh = (t, h) => t === 0 ? (h === 1 ? 1 : 0)
        : t === 1 ? (h % 2 ? (8 / (Math.PI * Math.PI)) * ((((h - 1) / 2) % 2) ? -1 : 1) / (h * h) : 0)
        : t === 2 ? (2 / Math.PI) * (h % 2 ? 1 : -1) / h
        : (h % 2 ? 4 / (Math.PI * h) : 0);
      for (let h = 1; h < 512; h++) a[h] = sh(s, h) * (1 - f) + sh(s + 1, h) * f;
      return _wtFromSine(a);
    }
    case 1: { const w = 0.5 - p * 0.46; for (let n = 0; n < N; n++) x[n] = (n / N) < w ? 1 : -1; return x; }
    case 2: { // moving formants
      const a = new Float64Array(512), F1 = 2 + p * 5, F2 = 7 + p * 13, F3 = 18 + p * 16;
      const g = (h, F) => { const s = 1 + F * 0.15; return Math.exp(-((h - F) ** 2) / (2 * s * s)); };
      for (let h = 1; h < 512; h++) a[h] = Math.pow(h, -0.5) * (g(h, F1) + 0.7 * g(h, F2) + 0.4 * g(h, F3)) + 0.04 / h;
      return _wtFromSine(a);
    }
    case 3: { const a = new Float64Array(512), d = 0.015 + p * 0.235; for (let h = 1; h < 512; h++) a[h] = (h % 2 ? 1 : -1) / h * (0.5 + 0.5 * Math.cos(TWO * h * d)); return _wtFromSine(a); }
    case 4: { const I = p * 7; for (let n = 0; n < N; n++) { const t = n / N; x[n] = Math.sin(TWO * t + I * (Math.sin(TWO * 2 * t) + 0.35 * Math.sin(TWO * 3 * t))); } return x; }
    case 5: { const r = 1 + p * 7; for (let n = 0; n < N; n++) { const v = (n / N) * r; x[n] = 2 * (v - Math.floor(v)) - 1; } return x; }
    case 6: {
      const K = [[1], [1, 0.8], [1, 0.6, 0.6, 0.5], [0.8, 0.8, 0.7, 0.6, 0, 0.5, 0, 0.4], [1, 0, 0.9, 0, 0.7, 0, 0, 0.6, 0, 0.4, 0, 0.3]];
      const seg = Math.min(K.length - 1.001, p * (K.length - 1)), s = Math.floor(seg), f = seg - s, a = new Float64Array(512);
      for (let h = 1; h <= 12; h++) a[h] = (K[s][h - 1] || 0) * (1 - f) + (K[s + 1][h - 1] || 0) * f;
      return _wtFromSine(a);
    }
    case 7: {
      if (!_wtDigital) {
        _wtDigital = [];
        for (let k = 0; k < 5; k++) { const r = _wtRng(1234 + k * 77), a = new Float64Array(512); for (let h = 1; h <= 80; h++) { if (r() < 0.45) continue; a[h] = (r() * 2 - 1) * Math.pow(h, -0.7); } a[1] += 0.6; _wtDigital.push(a); }
      }
      const K = _wtDigital, seg = Math.min(K.length - 1.001, p * (K.length - 1)), s = Math.floor(seg), f = seg - s, a = new Float64Array(512);
      for (let h = 1; h < 512; h++) a[h] = K[s][h] * (1 - f) + K[s + 1][h] * f;
      return _wtFromSine(a);
    }
    default: { const g = 1 + p * 7; for (let n = 0; n < N; n++) { let v = g * Math.sin(TWO * n / N); v = ((v + 1) % 4 + 4) % 4; x[n] = v < 2 ? v - 1 : 3 - v; } return x; }
  }
}

const _wtCache = {};
// Returns { frames: [frame][mipLevel] -> Float32Array(WT_N + 1) } (last sample duplicates first).
export function buildTable(idx) {
  if (_wtCache[idx]) return _wtCache[idx];
  const N = WT_N, frames = [];
  for (let f = 0; f < WT_F; f++) {
    const x = _wtFrame(idx, f / (WT_F - 1));
    const re = Float64Array.from(x), im = new Float64Array(N);
    wtFFT(re, im, false); re[0] = im[0] = re[N / 2] = im[N / 2] = 0;
    const levels = []; let scale = 1;
    for (let l = 0; l < WT_H.length; l++) {
      const H = WT_H[l], r2 = new Float64Array(N), i2 = new Float64Array(N);
      for (let h = 1; h <= H && h < N / 2; h++) { r2[h] = re[h]; i2[h] = im[h]; r2[N - h] = re[N - h]; i2[N - h] = im[N - h]; }
      wtFFT(r2, i2, true);
      if (l === 0) { let pk = 0; for (let n = 0; n < N; n++) pk = Math.max(pk, Math.abs(r2[n])); scale = pk > 1e-9 ? 1 / pk : 0; }
      const out = new Float32Array(N + 1); for (let n = 0; n < N; n++) out[n] = r2[n] * scale; out[N] = out[0];
      levels.push(out);
    }
    frames.push(levels);
  }
  return (_wtCache[idx] = { frames });
}
