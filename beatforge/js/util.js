// util.js — DOM helpers, controls (knob, fader, numbox), menus, canvas helpers.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];

export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
    else if (k === 'html') e.innerHTML = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2).toLowerCase(), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return e;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
export const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
// Same octave naming as most beat-making DAWs: MIDI 60 = C5.
export const noteName = m => NOTES[((m % 12) + 12) % 12] + Math.floor(m / 12);
export const isBlack = m => [1, 3, 6, 8, 10].includes(((m % 12) + 12) % 12);
export const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- hint bar ---------- */
let hintEl = null;
export function setHintEl(e) { hintEl = e; }
export function hint(t) { if (hintEl) hintEl.textContent = t || ''; }
export function hintable(el, fn) {
  el.addEventListener('pointerenter', () => hint(typeof fn === 'function' ? fn() : fn));
  el.addEventListener('pointerleave', () => hint(''));
  return el;
}

/* ---------- value mapping / formatting ---------- */
function mapper(o) {
  const { min, max } = o; const c = o.curve || 'lin';
  if (c === 'log') return { n: v => Math.log(v / min) / Math.log(max / min), v: n => min * Math.pow(max / min, n) };
  if (c === 'pow2') return { n: v => Math.sqrt(Math.max(0, (v - min) / (max - min))), v: n => min + (max - min) * n * n };
  return { n: v => (v - min) / (max - min), v: n => min + (max - min) * n };
}
export function fmtParam(o, v) {
  if (o.fmt) return o.fmt(v);
  const u = o.unit || '';
  if (u === 'Hz') return v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 1 : 2) + ' kHz' : (v < 10 ? v.toFixed(2) : Math.round(v)) + ' Hz';
  if (u === 'ms') return (v < 10 ? v.toFixed(1) : Math.round(v)) + ' ms';
  if (u === 's') return v < 1 ? Math.round(v * 1000) + ' ms' : v.toFixed(2) + ' s';
  if (u === '%') return Math.round(v * 100) + '%';
  if (u === 'dB') return (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
  if (u === 'st') return (v > 0 ? '+' : '') + (Number.isInteger(v) ? v : v.toFixed(1)) + ' st';
  if (u === 'ct') return (v > 0 ? '+' : '') + Math.round(v) + ' ct';
  if (u === 'pan') return Math.abs(v) < 0.01 ? 'Centered' : Math.round(Math.abs(v) * 100) + '% ' + (v < 0 ? 'left' : 'right');
  if (u === 'gain') return v <= 0.00001 ? '-inf dB' : (20 * Math.log10(v)).toFixed(1) + ' dB';
  if (u === 'x') return v.toFixed(2) + 'x';
  if (o.step >= 1) return String(Math.round(v));
  return v.toFixed(2) + (u ? ' ' + u : '');
}

