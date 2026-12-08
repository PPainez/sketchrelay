// files.js — Standard MIDI File read/write and a tiny ZIP (store) writer.

const vlq = n => { const b = [n & 0x7f]; while ((n >>= 7)) b.unshift((n & 0x7f) | 0x80); return b; };
const str = s => [...s].map(c => c.charCodeAt(0) & 0x7f);
const u32 = n => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (id, bytes) => [...str(id), ...u32(bytes.length), ...bytes];

// tracks: [{ name, notes: [{t, d, k, v}] , drum?: bool }] in 96-PPQ ticks.
export function writeMidi(tracks, bpm, ppq = 96) {
  const us = Math.round(60000000 / bpm);
  const tempo = [0, 0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8, 0, 0xff, 0x2f, 0];
  const out = [...chunk('MThd', [0, 1, 0, tracks.length + 1, (ppq >> 8) & 255, ppq & 255]), ...chunk('MTrk', tempo)];
  let ch = 0;
  for (const tr of tracks) {
    const c = tr.drum ? 9 : (ch === 9 ? ++ch : ch) % 16; if (!tr.drum) ch = (ch + 1) % 16;
    const ev = [];
    for (const n of tr.notes) { const vel = Math.max(1, Math.min(127, Math.round(n.v * 127))); ev.push([n.t, 1, 0x90 | c, n.k, vel], [n.t + Math.max(1, n.d), 0, 0x80 | c, n.k, 0]); }
    ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const bytes = [0, 0xff, 0x03, ...vlq(str(tr.name).length), ...str(tr.name)]; let last = 0;
    for (const [t, , s, k, v] of ev) { bytes.push(...vlq(t - last), s, k & 127, v); last = t; }
    bytes.push(0, 0xff, 0x2f, 0);
    out.push(...chunk('MTrk', bytes));
  }
  return new Uint8Array(out);
}

// Returns { bpm, tracks: [{ name, channel, notes }] } with ticks scaled to 96 PPQ.
export function readMidi(ab) {
  const d = new DataView(ab); let p = 0;
  const id = () => String.fromCharCode(d.getUint8(p), d.getUint8(p + 1), d.getUint8(p + 2), d.getUint8(p + 3));
  if (id() !== 'MThd') throw new Error('Not a MIDI file');
  const hl = d.getUint32(p + 4); const ntr = d.getUint16(p + 10), div = d.getUint16(p + 12); p += 8 + hl;
  if (div & 0x8000) throw new Error('SMPTE-timed MIDI files are not supported');
  const sc = 96 / div; let bpm = null; const groups = new Map();
  for (let ti = 0; ti < ntr && p < d.byteLength; ti++) {
    while (p < d.byteLength && id() !== 'MTrk') { p += 8 + d.getUint32(p + 4); }
    if (p >= d.byteLength) break;
    const len = d.getUint32(p + 4); let q = p + 8; const end = q + len; p = end;
    let t = 0, run = 0, name = 'Track ' + (ti + 1); const open = new Map();
    const rd = () => { let v = 0, b; do { b = d.getUint8(q++); v = (v << 7) | (b & 0x7f); } while (b & 0x80); return v; };
    while (q < end) {
      t += rd(); let s = d.getUint8(q);
      if (s < 0x80) s = run; else { q++; if (s < 0xf0) run = s; }
      if (s === 0xff) { const ty = d.getUint8(q++), l = rd(); if (ty === 0x51 && bpm == null) bpm = 60000000 / ((d.getUint8(q) << 16) | (d.getUint8(q + 1) << 8) | d.getUint8(q + 2)); if (ty === 0x03 || ty === 0x04) { let n = ''; for (let i = 0; i < l; i++) n += String.fromCharCode(d.getUint8(q + i)); if (n.trim()) name = n.trim(); } q += l; continue; }
      if (s === 0xf0 || s === 0xf7) { q += rd(); continue; }
      const ty = s & 0xf0, c = s & 15, a = d.getUint8(q++), b = (ty === 0xc0 || ty === 0xd0) ? 0 : d.getUint8(q++);
      if (ty === 0x90 && b > 0) { const k = c * 128 + a; if (!open.has(k)) open.set(k, []); open.get(k).push({ t, v: b / 127 }); }
      else if (ty === 0x80 || (ty === 0x90 && b === 0)) {
        const k = c * 128 + a, st = open.get(k)?.shift(); if (!st) continue;
        const gk = ti + ':' + c; if (!groups.has(gk)) groups.set(gk, { name, channel: c, notes: [] });
        const g = groups.get(gk); g.name = name; g.notes.push({ t: Math.round(st.t * sc), d: Math.max(1, Math.round((t - st.t) * sc)), k: a, v: st.v });
      }
    }
  }
  return { bpm, tracks: [...groups.values()].filter(g => g.notes.length) };
}

/* ---------- ZIP (no compression) ---------- */
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = u => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) { // [{ name, data: Uint8Array }]
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const le = (n, b) => { const a = []; for (let i = 0; i < b; i++) a.push((n >>> (8 * i)) & 255); return a; };
  for (const f of files) {
    const nm = enc.encode(f.name), crc = crc32(f.data), sz = f.data.length;
    const head = new Uint8Array([0x50, 0x4b, 3, 4, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0, ...le(crc, 4), ...le(sz, 4), ...le(sz, 4), ...le(nm.length, 2), 0, 0, ...nm]);
    parts.push(head, f.data);
    central.push(new Uint8Array([0x50, 0x4b, 1, 2, 20, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0x21, 0, ...le(crc, 4), ...le(sz, 4), ...le(sz, 4), ...le(nm.length, 2), 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...le(off, 4), ...nm]));
    off += head.length + sz;
  }
  const cdLen = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array([0x50, 0x4b, 5, 6, 0, 0, 0, 0, ...le(files.length, 2), ...le(files.length, 2), ...le(cdLen, 4), ...le(off, 4), 0, 0]);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
