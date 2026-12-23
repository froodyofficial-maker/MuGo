/* =====================================================================
   MuGo mini player — a small always-on-top bar with cover, title,
   progress and controls. Used by the native mini window (mini.html, via
   pywebview's bridge) and by the browser pop-out (Document PiP, where it
   talks to the main window directly). `bridge` = { state, cmd, close, open }.
   ===================================================================== */
const MiniPlayer = (() => {
  const fmt = t => { t = Math.max(0, t || 0); return Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'); };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function mount(doc, bridge) {
    doc.body.innerHTML = `
      <div class="mini" id="mini">
        <div class="mini-bg"><img alt=""></div>
        <div class="mini-slab" data-glass="slab"></div>
        <button class="mini-art" data-c="open" title="Open MuGo"><img alt=""><span class="ph">${icon('music')}</span></button>
        <div class="mini-meta">
          <div class="mini-title">Nothing playing</div>
          <div class="mini-artist"></div>
          <div class="mini-progress" data-c="seek"><div class="mini-fill"></div></div>
          <div class="mini-times"><span class="cur">0:00</span><span class="dur">0:00</span></div>
        </div>
        <div class="mini-ctrl">
          <button data-c="prev" title="Previous">${icon('prev')}</button>
          <button data-c="toggle" class="mini-play" title="Play / pause">${icon('play')}</button>
          <button data-c="next" title="Next">${icon('next')}</button>
        </div>
        <div class="mini-side">
          <button data-c="like" class="mini-like" title="Like">${icon('heart')}</button>
          <button data-c="open" title="Open MuGo">${icon('expand')}</button>
          <button data-c="close" title="Hide the mini player">${icon('close')}</button>
        </div>
      </div>`;
    const $ = s => doc.querySelector(s);
    let cur = null, ac = '', playing = null, liked = null, busy = false;
    function render(s) {
      $('#mini').classList.toggle('empty', !s);
      if (!s) { $('.mini-title').textContent = 'Nothing playing'; $('.mini-artist').textContent = 'Pick a song in MuGo'; return; }
      if (s.id !== cur) {
        cur = s.id;
        $('.mini-title').textContent = s.title; $('.mini-title').title = s.title;
        $('.mini-artist').textContent = s.artist || '';
        for (const img of doc.querySelectorAll('.mini-art img, .mini-bg img')) { if (s.thumb) img.src = s.thumb; else img.removeAttribute('src'); }
        $('.mini-art').classList.toggle('noimg', !s.thumb);
      }
      if (s.ac && s.ac[0] !== ac) { ac = s.ac[0]; doc.documentElement.style.setProperty('--ac', ac); doc.documentElement.style.setProperty('--on-ac', s.ac[1]); }
      if (s.playing !== playing) { playing = s.playing; $('.mini-play').innerHTML = icon(s.playing ? 'pause' : 'play'); $('#mini').classList.toggle('paused', !s.playing); }
      if (s.liked !== liked) { liked = s.liked; $('.mini-like').innerHTML = icon(s.liked ? 'heartFill' : 'heart'); $('.mini-like').classList.toggle('on', !!s.liked); }
      // the cover slowly drifts behind the glass as the song goes on
      $('.mini-bg img').style.objectPosition = `50% ${(s.d ? 20 + s.t / s.d * 60 : 50).toFixed(1)}%`;
      $('.mini-fill').style.width = (s.d ? Math.min(100, s.t / s.d * 100) : 0) + '%';
      $('.cur').textContent = fmt(s.t); $('.dur').textContent = fmt(s.d);
    }
    async function poll() {
      if (busy) return; busy = true;
      try { render(await bridge.state()); } catch {} finally { busy = false; }
    }
    doc.addEventListener('click', async e => {
      const b = e.target.closest('[data-c]'); if (!b) return;
      const c = b.dataset.c;
      if (c === 'close') return bridge.close();
      if (c === 'open') return bridge.open();
      let cmd = c;
      if (c === 'seek') { const r = b.getBoundingClientRect(); cmd = 'seek:' + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)).toFixed(4); }
      try { render(await bridge.cmd(cmd)); } catch {}
    });
    doc.addEventListener('keydown', e => {
      if (e.code === 'Space') { e.preventDefault(); bridge.cmd('toggle').then(render).catch(() => {}); }
      if (e.key === 'ArrowRight') bridge.cmd('next').then(render).catch(() => {});
      if (e.key === 'ArrowLeft') bridge.cmd('prev').then(render).catch(() => {});
    });
    poll();
    const timer = setInterval(poll, 500);
    return { stop: () => clearInterval(timer) };
  }
  return { mount };
})();
