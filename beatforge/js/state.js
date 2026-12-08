// state.js — project model, event collection (pure), and IndexedDB sample storage.
import { uid } from './util.js';
import { defaultParams } from './instruments.js';

export const PPQ = 96, STEP = 24, BEAT = 96, BAR = 384;
export const COLORS = ['#5b8def', '#e85d75', '#53c08f', '#f2a541', '#a77bf3', '#3fc1c9', '#ef7f4d', '#c9d34a', '#d96fc4', '#8aa0b4'];
export const NINSERTS = 24;

export function patLen(pat) {
  if (!pat) return BAR;
  let end = pat.steps * STEP;
  for (const k in pat.notes) for (const n of pat.notes[k]) end = Math.max(end, n.t + n.d);
  return Math.max(BAR, Math.ceil(end / BAR) * BAR);
}
export function songLen(p) { let e = 0; for (const c of p.playlist.clips) e = Math.max(e, c.start + c.len); return Math.max(BAR, Math.ceil(e / BAR) * BAR); }
export const getPat = (p, id) => p.patterns.find(x => x.id === id);

export function newChannel(type, name, extra = {}) {
  return { id: uid(), type, name, color: COLORS[Math.floor(Math.random() * COLORS.length)], vol: 0.78, pan: 0, pitch: 0, mute: false, mixer: 0, params: defaultParams(type, extra.preset), ...extra };
}
export function newPattern(p) {
  let n = p.patterns.length + 1; while (p.patterns.some(x => x.name === 'Pattern ' + n)) n++;
  return { id: uid(), name: 'Pattern ' + n, steps: 16, color: COLORS[(n - 1) % COLORS.length], notes: {} };
}
export function newMixer() {
  const m = [];
  for (let i = 0; i <= NINSERTS; i++) m.push({ name: i === 0 ? 'Master' : 'Insert ' + i, vol: 1, pan: 0, mute: false, solo: false, route: 0, fx: Array(8).fill(null) });
  return m;
}

export function newProject(samples, demo = true) {
  const p = {
    v: 2, name: 'Untitled', bpm: 140, swing: 0, master: 0.8, mode: 'pat', songPos: 0, channels: [], patterns: [], cur: null, sel: null,
    playlist: { tracks: Array.from({ length: 24 }, (_, i) => ({ name: 'Track ' + (i + 1), mute: false })), clips: [] },
    mixer: newMixer(), autos: []
  };
  const pat = newPattern(p); p.patterns.push(pat); p.cur = pat.id;
  const add = (sid, name, ins, extra = {}) => {
    const s = samples.get(sid);
    const ch = newChannel('sampler', name, { sampleId: sid, mixer: ins, ...extra });
    ch.params.root = s?.root ?? 60; ch.params.oneshot = s?.oneshot === false ? 0 : 1; ch.params.choke = s?.choke || 0;
    p.channels.push(ch); p.mixer[ins].name = name; return ch;
  };
  const kick = add('f:Packs/Trap Kit/Kick', 'Kick', 1, { color: '#e85d75' });
  const clap = add('f:Packs/Trap Kit/Clap', 'Clap', 2, { color: '#f2a541' });
  const hat = add('f:Packs/Trap Kit/Hi-Hat', 'Hat', 3, { color: '#c9d34a' });
  const snare = add('f:Packs/Trap Kit/Snare', 'Snare', 4, { color: '#53c08f' });
  const bass = add('f:Packs/Trap Kit/808', '808', 5, { color: '#a77bf3' });
  const syn = newChannel('wavecraft', 'Wavecraft', { mixer: 6, color: '#3fc1c9', preset: 'Pluck' });
  p.channels.push(syn); p.mixer[6].name = 'Wavecraft';
  p.mixer[6].fx[0] = { type: 'delay', on: true, mix: 1, params: { sync: 6, fb: 0.35, wet: 0.25, dry: 1, lc: 300, hc: 6000, pp: 1, time: 300 } };
  p.mixer[6].fx[1] = { type: 'reverb', on: true, mix: 1, params: { decay: 2.4, size: 0.6, damp: 0.45, width: 1, pre: 20, lc: 200, hc: 8000, wet: 0.22, dry: 1 } };
  p.sel = kick.id;
  if (demo) {
    const st = (ch, steps, v = 0.78) => { pat.notes[ch.id] = steps.map(i => ({ t: i * STEP, d: STEP, k: 60, v })); };
    st(kick, [0, 10]); st(clap, [4, 12]); st(hat, [0, 2, 4, 6, 8, 10, 12, 14, 15], 0.6); st(snare, []);
    pat.notes[bass.id] = [{ t: 0, d: 8 * STEP, k: 36, v: 0.8 }, { t: 10 * STEP, d: 6 * STEP, k: 39, v: 0.8 }];
    pat.notes[syn.id] = [[0, 72], [3, 75], [6, 79], [8, 77], [11, 75], [14, 74]].map(([s, k]) => ({ t: s * STEP, d: 2 * STEP, k, v: 0.7 }));
    for (let b = 0; b < 4; b++) p.playlist.clips.push({ id: uid(), kind: 'pattern', ref: pat.id, track: 0, start: b * BAR, len: BAR, off: 0 });
  }
  return p;
}

