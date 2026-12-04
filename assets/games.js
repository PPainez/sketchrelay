/* ============================================================
   GAME LIST: add a new game by copying one entry below.
   status: "live" (playable) or "soon" (shows as coming soon)
   art: one of the built-in cover styles in hub.js (sketch, guess, video, beat, blocks, orbit, maze, cards)
   kind: 'app' puts it in the Apps section instead of Games
   hidden: true keeps it off the hub until Admin is unlocked (top-right Admin button)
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
    id: 'doodle-dash',
    title: 'Doodle Dash',
    tagline: 'One draws, everyone races to guess.',
    description: 'Take turns drawing a secret word while everyone else guesses in the chat. Faster guesses score more, with letter hints, 1,700+ words in 24 categories, and your own custom words.',
    url: 'doodle-dash/',
    players: '2–12 players',
    time: '10–20 min',
    tags: ['Multiplayer', 'Drawing', 'Guessing', 'Party'],
    status: 'live',
    art: 'guess',
    color: '#0d9488',
    added: '2026-12-04'
  },
  {
    id: 'videos',
    kind: 'app',
    title: 'Videos',
    tagline: 'Search and watch YouTube videos.',
    description: 'Search, trending, channels, playlists, comments, subscriptions and watch history. Videos play through YouTube\'s official player.',
    url: 'videos/',
    players: 'App',
    tags: ['App', 'Video'],
    status: 'live',
    art: 'video',
    color: '#e11d48',
    added: '2026-12-04'
  },
  {
    id: 'beatforge',
    kind: 'app',
    hidden: true,
    title: 'BeatForge',
    tagline: 'A full music studio in your browser.',
    description: 'Channel rack, piano roll, playlist, 24-track mixer with effects, Wavecraft and Zenith synths, factory drum kits, sample/folder import and WAV export — all in the browser.',
    url: 'beatforge/',
    players: 'App',
    tags: ['App', 'Music'],
    status: 'live',
    art: 'beat',
    color: '#ff8c2b',
    added: '2026-12-04'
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
