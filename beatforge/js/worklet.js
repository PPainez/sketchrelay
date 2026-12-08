/* worklet.js — BeatForge AudioWorklet processors:
   - wavecraft : wavetable synth (2 morphing wavetable oscs w/ unison, sub, noise, SVF filter, 2 envs, LFO)
   - zenith    : 4-partial virtual-analog / FM synth used by the Zenith tone library
   - bf-crusher: bit / sample-rate reducer
   wt.js is prepended to this file when it is loaded (buildTable, WT_* constants). */
const SR = sampleRate, TAU = Math.PI * 2;
// Free, 1/32, 1/16, 1/16D, 1/8T, 1/8, 1/8D, 1/4T, 1/4, 1/4D, 1/2, 1 bar, 2 bars, 4 bars (in beats)
const SYNC_BEATS = [0, 0.125, 0.25, 0.375, 1 / 3, 0.5, 0.75, 2 / 3, 1, 1.5, 2, 4, 8, 16];
const mtof = n => 440 * Math.pow(2, (n - 69) / 12);

class EvQ {
  constructor() { this.a = []; this.h = 0; }
  push(e) { const a = this.a; let i = a.length; while (i > this.h && a[i - 1].time > e.time) i--; a.splice(i, 0, e); }
  peek() { return this.h < this.a.length ? this.a[this.h] : null; }
  shift() { const e = this.a[this.h++]; if (this.h > 512 && this.h * 2 > this.a.length) { this.a = this.a.slice(this.h); this.h = 0; } return e; }
  clear() { this.a = []; this.h = 0; }
}

function envC(a, d, r) { return { ai: 1 / (Math.max(0.0005, a) * SR), dc: Math.exp(-4.6 / (Math.max(0.001, d) * SR)), rc: Math.exp(-4.6 / (Math.max(0.001, r) * SR)) }; }
const FAST = envC(0.001, 0.001, 0.006);
// env.st: 0 attack, 1 decay, 2 sustain, 3 release, 4 finished
function envTick(e, c, s) {
  switch (e.st) {
    case 0: e.v += c.ai; if (e.v >= 1) { e.v = 1; e.st = 1; } break;
    case 1: e.v = s + (e.v - s) * c.dc; if (Math.abs(e.v - s) < 1e-5) { e.v = s; e.st = 2; } break;
    case 2: e.v = s; break;
    case 3: e.v *= c.rc; if (e.v < 1e-5) { e.v = 0; e.st = 4; } break;
  }
  return e.v;
}
function svfSet(o, fc, res) {
  const g = Math.tan(Math.PI * Math.min(Math.max(fc, 16), SR * 0.45) / SR);
  const k = 2 - 1.96 * Math.min(1, Math.max(0, res));
  o.a1 = 1 / (1 + g * (g + k)); o.a2 = g * o.a1; o.a3 = g * o.a2; o.k = k;
}
// mode 0 = low-pass, 2 = high-pass, 3 = band-pass (TPT state-variable filter)
function svf(o, s, i, x, mode) {
  const ic1 = s[i], ic2 = s[i + 1], v3 = x - ic2;
  const v1 = o.a1 * ic1 + o.a2 * v3, v2 = ic2 + o.a2 * ic1 + o.a3 * v3;
  s[i] = 2 * v1 - ic1; s[i + 1] = 2 * v2 - ic2;
  return mode === 2 ? x - o.k * v1 - v2 : mode === 3 ? v1 : v2;
}
function lfoWave(ph, shape, sh) {
  switch (shape) { case 1: return 1 - 4 * Math.abs(ph - 0.5); case 2: return 1 - 2 * ph; case 3: return ph < 0.5 ? 1 : -1; case 4: return sh; default: return Math.sin(TAU * ph); }
}

