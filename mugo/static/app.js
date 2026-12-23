/* =====================================================================
   MuGo — app
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => {
  if (!isFinite(t) || t < 0) t = 0;
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t % 60);
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};
const ago = ts => {
  const d = (Date.now() / 1000 - ts);
  if (d < 60) return 'just now';
  if (d < 3600) return Math.floor(d / 60) + ' min ago';
  if (d < 86400) return Math.floor(d / 3600) + ' h ago';
  if (d < 86400 * 7) return Math.floor(d / 86400) + ' d ago';
  return new Date(ts * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const YT_RE = /(youtube\.com|youtu\.be|music\.youtube\.com)\/.+|^[A-Za-z0-9_-]{11}$/i;
const isYT = s => YT_RE.test((s || '').trim());
const isLink = s => /youtu\.?be/i.test(s || '') && isYT(s);     // a link, not an 11-letter word
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('mugo.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mugo.' + k, JSON.stringify(v)); } catch {} },
};

/* ---------------- API ---------------- */
async function req(method, url, body) {
  const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await r.json(); } catch {}
  if (!r.ok) throw new Error(data?.error || `Request failed (${r.status})`);
  return data;
}
const api = {
  state: () => req('GET', '/api/state'),
  add: url => req('POST', '/api/add', { url }),
  patchSong: (id, b) => req('PATCH', `/api/songs/${id}`, b),
  delSong: id => req('DELETE', `/api/songs/${id}`),
  retry: id => req('POST', `/api/songs/${id}/retry`),
  played: id => req('POST', `/api/songs/${id}/played`),
  newPl: b => req('POST', '/api/playlists', b),
  patchPl: (id, b) => req('PATCH', `/api/playlists/${id}`, b),
  delPl: id => req('DELETE', `/api/playlists/${id}`),
  edit: b => req('POST', '/api/edit', b),
  preview: b => req('POST', '/api/preview', b),
};

/* ---------------- state ---------------- */
const S = { songs: [], byId: {}, playlists: [], videos: [], sig: '', route: { name: 'home', arg: null }, search: '', dataDir: '' };
const ready = s => s && s.status === 'ready';
const thumb = s => s && s.thumb ? `/media/thumb/${s.id}?v=${s.thumbVer || 0}` : '';
const thumbS = s => s && s.thumb ? thumb(s) + '&s=1' : '';        // the small copy, for lists and grids
const tint = s => s && s.color ? `--c:${s.color}` : '';
const artBase = (s, cls = '') => s && s.thumb
  ? `<img class="${cls}" src="${thumbS(s)}" alt="" loading="lazy" decoding="async" draggable="false">`
  : `<div class="noart ${cls}">${icon('music')}</div>`;
const artHTML = artBase;

async function refresh(force = false) {
  let data;
  try { data = await api.state(); } catch { setOffline(true); return; }
  setOffline(false);
  const prev = S.byId;
  const oldV = Object.fromEntries(S.videos.map(v => [v.id, v.status]));
  S.songs = data.songs; S.playlists = data.playlists; S.dataDir = data.dataDir; S.videos = data.videos || [];
  for (const v of S.videos) {
    if (oldV[v.id] && oldV[v.id] !== 'ready' && v.status === 'ready') toast('Video saved', { sub: v.title });
    if (oldV[v.id] && oldV[v.id] !== 'error' && v.status === 'error') toast('Video download failed', { error: true, sub: v.error || v.title });
  }
  S.byId = Object.fromEntries(S.songs.map(s => [s.id, s]));
  // notify on finished downloads
  for (const s of S.songs) {
    const p = prev[s.id];
    if (p && p.status !== 'ready' && s.status === 'ready') toast(s.source === 'edit' ? 'Edit rendered' : 'Ready to play offline', { img: thumb(s), sub: s.title });
    if (p && p.status !== 'error' && s.status === 'error') toast('Download failed', { error: true, sub: s.error || s.title });
  }
  const sig = JSON.stringify([S.songs.map(s => [s.id, s.status, s.title, s.artist, s.liked, s.thumb, s.thumbVer, s.color, s.hidden, s.pinned, s.plays]), S.playlists, S.videos.map(v => [v.id, v.status, v.title])]);
  if (force || sig !== S.sig) {
    S.sig = sig;
    renderSidebar();
    if (!document.activeElement?.isContentEditable) render(false);
  } else {
    patchProgress();
  }
  YT.patch();
  const busy = [...S.songs, ...S.videos].filter(s => s.status !== 'ready' && s.status !== 'error').length;
  const b = $('#dlBadge'); b.hidden = !busy; b.textContent = busy;
  updatePlayerMeta(false);
  clearTimeout(refresh.t);
  refresh.t = setTimeout(refresh, busy ? 1200 : 6000);
}
let offline = false;
function setOffline(v) {
  if (v === offline) return; offline = v;
  if (v) toast('Lost connection to the MuGo server', { error: true, sub: 'Is it still running in your terminal?' });
  if (v) { clearTimeout(refresh.t); refresh.t = setTimeout(refresh, 3000); }
}

