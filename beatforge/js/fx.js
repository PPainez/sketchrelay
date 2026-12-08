// fx.js — BeatForge's built-in effects. Each effect: { input, output, setAll(params), tempo(bpm), dispose() }.
export const SYNC = [['Free', 0], ['1/32', 0.125], ['1/16', 0.25], ['1/16 D', 0.375], ['1/8 T', 1 / 3], ['1/8', 0.5], ['1/8 D', 0.75], ['1/4 T', 2 / 3], ['1/4', 1], ['1/4 D', 1.5], ['1/2', 2], ['1 bar', 4]];
const SYNC_OPTS = SYNC.map((s, i) => [s[0], i]);

// Algorithmic impulse response (used by Space Reverb and the factory impulses).
export function genIR(ctx, decay = 2, damp = 0.5, width = 1, size = 0.5) {
  const sr = ctx.sampleRate; decay = Math.max(0.1, decay);
  const len = Math.max(64, Math.floor(sr * Math.min(14, decay * 1.25 + 0.05)));
  const b = ctx.createBuffer(2, len, sr), L = b.getChannelData(0), R = b.getChannelData(1);
  const k = 6.9 / (decay * sr), fade = Math.floor(sr * 0.004); let yl = 0, yr = 0;
  for (let i = 0; i < len; i++) {
    const a = Math.min(1, Math.max(0.015, (1 - damp * 0.7) * Math.exp(-damp * 3 * i / sr)));
    const n1 = Math.random() * 2 - 1, n2 = Math.random() * 2 - 1;
    yl += a * (n1 - yl); yr += a * ((width * n2 + (1 - width) * n1) - yr);
    let e = Math.exp(-k * i); if (i < fade) e *= i / fade;
    L[i] = yl * e; R[i] = yr * e;
  }
  const taps = 4 + Math.floor(size * 14);
  for (let j = 0; j < taps; j++) {
    const pos = Math.floor(sr * (0.003 + Math.random() * 0.06 * (0.25 + size))); if (pos >= len - 2) continue;
    const amp = (0.2 + Math.random() * 0.6) * (1 - j / taps) * 0.8;
    L[pos] += amp * (Math.random() < 0.5 ? -1 : 1); R[pos + 1] += amp * (Math.random() < 0.5 ? -1 : 1);
  }
  return b;
}
export function reverseBuffer(buf) {
  const out = new AudioBuffer({ length: buf.length, numberOfChannels: buf.numberOfChannels, sampleRate: buf.sampleRate });
  for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c).slice(); d.reverse(); out.copyToChannel(d, c); }
  return out;
}

class FX {
  constructor(ctx, env) { this.ctx = ctx; this.env = env || {}; this.bpm = this.env.bpm || 140; this.input = ctx.createGain(); this.output = ctx.createGain(); this.p = {}; this.nodes = []; this.ready = false; }
  n(node) { this.nodes.push(node); return node; }
  init(defs, params) { for (const d of defs) this.p[d.k] = params?.[d.k] ?? (Array.isArray(d.def) ? d.def.map(x => [...x]) : d.def); for (const d of defs) this.apply(d.k); this.ready = true; }
  sp(param, v) { if (this.ready && !this.env.offline) param.setTargetAtTime(v, this.ctx.currentTime, 0.012); else param.value = v; }
  setAll(params) { for (const k in params) if (params[k] !== this.p[k]) { this.p[k] = params[k]; this.apply(k); } }
  tempo(b) { this.bpm = b; this.onTempo?.(); }
  // (Re)start an LFO oscillator feeding `dest`. With `beats`, it is tempo-synced and phase-locked to the beat grid.
  startLfo(key, wave, beats, freeHz, dest) {
    const c = this.ctx, old = this['_o' + key], o = c.createOscillator();
    if (typeof wave === 'string') o.type = wave; else o.setPeriodicWave(wave);
    o.frequency.value = beats ? (this.bpm / 60) / beats : freeHz;
    o.connect(dest);
    const t = Math.max(c.currentTime, beats && this.env.grid ? this.env.grid(beats * 96) : c.currentTime);
    o.start(t);
    if (old) { try { old.stop(t); } catch { /* */ } setTimeout(() => { try { old.disconnect(); } catch { /* */ } }, (t - c.currentTime) * 1000 + 300); }
    this['_o' + key] = o; this.nodes.push(o);
  }
  apply() {}
  dispose() {
    clearTimeout(this._t);
    for (const n of [this.input, this.output, ...this.nodes]) { try { n.stop?.(); } catch { /* not started */ } try { n.disconnect(); } catch { /* already */ } }
  }
}
const dbg = db => Math.pow(10, db / 20);

class Delay extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.mono = n(c.createGain());
    Object.assign(this.mono, { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    this.lc = n(c.createBiquadFilter()); this.lc.type = 'highpass'; this.hc = n(c.createBiquadFilter()); this.hc.type = 'lowpass';
    this.dA = n(c.createDelay(5)); this.dB = n(c.createDelay(5)); this.fA = n(c.createGain()); this.fB = n(c.createGain());
    this.mer = n(c.createChannelMerger(2)); this.wet = n(c.createGain());
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.mono);
    this.mono.connect(this.lc); this.lc.connect(this.hc); this.hc.connect(this.dA); this.mer.connect(this.wet).connect(this.output);
    this.init(DEFS.delay.params, p); this.wire();
  }
  wire() {
    for (const x of [this.dA, this.dB, this.fA, this.fB]) x.disconnect();
    this.dA.connect(this.mer, 0, 0); this.dA.connect(this.fA);
    if (this.p.pp) { this.fA.connect(this.dB); this.dB.connect(this.mer, 0, 1); this.dB.connect(this.fB); this.fB.connect(this.lc); }
    else { this.dA.connect(this.mer, 0, 1); this.fA.connect(this.lc); }
  }
  time() { const s = SYNC[this.p.sync | 0]; return s && s[1] ? s[1] * 60 / this.bpm : this.p.time / 1000; }
  onTempo() { this.apply('time'); }
  apply(k) {
    const p = this.p;
    switch (k) {
      case 'sync': case 'time': { const t = Math.min(4.9, this.time()); this.sp(this.dA.delayTime, t); this.sp(this.dB.delayTime, t); break; }
      case 'fb': this.sp(this.fA.gain, p.fb); this.sp(this.fB.gain, p.fb); break;
      case 'wet': this.sp(this.wet.gain, p.wet); break;
      case 'dry': this.sp(this.dry.gain, p.dry); break;
      case 'lc': this.sp(this.lc.frequency, p.lc); break;
      case 'hc': this.sp(this.hc.frequency, p.hc); break;
      case 'pp': if (this.ready) this.wire(); break;
    }
  }
}

class Reverb extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.pre = n(c.createDelay(1)); this.lc = n(c.createBiquadFilter()); this.lc.type = 'highpass';
    this.hc = n(c.createBiquadFilter()); this.hc.type = 'lowpass'; this.wet = n(c.createGain()); this.conv = null;
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.pre); this.pre.connect(this.lc); this.lc.connect(this.hc); this.wet.connect(this.output);
    this.init(DEFS.reverb.params, p); this.regen();
  }
  buildBuffer() { return genIR(this.ctx, this.p.decay, this.p.damp, this.p.width, this.p.size); }
  regen() {
    const old = this.conv, cv = this.ctx.createConvolver(); cv.buffer = this.buildBuffer();
    this.hc.connect(cv); cv.connect(this.wet); this.conv = cv;
    if (old) { try { this.hc.disconnect(old); } catch { /* */ } setTimeout(() => { try { old.disconnect(); } catch { /* */ } }, 60); }
  }
  dispose() { super.dispose(); try { this.conv?.disconnect(); } catch { /* */ } }
  apply(k) {
    const p = this.p;
    switch (k) {
      case 'decay': case 'damp': case 'width': case 'size':
        if (!this.ready) break;
        if (this.env.offline) this.regen(); else { clearTimeout(this._t); this._t = setTimeout(() => this.regen(), 140); }
        break;
      case 'pre': this.sp(this.pre.delayTime, p.pre / 1000); break;
      case 'lc': this.sp(this.lc.frequency, p.lc); break;
      case 'hc': this.sp(this.hc.frequency, p.hc); break;
      case 'wet': this.sp(this.wet.gain, p.wet); break;
      case 'dry': this.sp(this.dry.gain, p.dry); break;
    }
  }
}

class Conv extends Reverb {
  constructor(c, env, p) { super(c, env, p); }
  buildBuffer() {
    const s = this.env.samples?.get(this.p.ir) || this.env.samples?.get('f:Impulses/Hall');
    if (!s || !s.buffer) return genIR(this.ctx, 2, 0.5, 1, 0.5);
    let b = s.buffer; if (this.p.rev) b = s.revIR || (s.revIR = reverseBuffer(b));
    return b;
  }
  init(defs, params) { super.init(DEFS.conv.params, params); }
  apply(k) {
    if (k === 'ir' || k === 'rev') { if (this.ready) this.regen(); return; }
    if (k === 'decay' || k === 'damp' || k === 'width' || k === 'size') return;
    super.apply(k);
  }
}

