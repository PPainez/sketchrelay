// instruments.js — instrument engines (Sampler, Audio Clip, Wavecraft, Zenith) + presets.
import { FX_DEFS } from './fx.js';
import { reverseBuffer } from './fx.js';

export const SAMPLER_DEF = { root: 60, keytrack: 1, oneshot: 1, reverse: 0, start: 0, semi: 0, fine: 0, attack: 0.001, decay: 0, sustain: 1, release: 0.04, cutoff: 20000, res: 0.7, gain: 1, choke: 0 };

export const WC_DEF = {
  A_on: 1, A_tab: 0, A_pos: 0.66, A_uni: 1, A_det: 0.25, A_wid: 0.8, A_oct: 0, A_semi: 0, A_fine: 0, A_pan: 0, A_lvl: 0.75,
  B_on: 0, B_tab: 3, B_pos: 0, B_uni: 1, B_det: 0.25, B_wid: 0.8, B_oct: 0, B_semi: 0, B_fine: 0, B_pan: 0, B_lvl: 0.6,
  S_on: 0, S_oct: -1, S_shape: 0, S_lvl: 0.5, N_lvl: 0,
  F_on: 1, F_type: 0, F_cut: 12000, F_res: 0.1, F_drive: 0, F_env: 0, F_kt: 0,
  E1_a: 0.003, E1_d: 0.3, E1_s: 1, E1_r: 0.12, E2_a: 0.003, E2_d: 0.35, E2_s: 0, E2_r: 0.25, E2_wt: 0, E2_pitch: 0,
  L_shape: 0, L_sync: 0, L_rate: 2, L_dest: 0, L_amt: 0, V_poly: 8, V_mono: 0, V_glide: 0, M_lvl: 0.8
};
export const WC_PRESETS = [
  { name: 'Init', p: {} },
  { name: 'Supersaw Lead', p: { A_pos: 0.66, A_uni: 7, A_det: 0.35, A_wid: 1, B_on: 1, B_tab: 0, B_pos: 0.66, B_oct: 1, B_uni: 5, B_det: 0.3, B_lvl: 0.35, F_cut: 7000, F_res: 0.15, F_env: 0.15, E1_d: 0.5, E1_s: 0.8, E1_r: 0.25, V_glide: 0.02 } },
  { name: 'Reese Bass', p: { A_pos: 0.66, A_uni: 3, A_det: 0.45, A_wid: 0.3, B_on: 1, B_tab: 0, B_pos: 0.66, B_uni: 3, B_det: 0.55, B_fine: 12, B_lvl: 0.7, S_on: 1, S_lvl: 0.6, F_type: 1, F_cut: 900, F_res: 0.25, E1_r: 0.1, V_mono: 1, V_glide: 0.05, L_dest: 2, L_amt: 0.15, L_rate: 0.3 } },
  { name: 'Growl Bass', p: { A_tab: 4, A_pos: 0.3, A_uni: 2, A_det: 0.2, B_on: 1, B_tab: 8, B_pos: 0.4, B_lvl: 0.5, S_on: 1, S_lvl: 0.5, F_cut: 3000, F_res: 0.3, F_drive: 0.4, L_dest: 1, L_amt: 0.6, L_sync: 5, L_shape: 1, V_mono: 1 } },
  { name: 'Wobble Bass', p: { A_pos: 0.66, A_uni: 3, A_det: 0.3, S_on: 1, S_lvl: 0.6, F_type: 1, F_cut: 300, F_res: 0.55, F_drive: 0.5, L_dest: 2, L_amt: 0.9, L_sync: 5, V_mono: 1 } },
  { name: 'Pluck', p: { A_pos: 0.66, A_uni: 3, A_det: 0.2, F_cut: 600, F_res: 0.2, F_env: 0.8, E2_a: 0.001, E2_d: 0.25, E2_s: 0, E1_a: 0.001, E1_d: 0.45, E1_s: 0, E1_r: 0.3 } },
  { name: 'Wide Pad', p: { A_tab: 3, A_pos: 0.3, A_uni: 6, A_det: 0.4, A_wid: 1, B_on: 1, B_tab: 2, B_pos: 0.5, B_uni: 4, B_lvl: 0.5, F_cut: 3500, E1_a: 0.9, E1_d: 1, E1_s: 0.85, E1_r: 1.8, L_dest: 1, L_amt: 0.25, L_rate: 0.15 } },
  { name: 'Sub Bass', p: { A_pos: 0, F_on: 0, E1_a: 0.004, E1_r: 0.08, V_mono: 1, V_glide: 0.02 } },
  { name: '808 Glide', p: { A_pos: 0.05, A_lvl: 1, F_cut: 5000, F_drive: 0.35, E1_a: 0.002, E1_d: 1.8, E1_s: 0, E1_r: 0.3, E2_a: 0.001, E2_d: 0.06, E2_s: 0, E2_pitch: 12, V_mono: 1, V_glide: 0.08 } },
  { name: 'Vocal Lead', p: { A_tab: 2, A_pos: 0.3, A_uni: 2, A_det: 0.15, L_dest: 1, L_amt: 0.5, L_sync: 8, E1_a: 0.01, E1_r: 0.2, F_cut: 9000, V_mono: 1, V_glide: 0.06 } },
  { name: 'Digital Keys', p: { A_tab: 7, A_pos: 0.4, B_on: 1, B_tab: 0, B_pos: 0, B_oct: 1, B_lvl: 0.3, F_cut: 2500, F_env: 0.5, E2_d: 0.4, E2_s: 0.1, E1_a: 0.002, E1_d: 0.9, E1_s: 0.2, E1_r: 0.4 } },
  { name: 'Organ', p: { A_tab: 6, A_pos: 0.75, E1_a: 0.005, E1_r: 0.08, L_dest: 3, L_amt: 0.1, L_rate: 6, F_cut: 9000 } },
  { name: 'Sync Lead', p: { A_tab: 5, A_pos: 0.2, A_uni: 2, A_det: 0.15, E2_wt: 0.6, E2_d: 0.5, E2_s: 0.2, F_cut: 8000, V_mono: 1, V_glide: 0.04 } },
  { name: 'Hollow Pad', p: { A_tab: 1, A_pos: 0.3, A_uni: 4, A_det: 0.3, L_dest: 1, L_amt: 0.35, L_rate: 0.3, F_cut: 2200, E1_a: 0.6, E1_d: 1, E1_s: 0.8, E1_r: 1.5 } },
  { name: 'Laser Zap', p: { A_pos: 0.66, E2_pitch: 36, E2_a: 0.001, E2_d: 0.15, E2_s: 0, E1_a: 0.001, E1_d: 0.25, E1_s: 0, E1_r: 0.1, F_cut: 9000 } },
  { name: 'Fold Lead', p: { A_tab: 8, A_pos: 0.5, A_uni: 3, A_det: 0.2, E2_wt: 0.4, L_dest: 1, L_amt: 0.2, F_cut: 6000 } }
];

