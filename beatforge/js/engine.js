// engine.js — audio graph (channels -> mixer inserts -> master), transport/scheduler, offline render.
import { FX_DEFS } from './fx.js';
import { createInstrument } from './instruments.js';
import { PPQ, BEAT, BAR, patLen, songLen, getPat, collectEvents, swingOff } from './state.js';
import { scheduleAuto } from './automation.js';

export const PORTA = 0.09; // seconds, portamento glide for porta-flagged notes
let workletCode = null;
export async function loadWorklet(ctx) {
  if (!workletCode) {
    const [a, b] = await Promise.all([fetch(new URL('./wt.js', import.meta.url)).then(r => r.text()), fetch(new URL('./worklet.js', import.meta.url)).then(r => r.text())]);
    workletCode = a.replace(/^export /gm, '') + '\n' + b;
  }
  const url = URL.createObjectURL(new Blob([workletCode], { type: 'application/javascript' }));
  try { await ctx.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
}
const sp = (g, param, v) => { if (g.autoSet?.has(param)) return; if (g.offline) param.value = v; else param.setTargetAtTime(v, g.ctx.currentTime, 0.015); };

class Slot {
  constructor(g, st) {
    const c = g.ctx; this.g = g; this.type = st.type;
    this.fx = new FX_DEFS[st.type].cls(c, g.env, st.params || {});
    this.input = c.createGain(); this.output = c.createGain(); this.dry = c.createGain(); this.wet = c.createGain();
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.fx.input); this.fx.output.connect(this.wet).connect(this.output);
    this.apply(st);
  }
  apply(st) {
    const on = st.on !== false, mix = st.mix ?? 1;
    sp(this.g, this.dry.gain, on ? 1 - mix : 1); sp(this.g, this.wet.gain, on ? mix : 0);
    this.fx.setAll(st.params || {});
  }
  dispose() { this.fx.dispose(); for (const n of [this.input, this.output, this.dry, this.wet]) try { n.disconnect(); } catch { /* */ } }
}