class EQ extends FX {
  constructor(c, env, p) {
    super(c, env);
    const mk = t => { const b = this.n(c.createBiquadFilter()); b.type = t; return b; };
    this.b = { hp: mk('highpass'), ls: mk('lowshelf'), p1: mk('peaking'), p2: mk('peaking'), p3: mk('peaking'), hs: mk('highshelf'), lp: mk('lowpass') };
    let prev = this.input; for (const k of ['hp', 'ls', 'p1', 'p2', 'p3', 'hs', 'lp']) { prev.connect(this.b[k]); prev = this.b[k]; }
    prev.connect(this.output); this.b.hp.Q.value = 0.707; this.b.lp.Q.value = 0.707;
    this.init(DEFS.eq.params, p);
  }
  apply(k) {
    const b = this.b, p = this.p;
    const M = { hpf: [b.hp, 'frequency'], lsf: [b.ls, 'frequency'], lsg: [b.ls, 'gain'], p1f: [b.p1, 'frequency'], p1g: [b.p1, 'gain'], p1q: [b.p1, 'Q'], p2f: [b.p2, 'frequency'], p2g: [b.p2, 'gain'], p2q: [b.p2, 'Q'], p3f: [b.p3, 'frequency'], p3g: [b.p3, 'gain'], p3q: [b.p3, 'Q'], hsf: [b.hs, 'frequency'], hsg: [b.hs, 'gain'], lpf: [b.lp, 'frequency'] };
    if (k === 'out') this.sp(this.output.gain, dbg(p.out));
    else if (M[k]) this.sp(M[k][0][M[k][1]], p[k]);
  }
  response(freqs) {
    const mag = new Float32Array(freqs.length).fill(1), tmp = new Float32Array(freqs.length), ph = new Float32Array(freqs.length);
    for (const k in this.b) { this.b[k].getFrequencyResponse(freqs, tmp, ph); for (let i = 0; i < freqs.length; i++) mag[i] *= tmp[i]; }
    const o = dbg(this.p.out); for (let i = 0; i < mag.length; i++) mag[i] *= o;
    return mag;
  }
}

class Comp extends FX {
  constructor(c, env, p) { super(c, env); this.comp = this.n(c.createDynamicsCompressor()); this.mk = this.n(c.createGain()); this.input.connect(this.comp).connect(this.mk).connect(this.output); this.init(DEFS.comp.params, p); }
  apply(k) {
    const c = this.comp, p = this.p;
    if (k === 'thr') this.sp(c.threshold, p.thr); else if (k === 'ratio') this.sp(c.ratio, p.ratio); else if (k === 'att') this.sp(c.attack, p.att);
    else if (k === 'rel') this.sp(c.release, p.rel); else if (k === 'knee') this.sp(c.knee, p.knee); else if (k === 'gain') this.sp(this.mk.gain, dbg(p.gain));
  }
  reduction() { return this.comp.reduction; }
}

class Limiter extends FX {
  constructor(c, env, p) { super(c, env); this.pre = this.n(c.createGain()); this.comp = this.n(c.createDynamicsCompressor()); this.comp.ratio.value = 20; this.comp.knee.value = 0; this.comp.attack.value = 0.001; this.input.connect(this.pre).connect(this.comp).connect(this.output); this.init(DEFS.limiter.params, p); }
  apply(k) { const p = this.p; if (k === 'gain') this.sp(this.pre.gain, dbg(p.gain)); else if (k === 'ceil') this.sp(this.comp.threshold, p.ceil); else if (k === 'rel') this.sp(this.comp.release, p.rel); }
  reduction() { return this.comp.reduction; }
}

class Dist extends FX {
  constructor(c, env, p) { super(c, env); this.sh = this.n(c.createWaveShaper()); this.sh.oversample = '4x'; this.tone = this.n(c.createBiquadFilter()); this.tone.type = 'lowpass'; this.post = this.n(c.createGain()); this.input.connect(this.sh).connect(this.tone).connect(this.post).connect(this.output); this.init(DEFS.dist.params, p); }
  curve() {
    const k = dbg(this.p.drive), t = this.p.type | 0, n = 2048, cv = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i / (n - 1) * 2 - 1; let y;
      if (t === 1) y = Math.max(-1, Math.min(1, k * x));
      else if (t === 2) y = Math.sin(k * x * Math.PI / 2);
      else if (t === 3) y = (1 + k) * x / (1 + k * Math.abs(x));
      else if (t === 4) y = x >= 0 ? Math.tanh(k * x) : Math.tanh(k * x * 0.4) * 0.8;
      else y = Math.tanh(k * x);
      cv[i] = y;
    }
    this.sh.curve = cv;
  }
  apply(k) { const p = this.p; if (k === 'drive' || k === 'type') this.curve(); else if (k === 'tone') this.sp(this.tone.frequency, p.tone); else if (k === 'out') this.sp(this.post.gain, dbg(p.out)); }
}

// Soft Clipper: untouched below the threshold, then a smooth knee that bends up to a 0 dB ceiling.
const CLIP_RANGE = 8; // input headroom the curve covers (+18 dB)
export function softClip(a, T) { const s = Math.sign(a); a = Math.abs(a); if (a <= T) return s * a; const k = 1 - T; return s * (k < 1e-4 ? 1 : T + k * Math.tanh((a - T) / k)); }
class SoftClip extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.pre = n(c.createGain()); this.pre.gain.value = 1 / CLIP_RANGE; this.sh = n(c.createWaveShaper()); this.sh.oversample = '4x'; this.post = n(c.createGain());
    this.input.connect(this.pre).connect(this.sh).connect(this.post).connect(this.output); this.init(DEFS.clip.params, p);
  }
  curve() { const T = Math.max(0.02, Math.min(1, this.p.thr)), N = 8193, cv = new Float32Array(N); for (let i = 0; i < N; i++) cv[i] = softClip((i / (N - 1) * 2 - 1) * CLIP_RANGE, T); this.sh.curve = cv; }
  apply(k) { if (k === 'thr') this.curve(); else if (k === 'post') this.sp(this.post.gain, dbg(this.p.post)); }
}
class Chorus extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.wet = n(c.createGain()); this.mono = n(c.createGain());
    Object.assign(this.mono, { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    this.dL = n(c.createDelay(0.1)); this.dR = n(c.createDelay(0.1)); this.fL = n(c.createGain()); this.fR = n(c.createGain()); this.mer = n(c.createChannelMerger(2));
    this.lfoL = n(c.createOscillator()); this.lfoR = n(c.createOscillator());
    this.lfoR.setPeriodicWave(c.createPeriodicWave(new Float32Array([0, 1]), new Float32Array([0, 0])));
    this.gL = n(c.createGain()); this.gR = n(c.createGain());
    this.lfoL.connect(this.gL).connect(this.dL.delayTime); this.lfoR.connect(this.gR).connect(this.dR.delayTime);
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.mono);
    this.mono.connect(this.dL); this.mono.connect(this.dR); this.dL.connect(this.fL).connect(this.dL); this.dR.connect(this.fR).connect(this.dR);
    this.dL.connect(this.mer, 0, 0); this.dR.connect(this.mer, 0, 1); this.mer.connect(this.wet).connect(this.output);
    this.lfoL.start(); this.lfoR.start();
    this.init(DEFS.chorus.params, p);
  }
  apply(k) {
    const p = this.p;
    switch (k) {
      case 'rate': this.sp(this.lfoL.frequency, p.rate); this.sp(this.lfoR.frequency, p.rate); break;
      case 'depth': this.sp(this.gL.gain, p.depth / 1000); this.sp(this.gR.gain, p.depth / 1000); break;
      case 'delay': this.sp(this.dL.delayTime, p.delay / 1000); this.sp(this.dR.delayTime, p.delay / 1000); break;
      case 'fb': this.sp(this.fL.gain, p.fb); this.sp(this.fR.gain, p.fb); break;
      case 'wet': this.sp(this.wet.gain, p.wet); break;
      case 'dry': this.sp(this.dry.gain, p.dry); break;
    }
  }
}

