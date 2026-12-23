/* =====================================================================
   MuGo for Android: finds songs on YouTube and edits them on the phone
   (find.js, edit.js), and pairs with MuGo on your PC over Wi-Fi to copy its
   songs over. Everything plays offline. What you hear on the phone is sent
   back to the PC on the next sync, for your recaps.
   ===================================================================== */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = t => { t = Math.max(0, Math.floor(t || 0)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const fmtBytes = b => b > 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b > 1e6 ? Math.round(b / 1e6) + ' MB' : Math.round(b / 1e3) + ' KB';
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem('mugo.m.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('mugo.m.' + k, JSON.stringify(v)); } catch {} } };
const I = {
  play: '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.6-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor"/>',
  pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/><rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor"/>',
  next: '<path d="M6 6.5v11a.8.8 0 0 0 1.2.7l8.3-5.5a.8.8 0 0 0 0-1.4L7.2 5.8A.8.8 0 0 0 6 6.5z" fill="currentColor"/><rect x="16.5" y="5.5" width="2.5" height="13" rx="1" fill="currentColor"/>',
  prev: '<path d="M18 6.5v11a.8.8 0 0 1-1.2.7l-8.3-5.5a.8.8 0 0 1 0-1.4l8.3-5.5A.8.8 0 0 1 18 6.5z" fill="currentColor"/><rect x="5" y="5.5" width="2.5" height="13" rx="1" fill="currentColor"/>',
  sync: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9M18.5 3v4.2h-4.2M5.5 21v-4.2h4.2" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  shuffle: '<path d="M3 7h3.5c2 0 3.2 1 4.5 3l2 4c1.3 2 2.5 3 4.5 3H21M3 17h3.5c1.2 0 2.1-.4 2.9-1.1M17 4l4 3-4 3M17 14l4 3-4 3M14.6 8.1c.8-.7 1.7-1.1 2.9-1.1H21" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h13M17 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H4M7 21l-3-3 3-3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  down: '<path d="M6 9l6 6 6-6" stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  music: '<path d="M9 18.5a2.5 2.5 0 1 1-2-2.45V6.5l11-2v11.5a2.5 2.5 0 1 1-2-2.45V7.2l-7 1.3z" fill="currentColor"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10a4.3 4.3 0 0 1 7.5-2.9A4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z" fill="currentColor"/>',
  list: '<path d="M4 6h16M4 12h10M4 18h10M17 15v6l4-3z" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  gear: '<circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2" fill="none"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  search: '<circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="2" fill="none"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="12" cy="19.5" r="1.4" fill="currentColor"/>',
};
Object.assign(I, {
  more: '<circle cx="5" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="19" cy="12" r="1.8" fill="currentColor"/>',
  plus: '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  edit: '<circle cx="6" cy="6" r="2.6" stroke="currentColor" stroke-width="1.8" fill="none"/><circle cx="6" cy="18" r="2.6" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M20 4 8 16M14.5 14.5 20 20M8 8l3.5 3.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  trash: '<path d="M4 6.5h16M9 6V4h6v2M6.5 6.5l1 13h9l1-13" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  close: '<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
});
const icon = n => `<svg class="ic" viewBox="0 0 24 24">${I[n] || ''}</svg>`;

/* ---------------- storage (IndexedDB: works offline, holds big files) ---------------- */
const DB = (() => {
  let dbp;
  const open = () => dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('mugo', 1);
    r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('files'); d.createObjectStore('kv'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const tx = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), s = t.objectStore(store); const r = fn(s); t.oncomplete = () => res(r && 'result' in r ? r.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  return {
    get: (store, k) => tx(store, 'readonly', s => s.get(k)),
    put: (store, k, v) => tx(store, 'readwrite', s => s.put(v, k)),
    del: (store, k) => tx(store, 'readwrite', s => s.delete(k)),
    keys: store => tx(store, 'readonly', s => s.getAllKeys()),
  };
})();

/* ---------------- state ---------------- */
const S = { songs: [], byId: {}, playlists: [], tab: ls.get('tab', 'songs'), q: '', pc: ls.get('pc', null), online: false, syncing: null, have: new Set(), plOpen: null };
const urls = {};   // object URLs for covers
async function coverURL(id) {
  if (urls[id] !== undefined) return urls[id];
  const b = await DB.get('files', 't:' + id).catch(() => null);
  return urls[id] = b ? URL.createObjectURL(b) : '';
}
/** a 200px copy for lists, made once: drawing hundreds of big covers makes scrolling stutter */
const small = {};
function smallURL(id) {
  return small[id] ||= (async () => {
    let b = await DB.get('files', 's:' + id).catch(() => null);
    if (!b) {
      const full = await DB.get('files', 't:' + id).catch(() => null); if (!full) return '';
      try {
        const im = await createImageBitmap(full), k = Math.min(1, 200 / Math.min(im.width, im.height)), c = document.createElement('canvas');
        c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); im.close();
        b = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); await DB.put('files', 's:' + id, b);
      } catch { b = full; }
    }
    return URL.createObjectURL(b);
  })();
}
async function forgetCover(id) { if (urls[id]) URL.revokeObjectURL(urls[id]); delete urls[id]; delete small[id]; await DB.del('files', 's:' + id).catch(() => {}); }
/** the native side of the Android app (null when this page is opened in a browser) */
const Native = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins?.MuGo || null : null;
/** the library as saved on the phone: the PC's songs plus the ones that only live here */
async function saveLibrary(songs, playlists) {
  const ids = new Set(songs.map(s => s.id));
  await DB.put('kv', 'library', { songs: [...songs, ...S.songs.filter(s => s.local && !ids.has(s.id))], playlists });
}
async function addLocal(song, audioBlob, coverBlob) {
  await DB.put('files', 'a:' + song.id, audioBlob);
  if (coverBlob) { await DB.put('files', 't:' + song.id, coverBlob); await forgetCover(song.id); }
  S.songs = S.songs.filter(s => s.id !== song.id).concat({ added: Date.now() / 1000, plays: 0, liked: false, ...song, local: true, thumb: !!coverBlob });
  await DB.put('kv', 'library', { songs: S.songs, playlists: S.playlists });
  await loadLocal(); render();
}
async function removeLocal(id) {
  if (cur()?.id === id) { audio.pause(); audio.removeAttribute('src'); }
  P.queue = P.queue.filter(x => x !== id); P.i = Math.min(P.i, P.queue.length - 1);
  await DB.del('files', 'a:' + id); await DB.del('files', 't:' + id); await forgetCover(id);
  S.songs = S.songs.filter(s => s.id !== id);
  await DB.put('kv', 'library', { songs: S.songs, playlists: S.playlists });
  await loadLocal(); render();
}
async function loadLocal() {
  const lib = await DB.get('kv', 'library').catch(() => null) || { songs: [], playlists: [] };
  S.songs = lib.songs; S.playlists = lib.playlists;
  S.byId = Object.fromEntries(S.songs.map(s => [s.id, s]));
  const keys = await DB.keys('files').catch(() => []);
  S.have = new Set(keys.filter(k => k.startsWith('a:')).map(k => k.slice(2)));
}

/* ---------------- talking to the PC ---------------- */
function pairFromURL() {
  const m = location.hash.match(/pair=([A-Za-z0-9-]+)/);
  if (m && /^https?:$/.test(location.protocol) && location.pathname.startsWith('/m')) {
    S.pc = { base: location.origin, code: m[1].toUpperCase().replace(/-/g, '') }; ls.set('pc', S.pc);
    history.replaceState(null, '', location.pathname);
  }
}
const api = (path, opt = {}) => {
  const u = new URL(S.pc.base + path); u.searchParams.set('t', S.pc.code);
  return fetch(u, { ...opt, signal: opt.signal || AbortSignal.timeout(opt.timeout || 8000) });
};
const mediaURL = (kind, id) => `${S.pc.base}/media/${kind}/${encodeURIComponent(id)}?t=${S.pc.code}`;
/** talks to the PC: true when connected, otherwise false with S.why = 'code' | 'unreachable' | 'notmugo' */
async function hello(timeout = 3500, { silent } = {}) {
  if (!S.pc) return false;
  S.why = '';
  let r;
  try { r = await api('/api/sync/hello', { timeout }); }
  catch { S.online = false; S.why = 'unreachable'; return false; }
  if (r.status === 401) { S.online = false; S.why = 'code'; if (!silent) toast('The pairing code doesn\'t match. Check the code in MuGo on your PC → Settings → Phone sync.', true); return false; }
  try { const j = await r.json(); if (j.app !== 'MuGo') throw 0; S.online = true; S.pc.name = j.name; ls.set('pc', S.pc); return true; }
  catch { S.online = false; S.why = 'notmugo'; return false; }
}

/** Sends songs that were found or edited on this phone to the PC. After that they are part of its library. */
async function pushSongs() {
  const mine = S.songs.filter(s => s.local && S.have.has(s.id)); let sent = 0;
  for (const s of mine) {
    S.syncing = { done: sent, total: mine.length, bytes: 0, got: 0, label: s.title, up: true }; render(true);
    const u = new URL(S.pc.base + '/api/sync/song'); u.searchParams.set('t', S.pc.code);
    u.searchParams.set('meta', JSON.stringify({ id: s.id, title: s.title, artist: s.artist, duration: s.duration, parent: s.parent, tags: s.tags }));
    let r = await fetch(u, { method: 'POST', body: await DB.get('files', 'a:' + s.id), headers: { 'Content-Type': 'application/octet-stream' }, signal: AbortSignal.timeout(10 * 60000) });
    if (r.status === 404 || r.status === 405) return { sent, old: true };          // a PC version from before this existed
    if (!r.ok) { console.warn('not sent', s.title, r.status); continue; }
    let on = await r.json(); const cover = await DB.get('files', 't:' + s.id).catch(() => null);
    if (cover && !on.thumb) { const c = new URL(S.pc.base + '/api/sync/cover'); c.searchParams.set('t', S.pc.code); c.searchParams.set('id', s.id); r = await fetch(c, { method: 'POST', body: cover, headers: { 'Content-Type': 'application/octet-stream' }, signal: AbortSignal.timeout(60000) }).catch(() => null); if (r?.ok) on = await r.json(); }
    S.songs = S.songs.map(x => x.id === s.id ? { ...x, ...on, thumb: on.thumb || x.thumb, local: false } : x); S.byId[s.id] = S.songs.find(x => x.id === s.id);
    await DB.put('kv', 'library', { songs: S.songs, playlists: S.playlists }); sent++;
  }
  return { sent };
}
/** right after a song was added or edited: send it now if the PC is around, otherwise the next sync does */
async function sendToPC() { if (S.pc && !S.syncing && await hello(3000, { silent: true })) sync({ quiet: true }); }

async function sync({ quiet } = {}) {
  if (S.syncing) return;
  if (!S.pc) return go('settings');
  S.syncing = { done: 0, total: 0, bytes: 0, label: 'Connecting to your PC…' }; render();
  try {
    if (!await hello(5000)) { if (!quiet) toast('Can\'t reach your PC. Is MuGo open there, with Phone sync on, and are you on the same Wi-Fi?', true); return; }
    const up = await pushSongs();
    await pushListens();
    const r = await api('/api/sync/library', { timeout: 15000 }); const lib = await r.json();
    const old = S.byId;
    const need = lib.songs.filter(s => !S.have.has(s.id) || !old[s.id] || old[s.id].mtime !== s.mtime);
    const thumbs = lib.songs.filter(s => s.thumb && (!old[s.id] || old[s.id].thumbVer !== s.thumbVer || !old[s.id].thumb));
    const gone = S.songs.filter(s => !s.local && !lib.songs.some(n => n.id === s.id));
    S.syncing = { done: 0, total: need.length, bytes: need.reduce((a, s) => a + (s.size || 0), 0), got: 0, label: '' };
    try { await navigator.storage?.persist?.(); } catch {}
    for (const s of thumbs) {
      try { const b = await (await fetch(mediaURL('thumb', s.id), { signal: AbortSignal.timeout(15000) })).blob(); await DB.put('files', 't:' + s.id, b); await forgetCover(s.id); } catch {}
    }
    for (const s of need) {
      S.syncing.label = s.title; render(true);
      const res = await fetch(mediaURL('audio', s.id), { signal: AbortSignal.timeout(10 * 60000) });
      if (!res.ok) { S.syncing.done++; continue; }
      const blob = await readWithProgress(res, n => { S.syncing.cur = n; render(true); });
      await DB.put('files', 'a:' + s.id, blob);
      S.have.add(s.id); S.byId[s.id] = s; S.songs = S.songs.filter(x => x.id !== s.id).concat(s); S.syncing.got += s.size || blob.size; S.syncing.cur = 0; S.syncing.done++;
      await saveLibrary(lib.songs.filter(x => S.have.has(x.id) && !(S.byId[x.id]?.local)), lib.playlists);
      render(true);
    }
    for (const s of gone) { await DB.del('files', 'a:' + s.id); await DB.del('files', 't:' + s.id); await forgetCover(s.id); S.have.delete(s.id); }
    await saveLibrary(lib.songs.filter(x => S.have.has(x.id)), lib.playlists);
    await DB.put('kv', 'lastSync', Date.now());
    await loadLocal();
    const n = k => `${k} song${k === 1 ? '' : 's'}`, did = [up.sent && `${n(up.sent)} sent to your PC`, need.length && `${n(need.length)} copied here`].filter(Boolean).join(', ');
    if (up.old) toast('Update MuGo on your PC to send songs from this phone to it', true);
    else if (did || !quiet) toast(did || 'Everything is up to date');
  } catch (e) { toast('Sync stopped: ' + (e.message || e), true); }
  finally { S.syncing = null; render(); }
}
async function readWithProgress(res, on) {
  if (!res.body || !res.body.getReader) return res.blob();
  const rd = res.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; on(n); }
  return new Blob(parts, { type: res.headers.get('Content-Type') || 'audio/mp4' });
}
async function pushListens() {
  const items = await DB.get('kv', 'listens').catch(() => null) || [];
  if (!items.length) return;
  const r = await api('/api/sync/listens', { method: 'POST', body: JSON.stringify(items), headers: { 'Content-Type': 'text/plain' } });
  if (r.ok) await DB.put('kv', 'listens', []);
}
async function logListen(ev) { const items = await DB.get('kv', 'listens').catch(() => null) || []; items.push({ t: Date.now() / 1000, ...ev }); await DB.put('kv', 'listens', items.slice(-5000)); }

/* ---------------- player ---------------- */
const audio = $('#audio');
const P = { queue: [], i: -1, shuffle: ls.get('shuffle', false), repeat: ls.get('repeat', 'off'), url: '', heard: 0, last: 0, full: false };
const cur = () => S.byId[P.queue[P.i]];
async function playList(ids, start = 0) {
  ids = ids.filter(id => S.have.has(id)); if (!ids.length) return;
  const first = ids[start] || ids[0];
  P.queue = P.shuffle ? [first, ...ids.filter(x => x !== first).sort(() => Math.random() - .5)] : ids;
  P.i = P.shuffle ? 0 : ids.indexOf(first);
  await load(true);
}
async function load(autoplay) {
  flushHeard();
  const s = cur(); if (!s) return;
  const b = await DB.get('files', 'a:' + s.id);
  if (!b) return toast('This song isn\'t on the phone yet. Sync first.', true);
  if (P.url) URL.revokeObjectURL(P.url);
  P.url = URL.createObjectURL(b); audio.src = P.url;
  if (autoplay) { audio.play().catch(() => {}); logListen({ ev: 'play', id: s.id, s: 0 }); }
  const art = await coverURL(s.id);
  if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: s.title, artist: s.artist || '', album: 'MuGo', artwork: art ? [{ src: art, sizes: '512x512', type: 'image/jpeg' }] : [] });
  ls.set('last', { queue: P.queue, i: P.i });
  render();
}
function next(auto) {
  if (!P.queue.length) return;
  if (auto && P.repeat === 'one') { audio.currentTime = 0; return audio.play(); }
  if (P.i < P.queue.length - 1) P.i++; else if (P.repeat === 'all' || !auto) P.i = 0; else return;
  load(true);
}
function prev() { if (audio.currentTime > 3 || P.i <= 0) { audio.currentTime = 0; return; } P.i--; load(true); }
function flushHeard() { const s = cur(); if (s && P.heard > 3) logListen({ ev: 'listen', id: s.id, s: Math.round(P.heard) }); P.heard = 0; }
audio.addEventListener('ended', () => next(true));
audio.addEventListener('timeupdate', () => {
  const t = audio.currentTime, d = t - P.last; P.last = t; if (d > 0 && d < 2) P.heard += d;
  const f = audio.duration ? t / audio.duration : 0;
  document.querySelectorAll('[data-prog]').forEach(el => el.style.setProperty('--p', f));
  const c = $('#npCur'); if (c) { c.textContent = fmt(t); $('#npDur').textContent = fmt(audio.duration); const r = $('#npSeek'); if (r && !r.dragging) r.value = f * 1000; }
});
audio.addEventListener('play', () => render(true)); audio.addEventListener('pause', () => { flushHeard(); render(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden) flushHeard(); });
if ('mediaSession' in navigator) {
  const ms = navigator.mediaSession;
  ms.setActionHandler('play', () => audio.play()); ms.setActionHandler('pause', () => audio.pause());
  ms.setActionHandler('nexttrack', () => next()); ms.setActionHandler('previoustrack', () => prev());
  try { ms.setActionHandler('seekto', e => { audio.currentTime = e.seekTime; }); } catch {}
}