/* ---------- typed values (right-click → Type in value) ---------- */
// Understands things like "1.2k", "800 hz", "-3 db", "50%", "200ms", "1.5 s", "30L", "R", "+4 st".
export function parseTyped(o, str) {
  let t = String(str).trim().toLowerCase().replace(',', '.'); if (!t) return null;
  const u = o.unit || '';
  if (u === 'pan') {
    if (t === 'c' || t === 'center' || t === 'centre') return 0;
    const m = /^([-+]?\d*\.?\d+)?\s*%?\s*([lr])?$/.exec(t); if (!m) return null;
    let v = m[1] == null ? 100 : parseFloat(m[1]); if (m[2] === 'l') v = -Math.abs(v); else if (m[2] === 'r') v = Math.abs(v);
    return Math.abs(v) > 1 || m[2] || t.includes('%') ? v / 100 : v;
  }
  const m = /^([-+]?\d*\.?\d+)\s*(k?)\s*([a-z%:]*)$/.exec(t); if (!m) return null;
  let v = parseFloat(m[1]) * (m[2] === 'k' ? 1000 : 1); const suf = m[3];
  if (u === '%') return suf === '%' || Math.abs(v) > (o.max ?? 1) * 1.0001 ? v / 100 : v;
  if (u === 's') return suf === 'ms' ? v / 1000 : v;
  if (u === 'ms') return suf === 's' ? v * 1000 : v;
  if (u === 'gain') return suf === 'x' ? v : (v <= -100 ? 0 : Math.pow(10, v / 20)); // typed in dB
  return v;
}
export function typeIn(e, o, cur, apply) {
  const box = h('div', { class: 'typein' }), lab = h('div', { class: 'typein-l' }, (o.label || o.hl || 'Value') + (o.unit && o.unit !== 'pan' && o.unit !== 'gain' ? ' (' + o.unit + ')' : o.unit === 'gain' ? ' (dB)' : ''));
  const shown = o.unit === 'gain' ? (cur <= 0.00001 ? '-inf' : (20 * Math.log10(cur)).toFixed(2)) : o.unit === '%' ? String(+(cur * 100).toFixed(2)) : o.unit === 'pan' ? String(Math.round(cur * 100)) : String(+(+cur).toFixed(4));
  const inp = h('input', { class: 'typein-i', value: shown, spellcheck: 'false' });
  const err = h('div', { class: 'typein-e' });
  box.append(lab, inp, err); document.body.append(box);
  const r = box.getBoundingClientRect();
  box.style.left = Math.min(e.clientX, innerWidth - r.width - 6) + 'px'; box.style.top = Math.min(e.clientY, innerHeight - r.height - 6) + 'px';
  inp.focus(); inp.select();
  const close = () => { box.remove(); document.removeEventListener('pointerdown', out, true); };
  const out = ev => { if (!box.contains(ev.target)) close(); };
  setTimeout(() => document.addEventListener('pointerdown', out, true));
  inp.addEventListener('keydown', ev => {
    ev.stopPropagation();
    if (ev.key === 'Escape') close();
    if (ev.key === 'Enter') { const v = parseTyped(o, inp.value); if (v == null || isNaN(v)) { err.textContent = 'Try e.g. ' + ({ Hz: '1.2k or 800', dB: '-3', '%': '50', s: '0.25 or 250ms', ms: '120', pan: '30L, C or 20R', gain: '-6 (dB)' }[o.unit] || 'a number'); return; } apply(clamp(v, o.min, o.max)); close(); }
  });
}
// Right-click menu shared by knobs, faders and sliders.
function ctlMenu(e, o, get, setAndCommit) {
  e.preventDefault(); e.stopPropagation();
  const items = [{ label: 'Type in value…', fn: () => typeIn(e, o, get(), setAndCommit) }, { label: 'Reset to default', fn: () => setAndCommit(o.def ?? o.min) }];
  if (o.menu) o.menu(e, items); else popup(e.clientX, e.clientY, [{ title: (o.label || o.hl || 'Control') + ': ' + fmtParam(o, get()) }, ...items]);
}

/* ---------- knob ---------- */
export function knob(o) {
  const S = o.size || 34; const m = mapper(o);
  let v = o.value ?? o.def ?? o.min; const def = o.def ?? v;
  const el = h('div', { class: 'knob' + (o.cls ? ' ' + o.cls : '') });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 40 40'); svg.style.width = svg.style.height = S + 'px';
  svg.innerHTML = '<circle cx="20" cy="20" r="15" class="kbg"/><path class="karc"/><line x1="20" y1="20" x2="20" y2="7" class="kptr"/>';
  el.append(svg);
  if (o.label) el.append(h('div', { class: 'kl' }, o.label));
  const arc = svg.querySelector('.karc'), ptr = svg.querySelector('.kptr');
  const bip = o.bipolar ?? (o.min < 0 && o.max > 0);
  const name = o.label || o.hl || '';
  function draw() {
    const n = clamp(m.n(v), 0, 1); const a1 = -135 + 270 * n; const a0 = bip ? 0 : -135;
    const P = a => { const r = (a - 90) * Math.PI / 180; return [20 + 15 * Math.cos(r), 20 + 15 * Math.sin(r)]; };
    const lo = Math.min(a0, a1), hi = Math.max(a0, a1);
    const [x0, y0] = P(lo), [x1, y1] = P(hi);
    arc.setAttribute('d', hi - lo < 0.5 ? '' : `M${x0.toFixed(2)} ${y0.toFixed(2)} A15 15 0 ${hi - lo > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`);
    ptr.setAttribute('transform', `rotate(${a1} 20 20)`);
  }
  const txt = () => (name ? name + ': ' : '') + fmtParam(o, v);
  function setV(nv, fire) {
    nv = clamp(nv, o.min, o.max); if (o.step) nv = Math.round(nv / o.step) * o.step;
    if (nv === v) return; v = nv; draw(); hint(txt()); if (fire) o.onInput?.(v);
  }
  let sy = 0, sn = 0, drag = false;
  svg.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); svg.setPointerCapture(e.pointerId); sy = e.clientY; sn = m.n(v); drag = true; hint(txt()); });
  svg.addEventListener('pointermove', e => { if (!drag) return; const sens = e.shiftKey ? 900 : 200; setV(m.v(clamp(sn + (sy - e.clientY) / sens, 0, 1)), true); });
  svg.addEventListener('pointerup', () => { if (!drag) return; drag = false; o.onCommit?.(v); });
  svg.addEventListener('dblclick', e => { e.stopPropagation(); setV(def, true); o.onCommit?.(v); });
  svg.addEventListener('wheel', e => { e.preventDefault(); setV(m.v(clamp(m.n(v) - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.025), 0, 1)), true); clearTimeout(el._wt); el._wt = setTimeout(() => o.onCommit?.(v), 350); }, { passive: false });
  hintable(el, txt);
  el.addEventListener('contextmenu', e => ctlMenu(e, o, () => v, nv => { setV(nv, true); v = clamp(nv, o.min, o.max); draw(); o.onInput?.(v); o.onCommit?.(v); }));
  el.set = nv => { v = nv; draw(); }; el.get = () => v;
  draw(); return el;
}