class Phaser extends FX {
  constructor(c, env, p) {
    super(c, env); this.M = [1, 1.6, 2.5, 3.6, 5, 7];
    this.dry = this.n(c.createGain()); this.wet = this.n(c.createGain()); this.lfo = this.n(c.createOscillator());
    this.ap = this.M.map(() => { const b = this.n(c.createBiquadFilter()); b.type = 'allpass'; return b; });
    this.mg = this.M.map(() => this.n(c.createGain()));
    let prev = this.input; this.ap.forEach((a, i) => { prev.connect(a); prev = a; this.lfo.connect(this.mg[i]).connect(a.frequency); });
    prev.connect(this.wet).connect(this.output); this.input.connect(this.dry).connect(this.output);
    this.lfo.start(); this.init(DEFS.phaser.params, p);
  }
  apply(k) {
    const p = this.p;
    if (k === 'rate') this.sp(this.lfo.frequency, p.rate);
    else if (k === 'center' || k === 'depth') this.ap.forEach((a, i) => { this.sp(a.frequency, p.center * this.M[i]); this.sp(this.mg[i].gain, p.center * this.M[i] * p.depth * 0.85); });
    else if (k === 'q') this.ap.forEach(a => this.sp(a.Q, p.q));
    else if (k === 'wet') this.sp(this.wet.gain, p.wet); else if (k === 'dry') this.sp(this.dry.gain, p.dry);
  }
}

class AutoFilter extends FX {
  constructor(c, env, p) { super(c, env); this.f = this.n(c.createBiquadFilter()); this.lfo = this.n(c.createOscillator()); this.lg = this.n(c.createGain()); this.lfo.connect(this.lg).connect(this.f.detune); this.input.connect(this.f).connect(this.output); this.lfo.start(); this.init(DEFS.filter.params, p); }
  rate() { const s = SYNC[this.p.sync | 0]; return s && s[1] ? (this.bpm / 60) / s[1] : this.p.rate; }
  onTempo() { this.apply('rate'); }
  apply(k) {
    const p = this.p;
    if (k === 'type') this.f.type = ['lowpass', 'highpass', 'bandpass'][p.type | 0] || 'lowpass';
    else if (k === 'cut') this.sp(this.f.frequency, p.cut); else if (k === 'res') this.sp(this.f.Q, p.res);
    else if (k === 'rate' || k === 'sync') this.sp(this.lfo.frequency, this.rate());
    else if (k === 'depth') this.sp(this.lg.gain, p.depth * 1200);
    else if (k === 'shape') this.lfo.type = ['sine', 'triangle', 'square', 'sawtooth'][p.shape | 0] || 'sine';
  }
}

class Crusher extends FX {
  constructor(c, env, p) { super(c, env); this.w = this.n(new AudioWorkletNode(c, 'bf-crusher', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] })); this.input.connect(this.w).connect(this.output); this.init(DEFS.crusher.params, p); }
  apply(k) { const p = this.p; if (k === 'bits') this.w.parameters.get('bits').value = p.bits; else if (k === 'down') this.w.parameters.get('down').value = p.down; else if (k === 'out') this.sp(this.output.gain, dbg(p.out)); }
}

class Stereo extends FX {
  constructor(c, env, p) {
    super(c, env); Object.assign(this.input, { channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    this.sp2 = this.n(c.createChannelSplitter(2)); this.mer = this.n(c.createChannelMerger(2)); this.pan = this.n(c.createStereoPanner());
    this.g = { LL: this.n(c.createGain()), LR: this.n(c.createGain()), RL: this.n(c.createGain()), RR: this.n(c.createGain()) };
    this.input.connect(this.sp2);
    this.sp2.connect(this.g.LL, 0); this.g.LL.connect(this.mer, 0, 0); this.sp2.connect(this.g.LR, 0); this.g.LR.connect(this.mer, 0, 1);
    this.sp2.connect(this.g.RR, 1); this.g.RR.connect(this.mer, 0, 1); this.sp2.connect(this.g.RL, 1); this.g.RL.connect(this.mer, 0, 0);
    this.mer.connect(this.pan).connect(this.output); this.init(DEFS.stereo.params, p);
  }
  apply(k) {
    const p = this.p;
    if (k === 'width') { const a = (1 + p.width) / 2, b = (1 - p.width) / 2; this.sp(this.g.LL.gain, a); this.sp(this.g.RR.gain, a); this.sp(this.g.LR.gain, b); this.sp(this.g.RL.gain, b); }
    else if (k === 'pan') this.sp(this.pan.pan, p.pan);
  }
}

class Tape extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.wet = n(c.createGain()); this.dl = n(c.createDelay(0.1)); this.dl.delayTime.value = 0.012;
    this.wow = n(c.createOscillator()); this.wow.frequency.value = 0.55; this.wg = n(c.createGain());
    this.fl = n(c.createOscillator()); this.fl.frequency.value = 6.5; this.fg = n(c.createGain());
    this.wow.connect(this.wg).connect(this.dl.delayTime); this.fl.connect(this.fg).connect(this.dl.delayTime);
    this.sat = n(c.createWaveShaper()); this.tone = n(c.createBiquadFilter()); this.tone.type = 'lowpass';
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); let lp = 0;
    for (let i = 0; i < d.length; i++) { lp += 0.25 * ((Math.random() * 2 - 1) - lp); d[i] = lp; }
    this.ns = n(c.createBufferSource()); this.ns.buffer = nb; this.ns.loop = true; this.ng = n(c.createGain());
    this.ns.connect(this.ng).connect(this.wet);
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.dl).connect(this.sat).connect(this.tone).connect(this.wet).connect(this.output);
    this.wow.start(); this.fl.start(); this.ns.start();
    this.init(DEFS.tape.params, p);
  }
  apply(k) {
    const p = this.p;
    if (k === 'wow') this.sp(this.wg.gain, p.wow * 0.004); else if (k === 'flutter') this.sp(this.fg.gain, p.flutter * 0.0005);
    else if (k === 'sat') { const kk = 1 + p.sat * 6, n = 1024, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = Math.tanh(kk * x) / Math.tanh(kk); } this.sat.curve = cv; }
    else if (k === 'tone') this.sp(this.tone.frequency, p.tone); else if (k === 'noise') this.sp(this.ng.gain, p.noise * 0.05);
    else if (k === 'wet') this.sp(this.wet.gain, p.wet); else if (k === 'dry') this.sp(this.dry.gain, p.dry);
  }
}


/* ---- EQ-7: seven-band parametric EQ with live spectrum ---- */
export const EQ7_TYPES = [['Low cut', 0], ['Low shelf', 1], ['Peak', 2], ['Band pass', 3], ['Notch', 4], ['High shelf', 5], ['High cut', 6]];
const EQ7_BQ = ['highpass', 'lowshelf', 'peaking', 'bandpass', 'notch', 'highshelf', 'lowpass'];
export const EQ7_COLORS = ['#c58cff', '#ff7ad1', '#ff9a5c', '#f2d23a', '#7dffa1', '#4fd6ff', '#7c9bff'];
const EQ7_DEF = [[0, 30, 0, 0.7, 0], [1, 90, 0, 0.7, 1], [2, 250, 0, 1, 1], [2, 800, 0, 1, 1], [2, 2500, 0, 1, 1], [5, 7000, 0, 0.7, 1], [6, 18000, 0, 0.7, 0]];
class EQ7 extends FX {
  constructor(c, env, p) {
    super(c, env);
    this.bands = EQ7_DEF.map(() => ({ a: this.n(c.createBiquadFilter()), b: this.n(c.createBiquadFilter()) }));
    let prev = this.input; for (const B of this.bands) { prev.connect(B.a); B.a.connect(B.b); prev = B.b; }
    this.post = this.n(c.createGain()); prev.connect(this.post).connect(this.output);
    if (!this.env.offline) { this.an = this.n(c.createAnalyser()); this.an.fftSize = 4096; this.an.smoothingTimeConstant = 0.82; this.output.connect(this.an); }
    this.init(DEFS.eq7.params, p);
  }
  setBand(i) {
    const p = this.p, B = this.bands[i], n = i + 1, on = !!p['on' + n], t = p['t' + n] | 0, f = p['f' + n], g = p['g' + n], q = p['q' + n], steep = (p['s' + n] | 0) === 1;
    const set = (bq, type, gain, qq) => { bq.type = type; this.sp(bq.frequency, f); this.sp(bq.gain, gain); this.sp(bq.Q, qq); };
    if (!on) { set(B.a, 'peaking', 0, 1); set(B.b, 'peaking', 0, 1); return; }
    const type = EQ7_BQ[t] || 'peaking', cut = t === 0 || t === 6;
    // Q for cut/shelf filters stays near Butterworth; for bells it's the band width.
    set(B.a, type, g, cut ? q : q);
    if (cut && steep) set(B.b, type, 0, q); else set(B.b, 'peaking', 0, 1);
  }
  apply(k) {
    if (k === 'out') { this.sp(this.post.gain, dbg(this.p.out)); return; }
    const m = /^(?:t|f|g|q|on|s)(\d)$/.exec(k); if (m && this.bands) this.setBand(+m[1] - 1);
  }
  response(freqs, only) {
    const N = freqs.length, mag = new Float32Array(N).fill(1), tmp = new Float32Array(N), ph = new Float32Array(N);
    this.bands.forEach((B, i) => { if (only != null && only !== i) return; for (const bq of [B.a, B.b]) { bq.getFrequencyResponse(freqs, tmp, ph); for (let j = 0; j < N; j++) mag[j] *= tmp[j]; } });
    if (only == null) { const o = dbg(this.p.out); for (let j = 0; j < N; j++) mag[j] *= o; }
    return mag;
  }
}

