// main.js — BeatForge Studio bootstrap: app state, history, persistence, top bar, keyboard/MIDI, file import/export.
import { $, h, uid, knob, numbox, select, toggle, popup, toast, setHintEl, hint, download, isTyping, askText, debounce, noteName } from './util.js';
import { Engine, renderProject, encodeWav } from './engine.js';
import { analyze, makeSlices, sliceNotes, cut } from './slicer.js';
import { writeMidi, readMidi, zip } from './files.js';
import { buildFactory } from './kits.js';
import { STEP, BEAT, BAR, COLORS, getPat, patLen, songLen, collectEvents, newChannel, newPattern, newProject, normalizeProject, dbPut, dbAll, dbGet, dbMeta } from './state.js';
import { defaultParams } from './instruments.js';
import { fxDefaults } from './fx.js';
import { initWindows, win, getWin, resetLayout } from './ui/windows.js';
import { initBrowser } from './ui/browser.js';
import { initRack } from './ui/rack.js';
import { initPiano } from './ui/piano.js';
import { initPlaylist } from './ui/playlist.js';
import { initMixer } from './ui/mixer.js';
import { initPlugins } from './ui/plugins.js';
import { initAutomation } from './ui/autoedit.js';
import { renderHome, homeGet, homePut, projectDialog, summarize, PROJECT_COLORS } from './home.js';

const PKEY = 'bf_project_v2';
const bus = new EventTarget();
const app = window.BF = {
  p: null, samples: new Map(), engine: null, activeWin: null, rec: false, kbOct: 5, views: {}, kbOn: localStorage.getItem('bf_kb') !== '0', liveKeys: new Map(),
  on(t, fn) { const l = e => fn(e.detail); bus.addEventListener(t, l); return () => bus.removeEventListener(t, l); },
  emit(t, d) { bus.dispatchEvent(new CustomEvent(t, { detail: d })); },
  pat() { return getPat(app.p, app.p.cur) || app.p.patterns[0]; },
  chan(id) { return app.p.channels.find(c => c.id === id); },
  touch(what) { app.engine.graph?.reconcile(app.p); app.emit('change', what); save(); if (what !== 'param' && what !== 'notes-live') app.ensureProjectSamples(); },
  commit(what) { app.touch(what); pushHist(); }
};

/* ---------------- history & persistence ---------------- */
let hist = [], hi = -1;
function pushHist() { const s = JSON.stringify(app.p); if (hist[hi] === s) return; hist = hist.slice(0, hi + 1); hist.push(s); if (hist.length > 120) hist.shift(); hi = hist.length - 1; }
function restore(s) { app.p = normalizeProject(JSON.parse(s)); app.engine.graph.reconcile(app.p); app.emit('change', 'undo'); save(); }
app.undo = () => { if (hi > 0) { hi--; restore(hist[hi]); hint('Undo'); } };
app.redo = () => { if (hi < hist.length - 1) { hi++; restore(hist[hi]); hint('Redo'); } };
const save = debounce(() => { try { localStorage.setItem(PKEY, JSON.stringify(app.p)); } catch { /* quota */ } }, 700);
function loadProject(p, homeId = null) { app.homeId = homeId; if (homeId) localStorage.setItem('bf_home_id', homeId); else localStorage.removeItem('bf_home_id'); app.p = normalizeProject(p); app.engine.graph.reconcile(app.p); hist = []; hi = -1; pushHist(); app.emit('change', 'all'); save(); }