class BaseSynth extends AudioWorkletProcessor {
  constructor(o) {
    super();
    const po = (o && o.processorOptions) || {};
    this.p = {}; this.q = new EvQ(); this.vs = []; this.alive = true; this.lph = 0; this.lsh = 0; this.lastF = 0;
    this.setP(po.params || {});
    for (const e of po.events || []) this.enq(e);
    this.port.onmessage = ev => {
      const d = ev.data;
      if (d.type === 'params') this.setP(d.params);
      else if (d.type === 'on' || d.type === 'off' || d.type === 'slide') this.enq(d);
      else if (d.type === 'panic') { this.vs.length = 0; this.q.clear(); }
      else if (d.type === 'kill') this.alive = false;
    };
  }
  enq(d) {
    if (d.type === 'on') { this.q.push({ type: 'on', time: d.time, id: d.id, note: d.note, vel: d.vel, porta: d.porta || 0, pan: d.pan || 0, fine: d.fine || 0 }); if (d.dur > 0) this.q.push({ type: 'off', time: d.time + d.dur, id: d.id }); }
    else if (d.type === 'slide') this.q.push({ type: 'slide', time: d.time, note: d.note, dur: d.dur });
    else this.q.push({ type: 'off', time: d.time, id: d.id });
  }
  noteOff(e) { for (const v of this.vs) if (v.id === e.id && !v.rel) { v.rel = true; this.release(v); } }
  // Slide note: every held voice glides to the slide note's pitch over its length.
  slide(e) { const f = mtof(e.note); for (const v of this.vs) if (!v.rel) { v.tf = f; v.note = e.note; v.gl = Math.max(0.005, e.dur) / 3; } this.lastF = f; }
  // Portamento: start this voice at the previous note's pitch.
  porta(v, e) { if (e.porta > 0 && this.lastF) { v.f = this.lastF; v.gl = e.porta / 3; } }
  lfoAdvance(len, rate) { this.lph += rate * len / SR; if (this.lph >= 1) { this.lph -= Math.floor(this.lph); this.lsh = Math.random() * 2 - 1; } }
  process(ins, outs) {
    const out = outs[0]; if (!out || !out.length) return this.alive;
    const L = out[0], R = out[1] || out[0], n = L.length, t0 = currentTime; let i = 0;
    while (i < n) {
      let end = n; const e = this.q.peek();
      if (e) {
        const f = Math.floor((e.time - t0) * SR);
        if (f <= i) { this.q.shift(); if (e.type === 'on') this.noteOn(e); else if (e.type === 'slide') this.slide(e); else this.noteOff(e); continue; }
        if (f < n) end = f;
      }
      if (this.vs.length) this.renderBlock(L, R, i, end);
      i = end;
    }
    return this.alive;
  }
}

/* ======================= WAVECRAFT ======================= */
function uniSet(U, det, wid, pan) {
  U = Math.max(1, Math.min(8, U | 0 || 1));
  const d = new Float64Array(U), gl = new Float64Array(U), gr = new Float64Array(U), norm = U > 1 ? 1.2 / Math.sqrt(U) : 1;
  for (let u = 0; u < U; u++) {
    const x = U === 1 ? 0 : u / (U - 1) * 2 - 1;
    d[u] = Math.pow(2, x * det * 0.6 / 12);
    const pn = Math.max(-1, Math.min(1, pan + x * wid)), a = (pn + 1) * Math.PI / 4;
    gl[u] = Math.cos(a) * Math.SQRT2 * norm; gr[u] = Math.sin(a) * Math.SQRT2 * norm;
  }
  return { n: U, d, gl, gr };
}
function oscPrep(o, f, oct, semi, fine, pos, tab, u, lvl) {
  const fr = f * Math.pow(2, oct + semi / 12 + fine / 1200);
  pos = pos < 0 ? 0 : pos > 1 ? 1 : pos;
  const fp = pos * (WT_F - 1), f0 = Math.floor(fp), f1 = f0 < WT_F - 1 ? f0 + 1 : f0;
  const allowed = SR * 0.5 / (fr * u.d[u.n - 1]);
  let l = 0; while (l < WT_H.length - 1 && WT_H[l] > allowed) l++;
  o.a = tab.frames[f0][l]; o.b = tab.frames[f1][l]; o.x = fp - f0; o.inc = fr / SR; o.lvl = lvl;
}