/* ---- Zenith: 4-partial tones ---- */
const ZP = { on: 0, wave: 0, oct: 0, semi: 0, fine: 0, lvl: 0.8, pan: 0, pw: 0.5, ssd: 0.4, fmr: 1, fmi: 2, fmd: 0.5, ft: 0, fc: 8000, fq: 0.1, fk: 0, fe: 0, fa: 0.003, fd: 0.4, fs: 0, fr: 0.3, aa: 0.003, ad: 0.3, as: 1, ar: 0.25, vs: 0.6 };
const ZC = { porta: 0, mono: 0, lfoR: 5, lfoP: 0, lfoC: 0, lfoA: 0, lvl: 0.8, chorus: 0 };
export const ZEN_WAVES = ['Saw', 'Square', 'Pulse', 'Triangle', 'Sine', 'Super Saw', 'FM', 'Noise'];
const T = (cat, name, c, p) => ({ cat, name, c, p });
export const ZEN_TONES = [
  T('Lead', 'Saw Lead', { porta: 0.03, lfoP: 0.15, lfoR: 5.5 }, [{ wave: 0, fc: 6000, fq: 0.2, fe: 12, fd: 0.3, fs: 0.4, ar: 0.2 }, { wave: 0, fine: 8, lvl: 0.6, fc: 6000, fq: 0.2, fe: 12, fd: 0.3, fs: 0.4, ar: 0.2 }]),
  T('Lead', 'Square Lead', {}, [{ wave: 1, fc: 4500, fq: 0.25, fe: 10, fd: 0.25, fs: 0.5 }, { wave: 1, oct: 1, lvl: 0.3, fc: 4500 }]),
  T('Lead', 'Supersaw Anthem', { chorus: 0.35 }, [{ wave: 5, ssd: 0.55, fc: 9000, ar: 0.4 }, { wave: 5, oct: 1, ssd: 0.45, lvl: 0.45, fc: 9000, ar: 0.4 }]),
  T('Lead', 'Soft Sine Lead', { lfoP: 0.2, porta: 0.05 }, [{ wave: 4, aa: 0.02, ar: 0.3 }, { wave: 3, oct: 1, lvl: 0.25 }]),
  T('Lead', 'Pulse Lead', {}, [{ wave: 2, pw: 0.25, fc: 5000, fq: 0.3, fe: 8, fd: 0.2, fs: 0.6 }]),
  T('Bass', 'Analog Bass', { mono: 1, porta: 0.02 }, [{ wave: 0, ft: 1, fc: 600, fq: 0.3, fe: 30, fd: 0.25, fs: 0.2, ad: 0.5, as: 0.9, ar: 0.1 }, { wave: 1, oct: -1, lvl: 0.5, ft: 1, fc: 600, fq: 0.3, fe: 30, fd: 0.25, fs: 0.2 }]),
  T('Bass', 'Sub Bass', { mono: 1 }, [{ wave: 4, ar: 0.1 }, { wave: 3, lvl: 0.2 }]),
  T('Bass', 'FM Bass', {}, [{ wave: 6, fmr: 1, fmi: 4, fmd: 0.2, fc: 3000, ad: 0.6, as: 0.7, ar: 0.1 }, { wave: 4, oct: -1, lvl: 0.5 }]),
  T('Bass', 'Acid Bass', { mono: 1, porta: 0.06 }, [{ wave: 0, ft: 1, fc: 350, fq: 0.8, fe: 42, fd: 0.18, fs: 0, ar: 0.08 }]),
  T('Bass', 'Pluck Bass', {}, [{ wave: 1, ft: 1, fc: 400, fq: 0.3, fe: 36, fd: 0.12, fs: 0, ad: 0.4, as: 0, ar: 0.15 }]),
  T('Pad', 'Warm Pad', { chorus: 0.6, lfoC: 6, lfoR: 0.3 }, [{ wave: 0, fc: 1800, aa: 0.8, ad: 1, as: 0.8, ar: 1.6 }, { wave: 0, fine: -10, fc: 1800, aa: 0.8, as: 0.8, ar: 1.6 }, { wave: 3, oct: 1, lvl: 0.3, aa: 1.2, ar: 2 }]),
  T('Pad', 'Glass Pad', { chorus: 0.5 }, [{ wave: 6, fmr: 3.5, fmi: 1.2, fmd: 2, aa: 0.6, as: 0.7, ar: 2 }, { wave: 4, oct: 1, lvl: 0.4, aa: 1, ar: 2 }]),
  T('Pad', 'Choir Pad', { chorus: 0.7, lfoP: 0.08 }, [{ wave: 2, pw: 0.3, ft: 3, fc: 900, fq: 0.5, aa: 0.7, ar: 1.5 }, { wave: 2, pw: 0.4, ft: 3, fc: 1600, fq: 0.5, fine: 6, aa: 0.7, ar: 1.5, lvl: 0.6 }]),
  T('Pad', 'Sweep Pad', { chorus: 0.5 }, [{ wave: 5, ssd: 0.4, fc: 400, fq: 0.35, fe: 40, fa: 3, fd: 3, fs: 0.3, aa: 0.5, as: 0.9, ar: 2 }]),
  T('Keys', 'E. Piano', { chorus: 0.3 }, [{ wave: 6, fmr: 1, fmi: 1.8, fmd: 1.2, ad: 2.5, as: 0, ar: 0.5, vs: 0.8 }, { wave: 6, fmr: 14, fmi: 0.6, fmd: 0.15, lvl: 0.25, ad: 0.4, as: 0, ar: 0.2 }]),
  T('Keys', 'Bell Piano', {}, [{ wave: 6, fmr: 2, fmi: 2, fmd: 1.5, ad: 2, as: 0, ar: 0.6 }, { wave: 4, oct: 1, lvl: 0.3, ad: 1.5, as: 0 }]),
  T('Keys', 'Clav', {}, [{ wave: 2, pw: 0.12, ft: 2, fc: 300, fq: 0.2, ad: 0.5, as: 0, ar: 0.08 }, { wave: 0, lvl: 0.3, fc: 3000, ad: 0.3, as: 0 }]),
  T('Keys', 'Drawbar Organ', { chorus: 0.4, lfoP: 0.06, lfoR: 6 }, [{ wave: 4, ar: 0.06 }, { wave: 4, oct: 1, lvl: 0.6, ar: 0.06 }, { wave: 4, semi: 19, lvl: 0.45, ar: 0.06 }, { wave: 4, oct: 2, lvl: 0.35, ar: 0.06 }]),
  T('Strings', 'String Ensemble', { chorus: 0.6 }, [{ wave: 5, ssd: 0.3, fc: 3500, aa: 0.35, as: 0.9, ar: 0.8 }, { wave: 0, oct: -1, lvl: 0.4, fc: 2000, aa: 0.4, ar: 0.8 }]),
  T('Strings', 'Pizzicato', {}, [{ wave: 0, fc: 2500, fe: 12, fd: 0.1, ad: 0.25, as: 0, ar: 0.2 }, { wave: 3, oct: 1, lvl: 0.3, ad: 0.2, as: 0 }]),
  T('Brass', 'Synth Brass', {}, [{ wave: 0, fc: 900, fq: 0.15, fe: 30, fa: 0.08, fd: 0.4, fs: 0.35, aa: 0.04, as: 0.9, ar: 0.2 }, { wave: 0, fine: 7, fc: 900, fe: 30, fa: 0.08, fd: 0.4, fs: 0.35, aa: 0.04, ar: 0.2 }]),
  T('Pluck', 'Pluck', {}, [{ wave: 0, fc: 1200, fq: 0.2, fe: 30, fd: 0.15, fs: 0, ad: 0.35, as: 0, ar: 0.2 }, { wave: 1, oct: 1, lvl: 0.3, fc: 2000, fe: 20, fd: 0.1, fs: 0, ad: 0.25, as: 0 }]),
  T('Pluck', 'Kalimba', {}, [{ wave: 6, fmr: 4, fmi: 1.5, fmd: 0.15, ad: 0.8, as: 0, ar: 0.3 }, { wave: 4, lvl: 0.6, ad: 1, as: 0 }]),
  T('Mallet', 'Glockenspiel', {}, [{ wave: 6, fmr: 3.5, fmi: 2.2, fmd: 0.4, ad: 1.6, as: 0, ar: 0.8 }, { wave: 4, oct: 2, lvl: 0.3, ad: 0.6, as: 0 }]),
  T('Mallet', 'Marimba', {}, [{ wave: 6, fmr: 4, fmi: 1, fmd: 0.08, ad: 0.5, as: 0, ar: 0.2 }, { wave: 4, lvl: 0.6, ad: 0.6, as: 0 }]),
  T('Mallet', 'Tubular Bell', {}, [{ wave: 6, fmr: 1.41, fmi: 3, fmd: 2, ad: 4, as: 0, ar: 2 }, { wave: 6, fmr: 2.76, fmi: 1, fmd: 1, lvl: 0.4, ad: 3, as: 0 }]),
  T('FX', 'Noise Riser', {}, [{ wave: 7, ft: 3, fc: 400, fq: 0.5, fe: 48, fa: 4, fd: 1, fs: 1, aa: 3, ar: 0.5 }]),
  T('FX', 'Sci-Fi Drone', { lfoC: 12, lfoR: 0.2, chorus: 0.5 }, [{ wave: 6, fmr: 0.5, fmi: 5, fmd: 6, aa: 1, ar: 3 }, { wave: 5, oct: -1, ssd: 0.8, lvl: 0.4, fc: 800, aa: 1 }])
];
export function zenParams(tone) {
  const o = { ...ZC, ...tone.c, tone: tone.name };
  for (let i = 0; i < 4; i++) {
    const src = tone.p[i]; const pp = { ...ZP, ...(src || {}) }; if (src && src.on === undefined) pp.on = 1;
    for (const k in pp) o[`P${i}_${k}`] = pp[k];
  }
  return o;
}
export const ZEN_DEF = zenParams(ZEN_TONES[0]);

