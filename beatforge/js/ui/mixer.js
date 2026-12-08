// mixer.js — Master + insert strips (fader, pan, mute/solo, routing, meters) and the 8-slot FX rack.
import { h, knob, fader, select, popup, dragData, askText, hintable, hslider } from '../util.js';
import { win } from './windows.js';
import { FX_DEFS, fxDefaults } from '../fx.js';

export function initMixer(app) {
  const W = win('mixer', 'Mixer', { def: { x: 40, y: 140, w: 1040, h: 440 }, open: false, minW: 520, minH: 320 });
  W.body.classList.add('mixer');
  const strips = h('div', { class: 'mx-strips' }), fxp = h('div', { class: 'mx-fx' });
  W.body.append(strips, fxp);
  let selIdx = 0; const meters = []; const holds = [];

  function render() {
    meters.length = 0;
    strips.replaceChildren(...app.p.mixer.map((s, i) => strip(s, i)));
    renderFx();
  }
  function strip(s, i) {
    const used = app.p.channels.filter(c => c.mixer === i).map(c => c.name);
    const name = h('div', { class: 'mx-name', title: used.length ? 'Channels: ' + used.join(', ') : 'Double-click to rename' }, s.name);
    name.ondblclick = async () => { const n = await askText('Track name', s.name); if (n) { s.name = n; app.commit('mixer'); } };
    const cv = h('canvas', { class: 'mx-meter', width: 14, height: 150 }); meters[i] = cv; holds[i] ||= [0, 0];
    const fd = fader({ label: s.name + ' volume', min: 0, max: 1.58, def: 1, value: s.vol, unit: 'gain', curve: 'pow2', height: 150, menu: e => app.autoMenu({ t: 'mix', i, k: 'vol' }, e), onInput: v => { s.vol = v; app.touch('param'); }, onCommit: () => app.commit('mixer') });
    const pan = knob({ hl: s.name + ' pan', min: -1, max: 1, def: 0, value: s.pan, unit: 'pan', size: 24, menu: e => app.autoMenu({ t: 'mix', i, k: 'pan' }, e), onInput: v => { s.pan = v; app.touch('param'); }, onCommit: () => app.commit('mixer') });
    const sepFmt = v => v <= -0.995 ? 'Mono' : Math.abs(v) < 0.01 ? 'Normal stereo' : v < 0 ? Math.round(-v * 100) + '% toward mono' : Math.round(v * 100) + '% wider';
    const sep = hslider({ label: 'Stereo separation', min: -1, max: 1, def: 0, value: s.sep || 0, width: 54, fmt: sepFmt, onInput: v => { s.sep = v; app.touch('param'); }, onCommit: () => app.commit('mixer') });
    const mute = h('button', { class: 'mx-btn' + (s.mute ? ' on' : ''), title: 'Mute' }, 'M'); mute.onclick = e => { e.stopPropagation(); s.mute = !s.mute; app.commit('mixer'); };
    const solo = h('button', { class: 'mx-btn solo' + (s.solo ? ' on' : ''), title: 'Solo' }, 'S'); solo.onclick = e => { e.stopPropagation(); s.solo = !s.solo; app.commit('mixer'); };
    const route = i === 0 ? h('div', { class: 'mx-route' }, 'OUT') : select([['→ M', 0], ...app.p.mixer.map((m, j) => [`→ ${j}`, j]).filter(([, j]) => j > 0 && j !== i)], s.route | 0, v => { s.route = +v; app.commit('mixer'); }, 'mx-route');
    const fxCount = s.fx.filter(Boolean).length;
    const el = h('div', { class: 'mx-strip' + (i === 0 ? ' master' : '') + (i === selIdx ? ' sel' : '') + (s.mute ? ' muted' : '') },
      h('div', { class: 'mx-num' }, i === 0 ? 'M' : String(i)), name,
      h('div', { class: 'mx-fxdots' }, Array.from({ length: 8 }, (_, k) => h('i', { class: s.fx[k] ? (s.fx[k].on === false ? 'off' : 'on') : '' }))),
      h('div', { class: 'mx-sep' }, h('span', null, 'M'), sep, h('span', null, 'S')), pan, h('div', { class: 'mx-fd' }, fd, cv), h('div', { class: 'mx-ms' }, mute, solo), route);
    hintable(el, () => (i === 0 ? 'Master' : 'Insert ' + i) + ' — ' + s.name + (fxCount ? ` · ${fxCount} effect${fxCount > 1 ? 's' : ''}` : '') + (used.length ? ' · ' + used.join(', ') : ''));
    el.addEventListener('pointerdown', () => { if (selIdx !== i) { selIdx = i; strips.querySelectorAll('.mx-strip').forEach((x, j) => x.classList.toggle('sel', j === i)); renderFx(); } });
    el.addEventListener('dragover', e => { const d = dragData(e); if (d?.kind === 'fx') { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', e => { el.classList.remove('drop'); const d = dragData(e); if (d?.kind !== 'fx') return; e.preventDefault(); const k = s.fx.findIndex(x => !x); if (k >= 0) { s.fx[k] = { type: d.type, on: true, mix: 1, params: fxDefaults(d.type) }; selIdx = i; app.commit('mixer'); app.openFx(i, k); } });
    return el;
  }
  function renderFx() {
    const s = app.p.mixer[selIdx];
    const rows = s.fx.map((f, k) => {
      const sel = select([['(empty slot)', ''], ...Object.entries(FX_DEFS).map(([t, d]) => [d.name, t])], f?.type || '', v => {
        s.fx[k] = v ? { type: v, on: true, mix: 1, params: fxDefaults(v) } : null; app.commit('mixer'); if (v) app.openFx(selIdx, k);
      }, 'sm');
      const led = h('button', { class: 'led' + (f && f.on !== false ? ' on' : ''), title: 'Enable / bypass', disabled: !f });
      led.onclick = () => { if (!f) return; f.on = f.on === false; app.commit('mixer'); };
      const mix = f ? knob({ hl: 'Mix', min: 0, max: 1, def: 1, value: f.mix ?? 1, unit: '%', size: 20, onInput: v => { f.mix = v; app.touch('param'); }, onCommit: () => app.commit('mixer') }) : h('span', { class: 'kspace' });
      const openB = h('button', { class: 'tbtn', title: 'Open effect', disabled: !f }, '⚙'); openB.onclick = () => f && app.openFx(selIdx, k);
      const row = h('div', { class: 'fx-slot' + (f ? '' : ' empty') }, h('span', { class: 'fx-n' }, k + 1), led, sel, mix, openB);
      row.addEventListener('contextmenu', e => { e.preventDefault(); if (!f) return; popup(e.clientX, e.clientY, [{ label: 'Move up', disabled: k === 0, fn: () => { [s.fx[k - 1], s.fx[k]] = [s.fx[k], s.fx[k - 1]]; app.commit('mixer'); } }, { label: 'Move down', disabled: k === 7, fn: () => { [s.fx[k + 1], s.fx[k]] = [s.fx[k], s.fx[k + 1]]; app.commit('mixer'); } }, { label: 'Remove', fn: () => { s.fx[k] = null; app.commit('mixer'); } }]); });
      row.addEventListener('dragover', e => { if (dragData(e)?.kind === 'fx') { e.preventDefault(); row.classList.add('drop'); } });
      row.addEventListener('dragleave', () => row.classList.remove('drop'));
      row.addEventListener('drop', e => { row.classList.remove('drop'); const d = dragData(e); if (d?.kind !== 'fx') return; e.preventDefault(); e.stopPropagation(); s.fx[k] = { type: d.type, on: true, mix: 1, params: fxDefaults(d.type) }; app.commit('mixer'); app.openFx(selIdx, k); });
      return row;
    });
    const sch = app.chan(app.p.sel);
    fxp.replaceChildren(
      h('div', { class: 'fx-head' }, h('b', null, selIdx === 0 ? 'Master' : 'Insert ' + selIdx), h('span', null, ' — ' + s.name)),
      ...rows,
      h('div', { class: 'fx-tip' }, 'Pick an effect, or drag one from the browser. Right-click a slot to reorder.'),
      selIdx > 0 && sch ? h('button', { class: 'btn sm', onclick: () => { sch.mixer = selIdx; if (/^Insert \d+$/.test(s.name)) s.name = sch.name; app.commit('chan'); } }, `Route “${sch.name}” here`) : null
    );
  }
  function frame() {
    if (!W.isOpen() || !app.engine.graph) return;
    const g = app.engine.graph;
    meters.forEach((cv, i) => {
      const st = g.strips[i]; if (!st || !cv) return; const pk = st.peak(), hd = holds[i];
      const c = cv.getContext('2d'), H = cv.height; c.fillStyle = '#101317'; c.fillRect(0, 0, 14, H);
      pk.forEach((v, k) => {
        hd[k] = Math.max(v, hd[k] * 0.94); const db = 20 * Math.log10(hd[k] + 1e-6), n = Math.max(0, Math.min(1, (db + 48) / 54)), y = H - n * H;
        const gr = c.createLinearGradient(0, H, 0, 0); gr.addColorStop(0, '#3ad17a'); gr.addColorStop(0.75, '#e6d23a'); gr.addColorStop(0.92, '#ff5a4a');
        c.fillStyle = gr; c.fillRect(1 + k * 6, y, 5, H - y);
      });
    });
  }
  app.on('change', w => { if (w !== 'param' && w !== 'notes-live' && w !== 'notes') render(); });
  render();
  return { W, frame, select: i => { selIdx = i; render(); } };
}
