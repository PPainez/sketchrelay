// slicer.js — Loop Slicer: tempo/onset analysis, perfect-loop detection, slicing, playback, export.
import { wtFFT } from './wt.js';

export const SLICER_DEF = { bpm: 120, start: 0, end: 0, bars: 2, slices: [], mode: 0, slicing: 0, sens: 0.5, snap: 1, gain: 1, pitch: 0, att: 0.002, rel: 0.012, analyzed: 0 };
export const SLICINGS = [['Transients', 0], ['Every beat', 1], ['Every 1/8', 2], ['Every 1/16', 3], ['Every 1/32', 4]];
const GRID = [0, 1, 0.5, 0.25, 0.125];

const cache = new Map(); // sampleId -> { flux, fps, offset }

function mono(buf, maxSec = 90) {
  const n = Math.min(buf.length, Math.floor(buf.sampleRate * maxSec)), out = new Float32Array(n), chs = buf.numberOfChannels;
  for (let c = 0; c < chs; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) out[i] += d[i] / chs; }
  return out;
}

// Spectral-flux onset envelope (log magnitude, positive differences).
function onsetEnvelope(x, sr) {
  const N = 1024, H = 256, F = Math.max(1, Math.floor((x.length - N) / H)), win = new Float64Array(N);
  for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const re = new Float64Array(N), im = new Float64Array(N), prev = new Float64Array(N / 2), flux = new Float32Array(F);
  for (let f = 0; f < F; f++) {
    const o = f * H; for (let i = 0; i < N; i++) { re[i] = x[o + i] * win[i]; im[i] = 0; }
    wtFFT(re, im, false);
    let s = 0;
    for (let k = 1; k < N / 2; k++) { const m = Math.log1p(100 * Math.hypot(re[k], im[k])); const d = m - prev[k]; if (d > 0) s += d; prev[k] = m; }
    flux[f] = s;
  }
  // remove the local average so only sharp rises remain
  const w = 8, out = new Float32Array(F);
  for (let f = 0; f < F; f++) { let m = 0, c = 0; for (let j = Math.max(0, f - w); j <= Math.min(F - 1, f + w); j++) { m += flux[j]; c++; } out[f] = Math.max(0, flux[f] - m / c); }
  if (F) out[0] = 0;
  return { flux: out, fps: sr / H, offset: N / 2 / sr };
}

function autoBpm(flux, fps, lo = 60, hi = 200) {
  const n = flux.length, maxLag = Math.min(n - 2, Math.ceil(fps * 60 / lo) * 4);
  if (n < fps * 2) return null;
  const ac = new Float64Array(maxLag + 2);
  for (let L = 1; L <= maxLag; L++) { let s = 0; for (let i = 0; i + L < n; i++) s += flux[i] * flux[i + L]; ac[L] = s / (n - L); }
  const at = l => { if (l < 1 || l > maxLag) return 0; const i = Math.floor(l), f = l - i; return ac[i] * (1 - f) + (ac[i + 1] || 0) * f; };
  // peak value near a lag (tolerates small tempo drift)
  const pk = l => Math.max(at(l - 1), at(l), at(l + 1));
  const score = P => pk(P) + pk(2 * P) + 1.5 * pk(4 * P) + 0.5 * pk(P / 2);
  let best = -1, bestB = 120;
  for (let bpm = lo; bpm <= hi; bpm += 0.25) {
    const P = fps * 60 / bpm, prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 1.1, 2));
    const sc = score(P) * (0.6 + 0.4 * prior);
    if (sc > best) { best = sc; bestB = bpm; }
  }
  // fine-tune around the winner
  for (let bpm = bestB - 0.3; bpm <= bestB + 0.3; bpm += 0.02) { const sc = score(fps * 60 / bpm) * (0.6 + 0.4 * Math.exp(-0.5 * Math.pow(Math.log2(bpm / 120) / 1.1, 2))); if (sc > best) { best = sc; bestB = bpm; } }
  // octave sanity: keep beat-making tempos in roughly 72–175
  if (bestB < 72 && bestB * 2 <= 175) bestB *= 2; else if (bestB > 175 && bestB / 2 >= 72) bestB /= 2;
  return bestB;
}

// Sample-accurate onset: first point where the signal rises past 15% of the local peak.
function refine(x, sr, t) {
  const a = Math.max(0, Math.floor((t - 0.035) * sr)), b = Math.min(x.length, Math.floor((t + 0.02) * sr)), bin = Math.max(1, Math.floor(sr / 1000));
  let m = 0; const env = []; for (let i = a; i < b; i += bin) { let v = 0; for (let j = i; j < i + bin && j < b; j++) v = Math.max(v, Math.abs(x[j])); env.push(v); m = Math.max(m, v); }
  if (m < 1e-4) return t;
  // ignore what's still ringing from before: look for the rise after the quietest point
  let lo = 0, lv = Infinity; for (let i = 0; i < env.length; i++) { if (env[i] < lv) { lv = env[i]; lo = i; } if (env[i] >= m * 0.98) break; }
  const thr = lv + (m - lv) * 0.15; let k = lo; while (k < env.length && env[k] < thr) k++;
  let i = a + Math.max(0, k - 1) * bin; while (i > a && Math.abs(x[i]) > m * 0.02) i--;
  return i / sr;
}

