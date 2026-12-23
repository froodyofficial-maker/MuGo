/* =====================================================================
   MuGo — YouTube page: search, watch, add the song to your library, or
   save the whole video as an MP4. Results come from MuGo's own server
   (yt-dlp); watching uses YouTube's normal embedded player.
   ===================================================================== */
const YT = (() => {
  let root = null, q = '', n = 24, results = [], state = 'idle', run = 0, forYou = null, watching = null;
  const known = {};                        // every result seen, by id
  const nf = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });
  const recents = () => store.get('ytRecent', []);
  /** the artists you play most: suggestions for the empty page */
  function artists() {
    const t = {};
    for (const s of S.songs) { const a = (s.artist || '').trim(); if (a) t[a] = (t[a] || 0) + 1 + (s.plays || 0); }
    return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
  }
  const search = async (text, count) => {
    const r = (await req('GET', `/api/yt/search?n=${count}&q=${encodeURIComponent(text)}`)).results;
    r.forEach(v => known[v.id] = v); return r;
  };

  /* ---------------- pieces ---------------- */
  function actions(v) {
    const song = S.byId[v.id], video = S.videos.find(x => x.id === v.id);
    if (v.live) return '<span class="yt-c">Live now. Can be saved once it ends</span>';
    const wait = x => x.status === 'queued' ? 'Waiting' : x.status === 'processing' ? 'Finishing' : `${Math.round(x.progress || 0)}%`;
    const a = !song || song.status === 'error' ? `<button class="btn primary" data-yt="song">${icon('plus')}<span>${song ? 'Try again' : 'Add song'}</span></button>`
      : song.status === 'ready' ? `<button class="btn" data-yt="play">${icon('play')}<span>Play</span></button>`
      : `<span class="btn busy" style="--p:${song.progress || 0}"><span>${wait(song)}</span></span>`;
    const b = !video || video.status === 'error' ? `<button class="btn" data-yt="video" title="Save the video as an MP4">${icon('download')}<span>${video ? 'Try again' : 'Video'}</span></button>`
      : video.status === 'ready' ? `<button class="btn" data-yt="open" title="Watch the saved video">${icon('video')}<span>Saved</span></button>`
      : `<span class="btn busy" style="--p:${video.progress || 0}"><span>Video ${wait(video)}</span></span>`;
    return a + b;
  }
  const len = v => v.live ? 'LIVE' : v.duration ? fmt(v.duration) : '';
  const card = (v, i) => `<article class="yt-card" style="--i:${Math.min(i, 24)}" data-yid="${v.id}">
      <button class="yt-shot" data-yt="watch" title="Watch"><img src="${esc(v.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">
        <span class="play-btn">${icon('play')}</span>${len(v) ? `<span class="yt-len">${len(v)}</span>` : ''}</button>
      <div class="yt-t" title="${esc(v.title)}">${esc(v.title)}</div>
      <div class="yt-c">${esc([v.channel, v.views ? nf.format(v.views) + ' views' : ''].filter(Boolean).join(' · '))}</div>
      <div class="yt-acts">${actions(v)}</div></article>`;
  /** a saved (or downloading) video on the Downloads page */
  function savedCard(v, i) {
    const ok = v.status === 'ready', info = ok ? fmtBytes(v.size) : v.status === 'error' ? v.error || 'Failed' : v.status === 'queued' ? 'Waiting' : `Downloading ${Math.round(v.progress || 0)}%`;
    return `<article class="yt-card" style="--i:${Math.min(i, 24)}" data-yid="${v.id}" data-saved>
      <button class="yt-shot" data-yt="${ok ? 'open' : 'none'}" title="${ok ? 'Watch' : ''}"><img src="https://i.ytimg.com/vi/${v.id}/hqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">
        ${ok ? `<span class="play-btn">${icon('play')}</span>` : ''}${v.duration ? `<span class="yt-len">${fmt(v.duration)}</span>` : ''}</button>
      <div class="yt-t">${esc(v.title)}</div><div class="yt-c" title="${esc(info)}" data-vinfo>${esc([v.channel, info].filter(Boolean).join(' · '))}</div>
      <div class="yt-acts">${ok ? `<button class="btn" data-yt="show">${icon('folder')}<span>Show file</span></button>` : v.status === 'error' ? `<button class="btn primary" data-yt="video">${icon('refresh')}<span>Try again</span></button>` : ''}
        <button class="btn ghost" data-yt="remove">${ok || v.status === 'error' ? 'Delete' : 'Cancel'}</button></div></article>`;
  }
  const skeleton = c => `<div class="yt-grid">${Array.from({ length: c }, () => '<div class="yt-skel"><div class="yt-shot"></div><i></i><i></i></div>').join('')}</div>`;

  /* ---------------- page ---------------- */
  function shell() {
    root.innerHTML = `<div class="yt-head"><h1>YouTube</h1>
        <form class="search yt-field" id="ytForm" autocomplete="off">${icon('search')}<input id="ytQ" placeholder="Songs, artists, live sets" aria-label="Search YouTube" spellcheck="false" value="${esc(q)}">
          <button class="btn primary" type="submit">Search</button></form></div>
      <div id="ytBody"></div>`;
    $('#ytForm').onsubmit = e => { e.preventDefault(); const v = $('#ytQ').value.trim(); if (!v) return; if (isLink(v)) { addLink(v); $('#ytQ').value = ''; } else go(v); };
    if (!q) $('#ytQ').focus({ preventScroll: true });
  }
  const go = text => { const h = '#/youtube/' + encodeURIComponent(text); if (location.hash === h) load(true); else location.hash = h; };
  function body() {
    const b = $('#ytBody'); if (!b) return;
    if (state === 'loading') { b.innerHTML = skeleton(12); return; }
    if (state === 'error') { b.innerHTML = `<div class="empty"><div class="bubble">${icon('wifi')}</div><h3>No answer from YouTube</h3><p>Check your internet connection. Your own library still plays offline.</p><p style="margin-top:14px"><button class="btn primary" data-yt="again">Try again</button></p></div>`; return; }
    if (q) {
      b.innerHTML = results.length ? `<div class="yt-grid">${results.map(card).join('')}</div>${n < 60 && results.length >= n - 6 ? `<div class="yt-more"><button class="btn" data-yt="more">Show more</button></div>` : ''}`
        : `<div class="empty"><div class="bubble">${icon('search')}</div><h3>Nothing found</h3><p>Try fewer words, or check the spelling.</p></div>`;
      return;
    }
    const chips = [...new Set([...recents(), ...artists()])].slice(0, 10);
    b.innerHTML = `${chips.length ? `<div class="yt-chips">${chips.map(c => `<button class="chip" data-yt="chip" data-q="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${forYou ? `<div class="section-head" style="margin-top:0"><h2>Because you play ${esc(forYou.artist)}</h2></div>${forYou.list ? `<div class="yt-grid">${forYou.list.map(card).join('')}</div>` : skeleton(8)}`
        : !chips.length ? `<div class="empty"><div class="bubble">${icon('video')}</div><h3>Find something to play</h3><p>Search above. Add a song to keep it offline, or save the whole video.</p></div>` : ''}`;
  }
  async function load(fresh) {
    const my = ++run;
    if (!q) {
      state = 'idle'; const a = artists()[0];
      if (a && forYou?.artist !== a) {
        forYou = { artist: a, list: null }; body();
        try { const have = new Set(S.songs.map(s => s.id)); const l = (await search(a + ' songs', 20)).filter(v => !have.has(v.id) && !v.live).slice(0, 12); forYou = l.length ? { artist: a, list: l } : null; }
        catch { forYou = null; }
        if (my !== run) return;
      }
      return body();
    }
    if (fresh) { state = 'loading'; body(); }
    try { const r = await search(q, n); if (my !== run) return; results = r; state = 'ok'; }
    catch { if (my !== run) return; state = 'error'; }
    if (state === 'ok') store.set('ytRecent', [q, ...recents().filter(x => x !== q)].slice(0, 6));
    body();
  }
  /** called on every render; only rebuilds when the search changed, so results don't jump around */
  function mount(view, arg) {
    const next = (arg || '').trim();
    if (root === view && next === q && $('#ytBody')) return patch();
    root = view; if (next !== q) { q = next; n = 24; results = []; }
    shell(); load(true);
  }
  function unmount() { root = null; run++; }
  /** keeps buttons and progress in step with the downloads */
  function patch() {
    document.querySelectorAll('[data-yid]').forEach(el => {
      const id = el.dataset.yid;
      if (el.hasAttribute('data-saved')) {
        const v = S.videos.find(x => x.id === id);
        if (v && v.status !== 'ready' && v.status !== 'error') { const c = el.querySelector('[data-vinfo]'); if (c) c.textContent = [v.channel, v.status === 'queued' ? 'Waiting' : `Downloading ${Math.round(v.progress || 0)}%`].filter(Boolean).join(' · '); }
        return;
      }
      const v = known[id], a = el.querySelector('.yt-acts'); if (!v || !a) return;
      const html = actions(v); if (a._h !== html) { a._h = html; a.innerHTML = html; }
    });
  }

  /* ---------------- actions ---------------- */
  const info = id => known[id] || S.videos.find(v => v.id === id) || { id, title: '' };
  async function addSong(v) {
    try { const r = await req('POST', '/api/add', { url: `https://www.youtube.com/watch?v=${v.id}`, title: v.title }); S.byId[v.id] = r.song; patch(); toast('Adding to your library', { sub: v.title }); refresh(true); }
    catch (e) { toast(e.message, { error: true }); }
  }
  async function saveVideo(v, height) {
    try {
      const r = await req('POST', '/api/yt/video', { id: v.id, title: v.title, channel: v.channel, duration: v.duration, height });
      S.videos = [r, ...S.videos.filter(x => x.id !== v.id)]; patch(); toast('Saving the video', { sub: v.title }); refresh(true);
    } catch (e) { toast(e.message, { error: true }); }
  }
  function videoMenu(v, btn) {
    const r = btn.getBoundingClientRect();
    showMenu(r.left, r.bottom + 6, [[1080, 'Full HD, 1080p'], [720, 'Smaller file, 720p'], [480, 'Smallest, 480p'], [2160, 'Best available, up to 4K']].map(([h, label]) => ({ icon: 'download', label, action: () => saveVideo(v, h) })));
  }
  function watch(id, saved) {
    close(); const v = info(id);
    if (!audio.paused) Player.toggle();                       // one thing at a time
    watching = document.createElement('div'); watching.className = 'watch on-dark'; watching.tabIndex = -1;
    watching.innerHTML = `<button class="round watch-x" data-glass="lens" data-yt="close" title="Close (Esc)">${icon('close')}</button>
      <div class="watch-card"><div class="watch-frame">${saved ? `<video src="/media/video/${id}" controls autoplay></video>`
        : `<iframe src="https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0" title="${esc(v.title)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`}</div>
      <div class="watch-bar" data-yid="${id}"><div class="grow"><h3>${esc(v.title)}</h3><div class="yt-c">${esc(v.channel || '')}</div></div>${known[id] ? `<div class="yt-acts">${actions(v)}</div>` : ''}</div></div>`;
    document.body.appendChild(watching); watching.focus();
    watching.addEventListener('mousedown', e => { if (e.target === watching) close(); });
  }
  function close() { watching?.remove(); watching = null; }
  document.addEventListener('keydown', e => { if (watching && e.key === 'Escape') { e.stopImmediatePropagation(); close(); } else if (watching && !e.target.closest('input')) e.stopImmediatePropagation(); }, true);
  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-yt]'); if (!b) return;
    const id = b.closest('[data-yid]')?.dataset.yid, act = b.dataset.yt, v = id && info(id);
    if (act === 'watch') watch(id);
    else if (act === 'open') watch(id, true);
    else if (act === 'close') close();
    else if (act === 'song') addSong(v);
    else if (act === 'video') videoMenu(v, b);
    else if (act === 'play') { close(); startPlayback([id], 0); }
    else if (act === 'chip') go(b.dataset.q);
    else if (act === 'again') load(true);
    else if (act === 'more') { n = Math.min(60, n + 18); b.disabled = true; b.textContent = 'Loading…'; load(false); }
    else if (act === 'show') req('POST', `/api/yt/video/${id}/show`).catch(x => toast(x.message, { error: true }));
    else if (act === 'remove') {
      const ready = v.status === 'ready' || S.videos.find(x => x.id === id)?.status === 'ready';
      if (ready && !await confirmModal('Delete this video?', `“${v.title}” will be deleted from this computer.`, 'Delete')) return;
      await req('DELETE', `/api/yt/video/${id}`).catch(() => {}); refresh(true);
    }
  });
  return { mount, unmount, patch, savedCard };
})();
window.YT = YT;