/* ---------------- samples & import ---------------- */
const AUDIO_RE = /\.(wav|mp3|ogg|oga|flac|aif|aiff|m4a|aac|webm|opus)$/i;
// ---- lazy samples: only names are known at startup; audio is decoded the first time something needs it ----
const loading = new Map();
app.loadSample = id => {
  const s = app.samples.get(id); if (!s) return Promise.resolve(null);
  s.used = performance.now(); if (s.buffer) return Promise.resolve(s);
  if (loading.has(id)) return loading.get(id);
  const pr = (async () => {
    try { const r = await dbGet(id); if (!r) return null; s.buffer = await app.engine.ctx.decodeAudioData(r.data); s.oneshot = s.buffer.duration < 3; }
    catch { return null; } finally { loading.delete(id); }
    for (const st of app.engine.graph?.strips || []) for (const sl of st.slots) if (sl?.fx.p?.ir === id) sl.fx.apply('ir'); // reverb impulses
    app.emit('sample-loaded', id); dropSpare(); return s;
  })();
  loading.set(id, pr); return pr;
};
// Free memory: a user sample stays decoded only while the project uses it, it is previewing/loading,
// or it is the item selected in the browser (so a drag into the rack is instant).
function projectSampleIds() {
  const ids = new Set(); for (const c of app.p?.channels || []) if (c.sampleId) ids.add(c.sampleId);
  for (const m of app.p?.mixer || []) for (const f of m.fx) if (typeof f?.params?.ir === 'string') ids.add(f.params.ir);
  return ids;
}
function dropSpare() {
  const keep = projectSampleIds(), e = app.engine;
  for (const id of [e?.pvInfo?.id, e?._pvWant, app.browserSel, ...loading.keys()]) if (id) keep.add(id);
  for (const s of app.samples.values()) if (!s.factory && s.buffer && !keep.has(s.id)) { s.buffer = null; s.rev = null; s.revIR = null; }
}
app.dropSpare = dropSpare;
app.ensureProjectSamples = async (onProgress) => {
  const need = [...projectSampleIds()].filter(id => { const s = app.samples.get(id); return s && !s.buffer; }); if (!need.length) return;
  let done = 0; const q = [...need];
  await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) { await app.loadSample(q.shift()); onProgress?.(++done, need.length); } }));
  app.emit('change', 'samples-loaded');
};
app.on('change', w => { if (w === 'channels' || w === 'chan' || w === 'all' || w === 'undo' || w === 'mixer') setTimeout(dropSpare, 0); });
app.importFiles = async files => {
  const ids = [], many = files.length > 12;
  for (const { file, path } of files) {
    if (!AUDIO_RE.test(file.name) && !(file.type || '').startsWith('audio/')) continue;
    const data = await file.arrayBuffer(); let buffer = null;
    // big kits: just store them (decoded later when used); a few files: decode now to check they work
    if (!many) { try { buffer = await app.engine.ctx.decodeAudioData(data.slice(0)); } catch { toast('Couldn’t read ' + file.name); continue; } }
    const id = 'u:' + uid(), name = file.name.replace(/\.[^.]+$/, ''), full = path + '/' + name;
    const kind = /impulse|\bir\b|reverb|convol/i.test(full) ? 'ir' : 'sample';
    try { await dbPut({ id, name, path: full, kind, data }); } catch { /* storage full: keep for this session */ }
    app.samples.set(id, { id, name, path: full, buffer, kind, factory: false, root: 60, oneshot: buffer ? buffer.duration < 3 : true, used: performance.now() });
    ids.push(id);
  }
  if (ids.length) app.emit('samples');
  return ids;
};
app.filesFromDrop = async dt => {
  const out = [], entries = [...(dt.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean), plain = [...(dt.files || [])];
  if (!entries.length) return plain.map(f => ({ file: f, path: 'My Samples/Imported' }));
  const walk = async (entry, path) => {
    if (entry.isFile) { const f = await new Promise((res, rej) => entry.file(res, rej)); out.push({ file: f, path: path === 'My Samples' ? 'My Samples/Imported' : path }); }
    else if (entry.isDirectory) { const r = entry.createReader(); let batch; do { batch = await new Promise((res, rej) => r.readEntries(res, rej)); for (const e of batch) await walk(e, path + '/' + entry.name); } while (batch.length); }
  };
  for (const e of entries) await walk(e, 'My Samples');
  return out;
};
async function loadUserSamples() {
  let recs = []; try { recs = await dbMeta(); } catch { return; }
  for (const r of recs) app.samples.set(r.id, { id: r.id, name: r.name, path: r.path, buffer: null, kind: r.kind || 'sample', factory: false, root: 60, oneshot: true });
}

/* ---------------- channel / pattern helpers ---------------- */
function freeInsert() { const used = new Set(app.p.channels.map(c => c.mixer)); for (let i = 1; i < app.p.mixer.length; i++) if (!used.has(i) && !app.p.mixer[i].fx.some(Boolean)) return i; return 0; }
function link(ch) { const i = freeInsert(); ch.mixer = i; if (i && /^Insert \d+$/.test(app.p.mixer[i].name)) app.p.mixer[i].name = ch.name; }
app.presetParams = (type, name) => defaultParams(type, name);
app.addChannel = (type, preset) => {
  const names = { wavecraft: 'Wavecraft', zenith: 'Zenith', sampler: 'Sampler', slicer: 'Loop Slicer' };
  const ch = newChannel(type, preset && preset !== 'Init' ? preset : names[type], { preset, color: COLORS[app.p.channels.length % COLORS.length] });
  link(ch); app.p.channels.push(ch); app.p.sel = ch.id; app.commit('channels'); toast('Added ' + ch.name); return ch;
};
app.addSamplerChannel = (sid, o = {}) => {
  const s = app.samples.get(sid);
  const ch = newChannel('sampler', s?.name || 'Sampler', { sampleId: sid, color: COLORS[app.p.channels.length % COLORS.length] });
  ch.params.root = s?.root ?? 60; ch.params.oneshot = s?.oneshot === false ? 0 : 1; ch.params.choke = s?.choke || 0;
  link(ch); app.p.channels.push(ch); app.p.sel = ch.id; if (!o.quiet) app.commit('channels'); return ch;
};
app.replaceSample = (chId, sid) => {
  const ch = app.chan(chId), s = app.samples.get(sid); if (!ch || !s) return;
  if (ch.type !== 'sampler' && ch.type !== 'audioclip') { toast('That channel isn’t a sampler'); return; }
  ch.sampleId = sid; if (/^(Sampler|Kick|Clap|Hat|Snare|808)$/.test(ch.name) || ch.name === app.samples.get(ch.sampleId)?.name) ch.name = s.name;
  ch.params.root = s.root ?? ch.params.root; if (s.oneshot === false) ch.params.oneshot = 0;
  app.commit('sample'); toast(ch.name + ' → ' + s.name);
};
app.audioClipChannel = sid => {
  let ch = app.p.channels.find(c => c.type === 'audioclip' && c.sampleId === sid); if (ch) return ch;
  const s = app.samples.get(sid);
  ch = newChannel('audioclip', s?.name || 'Audio', { sampleId: sid, color: '#3d8aa3' }); ch.params = { gain: 1 };
  link(ch); app.p.channels.push(ch); return ch;
};
app.addAudioClip = sid => { const ch = app.audioClipChannel(sid); const end = app.p.playlist.clips.filter(c => c.track === 1).reduce((m, c) => Math.max(m, c.start + c.len), 0); app.views.playlist.newClip({ kind: 'audio', ref: ch.id }, 1, Math.ceil(end / BAR) * BAR); app.commit('playlist'); app.showWin('playlist'); };
app.cloneChannel = id => { const ch = app.chan(id); if (!ch) return; const c = JSON.parse(JSON.stringify(ch)); c.id = uid(); c.name = ch.name + ' (2)'; app.p.channels.splice(app.p.channels.indexOf(ch) + 1, 0, c); for (const p of app.p.patterns) if (p.notes[id]) p.notes[c.id] = p.notes[id].map(n => ({ ...n })); app.p.sel = c.id; app.commit('channels'); };
app.deleteChannel = id => {
  const i = app.p.channels.findIndex(c => c.id === id); if (i < 0) return;
  app.p.channels.splice(i, 1); for (const p of app.p.patterns) delete p.notes[id];
  app.p.playlist.clips = app.p.playlist.clips.filter(c => !(c.kind === 'audio' && c.ref === id));
  if (app.p.sel === id) app.p.sel = app.p.channels[Math.max(0, i - 1)]?.id || null;
  getWin('ch:' + id)?.close(); app.commit('channels');
};
/* ---- Loop Slicer ---- */
app.slicerAnalyze = (ch, keep = {}) => {
  const s = app.samples.get(ch.sampleId); if (!s?.buffer) return null;
  const { params, perfect } = analyze(s.id, s.buffer, { ...ch.params, ...keep });
  ch.params = params; return perfect;
};
app.slicerReslice = ch => { const s = app.samples.get(ch.sampleId); if (s?.buffer) ch.params.slices = makeSlices(s.id, s.buffer, ch.params); };
app.slicerPattern = (ch, quiet) => {
  const pat = app.pat(), notes = sliceNotes(ch.params); pat.notes[ch.id] = notes;
  pat.steps = Math.min(64, Math.max(pat.steps, ch.params.bars * 16));
  app.commit('notes'); if (!quiet) toast(`Pattern “${pat.name}” now plays the loop (${ch.params.slices.length} slices)`);
};
app.openInSlicer = (sid, chId) => {
  const s = app.samples.get(sid); if (!s) return;
  if (!s.buffer) { app.loadSample(sid).then(r => r && app.openInSlicer(sid, chId)); return; }
  let ch = chId && app.chan(chId);
  if (!ch) { ch = newChannel('slicer', s.name, { sampleId: sid, color: '#ef7f4d' }); link(ch); app.p.channels.push(ch); }
  else ch.sampleId = sid;
  app.p.sel = ch.id;
  const perfect = app.slicerAnalyze(ch);
  app.slicerPattern(ch, true);
  toast(`${s.name}: ${(+ch.params.bpm.toFixed(2))} BPM · ${ch.params.bars} bar${ch.params.bars > 1 ? 's' : ''}${perfect ? ' (exact loop)' : ''} · ${ch.params.slices.length} slices · pattern made`, 3600);
  app.openChannel(ch.id); return ch;
};
// Save the trimmed loop (optionally re-timed to the project tempo) or every slice as new samples.
app.slicerExport = async (ch, what) => {
  const s = await app.loadSample(ch.sampleId), p = ch.params; if (!s) return;
  const base = s.name.replace(/\s*\(.*\)$/, ''), out = [];
  const add = async (buffer, path, name) => {
    const data = await encodeWav(buffer).arrayBuffer(), id = 'u:' + uid();
    try { await dbPut({ id, name, path: path + '/' + name, kind: 'sample', data }); } catch { /* */ }
    app.samples.set(id, { id, name, path: path + '/' + name, buffer, kind: 'sample', factory: false, root: 60, oneshot: true }); out.push(id);
  };
  if (what === 'loop') await add(cut(s.buffer, p.start, p.end), 'My Samples/Loops', `${base} ${+p.bpm.toFixed(2)}bpm ${p.bars}bar`);
  else if (what === 'tempo') { const rate = app.p.bpm / p.bpm; await add(cut(s.buffer, p.start, p.end, rate), 'My Samples/Loops', `${base} ${app.p.bpm}bpm ${p.bars}bar`); }
  else for (let i = 0; i < p.slices.length; i++) await add(cut(s.buffer, p.slices[i], p.slices[i + 1] ?? p.end), 'My Samples/Slices/' + base, `${base} ${String(i + 1).padStart(2, '0')}`);
  app.emit('samples'); toast(`Saved ${out.length} sample${out.length > 1 ? 's' : ''} to My Samples/${what === 'slices' ? 'Slices' : 'Loops'}`);
  return out;
};
/* ---- splitting patterns (FL: Split by channel) ---- */
// First track at or below `from` that is empty over [start, start+len); adds tracks if needed.
function freeTrack(from, start, len, taken) {
  const T = app.p.playlist.tracks;
  for (let i = from; ; i++) {
    if (i >= T.length) T.push({ name: 'Track ' + (T.length + 1), mute: false });
    const busy = app.p.playlist.clips.some(c => c.track === i && c.start < start + len && c.start + c.len > start) || taken.some(c => c.track === i && c.start < start + len && c.start + c.len > start);
    if (!busy) return i;
  }
}
// Put the new patterns where the original's clips were, stacked on free tracks.
function replaceClips(patId, newPats, keepOriginal) {
  const old = app.p.playlist.clips.filter(c => c.kind === 'pattern' && c.ref === patId);
  if (!keepOriginal) app.p.playlist.clips = app.p.playlist.clips.filter(c => !old.includes(c));
  const added = [];
  for (const c of old) {
    let tr = keepOriginal ? c.track + 1 : c.track;
    for (const np of newPats) { const t = freeTrack(tr, c.start, c.len, added); added.push({ id: uid(), kind: 'pattern', ref: np.id, track: t, start: c.start, len: c.len, off: c.off || 0 }); tr = t + 1; }
  }
  app.p.playlist.clips.push(...added);
  return old.length;
}
app.splitPattern = (patId = app.p.cur, mode = 'channel') => {
  const src = getPat(app.p, patId); if (!src) return;
  const groups = [];
  for (const ch of app.p.channels) {
    const ns = src.notes[ch.id]; if (!ns?.length) continue;
    if (mode === 'note') {
      const keys = [...new Set(ns.map(n => n.k))].sort((a, b) => a - b);
      for (const k of keys) groups.push({ ch, label: ch.name + (keys.length > 1 ? ' ' + noteName(k) : ''), notes: ns.filter(n => n.k === k) });
    } else groups.push({ ch, label: ch.name, notes: ns });
  }
  if (groups.length < 2) { toast(mode === 'note' ? 'Only one note in this pattern — nothing to split' : 'Only one channel in this pattern — nothing to split'); return; }
  const made = groups.map(g => ({ id: uid(), name: src.name + ' - ' + g.label, steps: src.steps, color: g.ch.color, notes: { [g.ch.id]: g.notes.map(n => ({ ...n })) } }));
  const at = app.p.patterns.indexOf(src) + 1; app.p.patterns.splice(at, 0, ...made);
  const nClips = replaceClips(patId, made, false);
  app.p.cur = made[0].id; app.commit('patterns');
  toast(`Split “${src.name}” into ${made.length} patterns` + (nClips ? ` · playlist updated (${nClips} clip${nClips > 1 ? 's' : ''})` : ''), 3200);
};
app.extractChannel = (chId, patId = app.p.cur) => {
  const src = getPat(app.p, patId), ch = app.chan(chId); if (!src || !ch || !src.notes[chId]?.length) { toast('That channel has no notes in this pattern'); return; }
  const np = { id: uid(), name: src.name + ' - ' + ch.name, steps: src.steps, color: ch.color, notes: { [chId]: src.notes[chId] } };
  delete src.notes[chId];
  app.p.patterns.splice(app.p.patterns.indexOf(src) + 1, 0, np);
  replaceClips(patId, [np], true);
  app.commit('patterns'); toast(`Moved ${ch.name} to “${np.name}”`);
};
// Loop Slicer: turn each slice into its own sampler channel, playing on the same steps.
app.slicesToChannels = async chId => {
  const ch = app.chan(chId); if (!ch || ch.type !== 'slicer' || !ch.params.slices.length) return;
  const p = ch.params, pat = app.pat(), beat = 60 / p.bpm;
  const ids = await app.slicerExport(ch, 'slices'); if (!ids?.length) return;
  const ticks = p.slices.map(t => Math.round((t - p.start) / beat * 96));
  const used = new Map(); // slice index -> channel
  (pat.notes[ch.id] || []).forEach(n => { const i = ((n.k - 60) % ids.length + ids.length) % ids.length; if (!used.has(i)) used.set(i, []); used.get(i).push(n); });
  if (!used.size) ticks.forEach((t, i) => used.set(i, [{ t, d: (ticks[i + 1] ?? p.bars * 384) - t, k: 60 + i, v: 0.8 }]));
  for (const [i, ns] of [...used.entries()].sort((a, b) => a[0] - b[0])) {
    const nc = app.addSamplerChannel(ids[i], { quiet: true });
    nc.name = ch.name + ' ' + String(i + 1).padStart(2, '0'); nc.color = ch.color; nc.params.oneshot = 0; nc.params.release = Math.max(0.01, p.rel);
    pat.notes[nc.id] = ns.map(n => ({ t: n.t, d: n.d, k: 60, v: n.v }));
  }
  delete pat.notes[ch.id]; ch.mute = true;
  app.commit('channels'); toast(`Made ${used.size} channels from the slices (the slicer is muted)`, 3200);
};
/* ---- MIDI files ---- */
const GM_DRUMS = { 35: 'Kick', 36: 'Kick', 37: 'Rim', 38: 'Snare', 40: 'Snare', 39: 'Clap', 42: 'Hi-Hat', 44: 'Hi-Hat', 46: 'Open Hat', 49: 'Crash', 57: 'Crash', 41: 'Perc', 43: 'Perc', 45: 'Perc', 47: 'Perc', 48: 'Perc', 50: 'Perc', 56: 'Rim' };
app.exportMidi = (mode = 'pattern') => {
  const p = app.p, tracks = [];
  const evs = mode === 'song' ? collectEvents(p, 'song', p.cur, 0, songLen(p), false) : collectEvents(p, 'pat', p.cur, 0, patLen(app.pat()), false);
  for (const ch of p.channels) {
    const notes = evs.filter(e => e.ch === ch.id && e.kind === 'note' && !e.sl).map(e => ({ t: e.tick, d: e.dur, k: e.key, v: e.vel }));
    if (notes.length) tracks.push({ name: ch.name, notes, drum: ch.type === 'sampler' && ch.params.oneshot && notes.every(n => n.k === 60) });
  }
  if (!tracks.length) { toast('Nothing to export — add some notes first'); return; }
  const name = (mode === 'song' ? (p.name || 'song') : app.pat().name).replace(/[^\w\- ]+/g, '');
  download(new Blob([writeMidi(tracks, p.bpm)], { type: 'audio/midi' }), name + '.mid'); toast('Exported ' + name + '.mid');
};
app.importMidiFile = async (file, intoChannel) => {
  let m; try { m = readMidi(await file.arrayBuffer()); } catch (e) { toast(e.message); return; }
  if (!m.tracks.length) { toast('No notes in that MIDI file'); return; }
  if (intoChannel) { const arr = (app.pat().notes[intoChannel] ||= []); for (const t of m.tracks) if (t.channel !== 9) arr.push(...t.notes); app.commit('notes'); toast('Imported ' + file.name); return; }
  const pat = newPattern(app.p); pat.name = file.name.replace(/\.midi?$/i, ''); pat.steps = 16; app.p.patterns.push(pat);
  for (const t of m.tracks) {
    if (t.channel === 9) {
      const byKey = new Map(); for (const n of t.notes) { if (!byKey.has(n.k)) byKey.set(n.k, []); byKey.get(n.k).push(n); }
      for (const [k, ns] of byKey) {
        const nm = GM_DRUMS[k] || 'Perc', sid = 'f:Packs/Trap Kit/' + nm;
        const ch = app.samples.has(sid) ? app.addSamplerChannel(sid, { quiet: true }) : app.addSamplerChannel('f:Packs/Trap Kit/Perc', { quiet: true });
        ch.name = nm; pat.notes[ch.id] = ns.map(n => ({ ...n, k: 60, d: Math.min(n.d, 24) }));
      }
    } else {
      const nm = t.name.toLowerCase(), avg = t.notes.reduce((s, n) => s + n.k, 0) / t.notes.length;
      const preset = /bass/.test(nm) || avg < 48 ? 'Analog Bass' : /pad|string|choir/.test(nm) ? 'Warm Pad' : /lead|synth/.test(nm) ? 'Saw Lead' : /bell|glock/.test(nm) ? 'Glockenspiel' : 'E. Piano';
      const ch = newChannel('zenith', t.name.slice(0, 24), { preset, color: COLORS[app.p.channels.length % COLORS.length] }); link(ch); app.p.channels.push(ch);
      pat.notes[ch.id] = t.notes;
    }
  }
  pat.steps = Math.min(64, Math.max(16, Math.ceil(patLen(pat) / 24 / 16) * 16));
  app.p.cur = pat.id;
  if (m.bpm) app.engine.setTempo(Math.round(m.bpm * 100) / 100);
  app.commit('patterns'); toast(`Imported ${file.name}: ${m.tracks.length} track${m.tracks.length > 1 ? 's' : ''}` + (m.bpm ? ` · ${Math.round(m.bpm)} BPM` : ''), 3200);
};
/* ---- stems: one WAV per mixer track, zipped ---- */
app.exportStems = async () => {
  const p = app.p, mode = p.playlist.clips.length ? 'song' : 'pat';
  const groups = new Map(); for (const ch of p.channels) { if (ch.mute) continue; if (!groups.has(ch.mixer)) groups.set(ch.mixer, []); groups.get(ch.mixer).push(ch.id); }
  if (!groups.size) { toast('No channels to export'); return; }
  const ov = h('div', { class: 'dlg-ov' }, h('div', { class: 'dlg' }, h('div', { class: 'dlg-t' }, 'Exporting stems…'), h('div', { class: 'fx-tip', id: 'stemMsg' }, '')));
  document.body.append(ov);
  try {
    const files = []; let i = 0;
    for (const [mix, ids] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
      const tmp = JSON.parse(JSON.stringify(p)); tmp.channels.forEach(c => { c.mute = c.mute || !ids.includes(c.id); });
      const label = (mix === 0 ? 'Master' : String(mix).padStart(2, '0') + ' ' + p.mixer[mix].name).replace(/[^\w\- ]+/g, '');
      $('#stemMsg').textContent = `${++i}/${groups.size}: ${label}`;
      const buf = await renderProject({ p: tmp, samples: app.samples, engine: app.engine }, { mode });
      files.push({ name: label + '.wav', data: new Uint8Array(await encodeWav(buf).arrayBuffer()) });
    }
    download(zip(files), (p.name || 'beat').replace(/[^\w\- ]+/g, '') + ' stems.zip'); toast(`Exported ${files.length} stems`);
  } catch (e) { console.error(e); toast('Stem export failed: ' + e.message); }
  finally { ov.remove(); }
};
/* ---- mixer: move inserts, clipboard, presets ---- */
app.swapInserts = (i, j) => {
  const m = app.p.mixer; if (i < 1 || j < 1 || i >= m.length || j >= m.length || i === j) return;
  [m[i], m[j]] = [m[j], m[i]];
  const map = x => (x === i ? j : x === j ? i : x);
  for (const ch of app.p.channels) ch.mixer = map(ch.mixer);
  for (const s of m) s.route = map(s.route | 0);
  for (const a of app.p.autos) if (a.target?.t === 'mix') a.target.i = map(a.target.i);
};
app.moveInsert = (from, to) => {
  const m = app.p.mixer; to = Math.max(1, Math.min(m.length - 1, to)); if (from < 1 || from === to) return from;
  const d = to > from ? 1 : -1; for (let k = from; k !== to; k += d) app.swapInserts(k, k + d);
  closeFxWins(); app.commit('mixer'); return to;
};
function closeFxWins() { document.querySelectorAll('.win[data-id^="fx:"] .wx').forEach(b => b.click()); }
app.closeFxWins = closeFxWins;
// Clipboard: real system clipboard as JSON text when allowed, plus an in-app fallback.
app.clip = null;
app.clipCopy = (kind, data, label) => {
  const payload = { beatforge: kind, data: JSON.parse(JSON.stringify(data)) };
  app.clip = payload;
  navigator.clipboard?.writeText(JSON.stringify(payload)).catch(() => {});
  toast('Copied ' + label);
};
app.clipRead = async kind => {
  try { const t = await navigator.clipboard?.readText(); if (t) { const o = JSON.parse(t); if (o?.beatforge === kind) return JSON.parse(JSON.stringify(o.data)); } } catch { /* blocked or not JSON */ }
  return app.clip?.beatforge === kind ? JSON.parse(JSON.stringify(app.clip.data)) : null;
};
app.trackState = i => { const s = app.p.mixer[i]; return { vol: s.vol, pan: s.pan, sep: s.sep || 0, fx: s.fx }; };
app.applyTrackState = (i, st, label) => {
  const s = app.p.mixer[i]; if (!s || !st) return;
  s.vol = st.vol ?? 1; s.pan = st.pan ?? 0; s.sep = st.sep ?? 0; s.fx = Array.from({ length: 8 }, (_, k) => st.fx?.[k] ? JSON.parse(JSON.stringify(st.fx[k])) : null);
  closeFxWins(); app.commit('mixer'); if (label) toast(label);
};
const CKEY = 'bf_mixer_presets';
app.mixerPresets = () => { try { return JSON.parse(localStorage.getItem(CKEY)) || []; } catch { return []; } };
app.saveMixerPreset = (name, st) => { const a = app.mixerPresets().filter(x => x.name !== name); a.push({ name, st: JSON.parse(JSON.stringify(st)) }); a.sort((x, y) => x.name.localeCompare(y.name)); try { localStorage.setItem(CKEY, JSON.stringify(a)); } catch { /* */ } app.emit('change', 'presets'); };
app.deleteMixerPreset = name => { try { localStorage.setItem(CKEY, JSON.stringify(app.mixerPresets().filter(x => x.name !== name))); } catch { /* */ } app.emit('change', 'presets'); };
app.linkFreeInsert = id => { const ch = app.chan(id); if (ch) { link(ch); app.commit('chan'); } };
app.addFxToSelected = type => { const ch = app.chan(app.p.sel); const i = ch?.mixer || 0; const k = app.p.mixer[i].fx.findIndex(x => !x); if (k < 0) { toast('No free FX slot on that track'); return; } app.p.mixer[i].fx[k] = { type, on: true, mix: 1, params: fxDefaults(type) }; app.commit('mixer'); app.views.mixer.select(i); app.showWin('mixer'); app.openFx(i, k); };
app.newPattern = () => { const p = newPattern(app.p); app.p.patterns.push(p); app.p.cur = p.id; app.commit('patterns'); };
app.clonePattern = () => { const src = app.pat(), p = newPattern(app.p); p.steps = src.steps; p.notes = JSON.parse(JSON.stringify(src.notes)); p.name = src.name + ' (2)'; app.p.patterns.push(p); app.p.cur = p.id; app.commit('patterns'); };
app.deletePattern = (id = app.p.cur) => {
  if (app.p.patterns.length < 2) { toast('A project needs at least one pattern'); return; } app.p.patterns = app.p.patterns.filter(p => p.id !== id); app.p.playlist.clips = app.p.playlist.clips.filter(c => !(c.kind === 'pattern' && c.ref === id)); app.p.cur = app.p.patterns[0].id; app.commit('patterns');
};
// Tick inside a pattern that is sounding right now (pattern mode, or a playlist clip in song mode).
app.patternPlayhead = (patId, pos) => {
  if (!pos) return null;
  if (app.p.mode !== 'song') return patId === app.p.cur ? pos.tick : null;
  const pat = getPat(app.p, patId); if (!pat) return null;
  for (const c of app.p.playlist.clips) if (c.kind === 'pattern' && c.ref === patId && pos.tick >= c.start && pos.tick < c.start + c.len) return ((pos.tick - c.start + (c.off || 0)) % patLen(pat));
  return null;
};
app.showWin = id => { if (id === 'browser') { document.body.classList.toggle('nobrowser'); setTimeout(() => app.emit('change', 'layout'), 50); return; } const w = getWin(id); if (!w) return; if (w.isOpen() && app.activeWin === id) w.close(); else w.open(); };
app.openPiano = id => { app.p.sel = id; app.views.piano.open(id); };

/* ---------------- top bar ---------------- */
// Audio buffer size + lighter visuals. Chromebooks choke on tiny audio buffers, so Balanced is the default.
function perfMenu() {
  const cur = localStorage.getItem('bf_latency') || 'balanced', lite = document.body.classList.contains('lite');
  const set = v => { if (v === cur) return; localStorage.setItem('bf_latency', v); try { localStorage.setItem(PKEY, JSON.stringify(app.p)); } catch { /* */ } location.reload(); };
  const r = $('#top .menu-btn').getBoundingClientRect();
  popup(r.left + 40, r.bottom + 2, [{ title: 'Audio buffer (reloads the page)' },
    { label: 'Low latency — fast computers', checked: cur === 'low', fn: () => set('low') },
    { label: 'Balanced — recommended', checked: cur === 'balanced', fn: () => set('balanced') },
    { label: 'Power saver — smoothest on slow Chromebooks', checked: cur === 'saver', fn: () => set('saver') },
    '-', { label: 'Lite visuals (no animations or shadows)', checked: lite, fn: () => { document.body.classList.toggle('lite', !lite); localStorage.setItem('bf_lite', lite ? '0' : '1'); } }]);
}
function buildTop() {
  const top = $('#top');
  const fileBtn = h('button', { class: 'menu-btn' }, 'File');
  fileBtn.onclick = e => {
    const r = fileBtn.getBoundingClientRect();
    popup(r.left, r.bottom + 2, [
      { label: '⌂ Home (your projects)', fn: goHome },
      { label: 'Save to Home', key: 'Ctrl+S', fn: () => saveToHome() },
      { label: 'Save a copy to Home…', fn: () => saveToHome(true) },
      { label: 'Name, folder & color…', fn: editHomeInfo },
      '-',
      { label: 'New project', fn: async () => { if (confirm('Start a new project? Unsaved changes in this one will be lost (press Ctrl+S first to save it to Home).')) { app.engine.stop(); loadProject(newProject(app.samples, false)); } } },
      { label: 'New project with demo beat', fn: () => { if (confirm('Replace the current project with the demo beat?')) { app.engine.stop(); loadProject(newProject(app.samples, true)); } } },
      '-',
      { label: 'Open project file…', key: '', fn: () => projIn.click() },
      { label: 'Download project file…', key: 'Ctrl+Shift+S', fn: saveProjectFile },
      '-',
      { label: 'Export song as WAV', fn: () => exportWav('song') },
      { label: 'Export current pattern as WAV (4 loops)', fn: () => exportWav('pat') },
      { label: 'Export stems (one WAV per mixer track, .zip)', fn: () => app.exportStems() },
      '-',
      { label: 'Import MIDI file…', fn: () => midiIn.click() },
      { label: 'Export pattern as MIDI', fn: () => app.exportMidi('pattern') },
      { label: 'Export song as MIDI', fn: () => app.exportMidi('song') },
      '-',
      { label: 'Import audio files…', fn: () => $('#browser input[type=file]:not([webkitdirectory])').click() },
      { label: 'Import a folder / drum kit…', fn: () => $('#browser input[webkitdirectory]').click() },
      '-',
      { label: 'Undo', key: 'Ctrl+Z', fn: app.undo }, { label: 'Redo', key: 'Ctrl+Y', fn: app.redo },
      '-',
      { label: 'Rename project…', fn: async () => { const n = await askText('Project name', app.p.name); if (n) { app.p.name = n; app.commit('name'); } } },
      { label: 'Performance…', fn: perfMenu },
      { label: 'Reset window layout', fn: () => { resetLayout(); location.reload(); } }
    ]);
  };
  const editBtn = h('button', { class: 'menu-btn edit' }, 'Edit');
  editBtn.onclick = () => { const r = editBtn.getBoundingClientRect(); popup(r.left, r.bottom + 2, [{ label: 'Undo', key: 'Ctrl+Z', fn: app.undo }, { label: 'Redo', key: 'Ctrl+Y', fn: app.redo }]); };
  const projIn = h('input', { type: 'file', accept: '.bfp,.json,application/json', hidden: true, onchange: async e => { const f = e.target.files[0]; e.target.value = ''; if (f) openProjectFile(f); } });
  const midiIn = h('input', { type: 'file', accept: '.mid,.midi,audio/midi', hidden: true, onchange: async e => { const f = e.target.files[0]; e.target.value = ''; if (f) app.importMidiFile(f); } });

  const patBtn = h('button', { class: 'mode', title: 'Pattern mode — loop the selected pattern' }, 'PAT');
  const songBtn = h('button', { class: 'mode', title: 'Song mode — play the playlist arrangement' }, 'SONG');
  const setMode = m => { app.p.mode = m; patBtn.classList.toggle('on', m !== 'song'); songBtn.classList.toggle('on', m === 'song'); app.engine.restart(); app.touch('mode'); };
  patBtn.onclick = () => setMode('pat'); songBtn.onclick = () => setMode('song');
  const play = h('button', { class: 'tp play', title: 'Play / pause (Space)' }, '▶');
  const stop = h('button', { class: 'tp', title: 'Stop' }, '■');
  const rec = h('button', { class: 'tp rec', title: 'Record notes from your computer keyboard or MIDI into the selected channel' }, '●');
  const metro = toggle('♩', false, v => { app.engine.metro = v; }, 'Metronome');
  play.onclick = () => app.engine.toggle(); stop.onclick = () => app.engine.stop();
  rec.onclick = () => { app.rec = !app.rec; rec.classList.toggle('on', app.rec); hint(app.rec ? 'Recording armed — press play, then play notes with your keyboard (Z S X D C…) or MIDI' : 'Recording off'); };
  const tempo = numbox({ value: app.p.bpm, min: 20, max: 300, step: 1, fine: 0.1, pps: 4, cls: 'tempo', title: 'Tempo (BPM)', fmt: v => (+v).toFixed(v % 1 ? 1 : 0), onInput: v => { app.engine.setTempo(v); app.touch('param'); }, onCommit: () => app.commit('bpm') });
  const time = h('div', { class: 'time', title: 'Right-click: switch between bars and minutes:seconds' }, '1:1:1');
  time.addEventListener('contextmenu', e => { e.preventDefault(); const sec = localStorage.getItem('bf_timefmt') === 'sec';
    popup(e.clientX, e.clientY, [{ title: 'Time display' }, { label: 'Bars : beats : steps', checked: !sec, fn: () => { localStorage.setItem('bf_timefmt', 'bars'); app.kick?.(); } }, { label: 'Minutes : seconds : centiseconds', checked: sec, fn: () => { localStorage.setItem('bf_timefmt', 'sec'); app.kick?.(); } }]); });
  let taps = [];
  const tapB = h('button', { class: 'tp tap', title: 'Tap tempo — click in time with the beat' }, 'TAP');
  tapB.onclick = () => { const now = performance.now(); taps = taps.filter(t => now - t < 2500); taps.push(now); if (taps.length >= 3) { const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1), bpm = Math.round(60000 / iv); if (bpm >= 40 && bpm <= 300) { app.engine.setTempo(bpm); tempo.set(bpm); app.touch('param'); clearTimeout(tapB._c); tapB._c = setTimeout(() => app.commit('bpm'), 1500); hint('Tap tempo: ' + bpm + ' BPM'); } } };
  const patSel = h('select', { class: 'sel patsel', title: 'Current pattern' }); patSel.onchange = () => { app.p.cur = patSel.value; app.touch('pattern'); };
  patSel.addEventListener('keydown', e => e.stopPropagation());
  const patMenu = h('button', { class: 'tbtn', title: 'Pattern options' }, '⋯');
  patMenu.onclick = e => popup(e.clientX, e.clientY, [
    { label: 'New pattern', fn: app.newPattern }, { label: 'Clone pattern', fn: app.clonePattern },
    { label: 'Rename…', fn: async () => { const n = await askText('Pattern name', app.pat().name); if (n) { app.pat().name = n; app.commit('patterns'); } } },
    { label: 'Next color', fn: () => { const p = app.pat(); p.color = COLORS[(COLORS.indexOf(p.color) + 1) % COLORS.length]; app.commit('patterns'); } },
    '-', { label: 'Split by channel', fn: () => app.splitPattern(app.p.cur, 'channel') }, { label: 'Split by note', fn: () => app.splitPattern(app.p.cur, 'note') },
    '-', { label: 'Delete pattern', fn: app.deletePattern }
  ]);
  const prevP = h('button', { class: 'tbtn pat-step', title: 'Previous pattern' }, '‹'), nextP = h('button', { class: 'tbtn pat-step', title: 'Next pattern' }, '›'), addP = h('button', { class: 'tbtn', title: 'New pattern' }, '＋');
  const stepPat = d => { const a = app.p.patterns, i = a.findIndex(p => p.id === app.p.cur); app.p.cur = a[(i + d + a.length) % a.length].id; app.touch('pattern'); };
  prevP.onclick = () => stepPat(-1); nextP.onclick = () => stepPat(1); addP.onclick = app.newPattern;
  const master = knob({ hl: 'Master volume', min: 0, max: 1.2, def: 0.8, value: app.p.master, unit: '%', size: 28, menu: (e, x) => app.autoMenu({ t: 'master' }, e, x), onInput: v => { app.p.master = v; app.touch('param'); }, onCommit: () => app.commit('master') });
  const meter = h('canvas', { class: 'top-meter', width: 70, height: 26 });
  const kbBtn = h('button', { class: 'btn sm kb-tog' + (app.kbOn ? ' on' : ''), title: 'Play notes with your computer keyboard (Z S X D C… and Q 2 W 3 E…). Turn off to free up the letter keys.' }, '⌨');
  kbBtn.onclick = () => { app.kbOn = !app.kbOn; localStorage.setItem('bf_kb', app.kbOn ? '1' : '0'); kbBtn.classList.toggle('on', app.kbOn); if (!app.kbOn) for (const k of [...held.keys()]) if (!String(k).startsWith('m')) liveUp(k); hint(app.kbOn ? 'Computer keyboard plays notes' : 'Computer keyboard notes off'); };
  const octBox = numbox({ value: app.kbOct, min: 1, max: 8, title: 'Computer-keyboard octave', fmt: v => 'C' + v, onInput: v => { app.kbOct = v; } });
  const midiBtn = h('button', { class: 'btn sm', title: 'Use a USB/Bluetooth MIDI keyboard' }, 'MIDI'); midiBtn.onclick = () => initMidi(midiBtn);
  const winBtn = (id, label, key) => { const b = h('button', { class: 'wbtn', title: label + (key ? ' (' + key + ')' : ''), dataset: { w: id } }, label); b.onclick = () => app.showWin(id); return b; };
  top.append(
    h('div', { class: 'tb-row' },
      h('div', { class: 'logo home-link', title: 'Back to Home (your projects)', onclick: goHome }, 'Beat', h('b', null, 'Forge')), fileBtn, editBtn, projIn, midiIn,
      h('div', { class: 'tb-group' }, patBtn, songBtn), h('div', { class: 'tb-group' }, play, stop, rec, metro),
      h('div', { class: 'tb-group col' }, tempo, h('span', { class: 'tb-l' }, 'BPM')), tapB, time,
      h('div', { class: 'tb-group' }, prevP, patSel, nextP, addP, patMenu),
      h('div', { class: 'tb-group wins' }, winBtn('playlist', 'Playlist', 'F5'), winBtn('rack', 'Channel rack', 'F6'), winBtn('piano', 'Piano roll', 'F7'), winBtn('mixer', 'Mixer', 'F9'), winBtn('browser', 'Browser', 'F8')),
      h('div', { class: 'tb-group right' }, kbBtn, h('div', { class: 'tb-group col' }, octBox, h('span', { class: 'tb-l' }, 'Keys')), midiBtn, master, meter)),
    h('div', { id: 'hint' }, 'Welcome to BeatForge — hover anything for help. Space plays, Z S X D C… play the selected channel.')
  );
  setHintEl($('#hint'));
  const sync = () => {
    patBtn.classList.toggle('on', app.p.mode !== 'song'); songBtn.classList.toggle('on', app.p.mode === 'song');
    tempo.set(app.p.bpm); master.set(app.p.master);
    patSel.replaceChildren(...app.p.patterns.map(p => h('option', { value: p.id }, p.name))); patSel.value = app.p.cur;
    document.title = (app.p.name && app.p.name !== 'Untitled' ? app.p.name + ' — ' : '') + 'BeatForge Studio';
  };
  app.on('change', w => { if (w !== 'param' && w !== 'notes-live') sync(); });
  app.on('transport', () => { play.textContent = app.engine.playing ? '❚❚' : '▶'; play.classList.toggle('on', app.engine.playing); });
  app.on('wins', () => document.querySelectorAll('.wbtn').forEach(b => b.classList.toggle('on', b.dataset.w === 'browser' ? !document.body.classList.contains('nobrowser') : !!getWin(b.dataset.w)?.isOpen())));
  sync();
  return { time, meter };
}

