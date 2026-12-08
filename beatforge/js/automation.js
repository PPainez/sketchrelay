// automation.js — automation clips: targets, value curves, scheduling onto AudioParams.
// An automation { id, name, target, pts: [{ t (ticks from clip start), v (0..1) }] } is placed in the playlist
// as clips { kind: 'auto', ref: automationId }. Like FL, automation plays in Song mode.

export function autoTarget(p, t) {
  if (!t) return null;
  if (t.t === 'chan') {
    const ch = p.channels.find(c => c.id === t.id); if (!ch) return null;
    if (t.k === 'pan') return { name: ch.name + ' · pan', toV: n => n * 2 - 1, toN: v => (v + 1) / 2, cur: ch.pan, fmt: v => v.toFixed(2), node: g => g.chans.get(ch.id)?.pan.pan };
    return { name: ch.name + ' · volume', toV: n => n * 1.25, toN: v => v / 1.25, cur: ch.vol, fmt: v => Math.round(v * 100) + '%', node: g => ch.mute ? null : g.chans.get(ch.id)?.vol.gain };
  }
  if (t.t === 'mix') {
    const m = p.mixer[t.i]; if (!m) return null; const nm = (t.i === 0 ? 'Master' : 'Insert ' + t.i) + ' (' + m.name + ')';
    if (t.k === 'pan') return { name: nm + ' · pan', toV: n => n * 2 - 1, toN: v => (v + 1) / 2, cur: m.pan, fmt: v => v.toFixed(2), node: g => g.strips[t.i]?.pan.pan };
    if (t.k === 'sep') return null; // separation is a matrix of gains; not automatable yet
    return { name: nm + ' · volume', toV: n => 1.58 * n * n, toN: v => Math.sqrt(v / 1.58), cur: m.vol, fmt: v => (20 * Math.log10(v + 1e-6)).toFixed(1) + ' dB', node: g => g.strips[t.i]?.fader.gain };
  }
  if (t.t === 'master') return { name: 'Master volume', toV: n => n * 1.2, toN: v => v / 1.2, cur: p.master, fmt: v => Math.round(v * 100) + '%', node: g => g.masterOut.gain };
  return null;
}

export function autoValue(pts, t) {
  if (!pts.length) return 0.5;
  if (t <= pts[0].t) return pts[0].v;
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1]; if (t <= b.t) return b.t > a.t ? a.v + (b.v - a.v) * (t - a.t) / (b.t - a.t) : b.v; }
  return pts[pts.length - 1].v;
}
export const autoLen = a => Math.max(96, ...a.pts.map(p => p.t));

// Schedule automation for content ticks [a, b). timeOf maps a content tick to context time.
export function scheduleAuto(g, p, a, b, timeOf, first, used) {
  for (const c of p.playlist.clips) {
    if (c.kind !== 'auto' || p.playlist.tracks[c.track]?.mute) continue;
    const cs = c.start, ce = cs + c.len; if (ce <= a || cs >= b) continue;
    const au = p.autos?.find(x => x.id === c.ref), tg = au && autoTarget(p, au.target), prm = tg?.node(g); if (!prm) continue;
    used?.add(prm);
    const off = c.off || 0, val = t => tg.toV(autoValue(au.pts, t)), pts = au.pts, at = q => cs + q.t - off;
    // Each segment's ramp is queued as the segment begins, so Web Audio interpolates it smoothly.
    const rampFrom = t => { const nx = pts.find(q => at(q) > t + 1e-6); if (!nx) return; const tn = Math.min(at(nx), ce); prm.linearRampToValueAtTime(val(tn - cs + off), timeOf(tn)); };
    let entry = null;
    if (cs >= a && cs < b) entry = cs; else if (first && cs < a && ce > a) entry = a;
    if (entry != null) { prm.setValueAtTime(val(entry - cs + off), timeOf(entry)); rampFrom(entry); }
    for (const q of pts) { const t = at(q); if (t > cs && t < ce && t >= a && t < b && t !== entry) { prm.setValueAtTime(tg.toV(q.v), timeOf(t)); rampFrom(t); } }
  }
}

export const AUTO_SHAPES = {
  'Ramp up': L => [{ t: 0, v: 0 }, { t: L, v: 1 }],
  'Ramp down': L => [{ t: 0, v: 1 }, { t: L, v: 0 }],
  'Swell (up & down)': L => [{ t: 0, v: 0.1 }, { t: L / 2, v: 1 }, { t: L, v: 0.1 }],
  'Sidechain duck (per beat)': L => { const o = []; for (let t = 0; t < L; t += 96) o.push({ t, v: 0.05 }, { t: t + 60, v: 1 }); o.push({ t: L, v: 0.05 }); return o; },
  'Sine wobble (1/2 bar)': L => { const o = []; for (let t = 0; t <= L; t += 12) o.push({ t, v: 0.5 + 0.45 * Math.sin(2 * Math.PI * t / 192) }); return o; },
  'Chop (1/8)': L => { const o = []; for (let t = 0; t < L; t += 48) o.push({ t, v: 1 }, { t: t + 23, v: 1 }, { t: t + 24, v: 0 }, { t: t + 47, v: 0 }); return o; },
  'Pan sweep L→R': L => [{ t: 0, v: 0 }, { t: L, v: 1 }],
  'Flat': L => [{ t: 0, v: 0.5 }, { t: L, v: 0.5 }]
};