const P = (k, label, min, max, def, unit = '', curve = 'lin', extra = {}) => ({ k, label, min, max, def, unit, curve, ...extra });
const SEL = (k, label, options, def) => ({ k, label, type: 'select', options, def });
const TOG = (k, label, def) => ({ k, label, type: 'toggle', def });

export const DEFS = {
  eq: { name: 'Param EQ', cls: EQ, params: [
    P('hpf', 'Low cut', 20, 2000, 20, 'Hz', 'log'), P('lsf', 'Low freq', 20, 1000, 100, 'Hz', 'log'), P('lsg', 'Low', -18, 18, 0, 'dB'),
    P('p1f', 'Band 1', 40, 18000, 300, 'Hz', 'log'), P('p1g', 'Gain 1', -18, 18, 0, 'dB'), P('p1q', 'Q 1', 0.2, 10, 1, '', 'log'),
    P('p2f', 'Band 2', 40, 18000, 1500, 'Hz', 'log'), P('p2g', 'Gain 2', -18, 18, 0, 'dB'), P('p2q', 'Q 2', 0.2, 10, 1, '', 'log'),
    P('p3f', 'Band 3', 40, 18000, 5000, 'Hz', 'log'), P('p3g', 'Gain 3', -18, 18, 0, 'dB'), P('p3q', 'Q 3', 0.2, 10, 1, '', 'log'),
    P('hsf', 'High freq', 1000, 18000, 8000, 'Hz', 'log'), P('hsg', 'High', -18, 18, 0, 'dB'), P('lpf', 'High cut', 1000, 20000, 20000, 'Hz', 'log'), P('out', 'Output', -18, 12, 0, 'dB')] },
  comp: { name: 'Compressor', cls: Comp, params: [P('thr', 'Threshold', -60, 0, -18, 'dB'), P('ratio', 'Ratio', 1, 20, 4, ':1', 'log'), P('att', 'Attack', 0.0005, 0.2, 0.01, 's', 'log'), P('rel', 'Release', 0.02, 1, 0.15, 's', 'log'), P('knee', 'Knee', 0, 30, 6, 'dB'), P('gain', 'Makeup', 0, 24, 3, 'dB')] },
  limiter: { name: 'Limiter', cls: Limiter, params: [P('gain', 'Input', 0, 24, 0, 'dB'), P('ceil', 'Ceiling', -12, 0, -1, 'dB'), P('rel', 'Release', 0.01, 1, 0.08, 's', 'log')] },
  delay: { name: 'Echo Delay', cls: Delay, params: [SEL('sync', 'Sync', SYNC_OPTS, 6), P('time', 'Time', 1, 2000, 300, 'ms', 'log'), P('fb', 'Feedback', 0, 0.95, 0.4, '%'), P('wet', 'Wet', 0, 1, 0.35, '%'), P('dry', 'Dry', 0, 1, 1, '%'), P('lc', 'Low cut', 20, 2000, 150, 'Hz', 'log'), P('hc', 'High cut', 500, 20000, 7000, 'Hz', 'log'), TOG('pp', 'Ping-pong', 1)] },
  reverb: { name: 'Space Reverb', cls: Reverb, params: [P('decay', 'Decay', 0.2, 12, 2.2, 's', 'log'), P('size', 'Size', 0, 1, 0.5, '%'), P('damp', 'Damping', 0, 1, 0.45, '%'), P('width', 'Width', 0, 1, 1, '%'), P('pre', 'Pre-delay', 0, 200, 15, 'ms'), P('lc', 'Low cut', 20, 1000, 150, 'Hz', 'log'), P('hc', 'High cut', 1000, 20000, 9000, 'Hz', 'log'), P('wet', 'Wet', 0, 1, 0.3, '%'), P('dry', 'Dry', 0, 1, 1, '%')] },
  conv: { name: 'Convolver', cls: Conv, params: [{ k: 'ir', label: 'Impulse', type: 'ir', def: 'f:Impulses/Hall' }, TOG('rev', 'Reverse', 0), P('pre', 'Pre-delay', 0, 200, 0, 'ms'), P('lc', 'Low cut', 20, 1000, 80, 'Hz', 'log'), P('hc', 'High cut', 1000, 20000, 16000, 'Hz', 'log'), P('wet', 'Wet', 0, 1, 0.35, '%'), P('dry', 'Dry', 0, 1, 1, '%')] },
  dist: { name: 'Overdrive', cls: Dist, params: [P('drive', 'Drive', 0, 40, 12, 'dB'), SEL('type', 'Type', [['Soft', 0], ['Hard clip', 1], ['Fold', 2], ['Tube', 3], ['Asym', 4]], 0), P('tone', 'Tone', 500, 20000, 9000, 'Hz', 'log'), P('out', 'Output', -24, 6, -4, 'dB')] },
  clip: { name: 'Soft Clipper', cls: SoftClip, params: [P('thr', 'Threshold', 0.05, 1, 0.8, '%'), P('post', 'Post gain', -24, 12, 0, 'dB')] },
  chorus: { name: 'Chorus', cls: Chorus, params: [P('rate', 'Rate', 0.05, 8, 0.8, 'Hz', 'log'), P('depth', 'Depth', 0, 10, 3, 'ms'), P('delay', 'Delay', 2, 30, 12, 'ms'), P('fb', 'Feedback', 0, 0.8, 0.1, '%'), P('wet', 'Wet', 0, 1, 0.5, '%'), P('dry', 'Dry', 0, 1, 1, '%')] },
  phaser: { name: 'Phaser', cls: Phaser, params: [P('rate', 'Rate', 0.05, 5, 0.4, 'Hz', 'log'), P('depth', 'Depth', 0, 1, 0.7, '%'), P('center', 'Center', 200, 4000, 800, 'Hz', 'log'), P('q', 'Resonance', 0.3, 6, 0.8, '', 'log'), P('wet', 'Wet', 0, 1, 0.5, '%'), P('dry', 'Dry', 0, 1, 1, '%')] },
  filter: { name: 'Auto Filter', cls: AutoFilter, params: [SEL('type', 'Type', [['Low-pass', 0], ['High-pass', 1], ['Band-pass', 2]], 0), P('cut', 'Cutoff', 40, 18000, 1200, 'Hz', 'log'), P('res', 'Resonance', 0.5, 20, 4, '', 'log'), SEL('sync', 'LFO sync', SYNC_OPTS, 8), P('rate', 'LFO rate', 0.05, 20, 1, 'Hz', 'log'), P('depth', 'LFO depth', 0, 4, 1.5, 'oct'), SEL('shape', 'Shape', [['Sine', 0], ['Triangle', 1], ['Square', 2], ['Saw', 3]], 0)] },
  crusher: { name: 'Bitcrusher', cls: Crusher, params: [P('bits', 'Bits', 1, 16, 8, '', 'lin', { step: 1 }), P('down', 'Downsample', 1, 40, 6, 'x', 'lin', { step: 1 }), P('out', 'Output', -24, 6, -2, 'dB')] },
  stereo: { name: 'Stereo Shaper', cls: Stereo, params: [P('width', 'Width', 0, 2, 1, '%'), P('pan', 'Pan', -1, 1, 0, 'pan')] },
  tape: { name: 'Lo-Fi Tape', cls: Tape, params: [P('wow', 'Wow', 0, 1, 0.3, '%'), P('flutter', 'Flutter', 0, 1, 0.25, '%'), P('sat', 'Saturation', 0, 1, 0.3, '%'), P('tone', 'Tone', 1000, 20000, 6500, 'Hz', 'log'), P('noise', 'Hiss', 0, 1, 0.15, '%'), P('wet', 'Wet', 0, 1, 1, '%'), P('dry', 'Dry', 0, 1, 0, '%')] }
};
export const FX_DEFS = DEFS;
export function fxDefaults(type) { const o = {}; for (const d of DEFS[type].params) o[d.k] = Array.isArray(d.def) ? d.def.map(x => [...x]) : d.def; return o; }