/* ---------------- add songs ---------------- */
async function addLink(url) {
  url = (url || '').trim();
  if (!url) return;
  if (!isYT(url)) { toast("That doesn't look like a YouTube link", { error: true }); return; }
  try {
    const r = await api.add(url);
    if (r.kind === 'playlist') toast('Importing playlist…', { sub: 'Its songs download in the background, and a matching playlist appears in the sidebar' });
    else if (r.song.status === 'ready') toast('Already in your library', { img: thumb(r.song), sub: r.song.title });
    else toast('Added — downloading in the background', { sub: r.song.title === 'Fetching info…' ? url : r.song.title });
    refresh(true);
  } catch (e) { toast(e.message, { error: true }); }
}
const addForm = $('#addForm'), addInput = $('#searchInput'), omniGo = $('#omniGo');
/** the field at the top: a link is added, words search your library, Enter searches YouTube */
addForm.addEventListener('submit', e => {
  e.preventDefault(); const v = addInput.value.trim(); if (!v) return;
  if (isLink(v)) { addLink(v); addInput.value = ''; syncOmni(); if (S.route.name === 'search') location.hash = S.prevHash || '#/'; }
  else location.hash = '#/youtube/' + encodeURIComponent(v);
});
function syncOmni() { const v = addInput.value.trim(); omniGo.hidden = !v; omniGo.textContent = isLink(v) ? 'Add' : 'Search YouTube'; }
document.addEventListener('paste', e => {
  const t = e.target;
  if (t.closest && (t.closest('input, textarea, [contenteditable="true"]'))) return;
  const text = e.clipboardData?.getData('text');
  if (isYT(text)) { e.preventDefault(); addLink(text); }
});
// drag & drop a link anywhere
let dragDepth = 0;
const hasLink = e => [...(e.dataTransfer?.types || [])].some(t => t === 'text/uri-list' || t === 'text/plain') && ![...(e.dataTransfer?.types || [])].includes('text/mugo-song');
window.addEventListener('dragenter', e => { if (hasLink(e)) { dragDepth++; $('#dropHint').hidden = false; } });
window.addEventListener('dragleave', e => { if (hasLink(e) && --dragDepth <= 0) { dragDepth = 0; $('#dropHint').hidden = true; } });
window.addEventListener('dragover', e => { if (hasLink(e)) e.preventDefault(); });
window.addEventListener('drop', e => {
  if (!hasLink(e)) return;
  e.preventDefault(); dragDepth = 0; $('#dropHint').hidden = true;
  addLink(e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'));
});

/* ---------------- routing ---------------- */
function parseRoute() {
  const [, name = '', arg = null] = (location.hash.replace(/^#/, '') || '/').split('/');
  return { name: name || 'home', arg: arg && decodeURIComponent(arg) };
}
window.addEventListener('hashchange', () => {
  S.route = parseRoute();
  if (S.route.name !== 'search') { S.search = ''; addInput.value = ''; syncOmni(); }
  const from = S.morph; S.morph = null;
  const go = () => { render(!from); $('#main').scrollTo({ top: 0, behavior: 'instant' }); adaptGlass(); };
  if (from) morph(from, go, '.big-cover'); else go();
});
addInput.addEventListener('input', e => {
  syncOmni();
  S.search = isLink(e.target.value) ? '' : e.target.value.trim();
  if (S.search && S.route.name !== 'search') { S.prevHash = location.hash; history.replaceState(null, '', '#/search'); S.route = { name: 'search' }; render(true); }
  else if (!S.search && S.route.name === 'search') { const v = e.target.value; location.hash = S.prevHash || '#/'; setTimeout(() => { if (isLink(v)) { addInput.value = v; syncOmni(); } }, 30); }
  else render(false);
});

/* ---------------- look: theme, glass, moving covers ---------------- */
const darkMQ = matchMedia('(prefers-color-scheme: dark)');
function applyTheme() {
  const t = store.get('theme', 'dark');
  document.documentElement.dataset.theme = t === 'auto' ? (darkMQ.matches ? 'dark' : 'light') : t;
  document.documentElement.dataset.tone = store.get('tone', 'ember'); toneFromCover();
  window.dispatchEvent(new Event('resize'));      // canvases (waveform, radar) redraw in the new colours
}
darkMQ.addEventListener('change', applyTheme);
/** The "cover" colour: buttons and highlights take the colour of the song that is playing. */
function toneFromCover() {
  const st = document.documentElement.style, keys = ['--ac', '--on-ac', '--ac-l', '--ac-d'];
  if (document.documentElement.dataset.tone !== 'cover') return keys.forEach(k => st.removeProperty(k));
  const [r, g, b] = (S.byId[Player.current]?.color || S.songs.find(s => s.color)?.color || '226, 53, 43').split(',').map(Number);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 510, d = (mx - mn) / 255, sat = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = Math.round((!d ? 0 : mx === r ? ((g - b) / (mx - mn) + 6) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4) * 60), S1 = Math.round(sat * 100);
  const light = h > 40 && h < 195 || S1 < 20;                 // yellow to cyan is bright: dark text on it
  [`hsl(${h} ${S1}% ${light ? 56 : 50}%)`, light ? '#111' : '#fff', `hsl(${h} ${S1}% 32%)`, `hsl(${h} ${S1}% 72%)`].forEach((v, i) => st.setProperty(keys[i], v));
}
/** Glass over a dark section switches to its dark version, so what is on it stays readable. */
function adaptGlass() {
  if (document.documentElement.dataset.theme === 'dark') { if (adaptGlass.lit) { adaptGlass.lit = false; $$('[data-adapt].on-dark').forEach(g => g.classList.remove('on-dark')); } return; }
  adaptGlass.lit = true;
  const dark = $$('.tile.on-dark', $('#view')).map(t => t.getBoundingClientRect());
  for (const g of $$('[data-adapt]')) {
    const r = g.getBoundingClientRect(), y = r.top + r.height / 2;
    g.classList.toggle('on-dark', dark.some(d => y > d.top && y < d.bottom));
  }
}
window.adaptGlass = adaptGlass;
let adaptQ = 0;
$('#main').addEventListener('scroll', () => { adaptQ ||= requestAnimationFrame(() => { adaptQ = 0; adaptGlass(); }); }, { passive: true });
window.addEventListener('resize', adaptGlass);
/** Watches how smoothly the page scrolls. If this computer can't keep up, the sidebar's glass (the
    largest piece) is simplified; the player and buttons keep theirs. */
(() => {
  let last = 0, until = 0, gaps = [], slow = 0;
  const frame = t => {
    if (last && t - last < 250) gaps.push(t - last); last = t;
    if (t < until) return requestAnimationFrame(frame);
    last = 0; if (gaps.length > 12) { const m = gaps.sort((a, b) => a - b)[gaps.length >> 1]; slow = m > 21 ? slow + 1 : 0; }
    gaps = []; if (slow >= 2) document.documentElement.classList.add('lite');
  };
  $('#main').addEventListener('scroll', () => { const idle = performance.now() > until; until = performance.now() + 180; if (idle && !document.documentElement.classList.contains('lite')) requestAnimationFrame(frame); }, { passive: true });
})();
/** Runs change() and lets the artwork fly from one place to the other (skipped where the browser can't). */
function morph(from, change, to) {
  if (!from?.isConnected || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  let end = null; const root = document.documentElement;
  root.classList.add('vt'); from.style.viewTransitionName = 'cover';
  const t = document.startViewTransition(() => { from.style.viewTransitionName = ''; change(); end = $(to); if (end) end.style.viewTransitionName = 'cover'; });
  t.finished.finally(() => { if (end) end.style.viewTransitionName = ''; root.classList.remove('vt'); });
}
document.addEventListener('click', e => {
  if (e.target.closest('[data-act]') || e.ctrlKey || e.metaKey) return;
  const a = e.target.closest('a[data-pl-card], a.pl-link'); if (!a || a.hash === location.hash) return;
  S.morph = a.querySelector('.card-art, .pl-cover');
}, true);

/* ---------------- rendering ---------------- */
const view = $('#view');
let currentList = [];  // ids of the list currently shown (play context)

function render(animate) {
  const r = S.route;
  document.body.classList.toggle('on-yt', r.name === 'youtube');
  if (r.name !== 'youtube') YT.unmount();
  if (r.name === 'editor') {
    Studio.mount(view, r.arg, animate);
  } else if (r.name === 'youtube') {
    Studio.unmount?.(); currentList = [];
    YT.mount(view, r.arg);
  } else {
    Studio.unmount?.();
    let html = '';
    currentList = [];
    switch (r.name) {
      case 'library': html = viewCollection({ title: 'Library', songs: S.songs, cover: 'auto', sub: libSub(S.songs) }); break;
      case 'liked': html = viewCollection({ title: 'Liked songs', songs: S.songs.filter(s => s.liked), cover: 'liked', emptyText: 'Tap the heart on any song to save it here.' }); break;
      case 'downloads': html = viewDownloads(); break;
      case 'playlist': html = viewPlaylist(r.arg); break;
      case 'search': html = viewSearch(); break;
      case 'recap': html = Recap.viewHTML(r.arg); break;
      default: html = viewHome();
    }
    view.innerHTML = html;
    if (r.name === 'recap') Recap.afterRender(view, animate ? r.arg : null);   // a background refresh must not restart an open recap
    if (r.name === 'home' || !r.name) Recap.fillBanner($('#recapBanner'));
  }
  if (animate) { view.classList.remove('enter'); void view.offsetWidth; view.classList.add('enter'); }
  else $$('.stagger', view).forEach(el => el.classList.remove('stagger'));
  $$('.nav a').forEach(a => a.classList.toggle('active', a.dataset.route === r.name));
  const act = $('.nav a.active'), ind = $('#navInd');
  ind.style.opacity = act ? 1 : 0; if (act) ind.style.transform = `translateY(${act.offsetTop}px)`;
  document.body.classList.toggle('bleed', !!view.querySelector(':scope > .tile'));
  adaptGlass();
  $$('.pl-link').forEach(a => a.classList.toggle('active', r.name === 'playlist' && a.dataset.pl === r.arg));
  markPlaying();
}

function libSub(songs) {
  const total = songs.reduce((a, s) => a + (s.duration || 0), 0);
  return `${songs.length} song${songs.length === 1 ? '' : 's'} · ${fmt(total)}`;
}
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Late night vibes' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/* ---------------- versions (an original and its edits) ---------------- */
function rootOf(s) {
  let r = s, guard = 0;
  while (r && r.parent && S.byId[r.parent] && guard++ < 20) r = S.byId[r.parent];
  return r || s;
}
const editOf = s => s && s.source === 'edit' && s.parent && S.byId[s.parent] ? S.byId[s.parent] : null;

/* ---------------- Speed dial: picks based on what you listen to ---------------- */
function hashStr(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; }
function recommend(n = 9) {
  const pool = S.songs.filter(s => ready(s) && !s.hidden);
  if (!pool.length) return [];
  const nowS = Date.now() / 1000, hour = new Date().getHours(), day = new Date().toDateString();
  const key = s => (s.artist || '').trim().toLowerCase();
  const artist = {}; let maxA = 1;
  for (const s of pool) { const k = key(s); if (!k) continue; artist[k] = (artist[k] || 0) + (s.plays || 0) + (s.liked ? 3 : 0); maxA = Math.max(maxA, artist[k]); }
  const fav = new Set(pool.filter(s => s.liked || (s.plays || 0) >= 3).map(s => rootOf(s).id));
  const co = {};
  for (const p of S.playlists) {
    const f = p.songs.filter(id => S.byId[id] && fav.has(rootOf(S.byId[id]).id)).length;
    if (f) for (const id of p.songs) co[id] = (co[id] || 0) + f / p.songs.length;
  }
  const maxP = Math.max(1, ...pool.map(s => s.plays || 0));
  const scored = pool.map(s => {
    const plays = s.plays || 0, h = s.hours || [], tot = h.reduce((a, b) => a + b, 0);
    const hourAff = tot ? ((h[hour] || 0) + .5 * ((h[(hour + 23) % 24] || 0) + (h[(hour + 1) % 24] || 0))) / tot : 0;
    const since = s.lastPlayed ? nowS - s.lastPlayed : 1e9;
    const parts = {
      plays: 2.2 * Math.log1p(plays) / Math.log1p(maxP),
      liked: s.liked ? 1.2 : 0,
      artist: key(s) ? (artist[key(s)] - (plays + (s.liked ? 3 : 0))) / maxA : 0,   // the artist's OTHER songs you play
      playlist: .8 * Math.min(1, co[s.id] || 0),
      hour: 1.5 * hourAff,
      fresh: plays === 0 && nowS - s.added < 7 * 86400 ? .7 : 0,
    };
    let sc = Object.values(parts).reduce((a, b) => a + b, 0);
    sc -= since < 1800 ? 2.5 : since < 6 * 3600 ? .6 : 0;     // you just heard it
    sc += .3 * hashStr(s.id + day);                            // a little variety, stable for the day
    if (s.pinned) sc += 100;
    const top = Object.entries(parts).sort((a, b) => b[1] - a[1])[0];
    const why = s.pinned ? 'Pinned' : top[1] < .15 ? 'From your library'
      : { plays: `Played ${plays}×`, liked: 'You like this', artist: `More from ${s.artist}`, playlist: 'Goes with your favourites',
          hour: 'You play this around now', fresh: 'New, not heard yet' }[top[0]];
    return { s, sc, why };
  }).sort((a, b) => b.sc - a.sc);
  const seen = new Set(), out = [];
  for (const r of scored) { const k = rootOf(r.s).id; if (seen.has(k)) continue; seen.add(k); out.push(r); if (out.length >= n) break; }
  return out;
}
function speedDial() {
  const picks = recommend(9);
  if (picks.length < 3) return '';
  return `<section class="tile"><div class="section-head"><h2>Speed dial</h2><span class="sd-sub">What you play most. Right-click a song to pin it.</span></div>
    <div class="dial stagger">${picks.map(({ s, why }, i) => `
      <div class="dial-tile" style="--i:${i};${tint(s)}" data-id="${s.id}">
        <div class="dial-cover">${artHTML(s)}</div>
        <div class="dial-info"><b>${esc(s.title)}</b><span>${esc(why)}</span></div>
        ${s.pinned ? `<span class="dial-pin" title="Pinned">${icon('pin')}</span>` : ''}
        <button class="play-btn" data-act="play" title="Play">${icon('play')}</button></div>`).join('')}</div></section>`;
}

function viewHome() {
  const songs = S.songs.filter(s => !s.hidden);
  const hiddenCount = S.songs.length - songs.length;
  const homePls = S.playlists.filter(p => !p.hidden), hiddenPls = S.playlists.length - homePls.length;
  if (!S.songs.length) return `
    <section class="tile mist lead-tile"><h1>Let's build your library.</h1>
      <p>Find a song on YouTube and add it. It's saved to your computer, so it keeps playing offline.</p>
      <div class="pills"><a class="btn primary lg" href="#/youtube">Search YouTube</a><button class="btn ghost lg" data-act="import">Add files</button></div></section>
    <section class="tile"><div class="onboard stagger" style="margin-top:0">
      <div style="--i:1">${icon('link')}<b>Paste a link anywhere</b><span>Press <kbd>Ctrl</kbd> <kbd>V</kbd> on any page. Whole playlists work too.</span></div>
      <div style="--i:2">${icon('listPlus')}<b>Build playlists</b><span>Right-click a song, or drag it onto a playlist in the sidebar.</span></div>
      <div style="--i:3">${icon('scissors')}<b>Edit in the Studio</b><span>Trim, cut out parts, slow down, or put a song in 16D.</span></div>
    </div></section>`;
  const readySongs = songs.filter(ready);
  currentList = readySongs.map(s => s.id);
  const total = readySongs.reduce((a, s) => a + (s.duration || 0), 0);
  const last = [...readySongs].sort((a, b) => (b.lastPlayed || b.added) - (a.lastPlayed || a.added)).slice(0, 5);
  const recent = songs.filter(ready).slice(0, 14);
  const busy = songs.filter(s => !ready(s));
  const top = [...readySongs].filter(s => s.plays).sort((a, b) => b.plays - a.plays).slice(0, 14);
  const len = total >= 3600 ? (total / 3600).toFixed(1) + ' hours' : Math.round(total / 60) + ' minutes';
  return `
    <section class="tile mist lead-tile tint" style="${tint(last[0])}"><h1>${greeting()}.</h1>
      <p>${last.length ? `${readySongs.length} song${readySongs.length === 1 ? '' : 's'}, ${len}, all offline.` : songs.length ? 'Your first songs are downloading.' : 'Everything is hidden from Home.'}${hiddenCount ? ` <a href="#/library">${hiddenCount} hidden</a>` : ''}</p>
      ${last.length ? `<div class="pills" data-id="${last[0].id}"><button class="btn primary lg" data-act="resume">${icon('play')}<span>Continue</span></button><button class="btn ghost lg" data-act="shuffle-all">${icon('shuffle')}<span>Shuffle</span></button></div>
      <div class="shelf stagger">${last.map((s, i) => card(s, i)).join('')}</div>` : ''}</section>
    <section id="recapBanner" hidden></section>
    ${speedDial()}
    ${busy.length ? `<section class="tile mist"><div class="section-head"><h2>Downloading</h2><a href="#/downloads">See all</a></div>
      <div class="row-scroll">${busy.slice(0, 12).map((s, i) => card(s, i)).join('')}</div></section>` : ''}
    <section class="tile mist"><div class="section-head"><h2>Recently added</h2><a href="#/library">Show all</a></div>
      <div class="row-scroll stagger" data-ctx="recent">${recent.map((s, i) => card(s, i)).join('')}</div></section>
    ${top.length > 2 ? `<section class="tile on-dark tint" style="--canvas:var(--cv);${tint(top[0])}"><div class="section-head"><h2>On repeat</h2></div>
      <div class="row-scroll stagger" data-ctx="top">${top.map((s, i) => card(s, i)).join('')}</div></section>` : ''}
    ${homePls.length ? `<section class="tile"><div class="section-head"><h2>Your playlists</h2>${hiddenPls ? `<a href="#/library">${hiddenPls} hidden</a>` : ''}</div>
      <div class="cards stagger">${homePls.map((p, i) => plCard(p, i)).join('')}</div></section>` : ''}`;
}

function ring(s) {
  const pct = s.status === 'downloading' ? s.progress || 0 : 0;
  const indet = s.status !== 'downloading' || !pct;
  const C = 2 * Math.PI * 24;
  return `<div class="ring ${indet ? 'spin' : ''}" data-ring="${s.id}"><svg viewBox="0 0 58 58"><circle class="bg" cx="29" cy="29" r="24"/>
    <circle class="fg" cx="29" cy="29" r="24" stroke-dasharray="${C}" stroke-dashoffset="${indet ? C * .72 : C * (1 - pct / 100)}"/></svg>
    <span class="pct">${s.status === 'error' ? '!' : indet ? '' : Math.round(pct) + '%'}</span></div>`;
}
function card(s, i = 0) {
  const busy = !ready(s);
  return `<div class="card ${busy ? 'busy' : ''}" style="--i:${i}" data-id="${s.id}" ${ready(s) ? 'draggable="true"' : ''}>
    <div class="card-art">${artHTML(s)}${busy && s.status !== 'error' ? ring(s) : ''}
      ${ready(s) ? `<button class="play-btn" data-act="play">${icon('play')}</button>` : ''}</div>
    <div class="card-title">${esc(s.title)}</div>
    <div class="card-sub">${busy ? statusText(s) : esc(s.artist || 'Unknown artist')}</div></div>`;
}
function plCard(p, i) {
  return `<a class="card" style="--i:${i}" href="#/playlist/${p.id}" data-pl-card="${p.id}">
    <div class="card-art">${coverHTML(p.songs, 'big-cover-inner')}
      ${p.songs.length ? `<button class="play-btn" data-act="play-pl" data-pl="${p.id}">${icon('play')}</button>` : ''}</div>
    <div class="card-title">${esc(p.name)}</div><div class="card-sub">${p.songs.length} songs</div></a>`;
}
function coverHTML(ids, cls = '') {
  const arts = ids.map(id => S.byId[id]).filter(s => s && s.thumb);
  const uniq = [...new Map(arts.map(s => [s.parent || s.id, s])).values()];
  if (uniq.length >= 4) return `<div class="pl-grid ${cls}" style="display:grid;grid-template-columns:1fr 1fr;width:100%;height:100%">${uniq.slice(0, 4).map(s => `<img src="${thumbS(s)}" alt="" style="width:100%;height:100%;object-fit:cover" loading="lazy" decoding="async">`).join('')}</div>`;
  if (uniq.length) return `<img src="${thumb(uniq[0])}" alt="" style="width:100%;height:100%;object-fit:cover" loading="lazy" decoding="async">`;
  return `<div class="noart">${icon('music')}</div>`;
}
function statusText(s) {
  return { queued: 'Waiting in queue…', downloading: `Downloading ${Math.round(s.progress || 0)}%`, processing: s.source === 'edit' ? 'Rendering edit…' : 'Converting…', error: 'Failed' }[s.status] || '';
}

function songRow(s, i, opts = {}) {
  const r = ready(s);
  const parent = editOf(s);
  const sub = r ? esc(s.artist || 'Unknown artist') + (parent ? ` <span class="ver-of">· version of ${esc(parent.title)}</span>` : '')
    : s.status === 'error' ? `<span class="status-line err">${icon('alert')} ${esc(s.error || 'Failed')}</span>`
    : `<span class="status-line"><span class="mini-bar ${s.status !== 'downloading' ? 'indet' : ''}" data-bar="${s.id}"><div style="width:${s.progress || 0}%"></div></span><span data-stat="${s.id}">${statusText(s)}</span></span>`;
  return `<div class="song" style="--i:${Math.min(i, 20)}" data-id="${s.id}" ${r ? 'draggable="true"' : ''}>
    ${opts.reorder ? `<span class="grip">${icon('grip')}</span>` : ''}
    <div class="num"><span class="n">${i + 1}</span><span class="eq"><span></span><span></span><span></span><span></span></span>
      ${r ? `<button class="hover-play" data-act="play">${icon('play')}</button>` : ''}</div>
    <div class="s-main"><div class="s-art">${artHTML(s)}</div><div class="s-text">
      <div class="s-title">${esc(s.title)}${s.source === 'edit' ? '<span class="tag edit">EDIT</span>' : ''}${s.hidden ? `<span class="tag" title="Hidden from Home">${icon('eyeOff')}</span>` : ''}</div><div class="s-sub">${sub}</div></div></div>
    <div class="s-col">${s.plays ? s.plays + ' play' + (s.plays === 1 ? '' : 's') : '—'}</div>
    <div class="s-col s-added">${ago(s.added)}</div>
    <div class="s-time">${s.duration ? fmt(s.duration) : '—'}</div>
    <div class="s-actions">
      ${s.status === 'error' && s.source === 'youtube' ? `<button class="icon-btn on" data-act="retry" title="Retry">${icon('refresh')}</button>` : ''}
      ${r ? `<button class="icon-btn like ${s.liked ? 'on' : ''}" data-act="like" title="Like">${icon(s.liked ? 'heartFill' : 'heart')}</button>` : ''}
      <button class="icon-btn" data-act="menu" title="More">${icon('more')}</button></div></div>`;
}
function songList(songs, opts = {}) {
  currentList = songs.filter(ready).map(s => s.id);
  return `<div class="list" data-list ${opts.playlist ? `data-playlist="${opts.playlist}"` : ''}>
    <div class="list-head"><span style="text-align:center">#</span><span>Title</span><span class="c-album">Plays</span><span class="c-added">Added</span><span style="text-align:right">${icon('clock')}</span><span></span></div>
    <div class="stagger">${songs.map((s, i) => songRow(s, i, opts)).join('')}</div></div>`;
}

function viewCollection({ kicker, title, songs, cover, sub, emptyText, playlist, editable }) {
  const coverEl = cover === 'liked' ? `<div class="big-cover liked">${icon('heartFill')}</div>`
    : `<div class="big-cover">${coverHTML(songs.map(s => s.id))}</div>`;
  const playable = songs.some(ready);
  const hue = songs.find(s => s.color && s.thumb);
  return `<div class="collection-head" style="${cover === 'liked' ? '' : tint(hue)}">${coverEl}<div class="ch-text">${kicker ? `<div class="ch-kicker">${kicker}</div>` : ''}
      <h1 class="ch-title" ${editable ? `contenteditable="true" spellcheck="false" data-rename-pl="${playlist}"` : ''}>${esc(title)}</h1>
      <div class="ch-meta">${sub || libSub(songs)}</div>
      <div class="ch-actions">
        <button class="btn primary" data-act="play-all" ${playable ? '' : 'disabled'}>${icon('play')}<span>Play</span></button>
        <button class="btn" data-act="shuffle-all" ${playable ? '' : 'disabled'}>${icon('shuffle')}<span>Shuffle</span></button>
        ${playlist ? `<button class="icon-btn lg" data-act="pl-dl" data-pl="${playlist}" title="Download playlist (ZIP)">${icon('download')}</button>
        <button class="icon-btn lg" data-act="pl-menu" data-pl="${playlist}" title="More">${icon('more')}</button>` : ''}
      </div></div></div>
    ${songs.length ? songList(songs, { playlist, reorder: !!playlist }) : `<div class="empty"><div class="bubble">${icon(cover === 'liked' ? 'heart' : 'music')}</div><h3>Nothing here yet</h3><p>${emptyText || 'Paste a YouTube link above to add your first song.'}</p></div>`}`;
}

function viewPlaylist(id) {
  const p = S.playlists.find(p => p.id === id);
  if (!p) return `<div class="empty"><div class="bubble">${icon('alert')}</div><h3>Playlist not found</h3><p><a href="#/">Go home</a></p></div>`;
  const songs = p.songs.map(id => S.byId[id]).filter(Boolean);
  return viewCollection({ kicker: p.hidden ? `<span title="Not shown on the Home page">${icon('eyeOff')} Hidden from Home</span>` : '', title: p.name, songs, playlist: p.id, editable: true,
    emptyText: 'Right-click any song → “Add to playlist”, or drag songs onto this playlist in the sidebar.' });
}

function viewDownloads() {
  const busy = S.songs.filter(s => !ready(s));
  const done = S.songs.filter(ready).slice(0, 30);
  return `<div class="hero"><div><h1>Downloads</h1><p>${busy.length ? `${busy.length} in progress` : 'Everything is saved offline'} · <span title="Library folder">${esc(S.dataDir)}</span></p></div></div>
    ${busy.length ? `<div class="section-head"><h2>In progress</h2></div>${songList(busy, { forceList: true })}` : ''}
    ${S.videos.length ? `<div class="section-head"><h2>Videos</h2></div><div class="yt-grid">${S.videos.map((v, i) => YT.savedCard(v, i)).join('')}</div>` : ''}
    <div class="section-head"><h2>Songs</h2></div>${done.length ? songList(done, { forceList: true }) : '<p style="color:var(--muted)">Nothing downloaded yet.</p>'}`;
}

function viewSearch() {
  const q = S.search.toLowerCase();
  const songs = S.songs.filter(s => (s.title + ' ' + s.artist).toLowerCase().includes(q));
  const pls = S.playlists.filter(p => p.name.toLowerCase().includes(q));
  return `<div class="hero"><div><h1>“${esc(S.search)}”</h1><p>${songs.length} song${songs.length === 1 ? '' : 's'} in your library</p></div></div>
    ${pls.length ? `<div class="cards stagger" style="margin-bottom:24px">${pls.map((p, i) => plCard(p, i)).join('')}</div>` : ''}
    ${songs.length ? songList(songs) : `<div class="empty"><div class="bubble">${icon('search')}</div><h3>Not in your library yet</h3><p>Press Enter to look for it on YouTube.</p></div>`}`;
}

function patchProgress() {
  for (const s of S.songs) {
    if (s.status === 'ready') continue;
    $$(`[data-bar="${s.id}"]`).forEach(b => { b.classList.toggle('indet', s.status !== 'downloading'); b.firstElementChild.style.width = (s.progress || 0) + '%'; });
    $$(`[data-stat="${s.id}"]`).forEach(el => el.textContent = statusText(s));
    $$(`[data-ring="${s.id}"]`).forEach(el => el.outerHTML = ring(s));
    $$(`.card[data-id="${s.id}"] .card-sub`).forEach(el => el.textContent = statusText(s));
  }
}

/* ---------------- sidebar ---------------- */
function renderSidebar() {
  $('#sidePlaylists').innerHTML = S.playlists.length ? S.playlists.map(p => `
    <a class="pl-link" href="#/playlist/${p.id}" data-pl="${p.id}" title="${esc(p.name)}">
      <div class="pl-cover">${coverHTML(p.songs)}</div>
      <div class="pl-text"><div class="pl-name">${esc(p.name)}</div><div class="pl-sub">${p.songs.length} songs${p.hidden ? ' · hidden from Home' : ''}</div></div></a>`).join('')
    : `<div class="pl-sub" style="padding:6px 12px;line-height:1.5">Create a playlist with the + button.</div>`;
  const n = S.songs.filter(ready).length;
  $('#sideFoot').innerHTML = `${n} songs available offline`;
  $$('.pl-link').forEach(a => a.classList.toggle('active', S.route.name === 'playlist' && a.dataset.pl === S.route.arg));
}
$('#newPlaylistBtn').addEventListener('click', () => createPlaylist());
async function createPlaylist(songs = []) {
  const name = await promptModal('New playlist', 'Give it a name', 'My playlist #' + (S.playlists.length + 1));
  if (!name) return;
  const p = await api.newPl({ name, songs });
  await refresh(true);
  toast(songs.length ? `Added to ${name}` : 'Playlist created', { sub: songs.length ? '' : name });
  if (!songs.length) location.hash = '#/playlist/' + p.id;
  return p;
}
async function addToPlaylist(pid, ids) {
  const p = S.playlists.find(p => p.id === pid);
  await api.patchPl(pid, { add: ids });
  toast(`Added to ${p?.name || 'playlist'}`, { img: thumb(S.byId[ids[0]]), sub: ids.length > 1 ? `${ids.length} songs` : S.byId[ids[0]]?.title });
  refresh(true);
}
// drop songs onto sidebar playlists
const sideP = $('#sidePlaylists');
sideP.addEventListener('dragover', e => {
  const a = e.target.closest('.pl-link');
  if (!a || ![...e.dataTransfer.types].includes('text/mugo-song')) return;
  e.preventDefault(); $$('.pl-link.drop-target').forEach(x => x !== a && x.classList.remove('drop-target')); a.classList.add('drop-target');
});
sideP.addEventListener('contextmenu', e => {
  const a = e.target.closest('.pl-link'); if (!a) return;
  e.preventDefault(); playlistMenu(a.dataset.pl, e.clientX, e.clientY);
});
sideP.addEventListener('dragleave', e => e.target.closest('.pl-link')?.classList.remove('drop-target'));
sideP.addEventListener('drop', e => {
  const a = e.target.closest('.pl-link'); if (!a) return;
  e.preventDefault(); a.classList.remove('drop-target');
  const id = e.dataTransfer.getData('text/mugo-song'); if (id) addToPlaylist(a.dataset.pl, [id]);
});

/* ---------------- view interactions ---------------- */
view.addEventListener('click', async e => {
  const actEl = e.target.closest('[data-act]');
  const item = e.target.closest('[data-id]');
  const id = item?.dataset.id;
  if (actEl && actEl.closest('#view')) {
    const act = actEl.dataset.act;
    if (['play', 'like', 'menu', 'retry', 'play-pl', 'pl-menu', 'pl-dl', 'play-all', 'shuffle-all', 'resume'].includes(act)) { e.preventDefault(); e.stopPropagation(); }
    ripple(actEl, e);
    if (act === 'play' && id) return playFromView(id, item);
    if (act === 'resume' && id) return Player.current ? Player.toggle() : startPlayback([id, ...currentList.filter(x => x !== id)], 0);
    if (act === 'import') return $('#importBtn').click();
    if (act === 'like' && id) return toggleLike(id, actEl);
    if (act === 'menu' && id) return songMenu(id, e.clientX, e.clientY);
    if (act === 'retry' && id) { await api.retry(id); return refresh(true); }
    if (act === 'play-pl') { const p = S.playlists.find(p => p.id === actEl.dataset.pl); return startPlayback(p.songs, 0); }
    if (act === 'pl-menu') return playlistMenu(actEl.dataset.pl, e.clientX, e.clientY);
    if (act === 'pl-dl') return downloadPlaylist(actEl.dataset.pl);
    if (act === 'play-all') return startPlayback(currentList, 0);
    if (act === 'shuffle-all') { Player.setShuffle(true); const i = Math.floor(Math.random() * currentList.length); return startPlayback(currentList, i); }
  }
  if (item && item.classList.contains('card') && ready(S.byId[id])) return playFromView(id, item);
  if (item && (item.classList.contains('quick-item') || item.classList.contains('dial-tile'))) return playFromView(id, item);
  if (item && item.classList.contains('song')) { $$('.song.selected').forEach(x => x.classList.remove('selected')); item.classList.add('selected'); }
});
view.addEventListener('dblclick', e => {
  const row = e.target.closest('.song'); if (row && ready(S.byId[row.dataset.id])) playFromView(row.dataset.id, row);
});
view.addEventListener('contextmenu', e => {
  const item = e.target.closest('[data-id]');
  if (item && S.byId[item.dataset.id]) { e.preventDefault(); songMenu(item.dataset.id, e.clientX, e.clientY); }
  const plc = e.target.closest('[data-pl-card]');
  if (plc) { e.preventDefault(); playlistMenu(plc.dataset.plCard, e.clientX, e.clientY); }
});
function playFromView(id, el) {
  if (Player.current === id) return Player.toggle();
  // build context from the surrounding container
  const container = el.closest('[data-list], .row-scroll, .shelf, .cards, .dial') || view;
  let ids = $$('[data-id]', container).map(x => x.dataset.id).filter(i => ready(S.byId[i]));
  ids = [...new Set(ids)];
  if (!ids.includes(id)) ids = [id];
  startPlayback(ids, ids.indexOf(id));
}
function startPlayback(ids, start = 0) {
  ids = ids.filter(i => ready(S.byId[i])); if (!ids.length) return;
  Player.playList(ids, Math.max(0, Math.min(start, ids.length - 1)));
}
async function toggleLike(id, btn) {
  const s = S.byId[id]; if (!s) return;
  s.liked = !s.liked;
  $$(`[data-id="${id}"] .like, #pLike`).forEach(b => { if (b.id === 'pLike' && Player.current !== id) return; b.classList.toggle('on', s.liked); b.innerHTML = icon(s.liked ? 'heartFill' : 'heart'); });
  const b = btn || $('#pLike'); b.classList.remove('burst'); void b.offsetWidth; b.classList.add('burst');
  if (s.liked) toast('Added to Liked songs', { img: thumb(s), sub: s.title });
  await api.patchSong(id, { liked: s.liked });
  refresh(true);
}
// rename playlist inline
view.addEventListener('keydown', e => { if (e.target.dataset.renamePl && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } });
view.addEventListener('focusout', async e => {
  const pid = e.target.dataset?.renamePl; if (!pid) return;
  const name = e.target.textContent.trim();
  const p = S.playlists.find(p => p.id === pid);
  if (name && p && name !== p.name) { await api.patchPl(pid, { name }); toast('Playlist renamed'); refresh(true); }
  else if (p) e.target.textContent = p.name;
});
// drag songs: to sidebar, or reorder inside a playlist
let dragId = null;
view.addEventListener('dragstart', e => {
  const el = e.target.closest('[data-id]'); if (!el) return;
  dragId = el.dataset.id;
  e.dataTransfer.setData('text/mugo-song', dragId);
  e.dataTransfer.effectAllowed = 'copyMove';
  el.classList.add('dragging');
});
view.addEventListener('dragend', e => { e.target.closest?.('[data-id]')?.classList.remove('dragging'); $$('.drag-over-top,.drag-over-bottom').forEach(x => x.classList.remove('drag-over-top', 'drag-over-bottom')); dragId = null; });
view.addEventListener('dragover', e => {
  const row = e.target.closest('.song'); const list = e.target.closest('[data-playlist]');
  if (!row || !list || !dragId) return;
  e.preventDefault();
  const r = row.getBoundingClientRect(), top = e.clientY < r.top + r.height / 2;
  $$('.drag-over-top,.drag-over-bottom').forEach(x => x.classList.remove('drag-over-top', 'drag-over-bottom'));
  row.classList.add(top ? 'drag-over-top' : 'drag-over-bottom');
});
view.addEventListener('drop', async e => {
  const row = e.target.closest('.song'); const list = e.target.closest('[data-playlist]');
  if (!row || !list || !dragId) return;
  e.preventDefault(); e.stopPropagation();
  const pid = list.dataset.playlist, p = S.playlists.find(p => p.id === pid);
  const r = row.getBoundingClientRect(), top = e.clientY < r.top + r.height / 2;
  const order = p.songs.filter(x => x !== dragId);
  let at = order.indexOf(row.dataset.id); if (at < 0) return;
  if (!top) at++;
  order.splice(at, 0, dragId);
  p.songs = order; render(false);
  await api.patchPl(pid, { songs: order }); refresh(true);
});

/* ---------------- menus ---------------- */
const menuEl = $('#menu');
function showMenu(x, y, items) {
  menuEl.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : `<button data-i="${i}" class="${it.danger ? 'danger' : ''}">${icon(it.icon)}<span>${esc(it.label)}</span>${it.sub ? icon('chevronRight', 'chev') : ''}</button>`).join('');
  menuEl.hidden = false; menuEl.openedAt = performance.now();
  menuEl.style.left = '0px'; menuEl.style.top = '0px';
  const r = menuEl.getBoundingClientRect();
  menuEl.style.left = Math.min(x, innerWidth - r.width - 10) + 'px';
  menuEl.style.top = Math.min(y, innerHeight - r.height - 10) + 'px';
  menuEl.onclick = e => {
    const b = e.target.closest('button[data-i]'); if (!b) return;
    const it = items[+b.dataset.i];
    if (it.sub) { const r = menuEl.getBoundingClientRect(); showMenu(r.left, r.top, it.sub()); return; }
    hideMenu(); it.action?.();
  };
}
function hideMenu() { menuEl.hidden = true; }
document.addEventListener('mousedown', e => { if (!menuEl.hidden && !menuEl.contains(e.target)) hideMenu(); });
window.addEventListener('blur', hideMenu);
$('#main').addEventListener('scroll', () => { if (performance.now() - (menuEl.openedAt || 0) > 400) hideMenu(); }, { passive: true });  // ignore leftover smooth-scroll right after opening

function songMenu(id, x, y) {
  const s = S.byId[id]; if (!s) return;
  const r = ready(s);
  const inPl = S.route.name === 'playlist' ? S.playlists.find(p => p.id === S.route.arg) : null;
  const items = [];
  if (r) items.push(
    { icon: 'play', label: 'Play', action: () => startPlayback([id], 0) },
    { icon: 'playNext', label: 'Play next', action: () => { Player.playNext(id); toast('Playing next', { img: thumb(s), sub: s.title }); } },
    { icon: 'queue', label: 'Add to queue', action: () => { Player.enqueue(id); toast('Added to queue', { img: thumb(s), sub: s.title }); } },
    { icon: 'listPlus', label: 'Add to playlist', sub: () => [
      { icon: 'plus', label: 'New playlist…', action: () => createPlaylist([id]) }, ...(S.playlists.length ? ['-'] : []),
      ...S.playlists.map(p => ({ icon: 'music', label: p.name, action: () => addToPlaylist(p.id, [id]) }))] },
    '-',
    { icon: 'scissors', label: 'Open in Studio', action: () => location.hash = '#/editor/' + id },
    { icon: s.liked ? 'heartFill' : 'heart', label: s.liked ? 'Remove from Liked' : 'Like', action: () => toggleLike(id) },
  );
  items.push({ icon: 'edit', label: 'Rename…', action: () => renameSong(id) });
  items.push({ icon: 'palette', label: 'Edit cover art…', action: () => CoverEditor.open(id) });
  items.push({ icon: 'image', label: 'Replace cover with an image…', action: () => pickCover(id) });
  if (r) items.push(s.pinned ? { icon: 'pin', label: 'Unpin from Speed dial', action: () => setPinned(id, false) }
                             : { icon: 'pin', label: 'Pin to Speed dial', action: () => setPinned(id, true) });
  items.push(s.hidden ? { icon: 'eye', label: 'Show on Home', action: () => setHidden(id, false) }
                      : { icon: 'eyeOff', label: 'Hide from Home', action: () => setHidden(id, true) });
  if (s.customThumb) items.push({ icon: 'refresh', label: 'Restore original cover', action: () => resetCover(id) });
  if (r) items.push({ icon: 'download', label: 'Save file to…', action: () => { const a = document.createElement('a'); a.href = `/media/audio/${id}?download=1`; a.click(); } });
  if (s.status === 'error' && s.source === 'youtube') items.push({ icon: 'refresh', label: 'Retry download', action: async () => { await api.retry(id); refresh(true); } });
  items.push('-');
  if (inPl) items.push({ icon: 'close', label: 'Remove from this playlist', action: async () => { await api.patchPl(inPl.id, { songs: inPl.songs.filter(x => x !== id) }); refresh(true); } });
  items.push({ icon: 'trash', label: 'Delete from library', danger: true, action: () => deleteSong(id) });
  showMenu(x, y, items);
}
function playlistMenu(pid, x, y) {
  const p = S.playlists.find(p => p.id === pid); if (!p) return;
  showMenu(x, y, [
    { icon: 'play', label: 'Play', action: () => startPlayback(p.songs, 0) },
    { icon: 'queue', label: 'Add to queue', action: () => { p.songs.forEach(i => ready(S.byId[i]) && Player.enqueue(i)); toast('Added to queue', { sub: p.name }); } },
    { icon: 'download', label: 'Download playlist (ZIP)', action: () => downloadPlaylist(pid) },
    { icon: 'edit', label: 'Rename…', action: async () => { const n = await promptModal('Rename playlist', 'Name', p.name); if (n) { await api.patchPl(pid, { name: n }); refresh(true); } } },
    p.hidden ? { icon: 'eye', label: 'Show on Home', action: async () => { await api.patchPl(pid, { hidden: false }); toast('Showing on Home again', { sub: p.name }); refresh(true); } }
             : { icon: 'eyeOff', label: 'Hide from Home', action: async () => { await api.patchPl(pid, { hidden: true }); toast('Playlist hidden from Home', { sub: `${p.name} is still in the sidebar` }); refresh(true); } },
    '-',
    { icon: 'trash', label: 'Delete playlist', danger: true, action: async () => {
      if (!await confirmModal('Delete playlist?', `“${p.name}” will be removed. The songs stay in your library.`, 'Delete')) return;
      await api.delPl(pid); if (S.route.arg === pid) location.hash = '#/'; toast('Playlist deleted'); refresh(true);
    } },
  ]);
}
async function setPinned(id, pinned) {
  const s = S.byId[id]; if (!s) return;
  await api.patchSong(id, { pinned });
  toast(pinned ? 'Pinned to Speed dial' : 'Unpinned', { img: thumb(s), sub: s.title });
  refresh(true);
}
function downloadPlaylist(pid) {
  const p = S.playlists.find(p => p.id === pid); if (!p) return;
  const n = p.songs.filter(id => ready(S.byId[id])).length;
  if (!n) return toast('Nothing to download yet', { error: true, sub: 'This playlist has no downloaded songs' });
  const a = document.createElement('a'); a.href = `/api/playlists/${pid}/download`; a.click();
  toast('Preparing your download…', { sub: `${p.name} · ${n} song${n === 1 ? '' : 's'} as a ZIP` });
}
async function setHidden(id, hidden) {
  const s = S.byId[id]; if (!s) return;
  await api.patchSong(id, { hidden });
  toast(hidden ? 'Hidden from Home' : 'Showing on Home again', { img: thumb(s), sub: hidden ? `${s.title} is still in your Library` : s.title });
  refresh(true);
}
async function renameSong(id) {
  const s = S.byId[id];
  const r = await formModal('Edit details', [{ key: 'title', label: 'Title', value: s.title }, { key: 'artist', label: 'Artist', value: s.artist }]);
  if (!r) return;
  await api.patchSong(id, r); refresh(true);
}
async function deleteSong(id) {
  const s = S.byId[id];
  if (!await confirmModal('Delete song?', `“${s.title}” will be removed from your library and deleted from disk.`, 'Delete')) return;
  if (Player.current === id) Player.next();
  Player.remove(id);
  await api.delSong(id); toast('Deleted', { sub: s.title }); refresh(true);
}

/* ---------------- modals & toasts ---------------- */
const modalEl = $('#modal');
function formModal(title, fields, okLabel = 'Save', text = '') {
  return new Promise(res => {
    modalEl.innerHTML = `<form class="modal"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : '<div style="height:12px"></div>'}
      ${fields.map(f => `<label class="field"><span>${esc(f.label)}</span><input class="input" name="${f.key}" value="${esc(f.value || '')}"></label>`).join('')}
      <div class="modal-actions"><button type="button" class="btn ghost" data-x>Cancel</button><button class="btn primary">${esc(okLabel)}</button></div></form>`;
    modalEl.hidden = false;
    const form = $('form', modalEl), first = $('input', form);
    first && setTimeout(() => { first.focus(); first.select(); }, 30);
    const close = v => { modalEl.hidden = true; modalEl.innerHTML = ''; res(v); };
    form.onsubmit = e => { e.preventDefault(); close(Object.fromEntries(fields.map(f => [f.key, form.elements[f.key].value.trim()]))); };
    $('[data-x]', form).onclick = () => close(null);
    modalEl.onmousedown = e => { if (e.target === modalEl) close(null); };
    modalEl.onkeydown = e => { if (e.key === 'Escape') close(null); };
  });
}
async function promptModal(title, label, value) { const r = await formModal(title, [{ key: 'v', label, value }], 'Save'); return r?.v || null; }
function confirmModal(title, text, ok = 'OK') {
  return new Promise(res => {
    modalEl.innerHTML = `<div class="modal"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="modal-actions"><button class="btn ghost" data-x>Cancel</button><button class="btn primary" data-ok>${esc(ok)}</button></div></div>`;
    modalEl.hidden = false;
    const close = v => { modalEl.hidden = true; res(v); };
    $('[data-x]', modalEl).onclick = () => close(false);
    $('[data-ok]', modalEl).onclick = () => close(true);
    $('[data-ok]', modalEl).focus();
    modalEl.onmousedown = e => { if (e.target === modalEl) close(false); };
    modalEl.onkeydown = e => { if (e.key === 'Escape') close(false); };
  });
}
function toast(msg, { img, sub, error } = {}) {
  const t = document.createElement('div'); t.dataset.glass = 'pill';
  t.className = 'toast';
  t.innerHTML = `${img ? `<img src="${img}" alt="">` : `<span class="t-ic ${error ? 'err' : ''}">${icon(error ? 'alert' : 'check')}</span>`}<div>${esc(msg)}${sub ? `<small>${esc(sub).slice(0, 90)}</small>` : ''}</div>`;
  const box = $('#toasts'); box.appendChild(t);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, error ? 5000 : 3200);
}
function ripple(el, e) {
  if (!el.classList.contains('play-btn') && !el.classList.contains('btn')) return;
  const r = el.getBoundingClientRect(), d = Math.max(r.width, r.height);
  const s = document.createElement('span'); s.className = 'ripple';
  s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
  const prevOverflow = el.style.overflow; el.style.overflow = 'hidden';
  el.appendChild(s); setTimeout(() => { s.remove(); el.style.overflow = prevOverflow; }, 600);
}

/* ---------------- range sliders ---------------- */
function makeRange(el, { onInput, onCommit }) {
  let drag = false;
  const fill = $('.range-fill', el), th = $('.range-thumb', el);
  const set = f => { f = Math.max(0, Math.min(1, f || 0)); fill.style.width = f * 100 + '%'; th.style.left = f * 100 + '%'; };
  const at = e => { const r = el.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  el.addEventListener('pointerdown', e => { drag = true; el.setPointerCapture(e.pointerId); el.classList.add('drag'); const f = at(e); set(f); onInput?.(f); });
  el.addEventListener('pointermove', e => { if (!drag) return; const f = at(e); set(f); onInput?.(f); });
  el.addEventListener('pointerup', e => { if (!drag) return; drag = false; el.classList.remove('drag'); onCommit?.(at(e)); });
  return { set: f => { if (!drag) set(f); }, get dragging() { return drag; }, buf: f => { const b = $('.range-buf', el); if (b) b.style.width = Math.min(1, f) * 100 + '%'; } };
}

/* =====================================================================
   PLAYER
   ===================================================================== */
const audio = $('#audio');
const Player = {
  base: [], queue: [], index: -1, shuffle: false, repeat: 'off',
  get current() { return this.queue[this.index] || null; },
  playList(ids, start = 0) {
    ids = ids.filter(i => ready(S.byId[i])); if (!ids.length) return;
    this.base = [...ids];
    if (this.shuffle) {
      const first = ids[start]; const rest = ids.filter((_, i) => i !== start);
      this.queue = [first, ...shuffleArr(rest)]; this.index = 0;
    } else { this.queue = [...ids]; this.index = start; }
    this.load(true);
  },
  playNext(id) {
    if (this.index < 0) return this.playList([id]);
    this.queue.splice(this.index + 1, 0, id); this.base.push(id); this.save(); renderQueue();
  },
  enqueue(id) {
    if (this.index < 0) return this.playList([id]);
    this.queue.push(id); this.base.push(id); this.save(); renderQueue();
  },
  remove(id) {
    const cur = this.current;
    this.queue = this.queue.filter(x => x !== id); this.base = this.base.filter(x => x !== id);
    this.index = cur && cur !== id ? this.queue.indexOf(cur) : Math.min(this.index, this.queue.length - 1);
    this.save(); renderQueue();
  },
  load(autoplay, startAt = 0) {
    const s = S.byId[this.current];
    if (!s) return;
    audio.src = `/media/audio/${s.id}`;
    audio.currentTime = startAt;
    this.counted = false;
    if (autoplay) this.play();
    updatePlayerMeta(true);
    markPlaying(); renderQueue(); this.save();
  },
  play() { ensureAudioGraph(); this.userStarted = true; audio.play().catch(() => {}); },
  pause() { audio.pause(); },
  toggle() { if (!this.current) { if (currentList.length) this.playList(currentList); return; } audio.paused ? this.play() : this.pause(); },
  next(auto = false) {
    if (!this.queue.length) return;
    if (auto && this.repeat === 'one') { audio.currentTime = 0; return this.play(); }
    if (this.index < this.queue.length - 1) this.index++;
    else if (this.repeat === 'all' || !auto) this.index = 0;
    else { this.pause(); audio.currentTime = 0; return; }
    this.load(true);
  },
  prev() {
    if (audio.currentTime > 3 || this.index <= 0) { audio.currentTime = 0; return this.play(); }
    this.index--; this.load(true);
  },
  jump(i) { this.index = i; this.load(true); },
  setShuffle(v) {
    this.shuffle = v;
    const cur = this.current;
    if (cur) {
      if (v) { this.queue = [cur, ...shuffleArr(this.base.filter(x => x !== cur))]; this.index = 0; }
      else { this.queue = [...this.base]; this.index = Math.max(0, this.queue.indexOf(cur)); }
    }
    $$('#pShuffle, [data-act="shuffle"]').forEach(b => b.classList.toggle('on', v));
    this.save(); renderQueue();
  },
  cycleRepeat() {
    this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat];
    $$('#pRepeat, .np [data-act="repeat"]').forEach(b => { b.classList.toggle('on', this.repeat !== 'off'); b.innerHTML = icon(this.repeat === 'one' ? 'repeatOne' : 'repeat'); });
    toast({ off: 'Repeat off', all: 'Repeating queue', one: 'Repeating this song' }[this.repeat]);
    this.save();
  },
  save() {
    store.set('player', { base: this.base, queue: this.queue, index: this.index, shuffle: this.shuffle, repeat: this.repeat, t: audio.currentTime || 0 });
  },
  restore() {
    const p = store.get('player', null); if (!p) return;
    Object.assign(this, { base: p.base || [], queue: p.queue || [], index: p.index ?? -1, shuffle: !!p.shuffle, repeat: p.repeat || 'off' });
    this.queue = this.queue.filter(i => S.byId[i]); this.base = this.base.filter(i => S.byId[i]);
    if (this.index >= this.queue.length) this.index = this.queue.length - 1;
    $$('#pShuffle').forEach(b => b.classList.toggle('on', this.shuffle));
    $('#pRepeat').classList.toggle('on', this.repeat !== 'off'); $('#pRepeat').innerHTML = icon(this.repeat === 'one' ? 'repeatOne' : 'repeat');
    if (this.current) this.load(false, p.t || 0);
  },
};
function shuffleArr(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// controls
$('#pPlay').onclick = () => Player.toggle();
$('#pNext').onclick = () => Player.next();
$('#pPrev').onclick = () => Player.prev();
$('#pShuffle').onclick = () => Player.setShuffle(!Player.shuffle);
$('#pRepeat').onclick = () => Player.cycleRepeat();
$('#pLike').onclick = () => Player.current && toggleLike(Player.current, $('#pLike'));
$('#pArt').onclick = () => Player.current && openNP();
$$('.np [data-act]').forEach(b => b.onclick = () => ({ play: () => Player.toggle(), next: () => Player.next(), prev: () => Player.prev(), shuffle: () => Player.setShuffle(!Player.shuffle), repeat: () => Player.cycleRepeat() })[b.dataset.act]());

const seek = makeRange($('#pSeek'), { onInput: f => { $('#pCur').textContent = fmt(f * (audio.duration || 0)); }, onCommit: f => { if (audio.duration) audio.currentTime = f * audio.duration; } });
const npSeek = makeRange($('#npSeek'), { onInput: f => { $('.np-cur').textContent = fmt(f * (audio.duration || 0)); }, onCommit: f => { if (audio.duration) audio.currentTime = f * audio.duration; } });
const vol = makeRange($('#pVol'), { onInput: f => setVolume(f), onCommit: f => setVolume(f) });
function setVolume(v, muted = false) {
  audio.volume = v * v; audio.muted = muted;  // perceptual curve
  vol.set(muted ? 0 : v);
  $('#pMute').innerHTML = icon(muted || v === 0 ? 'mute' : v < .5 ? 'volumeLow' : 'volume');
  store.set('vol', { v, muted });
}
$('#pMute').onclick = () => { const s = store.get('vol', { v: .8 }); setVolume(s.v || .8, !audio.muted); };
{ const s = store.get('vol', { v: .8, muted: false }); setVolume(s.v, s.muted); }

audio.addEventListener('play', syncPlayState);
audio.addEventListener('pause', syncPlayState);
audio.addEventListener('ended', () => Player.next(true));
const heard = { id: null, acc: 0, last: 0 };
function flushHeard() {
  if (heard.id && heard.acc >= 1) {
    const body = new Blob([JSON.stringify({ id: heard.id, seconds: Math.round(heard.acc * 10) / 10 })], { type: 'application/json' });
    navigator.sendBeacon('/api/listen', body);
  }
  heard.acc = 0;
}
audio.addEventListener('timeupdate', () => {
  const t = audio.currentTime, id = Player.current;
  if (id !== heard.id) { flushHeard(); heard.id = id; heard.last = t; return; }
  const dt = t - heard.last; heard.last = t;
  if (!audio.paused && dt > 0 && dt < 2) heard.acc += dt;    // skips and seeks don't count
  if (heard.acc >= 30) flushHeard();
});
audio.addEventListener('pause', flushHeard);
window.addEventListener('pagehide', () => {
  flushHeard();
  if (!nativeApi()) navigator.sendBeacon('/api/app/bye', new Blob(['{}'], { type: 'application/json' }));   // browser window closed → MuGo quits
});
audio.addEventListener('error', () => { if (Player.current) { toast("Couldn't play this file", { error: true, sub: S.byId[Player.current]?.title }); } });
audio.addEventListener('playing', () => {
  if (!Player.counted && Player.current) { Player.counted = true; api.played(Player.current).catch(() => {}); }
});
function syncPlayState() {
  const playing = !audio.paused;
  $$('#pPlay, .np [data-act="play"]').forEach(b => b.innerHTML = icon(playing ? 'pause' : 'play'));
  document.body.classList.toggle('paused', !playing);
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  if (!nativeApi()) document.title = playing && Player.current ? `${S.byId[Player.current]?.title} · MuGo` : 'MuGo';
  markPlaying();
}
let lastSave = 0;
(function tick() {
  const d = audio.duration || 0, t = audio.currentTime || 0;
  if (!seek.dragging) { seek.set(d ? t / d : 0); $('#pCur').textContent = fmt(t); }
  $('#pDur').textContent = fmt(d || S.byId[Player.current]?.duration || 0);
  if (!$('#np').hidden) {
    if (!npSeek.dragging) { npSeek.set(d ? t / d : 0); $('.np-cur').textContent = fmt(t); }
    $('.np-dur').textContent = fmt(d);
    drawViz();
  }
  if (audio.buffered.length && d) { const b = audio.buffered.end(audio.buffered.length - 1) / d; seek.buf(b); npSeek.buf(b); }
  if (performance.now() - lastSave > 4000) { lastSave = performance.now(); if (Player.current) Player.save(); }
  requestAnimationFrame(tick);
})();

function updatePlayerMeta(changed) {
  const s = S.byId[Player.current];
  const img = $('#pArt img');
  if (!s) { $('#pTitle').textContent = 'Nothing playing'; $('#pArtist').textContent = 'Pick a song to start'; img.removeAttribute('src'); return; }
  if (changed) { const t = $('#pTitle'); t.classList.remove('anim'); void t.offsetWidth; t.classList.add('anim'); }
  $('#pTitle').textContent = s.title; $('#pArtist').textContent = s.artist || 'Unknown artist';
  if (s.thumb) { if (img.getAttribute('src') !== thumb(s)) img.src = thumb(s); } else img.removeAttribute('src');
  $('#pLike').classList.toggle('on', !!s.liked); $('#pLike').innerHTML = icon(s.liked ? 'heartFill' : 'heart');
  $('.np-title').textContent = s.title; $('.np-artist').textContent = s.artist || 'Unknown artist';
  if (s.thumb) { $('.np-art').src = thumb(s); $('.np-bg img').src = thumb(s); }
  if (changed) {
    pushStatus();
    window.DJ?.onSong(s);
    if (s.thumb) extractColor(thumb(s)); else setDyn([226, 53, 43], [226, 53, 43]);
    toneFromCover();
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist || '', album: 'MuGo',
        artwork: s.thumb ? [{ src: location.origin + thumb(s), sizes: '512x512', type: 'image/jpeg' }] : [] });
    }
    if (!$('#np').hidden) { const a = $('.np-art'); a.style.animation = 'none'; void a.offsetWidth; a.style.animation = ''; }
  }
}
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => Player.play());
  ms.setActionHandler('pause', () => Player.pause());
  ms.setActionHandler('nexttrack', () => Player.next());
  ms.setActionHandler('previoustrack', () => Player.prev());
  try { ms.setActionHandler('seekto', d => { audio.currentTime = d.seekTime; }); } catch {}
}
function markPlaying() {
  const cur = Player.current, playing = !audio.paused;
  $$('#view [data-id]').forEach(el => {
    const on = el.dataset.id === cur;
    el.classList.toggle('playing', on);
    const pb = $('.play-btn, .hover-play', el);
    if (pb && (el.classList.contains('card') || el.classList.contains('quick-item') || el.classList.contains('song'))) pb.innerHTML = icon(on && playing ? 'pause' : 'play');
  });
}

