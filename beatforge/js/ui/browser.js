// browser.js — left-side browser: folder tree, search, keyboard navigation (↑ ↓ ← → Enter),
// drag-and-drop, and a preview panel at the bottom (waveform + playhead, or instrument audition).
import { h, $, toast, hint, setDrag, hasFiles, popup, knob, toggle, fitCanvas, drawWave } from '../util.js';
import { FX_DEFS } from '../fx.js';
import { WC_PRESETS, WC_DEF, ZEN_TONES, zenParams, INST_NAMES } from '../instruments.js';
import { dbDel } from '../state.js';

const ORDER = ['Current project', 'Instruments', 'Wavecraft Presets', 'Zenith Tones', 'Packs', 'My Samples', 'Effects', 'Mixer Presets', 'Impulses'];
const LS = (k, d) => { try { const v = localStorage.getItem('bf_br_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } };
const SS = (k, v) => { try { localStorage.setItem('bf_br_' + k, JSON.stringify(v)); } catch { /* */ } };

// Which notes to audition an instrument preset with.
function auditionNotes(it) {
  const name = (it.preset || '') + ' ' + (it.cat || '');
  if (/riser|sweep|wind|drone|alarm|noise/i.test(name)) return Object.assign([60], { len: 2.5 });
  if (/bass|808|sub|reese|wobble|growl|yoi|neuro/i.test(name)) return Object.assign([36], { len: 1.2 });
  if (/lead|pluck|bell|arp|chip|zap|screech|mallet|harp|stab|box|drum|whistle|kalimba|marimba|glock|vibra/i.test(name)) return Object.assign([60, 64, 67, 72], { arp: true });
  return Object.assign([60, 64, 67, 71], { len: 1.4 });
}

export function initBrowser(app) {
  const root = $('#browser');
  const open = new Set(LS('open', ['Packs', 'Instruments', 'Packs/Trap Kit', 'My Samples']));
  let q = '', selKey = null, rows = [], cur = null;
  const auto = { on: LS('auto', true), loop: false };

  const search = h('input', { class: 'br-search', placeholder: 'Search sounds, presets, effects…', oninput: e => { q = e.target.value.trim().toLowerCase(); render(); } });
  search.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'ArrowDown') { e.preventDefault(); focusTree(); select(0); }
    if (e.key === 'Enter' && rows.length) { select(0); activate(rows[0]); }
    if (e.key === 'Escape') { search.value = ''; q = ''; render(); focusTree(); }
  });
  const fileIn = h('input', { type: 'file', multiple: true, accept: 'audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a', hidden: true });
  const dirIn = h('input', { type: 'file', multiple: true, hidden: true, webkitdirectory: true });
  fileIn.onchange = async () => { const files = [...fileIn.files].map(f => ({ file: f, path: 'My Samples/Imported' })); fileIn.value = ''; done(await app.importFiles(files)); };
  dirIn.onchange = async () => {
    const files = [...dirIn.files].map(f => { const parts = (f.webkitRelativePath || f.name).split('/'); parts.pop(); return { file: f, path: 'My Samples/' + (parts.join('/') || 'Imported') }; });
    dirIn.value = ''; done(await app.importFiles(files));
  };
  const done = ids => { if (ids.length) { toast(`Imported ${ids.length} sound${ids.length > 1 ? 's' : ''} into My Samples`); open.add('My Samples'); render(); } };
  const tree = h('div', { class: 'br-tree', tabindex: '0' });

  /* ---------- preview panel ---------- */
  const pvName = h('div', { class: 'pv-name' }, 'Nothing selected');
  const pvMeta = h('div', { class: 'pv-meta' }, 'Use ↑ ↓ to browse, → / ← to open and close folders, Enter to add');
  const pvCv = h('canvas', { class: 'pv-wave', draggable: 'true' });
  const playB = h('button', { class: 'tbtn pv-play', title: 'Play preview' }, '▶');
  const stopB = h('button', { class: 'tbtn', title: 'Stop preview' }, '■');
  const autoT = toggle('Auto', auto.on, v => { auto.on = v; SS('auto', v); }, 'Play sounds automatically when you select them');
  const loopT = toggle('Loop', false, v => { auto.loop = v; }, 'Loop the sample preview');
  const vol = knob({ hl: 'Preview volume', min: 0, max: 1.2, def: 0.8, value: LS('vol', 0.8), unit: '%', size: 22, onInput: v => { if (app.engine.pvg) app.engine.pvg.gain.value = v; }, onCommit: v => SS('vol', v) });
  const addB = h('button', { class: 'btn sm pv-add', title: 'Add to the channel rack (Enter)' }, '＋ Rack');
  const pv = h('div', { class: 'pv' }, h('div', { class: 'pv-head' }, pvName, pvMeta), pvCv, h('div', { class: 'pv-ctl' }, playB, stopB, autoT, loopT, vol, addB));
  playB.onclick = () => cur && preview(cur.it, 0, true);
  stopB.onclick = () => app.engine.stopPreview();
  addB.onclick = () => { const r = rows.find(x => x.key === selKey); if (r) activate(r); };
  pvCv.addEventListener('pointerdown', e => {
    if (cur?.it?.kind !== 'sample') { if (cur?.it?.kind === 'inst') preview(cur.it, 0, true); return; }
    const r = pvCv.getBoundingClientRect(); preview(cur.it, Math.max(0, (e.clientX - r.left) / r.width), true);
  });
  pvCv.addEventListener('dragstart', e => { if (cur?.it?.kind === 'sample') { app.loadSample(cur.it.id); setDrag(e, cur.it); } else e.preventDefault(); });

  root.append(
    h('div', { class: 'br-head' }, h('b', null, 'Browser'), h('span', { class: 'br-sub' }, '↑ ↓ to browse · drag into rack, playlist or mixer')),
    search,
    h('div', { class: 'br-tools' }, h('button', { class: 'btn sm', onclick: () => fileIn.click() }, '＋ Files'), h('button', { class: 'btn sm', onclick: () => dirIn.click() }, '＋ Folder / kit')),
    tree, pv, fileIn, dirIn
  );

  /* ---------- focus: arrow keys go to the browser after you click in it ---------- */
  const focusTree = () => { app.activeWin = 'browser'; root.classList.add('active'); document.querySelectorAll('.win.active').forEach(w => w.classList.remove('active')); tree.focus({ preventScroll: true }); };
  root.addEventListener('pointerdown', e => { if (e.target !== search) focusTree(); else { app.activeWin = 'browser'; root.classList.add('active'); } });
  document.addEventListener('pointerdown', e => { if (!root.contains(e.target)) root.classList.remove('active'); }, true);

  root.addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); root.classList.add('drop'); } });
  root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) root.classList.remove('drop'); });
  root.addEventListener('drop', async e => {
    if (!hasFiles(e)) return; e.preventDefault(); root.classList.remove('drop');
    const files = await app.filesFromDrop(e.dataTransfer); done(await app.importFiles(files));
  });

  function build() {
    const top = { kids: new Map(), items: [] };
    const add = (path, item) => {
      const parts = path.split('/'); let n = top;
      for (let i = 0; i < parts.length - 1; i++) {
        const k = parts[i]; if (!n.kids.has(k)) n.kids.set(k, { name: k, kids: new Map(), items: [], path: parts.slice(0, i + 1).join('/') });
        n = n.kids.get(k);
      }
      n.items.push({ ...item, path });
    };
    for (const pt of app.p.patterns) add('Current project/Patterns/' + pt.name, { kind: 'pattern', id: pt.id, name: pt.name, icon: '▦', color: pt.color });
    for (const ch of app.p.channels) add('Current project/Channels/' + ch.name, { kind: 'channel', id: ch.id, name: ch.name, icon: '●', color: ch.color });
    add('Instruments/Wavecraft', { kind: 'inst', type: 'wavecraft', name: 'Wavecraft', sub: 'wavetable synth', icon: '◈' });
    add('Instruments/Zenith', { kind: 'inst', type: 'zenith', name: 'Zenith', sub: 'tone-library synth', icon: '◆' });
    add('Instruments/Sampler', { kind: 'inst', type: 'sampler', name: 'Sampler', sub: 'empty sampler', icon: '♪' });
    add('Instruments/Loop Slicer', { kind: 'inst', type: 'slicer', name: 'Loop Slicer', sub: 'BPM-detect & chop loops', icon: '✂' });
    for (const pr of WC_PRESETS) add('Wavecraft Presets/' + pr.name, { kind: 'inst', type: 'wavecraft', preset: pr.name, name: pr.name, icon: '◈' });
    for (const t of ZEN_TONES) add('Zenith Tones/' + t.cat + '/' + t.name, { kind: 'inst', type: 'zenith', preset: t.name, cat: t.cat, name: t.name, icon: '◆' });
    for (const k in FX_DEFS) add('Effects/' + FX_DEFS[k].name, { kind: 'fx', type: k, name: FX_DEFS[k].name, icon: '✦' });
    for (const pr of app.mixerPresets?.() || []) add('Mixer Presets/' + pr.name, { kind: 'mxpreset', name: pr.name, icon: '☰', sub: pr.st.fx.filter(Boolean).length + ' fx' });
    for (const s of app.samples.values()) add(s.path, { kind: 'sample', id: s.id, name: s.name, icon: s.kind === 'ir' ? '≋' : '♪', user: !s.factory });
    if (![...app.samples.values()].some(s => !s.factory)) add('My Samples/(drop audio files or folders here)', { kind: 'none', name: 'Drop audio files or folders here', icon: '⤓' });
    return top;
  }

  /* ---------- actions ---------- */
  function preview(it, frac = 0, force = false) {
    if (!it) return;
    if (it.kind === 'sample') app.engine.previewSample(it.id, frac, auto.loop);
    else if (it.kind === 'inst' && it.type !== 'sampler' && it.type !== 'slicer') {
      const params = it.type === 'zenith' ? zenParams(ZEN_TONES.find(t => t.name === it.preset) || ZEN_TONES[0]) : { ...WC_DEF, ...(WC_PRESETS.find(p => p.name === it.preset)?.p || {}) };
      const n = auditionNotes(it); app.engine.previewInstrument(it.type, params, n, n.len || 1.2);
    } else if (force) hint('Nothing to preview for this item');
  }
  function activate(r) {
    if (r.kind === 'folder') { toggleFolder(r.node.path); return; }
    const it = r.it;
    if (it.kind === 'sample') app.addSamplerChannel(it.id);
    else if (it.kind === 'inst') app.addChannel(it.type, it.preset);
    else if (it.kind === 'pattern') app.showWin('rack');
    else if (it.kind === 'channel') app.openChannel(it.id);
    else if (it.kind === 'fx') app.addFxToSelected(it.type);
    else if (it.kind === 'mxpreset') { const pr = app.mixerPresets().find(x => x.name === it.name), i = app.chan(app.p.sel)?.mixer || 0; if (pr) app.applyTrackState(i, pr.st, `Loaded “${pr.name}” on ${i ? 'Insert ' + i : 'Master'}`); }
  }
  function toggleFolder(path, force) {
    const isOpen = open.has(path), want = force ?? !isOpen;
    if (want === isOpen) return; want ? open.add(path) : open.delete(path); SS('open', [...open]); render();
  }
  function select(i, { play = false } = {}) {
    if (!rows.length) return; i = Math.max(0, Math.min(rows.length - 1, i));
    if (rows[i]?.kind === 'more') { rows[i].el.onclick(); select(i, { play }); return; }
    const r = rows[i]; selKey = r.key;
    for (const x of rows) x.el.classList.toggle('sel', x === r);
    r.el.scrollIntoView({ block: 'nearest' });
    showPreview(r);
    if (r.kind === 'item') {
      const it = r.it;
      if (it.kind === 'pattern') { app.p.cur = it.id; app.touch('pattern'); }
      else if (it.kind === 'channel') { app.p.sel = it.id; app.touch('sel'); }
      if (play && auto.on && (it.kind === 'sample' || (it.kind === 'inst' && it.preset))) preview(it);
    }
  }
  const idxOf = key => rows.findIndex(r => r.key === key);

  function showPreview(r) {
    app.browserSel = r.kind === 'item' && r.it?.kind === 'sample' ? r.it.id : null; setTimeout(() => app.dropSpare?.(), 0);
    cur = r.kind === 'item' ? r : { it: null, node: r.node };
    const it = cur.it;
    if (!it) { pvName.textContent = '▤ ' + r.node.name; pvMeta.textContent = 'Folder · → or Enter to open' + (/^Packs|^My Samples/.test(r.node.path) ? ' · drag onto the rack to load the whole kit' : ''); }
    else if (it.kind === 'sample') { const s = app.samples.get(it.id), b = s?.buffer; pvName.textContent = it.name; pvMeta.textContent = b ? `${b.duration.toFixed(2)} s · ${b.numberOfChannels === 1 ? 'mono' : 'stereo'} · ${Math.round(b.sampleRate / 100) / 10} kHz · ${s.factory ? 'factory' : 'your sample'}` : 'Loading…'; if (!b) app.loadSample(it.id).then(() => { if (cur?.it === it) showPreview(r); }); }
    else if (it.kind === 'inst') { pvName.textContent = it.name; pvMeta.textContent = (INST_NAMES[it.type] || it.type) + (it.preset ? ' preset' : '') + (it.cat ? ' · ' + it.cat : '') + ' · Enter adds it to the rack'; }
    else if (it.kind === 'fx') { pvName.textContent = it.name; pvMeta.textContent = 'Effect · Enter adds it to the selected channel’s mixer track'; }
    else if (it.kind === 'mxpreset') { pvName.textContent = it.name; pvMeta.textContent = 'Mixer preset · drag onto a mixer track, or Enter to load it on the selected channel’s track'; }
    else { pvName.textContent = it.name; pvMeta.textContent = it.kind === 'pattern' ? 'Pattern · drag into the playlist' : it.kind === 'channel' ? 'Channel · Enter opens it' : ''; }
    addB.textContent = it?.kind === 'fx' || it?.kind === 'mxpreset' ? '＋ Mixer' : it?.kind === 'channel' || it?.kind === 'pattern' ? 'Open' : !it ? 'Open' : '＋ Rack';
    pvDirty = true;
  }
  let pvDirty = true;
  function drawPreview() {
    const { c, w, h: H } = fitCanvas(pvCv); c.fillStyle = '#12161a'; c.fillRect(0, 0, w, H);
    const it = cur?.it, info = app.engine.pvInfo, now = app.engine.ctx.currentTime;
    if (it?.kind === 'sample') {
      const s = app.samples.get(it.id); if (!s) return;
      drawWave(c, s.buffer, 0, 3, w, H - 6, '#4fb3ff');
      if (info && info.id === it.id) {
        let pos = info.off + (now - info.t0); if (info.loop) pos %= info.dur;
        if (pos >= 0 && pos <= info.dur) { const x = pos / info.dur * w; c.fillStyle = 'rgba(0,0,0,.35)'; c.fillRect(0, 0, x, H); c.fillStyle = '#7dffa1'; c.fillRect(x, 0, 2, H); }
      }
    } else if (it?.kind === 'inst' && it.type !== 'sampler') {
      c.fillStyle = '#6b7480'; c.font = '11px system-ui'; c.fillText(info?.inst ? '♪ auditioning…' : 'Click ▶ or here to hear this preset', 8, H / 2 + 4);
      if (info?.inst) { const f = Math.min(1, (now - info.t0) / info.dur); c.fillStyle = '#c993ff'; c.fillRect(0, H - 3, f * w, 3); }
    } else { c.fillStyle = '#4a535e'; c.font = '11px system-ui'; c.fillText(it ? 'No audio preview' : 'Select a sound to preview it', 8, H / 2 + 4); }
  }

  /* ---------- keyboard ---------- */
  function keys(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    let i = idxOf(selKey);
    switch (e.key) {
      case 'ArrowDown': select(i < 0 ? 0 : i + 1, { play: true }); return true;
      case 'ArrowUp': select(i < 0 ? 0 : i - 1, { play: true }); return true;
      case 'PageDown': select((i < 0 ? 0 : i) + 12, { play: true }); return true;
      case 'PageUp': select((i < 0 ? 0 : i) - 12, { play: true }); return true;
      case 'Home': select(0); return true;
      case 'End': select(rows.length - 1); return true;
      case 'ArrowRight': {
        const r = rows[i]; if (!r) return true;
        if (r.kind === 'folder') { if (!open.has(r.node.path)) toggleFolder(r.node.path, true); else select(i + 1, { play: true }); }
        else preview(r.it, 0, true);
        return true;
      }
      case 'ArrowLeft': {
        const r = rows[i]; if (!r) return true;
        if (r.kind === 'folder' && open.has(r.node.path)) { toggleFolder(r.node.path, false); return true; }
        const pi = idxOf(r.parent); if (pi >= 0) { select(pi); if (q === '') toggleFolder(rows[pi].node.path, false); }
        return true;
      }
      case 'Enter': { const r = rows[i]; if (r) activate(r); return true; }
      case 'Escape': app.engine.stopPreview(); return true;
      case '/': search.focus(); return true;
    }
    return false;
  }

  /* ---------- rendering ---------- */
  function itemRow(it, depth, parent, showPath) {
    const key = 'I:' + it.path + ':' + (it.id || it.type || '');
    const r = h('div', { class: 'br-row br-item k-' + it.kind, style: { paddingLeft: (10 + depth * 12) + 'px' }, draggable: it.kind !== 'none' ? 'true' : null },
      h('span', { class: 'br-ic', style: it.color ? { color: it.color } : null }, it.icon), h('span', { class: 'br-nm' }, it.name),
      it.sub ? h('span', { class: 'br-sub' }, it.sub) : null, showPath ? h('span', { class: 'br-sub' }, it.path.split('/').slice(0, -1).join(' › ')) : null);
    const row = { el: r, key, kind: 'item', it, parent };
    r.addEventListener('dragstart', e => { if (it.kind === 'sample') app.loadSample(it.id); setDrag(e, it); });
    r.addEventListener('click', () => select(rows.indexOf(row), { play: true }));
    r.addEventListener('dblclick', () => activate(row));
    r.addEventListener('contextmenu', e => {
      e.preventDefault(); select(rows.indexOf(row)); if (it.kind !== 'sample') return;
      popup(e.clientX, e.clientY, [
        { label: 'Preview', fn: () => preview(it, 0, true) },
        { label: 'Add to channel rack', fn: () => app.addSamplerChannel(it.id) },
        { label: 'Replace selected channel’s sample', fn: () => app.replaceSample(app.p.sel, it.id) },
        { label: 'Add to playlist as audio clip', fn: () => app.addAudioClip(it.id) },
        { label: '✂ Chop in Loop Slicer (auto BPM + pattern)', fn: () => app.openInSlicer(it.id) },
        it.user ? '-' : null,
        it.user ? { label: 'Delete from My Samples', fn: async () => { await dbDel(it.id); app.samples.delete(it.id); render(); } } : null
      ]);
    });
    return row;
  }
  function folderRow(n, depth, parent) {
    const isOpen = open.has(n.path);
    const r = h('div', { class: 'br-row br-folder' + (isOpen ? ' open' : ''), style: { paddingLeft: (4 + depth * 12) + 'px' }, draggable: 'true' },
      h('span', { class: 'br-arr' }, isOpen ? '▾' : '▸'), h('span', { class: 'br-fic' }, '▤'), h('span', { class: 'br-nm' }, n.name));
    const row = { el: r, key: 'F:' + n.path, kind: 'folder', node: n, parent };
    r.addEventListener('click', () => { select(rows.indexOf(row)); toggleFolder(n.path); });
    r.addEventListener('dragstart', e => setDrag(e, { kind: 'folder', path: n.path, name: n.name }));
    return row;
  }
  function renderNode(n, depth, parent) {
    const kids = [...n.kids.values()];
    if (depth === 0) kids.sort((a, b) => (ORDER.indexOf(a.name) + 99) % 99 - (ORDER.indexOf(b.name) + 99) % 99);
    for (const k of kids) { const fr = folderRow(k, depth, parent); rows.push(fr); if (open.has(k.path)) renderNode(k, depth + 1, fr.key); }
    // huge folders (big drum kits): build rows in chunks instead of thousands at once
    const lim = shown.get(n.path) || 200, list = n.items.length > lim ? n.items.slice(0, lim) : n.items;
    for (const it of list) rows.push(itemRow(it, depth, parent, false));
    if (n.items.length > lim) { const el = h('div', { class: 'br-more', style: { paddingLeft: (10 + depth * 14) + 'px' } }, `Show ${Math.min(200, n.items.length - lim)} more… (${n.items.length - lim} hidden)`); el.onclick = () => { shown.set(n.path, lim + 200); render(); }; rows.push({ kind: 'more', key: 'more:' + n.path, el }); }
  }
  function render() {
    const top = build(); rows = [];
    if (q) {
      const res = []; const walk = n => { for (const it of n.items) if (it.kind !== 'none' && (it.name + ' ' + it.path).toLowerCase().includes(q)) res.push(it); for (const k of n.kids.values()) walk(k); };
      walk(top); res.slice(0, 300).forEach(it => rows.push(itemRow(it, 0, null, true)));
    } else renderNode(top, 0, null);
    tree.replaceChildren(...(rows.length ? rows.map(r => r.el) : [h('div', { class: 'br-empty' }, 'Nothing matches “' + q + '”')]));
    const i = idxOf(selKey); if (i >= 0) rows[i].el.classList.add('sel');
  }
  function frame() { if (pvDirty || app.engine.pvInfo) { drawPreview(); pvDirty = !!app.engine.pvInfo; } }

  const shown = new Map();
  // only rebuild the tree for changes that affect what it lists (not every note or knob move)
  const AFFECTS = new Set(['all', 'undo', 'patterns', 'channels', 'chan', 'name', 'presets', 'samples']);
  app.on('change', w => { if (AFFECTS.has(w)) render(); });
  app.on('sample-loaded', id => { if (cur?.it?.id === id) { pvDirty = true; app.kick?.(); } });
  app.on('samples', render);
  if (app.engine.pvg) app.engine.pvg.gain.value = LS('vol', 0.8);
  render();
  return { render, keys, frame, focus: focusTree };
}
