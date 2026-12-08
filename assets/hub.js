(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  /* Built-in cover art: simple generated illustrations, tinted by the game's color. */
  function cover(g) {
    const c = g.color || '#4f46e5';
    const bg = `<defs><linearGradient id="g-${g.id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity=".72"/></linearGradient></defs><rect width="320" height="200" fill="url(#g-${g.id})"/>`;
    const arts = {
      sketch: `
        <g opacity=".18" fill="#fff"><circle cx="280" cy="30" r="60"/><circle cx="30" cy="190" r="50"/></g>
        <g transform="rotate(-6 110 105)"><rect x="40" y="40" width="140" height="110" rx="10" fill="#fff"/>
          <path d="M62 120c14-30 30-44 44-40s10 26 26 22 18-30 30-30" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round"/>
          <circle cx="78" cy="72" r="11" fill="none" stroke="#18181b" stroke-width="4"/></g>
        <g transform="rotate(5 225 100)"><rect x="170" y="58" width="120" height="74" rx="14" fill="#fff"/>
          <path d="M196 132l-6 18 22-18" fill="#fff"/>
          <rect x="188" y="78" width="80" height="9" rx="4.5" fill="#18181b" opacity=".85"/>
          <rect x="188" y="96" width="56" height="9" rx="4.5" fill="${c}" opacity=".7"/>
          <rect x="188" y="114" width="68" height="0" rx="4.5"/></g>
        <g transform="translate(214 150) rotate(-35)"><rect x="0" y="-5" width="70" height="10" rx="3" fill="#facc15"/><path d="M70 -5l12 5-12 5z" fill="#fde68a"/><rect x="-8" y="-5" width="10" height="10" rx="2" fill="#f9a8d4"/></g>`,
      guess: `
        <g opacity=".16" fill="#fff"><circle cx="40" cy="30" r="56"/><circle cx="300" cy="190" r="60"/></g>
        <rect x="34" y="34" width="150" height="122" rx="12" fill="#fff"/>
        <path d="M60 128c10-34 22-52 36-52 18 0 14 40 34 40 12 0 18-18 24-30" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
        <circle cx="150" cy="64" r="12" fill="#facc15"/>
        <g font-family="Inter,system-ui,sans-serif" font-weight="700" font-size="13">
          <rect x="196" y="44" width="96" height="28" rx="14" fill="#fff" opacity=".9"/><text x="210" y="63" fill="#71717a">a snake?</text>
          <rect x="196" y="82" width="104" height="28" rx="14" fill="#fff" opacity=".9"/><text x="210" y="101" fill="#b45309">so close!</text>
          <rect x="196" y="120" width="96" height="28" rx="14" fill="#dcfce7"/><text x="208" y="139" fill="#16a34a">✓ got it!</text>
        </g>`,
      video: `
        <g opacity=".16" fill="#fff"><circle cx="290" cy="28" r="58"/><circle cx="24" cy="186" r="50"/></g>
        <rect x="60" y="38" width="200" height="124" rx="16" fill="#fff"/>
        <rect x="74" y="52" width="172" height="78" rx="9" fill="${c}" opacity=".16"/>
        <path d="M148 74v34l28-17z" fill="${c}"/>
        <rect x="74" y="140" width="172" height="6" rx="3" fill="#e4e4e7"/><rect x="74" y="140" width="96" height="6" rx="3" fill="${c}"/>
        <circle cx="170" cy="143" r="7" fill="${c}"/>`,
      blocks: `
        <g fill="#fff">${[[60,60],[100,60],[100,100],[140,100],[200,80],[200,120],[240,120],[240,80]].map(([x,y],i)=>`<rect x="${x}" y="${y}" width="36" height="36" rx="7" opacity="${.35+i*.08}"/>`).join('')}</g>`,
      orbit: `
        <g fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2"><ellipse cx="160" cy="100" rx="110" ry="40"/><ellipse cx="160" cy="100" rx="60" ry="80" transform="rotate(30 160 100)"/></g>
        <circle cx="160" cy="100" r="26" fill="#fff"/><circle cx="270" cy="100" r="9" fill="#fff"/><circle cx="118" cy="34" r="7" fill="#fff" opacity=".8"/>`,
      beat: `
        <g opacity=".16" fill="#fff"><circle cx="286" cy="30" r="56"/><circle cx="26" cy="188" r="48"/></g>
        <g transform="translate(70 56)">${[0,1,2,3,4,5,6].map(i=>{const h=[54,30,78,44,90,36,62][i];return `<rect x="${i*26}" y="${96-h}" width="16" height="${h}" rx="4" fill="#fff" opacity="${.65+((i%2)*.3)}"/>`;}).join('')}</g>
        <circle cx="250" cy="150" r="10" fill="#fff"/><circle cx="276" cy="150" r="10" fill="#fff" opacity=".7"/>`,
      maze: `<g fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" opacity=".85"><path d="M50 40h220v120H90V80h140v40h-80"/></g>`,
      cards: `<g><rect x="90" y="45" width="80" height="112" rx="10" fill="#fff" opacity=".6" transform="rotate(-12 130 100)"/><rect x="120" y="44" width="80" height="112" rx="10" fill="#fff" opacity=".8"/><rect x="150" y="45" width="80" height="112" rx="10" fill="#fff" transform="rotate(12 190 100)"/></g>`
    };
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${bg}${arts[g.art] || arts.blocks}</svg>`;
  }

  function card(g) {
    const live = g.status === 'live';
    const inner = `
      <div class="cover">${cover(g)}<span class="badge ${live ? 'live' : ''}">${live ? 'Play now' : 'Coming soon'}</span></div>
      <div class="body">
        <div class="t">${esc(g.title)}</div>
        <div class="d">${esc(g.tagline)}</div>
        ${live ? `<div class="info">${g.players ? `<span>${esc(g.players)}</span>` : ''}${g.time ? `<span>· ${esc(g.time)}</span>` : ''}</div>` : ''}
        ${g.tags && g.tags.length ? `<div class="tags">${g.tags.map(t => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}
      </div>`;
    return live ? `<a class="gcard" href="${esc(g.url)}">${inner}</a>` : `<div class="gcard soon">${inner}</div>`;
  }

  // Entries flagged hidden:true stay off the hub.
  function visible(list) { return (list || []).filter(g => !g.hidden); }

  function nav() {
    const n = document.querySelector('.nav'); if (!n) return;
    const on = () => n.classList.toggle('scrolled', scrollY > 4);
    addEventListener('scroll', on, { passive: true }); on();
    document.querySelectorAll('[data-hub-name]').forEach(el => el.textContent = window.HUB_NAME || 'Game Hub');
    const y = document.getElementById('year'); if (y) y.textContent = new Date().getFullYear();
  }

  window.Hub = { esc, cover, card, nav, visible, admin };
  document.addEventListener('DOMContentLoaded', nav);
})();