/* ======================= more effects ======================= */
// Build a PeriodicWave from a phase function (0..1 -> value); returns the wave and the function's mean.
function waveFrom(ctx, fn, H = 96) {
  const N = 1024, s = new Float32Array(N); let mean = 0;
  for (let i = 0; i < N; i++) { s[i] = fn(i / N); mean += s[i]; } mean /= N;
  const re = new Float32Array(H + 1), im = new Float32Array(H + 1);
  for (let k = 1; k <= H; k++) {
    let a = 0, b = 0; for (let i = 0; i < N; i++) { const ph = 2 * Math.PI * k * i / N; a += s[i] * Math.cos(ph); b += s[i] * Math.sin(ph); }
    const x = Math.PI * k / (H + 1), sig = Math.sin(x) / x; re[k] = 2 * a / N * sig; im[k] = 2 * b / N * sig;
  }
  return { wave: ctx.createPeriodicWave(re, im, { disableNormalization: true }), mean };
}
const syncBeats = (p, k = 'sync') => SYNC[p[k] | 0]?.[1] || 0;
const LFO_SHAPES = [['Sine', 0], ['Triangle', 1], ['Square', 2], ['Saw', 3]];
const oscType = i => ['sine', 'triangle', 'square', 'sawtooth'][i | 0] || 'sine';

// Drawable-curve waveshaper. pts: [[x, y, tension], ...] in 0..1 (tension bends the segment to the next point).
const tens = (t, k) => (Math.abs(k) < 1e-3 ? t : (Math.exp(k * 6 * t) - 1) / (Math.exp(k * 6) - 1));
export function evalCurve(pts, u) {
  if (u <= pts[0][0]) return pts[0][1];
  for (let j = 0; j < pts.length - 1; j++) {
    const [x0, y0, k] = pts[j], [x1, y1] = pts[j + 1];
    if (u <= x1) { const t = x1 - x0 > 1e-6 ? (u - x0) / (x1 - x0) : 1; return y0 + (y1 - y0) * tens(t, k || 0); }
  }
  return pts[pts.length - 1][1];
}
export function shaperTable(pts, uni, n = 4096) {
  const cv = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = uni ? Math.sign(x) * evalCurve(pts, Math.abs(x)) : evalCurve(pts, (x + 1) / 2) * 2 - 1; }
  return cv;
}
const sampled = (fn, n = 24, uni = false) => Array.from({ length: n + 1 }, (_, k) => { const u = k / n, x = uni ? u : u * 2 - 1, y = fn(x); return [u, Math.max(0, Math.min(1, uni ? y : (y + 1) / 2)), 0]; });
// Default: a straight diagonal (output = input), so the shaper is transparent until you bend the curve.
export const SHAPER_DEFAULT = [[0, 0, 0], [1, 1, 0]];
export const SHAPER_CURVES = {
  'Linear (clean)': () => [[0, 0, 0], [1, 1, 0]],
  'S-curve (soft)': () => [[0, 0.02, 0.55], [0.5, 0.5, -0.55], [1, 0.98, 0]],
  'Hard clip': () => [[0, 0.05, 0], [0.3, 0.05, 0], [0.7, 0.95, 0], [1, 0.95, 0]],
  'Tube (asymmetric)': () => sampled(x => x >= 0 ? 1 - Math.exp(-3 * x) : -(1 - Math.exp(1.6 * x)) * 0.75),
  'Sine fold': () => sampled(x => Math.sin(x * Math.PI * 1.5), 32),
  'Double fold': () => sampled(x => Math.sin(x * Math.PI * 2.5), 48),
  'Full rectify': () => sampled(x => Math.abs(x) * 2 - 1, 2),
  'Half-wave': () => [[0, 0.5, 0], [0.5, 0.5, 0], [1, 1, 0]],
  'Stairs (crush)': () => { const o = []; const n = 6; for (let i = 0; i < n; i++) { const y = i / (n - 1); o.push([i / n, y, 0], [Math.min(1, (i + 1) / n - 0.002), y, 0]); } o[o.length - 1][0] = 1; return o; },
  'Expander': () => sampled(x => x * x * x, 16),
  'Dead-zone gate': () => [[0, 0, 0], [0.47, 0.47, 0], [0.475, 0.5, 0], [0.525, 0.5, 0], [0.53, 0.53, 0], [1, 1, 0]],
  'Invert': () => [[0, 1, 0], [1, 0, 0]],
  'Wobble': () => sampled(x => x + 0.25 * Math.sin(x * Math.PI * 6), 40)
};
class Waveshaper extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.pre = n(c.createGain()); this.sh = n(c.createWaveShaper());
    this.dc = n(c.createBiquadFilter()); this.dc.type = 'highpass'; this.post = n(c.createGain()); this.wet = n(c.createGain());
    this.input.connect(this.dry).connect(this.output);
    this.input.connect(this.pre).connect(this.sh).connect(this.dc).connect(this.post).connect(this.wet).connect(this.output);
    this.init(DEFS.shaper.params, p);
  }
  apply(k) {
    const p = this.p;
    if (k === 'pts' || k === 'uni') { if (Array.isArray(p.pts) && p.pts.length >= 2) this.sh.curve = shaperTable(p.pts, !!p.uni); }
    else if (k === 'pre') this.sp(this.pre.gain, dbg(p.pre)); else if (k === 'post') this.sp(this.post.gain, dbg(p.post));
    else if (k === 'mix') { this.sp(this.wet.gain, p.mix); this.sp(this.dry.gain, 1 - p.mix); }
    else if (k === 'os') this.sh.oversample = ['none', '2x', '4x'][p.os | 0] || '4x';
    else if (k === 'center') this.dc.frequency.value = p.center ? 10 : 1;
  }
}

class Flanger extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.wet = n(c.createGain()); this.d = n(c.createDelay(0.05)); this.fb = n(c.createGain()); this.lg = n(c.createGain());
    this.lg.connect(this.d.delayTime);
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.d); this.d.connect(this.wet).connect(this.output); this.d.connect(this.fb).connect(this.d);
    this.init(DEFS.flanger.params, p); this.onTempo();
  }
  onTempo() { this.startLfo('l', 'triangle', syncBeats(this.p), this.p.rate, this.lg); }
  apply(k) {
    const p = this.p;
    if (k === 'rate' || k === 'sync') { if (this.ready) this.onTempo(); }
    else if (k === 'depth') this.sp(this.lg.gain, p.depth / 1000); else if (k === 'delay') this.sp(this.d.delayTime, p.delay / 1000);
    else if (k === 'fb') this.sp(this.fb.gain, p.fb); else if (k === 'wet') this.sp(this.wet.gain, p.wet); else if (k === 'dry') this.sp(this.dry.gain, p.dry);
  }
}

class Tremolo extends FX {
  constructor(c, env, p) { super(c, env); this.amp = this.n(c.createGain()); this.lg = this.n(c.createGain()); this.lg.connect(this.amp.gain); this.input.connect(this.amp).connect(this.output); this.init(DEFS.tremolo.params, p); this.onTempo(); }
  onTempo() { this.startLfo('l', oscType(this.p.shape), syncBeats(this.p), this.p.rate, this.lg); }
  apply(k) {
    const p = this.p;
    if (k === 'rate' || k === 'sync' || k === 'shape') { if (this.ready) this.onTempo(); }
    else if (k === 'depth') { this.sp(this.amp.gain, 1 - p.depth / 2); this.sp(this.lg.gain, p.depth / 2); }
  }
}

class AutoPan extends FX {
  constructor(c, env, p) { super(c, env); this.pan = this.n(c.createStereoPanner()); this.lg = this.n(c.createGain()); this.lg.connect(this.pan.pan); this.input.connect(this.pan).connect(this.output); this.init(DEFS.autopan.params, p); this.onTempo(); }
  onTempo() { this.startLfo('l', oscType(this.p.shape), syncBeats(this.p), this.p.rate, this.lg); }
  apply(k) { const p = this.p; if (k === 'rate' || k === 'sync' || k === 'shape') { if (this.ready) this.onTempo(); } else if (k === 'depth') this.sp(this.lg.gain, p.depth); }
}

class RingMod extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.wet = n(c.createGain()); this.rm = n(c.createGain()); this.rm.gain.value = 0; this.osc = n(c.createOscillator());
    this.osc.connect(this.rm.gain); this.input.connect(this.dry).connect(this.output); this.input.connect(this.rm).connect(this.wet).connect(this.output);
    this.osc.start(); this.init(DEFS.ringmod.params, p);
  }
  apply(k) { const p = this.p; if (k === 'freq') this.sp(this.osc.frequency, p.freq); else if (k === 'shape') this.osc.type = oscType(p.shape); else if (k === 'wet') this.sp(this.wet.gain, p.wet); else if (k === 'dry') this.sp(this.dry.gain, p.dry); }
}

class Comb extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.wet = n(c.createGain()); this.d = n(c.createDelay(0.1)); this.fb = n(c.createGain()); this.lp = n(c.createBiquadFilter()); this.lp.type = 'lowpass';
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.d); this.d.connect(this.wet).connect(this.output); this.d.connect(this.lp).connect(this.fb).connect(this.d);
    this.init(DEFS.comb.params, p);
  }
  apply(k) { const p = this.p; if (k === 'freq') this.sp(this.d.delayTime, 1 / p.freq); else if (k === 'fb') this.sp(this.fb.gain, p.fb); else if (k === 'damp') this.sp(this.lp.frequency, p.damp); else if (k === 'wet') this.sp(this.wet.gain, p.wet); else if (k === 'dry') this.sp(this.dry.gain, p.dry); }
}

