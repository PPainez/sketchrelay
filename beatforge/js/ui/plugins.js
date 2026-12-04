// plugins.js — instrument editors (Sampler, Audio clip, Wavecraft, Zenith) and effect editors.
import { h, knob, numbox, select, toggle, fitCanvas, drawWave, dragData, hasFiles, noteName, askText, toast, hint } from '../util.js';
import { win, getWin } from './windows.js';
import { FX_DEFS, SYNC } from '../fx.js';
import { WC_PRESETS, ZEN_TONES, ZEN_WAVES, zenParams, INST_NAMES } from '../instruments.js';
import { WT_NAMES, WT_F, buildTable } from '../wt.js';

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
      knob({ label: 'Vol', min: 0, max: 1.25, def: 0.78, value: ch.vol, unit: '%', size: 26, onInput: v => { ch.vol = v; touch(); }, onCommit: commit }),
      knob({ label: 'Pan', min: -1, max: 1, def: 0, value: ch.pan, unit: 'pan', size: 26, onInput: v => { ch.pan = v; touch(); }, onCommit: commit }),
      knob({ label: 'Pitch', min: -24, max: 24, def: 0, step: 1, value: ch.pitch, unit: 'st', size: 26, onInput: v => { ch.pitch = v; touch(); }, onCommit: commit }),
      h('div', { class: 'kctl' }, numbox({ value: ch.mixer, min: 0, max: app.p.mixer.length - 1, title: 'Mixer track', fmt: v => v === 0 ? 'Master' : 'Insert ' + v, onCommit: v => { ch.mixer = v; commit(); } }), h('div', { class: 'kl' }, 'Mixer')),
      h('button', { class: 'btn sm', onclick: () => app.openPiano(ch.id) }, 'Piano roll'));
  }

  /* ---------------- channel windows ---------------- */
  function openChannel(id) {
    const ch = app.chan(id); if (!ch) return;
    const wid = 'ch:' + id; let W = getWin(wid);
    const size = { wavecraft: [900, 560], zenith: [900, 560], sampler: [640, 400], audioclip: [560, 300] }[ch.type] || [600, 400];
    if (!W) {
      W = win(wid, ch.name, { temp: true, def: { x: 120 + Math.random() * 60, y: 40 + Math.random() * 40, w: size[0], h: size[1] }, minW: 420, minH: 240 });
      W.body.classList.add('plug');
      W.render = () => {
        const c = app.chan(id); if (!c) { W.close(); return; }
        W.setTitle(c.name + ' — ' + INST_NAMES[c.type]);
        const body = c.type === 'wavecraft' ? wavecraft(c, W) : c.type === 'zenith' ? zenith(c, W) : sampler(c, W);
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
      drawWave(c, s.buffer, 0, 6, w, H - 12, ch.color, p.reverse ? 1 : 0, p.reverse ? 0 : 1);
      if (p.reverse) { c.save(); c.translate(w, 0); c.scale(-1, 1); c.clearRect(0, 0, w, H); c.fillStyle = '#15191d'; c.fillRect(0, 0, w, H); drawWave(c, s.buffer, 0, 6, w, H - 12, ch.color); c.restore(); }
      const x = (p.start || 0) * w; c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(0, 0, x, H); c.fillStyle = '#7dffa1'; c.fillRect(x, 0, 2, H);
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
        sect('PLAYBACK', h('div', { class: 'kctl selctl' }, rootSel, h('div', { class: 'kl' }, 'Root note')), ctl(['keytrack', 'Key track', 'tog'], p, touch, commit), ctl(['oneshot', 'One-shot', 'tog'], p, touch, commit), ctl(['reverse', 'Reverse', 'tog'], p, () => { touch(); drawW(); }, commit), ctl(['semi', 'Semi', -24, 24, 'st', 'lin', 1], p, touch, commit), ctl(['fine', 'Fine', -100, 100, 'ct', 'lin', 1], p, touch, commit), ctl(['choke', 'Choke grp', 0, 8, '', 'lin', 1], p, touch, commit)),
        sect('ENVELOPE', ctl(['attack', 'Attack', 0.001, 2, 's', 'log'], p, touch, commit), ctl(['decay', 'Decay', 0, 5, 's', 'pow2'], p, touch, commit), ctl(['sustain', 'Sustain', 0, 1, '%'], p, touch, commit), ctl(['release', 'Release', 0.003, 5, 's', 'log'], p, touch, commit)),
        sect('TONE', ctl(['cutoff', 'Cutoff', 40, 20000, 'Hz', 'log'], p, touch, commit), ctl(['res', 'Reso', 0.3, 12, '', 'log'], p, touch, commit), ctl(['gain', 'Gain', 0, 2, '%'], p, touch, commit))),
      h('div', { class: 'fx-tip' }, 'Drag in the waveform to set the start point · double-click to preview · drop a new sound on the waveform to replace it. One-shot plays the whole sample; turn it off to let note length and release shape it (good for 808s).'));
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
        sect('OSC', S('on', 'On', 'tog'), S('wave', 'Wave', 'sel', ZEN_WAVES.map((n, j) => [n, j])), S('oct', 'Oct', -3, 3, '', 'lin', 1), S('semi', 'Semi', -24, 24, 'st', 'lin', 1), S('fine', 'Fine', -100, 100, 'ct', 'lin', 1), S('lvl', 'Level', 0, 1, '%'), S('pan', 'Pan', -1, 1, 'pan'), S('pw', 'PW', 0.05, 0.95, '%'), S('ssd', 'SSaw det', 0, 1, '%'), S('fmr', 'FM ratio', 0.25, 16, 'x', 'log'), S('fmi', 'FM depth', 0, 12, ''), S('fmd', 'FM decay', 0.01, 8, 's', 'log')),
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
    getWin(wid)?.close();
    const W = win(wid, def.name + ' — ' + (stripIdx === 0 ? 'Master' : 'Insert ' + stripIdx) + ' slot ' + (slot + 1), { temp: true, def: { x: 200 + slot * 20, y: 80 + slot * 16, w: f.type === 'eq' ? 620 : 460, h: f.type === 'eq' ? 420 : 300 }, minW: 320, minH: 200 });
    W.body.classList.add('plug');
    const p = f.params || (f.params = {}); const touch = () => { app.touch('param'); extra.redraw?.(); }, commit = () => app.commit('mixer');
    let extra = h('div');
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

  /* ---------------- user presets (localStorage) ---------------- */
  function userPresets(kind) { try { return JSON.parse(localStorage.getItem('bf_presets_' + kind)) || []; } catch { return []; } }
  function saveUserPreset(kind, name, p) { const a = userPresets(kind).filter(x => x.name !== name); a.push({ name, p }); try { localStorage.setItem('bf_presets_' + kind, JSON.stringify(a)); } catch { /* */ } }

  return { openChannel, openFx };
}