/* ---------------- project files & export ---------------- */
const ab2b64 = ab => { const u = new Uint8Array(ab); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
const b642ab = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; };
// ---- saving to the Home screen (this browser's storage) ----
async function saveToHome(asNew = false) {
  let rec = !asNew && app.homeId ? await homeGet(app.homeId).catch(() => null) : null;
  if (!rec) {
    const v = await projectDialog(asNew ? 'Save a copy to Home' : 'Save to Home', { name: app.p.name && app.p.name !== 'Untitled' ? app.p.name : 'My beat', color: PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)] });
    if (!v) return false;
    rec = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), created: Date.now(), ...v };
    app.p.name = v.name; app.emit('change', 'name');
  }
  rec.name = app.p.name || rec.name; rec.data = JSON.parse(JSON.stringify(app.p)); rec.summary = summarize(app.p); rec.updated = Date.now();
  try { await homePut(rec); } catch (e) { toast('Couldn’t save: ' + e.message); return false; }
  app.homeId = rec.id; localStorage.setItem('bf_home_id', rec.id); toast('Saved “' + rec.name + '” to Home'); return true;
}
app.saveToHome = saveToHome;
async function editHomeInfo() {
  const rec = app.homeId ? await homeGet(app.homeId).catch(() => null) : null;
  if (!rec) { saveToHome(); return; }
  const v = await projectDialog('Project name, folder & color', rec); if (!v) return;
  Object.assign(rec, v); app.p.name = v.name; app.commit('name'); rec.data = JSON.parse(JSON.stringify(app.p)); rec.summary = summarize(app.p); rec.updated = Date.now(); await homePut(rec); toast('Updated');
}
function goHome() { app.engine.stop(); try { localStorage.setItem(PKEY, JSON.stringify(app.p)); } catch { /* */ } location.reload(); }
app.goHome = goHome;
async function saveProjectFile() {
  const used = new Set(app.p.channels.map(c => c.sampleId).filter(id => id?.startsWith('u:')));
  for (const m of app.p.mixer) for (const f of m.fx) if (f?.params?.ir?.startsWith?.('u:')) used.add(f.params.ir);
  const recs = []; for (const id of used) { try { const r = await dbGet(id); if (r) recs.push(r); } catch { /* */ } }
  const samples = recs.map(r => ({ id: r.id, name: r.name, path: r.path, kind: r.kind, b64: ab2b64(r.data) }));
  download(new Blob([JSON.stringify({ beatforge: 2, project: app.p, samples })], { type: 'application/json' }), (app.p.name || 'beat').replace(/[^\w\- ]+/g, '') + '.bfp');
  toast('Project saved to your Downloads');
}
async function openProjectFile(file) {
  try {
    const o = JSON.parse(await file.text()); const proj = o.project || o;
    for (const s of o.samples || []) {
      const data = b642ab(s.b64); try { await dbPut({ id: s.id, name: s.name, path: s.path, kind: s.kind, data }); } catch { /* */ }
      try { const buffer = await app.engine.ctx.decodeAudioData(data.slice(0)); app.samples.set(s.id, { id: s.id, name: s.name, path: s.path, buffer, kind: s.kind || 'sample', factory: false, root: 60 }); } catch { /* */ }
    }
    app.engine.stop(); loadProject(proj); app.emit('samples'); toast('Opened ' + file.name);
  } catch (e) { toast('That file isn’t a BeatForge project'); }
}
async function exportWav(mode) {
  if (mode === 'song' && !app.p.playlist.clips.length) { toast('The playlist is empty — exporting the current pattern instead'); mode = 'pat'; }
  const ov = h('div', { class: 'dlg-ov' }, h('div', { class: 'dlg' }, h('div', { class: 'dlg-t' }, 'Rendering…'), h('div', { class: 'fx-tip' }, 'Mixing your track down to a WAV file.')));
  document.body.append(ov);
  try { const buf = await renderProject(app, { mode }); download(encodeWav(buf), (app.p.name || 'beat').replace(/[^\w\- ]+/g, '') + '.wav'); toast('Exported ' + buf.duration.toFixed(1) + ' s WAV'); }
  catch (e) { console.error(e); toast('Export failed: ' + e.message); }
  finally { ov.remove(); }
}
app.exportWav = exportWav;