class Wavecraft extends BaseSynth {
  setP(np) {
    Object.assign(this.p, np); const p = this.p, NT = WT_NAMES.length;
    this.tA = buildTable(((p.A_tab | 0) % NT + NT) % NT); this.tB = buildTable(((p.B_tab | 0) % NT + NT) % NT);
    this.c1 = envC(p.E1_a ?? 0.003, p.E1_d ?? 0.3, p.E1_r ?? 0.12); this.c2 = envC(p.E2_a ?? 0.003, p.E2_d ?? 0.35, p.E2_r ?? 0.25);
    this.uA = uniSet(p.A_uni, p.A_det || 0, p.A_wid ?? 0.8, p.A_pan || 0); this.uB = uniSet(p.B_uni, p.B_det || 0, p.B_wid ?? 0.8, p.B_pan || 0);
  }
  noteOn(e) {
    const p = this.p, f = mtof(e.note) * (e.fine ? Math.pow(2, e.fine / 1200) : 1);
    if (p.V_mono) {
      const v = this.vs.find(v => !v.rel);
      if (v) { v.id = e.id; v.note = e.note; v.vel = e.vel; v.tf = f; v.pl = Math.min(1, 1 - (e.pan || 0)); v.pr = Math.min(1, 1 + (e.pan || 0)); if (e.porta > 0) v.gl = e.porta / 3; else if (!(p.V_glide > 0)) v.f = f; v.e1.st = 0; v.e2.st = 0; this.lastF = f; return; }
    }
    const poly = p.V_mono ? 1 : Math.max(1, (p.V_poly | 0) || 8);
    let act = 0; for (const v of this.vs) if (!v.rel) act++;
    if (act >= poly) for (const v of this.vs) if (!v.rel) { v.rel = true; v.fast = true; v.e1.st = 3; v.e2.st = 3; break; }
    if (this.vs.length > 40) this.vs.shift();
    const v = {
      id: e.id, note: e.note, vel: e.vel, f: (p.V_glide > 0 && this.lastF) ? this.lastF : f, tf: f, pl: Math.min(1, 1 - (e.pan || 0)), pr: Math.min(1, 1 + (e.pan || 0)),
      e1: { st: 0, v: 0 }, e2: { st: 0, v: 0 }, rel: false, fast: false,
      pa: new Float64Array(8), pb: new Float64Array(8), ps: 0, fs: new Float64Array(8),
      oa: { a: null, b: null, x: 0, inc: 0, lvl: 0 }, ob: { a: null, b: null, x: 0, inc: 0, lvl: 0 }, fc: { a1: 0, a2: 0, a3: 0, k: 2 }
    };
    for (let u = 1; u < 8; u++) { v.pa[u] = Math.random(); v.pb[u] = Math.random(); }
    this.porta(v, e); this.lastF = f; this.vs.push(v);
  }
  release(v) { v.e1.st = 3; v.e2.st = 3; }
  renderBlock(L, R, i0, i1) {
    const p = this.p;
    for (let b = i0; b < i1; b += 32) {
      const be = Math.min(i1, b + 32), len = be - b;
      let rate = p.L_rate || 1; const sy = p.L_sync | 0;
      if (sy > 0 && SYNC_BEATS[sy]) rate = ((p.bpm || 120) / 60) / SYNC_BEATS[sy];
      this.lfoAdvance(len, rate);
      const raw = lfoWave(this.lph, p.L_shape | 0, this.lsh), lfo = raw * (p.L_amt || 0), dest = p.L_dest | 0;
      for (let k = this.vs.length - 1; k >= 0; k--) {
        const v = this.vs[k]; if (v.e1.st === 4) { this.vs.splice(k, 1); continue; }
        this.voice(v, L, R, b, be, lfo, raw, dest);
      }
    }
  }
  voice(v, L, R, b, be, lfo, raw, dest) {
    const p = this.p, N = WT_N;
    const gt = v.gl || p.V_glide; if (gt > 0) { const c = Math.exp(-(be - b) / (gt * SR)); v.f = v.tf + (v.f - v.tf) * c; } else v.f = v.tf;
    const e2v = v.e2.v;
    const bf = v.f * Math.pow(2, ((dest === 3 ? lfo * 2 : 0) + (p.E2_pitch || 0) * e2v) / 12);
    const wtm = (dest === 1 ? lfo : 0) + (p.E2_wt || 0) * e2v;
    const A = p.A_on ? v.oa : null, B = p.B_on ? v.ob : null;
    if (A) oscPrep(A, bf, p.A_oct | 0, p.A_semi | 0, p.A_fine || 0, (p.A_pos || 0) + wtm, this.tA, this.uA, p.A_lvl ?? 0.8);
    if (B) oscPrep(B, bf, p.B_oct | 0, p.B_semi | 0, p.B_fine || 0, (p.B_pos || 0) + wtm, this.tB, this.uB, p.B_lvl ?? 0.6);
    const fon = !!p.F_on, fm = p.F_type | 0;
    if (fon) svfSet(v.fc, (p.F_cut || 8000) * Math.pow(2, ((p.F_env || 0) * e2v * 60 + (dest === 2 ? lfo * 48 : 0) + (p.F_kt || 0) * (v.note - 60)) / 12), p.F_res || 0);
    const trem = dest === 4 ? 1 - Math.abs(p.L_amt || 0) * (0.5 + 0.5 * raw) : 1;
    const g = (0.2 + 0.8 * v.vel) * (p.M_lvl ?? 0.8) * 0.3 * trem;
    const subOn = !!p.S_on, subInc = bf * Math.pow(2, p.S_oct ?? -1) / SR, subL = p.S_lvl ?? 0.5, subSq = (p.S_shape | 0) === 1;
    const nz = p.N_lvl || 0, drv = p.F_drive || 0, dg = 1 + drv * 10, dn = drv > 0 ? 1 / Math.tanh(dg) : 1;
    const c1 = v.fast ? FAST : this.c1, c2 = this.c2, s1 = p.E1_s ?? 1, s2 = p.E2_s ?? 0, fc = v.fc, fs = v.fs;
    const uA = this.uA, uB = this.uB;
    for (let i = b; i < be; i++) {
      let l = 0, r = 0;
      if (A) {
        const ta = A.a, tb = A.b, x = A.x, ph = v.pa, inc = A.inc, lv = A.lvl;
        for (let k = 0; k < uA.n; k++) {
          let q = ph[k] + inc * uA.d[k]; if (q >= 1) q -= 1; ph[k] = q;
          const pos = q * N, ii = pos | 0, fr = pos - ii;
          const sa = ta[ii] + (ta[ii + 1] - ta[ii]) * fr, sb = tb[ii] + (tb[ii + 1] - tb[ii]) * fr;
          const s = (sa + (sb - sa) * x) * lv; l += s * uA.gl[k]; r += s * uA.gr[k];
        }
      }
      if (B) {
        const ta = B.a, tb = B.b, x = B.x, ph = v.pb, inc = B.inc, lv = B.lvl;
        for (let k = 0; k < uB.n; k++) {
          let q = ph[k] + inc * uB.d[k]; if (q >= 1) q -= 1; ph[k] = q;
          const pos = q * N, ii = pos | 0, fr = pos - ii;
          const sa = ta[ii] + (ta[ii + 1] - ta[ii]) * fr, sb = tb[ii] + (tb[ii + 1] - tb[ii]) * fr;
          const s = (sa + (sb - sa) * x) * lv; l += s * uB.gl[k]; r += s * uB.gr[k];
        }
      }
      if (subOn) { let q = v.ps + subInc; if (q >= 1) q -= 1; v.ps = q; const s = (subSq ? (q < 0.5 ? 0.8 : -0.8) : Math.sin(TAU * q)) * subL; l += s; r += s; }
      if (nz > 0) { const s = (Math.random() * 2 - 1) * nz * 0.5; l += s; r += s; }
      if (fon) {
        if (drv > 0) { l = Math.tanh(l * dg) * dn; r = Math.tanh(r * dg) * dn; }
        if (fm === 1) { l = svf(fc, fs, 4, svf(fc, fs, 0, l, 0), 0); r = svf(fc, fs, 6, svf(fc, fs, 2, r, 0), 0); }
        else { l = svf(fc, fs, 0, l, fm); r = svf(fc, fs, 2, r, fm); }
      }
      const a = envTick(v.e1, c1, s1); envTick(v.e2, c2, s2);
      L[i] += l * a * g * v.pl; R[i] += r * a * g * v.pr;
    }
  }
}