const VOWELS = [[800, 1150, 2900], [400, 1600, 2700], [350, 2300, 3000], [450, 800, 2830], [325, 700, 2530]];
class Formant extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.wet = n(c.createGain()); this.lg = n(c.createGain());
    this.bp = [0, 1, 2].map(i => { const b = n(c.createBiquadFilter()); b.type = 'bandpass'; const g = n(c.createGain()); g.gain.value = [1.4, 0.9, 0.5][i]; this.input.connect(b); b.connect(g).connect(this.wet); this.lg.connect(b.detune); return b; });
    this.input.connect(this.dry).connect(this.output); this.wet.connect(this.output);
    this.init(DEFS.formant.params, p); this.onTempo();
  }
  onTempo() { this.startLfo('l', 'sine', syncBeats(this.p), this.p.rate, this.lg); }
  apply(k) {
    const p = this.p;
    if (k === 'vowel' || k === 'shift') { const v = Math.max(0, Math.min(3.999, p.vowel)), i = Math.floor(v), f = v - i; this.bp.forEach((b, j) => { this.sp(b.frequency, (VOWELS[i][j] * (1 - f) + VOWELS[i + 1][j] * f) * Math.pow(2, p.shift / 12)); }); }
    else if (k === 'q') this.bp.forEach(b => this.sp(b.Q, p.q));
    else if (k === 'rate' || k === 'sync') { if (this.ready) this.onTempo(); }
    else if (k === 'depth') this.sp(this.lg.gain, p.depth * 1200);
    else if (k === 'wet') this.sp(this.wet.gain, p.wet); else if (k === 'dry') this.sp(this.dry.gain, p.dry);
  }
}

class MultiTap extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.dry = n(c.createGain()); this.wet = n(c.createGain()); this.mono = n(c.createGain());
    Object.assign(this.mono, { channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    this.lc = n(c.createBiquadFilter()); this.lc.type = 'highpass'; this.hc = n(c.createBiquadFilter()); this.hc.type = 'lowpass'; this.fb = n(c.createGain());
    this.input.connect(this.dry).connect(this.output); this.input.connect(this.mono); this.mono.connect(this.lc).connect(this.hc);
    this.taps = [0, 1, 2].map(() => { const d = n(c.createDelay(5)), g = n(c.createGain()), pn = n(c.createStereoPanner()); this.hc.connect(d); d.connect(g).connect(pn).connect(this.wet); return { d, g, pn }; });
    this.taps[2].d.connect(this.fb).connect(this.lc); this.wet.connect(this.output);
    this.init(DEFS.multitap.params, p);
  }
  onTempo() { for (let i = 1; i <= 3; i++) this.apply('t' + i); }
  apply(k) {
    const p = this.p, m = /^([tlp])([123])$/.exec(k);
    if (m) { const tp = this.taps[+m[2] - 1]; if (m[1] === 't') this.sp(tp.d.delayTime, Math.min(4.9, (SYNC[p[k] | 0]?.[1] || 0.25) * 60 / this.bpm)); else if (m[1] === 'l') this.sp(tp.g.gain, p[k]); else this.sp(tp.pn.pan, p[k]); }
    else if (k === 'fb') this.sp(this.fb.gain, p.fb); else if (k === 'lc') this.sp(this.lc.frequency, p.lc); else if (k === 'hc') this.sp(this.hc.frequency, p.hc);
    else if (k === 'wet') this.sp(this.wet.gain, p.wet); else if (k === 'dry') this.sp(this.dry.gain, p.dry);
  }
}

const GEQ = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
class GraphicEQ extends FX {
  constructor(c, env, p) {
    super(c, env); let prev = this.input;
    this.b = GEQ.map(f => { const b = this.n(c.createBiquadFilter()); b.type = 'peaking'; b.frequency.value = f; b.Q.value = 1.4; prev.connect(b); prev = b; return b; });
    this.post = this.n(c.createGain()); prev.connect(this.post).connect(this.output); this.init(DEFS.geq.params, p);
  }
  apply(k) { if (k === 'out') this.sp(this.post.gain, dbg(this.p.out)); else { const i = GEQ.indexOf(+k.slice(1)); if (i >= 0) this.sp(this.b[i].gain, this.p[k]); } }
}

class Multiband extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x), bq = t => { const b = n(c.createBiquadFilter()); b.type = t; b.Q.value = 0.707; return b; };
    this.f = { l1: bq('lowpass'), l2: bq('lowpass'), m1: bq('highpass'), m2: bq('highpass'), m3: bq('lowpass'), m4: bq('lowpass'), h1: bq('highpass'), h2: bq('highpass') };
    const band = (...chain) => { const cp = n(c.createDynamicsCompressor()), g = n(c.createGain()); let prev = this.input; for (const x of chain) { prev.connect(x); prev = x; } prev.connect(cp).connect(g).connect(this.output); return { cp, g }; };
    this.L = band(this.f.l1, this.f.l2); this.M = band(this.f.m1, this.f.m2, this.f.m3, this.f.m4); this.H = band(this.f.h1, this.f.h2);
    this.init(DEFS.multiband.params, p);
  }
  apply(k) {
    const p = this.p, f = this.f;
    if (k === 'x1') [f.l1, f.l2, f.m1, f.m2].forEach(b => this.sp(b.frequency, p.x1));
    else if (k === 'x2') [f.m3, f.m4, f.h1, f.h2].forEach(b => this.sp(b.frequency, p.x2));
    else if (k === 'ratio' || k === 'att' || k === 'rel') for (const B of [this.L, this.M, this.H]) { this.sp(B.cp.ratio, p.ratio); this.sp(B.cp.attack, p.att); this.sp(B.cp.release, p.rel); }
    else { const m = /^([tg])([LMH])$/.exec(k); if (m) { const B = this[m[2]]; if (m[1] === 't') this.sp(B.cp.threshold, p[k]); else this.sp(B.g.gain, dbg(p[k])); } }
  }
}

class Exciter extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.h1 = n(c.createBiquadFilter()); this.h1.type = 'highpass'; this.h2 = n(c.createBiquadFilter()); this.h2.type = 'highpass';
    this.sh = n(c.createWaveShaper()); this.amt = n(c.createGain());
    this.input.connect(this.output); this.input.connect(this.h1).connect(this.sh).connect(this.h2).connect(this.amt).connect(this.output);
    this.init(DEFS.exciter.params, p);
  }
  apply(k) {
    const p = this.p;
    if (k === 'freq') { this.sp(this.h1.frequency, p.freq); this.sp(this.h2.frequency, p.freq); }
    else if (k === 'drive') { const kk = 1 + p.drive * 20, n = 1024, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; cv[i] = Math.tanh(kk * x); } this.sh.curve = cv; }
    else if (k === 'amount') this.sp(this.amt.gain, p.amount * 0.6);
  }
}

class SubEnhancer extends FX {
  constructor(c, env, p) {
    super(c, env); const n = x => this.n(x);
    this.shelf = n(c.createBiquadFilter()); this.shelf.type = 'lowshelf'; this.lp = n(c.createBiquadFilter()); this.lp.type = 'lowpass';
    this.sh = n(c.createWaveShaper()); this.lp2 = n(c.createBiquadFilter()); this.lp2.type = 'lowpass'; this.hg = n(c.createGain()); this.post = n(c.createGain());
    const cv = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 1023 * 2 - 1; cv[i] = Math.tanh(4 * x); } this.sh.curve = cv;
    this.input.connect(this.shelf).connect(this.post).connect(this.output); this.input.connect(this.lp).connect(this.sh).connect(this.lp2).connect(this.hg).connect(this.post);
    this.init(DEFS.subenh.params, p);
  }
  apply(k) {
    const p = this.p;
    if (k === 'freq') { this.sp(this.shelf.frequency, p.freq); this.sp(this.lp.frequency, p.freq); this.sp(this.lp2.frequency, p.freq * 4); }
    else if (k === 'boost') this.sp(this.shelf.gain, p.boost); else if (k === 'harm') this.sp(this.hg.gain, p.harm * 0.5); else if (k === 'out') this.sp(this.post.gain, dbg(p.out));
  }
}