/* ---------- vertical fader ---------- */
export function fader(o) {
  const H = o.height || 120; const m = mapper(o); let v = o.value; const def = o.def ?? v;
  const thumb = h('div', { class: 'fthumb' });
  const el = h('div', { class: 'fader', style: { height: H + 'px' } }, h('div', { class: 'ftrack' }), thumb);
  const txt = () => (o.label || 'Volume') + ': ' + fmtParam(o, v);
  const draw = () => { thumb.style.bottom = (clamp(m.n(v), 0, 1) * (H - 16)) + 'px'; };
  const setV = (nv, fire) => { nv = clamp(nv, o.min, o.max); if (nv === v) return; v = nv; draw(); hint(txt()); if (fire) o.onInput?.(v); };
  let drag = false, sy = 0, sn = 0;
  el.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); el.setPointerCapture(e.pointerId); drag = true; sy = e.clientY; sn = m.n(v); });
  el.addEventListener('pointermove', e => { if (!drag) return; setV(m.v(clamp(sn + (sy - e.clientY) / (H - 16) * (e.shiftKey ? 0.2 : 1), 0, 1)), true); });
  el.addEventListener('pointerup', () => { if (drag) { drag = false; o.onCommit?.(v); } });
  el.addEventListener('dblclick', () => { setV(def, true); o.onCommit?.(v); });
  el.addEventListener('wheel', e => { e.preventDefault(); setV(m.v(clamp(m.n(v) - Math.sign(e.deltaY) * 0.02, 0, 1)), true); clearTimeout(el._wt); el._wt = setTimeout(() => o.onCommit?.(v), 350); }, { passive: false });
  hintable(el, txt);
  el.addEventListener('contextmenu', e => ctlMenu(e, o, () => v, nv => { v = clamp(nv, o.min, o.max); draw(); o.onInput?.(v); o.onCommit?.(v); }));
  el.set = nv => { v = nv; draw(); }; draw(); return el;
}

/* ---------- horizontal slider ---------- */
export function hslider(o) {
  let v = o.value ?? o.def ?? 0; const def = o.def ?? 0, W = o.width || 56;
  const fill = h('div', { class: 'hs-fill' }), thumb = h('div', { class: 'hs-thumb' });
  const el = h('div', { class: 'hslider', style: { width: W + 'px' } }, h('div', { class: 'hs-track' }, fill), thumb);
  const n = x => (x - o.min) / (o.max - o.min), ctr = n(o.center ?? def);
  const draw = () => { const a = n(v); thumb.style.left = (a * (W - 10)) + 'px'; const lo = Math.min(a, ctr), hi = Math.max(a, ctr); fill.style.left = lo * 100 + '%'; fill.style.width = (hi - lo) * 100 + '%'; };
  const txt = () => (o.label || '') + ': ' + (o.fmt ? o.fmt(v) : v.toFixed(2));
  const setFrom = x => { const r = el.getBoundingClientRect(); let nv = o.min + clamp((x - r.left - 5) / (r.width - 10), 0, 1) * (o.max - o.min); if (Math.abs(nv - def) < (o.max - o.min) * 0.03) nv = def; if (nv !== v) { v = nv; draw(); hint(txt()); o.onInput?.(v); } };
  let drag = false;
  el.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); drag = true; setFrom(e.clientX); });
  el.addEventListener('pointermove', e => drag && setFrom(e.clientX));
  el.addEventListener('pointerup', () => { if (drag) { drag = false; o.onCommit?.(v); } });
  el.addEventListener('dblclick', () => { v = def; draw(); o.onInput?.(v); o.onCommit?.(v); });
  hintable(el, txt); el.addEventListener('contextmenu', e => ctlMenu(e, { ...o, unit: o.unit }, () => v, nv => { v = clamp(nv, o.min, o.max); draw(); o.onInput?.(v); o.onCommit?.(v); }));
  el.set = x => { v = x; draw(); }; draw(); return el;
}