function phaseOf(flux, fps, bpm) {
  const per = fps * 60 / bpm; let best = -1, bo = 0;
  for (let o = 0; o < per; o += 0.25) { let s = 0; for (let t = o; t < flux.length; t += per) { const i = Math.floor(t), f = t - i; s += (flux[i] || 0) * (1 - f) + (flux[i + 1] || 0) * f; } if (s > best) { best = s; bo = o; } }
  // downbeat: which of the 4 beats carries the most energy across bars
  let db = 0, dbs = -1;
  for (let k = 0; k < 4; k++) { let s = 0; for (let t = bo + k * per; t < flux.length; t += per * 4) s += flux[Math.round(t)] || 0; if (s > dbs) { dbs = s; db = k; } }
  return (bo + db * per) / fps;
}

function zeroCross(x, sr, t) {
  const c = Math.round(t * sr), r = Math.round(sr * 0.003); let best = c, bv = Infinity;
  for (let i = Math.max(1, c - r); i < Math.min(x.length - 1, c + r); i++) { if ((x[i - 1] <= 0 && x[i] > 0) || (x[i - 1] >= 0 && x[i] < 0)) { const v = Math.abs(i - c); if (v < bv) { bv = v; best = i; } } }
  return best / sr;
}

export function onsets(id, buf, sens, from, to) {
  const { flux, fps, offset } = cache.get(id) || analyzeEnvelope(id, buf);
  let mean = 0, sd = 0; for (const v of flux) mean += v; mean /= flux.length || 1; for (const v of flux) sd += (v - mean) ** 2; sd = Math.sqrt(sd / (flux.length || 1));
  const thr = mean + sd * (2.6 - sens * 2.4), minGap = Math.round(fps * 0.06), out = []; let last = -1e9;
  for (let f = 2; f < flux.length - 2; f++) {
    const v = flux[f]; if (v < thr || v < flux[f - 1] || v < flux[f + 1] || v < flux[f - 2] || v < flux[f + 2]) continue;
    if (f - last < minGap) continue; const t = refine(cache.get(id).x, buf.sampleRate, f / fps + offset); if (t < from - 0.01 || t >= to) continue;
    out.push(t); last = f;
  }
  return out;
}
function analyzeEnvelope(id, buf) { const x = mono(buf); const e = onsetEnvelope(x, buf.sampleRate); e.x = x; cache.set(id, e); return e; }

// Full auto-analysis: BPM, loop start, bar count (a perfect loop), then slices.
export function analyze(id, buf, prm = {}) {
  const e = cache.get(id) || analyzeEnvelope(id, buf), dur = buf.duration;
  let bpm = autoBpm(e.flux, e.fps) || 120, start = 0, bars = 1, perfect = false;
  // A file that is already a loop: its length is an exact number of bars at (close to) the detected tempo.
  let bestFit = null;
  for (const b of [1, 2, 4, 8, 16]) for (const mult of [1, 2, 0.5]) {
    const cand = b * 4 * 60 / dur; if (cand < 60 || cand > 200) continue;
    const err = Math.abs(Math.log2(cand / (bpm * mult))) + (cand < 72 || cand > 175 ? 0.03 : 0) + (mult === 1 ? 0 : 0.004);
    if (err < 0.04 && (!bestFit || err < bestFit.err)) bestFit = { bpm: cand, bars: b, err };
  }
  if (bestFit) { bpm = bestFit.bpm; bars = bestFit.bars; start = 0; perfect = true; }
  else {
    if (Math.abs(bpm - Math.round(bpm)) < 0.3) bpm = Math.round(bpm);
    const bar = 240 / bpm, all = onsets(id, buf, 0.35, 0, dur);
    // loops nearly always start on a downbeat: use the first real hit
    start = all.length ? all[0] : phaseOf(e.flux, e.fps, bpm);
    if (start < 0.004) start = 0;
    bars = 1; for (const b of [16, 8, 4, 2, 1]) if (start + b * bar <= dur + 0.06) { bars = b; break; }
  }
  if (Math.abs(bpm - Math.round(bpm)) < 0.02) bpm = Math.round(bpm);
  const end = Math.min(dur, start + bars * 4 * 60 / bpm);
  const p = { ...SLICER_DEF, ...prm, bpm, start, end, bars, analyzed: 1 };
  p.slices = makeSlices(id, buf, p);
  return { params: p, perfect };
}

