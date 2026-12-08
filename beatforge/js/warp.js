// warp.js — Groove Warp preset banks. Envelopes are point lists [[x 0..1, y], ...] over `len` beats.
// Time y = beats behind "now" (0 normal, steps = repeats, slope 1 = freeze, 0.5 = half speed, 2 = reverse).
// Volume y = gain 0..1.

const r3 = v => Math.round(v * 10000) / 10000;
const norm = (pts, L) => pts.map(([b, y]) => [r3(Math.min(1, Math.max(0, b / L))), r3(y)]);

/* ---------- time builders (work in beats, converted to 0..1) ---------- */
// segs: [[startBeat, sourceBeat], ...] — from startBeat on, play from sourceBeat at normal speed.
function jumps(L, segs) {
  const pts = []; let prev = null;
  for (const [t, src] of segs) { const d = Math.max(0, t - src); if (prev != null && prev !== d) pts.push([t, prev]); pts.push([t, d]); prev = d; }
  pts.push([L, prev ?? 0]); return norm(pts, L);
}
// Repeat the slice [a, a+s) from beat a+s until `until` (default end).
function repeat(L, s, a = 0, until = L) {
  const segs = [[0, 0]]; if (a + s > 0) segs.push([a, a]);
  for (let t = a + s; t < until - 1e-9; t += s) segs.push([t, a]);
  if (until < L) segs.push([until, until]);
  return jumps(L, segs);
}
// Build from a speed curve: speed(u) for u in [0,1) of the region [a,b); before/after = normal.
function speed(L, fn, a = 0, b = L, steps = 48, after = 'reset') {
  const pts = [[0, 0]]; if (a > 0) pts.push([a, 0]);
  let d = 0; const du = (b - a) / steps;
  for (let k = 0; k < steps; k++) { const u = (k + 0.5) / steps; d += (1 - fn(u)) * du; d = Math.max(0, Math.min(8, d)); pts.push([a + (k + 1) * du, d]); }
  if (b < L) { if (after === 'hold') pts.push([L, d + (L - b) * 0]); else { pts.push([b, 0]); pts.push([L, 0]); } } else pts.push([L, d]);
  return norm(pts, L);
}
const flat = () => [[0, 0], [1, 0]];
const freeze = (L, a) => norm([[0, 0], [a, 0], [L, L - a]], L);
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
function chaos(L, seed, grid = 0.25, density = 0.5) {
  const R = rng(seed), segs = [[0, 0]];
  for (let t = grid; t < L - 1e-9; t += grid) {
    const x = R();
    if (x < density * 0.6) { const back = grid * (1 + Math.floor(R() * Math.min(8, t / grid))); segs.push([t, t - back]); }
    else if (x < density) segs.push([t, segs[segs.length - 1][1]]); // stutter previous
    else segs.push([t, t]);
  }
  return jumps(L, segs);
}
const speedUp = L => { // Spd Up Rpt: repeats get shorter and shorter
  const segs = [[0, 0]]; let t = L / 4, s = L / 4;
  while (t < L - 1e-6 && s > 1 / 64) { segs.push([t, 0]); t += s; s *= 0.72; }
  return jumps(L, segs);
};
const slowDown = L => { const segs = [[0, 0]]; let t = 1 / 8, s = 1 / 8; while (t < L - 1e-6) { segs.push([t, 0]); t += s; s = Math.min(L, s * 1.45); } return jumps(L, segs); };

