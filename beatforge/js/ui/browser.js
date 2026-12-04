// browser.js — left-side sound/instrument/effect browser with folder tree, search, preview and drag-and-drop.
import { h, $, toast, hint, setDrag, hasFiles, popup } from '../util.js';
import { FX_DEFS } from '../fx.js';
import { WC_PRESETS, ZEN_TONES } from '../instruments.js';
import { dbDel } from '../state.js';

const ORDER = ['Current project', 'Instruments', 'Packs', 'My Samples', 'Wavecraft Presets', 'Zenith Tones', 'Effects', 'Impulses'];

export function initBrowser(app) {
  const root = $('#browser');
  const open = new Set(['Packs', 'Instruments', 'Packs/Trap Kit', 'My Samples']); let q = '';
  const search = h('input', { class: 'br-search', placeholder: 'Search…', oninput: e => { q = e.target.value.trim().toLowerCase(); render(); } });
  search.addEventListener('keydown', e => e.stopPropagation());
  const fileIn = h('input', { type: 'file', multiple: true, accept: 'audio/*,.wav,.mp3,.ogg,.flac,.aif,.aiff,.m4a', hidden: true });
  const dirIn = h('input', { type: 'file', multiple: true, hidden: true, webkitdirectory: true });
  fileIn.onchange = async () => { const files = [...fileIn.files].map(f => ({ file: f, path: 'My Samples/Imported' })); fileIn.value = ''; done(await app.importFiles(files)); };
  dirIn.onchange = async () => {
    const files = [...dirIn.files].map(f => { const parts = (f.webkitRelativePath || f.name).split('/'); parts.pop(); return { file: f, path: 'My Samples/' + (parts.join('/') || 'Imported') }; });
    dirIn.value = ''; done(await app.importFiles(files));
  };
  const done = ids => { if (ids.length) { toast(`Imported ${ids.length} sound${ids.length > 1 ? 's' : ''} into My Samples`); open.add('My Samples'); render(); } };
  const tree = h('div', { class: 'br-tree' });
  root.append(
    h('div', { class: 'br-head' }, h('b', null, 'Browser'), h('span', { class: 'br-sub' }, 'drag into rack, playlist or mixer')),
    search,
    h('div', { class: 'br-tools' }, h('button', { class: 'btn sm', onclick: () => fileIn.click() }, '＋ Files'), h('button', { class: 'btn sm', onclick: () => dirIn.click() }, '＋ Folder / kit')),
    tree, fileIn, dirIn
  );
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
    for (const pr of WC_PRESETS) add('Wavecraft Presets/' + pr.name, { kind: 'inst', type: 'wavecraft', preset: pr.name, name: pr.name, icon: '◈' });
    for (const t of ZEN_TONES) add('Zenith Tones/' + t.cat + '/' + t.name, { kind: 'inst', type: 'zenith', preset: t.name, name: t.name, icon: '◆' });
    for (const k in FX_DEFS) add('Effects/' + FX_DEFS[k].name, { kind: 'fx', type: k, name: FX_DEFS[k].name, icon: '✦' });
    for (const s of app.samples.values()) add(s.path, { kind: 'sample', id: s.id, name: s.name, icon: s.kind === 'ir' ? '≋' : '♪', user: !s.factory });
    if (![...app.samples.values()].some(s => !s.factory)) add('My Samples/(drop audio files or folders here)', { kind: 'none', name: 'Drop audio files or folders here', icon: '⤓' });
    return top;
  }

  function itemRow(it, depth, showPath) {
    const r = h('div', { class: 'br-row br-item k-' + it.kind, style: { paddingLeft: (10 + depth * 12) + 'px' }, draggable: it.kind !== 'none' ? 'true' : null },
      h('span', { class: 'br-ic', style: it.color ? { color: it.color } : null }, it.icon), h('span', { class: 'br-nm' }, it.name),
      it.sub ? h('span', { class: 'br-sub' }, it.sub) : null, showPath ? h('span', { class: 'br-sub' }, it.path.split('/').slice(0, -1).join(' › ')) : null);
    r.addEventListener('dragstart', e => setDrag(e, it));
    r.addEventListener('click', () => {
      tree.querySelectorAll('.br-row.sel').forEach(x => x.classList.remove('sel')); r.classList.add('sel');
      if (it.kind === 'sample') app.engine.previewSample(it.id);
      else if (it.kind === 'pattern') { app.p.cur = it.id; app.touch('pattern'); }
      else if (it.kind === 'channel') { app.p.sel = it.id; app.touch('sel'); }
      else if (it.kind === 'inst') hint('Double-click or drag to the channel rack to add ' + it.name);
      else if (it.kind === 'fx') hint('Drag onto a mixer FX slot to insert ' + it.name);
    });
    r.addEventListener('dblclick', () => {
      if (it.kind === 'sample') app.addSamplerChannel(it.id);
      else if (it.kind === 'inst') app.addChannel(it.type, it.preset);
      else if (it.kind === 'pattern') app.showWin('rack');
      else if (it.kind === 'channel') app.openChannel(it.id);
      else if (it.kind === 'fx') app.addFxToSelected(it.type);
    });
    r.addEventListener('contextmenu', e => {
      e.preventDefault(); if (it.kind !== 'sample') return;
      popup(e.clientX, e.clientY, [
        { label: 'Preview', fn: () => app.engine.previewSample(it.id) },
        { label: 'Add to channel rack', fn: () => app.addSamplerChannel(it.id) },
        { label: 'Replace selected channel’s sample', fn: () => app.replaceSample(app.p.sel, it.id) },
        { label: 'Add to playlist as audio clip', fn: () => app.addAudioClip(it.id) },
        it.user ? '-' : null,
        it.user ? { label: 'Delete from My Samples', fn: async () => { await dbDel(it.id); app.samples.delete(it.id); render(); } } : null
      ]);
    });
    return r;
  }
  function folderRow(n, depth) {
    const isOpen = open.has(n.path);
    const hasSamples = n.items.some(i => i.kind === 'sample') || [...n.kids.values()].length > 0;
    const r = h('div', { class: 'br-row br-folder' + (isOpen ? ' open' : ''), style: { paddingLeft: (4 + depth * 12) + 'px' }, draggable: hasSamples ? 'true' : null },
      h('span', { class: 'br-arr' }, isOpen ? '▾' : '▸'), h('span', { class: 'br-fic' }, '▤'), h('span', { class: 'br-nm' }, n.name));
    r.addEventListener('click', () => { isOpen ? open.delete(n.path) : open.add(n.path); render(); });
    r.addEventListener('dragstart', e => setDrag(e, { kind: 'folder', path: n.path, name: n.name }));
    return r;
  }
  function renderNode(n, depth, frag) {
    const kids = [...n.kids.values()];
    if (depth === 0) kids.sort((a, b) => (ORDER.indexOf(a.name) + 99) % 99 - (ORDER.indexOf(b.name) + 99) % 99);
    for (const k of kids) { frag.append(folderRow(k, depth)); if (open.has(k.path)) renderNode(k, depth + 1, frag); }
    for (const it of n.items) frag.append(itemRow(it, depth, false));
  }
  function render() {
    const top = build(), frag = document.createDocumentFragment();
    if (q) {
      const res = []; const walk = n => { for (const it of n.items) if (it.kind !== 'none' && (it.name + ' ' + it.path).toLowerCase().includes(q)) res.push(it); for (const k of n.kids.values()) walk(k); };
      walk(top); res.slice(0, 300).forEach(it => frag.append(itemRow(it, 0, true)));
      if (!res.length) frag.append(h('div', { class: 'br-empty' }, 'Nothing matches “' + q + '”'));
    } else renderNode(top, 0, frag);
    tree.replaceChildren(frag);
  }
  app.on('change', w => { if (w !== 'param' && w !== 'notes-live') render(); });
  app.on('samples', render);
  render();
  return { render };
}
