// plugins.js — instrument editors (Sampler, Audio clip, Wavecraft, Zenith) and effect editors.
import { h, knob, numbox, select, toggle, fitCanvas, drawWave, dragData, hasFiles, noteName, askText, toast, hint } from '../util.js';
import { win, getWin } from './windows.js';
import { FX_DEFS, softClip, SYNC, SHAPER_CURVES, SHAPER_DEFAULT, evalCurve, EQ7_TYPES, EQ7_COLORS } from '../fx.js';
import { WC_PRESETS, ZEN_TONES, ZEN_WAVES, zenParams, INST_NAMES, trimInfo } from '../instruments.js';
import { WT_NAMES, WT_F, buildTable } from '../wt.js';
import { SLICINGS } from '../slicer.js';
import { WARP_BANKS } from '../warp.js';

const LFO_SYNC = [...SYNC.map((s, i) => [s[0], i]), ['2 bars', 12], ['4 bars', 13]];
const TIME = (k, l, max = 10) => [k, l, 0.0005, max, 's', 'log'];
const WC = {
  sub: [['S_on', 'Sub', 'tog'], ['S_oct', 'Octave', 'sel', [['-1', -1], ['-2', -2]]], ['S_shape', 'Shape', 'sel', [['Sine', 0], ['Square', 1]]], ['S_lvl', 'Sub', 0, 1, '%'], ['N_lvl', 'Noise', 0, 1, '%']],
  filter: [['F_on', 'On', 'tog'], ['F_type', 'Type', 'sel', [['LP 12', 0], ['LP 24', 1], ['HP 12', 2], ['Band', 3]]], ['F_cut', 'Cutoff', 20, 20000, 'Hz', 'log'], ['F_res', 'Reso', 0, 1, '%'], ['F_drive', 'Drive', 0, 1, '%'], ['F_env', 'Env 2', -1, 1, '%'], ['F_kt', 'Key trk', 0, 1, '%']],
  lfo: [['L_shape', 'Shape', 'sel', [['Sine', 0], ['Triangle', 1], ['Saw', 2], ['Square', 3], ['Random', 4]]], ['L_sync', 'Sync', 'sel', LFO_SYNC], ['L_dest', 'Target', 'sel', [['Off', 0], ['WT position', 1], ['Cutoff', 2], ['Pitch', 3], ['Volume', 4]]], ['L_rate', 'Rate', 0.02, 20, 'Hz', 'log'], ['L_amt', 'Amount', -1, 1, '%']],
  voice: [['V_mono', 'Mono', 'tog'], ['V_poly', 'Voices', 1, 16, '', 'lin', 1], ['V_glide', 'Glide', 0, 1, 's', 'pow2'], ['M_lvl', 'Volume', 0, 1.2, '%']]
};
const OSC = P => [[P + '_pos', 'WT Pos', 0, 1, '%'], [P + '_uni', 'Unison', 1, 8, '', 'lin', 1], [P + '_det', 'Detune', 0, 1, '%'], [P + '_wid', 'Spread', 0, 1, '%'], [P + '_oct', 'Oct', -3, 3, '', 'lin', 1], [P + '_semi', 'Semi', -12, 12, 'st', 'lin', 1], [P + '_fine', 'Fine', -100, 100, 'ct', 'lin', 1], [P + '_pan', 'Pan', -1, 1, 'pan'], [P + '_lvl', 'Level', 0, 1, '%']];
const ENV = P => [TIME(P + '_a', 'Attack'), TIME(P + '_d', 'Decay'), [P + '_s', 'Sustain', 0, 1, '%'], TIME(P + '_r', 'Release')];