class Strip {
  constructor(g, i) {
    const c = g.ctx; this.g = g; this.i = i;
    this.input = c.createGain(); this.pan = c.createStereoPanner(); this.fader = c.createGain(); this.mute = c.createGain();
    // stereo separation: mid/side matrix (0 = mono, 1 = unchanged, 2 = extra wide)
    this.wIn = c.createGain(); Object.assign(this.wIn, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    this.wSp = c.createChannelSplitter(2); this.wMg = c.createChannelMerger(2);
    this.wg = { LL: c.createGain(), LR: c.createGain(), RL: c.createGain(), RR: c.createGain() };
    this.wIn.connect(this.wSp);
    this.wSp.connect(this.wg.LL, 0); this.wg.LL.connect(this.wMg, 0, 0); this.wSp.connect(this.wg.LR, 0); this.wg.LR.connect(this.wMg, 0, 1);
    this.wSp.connect(this.wg.RR, 1); this.wg.RR.connect(this.wMg, 0, 1); this.wSp.connect(this.wg.RL, 1); this.wg.RL.connect(this.wMg, 0, 0);
    this.wg.LR.gain.value = this.wg.RL.gain.value = 0;
    this.wMg.connect(this.pan);
    this.pan.connect(this.fader).connect(this.mute);
    this.slots = Array(8).fill(null); this.dest = null; this.last = {};
    if (!g.offline) {
      this.split = c.createChannelSplitter(2); this.aL = c.createAnalyser(); this.aR = c.createAnalyser(); this.aL.fftSize = this.aR.fftSize = 512;
      this.mute.connect(this.split); this.split.connect(this.aL, 0); this.split.connect(this.aR, 1);
    }
    this.wire();
  }
  wire() {
    this.input.disconnect(); for (const s of this.slots) if (s) s.output.disconnect();
    let prev = this.input; for (const s of this.slots) { if (!s) continue; prev.connect(s.input); prev = s.output; }
    prev.connect(this.wIn);
  }
  setFX(arr) {
    let changed = false;
    for (let k = 0; k < 8; k++) {
      const st = arr[k], cur = this.slots[k];
      if (!st || !FX_DEFS[st.type]) { if (cur) { cur.dispose(); this.slots[k] = null; changed = true; } continue; }
      if (!cur || cur.type !== st.type) { cur?.dispose(); this.slots[k] = new Slot(this.g, st); changed = true; } else cur.apply(st);
    }
    if (changed) this.wire();
  }
  apply(s, soloActive) {
    const m = (s.mute || (soloActive && this.i > 0 && !s.solo && !this.g.soloFeeds.has(this.i))) ? 0 : 1;
    if (this.last.vol !== s.vol) { sp(this.g, this.fader.gain, s.vol); this.last.vol = s.vol; }
    if (this.last.pan !== s.pan) { sp(this.g, this.pan.pan, s.pan); this.last.pan = s.pan; }
    const w = 1 + (s.sep || 0);
    if (this.last.w !== w) { const a = (1 + w) / 2, b = (1 - w) / 2; sp(this.g, this.wg.LL.gain, a); sp(this.g, this.wg.RR.gain, a); sp(this.g, this.wg.LR.gain, b); sp(this.g, this.wg.RL.gain, b); this.last.w = w; }
    if (this.last.m !== m) { sp(this.g, this.mute.gain, m); this.last.m = m; }
  }
  route(target) { if (this.dest === target) return; this.mute.disconnect(); if (this.split) this.mute.connect(this.split); this.mute.connect(target); this.dest = target; }
  dispose() { this.slots.forEach(s => s?.dispose()); for (const n of [this.input, this.pan, this.fader, this.mute]) try { n.disconnect(); } catch { /* */ } }
  peak() {
    if (!this.aL) return [0, 0]; const buf = this._b || (this._b = new Float32Array(512)); const r = [];
    for (const a of [this.aL, this.aR]) { a.getFloatTimeDomainData(buf); let m = 0; for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > m) m = v; } r.push(m); }
    return r;
  }
}

class Chan {
  constructor(g, ch) {
    const c = g.ctx; this.g = g; this.id = ch.id; this.type = ch.type; this.sid = ch.sampleId;
    this.inst = createInstrument(c, ch, g.env); this.vol = c.createGain(); this.pan = c.createStereoPanner();
    this.inst.output.connect(this.vol).connect(this.pan); this.dest = null; this.last = {}; this.apply(ch);
  }
  apply(ch) {
    this.ch = ch; this.inst.set(ch); this.sid = ch.sampleId;
    const v = ch.mute ? 0 : ch.vol;
    if (this.last.v !== v) { sp(this.g, this.vol.gain, v); this.last.v = v; }
    if (this.last.p !== ch.pan) { sp(this.g, this.pan.pan, ch.pan); this.last.p = ch.pan; }
    const strip = this.g.strips[ch.mixer] || this.g.strips[0];
    if (this.dest !== strip) { this.pan.disconnect(); this.pan.connect(strip.input); this.dest = strip; }
  }
  dispose() { this.inst.dispose(); try { this.vol.disconnect(); this.pan.disconnect(); } catch { /* */ } }
}