/* ---------------- colour extraction ---------------- */
function extractColor(src) {
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 24;
      const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24);
      const d = x.getImageData(0, 0, 24, 24).data;
      let best = null, second = null;
      const buckets = {};
      for (let i = 0; i < d.length; i += 4) {
        const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
        const max = Math.max(r, g, b), min = Math.min(r, g, b), sat = max ? (max - min) / max : 0;
        if (max < 40) continue;
        const k = `${r >> 5},${g >> 5},${b >> 5}`;
        const w = 0.25 + sat * sat * 2 + max / 255 * .5;
        const bk = buckets[k] ||= { r: 0, g: 0, b: 0, n: 0, w: 0 };
        bk.r += r; bk.g += g; bk.b += b; bk.n++; bk.w += w;
      }
      const sorted = Object.values(buckets).sort((a, b) => b.w - a.w);
      best = sorted[0]; second = sorted.find(b => Math.abs(b.r / b.n - best.r / best.n) + Math.abs(b.g / b.n - best.g / best.n) + Math.abs(b.b / b.n - best.b / best.n) > 90) || sorted[1] || best;
      const norm = b => boost([b.r / b.n, b.g / b.n, b.b / b.n]);
      if (best) setDyn(norm(best), norm(second));
    } catch {}
  };
  img.src = src;
}
function boost([r, g, b]) {  // keep the artwork's hue, but make it a clean tone that reads on the dark UI
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0, sat = 0;
  if (d) {
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    sat = d / (1 - Math.abs(max + min - 1));
  }
  h = (h * 60 + 360) % 360;
  sat = sat < .12 ? sat : Math.min(.9, Math.max(.62, sat));   // greys stay grey
  const l = .68, c = (1 - Math.abs(2 * l - 1)) * sat, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [R, G, B] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [R, G, B].map(v => Math.round((v + m) * 255));
}
function setDyn(a, b) {
  document.documentElement.style.setProperty('--dyn', a.join(','));
  document.documentElement.style.setProperty('--dyn2', b.join(','));
}