/* ---------------- UI ---------------- */
const app = $('#app');
let toastT = 0;
function toast(msg, err) {
  let t = $('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 3600);
}
function go(tab) { S.tab = tab; S.plOpen = null; ls.set('tab', tab); render(); window.scrollTo(0, 0); }
const art = (s, cls = '') => `<div class="art ${cls}" data-art="${s ? esc(s.id) : ''}">${icon('music')}</div>`;
async function showArt(el) {
  const u = await (el.matches('.big, .npbg') ? coverURL : smallURL)(el.dataset.art); if (u) el.innerHTML = `<img src="${u}" alt="" decoding="async">`;
}
/** covers are read when they come near the screen, not all at once */
const near = new IntersectionObserver(list => { for (const e of list) if (e.isIntersecting) { near.unobserve(e.target); showArt(e.target); } }, { rootMargin: '400px' });
function fillArt(root = document) {
  for (const el of root.querySelectorAll('[data-art]')) {
    if (!el.dataset.art || el.dataset.done) continue; el.dataset.done = 1;
    if (el.closest('.row')) near.observe(el); else showArt(el);
  }
}
function songRow(s, i, list) {
  const playing = cur()?.id === s.id;
  return `<div class="row ${playing ? 'on' : ''}" style="--i:${Math.min(i, 20)}"><button class="rmain" data-play="${esc(s.id)}" data-list="${list}">${art(s)}
    <div class="rt"><b>${esc(s.title)}</b><small>${esc(s.artist || 'Unknown artist')} · ${fmt(s.duration)}</small></div>
    ${playing && !audio.paused ? '<span class="eq"><i></i><i></i><i></i></span>' : s.liked ? `<span class="liked">${icon('heart')}</span>` : ''}</button>
    <button class="ib" data-more="${esc(s.id)}" aria-label="More for ${esc(s.title)}">${icon('more')}</button></div>`;
}
let lists = {};
function viewSongs() {
  const q = S.q.trim().toLowerCase();
  const songs = S.songs.filter(s => S.have.has(s.id) && (!q || `${s.title} ${s.artist}`.toLowerCase().includes(q))).sort((a, b) => (b.added || 0) - (a.added || 0));
  lists.songs = songs.map(s => s.id);
  const total = songs.reduce((a, s) => a + (s.duration || 0), 0);
  if (!S.songs.length) return emptyState();
  return `<div class="hero" style="${hue([cur()?.id, ...lists.songs].filter(Boolean))}"><h1>Your music</h1><p>${songs.length} songs · ${Math.round(total / 60)} min · all offline</p></div>
    <div class="searchbar">${icon('search')}<input id="q" placeholder="Search your music" value="${esc(S.q)}"></div>
    <div class="actions"><button class="pill grad" data-act="playall">${icon('play')}Play all</button><button class="pill" data-act="shuffleall">${icon('shuffle')}Shuffle</button></div>
    <div class="list">${songs.map((s, i) => songRow(s, i, 'songs')).join('')}</div>`;
}
function viewPlaylists() {
  if (S.plOpen) {
    const p = S.findPl(S.plOpen); if (!p) { S.plOpen = null; return viewPlaylists(); }
    const songs = p.songs.map(id => S.byId[id]).filter(s => s && S.have.has(s.id)); lists.pl = songs.map(s => s.id);
    return `<button class="back" data-act="plback">${icon('down')} Playlists</button>
      <div class="hero" style="${hue(lists.pl)}"><h1>${esc(p.name)}</h1><p>${songs.length} songs</p></div>
      <div class="actions"><button class="pill grad" data-act="playpl">${icon('play')}Play</button><button class="pill" data-act="shufflepl">${icon('shuffle')}Shuffle</button></div>
      <div class="list">${songs.map((s, i) => songRow(s, i, 'pl')).join('')}</div>`;
  }
  const liked = S.songs.filter(s => s.liked && S.have.has(s.id));
  const pls = [...(liked.length ? [{ id: '__liked', name: 'Liked songs', songs: liked.map(s => s.id) }] : []), ...S.playlists];
  if (!S.playlists.length && !liked.length) return `<div class="hero"><h1>Playlists</h1><p>Playlists you make on your PC appear here after a sync.</p></div>`;
  return `<div class="hero"><h1>Playlists</h1><p>From your PC, kept in sync</p></div>
    <div class="grid">${pls.map((p, i) => { const ids = p.songs.filter(id => S.have.has(id)); return `<button class="pl" data-pl="${esc(p.id)}" style="--i:${i};${hue(ids)}">
      <div class="mosaic">${ids.slice(0, 4).map(id => art(S.byId[id])).join('') || art(null)}</div><b>${esc(p.name)}</b><small>${ids.length} songs</small></button>`; }).join('')}</div>`;
}
function emptyState() {
  return `<div class="empty"><div class="logo"><img src="icon.svg" alt=""></div><h1>MuGo</h1>
    <p>${S.pc ? 'Paired with your PC. Sync to copy your songs onto this phone.' : Native ? 'Find a song on YouTube and keep it on this phone, or copy your library over from your PC.' : 'Get all the music from MuGo on your PC onto this phone, and play it anywhere, even with no internet.'}</p>
    ${S.pc ? `<button class="pill grad big" data-act="sync">${icon('sync')}Sync now</button>` : `${Native ? `<button class="pill grad big" data-act="find">${icon('search')}Find songs</button>` : ''}<button class="pill ${Native ? '' : 'grad'} big" data-act="settings">${icon('wifi')}Connect to your PC</button>`}</div>`;
}
const hue = ids => { const s = ids.map(id => S.byId[id]).find(s => s?.color); return s ? `--c:${s.color}` : ''; };
const TONES = [['tide', 'Tide', '#2b86ff', '#12b5a6', '#f27ab5', '#0c1a33'], ['meadow', 'Meadow', '#2fbf71', '#c7d63a', '#1f93b8', '#0e231b'], ['candy', 'Candy', '#ff6fb1', '#7d5cff', '#ffb562', '#261336'], ['honey', 'Honey', '#ffb02e', '#e8743b', '#8fa03c', '#271a10'], ['dusk', 'Dusk', '#22a0a8', '#6a4ad8', '#c8812f', '#16131c']];
if (!TONES.some(t => t[0] === ls.get('tone', 'tide'))) ls.set('tone', 'tide');
function viewSettings() {
  const pc = S.pc;
  return `<div class="hero"><h1>Sync</h1><p>Your phone and your PC share their songs over your home Wi-Fi.</p></div>
    <div class="card">
      <div class="status ${S.online ? 'ok' : ''}"><i></i>${pc ? (S.online ? `Connected to <b>${esc(pc.name || 'your PC')}</b>` : 'PC not reachable right now') : 'Not paired yet'}</div>
      ${pc ? `<div class="kv"><span>PC address</span><b>${esc(pc.base.replace(/^https?:\/\//, ''))}</b></div>` : ''}
      <button class="pill grad big" data-act="sync" ${pc ? '' : 'disabled'}>${icon('sync')}Sync now</button>
      <p class="muted" id="lastSync"></p>
    </div>
    <div class="card"><h3>${pc ? 'Pair with a different PC' : 'Pair with your PC'}</h3>
      <ol class="steps"><li>On your PC open MuGo → <b>Settings</b> → <b>Phone sync</b> and turn it on.</li>
        <li>Make sure this phone is on the same Wi-Fi.</li><li>Type the address and pairing code it shows:</li></ol>
      <label class="field"><span>PC address</span><input id="pAddr" inputmode="url" placeholder="192.168.1.20:7778" value="${pc ? esc(pc.base.replace(/^https?:\/\//, '')) : ''}" autocapitalize="off" autocorrect="off"></label>
      <label class="field"><span>Pairing code</span><input id="pCode" placeholder="ABCD-2345" autocapitalize="characters" autocorrect="off"></label>
      <button class="pill big" data-act="pair">${icon('wifi')}<span>Connect</span></button></div>
    <details class="card help" id="help"><summary><h3>Can't connect?</h3></summary>
      <ol class="steps">
        <li>On the PC, look at <b>Settings → Phone sync</b>. If it says <b>Windows Firewall may block your phone</b>, click <b>Fix connection</b> and say Yes to Windows.</li>
        <li>Put this phone on the <b>same Wi-Fi</b> as the PC: not mobile data, and not a guest network.</li>
        <li>If the PC lists other addresses under “Also try”, type one of those instead.</li>
        <li>Test the address: open <b>http://${pc ? esc(pc.base.replace(/^https?:\/\//, '')) : 'PC-ADDRESS:7778'}/m</b> in Chrome on this phone. If that page doesn't load either, the network is blocking it.</li>
        <li>After a connection attempt, the PC's settings show whether the phone got through.</li></ol></details>
    <div class="card"><h3>Colour</h3><div class="tones">${TONES.map(([v, l, a, b, c, d]) => `<button class="tone ${ls.get('tone', 'tide') === v ? 'on' : ''}" data-tone="${v}" aria-label="${l}" style="--a:${a};--b2:${b};--c3:${c};--d:${d}"></button>`).join('')}</div></div>
    <div class="card"><h3>On this phone</h3><div class="kv"><span>Songs</span><b>${S.have.size}</b></div><div class="kv"><span>Space used</span><b id="used">…</b></div>
      <p class="muted">Songs deleted on your PC are removed here on the next sync. Songs you find or edit on this phone are sent to your PC, too. What you listen to here counts towards your MuGo recaps.</p></div>`;
}
function bar() {
  const s = cur(); if (!s) return '';
  return `<div class="mini" data-act="np" data-glass="bar"><div class="mprog" data-prog></div>${art(s)}<div class="rt"><b>${esc(s.title)}</b><small>${esc(s.artist || '')}</small></div>
    <button class="ib" data-act="toggle">${icon(audio.paused ? 'play' : 'pause')}</button><button class="ib" data-act="next">${icon('next')}</button></div>`;
}
function npView() {
  const s = cur(); if (!s) return '';
  return `<div class="np"><div class="npbg" data-art="${esc(s.id)}"></div><div class="npin">
    <button class="ib close" data-act="npclose" data-glass="lens">${icon('down')}</button>
    ${art(s, 'big')}
    <div class="npt"><b>${esc(s.title)}</b><small>${esc(s.artist || 'Unknown artist')}</small></div>
    <input type="range" id="npSeek" min="0" max="1000" value="${audio.duration ? audio.currentTime / audio.duration * 1000 : 0}">
    <div class="times"><span id="npCur">${fmt(audio.currentTime)}</span><span id="npDur">${fmt(audio.duration || s.duration)}</span></div>
    <div class="ctl"><button class="ib ${P.shuffle ? 'on' : ''}" data-act="shuffle">${icon('shuffle')}</button><button class="ib lg" data-act="prev">${icon('prev')}</button>
      <button class="playbig" data-act="toggle">${icon(audio.paused ? 'play' : 'pause')}</button><button class="ib lg" data-act="next">${icon('next')}</button>
      <button class="ib ${P.repeat !== 'off' ? 'on' : ''}" data-act="repeat">${icon('repeat')}${P.repeat === 'one' ? '<sup>1</sup>' : ''}</button></div></div></div>`;
}
function syncBanner() {
  const y = S.syncing; if (!y) return '';
  const pct = y.bytes ? Math.min(100, (y.got + (y.cur || 0)) / y.bytes * 100) : 0;
  return `<div class="syncing"><div class="sp">${icon('sync')}</div><div class="rt"><b>${y.total ? `${y.up ? 'Sending' : 'Syncing'} ${y.done + 1 > y.total ? y.total : y.done + 1} of ${y.total}` : y.label || 'Checking…'}</b>
    <small>${y.total ? esc(y.label) + (y.up ? '' : ' · ' + fmtBytes(y.got + (y.cur || 0)) + ' of ' + fmtBytes(y.bytes)) : 'Comparing with your PC'}</small><div class="pb"><i style="width:${pct}%"></i></div></div></div>`;
}
let rq = 0;
function render(light) {
  if (light && !rq) { rq = requestAnimationFrame(() => { rq = 0; patch(); }); return; }
  if (light) return;
  const body = S.tab === 'find' && Native ? Find.view() : S.tab === 'playlists' ? viewPlaylists() : S.tab === 'settings' ? viewSettings() : viewSongs();
  app.innerHTML = `<header><div class="brand"><img src="icon.svg" alt=""><b>MuGo</b></div>
      <button class="syncbtn ${S.syncing ? 'spin' : ''} ${S.online ? 'ok' : ''}" data-act="sync" title="Sync with your PC">${icon('sync')}</button></header>
    <div id="sb">${syncBanner()}</div><main>${body}</main>
    <div id="bar">${bar()}</div>
    <nav data-glass="bar">${[['songs', 'music', 'Songs'], ...(Native ? [['find', 'search', 'Find']] : []), ['playlists', 'list', 'Playlists'], ['settings', 'wifi', 'Sync']].map(([k, ic, l]) => `<button class="${S.tab === k ? 'on' : ''}" data-tab="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}</nav>
    <div id="npw">${P.full ? npView() : ''}</div>`;
  const q = $('#q'); if (q) q.oninput = () => { S.q = q.value; const pos = q.selectionStart; render(); const n = $('#q'); n.focus(); n.setSelectionRange(pos, pos); };
  if (S.tab === 'settings') settingsExtras();
  if (S.tab === 'find' && Native) Find.bind();
  bindSeek(); fillArt();
}
function patch() {   // cheap update: sync banner, bars, play buttons
  const sb = $('#sb'); if (sb) sb.innerHTML = syncBanner();
  const b = $('#bar'); if (b) { b.innerHTML = bar(); fillArt(b); }
  const n = $('#npw'); if (n && P.full) { const pb = n.querySelector('.playbig'); if (pb) pb.innerHTML = icon(audio.paused ? 'play' : 'pause'); }
  $('.syncbtn')?.classList.toggle('spin', !!S.syncing);
  document.querySelectorAll('.row').forEach(r => { const on = !!cur() && r.querySelector('[data-play]')?.dataset.play === cur().id; r.classList.toggle('on', on); });
}
function bindSeek() {
  const r = $('#npSeek'); if (!r) return;
  r.oninput = () => { r.dragging = true; $('#npCur').textContent = fmt(r.value / 1000 * (audio.duration || 0)); };
  r.onchange = () => { r.dragging = false; if (audio.duration) audio.currentTime = r.value / 1000 * audio.duration; };
}
async function settingsExtras() {
  const last = await DB.get('kv', 'lastSync').catch(() => 0), el = $('#lastSync');
  if (el) el.textContent = last ? 'Last synced ' + new Date(last).toLocaleString() : 'Never synced';
  try { const e = await navigator.storage.estimate(); const u = $('#used'); if (u) u.textContent = fmtBytes(e.usage || 0); } catch {}
}
async function pair() {
  let addr = $('#pAddr').value.trim(), code = $('#pCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!addr || code.length < 6) return toast('Type the PC address and the pairing code from MuGo on your PC', true);
  if (!/^https?:\/\//.test(addr)) addr = 'http://' + addr;
  if (!/:\d+$/.test(addr.replace(/\/+$/, ''))) addr += ':7778';
  const prev = S.pc;
  S.pc = { base: addr.replace(/\/+$/, ''), code };
  const btn = $('[data-act="pair"]'); if (btn) { btn.disabled = true; btn.lastChild.textContent = 'Connecting…'; }
  const ok = await hello(8000, { silent: true });
  if (btn) { btn.disabled = false; btn.lastChild.textContent = 'Connect'; }
  if (ok) { ls.set('pc', S.pc); toast('Connected to ' + (S.pc.name || 'your PC')); render(); sync(); return; }
  const where = S.pc.base.replace(/^https?:\/\//, '');
  S.pc = prev;
  const msg = { code: 'Your PC answered, but the pairing code is wrong. Type the code from MuGo → Settings → Phone sync.',
    notmugo: `Something answered at ${where}, but it isn't MuGo. Check the address.`,
    unreachable: `Can't reach ${where}. See “Can't connect?” below.` }[S.why] || 'Couldn\'t connect.';
  toast(msg, true);
  const h = $('#help'); if (h && S.why === 'unreachable') { h.open = true; h.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
}

app.addEventListener('click', e => {
  const t = e.target.closest('[data-tab]'); if (t) return go(t.dataset.tab);
  const tn = e.target.closest('.tone'); if (tn) { ls.set('tone', tn.dataset.tone); document.documentElement.dataset.tone = tn.dataset.tone; return render(); }
  const pl = e.target.closest('[data-pl]'); if (pl) { S.plOpen = pl.dataset.pl; render(); return window.scrollTo(0, 0); }
  const more = e.target.closest('[data-more]'); if (more) return songSheet(more.dataset.more);
  const row = e.target.closest('[data-play]');
  if (row) { const l = lists[row.dataset.list] || []; return playList(l, l.indexOf(row.dataset.play)); }
  const a = e.target.closest('[data-act]')?.dataset.act; if (!a) return;
  if (a === 'sync') sync();
  if (a === 'settings') go('settings');
  if (a === 'pair') pair();
  if (a === 'find') go('find');
  if (a === 'playall') playList(lists.songs || []);
  if (a === 'shuffleall') { P.shuffle = true; ls.set('shuffle', true); playList(lists.songs || [], Math.floor(Math.random() * (lists.songs || []).length)); }
  if (a === 'playpl') playList(lists.pl || []);
  if (a === 'shufflepl') { P.shuffle = true; ls.set('shuffle', true); playList(lists.pl || [], Math.floor(Math.random() * (lists.pl || []).length)); }
  if (a === 'plback') { S.plOpen = null; render(); }
  if (a === 'toggle') { e.stopPropagation(); audio.paused ? audio.play() : audio.pause(); }
  if (a === 'next') { e.stopPropagation(); next(); }
  if (a === 'prev') prev();
  if (a === 'np') { P.full = true; render(); }
  if (a === 'npclose') { P.full = false; render(); }
  if (a === 'shuffle') { P.shuffle = !P.shuffle; ls.set('shuffle', P.shuffle); render(); }
  if (a === 'repeat') { P.repeat = { off: 'all', all: 'one', one: 'off' }[P.repeat]; ls.set('repeat', P.repeat); render(); }
});
/* ---------------- options for one song ---------------- */
function sheet(html, onclick) {
  const el = document.createElement('div'); el.className = 'sheet'; el.innerHTML = `<div class="sheet-card">${html}</div>`;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 260); };
  el.addEventListener('click', e => { if (e.target === el) return close(); const b = e.target.closest('[data-do]'); if (b) { close(); onclick(b.dataset.do); } });
  document.body.appendChild(el);
}
function songSheet(id) {   // synced songs are managed on the PC; only songs that are just here can be deleted here
  const s = S.byId[id]; if (!s) return;
  const row = (k, ic, label, cls = '') => `<button class="opt ${cls}" data-do="${k}">${icon(ic)}<span>${label}</span></button>`;
  sheet(`<div class="sheet-head">${art(s)}<div class="rt"><b>${esc(s.title)}</b><small>${esc(s.artist || 'Unknown artist')}</small></div></div>
    ${row('next', 'next', 'Play next')}${row('edit', 'edit', 'Edit')}${s.local ? row('del', 'trash', 'Delete from this phone', 'bad') : ''}`, async k => {
    if (k === 'next') { if (!P.queue.length) return playList([id]); P.queue = P.queue.filter((x, i) => x !== id || i === P.i); P.i = Math.max(0, P.queue.indexOf(cur()?.id)); P.queue.splice(P.i + 1, 0, id); toast('Playing next'); }
    if (k === 'edit') Editor.open(id);
    if (k === 'del') sheet(`<h3>Delete “${esc(s.title)}”?</h3><p class="muted" style="margin-bottom:14px">It hasn\'t been sent to your PC, so it will be gone.</p><button class="pill big bad" data-do="yes">Delete</button><button class="pill big" data-do="no">Keep</button>`, async a => { if (a === 'yes') { await removeLocal(id); toast('Deleted'); } });
  });
  fillArt(document.querySelector('.sheet:last-child'));
}
/** Android's back button: one step back. False when there is nowhere to go (the app then goes to the background). */
window.mugoBack = () => {
  const sh = [...document.querySelectorAll('.sheet:not(.out)')].pop();
  if (sh) sh.click(); else if (Editor.isOpen) Editor.close(); else if (P.full) { P.full = false; render(); }
  else if (S.plOpen) { S.plOpen = null; render(); } else if (S.tab !== 'songs') go('songs'); else return false;
  return true;
};
// liked songs as a pseudo-playlist
S.findPl = id => id === '__liked' ? { id, name: 'Liked songs', songs: S.songs.filter(s => s.liked).map(s => s.id) } : S.playlists.find(p => p.id === id);

(async () => {
  pairFromURL();
  await loadLocal();
  const last = ls.get('last', null);
  if (last && last.queue?.length) { P.queue = last.queue.filter(id => S.byId[id]); P.i = Math.min(last.i, P.queue.length - 1); if (cur()) { const b = await DB.get('files', 'a:' + cur().id).catch(() => null); if (b) { P.url = URL.createObjectURL(b); audio.src = P.url; } } }
  render(); if (Native) Find.resume();
  if (S.pc && await hello()) { render(); sync({ quiet: true }); }
})();