/* ---------------- keyboard piano & MIDI ---------------- */
const KEYMAP = { KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11, Comma: 12, KeyL: 13, Period: 14, Semicolon: 15, Slash: 16,
  KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23, KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28, BracketLeft: 29, Equal: 30, BracketRight: 31 };
const held = new Map();
function liveDown(src, key, vel) {
  const ch = app.p.sel; if (!ch || held.has(src)) return;
  const id = app.engine.liveOn(ch, key, vel); const pos = app.engine.pos();
  held.set(src, { id, ch, key, vel, t0: pos ? app.recTick(pos) : null });
  app.liveKeys.set(key, (app.liveKeys.get(key) || 0) + 1); app.emit('live', key);
}
function liveUp(src) {
  const n = held.get(src); if (!n) return; held.delete(src); app.engine.liveOff(n.ch, n.id);
  const c = (app.liveKeys.get(n.key) || 1) - 1; if (c > 0) app.liveKeys.set(n.key, c); else app.liveKeys.delete(n.key); app.emit('live', n.key);
  if (app.rec && n.t0 != null && app.engine.playing) {
    const pos = app.engine.pos(), pat = app.pat(), L = patLen(pat); let t1 = app.recTick(pos); if (t1 < n.t0) t1 += L;
    const t = Math.round(n.t0 / STEP) * STEP % L, d = Math.max(STEP / 2, Math.round((t1 - n.t0) / (STEP / 2)) * (STEP / 2));
    (pat.notes[n.ch] ||= []).push({ t, d, k: n.key, v: n.vel }); app.commit('notes');
  }
}
app.recTick = pos => { const L = patLen(app.pat()); return app.p.mode === 'song' ? (app.patternPlayhead(app.p.cur, pos) ?? pos.tick % L) : pos.tick % L; };
async function initMidi(btn) {
  if (!navigator.requestMIDIAccess) { toast('This browser doesn’t support MIDI devices'); return; }
  try {
    const acc = await navigator.requestMIDIAccess(); let n = 0;
    const hook = () => { n = 0; for (const inp of acc.inputs.values()) { n++; inp.onmidimessage = m => { const [s, d1, d2] = m.data, t = s & 0xf0; if (t === 0x90 && d2 > 0) liveDown('m' + d1, d1, d2 / 127); else if (t === 0x80 || (t === 0x90 && d2 === 0)) liveUp('m' + d1); }; } btn.classList.toggle('on', n > 0); };
    hook(); acc.onstatechange = hook; toast(n ? `MIDI ready — ${n} device${n > 1 ? 's' : ''}` : 'No MIDI devices found — plug one in');
  } catch { toast('MIDI access was blocked'); }
}
function keys() {
  addEventListener('keydown', e => {
    if (isTyping(e)) return;
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.code === 'Space') { e.preventDefault(); app.engine.toggle(); return; }
    if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); app.undo(); return; }
    if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); app.redo(); return; }
    if (ctrl && k === 's') { e.preventDefault(); if (e.shiftKey) saveProjectFile(); else saveToHome(); return; }
    const F = { F5: 'playlist', F6: 'rack', F7: 'piano', F8: 'browser', F9: 'mixer' }; if (F[e.key]) { e.preventDefault(); app.showWin(F[e.key]); return; }
    if (app.activeWin === 'browser' && !document.body.classList.contains('nobrowser')) { if (app.views.browser.keys(e)) { e.preventDefault(); return; } }
    else { const w = app.activeWin && getWin(app.activeWin); if (w?.keys && w.isOpen() && w.keys(e)) { e.preventDefault(); return; } }
    if (app.kbOn && !ctrl && !e.altKey && KEYMAP[e.code] !== undefined) { e.preventDefault(); if (!e.repeat) liveDown(e.code, app.kbOct * 12 + KEYMAP[e.code], 0.8); }
  });
  addEventListener('keyup', e => { if (KEYMAP[e.code] !== undefined) liveUp(e.code); });
  addEventListener('blur', () => { for (const k of [...held.keys()]) liveUp(k); });
}