/* ---------------- visualizer ---------------- */
let actx, analyser, freq, beatAn, beatBins;
function ensureAudioGraph() {
  if (actx) { if (actx.state === 'suspended') actx.resume(); return; }
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });  // bigger buffers = no crackles
    const src = actx.createMediaElementSource(audio);
    analyser = actx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = .8;
    src.connect(analyser); analyser.connect(actx.destination);
    freq = new Uint8Array(analyser.frequencyBinCount);
    // separate fine-grained, unsmoothed analyser for beat (kick drum) detection
    beatAn = actx.createAnalyser(); beatAn.fftSize = 2048; beatAn.smoothingTimeConstant = 0;
    src.connect(beatAn);
    beatBins = new Float32Array(beatAn.frequencyBinCount);
  } catch (e) { console.warn('visualizer disabled', e); }
}
const viz = $('#npViz'); const vctx = viz.getContext('2d');
/** Now Playing's moving picture of the sound; click it for the next look */
const LOOKS = ['bars', 'wave', 'mirror', 'dots', 'comets'];
let look = store.get('vizLook', 'bars'), comets = [], wavePts = null;
viz.onclick = () => { look = LOOKS[(LOOKS.indexOf(look) + 1) % LOOKS.length]; store.set('vizLook', look); };
function drawViz() {
  const dpr = devicePixelRatio || 1, w = viz.clientWidth, h = viz.clientHeight;
  if (viz.width !== Math.round(w * dpr) || viz.height !== Math.round(h * dpr)) { viz.width = Math.round(w * dpr); viz.height = Math.round(h * dpr); }
  vctx.setTransform(dpr, 0, 0, dpr, 0, 0); vctx.clearRect(0, 0, w, h);
  const step = look === 'dots' ? 11 : 7, bars = Math.floor(w / step), t = performance.now();
  let bass = 0;
  if (analyser) analyser.getByteFrequencyData(freq);
  const [r, g, b] = getComputedStyle(document.documentElement).getPropertyValue('--dyn').split(',').map(Number), rgb = a => `rgba(${r},${g},${b},${a})`;
  const lv = i => { const v = freq ? freq[Math.floor(Math.pow(i / bars, 1.6) * freq.length * .85)] / 255 : 0; return audio.paused ? .04 + .03 * Math.sin(t / 600 + i / 3) : v; };
  const vals = Array.from({ length: bars }, (_, i) => lv(i));
  for (let i = 0; i < bars / 8; i++) bass += vals[i];
  vctx.fillStyle = vctx.strokeStyle = rgb(1);
  const bar = (x, y, bw, bh) => { vctx.beginPath(); vctx.roundRect(x, y, bw, Math.max(bw, bh), bw / 2); vctx.fill(); };
  if (look === 'bars') vals.forEach((v, i) => bar(i * step, (h - Math.max(3, v * h)) / 2, 4, v * h));
  else if (look === 'mirror') vals.forEach((v, i) => { const x = i * step / 2; vctx.fillStyle = rgb(.45 + .55 * v); bar(w / 2 + x, h - Math.max(3, v * h), 2.5, v * h); bar(w / 2 - x - 2.5, h - Math.max(3, v * h), 2.5, v * h); });
  else if (look === 'dots') vals.forEach((v, i) => { const n = Math.floor(h / 9); for (let k = 0; k < n; k++) { vctx.fillStyle = rgb(k / n < v ? 1 - k / n * .35 : .13); vctx.beginPath(); vctx.arc(i * step + 4, h - 4 - k * 9, 2.6, 0, 7); vctx.fill(); } });
  else if (look === 'wave') {
    if (analyser && !audio.paused) { wavePts ||= new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(wavePts); }
    const n = 96; vctx.lineWidth = 3; vctx.lineCap = 'round'; vctx.beginPath();
    for (let i = 0; i <= n; i++) { const y = wavePts && !audio.paused ? (wavePts[Math.floor(i / n * 200)] - 128) / 128 : .05 * Math.sin(t / 500 + i / 6), e = Math.sin(i / n * Math.PI); vctx.lineTo(i / n * w, h / 2 + Math.tanh(y * 2.2) * e * h * .46); }
    vctx.stroke();
  } else {                                                    // comets: each hit throws sparks across
    const hit = bass / Math.max(1, bars / 8);
    if (!audio.paused && comets.length < 70) for (let k = 0; k < hit * 2.4; k++) comets.push({ x: 0, y: h * Math.random(), v: 1.6 + 5 * hit * Math.random(), s: 1 + 2.4 * Math.random(), l: 1 });
    comets = comets.filter(c => (c.x += c.v, c.l -= c.v / w, c.l > 0));
    for (const c of comets) { vctx.strokeStyle = rgb(Math.min(1, c.l * 1.6)); vctx.lineWidth = c.s; vctx.lineCap = 'round'; vctx.beginPath(); vctx.moveTo(c.x, c.y); vctx.lineTo(c.x - c.v * 9, c.y); vctx.stroke(); }
    if (audio.paused) { vctx.fillStyle = rgb(.35); for (let i = 0; i < 24; i++) bar(i / 24 * w, h / 2 + 5 * Math.sin(t / 700 + i), 4, 4); }
  }
  bass /= Math.max(1, bars / 8);
  // one smooth value for each thing that moves: up quickly, down slowly, never a jump between two formulas
  const ease = (k, to, up, down) => { const v = drawViz[k] ?? to; return drawViz[k] = v + (to - v) * (to > v ? up : down); };
  const b1 = ease('bass', audio.paused ? 0 : bass, .3, .09), fl = ease('flash', shake.on && shakeCfg.flash ? shake.flash : 0, .45, .1);
  const glow = $('.np-glow'); glow.style.transform = `scale(${(1 + b1 * .14).toFixed(4)})`; glow.style.opacity = Math.min(.85, .3 + b1 * .22 + fl * .33).toFixed(3);
  $('.np-art').style.transform = `scale(${(1 + b1 * .025).toFixed(4)})`;
  shakeFrame();
}

