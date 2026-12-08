// home.js — the Home screen: projects saved in this browser (IndexedDB), with folders, colors, search.
import { h, popup, askText, toast } from './util.js';

const DBN = 'beatforge-projects', ST = 'projects';
let dbp = null;
const db = () => dbp ||= new Promise((res, rej) => { const r = indexedDB.open(DBN, 1); r.onupgradeneeded = () => r.result.createObjectStore(ST, { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction(ST, mode), q = fn(t.objectStore(ST)); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
export const homeAll = () => tx('readonly', s => s.getAll());
export const homeGet = id => tx('readonly', s => s.get(id));
export const homePut = rec => { navigator.storage?.persist?.().catch(() => {}); return tx('readwrite', s => s.put(rec)); };
export const homeDel = id => tx('readwrite', s => s.delete(id));

export const PROJECT_COLORS = ['#ff9a3c', '#ff5a6e', '#c86bff', '#6b8cff', '#3fc1c9', '#3ad17a', '#d9e23a', '#f2a541', '#e86fb4', '#8a96a3'];
const FKEY = 'bf_folders';
export const folders = () => { try { return JSON.parse(localStorage.getItem(FKEY)) || []; } catch { return []; } };
const setFolders = f => localStorage.setItem(FKEY, JSON.stringify([...new Set(f)].filter(Boolean).sort((a, b) => a.localeCompare(b))));

// Small summary kept with each save so cards can draw a preview without parsing the whole project.
export function summarize(p) {
  const colorOf = id => p.channels.find(c => c.id === id)?.color;
  const pats = new Map(p.patterns.map(pt => [pt.id, pt]));
  const clips = p.playlist.clips.slice(0, 300).map(c => [c.track, c.start, c.len, c.kind === 'pattern' ? (pats.get(c.ref)?.color || '#6b8cff') : c.kind === 'auto' ? '#ffb766' : (colorOf(c.ref) || '#7dffa1')]);
  const pat = pats.get(p.cur) || p.patterns[0], notes = [];
  if (pat) for (const id in pat.notes) for (const n of pat.notes[id]) if (notes.length < 300) notes.push([n.t, n.d, n.k, colorOf(id) || '#8fb7ff']);
  return { bpm: p.bpm, patterns: p.patterns.length, channels: p.channels.length, clips, notes };
}

function ago(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 86400 * 7) return Math.floor(s / 86400) + ' d ago'; return new Date(t).toLocaleDateString();
}

// Dialog: name / folder / color. Resolves { name, folder, color } or null.
export function projectDialog(title, init = {}) {
  return new Promise(res => {
    let color = init.color || PROJECT_COLORS[0];
    const name = h('input', { class: 'inp', value: init.name || 'Untitled', maxlength: 60 });
    const fl = folders(); if (init.folder && !fl.includes(init.folder)) fl.push(init.folder);
    const fsel = h('select', { class: 'sel' }, h('option', { value: '' }, 'No folder'), ...fl.map(f => h('option', { value: f }, f)), h('option', { value: '__new' }, '＋ New folder…'));
    fsel.value = init.folder || '';
    fsel.onchange = async () => { if (fsel.value !== '__new') return; const n = await askText('New folder name', ''); if (n) { setFolders([...folders(), n]); fsel.insertBefore(h('option', { value: n }, n), fsel.lastChild); fsel.value = n; } else fsel.value = init.folder || ''; };
    const sw = h('div', { class: 'hm-sw' }, ...PROJECT_COLORS.map(c => { const b = h('button', { class: 'hm-swc' + (c === color ? ' on' : ''), style: { background: c }, title: c }); b.onclick = () => { color = c; sw.querySelectorAll('.hm-swc').forEach(x => x.classList.toggle('on', x === b)); }; return b; }));
    const done = v => { ov.remove(); res(v); };
    const ok = () => { const n = name.value.trim(); if (!n) { name.focus(); return; } done({ name: n, folder: fsel.value === '__new' ? '' : fsel.value, color }); };
    name.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') ok(); if (e.key === 'Escape') done(null); });
    const ov = h('div', { class: 'dlg-ov' }, h('div', { class: 'dlg hm-dlg' }, h('div', { class: 'dlg-t' }, title),
      h('label', { class: 'hm-l' }, 'Name'), name, h('label', { class: 'hm-l' }, 'Folder'), fsel, h('label', { class: 'hm-l' }, 'Color'), sw,
      h('div', { class: 'dlg-b' }, h('span', { style: { flex: 1 } }), h('button', { class: 'btn', onclick: () => done(null) }, 'Cancel'), h('button', { class: 'btn pri', onclick: ok }, 'Save'))));
    ov.addEventListener('pointerdown', e => { if (e.target === ov) done(null); });
    document.body.append(ov); setTimeout(() => { name.focus(); name.select(); }, 30);
  });
}

function drawCard(cv, rec) {
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1; cv.width = r.width * d; cv.height = r.height * d;
  const c = cv.getContext('2d'); c.scale(d, d); const w = r.width, H = r.height, s = rec.summary || {};
  const g = c.createLinearGradient(0, 0, w, H); g.addColorStop(0, rec.color + '55'); g.addColorStop(1, '#14181c'); c.fillStyle = g; c.fillRect(0, 0, w, H);
  const tracksUsed = new Set((s.clips || []).map(q => q[0])).size;
  if (s.clips?.length && (tracksUsed >= 3 || !s.notes?.length)) {
    const end = Math.max(...s.clips.map(q => q[1] + q[2])), tracks = Math.max(4, ...s.clips.map(q => q[0] + 1)), th = Math.min(10, (H - 12) / tracks);
    for (const [t, st, len, col] of s.clips) { c.fillStyle = col; c.globalAlpha = 0.85; c.fillRect(6 + st / end * (w - 12), 6 + t * th, Math.max(2, len / end * (w - 12) - 1), th - 2); }
  } else if (s.notes?.length) {
    const end = Math.max(384, ...s.notes.map(n => n[0] + n[1])), lo = Math.min(...s.notes.map(n => n[2])), hi = Math.max(...s.notes.map(n => n[2])), span = Math.max(8, hi - lo + 1), rh = (H - 12) / span;
    for (const [t, dd, k, col] of s.notes) { c.fillStyle = col; c.globalAlpha = 0.9; c.fillRect(6 + t / end * (w - 12), 6 + (hi - k) * rh, Math.max(2, dd / end * (w - 12) - 1), Math.max(2, rh - 1)); }
  } else { c.globalAlpha = 0.5; c.fillStyle = '#9aa4b1'; c.font = '12px system-ui'; c.fillText('Empty project', 10, H - 12); }
  c.globalAlpha = 1;
}

/* ---------- the Home screen ---------- */
// actions: open(rec) / newProject(demo) / continueLast() / openFile(file); lastName = autosaved session name or null
export async function renderHome(root, { actions, lastName, status }) {
  const st = { folder: localStorage.getItem('bf_home_folder') ?? '*', q: '', sort: localStorage.getItem('bf_home_sort') || 'recent' };
  let recs = []; try { recs = await homeAll(); } catch { recs = []; }
  const side = h('div', { class: 'hm-side' }), grid = h('div', { class: 'hm-grid' }), search = h('input', { class: 'inp hm-q', placeholder: 'Search projects…' });
  search.addEventListener('input', () => { st.q = search.value.toLowerCase(); renderGrid(); });
  const sortSel = h('select', { class: 'sel' }, h('option', { value: 'recent' }, 'Recently edited'), h('option', { value: 'name' }, 'Name'), h('option', { value: 'created' }, 'Date created'));
  sortSel.value = st.sort; sortSel.onchange = () => { st.sort = sortSel.value; localStorage.setItem('bf_home_sort', st.sort); renderGrid(); };
  const fileIn = h('input', { type: 'file', accept: '.bfp,.json,application/json', hidden: true, onchange: e => { const f = e.target.files[0]; e.target.value = ''; if (f) actions.openFile(f); } });
  const reload = async () => { try { recs = await homeAll(); } catch { /* */ } renderSide(); renderGrid(); };
  const save = async rec => { rec.updated ||= Date.now(); await homePut(rec); };

  function allFolders() { return [...new Set([...folders(), ...recs.map(r => r.folder).filter(Boolean)])].sort((a, b) => a.localeCompare(b)); }
  function renderSide() {
    const item = (key, label, count, icon) => {
      const el = h('div', { class: 'hm-f' + (st.folder === key ? ' on' : '') }, h('span', { class: 'hm-fi' }, icon), h('span', { class: 'hm-fn' }, label), h('span', { class: 'hm-fc' }, String(count)));
      el.onclick = () => { st.folder = key; localStorage.setItem('bf_home_folder', key); renderSide(); renderGrid(); };
      if (key !== '*') { // drop a card on a folder to move it
        el.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('bf/project')) { e.preventDefault(); el.classList.add('drop'); } });
        el.addEventListener('dragleave', () => el.classList.remove('drop'));
        el.addEventListener('drop', async e => { e.preventDefault(); el.classList.remove('drop'); const r = recs.find(x => x.id === e.dataTransfer.getData('bf/project')); if (r) { r.folder = key === '' ? '' : key; await homePut(r); reload(); toast('Moved to ' + (key || 'Unfiled')); } });
      }
      if (key && key !== '*') el.oncontextmenu = e => { e.preventDefault(); popup(e.clientX, e.clientY, [{ title: key },
        { label: 'Rename folder…', fn: async () => { const n = await askText('Folder name', key); if (!n || n === key) return; for (const r of recs.filter(x => x.folder === key)) { r.folder = n; await homePut(r); } setFolders(folders().map(f => f === key ? n : f)); if (st.folder === key) st.folder = n; reload(); } },
        { label: 'Delete folder (keeps projects)', fn: async () => { for (const r of recs.filter(x => x.folder === key)) { r.folder = ''; await homePut(r); } setFolders(folders().filter(f => f !== key)); if (st.folder === key) st.folder = '*'; reload(); } }]); };
      return el;
    };
    const fl = allFolders();
    side.replaceChildren(h('div', { class: 'hm-sh' }, 'Library'), item('*', 'All projects', recs.length, '▦'), item('', 'Unfiled', recs.filter(r => !r.folder).length, '◇'),
      h('div', { class: 'hm-sh' }, 'Folders', h('button', { class: 'hm-addf', title: 'New folder', onclick: async () => { const n = await askText('New folder name', ''); if (n) { setFolders([...folders(), n]); st.folder = n; renderSide(); renderGrid(); } } }, '+')),
      ...fl.map(f => item(f, f, recs.filter(r => r.folder === f).length, '📁')),
      fl.length ? '' : h('div', { class: 'hm-empty-f' }, 'Make folders to group your beats. Drag a project onto a folder to move it.'));
  }
  function cardMenu(e, r) {
    popup(e.clientX, e.clientY, [{ title: r.name },
      { label: 'Open', fn: () => actions.open(r) },
      { label: 'Edit name, folder & color…', fn: async () => { const v = await projectDialog('Edit project', r); if (!v) return; Object.assign(r, v); r.data.name = v.name; await homePut(r); reload(); } },
      { label: 'Duplicate', fn: async () => { const c = JSON.parse(JSON.stringify(r)); c.id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); c.name = r.name + ' (copy)'; c.data.name = c.name; c.created = c.updated = Date.now(); await homePut(c); reload(); } },
      '-', { title: 'Move to folder' },
      ...['', ...allFolders()].map(f => ({ label: '   ' + (f || 'Unfiled'), checked: (r.folder || '') === f, fn: async () => { r.folder = f; await homePut(r); reload(); } })),
      '-', { label: 'Delete…', fn: async () => { if (!confirm(`Delete "${r.name}" from this browser? This can't be undone.`)) return; await homeDel(r.id); reload(); toast('Deleted ' + r.name); } }]);
  }
  function renderGrid() {
    let list = recs.filter(r => (st.folder === '*' || (r.folder || '') === st.folder) && (!st.q || r.name.toLowerCase().includes(st.q) || (r.folder || '').toLowerCase().includes(st.q)));
    list.sort((a, b) => st.sort === 'name' ? a.name.localeCompare(b.name) : st.sort === 'created' ? (b.created || 0) - (a.created || 0) : (b.updated || 0) - (a.updated || 0));
    const cards = list.map(r => {
      const cv = h('canvas', { class: 'hm-cv' }), more = h('button', { class: 'hm-more', title: 'Options' }, '⋯');
      const card = h('div', { class: 'hm-card', draggable: 'true', style: { '--c': r.color || PROJECT_COLORS[0] } }, cv,
        h('div', { class: 'hm-info' }, h('div', { class: 'hm-name' }, r.name), h('div', { class: 'hm-meta' }, (r.folder ? '📁 ' + r.folder + ' · ' : '') + ago(r.updated) + ' · ' + Math.round(r.summary?.bpm || r.data?.bpm || 140) + ' BPM')), more);
      card.onclick = e => { if (e.target === more) return; actions.open(r); };
      more.onclick = e => { e.stopPropagation(); cardMenu(e, r); };
      card.oncontextmenu = e => { e.preventDefault(); cardMenu(e, r); };
      card.addEventListener('dragstart', e => { e.dataTransfer.setData('bf/project', r.id); e.dataTransfer.effectAllowed = 'move'; });
      requestAnimationFrame(() => drawCard(cv, r));
      return card;
    });
    if (!cards.length) cards.push(h('div', { class: 'hm-none' }, recs.length ? 'No projects match.' : 'No saved projects yet. Start one, then use File → Save to Home (Ctrl+S) to keep it here.'));
    grid.replaceChildren(...cards);
  }
  const big = (icon, label, sub, fn, cls = '') => { const b = h('button', { class: 'hm-act ' + cls }, h('span', { class: 'hm-ai' }, icon), h('span', {}, h('b', {}, label), h('small', {}, sub))); b.onclick = fn; return b; };
  root.replaceChildren(h('div', { class: 'hm' },
    h('div', { class: 'hm-top' }, h('div', { class: 'logo big' }, 'Beat', h('b', {}, 'Forge'), ' ', h('span', {}, 'Studio')), status),
    h('div', { class: 'hm-acts' },
      lastName != null ? big('▶', 'Continue', lastName || 'Your last session', actions.continueLast, 'pri') : '',
      big('＋', 'New project', 'Empty channel rack', () => actions.newProject(false)),
      big('♫', 'New with demo beat', 'Start from a groove', () => actions.newProject(true)),
      big('⤒', 'Open file…', '.bfp project file', () => fileIn.click()), fileIn),
    h('div', { class: 'hm-body' }, side, h('div', { class: 'hm-main' }, h('div', { class: 'hm-bar' }, h('b', {}, 'Your projects'), search, sortSel), grid))));
  renderSide(); renderGrid();
}