const PUMP_RATES = [['1/8', 0.5], ['1/4', 1], ['1/2', 2], ['1 bar', 4]];
class Pump extends FX {
  constructor(c, env, p) { super(c, env); this.amp = this.n(c.createGain()); this.lg = this.n(c.createGain()); this.lg.connect(this.amp.gain); this.input.connect(this.amp).connect(this.output); this.init(DEFS.pump.params, p); this.build(); }
  build() {
    const p = this.p, cur = p.curve, atk = 0.015;
    // gain = 1 - depth * shape, where shape is 1 at the beat and falls back to 0
    const sh = ph => ph < atk ? 1 - ph / atk : Math.pow(Math.max(0, 1 - (ph - atk) / Math.max(0.05, p.release)), cur);
    const w = waveFrom(this.ctx, sh);
    this.sp(this.amp.gain, 1 - p.depth * w.mean); this.sp(this.lg.gain, -p.depth);
    this.startLfo('l', w.wave, PUMP_RATES[p.rate | 0]?.[1] || 1, 2, this.lg);
  }
  onTempo() { this.build(); }
  apply() { if (this.ready) { clearTimeout(this._t); this._t = setTimeout(() => this.build(), this.env.offline ? 0 : 60); } }
}

const GATES = {
  'Quarter chop': '1111000011110000', 'Eighths': '1100110011001100', 'Sixteenths': '1010101010101010', 'Trance 1': '1011011010110110',
  'Trance 2': '1101101101011010', 'Offbeat': '0011001100110011', 'Stutter end': '1111111110101011', 'Half bar': '1111111100000000', 'Dotted': '1101101101101100'
};
class Stutter extends FX {
  constructor(c, env, p) { super(c, env); this.amp = this.n(c.createGain()); this.lg = this.n(c.createGain()); this.lg.connect(this.amp.gain); this.input.connect(this.amp).connect(this.output); this.init(DEFS.stutter.params, p); this.build(); }
  build() {
    const p = this.p, pat = Object.values(GATES)[p.pattern | 0] || GATES['Quarter chop'], sm = 0.02 + p.smooth * 0.2;
    const fn = ph => { const x = ph * 16, i = Math.floor(x), f = x - i, on = pat[i] === '1'; if (!on) return 0; const prevOff = pat[(i + 15) % 16] !== '1', nextOff = pat[(i + 1) % 16] !== '1'; let g = 1; if (prevOff && f < sm) g = f / sm; if (nextOff && f > 1 - sm) g = Math.min(g, (1 - f) / sm); return g; };
    const w = waveFrom(this.ctx, fn, 160);
    this.sp(this.amp.gain, 1 - p.depth + p.depth * w.mean); this.sp(this.lg.gain, p.depth);
    this.startLfo('l', w.wave, [2, 4, 8][p.len | 0] || 4, 1, this.lg);
  }
  onTempo() { this.build(); }
  apply() { if (this.ready) { clearTimeout(this._t); this._t = setTimeout(() => this.build(), this.env.offline ? 0 : 60); } }
}

// Worklet-backed effects: params map 1:1 onto AudioParams.
class WFX extends FX {
  constructor(c, env, p, proc, key, pmap) {
    super(c, env); this.pmap = pmap;
    this.w = this.n(new AudioWorkletNode(c, proc, { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }));
    this.input.connect(this.w).connect(this.output); this.init(DEFS[key].params, p);
  }
  apply(k) { const a = this.pmap[k] || k, par = this.w?.parameters.get(a); if (par) this.sp(par, this.p[k]); }
}
// Groove Warp: time + volume envelopes locked to the song position (see warp.js for the banks).
class Warp extends FX {
  constructor(c, env, p) {
    super(c, env);
    this.w = this.n(new AudioWorkletNode(c, 'bf-warp', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] }));
    this.input.connect(this.w).connect(this.output); this.init(DEFS.warp.params, p); this.sendEnv(); this.opts(); this.onTempo();
  }
  sendEnv() { const p = this.p; this.w.port.postMessage({ type: 'env', T: p.tpts, V: p.vpts, tl: p.tlen || 4, vl: p.vlen || 4 }); }
  opts() { const p = this.p; this.w.port.postMessage({ type: 'opts', xf: (p.xf ?? 6) / 1000, att: (p.att ?? 2) / 1000, rel: (p.rel ?? 8) / 1000 }); }
  onTempo() { // anchor = (ctx time, song beat) so the envelopes follow the transport; null when stopped = pass-through
    const a = this.env.offline ? { t: 0, b: 0, bpm: this.bpm, A: 0, L: 0 } : this.env.anchor?.();
    this.w.port.postMessage({ type: 'sync', s: a || null });
  }
  onStop() { this.w.port.postMessage({ type: 'sync', s: null }); }
  setAll(params) { Object.assign(this.p, params); if (this.ready) { this.sendEnv(); this.opts(); } } // envelopes are edited in place
  apply(k) { if (!this.ready) return; if (k === 'tpts' || k === 'vpts' || k === 'tlen' || k === 'vlen') this.sendEnv(); else if (k === 'xf' || k === 'att' || k === 'rel') this.opts(); }
}
class Gate extends WFX { constructor(c, env, p) { super(c, env, p, 'bf-gate', 'gate', {}); } }
class Transient extends WFX { constructor(c, env, p) { super(c, env, p, 'bf-trans', 'trans', {}); } }
class AutoWah extends WFX { constructor(c, env, p) { super(c, env, p, 'bf-wah', 'wah', {}); } }