/* ---------------- aggressive shakes ---------------- */
/** Cover shakes settings: how hard, what it reacts to, how it moves, beat flash, whole-screen shake */
const SHAKE_DEF = { power: 1, drive: 'beats+', style: 'shake', flash: true, screen: true };
const shakeCfg = { ...SHAKE_DEF, ...store.get('shakeCfg', {}) };
const shake = {
  flash: 0,
  on: store.get('shakes', false), kickHist: [], fluxHist: [], prevMag: null, lastKick: 0, lastHit: 0, lastT: 0,
  loud: 0, x: 0, y: 0, r: 0, z: 0, vx: 0, vy: 0, vr: 0, vz: 0,
};
/** Spectrum in linear magnitudes from the fine-grained analyser. */
function beatSpectrum() {
  beatAn.getFloatFrequencyData(beatBins);
  return { hz: actx.sampleRate / beatAn.fftSize, mag: i => Math.pow(10, beatBins[i] / 20) };
}
/** onset test: value jumps well above its recent history */
function onset(hist, v, len, k, floor) {
  hist.push(v); if (hist.length > len) hist.shift();
  if (hist.length < len / 2) return 0;
  const avg = hist.reduce((a, b) => a + b, 0) / hist.length;
  const sd = Math.sqrt(hist.reduce((a, b) => a + (b - avg) ** 2, 0) / hist.length);
  const thr = avg + Math.max(sd * k, avg * .3);
  return v > thr && v > floor ? Math.min(1, (v - thr) / (thr + 1e-6) + .35) : 0;
}
/** Screen shake moves the picture and the words. Glass stays still: moving it means bending the page behind it
    again on every frame, which flickers. */
