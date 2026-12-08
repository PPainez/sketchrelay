// instruments.js — instrument engines (Sampler, Audio Clip, Wavecraft, Zenith) + presets.
import { FX_DEFS } from './fx.js';
import { reverseBuffer } from './fx.js';
import { SlicerInst, SLICER_DEF } from './slicer.js';

export const SAMPLER_DEF = { trim: 0, root: 60, keytrack: 1, oneshot: 1, reverse: 0, start: 0, semi: 0, fine: 0, attack: 0.001, decay: 0, sustain: 1, release: 0.04, cutoff: 20000, res: 0.7, gain: 1, choke: 0 };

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
  { name: 'Fold Lead', p: { A_tab: 8, A_pos: 0.5, A_uni: 3, A_det: 0.2, E2_wt: 0.4, L_dest: 1, L_amt: 0.2, F_cut: 6000 } },
  { name: 'Future Bass Chord', p: { A_pos: 0.66, A_uni: 7, A_det: 0.3, A_wid: 1, B_on: 1, B_tab: 0, B_pos: 0.66, B_oct: 1, B_uni: 5, B_lvl: 0.4, F_type: 1, F_cut: 1200, F_res: 0.15, F_env: 0.6, E2_a: 0.001, E2_d: 0.5, E2_s: 0.2, E1_a: 0.005, E1_d: 0.6, E1_s: 0.7, E1_r: 0.3, L_dest: 4, L_amt: 0.5, L_sync: 8, L_shape: 2 } },
  { name: 'Neuro Bass', p: { A_tab: 4, A_pos: 0.5, A_uni: 2, A_det: 0.25, B_on: 1, B_tab: 5, B_pos: 0.3, B_oct: -1, B_lvl: 0.5, F_cut: 2500, F_res: 0.45, F_drive: 0.6, L_dest: 1, L_amt: 0.7, L_sync: 6, L_shape: 1, S_on: 1, S_lvl: 0.5, V_mono: 1 } },
  { name: 'Yoi Bass', p: { A_tab: 2, A_pos: 0.1, A_uni: 2, A_det: 0.2, L_dest: 1, L_amt: 0.8, L_sync: 5, L_shape: 1, F_drive: 0.5, F_cut: 6000, S_on: 1, S_lvl: 0.5, V_mono: 1 } },
  { name: 'Dirty 808', p: { A_pos: 0.02, A_lvl: 1, F_drive: 0.8, F_cut: 3000, E2_pitch: 7, E2_a: 0.001, E2_d: 0.05, E2_s: 0, E1_a: 0.002, E1_d: 2, E1_s: 0, E1_r: 0.4, S_on: 1, S_lvl: 0.3, V_mono: 1, V_glide: 0.1 } },
  { name: 'Sync Bass', p: { A_tab: 5, A_pos: 0.35, S_on: 1, S_lvl: 0.6, E2_wt: 0.5, E2_d: 0.2, E2_s: 0, F_type: 1, F_cut: 1500, V_mono: 1 } },
  { name: 'Sub Wobble', p: { A_pos: 0, F_type: 1, F_cut: 400, F_res: 0.2, L_dest: 4, L_amt: 0.6, L_sync: 6, V_mono: 1 } },
  { name: 'Acid Line', p: { A_pos: 0.66, F_type: 1, F_cut: 250, F_res: 0.75, F_env: 0.75, F_drive: 0.3, E2_a: 0.001, E2_d: 0.18, E2_s: 0, E1_a: 0.002, E1_d: 0.3, E1_s: 0.6, E1_r: 0.08, V_mono: 1, V_glide: 0.06 } },
  { name: 'Hoover', p: { A_tab: 1, A_pos: 0.5, A_uni: 7, A_det: 0.7, A_wid: 1, B_on: 1, B_tab: 0, B_pos: 0.66, B_oct: -1, B_uni: 5, B_det: 0.6, B_lvl: 0.6, E2_pitch: -5, E2_a: 0.001, E2_d: 0.3, E2_s: 0, F_cut: 4000, V_mono: 1, V_glide: 0.12 } },
  { name: 'Trap Bell', p: { A_pos: 0, B_on: 1, B_tab: 6, B_pos: 0.9, B_oct: 2, B_lvl: 0.4, E1_a: 0.001, E1_d: 1.2, E1_s: 0, E1_r: 0.8, F_cut: 9000 } },
  { name: 'Dark Pluck', p: { A_tab: 3, A_pos: 0.2, A_uni: 2, F_type: 1, F_cut: 300, F_env: 0.7, F_res: 0.3, E2_a: 0.001, E2_d: 0.18, E2_s: 0, E1_a: 0.001, E1_d: 0.5, E1_s: 0, E1_r: 0.3 } },
  { name: 'Arp Pluck', p: { A_pos: 0.9, A_uni: 2, A_det: 0.12, F_cut: 900, F_env: 0.7, E2_a: 0.001, E2_d: 0.12, E2_s: 0, E1_a: 0.001, E1_d: 0.25, E1_s: 0, E1_r: 0.15, V_poly: 6 } },
  { name: 'Detuned Keys', p: { A_pos: 0.5, A_uni: 3, A_det: 0.2, B_on: 1, B_tab: 0, B_pos: 0.9, B_lvl: 0.3, B_fine: 7, F_cut: 1800, F_env: 0.4, E2_d: 0.5, E2_s: 0.2, E1_a: 0.002, E1_d: 1.2, E1_s: 0.3, E1_r: 0.5 } },
  { name: 'Brass Stab', p: { A_pos: 0.66, A_uni: 3, A_det: 0.15, F_type: 1, F_cut: 700, F_env: 0.55, F_res: 0.15, E2_a: 0.04, E2_d: 0.35, E2_s: 0.3, E1_a: 0.02, E1_d: 0.4, E1_s: 0.6, E1_r: 0.15 } },
  { name: 'Retro Lead', p: { A_tab: 1, A_pos: 0.2, L_dest: 3, L_amt: 0.08, L_rate: 5.5, E1_a: 0.01, E1_r: 0.2, F_cut: 5000, F_res: 0.2, V_mono: 1, V_glide: 0.05 } },
  { name: 'Chiptune', p: { A_tab: 1, A_pos: 0, F_on: 0, E1_a: 0.001, E1_d: 0.2, E1_s: 0.6, E1_r: 0.05 } },
  { name: 'Screech Lead', p: { A_tab: 5, A_pos: 0.7, A_uni: 3, A_det: 0.25, F_type: 2, F_cut: 400, F_drive: 0.5, L_dest: 1, L_amt: 0.3, L_sync: 7, V_mono: 1, V_glide: 0.04 } },
  { name: 'Ambient Swell', p: { A_tab: 2, A_pos: 0.6, A_uni: 6, A_det: 0.3, A_wid: 1, B_on: 1, B_tab: 6, B_pos: 0.5, B_oct: 1, B_lvl: 0.3, E1_a: 2.5, E1_d: 2, E1_s: 0.9, E1_r: 3, L_dest: 1, L_amt: 0.3, L_rate: 0.08, F_cut: 2800 } },
  { name: 'Glass Pad', p: { A_tab: 7, A_pos: 0.8, A_uni: 4, A_det: 0.2, B_on: 1, B_tab: 0, B_pos: 0, B_oct: 1, B_lvl: 0.4, E1_a: 0.8, E1_d: 1, E1_s: 0.8, E1_r: 2, F_cut: 6000 } },
  { name: 'Choir Pad', p: { A_tab: 2, A_pos: 0.45, A_uni: 5, A_det: 0.25, A_wid: 1, L_dest: 1, L_amt: 0.12, L_rate: 0.4, F_cut: 3200, E1_a: 0.7, E1_s: 0.9, E1_r: 1.6 } },
  { name: 'Noise Sweep', p: { A_lvl: 0.2, N_lvl: 0.8, F_type: 3, F_cut: 300, F_res: 0.6, L_dest: 2, L_amt: 0.9, L_sync: 12, L_shape: 2, E1_a: 0.5, E1_r: 1 } },
  { name: 'Riser FX', p: { A_tab: 5, A_pos: 0, E2_a: 4, E2_s: 1, E2_wt: 1, E2_pitch: 12, N_lvl: 0.3, F_cut: 1000, F_env: 0.8, E1_a: 1.5, E1_r: 0.6 } },
  { name: 'Wavefold Bass', p: { A_tab: 8, A_pos: 0.2, E2_wt: 0.6, E2_d: 0.25, E2_s: 0.1, S_on: 1, S_lvl: 0.5, F_cut: 4000, V_mono: 1 } },
  { name: 'Formant Lead', p: { A_tab: 2, A_pos: 0.5, A_uni: 3, A_det: 0.2, E2_wt: -0.5, E2_d: 0.6, E2_s: 0.3, F_cut: 7000, V_mono: 1, V_glide: 0.05 } },
  { name: 'Organ Perc', p: { A_tab: 6, A_pos: 0.55, B_on: 1, B_tab: 6, B_pos: 1, B_oct: 1, B_lvl: 0.4, E1_a: 0.003, E1_d: 0.25, E1_s: 0.7, E1_r: 0.08, L_dest: 3, L_amt: 0.06, L_rate: 6.5 } },
  { name: 'Bouncy Pluck', p: { A_pos: 0.66, A_uni: 3, A_det: 0.18, F_cut: 700, F_env: 0.75, F_res: 0.25, E2_a: 0.001, E2_d: 0.14, E2_s: 0, E2_pitch: 12, E1_a: 0.001, E1_d: 0.32, E1_s: 0, E1_r: 0.12 } },
  { name: 'Bouncy Bass', p: { A_pos: 0.66, S_on: 1, S_lvl: 0.6, F_type: 1, F_cut: 380, F_env: 0.7, F_res: 0.35, E2_a: 0.001, E2_d: 0.12, E2_s: 0, E2_pitch: 5, E1_a: 0.002, E1_d: 0.35, E1_s: 0.25, E1_r: 0.06, V_mono: 1, V_glide: 0.04 } },
  { name: 'Bouncy 808', p: { A_pos: 0.03, A_lvl: 1, F_cut: 4000, F_drive: 0.4, E2_a: 0.001, E2_d: 0.045, E2_s: 0, E2_pitch: 12, E1_a: 0.002, E1_d: 0.9, E1_s: 0, E1_r: 0.2, V_mono: 1, V_glide: 0.07 } },
  { name: 'Bouncy Bell', p: { A_pos: 0, B_on: 1, B_tab: 6, B_pos: 0.95, B_oct: 2, B_lvl: 0.35, E2_a: 0.001, E2_d: 0.025, E2_s: 0, E2_pitch: 12, E1_a: 0.001, E1_d: 0.6, E1_s: 0, E1_r: 0.4, F_cut: 10000 } },
  { name: 'Bouncy Keys', p: { A_tab: 7, A_pos: 0.3, B_on: 1, B_tab: 0, B_pos: 0, B_oct: 1, B_lvl: 0.3, F_cut: 1500, F_env: 0.6, E2_a: 0.001, E2_d: 0.18, E2_s: 0, E2_pitch: 7, E1_a: 0.001, E1_d: 0.5, E1_s: 0.1, E1_r: 0.2 } },
  { name: 'Bouncy Lead', p: { A_pos: 0.66, A_uni: 3, A_det: 0.2, F_cut: 5000, L_dest: 4, L_amt: 0.65, L_sync: 5, L_shape: 2, E1_a: 0.003, E1_r: 0.15, V_mono: 1, V_glide: 0.05 } },
  { name: 'Bouncy Chord Stab', p: { A_pos: 0.66, A_uni: 6, A_det: 0.3, A_wid: 1, F_type: 1, F_cut: 900, F_env: 0.7, F_res: 0.15, E2_a: 0.001, E2_d: 0.15, E2_s: 0, E2_pitch: 3, E1_a: 0.001, E1_d: 0.28, E1_s: 0, E1_r: 0.12 } },
  { name: 'Rubber Bounce', p: { A_tab: 8, A_pos: 0.2, E2_wt: 0.7, E2_a: 0.001, E2_d: 0.12, E2_s: 0, E2_pitch: 9, S_on: 1, S_lvl: 0.4, F_cut: 5000, E1_a: 0.001, E1_d: 0.4, E1_s: 0.2, E1_r: 0.08, V_mono: 1, V_glide: 0.05 } },
  { name: 'Boing', p: { A_pos: 0, E2_a: 0.001, E2_d: 0.12, E2_s: 0, E2_pitch: 24, L_dest: 3, L_amt: 0.35, L_rate: 9, E1_a: 0.001, E1_d: 0.45, E1_s: 0, E1_r: 0.2, F_cut: 9000 } },
  { name: 'Bouncy Marimba', p: { A_pos: 0.12, B_on: 1, B_tab: 0, B_pos: 0, B_oct: 2, B_lvl: 0.25, E2_a: 0.001, E2_d: 0.012, E2_s: 0, E2_pitch: 12, E1_a: 0.001, E1_d: 0.26, E1_s: 0, E1_r: 0.15, F_cut: 8000 } },
  { name: 'Bouncy Arp', p: { A_tab: 1, A_pos: 0.35, A_uni: 2, A_det: 0.1, F_cut: 1200, F_env: 0.6, E2_a: 0.001, E2_d: 0.08, E2_s: 0, E2_pitch: 12, E1_a: 0.001, E1_d: 0.18, E1_s: 0, E1_r: 0.08 } },
  { name: 'Jelly Sub', p: { A_pos: 0, S_on: 0, F_on: 0, E2_a: 0.001, E2_d: 0.06, E2_s: 0, E2_pitch: 7, E1_a: 0.003, E1_d: 0.5, E1_s: 0.4, E1_r: 0.08, V_mono: 1, V_glide: 0.06 } }
];

