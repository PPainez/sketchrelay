// theory.js — scales, chord naming, chord progressions and a simple riff generator.
import { NOTES } from './util.js';

export const SCALES = { 'No scale': null, Major: [0, 2, 4, 5, 7, 9, 11], Minor: [0, 2, 3, 5, 7, 8, 10], 'Harmonic minor': [0, 2, 3, 5, 7, 8, 11], 'Pentatonic major': [0, 2, 4, 7, 9], 'Pentatonic minor': [0, 3, 5, 7, 10], Blues: [0, 3, 5, 6, 7, 10], Dorian: [0, 2, 3, 5, 7, 9, 10], Phrygian: [0, 1, 3, 5, 7, 8, 10], Lydian: [0, 2, 4, 6, 7, 9, 11], Mixolydian: [0, 2, 4, 5, 7, 9, 10] };

const SHAPES = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['dim', [0, 3, 6]], ['aug', [0, 4, 8]], ['sus2', [0, 2, 7]], ['sus4', [0, 5, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]], ['m7b5', [0, 3, 6, 10]], ['dim7', [0, 3, 6, 9]], ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['add9', [0, 2, 4, 7]], ['madd9', [0, 2, 3, 7]], ['9', [0, 2, 4, 7, 10]], ['maj9', [0, 2, 4, 7, 11]], ['m9', [0, 2, 3, 7, 10]], ['5', [0, 7]], ['7sus4', [0, 5, 7, 10]], ['mMaj7', [0, 3, 7, 11]]];

// Name a set of MIDI keys, e.g. [60, 63, 67] -> "Cm".
export function chordName(keys) {
  if (!keys.length) return '';
  const pcs = [...new Set(keys.map(k => ((k % 12) + 12) % 12))].sort((a, b) => a - b), bass = ((Math.min(...keys) % 12) + 12) % 12;
  if (pcs.length === 1) return NOTES[pcs[0]];
  let best = null;
  for (const r of pcs) {
    const rel = pcs.map(p => (p - r + 12) % 12).sort((a, b) => a - b).join(',');
    for (const [suf, iv] of SHAPES) if ([...iv].sort((a, b) => a - b).join(',') === rel) { const sc = (r === bass ? 0 : 1) + suf.length * 0.01; if (!best || sc < best.sc) best = { sc, name: NOTES[r] + suf + (r === bass ? '' : '/' + NOTES[bass]) }; }
  }
  return best ? best.name : pcs.map(p => NOTES[p]).join(' ');
}

export const PROGRESSIONS = {
  'i – VI – III – VII (trap / emotional)': { scale: 'Minor', deg: [0, 5, 2, 6] },
  'i – iv – VI – v (dark)': { scale: 'Minor', deg: [0, 3, 5, 4] },
  'i – VII – VI – VII (drill)': { scale: 'Minor', deg: [0, 6, 5, 6] },
  'i – VI – iv – V (sad)': { scale: 'Harmonic minor', deg: [0, 5, 3, 4] },
  'i – iv – i – V (moody)': { scale: 'Harmonic minor', deg: [0, 3, 0, 4] },
  'I – V – vi – IV (pop)': { scale: 'Major', deg: [0, 4, 5, 3] },
  'vi – IV – I – V (anthem)': { scale: 'Major', deg: [5, 3, 0, 4] },
  'I – vi – IV – V (50s)': { scale: 'Major', deg: [0, 5, 3, 4] },
  'ii – V – I – vi (jazzy)': { scale: 'Major', deg: [1, 4, 0, 5] },
  'IV – V – iii – vi (r&b)': { scale: 'Major', deg: [3, 4, 2, 5] },
  'i – iv (two-chord vamp)': { scale: 'Dorian', deg: [0, 3] }
};

// Diatonic chord on a scale degree (triad, 7th or 9th), returned as pitch classes above the root note.
function diatonic(scale, deg, size) {
  const out = []; for (let i = 0; i < size; i++) { const d = deg + i * 2, oct = Math.floor(d / scale.length); out.push(scale[d % scale.length] + 12 * oct); }
  return out;
}
// Build a progression with smooth voice leading. Returns [{t, d, k, v}].
export function progression({ root = 0, scale, deg, size = 3, barsPer = 1, octave = 5, bass = true, startTick = 0, vel = 0.75 }) {
  const sc = SCALES[scale] || SCALES.Minor, notes = [], len = barsPer * 384; let prev = null;
  deg.forEach((dg, i) => {
    const base = 12 * octave + root;
    let voicing = diatonic(sc, dg, size).map(x => base + x);
    if (prev) {
      // try inversions and octave shifts; keep the one closest to the previous chord
      let best = voicing, bd = Infinity; const cands = [];
      for (let inv = 0; inv < size; inv++) { const v = voicing.map((k, j) => j < inv ? k + 12 : k).sort((a, b) => a - b); cands.push(v, v.map(k => k - 12)); }
      for (const c of cands) { const d = c.reduce((s, k, j) => s + Math.abs(k - (prev[j] ?? prev[prev.length - 1])), 0); if (d < bd) { bd = d; best = c; } }
      voicing = best;
    }
    prev = voicing;
    const t = startTick + i * len;
    for (const k of voicing) notes.push({ t, d: len, k, v: vel });
    if (bass) { const bk = base - 12 + sc[dg % sc.length]; notes.push({ t, d: len, k: bk >= 12 * octave ? bk - 12 : bk, v: vel * 0.9 }); }
  });
  return notes;
}

// Scale-aware riff: builds a short motif and repeats it with variation.
export function riff({ root = 0, scale = 'Minor', bars = 2, octave = 5, step = 24, density = 0.6, range = 1, seed = Math.random() * 1e9 }) {
  const sc = SCALES[scale] || SCALES.Minor; let s = seed >>> 0 || 7;
  const rnd = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  const pool = []; for (let o = 0; o <= range; o++) for (const iv of sc) pool.push(12 * octave + root + iv + 12 * o);
  const motifLen = 384, out = []; let idx = Math.floor(pool.length / 3), motif = [];
  for (let t = 0; t < motifLen; t += step) {
    if (rnd() > density && t > 0) continue;
    const r = rnd(); idx += r < 0.4 ? 1 : r < 0.8 ? -1 : r < 0.9 ? 2 : -2; idx = Math.max(0, Math.min(pool.length - 1, idx));
    let d = step; if (rnd() < 0.3) d = step * 2;
    motif.push({ t, d: Math.min(d, motifLen - t), k: pool[idx], v: 0.6 + rnd() * 0.3 });
  }
  for (let b = 0; b < bars; b++) for (const n of motif) {
    const vary = b % 2 === 1 && rnd() < 0.35; const k = vary ? pool[Math.max(0, Math.min(pool.length - 1, pool.indexOf(n.k) + (rnd() < 0.5 ? 1 : -1)))] : n.k;
    out.push({ ...n, t: n.t + b * motifLen, k: k ?? n.k });
  }
  // end on the root for a resolved feel
  if (out.length) out[out.length - 1].k = 12 * octave + root;
  return out;
}