/* ---------- volume builders ---------- */
// Step gate from a pattern string: x = open, - = held from previous, . = closed, ^ = accent swell
function gate(L, pat, fade = 0.06, depth = 1) {
  const n = pat.length, st = L / n, pts = []; const lo = 1 - depth;
  for (let i = 0; i < n; i++) {
    const c = pat[i], a = i * st, b = a + st;
    if (c === 'x' || c === '-') { pts.push([a, c === '-' ? 1 : lo], [a + Math.min(fade, st / 3), 1], [b - Math.min(fade, st / 3), 1], [b, (pat[i + 1] === '-') ? 1 : lo]); }
    else if (c === '^') pts.push([a, lo], [b - fade, 1], [b, lo]);
    else if (c === 'v') pts.push([a, lo], [a + fade, 1], [b, lo]);
    else pts.push([a, lo], [b, lo]);
  }
  return norm(dedupe(pts), L);
}
function dedupe(p) { const o = []; for (const q of p) { const l = o[o.length - 1]; if (l && Math.abs(l[0] - q[0]) < 1e-9 && Math.abs(l[1] - q[1]) < 1e-9) continue; o.push(q); } return o; }
function shape(L, fn, steps = 64) { const pts = []; for (let k = 0; k <= steps; k++) { const u = k / steps; pts.push([u * L, Math.max(0, Math.min(1, fn(u)))]); } return norm(pts, L); }
const sidechain = (L, every = 1, curve = 2, floor = 0) => shape(L, u => { const ph = (u * L / every) % 1; return floor + (1 - floor) * Math.pow(Math.min(1, ph * 1.6), 1 / curve); }, 96);
const trem = (L, cycles, depth = 0.8, sq = 0) => shape(L, u => { const s = 0.5 + 0.5 * Math.cos(u * cycles * Math.PI * 2); const v = sq ? (s > 0.5 ? 1 : 0) : s; return 1 - depth + depth * v; }, Math.max(64, cycles * 16));
const ON = () => [[0, 1], [1, 1]];