export function makeSlices(id, buf, p) {
  const beat = 60 / p.bpm, g = GRID[p.slicing | 0]; let s;
  if (g) { s = []; for (let t = p.start; t < p.end - 0.005; t += g * beat) s.push(t); }
  else {
    s = onsets(id, buf, p.sens, p.start, p.end);
    if (p.snap) { const q = beat / 4; s = s.map(t => p.start + Math.round((t - p.start) / q) * q).filter(t => t < p.end - 0.01); }
    s.unshift(p.start);
  }
  s = [...new Set(s.map(t => +t.toFixed(5)))].sort((a, b) => a - b).filter((t, i, a) => i === 0 || t - a[i - 1] > 0.02);
  return s.slice(0, 128);
}

// Notes that replay the loop in time: one note per slice (keys from C5 up), or one long note in Resample mode.
export function sliceNotes(p) {
  const tpb = 96, beat = 60 / p.bpm, L = Math.round(p.bars * 4 * tpb);
  if (p.mode === 1) return [{ t: 0, d: L, k: 60, v: 0.8 }];
  const ts = p.slices.map(t => Math.round((t - p.start) / beat * tpb));
  return ts.map((t, i) => ({ t, d: Math.max(1, (ts[i + 1] ?? L) - t), k: 60 + i, v: 0.8 }));
}

// Copy part of a buffer into a new AudioBuffer (optionally resampled by `rate` and faded).
export function cut(buf, from, to, rate = 1) {
  const sr = buf.sampleRate, a = Math.max(0, Math.floor(from * sr)), b = Math.min(buf.length, Math.ceil(to * sr));
  const outLen = Math.max(1, Math.floor((b - a) / rate)), out = new AudioBuffer({ numberOfChannels: buf.numberOfChannels, length: outLen, sampleRate: sr });
  const fade = Math.min(Math.floor(sr * 0.003), outLen >> 2);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c), o = out.getChannelData(c);
    for (let i = 0; i < outLen; i++) { const pos = a + i * rate, j = Math.floor(pos), f = pos - j; o[i] = (d[j] || 0) * (1 - f) + (d[j + 1] || 0) * f; }
    for (let i = 0; i < fade; i++) { o[i] *= i / fade; o[outLen - 1 - i] *= i / fade; }
  }
  return out;
}

let VID = 0;
export class SlicerInst {
  constructor(ctx, ch, env) { this.ctx = ctx; this.env = env; this.output = ctx.createGain(); this.voices = new Map(); this.set(ch); }
  set(ch) { this.p = { ...SLICER_DEF, ...ch.params }; this.sid = ch.sampleId; }
  buf() { return this.env.samples.get(this.sid)?.buffer || null; }
  noteOn(time, key, vel, dur, id) {
    const b = this.buf(), p = this.p; if (!b || !p.slices.length) return null;
    const c = this.ctx; time = Math.max(time, c.currentTime); id = id ?? ('x' + (++VID));
    let off, len, rate = Math.pow(2, (p.pitch || 0) / 12);
    if (p.mode === 1) { off = p.start; len = p.end - p.start; rate *= (this.env.bpm || p.bpm) / p.bpm; if (key !== 60) rate *= Math.pow(2, (key - 60) / 12); }
    else { const n = p.slices.length, i = ((key - 60) % n + n) % n; off = p.slices[i]; len = (p.slices[i + 1] ?? p.end) - off; }
    const playLen = len / rate, hold = dur != null ? Math.min(playLen, dur + p.rel) : playLen;
    const src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = c.createGain(), pk = vel * p.gain, a = Math.max(0.0005, p.att), r = Math.max(0.002, Math.min(p.rel, hold / 2));
    g.gain.setValueAtTime(0, time); g.gain.linearRampToValueAtTime(pk, time + a);
    g.gain.setValueAtTime(pk, time + Math.max(a, hold - r)); g.gain.linearRampToValueAtTime(0, time + hold);
    src.connect(g).connect(this.output); src.start(time, off, hold * rate + 0.01);
    const v = { src, g, ended: false }; this.voices.set(id, v);
    src.onended = () => { v.ended = true; this.voices.delete(id); try { g.disconnect(); } catch { /* */ } };
    return id;
  }
  noteOff(id, t) { const v = this.voices.get(id); if (!v || v.ended) return; t = Math.max(t ?? 0, this.ctx.currentTime); try { v.g.gain.cancelAndHoldAtTime(t); } catch { /* */ } v.g.gain.linearRampToValueAtTime(0, t + 0.015); try { v.src.stop(t + 0.03); } catch { /* */ } }
  panic() { for (const id of this.voices.keys()) this.noteOff(id, this.ctx.currentTime); }
  dispose() { this.panic(); setTimeout(() => { try { this.output.disconnect(); } catch { /* */ } }, 100); }
}