/* ---------- draggable number box ---------- */
export function numbox(o) {
  let v = o.value; const step = o.step || 1;
  const el = h('div', { class: 'numbox' + (o.cls ? ' ' + o.cls : ''), title: o.title || '' });
  const show = () => { el.textContent = o.fmt ? o.fmt(v) : String(v); };
  let drag = false, sy = 0, sv = 0, moved = false;
  el.addEventListener('pointerdown', e => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture(e.pointerId); drag = true; moved = false; sy = e.clientY; sv = v; });
  el.addEventListener('pointermove', e => {
    if (!drag) return; const d = Math.round((sy - e.clientY) / (o.pps || 5));
    const nv = clamp(+(sv + d * (e.shiftKey && o.fine ? o.fine : step)).toFixed(3), o.min, o.max);
    if (nv !== v) { v = nv; moved = true; show(); hint((o.title || '') + ': ' + (o.fmt ? o.fmt(v) : v)); o.onInput?.(v); }
  });
  el.addEventListener('pointerup', () => { if (!drag) return; drag = false; if (moved) o.onCommit?.(v); });
  el.addEventListener('dblclick', () => {
    const inp = h('input', { class: 'numin', value: v });
    el.replaceWith(inp); inp.focus(); inp.select();
    const done = ok => { if (ok) { const nv = parseFloat(inp.value); if (!isNaN(nv)) { v = clamp(nv, o.min, o.max); o.onInput?.(v); o.onCommit?.(v); } } inp.replaceWith(el); show(); };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  });
  el.addEventListener('wheel', e => { e.preventDefault(); const nv = clamp(+(v - Math.sign(e.deltaY) * step).toFixed(3), o.min, o.max); if (nv !== v) { v = nv; show(); o.onInput?.(v); clearTimeout(el._wt); el._wt = setTimeout(() => o.onCommit?.(v), 350); } }, { passive: false });
  if (o.title) hintable(el, () => o.title + ': ' + (o.fmt ? o.fmt(v) : v) + ' (drag or double-click)');
  el.set = nv => { v = nv; show(); }; show(); return el;
}

export function select(opts, val, onChange, cls) {
  const s = h('select', { class: 'sel' + (cls ? ' ' + cls : '') });
  for (const o of opts) {
    const [l, v] = Array.isArray(o) ? o : [o, o];
    s.append(h('option', { value: v }, l));
  }
  s.value = String(val);
  s.addEventListener('change', () => onChange(s.value));
  s.addEventListener('keydown', e => e.stopPropagation());
  return s;
}

export function toggle(label, val, onChange, title) {
  const b = h('button', { class: 'tog' + (val ? ' on' : ''), title: title || '' }, label);
  b.addEventListener('click', () => { val = !val; b.classList.toggle('on', val); onChange(val); });
  b.set = x => { val = !!x; b.classList.toggle('on', val); };
  return b;
}