function moveScreen(x, y) {
  const v = x || y ? `${x.toFixed(2)}px ${y.toFixed(2)}px` : ''; if (moveScreen.v === v) return; moveScreen.v = v;
  for (const e of $$('.np-art-wrap, .np-title, .np-artist, .np-viz')) e.style.translate = v;
}
function shakeFrame() {
  const wrap = $('.np-art-wrap');
  if (!shake.on || !beatAn || (audio.paused && Math.abs(shake.x) + Math.abs(shake.vx) < .05)) {
    wrap.style.transform = ''; moveScreen(0, 0);
    Object.assign(shake, { x: 0, y: 0, r: 0, z: 0, vx: 0, vy: 0, vr: 0, vz: 0 });
    return;
  }
  const now = performance.now(), dt = Math.min(.05, (now - (shake.lastT || now)) / 1000) || 1 / 60;
  shake.lastT = now;
  const { hz, mag } = beatSpectrum();
  const playing = !audio.paused;

  if (playing) {
    // 1) kick drum: energy jump in ~40–130 Hz → big punch
    const lo = Math.max(1, Math.floor(40 / hz)), hi = Math.ceil(130 / hz);
    let kick = 0; for (let i = lo; i <= hi; i++) kick += mag(i); kick /= hi - lo + 1;
    const k = now - shake.lastKick > 200 ? onset(shake.kickHist, kick, 42, 1.4, .004) : (onset(shake.kickHist, kick, 42, 99, 9), 0);
    // 2) snares / claps / hats: spectral flux in ~1.5–9 kHz → smaller hits
    const a = Math.floor(1500 / hz), b = Math.ceil(9000 / hz);
    let flux = 0, loud = 0;
    const mags = new Float32Array(b - a + 1);
    for (let i = a; i <= b; i++) { const m = mag(i); mags[i - a] = m; if (shake.prevMag) flux += Math.max(0, m - shake.prevMag[i - a]); loud += m; }
    shake.prevMag = mags;
    const nflux = flux / (loud + 1e-9);   // flux relative to how loud the band is: ignores tiny wobbles in steady sounds
    const bandOn = loud / (b - a + 1) > 1e-5;  // the snare/hat band must actually contain sound (≈ -100 dB per bin)
    const hit = bandOn && now - shake.lastHit > 110 ? onset(shake.fluxHist, nflux, 30, 1.8, .12) : (onset(shake.fluxHist, nflux, 30, 99, 9), 0);
    // 3) overall loudness → continuous sway
    let all = 0; for (let i = 0; i < freq.length; i++) all += freq[i]; all /= freq.length * 255;
    shake.loud += (all - shake.loud) * .08;

    const kickImpulse = (power, size) => {
      const ang = Math.random() * Math.PI * 2;
      shake.vx += Math.cos(ang) * power * size * 520; shake.vy += Math.sin(ang) * power * size * 400;
      shake.vr += (Math.random() < .5 ? -1 : 1) * power * size * 95; shake.vz += power * size * 1.6;
    };
    const P = shakeCfg.power;
    if (k) { shake.lastKick = now; kickImpulse(k, P); shake.flash = Math.max(shake.flash, .6 + .4 * k); }
    if (hit && !k && shakeCfg.drive !== 'beats') { shake.lastHit = now; kickImpulse(hit, .35 * P); shake.flash = Math.max(shake.flash, .35 * hit); }
  }

  // smooth sway that grows with loudness (layered sines = organic, never repeats exactly)
  const sway = shakeCfg.drive === 'beats' ? 0 : shakeCfg.drive === 'all' ? 2.2 : 1;
  const t = now / 1000, L = playing ? Math.max(0, shake.loud - .08) * 1.6 * sway * shakeCfg.power : 0;
  const tx = (Math.sin(t * 1.3) + .6 * Math.sin(t * 2.7 + 1.3)) * L * 7;
  const ty = (Math.sin(t * 1.1 + 2) + .6 * Math.sin(t * 2.3 + .4)) * L * 5;
  const tr = Math.sin(t * .9 + .7) * L * 1.4;

  // damped springs toward the sway target: punches overshoot slightly and settle (~0.35 s)
  const K = 210, C = 15, KZ = 260, CZ = 20;
  shake.vx += (-K * (shake.x - tx) - C * shake.vx) * dt; shake.x += shake.vx * dt;
  shake.vy += (-K * (shake.y - ty) - C * shake.vy) * dt; shake.y += shake.vy * dt;
  shake.vr += (-K * (shake.r - tr) - C * shake.vr) * dt; shake.r += shake.vr * dt;
  shake.vz += (-KZ * shake.z - CZ * shake.vz) * dt; shake.z += shake.vz * dt;
  const cl = (v, m) => Math.max(-m, Math.min(m, v));
  const P = Math.max(.3, shakeCfg.power);
  const x = cl(shake.x, 18 * P), y = cl(shake.y, 14 * P), r = cl(shake.r, 3 * P), z = cl(shake.z, .07 * P);
  const f = n => n.toFixed(3);
  wrap.style.transform = {
    shake: `translate(${f(x)}px, ${f(y)}px) rotate(${f(r)}deg) scale(${f(1 + z)})`,
    bounce: `translateY(${f(-Math.abs(y) * .7)}px) scale(${f(1 + z * 2.2 + Math.abs(x) / 160)})`,
    tilt: `perspective(900px) rotateX(${f(y * .9)}deg) rotateY(${f(-x * 1.1)}deg) scale(${f(1 + z)})`,
    wobble: `rotate(${f(r * 2.2)}deg) skew(${f(x * .3)}deg, ${f(y * .25)}deg) scale(${f(1 + z)})`,
  }[shakeCfg.style] || '';
  if (shakeCfg.screen) moveScreen(x * .12, y * .12); else moveScreen(0, 0);
  shake.flash *= .88;
}
function setShakes(v) {
  shake.on = v; store.set('shakes', v);
  $('#shakeToggle').classList.toggle('on', v); $('#np').classList.toggle('shaking', v);
}
$('#shakeToggle').onclick = () => { setShakes(!shake.on); toast(shake.on ? 'Cover shakes on 💥' : 'Cover shakes off', { sub: shake.on ? 'Customise them in ⚙ Settings' : '' }); };
setShakes(shake.on);

