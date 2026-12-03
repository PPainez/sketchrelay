/* ============================================================
   GAME LIST: add a new game by copying one entry below.
   status: "live" (playable) or "soon" (shows as coming soon)
   art: one of the built-in cover styles in hub.js (sketch, blocks, orbit, maze, cards)
   ============================================================ */
window.HUB_NAME = 'Game Hub';

window.GAMES = [
  {
    id: 'sketch-relay',
    title: 'Sketch Relay',
    tagline: 'Draw it. Guess it. Pass it on.',
    description: 'The telephone game with drawings. Everyone writes a prompt, then prompts and drawings get passed around until every chain ends with a final guess.',
    url: 'sketch-relay/',
    players: '2–12 players',
    time: '5–15 min',
    tags: ['Multiplayer', 'Drawing', 'Party'],
    status: 'live',
    art: 'sketch',
    color: '#4f46e5',
    added: '2026-12-03'
  },
  {
    id: 'soon-1',
    title: 'Next game',
    tagline: 'Something new is in the works.',
    description: '',
    tags: [],
    status: 'soon',
    art: 'blocks',
    color: '#0d9488',
    added: '2026-12-02'
  },
  {
    id: 'soon-2',
    title: 'Another one',
    tagline: 'Stay tuned.',
    description: '',
    tags: [],
    status: 'soon',
    art: 'orbit',
    color: '#db2777',
    added: '2026-12-01'
  }
];