/* ---- Zenith: 4-partial tones ---- */
const ZP = { pe: 0, pd: 0.05, on: 0, wave: 0, oct: 0, semi: 0, fine: 0, lvl: 0.8, pan: 0, pw: 0.5, ssd: 0.4, fmr: 1, fmi: 2, fmd: 0.5, ft: 0, fc: 8000, fq: 0.1, fk: 0, fe: 0, fa: 0.003, fd: 0.4, fs: 0, fr: 0.3, aa: 0.003, ad: 0.3, as: 1, ar: 0.25, vs: 0.6 };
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
  T('FX', 'Sci-Fi Drone', { lfoC: 12, lfoR: 0.2, chorus: 0.5 }, [{ wave: 6, fmr: 0.5, fmi: 5, fmd: 6, aa: 1, ar: 3 }, { wave: 5, oct: -1, ssd: 0.8, lvl: 0.4, fc: 800, aa: 1 }]),
  T('Bell', 'Trap Bell', {}, [{ wave: 6, fmr: 3.5, fmi: 3, fmd: 0.8, ad: 2, as: 0, ar: 1.2 }, { wave: 4, oct: 1, lvl: 0.4, ad: 1, as: 0 }]),
  T('Bell', 'Music Box', {}, [{ wave: 6, fmr: 5, fmi: 1.2, fmd: 0.3, ad: 1.2, as: 0, ar: 0.6 }, { wave: 4, oct: 2, lvl: 0.25, ad: 0.5, as: 0 }]),
  T('Bell', 'Crystal Bell', { chorus: 0.4 }, [{ wave: 6, fmr: 7, fmi: 1.6, fmd: 1.2, ad: 3, as: 0, ar: 2 }, { wave: 6, fmr: 1.41, fmi: 1, fmd: 2, lvl: 0.5, ad: 3, as: 0, ar: 2 }]),
  T('Mallet', 'Steel Drum', {}, [{ wave: 6, fmr: 2.4, fmi: 2.5, fmd: 0.25, ad: 0.8, as: 0, ar: 0.3 }, { wave: 4, lvl: 0.5, ad: 0.7, as: 0 }]),
  T('Mallet', 'Vibraphone', { lfoA: 0.25, lfoR: 5 }, [{ wave: 6, fmr: 4, fmi: 0.8, fmd: 0.5, ad: 2.5, as: 0, ar: 1.2 }, { wave: 4, lvl: 0.6, ad: 2.5, as: 0, ar: 1.2 }]),
  T('Pluck', 'Harp', {}, [{ wave: 3, fc: 4000, fe: 12, fd: 0.2, ad: 1.5, as: 0, ar: 0.8 }, { wave: 6, fmr: 2, fmi: 0.7, fmd: 0.3, lvl: 0.4, ad: 1, as: 0 }]),
  T('Pluck', 'Nylon Pluck', {}, [{ wave: 0, ft: 1, fc: 1800, fe: 24, fd: 0.08, fs: 0, ad: 1.1, as: 0, ar: 0.3 }, { wave: 3, lvl: 0.4, ad: 0.8, as: 0 }]),
  T('Pluck', 'Synth Stab', { chorus: 0.3 }, [{ wave: 5, ssd: 0.4, fc: 1500, fe: 30, fd: 0.15, fs: 0.1, ad: 0.3, as: 0.1, ar: 0.2 }]),
  T('Keys', 'Lo-Fi Keys', { chorus: 0.5, lfoP: 0.05, lfoR: 0.8 }, [{ wave: 6, fmr: 1, fmi: 1.2, fmd: 0.9, ad: 2, as: 0.15, ar: 0.4, fc: 2500 }, { wave: 3, oct: 1, lvl: 0.2, ad: 1.2, as: 0 }]),
  T('Keys', 'Wurly', { lfoA: 0.15, lfoR: 5.5 }, [{ wave: 6, fmr: 1, fmi: 2.6, fmd: 0.6, ad: 1.6, as: 0.1, ar: 0.3 }, { wave: 2, pw: 0.3, lvl: 0.2, fc: 1500, ad: 0.4, as: 0 }]),
  T('Keys', 'Rock Organ', { chorus: 0.5, lfoP: 0.04, lfoR: 7 }, [{ wave: 4, ar: 0.05 }, { wave: 4, oct: 1, lvl: 0.8, ar: 0.05 }, { wave: 4, semi: 19, lvl: 0.6, ar: 0.05 }, { wave: 1, oct: 1, lvl: 0.15, fc: 3000, ar: 0.05 }]),
  T('Keys', 'Dream Piano', { chorus: 0.45 }, [{ wave: 6, fmr: 1, fmi: 1.4, fmd: 1.5, ad: 3, as: 0, ar: 1 }, { wave: 6, fmr: 3, fmi: 0.5, fmd: 0.6, lvl: 0.3, ad: 2, as: 0, ar: 1 }, { wave: 4, oct: 1, lvl: 0.2, aa: 0.3, ad: 2, as: 0.3, ar: 1.5 }]),
  T('Bass', 'Funk Bass', { mono: 1 }, [{ wave: 2, pw: 0.35, ft: 1, fc: 500, fq: 0.45, fe: 36, fd: 0.12, fs: 0.1, ad: 0.4, as: 0.6, ar: 0.08 }]),
  T('Bass', 'Reese', { mono: 1, chorus: 0.2 }, [{ wave: 0, ft: 1, fc: 900, fq: 0.2 }, { wave: 0, fine: 14, ft: 1, fc: 900, fq: 0.2 }, { wave: 4, oct: -1, lvl: 0.6 }]),
  T('Bass', '808 Sub', { mono: 1, porta: 0.06 }, [{ wave: 4, ad: 2, as: 0, ar: 0.3 }, { wave: 3, lvl: 0.15, ad: 1, as: 0 }]),
  T('Bass', 'Rubber Bass', { mono: 1, porta: 0.03 }, [{ wave: 1, ft: 1, fc: 300, fq: 0.5, fe: 24, fd: 0.25, fs: 0.2, ar: 0.1 }, { wave: 4, oct: -1, lvl: 0.5 }]),
  T('Bass', 'Picked Bass', {}, [{ wave: 0, ft: 1, fc: 700, fe: 20, fd: 0.06, fs: 0.3, ad: 1.2, as: 0.2, ar: 0.12 }, { wave: 4, lvl: 0.6, ad: 1.2, as: 0.4 }]),
  T('Lead', 'Fifth Lead', { porta: 0.03 }, [{ wave: 0, fc: 5000, fq: 0.2 }, { wave: 0, semi: 7, lvl: 0.6, fc: 5000 }]),
  T('Lead', 'Whistle', { lfoP: 0.25, lfoR: 6, porta: 0.08, mono: 1 }, [{ wave: 4, aa: 0.05, ar: 0.2 }, { wave: 7, lvl: 0.05, ft: 3, fc: 2000, fk: 1, fq: 0.6 }]),
  T('Lead', 'Mono Saw Lead', { mono: 1, porta: 0.05, lfoP: 0.12 }, [{ wave: 0, ft: 1, fc: 3000, fq: 0.3, fe: 18, fd: 0.3, fs: 0.5 }, { wave: 1, oct: -1, lvl: 0.4, ft: 1, fc: 3000 }]),
  T('Lead', 'Chip Lead', { lfoP: 0.15, lfoR: 7 }, [{ wave: 2, pw: 0.125, fc: 12000, ar: 0.05 }]),
  T('Brass', 'Brass Section', { chorus: 0.4 }, [{ wave: 0, fc: 1100, fe: 28, fa: 0.06, fd: 0.5, fs: 0.45, aa: 0.06, ar: 0.25 }, { wave: 0, fine: -9, fc: 1100, fe: 28, fa: 0.06, fd: 0.5, fs: 0.45, aa: 0.06, ar: 0.25 }, { wave: 2, pw: 0.35, oct: -1, lvl: 0.4, fc: 900 }]),
  T('Brass', 'Horn Swell', {}, [{ wave: 0, fc: 600, fe: 24, fa: 0.6, fd: 0.6, fs: 0.6, aa: 0.4, ar: 0.4 }]),
  T('Strings', 'Legato Strings', { chorus: 0.6, lfoP: 0.05 }, [{ wave: 5, ssd: 0.25, fc: 2600, aa: 0.6, as: 0.9, ar: 1.2 }, { wave: 0, oct: 1, lvl: 0.25, fc: 3000, aa: 0.8, ar: 1.2 }]),
  T('Strings', 'Cinematic Strings', { chorus: 0.7, lfoP: 0.06 }, [{ wave: 5, ssd: 0.35, fc: 1800, aa: 1.2, as: 0.9, ar: 2 }, { wave: 5, oct: -1, ssd: 0.3, lvl: 0.5, fc: 1200, aa: 1.4, ar: 2 }]),
  T('Pad', 'Dark Pad', { chorus: 0.6, lfoC: 4, lfoR: 0.15 }, [{ wave: 0, ft: 1, fc: 600, fq: 0.2, aa: 1.5, as: 0.9, ar: 2.5 }, { wave: 1, oct: -1, lvl: 0.5, ft: 1, fc: 500, aa: 1.5, ar: 2.5 }]),
  T('Pad', 'Air Pad', { chorus: 0.7 }, [{ wave: 7, ft: 3, fc: 3000, fq: 0.5, lvl: 0.25, aa: 1.5, ar: 2.5 }, { wave: 4, oct: 1, lvl: 0.5, aa: 1.2, ar: 2.5 }, { wave: 3, lvl: 0.4, aa: 1, ar: 2.5 }]),
  T('Pad', 'PWM Pad', { chorus: 0.6, lfoR: 0.3, lfoC: 3 }, [{ wave: 2, pw: 0.3, fc: 2200, aa: 0.6, as: 0.85, ar: 1.8 }, { wave: 2, pw: 0.7, fine: 8, fc: 2200, aa: 0.6, ar: 1.8 }]),
  T('Pad', 'Lo-Fi Pad', { chorus: 0.8, lfoP: 0.08, lfoR: 0.6 }, [{ wave: 3, ft: 0, fc: 1400, aa: 0.9, as: 0.8, ar: 2 }, { wave: 6, fmr: 2, fmi: 0.6, fmd: 3, lvl: 0.4, aa: 1, ar: 2 }]),
  T('FX', 'Wind', { lfoC: 24, lfoR: 0.25 }, [{ wave: 7, ft: 3, fc: 900, fq: 0.7, aa: 1, ar: 2 }]),
  T('FX', 'Alarm', { lfoP: 1, lfoR: 4 }, [{ wave: 1, fc: 4000, ar: 0.1 }]),
  T('Bouncy', 'Bouncy Pluck', {}, [{ wave: 0, pe: 12, pd: 0.03, ft: 1, fc: 900, fq: 0.25, fe: 30, fd: 0.12, fs: 0, ad: 0.3, as: 0, ar: 0.12 }, { wave: 1, oct: 1, lvl: 0.25, pe: 12, pd: 0.03, ad: 0.2, as: 0 }]),
  T('Bouncy', 'Bouncy Bass', { mono: 1, porta: 0.04 }, [{ wave: 1, pe: 7, pd: 0.04, ft: 1, fc: 420, fq: 0.4, fe: 30, fd: 0.12, fs: 0.1, ad: 0.35, as: 0.3, ar: 0.06 }, { wave: 4, oct: -1, lvl: 0.55, pe: 7, pd: 0.04 }]),
  T('Bouncy', 'Bouncy 808', { mono: 1, porta: 0.07 }, [{ wave: 4, pe: 12, pd: 0.05, ad: 1, as: 0, ar: 0.2 }, { wave: 3, lvl: 0.2, pe: 12, pd: 0.05, ad: 0.6, as: 0 }]),
  T('Bouncy', 'Bouncy Bell', {}, [{ wave: 6, fmr: 3.5, fmi: 2, fmd: 0.4, pe: 12, pd: 0.02, ad: 0.9, as: 0, ar: 0.5 }, { wave: 4, oct: 1, lvl: 0.35, pe: 12, pd: 0.02, ad: 0.5, as: 0 }]),
  T('Bouncy', 'Bouncy Marimba', {}, [{ wave: 6, fmr: 4, fmi: 1.1, fmd: 0.07, pe: 12, pd: 0.012, ad: 0.35, as: 0, ar: 0.15 }, { wave: 4, lvl: 0.6, pe: 12, pd: 0.012, ad: 0.4, as: 0 }]),
  T('Bouncy', 'Bouncy Keys', { chorus: 0.3 }, [{ wave: 6, fmr: 1, fmi: 1.6, fmd: 0.3, pe: 7, pd: 0.03, ad: 0.6, as: 0.1, ar: 0.2 }, { wave: 2, pw: 0.25, oct: 1, lvl: 0.15, fc: 3000, ad: 0.2, as: 0 }]),
  T('Bouncy', 'Bouncy Stab', { chorus: 0.4 }, [{ wave: 5, ssd: 0.4, pe: 3, pd: 0.03, ft: 1, fc: 1200, fe: 30, fd: 0.12, fs: 0, ad: 0.25, as: 0, ar: 0.1 }]),
  T('Bouncy', 'Bouncy Kalimba', {}, [{ wave: 6, fmr: 4, fmi: 1.5, fmd: 0.1, pe: 5, pd: 0.015, ad: 0.6, as: 0, ar: 0.25 }, { wave: 4, lvl: 0.6, pe: 5, pd: 0.015, ad: 0.7, as: 0 }]),
  T('Bouncy', 'Rubber Bass', { mono: 1, porta: 0.05 }, [{ wave: 0, pe: 9, pd: 0.06, ft: 1, fc: 300, fq: 0.55, fe: 36, fd: 0.18, fs: 0.15, ar: 0.08 }, { wave: 4, oct: -1, lvl: 0.5, pe: 9, pd: 0.06 }]),
  T('Bouncy', 'Boing', { lfoP: 0.3, lfoR: 9 }, [{ wave: 4, pe: 24, pd: 0.09, ad: 0.5, as: 0, ar: 0.2 }, { wave: 3, oct: 1, lvl: 0.2, pe: 24, pd: 0.09, ad: 0.3, as: 0 }]),
  T('Bouncy', 'Jelly Lead', { porta: 0.05, mono: 1 }, [{ wave: 2, pw: 0.3, pe: 5, pd: 0.04, fc: 3500, fq: 0.3, fe: 18, fd: 0.15, fs: 0.4, ar: 0.12 }, { wave: 0, fine: 9, lvl: 0.5, pe: 5, pd: 0.04, fc: 3500 }]),
  T('Bouncy', 'Bubble Pluck', {}, [{ wave: 4, pe: -12, pd: 0.05, ad: 0.25, as: 0, ar: 0.1 }, { wave: 6, fmr: 2, fmi: 1.5, fmd: 0.05, lvl: 0.4, pe: -12, pd: 0.05, ad: 0.2, as: 0 }])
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
  if (type === 'slicer') return { ...SLICER_DEF, slices: [] };
  return {};
}

