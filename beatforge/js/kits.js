// kits.js — factory drum kits, 808s, percussion, FX one-shots and impulse responses.
// Everything is synthesized at startup, so BeatForge ships with no audio files and works offline.
import { genIR, reverseBuffer } from './fx.js';

function ns(c, dur) { const b = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(); s.buffer = b; return s; }
function o(c, type, f) { const x = c.createOscillator(); x.type = type; x.frequency.value = f; return x; }
function bq(c, type, f, q = 0.707) { const x = c.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; return x; }
function g(c, v = 1) { const x = c.createGain(); x.gain.value = v; return x; }
function env(gn, t, a, pk, dec) { gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(pk, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function sweep(p, f0, f1, d) { p.setValueAtTime(f0, 0); p.exponentialRampToValueAtTime(f1, d); }
function shaper(c, k) { const s = c.createWaveShaper(), n = 1024, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = Math.tanh(k * x) / Math.tanh(k); } s.curve = cv; return s; }
function chain(...n) { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; }
function metal(c, out, dec, hp, lvl) {
  const sum = g(c, lvl / 3);
  for (const f of [205.3, 304.4, 369.6, 522.7, 540, 800]) { const x = o(c, 'square', f * 1.5); x.connect(sum); x.start(0); x.stop(dec + 0.1); }
  const e = g(c, 0); env(e, 0, 0.001, 1, dec); chain(sum, bq(c, 'highpass', hp), e, out);
}

const S = {
  kick(c, out, { f0 = 170, f1 = 48, pd = 0.07, dec = 0.5, click = 0.5 } = {}) {
    const x = o(c, 'sine', f0); sweep(x.frequency, f0, f1, pd); const e = g(c, 0); env(e, 0, 0.002, 1, dec); chain(x, e, out); x.start(0); x.stop(dec + 0.1);
    if (click) { const n = ns(c, 0.02), ce = g(c, 0); env(ce, 0, 0.0005, click, 0.012); chain(n, bq(c, 'highpass', 2500), ce, out); n.start(0); }
  },
  snare(c, out, { tone = 190, dec = 0.2, noise = 0.8, lp = 9000 } = {}) {
    const x = o(c, 'triangle', tone); sweep(x.frequency, tone * 1.3, tone, 0.03); const e = g(c, 0); env(e, 0, 0.001, 0.7, 0.09); chain(x, e, out); x.start(0); x.stop(0.3);
    const n = ns(c, dec + 0.1), ne = g(c, 0); env(ne, 0, 0.001, noise, dec); chain(n, bq(c, 'highpass', 1400), bq(c, 'lowpass', lp), ne, out); n.start(0);
  },
  clap(c, out, { dec = 0.18, f = 1300 } = {}) {
    const n = ns(c, 0.6), e = g(c, 0); chain(n, bq(c, 'bandpass', f, 1.1), e, out); n.start(0);
    const t = e.gain; t.setValueAtTime(0, 0);
    for (const s of [0, 0.011, 0.022]) { t.setValueAtTime(0.9, s); t.exponentialRampToValueAtTime(0.08, s + 0.009); }
    t.setValueAtTime(0.85, 0.032); t.exponentialRampToValueAtTime(0.0001, 0.032 + dec);
  },
  hat(c, out, { dec = 0.05, hp = 7500 } = {}) { metal(c, out, dec, hp, 0.6); const n = ns(c, dec + 0.1), e = g(c, 0); env(e, 0, 0.0008, 0.35, dec); chain(n, bq(c, 'highpass', hp + 1000), e, out); n.start(0); },
  cym(c, out, { dec = 1.6, hp = 5000 } = {}) { metal(c, out, dec, hp, 0.5); const n = ns(c, dec + 0.2), e = g(c, 0); env(e, 0, 0.002, 0.5, dec); chain(n, bq(c, 'highpass', hp), e, out); n.start(0); },
  rim(c, out) {
    const x = o(c, 'triangle', 1700), e = g(c, 0); env(e, 0, 0.0005, 0.6, 0.025); chain(x, e, out); x.start(0); x.stop(0.1);
    const y = o(c, 'square', 480), e2 = g(c, 0); env(e2, 0, 0.0005, 0.25, 0.02); chain(y, bq(c, 'bandpass', 480, 2), e2, out); y.start(0); y.stop(0.1);
    const n = ns(c, 0.05), ne = g(c, 0); env(ne, 0, 0.0005, 0.5, 0.03); chain(n, bq(c, 'bandpass', 2200, 3), ne, out); n.start(0);
  },
  tom(c, out, { f0 = 200, f1 = 120, dec = 0.4 } = {}) {
    const x = o(c, 'sine', f0); sweep(x.frequency, f0, f1, dec * 0.8); const e = g(c, 0); env(e, 0, 0.002, 0.9, dec); chain(x, e, out); x.start(0); x.stop(dec + 0.1);
    const n = ns(c, 0.05), ne = g(c, 0); env(ne, 0, 0.001, 0.2, 0.03); chain(n, bq(c, 'lowpass', 3000), ne, out); n.start(0);
  },
  eight(c, out, { dec = 1.6, dist = 0, f = 65.406, punch = 1 } = {}) { // tuned to C (MIDI 36)
    const x = o(c, 'sine', f); x.frequency.setValueAtTime(f * (1 + punch * 1.6), 0); x.frequency.exponentialRampToValueAtTime(f, 0.06);
    const e = g(c, 0); e.gain.setValueAtTime(0, 0); e.gain.linearRampToValueAtTime(1, 0.004); e.gain.setTargetAtTime(0, 0.05, dec / 4);
    let node = chain(x, e); if (dist > 0) node = chain(node, shaper(c, dist), bq(c, 'lowpass', 2400));
    node.connect(out); x.start(0); x.stop(dec * 2.5);
  },
  shaker(c, out) { const n = ns(c, 0.2), e = g(c, 0); e.gain.setValueAtTime(0, 0); e.gain.linearRampToValueAtTime(0.6, 0.015); e.gain.exponentialRampToValueAtTime(0.0001, 0.11); chain(n, bq(c, 'bandpass', 6500, 1.5), e, out); n.start(0); },
  cowbell(c, out) {
    const s = g(c, 0.4); for (const f of [587, 845]) { const x = o(c, 'square', f); x.connect(s); x.start(0); x.stop(0.6); }
    const e = g(c, 0); e.gain.setValueAtTime(0, 0); e.gain.linearRampToValueAtTime(1, 0.002); e.gain.exponentialRampToValueAtTime(0.25, 0.03); e.gain.exponentialRampToValueAtTime(0.0001, 0.4); chain(s, bq(c, 'bandpass', 900, 0.9), e, out);
  },
  conga(c, out, { f = 300 } = {}) {
    const x = o(c, 'sine', f * 1.1); sweep(x.frequency, f * 1.1, f, 0.04); const e = g(c, 0); env(e, 0, 0.002, 1, 0.25); chain(x, e, out); x.start(0); x.stop(0.4);
    const n = ns(c, 0.03), ne = g(c, 0); env(ne, 0, 0.0005, 0.3, 0.01); chain(n, bq(c, 'bandpass', f * 4, 1), ne, out); n.start(0);
  },
  block(c, out) { [1200, 1820].forEach((f, i) => { const x = o(c, i ? 'triangle' : 'sine', f), e = g(c, 0); env(e, 0, 0.0005, i ? 0.3 : 0.8, 0.05); chain(x, e, out); x.start(0); x.stop(0.15); }); },
  triangle(c, out) { [4000, 5300, 7700].forEach((f, i) => { const x = o(c, 'sine', f), e = g(c, 0); env(e, 0, 0.001, 0.4 / (i + 1), 1.2); chain(x, e, out); x.start(0); x.stop(1.4); }); },
  snap(c, out) { const n = ns(c, 0.12), e = g(c, 0); env(e, 0, 0.0005, 1, 0.07); chain(n, bq(c, 'bandpass', 2600, 2.5), e, out); n.start(0); },
  crackle(c, out) {
    const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0); let lp = 0;
    for (let i = 0; i < len; i++) { lp += 0.1 * ((Math.random() * 2 - 1) - lp); d[i] += lp * 0.05; if (Math.random() < 0.0006) { const a = (Math.random() * 0.7 + 0.3) * (Math.random() < 0.5 ? -1 : 1); for (let k = 0; k < 40 && i + k < len; k++) d[i + k] += a * Math.exp(-k / 6) * (Math.random() * 0.5 + 0.5); } }
    const s = c.createBufferSource(); s.buffer = b; s.connect(out); s.start(0);
  },
  riser(c, out) {
    const D = 3, n = ns(c, D), f = bq(c, 'bandpass', 300, 2), e = g(c, 0); sweep(f.frequency, 300, 9000, D);
    e.gain.setValueAtTime(0.0001, 0); e.gain.exponentialRampToValueAtTime(0.8, D - 0.05); e.gain.linearRampToValueAtTime(0, D); chain(n, f, e, out); n.start(0);
    const x = o(c, 'sawtooth', 110), xe = g(c, 0); sweep(x.frequency, 110, 880, D); xe.gain.setValueAtTime(0.0001, 0); xe.gain.exponentialRampToValueAtTime(0.25, D - 0.05); xe.gain.linearRampToValueAtTime(0, D); chain(x, bq(c, 'lowpass', 3000), xe, out); x.start(0); x.stop(D);
  },
  down(c, out) { const D = 2, n = ns(c, D), f = bq(c, 'bandpass', 9000, 2), e = g(c, 0); sweep(f.frequency, 9000, 200, D); e.gain.setValueAtTime(0.8, 0); e.gain.exponentialRampToValueAtTime(0.0001, D); chain(n, f, e, out); n.start(0); },
  impact(c, out) {
    const x = o(c, 'sine', 70); sweep(x.frequency, 70, 28, 1.2); const e = g(c, 0); env(e, 0, 0.003, 1, 1.6); chain(x, e, out); x.start(0); x.stop(2);
    const n = ns(c, 2), ne = g(c, 0); env(ne, 0, 0.002, 0.6, 1.2); chain(n, bq(c, 'lowpass', 900), ne, out); n.start(0); S.cym(c, out, { dec: 1.8, hp: 3000 });
  },
  subdrop(c, out) { const x = o(c, 'sine', 100); sweep(x.frequency, 100, 28, 1.6); const e = g(c, 0); e.gain.setValueAtTime(0, 0); e.gain.linearRampToValueAtTime(1, 0.01); e.gain.exponentialRampToValueAtTime(0.0001, 1.8); chain(x, e, out); x.start(0); x.stop(1.9); },
  laser(c, out) { const x = o(c, 'square', 3200); sweep(x.frequency, 3200, 90, 0.28); const e = g(c, 0); env(e, 0, 0.001, 0.5, 0.3); chain(x, bq(c, 'lowpass', 5000), e, out); x.start(0); x.stop(0.4); }
};
const lp = (f, fn, opts) => (c, out) => { const l = bq(c, 'lowpass', f); l.connect(out); fn(c, l, opts); };
const sat = (k, fn, opts) => (c, out) => { const s = shaper(c, k); s.connect(out); fn(c, s, opts); };