export class Graph {
  constructor(ctx, project, samples, opts = {}) {
    this.ctx = ctx; this.offline = !!opts.offline; this.samples = samples; this.chokes = new Map(); this.soloFeeds = new Set();
    this.env = {
      samples, offline: this.offline, bpm: project.bpm, pre: opts.pre || null,
      grid: pt => (this.gridFn ? this.gridFn(pt) : ctx.currentTime),
      choke: (grp, t, except) => { const s = this.chokes.get(grp); if (s) for (const v of s) if (v !== except) v.kill(t); },
      regChoke: (grp, v) => { let s = this.chokes.get(grp); if (!s) this.chokes.set(grp, s = new Set()); s.add(v); return () => s.delete(v); }
    };
    this.masterOut = ctx.createGain();
    this.limiter = ctx.createDynamicsCompressor();
    Object.entries({ threshold: -0.8, knee: 0, ratio: 20, attack: 0.002, release: 0.08 }).forEach(([k, v]) => { this.limiter[k].value = v; });
    this.masterOut.connect(this.limiter); this.limiter.connect(ctx.destination);
    this.preview = ctx.createGain(); this.preview.connect(this.limiter);
    if (!this.offline) {
      this.out = ctx.createChannelSplitter(2); this.oL = ctx.createAnalyser(); this.oR = ctx.createAnalyser(); this.oL.fftSize = this.oR.fftSize = 512;
      this.limiter.connect(this.out); this.out.connect(this.oL, 0); this.out.connect(this.oR, 1);
    }
    this.strips = []; this.chans = new Map(); this.bpm = project.bpm; this.autoSet = new Set();
    this.reconcile(project);
  }
  reconcile(p) {
    this.env.bpm = p.bpm; if (this._master !== p.master) { sp(this, this.masterOut.gain, p.master); this._master = p.master; }
    while (this.strips.length < p.mixer.length) this.strips.push(new Strip(this, this.strips.length));
    // inserts that feed a soloed insert stay audible
    const solo = p.mixer.some((s, i) => i > 0 && s.solo); this.soloFeeds = new Set();
    if (solo) p.mixer.forEach((s, i) => { let r = i, guard = 0; while (r > 0 && guard++ < 30) { if (p.mixer[r].solo && r !== i) { this.soloFeeds.add(i); break; } r = p.mixer[r].route | 0; } });
    p.mixer.forEach((s, i) => { const st = this.strips[i]; st.setFX(s.fx); st.apply(s, solo); });
    p.mixer.forEach((s, i) => {
      const st = this.strips[i];
      if (i === 0) { st.route(this.masterOut); return; }
      let r = s.route | 0; if (r === i || r >= p.mixer.length || cycles(p, i)) r = 0;
      st.route(this.strips[r].input);
    });
    if (this.bpm !== p.bpm) { this.bpm = p.bpm; for (const st of this.strips) for (const sl of st.slots) sl?.fx.tempo(p.bpm); for (const c of this.chans.values()) c.cho?.tempo?.(p.bpm); }
    const ids = new Set();
    for (const ch of p.channels) {
      ids.add(ch.id); let c = this.chans.get(ch.id);
      if (c && c.type !== ch.type) { c.dispose(); c = null; }
      if (!c) { c = new Chan(this, ch); this.chans.set(ch.id, c); } else c.apply(ch);
    }
    for (const [id, c] of this.chans) if (!ids.has(id)) { c.dispose(); this.chans.delete(id); }
  }
  // After automation playback: drop scheduled automation and return every control to its knob value.
  releaseAuto(p) {
    if (!this.autoSet?.size) return; const now = this.ctx.currentTime;
    for (const prm of this.autoSet) { try { prm.cancelScheduledValues(now); } catch { /* */ } }
    this.autoSet.clear(); this._master = null;
    for (const c of this.chans.values()) c.last = {}; for (const st of this.strips) st.last = {};
    this.reconcile(p);
  }
  // Re-lock tempo-synced effect LFOs to the beat grid (called when playback starts).
  resync() { for (const st of this.strips) for (const sl of st.slots) sl?.fx.onTempo?.(); }
  masterPeak() {
    if (!this.oL) return [0, 0]; const buf = this._b || (this._b = new Float32Array(512)); const r = [];
    for (const a of [this.oL, this.oR]) { a.getFloatTimeDomainData(buf); let m = 0; for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > m) m = v; } r.push(m); }
    return r;
  }
}
function cycles(p, i) { const seen = new Set([i]); let r = p.mixer[i].route | 0; while (r > 0) { if (seen.has(r)) return true; seen.add(r); r = p.mixer[r]?.route | 0; } return false; }