/* ---------------- mini player ---------------- */
const nativeApi = () => window.pywebview && window.pywebview.api;
window.MuGoRemote = {
  state() {
    const s = S.byId[Player.current]; if (!s) return null;
    return { id: s.id, title: s.title, artist: s.artist || '', thumb: s.thumb ? location.origin + thumb(s) : '',
      playing: !audio.paused, t: audio.currentTime || 0, d: audio.duration || s.duration || 0, liked: !!s.liked,
      ac: ['--ac', '--on-ac'].map(k => getComputedStyle(document.documentElement).getPropertyValue(k).trim()) };
  },
  cmd(c) {
    if (c === 'toggle') Player.toggle();
    else if (c === 'next') Player.next();
    else if (c === 'prev') Player.prev();
    else if (c === 'like' && Player.current) toggleLike(Player.current);
    else if (c.startsWith('seek:') && audio.duration) audio.currentTime = Math.max(0, Math.min(1, +c.slice(5))) * audio.duration;
  },
  miniEnabled: () => store.get('miniPlayer', true),
};
// The desktop app itself watches which window is in front and shows the mini player when you're
// away; the page only tells it whether a song is loaded and whether the mini player is wanted.
let pickingFile = false;
function pushStatus() { const n = nativeApi(); if (n) n.status(!!Player.current, store.get('miniPlayer', true), store.get('trayOnClose', false)); }
window.addEventListener('pywebviewready', pushStatus);
setInterval(pushStatus, 4000);
let pipWin = null;
async function openMini() {
  const n = nativeApi();
  if (n) return n.mini_show();
  if (!('documentPictureInPicture' in window)) return toast('Your browser has no pop-out player', { error: true, sub: 'The MuGo app (MuGo-Setup.exe) has a mini player built in' });
  if (pipWin) return pipWin.focus();
  pipWin = await documentPictureInPicture.requestWindow({ width: 384, height: 96 });
  const link = pipWin.document.createElement('link'); link.rel = 'stylesheet'; link.href = location.origin + '/static/mini.css';
  pipWin.document.head.appendChild(link);
  const gl = pipWin.document.createElement('script'); gl.src = location.origin + '/static/glass.js'; gl.onload = () => pipWin.eval('Glass.start()'); pipWin.document.head.appendChild(gl);
  const m = MiniPlayer.mount(pipWin.document, {
    state: async () => MuGoRemote.state(),
    cmd: async c => { MuGoRemote.cmd(c); return MuGoRemote.state(); },
    close: () => pipWin.close(),
    open: () => { window.focus(); pipWin.close(); },
  });
  pipWin.addEventListener('pagehide', () => { m.stop(); pipWin = null; });
}
$('#pMini').onclick = openMini;

/* ---------------- settings ---------------- */
const fmtBytes = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? Math.round(b / 1e6) + ' MB' : Math.round(b / 1e3) + ' KB';
async function openSettings(scrollTo) {
  let info = null, phone = null; try { [info, phone] = await Promise.all([req('GET', '/api/storage'), req('GET', '/api/phone').catch(() => null)]); } catch {}
  const row = (title, sub, ctl, cls = '') => `<div class="opt-row ${cls}"><div><b>${title}</b><small>${sub}</small></div>${ctl}</div>`;
  const toggle = (k, on) => `<button class="switch-btn ${on ? 'on' : ''}" data-set="${k}" role="switch" aria-checked="${on}"><i></i></button>`;
  const seg = (k, opts) => `<div class="seg-toggle" data-seg="${k}">${opts.map(([v, l]) => `<button data-v="${v}" class="${shakeCfg[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  modalEl.innerHTML = `<div class="modal settings"><div class="set-head"><h3>Settings</h3><button class="icon-btn" data-x title="Close">${icon('close')}</button></div>
    <div class="set-body">
    <h4 class="set-h">Look</h4><div class="set-group">
    ${row('Appearance', 'Auto follows Windows', `<div class="seg-toggle" data-pref="theme">${[['dark', 'Dark'], ['light', 'Light'], ['auto', 'Auto']].map(([v, l]) => `<button data-v="${v}" class="${store.get('theme', 'dark') === v ? 'on' : ''}">${l}</button>`).join('')}</div>`)}
    ${row('Colour', 'The last one follows the cover of the song that is playing', `<div class="tones" data-pref="tone">${[['ember', 'Black and red', '#e2352b', '#150c0b'], ['mango', 'Mango', '#ffb01f', '#16241c'], ['lagoon', 'Lagoon', '#17b5a4', '#0d1d20'], ['cobalt', 'Cobalt', '#2f6fed', '#0f1830'], ['orchid', 'Orchid', '#c13fc4', '#231028'], ['cover', 'From the cover', '', '']].map(([v, l, a, b]) => `<button class="tone ${store.get('tone', 'ember') === v ? 'on' : ''}" data-v="${v}" title="${l}" aria-label="${l}" style="--a:${a};--b:${b}"></button>`).join('')}</div>`)}
    ${row('Glass', 'Panels bend and tint what is behind them. Turn it off on a slow computer', toggle('glass', store.get('glass', true)))}
    </div><h4 class="set-h">Playback</h4><div class="set-group">
    ${row('Keep playing after closing', 'Closing the window keeps the music going in the tray. Off = closing quits MuGo completely', toggle('trayOnClose', store.get('trayOnClose', false)))}
    ${row('Mini player', 'A small player in the corner when MuGo is minimised or behind another app', toggle('miniPlayer', store.get('miniPlayer', true)))}
    </div><h4 class="set-h" id="setPhone">Phone sync</h4><div class="set-group">
    ${row('Sync to your Android phone', 'Shares your library on your home Wi-Fi so the MuGo phone app can copy every song for offline listening. Only devices with the pairing code can connect', toggle('phoneSync', !!phone?.enabled))}
    <div id="phoneBox"></div>
    </div><h4 class="set-h">Extras</h4><div class="set-group">
    ${row('Startup animation', 'The MuGo intro when the app opens', toggle('introAnim', store.get('introAnim', true)))}
    ${row('DJ hall show', '16D songs play a live stage show: DJ, lights, speakers and a crowd', toggle('djShow', store.get('djShow', true)))}
    </div><h4 class="set-h" id="setShakes">Cover shakes</h4><div class="set-group">
    ${row('Cover shakes', 'In full-screen Now Playing, the artwork moves with the music (or press X there)', toggle('shakes', shake.on))}
    <div class="shake-opts ${shake.on ? '' : 'dim'}">
      ${row('Intensity', 'From a gentle nudge to wild', `<div class="sp-slider"><span class="sel-label">soft</span><input type="range" min="0.3" max="2" step="0.05" value="${shakeCfg.power}" data-cfg="power"><span class="sel-label">wild</span></div>`)}
      ${row('Reacts to', 'What makes it move', seg('drive', [['beats', 'Kick drums'], ['beats+', 'Beats + snares'], ['all', 'Everything']]))}
      ${row('Style', 'How it moves', seg('style', [['shake', 'Shake'], ['bounce', 'Bounce'], ['tilt', 'Tilt'], ['wobble', 'Wobble']]))}
      ${row('Beat flash', 'The glow behind the artwork flashes on hits', toggle('flash', shakeCfg.flash))}
      ${row('Screen shake', 'The whole view moves a little on big hits', toggle('screen', shakeCfg.screen))}
      ${row('Try it', 'Opens full-screen Now Playing', `<button class="btn" data-set="tryShakes">${icon('bolt')}<span>Open</span></button>`)}
    </div>
    </div><h4 class="set-h">Storage</h4><div class="set-group">
    ${info ? row('Your library', `${info.songs} songs · music ${fmtBytes(info.audio)} · videos ${fmtBytes(info.videos || 0)} · covers ${fmtBytes(info.thumbs)} · temporary files ${fmtBytes(info.cache)}`,
      `<button class="btn" data-set="clean">${icon('trash')}<span>Clean up</span></button>`) : ''}
    ${row('Library folder', esc(info?.path || ''), `<button class="btn" data-set="folder">${icon('folder')}<span>Open</span></button>`)}
    </div></div></div>`;
  modalEl.hidden = false;
  phoneBox(phone);
  if (scrollTo) modalEl.querySelector('#' + scrollTo)?.scrollIntoView();
  const saveCfg = () => { store.set('shakeCfg', shakeCfg); };
  modalEl.oninput = e => { const k = e.target.dataset.cfg; if (k) { shakeCfg[k] = +e.target.value; saveCfg(); } };
  modalEl.onclick = async e => {
    const b = e.target.closest('[data-set], [data-x], [data-seg] button, [data-pref] button');
    if (e.target === modalEl || b?.hasAttribute('data-x')) { modalEl.hidden = true; return; }
    if (!b) return;
    if (b.parentElement?.dataset.pref) { store.set(b.parentElement.dataset.pref, b.dataset.v); applyTheme(); b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return; }
    if (b.parentElement?.dataset.seg) { const k = b.parentElement.dataset.seg; shakeCfg[k] = b.dataset.v; saveCfg(); b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); return; }
    const k = b.dataset.set, flip = (key, def) => { const v = !store.get(key, def); store.set(key, v); b.classList.toggle('on', v); return v; };
    if (k === 'trayOnClose') { const v = flip('trayOnClose', false); pushStatus(); toast(v ? 'Closing keeps the music playing' : 'Closing quits MuGo', { sub: v ? 'Quit from the tray icon (near the clock)' : '' }); }
    if (k === 'miniPlayer') { const v = flip('miniPlayer', true); pushStatus(); toast(v ? 'Mini player on' : 'Mini player off'); }
    if (k === 'phoneSync') { const on = !b.classList.contains('on'); b.classList.toggle('on', on); const ph = await req('POST', '/api/phone', { enabled: on }); phoneBox(ph);
      if (on && ph.firewall === false) { toast('Letting your phone through Windows Firewall', { sub: 'Click Yes on the Windows prompt' }); phoneBox(await req('POST', '/api/phone', { fixFirewall: true })); } }
    if (k === 'fixFw') { b.disabled = true; toast('Letting your phone through Windows Firewall', { sub: 'Click Yes on the Windows prompt' }); const ph = await req('POST', '/api/phone', { fixFirewall: true }); phoneBox(ph); toast(ph.fwError ? ph.fwError : 'Done. Try connecting from the phone again', ph.fwError ? { error: true } : {}); }
    if (k === 'newCode') { if (confirm('Make a new pairing code? Phones paired with the old code will need to pair again.')) phoneBox(await req('POST', '/api/phone', { newCode: true })); }
    if (k === 'copyAddr') { navigator.clipboard?.writeText(b.dataset.v); toast('Copied'); }
    if (k === 'glass') { Glass.set(flip('glass', true)); return; }
    if (k === 'introAnim') { const v = flip('introAnim', true); toast(v ? 'Startup animation on' : 'Startup animation off'); }
    if (k === 'djShow') { const v = flip('djShow', true); toast(v ? 'DJ hall show on' : 'DJ hall show off'); }
    if (k === 'shakes') { setShakes(!shake.on); b.classList.toggle('on', shake.on); modalEl.querySelector('.shake-opts').classList.toggle('dim', !shake.on); }
    if (k === 'flash' || k === 'screen') { shakeCfg[k] = !shakeCfg[k]; saveCfg(); b.classList.toggle('on', shakeCfg[k]); }
    if (k === 'tryShakes') { modalEl.hidden = true; if (!shake.on) setShakes(true); if (Player.current) openNP(); else toast('Play a song first'); }
    if (k === 'clean') { const r = await req('POST', '/api/storage/clean'); toast('Cleaned up', { sub: `Temporary files: ${fmtBytes(r.cache)}` }); openSettings(); }
    if (k === 'folder') req('POST', '/api/storage/open').catch(() => toast('Could not open the folder', { error: true }));
  };
}
/** the Phone sync panel in Settings: address, pairing code and a QR code to scan */
function phoneBox(ph) {
  const el = modalEl.querySelector('#phoneBox'); if (!el) return;
  if (!ph || !ph.enabled) { el.innerHTML = ph?.error ? `<p class="phone-err">${esc(ph.error)}</p>` : ''; return; }
  el.innerHTML = `<div class="phone-box">
    <div class="phone-qr">${ph.qr || ''}</div>
    <div class="phone-info">
      <ol><li>Install <b>MuGo for Android</b> (<a href="https://github.com/froodyofficial-maker/MuGo/releases/latest/download/MuGo-Android.apk" target="_blank">MuGo-Android.apk</a>) on your phone.</li>
        <li>Connect the phone to the same Wi-Fi as this PC.</li><li>In the app, tap <b>Sync</b> and type:</li></ol>
      <div class="phone-kv"><span>PC address</span><b>${esc(ph.address || 'no network found')}</b><button class="icon-btn sm" data-set="copyAddr" data-v="${esc(ph.address)}" title="Copy">${icon('check')}</button></div>
      <div class="phone-kv"><span>Pairing code</span><b class="code">${esc(ph.code)}</b><button class="icon-btn sm" data-set="newCode" title="Make a new pairing code">${icon('refresh')}</button></div>
      ${(ph.ips || []).length > 1 ? `<small>Not connecting? Also try ${ph.ips.slice(1).map(ip => `<b>${esc(ip)}:${ph.port}</b>`).join(', ')}</small>` : ''}
      <small>No app? Scan the QR code with the phone's camera to use MuGo in the phone's browser while on this Wi-Fi.</small>
    </div></div>
    ${phoneStatus(ph)}`;
  clearTimeout(phoneBox.t);
  phoneBox.t = setTimeout(async () => { if (modalEl.querySelector('#phoneBox') && !modalEl.hidden) { try { phoneBox(await req('GET', '/api/phone')); } catch {} } }, 4000);
}
function phoneStatus(ph) {
  const seen = ph.seen, at = seen && new Date(seen.t * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const line = seen ? (seen.ok
      ? `<div class="ps ok">${icon('check')}<span><b>Your phone connected</b> at ${at} from ${esc(seen.ip)}. Everything works.</span></div>`
      : `<div class="ps warn">${icon('alert')}<span><b>A phone reached this PC at ${at}, but with the wrong pairing code.</b> Type the code above exactly (the dash is optional).</span></div>`)
    : `<div class="ps">${icon('wifi')}<span><b>No phone has reached this PC yet.</b> If the phone app says it can't connect, the connection is being blocked before it gets to MuGo: usually Windows Firewall, or the phone is on mobile data or a guest Wi-Fi.</span></div>`;
  const fw = ph.firewall === false
    ? `<div class="ps warn">${icon('alert')}<span><b>Windows Firewall may block your phone.</b> Windows will ask for permission once.</span><button class="btn sm grad" data-set="fixFw">${icon('check')}<span>Fix connection</span></button></div>`
    : ph.firewall ? `<div class="ps ok">${icon('check')}<span>Allowed through Windows Firewall</span><button class="btn sm" data-set="fixFw" title="Run the firewall fix again">${icon('refresh')}<span>Redo</span></button></div>` : '';
  return `<div class="phone-status">${line}${fw}${ph.fwError ? `<div class="ps warn">${icon('alert')}<span>${esc(ph.fwError)}</span></div>` : ''}</div>`;
}
$('#settingsBtn').onclick = () => openSettings();