// [path, seconds, generator, metadata]
const LIST = [
  ['Packs/Trap Kit/Kick', 0.6, (c, x) => S.kick(c, x, { f0: 190, f1: 50, dec: 0.45, click: 0.6 })],
  ['Packs/Trap Kit/808', 2.6, (c, x) => S.eight(c, x, { dec: 1.8, dist: 1.5 }), { root: 36, oneshot: false }],
  ['Packs/Trap Kit/Snare', 0.5, (c, x) => S.snare(c, x, { tone: 200, dec: 0.18 })],
  ['Packs/Trap Kit/Clap', 0.5, (c, x) => S.clap(c, x)],
  ['Packs/Trap Kit/Hi-Hat', 0.2, (c, x) => S.hat(c, x, { dec: 0.045 }), { choke: 1 }],
  ['Packs/Trap Kit/Open Hat', 0.6, (c, x) => S.hat(c, x, { dec: 0.35 }), { choke: 1 }],
  ['Packs/Trap Kit/Rim', 0.2, S.rim],
  ['Packs/Trap Kit/Perc', 0.3, (c, x) => S.tom(c, x, { f0: 520, f1: 380, dec: 0.14 })],
  ['Packs/Trap Kit/Crash', 2.2, (c, x) => S.cym(c, x, { dec: 1.8 })],
  ['Packs/Boom Bap Kit/Kick', 0.6, sat(2.2, S.kick, { f0: 130, f1: 46, pd: 0.09, dec: 0.38, click: 0.3 })],
  ['Packs/Boom Bap Kit/Snare', 0.5, lp(6500, S.snare, { tone: 170, dec: 0.24, noise: 1 })],
  ['Packs/Boom Bap Kit/Hat', 0.2, lp(9000, S.hat, { dec: 0.06, hp: 6000 }), { choke: 1 }],
  ['Packs/Boom Bap Kit/Open Hat', 0.5, lp(9000, S.hat, { dec: 0.3, hp: 6000 }), { choke: 1 }],
  ['Packs/Boom Bap Kit/Shaker', 0.3, S.shaker],
  ['Packs/Boom Bap Kit/Rim', 0.2, S.rim],
  ['Packs/House Kit/Kick', 0.6, (c, x) => S.kick(c, x, { f0: 160, f1: 52, pd: 0.05, dec: 0.32, click: 0.45 })],
  ['Packs/House Kit/Clap', 0.5, (c, x) => S.clap(c, x, { dec: 0.22, f: 1100 })],
  ['Packs/House Kit/Closed Hat', 0.2, (c, x) => S.hat(c, x, { dec: 0.035, hp: 8000 }), { choke: 1 }],
  ['Packs/House Kit/Open Hat', 0.6, (c, x) => S.hat(c, x, { dec: 0.28, hp: 8000 }), { choke: 1 }],
  ['Packs/House Kit/Ride', 1.6, (c, x) => S.cym(c, x, { dec: 1.2, hp: 7500 })],
  ['Packs/House Kit/Snare', 0.4, (c, x) => S.snare(c, x, { tone: 230, dec: 0.14 })],
  ['Packs/Lo-Fi Kit/Kick', 0.6, lp(700, S.kick, { f0: 140, f1: 48, dec: 0.4, click: 0.2 })],
  ['Packs/Lo-Fi Kit/Snare', 0.5, lp(3200, S.snare, { tone: 180, dec: 0.22 })],
  ['Packs/Lo-Fi Kit/Hat', 0.2, lp(5000, S.hat, { dec: 0.05, hp: 5000 }), { choke: 1 }],
  ['Packs/Lo-Fi Kit/Snap', 0.2, S.snap],
  ['Packs/Lo-Fi Kit/Vinyl Crackle', 2.05, S.crackle],
  ['Packs/808s/808 Clean', 2.6, (c, x) => S.eight(c, x, { dec: 1.6 }), { root: 36, oneshot: false }],
  ['Packs/808s/808 Distorted', 2.6, (c, x) => S.eight(c, x, { dec: 1.6, dist: 3 }), { root: 36, oneshot: false }],
  ['Packs/808s/808 Long', 4, (c, x) => S.eight(c, x, { dec: 3 }), { root: 36, oneshot: false }],
  ['Packs/808s/808 Punchy', 1.6, (c, x) => S.eight(c, x, { dec: 0.8, punch: 2.2, dist: 1.2 }), { root: 36, oneshot: false }],
  ['Packs/Percussion/Cowbell', 0.5, S.cowbell],
  ['Packs/Percussion/Conga Hi', 0.4, (c, x) => S.conga(c, x, { f: 330 })],
  ['Packs/Percussion/Conga Lo', 0.4, (c, x) => S.conga(c, x, { f: 220 })],
  ['Packs/Percussion/Woodblock', 0.2, S.block],
  ['Packs/Percussion/Triangle', 1.5, S.triangle],
  ['Packs/Percussion/Tom Hi', 0.5, (c, x) => S.tom(c, x, { f0: 220, f1: 150 })],
  ['Packs/Percussion/Tom Lo', 0.6, (c, x) => S.tom(c, x, { f0: 120, f1: 75, dec: 0.5 })],
  ['Packs/FX/Riser', 3.1, S.riser],
  ['Packs/FX/Downlifter', 2.1, S.down],
  ['Packs/FX/Impact', 2.4, S.impact],
  ['Packs/FX/Sub Drop', 2, S.subdrop],
  ['Packs/FX/Laser', 0.45, S.laser],
  ['Packs/FX/Reverse Crash', 2.2, (c, x) => S.cym(c, x, { dec: 1.8 }), { reverse: true }]
];
const IRS = [['Small Room', 0.45, 0.6, 0.8, 0.2], ['Studio', 0.8, 0.5, 0.9, 0.35], ['Plate', 1.8, 0.25, 1, 0.1], ['Bright Chamber', 1.4, 0.1, 0.9, 0.5], ['Dark Room', 1.0, 0.9, 0.7, 0.3], ['Hall', 2.8, 0.45, 1, 0.7], ['Cathedral', 6, 0.55, 1, 1]];

