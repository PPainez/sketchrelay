// Videos server for the Game Hub.
// Fetches search, popular videos, video details, channels, playlists and comments from YouTube
// (with youtubei.js) and returns small JSON for the Videos app. Playback stays on YouTube's player.
import http from 'node:http';
import { Readable } from 'node:stream';
import { Innertube, Platform } from 'youtubei.js';
import { Jinter } from 'jintr';

/* youtubei.js will not run YouTube's signature/throttle ("n") decipher script unless we supply a
   JavaScript evaluator. We use jintr — a small, sandboxed JS interpreter — and expose only pure
   built-ins (no Node eval, no process/require/fetch/filesystem). This runs once per video, then the
   resulting URL is cached, so it is not on the per-byte path. */
const SANDBOX_GLOBALS = { decodeURIComponent, encodeURIComponent, unescape, escape, parseInt, parseFloat, isNaN, isFinite, Object, Array, String, Number, Boolean, Math, JSON, RegExp, Error, TypeError, Date };
Platform.load({
  ...Platform.shim,
  eval: (data) => {
    const j = new Jinter();
    for (const k in SANDBOX_GLOBALS) j.defineObject(k, SANDBOX_GLOBALS[k]);
    return j.evaluate(`function __run(){\n${data.output}\n}\n__run();`);
  }
});

const PORT = process.env.PORT || 10000;
const ORIGINS = (process.env.ALLOWED_ORIGINS || '*').split(',').map(s => s.trim()).filter(Boolean);
const REGION = process.env.REGION || 'US';

/* ---------- YouTube client (recreated every few hours, or after repeated errors) ---------- */
let yt = null, ytBorn = 0, ytErrors = 0;
async function client() {
  if (!yt || Date.now() - ytBorn > 4 * 3600e3 || ytErrors > 5) {
    yt = await Innertube.create({ retrieve_player: false, generate_session_locally: true, location: REGION, lang: 'en' });
    ytBorn = Date.now(); ytErrors = 0;
  }
  return yt;
}

/* ---------- player client (for proxying playback: needs the deciphering player) ---------- */
let ytp = null, ytpBorn = 0, ytpErrors = 0;
async function playerClient() {
  if (!ytp || Date.now() - ytpBorn > 4 * 3600e3 || ytpErrors > 5) {
    ytp = await Innertube.create({ retrieve_player: true, generate_session_locally: true, location: REGION, lang: 'en' });
    ytpBorn = Date.now(); ytpErrors = 0;
  }
  return ytp;
}
// Resolve a progressive (muxed audio+video) stream URL for an id. Cached, since getInfo is slow and
// the URL is tied to this server's IP so it is safe to reuse from here.
const streams = new Map();
async function streamUrl(id) {
  if (!/^[\w-]{11}$/.test(id)) { const e = new Error('Bad video id'); e.status = 400; throw e; }
  const hit = streams.get(id);
  if (hit && Date.now() < hit.exp) return hit;
  const y = await playerClient();
  const info = await y.getInfo(id);
  if (info.basic_info && info.basic_info.is_live) { const e = new Error('Live streams cannot be proxied. Open on YouTube.'); e.status = 415; throw e; }
  let fmt;
  try { fmt = info.chooseFormat({ type: 'video+audio', quality: 'best', format: 'mp4' }); }
  catch (e) { fmt = info.chooseFormat({ type: 'video+audio', quality: 'best' }); }
  if (!fmt) { const e = new Error('No playable stream for this video.'); e.status = 415; throw e; }
  const url = fmt.decipher(y.session.player);
  const rec = { url, mime: fmt.mime_type || 'video/mp4', exp: Date.now() + 50 * 60e3 };
  streams.set(id, rec);
  if (streams.size > 1500) streams.delete(streams.keys().next().value);
  return rec;
}

