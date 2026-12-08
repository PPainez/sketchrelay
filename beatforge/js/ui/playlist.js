// playlist.js — arrangement timeline: pattern clips + audio clips across tracks.
import { h, select, fitCanvas, rrect, drawWave, dragData, setDrag, hasFiles, askText, hint, clamp, uid, popup, toast } from '../util.js';
import { autoValue, autoLen } from '../automation.js';
import { COLORS } from '../state.js';
import { win } from './windows.js';
import { STEP, BEAT, BAR, patLen, getPat } from '../state.js';

const RH = 24;
export function initPlaylist(app) {
  const W = win('playlist', 'Playlist — arrangement', { def: () => ({ x: 0, y: 0, w: Math.max(600, document.getElementById('desk').clientWidth), h: Math.max(300, document.getElementById('desk').clientHeight) }), minW: 420, minH: 200 });
  const st = { sx: 0, sy: 0, ppt: 0.25, th: 40, snap: BEAT, sel: new Set(), src: null, dirty: true, clip: null };
  const srcSel = h('select', { class: 'sel sm', title: 'What a click on an empty spot places' });
  srcSel.onchange = () => { const [k, id] = srcSel.value.split(':'); st.src = { kind: k, ref: id }; if (k === 'pattern') { app.p.cur = id; app.touch('pattern'); } else renderPick?.(); };
  srcSel.addEventListener('keydown', e => e.stopPropagation());
  W.tools.append(h('span', { class: 'wlbl' }, 'Place'), srcSel, h('span', { class: 'wlbl' }, 'Snap'),
    select([['Bar', BAR], ['Beat', BEAT], ['Step', STEP], ['None', 1]], BEAT, v => { st.snap = +v; }, 'sm'),
    h('button', { class: 'tbtn', title: 'Zoom out', onclick: () => zoom(0.8) }, '－'), h('button', { class: 'tbtn', title: 'Zoom in', onclick: () => zoom(1.25) }, '＋'));
  const heads = h('div', { class: 'pl-heads' }), headsIn = h('div', { class: 'pl-heads-in' });
  heads.append(h('div', { class: 'pl-corner', style: { height: RH + 'px' } }, 'Tracks'), headsIn);
  const cv = h('canvas', { class: 'pl-cv' });
  const phEl = h('div', { class: 'phl', hidden: true }); W.body.classList.add('pl');
  // ---- picker panel (patterns / audio / automation clips + project sounds), like the column left of FL's playlist
  const pick = h('div', { class: 'pl-pick' }), pickList = h('div', { class: 'pk-list' });
  const pkTog = h('button', { class: 'btn sm pk-tog', title: 'Show/hide the clip picker' }, 'Picker');
  const showPick = on => { pick.hidden = !on; pkTog.classList.toggle('on', on); localStorage.setItem('bf_picker', on ? '1' : '0'); st.dirty = true; };
  pkTog.onclick = () => showPick(pick.hidden);
  pick.append(h('div', { class: 'pk-top', style: { height: RH + 'px' } }, h('span', {}, 'Picker'),
    h('button', { class: 'pk-add', title: 'New pattern', onclick: () => app.newPattern() }, '+')), pickList);
  W.tools.prepend(pkTog);
  W.body.append(pick, heads, h('div', { class: 'pl-cvwrap' }, cv, phEl));
  showPick(localStorage.getItem('bf_picker') !== '0');
  function renderPick() {
    const isSel = (k, r) => st.src && st.src.kind === k && st.src.ref === r;
    const item = (k, ref, icon, name, color, opts = {}) => {
      const pv = h('canvas', { class: 'pk-pv' });
      const el = h('div', { class: 'pk-it' + (isSel(k, ref) ? ' sel' : '') + (opts.cur ? ' cur' : ''), draggable: 'true', title: opts.title || 'Click to select · drag into the playlist · right-click for options' },
        h('div', { class: 'pk-row' }, h('span', { class: 'pk-ic', style: { color } }, icon), h('span', { class: 'pk-nm' }, name)), pv);
      pvQueue.push([pv, k, ref, color]);
      el.addEventListener('dragstart', e => setDrag(e, opts.drag || { kind: 'pclip', src: { kind: k, ref }, name }));
      el.onclick = () => { opts.click ? opts.click() : (st.src = { kind: k, ref }, k === 'pattern' && app.p.cur !== ref ? (app.p.cur = ref, app.touch('pattern')) : (refreshSrc(), renderPick())); };
      if (opts.dbl) el.ondblclick = opts.dbl;
      if (opts.menu) el.oncontextmenu = e => { e.preventDefault(); opts.menu(e); };
      return el;
    };
    const sec = t => h('div', { class: 'pk-sec' }, t), out = []; pvQueue = [];
    out.push(sec('Patterns'));
    for (const p of app.p.patterns) {
      const ren = async () => { const n = await askText('Pattern name', p.name); if (n) { p.name = n; app.commit('patterns'); } };
      out.push(item('pattern', p.id, '▦', p.name, '#8fb7ff', { cur: p.id === app.p.cur, dbl: ren, menu: e => popup(e.clientX, e.clientY, [{ title: p.name },
        { label: 'Rename…', fn: ren }, { label: 'Clone', fn: () => { app.p.cur = p.id; app.clonePattern(); } },
        { label: 'Open in channel rack', fn: () => { app.p.cur = p.id; app.touch('pattern'); app.views.rack?.W.open(); } },
        { label: 'Select all its clips in playlist', fn: () => { st.sel.clear(); app.p.playlist.clips.forEach(c => { if (c.kind === 'pattern' && c.ref === p.id) st.sel.add(c); }); dirty(); } },
        '-', { label: 'Delete pattern', fn: () => app.deletePattern(p.id) }]) }));
    }
    const audio = app.p.channels.filter(c => c.type === 'audioclip');
    if (audio.length) { out.push(sec('Audio clips')); for (const c of audio) out.push(item('audio', c.id, '♪', c.name, c.color || '#7dffa1', { menu: e => popup(e.clientX, e.clientY, [{ title: c.name }, { label: 'Preview', fn: () => app.engine.previewSample(c.sampleId) }, { label: 'Open settings', fn: () => app.openChannel?.(c.id) }]) })); }
    if (app.p.autos.length) { out.push(sec('Automation')); for (const a of app.p.autos) out.push(item('auto', a.id, '〰', a.name, '#ffb766')); }
    // every sound the project uses (sampler channels + clips), click to preview, drag to the playlist
    const ids = [...new Set(app.p.channels.map(c => c.sampleId).filter(id => id && app.samples.get(id)))];
    if (ids.length) {
      out.push(sec('Sounds in project'));
      for (const id of ids) { const s = app.samples.get(id); out.push(item('sample', id, '◉', s.name || id, '#c9a7ff', { title: 'Click to preview · drag into the playlist as an audio clip or into the channel rack', drag: { kind: 'sample', id, name: s.name }, click: () => app.engine.previewSample(id), menu: e => popup(e.clientX, e.clientY, [{ title: s.name || id }, { label: 'Preview', fn: () => app.engine.previewSample(id) }, { label: 'Add as audio clip to picker', fn: () => { const ch = app.audioClipChannel(id); st.src = { kind: 'audio', ref: ch.id }; app.commit('channels'); } }]) })); }
    }
    pickList.replaceChildren(...out);
    requestAnimationFrame(() => { for (const [cvp, k, ref, color] of pvQueue) drawPreview(cvp, k, ref, color); });
  }
  // Mini previews: patterns show their notes, audio shows the waveform, automation shows the curve.
  let pvQueue = [];
  function drawPreview(pv, k, ref, color) {
    if (!pv.isConnected) return;
    const { c, w, h: H } = fitCanvas(pv); c.fillStyle = '#101418'; c.fillRect(0, 0, w, H);
    if (k === 'pattern') {
      const pat = getPat(app.p, ref); if (!pat) return; const PL = patLen(pat) || BAR; let lo = 127, hi = 0, any = false;
      for (const id in pat.notes) for (const n of pat.notes[id]) { lo = Math.min(lo, n.k); hi = Math.max(hi, n.k); any = true; }
      if (!any) { c.fillStyle = '#3a424c'; c.font = '9px system-ui'; c.fillText('empty', 4, H - 4); return; }
      const span = Math.max(6, hi - lo + 1), rh = Math.max(1.5, (H - 4) / span);
      for (const id in pat.notes) { const ch = app.chan(id); c.fillStyle = ch?.color || '#8fb7ff'; for (const n of pat.notes[id]) c.fillRect(1 + n.t / PL * (w - 2), 2 + (hi - n.k) / span * (H - 4 - rh) , Math.max(1.5, n.d / PL * (w - 2) - 0.5), rh); }
    } else if (k === 'audio' || k === 'sample') {
      const s = app.samples.get(k === 'audio' ? app.chan(ref)?.sampleId : ref); if (s?.buffer) drawWave(c, s.buffer, 0, 1, w, H - 2, color);
    } else if (k === 'auto') {
      const a = app.p.autos.find(x => x.id === ref); if (!a) return; const L = autoLen(a);
      c.strokeStyle = color; c.lineWidth = 1.5; c.beginPath(); for (let x = 0; x <= w; x += 2) { const y = 2 + (1 - autoValue(a.pts, x / w * L)) * (H - 4); x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke();
    }
  }
  const dirty = () => { st.dirty = true; };

  function refreshSrc() {
    const opts = app.p.patterns.map(p => h('option', { value: 'pattern:' + p.id }, '▦ ' + p.name));
    for (const c of app.p.channels) if (c.type === 'audioclip') opts.push(h('option', { value: 'audio:' + c.id }, '♪ ' + c.name));
    for (const a of app.p.autos) opts.push(h('option', { value: 'auto:' + a.id }, '〰 ' + a.name));
    srcSel.replaceChildren(...opts);
    if (!st.src || st.src.kind === 'pattern') st.src = { kind: 'pattern', ref: app.p.cur };
    if ((st.src.kind === 'audio' && !app.chan(st.src.ref)) || (st.src.kind === 'auto' && !app.p.autos.some(a => a.id === st.src.ref))) st.src = { kind: 'pattern', ref: app.p.cur };
    srcSel.value = st.src.kind + ':' + st.src.ref;
  }
  function renderHeads() {
    headsIn.replaceChildren(...app.p.playlist.tracks.map((t, i) => {
      const led = h('button', { class: 'led' + (t.mute ? '' : ' on'), title: 'Mute track' }); led.onclick = () => { t.mute = !t.mute; app.commit('playlist'); };
      const nm = h('span', { class: 'pl-tn' }, t.name); nm.ondblclick = async () => { const n = await askText('Track name', t.name); if (n) { t.name = n; app.commit('playlist'); } };
      return h('div', { class: 'pl-head' + (t.mute ? ' muted' : ''), style: { height: st.th + 'px' } }, led, nm);
    }));
    headsIn.style.transform = `translateY(${-st.sy}px)`;
  }
  const x2t = x => (x + st.sx) / st.ppt, t2x = t => t * st.ppt - st.sx;
  const y2tr = y => Math.floor((y - RH + st.sy) / st.th), tr2y = tr => RH + tr * st.th - st.sy;
  function zoom(f, cx) { const r = cv.getBoundingClientRect(); cx ??= r.width / 2; const t = x2t(cx); st.ppt = clamp(st.ppt * f, 0.02, 2); st.sx = Math.max(0, t * st.ppt - cx); dirty(); }
  function clipLabel(c) { if (c.kind === 'pattern') return getPat(app.p, c.ref)?.name || '?'; if (c.kind === 'auto') return '〰 ' + (app.p.autos.find(a => a.id === c.ref)?.name || 'Automation'); return app.chan(c.ref)?.name || 'Audio'; }
  function hitClip(x, y) {
    const tr = y2tr(y), t = x2t(x);
    for (let i = app.p.playlist.clips.length - 1; i >= 0; i--) { const c = app.p.playlist.clips[i]; if (c.track === tr && t >= c.start && t <= c.start + c.len) return c; }
    return null;
  }
  function audioLenTicks(chId) { const c = app.chan(chId), s = c && app.samples.get(c.sampleId); if (!s?.buffer) return BAR; return Math.max(STEP, Math.round(s.buffer.duration / app.engine.spt())); }
  function newClip(src, track, start) {
    const len = src.kind === 'pattern' ? patLen(getPat(app.p, src.ref)) : src.kind === 'auto' ? Math.ceil(autoLen(app.p.autos.find(a => a.id === src.ref)) / BAR) * BAR : audioLenTicks(src.ref);
    const c = { id: uid(), kind: src.kind, ref: src.ref, track, start, len, off: 0 }; app.p.playlist.clips.push(c); return c;
  }

  function draw(pos) {
    const { c, w, h: H } = fitCanvas(cv); const tracks = app.p.playlist.tracks;
    st.sy = clamp(st.sy, 0, Math.max(0, tracks.length * st.th - (H - RH)));
    c.fillStyle = '#1c2026'; c.fillRect(0, 0, w, H);
    for (let i = 0; i < tracks.length; i++) { const y = tr2y(i); if (y > H || y + st.th < RH) continue; c.fillStyle = i % 2 ? '#20252b' : '#23292f'; c.fillRect(0, y, w, st.th); c.fillStyle = '#2c333a'; c.fillRect(0, y + st.th - 1, w, 1); }
    const t0 = x2t(0), t1 = x2t(w), gs = st.ppt * BEAT >= 10 ? BEAT : BAR;
    for (let t = Math.floor(t0 / gs) * gs; t <= t1; t += gs) { c.fillStyle = t % (BAR * 4) === 0 ? '#4a535e' : t % BAR === 0 ? '#383f48' : '#2a3037'; c.fillRect(Math.round(t2x(t)), RH, 1, H); }
    c.save(); c.beginPath(); c.rect(0, RH, w, H - RH); c.clip();
    for (const cl of app.p.playlist.clips) {
      const x = t2x(cl.start), y = tr2y(cl.track), cw = cl.len * st.ppt; if (x > w || x + cw < 0 || y > H || y + st.th < RH) continue;
      const muted = tracks[cl.track]?.mute, sel = st.sel.has(cl);
      const pat = cl.kind === 'pattern' ? getPat(app.p, cl.ref) : null, ch = cl.kind === 'audio' ? app.chan(cl.ref) : null;
      const au = cl.kind === 'auto' ? app.p.autos.find(a => a.id === cl.ref) : null;
      const col = pat ? pat.color : au ? '#a77bf3' : '#3d8aa3';
      c.globalAlpha = muted ? 0.35 : 1;
      c.fillStyle = col + '55'; rrect(c, x + 1, y + 2, Math.max(4, cw - 2), st.th - 4, 4); c.fill();
      c.strokeStyle = sel ? '#ffffff' : col; c.lineWidth = sel ? 2 : 1; c.stroke();
      c.fillStyle = col; c.fillRect(x + 1, y + 2, Math.max(4, cw - 2), 13);
      c.fillStyle = '#0e1114'; c.font = '600 10px system-ui'; c.fillText('▾ ' + clipLabel(cl), x + 4, y + 12, Math.max(10, cw - 8));
      const iy = y + 16, ih = st.th - 20;
      if (pat && ih > 4) {
        const PL = patLen(pat); let lo = 127, hi = 0, any = false;
        for (const id in pat.notes) for (const n of pat.notes[id]) { lo = Math.min(lo, n.k); hi = Math.max(hi, n.k); any = true; }
        if (any) {
          const rng = Math.max(8, hi - lo + 1), rh = ih / rng; c.fillStyle = 'rgba(255,255,255,.75)';
          for (let r = Math.floor((cl.off || 0) / PL) * PL - (cl.off || 0); r < cl.len; r += PL)
            for (const id in pat.notes) for (const n of pat.notes[id]) { const tt = r + n.t; if (tt < 0 || tt >= cl.len) continue; c.fillRect(x + tt * st.ppt, iy + (hi - n.k) * rh, Math.max(1.5, n.d * st.ppt - 1), Math.max(1.5, rh - 0.5)); }
        }
      } else if (au && ih > 4) {
        c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.5; c.beginPath();
        for (let i = 0; i <= cw; i += 2) { const v = autoValue(au.pts, (i / st.ppt) + (cl.off || 0)); const yy = iy + (1 - v) * ih; i ? c.lineTo(x + i, yy) : c.moveTo(x + i, yy); }
        c.stroke();
      } else if (ch && ih > 4) {
        const s = app.samples.get(ch.sampleId);
        if (s?.buffer) { const spt = app.engine.spt(), dur = s.buffer.duration, f0 = (cl.off * spt) / dur, f1 = ((cl.off + cl.len) * spt) / dur; drawWave(c, s.buffer, x + 1, iy, Math.max(1, Math.min(cw - 2, (Math.min(1, f1) - f0) / (f1 - f0) * cw)), ih, 'rgba(255,255,255,.75)', f0, Math.min(1, f1)); }
      }
      c.globalAlpha = 1;
    }
    if (st.box) { const b = st.box; c.fillStyle = 'rgba(120,170,255,.15)'; c.strokeStyle = '#8ab4ff'; c.fillRect(b.x, b.y, b.w, b.h); c.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h); }
    c.restore();
    // ruler
    c.fillStyle = '#14181d'; c.fillRect(0, 0, w, RH); c.font = '11px system-ui';
    const lbl = st.ppt * BAR >= 28 ? 1 : st.ppt * BAR >= 10 ? 4 : 8;
    for (let b = Math.floor(t0 / BAR); b * BAR <= t1; b++) { const x = t2x(b * BAR); c.fillStyle = '#3a424c'; c.fillRect(x, RH - 7, 1, 7); if (b % lbl === 0) { c.fillStyle = '#9aa4b1'; c.fillText(String(b + 1), x + 3, 15); } }
    if (app.p.loop) { const la = t2x(app.p.loop.a), lb = t2x(app.p.loop.b); c.fillStyle = 'rgba(125,255,161,.22)'; c.fillRect(la, 0, lb - la, RH); c.fillStyle = 'rgba(125,255,161,.06)'; c.fillRect(la, RH, lb - la, H); c.fillStyle = '#7dffa1'; c.fillRect(la, 0, 2, RH); c.fillRect(lb - 2, 0, 2, RH); }
    const sp = t2x(app.p.songPos || 0); c.fillStyle = '#f2a541'; c.beginPath(); c.moveTo(sp - 5, 0); c.lineTo(sp + 5, 0); c.lineTo(sp, 8); c.fill();
    if (app.p.mode !== 'song') { const msg = 'Pattern mode — press SONG to play this arrangement'; c.font = '600 10px system-ui'; const tw = c.measureText(msg).width + 14; c.fillStyle = '#3a2a14'; rrect(c, w - tw - 6, 3, tw, 17, 8); c.fill(); c.fillStyle = '#ffb766'; c.fillText(msg, w - tw + 1, 15); }
  }

  let drag = null;
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('pointerdown', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; cv.setPointerCapture(e.pointerId);
    if (y < RH) { if (e.button === 2) { app.p.loop = null; app.commit('loop'); dirty(); return; } drag = { mode: 'pos', x0: x }; setPos(x); return; }
    const cl = hitClip(x, y), tr = clamp(y2tr(y), 0, app.p.playlist.tracks.length - 1), t = x2t(x);
    if (e.button === 2) { drag = { mode: 'erase' }; if (cl) del([cl]); return; }
    if (e.ctrlKey || e.metaKey) { drag = { mode: 'select', x0: x, y0: y }; if (!e.shiftKey) st.sel.clear(); return; }
    if (cl && x < t2x(cl.start) + 16 && y < tr2y(cl.track) + 16 && e.button === 0) { clipMenu(cl, e); return; }
    if (cl) {
      if (!st.sel.has(cl)) { st.sel.clear(); st.sel.add(cl); }
      st.src = { kind: cl.kind, ref: cl.ref }; if (cl.kind === 'pattern' && app.p.cur !== cl.ref) { app.p.cur = cl.ref; app.touch('pattern'); } refreshSrc(); renderPick();
      const xr = t2x(cl.start + cl.len), xl = t2x(cl.start);
      let mode = x > xr - 7 ? 'resize' : (x < xl + 6 && cl.len * st.ppt > 18) ? 'trim' : 'move';
      let set = [...st.sel];
      if (mode === 'move' && e.shiftKey) { set = set.map(c => { const n = { ...c, id: uid() }; app.p.playlist.clips.push(n); return n; }); st.sel = new Set(set); }
      drag = { mode, t0: t, tr0: tr, orig: new Map(set.map(c => [c, { start: c.start, len: c.len, off: c.off || 0, track: c.track }])), cl: set.includes(cl) ? cl : set[0] };
    } else {
      st.sel.clear(); if (!st.src) return;
      const c = newClip(st.src, tr, Math.max(0, Math.floor(t / st.snap) * st.snap)); st.sel.add(c);
      drag = { mode: 'move', t0: c.start, tr0: tr, orig: new Map([[c, { start: c.start, len: c.len, off: 0, track: tr }]]), cl: c };
    }
    dirty();
  });
  cv.addEventListener('dblclick', e => { const r = cv.getBoundingClientRect(), cl = hitClip(e.clientX - r.left, e.clientY - r.top); if (cl?.kind === 'pattern') app.showWin('rack'); else if (cl?.kind === 'auto') app.openAutomation(cl.ref); else if (cl) app.openChannel(cl.ref); });
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (!drag) { const cl = y > RH ? hitClip(x, y) : null; cv.style.cursor = cl && x > t2x(cl.start + cl.len) - 7 ? 'ew-resize' : cl && x < t2x(cl.start) + 6 ? 'w-resize' : cl ? 'move' : 'default'; if (cl) hint(clipLabel(cl) + ' — drag to move, Shift-drag to copy, edges to resize, right-click to delete'); return; }
    if (drag.mode === 'pos' && Math.abs(x - drag.x0) > 6) drag.mode = 'loop';
    if (drag.mode === 'pos') { setPos(x); return; }
    if (drag.mode === 'loop') { const g = Math.max(BEAT, st.snap), a0 = x2t(Math.min(drag.x0, x)), b0 = x2t(Math.max(drag.x0, x)); app.p.loop = { a: Math.max(0, Math.floor(a0 / g) * g), b: Math.max(g, Math.ceil(b0 / g) * g) }; app.p.songPos = app.p.loop.a; hint(`Loop bars ${app.p.loop.a / BAR + 1} – ${app.p.loop.b / BAR + 1} (right-click the ruler to clear)`); dirty(); return; }
    if (drag.mode === 'erase') { const cl = hitClip(x, y); if (cl) del([cl]); return; }
    if (drag.mode === 'select') { const b = { x: Math.min(drag.x0, x), y: Math.min(drag.y0, y), w: Math.abs(x - drag.x0), h: Math.abs(y - drag.y0) }; st.box = b; st.sel.clear(); for (const c of app.p.playlist.clips) { const cx = t2x(c.start), cy = tr2y(c.track); if (cx + c.len * st.ppt >= b.x && cx <= b.x + b.w && cy + st.th >= b.y && cy <= b.y + b.h) st.sel.add(c); } dirty(); return; }
    const t = x2t(x), tr = y2tr(y), snap = st.snap, d = Math.round((t - drag.t0) / snap) * snap;
    if (drag.mode === 'move') {
      const minS = Math.min(...[...drag.orig.values()].map(o => o.start)); const dd = Math.max(d, -minS);
      const dtr = tr - drag.tr0, ntr = app.p.playlist.tracks.length;
      for (const [c, o] of drag.orig) { c.start = o.start + dd; c.track = clamp(o.track + dtr, 0, ntr - 1); }
    } else if (drag.mode === 'resize') {
      for (const [c, o] of drag.orig) { let len = Math.max(snap === 1 ? STEP : snap, o.len + d); if (c.kind === 'audio') len = Math.min(len, Math.max(STEP, audioLenTicks(c.ref) - o.off)); c.len = len; }
    } else if (drag.mode === 'trim') {
      for (const [c, o] of drag.orig) { const dd = clamp(d, -o.off, o.len - STEP); c.start = o.start + dd; c.len = o.len - dd; c.off = o.off + dd; }
    }
    dirty();
  });
  const up = () => { if (!drag) return; if (drag.mode !== 'select') app.commit(drag.mode === 'pos' ? 'songpos' : drag.mode === 'loop' ? 'loop' : 'playlist'); if (drag.mode === 'loop' && app.engine.playing && app.p.mode === 'song') app.engine.restart(); drag = null; st.box = null; dirty(); };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  function clipMenu(cl, e) {
    const pat = cl.kind === 'pattern' ? getPat(app.p, cl.ref) : null, au = cl.kind === 'auto' ? app.p.autos.find(a => a.id === cl.ref) : null;
    popup(e.clientX, e.clientY, [
      { title: clipLabel(cl) },
      pat ? { label: 'Open in channel rack', fn: () => { app.p.cur = pat.id; app.touch('pattern'); app.showWin('rack'); } } : null,
      pat ? { label: 'Rename pattern…', fn: async () => { const n = await askText('Pattern name', pat.name); if (n) { pat.name = n; app.commit('patterns'); } } } : null,
      pat ? { label: 'Next color', fn: () => { pat.color = COLORS[(COLORS.indexOf(pat.color) + 1) % COLORS.length]; app.commit('patterns'); } } : null,
      pat ? { label: 'Split by channel', fn: () => app.splitPattern(pat.id, 'channel') } : null,
      pat ? { label: 'Split by note', fn: () => app.splitPattern(pat.id, 'note') } : null,
      au ? { label: 'Edit automation…', fn: () => app.openAutomation(au.id) } : null,
      cl.kind === 'audio' ? { label: 'Open audio channel', fn: () => app.openChannel(cl.ref) } : null,
      cl.kind !== 'audio' ? { label: 'Make unique', fn: () => makeUnique(cl) } : null,
      { label: 'Split at middle', fn: () => { const half = Math.max(STEP, Math.round(cl.len / 2 / BEAT) * BEAT); if (half >= cl.len) return; app.p.playlist.clips.push({ ...cl, id: uid(), start: cl.start + half, len: cl.len - half, off: (cl.off || 0) + half }); cl.len = half; app.commit('playlist'); } },
      { label: 'Duplicate after', fn: () => { app.p.playlist.clips.push({ ...cl, id: uid(), start: cl.start + cl.len }); app.commit('playlist'); } },
      '-', { label: 'Delete', fn: () => { del([cl]); app.commit('playlist'); } }
    ]);
  }
  function makeUnique(cl) {
    if (cl.kind === 'pattern') {
      const src = getPat(app.p, cl.ref); if (!src) return; const np = JSON.parse(JSON.stringify(src)); np.id = uid(); let n = 2; while (app.p.patterns.some(x => x.name === src.name + ' #' + n)) n++; np.name = src.name + ' #' + n;
      app.p.patterns.push(np); cl.ref = np.id; app.p.cur = np.id; toast('Now editing ' + np.name);
    } else if (cl.kind === 'auto') { const a = app.p.autos.find(x => x.id === cl.ref); if (!a) return; const na = JSON.parse(JSON.stringify(a)); na.id = uid(); na.name = a.name + ' #2'; app.p.autos.push(na); cl.ref = na.id; }
    app.commit('playlist');
  }
  function setPos(x) { app.p.songPos = Math.max(0, Math.round(x2t(x) / BEAT) * BEAT); dirty(); if (app.engine.playing && app.p.mode === 'song') app.engine.restart(); }
  function del(list) { const a = app.p.playlist.clips; for (const c of list) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); st.sel.delete(c); } dirty(); }
  cv.addEventListener('wheel', e => {
    e.preventDefault(); const r = cv.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) zoom(e.deltaY < 0 ? 1.15 : 0.87, e.clientX - r.left);
    else if (e.shiftKey) st.sx = Math.max(0, st.sx + e.deltaY); else { st.sy += e.deltaY; st.sx = Math.max(0, st.sx + e.deltaX); }
    headsIn.style.transform = `translateY(${-clamp(st.sy, 0, 1e6)}px)`; dirty();
  }, { passive: false });

  // drops: patterns, samples (become audio clips), OS files
  const dropAt = e => { const r = cv.getBoundingClientRect(); return { tr: clamp(y2tr(e.clientY - r.top), 0, app.p.playlist.tracks.length - 1), t: Math.max(0, Math.floor(x2t(e.clientX - r.left) / st.snap) * st.snap) }; };
  W.body.addEventListener('dragover', e => { const d = dragData(e); if (hasFiles(e) || (d && ['pattern', 'sample', 'pclip'].includes(d.kind))) { e.preventDefault(); W.body.classList.add('drop'); } });
  W.body.addEventListener('dragleave', e => { if (!W.body.contains(e.relatedTarget)) W.body.classList.remove('drop'); });
  W.body.addEventListener('drop', async e => {
    W.body.classList.remove('drop'); const d = dragData(e), at = dropAt(e);
    if (hasFiles(e)) { e.preventDefault(); const files = await app.filesFromDrop(e.dataTransfer); const ids = await app.importFiles(files); ids.forEach((id, i) => { const ch = app.audioClipChannel(id); newClip({ kind: 'audio', ref: ch.id }, clamp(at.tr + i, 0, app.p.playlist.tracks.length - 1), at.t); }); if (ids.length) app.commit('playlist'); return; }
    if (!d) return; e.preventDefault();
    if (d.kind === 'pattern') { newClip({ kind: 'pattern', ref: d.id }, at.tr, at.t); app.commit('playlist'); }
    else if (d.kind === 'pclip') { st.src = { ...d.src }; newClip(st.src, at.tr, at.t); app.commit('playlist'); }
    else if (d.kind === 'sample') { const ch = app.audioClipChannel(d.id); st.src = { kind: 'audio', ref: ch.id }; newClip(st.src, at.tr, at.t); app.commit('playlist'); }
  });

  W.keys = e => {
    const ctrl = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
    if (e.key === 'Delete' || e.key === 'Backspace') { del([...st.sel]); app.commit('playlist'); return true; }
    if (ctrl && k === 'a') { app.p.playlist.clips.forEach(c => st.sel.add(c)); dirty(); return true; }
    if (ctrl && k === 'c') { st.clip = [...st.sel].map(c => ({ ...c })); return true; }
    if (ctrl && (k === 'v' || k === 'b' || k === 'd')) {
      const src = k === 'v' ? st.clip : [...st.sel].map(c => ({ ...c })); if (!src?.length) return true;
      const s = Math.min(...src.map(c => c.start)), en = Math.max(...src.map(c => c.start + c.len)), shift = Math.ceil((en - s) / BAR) * BAR || BAR;
      st.sel.clear(); const out = src.map(c => ({ ...c, id: uid(), start: c.start + shift })); app.p.playlist.clips.push(...out); out.forEach(c => st.sel.add(c));
      if (k === 'v') st.clip = out.map(c => ({ ...c })); app.commit('playlist'); return true;
    }
    return false;
  };

  app.on('sample-loaded', () => { st.dirty = true; renderPick(); app.kick?.(); });
  app.on('change', w => {
    if (w === 'all' || w === 'undo') st.sel.clear();
    if (w !== 'param' && w !== 'notes-live') { refreshSrc(); renderHeads(); renderPick(); }
    dirty();
  });
  W.onResize(dirty);
  refreshSrc(); renderHeads(); renderPick();
  let phX = null;
  function frame(pos) {
    if (!W.isOpen()) return;
    if (st.dirty) { headsIn.style.transform = `translateY(${-st.sy}px)`; draw(); st.dirty = false; }
    let x = pos && app.p.mode === 'song' ? Math.round(t2x(pos.tick)) : null; if (x != null && (x < 0 || x > cv.clientWidth)) x = null;
    if (x === phX) return; phX = x;
    if (x == null) phEl.hidden = true; else { phEl.hidden = false; phEl.style.transform = `translateX(${x}px)`; }
  }
  return { W, frame, newClip };
}
