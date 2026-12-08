// rack.js — Channel rack: per-channel mute/pan/vol/mixer-route, step sequencer, mini piano-roll preview.
import { h, knob, numbox, select, popup, fitCanvas, setDrag, dragData, hasFiles, askText, toast, toggle, hint } from '../util.js';
import { win } from './windows.js';
import { STEP, COLORS, patLen } from '../state.js';
import { INST_NAMES } from '../instruments.js';

export function initRack(app) {
  const W = win('rack', 'Channel rack', { def: { x: 30, y: 24, w: 700, h: 330 }, minW: 420 });
  W.body.classList.add('rack');
  const swing = knob({ hl: 'Swing', min: 0, max: 1, def: 0, value: app.p.swing, unit: '%', size: 22, onInput: v => { app.p.swing = v; }, onCommit: () => app.commit('swing') });
  const stepsSel = select([['16 steps', 16], ['32 steps', 32], ['64 steps', 64]], 16, v => { app.pat().steps = +v; app.commit('pattern'); }, 'sm');
  const addBtn = h('button', { class: 'btn sm' }, '＋ Add');
  addBtn.onclick = e => popup(e.clientX, e.clientY, [
    { label: 'Wavecraft — wavetable synth', fn: () => app.addChannel('wavecraft') },
    { label: 'Zenith — tone-library synth', fn: () => app.addChannel('zenith') },
    { label: 'Sampler — empty', fn: () => app.addChannel('sampler') }
  ]);
  let graphOn = false;
  const graphT = toggle('Graph', false, v => { graphOn = v; render(); }, 'Step graph editor: velocity of each step for the selected channel');
  W.tools.append(h('span', { class: 'wlbl' }, 'Swing'), swing, stepsSel, graphT, addBtn);
  const list = h('div', { class: 'rack-list' });
  const drop = h('div', { class: 'rack-drop' }, 'Drop samples, a kit folder, or an instrument here to add channels');
  W.body.append(list, drop);
  const minis = []; let miniDirty = true;

  function render() {
    const pat = app.pat(); stepsSel.value = String(pat.steps); swing.set(app.p.swing);
    W.setTitle('Channel rack — ' + pat.name);
    minis.length = 0; miniDirty = true; const els = [];
    for (const ch of app.p.channels) { const r = row(ch, pat); els.push(r); if (graphOn && ch.id === app.p.sel) { const g = graph(ch, pat, r); if (g) els.push(g); } }
    list.replaceChildren(...els);
  }

  function row(ch, pat) {
    const sel = app.p.sel === ch.id;
    const led = h('button', { class: 'led' + (ch.mute ? '' : ' on'), title: 'Mute (right-click: solo)' });
    led.onclick = () => { ch.mute = !ch.mute; app.commit('chan'); };
    led.oncontextmenu = e => {
      e.preventDefault(); const soloed = !ch.mute && app.p.channels.every(c => c === ch || c.mute);
      for (const c of app.p.channels) c.mute = soloed ? false : c !== ch; app.commit('chan');
    };
    const pan = knob({ hl: ch.name + ' pan', min: -1, max: 1, def: 0, value: ch.pan, unit: 'pan', size: 20, menu: (e, x) => app.autoMenu({ t: 'chan', id: ch.id, k: 'pan' }, e, x), onInput: v => { ch.pan = v; app.touch('param'); }, onCommit: () => app.commit('chan') });
    const vol = knob({ hl: ch.name + ' volume', min: 0, max: 1.25, def: 0.78, value: ch.vol, unit: '%', size: 20, menu: (e, x) => app.autoMenu({ t: 'chan', id: ch.id, k: 'vol' }, e, x), onInput: v => { ch.vol = v; app.touch('param'); }, onCommit: () => app.commit('chan') });
    const mix = numbox({ value: ch.mixer, min: 0, max: app.p.mixer.length - 1, title: 'Mixer track', fmt: v => v === 0 ? 'M' : String(v), cls: 'mixnum', onCommit: v => { ch.mixer = v; app.commit('chan'); } });
    const name = h('button', { class: 'cname', style: { '--c': ch.color }, title: (INST_NAMES[ch.type] || ch.type) + ' — click to open, right-click for options' }, ch.name);
    name.onclick = () => { app.p.sel = ch.id; app.touch('sel'); app.openChannel(ch.id); };
    name.oncontextmenu = e => { e.preventDefault(); menu(e, ch, pat); };
    const selBox = h('button', { class: 'selbox' + (sel ? ' on' : ''), title: 'Select channel (keyboard / MIDI / recording go to the selected channel)' });
    selBox.onclick = () => { app.p.sel = ch.id; app.touch('sel'); };
    const notes = pat.notes[ch.id] || [];
    const stepLike = notes.every(n => n.t % STEP === 0 && n.k === 60 && n.d === STEP && n.t < pat.steps * STEP);
    const area = stepLike ? steps(ch, pat) : mini(ch, pat);
    const r = h('div', { class: 'rrow' + (sel ? ' sel' : '') + (ch.mute ? ' muted' : ''), dataset: { id: ch.id }, draggable: 'false' }, led, pan, vol, mix, name, area, selBox);
    // per-row drop: replace sample
    r.addEventListener('dragover', e => { const d = dragData(e); if ((d && d.kind === 'sample' && (ch.type === 'sampler' || ch.type === 'audioclip')) || (hasFiles(e) && ch.type === 'sampler')) { e.preventDefault(); e.stopPropagation(); r.classList.add('drop'); } });
    r.addEventListener('dragleave', () => r.classList.remove('drop'));
    r.addEventListener('drop', async e => {
      r.classList.remove('drop'); const d = dragData(e);
      if (d && d.kind === 'sample') { e.preventDefault(); e.stopPropagation(); app.replaceSample(ch.id, d.id); return; }
      if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); const files = await app.filesFromDrop(e.dataTransfer); const ids = await app.importFiles(files); if (ids[0]) app.replaceSample(ch.id, ids[0]); }
    });
    return r;
  }

  function steps(ch, pat) {
    const arr = pat.notes[ch.id] || [];
    const st = h('div', { class: 'steps' });
    for (let i = 0; i < pat.steps; i++) {
      const on = arr.some(n => n.t === i * STEP);
      st.append(h('div', { class: 'stp' + (on ? ' on' : '') + (Math.floor(i / 4) % 2 ? ' alt' : ''), dataset: { i } }));
    }
    let paint = null;
    const set = (i, on, b) => {
      const a = pat.notes[ch.id] || (pat.notes[ch.id] = []), t = i * STEP, idx = a.findIndex(n => n.t === t);
      if (on && idx < 0) { a.push({ t, d: STEP, k: 60, v: 0.78 }); }
      if (!on && idx >= 0) a.splice(idx, 1);
      b.classList.toggle('on', on); app.emit('change', 'notes-live');
    };
    st.addEventListener('pointerdown', e => {
      const b = e.target.closest('.stp'); if (!b) return; e.preventDefault(); st.setPointerCapture(e.pointerId);
      paint = e.button === 2 ? false : !b.classList.contains('on'); set(+b.dataset.i, paint, b);
      if (paint) app.engine.previewNote(ch.id, 60, 0.78, 0.15);
    });
    st.addEventListener('pointermove', e => {
      if (paint === null) return; const b = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.stp');
      if (b && b.parentNode === st && b.classList.contains('on') !== paint) set(+b.dataset.i, paint, b);
    });
    const end = () => { if (paint !== null) { paint = null; app.commit('notes'); } };
    st.addEventListener('pointerup', end); st.addEventListener('pointercancel', end);
    st.addEventListener('contextmenu', e => e.preventDefault());
    return st;
  }

  // Per-step velocity editor shown under the selected channel.
  function graph(ch, pat, rowEl) {
    const arr = pat.notes[ch.id] || [];
    const g = h('div', { class: 'sgraph' }), cells = h('div', { class: 'steps sg-cells' });
    for (let i = 0; i < pat.steps; i++) {
      const n = arr.find(x => x.t === i * STEP);
      cells.append(h('div', { class: 'sgc' + (Math.floor(i / 4) % 2 ? ' alt' : '') + (n ? ' on' : ''), dataset: { i } }, h('i', { style: { height: (n ? n.v * 100 : 0) + '%' } })));
    }
    g.append(h('span', { class: 'sg-l' }, 'Velocity'), cells);
    requestAnimationFrame(() => { const st = rowEl.querySelector('.steps'); if (st) cells.style.marginLeft = (st.offsetLeft - cells.offsetLeft + parseFloat(getComputedStyle(cells).marginLeft || 0)) + 'px'; });
    let on = false;
    const set = e => {
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.sgc'); if (!el || el.parentNode !== cells) return;
      const n = arr.find(x => x.t === +el.dataset.i * STEP); if (!n) return;
      const r = el.getBoundingClientRect(); n.v = Math.max(0.02, Math.min(1, 1 - (e.clientY - r.top) / r.height));
      el.firstChild.style.height = n.v * 100 + '%'; hint('Velocity ' + Math.round(n.v * 100) + '%'); app.emit('change', 'notes-live');
    };
    cells.addEventListener('pointerdown', e => { e.preventDefault(); cells.setPointerCapture(e.pointerId); on = true; set(e); });
    cells.addEventListener('pointermove', e => on && set(e));
    cells.addEventListener('pointerup', () => { if (on) { on = false; app.commit('notes'); } });
    return g;
  }

  function mini(ch, pat) {
    const cv = h('canvas', { class: 'mini', title: 'Open in piano roll' });
    cv.style.width = Math.max(320, pat.steps * 22) + 'px';
    cv.onclick = () => app.openPiano(ch.id);
    minis.push(() => {
      const { c, w, h: H } = fitCanvas(cv); c.fillStyle = '#20262d'; c.fillRect(0, 0, w, H);
      const notes = pat.notes[ch.id] || []; if (!notes.length) return;
      const L = patLen(pat); let lo = 127, hi = 0; for (const n of notes) { lo = Math.min(lo, n.k); hi = Math.max(hi, n.k); }
      const rng = Math.max(6, hi - lo + 1), rh = (H - 4) / rng;
      c.fillStyle = 'rgba(255,255,255,.06)'; for (let b = 1; b < L / 96; b++) c.fillRect(b * 96 / L * w, 0, 1, H);
      c.fillStyle = ch.color;
      for (const n of notes) c.fillRect(n.t / L * w, 2 + (hi - n.k) * rh, Math.max(2, n.d / L * w - 1), Math.max(2, rh - 1));
    });
    return cv;
  }

  function menu(e, ch, pat) {
    const idx = app.p.channels.indexOf(ch);
    const shift = d => { const L = patLen(pat); (pat.notes[ch.id] || []).forEach(n => { n.t = ((n.t + d * STEP) % L + L) % L; }); app.commit('notes'); };
    const fill = n => { const a = pat.notes[ch.id] = []; for (let i = 0; i < pat.steps; i += n) a.push({ t: i * STEP, d: STEP, k: 60, v: 0.78 }); app.commit('notes'); };
    popup(e.clientX, e.clientY, [
      { title: ch.name },
      { label: 'Piano roll', fn: () => app.openPiano(ch.id) },
      { label: 'Open instrument', fn: () => app.openChannel(ch.id) },
      '-',
      { label: 'Rename…', fn: async () => { const n = await askText('Channel name', ch.name); if (n) { ch.name = n; app.commit('chan'); } } },
      { label: 'Next color', fn: () => { ch.color = COLORS[(COLORS.indexOf(ch.color) + 1) % COLORS.length]; app.commit('chan'); } },
      { label: 'Clone', fn: () => app.cloneChannel(ch.id) },
      { label: 'Route to free mixer track', fn: () => app.linkFreeInsert(ch.id) },
      { label: 'Move to its own pattern', fn: () => app.extractChannel(ch.id) },
      ch.type === 'slicer' ? { label: 'Slices → separate channels', fn: () => app.slicesToChannels(ch.id) } : null,
      '-',
      { label: 'Fill every 2 steps', fn: () => fill(2) }, { label: 'Fill every 4 steps', fn: () => fill(4) }, { label: 'Fill every 8 steps', fn: () => fill(8) },
      { label: 'Clear notes in this pattern', fn: () => { delete pat.notes[ch.id]; app.commit('notes'); } },
      { label: 'Shift steps left', fn: () => shift(-1) }, { label: 'Shift steps right', fn: () => shift(1) },
      { label: 'Reverse', fn: () => { const L = patLen(pat); (pat.notes[ch.id] || []).forEach(n => { n.t = Math.max(0, L - n.t - n.d); }); app.commit('notes'); } },
      { label: 'Randomize steps', fn: () => { const a = pat.notes[ch.id] = []; for (let i = 0; i < pat.steps; i++) if (Math.random() < (i % 4 === 0 ? 0.55 : 0.28)) a.push({ t: i * STEP, d: STEP, k: 60, v: 0.55 + Math.random() * 0.4 }); app.commit('notes'); } },
      '-',
      { label: 'Move up', disabled: idx === 0, fn: () => { app.p.channels.splice(idx, 1); app.p.channels.splice(idx - 1, 0, ch); app.commit('channels'); } },
      { label: 'Move down', disabled: idx === app.p.channels.length - 1, fn: () => { app.p.channels.splice(idx, 1); app.p.channels.splice(idx + 1, 0, ch); app.commit('channels'); } },
      { label: 'Delete channel', fn: () => app.deleteChannel(ch.id) }
    ]);
  }

  // drops on the rack body: add channels
  W.body.addEventListener('dragover', e => { const d = dragData(e); if (hasFiles(e) || (d && ['sample', 'folder', 'inst'].includes(d.kind))) { e.preventDefault(); W.body.classList.add('drop'); } });
  W.body.addEventListener('dragleave', e => { if (!W.body.contains(e.relatedTarget)) W.body.classList.remove('drop'); });
  W.body.addEventListener('drop', async e => {
    W.body.classList.remove('drop'); const d = dragData(e);
    if (hasFiles(e)) {
      e.preventDefault(); const files = await app.filesFromDrop(e.dataTransfer); const ids = await app.importFiles(files);
      ids.forEach(id => app.addSamplerChannel(id, { quiet: true })); if (ids.length) { app.commit('channels'); toast(`Added ${ids.length} channel${ids.length > 1 ? 's' : ''}`); }
      return;
    }
    if (!d) return; e.preventDefault();
    if (d.kind === 'sample') app.addSamplerChannel(d.id);
    else if (d.kind === 'inst') app.addChannel(d.type, d.preset);
    else if (d.kind === 'folder') {
      const ids = [...app.samples.values()].filter(s => s.path.startsWith(d.path + '/') && s.kind === 'sample').map(s => s.id);
      if (ids.length > 32) { toast('That folder has ' + ids.length + ' sounds — adding the first 32'); ids.length = 32; }
      ids.forEach(id => app.addSamplerChannel(id, { quiet: true })); if (ids.length) app.commit('channels');
    }
  });

  W.keys = e => {
    if (e.key === 'Delete' && app.p.sel) { app.deleteChannel(app.p.sel); return true; }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const i = app.p.channels.findIndex(c => c.id === app.p.sel), j = i + (e.key === 'ArrowUp' ? -1 : 1);
      if (app.p.channels[j]) { app.p.sel = app.p.channels[j].id; app.touch('sel'); } return true;
    }
    return false;
  };

  let lastStep = -1;
  function frame(pos) {
    if (miniDirty && minis.length) { minis.forEach(f => f()); miniDirty = false; }
    const ph = app.patternPlayhead(app.p.cur, pos); const s = ph == null ? -1 : Math.floor(ph / STEP);
    if (s !== lastStep) {
      list.querySelectorAll('.stp.ph').forEach(b => b.classList.remove('ph'));
      if (s >= 0) list.querySelectorAll(`.stp[data-i="${s}"]`).forEach(b => b.classList.add('ph'));
      lastStep = s;
    }
  }
  app.on('change', w => { if (w === 'notes-live') miniDirty = true; else if (w !== 'param') render(); });
  W.onResize(() => { miniDirty = true; });
  render();
  return { W, render, frame };
}
