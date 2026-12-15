'use strict';
/* Control - interactive UI mockup. Reads a real controller through the browser's
   Gamepad API, runs it through the settings, and shows the result on screen. */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clamp = (n, a, b) => Math.min(b, Math.max(a, Math.round(+n) || 0));

/* ---------- data ---------- */
const LAYOUTS = [
  { name: 'Xbox', face: 'ABXY', b: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS'] },
  { name: 'PlayStation', face: '✕○□△', b: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3'] },
  { name: 'Switch', face: 'BAYX', b: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS'] }
];
const DPAD = ['D-pad up', 'D-pad down', 'D-pad left', 'D-pad right'];
const label = (i, l = 0) => i < 12 ? LAYOUTS[l].b[i] : DPAD[i - 12];
const MODS = [
  ['swap-sticks', 'Swap sticks', 'Left stick acts as right, and right as left.'],
  ['invert-look', 'Inverted look', 'Flips up and down on the right stick.'],
  ['dpad-stick', 'D-pad movement', 'D-pad moves the left stick, for games without D-pad support.'],
  ['hair-trigger', 'Hair triggers', 'Any trigger pull counts as a full press.'],
  ['swap-face', 'Swapped face buttons', 'Trades A with B, and X with Y.'],
  ['turbo', 'Turbo face buttons', 'Holding a face button presses it ten times a second.']
];
const ACCENTS = [['Blue', '#1e90ff', '#1746ff'], ['Purple', '#8b6cff', '#5a2cff'], ['Green', '#22b07f', '#067a5c'], ['Orange', '#f0761c', '#b8440a']];
const TICK = 25;
const fresh = () => ({
  layout: 1, emu: 1, dzL: 8, dzR: 8, vib: 7, pow: 1, idle: 10, mods: 0, accent: 0, custom: [],
  bind: [...Array(16).keys()],
  macros: [{ name: 'Quick combo', trig: 5, mode: 0, on: 1, steps: [[2, 0, 4], [2, 8, 4], [3, 8, 6], [1, 12, 10]] }]
});
let S = fresh();
try { const v = JSON.parse(localStorage.getItem('control-config')); if (v && v.bind && v.macros) S = Object.assign(S, v); } catch (e) {}
const save = () => { try { localStorage.setItem('control-config', JSON.stringify(S)); } catch (e) {} };
const modMask = () => S.custom.reduce((m, c) => c.on ? m | c.mask : m, S.mods);

/* ---------- share code: every character is one setting ---------- */
const C64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
const nameOK = s => s.replace(/[^A-Za-z0-9 -]/g, '').slice(0, 20);
function encode() {
  const out = []; // [char, meaning, group]
  const put = (n, m, g) => out.push([C64[n], m, g]);
  const onoff = v => v ? 'on' : 'off';
  put(S.layout, `Emulated controller: ${LAYOUTS[S.layout].name}`, 0);
  put(S.emu, `Emulation: ${onoff(S.emu)}`, 0);
  put(S.dzL, `Left stick deadzone: ${S.dzL}%`, 0);
  put(S.dzR, `Right stick deadzone: ${S.dzR}%`, 0);
  put(S.vib, `Vibration strength: ${S.vib * 10}%`, 0);
  put(S.pow, `Auto turn-off: ${onoff(S.pow)}`, 0);
  put(S.idle, `Turn off after: ${S.idle} min`, 0);
  const m = modMask();
  put(m, `Mods: ${MODS.filter((_, i) => m >> i & 1).map(x => x[1]).join(', ') || 'none'}`, 0);
  put(S.accent, `App color: ${ACCENTS[S.accent][0]}`, 0);
  S.bind.forEach((t, i) => put(t, `${label(i)} button sends ${label(t)}`, 1));
  put(S.macros.length, `Number of macros: ${S.macros.length}`, 2);
  S.macros.forEach(k => {
    put(k.name.length, `Macro name length: ${k.name.length}`, 2);
    [...k.name].forEach(c => out.push([c === ' ' ? '_' : c, `Macro name: “${k.name}”`, 2]));
    put(k.trig, `${k.name}: starts with ${label(k.trig)}`, 2);
    put(k.mode, `${k.name}: ${k.mode ? 'repeats while held' : 'plays once'}`, 2);
    put(k.on, `${k.name}: ${onoff(k.on)}`, 2);
    put(k.steps.length, `${k.name}: ${k.steps.length} steps`, 2);
    k.steps.forEach((s, i) => {
      put(s[0], `${k.name}, step ${i + 1}: press ${label(s[0])}`, 2);
      put(s[1], `${k.name}, step ${i + 1}: starts ${s[1] * TICK} ms after the step before`, 2);
      put(s[2], `${k.name}, step ${i + 1}: held for ${s[2] * TICK} ms`, 2);
    });
  });
  put(sum(out.map(o => o[0]).join('')), 'Check character: catches typos', 3);
  return out;
}
const sum = s => [...s].reduce((a, c) => (a * 31 + C64.indexOf(c) + 1) % 64, 7);
function decode(text) {
  const t = text.replace(/\s/g, '');
  if (!t) throw 'Paste a code first.';
  if (!t.startsWith('CTL1.')) throw 'That isn’t a Control code. Codes start with CTL1.';
  const s = t.slice(5);
  if ([...s].some(c => !C64.includes(c)) || sum(s.slice(0, -1)) !== C64.indexOf(s.slice(-1)))
    throw 'A character is missing or mistyped. Copy the whole code and paste it again.';
  let p = 0; const bad = 'This code has a setting this version doesn’t know.';
  const get = max => { const n = C64.indexOf(s[p++] || '!'); if (n < 0 || n > max) throw bad; return n; };
  const r = { layout: get(2), emu: get(1), dzL: get(40), dzR: get(40), vib: get(10), pow: get(1), idle: Math.max(1, get(60)), mods: get(63), accent: get(3), custom: [] };
  r.bind = Array.from({ length: 16 }, () => get(15));
  r.macros = Array.from({ length: get(12) }, () => {
    const n = get(20), name = s.substr(p, n).replace(/_/g, ' '); p += n;
    const k = { name, trig: get(15), mode: get(1), on: get(1) };
    k.steps = Array.from({ length: get(40) }, () => [get(15), get(63), get(63)]);
    return k;
  });
  if (p !== s.length - 1) throw bad;
  return r;
}
const codeText = () => 'CTL1.' + encode().map(o => o[0]).join('');

/* ---------- icons and controller drawing ---------- */
const P = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  pad: 'M7 6h10c3 0 4 2 4.500 5l.8 5c.4 3-2.300 3.500-4 1.500L16 15H8l-2.300 2.500c-1.700 2-4.400 1.500-4-1.500l.8-5C3 8 4 6 7 6zM8 9v3M6.500 10.500h3M16 10.500h.01',
  bind: 'M4 7h11M12 4l3 3-3 3M20 17H9M12 14l-3 3 3 3',
  macro: 'M13 2L5 13h6l-1 9 8-12h-6z',
  power: 'M3 8h14a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM21.500 11v2M5.500 11v2M9 11v2',
  mod: 'M10 4a2 2 0 1 1 4 0v2h4v4h2a2 2 0 1 1 0 4h-2v6H6v-5H5a2 2 0 1 1 0-4h1V6h4z',
  share: 'M18 8a3 3 0 1 0-3-3M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.600 10.500l6.500-4M8.600 13.500l6.800 4M15 5a3 3 0 0 0 3 3',
  set: 'M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4',
  go: 'M9 5l7 7-7 7', doc: 'M6 2h8l5 5v15H6zM14 2v5h5M9 13h7M9 17h5', down: 'M12 3v12M7 11l5 5 5-5M4 21h16'
};
const ic = (n, c = 'i') => `<svg class="i ${c === 'i' ? '' : c}" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
function pad(src, l = 0) {
  const k = (i, shape, x, y) => `<g data-b="${i}">${shape}${x ? `<text class="t" x="${x}" y="${y}">${LAYOUTS[l].b[i]}</text>` : ''}</g>`;
  const f = (i, x, y) => k(i, `<circle class="k" cx="${x}" cy="${y}" r="14"/>`, x, y + 5);
  const st = (n, x, y) => `<g data-s="${n}"><circle class="well" cx="${x}" cy="${y}" r="27"/><g class="cap"><circle cx="${x}" cy="${y}" r="20" class="k" style="fill:url(#gStick)"/><circle cx="${x}" cy="${y}" r="13" fill="none" stroke="#46536f"/></g></g>`;
  return `<svg class="pad" data-src="${src}" viewBox="0 0 400 275" role="img" aria-label="Controller, ${src === 'raw' ? 'your input' : 'output'}">
  ${k(6, '<path class="k" d="M84 30c2-18 14-28 30-28s24 8 25 26z"/>', 112, 21)}${k(7, '<path class="k" d="M316 30c-2-18-14-28-30-28s-24 8-25 26z"/>', 288, 21)}
  ${k(4, '<path class="k" d="M68 54c4-18 20-26 48-26h40l6 22z"/>', 116, 42)}${k(5, '<path class="k" d="M332 54c-4-18-20-26-48-26h-40l-6 22z"/>', 284, 42)}
  <path d="M112 46c22-5 154-5 176 0 34 4 50 22 58 52 12 42 26 90 27 124 1 36-28 48-50 24-18-20-32-46-56-52-30-5-104-5-134 0-24 6-38 32-56 52-22 24-51 12-50-24 1-34 15-82 27-124 8-30 24-48 58-52z" fill="url(#gBody)" stroke="url(#gRim)" stroke-width="2.500"/>
  <circle class="ring" cx="200" cy="72" r="10"/>
  ${k(8, '<rect class="k" x="160" y="97" width="22" height="12" rx="6"/>')}${k(9, '<rect class="k" x="218" y="97" width="22" height="12" rx="6"/>')}
  ${f(3, 290, 76)}${f(2, 261, 104)}${f(1, 319, 104)}${f(0, 290, 132)}
  ${k(12, '<path class="k" d="M141 135h18v20l-9 9-9-9z"/>')}${k(13, '<path class="k" d="M141 193h18v-20l-9-9-9 9z"/>')}${k(14, '<path class="k" d="M121 155h20l9 9-9 9h-20z"/>')}${k(15, '<path class="k" d="M179 155h-20l-9 9 9 9h20z"/>')}
  ${st(0, 108, 104)}${st(1, 246, 164)}</svg>`;
}

/* ---------- pages ---------- */
const NAV = [['home', 'Home', 'home'], ['emulation', 'Emulation', 'pad'], ['bindings', 'Bindings', 'bind'], ['macros', 'Macros', 'macro'], ['power', 'Power saving', 'power'], ['mods', 'Mods', 'mod'], ['share', 'Share', 'share'], ['settings', 'Settings', 'set']];
const sw = (act, on, name, arg = '') => `<button class="sw" role="switch" aria-checked="${!!on}" aria-label="${esc(name)}" data-act="${act}" data-arg="${arg}"></button>`;
const opts = (n, sel, l = 0) => Array.from({ length: n }, (_, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${label(i, l)}</option>`).join('');
const head = (t, p) => `<header><h1>${t}</h1><p>${p}</p></header>`;
const outL = () => S.emu ? S.layout : 0;
const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
let openMac = 0, codePick = null;

const PAGES = {
  home() {
    const card = (p, c, i, t, d, pill) => `<button class="card" style="--c:var(--${c})" data-go="${p}"><span class="ic">${ic(i)}</span><h3>${t}</h3><p>${d}</p><span class="pill">${pill}</span></button>`;
    const row = (p, c, i, t) => `<button class="row" style="--c:var(--${c})" data-go="${p}"><span class="sq">${ic(i)}</span>${t}${ic('go', 'go')}</button>`;
    const nM = S.macros.filter(m => m.on).length, nB = S.bind.filter((b, i) => b !== i).length;
    return `<section class="hero"><div class="id"><svg viewBox="0 0 48 40" aria-hidden="true"><use href="#logo"/></svg><div><h1>Control</h1><p>Customize your controller your way, for any game you play.</p></div></div><div class="art">${pad('raw')}</div></section>
    <div style="max-width:1120px;margin:auto">
    <div class="sec"><h2>Main features</h2><span>Everything you need to customize your controller</span></div>
    <div class="cards">
    ${card('power', 'green', 'power', 'Power saving', 'Turns your controller off when you stop playing, so the battery lasts.', S.pow ? `${S.idle} min` : 'Off')}
    ${card('emulation', 'purple', 'pad', 'Controller emulation', 'Make games see a different controller, with every button still working.', S.emu ? LAYOUTS[S.layout].name : 'Off')}
    ${card('bindings', 'sky', 'bind', 'Button bindings', 'Change what any button does. Move things to where your thumbs want them.', nB ? `${nB} changed` : 'Default')}
    ${card('macros', 'orange', 'macro', 'Macros', 'Record timed or repeating inputs and play them with a single button.', `${nM} active`)}
    </div>
    <div class="low">
    <section><h2>Quick actions</h2><div class="rows">${row('bindings', 'accent', 'bind', 'Edit bindings')}${row('macros', 'purple', 'macro', 'Edit macros')}${row('power', 'green', 'power', 'Set power saving')}${row('share', 'orange', 'share', 'Share config')}</div></section>
    <section class="mine"><h2>Your controller</h2>${pad('raw')}<h3 id="cname"></h3><div id="cstat"></div><dl><div><dt>Battery</dt><dd id="cbat"></dd></div><div><dt>Seen as</dt><dd>${LAYOUTS[outL()].name}</dd></div></dl><button class="btn" data-act="vib">Test vibration</button></section>
    <section><h2>Community and mods</h2><p class="dim mb">Add features other players made, or load their full setup from a code.</p><div class="rows plain">${row('mods', 'accent', 'mod', 'Browse mods')}${row('mods:docs', 'accent', 'doc', 'Modding docs')}${row('share:load', 'accent', 'down', 'Load a code')}</div></section>
    </div></div>`;
  },
  emulation() {
    return head('Emulation', 'Pick the controller you want games to see. Every button carries over.') +
    `<div class="box"><div class="line"><h2>Emulate another controller</h2>${sw('tog', S.emu, 'Emulation', 'emu')}</div>
    <div class="seg">${LAYOUTS.map((l, i) => `<button data-act="layout" data-arg="${i}" aria-pressed="${S.layout === i}"><b>${l.name}</b><small>${l.face}</small></button>`).join('')}</div></div>
    <div class="two mt"><div class="box"><h2>Your input</h2><p class="dim">Press a button here or on your controller.</p>${pad('raw')}</div>
    <div class="box"><h2>What the game sees</h2><p class="dim" id="outtxt">Nothing pressed</p>${pad('out', outL())}</div></div>
    <p class="dim mt">No controller? Use WASD and the arrow keys, J K U I for face buttons, Q and E for bumpers, 1 and 3 for triggers.</p>`;
  },
  bindings() {
    return head('Bindings', 'Choose what each button sends. Press a button to find it in the list.') +
    `<div class="box"><div class="binds">${S.bind.map((t, i) => `<label class="bind${t !== i ? ' chg' : ''}" data-bi="${i}"><span>${label(i)}</span><select data-in="bind" data-arg="${i}">${opts(16, t)}</select></label>`).join('')}</div>
    <div class="btns mt"><button class="btn" data-act="resetbind">Reset bindings</button></div></div>
    <div class="two mt"><div class="box"><h2>Your input</h2>${pad('raw')}</div><div class="box"><h2>Result</h2>${pad('out', outL())}</div></div>`;
  },
  macros() {
    return head('Macros', 'Record a set of inputs with their timing, then play it with one button.') +
    `<div class="btns mb"><button class="btn pri" data-act="addmac" ${S.macros.length >= 12 ? 'disabled' : ''}>New macro</button></div>` +
    (S.macros.length ? S.macros.map(macHTML).join('') : '<div class="box"><h2>No macros yet</h2><p class="dim">Make one, press Record, then press the buttons you want.</p></div>') +
    `<div class="two mt"><div class="box"><h2>Your input</h2><p class="dim">Click or use your controller while recording.</p>${pad('raw')}</div><div class="box"><h2>Result</h2><p class="dim">Macros play here.</p>${pad('out', outL())}</div></div>`;
  },
  power() {
    return head('Power saving', 'Turns a wireless controller off after you leave it alone for a while.') +
    `<div class="two"><div class="box"><div class="line"><h2>Turn off when inactive</h2>${sw('tog', S.pow, 'Turn off when inactive', 'pow')}</div>
    <label class="f mt"><span>Wait time <b id="v-idle">${S.idle} min</b></span><input type="range" min="1" max="60" value="${S.idle}" data-in="idle"></label></div>
    <div class="box"><h2 id="pw-t"></h2><div class="count" id="pw-c"></div><div class="bar"><b id="pw-b"></b></div>
    <p class="dim mb">Any button resets the timer or wakes the controller.</p>
    <div class="btns"><button class="btn" data-act="fast" id="pw-f">Preview at 60× speed</button><button class="btn" data-act="sleep" id="pw-s"></button></div></div></div>
    <div class="box mt"><h2>Your controller</h2>${pad('raw').replace('class="pad"', 'class="pad" style="width:100%;max-width:340px;margin:8px auto 0"')}</div>`;
  },
  mods() {
    return head('Mods', 'Switch on extra features, or add your own without building a whole app.') +
    `<div class="box"><h2>Included mods</h2>${MODS.map((m, i) => `<div class="mod"><div><h3>${m[1]}</h3><p>${m[2]}</p></div>${sw('mod', S.mods >> i & 1, m[1], i)}</div>`).join('')}</div>
    ${S.custom.length ? `<div class="box"><h2>Added by you</h2>${S.custom.map((m, i) => `<div class="mod"><div><h3>${esc(m.name)}</h3><p>${esc(m.description || 'No description')}${m.author ? ` By ${esc(m.author)}.` : ''}</p></div><button class="x" data-act="delcustom" data-arg="${i}" aria-label="Remove ${esc(m.name)}">✕</button>${sw('custom', m.on, m.name, i)}</div>`).join('')}</div>` : ''}
    <div class="box" id="docs"><h2>Modding docs</h2><p class="dim mt">A mod is a small JSON file. Give it a name and list the effects it turns on. Edit this example and add it.</p>
    <textarea id="manifest" rows="7" spellcheck="false" aria-label="Mod file" class="mt">{
  "name": "Southpaw shooter",
  "author": "you",
  "description": "Left-handed aim with instant triggers.",
  "effects": ["swap-sticks", "hair-trigger"]
}</textarea><p class="err" id="moderr" role="alert"></p><button class="btn pri" data-act="addmod">Add mod</button>
    <h3 class="mt">Effects you can use</h3><p class="dim">${MODS.map(m => `<code>${m[0]}</code>`).join(', ')}</p>
    <h3 class="mt">Sharing a mod</h3><p class="dim">Send someone the JSON file, or send your share code. The code carries every effect you have switched on.</p></div>`;
  },
  share() {
    const c = encode(), col = ['#7cc4ff', '#b9a6ff', '#ffb27d', '#7fe0bf'];
    return head('Share', 'Your whole setup fits in one code. Send it to a friend and they get the same config.') +
    `<div class="box"><h2>Your code</h2><div class="code">CTL1.${c.map((o, i) => `<button data-act="pick" data-arg="${i}" style="--c:${col[o[2]]}" class="${codePick === i ? 'sel' : ''}" aria-label="${esc(o[0] + ', ' + o[1])}">${o[0]}</button>`).join('')}</div>
    <p id="mean" class="mb">${codePick !== null && c[codePick] ? esc(c[codePick][1]) : '<span class="dim">Tap any character to see what it controls.</span>'}</p>
    <div class="btns"><button class="btn pri" data-act="copy">Copy code</button></div></div>
    <div class="box" id="load"><h2>Load a code</h2><p class="dim mt mb">This replaces your current settings, bindings and macros.</p>
    <textarea id="codein" rows="3" spellcheck="false" aria-label="Code to load" placeholder="CTL1."></textarea><p class="err" id="codeerr" role="alert"></p><button class="btn pri" data-act="load">Load code</button></div>`;
  },
  settings() {
    const rg = (k, t, max, v) => `<label class="f"><span>${t} <b id="v-${k}">${v}</b></span><input type="range" min="0" max="${max}" value="${S[k]}" data-in="${k}"></label>`;
    return head('Settings', 'Fine-tune the sticks and vibration, and change how Control looks.') +
    `<div class="two"><div class="box"><h2 class="mb">Stick deadzones</h2>${rg('dzL', 'Left stick', 40, S.dzL + '%')}${rg('dzR', 'Right stick', 40, S.dzR + '%')}
    <p class="dim mt">Raise this if your character moves when you aren’t touching the stick.</p></div>
    <div class="box"><h2>Stick test</h2><p class="dim">Drag a stick and watch when it starts to register.</p>${pad('raw')}<p id="axes" class="mt"></p></div></div>
    <div class="box mt"><h2 class="mb">Vibration</h2>${rg('vib', 'Strength', 10, S.vib * 10 + '%')}<button class="btn mt" data-act="vib">Test vibration</button></div>
    <div class="box"><div class="line"><h2>App color</h2><div class="sws">${ACCENTS.map((a, i) => `<button style="--c:${a[1]}" data-act="accent" data-arg="${i}" aria-label="${a[0]}" aria-pressed="${S.accent === i}"></button>`).join('')}</div></div>
    <div class="line"><div><h2>Reset everything</h2><p class="dim">Clears bindings, macros, mods and settings.</p></div><button class="btn" data-act="reset">${resetArm ? 'Tap again to reset' : 'Reset'}</button></div></div>`;
  }
};
let resetArm = false;
function macHTML(m, i) {
  const open = openMac === i, rec = R.rec === i;
  let t = 0, end = 0; const lanes = [];
  const bars = m.steps.map(s => {
    t += s[1]; const a = t, b = t + Math.max(1, s[2]); end = Math.max(end, b);
    let ln = lanes.findIndex(e => e <= a); if (ln < 0) ln = lanes.length; lanes[ln] = b;
    return [a, b - a, ln, label(s[0], outL())];
  });
  const px = 5;
  return `<div class="box"><div class="mac">${sw('macon', m.on, m.name + ' on', i)}<input type="text" maxlength="20" value="${esc(m.name)}" data-in="macname" data-arg="${i}" aria-label="Macro name">
  <label>Button <select data-in="mactrig" data-arg="${i}">${opts(16, m.trig)}</select></label>
  <select data-in="macmode" data-arg="${i}" aria-label="Playback"><option value="0">Play once</option><option value="1"${m.mode ? ' selected' : ''}>Repeat while held</option></select></div>
  <div class="tl" data-tl="${i}" style="height:${Math.max(1, lanes.length) * 24 + 12}px"><div style="width:${end * px + 12}px;height:1px"></div>${bars.map(b => `<i style="left:${b[0] * px + 6}px;width:${Math.max(12, b[1] * px - 1)}px;top:${b[2] * 24 + 8}px">${b[3]}</i>`).join('')}${m.steps.length ? '' : '<p class="dim" style="padding:0 12px;line-height:34px">No steps yet. Press Record.</p>'}<u></u></div>
  <div class="btns"><button class="btn ${rec ? 'rec' : 'pri'}" data-act="rec" data-arg="${i}">${rec ? 'Stop recording' : 'Record'}</button><button class="btn" data-act="play" data-arg="${i}" ${m.steps.length && !rec ? '' : 'disabled'}>Play</button><button class="btn" data-act="editmac" data-arg="${i}" aria-expanded="${open}" ${m.steps.length ? '' : 'disabled'}>${open ? 'Hide steps' : 'Edit steps'}</button><button class="btn" data-act="delmac" data-arg="${i}">Delete</button></div>
  ${open && m.steps.length ? `<div class="steps"><div class="step h"><span>Press</span><span>Wait (ms)</span><span>Hold (ms)</span></div>${m.steps.map((s, j) => `<div class="step"><select data-in="stb" data-arg="${i}.${j}" aria-label="Button">${opts(16, s[0], outL())}</select><input type="number" step="25" min="0" max="1575" value="${s[1] * TICK}" data-in="stg" data-arg="${i}.${j}" aria-label="Wait"><input type="number" step="25" min="25" max="1575" value="${s[2] * TICK}" data-in="sth" data-arg="${i}.${j}" aria-label="Hold"><button class="x" data-act="delstep" data-arg="${i}.${j}" aria-label="Delete step">✕</button></div>`).join('')}</div>` : ''}</div>`;
}

/* ---------- runtime ---------- */
const R = { mouse: new Map(), keys: new Set(), stick: {}, prev: Array(16).fill(0), rec: null, recOn: {}, recLast: 0, runs: [], last: performance.now(), asleep: false, fast: false, idleS: 0, gp: null, bat: 87 };
let page = 'home';
function render(top) {
  const key = !top && document.activeElement && document.activeElement.dataset ? { ...document.activeElement.dataset } : null, y = $('#main').scrollTop;
  const h = PAGES[page]();
  $('#main').innerHTML = page === 'home' ? h : `<div class="page">${h}</div>`;
  $('#nav').innerHTML = NAV.map(n => `<button data-go="${n[0]}"${n[0] === page ? ' aria-current="page"' : ''}>${ic(n[2])}${n[1]}</button>`).join('');
  document.documentElement.style.setProperty('--accent', ACCENTS[S.accent][1]);
  document.documentElement.style.setProperty('--glow', ACCENTS[S.accent][2]);
  $('#main').scrollTop = top ? 0 : y;
  if (key && (key.act || key.in)) { const e = $$(`[data-${key.act ? 'act' : 'in'}="${key.act || key.in}"]`, $('#main')).find(e => (e.dataset.arg || '') === (key.arg || '')); if (e) e.focus({ preventScroll: true }); }
  R.sig = ''; lastStatus = '';
}
function go(to) {
  const [p, sub] = to.split(':'); if (!PAGES[p]) return go('home');
  if (R.rec !== null) stopRec();
  page = p; codePick = null; resetArm = false; R.mouse.clear(); R.stick = {};
  if (location.hash !== '#' + p) history.pushState(null, '', '#' + p);
  render(true);
  const cur = $('#nav [aria-current]'); if (cur && innerWidth < 761) $('#nav').scrollLeft = cur.offsetLeft - innerWidth / 2 + 60;
  if (sub) { const e = $('#' + sub); e.scrollIntoView(); const t = $('textarea', e); t && t.focus({ preventScroll: true }); } else $('#main').focus({ preventScroll: true });
}
let tt; const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), 2200); };
const changed = () => { save(); render(); };
function stopRec() {
  const m = S.macros[R.rec], now = performance.now();
  for (const b in R.recOn) { const o = R.recOn[b]; m.steps[o.i][2] = clamp((now - o.t) / TICK, 1, 63); }
  R.rec = null; R.recOn = {}; save();
}
function start(m) { if (m.steps.length) R.runs.push({ m, t: performance.now() }); }
const runLen = m => { let t = 0, e = 0; m.steps.forEach(s => { t += s[1]; e = Math.max(e, t + s[2]); }); return e * TICK; };