Object.assign(DEFS, {
  shaper: { name: 'Waveshaper', cls: Waveshaper, params: [{ k: 'pts', label: 'Curve', type: 'curve', def: SHAPER_DEFAULT }, P('pre', 'Pre', -24, 24, 0, 'dB'), P('mix', 'Mix', 0, 1, 1, '%'), P('post', 'Post', -24, 12, 0, 'dB'), SEL('os', 'Oversample', [['Off', 0], ['2x', 1], ['4x', 2]], 2), TOG('uni', 'Unipolar', 0), TOG('center', 'Center', 1)] },
  eq7: { name: 'EQ-7 (parametric)', cls: EQ7, params: [SEL('t1', 'Type 1', EQ7_TYPES, 0), TOG('on1', 'Band 1', 0), P('f1', 'Freq 1', 20, 20000, 30, 'Hz', 'log'), P('g1', 'Gain 1', -18, 18, 0, 'dB'), P('q1', 'Width 1', 0.1, 18, 0.7, '', 'log'), SEL('s1', 'Slope 1', [['12 dB/oct', 0], ['24 dB/oct', 1]], 1), SEL('t2', 'Type 2', EQ7_TYPES, 1), TOG('on2', 'Band 2', 1), P('f2', 'Freq 2', 20, 20000, 90, 'Hz', 'log'), P('g2', 'Gain 2', -18, 18, 0, 'dB'), P('q2', 'Width 2', 0.1, 18, 0.7, '', 'log'), SEL('s2', 'Slope 2', [['12 dB/oct', 0], ['24 dB/oct', 1]], 1), SEL('t3', 'Type 3', EQ7_TYPES, 2), TOG('on3', 'Band 3', 1), P('f3', 'Freq 3', 20, 20000, 250, 'Hz', 'log'), P('g3', 'Gain 3', -18, 18, 0, 'dB'), P('q3', 'Width 3', 0.1, 18, 1, '', 'log'), SEL('s3', 'Slope 3', [['12 dB/oct', 0], ['24 dB/oct', 1]], 1), SEL('t4', 'Type 4', EQ7_TYPES, 2), TOG('on4', 'Band 4', 1), P('f4', 'Freq 4', 20, 20000, 800, 'Hz', 'log'), P('g4', 'Gain 4', -18, 18, 0, 'dB'), P('q4', 'Width 4', 0.1, 18, 1, '', 'log'), SEL('s4', 'Slope 4', [['12 dB/oct', 0], ['24 dB/oct', 1]], 1), SEL('t5', 'Type 5', EQ7_TYPES, 2), TOG('on5', 'Band 5', 1), P('f5', 'Freq 5', 20, 20000, 2500, 'Hz', 'log'), P('g5', 'Gain 5', -18, 18, 0, 'dB'), P('q5', 'Width 5', 0.1, 18, 1, '', 'log'), SEL('s5', 'Slope 5', [['12 dB/oct', 0], ['24 dB/oct', 1]], 1), SEL('t6', 'Type 6', EQ7_TYPES, 5), TOG('on6', 'Band 6', 1), P('f6', 'Freq 6', 20, 20000, 7000, 'Hz', 'log'), P('g6', 'Gain 6', -18, 18, 0, 'dB'), P('q6', 'Width 6', 0.1, 18, 0.7, '', 'log'), SEL('s6', 'Slope 6', [['12 dB/oct', 0], ['24 dB/oct', 1]], 1), SEL('t7', 'Type 7', EQ7_TYPES, 6), TOG('on7', 'Band 7', 0), P('f7', 'Freq 7', 20, 20000, 18000, 'Hz', 'log'), P('g7', 'Gain 7', -18, 18, 0, 'dB'), P('q7', 'Width 7', 0.1, 18, 0.7, '', 'log'), SEL('s7', 'Slope 7', [['12 dB/oct', 0], ['24 dB/oct', 1]], 1), P('out', 'Output', -18, 12, 0, 'dB')] },
  flanger: { name: 'Flanger', cls: Flanger, params: [SEL('sync', 'Sync', SYNC_OPTS, 0), P('rate', 'Rate', 0.02, 5, 0.25, 'Hz', 'log'), P('depth', 'Depth', 0, 5, 2, 'ms'), P('delay', 'Delay', 3, 10, 3.5, 'ms'), P('fb', 'Feedback', -0.9, 0.9, 0.5, '%'), P('wet', 'Wet', 0, 1, 0.5, '%'), P('dry', 'Dry', 0, 1, 1, '%')] },
  tremolo: { name: 'Tremolo', cls: Tremolo, params: [SEL('sync', 'Sync', SYNC_OPTS, 5), P('rate', 'Rate', 0.1, 20, 5, 'Hz', 'log'), P('depth', 'Depth', 0, 1, 0.7, '%'), SEL('shape', 'Shape', LFO_SHAPES, 0)] },
  autopan: { name: 'Auto Pan', cls: AutoPan, params: [SEL('sync', 'Sync', SYNC_OPTS, 8), P('rate', 'Rate', 0.05, 10, 0.5, 'Hz', 'log'), P('depth', 'Depth', 0, 1, 0.8, '%'), SEL('shape', 'Shape', LFO_SHAPES, 0)] },
  ringmod: { name: 'Ring Mod', cls: RingMod, params: [P('freq', 'Frequency', 20, 5000, 440, 'Hz', 'log'), SEL('shape', 'Wave', LFO_SHAPES, 0), P('wet', 'Wet', 0, 1, 0.6, '%'), P('dry', 'Dry', 0, 1, 0.5, '%')] },
  comb: { name: 'Comb Filter', cls: Comb, params: [P('freq', 'Pitch', 35, 330, 110, 'Hz', 'log'), P('fb', 'Feedback', -0.95, 0.95, 0.7, '%'), P('damp', 'Damping', 500, 20000, 8000, 'Hz', 'log'), P('wet', 'Wet', 0, 1, 0.5, '%'), P('dry', 'Dry', 0, 1, 0.8, '%')] },
  formant: { name: 'Formant Filter', cls: Formant, params: [P('vowel', 'Vowel A→U', 0, 4, 0, ''), P('shift', 'Shift', -12, 12, 0, 'st'), P('q', 'Focus', 2, 25, 8, '', 'log'), SEL('sync', 'LFO sync', SYNC_OPTS, 0), P('rate', 'LFO rate', 0.05, 10, 0.5, 'Hz', 'log'), P('depth', 'LFO depth', 0, 2, 0, 'oct'), P('wet', 'Wet', 0, 1, 1, '%'), P('dry', 'Dry', 0, 1, 0.2, '%')] },
  multitap: { name: 'Multi-Tap Delay', cls: MultiTap, params: [SEL('t1', 'Tap 1', SYNC_OPTS.slice(1), 2), P('l1', 'Level 1', 0, 1, 0.6, '%'), P('p1', 'Pan 1', -1, 1, -0.6, 'pan'), SEL('t2', 'Tap 2', SYNC_OPTS.slice(1), 5), P('l2', 'Level 2', 0, 1, 0.45, '%'), P('p2', 'Pan 2', -1, 1, 0.6, 'pan'), SEL('t3', 'Tap 3', SYNC_OPTS.slice(1), 8), P('l3', 'Level 3', 0, 1, 0.35, '%'), P('p3', 'Pan 3', -1, 1, 0, 'pan'), P('fb', 'Feedback', 0, 0.9, 0.3, '%'), P('lc', 'Low cut', 20, 2000, 200, 'Hz', 'log'), P('hc', 'High cut', 500, 20000, 7000, 'Hz', 'log'), P('wet', 'Wet', 0, 1, 0.4, '%'), P('dry', 'Dry', 0, 1, 1, '%')] },
  geq: { name: 'Graphic EQ', cls: GraphicEQ, params: [...GEQ.map(f => P('g' + f, f >= 1000 ? f / 1000 + 'k' : String(f), -15, 15, 0, 'dB')), P('out', 'Output', -18, 12, 0, 'dB')] },
  multiband: { name: 'Multiband Comp', cls: Multiband, params: [P('x1', 'Low / mid', 60, 1000, 200, 'Hz', 'log'), P('x2', 'Mid / high', 1000, 12000, 3500, 'Hz', 'log'), P('tL', 'Low thr', -60, 0, -20, 'dB'), P('tM', 'Mid thr', -60, 0, -18, 'dB'), P('tH', 'High thr', -60, 0, -16, 'dB'), P('ratio', 'Ratio', 1, 20, 3, ':1', 'log'), P('att', 'Attack', 0.001, 0.2, 0.01, 's', 'log'), P('rel', 'Release', 0.02, 1, 0.15, 's', 'log'), P('gL', 'Low gain', -12, 12, 2, 'dB'), P('gM', 'Mid gain', -12, 12, 1, 'dB'), P('gH', 'High gain', -12, 12, 2, 'dB')] },
  exciter: { name: 'Exciter', cls: Exciter, params: [P('freq', 'Frequency', 1000, 12000, 4000, 'Hz', 'log'), P('drive', 'Drive', 0, 1, 0.5, '%'), P('amount', 'Amount', 0, 1, 0.4, '%')] },
  subenh: { name: 'Sub Enhancer', cls: SubEnhancer, params: [P('freq', 'Frequency', 40, 200, 90, 'Hz', 'log'), P('boost', 'Boost', 0, 15, 4, 'dB'), P('harm', 'Harmonics', 0, 1, 0.4, '%'), P('out', 'Output', -18, 6, -2, 'dB')] },
  pump: { name: 'Sidechain Pump', cls: Pump, params: [SEL('rate', 'Rate', PUMP_RATES.map((r, i) => [r[0], i]), 1), P('depth', 'Depth', 0, 1, 0.8, '%'), P('release', 'Release', 0.1, 1, 0.6, '%'), P('curve', 'Curve', 0.3, 4, 1.6, '', 'log')] },
  stutter: { name: 'Stutter Gate', cls: Stutter, params: [SEL('pattern', 'Pattern', Object.keys(GATES).map((k, i) => [k, i]), 0), SEL('len', 'Length', [['1/2 bar', 0], ['1 bar', 1], ['2 bars', 2]], 1), P('depth', 'Depth', 0, 1, 1, '%'), P('smooth', 'Smooth', 0, 1, 0.2, '%')] },
  warp: { name: 'Groove Warp (time & volume)', cls: Warp, params: [{ k: 'tpts', label: 'Time env', type: 'curve', def: [[0, 0], [1, 0]] }, { k: 'vpts', label: 'Volume env', type: 'curve', def: [[0, 1], [1, 1]] }, P('tlen', 'Time length', 1, 8, 4, 'beats'), P('vlen', 'Vol length', 1, 8, 4, 'beats'), P('xf', 'Smooth', 0.5, 30, 6, 'ms', 'log'), P('att', 'Attack', 0.2, 50, 2, 'ms', 'log'), P('rel', 'Release', 0.2, 200, 8, 'ms', 'log'), P('bank', 'Bank', 0, 3, 0), P('ts', 'Time slot', 0, 23, 0), P('vs', 'Vol slot', 0, 23, 0)] },
  gate: { name: 'Noise Gate', cls: Gate, params: [P('thr', 'Threshold', -80, 0, -40, 'dB'), P('range', 'Range', -80, 0, -60, 'dB'), P('att', 'Attack', 0.0005, 0.05, 0.002, 's', 'log'), P('hold', 'Hold', 0, 0.5, 0.03, 's'), P('rel', 'Release', 0.01, 1, 0.12, 's', 'log')] },
  trans: { name: 'Transient Shaper', cls: Transient, params: [P('attack', 'Attack', -1, 1, 0.4, '%'), P('sustain', 'Sustain', -1, 1, 0, '%'), P('out', 'Output', -18, 6, 0, 'dB')] },
  wah: { name: 'Auto-Wah', cls: AutoWah, params: [P('sens', 'Sensitivity', 0, 1, 0.6, '%'), P('base', 'Base freq', 100, 2000, 350, 'Hz', 'log'), P('range', 'Range', 0, 5, 3, 'oct'), P('q', 'Resonance', 0.5, 15, 5, '', 'log'), P('att', 'Attack', 0.001, 0.1, 0.005, 's', 'log'), P('rel', 'Release', 0.02, 1, 0.15, 's', 'log'), SEL('mode', 'Mode', [['Band-pass', 0], ['Low-pass', 1]], 0), P('mix', 'Mix', 0, 1, 1, '%')] }
});