/* ---------------- boot ---------------- */
let booting = false;
async function boot(start = { kind: 'continue' }) {
  if (booting) return; booting = true;
  const msg = $('#bootMsg'); document.body.classList.add('booting'); msg.textContent = 'Starting audio engine…';
  app.engine = new Engine(app);
  try { await app.engine.init(); } catch (e) { msg.textContent = 'Your browser blocked the audio engine: ' + e.message; booting = false; document.body.classList.remove('booting'); return; }
  msg.textContent = 'Building factory sounds…';
  const fac = await buildFactory(app.engine.ctx.sampleRate, (i, n) => { msg.textContent = `Building factory sounds… ${Math.round(i / n * 100)}%`; });
  for (const s of fac) app.samples.set(s.id, s);
  msg.textContent = 'Loading your sample list…'; await loadUserSamples();
  let p = null;
  if (start.kind === 'continue') { try { p = JSON.parse(localStorage.getItem(PKEY)); } catch { p = null; } app.homeId = localStorage.getItem('bf_home_id') || null; }
  else if (start.kind === 'rec') { p = start.rec.data; app.homeId = start.rec.id; }
  else { p = newProject(app.samples, !!start.demo); app.homeId = null; }
  if (app.homeId) localStorage.setItem('bf_home_id', app.homeId); else localStorage.removeItem('bf_home_id');
  app.p = normalizeProject(p && p.v === 2 ? p : newProject(app.samples, true));
  await app.ensureProjectSamples((i, n) => { msg.textContent = `Loading this project's sounds… ${i}/${n}`; });
  app.engine.build(); pushHist();
  $('#boot').remove(); $('#app').hidden = false; document.body.classList.remove('booting'); if (localStorage.getItem('bf_lite') === '1') document.body.classList.add('lite');
  const tb = buildTop();
  initWindows(app, $('#desk'));
  app.views.browser = initBrowser(app);
  app.views.playlist = initPlaylist(app);
  app.views.rack = initRack(app);
  app.views.piano = initPiano(app);
  app.views.mixer = initMixer(app);
  const pl = initPlugins(app); app.openChannel = pl.openChannel; app.openFx = pl.openFx;
  initAutomation(app);
  for (const id of ['rack']) getWin(id)?.isOpen() && getWin(id).front();
  keys(); app.emit('wins'); app.emit('change', 'all');
  let lastT = '', lastM = '', fc = 0; const mc = tb.meter.getContext('2d');
  // The UI loop sleeps when nothing moves (no playback, no sound, no input) so the Chromebook can idle.
  let running = false, awakeUntil = 0;
  app.kick = (ms = 400) => { awakeUntil = Math.max(awakeUntil, performance.now() + ms); if (!running && !document.hidden) { running = true; requestAnimationFrame(frame); } };
  const frame = () => {
    if (document.hidden) { running = false; return; }
    const pos = app.engine.pos(), meters = (fc++ & 1) === 0; // meters at ~30 fps, playheads at full rate
    let busy = !!pos || !!app.engine.pvInfo || performance.now() < awakeUntil || lastM !== '0,0';
    for (const v of Object.values(app.views)) if (v.frame?.(pos, meters)) busy = true;
    if (busy) requestAnimationFrame(frame); else running = false;
    const t = pos ? pos.tick : (app.p.mode === 'song' ? app.p.songPos : 0);
    let s; if (localStorage.getItem('bf_timefmt') === 'sec') { const sc = t * app.engine.spt(); s = `${Math.floor(sc / 60)}:${String(Math.floor(sc % 60)).padStart(2, '0')}:${String(Math.floor(sc * 100 % 100)).padStart(2, '0')}`; }
    else s = `${Math.floor(t / BAR) + 1}:${Math.floor((t % BAR) / BEAT) + 1}:${Math.floor((t % BEAT) / STEP) + 1}`;
    if (s !== lastT) { tb.time.textContent = s; lastT = s; }
    if (!meters) return;
    const pk = app.engine.graph.masterPeak().map(v => Math.round(Math.max(0, Math.min(1, (20 * Math.log10(v + 1e-6) + 48) / 50)) * 66)), key = pk.join();
    if (key === lastM) return; lastM = key; // only repaint when the level actually moved
    mc.fillStyle = '#0f1215'; mc.fillRect(0, 0, 70, 26);
    pk.forEach((w, i) => { const n = w / 66; mc.fillStyle = n > 0.94 ? '#ff5a4a' : n > 0.8 ? '#e6d23a' : '#3ad17a'; mc.fillRect(2, 3 + i * 11, w, 9); });
  };
  for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'resize', 'dragover', 'drop']) addEventListener(ev, () => app.kick(), { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => app.kick());
  for (const ev of ['change', 'transport', 'wins']) app.on(ev, () => app.kick());
  app.kick(1000);
  if (start.kind === 'file') openProjectFile(start.file);
  window.addEventListener('beforeunload', () => { try { localStorage.setItem(PKEY, JSON.stringify(app.p)); } catch { /* */ } });
}
// ---- Home screen (shown first; picking something starts the studio) ----
{
  let last = null; try { const lp = JSON.parse(localStorage.getItem(PKEY)); if (lp?.v === 2) last = lp.name && lp.name !== 'Untitled' ? lp.name : ''; } catch { /* */ }
  renderHome($('#home'), {
    lastName: last, status: h('div', { id: 'bootMsg' }, ''),
    actions: {
      continueLast: () => boot({ kind: 'continue' }),
      newProject: demo => boot({ kind: 'new', demo }),
      open: rec => boot({ kind: 'rec', rec }),
      openFile: file => boot({ kind: 'file', file })
    }
  });
}