/* ======================= ZENITH ======================= */
const ZK = ['pe', 'pd', 'on', 'wave', 'oct', 'semi', 'fine', 'lvl', 'pan', 'pw', 'ssd', 'fmr', 'fmi', 'fmd', 'ft', 'fc', 'fq', 'fk', 'fe', 'fa', 'fd', 'fs', 'fr', 'aa', 'ad', 'as', 'ar', 'vs'];
const SS = [-1, -0.66, -0.33, 0, 0.33, 0.66, 1];
function blep(t, dt) { if (t < dt) { t /= dt; return t + t - t * t - 1; } if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; } return 0; }

class Zenith extends BaseSynth {
  setP(np) {
    Object.assign(this.p, np); const p = this.p; this.parts = [];
    for (let i = 0; i < 4; i++) {
      const o = {}; for (const k of ZK) o[k] = p['P' + i + '_' + k];
      o.on = !!o.on;
      o.fc1 = envC(o.fa ?? 0.003, o.fd ?? 0.3, o.fr ?? 0.3); o.ac = envC(o.aa ?? 0.003, o.ad ?? 0.3, o.ar ?? 0.25);
      const pn = Math.max(-1, Math.min(1, o.pan || 0)), a = (pn + 1) * Math.PI / 4;
      o.gl = Math.cos(a) * Math.SQRT2; o.gr = Math.sin(a) * Math.SQRT2;
      o.ratio = Math.pow(2, (o.oct | 0) + (o.semi | 0) / 12 + (o.fine || 0) / 1200);
      o.idc = Math.exp(-1 / (Math.max(0.01, o.fmd || 0.5) * SR));
      o.ssr = Float64Array.from(SS, x => Math.pow(2, x * (o.ssd ?? 0.4) * 0.5 / 12));
      o.pdc = Math.exp(-32 / (Math.max(0.002, o.pd || 0.05) * SR));
      this.parts.push(o);
    }
  }
  noteOn(e) {
    const p = this.p, f = mtof(e.note) * (e.fine ? Math.pow(2, e.fine / 1200) : 1);
    if (p.mono) {
      const v = this.vs.find(v => !v.rel);
      if (v) { v.id = e.id; v.note = e.note; v.vel = e.vel; v.tf = f; v.pl = Math.min(1, 1 - (e.pan || 0)); v.pr = Math.min(1, 1 + (e.pan || 0)); if (e.porta > 0) v.gl = e.porta / 3; else if (!(p.porta > 0)) v.f = f; for (const s of v.ps) { s.ae.st = 0; s.fe.st = 0; s.ie = 1; s.pv = 1; } this.lastF = f; return; }
    }
    const poly = p.mono ? 1 : 12; let act = 0; for (const v of this.vs) if (!v.rel) act++;
    if (act >= poly) for (const v of this.vs) if (!v.rel) { v.rel = true; v.fast = true; this.release(v); break; }
    if (this.vs.length > 40) this.vs.shift();
    const v = { id: e.id, note: e.note, vel: e.vel, f: (p.porta > 0 && this.lastF) ? this.lastF : f, tf: f, rel: false, fast: false, ps: [], pl: Math.min(1, 1 - (e.pan || 0)), pr: Math.min(1, 1 + (e.pan || 0)) };
    for (let i = 0; i < 4; i++) v.ps.push({ ph: 0, ph2: 0, ss: Float64Array.from(SS, () => Math.random()), fs: new Float64Array(4), fe: { st: 0, v: 0 }, ae: { st: 0, v: 0 }, ie: 1, pv: 1, fc: { a1: 0, a2: 0, a3: 0, k: 2 } });
    this.porta(v, e); this.lastF = f; this.vs.push(v);
  }
  release(v) { for (const s of v.ps) { s.ae.st = 3; s.fe.st = 3; } }
  renderBlock(L, R, i0, i1) {
    const p = this.p;
    for (let b = i0; b < i1; b += 32) {
      const be = Math.min(i1, b + 32);
      this.lfoAdvance(be - b, p.lfoR || 5);
      const lw = Math.sin(TAU * this.lph), vib = lw * (p.lfoP || 0), cm = lw * (p.lfoC || 0), trem = 1 - (p.lfoA || 0) * (0.5 + 0.5 * lw);
      for (let k = this.vs.length - 1; k >= 0; k--) {
        const v = this.vs[k]; let alive = false;
        for (let j = 0; j < 4; j++) if (this.parts[j].on && v.ps[j].ae.st !== 4) { alive = true; break; }
        if (!alive) { this.vs.splice(k, 1); continue; }
        this.voice(v, L, R, b, be, vib, cm, trem);
      }
    }
  }
  voice(v, L, R, b, be, vib, cm, trem) {
    const p = this.p;
    const gt = v.gl || p.porta; if (gt > 0) { const c = Math.exp(-(be - b) / (gt * SR)); v.f = v.tf + (v.f - v.tf) * c; } else v.f = v.tf;
    const lv = (p.lvl ?? 0.8) * 0.28 * trem;
    for (let j = 0; j < 4; j++) {
      const P = this.parts[j]; if (!P.on) continue; const s = v.ps[j]; if (s.ae.st === 4) continue;
      const pe = P.pe ? P.pe * s.pv : 0; s.pv *= P.pdc;
      const inc = Math.min(0.45, v.f * P.ratio * Math.pow(2, (vib + pe) / 12) / SR), wave = P.wave | 0;
      svfSet(s.fc, (P.fc || 8000) * Math.pow(2, ((P.fe || 0) * s.fe.v + (P.fk || 0) * (v.note - 60) + cm) / 12), P.fq || 0);
      const ft = P.ft | 0, vs = P.vs ?? 0.6, g = lv * (P.lvl ?? 0.8) * (1 - vs + vs * v.vel);
      const ac = v.fast ? FAST : P.ac, fcE = P.fc1, as = P.as ?? 1, fsus = P.fs ?? 0;
      const pw = Math.min(0.95, Math.max(0.05, P.pw ?? 0.5)), fmr = P.fmr || 1, fmi = P.fmi || 0, idc = P.idc, ssr = P.ssr, fcs = s.fc, fst = s.fs;
      for (let i = b; i < be; i++) {
        let t = s.ph, x;
        switch (wave) {
          case 0: x = 2 * t - 1 - blep(t, inc); break;
          case 1: { let t2 = t + 0.5; if (t2 >= 1) t2 -= 1; x = (t < 0.5 ? 1 : -1) + blep(t, inc) - blep(t2, inc); break; }
          case 2: { let t2 = t - pw; if (t2 < 0) t2 += 1; x = (t < pw ? 1 : -1) + blep(t, inc) - blep(t2, inc); break; }
          case 3: x = 1 - 4 * Math.abs(t - 0.5); break;
          case 4: x = Math.sin(TAU * t); break;
          case 5: { x = 0; const ss = s.ss; for (let u = 0; u < 7; u++) { const i2 = inc * ssr[u]; let q = ss[u] + i2; if (q >= 1) q -= 1; ss[u] = q; x += 2 * q - 1 - blep(q, i2); } x *= 0.3; break; }
          case 6: { let q = s.ph2 + inc * fmr; if (q >= 1) q -= Math.floor(q); s.ph2 = q; s.ie *= idc; x = Math.sin(TAU * t + fmi * s.ie * Math.sin(TAU * q)); break; }
          default: x = Math.random() * 2 - 1;
        }
        t += inc; if (t >= 1) t -= 1; s.ph = t;
        x = ft === 1 ? svf(fcs, fst, 2, svf(fcs, fst, 0, x, 0), 0) : svf(fcs, fst, 0, x, ft);
        envTick(s.fe, fcE, fsus);
        const a = envTick(s.ae, ac, as) * g;
        L[i] += x * a * P.gl * v.pl; R[i] += x * a * P.gr * v.pr;
      }
    }
  }
}