export function defaultParams(type, preset) {
  if (type === 'wavecraft') { const pr = WC_PRESETS.find(p => p.name === preset) || WC_PRESETS[0]; return { ...WC_DEF, ...pr.p, preset: pr.name }; }
  if (type === 'zenith') { const t = ZEN_TONES.find(z => z.name === preset) || ZEN_TONES[0]; return zenParams(t); }
  if (type === 'sampler') return { ...SAMPLER_DEF };
  return {};
}

let VID = 0;
class Sampler {
  constructor(ctx, ch, env) { this.ctx = ctx; this.env = env; this.output = ctx.createGain(); this.voices = new Map(); this.set(ch); }
  set(ch) { this.p = { ...SAMPLER_DEF, ...ch.params }; this.sid = ch.sampleId; }
  buf() {
    const s = this.env.samples.get(this.sid); if (!s || !s.buffer) return null;
    if (this.p.reverse) return s.rev || (s.rev = reverseBuffer(s.buffer));
    return s.buffer;
  }
  noteOn(time, key, vel, dur, id) {
    const b = this.buf(); if (!b) return null;
    const c = this.ctx, p = this.p; time = Math.max(time, c.currentTime); id = id ?? ('s' + (++VID));
    const src = c.createBufferSource(); src.buffer = b;
    src.playbackRate.value = Math.pow(2, ((p.keytrack ? key - p.root : 0) + p.semi + p.fine / 100) / 12);
    let node = src;
    if (p.cutoff < 19900) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p.cutoff; f.Q.value = p.res; src.connect(f); node = f; }
    const gn = c.createGain(); node.connect(gn); gn.connect(this.output);
    const pk = Math.max(0.0001, vel * p.gain), a = Math.max(0.001, p.attack);
    gn.gain.setValueAtTime(0, time); gn.gain.linearRampToValueAtTime(pk, time + a);
    if (p.sustain < 1 && p.decay > 0) gn.gain.setTargetAtTime(pk * p.sustain, time + a, p.decay / 4);
    src.start(time, Math.min(b.duration - 0.001, p.start * b.duration));
    const v = { src, g: gn, ended: false }; v.kill = t => this.release(v, t, 0.01);
    this.voices.set(id, v);
    if (p.choke > 0) { this.env.choke(p.choke, time, v); v.unreg = this.env.regChoke(p.choke, v); }
    src.onended = () => { v.ended = true; this.voices.delete(id); v.unreg?.(); try { gn.disconnect(); } catch { /* */ } };
    if (dur != null && !p.oneshot) this.release(v, time + Math.max(0.005, dur), p.release);
    return id;
  }
  release(v, t, r) {
    if (v.ended || v.stopAt != null && v.stopAt <= t) return;
    r = Math.max(0.003, r ?? this.p.release); t = Math.max(t, this.ctx.currentTime);
    try { v.g.gain.cancelAndHoldAtTime(t); } catch { v.g.gain.cancelScheduledValues(t); }
    v.g.gain.setTargetAtTime(0, t, r / 4);
    v.stopAt = t + r * 1.5 + 0.02;
    try { v.src.stop(v.stopAt); } catch { /* */ }
  }
  noteOff(id, t) { const v = this.voices.get(id); if (v) this.release(v, t ?? this.ctx.currentTime); }
  panic() { for (const v of this.voices.values()) this.release(v, this.ctx.currentTime, 0.01); }
  dispose() { this.panic(); setTimeout(() => { try { this.output.disconnect(); } catch { /* */ } }, 100); }
}