/* ---------- small caches ---------- */
const cache = new Map();
function cached(key, ttl, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fn().catch(e => { cache.delete(key); throw e; });
  cache.set(key, { t: Date.now(), p });
  if (cache.size > 800) cache.delete(cache.keys().next().value);
  return p;
}
const conts = new Map(); // continuation token -> object with getContinuation()
function saveCont(obj, kind) {
  if (!obj || !obj.has_continuation) return null;
  const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
  conts.set(id, { obj, kind, t: Date.now() });
  if (conts.size > 3000) conts.delete(conts.keys().next().value);
  return id;
}
function takeCont(id, kind) {
  const c = conts.get(id);
  if (!c || c.kind !== kind || Date.now() - c.t > 45 * 60e3) { const e = new Error('This list expired. Reload the page.'); e.status = 410; throw e; }
  return c.obj;
}

/* ---------- parsing helpers ---------- */
const txt = v => (v == null ? '' : typeof v === 'string' ? v : (v.text ?? (Array.isArray(v.runs) ? v.runs.map(r => r.text).join('') : '') ?? '')).toString();
function num(s) {
  s = txt(s).replace(/,/g, ''); const m = s.match(/([\d.]+)\s*([KMB])?/i); if (!m) return null;
  return Math.round(parseFloat(m[1]) * ({ k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase()] || 1));
}
function hms(s) { s = txt(s); if (!/^\d+(:\d+)+$/.test(s)) return 0; return s.split(':').reduce((a, b) => a * 60 + +b, 0); }
function walk(o, fn, depth = 0) { if (!o || typeof o !== 'object' || depth > 14) return; fn(o); for (const k in o) { if (k === 'renderer_context' && depth > 0) continue; walk(o[k], fn, depth + 1); } }
function firstUrl(o) { let u = null; walk(o, x => { if (!u && typeof x.url === 'string' && /^(https?:)?\/\//.test(x.url) && /ytimg|ggpht|googleusercontent/.test(x.url)) u = x.url; }); return u ? (u.startsWith('//') ? 'https:' + u : u) : null; }
function badges(o) { const out = []; walk(o, x => { if (x.type === 'ThumbnailBadgeView' && x.text) out.push(x.text); }); return out; }
const thumbOf = id => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;
const fixUrl = u => (u && u.startsWith('//') ? 'https:' + u : u) || null;

function lockup(n) {
  const kind = (n.content_type || '').toLowerCase();
  const id = n.content_id;
  const md = n.metadata || {};
  const title = txt(md.title);
  const parts = [];
  for (const row of (md.metadata && md.metadata.metadata_rows) || []) for (const p of row.metadata_parts || []) { const t = txt(p.text); if (t) parts.push(t); }
  let channelId = null; walk(md, x => { if (!channelId && typeof x.browse_id === 'string' && x.browse_id.startsWith('UC')) channelId = x.browse_id; if (!channelId && x.payload && typeof x.payload.browseId === 'string' && x.payload.browseId.startsWith('UC')) channelId = x.payload.browseId; });
  const avatar = md.image ? firstUrl(md.image) : null;
  const views = parts.find(p => /view|watching/i.test(p));
  const published = parts.find(p => /ago|streamed|premiere|scheduled/i.test(p));
  const channelTitle = parts.find(p => p !== views && p !== published && !/\bvideos?\b|playlist|updated|view full/i.test(p) && !/^\d/.test(p));
  const b = badges(n.content_image);
  if (kind.includes('playlist') || kind.includes('podcast')) {
    return { kind: 'playlist', id, title, channelTitle: channelTitle || '', channelId, thumb: firstUrl(n.content_image), countText: b.find(x => /video|lesson|episode/i.test(x)) || '' };
  }
  if (!id || id.length !== 11) return null;
  const durBadge = b.find(x => /^\d+(:\d+)+$/.test(x));
  return { kind: 'video', id, title, channelTitle: channelTitle || '', channelId, avatar, thumb: thumbOf(id), viewsText: views || '', views: num(views), publishedText: published || '', dur: hms(durBadge), live: b.some(x => /live/i.test(x)) };
}
function item(n) {
  if (!n) return null;
  switch (n.type) {
    case 'Video': case 'CompactVideo': case 'GridVideo': case 'PlaylistVideo': case 'PlaylistPanelVideo': {
      const id = n.id || n.video_id; if (!id) return null;
      const vt = txt(n.view_count) || txt(n.short_view_count);
      return { kind: 'video', id, title: txt(n.title), channelTitle: n.author ? n.author.name : '', channelId: n.author ? n.author.id : null, avatar: n.author && n.author.thumbnails && n.author.thumbnails[0] ? fixUrl(n.author.thumbnails[0].url) : null, thumb: thumbOf(id), viewsText: vt, views: num(vt), publishedText: txt(n.published), dur: (n.duration && n.duration.seconds) || hms(txt(n.duration)), live: !!n.is_live, desc: txt(n.description_snippet || n.snippets && n.snippets[0] && n.snippets[0].text) };
    }
    case 'Channel': {
      const a = n.author || {}; const texts = [txt(n.subscriber_count), txt(n.video_count)];
      return { kind: 'channel', id: a.id || n.id, title: a.name, thumb: a.thumbnails && a.thumbnails[0] ? fixUrl(a.thumbnails[0].url) : null, subsText: texts.find(t => /subscriber/i.test(t)) || '', handle: texts.find(t => t.startsWith('@')) || '', desc: txt(n.description_snippet) };
    }
    case 'Playlist': case 'GridPlaylist':
      return { kind: 'playlist', id: n.id, title: txt(n.title), channelTitle: n.author ? n.author.name : '', channelId: n.author ? n.author.id : null, thumb: firstUrl(n.thumbnails || n.thumbnail_renderer || n), countText: txt(n.video_count) || txt(n.video_count_short) };
    case 'LockupView': return lockup(n);
    default: return null;
  }
}
const items = arr => (arr || []).map(item).filter(Boolean);

/* ---------- endpoints ---------- */
async function search(q, type, cont) {
  let res;
  if (cont) res = await takeCont(cont, 'search').getContinuation();
  else res = await (await client()).search(q, { type: ['video', 'channel', 'playlist'].includes(type) ? type : 'video' });
  return { items: items(res.results), next: saveCont(res, 'search') };
}
const POPULAR = ['music', 'gaming', 'news', 'sports', 'comedy', 'movie trailer', 'minecraft', 'highlights'];
async function popular() {
  const y = await client();
  const lists = await Promise.all(POPULAR.map(q => y.search(q, { upload_date: 'today', sort_by: 'view_count', type: 'video' }).then(r => items(r.results).slice(0, 8)).catch(() => [])));
  const seen = new Set(), out = [];
  for (const v of lists.flat().sort((a, b) => (b.views || 0) - (a.views || 0))) if (!seen.has(v.id) && v.views) { seen.add(v.id); out.push(v); }
  return { items: out.slice(0, 48), next: null };
}
async function video(id) {
  const i = await (await client()).getInfo(id);
  const p = i.primary_info || {}, s = i.secondary_info || {}, o = s.owner || {}, a = o.author || {};
  const vt = txt(p.view_count && (p.view_count.view_count || p.view_count.original_view_count || p.view_count)) || '';
  return {
    id, title: txt(p.title) || (i.basic_info && i.basic_info.title) || '',
    channelTitle: a.name || '', channelId: a.id || null, avatar: a.thumbnails && a.thumbnails[0] ? fixUrl(a.thumbnails[0].url) : null,
    subsText: txt(o.subscriber_count), viewsText: vt, views: num(vt), publishedText: txt(p.published), relativeDate: txt(p.relative_date),
    likes: i.basic_info && i.basic_info.like_count, desc: txt(s.description), commentsText: '',
    related: items(i.watch_next_feed).filter(x => x.kind === 'video').slice(0, 20)
  };
}
async function resolveChannel(idOrHandle) {
  if (/^UC[\w-]{22}$/.test(idOrHandle)) return idOrHandle;
  const r = await (await client()).resolveURL('https://www.youtube.com/' + (idOrHandle.startsWith('@') ? idOrHandle : '@' + idOrHandle));
  const id = r && r.payload && r.payload.browseId; if (!id) { const e = new Error('Channel not found'); e.status = 404; throw e; } return id;
}
async function channel(idOrHandle) {
  const id = await resolveChannel(idOrHandle);
  const ch = await (await client()).getChannel(id);
  const m = ch.metadata || {}, h = ch.header || {};
  const texts = []; walk(h, x => { if (x.type === 'ContentMetadataView') for (const r of x.metadata_rows || []) for (const p of r.metadata_parts || []) texts.push(txt(p.text)); });
  let banner = null; walk(h, x => { if (!banner && /^ImageBanner/.test(x.type || '')) banner = firstUrl(x); });
  let about = null; try { if (ch.has_about) about = await ch.getAbout(); } catch (e) {}
  const am = about && (about.metadata || about) || {};
  return {
    id, title: m.title || '', thumb: m.avatar && m.avatar[0] ? fixUrl(m.avatar[0].url) : null, banner: fixUrl(banner),
    handle: texts.find(t => t.startsWith('@')) || '', subsText: texts.find(t => /subscriber/i.test(t)) || '', videosText: texts.find(t => /\bvideos?\b/i.test(t)) || '',
    desc: m.description || txt(am.description), viewsText: txt(am.view_count), joined: txt(am.joined_date), country: txt(am.country),
    hasPlaylists: !!ch.has_playlists, hasVideos: !!ch.has_videos
  };
}
async function channelTab(idOrHandle, tab, cont) {
  if (cont) { const r = await takeCont(cont, 'tab').getContinuation(); return { items: items(r.videos && r.videos.length ? r.videos : (r.playlists && r.playlists.length ? r.playlists : r.contents && r.contents.contents || [])), next: saveCont(r, 'tab') }; }
  const id = await resolveChannel(idOrHandle);
  const ch = await (await client()).getChannel(id);
  if (tab === 'playlists' && !ch.has_playlists) return { items: [], next: null };
  const r = tab === 'playlists' ? await ch.getPlaylists() : await ch.getVideos();
  return { items: items(tab === 'playlists' ? r.playlists : r.videos), next: saveCont(r, 'tab') };
}
async function playlist(id, cont) {
  if (cont) { const r = await takeCont(cont, 'pl').getContinuation(); return { items: items(r.videos), next: saveCont(r, 'pl') }; }
  const p = await (await client()).getPlaylist(id);
  const inf = p.info || {};
  return { info: { id, title: inf.title || '', channelTitle: inf.author ? inf.author.name : '', channelId: inf.author ? inf.author.id : null, countText: txt(inf.total_items), desc: txt(inf.description) }, items: items(p.videos), next: saveCont(p, 'pl') };
}
async function comments(id, sort, cont) {
  const r = cont ? await takeCont(cont, 'cm').getContinuation() : await (await client()).getComments(id, sort === 'new' ? 'NEWEST_FIRST' : 'TOP_COMMENTS');
  const list = (r.contents || []).map(t => t.comment).filter(Boolean).map(c => ({ author: c.author ? c.author.name : '', authorChannel: c.author ? c.author.id : null, avatar: c.author && c.author.thumbnails && c.author.thumbnails[0] ? fixUrl(c.author.thumbnails[0].url) : null, text: txt(c.content), likesText: txt(c.like_count) || String(c.like_count || ''), publishedText: txt(c.published_time), replies: num(c.reply_count) || 0 }));
  return { items: list, next: saveCont(r, 'cm') };
}
async function suggest(q) { return (await (await client()).getSearchSuggestions(q)).slice(0, 8); }

/* ---------- HTTP ---------- */
const hits = new Map();
function limited(ip) { const now = Date.now(), w = hits.get(ip) || []; const r = w.filter(t => now - t < 60e3); r.push(now); hits.set(ip, r); if (hits.size > 5000) hits.clear(); return r.length > 150; }
function send(res, req, code, body, maxAge = 0) {
  const origin = req.headers.origin;
  const allow = ORIGINS.includes('*') ? '*' : (ORIGINS.includes(origin) ? origin : ORIGINS[0]);
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': allow, 'Vary': 'Origin', 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store' });
  res.end(JSON.stringify(body));
}
const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Allow-Headers': 'Range', 'Access-Control-Max-Age': '86400' }); return res.end(); }
  const u = new URL(req.url, 'http://x'); const p = u.pathname.split('/').filter(Boolean).map(decodeURIComponent); const q = k => u.searchParams.get(k) || '';
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (p[0] === 'health' || !p.length) return send(res, req, 200, { ok: true, name: 'videos-server' });
  // Playback proxy: /api/stream/<id> — fetch the real video bytes here and pipe them to the browser,
  // forwarding Range so the player can seek. This is what makes playback run through this server.
  if (p[0] === 'api' && p[1] === 'stream') {
    const origin = req.headers.origin;
    const allow = ORIGINS.includes('*') ? '*' : (ORIGINS.includes(origin) ? origin : ORIGINS[0]);
    try {
      const { url, mime } = await streamUrl(p[2]);
      const up = await fetch(url, {
        headers: {
          range: req.headers.range || 'bytes=0-',
          'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
        }
      });
      if (!up.ok && up.status !== 206) { ytpErrors++; return send(res, req, 502, { error: 'Upstream stream error ' + up.status }); }
      const h = {
        'Content-Type': up.headers.get('content-type') || mime,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': allow, 'Vary': 'Origin'
      };
      const len = up.headers.get('content-length'); if (len) h['Content-Length'] = len;
      const cr = up.headers.get('content-range'); if (cr) h['Content-Range'] = cr;
      res.writeHead(up.status, h);
      if (!up.body) return res.end();
      Readable.fromWeb(up.body).pipe(res).on('error', () => res.destroy());
    } catch (e) {
      ytpErrors++;
      console.error('stream', p[2], e && e.message);
      send(res, req, e.status || 502, { error: (e && e.message || 'Stream failed').slice(0, 200) });
    }
    return;
  }
  if (p[0] !== 'api') return send(res, req, 404, { error: 'Not found' });
  if (limited(ip)) return send(res, req, 429, { error: 'Too many requests, slow down a little.' });
  try {
    const cont = q('cont');
    let data, age = 300;
    switch (p[1]) {
      case 'suggest': data = await cached('sg:' + q('q'), 3600e3, () => suggest(q('q'))); age = 3600; break;
      case 'search': data = cont ? await search(null, null, cont) : await cached(`s:${q('type')}:${q('q')}`, 600e3, () => search(q('q'), q('type'))); break;
      case 'popular': data = await cached('pop', 1800e3, popular); age = 900; break;
      case 'video': data = await cached('v:' + p[2], 900e3, () => video(p[2])); break;
      case 'channel':
        if (p[3] === 'videos' || p[3] === 'playlists') data = cont ? await channelTab(null, p[3], cont) : await cached(`ct:${p[3]}:${p[2]}`, 600e3, () => channelTab(p[2], p[3]));
        else data = await cached('c:' + p[2], 1800e3, () => channel(p[2]));
        break;
      case 'playlist': data = cont ? await playlist(p[2], cont) : await cached('p:' + p[2], 900e3, () => playlist(p[2])); break;
      case 'comments': data = cont ? await comments(p[2], q('sort'), cont) : await cached(`cm:${q('sort')}:${p[2]}`, 600e3, () => comments(p[2], q('sort'))); break;
      default: return send(res, req, 404, { error: 'Unknown endpoint' });
    }
    send(res, req, 200, data, cont ? 0 : age);
  } catch (e) {
    ytErrors++;
    console.error(req.url, e && e.message);
    send(res, req, e.status || 502, { error: (e && e.message || 'YouTube request failed').slice(0, 200) });
  }
});
server.listen(PORT, () => console.log('videos-server listening on ' + PORT));