const ACT = {
  tog(a) { S[a] = S[a] ? 0 : 1; R.last = performance.now(); R.idleS = 0; changed(); },
  layout(a) { S.layout = +a; S.emu = 1; changed(); toast(`Games now see ${LAYOUTS[a].name}`); },
  resetbind() { S.bind = fresh().bind; changed(); toast('Bindings reset'); },
  addmac() { S.macros.push({ name: `Macro ${S.macros.length + 1}`, trig: 4, mode: 0, on: 1, steps: [] }); openMac = S.macros.length - 1; changed(); },
  rec(a) { a = +a; if (R.rec === a) { stopRec(); render(); toast('Macro saved'); return; } if (R.rec !== null) stopRec(); R.runs = []; S.macros[a].steps = []; R.rec = a; R.recLast = 0; R.recOn = {}; render(); toast('Recording. Press your buttons.'); },
  play(a) { start(S.macros[a]); },
  editmac(a) { openMac = openMac === +a ? -1 : +a; render(); },
  delmac(a) { if (R.rec !== null) stopRec(); S.macros.splice(a, 1); R.runs = []; changed(); toast('Macro deleted'); },
  delstep(a) { const [i, j] = a.split('.'); S.macros[i].steps.splice(j, 1); changed(); },
  macon(a) { S.macros[a].on ^= 1; changed(); },
  mod(a) { S.mods ^= 1 << a; changed(); },
  custom(a) { S.custom[a].on ^= 1; changed(); },
  delcustom(a) { S.custom.splice(a, 1); changed(); toast('Mod removed'); },
  addmod() {
    const er = $('#moderr'); let m;
    try { m = JSON.parse($('#manifest').value); } catch (e) { er.textContent = 'That isn’t valid JSON. Check for a missing quote or comma.'; return; }
    if (!m || typeof m.name !== 'string' || !m.name.trim()) { er.textContent = 'Add a "name" for your mod.'; return; }
    if (!Array.isArray(m.effects) || !m.effects.length) { er.textContent = 'Add an "effects" list with at least one effect.'; return; }
    const bad = m.effects.find(e => !MODS.some(x => x[0] === e)); if (bad !== undefined) { er.textContent = `There is no effect called "${bad}". Pick from the list below.`; return; }
    S.custom.push({ name: m.name.slice(0, 40), author: String(m.author || '').slice(0, 40), description: String(m.description || '').slice(0, 160), mask: m.effects.reduce((a, e) => a | 1 << MODS.findIndex(x => x[0] === e), 0), on: 1 });
    changed(); toast(`Added ${m.name.slice(0, 40)}`);
  },
  pick(a) { codePick = +a; render(); },
  async copy() {
    const t = codeText(); let ok = false;
    try { await navigator.clipboard.writeText(t); ok = true; } catch (e) { const x = document.createElement('textarea'); x.value = t; document.body.append(x); x.select(); try { ok = document.execCommand('copy'); } catch (_) {} x.remove(); }
    toast(ok ? 'Code copied' : 'Copy was blocked. Select the code and copy it yourself.');
  },
  load() { try { const n = decode($('#codein').value); R.runs = []; S = n; openMac = 0; codePick = null; changed(); toast('Config loaded'); } catch (e) { $('#codeerr').textContent = typeof e === 'string' ? e : 'That code couldn’t be read.'; } },
  accent(a) { S.accent = +a; changed(); },
  reset() { if (!resetArm) { resetArm = true; render(); return; } resetArm = false; S = fresh(); R.runs = []; changed(); toast('Everything reset'); },
  fast() { R.fast = !R.fast; },
  sleep() { R.asleep = !R.asleep; R.idleS = 0; R.last = performance.now(); },
  vib() {
    if (!S.vib) return toast('Vibration is set to 0%');
    const v = S.vib / 10, a = R.gp && R.gp.vibrationActuator;
    if (a && a.playEffect) a.playEffect('dual-rumble', { duration: 450, strongMagnitude: v, weakMagnitude: v }).catch(() => {});
    else if (navigator.vibrate) navigator.vibrate(450 * v);
    $$('.pad', $('#main')).forEach(p => { p.classList.remove('shake'); p.getBoundingClientRect(); p.classList.add('shake'); });
  }
};
const INP = {
  bind(v, a) { S.bind[a] = +v; changed(); toast(`${label(+a)} now sends ${label(+v)}`); },
  mactrig(v, a) { S.macros[a].trig = +v; changed(); }, macmode(v, a) { S.macros[a].mode = +v; changed(); },
  stb(v, a) { st(a)[0] = +v; changed(); }, stg(v, a) { st(a)[1] = clamp(v / TICK, 0, 63); changed(); }, sth(v, a) { st(a)[2] = clamp(v / TICK, 1, 63); changed(); }
};
const st = a => { const [i, j] = a.split('.'); return S.macros[i].steps[j]; };
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) return go(g.dataset.go);
  const b = e.target.closest('[data-act]'); if (b && !b.disabled) ACT[b.dataset.act](b.dataset.arg);
});
document.addEventListener('change', e => { const d = e.target.dataset; if (INP[d.in]) INP[d.in](e.target.value, d.arg); if (d.in === 'macname') { if (!e.target.value.trim()) S.macros[d.arg].name = `Macro ${+d.arg + 1}`; changed(); } });
document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (d.in === 'macname') { const c = nameOK(t.value); if (c !== t.value) t.value = c; S.macros[d.arg].name = c; save(); }
  if (['dzL', 'dzR', 'vib', 'idle'].includes(d.in)) { S[d.in] = +t.value; $('#v-' + d.in).textContent = d.in === 'idle' ? t.value + ' min' : (d.in === 'vib' ? t.value * 10 : t.value) + '%'; R.idleS = 0; R.last = performance.now(); save(); }
});
addEventListener('popstate', () => go(location.hash.slice(1) || 'home'));

