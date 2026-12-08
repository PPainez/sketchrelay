// piano.js — Piano roll: draw/move/resize/erase notes, rubber-band select, velocity lane, chords, ghost notes.
import { h, select, fitCanvas, rrect, noteName, isBlack, clamp, hint, popup, NOTES } from '../util.js';
import { win } from './windows.js';
import { STEP, BEAT, BAR, patLen } from '../state.js';
import { SCALES, chordName, PROGRESSIONS, progression, riff } from '../theory.js';
import { toggle, toast, knob } from '../util.js';

const SNAPS = [['Bar', BAR], ['Beat', BEAT], ['1/2 beat', 48], ['Step (1/4 beat)', STEP], ['1/2 step', 12], ['1/3 beat', 32], ['1/6 beat', 16], ['None', 1]];
const CHORDS = { 'No chord': [0], Major: [0, 4, 7], Minor: [0, 3, 7], Dim: [0, 3, 6], Aug: [0, 4, 8], Sus2: [0, 2, 7], Sus4: [0, 5, 7], Maj7: [0, 4, 7, 11], Min7: [0, 3, 7, 10], Dom7: [0, 4, 7, 10], Min9: [0, 3, 7, 10, 14], Maj9: [0, 4, 7, 11, 14], Power: [0, 7, 12] };
const KW = 58, RH = 22, VH = 70;

