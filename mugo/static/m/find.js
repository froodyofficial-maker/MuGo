/* =====================================================================
   MuGo for Android — Find: search YouTube on the phone and keep songs.
   Only in the app: the searching and downloading is done by MuGoPlugin.java.
   ===================================================================== */
'use strict';
const Find = (() => {
  let q = '', results = null, state = 'idle', why = '', run = 0, busy = 0;
  let queue = ls.get('dl', []);                 // [{id, title, artist, duration}], kept so downloads survive a restart
  const prog = {}, errors = {};
  const save = () => ls.set('dl', queue);
  const recents = () => ls.get('ytRecent', []);
  const isLink = s => /(?:v=|youtu\.be\/|\/shorts\/|\/live\/|\/embed\/)([A-Za-z0-9_-]{11})/.exec(s || '')?.[1];

  function button(v) {
    if (S.have.has(v.id)) return `<button class="get done" data-f="play" data-id="${v.id}" aria-label="Play">${icon('play')}</button>`;
    if (queue.some(x => x.id === v.id)) { const p = prog[v.id]; return `<button class="get busy ${p ? '' : 'wait'}" style="--p:${p || 0}" data-f="cancel" data-id="${v.id}" aria-label="Cancel"><span>${p ? Math.round(p) + '%' : ''}</span></button>`; }
    return `<button class="get" data-f="get" data-id="${v.id}" aria-label="Add ${esc(v.title)}">${icon('plus')}</button>`;
  }
  const row = (v, i) => `<div class="res" style="--i:${i}" data-res="${v.id}"><div class="shot"><img src="https://i.ytimg.com/vi/${v.id}/mqdefault.jpg" alt="" loading="lazy" onerror="this.remove()">${v.live ? '<span>LIVE</span>' : v.duration ? `<span>${fmt(v.duration)}</span>` : ''}</div>
    <div class="rt"><b>${esc(v.title)}</b><small>${errors[v.id] ? esc(errors[v.id]) : esc(v.channel || v.artist || '')}</small></div>${v.live ? '' : button(v)}</div>`;
  const skel = Array(7).fill('<div class="res skel"><div class="shot"></div><div class="rt"><i></i><i></i></div></div>').join('');

  function view() {
    const chips = recents();
    const list = state === 'loading' ? skel
      : state === 'error' ? `<div class="empty"><h1 style="font-size:24px">No results</h1><p>${esc(why)}</p><button class="pill grad" data-f="again">Try again</button></div>`
      : results ? results.length ? results.map(row).join('') : '<div class="empty"><h1 style="font-size:24px">Nothing found</h1><p>Try fewer words.</p></div>'
      : queue.length ? '' : '<div class="empty"><p>Songs you add are saved on this phone and play without internet. Your PC doesn\'t need to be on.</p></div>';
    const going = queue.filter(v => !(results || []).some(r => r.id === v.id));
    return `<div class="hero"><h1>Find songs</h1></div>
      <form class="searchbar fform" id="fForm">${icon('search')}<input id="fQ" type="search" enterkeyhint="search" placeholder="Search YouTube, or paste a link" value="${esc(q)}" autocomplete="off"><button class="pill grad" type="submit">Search</button></form>
      ${chips.length ? `<div class="chips">${chips.map(c => `<button class="chip" data-f="chip" data-q="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
      ${going.length ? `<div style="margin-top:12px">${going.map(row).join('')}</div>` : ''}
      <div style="margin-top:8px">${list}</div>`;
  }
  function bind() {
    const f = $('#fForm'); if (!f) return;
    $('#fQ').oninput = e => { q = e.target.value; };
    f.onsubmit = e => { e.preventDefault(); $('#fQ').blur(); search($('#fQ').value.trim()); };
  }
  const shown = () => S.tab === 'find' && !document.querySelector('.ed');
  const redraw = () => { if (shown()) render(); };
  async function search(text) {
    if (!text) return; q = text;
    const id = isLink(text); if (id) { q = ''; return get({ id, title: 'YouTube song', channel: '' }); }
    const my = ++run; state = 'loading'; results = null; redraw();
    try {
      const r = (await Native.search({ q: text, n: 24 })).results; if (my !== run) return;
      results = r; state = 'ok'; ls.set('ytRecent', [text, ...recents().filter(x => x !== text)].slice(0, 8));
    } catch (e) { if (my !== run) return; state = 'error'; why = e.message || String(e); }
    redraw();
  }

  /* ---------------- downloads: two at a time ---------------- */
  function get(v) {
    if (S.have.has(v.id) || queue.some(x => x.id === v.id)) return;
    delete errors[v.id]; queue.push({ id: v.id, title: v.title, artist: v.channel || v.artist || '', duration: v.duration || 0 }); save(); redraw(); pump();
  }
  const active = new Set();
  async function pump() {
    while (busy < 2) {
      const v = queue.find(x => !active.has(x.id)); if (!v) return;
      busy++; active.add(v.id);
      one(v).finally(() => { busy--; active.delete(v.id); delete prog[v.id]; queue = queue.filter(x => x.id !== v.id); save(); redraw(); pump(); });
    }
  }
  const file = async (path, type) => { const r = await fetch(window.Capacitor.convertFileSrc(path)); if (!r.ok) throw new Error('Could not read the downloaded file'); return new Blob([await r.arrayBuffer()], { type }); };
  async function one(v) {
    try {
      const d = await Native.download({ id: v.id });
      const audioBlob = await file(d.path, /\.webm$/.test(d.path) ? 'audio/webm' : 'audio/mp4'), cover = d.cover ? await file(d.cover, 'image/jpeg').catch(() => null) : null;
      Native.release({ path: d.path, cover: d.cover });
      if (!queue.some(x => x.id === v.id)) return;                 // cancelled at the last moment
      try { await navigator.storage?.persist?.(); } catch {}
      await addLocal({ id: v.id, title: d.title || v.title, artist: d.artist || v.artist, duration: d.duration || v.duration, source: 'youtube', size: audioBlob.size }, audioBlob, cover);
      toast(`${d.title || v.title} is ready to play`); sendToPC();
    } catch (e) {
      if (e.code === 'CANCELLED') return;
      errors[v.id] = e.message || String(e); toast(errors[v.id], true);
    }
  }
  if (Native) Native.addListener('progress', e => {
    prog[e.id] = e.percent;
    document.querySelectorAll(`.get.busy[data-id="${CSS.escape(e.id)}"]`).forEach(b => { b.classList.toggle('wait', !e.percent); b.style.setProperty('--p', e.percent); b.firstElementChild.textContent = e.percent ? Math.round(e.percent) + '%' : ''; });
  });
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-f]'); if (!b) return;
    const id = b.dataset.id, a = b.dataset.f, v = (results || []).find(x => x.id === id) || queue.find(x => x.id === id);
    if (a === 'get') get(v);
    if (a === 'play') playList([id]);
    if (a === 'cancel') { queue = queue.filter(x => x.id !== id); save(); Native.cancel({ id }).catch(() => {}); redraw(); }
    if (a === 'chip') { search(b.dataset.q); }
    if (a === 'again') search(q);
  });
  return { view, bind, resume: pump };
})();