export class Engine {
  constructor(app) { this.app = app; this.playing = false; this.metro = false; }
  async init() {
    this.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
    await loadWorklet(this.ctx);
  }
  build() {
    this.graph = new Graph(this.ctx, this.app.p, this.app.samples);
    this.graph.gridFn = pt => { if (!this.playing) return this.ctx.currentTime; const now = this.ctx.currentTime + 0.03, abs = this.anchorTick + (now - this.anchorTime) / this.spt(); return this.timeOf(Math.ceil(abs / pt) * pt); };
    this.pvg = this.ctx.createGain(); this.pvg.gain.value = 0.8; this.pvg.connect(this.graph.preview);
  }
  spt(bpm) { return 60 / ((bpm ?? this.app.p.bpm) * PPQ); }
  // Looping range in content ticks: the song (or its loop region) in song mode, the pattern otherwise.
  loopInfo() { const p = this.app.p; if (p.mode === 'song') { if (p.loop && p.loop.b > p.loop.a) return { A: p.loop.a, L: p.loop.b - p.loop.a }; return { A: 0, L: songLen(p) }; } return { A: 0, L: patLen(getPat(p, p.cur)) }; }
  play() {
    if (this.playing) return;
    if (this.ctx.state !== 'running') this.ctx.resume();
    const p = this.app.p; this.playing = true;
    const li = this.loopInfo(); let start = p.mode === 'song' ? (p.songPos || 0) : 0; if (start < li.A || start >= li.A + li.L) start = li.A;
    this.anchorTick = start; this.anchorTime = this.ctx.currentTime + 0.05; this.schedTick = start; this.first = true;
    this.timer = setInterval(() => this.tick(), 25); this.tick(); this.graph.resync();
    this.app.emit('transport');
  }
  stop() {
    if (!this.playing) { this.app.emit('transport'); return; }
    clearInterval(this.timer); this.playing = false;
    for (const c of this.graph.chans.values()) c.inst.panic?.();
    this.graph.releaseAuto(this.app.p);
    this.app.emit('transport');
  }
  toggle() { this.playing ? this.stop() : this.play(); }
  restart() { if (this.playing) { this.stop(); this.play(); } }
  tick() {
    const until = this.anchorTick + (this.ctx.currentTime + 0.15 - this.anchorTime) / this.spt();
    if (until <= this.schedTick) return;
    this.schedule(this.schedTick, until); this.schedTick = until; this.first = false;
  }
  schedule(a, b) {
    const p = this.app.p, { A, L } = this.loopInfo(); let s = a;
    while (s < b) {
      const li = Math.floor((s - A) / L), e = Math.min(b, A + (li + 1) * L), off = li * L;
      for (const ev of collectEvents(p, p.mode, p.cur, s - off, e - off, this.first && s === a)) this.fire(ev, ev.tick + off);
      if (p.mode === 'song') scheduleAuto(this.graph, p, s - off, e - off, t => this.timeOf(t + off), this.first && s === a, this.graph.autoSet);
      if (this.metro) for (let t = Math.ceil(s / BEAT) * BEAT; t < e; t += BEAT) this.click(this.timeOf(t), (t - off) % BAR === 0);
      s = e;
    }
  }
  timeOf(abs) { return this.anchorTime + (abs - this.anchorTick) * this.spt(); }
  fire(ev, abs) {
    const c = this.graph.chans.get(ev.ch); if (!c) return;
    const spt = this.spt(), t = this.timeOf(abs + swingOff(this.app.p, ev.tick));
    if (ev.kind === 'clip') c.inst.playClip?.(t, ev.off * spt, ev.dur * spt);
    else if (ev.sl) c.inst.slide?.(t, ev.key + (c.ch.pitch || 0), ev.dur * spt);
    else c.inst.noteOn(t, ev.key + (c.ch.pitch || 0), ev.vel, ev.dur * spt, undefined, ev.po ? { porta: PORTA } : undefined);
  }
  click(t, accent) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.frequency.value = accent ? 1760 : 1100;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.001); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g).connect(this.graph.preview); o.start(t); o.stop(t + 0.06);
  }
  // Current position: abs tick plus tick within the looping content.
  pos() {
    if (!this.playing) return null;
    const abs = Math.max(this.anchorTick, this.anchorTick + (this.ctx.currentTime - this.anchorTime) / this.spt());
    const { A, L } = this.loopInfo(); return { abs, tick: A + (((abs - A) % L) + L) % L, len: L };
  }
  setTempo(bpm) {
    const p = this.app.p;
    if (this.playing) { const now = this.ctx.currentTime, abs = this.anchorTick + (now - this.anchorTime) / this.spt(); this.anchorTick = Math.max(abs, this.anchorTick); this.anchorTime = Math.max(now, this.anchorTime); }
    p.bpm = bpm;
  }
  liveOn(chId, key, vel = 0.8) {
    const c = this.graph.chans.get(chId); if (!c) return null;
    if (this.ctx.state !== 'running') this.ctx.resume();
    return c.inst.noteOn(this.ctx.currentTime + 0.005, key + (c.ch.pitch || 0), vel, null);
  }
  liveOff(chId, id) { const c = this.graph.chans.get(chId); if (c && id != null) c.inst.noteOff(id, this.ctx.currentTime + 0.005); }
  previewNote(chId, key, vel = 0.8, dur = 0.25) { const c = this.graph.chans.get(chId); if (!c) return; if (this.ctx.state !== 'running') this.ctx.resume(); c.inst.noteOn(this.ctx.currentTime + 0.005, key + (c.ch.pitch || 0), vel, dur); }
  // Browser preview: plays a sample from `frac` (0..1) and exposes progress via this.pvInfo.
  previewSample(id, frac = 0, loop = false) {
    this.stopPreview(); const s = this.app.samples.get(id); if (!s?.buffer) return;
    if (this.ctx.state !== 'running') this.ctx.resume();
    const src = this.ctx.createBufferSource(); src.buffer = s.buffer; src.loop = loop; src.connect(this.pvg);
    const off = Math.max(0, Math.min(s.buffer.duration - 0.01, frac * s.buffer.duration)), t0 = this.ctx.currentTime + 0.01;
    src.start(t0, off); this.prev = src;
    const info = this.pvInfo = { id, t0, off, dur: s.buffer.duration, loop };
    src.onended = () => { if (this.pvInfo === info) this.pvInfo = null; };
  }
  // Loop a region of a sample (Loop Slicer preview).
  previewRegion(id, a, b) {
    this.stopPreview(); const s = this.app.samples.get(id); if (!s?.buffer) return;
    if (this.ctx.state !== 'running') this.ctx.resume();
    const src = this.ctx.createBufferSource(); src.buffer = s.buffer; src.loop = true; src.loopStart = a; src.loopEnd = b; src.connect(this.pvg);
    const t0 = this.ctx.currentTime + 0.01; src.start(t0, a); this.prev = src; this.pvInfo = { id, t0, off: a, dur: b - a, loop: true, region: [a, b] };
  }
  // Audition an instrument preset without adding a channel.
  previewInstrument(type, params, notes, len = 1.2) {
    this.stopPreview(); if (this.ctx.state !== 'running') this.ctx.resume();
    const inst = createInstrument(this.ctx, { id: '__pv', type, params }, this.graph.env); inst.output.connect(this.pvg);
    const t = this.ctx.currentTime + 0.03, arp = notes.length > 1 && notes.arp;
    notes.forEach((k, i) => inst.noteOn(t + (arp ? i * 0.14 : 0), k, 0.8, arp ? 0.13 : len));
    const total = (arp ? notes.length * 0.14 : len) + 1.5;
    this.pvInst = inst; this.pvInfo = { inst: true, t0: t, dur: total };
    inst._kill = setTimeout(() => { if (this.pvInst === inst) { this.pvInst = null; this.pvInfo = null; } inst.dispose(); }, (total + 1.5) * 1000);
  }
  stopPreview() {
    try { this.prev?.stop(); } catch { /* */ } this.prev = null;
    if (this.pvInst) { const i = this.pvInst; this.pvInst = null; i.panic?.(); clearTimeout(i._kill); setTimeout(() => i.dispose(), 300); }
    this.pvInfo = null;
  }
}