/* on-screen controller: press buttons, drag sticks */
document.addEventListener('pointerdown', e => {
  const s = e.target.closest('.pad[data-src=raw] [data-s]'), b = e.target.closest('.pad[data-src=raw] [data-b]');
  if (!s && !b) return; e.preventDefault();
  if (b) R.mouse.set(e.pointerId, +b.dataset.b);
  else R.stick[e.pointerId] = { n: +s.dataset.s, x: e.clientX, y: e.clientY, k: s.closest('svg').getBoundingClientRect().width / 400 * 22, dx: 0, dy: 0, press: 1 };
});
document.addEventListener('pointermove', e => {
  const s = R.stick[e.pointerId]; if (!s) return;
  let x = (e.clientX - s.x) / s.k, y = (e.clientY - s.y) / s.k; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
  s.dx = x; s.dy = y; if (m > .12) s.press = 0;
});
const up = e => { R.mouse.delete(e.pointerId); delete R.stick[e.pointerId]; };
addEventListener('pointerup', up); addEventListener('pointercancel', up);
const KEYS = { j: 0, k: 1, u: 2, i: 3, q: 4, e: 5, 1: 6, 3: 7, arrowup: 12, arrowdown: 13, arrowleft: 14, arrowright: 15, w: 'w', a: 'a', s: 's', d: 'd' };
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  const k = e.key.toLowerCase(); if (!(k in KEYS)) return;
  if (k.startsWith('arrow')) { if (page === 'home' || page === 'mods' || page === 'share') return; e.preventDefault(); }
  R.keys.add(k);
});
addEventListener('keyup', e => R.keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => { R.keys.clear(); R.mouse.clear(); R.stick = {}; });
addEventListener('gamepadconnected', e => toast(`Connected: ${gpName(e.gamepad)}`));
addEventListener('gamepaddisconnected', () => toast('Controller disconnected'));
const gpName = g => g.id.replace(/\(.*$/, '').trim().slice(0, 34) || 'Controller';

function dead(x, y, dz) { const m = Math.hypot(x, y), d = dz / 100; if (m <= d) return [0, 0]; const k = Math.min(1, (m - d) / (1 - d)) / m; return [x * k, y * k]; }
let tPrev = performance.now(), lastStatus = '';
function frame() {
  const now = performance.now(), dt = Math.min(1, (now - tPrev) / 1000); tPrev = now;
  /* 1. read input */
  const b = Array(16).fill(0), ax = [0, 0, 0, 0];
  const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
  const g = R.gp = pads.find(p => p.mapping === 'standard') || pads[0] || null;
  if (g) { for (let i = 0; i < 16; i++) if (g.buttons[i]) b[i] = g.buttons[i].value; for (let i = 0; i < 4; i++) ax[i] = g.axes[i] || 0; }
  R.mouse.forEach(i => b[i] = 1);
  R.keys.forEach(k => { const v = KEYS[k]; if (typeof v === 'number') b[v] = 1; else if (v === 'w') ax[1] = -1; else if (v === 's') ax[1] = 1; else if (v === 'a') ax[0] = -1; else ax[0] = 1; });
  for (const id in R.stick) { const s = R.stick[id]; if (s.press) b[10 + s.n] = 1; else { ax[s.n * 2] = s.dx; ax[s.n * 2 + 1] = s.dy; } }
  /* 2. sleep timer */
  const active = b.some(v => v > .1) || ax.some(v => Math.abs(v) > .3);
  if (active) { R.asleep = false; R.idleS = 0; }
  else if (S.pow && !R.asleep) { R.idleS += dt * (R.fast ? 60 : 1); if (R.idleS >= S.idle * 60) { R.asleep = true; R.fast = false; toast('Controller turned off to save battery'); } }
  /* 3. recording and macro triggers */
  for (let i = 0; i < 16; i++) {
    const dn = b[i] > .4, was = R.prev[i] > .4;
    if (R.rec !== null) {
      const m = S.macros[R.rec];
      if (dn && !was && m.steps.length < 40) { m.steps.push([i, R.recLast ? clamp((now - R.recLast) / TICK, 0, 63) : 0, 1]); R.recLast = now; R.recOn[i] = { i: m.steps.length - 1, t: now }; }
      if (!dn && was && R.recOn[i]) { const o = R.recOn[i]; m.steps[o.i][2] = clamp((now - o.t) / TICK, 1, 63); delete R.recOn[i]; R.dirty = true; }
    } else if (dn) S.macros.forEach(m => { if (m.on && m.trig === i && m.steps.length && (!was || (m.mode && !R.runs.some(r => r.m === m)))) { if (!R.runs.some(r => r.m === m)) start(m); } });
  }
  R.prev = b.slice();
  if (R.dirty && !Object.keys(R.recOn).length) { R.dirty = false; save(); if (page === 'macros') render(); }
  /* 4. settings, mods, bindings, macros -> output */
  const mk = modMask(), has = i => mk >> i & 1, src = b.slice(), o = Array(16).fill(0);
  let L = dead(ax[0], ax[1], S.dzL), Q = dead(ax[2], ax[3], S.dzR);
  if (has(2)) { const x = src[15] - src[14], y = src[13] - src[12]; if (x || y) { const m = Math.hypot(x, y); L = [x / m, y / m]; } src[12] = src[13] = src[14] = src[15] = 0; }
  if (has(0)) [L, Q] = [Q, L];
  if (has(1)) Q = [Q[0], -Q[1]];
  if (has(3)) [6, 7].forEach(i => { if (src[i] > .05) src[i] = 1; });
  if (R.rec === null) S.macros.forEach(m => { if (m.on && m.steps.length) src[m.trig] = 0; });
  src.forEach((v, i) => { o[S.bind[i]] = Math.max(o[S.bind[i]], v); });
  if (has(5) && Math.floor(now / 50) % 2) for (let i = 0; i < 4; i++) o[i] = 0;
  if (has(4)) { [o[0], o[1]] = [o[1], o[0]]; [o[2], o[3]] = [o[3], o[2]]; }
  $$('.tl u').forEach(u => u.style.display = 'none');
  R.runs = R.runs.filter(r => {
    const e = now - r.t; let t = 0;
    r.m.steps.forEach(s => { t += s[1] * TICK; if (e >= t && e < t + s[2] * TICK) o[s[0]] = 1; });
    const u = $(`.tl[data-tl="${S.macros.indexOf(r.m)}"] u`); if (u) { u.style.display = 'block'; u.style.left = 6 + e / TICK * 5 + 'px'; }
    return e < runLen(r.m);
  });
  paint(b, ax, o, [...L, ...Q]); panels(b, ax, o, L, Q, g);
  requestAnimationFrame(frame);
}
function paint(b, ax, o, oa) {
  const sig = JSON.stringify([b, ax, o, oa]); if (sig === R.sig) return; R.sig = sig;
  $$('.pad').forEach(p => {
    const raw = p.dataset.src === 'raw', B = raw ? b : o, A = raw ? ax : oa;
    $$('[data-b]', p).forEach(e => e.classList.toggle('hit', B[e.dataset.b] > .2));
    $$('[data-s]', p).forEach(e => { const n = +e.dataset.s; e.classList.toggle('hit', B[10 + n] > .2 || Math.hypot(A[n * 2], A[n * 2 + 1]) > .1); $('.cap', e).setAttribute('transform', `translate(${A[n * 2] * 11} ${A[n * 2 + 1] * 11})`); });
  });
  $$('[data-bi]').forEach(e => e.classList.toggle('hit', b[e.dataset.bi] > .2));
  const t = $('#outtxt'); if (t) { const n = o.map((v, i) => v > .2 ? label(i, outL()) : 0).filter(Boolean); if (Math.hypot(oa[0], oa[1]) > .1) n.push('left stick'); if (Math.hypot(oa[2], oa[3]) > .1) n.push('right stick'); t.textContent = n.length ? 'Sending ' + n.join(' + ') : 'Nothing pressed'; }
}
function panels(b, ax, o, L, Q, g) {
  const name = g ? gpName(g) : 'Demo controller', state = R.asleep ? 'Turned off' : g ? 'Connected' : 'Demo mode';
  const k = name + state + page;
  if (k !== lastStatus) {
    lastStatus = k; document.body.classList.toggle('asleep', R.asleep);
    const cls = R.asleep ? 'off-txt' : 'on-txt';
    $('#status').innerHTML = `<div class="${cls}">${state}</div>${esc(name)}`;
    if ($('#cname')) { $('#cname').textContent = name; $('#cstat').className = cls; $('#cstat').textContent = g || R.asleep ? state : 'Plug one in and press a button'; $('#cbat').textContent = g ? 'Not shown in browser' : R.bat + '%'; }
  }
  const c = $('#pw-c'); if (c) {
    const tot = S.idle * 60, left = Math.max(0, Math.ceil(tot - R.idleS));
    $('#pw-t').textContent = R.asleep ? 'Controller is off' : S.pow ? 'Turns off in' : 'Auto turn-off is disabled';
    c.textContent = R.asleep ? 'Off' : S.pow ? mmss(left) : '—'; $('#pw-b').style.width = R.asleep || !S.pow ? 0 : left / tot * 100 + '%';
    $('#pw-f').textContent = R.fast ? 'Back to normal speed' : 'Preview at 60× speed'; $('#pw-f').disabled = !S.pow || R.asleep; $('#pw-s').textContent = R.asleep ? 'Wake controller' : 'Turn off now';
  }
  const a = $('#axes'); if (a) { const p = v => Math.round(Math.min(1, Math.hypot(...v)) * 100) + '%'; a.textContent = `Left ${p(ax.slice(0, 2))} in, ${p(L)} out. Right ${p(ax.slice(2))} in, ${p(Q)} out.`; }
}
page = PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'home';
render(true); frame();