let VID = 0;
// Trim: skip quiet lead-in and cut the quiet tail. 0 = off; turning it up raises the silence threshold (-70 dB → -15 dB).
const TRIMC = new WeakMap();
export function trimInfo(b, trim) {
  if (!b || !(trim > 0)) return [0, b ? b.duration : 0];
  let m = TRIMC.get(b); if (!m) TRIMC.set(b, m = new Map()); const k = Math.round(trim * 100); if (m.has(k)) return m.get(k);
  const th = Math.pow(10, (-70 + Math.min(1, trim) * 55) / 20), n = b.length, chs = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  const loud = i => { for (const d of chs) if (d[i] > th || d[i] < -th) return true; return false; };
  let a = 0; while (a < n && !loud(a)) a++; let e = n - 1; while (e > a && !loud(e)) e--;
  const r = a >= n ? [0, b.duration] : [Math.max(0, a - 16) / b.sampleRate, Math.min(n, e + 64) / b.sampleRate];
  m.set(k, r); return r;
}
class Sampler {
  constructor(ctx, ch, env) { this.ctx = ctx; this.env = env; this.output = ctx.createGain(); this.voices = new Map(); this.set(ch); }
  set(ch) { this.p = { ...SAMPLER_DEF, ...ch.params }; this.sid = ch.sampleId; }
  buf() {
    const s = this.env.samples.get(this.sid); if (!s) return null; if (!s.buffer) { this.env.need?.(this.sid); return null; }
    if (this.p.reverse) return s.rev || (s.rev = reverseBuffer(s.buffer));
    return s.buffer;
  }
  rate(key, cents = 0) { const p = this.p; return Math.pow(2, ((p.keytrack ? key - p.root : 0) + p.semi + (p.fine + cents) / 100) / 12); }
  noteOn(time, key, vel, dur, id, opt) {
    const b = this.buf(); if (!b) return null;
    const c = this.ctx, p = this.p; time = Math.max(time, c.currentTime); id = id ?? ('s' + (++VID));
    const src = c.createBufferSource(); src.buffer = b;
    const r1 = this.rate(key, opt?.fine || 0);
    if (opt?.porta > 0 && this.lastKey != null && p.keytrack) { src.playbackRate.setValueAtTime(this.rate(this.lastKey), time); src.playbackRate.exponentialRampToValueAtTime(r1, time + opt.porta); }
    else src.playbackRate.value = r1;
    this.lastKey = key;
    let node = src;
    if (p.cutoff < 19900) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p.cutoff; f.Q.value = p.res; src.connect(f); node = f; }
    if (opt?.pan) { const pn = c.createStereoPanner(); pn.pan.value = Math.max(-1, Math.min(1, opt.pan)); node.connect(pn); node = pn; }
    const gn = c.createGain(); node.connect(gn); gn.connect(this.output);
    const pk = Math.max(0.0001, vel * p.gain), a = Math.max(0.001, p.attack);
    gn.gain.setValueAtTime(0, time); gn.gain.linearRampToValueAtTime(pk, time + a);
    if (p.sustain < 1 && p.decay > 0) gn.gain.setTargetAtTime(pk * p.sustain, time + a, p.decay / 4);
    const [lead, tend] = trimInfo(b, p.trim), off = Math.min(b.duration - 0.001, Math.max(lead, p.start * b.duration));
    src.start(time, off);
    const v = { src, g: gn, ended: false, key, t0: time };
    if (p.trim > 0 && tend < b.duration && tend > off) { v.stopAt = time + (tend - off) / r1 + 0.003; gn.gain.setTargetAtTime(0, v.stopAt - 0.006, 0.0015); try { src.stop(v.stopAt); } catch { /* */ } } v.kill = t => this.release(v, t, 0.01);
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
  // Slide note: sounding voices glide to `key` over `dur` seconds.
  slide(time, key, dur) {
    if (!this.p.keytrack) return; const r = this.rate(key);
    for (const v of this.voices.values()) { if (v.ended || v.t0 > time + 1e-4 || (v.stopAt != null && v.stopAt <= time)) continue; const pr = v.src.playbackRate; try { pr.cancelAndHoldAtTime(time); } catch { pr.setValueAtTime(this.rate(v.key), time); } pr.exponentialRampToValueAtTime(r, time + Math.max(0.01, dur)); v.key = key; }
    this.lastKey = key;
  }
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
  noteOn(t, key, vel, dur, id, opt) { id = id ?? ('n' + (++VID)); this.node.port.postMessage({ type: 'on', time: t, note: key, vel, dur: dur ?? -1, id, porta: opt?.porta || 0, pan: opt?.pan || 0, fine: opt?.fine || 0 }); return id; }
  slide(t, key, dur) { this.node.port.postMessage({ type: 'slide', time: t, note: key, dur }); }
  noteOff(id, t) { this.node.port.postMessage({ type: 'off', id, time: t ?? this.ctx.currentTime }); }
  panic() { this.node.port.postMessage({ type: 'panic' }); }
  dispose() { this.node.port.postMessage({ type: 'kill' }); try { this.node.disconnect(); } catch { /* */ } this.cho?.dispose(); try { this.output.disconnect(); } catch { /* */ } }
}

export function createInstrument(ctx, ch, env) {
  switch (ch.type) {
    case 'wavecraft': return new WSynth(ctx, ch, env, 'wavecraft', WC_DEF);
    case 'zenith': return new WSynth(ctx, ch, env, 'zenith', ZEN_DEF);
    case 'audioclip': return new AudioClip(ctx, ch, env);
    case 'slicer': return new SlicerInst(ctx, ch, env);
    default: return new Sampler(ctx, ch, env);
  }
}
export const INST_NAMES = { sampler: 'Sampler', audioclip: 'Audio clip', wavecraft: 'Wavecraft', zenith: 'Zenith', slicer: 'Loop Slicer' };