// Render the song (or the current pattern, looped) faster than realtime.
export async function renderProject(app, { mode = 'song', loops = 4, tail = 3 } = {}) {
  const p = app.p, sr = app.engine.ctx.sampleRate, spt = 60 / (p.bpm * PPQ);
  let L, evs;
  if (mode === 'song') { L = songLen(p); evs = collectEvents(p, 'song', p.cur, 0, L, false); }
  else {
    const PL = patLen(getPat(p, p.cur)); L = PL * loops; evs = [];
    for (let r = 0; r < loops; r++) for (const e of collectEvents(p, 'pat', p.cur, 0, PL, false)) { e.tick += r * PL; evs.push(e); }
  }
  const oc = new OfflineAudioContext(2, Math.ceil((L * spt + tail) * sr), sr);
  await loadWorklet(oc);
  const byId = new Map(p.channels.map(c => [c.id, c])), pre = new Map(); let n = 0;
  const synth = t => t === 'wavecraft' || t === 'zenith';
  for (const e of evs) {
    const ch = byId.get(e.ch); if (!ch || !synth(ch.type) || e.kind !== 'note') continue;
    let arr = pre.get(ch.id); if (!arr) pre.set(ch.id, arr = []);
    const tt = (e.tick + swingOff(p, e.tick)) * spt;
    arr.push(e.sl ? { type: 'slide', time: tt, note: e.key + (ch.pitch || 0), dur: e.dur * spt } : { type: 'on', time: tt, note: e.key + (ch.pitch || 0), vel: e.vel, dur: e.dur * spt, id: 'r' + (n++), porta: e.po ? PORTA : 0 });
  }
  const g = new Graph(oc, p, app.samples, { offline: true, pre });
  if (mode === 'song') { scheduleAuto(g, p, 0, L, t => t * spt, false, g.autoSet); }
  for (const e of evs) {
    const c = g.chans.get(e.ch); if (!c || synth(c.type)) continue;
    const t = (e.tick + swingOff(p, e.tick)) * spt;
    if (e.kind === 'clip') c.inst.playClip?.(t, e.off * spt, e.dur * spt);
    else if (e.sl) c.inst.slide?.(t, e.key + (c.ch.pitch || 0), e.dur * spt);
    else c.inst.noteOn(t, e.key + (c.ch.pitch || 0), e.vel, e.dur * spt, undefined, e.po ? { porta: PORTA } : undefined);
  }
  return oc.startRendering();
}

export function encodeWav(buf) {
  const ch = buf.numberOfChannels, len = buf.length, sr = buf.sampleRate, bytes = 44 + len * ch * 2;
  const ab = new ArrayBuffer(bytes), v = new DataView(ab); let o = 0;
  const s = str => { for (let i = 0; i < str.length; i++) v.setUint8(o++, str.charCodeAt(i)); };
  const u32 = x => { v.setUint32(o, x, true); o += 4; }, u16 = x => { v.setUint16(o, x, true); o += 2; };
  s('RIFF'); u32(bytes - 8); s('WAVE'); s('fmt '); u32(16); u16(1); u16(ch); u32(sr); u32(sr * ch * 2); u16(ch * 2); u16(16); s('data'); u32(len * ch * 2);
  const data = []; for (let c = 0; c < ch; c++) data.push(buf.getChannelData(c));
  for (let i = 0; i < len; i++) for (let c = 0; c < ch; c++) { const x = Math.max(-1, Math.min(1, data[c][i])); v.setInt16(o, x < 0 ? x * 0x8000 : x * 0x7fff, true); o += 2; }
  return new Blob([ab], { type: 'audio/wav' });
}
