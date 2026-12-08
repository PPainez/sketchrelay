// mixer.js — Master + insert strips (fader, pan, separation, mute/solo, routing, meters) and the 8-slot FX rack.
// Strips: right-click for move/copy/paste/presets, drag the number to reorder. Slots: drag or ▲▼ to reorder.
import { h, knob, fader, select, popup, dragData, setDrag, askText, hintable, hslider, toast } from '../util.js';
import { win } from './windows.js';
import { FX_DEFS, fxDefaults } from '../fx.js';

export function initMixer(app) {
  const W = win('mixer', 'Mixer', { def: { x: 40, y: 140, w: 1040, h: 460 }, open: false, minW: 520, minH: 330 });
  W.body.classList.add('mixer');
  const strips = h('div', { class: 'mx-strips' }), fxp = h('div', { class: 'mx-fx' });
  W.body.append(strips, fxp);
  let selIdx = 0; const meters = [], holds = [];
  const label = i => (i === 0 ? 'Master' : 'Insert ' + i);
  const select_ = i => { selIdx = i; strips.querySelectorAll('.mx-strip').forEach((x, j) => x.classList.toggle('sel', j === i)); renderFx(); };
  const isEmpty = s => !s.fx.some(Boolean) && s.vol === 1 && !s.pan && !s.sep;

  function render() {
    meters.length = 0;
    const sl = strips.scrollLeft;
    strips.replaceChildren(...app.p.mixer.map((s, i) => strip(s, i)));
    strips.scrollLeft = sl;
    renderFx();
  }

  /* ---------------- strip ---------------- */
  function strip(s, i) {
    const used = app.p.channels.filter(c => c.mixer === i).map(c => c.name);
    const name = h('div', { class: 'mx-name', title: used.length ? 'Channels: ' + used.join(', ') : 'Double-click to rename' }, s.name);
    name.ondblclick = async () => { const n = await askText('Track name', s.name); if (n) { s.name = n; app.commit('mixer'); } };
    const cv = h('canvas', { class: 'mx-meter', width: 14, height: 150 }); meters[i] = cv; holds[i] ||= [0, 0];
    const fd = fader({ label: s.name + ' volume', min: 0, max: 1.58, def: 1, value: s.vol, unit: 'gain', curve: 'pow2', height: 150, menu: (e, x) => app.autoMenu({ t: 'mix', i, k: 'vol' }, e, x), onInput: v => { s.vol = v; app.touch('param'); }, onCommit: () => app.commit('mixer') });
    const pan = knob({ hl: s.name + ' pan', min: -1, max: 1, def: 0, value: s.pan, unit: 'pan', size: 24, menu: (e, x) => app.autoMenu({ t: 'mix', i, k: 'pan' }, e, x), onInput: v => { s.pan = v; app.touch('param'); }, onCommit: () => app.commit('mixer') });
    const sepFmt = v => v <= -0.995 ? 'Mono' : Math.abs(v) < 0.01 ? 'Normal stereo' : v < 0 ? Math.round(-v * 100) + '% toward mono' : Math.round(v * 100) + '% wider';
    const sep = hslider({ label: 'Stereo separation', min: -1, max: 1, def: 0, value: s.sep || 0, width: 54, fmt: sepFmt, onInput: v => { s.sep = v; app.touch('param'); }, onCommit: () => app.commit('mixer') });
    const mute = h('button', { class: 'mx-btn' + (s.mute ? ' on' : ''), title: 'Mute' }, 'M'); mute.onclick = e => { e.stopPropagation(); s.mute = !s.mute; app.commit('mixer'); };
    const solo = h('button', { class: 'mx-btn solo' + (s.solo ? ' on' : ''), title: 'Solo' }, 'S'); solo.onclick = e => { e.stopPropagation(); s.solo = !s.solo; app.commit('mixer'); };
    const route = i === 0 ? h('div', { class: 'mx-route' }, 'OUT') : select([['→ M', 0], ...app.p.mixer.map((m, j) => [`→ ${j}`, j]).filter(([, j]) => j > 0 && j !== i)], s.route | 0, v => { s.route = +v; app.commit('mixer'); }, 'mx-route');
    const num = h('div', { class: 'mx-num' + (i > 0 ? ' grab' : ''), draggable: i > 0 ? 'true' : null, title: i > 0 ? 'Drag to move this insert · right-click the strip for more' : '' }, i === 0 ? 'M' : String(i));
    num.addEventListener('dragstart', e => { setDrag(e, { kind: 'mxstrip', i, name: s.name }); e.dataTransfer.effectAllowed = 'move'; });
    const fxCount = s.fx.filter(Boolean).length;
    const el = h('div', { class: 'mx-strip' + (i === 0 ? ' master' : '') + (i === selIdx ? ' sel' : '') + (s.mute ? ' muted' : '') + (isEmpty(s) && !used.length && i > 0 ? ' idle' : ''), dataset: { i } },
      num, name,
      h('div', { class: 'mx-fxdots' }, Array.from({ length: 8 }, (_, k) => h('i', { class: s.fx[k] ? (s.fx[k].on === false ? 'off' : 'on') : '' }))),
      h('div', { class: 'mx-sep' }, h('span', null, 'M'), sep, h('span', null, 'S')), pan, h('div', { class: 'mx-fd' }, fd, cv), h('div', { class: 'mx-ms' }, mute, solo), route);
    hintable(el, () => label(i) + ' — ' + s.name + (fxCount ? ` · ${fxCount} effect${fxCount > 1 ? 's' : ''}` : '') + (used.length ? ' · ' + used.join(', ') : '') + ' · right-click for options');
    el.addEventListener('pointerdown', () => { if (selIdx !== i) select_(i); });
    el.addEventListener('contextmenu', e => { if (e.target.closest('.knob,.fader')) return; e.preventDefault(); select_(i); stripMenu(i, e); });
    // drops: effects, presets, slots from other tracks, and strip reordering
    el.addEventListener('dragover', e => { const d = dragData(e); if (d && ['fx', 'mxpreset', 'slot', 'mxstrip'].includes(d.kind) && !(d.kind === 'mxstrip' && (i === 0 || d.i === i))) { e.preventDefault(); el.classList.add(d.kind === 'mxstrip' ? (d.i < i ? 'drop-r' : 'drop-l') : 'drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop', 'drop-l', 'drop-r'));
    el.addEventListener('drop', e => {
      el.classList.remove('drop', 'drop-l', 'drop-r'); const d = dragData(e); if (!d) return; e.preventDefault();
      if (d.kind === 'mxstrip') { selIdx = app.moveInsert(d.i, i); hintMoved(d.i, selIdx); return; }
      if (d.kind === 'mxpreset') { const pr = app.mixerPresets().find(x => x.name === d.name); if (pr) { selIdx = i; app.applyTrackState(i, pr.st, `Loaded “${pr.name}” on ${label(i)}`); } return; }
      const k = s.fx.findIndex(x => !x); if (k < 0) { toast('No free slot on ' + label(i)); return; }
      if (d.kind === 'fx') s.fx[k] = { type: d.type, on: true, mix: 1, params: fxDefaults(d.type) };
      else if (d.kind === 'slot') { const src = app.p.mixer[d.strip]?.fx[d.slot]; if (!src) return; s.fx[k] = JSON.parse(JSON.stringify(src)); if (!e.ctrlKey && !e.altKey) app.p.mixer[d.strip].fx[d.slot] = null; app.closeFxWins(); }
      selIdx = i; app.commit('mixer'); if (d.kind === 'fx') app.openFx(i, k);
    });
    return el;
  }
  const hintMoved = (a, b) => toast(`Moved insert ${a} → ${b}`);

  function stripMenu(i, e) {
    const s = app.p.mixer[i], presets = app.mixerPresets();
    popup(e.clientX, e.clientY, [
      { title: label(i) + ' — ' + s.name },
      { label: 'Rename…', fn: async () => { const n = await askText('Track name', s.name); if (n) { s.name = n; app.commit('mixer'); } } },
      i > 0 ? { label: '◀ Move left', key: 'Alt+←', disabled: i <= 1, fn: () => { selIdx = app.moveInsert(i, i - 1); } } : null,
      i > 0 ? { label: 'Move right ▶', key: 'Alt+→', disabled: i >= app.p.mixer.length - 1, fn: () => { selIdx = app.moveInsert(i, i + 1); } } : null,
      '-',
      { label: 'Copy track (effects + levels)', key: 'Ctrl+C', fn: () => app.clipCopy('track', app.trackState(i), label(i)) },
      { label: 'Paste track', key: 'Ctrl+V', fn: () => paste(i) },
      { label: 'Copy effects chain only', fn: () => app.clipCopy('chain', s.fx, label(i) + ' effects') },
      { label: 'Paste effects chain', fn: async () => { const fx = await app.clipRead('chain'); if (!fx) return toast('Nothing copied yet'); s.fx = fx; app.closeFxWins(); app.commit('mixer'); toast('Pasted effects'); } },
      '-',
      { label: 'Save as mixer preset…', fn: async () => { const n = await askText('Preset name', s.name); if (n) { app.saveMixerPreset(n, app.trackState(i)); toast('Saved preset “' + n + '” (also in the browser)'); } } },
      presets.length ? { title: 'Load preset' } : null,
      ...presets.slice(0, 14).map(pr => ({ label: '   ' + pr.name, fn: () => app.applyTrackState(i, pr.st, `Loaded “${pr.name}”`) })),
      '-',
      i > 0 && app.chan(app.p.sel) ? { label: `Route “${app.chan(app.p.sel).name}” here`, fn: () => { const ch = app.chan(app.p.sel); ch.mixer = i; if (/^Insert \d+$/.test(s.name)) s.name = ch.name; app.commit('chan'); } } : null,
      { label: 'Reset track', fn: () => { app.applyTrackState(i, { vol: 1, pan: 0, sep: 0, fx: [] }, 'Reset ' + label(i)); } }
    ]);
  }
  async function paste(i) { const st = await app.clipRead('track'); if (!st) { toast('Nothing copied yet — right-click a track → Copy track'); return; } app.applyTrackState(i, st, 'Pasted onto ' + label(i)); }

  /* ---------------- FX slot panel ---------------- */
  function renderFx() {
    const i = selIdx, s = app.p.mixer[i]; if (!s) return;
    const move = (from, to) => { if (to < 0 || to > 7 || from === to) return; const [x] = s.fx.splice(from, 1); s.fx.splice(to, 0, x); app.closeFxWins(); app.commit('mixer'); };
    const rows = s.fx.map((f, k) => {
      const sel = select([['(empty slot)', ''], ...Object.entries(FX_DEFS).map(([t, d]) => [d.name, t])], f?.type || '', v => {
        s.fx[k] = v ? { type: v, on: true, mix: 1, params: fxDefaults(v) } : null; app.commit('mixer'); if (v) app.openFx(i, k);
      }, 'sm');
      const led = h('button', { class: 'led' + (f && f.on !== false ? ' on' : ''), title: 'Enable / bypass', disabled: !f });
      led.onclick = () => { if (!f) return; f.on = f.on === false; app.commit('mixer'); };
      const mix = f ? knob({ hl: 'Mix', min: 0, max: 1, def: 1, value: f.mix ?? 1, unit: '%', size: 20, onInput: v => { f.mix = v; app.touch('param'); }, onCommit: () => app.commit('mixer') }) : h('span', { class: 'kspace' });
      const openB = h('button', { class: 'tbtn', title: 'Open effect', disabled: !f }, '⚙'); openB.onclick = () => f && app.openFx(i, k);
      const up = h('button', { class: 'tbtn mv', title: 'Move up', disabled: !f || k === 0 }, '▲'); up.onclick = () => move(k, k - 1);
      const dn = h('button', { class: 'tbtn mv', title: 'Move down', disabled: !f || k === 7 }, '▼'); dn.onclick = () => move(k, k + 1);
      const grip = h('span', { class: 'fx-grip', title: f ? 'Drag to reorder (or onto another track; hold Ctrl to copy)' : '' }, f ? '⋮⋮' : String(k + 1));
      const row = h('div', { class: 'fx-slot' + (f ? '' : ' empty'), draggable: f ? 'true' : null }, grip, led, sel, mix, h('div', { class: 'fx-mv' }, up, dn), openB);
      row.addEventListener('dragstart', e => { if (!f || e.target.closest('select,.knob')) { e.preventDefault(); return; } setDrag(e, { kind: 'slot', strip: i, slot: k, name: FX_DEFS[f.type].name }); row.classList.add('dragging'); });
      row.addEventListener('dragend', () => row.classList.remove('dragging'));
      row.addEventListener('contextmenu', e => {
        e.preventDefault();
        popup(e.clientX, e.clientY, [
          f ? { title: FX_DEFS[f.type].name } : { title: 'Slot ' + (k + 1) },
          f ? { label: 'Copy effect', fn: () => app.clipCopy('fx', f, FX_DEFS[f.type].name) } : null,
          { label: f ? 'Paste effect (replace)' : 'Paste effect', fn: async () => { const x = await app.clipRead('fx'); if (!x) return toast('Copy an effect first'); s.fx[k] = x; app.closeFxWins(); app.commit('mixer'); } },
          f ? { label: 'Duplicate', fn: () => { const free = s.fx.findIndex(x => !x); if (free < 0) return toast('No free slot'); s.fx.splice(k + 1, 0, JSON.parse(JSON.stringify(f))); s.fx.splice(s.fx.lastIndexOf(null), 1); s.fx.length = 8; app.closeFxWins(); app.commit('mixer'); } } : null,
          f ? '-' : null,
          f ? { label: 'Move up', disabled: k === 0, fn: () => move(k, k - 1) } : null,
          f ? { label: 'Move down', disabled: k === 7, fn: () => move(k, k + 1) } : null,
          f ? { label: 'Remove', fn: () => { s.fx[k] = null; app.closeFxWins(); app.commit('mixer'); } } : null
        ]);
      });
      row.addEventListener('dragover', e => { const d = dragData(e); if (d?.kind === 'fx' || d?.kind === 'slot') { e.preventDefault(); row.classList.add('drop'); } });
      row.addEventListener('dragleave', () => row.classList.remove('drop'));
      row.addEventListener('drop', e => {
        row.classList.remove('drop'); const d = dragData(e); if (!d) return; e.preventDefault(); e.stopPropagation();
        if (d.kind === 'fx') { s.fx[k] = { type: d.type, on: true, mix: 1, params: fxDefaults(d.type) }; app.commit('mixer'); app.openFx(i, k); return; }
        if (d.kind === 'slot') {
          if (d.strip === i) { move(d.slot, k); return; }
          const src = app.p.mixer[d.strip]?.fx[d.slot]; if (!src) return;
          s.fx[k] = JSON.parse(JSON.stringify(src)); if (!e.ctrlKey && !e.altKey) app.p.mixer[d.strip].fx[d.slot] = null;
          app.closeFxWins(); app.commit('mixer');
        }
      });
      return row;
    });
    const sch = app.chan(app.p.sel);
    const copyB = h('button', { class: 'btn sm', title: 'Copy this track’s effects and levels', onclick: () => app.clipCopy('track', app.trackState(i), label(i)) }, 'Copy');
    const pasteB = h('button', { class: 'btn sm', title: 'Paste a copied track onto this one', onclick: () => paste(i) }, 'Paste');
    const presetB = h('button', { class: 'btn sm', title: 'Save or load mixer presets' }, 'Presets ▾');
    presetB.onclick = e => { const pr = app.mixerPresets(); popup(e.clientX, e.clientY, [{ label: 'Save current as preset…', fn: async () => { const n = await askText('Preset name', s.name); if (n) { app.saveMixerPreset(n, app.trackState(i)); toast('Saved “' + n + '”'); } } }, pr.length ? '-' : null, ...pr.map(x => ({ label: x.name, fn: () => app.applyTrackState(i, x.st, `Loaded “${x.name}”`) })), pr.length ? '-' : null, ...pr.map(x => ({ label: 'Delete “' + x.name + '”', fn: () => app.deleteMixerPreset(x.name) }))]); };
    fxp.replaceChildren(
      h('div', { class: 'fx-head' }, h('b', null, label(i)), h('span', null, ' — ' + s.name)),
      h('div', { class: 'fx-tools' }, copyB, pasteB, presetB,
        i > 0 ? h('button', { class: 'tbtn', title: 'Move insert left (Alt+←)', disabled: i <= 1, onclick: () => { selIdx = app.moveInsert(i, i - 1); } }, '◀') : null,
        i > 0 ? h('button', { class: 'tbtn', title: 'Move insert right (Alt+→)', disabled: i >= app.p.mixer.length - 1, onclick: () => { selIdx = app.moveInsert(i, i + 1); } }, '▶') : null),
      ...rows,
      h('div', { class: 'fx-tip' }, 'Drag ⋮⋮ to reorder, or onto another track to move it there (Ctrl = copy). Right-click a slot to copy/paste an effect.'),
      i > 0 && sch ? h('button', { class: 'btn sm', onclick: () => { sch.mixer = i; if (/^Insert \d+$/.test(s.name)) s.name = sch.name; app.commit('chan'); } }, `Route “${sch.name}” here`) : null
    );
  }

  /* ---------------- keys & meters ---------------- */
  W.keys = e => {
    const ctrl = e.ctrlKey || e.metaKey, n = app.p.mixer.length;
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { if (selIdx > 0) selIdx = app.moveInsert(selIdx, selIdx + (e.key === 'ArrowLeft' ? -1 : 1)); return true; }
    if (!ctrl && e.key === 'ArrowLeft') { select_(Math.max(0, selIdx - 1)); scrollTo(); return true; }
    if (!ctrl && e.key === 'ArrowRight') { select_(Math.min(n - 1, selIdx + 1)); scrollTo(); return true; }
    if (ctrl && e.key.toLowerCase() === 'c') { app.clipCopy('track', app.trackState(selIdx), label(selIdx)); return true; }
    if (ctrl && e.key.toLowerCase() === 'v') { paste(selIdx); return true; }
    return false;
  };
  const scrollTo = () => strips.children[selIdx]?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  let grad = null;
  const syncMeter = () => app.engine.graph?.setMetering(W.isOpen());
  app.on('wins', syncMeter); document.addEventListener('visibilitychange', () => app.engine.graph?.setMetering(W.isOpen() && !document.hidden));
  function frame(pos, meterTick) {
    if (!W.isOpen() || !app.engine.graph) return false; if (!meterTick) return true;
    const g = app.engine.graph; let lit = false;
    meters.forEach((cv, i) => {
      const st = g.strips[i]; if (!st || !cv) return; const pk = st.peak(), hd = holds[i];
      if (pk[0] < 1e-5 && pk[1] < 1e-5 && hd[0] < 1e-4 && hd[1] < 1e-4) { if (cv._blank) return; cv._blank = true; } else { cv._blank = false; lit = true; }
      const c = cv.getContext('2d'), H = cv.height;
      if (!grad) { grad = c.createLinearGradient(0, H, 0, 0); grad.addColorStop(0, '#3ad17a'); grad.addColorStop(0.75, '#e6d23a'); grad.addColorStop(0.92, '#ff5a4a'); }
      c.fillStyle = '#101317'; c.fillRect(0, 0, 14, H); c.fillStyle = grad;
      pk.forEach((v, k) => { hd[k] = Math.max(v, hd[k] * 0.93); const db = 20 * Math.log10(hd[k] + 1e-6), y = H - Math.max(0, Math.min(1, (db + 48) / 54)) * H; c.fillRect(1 + k * 6, y, 5, H - y); });
    });
    return lit;
  }
  app.on('change', w => { if (w !== 'param' && w !== 'notes-live' && w !== 'notes') render(); });
  render();
  return { W, frame, select: i => { selIdx = i; render(); } };
}