// Fill in anything missing from older/foreign project files.
export function normalizeProject(p) {
  p.v = 2; p.bpm ||= 140; p.swing ??= 0; p.master ??= 0.8; p.mode ||= 'pat'; p.songPos ||= 0;
  p.channels ||= []; p.patterns ||= []; p.autos ||= []; p.playlist ||= { tracks: [], clips: [] };
  while (p.playlist.tracks.length < 24) p.playlist.tracks.push({ name: 'Track ' + (p.playlist.tracks.length + 1), mute: false });
  p.mixer ||= newMixer();
  while (p.mixer.length <= NINSERTS) p.mixer.push({ name: 'Insert ' + p.mixer.length, vol: 1, pan: 0, mute: false, solo: false, route: 0, fx: Array(8).fill(null) });
  for (const m of p.mixer) { m.fx ||= []; while (m.fx.length < 8) m.fx.push(null); }
  if (!p.patterns.length) { const pt = newPattern(p); p.patterns.push(pt); }
  if (!getPat(p, p.cur)) p.cur = p.patterns[0].id;
  for (const ch of p.channels) { ch.params ||= {}; ch.vol ??= 0.78; ch.pan ??= 0; ch.pitch ??= 0; ch.mixer ??= 0; }
  return p;
}

// Swing pushes every second 16th note later (0..1 of half a step).
export const swingOff = (p, tick) => (((tick % 48) + 48) % 48 === 24 ? p.swing * 12 : 0);

// Events whose start falls in content range [a, b). mode 'pat' uses pattern curId; 'song' walks the playlist.
export function collectEvents(p, mode, curId, a, b, first) {
  const out = [];
  const pushPat = (pat, base, from, to, lo, hi) => {
    const PL = patLen(pat);
    for (const chId in pat.notes) {
      for (const n of pat.notes[chId]) {
        let r = Math.max(0, Math.floor((from - base - n.t) / PL));
        for (; ; r++) {
          const t = base + r * PL + n.t; if (t >= to) break;
          if (t >= from && t >= lo && t < hi) out.push({ kind: 'note', tick: t, ch: chId, key: n.k, vel: n.v, dur: n.d, sl: n.sl, po: n.po, pn: n.pn, fp: n.fp });
          if (PL <= 0) break;
        }
      }
    }
  };
  if (mode !== 'song') {
    const pat = getPat(p, curId); if (!pat) return out;
    for (const chId in pat.notes) for (const n of pat.notes[chId]) if (n.t >= a && n.t < b) out.push({ kind: 'note', tick: n.t, ch: chId, key: n.k, vel: n.v, dur: n.d, sl: n.sl, po: n.po, pn: n.pn, fp: n.fp });
  } else {
    for (const c of p.playlist.clips) {
      if (p.playlist.tracks[c.track]?.mute) continue;
      const cs = c.start, ce = c.start + c.len; if (ce <= a || cs >= b) continue;
      if (c.kind === 'pattern') { const pat = getPat(p, c.ref); if (pat) pushPat(pat, cs - (c.off || 0), Math.max(a, cs), Math.min(b, ce), cs, ce); }
      else if (c.kind === 'audio') {
        if (cs >= a && cs < b) out.push({ kind: 'clip', tick: cs, ch: c.ref, off: c.off || 0, dur: c.len });
        else if (first && cs < a && ce > a) out.push({ kind: 'clip', tick: a, ch: c.ref, off: (c.off || 0) + (a - cs), dur: ce - a });
      }
    }
  }
  out.sort((x, y) => x.tick - y.tick || (x.sl ? 1 : 0) - (y.sl ? 1 : 0));
  return out;
}

/* ---------- IndexedDB: user samples ---------- */
// 'samples' holds the audio bytes; 'meta' holds just names/paths so startup never has to read the audio.
const DBN = 'beatforge', ST = 'samples', MT = 'meta';
let dbp = null;
function db() {
  return dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open(DBN, 2);
    r.onupgradeneeded = e => {
      const d = r.result, t = r.transaction;
      if (!d.objectStoreNames.contains(ST)) d.createObjectStore(ST, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(MT)) {
        const m = d.createObjectStore(MT, { keyPath: 'id' });
        if (e.oldVersion >= 1) t.objectStore(ST).openCursor().onsuccess = ev => { const c = ev.target.result; if (!c) return; const v = c.value; m.put({ id: v.id, name: v.name, path: v.path, kind: v.kind }); c.continue(); };
      }
    };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const tx = async (stores, mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(stores, mode); const r = fn(t); t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error); }); };
export const dbPut = rec => tx([ST, MT], 'readwrite', t => { t.objectStore(MT).put({ id: rec.id, name: rec.name, path: rec.path, kind: rec.kind }); return t.objectStore(ST).put(rec); });
export const dbDel = id => tx([ST, MT], 'readwrite', t => { t.objectStore(MT).delete(id); return t.objectStore(ST).delete(id); });
export const dbGet = id => tx([ST], 'readonly', t => t.objectStore(ST).get(id));
export const dbMeta = () => tx([MT], 'readonly', t => t.objectStore(MT).getAll());
export const dbAll = () => tx([ST], 'readonly', t => t.objectStore(ST).getAll());