/* ======================= CRUSHER ======================= */
class Crusher extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'bits', defaultValue: 8, minValue: 1, maxValue: 16, automationRate: 'k-rate' }, { name: 'down', defaultValue: 4, minValue: 1, maxValue: 64, automationRate: 'k-rate' }];
  }
  constructor() { super(); this.h = [0, 0]; this.c = 0; }
  process(ins, outs, par) {
    const inp = ins[0], out = outs[0];
    if (!inp || !inp.length) { for (const ch of out) ch.fill(0); return true; }
    const step = 2 / Math.pow(2, par.bits[0]), dn = Math.max(1, Math.round(par.down[0])), n = out[0].length;
    for (let ch = 0; ch < out.length; ch++) {
      const x = inp[ch] || inp[0], y = out[ch]; let hv = this.h[ch] || 0, c = this.c;
      for (let i = 0; i < n; i++, c++) { if (c % dn === 0) hv = Math.round(x[i] / step) * step; y[i] = hv; }
      this.h[ch] = hv;
    }
    this.c += n; return true;
  }
}

registerProcessor('wavecraft', Wavecraft);
registerProcessor('zenith', Zenith);
registerProcessor('bf-crusher', Crusher);

/* ======================= GATE / TRANSIENT / AUTO-WAH ======================= */
const K = (name, def, min, max) => ({ name, defaultValue: def, minValue: min, maxValue: max, automationRate: 'k-rate' });
const coef = t => Math.exp(-1 / (Math.max(0.0001, t) * SR));
const dbl = db => Math.pow(10, db / 20);
class Gate extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [K('thr', -40, -100, 0), K('range', -60, -100, 0), K('att', 0.002, 0.0001, 1), K('hold', 0.03, 0, 2), K('rel', 0.12, 0.001, 3)]; }
  constructor() { super(); this.env = 0; this.g = 0; this.hc = 0; }
  process(ins, outs, P) {
    const inp = ins[0], out = outs[0]; if (!inp || !inp.length) { for (const c of out) c.fill(0); return true; }
    const thr = dbl(P.thr[0]), rng = dbl(P.range[0]), ac = coef(P.att[0]), rc = coef(P.rel[0]), hold = P.hold[0] * SR, ec = coef(0.01), n = out[0].length;
    for (let i = 0; i < n; i++) {
      let lv = 0; for (let c = 0; c < inp.length; c++) lv = Math.max(lv, Math.abs(inp[c][i]));
      this.env = lv > this.env ? lv : this.env * ec;
      let target; if (this.env > thr) { this.hc = hold; target = 1; } else if (this.hc > 0) { this.hc--; target = 1; } else target = rng;
      this.g = target + (this.g - target) * (target > this.g ? ac : rc);
      for (let c = 0; c < out.length; c++) out[c][i] = (inp[c] || inp[0])[i] * this.g;
    }
    return true;
  }
}
class Trans extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [K('attack', 0.4, -1, 1), K('sustain', 0, -1, 1), K('out', 0, -30, 12)]; }
  constructor() { super(); this.f1 = 0; this.s1 = 0; this.f2 = 0; this.s2 = 0; this.c = [coef(0.0005), coef(0.02), coef(0.02), coef(0.02), coef(0.001), coef(0.03), coef(0.001), coef(0.4)]; }
  process(ins, outs, P) {
    const inp = ins[0], out = outs[0]; if (!inp || !inp.length) { for (const c of out) c.fill(0); return true; }
    const A = P.attack[0] * 2, S = P.sustain[0] * 2, og = dbl(P.out[0]), C = this.c, n = out[0].length;
    const fol = (e, x, a, r) => x > e ? x + (e - x) * a : x + (e - x) * r;
    for (let i = 0; i < n; i++) {
      let lv = 0; for (let c = 0; c < inp.length; c++) lv = Math.max(lv, Math.abs(inp[c][i]));
      this.f1 = fol(this.f1, lv, C[0], C[1]); this.s1 = fol(this.s1, lv, C[2], C[3]); this.f2 = fol(this.f2, lv, C[4], C[5]); this.s2 = fol(this.s2, lv, C[6], C[7]);
      const ra = (this.f1 + 1e-5) / (this.s1 + 1e-5), rs = (this.s2 + 1e-5) / (this.f2 + 1e-5);
      const g = Math.min(8, Math.max(0.05, Math.pow(ra, A) * Math.pow(rs, S))) * og;
      for (let c = 0; c < out.length; c++) out[c][i] = (inp[c] || inp[0])[i] * g;
    }
    return true;
  }
}
class Wah extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [K('sens', 0.6, 0, 1), K('base', 350, 20, 5000), K('range', 3, 0, 6), K('q', 5, 0.3, 30), K('att', 0.005, 0.0005, 1), K('rel', 0.15, 0.005, 3), K('mode', 0, 0, 1), K('mix', 1, 0, 1)]; }
  constructor() { super(); this.env = 0; this.s = new Float64Array(4); this.o = { a1: 0, a2: 0, a3: 0, k: 2 }; }
  process(ins, outs, P) {
    const inp = ins[0], out = outs[0]; if (!inp || !inp.length) { for (const c of out) c.fill(0); return true; }
    const ac = coef(P.att[0]), rc = coef(P.rel[0]), sens = P.sens[0] * 6, base = P.base[0], rg = P.range[0], res = Math.min(0.99, 1 - 1 / (P.q[0] + 1)), mode = P.mode[0] > 0.5 ? 0 : 3, mix = P.mix[0], n = out[0].length;
    for (let i0 = 0; i0 < n; i0 += 16) {
      const i1 = Math.min(n, i0 + 16);
      for (let i = i0; i < i1; i++) { let lv = 0; for (let c = 0; c < inp.length; c++) lv = Math.max(lv, Math.abs(inp[c][i])); this.env = lv > this.env ? lv + (this.env - lv) * ac : lv + (this.env - lv) * rc; }
      svfSet(this.o, base * Math.pow(2, Math.min(1, this.env * sens) * rg), res);
      for (let c = 0; c < out.length; c++) { const x = inp[c] || inp[0], y = out[c]; for (let i = i0; i < i1; i++) { const w = svf(this.o, this.s, c * 2, x[i], mode) * (mode === 3 ? 2 : 1); y[i] = x[i] * (1 - mix) + w * mix; } }
    }
    return true;
  }
}
registerProcessor('bf-gate', Gate);
registerProcessor('bf-trans', Trans);
registerProcessor('bf-wah', Wah);

