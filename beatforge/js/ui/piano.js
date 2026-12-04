// piano.js — Piano roll: draw/move/resize/erase notes, rubber-band select, velocity lane, chords, ghost notes.
import { h, select, fitCanvas, rrect, noteName, isBlack, clamp, hint } from '../util.js';
import { win } from './windows.js';
import { STEP, BEAT, BAR, patLen } from '../state.js';

const SNAPS = [['Bar', BAR], ['Beat', BEAT], ['1/2 beat', 48], ['Step (1/4 beat)', STEP], ['1/2 step', 12], ['1/3 beat', 32], ['1/6 beat', 16], ['None', 1]];
const CHORDS = { 'No chord': [0], Major: [0, 4, 7], Minor: [0, 3, 7], Dim: [0, 3, 6], Aug: [0, 4, 8], Sus2: [0, 2, 7], Sus4: [0, 5, 7], Maj7: [0, 4, 7, 11], Min7: [0, 3, 7, 10], Dom7: [0, 4, 7, 10], Min9: [0, 3, 7, 10, 14], Maj9: [0, 4, 7, 11, 14], Power: [0, 7, 12] };
const KW = 58, RH = 22, VH = 70;

export function initPiano(app) {
  const W = win('piano', 'Piano roll', { def: { x: 70, y: 50, w: 920, h: 500 }, open: false, minW: 420, minH: 240 });
  const st = { ch: null, sx: 0, sy: 0, ppt: 0.75, rh: 14, snap: STEP, len: STEP, vel: 0.78, chord: 'No chord', tool: 'draw', sel: new Set(), mode: null, dirty: true, clip: null };
  const chSel = h('select', { class: 'sel sm' }); chSel.onchange = () => { st.ch = chSel.value; st.sel.clear(); app.p.sel = st.ch; app.touch('sel'); };
  chSel.addEventListener('keydown', e => e.stopPropagation());
  const snapSel = select(SNAPS.map(s => [s[0], s[1]]), STEP, v => { st.snap = +v; }, 'sm');
  const chordSel = select(Object.keys(CHORDS), st.chord, v => { st.chord = v; }, 'sm');
  const toolBtns = {};
  const tb = (k, label, tip) => { const b = h('button', { class: 'tbtn' + (st.tool === k ? ' on' : ''), title: tip }, label); b.onclick = () => { st.tool = k; for (const x in toolBtns) toolBtns[x].classList.toggle('on', x === k); }; toolBtns[k] = b; return b; };
  W.tools.append(h('span', { class: 'wlbl' }, 'Channel'), chSel, h('span', { class: 'wlbl' }, 'Snap'), snapSel, chordSel,
    tb('draw', '✎', 'Draw — click to add, drag to move, drag the right edge to resize, right-click to delete'), tb('erase', '⌫', 'Erase'), tb('select', '⬚', 'Select (or hold Ctrl)'),
    h('button', { class: 'tbtn', title: 'Quantize (Ctrl+Q)', onclick: () => quantize() }, 'Q'),
    h('button', { class: 'tbtn', title: 'Zoom out', onclick: () => zoom(0.8) }, '－'), h('button', { class: 'tbtn', title: 'Zoom in', onclick: () => zoom(1.25) }, '＋'));
  const cv = h('canvas', { class: 'pr-cv' }); W.body.append(cv); W.body.classList.add('cvwrap');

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
    for (let k = kTop; k >= kBot; k--) { const y = gy(k); c.fillStyle = isBlack(k) ? '#1f242a' : '#272d34'; c.fillRect(KW, y, w - KW, st.rh); if (k % 12 === 0) { c.fillStyle = '#3d4550'; c.fillRect(KW, y + st.rh - 1, w - KW, 1); } }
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
      if (nw > 26 && st.rh >= 11) { c.fillStyle = 'rgba(0,0,0,.65)'; c.font = '10px system-ui'; c.fillText(noteName(n.k), x + 4, y + st.rh - 4); }
    }
    if (st.mode === 'select' && st.box) { const b = st.box; c.fillStyle = 'rgba(120,170,255,.15)'; c.strokeStyle = '#8ab4ff'; c.fillRect(b.x, b.y, b.w, b.h); c.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h); }
    const ph = app.patternPlayhead(p.id, pos); if (ph != null) { c.fillStyle = '#7dffa1'; c.fillRect(Math.round(gx(ph)), RH, 2, GH); }
    c.restore();
    // ruler
    c.fillStyle = '#14181d'; c.fillRect(0, 0, w, RH); c.fillStyle = '#9aa4b1'; c.font = '11px system-ui';
    for (let t = Math.floor(t0 / BAR) * BAR; t <= t1; t += BAR) { const x = gx(t); if (x < KW) continue; c.fillRect(x, RH - 8, 1, 8); c.fillText(String(t / BAR + 1), x + 3, 14); }
    if (ph != null) { const x = gx(ph); c.fillStyle = '#7dffa1'; c.beginPath(); c.moveTo(x - 5, RH - 8); c.lineTo(x + 5, RH - 8); c.lineTo(x, RH); c.fill(); }
    // keyboard
    c.save(); c.beginPath(); c.rect(0, RH, KW, GH); c.clip();
    for (let k = kTop; k >= kBot; k--) {
      const y = gy(k), b = isBlack(k); c.fillStyle = st.held === k ? '#7dffa1' : b ? '#1a1d21' : '#e9ecef'; c.fillRect(b ? 0 : 0, y, b ? KW * 0.62 : KW, st.rh - 1);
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
      const added = CHORDS[st.chord].map(iv => ({ t: ts, d: st.len, k: clamp(k + iv, 0, 127), v: st.vel }));
      notes().push(...added); added.forEach(a => st.sel.add(a));
      added.forEach(a => app.engine.previewNote(st.ch, a.k, a.v, 0.2));
      drag = { mode: 'move', t0: ts, k0: k, n: added[0], orig: new Map(added.map(m => [m, { t: m.t, d: m.d, k: m.k }])), lastK: k, created: true };
    }
    st.mode = drag.mode; dirty(); app.emit('change', 'notes-live');
  });
  cv.addEventListener('pointermove', e => {
    const { r } = dims(); const x = e.clientX - r.left, y = e.clientY - r.top;
    if (!drag) { const n = y > RH && x > KW ? hit(x, y) : null; cv.style.cursor = n && x > gx(n.t + n.d) - 6 ? 'ew-resize' : n ? 'move' : 'default'; if (n) hint(noteName(n.k) + ' · velocity ' + Math.round(n.v * 100) + '%'); return; }
    if (drag.mode === 'key') { const k = keyAt(y); if (k !== drag.k) { app.engine.liveOff(st.ch, drag.id); drag.k = k; st.held = k; drag.id = app.engine.liveOn(st.ch, k, 0.8); dirty(); } return; }
    if (drag.mode === 'vel') { velAt(x, y); return; }
    if (drag.mode === 'erase') { const n = hit(x, y); if (n) del([n]); return; }
    if (drag.mode === 'select') { const b = { x: Math.min(drag.x0, x), y: Math.min(drag.y0, y), w: Math.abs(x - drag.x0), h: Math.abs(y - drag.y0) }; st.box = b; if (!drag.add) st.sel.clear(); for (const n of notes()) { const nx = gx(n.t), ny = gy(n.k); if (nx + n.d * st.ppt >= b.x && nx <= b.x + b.w && ny + st.rh >= b.y && ny <= b.y + b.h) st.sel.add(n); } dirty(); return; }
    const t = tickAt(x), k = keyAt(y);
    if (drag.mode === 'move') {
      let dt = snapR(t - drag.t0); const dk = k - drag.k0;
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
  refreshChannels();
  function frame(pos) { if (!W.isOpen()) return; if (st.dirty || pos) { draw(pos); st.dirty = false; } }
  return { W, open, frame };
}
