// autoedit.js — automation clip editor window + "Create automation clip" helper.
import { h, select, fitCanvas, hint, toast, popup, askText, uid, clamp } from '../util.js';
import { win, getWin } from './windows.js';
import { autoTarget, autoValue, autoLen, AUTO_SHAPES } from '../automation.js';
import { BAR, BEAT, STEP, songLen } from '../state.js';

export function initAutomation(app) {
  // Right-click menu used by knobs / faders that can be automated.
  app.autoMenu = (target, e, extra = []) => {
    popup(e.clientX, e.clientY, [
      { title: autoTarget(app.p, target)?.name || 'Control' },
      ...extra, extra.length ? '-' : null,
      { label: '〰 Create automation clip', fn: () => app.createAutomation(target) },
      ...app.p.autos.filter(a => JSON.stringify(a.target) === JSON.stringify(target)).map(a => ({ label: 'Edit “' + a.name + '”', fn: () => openEditor(a.id) }))
    ]);
  };
  app.createAutomation = target => {
    const tg = autoTarget(app.p, target); if (!tg) return;
    const L = Math.max(4 * BAR, Math.min(16 * BAR, songLen(app.p))), n = clamp(tg.toN(tg.cur), 0, 1);
    const au = { id: uid(), name: tg.name, target, pts: [{ t: 0, v: n }, { t: L, v: n }] };
    app.p.autos.push(au);
    const clips = app.p.playlist.clips, start = Math.floor((app.p.songPos || 0) / BAR) * BAR;
    let tr = app.p.playlist.tracks.length - 1;
    for (let i = 0; i < app.p.playlist.tracks.length; i++) if (!clips.some(c => c.track === i && c.start < start + L && c.start + c.len > start)) { tr = i; break; }
    clips.push({ id: uid(), kind: 'auto', ref: au.id, track: tr, start, len: L, off: 0 });
    app.commit('playlist');
    toast('Automation clip added to the playlist (it plays in SONG mode)', 3200);
    openEditor(au.id); return au;
  };

  function openEditor(id) {
    const au = app.p.autos.find(a => a.id === id); if (!au) return;
    const wid = 'auto:' + id; getWin(wid)?.close();
    const W = win(wid, 'Automation — ' + au.name, { temp: true, def: { x: 160, y: 90, w: 720, h: 320 }, minW: 380, minH: 200 });
    W.body.classList.add('plug');
    const st = { snap: STEP };
    const cv = h('canvas', { class: 'au-cv' });
    const A = () => app.p.autos.find(a => a.id === id);
    const len = () => { const a = A(); const clip = app.p.playlist.clips.find(c => c.kind === 'auto' && c.ref === id); return Math.max(autoLen(a), clip?.len || 0); };
    const PAD = 14;
    const geo = () => { const r = cv.getBoundingClientRect(); return { r, w: r.width - PAD * 2, hh: r.height - PAD * 2 }; };
    const px = (t, v) => { const { w, hh } = geo(); return [PAD + t / len() * w, PAD + (1 - v) * hh]; };
    const val = (x, y) => { const { w, hh } = geo(); return [clamp((x - PAD) / w * len(), 0, len()), clamp(1 - (y - PAD) / hh, 0, 1)]; };
    function draw() {
      const a = A(); if (!a) { W.close(); return; }
      const { c, w: W2, h: H2 } = fitCanvas(cv), w = W2 - PAD * 2, hh = H2 - PAD * 2, L = len(), tg = autoTarget(app.p, a.target);
      c.fillStyle = '#17141f'; c.fillRect(0, 0, W2, H2);
      for (let t = 0; t <= L; t += BEAT) { const x = PAD + t / L * w; c.fillStyle = t % BAR === 0 ? 'rgba(255,255,255,.18)' : 'rgba(255,255,255,.06)'; c.fillRect(x, PAD, 1, hh); if (t % BAR === 0) { c.fillStyle = '#8b96a3'; c.font = '10px system-ui'; c.fillText(String(t / BAR + 1), x + 3, PAD - 3); } }
      for (const v of [0.25, 0.5, 0.75]) { c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(PAD, PAD + (1 - v) * hh, w, 1); }
      c.fillStyle = 'rgba(167,123,243,.18)'; c.beginPath(); c.moveTo(PAD, PAD + hh);
      for (let i = 0; i <= w; i += 2) { const v = autoValue(a.pts, i / w * L); c.lineTo(PAD + i, PAD + (1 - v) * hh); } c.lineTo(PAD + w, PAD + hh); c.fill();
      c.strokeStyle = '#c993ff'; c.lineWidth = 2; c.beginPath(); a.pts.forEach((pt, i) => { const [x, y] = px(pt.t, pt.v); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke();
      for (const pt of a.pts) { const [x, y] = px(pt.t, pt.v); c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill(); c.strokeStyle = '#a77bf3'; c.stroke(); }
      const pos = app.engine.pos(), clip = app.p.playlist.clips.find(cl => cl.kind === 'auto' && cl.ref === id && pos && app.p.mode === 'song' && pos.tick >= cl.start && pos.tick < cl.start + cl.len);
      if (clip) { const x = PAD + (pos.tick - clip.start + (clip.off || 0)) / L * w; c.fillStyle = '#7dffa1'; c.fillRect(x, PAD, 2, hh); }
      c.fillStyle = '#cfd6de'; c.font = '11px system-ui'; c.fillText(tg ? tg.name : '(target removed)', PAD + 4, PAD + 14);
    }
    const hitPt = (x, y) => A().pts.findIndex(pt => { const [px2, py2] = px(pt.t, pt.v); return Math.hypot(px2 - x, py2 - y) < 8; });
    let drag = null;
    const commit = () => app.commit('playlist');
    const show = (i) => { const a = A(), tg = autoTarget(app.p, a.target), pt = a.pts[i]; if (tg && pt) hint(`Bar ${(pt.t / BAR + 1).toFixed(2)} → ${tg.fmt(tg.toV(pt.v))}`); };
    cv.addEventListener('contextmenu', e => e.preventDefault());
    cv.addEventListener('pointerdown', e => {
      const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, a = A(), i = hitPt(x, y);
      if (e.button === 2) { if (i >= 0 && a.pts.length > 2) { a.pts.splice(i, 1); draw(); commit(); } else if (i < 0) add(x, y); return; }
      cv.setPointerCapture(e.pointerId);
      if (i >= 0) { drag = i; show(i); } else { drag = add(x, y, true); }
    });
    function add(x, y, noCommit) {
      const a = A(); let [t, v] = val(x, y); t = Math.round(t / st.snap) * st.snap;
      const pt = { t, v }; a.pts.push(pt); a.pts.sort((p1, p2) => p1.t - p2.t); draw(); if (!noCommit) commit(); return a.pts.indexOf(pt);
    }
    cv.addEventListener('pointermove', e => {
      if (drag == null) { const r = cv.getBoundingClientRect(); cv.style.cursor = hitPt(e.clientX - r.left, e.clientY - r.top) >= 0 ? 'move' : 'crosshair'; return; }
      const r = cv.getBoundingClientRect(), a = A(); let [t, v] = val(e.clientX - r.left, e.clientY - r.top);
      if (!e.shiftKey) t = Math.round(t / st.snap) * st.snap;
      const prev = a.pts[drag - 1], next = a.pts[drag + 1];
      if (drag === 0) t = 0; else t = clamp(t, prev.t, next ? next.t : len() * 4);
      if (next && t > next.t) t = next.t;
      a.pts[drag] = { t, v }; show(drag); draw();
    });
    cv.addEventListener('pointerup', () => { if (drag != null) { drag = null; commit(); } });
    new ResizeObserver(draw).observe(cv);
    const shapeSel = select([['Shapes…', ''], ...Object.keys(AUTO_SHAPES).map(k => [k, k])], '', v => { if (!v) return; A().pts = AUTO_SHAPES[v](len()); shapeSel.value = ''; draw(); commit(); }, 'sm');
    const snapSel = select([['Snap: beat', BEAT], ['Snap: step', STEP], ['Snap: 1/2 step', 12], ['Snap: off', 1]], STEP, v => { st.snap = +v; }, 'sm');
    const rename = h('button', { class: 'btn sm', onclick: async () => { const n = await askText('Automation name', A().name); if (n) { A().name = n; W.setTitle('Automation — ' + n); commit(); } } }, 'Rename');
    W.body.append(h('div', { class: 'plug-body au' }, h('div', { class: 'plug-bar' }, h('b', { class: 'brand au-b' }, 'AUTOMATION'), shapeSel, snapSel, rename,
      h('button', { class: 'btn sm', onclick: () => { app.p.mode = 'song'; app.touch('mode'); app.engine.restart(); toast('Switched to SONG mode'); } }, 'Play in song mode')),
      cv, h('div', { class: 'fx-tip' }, 'Click to add or drag points · right-click a point to delete · Shift-drag ignores snap · stretch the clip in the playlist to change its length')));
    let tk = 0, run = false; const tick = () => { if (!cv.isConnected || !app.engine.playing) { run = false; return; } if (!document.hidden && (tk++ & 1) === 0) draw(); requestAnimationFrame(tick); };
    const offT = app.on('transport', () => { if (!cv.isConnected) { offT(); return; } draw(); if (!run && app.engine.playing) { run = true; requestAnimationFrame(tick); } });
    W.open(); if (app.engine.playing) { run = true; requestAnimationFrame(tick); }
  }
  app.openAutomation = openEditor;
}