/* ======================= GROOVE WARP (time + volume envelopes) ======================= */
// Time envelope y = how many beats behind "now" we play (0 = normal, flat steps = repeats,
// slope 1 = frozen, 0.5 = half speed, 2 = reverse). Volume envelope y = 0..1 gain. Both loop every `len` beats.
class Warp extends AudioWorkletProcessor {
  constructor() {
    super();
    this.N = Math.floor(SR * 12); this.bL = new Float32Array(this.N); this.bR = new Float32Array(this.N); this.w = 0;
    this.T = [[0, 0], [1, 0]]; this.V = [[0, 1], [1, 1]]; this.tl = 4; this.vl = 4;
    this.sync = null; this.xfN = Math.floor(SR * 0.006); this.att = 0.002; this.rel = 0.008;
    this.d = 0; this.dOld = 0; this.xf = 0; this.g = 1; this.ti = 0; this.vi = 0;
    this.port.onmessage = e => {
      const m = e.data;
      if (m.type === 'env') { if (m.T) this.T = m.T; if (m.V) this.V = m.V; if (m.tl) this.tl = m.tl; if (m.vl) this.vl = m.vl; this.ti = this.vi = 0; }
      else if (m.type === 'sync') this.sync = m.s;
      else if (m.type === 'opts') { this.xfN = Math.max(1, Math.floor(SR * m.xf)); this.att = m.att; this.rel = m.rel; }
    };
  }
  ev(P, x, hint) { // piecewise-linear lookup, P sorted by x; vertical steps = repeated x
    let i = hint < P.length - 1 && P[hint][0] <= x ? hint : 0;
    while (i < P.length - 2 && P[i + 1][0] <= x) i++;
    const a = P[i], b = P[i + 1] || a; const span = b[0] - a[0];
    return [span > 1e-9 ? a[1] + (b[1] - a[1]) * Math.min(1, Math.max(0, (x - a[0]) / span)) : b[1], i];
  }
  rd(buf, pos) { pos = (pos % this.N + this.N) % this.N; const i = pos | 0, f = pos - i, j = i + 1 === this.N ? 0 : i + 1; return buf[i] + (buf[j] - buf[i]) * f; }
  process(ins, outs) {
    const inp = ins[0], out = outs[0], L = out[0], R = out[1] || out[0], n = L.length;
    const iL = inp && inp[0], iR = inp && (inp[1] || inp[0]), s = this.sync, N = this.N;
    const ga = 1 - Math.exp(-1 / (SR * Math.max(0.0002, this.att))), gr = 1 - Math.exp(-1 / (SR * Math.max(0.0002, this.rel)));
    for (let i = 0; i < n; i++) {
      this.bL[this.w] = iL ? iL[i] : 0; this.bR[this.w] = iR ? iR[i] : 0;
      let dT = 0, vT = 1;
      if (s) {
        const spb = 60 / s.bpm; let beat = s.b + (currentTime + i / SR - s.t) / spb;
        if (s.L > 0 && beat >= s.A) beat = s.A + ((beat - s.A) % s.L);
        if (beat >= 0) {
          const pt = (beat % this.tl) / this.tl, pv = (beat % this.vl) / this.vl;
          const t = this.ev(this.T, pt, this.ti); this.ti = t[1]; dT = Math.min(N - 4, Math.max(0, t[0] * spb * SR));
          const v = this.ev(this.V, pv, this.vi); this.vi = v[1]; vT = v[0];
        }
      }
      if (Math.abs(dT - this.d) > 48) { this.dOld = this.xf > 0 ? this.dOld : this.d; this.xf = this.xfN; } // jump → crossfade heads
      this.d = dT;
      const p = this.w - this.d;
      let l = this.rd(this.bL, p), r = this.rd(this.bR, p);
      if (this.xf > 0) { const k = this.xf / this.xfN, q = this.w - this.dOld; l = l * (1 - k) + this.rd(this.bL, q) * k; r = r * (1 - k) + this.rd(this.bR, q) * k; this.xf--; }
      this.g += (vT - this.g) * (vT > this.g ? ga : gr);
      L[i] = l * this.g; R[i] = r * this.g;
      if (++this.w >= N) this.w = 0;
    }
    return true;
  }
}
registerProcessor('bf-warp', Warp);