function normalize(b, peak) {
  let m = 0; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > m) m = a; } }
  if (m > 0) { const k = peak / m; for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] *= k; } }
}

export async function buildFactory(sr, onProgress) {
  const out = []; let done = 0; const total = LIST.length + IRS.length;
  const one = async ([path, dur, fn, meta = {}]) => {
    const c = new OfflineAudioContext(1, Math.ceil(sr * dur), sr);
    fn(c, c.destination);
    let b = await c.startRendering(); normalize(b, 0.9);
    if (meta.reverse) b = reverseBuffer(b);
    const name = path.split('/').pop();
    out.push({ id: 'f:' + path, name, path, buffer: b, kind: 'sample', factory: true, root: meta.root ?? 60, oneshot: meta.oneshot ?? true, choke: meta.choke ?? 0 });
    onProgress?.(++done, total);
  };
  for (let i = 0; i < LIST.length; i += 6) await Promise.all(LIST.slice(i, i + 6).map(one));
  const fake = { sampleRate: sr, createBuffer: (ch, len, rate) => new AudioBuffer({ numberOfChannels: ch, length: len, sampleRate: rate }) };
  for (const [name, decay, damp, width, size] of IRS) {
    out.push({ id: 'f:Impulses/' + name, name, path: 'Impulses/' + name, buffer: genIR(fake, decay, damp, width, size), kind: 'ir', factory: true });
    onProgress?.(++done, total);
  }
  const order = new Map(LIST.map((l, i) => ['f:' + l[0], i]));
  out.sort((a, b) => (order.get(a.id) ?? 999) - (order.get(b.id) ?? 999));
  return out;
}