export function initPlugins(app) {
  // Build one control from a compact spec: [key, label, min|'tog'|'sel', max|options, unit, curve, step]
  function ctl(spec, obj, onInput, onCommit, size = 32) {
    const [k, label, a, b, unit, curve, step] = spec;
    if (a === 'tog') return h('div', { class: 'kctl' }, toggle(label, !!obj[k], v => { obj[k] = v ? 1 : 0; onInput(); onCommit(); }), h('div', { class: 'kl' }, ''));
    if (a === 'sel') return h('div', { class: 'kctl selctl' }, select(b, obj[k], v => { obj[k] = isNaN(+v) ? v : +v; onInput(); onCommit(); }, 'sm'), h('div', { class: 'kl' }, label));
    return knob({ label, min: a, max: b, unit, curve: curve || 'lin', step, def: spec.def ?? obj['__def_' + k] ?? obj[k], value: obj[k] ?? a, size, onInput: v => { obj[k] = v; onInput(); }, onCommit });
  }
  const sect = (title, ...kids) => h('div', { class: 'sect' }, h('div', { class: 'sect-t' }, title), h('div', { class: 'sect-b' }, ...kids));

  function chanHeader(ch) {
    const touch = () => app.touch('param'), commit = () => app.commit('chan');
    const nameIn = h('input', { class: 'ch-name', value: ch.name });
    nameIn.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') nameIn.blur(); });
    nameIn.addEventListener('change', () => { ch.name = nameIn.value || ch.name; app.commit('chan'); });
    return h('div', { class: 'ch-head' }, h('span', { class: 'ch-dot', style: { background: ch.color } }), nameIn, h('span', { class: 'ch-type' }, INST_NAMES[ch.type]),
      knob({ label: 'Vol', min: 0, max: 1.25, def: 0.78, value: ch.vol, unit: '%', size: 26, menu: (e, x) => app.autoMenu({ t: 'chan', id: ch.id, k: 'vol' }, e, x), onInput: v => { ch.vol = v; touch(); }, onCommit: commit }),
      knob({ label: 'Pan', min: -1, max: 1, def: 0, value: ch.pan, unit: 'pan', size: 26, menu: (e, x) => app.autoMenu({ t: 'chan', id: ch.id, k: 'pan' }, e, x), onInput: v => { ch.pan = v; touch(); }, onCommit: commit }),
      knob({ label: 'Pitch', min: -24, max: 24, def: 0, step: 1, value: ch.pitch, unit: 'st', size: 26, onInput: v => { ch.pitch = v; touch(); }, onCommit: commit }),
      h('div', { class: 'kctl' }, numbox({ value: ch.mixer, min: 0, max: app.p.mixer.length - 1, title: 'Mixer track', fmt: v => v === 0 ? 'Master' : 'Insert ' + v, onCommit: v => { ch.mixer = v; commit(); } }), h('div', { class: 'kl' }, 'Mixer')),
      h('button', { class: 'btn sm', onclick: () => app.openPiano(ch.id) }, 'Piano roll'));
  }

  /* ---------------- channel windows ---------------- */
  function openChannel(id) {
    const ch = app.chan(id); if (!ch) return;
    const wid = 'ch:' + id; let W = getWin(wid);
    const size = { wavecraft: [900, 560], zenith: [900, 560], sampler: [640, 400], audioclip: [560, 300], slicer: [920, 520] }[ch.type] || [600, 400];
    if (!W) {
      W = win(wid, ch.name, { temp: true, def: { x: 120 + Math.random() * 60, y: 40 + Math.random() * 40, w: size[0], h: size[1] }, minW: 420, minH: 240 });
      W.body.classList.add('plug');
      W.render = () => {
        const c = app.chan(id); if (!c) { W.close(); return; }
        W.setTitle(c.name + ' — ' + INST_NAMES[c.type]);
        const body = c.type === 'wavecraft' ? wavecraft(c, W) : c.type === 'zenith' ? zenith(c, W) : c.type === 'slicer' ? slicer(c, W) : sampler(c, W);
        W.body.replaceChildren(chanHeader(c), body);
      };
      const off = app.on('change', w => { if (!W.isOpen()) { off?.(); return; } if (['all', 'undo', 'preset', 'sample'].includes(w)) W.render(); });
    }
    W.render(); W.open();
  }

  function sampler(ch, W) {
    const p = ch.params, s = app.samples.get(ch.sampleId);
    const touch = () => app.touch('param'), commit = () => app.commit('chan');
    const cv = h('canvas', { class: 'smp-wave' });
    const drawW = () => {
      const { c, w, h: H } = fitCanvas(cv); c.fillStyle = '#15191d'; c.fillRect(0, 0, w, H);
      if (!s) { c.fillStyle = '#6b7480'; c.font = '13px system-ui'; c.fillText('Drop a sample here (from the browser or your files)', 14, H / 2); return; }
      if (!s.buffer) { c.fillStyle = '#6b7480'; c.font = '13px system-ui'; c.fillText('Loading ' + s.name + '…', 14, H / 2); app.loadSample(s.id).then(() => cv.isConnected && drawW()); return; }
      drawWave(c, s.buffer, 0, 6, w, H - 12, ch.color, p.reverse ? 1 : 0, p.reverse ? 0 : 1);
      if (p.reverse) { c.save(); c.translate(w, 0); c.scale(-1, 1); c.clearRect(0, 0, w, H); c.fillStyle = '#15191d'; c.fillRect(0, 0, w, H); drawWave(c, s.buffer, 0, 6, w, H - 12, ch.color); c.restore(); }
      const x = (p.start || 0) * w; c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, 0, x, H); c.fillStyle = '#7dffa1'; c.fillRect(x, 0, 2, H);
      if (p.trim > 0) { const bb = p.reverse ? (s.rev || s.buffer) : s.buffer, [ta, tb] = trimInfo(bb, p.trim), d = bb.duration, xa = ta / d * w, xb = tb / d * w; c.fillStyle = 'rgba(255,90,74,.22)'; c.fillRect(0, 0, xa, H); c.fillRect(xb, 0, w - xb, H); c.fillStyle = '#ff7a6a'; c.fillRect(xa, 0, 1, H); c.fillRect(xb - 1, 0, 1, H); }
      c.fillStyle = '#cfd6de'; c.font = '11px system-ui'; c.fillText(s.name + ' · ' + s.buffer.duration.toFixed(2) + ' s', 8, 14);
    };
    requestAnimationFrame(drawW); W.onResize(drawW);
    cv.addEventListener('pointerdown', e => { if (!s) return; cv.setPointerCapture(e.pointerId); const set = ev => { const r = cv.getBoundingClientRect(); p.start = Math.max(0, Math.min(0.98, (ev.clientX - r.left) / r.width)); drawW(); touch(); hint('Start ' + Math.round(p.start * 100) + '%'); }; set(e); const mv = ev => set(ev); const up = () => { cv.removeEventListener('pointermove', mv); cv.removeEventListener('pointerup', up); commit(); }; cv.addEventListener('pointermove', mv); cv.addEventListener('pointerup', up); });
    cv.addEventListener('dragover', e => { if (hasFiles(e) || dragData(e)?.kind === 'sample') e.preventDefault(); });
    cv.addEventListener('drop', async e => { e.preventDefault(); const d = dragData(e); if (d?.kind === 'sample') { app.replaceSample(ch.id, d.id); return; } if (hasFiles(e)) { const ids = await app.importFiles(await app.filesFromDrop(e.dataTransfer)); if (ids[0]) app.replaceSample(ch.id, ids[0]); } });
    cv.addEventListener('dblclick', () => app.engine.previewNote(ch.id, p.root ?? 60, 0.8, 0.5));
    if (ch.type === 'audioclip') return h('div', { class: 'plug-body' }, cv, sect('CLIP', ctl(['gain', 'Gain', 0, 2, '%'], p, touch, commit)), h('div', { class: 'fx-tip' }, 'Audio clips are placed in the Playlist. Drag the clip edges there to trim.'));
    const rootSel = select(Array.from({ length: 73 }, (_, i) => [noteName(i + 24), i + 24]), p.root ?? 60, v => { p.root = +v; commit(); }, 'sm');
    return h('div', { class: 'plug-body' }, cv,
      h('div', { class: 'sects' },
        sect('PLAYBACK', h('div', { class: 'kctl selctl' }, rootSel, h('div', { class: 'kl' }, 'Root note')), ctl(['trim', 'Trim', 0, 1, '%'], p, () => { touch(); drawW(); }, commit), ctl(['keytrack', 'Key track', 'tog'], p, touch, commit), ctl(['oneshot', 'One-shot', 'tog'], p, touch, commit), ctl(['reverse', 'Reverse', 'tog'], p, () => { touch(); drawW(); }, commit), ctl(['semi', 'Semi', -24, 24, 'st', 'lin', 1], p, touch, commit), ctl(['fine', 'Fine', -100, 100, 'ct', 'lin', 1], p, touch, commit), ctl(['choke', 'Choke grp', 0, 8, '', 'lin', 1], p, touch, commit)),
        sect('ENVELOPE', ctl(['attack', 'Attack', 0.001, 2, 's', 'log'], p, touch, commit), ctl(['decay', 'Decay', 0, 5, 's', 'pow2'], p, touch, commit), ctl(['sustain', 'Sustain', 0, 1, '%'], p, touch, commit), ctl(['release', 'Release', 0.003, 5, 's', 'log'], p, touch, commit)),
        sect('TONE', ctl(['cutoff', 'Cutoff', 40, 20000, 'Hz', 'log'], p, touch, commit), ctl(['res', 'Reso', 0.3, 12, '', 'log'], p, touch, commit), ctl(['gain', 'Gain', 0, 2, '%'], p, touch, commit))),
      h('div', { class: 'fx-tip' }, 'Trim cuts silence off the start and end of the sound (turn it up to trim harder) · drag in the waveform to set the start point · double-click to preview · drop a new sound on the waveform to replace it. One-shot plays the whole sample; turn it off to let note length and release shape it (good for 808s).'));
  }

  /* ---------------- Wavecraft ---------------- */
  function wtDisplay(ch, P) {
    const p = ch.params, cv = h('canvas', { class: 'wt-cv' });
    const draw = () => {
      const { c, w, h: H } = fitCanvas(cv); c.fillStyle = '#101418'; c.fillRect(0, 0, w, H);
      const tab = buildTable(p[P + '_tab'] | 0), on = !!p[P + '_on'], pos = p[P + '_pos'] || 0, cur = Math.round(pos * (WT_F - 1));
      for (let f = WT_F - 1; f >= 0; f -= 1) {
        const d = tab.frames[f][0], ox = f * (w * 0.18) / WT_F, oy = -f * (H * 0.35) / WT_F, ww = w * 0.8, hh = H * 0.32, by = H * 0.68;
        c.strokeStyle = f === cur ? (on ? '#7dffa1' : '#6b7480') : `rgba(110,180,255,${0.08 + 0.12 * (f % 3 === 0)})`; c.lineWidth = f === cur ? 2 : 1;
        c.beginPath(); for (let i = 0; i <= 96; i++) { const x = ox + i / 96 * ww, y = by + oy - d[Math.floor(i / 96 * (d.length - 2))] * hh; i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
      }
      c.fillStyle = '#9aa4b1'; c.font = '10px system-ui'; c.fillText(WT_NAMES[p[P + '_tab'] | 0] + ' · frame ' + (cur + 1) + '/' + WT_F, 6, 12);
    };
    requestAnimationFrame(draw); cv.redraw = draw; return cv;
  }
  function envCanvas(p, P) {
    const cv = h('canvas', { class: 'env-cv' });
    cv.redraw = () => {
      const { c, w, h: H } = fitCanvas(cv); c.fillStyle = '#101418'; c.fillRect(0, 0, w, H);
      const a = p[P + '_a'], d = p[P + '_d'], s = p[P + '_s'], r = p[P + '_r'], tot = a + d + r + 0.3, X = t => 4 + (w - 8) * t / tot, Y = v => H - 4 - (H - 8) * v;
      c.strokeStyle = '#7dffa1'; c.lineWidth = 2; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(a), Y(1)); c.lineTo(X(a + d), Y(s)); c.lineTo(X(a + d + 0.3), Y(s)); c.lineTo(X(tot), Y(0)); c.stroke();
    };
    requestAnimationFrame(cv.redraw); return cv;
  }
  function wavecraft(ch, W) {
    const p = ch.params, commit = () => app.commit('chan');
    const redraws = [];
    const touch = () => { app.touch('param'); redraws.forEach(f => f()); };
    const presetSel = select(WC_PRESETS.map(x => [x.name, x.name]).concat(userPresets('wavecraft').map(x => ['★ ' + x.name, 'u:' + x.name])), p.preset || 'Init', v => {
      const pr = v.startsWith('u:') ? userPresets('wavecraft').find(x => 'u:' + x.name === v) : null;
      ch.params = pr ? { ...pr.p } : app.presetParams('wavecraft', v); app.commit('preset');
    }, 'sm');
    const saveB = h('button', { class: 'btn sm', onclick: async () => { const n = await askText('Save Wavecraft preset as', p.preset || 'My preset'); if (n) { saveUserPreset('wavecraft', n, { ...p, preset: n }); p.preset = n; app.commit('preset'); toast('Preset saved'); } } }, 'Save');
    const osc = P => {
      const disp = wtDisplay(ch, P); redraws.push(disp.redraw);
      const tabSel = select(WT_NAMES.map((n, i) => [n, i]), p[P + '_tab'] | 0, v => { p[P + '_tab'] = +v; touch(); commit(); }, 'sm');
      return h('div', { class: 'sect osc' + (p[P + '_on'] ? '' : ' off') }, h('div', { class: 'sect-t' }, toggle('OSC ' + P, !!p[P + '_on'], v => { p[P + '_on'] = v ? 1 : 0; touch(); commit(); }), tabSel),
        disp, h('div', { class: 'sect-b' }, ...OSC(P).map(s => ctl(s, p, touch, commit, 30))));
    };
    const e1 = envCanvas(p, 'E1'), e2 = envCanvas(p, 'E2'); redraws.push(e1.redraw, e2.redraw);
    return h('div', { class: 'plug-body wc' },
      h('div', { class: 'plug-bar' }, h('b', { class: 'brand' }, 'WAVECRAFT'), h('span', { class: 'wlbl' }, 'Preset'), presetSel, saveB, h('span', { class: 'fx-tip' }, 'Wavetable synth · drag knobs, double-click to reset, Shift for fine')),
      h('div', { class: 'wc-grid' }, osc('A'), osc('B'),
        sect('SUB · NOISE', ...WC.sub.map(s => ctl(s, p, touch, commit, 30))),
        sect('FILTER', ...WC.filter.map(s => ctl(s, p, touch, commit, 30))),
        h('div', { class: 'sect' }, h('div', { class: 'sect-t' }, 'ENV 1 · VOLUME'), e1, h('div', { class: 'sect-b' }, ...ENV('E1').map(s => ctl(s, p, touch, commit, 30)))),
        h('div', { class: 'sect' }, h('div', { class: 'sect-t' }, 'ENV 2 · MOD'), e2, h('div', { class: 'sect-b' }, ...ENV('E2').map(s => ctl(s, p, touch, commit, 30)), ctl(['E2_wt', '→ WT', -1, 1, '%'], p, touch, commit, 30), ctl(['E2_pitch', '→ Pitch', -48, 48, 'st', 'lin', 1], p, touch, commit, 30))),
        sect('LFO', ...WC.lfo.map(s => ctl(s, p, touch, commit, 30))),
        sect('VOICE', ...WC.voice.map(s => ctl(s, p, touch, commit, 30)))));
  }

  /* ---------------- Zenith ---------------- */
  function zenith(ch, W) {
    const p = ch.params, commit = () => app.commit('chan'), touch = () => app.touch('param');
    W.zpart ??= 0;
    const cats = [...new Set(ZEN_TONES.map(t => t.cat)), '★ Saved'];
    W.zcat ??= ZEN_TONES.find(t => t.name === p.tone)?.cat || 'Lead';
    const list = h('div', { class: 'zen-list' });
    const fill = () => {
      const tones = W.zcat === '★ Saved' ? userPresets('zenith').map(u => ({ name: u.name, user: u })) : ZEN_TONES.filter(t => t.cat === W.zcat);
      list.replaceChildren(...tones.map(t => { const r = h('div', { class: 'zen-tone' + (p.tone === t.name ? ' on' : '') }, t.name); r.onclick = () => { ch.params = t.user ? { ...t.user.p } : zenParams(t); app.commit('preset'); setTimeout(() => app.engine.previewNote(ch.id, 60, 0.8, 0.6), 30); }; return r; }));
      if (!tones.length) list.append(h('div', { class: 'fx-tip' }, 'No saved tones yet.'));
    };
    const catBar = h('div', { class: 'zen-cats' }, ...cats.map(c => { const b = h('button', { class: 'zen-cat' + (c === W.zcat ? ' on' : '') }, c); b.onclick = () => { W.zcat = c; catBar.querySelectorAll('.zen-cat').forEach(x => x.classList.toggle('on', x === b)); fill(); }; return b; }));
    fill();
    const common = sect('COMMON', ...[['lvl', 'Level', 0, 1.2, '%'], ['porta', 'Porta', 0, 1, 's', 'pow2'], ['mono', 'Mono', 'tog'], ['chorus', 'Chorus', 0, 1, '%'], ['lfoR', 'LFO rate', 0.05, 20, 'Hz', 'log'], ['lfoP', 'Vibrato', 0, 1, 'st'], ['lfoC', 'LFO→Cut', 0, 24, 'st'], ['lfoA', 'Tremolo', 0, 1, '%']].map(s => ctl(s, p, touch, commit, 30)));
    const tabs = h('div', { class: 'zen-tabs' }), page = h('div', { class: 'zen-page' });
    const renderPart = () => {
      const i = W.zpart, K = k => 'P' + i + '_' + k;
      tabs.replaceChildren(...[0, 1, 2, 3].map(j => { const b = h('button', { class: 'zen-tab' + (j === i ? ' on' : '') + (p['P' + j + '_on'] ? ' lit' : '') }, 'PARTIAL ' + (j + 1)); b.onclick = () => { W.zpart = j; renderPart(); }; return b; }));
      const S = (k, ...rest) => ctl([K(k), ...rest], p, touch, commit, 30);
      page.replaceChildren(
        sect('OSC', S('on', 'On', 'tog'), S('wave', 'Wave', 'sel', ZEN_WAVES.map((n, j) => [n, j])), S('oct', 'Oct', -3, 3, '', 'lin', 1), S('semi', 'Semi', -24, 24, 'st', 'lin', 1), S('fine', 'Fine', -100, 100, 'ct', 'lin', 1), S('lvl', 'Level', 0, 1, '%'), S('pan', 'Pan', -1, 1, 'pan'), S('pw', 'PW', 0.05, 0.95, '%'), S('ssd', 'SSaw det', 0, 1, '%'), S('fmr', 'FM ratio', 0.25, 16, 'x', 'log'), S('fmi', 'FM depth', 0, 12, ''), S('fmd', 'FM decay', 0.01, 8, 's', 'log'), S('pe', 'Pitch env', -36, 36, 'st'), S('pd', 'P. decay', 0.002, 1, 's', 'log')),
        sect('FILTER', S('ft', 'Type', 'sel', [['LP 12', 0], ['LP 24', 1], ['HP', 2], ['BP', 3]]), S('fc', 'Cutoff', 20, 20000, 'Hz', 'log'), S('fq', 'Reso', 0, 1, '%'), S('fk', 'Key trk', 0, 1, '%'), S('fe', 'Env amt', -60, 60, 'st'), S('fa', 'F Attack', 0.0005, 10, 's', 'log'), S('fd', 'F Decay', 0.0005, 10, 's', 'log'), S('fs', 'F Sustain', 0, 1, '%'), S('fr', 'F Release', 0.0005, 10, 's', 'log')),
        sect('AMP', S('aa', 'Attack', 0.0005, 10, 's', 'log'), S('ad', 'Decay', 0.0005, 10, 's', 'log'), S('as', 'Sustain', 0, 1, '%'), S('ar', 'Release', 0.0005, 10, 's', 'log'), S('vs', 'Vel sens', 0, 1, '%')));
    };
    renderPart();
    const saveB = h('button', { class: 'btn sm', onclick: async () => { const n = await askText('Save Zenith tone as', p.tone || 'My tone'); if (n) { saveUserPreset('zenith', n, { ...p, tone: n }); p.tone = n; app.commit('preset'); toast('Tone saved'); } } }, 'Save tone');
    return h('div', { class: 'plug-body zen' },
      h('div', { class: 'plug-bar' }, h('b', { class: 'brand z' }, 'ZENITH'), h('span', { class: 'zen-lcd' }, p.tone || 'Init'), saveB, h('span', { class: 'fx-tip' }, '4-partial VA / FM tone engine')),
      h('div', { class: 'zen-grid' }, h('div', { class: 'zen-side' }, catBar, list), h('div', { class: 'zen-main' }, common, tabs, page)));
  }

  /* ---------------- effects ---------------- */
  function openFx(stripIdx, slot) {
    const st = app.p.mixer[stripIdx], f = st?.fx[slot]; if (!f) return;
    const def = FX_DEFS[f.type], wid = 'fx:' + stripIdx + ':' + slot;
    f.params ||= {}; for (const d of def.params) if (f.params[d.k] === undefined) f.params[d.k] = Array.isArray(d.def) ? d.def.map(x => [...x]) : d.def;
    getWin(wid)?.close();
    const big = { eq: [620, 420], shaper: [400, 520], eq7: [780, 520], warp: [960, 560], clip: [440, 400] }[f.type] || [460, 300];
    const W = win(wid, def.name + ' — ' + (stripIdx === 0 ? 'Master' : 'Insert ' + stripIdx) + ' slot ' + (slot + 1), { temp: true, def: { x: 200 + slot * 20, y: 50 + slot * 16, w: big[0], h: big[1] }, minW: 320, minH: 200 });
    W.body.classList.add('plug');
    const p = f.params || (f.params = {}); const touch = () => { app.touch('param'); extra.redraw?.(); }, commit = () => app.commit('mixer');
    let extra = h('div');
    if (f.type === 'shaper') { W.body.append(shaperEditor(f, W)); W.open(); return; }
    if (f.type === 'eq7') { W.body.append(eq7Editor(f, W, stripIdx, slot)); W.open(); return; }
    if (f.type === 'warp') { W.body.append(warpEditor(f, W)); W.open(); return; }
    if (f.type === 'clip') { // transfer curve: input level → output level, with the threshold marked
      const cv = h('canvas', { class: 'eq-cv clip-cv' }); extra = cv;
      cv.redraw = () => requestAnimationFrame(() => {
        const { c, w, h: H } = fitCanvas(cv), T = Math.max(0.02, p.thr ?? 0.8), g = Math.pow(10, (p.post ?? 0) / 20), IN = 1.6, pad = 8, X = v => pad + v / IN * (w - 2 * pad), Y = v => H - pad - v / 1.1 * (H - 2 * pad);
        c.fillStyle = '#101418'; c.fillRect(0, 0, w, H); c.strokeStyle = '#2a3138'; c.lineWidth = 1;
        for (const v of [0.5, 1, 1.5]) { c.beginPath(); c.moveTo(X(v), 0); c.lineTo(X(v), H); c.stroke(); }
        c.beginPath(); c.moveTo(0, Y(1)); c.lineTo(w, Y(1)); c.stroke();
        c.setLineDash([4, 4]); c.strokeStyle = '#4a5560'; c.beginPath(); c.moveTo(X(0), Y(0)); c.lineTo(X(1.1), Y(1.1)); c.stroke();
        c.strokeStyle = '#ff9a3c'; c.beginPath(); c.moveTo(X(T), 0); c.lineTo(X(T), H); c.stroke(); c.setLineDash([]);
        c.strokeStyle = '#7dffa1'; c.lineWidth = 2; c.beginPath(); for (let i = 0; i <= 200; i++) { const a = i / 200 * IN, y = Y(Math.min(1.1, softClip(a, T) * g)); i ? c.lineTo(X(a), y) : c.moveTo(X(a), y); } c.stroke();
        c.fillStyle = '#9aa4b1'; c.font = '10px system-ui'; c.fillText('0 dB', 4, Y(1) - 3); c.fillStyle = '#ff9a3c'; c.fillText('threshold ' + (20 * Math.log10(T)).toFixed(1) + ' dB', X(T) + 4, 12);
      });
      requestAnimationFrame(cv.redraw); W.onResize(cv.redraw);
    }
    if (f.type === 'eq') {
      const cv = h('canvas', { class: 'eq-cv' }); extra = cv;
      cv.redraw = () => setTimeout(() => {
        const fx = app.engine.graph.strips[stripIdx]?.slots[slot]?.fx; if (!fx?.response) return;
        const { c, w, h: H } = fitCanvas(cv), N = 200, fr = new Float32Array(N); for (let i = 0; i < N; i++) fr[i] = 20 * Math.pow(1000, i / (N - 1));
        const mag = fx.response(fr); c.fillStyle = '#101418'; c.fillRect(0, 0, w, H);
        c.strokeStyle = '#2a3138'; for (const g of [-12, -6, 0, 6, 12]) { const y = H / 2 - g / 24 * H; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
        for (const hz of [100, 1000, 10000]) { const x = Math.log(hz / 20) / Math.log(1000) * w; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H); c.stroke(); c.fillStyle = '#6b7480'; c.font = '10px system-ui'; c.fillText(hz >= 1000 ? hz / 1000 + 'k' : hz, x + 3, H - 4); }
        c.strokeStyle = '#7dffa1'; c.lineWidth = 2; c.beginPath();
        for (let i = 0; i < N; i++) { const db = 20 * Math.log10(mag[i] + 1e-9), x = i / (N - 1) * w, y = H / 2 - Math.max(-24, Math.min(24, db)) / 48 * H; i ? c.lineTo(x, y) : c.moveTo(x, y); }
        c.stroke();
      }, 60);
      requestAnimationFrame(cv.redraw); W.onResize(cv.redraw);
    }
    const controls = def.params.map(d => {
      if (d.type === 'select') return h('div', { class: 'kctl selctl' }, select(d.options, p[d.k] ?? d.def, v => { p[d.k] = +v; touch(); commit(); }, 'sm'), h('div', { class: 'kl' }, d.label));
      if (d.type === 'toggle') return h('div', { class: 'kctl' }, toggle(d.label, !!(p[d.k] ?? d.def), v => { p[d.k] = v ? 1 : 0; touch(); commit(); }));
      if (d.type === 'ir') {
        const irs = [...app.samples.values()].filter(s => s.kind === 'ir' || !s.factory);
        const sel = select(irs.map(s => [s.name + (s.factory ? '' : ' (yours)'), s.id]), p.ir ?? d.def, v => { p.ir = v; touch(); commit(); }, 'sm');
        const zone = h('div', { class: 'ir-drop' }, 'Drop any audio file or sample here to use it as the impulse');
        zone.addEventListener('dragover', e => { if (hasFiles(e) || dragData(e)?.kind === 'sample') e.preventDefault(); });
        zone.addEventListener('drop', async e => { e.preventDefault(); const dd = dragData(e); let id = dd?.kind === 'sample' ? dd.id : null; if (!id && hasFiles(e)) id = (await app.importFiles(await app.filesFromDrop(e.dataTransfer)))[0]; if (id) { p.ir = id; commit(); openFx(stripIdx, slot); } });
        return h('div', { class: 'kctl wide' }, sel, h('div', { class: 'kl' }, d.label), zone);
      }
      return knob({ label: d.label, min: d.min, max: d.max, def: d.def, value: p[d.k] ?? d.def, unit: d.unit, curve: d.curve, step: d.step, size: 34, onInput: v => { p[d.k] = v; touch(); }, onCommit: commit });
    });
    const onB = toggle(f.on === false ? 'Bypassed' : 'On', f.on !== false, v => { f.on = v; onB.textContent = v ? 'On' : 'Bypassed'; app.commit('mixer'); });
    W.body.append(h('div', { class: 'plug-body fxw' }, h('div', { class: 'plug-bar' }, h('b', { class: 'brand' }, def.name.toUpperCase()), onB,
      knob({ label: 'Slot mix', min: 0, max: 1, def: 1, value: f.mix ?? 1, unit: '%', size: 26, onInput: v => { f.mix = v; app.touch('param'); }, onCommit: commit })), extra, h('div', { class: 'fx-knobs' }, ...controls)));
    W.open(); extra.redraw?.();
  }



  /* ---------------- Loop Slicer ---------------- */
  function slicer(ch, W) {
    const p = ch.params, smp = () => app.samples.get(ch.sampleId);
    W.autoPat ??= true;
    const commit = () => app.commit('chan');
    const changed = (structural) => { if (structural) { app.slicerReslice(ch); if (W.autoPat && p.analyzed) app.slicerPattern(ch, true); } app.touch('param'); draw(); info(); };
    const fileIn = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: async () => { const f = fileIn.files[0]; fileIn.value = ''; if (!f) return; const ids = await app.importFiles([{ file: f, path: 'My Samples/Loops' }]); if (ids[0]) app.openInSlicer(ids[0], ch.id); } });
    const bpmBox = numbox({ value: +p.bpm.toFixed(2), min: 30, max: 300, step: 0.1, fine: 0.01, pps: 3, cls: 'tempo', title: 'Loop tempo (BPM)', fmt: v => (+v).toFixed(2), onInput: v => { p.bpm = v; p.end = Math.min(smp()?.buffer.duration ?? 1e9, p.start + p.bars * 240 / v); changed(true); }, onCommit: commit });
    const mulB = (label, f) => h('button', { class: 'btn sm', title: 'Tempo ' + label, onclick: () => { p.bpm = Math.max(30, Math.min(300, p.bpm * f)); p.bars = Math.max(1, Math.round(p.bars * f)); p.end = Math.min(smp()?.buffer.duration ?? 1e9, p.start + p.bars * 240 / p.bpm); bpmBox.set(+p.bpm.toFixed(2)); changed(true); commit(); } }, label);
    const barsSel = select([1, 2, 4, 8, 16].map(b => [b + (b > 1 ? ' bars' : ' bar'), b]), p.bars, v => { p.bars = +v; const d = smp()?.buffer.duration ?? 1e9; p.end = Math.min(d, p.start + p.bars * 240 / p.bpm); changed(true); commit(); }, 'sm');
    const modeSel = select([['Slices — keep pitch', 0], ['Resample — follow tempo', 1]], p.mode, v => { p.mode = +v; changed(true); commit(); }, 'sm');
    const sliceSel = select(SLICINGS, p.slicing, v => { p.slicing = +v; changed(true); commit(); }, 'sm');
    const sens = knob({ label: 'Sensitivity', min: 0, max: 1, def: 0.5, value: p.sens, unit: '%', size: 28, onInput: v => { p.sens = v; changed(true); }, onCommit: commit });
    const snapT = toggle('Snap 1/16', !!p.snap, v => { p.snap = v ? 1 : 0; changed(true); commit(); }, 'Line transient slices up with the 1/16 grid');
    const autoT = toggle('Auto pattern', W.autoPat, v => { W.autoPat = v; }, 'Rewrite the pattern automatically when you change the slicing');
    const infoEl = h('div', { class: 'sl-info' });
    const info = () => { const s = smp(); infoEl.textContent = s ? `${s.name} · ${(+p.bpm.toFixed(2))} BPM · ${p.bars} bar${p.bars > 1 ? 's' : ''} · loop ${p.start.toFixed(3)}–${p.end.toFixed(3)} s · ${p.slices.length} slices · project ${app.p.bpm} BPM` : 'Load or drop a loop to start'; };
    const cv = h('canvas', { class: 'sl-cv' });
    const X = t => { const s = smp(), w = cv.getBoundingClientRect().width; return s ? t / s.buffer.duration * w : 0; };
    const T = x => { const s = smp(), w = cv.getBoundingClientRect().width; return s ? Math.max(0, Math.min(s.buffer.duration, x / w * s.buffer.duration)) : 0; };
    function draw() {
      const { c, w, h: H } = fitCanvas(cv), s = smp(); c.fillStyle = '#121619'; c.fillRect(0, 0, w, H);
      if (!s) { c.fillStyle = '#6b7480'; c.font = '14px system-ui'; c.fillText('Drop a loop here (or press Load) — BPM, loop points and slices are found automatically', 16, H / 2); return; }
      drawWave(c, s.buffer, 0, 18, w, H - 24, '#ef7f4d');
      const xs = X(p.start), xe = X(p.end); c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(0, 0, xs, H); c.fillRect(xe, 0, w - xe, H);
      const beat = 60 / p.bpm;
      for (let t = p.start, k = 0; t <= p.end + 1e-6; t += beat, k++) { c.fillStyle = k % 4 ? 'rgba(255,255,255,.10)' : 'rgba(255,255,255,.28)'; c.fillRect(Math.round(X(t)), 14, 1, H - 14); if (k % 4 === 0 && t < p.end - 1e-3) { c.fillStyle = '#9aa4b1'; c.font = '10px system-ui'; c.fillText(String(k / 4 + 1), X(t) + 3, 11); } }
      p.slices.forEach((t, i) => { const x = Math.round(X(t)); c.fillStyle = '#7dffa1'; c.fillRect(x, 14, 1.5, H - 14); c.fillStyle = '#0d2016'; c.fillRect(x, H - 14, 18, 14); c.fillStyle = '#7dffa1'; c.font = '9px system-ui'; c.fillText(String(i + 1), x + 2, H - 4); });
      for (const [x, lbl] of [[xs, '['], [xe, ']']]) { c.fillStyle = '#ff9a3c'; c.fillRect(x - 1, 0, 3, H); c.fillRect(lbl === '[' ? x : x - 10, 0, 10, 12); }
      const pv = app.engine.pvInfo; if (pv?.region && pv.id === s.id) { const pos = p.start + ((app.engine.ctx.currentTime - pv.t0) % (p.end - p.start)); c.fillStyle = '#fff'; c.fillRect(X(pos), 0, 2, H); }
    }
    let drag = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      const s = smp(); if (!s) { fileIn.click(); return; } const r = cv.getBoundingClientRect(), x = e.clientX - r.left;
      const near = t => Math.abs(X(t) - x) < 7;
      const si = p.slices.findIndex((t, i) => i > 0 && near(t));
      if (e.button === 2) { if (si > 0) { p.slices.splice(si, 1); p.slicing = 0; sliceSel.value = '0'; if (W.autoPat) app.slicerPattern(ch, true); changed(false); commit(); } return; }
      cv.setPointerCapture(e.pointerId);
      if (near(p.start)) drag = { m: 's' }; else if (near(p.end)) drag = { m: 'e' }; else if (si > 0) drag = { m: 'sl', i: si };
      else { const t = T(x); if (t >= p.start && t < p.end) { let i = p.slices.length - 1; while (i > 0 && p.slices[i] > t) i--; app.engine.previewNote(ch.id, 60 + i, 0.9, null); hint('Slice ' + (i + 1) + ' → key ' + (60 + i)); } }
    });
    cv.addEventListener('dblclick', e => { const r = cv.getBoundingClientRect(), t = T(e.clientX - r.left); if (t > p.start + 0.01 && t < p.end - 0.01) { p.slices.push(t); p.slices.sort((a, b) => a - b); p.slicing = 0; sliceSel.value = '0'; if (W.autoPat) app.slicerPattern(ch, true); changed(false); commit(); } });
    cv.addEventListener('pointermove', e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, t = T(x);
      if (!drag) { cv.style.cursor = smp() && ([p.start, p.end].some(v => Math.abs(X(v) - x) < 7) || p.slices.some((v, i) => i > 0 && Math.abs(X(v) - x) < 7)) ? 'ew-resize' : 'pointer'; return; }
      if (drag.m === 's') { p.start = Math.max(0, Math.min(p.end - 0.05, t)); p.bpm = p.bars * 240 / (p.end - p.start); }
      else if (drag.m === 'e') { p.end = Math.max(p.start + 0.05, t); p.bpm = p.bars * 240 / (p.end - p.start); }
      else { p.slices[drag.i] = Math.max(p.slices[drag.i - 1] + 0.01, Math.min((p.slices[drag.i + 1] ?? p.end) - 0.01, t)); }
      bpmBox.set(+p.bpm.toFixed(2)); hint(drag.m === 'sl' ? 'Slice ' + (drag.i + 1) + ' at ' + t.toFixed(3) + ' s' : 'Loop ' + p.start.toFixed(3) + '–' + p.end.toFixed(3) + ' s → ' + p.bpm.toFixed(2) + ' BPM');
      changed(drag.m !== 'sl');
    });
    cv.addEventListener('pointerup', () => { if (!drag) return; if (drag.m === 'sl') { p.slicing = 0; sliceSel.value = '0'; if (W.autoPat) app.slicerPattern(ch, true); } drag = null; commit(); });
    cv.addEventListener('dragover', e => { if (hasFiles(e) || dragData(e)?.kind === 'sample') e.preventDefault(); });
    cv.addEventListener('drop', async e => { e.preventDefault(); const d = dragData(e); let id = d?.kind === 'sample' ? d.id : null; if (!id && hasFiles(e)) id = (await app.importFiles(await app.filesFromDrop(e.dataTransfer)))[0]; if (id) app.openInSlicer(id, ch.id); });
    // Only animate while a loop preview is running; clicks/keys in the slicer restart it.
    let slRun = false; const tick = () => { if (!cv.isConnected || !app.engine.pvInfo?.region) { slRun = false; if (cv.isConnected) draw(); return; } draw(); requestAnimationFrame(tick); };
    const startTick = () => setTimeout(() => { if (!slRun && app.engine.pvInfo?.region) { slRun = true; requestAnimationFrame(tick); } }, 60);
    W.body.addEventListener('pointerup', startTick); addEventListener('keyup', function k() { if (!cv.isConnected) { removeEventListener('keyup', k); return; } startTick(); });
    requestAnimationFrame(() => { draw(); info(); startTick(); }); W.onResize(draw);
    const K = (k, label, min, max, unit, def, curve) => knob({ label, min, max, def, value: p[k] ?? def, unit, curve, size: 30, onInput: v => { p[k] = v; app.touch('param'); }, onCommit: commit });
    return h('div', { class: 'plug-body sl' },
      h('div', { class: 'plug-bar' }, h('b', { class: 'brand sl-b' }, 'LOOP SLICER'), h('button', { class: 'btn sm', onclick: () => fileIn.click() }, 'Load…'), fileIn,
        h('button', { class: 'btn sm pri', title: 'Detect BPM, loop points and slices again', onclick: () => { if (!smp()) return; const perfect = app.slicerAnalyze(ch); app.slicerPattern(ch, true); app.commit('preset'); toast(`${(+ch.params.bpm.toFixed(2))} BPM · ${ch.params.bars} bars${perfect ? ' (exact loop)' : ''}`); } }, '⟳ Auto-detect'),
        h('div', { class: 'kctl' }, bpmBox, h('div', { class: 'kl' }, 'Loop BPM')), mulB('½×', 0.5), mulB('×2', 2), barsSel,
        h('button', { class: 'btn sm', title: 'Set the project tempo to this loop’s tempo', onclick: () => { app.engine.setTempo(Math.round(p.bpm * 100) / 100); app.commit('bpm'); info(); } }, 'Use as project BPM')),
      cv, infoEl,
      h('div', { class: 'sects' },
        sect('SLICING', h('div', { class: 'kctl selctl' }, sliceSel, h('div', { class: 'kl' }, 'Cut at')), sens, snapT, h('div', { class: 'kctl selctl' }, modeSel, h('div', { class: 'kl' }, 'Playback'))),
        sect('SOUND', K('gain', 'Gain', 0, 2, '%', 1), K('pitch', 'Pitch', -24, 24, 'st', 0), K('att', 'Fade in', 0.0005, 0.05, 's', 0.002, 'log'), K('rel', 'Fade out', 0.002, 0.2, 's', 0.012, 'log')),
        sect('PATTERN & EXPORT',
          h('button', { class: 'btn sm', onclick: () => app.engine.pvInfo?.region ? app.engine.stopPreview() : smp() && app.engine.previewRegion(ch.sampleId, p.start, p.end) }, '▶ / ■ Loop'),
          h('button', { class: 'btn sm pri', onclick: () => app.slicerPattern(ch) }, 'Make pattern'), autoT,
          h('button', { class: 'btn sm', onclick: () => app.slicerExport(ch, 'loop') }, 'Save loop'),
          h('button', { class: 'btn sm', onclick: () => app.slicerExport(ch, 'tempo') }, 'Save at project BPM'),
          h('button', { class: 'btn sm', onclick: () => app.slicerExport(ch, 'slices') }, 'Save slices'),
          h('button', { class: 'btn sm', title: 'Turn each slice into its own sampler channel (a drum kit from your loop)', onclick: () => app.slicesToChannels(ch.id) }, 'Slices → channels'))),
      h('div', { class: 'fx-tip' }, 'Orange handles = loop start/end (dragging them retunes the BPM) · green lines = slices: drag to move, double-click to add, right-click to remove · click a slice to hear it. “Slices” keeps the pitch at any tempo; “Resample” speeds the whole loop up or down like a record.'));
  }


  /* ---------------- EQ-7 editor ---------------- */
  function eq7Editor(f, W, stripIdx, slot) {
    const p = f.params, commit = () => app.commit('mixer');
    const live = () => app.engine.graph.strips[stripIdx]?.slots[slot]?.fx;
    const cv = h('canvas', { class: 'eq7-cv' });
    const F0 = 20, F1 = 20000, GMAX = 18, PAD = { l: 34, r: 10, t: 22, b: 20 };
    let spec = true, sel = 3, dragI = -1, raf = 0;
    const geo = () => { const r = cv.getBoundingClientRect(); return { r, w: r.width - PAD.l - PAD.r, hh: r.height - PAD.t - PAD.b }; };
    const fx2x = (fr, w) => PAD.l + Math.log(fr / F0) / Math.log(F1 / F0) * w;
    const x2f = (x, w) => F0 * Math.pow(F1 / F0, Math.max(0, Math.min(1, (x - PAD.l) / w)));
    const g2y = (g, hh) => PAD.t + (1 - (g + GMAX) / (2 * GMAX)) * hh;
    const y2g = (y, hh) => Math.max(-GMAX, Math.min(GMAX, (1 - (y - PAD.t) / hh) * 2 * GMAX - GMAX));
    const usesGain = n => { const t = p['t' + n] | 0; return t === 1 || t === 2 || t === 5; };
    const nodeY = (n, hh) => usesGain(n) ? g2y(p['g' + n], hh) : g2y(0, hh);
    const set = (k, v) => { p[k] = v; app.touch('param'); syncCtl(); };
    const N = 260, freqs = new Float32Array(N); for (let i = 0; i < N; i++) freqs[i] = F0 * Math.pow(F1 / F0, i / (N - 1));
    let specBuf = null;
    function draw() {
      const { c, w: W2, h: H2 } = fitCanvas(cv), w = W2 - PAD.l - PAD.r, hh = H2 - PAD.t - PAD.b, fx = live();
      const bg = c.createLinearGradient(0, PAD.t, 0, PAD.t + hh); bg.addColorStop(0, '#1d1830'); bg.addColorStop(1, '#120f1d');
      c.fillStyle = '#100d18'; c.fillRect(0, 0, W2, H2); c.fillStyle = bg; c.fillRect(PAD.l, PAD.t, w, hh);
      // spectrum
      if (spec && fx?.an && app.engine.ctx) {
        const an = fx.an, bins = an.frequencyBinCount; if (!specBuf || specBuf.length !== bins) specBuf = new Float32Array(bins);
        an.getFloatFrequencyData(specBuf); const ny = app.engine.ctx.sampleRate / 2;
        for (let x = 0; x < w; x += 2) {
          const fa = x2f(PAD.l + x, w), fb = x2f(PAD.l + x + 2, w); let m = -140;
          for (let b = Math.floor(fa / ny * bins); b <= Math.min(bins - 1, Math.ceil(fb / ny * bins)); b++) m = Math.max(m, specBuf[b]);
          const lvl = Math.max(0, Math.min(1, (m + 95) / 75)); if (lvl <= 0) continue;
          c.fillStyle = `hsla(${280 - lvl * 260}, 90%, ${18 + lvl * 42}%, ${0.25 + lvl * 0.6})`; c.fillRect(PAD.l + x, PAD.t, 2, hh);
        }
      }
      // grid
      c.font = '10px system-ui'; c.textAlign = 'center';
      for (const fr of [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000]) { const x = fx2x(fr, w); c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(x, PAD.t, 1, hh); c.fillStyle = '#8b96a3'; c.fillText(fr >= 1000 ? fr / 1000 + 'k' : fr, x, H2 - 6); }
      c.textAlign = 'right';
      for (const g of [-18, -12, -6, 0, 6, 12, 18]) { const y = g2y(g, hh); c.fillStyle = g === 0 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.06)'; c.fillRect(PAD.l, y, w, 1); c.fillStyle = '#8b96a3'; c.fillText((g > 0 ? '+' : '') + g, PAD.l - 5, y + 3); }
      c.textAlign = 'left';
      const zones = [['SUB', 20, 60], ['LOW', 60, 250], ['LOW MID', 250, 800], ['MID', 800, 2500], ['HIGH MID', 2500, 6000], ['AIR', 6000, 20000]];
      for (const [nm, a, b] of zones) { const xa = fx2x(a, w), xb = fx2x(b, w); c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(xa + 1, 3, xb - xa - 2, 14); c.fillStyle = '#9aa4b1'; c.font = '9px system-ui'; c.textAlign = 'center'; c.fillText(nm, (xa + xb) / 2, 13); }
      c.textAlign = 'left';
      if (!fx) return;
      // selected band's own curve (filled), then total curve
      const yOf = m => g2y(Math.max(-GMAX, Math.min(GMAX, 20 * Math.log10(m + 1e-9))), hh);
      if (p['on' + (sel + 1)]) {
        const mb = fx.response(freqs, sel); c.fillStyle = EQ7_COLORS[sel] + '33'; c.beginPath(); c.moveTo(PAD.l, g2y(0, hh));
        for (let i = 0; i < N; i++) c.lineTo(PAD.l + i / (N - 1) * w, yOf(mb[i])); c.lineTo(PAD.l + w, g2y(0, hh)); c.fill();
      }
      const mt = fx.response(freqs); c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath();
      for (let i = 0; i < N; i++) { const x = PAD.l + i / (N - 1) * w, y = yOf(mt[i]); i ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
      for (let i = 0; i < 7; i++) {
        const n = i + 1, x = fx2x(p['f' + n], w), y = nodeY(n, hh), on = !!p['on' + n];
        c.beginPath(); c.arc(x, y, i === sel ? 10 : 8.5, 0, 7); c.fillStyle = on ? EQ7_COLORS[i] + (i === sel ? 'ee' : '99') : 'rgba(80,85,95,.6)'; c.fill();
        c.lineWidth = i === sel ? 2 : 1; c.strokeStyle = on ? '#fff' : '#666'; c.stroke();
        c.fillStyle = '#120f1d'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.fillText(String(n), x, y + 3.5); c.textAlign = 'left';
      }
    }
    // Repaint only when something changed, or ~30 fps while audio plays for the spectrum.
    let eqDirty = true, fcount = 0, eqRun = false; const markEq = () => { eqDirty = true; if (!eqRun && cv.isConnected) { eqRun = true; requestAnimationFrame(loop); } }; const offEq = app.on('change', markEq); new ResizeObserver(markEq).observe(cv);
    const offT = app.on('transport', markEq);
    const loop = () => { if (!cv.isConnected) { offEq(); offT(); eqRun = false; return; } const live = spec && (app.engine.playing || app.engine.pvInfo); if (!eqDirty && !live) { eqRun = false; return; } raf = requestAnimationFrame(loop); if (document.hidden || (fcount++ & 1)) return; eqDirty = false; draw(); };
    const hit = (x, y) => { const { w, hh } = geo(); let best = -1, bd = 14; for (let i = 0; i < 7; i++) { const d = Math.hypot(fx2x(p['f' + (i + 1)], w) - x, nodeY(i + 1, hh) - y); if (d < bd) { bd = d; best = i; } } return best; };
    const fmtF = v => v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' kHz' : Math.round(v) + ' Hz';
    const tip = i => { const n = i + 1; hint(`Band ${n} · ${EQ7_TYPES[p['t' + n] | 0][0]} · ${fmtF(p['f' + n])}` + (usesGain(n) ? ` · ${p['g' + n] > 0 ? '+' : ''}${p['g' + n].toFixed(1)} dB` : '') + ` · width ${p['q' + n].toFixed(2)}`); };
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      const { r } = geo(), x = e.clientX - r.left, y = e.clientY - r.top, i = hit(x, y);
      if (i < 0) return; sel = i; renderBands();
      if (e.button === 2) { bandMenu(i, e); return; }
      if (!p['on' + (i + 1)]) set('on' + (i + 1), 1);
      dragI = i; cv.setPointerCapture(e.pointerId); tip(i);
    });
    cv.addEventListener('pointermove', e => {
      const { r, w, hh } = geo(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (dragI < 0) { const i = hit(x, y); cv.style.cursor = i >= 0 ? 'move' : 'default'; if (i >= 0) tip(i); return; } markEq();
      const n = dragI + 1; p['f' + n] = Math.round(x2f(x, w) * 10) / 10; if (usesGain(n)) p['g' + n] = Math.round(y2g(y, hh) * 10) / 10;
      app.touch('param'); syncCtl(); tip(dragI);
    });
    cv.addEventListener('pointerup', () => { if (dragI >= 0) { dragI = -1; commit(); } });
    cv.addEventListener('dblclick', e => { const { r } = geo(), i = hit(e.clientX - r.left, e.clientY - r.top); if (i >= 0) { const n = i + 1; if (usesGain(n) && p['g' + n] !== 0) set('g' + n, 0); else set('on' + n, p['on' + n] ? 0 : 1); commit(); } });
    cv.addEventListener('wheel', e => { const { r } = geo(), i = hit(e.clientX - r.left, e.clientY - r.top); const k = 'q' + ((i >= 0 ? i : sel) + 1); e.preventDefault(); p[k] = Math.max(0.1, Math.min(18, p[k] * (e.deltaY < 0 ? 1.1 : 0.9))); app.touch('param'); syncCtl(); tip(i >= 0 ? i : sel); clearTimeout(cv._w); cv._w = setTimeout(commit, 400); }, { passive: false });
    function bandMenu(i, e) {
      const n = i + 1;
      popup(e.clientX, e.clientY, [{ title: 'Band ' + n }, ...EQ7_TYPES.map(([l, v]) => ({ label: l, checked: (p['t' + n] | 0) === v, fn: () => { set('t' + n, v); if (!p['on' + n]) set('on' + n, 1); commit(); renderBands(); } })), '-',
        { label: (p['s' + n] | 0) ? 'Slope: 24 dB/oct ✓' : 'Slope: 12 dB/oct ✓', fn: () => { set('s' + n, (p['s' + n] | 0) ? 0 : 1); commit(); } },
        { label: p['on' + n] ? 'Disable band' : 'Enable band', fn: () => { set('on' + n, p['on' + n] ? 0 : 1); commit(); renderBands(); } },
        { label: 'Reset band', fn: () => { set('g' + n, 0); set('q' + n, (p['t' + n] | 0) === 2 ? 1 : 0.7); commit(); renderBands(); } }]);
    }
    // per-band controls
    const bandsEl = h('div', { class: 'eq7-bands' }); let ctls = [];
    function renderBands() {
      ctls = [];
      bandsEl.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
        const n = i + 1, col = EQ7_COLORS[i];
        const onB = h('button', { class: 'eq7-on' + (p['on' + n] ? ' on' : ''), style: { '--c': col } }, String(n)); onB.onclick = () => { set('on' + n, p['on' + n] ? 0 : 1); commit(); renderBands(); };
        const typ = select(EQ7_TYPES, p['t' + n] | 0, v => { set('t' + n, +v); if (!p['on' + n]) set('on' + n, 1); commit(); renderBands(); }, 'sm');
        const kf = knob({ label: 'Freq', min: 20, max: 20000, curve: 'log', unit: 'Hz', def: FX_DEFS.eq7.params.find(d => d.k === 'f' + n).def, value: p['f' + n], size: 28, onInput: v => set('f' + n, v), onCommit: commit });
        const kg = knob({ label: 'Gain', min: -18, max: 18, unit: 'dB', def: 0, value: p['g' + n], size: 28, onInput: v => set('g' + n, v), onCommit: commit });
        const kq = knob({ label: 'Width', min: 0.1, max: 18, curve: 'log', def: (p['t' + n] | 0) === 2 ? 1 : 0.7, value: p['q' + n], size: 28, onInput: v => set('q' + n, v), onCommit: commit });
        ctls.push({ n, kf, kg, kq });
        const col1 = h('div', { class: 'eq7-band' + (i === sel ? ' sel' : '') + (p['on' + n] ? '' : ' off'), style: { '--c': col } }, h('div', { class: 'eq7-bh' }, onB, typ), h('div', { class: 'eq7-k' }, kf, usesGain(n) ? kg : h('div', { class: 'kspace eq7-ks' }), kq));
        col1.addEventListener('pointerdown', () => { if (sel !== i) { sel = i; bandsEl.querySelectorAll('.eq7-band').forEach((b, j) => b.classList.toggle('sel', j === i)); } });
        return col1;
      }));
    }
    function syncCtl() { for (const c of ctls) { c.kf.set(p['f' + c.n]); c.kg.set(p['g' + c.n]); c.kq.set(p['q' + c.n]); } }
    renderBands();
    const onB = toggle(f.on === false ? 'Bypassed' : 'On', f.on !== false, v => { f.on = v; onB.textContent = v ? 'On' : 'Bypassed'; commit(); });
    const specT = toggle('Spectrum', true, v => { spec = v; markEq(); });
    const out = knob({ label: 'Output', min: -18, max: 12, unit: 'dB', def: 0, value: p.out ?? 0, size: 28, onInput: v => set('out', v), onCommit: commit });
    const flat = h('button', { class: 'btn sm', onclick: () => { for (let n = 1; n <= 7; n++) p['g' + n] = 0; app.touch('param'); syncCtl(); commit(); } }, 'Flatten');
    markEq();
    return h('div', { class: 'plug-body eq7' },
      h('div', { class: 'plug-bar' }, h('b', { class: 'brand eq7-b' }, 'EQ-7'), onB, specT, flat, h('span', { class: 'fx-tip' }, 'Drag a numbered node · wheel = width · right-click = shape · double-click = reset/toggle'), h('div', { style: { marginLeft: 'auto' } }, out)),
      cv, bandsEl);
  }

  /* ---------------- Waveshaper curve editor ---------------- */
  /* ---------------- Groove Warp ---------------- */
  function warpEditor(f, W) {
    const p = f.params, commit = () => app.commit('mixer');
    let mode = 'T', snapB = 0.25, dragI = -1, phX = null;
    const pts = () => mode === 'T' ? p.tpts : p.vpts, len = () => (mode === 'T' ? p.tlen : p.vlen) || 4;
    const yMax = () => mode === 'T' ? len() * 2 : 1;
    const cv = h('canvas', { class: 'wp-cv' }), PAD = { l: 30, r: 8, t: 8, b: 18 };
    const geo = () => { const r = cv.getBoundingClientRect(); return { r, w: r.width - PAD.l - PAD.r, hh: r.height - PAD.t - PAD.b }; };
    const X = (x, w) => PAD.l + x * w, Y = (y, hh) => PAD.t + (mode === 'T' ? y / yMax() : 1 - y) * hh;
    const fromXY = (px, py, w, hh, free) => {
      let x = Math.max(0, Math.min(1, (px - PAD.l) / w)), y = (py - PAD.t) / hh; y = Math.max(0, Math.min(1, y)); y = mode === 'T' ? y * yMax() : 1 - y;
      if (!free && snapB) { const sx = snapB / len(); x = Math.round(x / sx) * sx; if (mode === 'T') y = Math.round(y / snapB) * snapB; else y = Math.round(y * 16) / 16; }
      return [Math.round(x * 10000) / 10000, Math.round(y * 10000) / 10000];
    };
    function draw() {
      const { c, w: W2, h: H2 } = fitCanvas(cv), w = W2 - PAD.l - PAD.r, hh = H2 - PAD.t - PAD.b, L = len(), col = mode === 'T' ? '#b6ff6a' : '#ffb347';
      c.fillStyle = '#1d2a2c'; c.fillRect(0, 0, W2, H2); c.fillStyle = mode === 'T' ? '#243a3d' : '#3a3024'; c.fillRect(PAD.l, PAD.t, w, hh);
      // grid: snap lines, beats, labels
      const gs = snapB || 0.25; c.font = '10px system-ui';
      for (let b = 0; b <= L + 1e-9; b += gs) { const x = X(b / L, w); c.fillStyle = Math.abs(b - Math.round(b)) < 1e-6 ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.05)'; c.fillRect(Math.round(x), PAD.t, 1, hh); }
      if (mode === 'T') for (let y = 1; y < yMax(); y++) { const yy = Y(y, hh); c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(PAD.l, Math.round(yy), w, 1); c.fillStyle = '#7f9a9c'; c.fillText('-' + y, 4, yy + 3); }
      else for (const y of [0.25, 0.5, 0.75]) { const yy = Y(y, hh); c.fillStyle = 'rgba(255,255,255,.08)'; c.fillRect(PAD.l, Math.round(yy), w, 1); c.fillStyle = '#9a8f7c'; c.fillText(Math.round(y * 100) + '%', 2, yy + 3); }
      c.fillStyle = '#7f9a9c'; for (let b = 0; b < L; b++) c.fillText(String(b + 1), X(b / L, w) + 3, H2 - 5);
      if (mode === 'T') { c.strokeStyle = 'rgba(255,255,255,.25)'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(X(0, w), Y(0, hh)); c.lineTo(X(1, w), Y(L, hh)); c.stroke(); c.setLineDash([]); }
      const P = pts();
      if (mode === 'V') { c.fillStyle = 'rgba(255,179,71,.18)'; c.beginPath(); c.moveTo(X(0, w), Y(0, hh)); for (const [x, y] of P) c.lineTo(X(x, w), Y(y, hh)); c.lineTo(X(1, w), Y(0, hh)); c.fill(); }
      c.strokeStyle = col; c.lineWidth = 2; c.beginPath(); P.forEach(([x, y], i) => { const xx = X(x, w), yy = Y(y, hh); i ? c.lineTo(xx, yy) : c.moveTo(xx, yy); }); c.stroke();
      if (P.length <= 120) for (const [x, y] of P) { c.beginPath(); c.arc(X(x, w), Y(y, hh), 3.5, 0, 7); c.fillStyle = col; c.fill(); c.strokeStyle = '#132022'; c.lineWidth = 1; c.stroke(); }
      c.fillStyle = col; c.font = '600 11px system-ui'; c.fillText((mode === 'T' ? 'Time: ' : 'Volume: ') + slotName(), PAD.l + 6, PAD.t + 14);
    }
    const slotName = () => { const b = WARP_BANKS[p.bank | 0], s = mode === 'T' ? b.time[p.ts | 0] : b.vol[p.vs | 0]; return (s?.name || 'Custom') + (edited[mode] ? ' (edited)' : ''); };
    const edited = { T: false, V: false };
    const changed = () => { app.touch('param'); draw(); };
    // pointer editing: drag points, click empty space to add, right-click to delete, Shift = no snap
    const hit = (px, py) => { const { w, hh } = geo(); let best = -1, bd = 9; pts().forEach(([x, y], i) => { const d = Math.hypot(X(x, w) - px, Y(y, hh) - py); if (d < bd) { bd = d; best = i; } }); return best; };
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      const { r, w, hh } = geo(), px = e.clientX - r.left, py = e.clientY - r.top, P = pts(); let i = hit(px, py);
      if (e.button === 2) { if (i > 0 && i < P.length - 1) { P.splice(i, 1); edited[mode] = true; changed(); commit(); } return; }
      if (i < 0) { const [x, y] = fromXY(px, py, w, hh, e.shiftKey); i = P.findIndex(q => q[0] > x); if (i < 0) i = P.length - 1; P.splice(i, 0, [x, y]); edited[mode] = true; changed(); }
      dragI = i; cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove', e => {
      const { r, w, hh } = geo(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (dragI < 0) { cv.style.cursor = hit(px, py) >= 0 ? 'move' : 'crosshair'; return; }
      const P = pts(), [x, y] = fromXY(px, py, w, hh, e.shiftKey), lo = dragI === 0 ? 0 : P[dragI - 1][0], hi = dragI === P.length - 1 ? 1 : P[dragI + 1][0];
      P[dragI] = [dragI === 0 ? 0 : dragI === P.length - 1 ? 1 : Math.max(lo, Math.min(hi, x)), y]; edited[mode] = true;
      hint(mode === 'T' ? `Beat ${(P[dragI][0] * len() + 1).toFixed(2)} · ${y ? '-' + y.toFixed(3) + ' beats' : 'normal'}` : `Beat ${(P[dragI][0] * len() + 1).toFixed(2)} · ${Math.round(y * 100)}%`); changed();
    });
    cv.addEventListener('pointerup', () => { if (dragI >= 0) { dragI = -1; commit(); } });
    // slot grids + banks
    const tGrid = h('div', { class: 'wp-grid' }), vGrid = h('div', { class: 'wp-grid' }), banks = h('div', { class: 'wp-banks' });
    function loadSlot(kind, i) {
      const s = WARP_BANKS[p.bank | 0][kind === 'T' ? 'time' : 'vol'][i]; if (!s) return;
      if (kind === 'T') { p.ts = i; p.tpts = s.pts.map(q => [...q]); p.tlen = s.len; } else { p.vs = i; p.vpts = s.pts.map(q => [...q]); p.vlen = s.len; }
      edited[kind] = false; mode = kind; renderGrids(); syncMode(); changed(); commit();
    }
    function renderGrids() {
      const b = WARP_BANKS[p.bank | 0];
      banks.replaceChildren(...WARP_BANKS.map((bk, i) => { const el = h('button', { class: 'wp-bank' + (i === (p.bank | 0) ? ' on' : '') }, (i + 1) + ' ' + bk.name); el.onclick = () => { p.bank = i; renderGrids(); commit(); }; return el; }));
      tGrid.replaceChildren(...b.time.map((s, i) => { const el = h('button', { class: 'wp-slot t' + (i === (p.ts | 0) ? ' on' : '') }, s.name); el.onclick = () => loadSlot('T', i); return el; }));
      vGrid.replaceChildren(...b.vol.map((s, i) => { const el = h('button', { class: 'wp-slot v' + (i === (p.vs | 0) ? ' on' : '') }, s.name); el.onclick = () => loadSlot('V', i); return el; }));
    }
    renderGrids();
    const mT = h('button', { class: 'wp-mode t' }, '⏱ Time'), mV = h('button', { class: 'wp-mode v' }, '◢ Volume');
    const syncMode = () => { mT.classList.toggle('on', mode === 'T'); mV.classList.toggle('on', mode === 'V'); lenSel.value = String(len()); };
    mT.onclick = () => { mode = 'T'; syncMode(); draw(); }; mV.onclick = () => { mode = 'V'; syncMode(); draw(); };
    const snapSel = select([['Snap: off', 0], ['1/16 beat', 1 / 16], ['1/12', 1 / 12], ['1/8 beat', 0.125], ['1/6', 1 / 6], ['1/4 beat', 0.25], ['1/3', 1 / 3], ['1/2 beat', 0.5], ['1 beat', 1]], 0.25, v => { snapB = +v; draw(); }, 'sm');
    const lenSel = select([['1 beat', 1], ['2 beats', 2], ['1 bar', 4], ['2 bars', 8]], len(), v => { if (mode === 'T') p.tlen = +v; else p.vlen = +v; changed(); commit(); }, 'sm');
    const reset = h('button', { class: 'btn sm', onclick: () => { if (mode === 'T') p.tpts = [[0, 0], [1, 0]]; else p.vpts = [[0, 1], [1, 1]]; edited[mode] = true; changed(); commit(); } }, 'Clear');
    syncMode();
    const K = (k, label, min, max, unit, curve) => knob({ label, min, max, def: FX_DEFS.warp.params.find(d => d.k === k).def, value: p[k], unit, curve, size: 34, onInput: v => { p[k] = v; app.touch('param'); }, onCommit: commit });
    const mix = knob({ label: 'Mix', min: 0, max: 1, def: 1, value: f.mix ?? 1, unit: '%', size: 34, onInput: v => { f.mix = v; app.touch('param'); }, onCommit: commit });
    const onB = toggle(f.on === false ? 'Bypassed' : 'On', f.on !== false, v => { f.on = v; onB.textContent = v ? 'On' : 'Bypassed'; commit(); });
    // playhead while the song plays
    const ph = h('div', { class: 'phl wp-ph', hidden: true }), wrap = h('div', { class: 'wp-cvwrap' }, cv, ph);
    let run = false; const tick = () => {
      if (!cv.isConnected) { run = false; return; } const pos = app.engine.pos(); if (!pos) { ph.hidden = true; run = false; return; }
      const { w } = geo(), beat = pos.tick / 96, x = Math.round(X((beat % len()) / len(), w)); if (x !== phX) { phX = x; ph.hidden = false; ph.style.transform = `translateX(${x}px)`; }
      requestAnimationFrame(tick);
    };
    const offT = app.on('transport', () => { if (!cv.isConnected) { offT(); return; } if (!run && app.engine.playing) { run = true; requestAnimationFrame(tick); } });
    if (app.engine.playing) { run = true; requestAnimationFrame(tick); }
    requestAnimationFrame(draw); W.onResize(draw);
    return h('div', { class: 'plug-body wp' },
      h('div', { class: 'wp-left' },
        h('div', { class: 'plug-bar' }, h('b', { class: 'brand wp-b' }, 'GROOVE WARP'), onB),
        banks, h('div', { class: 'wp-lbl t' }, 'Time'), tGrid, h('div', { class: 'wp-lbl v' }, 'Volume'), vGrid,
        h('div', { class: 'wp-knobs' }, K('xf', 'Smooth', 0.5, 30, 'ms', 'log'), K('att', 'Attack', 0.2, 50, 'ms', 'log'), K('rel', 'Release', 0.2, 200, 'ms', 'log'), mix)),
      h('div', { class: 'wp-right' },
        h('div', { class: 'plug-bar' }, mT, mV, snapSel, lenSel, reset),
        wrap, h('div', { class: 'fx-tip' }, 'Click to add a point · drag to move (Shift = no snap) · right-click deletes. Time: flat = normal, steps down = repeat, dashed diagonal = freeze, steeper = reverse. Plays in sync with the song.')));
  }

  function shaperEditor(f, W) {
    const p = f.params, commit = () => app.commit('mixer');
    if (!Array.isArray(p.pts) || p.pts.length < 2) p.pts = SHAPER_DEFAULT.map(x => [...x]);
    const set = pts => { p.pts = pts; app.touch('param'); draw(); };
    const cv = h('canvas', { class: 'ws-cv' });
    const PAD = 10;
    const geo = () => { const r = cv.getBoundingClientRect(); return { r, w: r.width - PAD * 2, hh: r.height - PAD * 2 }; };
    const toPx = (x, y) => { const { w, hh } = geo(); return [PAD + x * w, PAD + (1 - y) * hh]; };
    const fromPx = (px, py) => { const { w, hh } = geo(); return [Math.max(0, Math.min(1, (px - PAD) / w)), Math.max(0, Math.min(1, 1 - (py - PAD) / hh))]; };
    const midOf = j => { const a = p.pts[j], b = p.pts[j + 1], x = (a[0] + b[0]) / 2; return [x, evalCurve(p.pts, x)]; };
    function draw() {
      const { c, w: W2, h: H2 } = fitCanvas(cv), w = W2 - PAD * 2, hh = H2 - PAD * 2;
      c.fillStyle = '#152029'; c.fillRect(0, 0, W2, H2);
      c.strokeStyle = 'rgba(255,255,255,.06)'; c.lineWidth = 1;
      for (let i = 1; i < 16; i++) { const x = PAD + w * i / 16, y = PAD + hh * i / 16; c.beginPath(); c.moveTo(x, PAD); c.lineTo(x, PAD + hh); c.moveTo(PAD, y); c.lineTo(PAD + w, y); c.stroke(); }
      c.strokeStyle = 'rgba(255,255,255,.16)';
      for (let i = 1; i < 4; i++) { const x = PAD + w * i / 4, y = PAD + hh * i / 4; c.beginPath(); c.moveTo(x, PAD); c.lineTo(x, PAD + hh); c.moveTo(PAD, y); c.lineTo(PAD + w, y); c.stroke(); }
      c.strokeStyle = 'rgba(255,255,255,.12)'; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(PAD, PAD + hh); c.lineTo(PAD + w, PAD); c.stroke(); c.setLineDash([]);
      c.strokeStyle = '#ffb766'; c.lineWidth = 2.2; c.beginPath();
      for (let i = 0; i <= w; i++) { const u = i / w, y = evalCurve(p.pts, u), [px, py] = toPx(u, y); i ? c.lineTo(px, py) : c.moveTo(px, py); }
      c.stroke();
      c.lineWidth = 1.5;
      for (let j = 0; j < p.pts.length - 1; j++) { if (p.pts[j + 1][0] - p.pts[j][0] < 0.03) continue; const [mx, my] = toPx(...midOf(j)); c.strokeStyle = Math.abs(p.pts[j][2] || 0) > 0.01 ? '#7dffa1' : 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(mx, my, 4, 0, 7); c.stroke(); }
      for (const pt of p.pts) { const [px, py] = toPx(pt[0], pt[1]); c.fillStyle = '#fff'; c.fillRect(px - 3.5, py - 3.5, 7, 7); c.strokeStyle = '#ff9a3c'; c.strokeRect(px - 3.5, py - 3.5, 7, 7); }
      c.fillStyle = 'rgba(255,255,255,.4)'; c.font = '10px system-ui'; c.fillText(p.uni ? 'unipolar' : 'bipolar', PAD + 4, PAD + 12);
    }
    const hitPoint = (px, py) => p.pts.findIndex(pt => { const [x, y] = toPx(pt[0], pt[1]); return Math.abs(x - px) < 8 && Math.abs(y - py) < 8; });
    const hitMid = (px, py) => { for (let j = 0; j < p.pts.length - 1; j++) { if (p.pts[j + 1][0] - p.pts[j][0] < 0.03) continue; const [x, y] = toPx(...midOf(j)); if (Math.abs(x - px) < 8 && Math.abs(y - py) < 8) return j; } return -1; };
    const clone = () => p.pts.map(x => [...x]);
    function addPoint(px, py) {
      const [x, y] = fromPx(px, py), pts = clone(); let j = pts.findIndex(q => q[0] > x); if (j <= 0) return;
      pts.splice(j, 0, [x, y, 0]); set(pts); commit();
    }
    let drag = null;
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      const { r } = geo(), px = e.clientX - r.left, py = e.clientY - r.top, i = hitPoint(px, py);
      if (e.button === 2) { if (i > 0 && i < p.pts.length - 1) { const pts = clone(); pts.splice(i, 1); set(pts); commit(); } else if (i < 0) addPoint(px, py); return; }
      cv.setPointerCapture(e.pointerId);
      if (i >= 0) { drag = { mode: 'pt', i }; return; }
      const j = hitMid(px, py); if (j >= 0) { drag = { mode: 'ten', j, y0: e.clientY, k0: p.pts[j][2] || 0 }; return; }
    });
    cv.addEventListener('dblclick', e => { const { r } = geo(); const px = e.clientX - r.left, py = e.clientY - r.top; if (hitPoint(px, py) < 0 && hitMid(px, py) < 0) addPoint(px, py); });
    cv.addEventListener('pointermove', e => {
      const { r } = geo(), px = e.clientX - r.left, py = e.clientY - r.top;
      if (!drag) { cv.style.cursor = hitPoint(px, py) >= 0 ? 'move' : hitMid(px, py) >= 0 ? 'ns-resize' : 'crosshair'; return; }
      const pts = clone();
      if (drag.mode === 'pt') {
        let [x, y] = fromPx(px, py); const i = drag.i, last = pts.length - 1;
        if (i === 0) x = 0; else if (i === last) x = 1; else x = Math.max(pts[i - 1][0] + 0.002, Math.min(pts[i + 1][0] - 0.002, x));
        if (!e.shiftKey) { const g = 1 / 32; if (Math.abs(x / g - Math.round(x / g)) < 0.2 && i > 0 && i < last) x = Math.round(x / g) * g; }
        pts[i][0] = x; pts[i][1] = y; hint(`In ${(x * 2 - 1).toFixed(2)} → out ${(y * 2 - 1).toFixed(2)}`);
      } else { pts[drag.j][2] = Math.max(-1, Math.min(1, drag.k0 + (drag.y0 - e.clientY) / 120 * (pts[drag.j + 1][1] >= pts[drag.j][1] ? -1 : 1))); hint('Tension ' + Math.round(pts[drag.j][2] * 100) + '%'); }
      set(pts);
    });
    cv.addEventListener('pointerup', () => { if (drag) { drag = null; commit(); } });
    new ResizeObserver(draw).observe(cv);
    const curveSel = select([['Preset curves…', ''], ...Object.keys(SHAPER_CURVES).map(k => [k, k])], '', v => { if (!v) return; set(SHAPER_CURVES[v]()); commit(); curveSel.value = ''; }, 'sm');
    const K = (k, label, min, max, unit, def) => knob({ label, min, max, def, value: p[k] ?? def, unit, size: 40, onInput: v => { p[k] = v; app.touch('param'); }, onCommit: commit });
    const uniT = toggle('Unipolar', !!p.uni, v => { p.uni = v ? 1 : 0; app.touch('param'); commit(); draw(); }, 'Unipolar: the curve shapes the signal’s size and is mirrored for the negative half');
    const cenT = toggle('Center', p.center !== 0, v => { p.center = v ? 1 : 0; app.touch('param'); commit(); }, 'Remove the DC offset that asymmetric curves create');
    const osSel = select([['Off', 0], ['2x', 1], ['4x', 2]], p.os ?? 2, v => { p.os = +v; app.touch('param'); commit(); }, 'sm');
    const onB = toggle(f.on === false ? 'Bypassed' : 'On', f.on !== false, v => { f.on = v; onB.textContent = v ? 'On' : 'Bypassed'; commit(); });
    return h('div', { class: 'plug-body ws' },
      h('div', { class: 'plug-bar' }, h('b', { class: 'brand' }, 'WAVESHAPER'), onB, curveSel, h('button', { class: 'btn sm', onclick: () => { set(SHAPER_DEFAULT.map(x => [...x])); commit(); } }, 'Reset')),
      cv,
      h('div', { class: 'ws-ctl' }, K('pre', 'Pre', -24, 24, 'dB', 0), K('mix', 'Mix', 0, 1, '%', 1), K('post', 'Post', -24, 12, 'dB', 0),
        h('div', { class: 'ws-opts' }, h('div', { class: 'ws-row' }, h('span', { class: 'wlbl' }, 'Oversample'), osSel), h('div', { class: 'ws-row' }, uniT, cenT))),
      h('div', { class: 'fx-tip' }, 'Drag the square points · double-click or right-click empty space to add a point · right-click a point to remove it · drag the round handles to bend a segment · hold Shift to move freely'));
  }

  /* ---------------- user presets (localStorage) ---------------- */
  function userPresets(kind) { try { return JSON.parse(localStorage.getItem('bf_presets_' + kind)) || []; } catch { return []; } }
  function saveUserPreset(kind, name, p) { const a = userPresets(kind).filter(x => x.name !== name); a.push({ name, p }); try { localStorage.setItem('bf_presets_' + kind, JSON.stringify(a)); } catch { /* */ } }

  return { openChannel, openFx };
}