/* ---------------- import music files from this computer ---------------- */
const MEDIA_EXT = /\.(mp3|m4a|aac|wav|flac|ogg|oga|opus|webm|mp4|m4v|mov|mkv|avi|wma|aiff?|ape|wv|alac|3gp|amr)$/i;
const isMedia = f => f.type.startsWith('audio/') || f.type.startsWith('video/') || MEDIA_EXT.test(f.name);
async function importFiles(files) {
  files = [...files].filter(isMedia);
  if (!files.length) return toast('Those aren\'t music files', { error: true, sub: 'MP3, M4A, WAV, FLAC, OGG, OPUS, or videos (the audio is kept)' });
  const fd = new FormData(); files.forEach(f => fd.append('files', f, f.name));
  toast(`Adding ${files.length} file${files.length === 1 ? '' : 's'}…`, { sub: 'Reading titles, artists and cover art' });
  try {
    const r = await fetch('/api/import', { method: 'POST', body: fd }); const j = await r.json();
    if (!r.ok) throw new Error(j.error || 'Import failed');
    if (j.skipped.length) toast(`Skipped ${j.skipped.length} file${j.skipped.length === 1 ? '' : 's'}`, { error: true, sub: j.skipped.slice(0, 3).join(', ') });
    refresh(true);
  } catch (e) { toast(e.message, { error: true }); }
}
const importInput = $('#importInput');
$('#importBtn').onclick = () => { pickingFile = true; importInput.value = ''; importInput.click(); };
importInput.onchange = () => importInput.files.length && importFiles(importInput.files);

/* ---------------- custom cover images ---------------- */
const coverInput = $('#coverInput');
let coverFor = null;
function pickCover(id) { coverFor = id; coverInput.value = ''; pickingFile = true; coverInput.click(); }
coverInput.onchange = () => { if (coverFor && coverInput.files[0]) uploadCover(coverFor, coverInput.files[0]); };
async function uploadCover(id, file) {
  if (!file.type.startsWith('image/')) return toast('Please choose an image file', { error: true });
  if (file.size > 24 * 1024 * 1024) return toast('That image is too big (max 24 MB)', { error: true });
  const fd = new FormData(); fd.append('image', file);
  try {
    const r = await fetch(`/api/songs/${id}/thumb`, { method: 'POST', body: fd });
    const song = await r.json();
    if (!r.ok) throw new Error(song.error || 'Upload failed');
    S.byId[id] = song;
    toast('Cover updated', { img: thumb(song), sub: song.title });
    await refresh(true);
    if (Player.current === id) updatePlayerMeta(true);
  } catch (e) { toast(e.message, { error: true }); }
}
async function resetCover(id) {
  try { const s = await req('DELETE', `/api/songs/${id}/thumb`); toast('Original cover restored', { img: thumb(s), sub: s.title }); await refresh(true); if (Player.current === id) updatePlayerMeta(true); }
  catch (e) { toast(e.message, { error: true }); }
}
// drop an image file onto any song (row or card) or onto the now-playing artwork
const isFileDrag = e => [...(e.dataTransfer?.types || [])].includes('Files');
function coverTarget(e) {
  const el = e.target.closest?.('#view [data-id], .np-art-wrap, #pArt');
  if (!el) return null;
  return { el, id: el.dataset?.id || Player.current };
}
document.addEventListener('dragover', e => {
  if (!isFileDrag(e)) return;
  e.preventDefault();   // music files can be dropped anywhere
  const t = coverTarget(e); $$('.cover-drop').forEach(x => x !== t?.el && x.classList.remove('cover-drop'));
  if (t?.id) { e.preventDefault(); t.el.classList.add('cover-drop'); }
});
document.addEventListener('drop', e => {
  if (!isFileDrag(e)) return;
  const t = coverTarget(e); $$('.cover-drop').forEach(x => x.classList.remove('cover-drop'));
  const media = [...e.dataTransfer.files].filter(isMedia);
  if (media.length) { e.preventDefault(); e.stopPropagation(); $('#dropHint').hidden = true; return importFiles(media); }
  if (!t?.id) return;
  e.preventDefault(); e.stopPropagation();
  const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'));
  if (f) uploadCover(t.id, f); else toast('Drop an image file to use it as the cover', { error: true });
}, true);

/* ---------------- now playing overlay ---------------- */
function openNP() {
  const np = $('#np'); if (!np.hidden) return;
  morph($('#pArt'), () => { np.hidden = false; np.classList.remove('closing'); updatePlayerMeta(false); }, '.np-art');
}
function closeNP() {
  const np = $('#np'); if (np.hidden) return;
  if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) return morph($('.np-art'), () => { np.hidden = true; }, '#pArt');
  np.classList.add('closing'); setTimeout(() => { np.hidden = true; np.classList.remove('closing'); }, 360);
}
$('#npClose').onclick = closeNP;

/* ---------------- queue drawer ---------------- */
$('#pQueueBtn').onclick = () => { const d = $('#queueDrawer'); d.hidden = !d.hidden; $('#pQueueBtn').classList.toggle('on', !d.hidden); renderQueue(); };
$('#queueClose').onclick = () => { $('#queueDrawer').hidden = true; $('#pQueueBtn').classList.remove('on'); };
function renderQueue() {
  const box = $('#queueList'); if ($('#queueDrawer').hidden) return;
  const item = (id, i, cur) => { const s = S.byId[id]; if (!s) return ''; return `<div class="q-item ${cur ? 'current' : ''}" data-qi="${i}"><div class="s-art">${artHTML(s)}</div>
    <div class="s-text"><div class="s-title">${esc(s.title)}</div><div class="s-sub">${esc(s.artist || '')}</div></div>
    ${cur ? '' : `<button class="icon-btn sm" data-qrm="${i}" title="Remove">${icon('close')}</button>`}</div>`; };
  if (!Player.current) { box.innerHTML = `<div class="empty" style="padding:40px 10px"><div class="bubble">${icon('queue')}</div><p>Your queue is empty.</p></div>`; return; }
  const after = Player.queue.slice(Player.index + 1);
  box.innerHTML = `<div class="q-label">Now playing</div>${item(Player.current, Player.index, true)}
    <div class="q-label">Next up · ${after.length}</div>${after.map((id, k) => item(id, Player.index + 1 + k, false)).join('') || '<p style="color:var(--faint);padding:0 12px">Nothing queued.</p>'}`;
}
$('#queueList').addEventListener('click', e => {
  const rm = e.target.closest('[data-qrm]');
  if (rm) { Player.queue.splice(+rm.dataset.qrm, 1); Player.save(); return renderQueue(); }
  const it = e.target.closest('[data-qi]'); if (it) Player.jump(+it.dataset.qi);
});

/* ---------------- keyboard ---------------- */
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === 'Escape' && !modalEl.hidden && modalEl.querySelector('.modal.settings')) { modalEl.hidden = true; return; }
  if (t.closest('input, textarea, [contenteditable="true"]') || !modalEl.hidden) { if (e.key === 'Escape') t.blur?.(); return; }
  if (S.route.name === 'editor' && Studio.onKey?.(e)) return;
  if (e.key === '/') { e.preventDefault(); ($('#ytQ') || addInput).focus(); }
  else if (e.code === 'Space') { e.preventDefault(); Player.toggle(); }
  else if (e.key === 'ArrowRight' && e.shiftKey) Player.next();
  else if (e.key === 'ArrowLeft' && e.shiftKey) Player.prev();
  else if (e.key === 'ArrowRight') audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
  else if (e.key === 'ArrowLeft') audio.currentTime = Math.max(0, audio.currentTime - 5);
  else if (e.key === 'ArrowUp') { e.preventDefault(); const v = Math.min(1, Math.sqrt(audio.volume) + .05); setVolume(v); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); const v = Math.max(0, Math.sqrt(audio.volume) - .05); setVolume(v); }
  else if (e.key.toLowerCase() === 'l' && Player.current) toggleLike(Player.current);
  else if (e.key.toLowerCase() === 's') Player.setShuffle(!Player.shuffle);
  else if (e.key.toLowerCase() === 'r') Player.cycleRepeat();
  else if (e.key.toLowerCase() === 'm') $('#pMute').click();
  else if (e.key.toLowerCase() === 'f' && Player.current) $('#np').hidden ? openNP() : closeNP();
  else if (e.key.toLowerCase() === 'x' && !$('#np').hidden) $('#shakeToggle').click();
  else if (e.key === 'Escape') { if (!$('#np').hidden) closeNP(); hideMenu(); }
});

/* ---------------- boot ---------------- */
hydrateIcons();
Glass.start(); if (!store.get('glass', true)) Glass.set(false);
S.route = parseRoute();
document.body.classList.add('paused');
// the other scripts (Studio, YouTube, Recaps) must be there before the first page is drawn
document.addEventListener('DOMContentLoaded', () => refresh(true).then(() => { Player.restore(); render(true); }));