/* ---------- context menu & toast ---------- */
let curMenu = null;
function outside(e) { if (curMenu && !curMenu.contains(e.target)) closeMenu(); }
export function closeMenu() { curMenu?.remove(); curMenu = null; document.removeEventListener('pointerdown', outside, true); }
export function popup(x, y, items) {
  closeMenu();
  const m = h('div', { class: 'ctx' });
  for (const it of items) {
    if (!it) continue;
    if (it === '-') { m.append(h('div', { class: 'ctx-sep' })); continue; }
    if (it.title) { m.append(h('div', { class: 'ctx-title' }, it.title)); continue; }
    const r = h('div', { class: 'ctx-it' + (it.disabled ? ' dis' : '') + (it.checked ? ' chk' : '') }, it.label, it.key ? h('span', { class: 'ctx-k' }, it.key) : null);
    r.addEventListener('click', () => { if (it.disabled) return; closeMenu(); it.fn?.(); });
    m.append(r);
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
  curMenu = m; setTimeout(() => document.addEventListener('pointerdown', outside, true));
}
export function toast(msg, ms = 2400) {
  const t = h('div', { class: 'toast' }, msg); document.body.append(t);
  setTimeout(() => t.classList.add('out'), ms); setTimeout(() => t.remove(), ms + 400);
}
export function askText(title, value) {
  return new Promise(res => {
    const inp = h('input', { class: 'dlg-in', value: value || '' });
    const ok = h('button', { class: 'btn pri' }, 'OK'), cancel = h('button', { class: 'btn' }, 'Cancel');
    const ov = h('div', { class: 'dlg-ov' }, h('div', { class: 'dlg' }, h('div', { class: 'dlg-t' }, title), inp, h('div', { class: 'dlg-row' }, cancel, ok)));
    document.body.append(ov); inp.focus(); inp.select();
    const done = v => { ov.remove(); res(v); };
    ok.onclick = () => done(inp.value); cancel.onclick = () => done(null);
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(inp.value); if (e.key === 'Escape') done(null); });
  });
}

/* ---------- canvas helpers ---------- */
export function fitCanvas(cv) {
  const r = cv.getBoundingClientRect(); const d = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(r.width * d)), hh = Math.max(1, Math.round(r.height * d));
  if (cv.width !== w || cv.height !== hh) { cv.width = w; cv.height = hh; }
  const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
  return { c, w: r.width, h: r.height };
}
export function rrect(c, x, y, w, hh, r) {
  r = Math.min(r, w / 2, hh / 2); c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r);
  c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
const peakCache = new WeakMap();
export function getPeaks(buf, n = 2048) {
  let m = peakCache.get(buf); if (!m) peakCache.set(buf, m = new Map());
  if (m.has(n)) return m.get(n);
  const out = new Float32Array(n * 2); const len = buf.length; const chs = buf.numberOfChannels;
  const data = []; for (let c = 0; c < chs; c++) data.push(buf.getChannelData(c));
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * len / n), b = Math.max(a + 1, Math.floor((i + 1) * len / n));
    let lo = 0, hi = 0;
    for (const d of data) for (let j = a; j < b && j < len; j += 1 + ((b - a) >> 7)) { const s = d[j]; if (s < lo) lo = s; if (s > hi) hi = s; }
    out[i * 2] = lo; out[i * 2 + 1] = hi;
  }
  m.set(n, out); return out;
}
export function drawWave(c, buf, x, y, w, hh, color, f0 = 0, f1 = 1) {
  if (!buf || w < 1) return; const P = getPeaks(buf); const n = P.length / 2; const mid = y + hh / 2;
  c.fillStyle = color; c.beginPath();
  const cols = Math.max(1, Math.floor(w));
  for (let i = 0; i < cols; i++) {
    const a = Math.floor((f0 + (f1 - f0) * i / cols) * n), b = Math.max(a + 1, Math.floor((f0 + (f1 - f0) * (i + 1) / cols) * n));
    let lo = 0, hi = 0; for (let j = a; j < b && j < n; j++) { if (P[j * 2] < lo) lo = P[j * 2]; if (P[j * 2 + 1] > hi) hi = P[j * 2 + 1]; }
    c.rect(x + i, mid - hi * hh / 2, 1, Math.max(1, (hi - lo) * hh / 2));
  }
  c.fill();
}

/* ---------- drag & drop between panels ---------- */
export const DT = 'application/x-beatforge';
let _drag = null;
export function setDrag(e, data) {
  _drag = data;
  try { e.dataTransfer.setData(DT, JSON.stringify(data)); e.dataTransfer.setData('text/plain', data.name || data.kind); } catch { /* ignore */ }
  e.dataTransfer.effectAllowed = 'copyMove';
}
export function dragData(e) { return e?.dataTransfer?.types?.includes(DT) ? _drag : null; }
export const hasFiles = e => !!e?.dataTransfer?.types?.includes('Files');
document.addEventListener('dragend', () => setTimeout(() => { _drag = null; }, 60));

export function download(blob, name) {
  const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
export const isTyping = e => { const t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); };
