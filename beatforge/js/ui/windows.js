// windows.js — floating, draggable, resizable windows inside the desk area.
import { h, clamp } from '../util.js';

const W = new Map(); let z = 20, desk = null, app = null;
const LKEY = 'bf_layout_v2'; let layout = {};
try { layout = JSON.parse(localStorage.getItem(LKEY)) || {}; } catch { layout = {}; }
const saveLayout = () => { clearTimeout(saveLayout.t); saveLayout.t = setTimeout(() => { try { localStorage.setItem(LKEY, JSON.stringify(layout)); } catch { /* */ } }, 400); };

export function initWindows(a, d) {
  app = a; desk = d;
  addEventListener('resize', () => W.forEach(w => w.isOpen() && w.apply()));
}
export const getWin = id => W.get(id);
export const allWins = () => [...W.values()];
export function resetLayout() { layout = {}; try { localStorage.removeItem(LKEY); } catch { /* */ } }

export function win(id, title, o = {}) {
  if (W.has(id)) return W.get(id);
  const tt = h('span', { class: 'wtitle' }, title), tools = h('div', { class: 'wtools' });
  const xb = h('button', { class: 'wx', title: 'Close' }, '✕'), bar = h('div', { class: 'wbar' }, tt, tools, xb);
  const body = h('div', { class: 'wbody' }), rz = h('div', { class: 'wrz' });
  const el = h('div', { class: 'win' + (o.cls ? ' ' + o.cls : ''), dataset: { id } }, bar, body, rz);
  desk.append(el);
  const def = typeof o.def === 'function' ? o.def() : (o.def || { x: 60, y: 40, w: 600, h: 400 });
  const st = { ...def, open: o.open !== false, ...(o.temp ? {} : layout[id] || {}) };
  const w = {
    id, el, body, tools, bar, resizeFns: [], keys: null,
    apply() {
      const dw = desk.clientWidth || 800, dh = desk.clientHeight || 500;
      st.w = clamp(st.w, o.minW || 240, Math.max(240, dw)); st.h = clamp(st.h, o.minH || 120, Math.max(120, dh));
      st.x = clamp(st.x, 0, Math.max(0, dw - 80)); st.y = clamp(st.y, 0, Math.max(0, dh - 34));
      Object.assign(el.style, { left: st.x + 'px', top: st.y + 'px', width: st.w + 'px', height: st.h + 'px' });
    },
    persist() { if (!o.temp) { layout[id] = { x: st.x, y: st.y, w: st.w, h: st.h, open: w.isOpen() }; saveLayout(); } },
    open() { el.hidden = false; w.apply(); w.front(); w.persist(); w.resizeFns.forEach(f => f()); o.onOpen?.(); app.emit('wins'); return w; },
    close() { el.hidden = true; w.persist(); o.onClose?.(); if (o.temp) { el.remove(); W.delete(id); } if (app.activeWin === id) app.activeWin = null; app.emit('wins'); },
    toggle() { w.isOpen() ? w.close() : w.open(); },
    isOpen() { return !el.hidden && el.isConnected; },
    front() { el.style.zIndex = ++z; app.activeWin = id; for (const x of W.values()) x.el.classList.toggle('active', x === w); },
    setTitle(t) { tt.textContent = t; },
    onResize(f) { w.resizeFns.push(f); }
  };
  el.hidden = !st.open;
  el.addEventListener('pointerdown', () => w.front(), true);
  xb.onclick = () => w.close();
  const isCtl = e => e.target.closest('button,input,select,.knob,.numbox');
  bar.addEventListener('pointerdown', e => {
    if (isCtl(e) || e.button !== 0) return; e.preventDefault(); bar.setPointerCapture(e.pointerId);
    const ox = e.clientX - st.x, oy = e.clientY - st.y;
    const mv = ev => { st.x = ev.clientX - ox; st.y = ev.clientY - oy; w.apply(); };
    const up = () => { bar.removeEventListener('pointermove', mv); bar.removeEventListener('pointerup', up); w.persist(); };
    bar.addEventListener('pointermove', mv); bar.addEventListener('pointerup', up);
  });
  bar.addEventListener('dblclick', e => {
    if (isCtl(e)) return;
    if (st.max) { Object.assign(st, st.max); st.max = null; } else { st.max = { x: st.x, y: st.y, w: st.w, h: st.h }; Object.assign(st, { x: 0, y: 0, w: desk.clientWidth, h: desk.clientHeight }); }
    w.apply(); w.persist(); w.resizeFns.forEach(f => f());
  });
  rz.addEventListener('pointerdown', e => {
    e.preventDefault(); rz.setPointerCapture(e.pointerId); const sx = e.clientX, sy = e.clientY, sw = st.w, sh = st.h;
    const mv = ev => { st.w = sw + ev.clientX - sx; st.h = sh + ev.clientY - sy; w.apply(); w.resizeFns.forEach(f => f()); };
    const up = () => { rz.removeEventListener('pointermove', mv); rz.removeEventListener('pointerup', up); w.persist(); };
    rz.addEventListener('pointermove', mv); rz.addEventListener('pointerup', up);
  });
  W.set(id, w); w.apply(); if (st.open) w.front();
  return w;
}