/* ---------- the four banks ---------- */
const T = (name, len, pts) => ({ name, len, pts });
export const WARP_BANKS = [
  {
    name: 'Classic',
    time: [
      T('Empty', 4, flat()), T('2 Beat Rpt', 4, repeat(4, 2)), T('1 Beat Rpt', 4, repeat(4, 1)), T('1/2 Repeat', 4, repeat(4, 0.5)),
      T('1/4 Repeat', 4, repeat(4, 0.25)), T('1/8 Repeat', 4, repeat(4, 0.125)), T('1/16 Repeat', 4, repeat(4, 1 / 16)), T('1/3 Repeat', 4, repeat(4, 1 / 3)),
      T('Last Beat Rpt', 4, repeat(4, 0.5, 2, 4)), T('Spd Up Rpt', 4, speedUp(4)), T('Slw Dn Rpt', 4, slowDown(4)), T('1/2 Speed', 4, speed(4, () => 0.5)),
      T('Half Last Bar', 4, speed(4, () => 0.5, 2, 4)), T('Tape Stop', 4, speed(4, u => Math.max(0, 1 - u * 1.15), 2, 4)), T('Tape Start', 4, speed(4, u => Math.min(1, u * 1.1), 0, 2)), T('Reverse 1/2', 4, speed(4, () => -1, 3, 4)),
      T('Reverse Beat', 4, speed(4, () => -1, 2, 3)), T('Freeze End', 4, freeze(4, 3)), T('Backspin', 4, speed(4, u => -2.5 * (1 - u), 3, 4)), T('Vinyl Off', 4, speed(4, u => Math.pow(1 - u, 1.6), 2, 4)),
      T('Bar Scratch', 4, speed(4, u => Math.sin(u * Math.PI * 4) * 1.6, 3, 4)), T('Juggle 1.5', 4, jumps(4, [[0, 0], [1.5, 0], [3, 1.5]])), T('Juggle 1', 4, jumps(4, [[0, 0], [1, 0], [2, 1], [3, 1]])), T('Stutter End', 4, repeat(4, 1 / 16, 3.5, 4))
    ],
    vol: [
      T('Empty', 4, ON()), T('2 Beat Gate', 4, gate(4, 'x.')), T('1 Beat Gate', 4, gate(4, 'x.x.x.x.')), T('1/2 Bt Gate', 4, gate(4, 'x.'.repeat(8))),
      T('1/4 Bt Gate', 4, gate(4, 'x.'.repeat(16), 0.02)), T('1/8 Bt Gate', 4, gate(4, 'x.'.repeat(32), 0.01)), T('1/3 Bt Gate', 4, gate(4, 'x.'.repeat(12), 0.02)), T('Trance Gt 1', 4, gate(4, 'x.xxx.x.x.xx.xx.', 0.015)),
      T('Trance Gt 2', 4, gate(4, 'xx.xx.x.xx.x.xx.', 0.015)), T('Trance Gt 3', 4, gate(4, 'x.x..x.x.xx.x..x', 0.015)), T('Saw Gate 1', 4, shape(4, u => 1 - ((u * 8) % 1))), T('Saw Gate 2', 4, shape(4, u => (u * 8) % 1)),
      T('1st Step', 4, gate(4, 'x...............')), T('Off Beat', 4, gate(4, '.x'.repeat(8), 0.02)), T('Sidechain', 4, sidechain(4, 1, 2)), T('Sidechain 1/2', 4, sidechain(4, 0.5, 2)),
      T('Tremolo Slw', 4, trem(4, 4)), T('Tremolo Fst', 4, trem(4, 16)), T('Fade In', 4, shape(4, u => u)), T('Fade Out', 4, shape(4, u => 1 - u)),
      T('Fade In Out', 4, shape(4, u => Math.sin(u * Math.PI))), T('End Gate', 4, gate(4, 'xxxxxxxxxxxx.x.x', 0.01)), T('Half Mute', 4, gate(4, 'x.', 0.01)), T('Mute', 4, [[0, 0], [1, 0]])
    ]
  },
  {
    name: 'Trap',
    time: [
      T('Empty', 4, flat()), T('Hat Roll 1/16', 4, repeat(4, 1 / 16, 3, 4)), T('Hat Roll 1/32', 4, repeat(4, 1 / 32, 3.5, 4)), T('Triplet Roll', 4, repeat(4, 1 / 6, 2, 4)),
      T('808 Half Time', 4, speed(4, () => 0.5)), T('Half Time 2', 8, speed(8, () => 0.5)), T('Slowmo Drop', 8, speed(8, u => 1 - 0.5 * u, 0, 8)), T('Tape Stop 1/2', 4, speed(4, u => Math.max(0, 1 - u * 1.2), 3, 4)),
      T('Bounce 3-3-2', 4, jumps(4, [[0, 0], [0.75, 0], [1.5, 0], [2, 2], [2.75, 2], [3.5, 2]])), T('Double Up', 4, repeat(4, 2, 0, 4)), T('Echo Last 1/4', 4, repeat(4, 0.25, 3, 4)), T('Stop & Go', 4, freeze(4, 3.5)),
      T('Reverse Hat', 4, speed(4, () => -1, 3.5, 4)), T('Rewind', 4, speed(4, u => -3 * Math.sin(u * Math.PI), 3, 4)), T('Swing Skip', 4, jumps(4, [[0, 0], [1.5, 1], [2, 2], [3.5, 3]])), T('Triplet Feel', 4, jumps(4, [[0, 0], [1 / 3, 0], [2 / 3, 1 / 3], [1, 1], [4 / 3, 1], [5 / 3, 4 / 3], [2, 2]])),
      T('Lag 1/8', 4, jumps(4, [[0, 0], [0.5, 0]])), T('Drunk', 4, chaos(4, 42, 0.25, 0.35)), T('Pitch Dive', 4, speed(4, u => 1 - 0.7 * u, 2, 4)), T('Pitch Rise', 4, speed(4, u => 0.6 + 0.4 * u, 0, 4)),
      T('Repeat 2nd Beat', 4, jumps(4, [[0, 0], [2, 1], [3, 1]])), T('Stutter Drop', 4, repeat(4, 1 / 8, 0, 1)), T('Roll Build', 4, speedUp(4)), T('Freeze 1/4', 4, norm([[0, 0], [1, 0], [1.25, 0.25], [1.25, 0], [3, 0], [3.25, 0.25], [3.25, 0], [4, 0]], 4))
    ],
    vol: [
      T('Empty', 4, ON()), T('Pump 1/4', 4, sidechain(4, 1, 2.5)), T('Pump Hard', 4, sidechain(4, 1, 4, 0)), T('Pump 1/8', 4, sidechain(4, 0.5, 2)),
      T('Duck Light', 4, sidechain(4, 1, 1.5, 0.45)), T('808 Chop', 4, gate(4, 'x.x.xx.xx.x.xx.x', 0.008)), T('Hat Gate 1/16', 4, gate(4, 'x.'.repeat(16), 0.004)), T('Triplet Gate', 4, gate(4, 'x..'.repeat(8), 0.01)),
      T('Bounce', 4, gate(4, 'x..x..x.', 0.01)), T('Dotted', 4, gate(4, 'xx.xx.xx.xx.xx.x', 0.01)), T('Skip Beat 2', 4, gate(4, 'x...........xxxx'.replace(/^(.{4})..../, '$1....'), 0.01)), T('Drop Out', 4, gate(4, 'xxxxxxxxxxxx....', 0.01)),
      T('Stab', 4, gate(4, 'v...v...v...v...', 0.15)), T('Swell', 4, gate(4, '^^^^', 0.05)), T('Off 1/8', 4, gate(4, '.x'.repeat(8), 0.01)), T('Choppy', 4, gate(4, 'x.x..x.x..x.x.xx', 0.005)),
      T('Wobble 1/8', 4, trem(4, 8, 0.9)), T('Wobble 1/6', 4, trem(4, 12, 0.9)), T('Square 1/16', 4, trem(4, 16, 1, 1)), T('Last Beat Mute', 4, gate(4, 'xxx.', 0.01)),
      T('Fade In 2 Bar', 8, shape(8, u => u * u)), T('Fade Out 2 Bar', 8, shape(8, u => 1 - u)), T('Breath', 4, shape(4, u => 0.3 + 0.7 * Math.abs(Math.sin(u * Math.PI * 2)))), T('Mute', 4, [[0, 0], [1, 0]])
    ]
  },
  {
    name: 'Glitch',
    time: [
      T('Empty', 4, flat()), T('Glitch 1', 4, chaos(4, 7, 0.25, 0.55)), T('Glitch 2', 4, chaos(4, 99, 0.125, 0.5)), T('Glitch 3', 4, chaos(4, 314, 0.25, 0.7)),
      T('Glitch 4', 4, chaos(4, 2718, 0.125, 0.65)), T('Micro Stutter', 4, repeat(4, 1 / 32, 1, 1.25)), T('Buffer 1/16', 4, jumps(4, [[0, 0], [1, 0.75], [1.5, 1], [3, 2.75], [3.5, 3]])), T('Skip Back', 4, jumps(4, [[0, 0], [1, 0], [2, 1], [3, 0]])),
      T('Ping Pong', 4, speed(4, u => (Math.floor(u * 8) % 2 ? -1 : 1), 2, 4)), T('Scratch 1', 4, speed(4, u => Math.sin(u * Math.PI * 6) * 2, 2, 4)), T('Scratch 2', 4, speed(4, u => Math.sign(Math.sin(u * Math.PI * 8)) * 1.5, 3, 4)), T('Baby Scratch', 4, speed(4, u => Math.sin(u * Math.PI * 4) * 1.2, 0, 4)),
      T('Wow', 4, speed(4, u => 1 + 0.25 * Math.sin(u * Math.PI * 4), 0, 4)), T('Flutter', 4, speed(4, u => 1 + 0.08 * Math.sin(u * Math.PI * 32), 0, 4, 128)), T('Warp Dive', 4, speed(4, u => 1 - u, 0, 4)), T('Underwater', 4, speed(4, u => 0.75 + 0.2 * Math.sin(u * Math.PI * 8), 0, 4, 96)),
      T('Reverse 1/8s', 4, (() => { const p = [[0, 0]]; for (let k = 0; k < 8; k++) { const a = k * 0.5; p.push([a, 0], [a + 0.25, 0], [a + 0.5, 0.5], [a + 0.5, 0]); } p.push([4, 0]); return norm(p, 4); })()), T('Stretch', 4, speed(4, () => 0.25, 3, 4)), T('Freeze Grains', 4, norm([[0, 0], [0.5, 0], [1, 0.5], [1, 0], [2, 0], [2.5, 0.5], [2.5, 0], [3.5, 0], [4, 0.5]], 4)), T('Digital', 4, repeat(4, 1 / 64, 2, 2.5)),
      T('Stairs', 4, jumps(4, [[0, 0], [0.5, 0], [1, 0.25], [1.5, 0.5], [2, 0.75], [2.5, 1], [3, 1.25], [3.5, 1.5]])), T('Lo-Fi Lag', 4, speed(4, u => 0.97, 0, 4)), T('Bounce Back', 4, speed(4, u => u < 0.5 ? -1 : 1, 1, 3)), T('Shuffle', 4, jumps(4, [[0, 0], [0.5, 0], [1, 0.5], [1.5, 1], [2, 2], [2.5, 2], [3, 2.5], [3.5, 3]]))
    ],
    vol: [
      T('Empty', 4, ON()), T('Bit Gate', 4, gate(4, 'x.x.xx..x...xx.x', 0.003)), T('Morse', 4, gate(4, 'x.xxx.x...xxx.x.x.', 0.003)), T('Random 1', 4, (() => { const R = rng(11); return gate(4, Array.from({ length: 32 }, () => R() > 0.4 ? 'x' : '.').join(''), 0.004); })()),
      T('Random 2', 4, (() => { const R = rng(23); return gate(4, Array.from({ length: 16 }, () => R() > 0.5 ? 'x' : '.').join(''), 0.006); })()), T('Random 3', 4, (() => { const R = rng(57); return gate(4, Array.from({ length: 24 }, () => R() > 0.35 ? 'x' : '.').join(''), 0.004); })()), T('Stutter 1/32', 4, gate(4, 'x.'.repeat(64), 0.002)), T('Ramp Gate', 4, shape(4, u => ((u * 16) % 1) < u ? 1 : 0, 256)),
      T('Tremolo Up', 4, shape(4, u => 0.5 + 0.5 * Math.cos(u * u * 60), 256)), T('Tremolo Dn', 4, shape(4, u => 0.5 + 0.5 * Math.cos((1 - u) * (1 - u) * 60), 256)), T('Copter', 4, trem(4, 32, 1)), T('AM', 4, trem(4, 64, 0.7)),
      T('Square 1/8', 4, trem(4, 8, 1, 1)), T('Duty 25%', 4, gate(4, 'x...'.repeat(8), 0.003)), T('Duty 75%', 4, gate(4, 'xxx.'.repeat(8), 0.003)), T('Reverse Swell', 4, gate(4, '^^^^^^^^', 0.01)),
      T('Pluck', 4, gate(4, 'v'.repeat(16), 0.01)), T('Half Bar Cut', 4, gate(4, 'xxxxxxxx........', 0.005)), T('Glitch Out', 4, gate(4, 'xxxxxxxxxxx.x.x.x..x...x', 0.003)), T('Tape Fade', 4, shape(4, u => Math.max(0, 1 - Math.pow(u, 4)))),
      T('Pulse 1/6', 4, gate(4, 'x..'.repeat(16), 0.003)), T('Dropouts', 4, gate(4, 'xxx.xxxxx.xx.xxx', 0.003)), T('Static', 4, shape(4, u => { const R = rng(Math.floor(u * 200) + 1); return R() > 0.25 ? 1 : 0.1; }, 200)), T('Mute', 4, [[0, 0], [1, 0]])
    ]
  },
  {
    name: 'Chaos',
    time: [
      T('Empty', 4, flat()), ...Array.from({ length: 11 }, (_, i) => T('Chaos ' + (i + 1), 4, chaos(4, 1000 + i * 37, i % 2 ? 0.125 : 0.25, 0.45 + (i % 4) * 0.1))),
      ...Array.from({ length: 6 }, (_, i) => T('Complex ' + (i + 1), 4, jumps(4, (() => { const R = rng(500 + i * 13), s = [[0, 0]]; for (let t = 0.5; t < 4; t += 0.5) s.push([t, R() > 0.5 ? t : Math.floor(R() * t * 4) / 4]); return s; })()))),
      ...Array.from({ length: 6 }, (_, i) => T('Mangle ' + (i + 1), 4, speed(4, u => { const R = rng(900 + i * 7 + Math.floor(u * 8)); return [1, 0.5, -1, 2, 0, 1][Math.floor(R() * 6)]; }, 0, 4, 64)))
    ],
    vol: [
      T('Empty', 4, ON()), ...Array.from({ length: 11 }, (_, i) => T('Chop ' + (i + 1), 4, (() => { const R = rng(70 + i * 19); return gate(4, Array.from({ length: [16, 32, 24][i % 3] }, () => R() > 0.4 ? 'x' : '.').join(''), 0.004); })())),
      ...Array.from({ length: 6 }, (_, i) => T('Pump Rnd ' + (i + 1), 4, (() => { const R = rng(300 + i); return shape(4, u => { const st = Math.floor(u * 8); const r = rng(300 + i * 31 + st)(); return r > 0.5 ? Math.min(1, ((u * 8) % 1) * 2) : 1; }, 128); })())),
      ...Array.from({ length: 6 }, (_, i) => T('Swell Rnd ' + (i + 1), 4, shape(4, u => 0.5 + 0.5 * Math.sin(u * Math.PI * (2 + i * 3) + i), 128)))
    ]
  }
];

export const WARP_DEFAULT = { bank: 0, ts: 0, vs: 0, tlen: 4, vlen: 4, tpts: flat(), vpts: ON() };