export function initPiano(app) {
  const W = win('piano', 'Piano roll', { def: { x: 70, y: 50, w: 920, h: 500 }, open: false, minW: 420, minH: 240 });
  const st = { ch: null, sx: 0, sy: 0, ppt: 0.75, rh: 14, snap: STEP, len: STEP, vel: 0.78, chord: 'No chord', tool: 'draw', sel: new Set(), mode: null, dirty: true, clip: null, root: 0, scale: 'No scale', slide: false, porta: false };
  const chSel = h('select', { class: 'sel sm' }); chSel.onchange = () => { st.ch = chSel.value; st.sel.clear(); app.p.sel = st.ch; app.touch('sel'); };
  chSel.addEventListener('keydown', e => e.stopPropagation());
  const snapSel = select(SNAPS.map(s => [s[0], s[1]]), STEP, v => { st.snap = +v; }, 'sm');
  const chordSel = select(Object.keys(CHORDS), st.chord, v => { st.chord = v; }, 'sm');
  const toolBtns = {};
  const tb = (k, label, tip) => { const b = h('button', { class: 'tbtn' + (st.tool === k ? ' on' : ''), title: tip }, label); b.onclick = () => { st.tool = k; for (const x in toolBtns) toolBtns[x].classList.toggle('on', x === k); }; toolBtns[k] = b; return b; };
  W.tools.append(h('span', { class: 'wlbl' }, 'Channel'), chSel, h('span', { class: 'wlbl' }, 'Snap'), snapSel, chordSel,
    tb('draw', '✎', 'Draw — click to add, drag to move, drag the right edge to resize, right-click to delete'), tb('erase', '⌫', 'Erase'), tb('select', '⬚', 'Select (or hold Ctrl)'),
    h('button', { class: 'tbtn', title: 'Quantize (Ctrl+Q)', onclick: () => quantize() }, 'Q'),
    h('button', { class: 'tbtn tools', title: 'Note tools (legato, chop, arpeggiate, strum, flip…)', onclick: e => toolsMenu(e) }, 'Tools ▾'),
    (st.slideT = toggle('Slide', false, v => { st.slide = v; if (v) { st.porta = false; st.portaT.set(false); } }, 'Slide notes: notes you draw make held notes glide to their pitch over their length (great for 808s)')),
    (st.portaT = toggle('Porta', false, v => { st.porta = v; if (v) { st.slide = false; st.slideT.set(false); } }, 'Portamento: notes you draw glide in from the previous note’s pitch')),
    (st.chordEl = h('span', { class: 'pr-chord', title: 'Chord of the selected notes' }, '')),
    select(NOTES.map((n, i) => [n, i]), 0, v => { st.root = +v; dirty(); }, 'sm'),
    select(Object.keys(SCALES), 'No scale', v => { st.scale = v; dirty(); }, 'sm'),
    h('button', { class: 'tbtn', title: 'Zoom out', onclick: () => zoom(0.8) }, '－'), h('button', { class: 'tbtn', title: 'Zoom in', onclick: () => zoom(1.25) }, '＋'));
  const cv = h('canvas', { class: 'pr-cv' }), phEl = h('div', { class: 'phl', hidden: true }); W.body.append(cv, phEl); W.body.classList.add('cvwrap');

  const ch = () => app.chan(st.ch);
  const pat = () => app.pat();
  const notes = () => { const p = pat(), id = st.ch; if (!id) return []; return p.notes[id] || (p.notes[id] = []); };
  const gx = t => KW + t * st.ppt - st.sx;
  const gy = k => RH + (127 - k) * st.rh - st.sy;
  const tickAt = x => (x - KW + st.sx) / st.ppt;
  const keyAt = y => clamp(127 - Math.floor((y - RH + st.sy) / st.rh), 0, 127);
  const snapF = t => Math.floor(t / st.snap) * st.snap;
  const snapR = t => Math.round(t / st.snap) * st.snap;
  const dims = () => { const r = cv.getBoundingClientRect(); return { w: r.width, H: r.height, GH: r.height - RH - VH, r }; };
  const dirty = () => { st.dirty = true; };
  const inScale = k => { const sc = SCALES[st.scale]; return !sc || sc.includes(((k - st.root) % 12 + 12) % 12); };
  const toScale = k => { if (!SCALES[st.scale]) return k; for (let d = 0; d < 12; d++) { if (inScale(k - d)) return k - d; if (inScale(k + d)) return k + d; } return k; };

  function refreshChannels() {
    chSel.replaceChildren(...app.p.channels.map(c => h('option', { value: c.id }, c.name)));
    if (!app.chan(st.ch)) st.ch = app.p.sel || app.p.channels[0]?.id || null;
    if (st.ch) chSel.value = st.ch;
    W.setTitle('Piano roll — ' + (ch()?.name || '') + ' · ' + pat().name);
  }
  function focusNotes() {
    const n = notes(); const { GH } = dims();
    const mid = n.length ? n.reduce((a, b) => a + b.k, 0) / n.length : 72;
    st.sy = clamp((127 - mid) * st.rh - GH / 2, 0, 128 * st.rh - GH); st.sx = 0; dirty();
  }
  function open(chId) { st.ch = chId || app.p.sel || st.ch; st.sel.clear(); refreshChannels(); W.open(); requestAnimationFrame(focusNotes); }
  function zoom(f, cx) { const { w } = dims(); cx ??= KW + (w - KW) / 2; const t = tickAt(cx); st.ppt = clamp(st.ppt * f, 0.08, 6); st.sx = Math.max(0, t * st.ppt - (cx - KW)); dirty(); }

  function hit(x, y) {
    const k = keyAt(y), arr = notes();
    for (let i = arr.length - 1; i >= 0; i--) { const n = arr[i]; if (n.k === k && x >= gx(n.t) && x <= gx(n.t + n.d) + 1) return n; }
    return null;
  }

  /* ---------------- drawing ---------------- */
  function draw(pos) {
    const { c, w, h: H } = fitCanvas(cv); const GH = H - RH - VH, p = pat(), arr = notes(), C = ch();
    st.sy = clamp(st.sy, 0, Math.max(0, 128 * st.rh - GH));
    c.fillStyle = '#1b1f24'; c.fillRect(0, 0, w, H);
    c.save(); c.beginPath(); c.rect(KW, RH, w - KW, GH); c.clip();
    const kTop = clamp(127 - Math.floor(st.sy / st.rh), 0, 127), kBot = clamp(127 - Math.floor((st.sy + GH) / st.rh), 0, 127);
    const scOn = !!SCALES[st.scale];
    for (let k = kTop; k >= kBot; k--) { const y = gy(k); c.fillStyle = scOn ? (inScale(k) ? (((k - st.root) % 12 + 12) % 12 === 0 ? '#2f3a33' : '#2a3036') : '#1a1d22') : isBlack(k) ? '#1f242a' : '#272d34'; c.fillRect(KW, y, w - KW, st.rh); if (k % 12 === 0) { c.fillStyle = '#3d4550'; c.fillRect(KW, y + st.rh - 1, w - KW, 1); } }
    const t0 = tickAt(KW), t1 = tickAt(w), gstep = st.ppt * STEP >= 7 ? STEP : st.ppt * BEAT >= 7 ? BEAT : BAR;
    for (let t = Math.floor(t0 / gstep) * gstep; t <= t1; t += gstep) { c.fillStyle = t % BAR === 0 ? '#58626e' : t % BEAT === 0 ? '#3a424c' : '#2c333b'; c.fillRect(Math.round(gx(t)), RH, 1, GH); }
    const L = patLen(p), xe = gx(L); if (xe < w) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(Math.max(KW, xe), RH, w, GH); }
    // ghost notes from other channels
    for (const id in p.notes) { if (id === st.ch) continue; const gc = app.chan(id); if (!gc) continue; c.fillStyle = 'rgba(255,255,255,.07)'; for (const n of p.notes[id]) { const x = gx(n.t); if (x > w || x + n.d * st.ppt < KW) continue; c.fillRect(x, gy(n.k) + 1, Math.max(2, n.d * st.ppt - 1), st.rh - 2); } }
    const col = C?.color || '#5b8def';
    for (const n of arr) {
      const x = gx(n.t), y = gy(n.k), nw = Math.max(3, n.d * st.ppt - 1); if (x > w || x + nw < KW || y > RH + GH || y + st.rh < RH) continue;
      const s = st.sel.has(n);
      c.globalAlpha = 0.45 + 0.55 * n.v; c.fillStyle = s ? '#ffe9a8' : col; rrect(c, x, y + 1, nw, st.rh - 2, 3); c.fill(); c.globalAlpha = 1;
      c.strokeStyle = s ? '#fff' : 'rgba(0,0,0,.45)'; c.lineWidth = 1; c.stroke();
      if (n.sl) { c.fillStyle = 'rgba(0,0,0,.55)'; c.beginPath(); c.moveTo(x + 2, y + st.rh - 2); c.lineTo(x + Math.min(nw - 2, 12), y + 2); c.lineTo(x + Math.min(nw - 2, 12), y + st.rh - 2); c.fill(); }
      if (n.po) { c.fillStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(x + 5, y + st.rh / 2, 3, 0, 7); c.fill(); }
      if (nw > 26 && st.rh >= 11) { c.fillStyle = 'rgba(0,0,0,.65)'; c.font = '10px system-ui'; c.fillText(noteName(n.k), x + 4, y + st.rh - 4); }
    }
    if (st.mode === 'select' && st.box) { const b = st.box; c.fillStyle = 'rgba(120,170,255,.15)'; c.strokeStyle = '#8ab4ff'; c.fillRect(b.x, b.y, b.w, b.h); c.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h); }

    { const cn = st.sel.size > 1 ? chordName([...st.sel].map(n => n.k)) : ''; if (st.chordEl.textContent !== cn) st.chordEl.textContent = cn; }
    c.restore();
    // ruler
    c.fillStyle = '#14181d'; c.fillRect(0, 0, w, RH); c.fillStyle = '#9aa4b1'; c.font = '11px system-ui';
    for (let t = Math.floor(t0 / BAR) * BAR; t <= t1; t += BAR) { const x = gx(t); if (x < KW) continue; c.fillRect(x, RH - 8, 1, 8); c.fillText(String(t / BAR + 1), x + 3, 14); }
    // keyboard (keys you're playing live light up)
    const liveOn = app.liveKeys.size > 0;
    if (liveOn) { c.save(); c.beginPath(); c.rect(KW, RH, w - KW, GH); c.clip(); c.fillStyle = 'rgba(125,255,161,.14)'; for (const k of app.liveKeys.keys()) c.fillRect(KW, gy(k), w - KW, st.rh); c.restore(); }
    c.save(); c.beginPath(); c.rect(0, RH, KW, GH); c.clip();
    for (let k = kTop; k >= kBot; k--) {
      const y = gy(k), b = isBlack(k), lit = st.held === k || (liveOn && app.liveKeys.has(k)); c.fillStyle = lit ? '#7dffa1' : b ? '#1a1d21' : '#e9ecef'; c.fillRect(b ? 0 : 0, y, b ? KW * 0.62 : KW, st.rh - 1);
      if (k % 12 === 0) { c.fillStyle = '#555'; c.font = '10px system-ui'; c.fillText(noteName(k), KW - 30, y + st.rh - 3); }
    }
    c.restore();
    // velocity lane
    const vy = RH + GH; c.fillStyle = '#161a1f'; c.fillRect(0, vy, w, VH); c.fillStyle = '#2c333b'; c.fillRect(0, vy, w, 1);
    c.fillStyle = '#6b7480'; c.font = '10px system-ui'; c.fillText('Velocity', 6, vy + 14);
    c.save(); c.beginPath(); c.rect(KW, vy, w - KW, VH); c.clip();
    for (const n of arr) { const x = gx(n.t); if (x < KW - 4 || x > w) continue; const hh = n.v * (VH - 12); c.fillStyle = st.sel.has(n) ? '#ffe9a8' : col; c.fillRect(x, vy + VH - 4 - hh, 3, hh); c.beginPath(); c.arc(x + 1.5, vy + VH - 4 - hh, 3, 0, 7); c.fill(); }
    c.restore();
    c.fillStyle = '#14181d'; c.fillRect(0, 0, KW, RH);
  }

  /* ---------------- interaction ---------------- */
  let drag = null;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    if (!st.ch) return; const { r, GH } = dims(); const x = e.clientX - r.left, y = e.clientY - r.top;
    cv.setPointerCapture(e.pointerId);
    if (y < RH) return;
    if (x < KW && y < RH + GH) { const k = keyAt(y); st.held = k; drag = { mode: 'key', id: app.engine.liveOn(st.ch, k, 0.8), k }; dirty(); return; }
    if (y >= RH + GH) { drag = { mode: 'vel' }; velAt(x, y); return; }
    const n = hit(x, y), k = keyAt(y), t = tickAt(x);
    if (e.button === 2 || st.tool === 'erase') { drag = { mode: 'erase' }; if (n) del([n]); return; }
    if (e.ctrlKey || e.metaKey || st.tool === 'select') { drag = { mode: 'select', x0: x, y0: y, add: e.shiftKey }; if (!e.shiftKey) st.sel.clear(); st.mode = 'select'; return; }
    if (n) {
      if (!st.sel.has(n)) { if (!e.shiftKey) st.sel.clear(); st.sel.add(n); }
      const edge = x > gx(n.t + n.d) - 6 && n.d * st.ppt > 8;
      drag = { mode: edge ? 'resize' : 'move', t0: t, k0: k, n, orig: new Map([...st.sel].map(m => [m, { t: m.t, d: m.d, k: m.k }])), lastK: n.k };
      if (!edge) app.engine.previewNote(st.ch, n.k, n.v, 0.2);
      st.vel = n.v;
    } else {
      st.sel.clear(); const ts = Math.max(0, snapF(t));
      const kk = toScale(k), added = CHORDS[st.chord].map(iv => ({ t: ts, d: st.len, k: clamp(toScale(kk + iv), 0, 127), v: st.vel, ...(st.slide ? { sl: 1 } : st.porta ? { po: 1 } : {}) }));
      notes().push(...added); added.forEach(a => st.sel.add(a));
      added.forEach(a => app.engine.previewNote(st.ch, a.k, a.v, 0.2));
      drag = { mode: 'move', t0: ts, k0: k, n: added[0], orig: new Map(added.map(m => [m, { t: m.t, d: m.d, k: m.k }])), lastK: k, created: true };
    }
    st.mode = drag.mode; dirty(); app.emit('change', 'notes-live');
  });
  cv.addEventListener('pointermove', e => {
    const { r } = dims(); const x = e.clientX - r.left, y = e.clientY - r.top;
    if (!drag) { const n = y > RH && x > KW ? hit(x, y) : null; cv.style.cursor = n && x > gx(n.t + n.d) - 6 ? 'ew-resize' : n ? 'move' : 'default'; if (n) hint(noteName(n.k) + ' · velocity ' + Math.round(n.v * 100) + '%' + (n.pn ? ' · pan ' + (n.pn < 0 ? Math.round(-n.pn * 100) + 'L' : Math.round(n.pn * 100) + 'R') : '') + (n.fp ? ' · ' + (n.fp > 0 ? '+' : '') + n.fp + ' ct' : '')); return; }
    if (drag.mode === 'key') { const k = keyAt(y); if (k !== drag.k) { app.engine.liveOff(st.ch, drag.id); drag.k = k; st.held = k; drag.id = app.engine.liveOn(st.ch, k, 0.8); dirty(); } return; }
    if (drag.mode === 'vel') { velAt(x, y); return; }
    if (drag.mode === 'erase') { const n = hit(x, y); if (n) del([n]); return; }
    if (drag.mode === 'select') { const b = { x: Math.min(drag.x0, x), y: Math.min(drag.y0, y), w: Math.abs(x - drag.x0), h: Math.abs(y - drag.y0) }; st.box = b; if (!drag.add) st.sel.clear(); for (const n of notes()) { const nx = gx(n.t), ny = gy(n.k); if (nx + n.d * st.ppt >= b.x && nx <= b.x + b.w && ny + st.rh >= b.y && ny <= b.y + b.h) st.sel.add(n); } dirty(); return; }
    const t = tickAt(x), k = keyAt(y);
    if (drag.mode === 'move') {
      let dt = snapR(t - drag.t0); let dk = k - drag.k0; if (SCALES[st.scale] && drag.n) { const o = drag.orig.get(drag.n); dk = toScale(o.k + dk) - o.k; }
      const minT = Math.min(...[...drag.orig.values()].map(o => o.t)); if (minT + dt < 0) dt = -minT;
      for (const [n, o] of drag.orig) { n.t = o.t + dt; n.k = clamp(o.k + dk, 0, 127); }
      if (drag.n.k !== drag.lastK) { drag.lastK = drag.n.k; app.engine.previewNote(st.ch, drag.n.k, drag.n.v, 0.15); }
      hint(noteName(drag.n.k) + ' at bar ' + (Math.floor(drag.n.t / BAR) + 1));
    } else if (drag.mode === 'resize') {
      const dd = snapR(t - drag.t0);
      for (const [n, o] of drag.orig) n.d = Math.max(Math.min(st.snap, STEP / 2) || 6, o.d + dd);
      st.len = drag.n.d;
    }
    dirty(); app.emit('change', 'notes-live');
  });
  const up = () => {
    if (!drag) return;
    if (drag.mode === 'key') { app.engine.liveOff(st.ch, drag.id); st.held = null; }
    else if (drag.mode !== 'select') app.commit('notes');
    if (drag.mode === 'move' && !drag.created) st.len = drag.n.d;
    drag = null; st.mode = null; st.box = null; dirty();
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  function velAt(x, y) {
    const { GH } = dims(); const v = clamp(1 - (y - RH - GH - 4) / (VH - 12), 0.02, 1); let any = false;
    for (const n of notes()) if (Math.abs(gx(n.t) - x) <= 5 && (!st.sel.size || st.sel.has(n))) { n.v = v; any = true; }
    if (any) { hint('Velocity ' + Math.round(v * 100) + '%'); st.vel = v; dirty(); app.emit('change', 'notes-live'); }
  }
  function del(list) { const a = notes(); for (const n of list) { const i = a.indexOf(n); if (i >= 0) a.splice(i, 1); st.sel.delete(n); } dirty(); app.emit('change', 'notes-live'); }
  function target() { return st.sel.size ? [...st.sel] : notes(); }
  function toolsMenu(e) {
    const op = fn => () => { const a = target(); if (!a.length) return; fn(a); app.commit('notes'); };
    popup(e.clientX, e.clientY, [
      { title: st.sel.size ? `${st.sel.size} selected notes` : 'All notes in this channel' },
      { label: 'Quantize start', key: 'Ctrl+Q', fn: op(a => a.forEach(n => { n.t = Math.max(0, snapR(n.t)); })) },
      { label: 'Quantize start + length', fn: op(a => a.forEach(n => { n.t = Math.max(0, snapR(n.t)); n.d = Math.max(st.snap, snapR(n.d)); })) },
      { label: 'Legato (stretch to next note)', fn: op(a => { const starts = [...new Set(a.map(n => n.t))].sort((x, y) => x - y); a.forEach(n => { const nx = starts.find(t => t > n.t); if (nx != null) n.d = nx - n.t; }); }) },
      { label: 'Chop into snap-size pieces', fn: op(a => { const arr = notes(); for (const n of a) { if (n.d <= st.snap) continue; const i = arr.indexOf(n); const parts = []; for (let t = n.t; t < n.t + n.d; t += st.snap) parts.push({ ...n, t, d: Math.min(st.snap, n.t + n.d - t) }); arr.splice(i, 1, ...parts); st.sel.delete(n); } }) },
      { label: 'Arpeggiate chords (up)', fn: op(a => arp(a, 'up')) },
      { label: 'Arpeggiate chords (up-down)', fn: op(a => arp(a, 'updown')) },
      { label: 'Strum chords', fn: op(a => { const g = groups(a); for (const ns of g) ns.sort((x, y) => x.k - y.k).forEach((n, i) => { n.t += i * 4; n.d = Math.max(6, n.d - i * 4); }); }) },
      { label: 'Randomize… (velocity, pan, pitch, timing)', key: 'Alt+R', fn: () => randomizer() },
      { label: 'Randomize velocity', fn: op(a => a.forEach(n => { n.v = clamp(n.v + (Math.random() - 0.5) * 0.35, 0.15, 1); })) },
      { label: 'Humanize timing', fn: op(a => a.forEach(n => { n.t = Math.max(0, n.t + Math.round((Math.random() - 0.5) * 6)); })) },
      { label: 'Flip horizontally', fn: op(a => { const s0 = Math.min(...a.map(n => n.t)), e0 = Math.max(...a.map(n => n.t + n.d)); a.forEach(n => { n.t = s0 + (e0 - (n.t + n.d)); }); }) },
      { label: 'Flip vertically', fn: op(a => { const lo = Math.min(...a.map(n => n.k)), hi = Math.max(...a.map(n => n.k)); a.forEach(n => { n.k = lo + hi - n.k; }); }) },
      { label: 'Transpose up an octave', fn: op(a => a.forEach(n => { n.k = clamp(n.k + 12, 0, 127); })) },
      { label: 'Transpose down an octave', fn: op(a => a.forEach(n => { n.k = clamp(n.k - 12, 0, 127); })) },
      SCALES[st.scale] ? { label: 'Snap notes to ' + NOTES[st.root] + ' ' + st.scale, fn: op(a => a.forEach(n => { n.k = toScale(n.k); })) } : null,
      '-',
      { label: 'Make slide notes', fn: op(a => a.forEach(n => { n.sl = 1; delete n.po; })) },
      { label: 'Make portamento notes', fn: op(a => a.forEach(n => { n.po = 1; delete n.sl; })) },
      { label: 'Clear slide / porta', fn: op(a => a.forEach(n => { delete n.sl; delete n.po; })) },
      '-',
      { label: '♫ Chord progression…', fn: () => chordTool() },
      { label: '✦ Riff generator…', fn: () => riffTool() },
      '-',
      { label: 'Select all', key: 'Ctrl+A', fn: () => { notes().forEach(n => st.sel.add(n)); dirty(); } },
      { label: 'Delete', key: 'Del', fn: () => { del(target()); app.commit('notes'); } }
    ]);
  }
  function dialog(title, body, onApply, applyLabel = 'Insert') {
    const ok = h('button', { class: 'btn pri' }, applyLabel), cancel = h('button', { class: 'btn' }, 'Close');
    const ov = h('div', { class: 'dlg-ov' }, h('div', { class: 'dlg tooldlg' }, h('div', { class: 'dlg-t' }, title), body, h('div', { class: 'dlg-row' }, cancel, ok)));
    document.body.append(ov); cancel.onclick = () => ov.remove(); ok.onclick = () => { onApply(); };
    ov.addEventListener('keydown', e => e.stopPropagation());
    return ov;
  }
  const row = (label, el) => h('label', { class: 'dlg-field' }, h('span', null, label), el);
  function chordTool() {
    if (!st.ch) return;
    const progs = Object.keys(PROGRESSIONS);
    const f = { prog: progs[0], root: st.root, size: 3, bars: 1, oct: 4, bass: true, replace: true };
    const progSel = select(progs, f.prog, v => { f.prog = v; }, ''), rootSel = select(NOTES.map((n, i) => [n, i]), f.root, v => { f.root = +v; }, '');
    const sizeSel = select([['Triads', 3], ['7th chords', 4], ['9th chords', 5]], 3, v => { f.size = +v; }, ''), barsSel = select([['2 beats', 0.5], ['1 bar', 1], ['2 bars', 2]], 1, v => { f.bars = +v; }, '');
    const octSel = select([['C3', 3], ['C4', 4], ['C5', 5]], 4, v => { f.oct = +v; }, '');
    const bassT = toggle('Add bass note', true, v => { f.bass = v; }), repT = toggle('Replace notes', true, v => { f.replace = v; });
    const make = () => { const P = PROGRESSIONS[f.prog]; return progression({ root: f.root, scale: P.scale, deg: P.deg, size: f.size, barsPer: f.bars, octave: f.oct, bass: f.bass }); };
    const ov = dialog('Chord progression', h('div', { class: 'dlg-form' }, row('Progression', progSel), row('Key', rootSel), row('Chords', sizeSel), row('Length each', barsSel), row('Octave', octSel), h('div', { class: 'dlg-field' }, bassT, repT),
      h('button', { class: 'btn sm', onclick: () => { const ns = make(), byT = {}; ns.forEach(n => (byT[n.t] ||= []).push(n)); Object.values(byT).forEach((g, i) => setTimeout(() => g.forEach(n => app.engine.previewNote(st.ch, n.k, 0.6, 0.45)), i * 500)); } }, '▶ Preview')), () => {
      const arr = notes(), ns = make(); if (f.replace) arr.length = 0; arr.push(...ns); st.sel = new Set(ns); app.commit('notes'); ov.remove(); toast('Inserted ' + f.prog.split('(')[0].trim());
    });
  }
  function riffTool() {
    if (!st.ch) return;
    const f = { root: st.root, scale: st.scale !== 'No scale' ? st.scale : 'Minor', bars: 2, step: 24, density: 0.65, oct: 5, range: 1, replace: true, seed: Math.floor(Math.random() * 1e9) };
    const make = () => riff({ root: f.root, scale: f.scale, bars: f.bars, octave: f.oct, step: f.step, density: f.density, range: f.range, seed: f.seed });
    const rootSel = select(NOTES.map((n, i) => [n, i]), f.root, v => { f.root = +v; }, ''), scSel = select(Object.keys(SCALES).filter(k => SCALES[k]), f.scale, v => { f.scale = v; }, '');
    const barsSel = select([['1 bar', 1], ['2 bars', 2], ['4 bars', 4]], 2, v => { f.bars = +v; }, ''), stepSel = select([['1/16', 24], ['1/8', 48], ['1/8 triplet', 32]], 24, v => { f.step = +v; }, '');
    const denSel = select([['Sparse', 0.35], ['Medium', 0.65], ['Busy', 0.9]], 0.65, v => { f.density = +v; }, ''), octSel = select([['C4', 4], ['C5', 5], ['C6', 6]], 5, v => { f.oct = +v; }, '');
    const rngSel = select([['1 octave', 0], ['2 octaves', 1]], 1, v => { f.range = +v; }, ''), repT = toggle('Replace notes', true, v => { f.replace = v; });
    const apply = () => { const arr = notes(), ns = make(); if (f.replace) arr.length = 0; arr.push(...ns); st.sel = new Set(ns); app.commit('notes'); };
    dialog('Riff generator', h('div', { class: 'dlg-form' }, row('Key', rootSel), row('Scale', scSel), row('Length', barsSel), row('Rhythm', stepSel), row('Density', denSel), row('Octave', octSel), row('Range', rngSel), h('div', { class: 'dlg-field' }, repT),
      h('div', { class: 'fx-tip' }, 'Each press of Generate rolls a new riff into the pattern (Ctrl+Z to go back).')), () => { f.seed = Math.floor(Math.random() * 1e9); apply(); if (!app.engine.playing) app.engine.play(); }, '🎲 Generate');
  }
  function groups(a) { const m = new Map(); for (const n of a) { if (!m.has(n.t)) m.set(n.t, []); m.get(n.t).push(n); } return [...m.values()].filter(g => g.length > 1); }
  function arp(a, mode) {
    const arr = notes();
    for (const g of groups(a)) {
      const keys = g.map(n => n.k).sort((x, y) => x - y), seq = mode === 'updown' && keys.length > 2 ? [...keys, ...keys.slice(1, -1).reverse()] : keys;
      const t0 = g[0].t, dur = Math.max(...g.map(n => n.d)), stp = st.snap > 1 ? st.snap : STEP, v = g[0].v;
      for (const n of g) { arr.splice(arr.indexOf(n), 1); st.sel.delete(n); }
      for (let t = t0, i = 0; t < t0 + dur; t += stp, i++) { const nn = { t, d: Math.min(stp, t0 + dur - t), k: seq[i % seq.length], v }; arr.push(nn); st.sel.add(nn); }
    }
  }
  // Randomizer (Alt+R): live-previewed random velocity / pan / fine pitch / timing / length on the selection (or all notes).
  function randomizer() {
    if (document.querySelector('.dlg.rnd')) { reroll?.(); return; }
    const a = st.sel.size ? [...st.sel] : notes(); if (!a.length) { toast('No notes to randomize'); return; }
    const orig = a.map(n => ({ v: n.v, pn: n.pn, fp: n.fp, t: n.t, d: n.d })), amt = st.rnd ||= { vel: 0.5, pan: 0, fine: 0, time: 0, len: 0 };
    let seeds; const roll = () => { seeds = a.map(() => Array.from({ length: 5 }, () => Math.random() * 2 - 1)); };
    const put = () => {
      a.forEach((n, i) => {
        const o = orig[i], r = seeds[i];
        n.v = clamp(o.v + r[0] * amt.vel * 0.7, 0.05, 1);
        const pn = clamp((o.pn || 0) + r[1] * amt.pan, -1, 1); if (Math.abs(pn) < 0.005) delete n.pn; else n.pn = Math.round(pn * 100) / 100;
        const fp = Math.round((o.fp || 0) + r[2] * amt.fine * 100); if (!fp) delete n.fp; else n.fp = fp;
        n.t = Math.max(0, Math.round(o.t + r[3] * amt.time * STEP / 2));
        n.d = Math.max(3, Math.round(o.d * (1 + r[4] * amt.len * 0.6)));
      });
      app.touch('notes-live'); dirty();
    };
    roll();
    const close = keep => { ov.remove(); removeEventListener('keydown', kd, true); reroll = null; if (keep) app.commit('notes'); else { a.forEach((n, i) => { Object.assign(n, orig[i]); if (orig[i].pn == null) delete n.pn; if (orig[i].fp == null) delete n.fp; }); app.touch('notes'); } };
    reroll = () => { roll(); put(); };
    const K = (k, label, unit) => knob({ label, min: 0, max: 1, def: 0, value: amt[k], unit, size: 40, onInput: v => { amt[k] = v; put(); }, onCommit: () => {} });
    const ov = h('div', { class: 'dlg-ov clear' }, h('div', { class: 'dlg rnd' },
      h('div', { class: 'dlg-t' }, 'Randomize ' + a.length + (st.sel.size ? ' selected' : '') + ' note' + (a.length > 1 ? 's' : '')),
      h('div', { class: 'rnd-k' }, K('vel', 'Velocity', '%'), K('pan', 'Pan', '%'), K('fine', 'Fine pitch', '%'), K('time', 'Timing', '%'), K('len', 'Length', '%')),
      h('div', { class: 'fx-tip' }, 'Turn a knob up to add more randomness. Press Alt+R again (or Re-roll) for new random values.'),
      h('div', { class: 'dlg-b' }, h('button', { class: 'btn', onclick: () => reroll() }, '🎲 Re-roll'), h('span', { style: { flex: 1 } }),
        h('button', { class: 'btn', onclick: () => close(false) }, 'Cancel'), h('button', { class: 'btn pri', onclick: () => close(true) }, 'Apply'))));
    const kd = e => { if (e.target?.closest?.('.typein') || /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || '')) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(true); } else if (e.altKey && e.code === 'KeyR') { e.preventDefault(); e.stopPropagation(); reroll(); } };
    addEventListener('keydown', kd, true); ov.addEventListener('pointerdown', e => { if (e.target === ov) close(true); });
    document.body.append(ov); put();
  }
  let reroll = null;
  function quantize() { const a = st.sel.size ? [...st.sel] : notes(); for (const n of a) n.t = Math.max(0, snapR(n.t)); app.commit('notes'); }
  cv.addEventListener('wheel', e => {
    e.preventDefault(); const { r } = dims();
    if (e.ctrlKey || e.metaKey) zoom(e.deltaY < 0 ? 1.15 : 0.87, e.clientX - r.left);
    else if (e.altKey) { st.rh = clamp(st.rh * (e.deltaY < 0 ? 1.1 : 0.9), 7, 30); }
    else if (e.shiftKey) st.sx = Math.max(0, st.sx + e.deltaY);
    else { st.sy += e.deltaY; st.sx = Math.max(0, st.sx + e.deltaX); }
    dirty();
  }, { passive: false });

  W.keys = e => {
    const a = notes(), ctrl = e.ctrlKey || e.metaKey;
    if (e.key === 'Delete' || e.key === 'Backspace') { del([...st.sel]); app.commit('notes'); return true; }
    if (ctrl && e.key.toLowerCase() === 'a') { a.forEach(n => st.sel.add(n)); dirty(); return true; }
    if (ctrl && e.key.toLowerCase() === 'q') { quantize(); return true; }
    if (e.altKey && e.code === 'KeyR') { e.preventDefault(); randomizer(); return true; }
    if (ctrl && e.key.toLowerCase() === 'c') { st.clip = [...st.sel].map(n => ({ ...n })); return true; }
    if (ctrl && (e.key.toLowerCase() === 'v' || e.key.toLowerCase() === 'd' || e.key.toLowerCase() === 'b')) {
      const src = e.key.toLowerCase() === 'v' ? st.clip : [...st.sel].map(n => ({ ...n })); if (!src?.length) return true;
      const s = Math.min(...src.map(n => n.t)), en = Math.max(...src.map(n => n.t + n.d)), shift = Math.ceil((en - s) / BEAT) * BEAT || BEAT;
      st.sel.clear(); const out = src.map(n => ({ ...n, t: n.t + shift })); a.push(...out); out.forEach(n => st.sel.add(n));
      if (e.key.toLowerCase() === 'v') st.clip = out.map(n => ({ ...n }));
      app.commit('notes'); return true;
    }
    if (st.sel.size && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { const d = (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 12 : 1); for (const n of st.sel) n.k = clamp(n.k + d, 0, 127); app.commit('notes'); return true; }
    if (st.sel.size && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { const d = (e.key === 'ArrowRight' ? 1 : -1) * st.snap; for (const n of st.sel) n.t = Math.max(0, n.t + d); app.commit('notes'); return true; }
    return false;
  };

  app.on('change', w => {
    if (w === 'all' || w === 'notes' || w === 'pattern' || w === 'patterns' || w === 'undo') st.sel.clear();
    if (w !== 'param' && w !== 'notes-live') refreshChannels();
    dirty();
  });
  W.onResize(dirty);
  app.on('live', key => {
    if (!W.isOpen()) return;
    if (app.liveKeys.has(key)) { const H = cv.clientHeight, y = gy(key); if (y < RH || y + st.rh > H - VH) st.sy = Math.max(0, (127 - key) * st.rh - (H - RH - VH) / 2); } // bring played notes into view
    dirty(); app.kick?.();
  });
  W.body.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
  W.body.addEventListener('drop', e => { const f = [...(e.dataTransfer?.files || [])].find(f => /\.midi?$/i.test(f.name)); if (!f || !st.ch) return; e.preventDefault(); e.stopPropagation(); app.importMidiFile(f, st.ch); });
  refreshChannels();
  // The playhead is a GPU-moved overlay, so the roll only repaints when something actually changes.
  let phX = null;
  function frame(pos) {
    if (!W.isOpen()) return; if (st.dirty) { draw(); st.dirty = false; }
    const ph = app.patternPlayhead(pat().id, pos), w = cv.clientWidth; let x = ph == null ? null : Math.round(gx(ph));
    if (x != null && (x < KW || x > w)) x = null;
    if (x === phX) return; phX = x;
    if (x == null) phEl.hidden = true; else { phEl.hidden = false; phEl.style.top = (RH - 8) + 'px'; phEl.style.bottom = VH + 'px'; phEl.style.transform = `translateX(${x}px)`; }
  }
  return { W, open, frame };
}