class AudioClip extends Sampler {
  set(ch) { this.p = { ...SAMPLER_DEF, keytrack: 0, oneshot: 1, ...ch.params }; this.sid = ch.sampleId; }
  playClip(t, off, dur) {
    const b = this.buf(); if (!b) return; const c = this.ctx;
    const late = c.currentTime - t; if (late > 0) { off += late; dur -= late; t = c.currentTime; }
    if (off >= b.duration || dur <= 0.005) return;
    const src = c.createBufferSource(); src.buffer = b; const gn = c.createGain();
    const len = Math.min(dur, b.duration - off), gv = this.p.gain;
    gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(gv, t + 0.003);
    gn.gain.setValueAtTime(gv, t + Math.max(0.004, len - 0.006)); gn.gain.linearRampToValueAtTime(0, t + len);
    src.connect(gn).connect(this.output); src.start(t, off, len + 0.01);
    const id = 'c' + (++VID), v = { src, g: gn, ended: false }; this.voices.set(id, v);
    src.onended = () => { v.ended = true; this.voices.delete(id); try { gn.disconnect(); } catch { /* */ } };
  }
}

class WSynth {
  constructor(ctx, ch, env, kind, defs) {
    this.ctx = ctx; this.env = env; this.defs = defs; this.kind = kind;
    const full = this.full(ch);
    this.node = new AudioWorkletNode(ctx, kind, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { params: full, events: env.pre?.get(ch.id) || [] } });
    this.output = ctx.createGain();
    if (kind === 'zenith') {
      this.cho = new FX_DEFS.chorus.cls(ctx, env, { rate: 0.7, depth: 3.5, delay: 14, fb: 0.1, wet: full.chorus || 0, dry: 1 });
      this.node.connect(this.cho.input); this.cho.output.connect(this.output);
    } else this.node.connect(this.output);
    this.sig = JSON.stringify(full);
  }
  full(ch) { return { ...this.defs, ...ch.params, bpm: this.env.bpm }; }
  set(ch) {
    const f = this.full(ch), s = JSON.stringify(f);
    if (s !== this.sig) { this.sig = s; this.node.port.postMessage({ type: 'params', params: f }); this.cho?.setAll({ wet: f.chorus || 0 }); }
  }
  noteOn(t, key, vel, dur, id) { id = id ?? ('n' + (++VID)); this.node.port.postMessage({ type: 'on', time: t, note: key, vel, dur: dur ?? -1, id }); return id; }
  noteOff(id, t) { this.node.port.postMessage({ type: 'off', id, time: t ?? this.ctx.currentTime }); }
  panic() { this.node.port.postMessage({ type: 'panic' }); }
  dispose() { this.node.port.postMessage({ type: 'kill' }); try { this.node.disconnect(); } catch { /* */ } this.cho?.dispose(); try { this.output.disconnect(); } catch { /* */ } }
}

export function createInstrument(ctx, ch, env) {
  switch (ch.type) {
    case 'wavecraft': return new WSynth(ctx, ch, env, 'wavecraft', WC_DEF);
    case 'zenith': return new WSynth(ctx, ch, env, 'zenith', ZEN_DEF);
    case 'audioclip': return new AudioClip(ctx, ch, env);
    default: return new Sampler(ctx, ch, env);
  }
}
export const INST_NAMES = { sampler: 'Sampler', audioclip: 'Audio clip', wavecraft: 'Wavecraft', zenith: 'Zenith' };
