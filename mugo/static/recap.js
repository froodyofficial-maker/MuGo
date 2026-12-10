/* =====================================================================
   MuGo — Monthly & Yearly Recaps (story cards, YouTube Recap style)
   Jan–Nov: Home shows last month's recap. December: the Yearly recap takes
   over (no monthly recap in December); in January the finished yearly
   recap stays up. All recaps live on the Recaps page.
   ===================================================================== */
const Recap = (() => {
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const name = p => /^\d{4}$/.test(p) ? `${p} Recap` : `${MONTHS[+p.slice(5) - 1]} ${p.slice(0, 4)} Recap`;
  const short = p => /^\d{4}$/.test(p) ? `Your ${p}` : `Your ${MONTHS[+p.slice(5) - 1]}`;
  /** the recap Home features right now */
  function featured() {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth() + 1;
    if (m === 12) return String(y);                 // December: the year in review
    if (m === 1) return String(y - 1);              // January: last year's finished recap
    return `${y}-${String(m - 1).padStart(2, '0')}`; // otherwise: last month
  }
  const cache = {};
  const get = p => cache[p] ||= req('GET', `/api/recap/${p}`).catch(() => null);

  async function fillBanner(el) {
    if (!el) return;
    const p = featured(), d = await get(p);
    if (!d || d.minutes < 1 || !el.isConnected) return;
    const top = d.topSongs[0], s = top && S.byId[top.id];
    el.innerHTML = `<div class="recap-banner ${/^\d{4}$/.test(p) ? 'yearly' : ''}" data-recap="${p}">
      <div class="rb-art">${s ? artBase(s) : `<div class="noart">${icon('sparkles')}</div>`}</div>
      <div class="rb-text"><small>${/^\d{4}$/.test(p) ? 'Your year in music is here' : 'Your monthly recap is ready'}</small>
        <b>${name(p)}</b><span>${d.minutes.toLocaleString()} minutes · ${d.songs} songs${top ? ` · #1 ${esc(top.title)}` : ''}</span></div>
      <button class="btn white">${icon('play')}<span>Watch</span></button></div>`;
    el.querySelector('[data-recap]').onclick = () => show(p);
  }

  /* ---------------- Recaps page ---------------- */
  const viewHTML = arg => `<div class="hero"><div><h1>Recaps<span class="g">.</span></h1>
      <p>Your listening, wrapped up every month, and the whole year every December.</p></div></div>
    <div class="recap-list" id="recapList"><div class="empty"><div class="mini-bar indet" style="width:160px;margin:0 auto"><div></div></div></div></div>`;
  async function afterRender(view, arg) {
    if (arg) setTimeout(() => show(arg), 50);
    let list; try { list = await req('GET', '/api/recaps'); } catch { list = { months: [], years: [] }; }
    const box = view.querySelector('#recapList'); if (!box) return;
    const all = [...list.years, ...list.months];
    if (!all.length) { box.innerHTML = `<div class="empty"><div class="bubble">${icon('sparkles')}</div><h3>Your first recap is on its way</h3><p>MuGo notes how long you listen to each song. Keep listening, and your recap appears here after the month ends (in December: your whole year).</p></div>`; return; }
    const cards = await Promise.all(all.map(async p => ({ p, d: await get(p) })));
    box.innerHTML = cards.filter(c => c.d).map(({ p, d }, i) => {
      const s = d.topSongs[0] && S.byId[d.topSongs[0].id];
      return `<button class="recap-card ${/^\d{4}$/.test(p) ? 'yearly' : ''}" style="--i:${i}" data-recap="${p}">
        <div class="rc-art">${s ? artBase(s) : `<div class="noart">${icon('music')}</div>`}</div>
        <div class="rc-k">${/^\d{4}$/.test(p) ? 'Yearly' : 'Monthly'}</div><b>${name(p)}</b>
        <span>${d.minutes.toLocaleString()} min · ${d.songs} songs</span></button>`;
    }).join('');
    box.onclick = e => { const b = e.target.closest('[data-recap]'); if (b) show(b.dataset.recap); };
  }

  /* ---------------- the story viewer ---------------- */
  let ov = null, timer = 0;
  const persona = hours => {
    const h = hours.indexOf(Math.max(...hours));
    if (h >= 22 || h < 5) return ['Night owl', 'Most of your listening happens after dark.'];
    if (h < 9) return ['Early bird', 'You start your day with music.'];
    if (h < 17) return ['Daytime groover', 'Music keeps your day moving.'];
    return ['Evening vibes', 'Your music comes alive after work.'];
  };
  const cover = id => { const s = S.byId[id]; return s && s.thumb ? `<img src="${thumb(s)}" alt="">` : `<div class="noart">${icon('music')}</div>`; };
  const fmtDay = iso => new Date(iso + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  function slides(p, d) {
    const yearly = /^\d{4}$/.test(p), top = d.topSongs[0], [pName, pText] = persona(d.hours), maxH = Math.max(1, ...d.hours);
    const out = [], label = yearly ? `${p} Recap` : `${MONTHS[+p.slice(5) - 1]} Recap`;
    out.push(`<div class="rs rs-intro"><div class="rs-mark"><img src="/static/icon.svg" alt=""><b>MuGo</b><span>Recap</span></div><div class="rs-k">${label}</div><h1>Your ${yearly ? 'year' : 'month'}<br>in music</h1>
      <p>${d.minutes.toLocaleString()} minutes, ${d.songs} songs and one #1. Tap to see it all.</p>${d.estimated ? '<small class="rs-est">Includes listening from before MuGo kept a full history, estimated from your play counts.</small>' : ''}<div class="rs-stack">${d.topSongs.slice(0, 3).map((t, i) => `<div style="--i:${i}">${cover(t.id)}</div>`).join('')}</div></div>`);
    out.push(`<div class="rs"><div class="rs-k">Time spent listening</div><h1 class="rs-big" data-count="${d.minutes}">0</h1><h2>minutes</h2>
      <p>That's ${(d.minutes / 60).toFixed(1)} hours of music across ${d.songs} song${d.songs === 1 ? '' : 's'}${d.plays ? ` and ${d.plays} plays` : ''}.</p></div>`);
    if (top) out.push(`<div class="rs rs-top"><div class="rs-k">Your top song</div><div class="rs-cover">${cover(top.id)}<span class="rs-num">#1</span></div>
      <h2>${esc(top.title)}</h2><p class="rs-sub">${esc(top.artist || '')}</p><div class="rs-pill">${Math.round(top.minutes)} minutes · ${top.plays} play${top.plays === 1 ? '' : 's'}</div></div>`);
    if (d.topSongs.length > 1) out.push(`<div class="rs"><div class="rs-k">Your top songs</div><h2>On repeat this ${yearly ? 'year' : 'month'}</h2><ol class="rs-list">${d.topSongs.slice(0, 5).map((t, i) => `
      <li style="--i:${i}"><span class="n">${i + 1}</span><div class="c">${cover(t.id)}</div><div><b>${esc(t.title)}</b><small>${esc(t.artist || '')}${t.artist ? ' · ' : ''}${Math.round(t.minutes)} min</small></div></li>`).join('')}</ol></div>`);
    if (d.topArtists.length) out.push(`<div class="rs"><div class="rs-k">Your top artists</div><h2>${esc(d.topArtists[0].name)}</h2><p class="rs-sub">was your #1 artist, with ${Math.round(d.topArtists[0].minutes)} minutes.</p>
      <ol class="rs-list artists">${d.topArtists.map((a, i) => `<li style="--i:${i}"><span class="n">${i + 1}</span><div><b>${esc(a.name)}</b><small>${Math.round(a.minutes)} minutes</small></div></li>`).join('')}</ol></div>`);
    out.push(`<div class="rs"><div class="rs-k">Your listening personality</div><h1>${pName}</h1><p>${pText}</p>
      <div class="rs-clock">${d.hours.map((h, i) => `<i style="--h:${h / maxH};--i:${i}" title="${i}:00"></i>`).join('')}</div><div class="rs-axis"><span>12am</span><span>12pm</span><span>11pm</span></div></div>`);
    if (d.bigDay) out.push(`<div class="rs"><div class="rs-k">Your biggest day</div><h1 class="rs-mid">${fmtDay(d.bigDay.date)}</h1><p>${d.bigDay.minutes} minutes of music in one day.</p>
      <div class="rs-row"><div><b>${d.days}</b><small>days with music</small></div><div><b>${d.streak}</b><small>day streak</small></div></div></div>`);
    if (d.added || d.edits) out.push(`<div class="rs"><div class="rs-k">You were busy</div><div class="rs-row big"><div><b data-count="${d.added}">0</b><small>songs added</small></div><div><b data-count="${d.edits}">0</b><small>Studio versions</small></div></div>
      <p>${d.editPlays ? `And you played your own edits ${d.editPlays} time${d.editPlays === 1 ? '' : 's'}.` : 'Every edit is a new way to hear a song.'}</p></div>`);
    if (yearly) { const maxM = Math.max(1, ...d.months), mi = d.months.indexOf(Math.max(...d.months));
      out.push(`<div class="rs"><div class="rs-k">Month by month</div><h1>${MONTHS[mi]}</h1><p>was your biggest month, with ${Math.round(d.months[mi])} minutes.</p>
        <div class="rs-months">${d.months.map((v, i) => `<div><i style="--h:${v / maxM};--i:${i}"></i><small>${MONTHS[i][0]}</small></div>`).join('')}</div></div>`); }
    out.push(`<div class="rs rs-pl"><div class="rs-k">Your Recap playlist</div><h2>Every song that made your ${yearly ? 'year' : 'month'}</h2>
      <div class="rs-grid">${d.topSongs.slice(0, 9).map((t, i) => `<div style="--i:${i}">${cover(t.id)}</div>`).join('')}</div>
      <p class="rs-sub">${Math.min(50, d.topSongs.length)} songs, in order of how much you played them.</p>
      <button class="btn white" data-playlist>${icon('listPlus')}<span>Save as playlist</span></button></div>`);
    out.push(`<div class="rs rs-outro"><div class="rs-k">${label}</div><h2>That's a wrap</h2><div class="rs-sum">
      <div><small>Minutes</small><b>${d.minutes.toLocaleString()}</b></div><div><small>Top song</small><b>${esc(top ? top.title : '—')}</b></div>
      <div><small>Top artist</small><b>${esc(d.topArtists[0]?.name || '—')}</b></div><div><small>Personality</small><b>${pName}</b></div></div>
      <button class="btn white" data-save>${icon('download')}<span>Save to share</span></button></div>`);
    return out;
  }
  async function show(p) {
    const d = await get(p);
    if (!d || d.minutes < 1) return toast('Not enough listening yet for this recap', { error: true });
    close();
    const ss = slides(p, d);
    ov = document.createElement('div');
    ov.className = 'recap-ov';
    ov.innerHTML = `<button class="icon-btn rv-close" title="Close (Esc)">${icon('close')}</button>
      <button class="rv-arrow prev" aria-label="Previous">${icon('chevronRight')}</button>
      <div class="rv-card"><div class="rv-bars">${ss.map(() => '<span><i></i></span>').join('')}</div>
        <div class="rv-stage">${ss.map((h, i) => `<section class="rv-slide" data-i="${i}" data-t="${i % 6}"><div class="rv-shapes"><i></i><i></i><i></i></div>${h}</section>`).join('')}</div>
        <button class="rv-nav prev" aria-label="Previous"></button><button class="rv-nav next" aria-label="Next"></button></div>
      <button class="rv-arrow next" aria-label="Next">${icon('chevronRight')}</button>`;
    document.body.appendChild(ov);
    let i = -1;
    const go = n => {
      if (n < 0) n = 0;
      if (n >= ss.length) return close();
      i = n;
      ov.querySelectorAll('.rv-slide').forEach((sl, k) => sl.classList.toggle('on', k === i));
      ov.querySelectorAll('.rv-bars span').forEach((b, k) => { b.className = k < i ? 'done' : k === i ? 'now' : ''; });
      ov.querySelectorAll('.rv-slide.on [data-count]').forEach(el => countUp(el, +el.dataset.count));
      clearTimeout(timer); timer = setTimeout(() => go(i + 1), i === ss.length - 1 ? 60000 : 7000);
    };
    ov.onclick = e => {
      if (e.target.closest('.rv-close')) return close();
      if (e.target.closest('[data-save]')) return saveImage(p, d);
      if (e.target.closest('[data-playlist]')) return savePlaylist(p, d);
      if (e.target.closest('.rv-nav.prev, .rv-arrow.prev')) return go(i - 1);
      if (e.target.closest('.rv-nav.next, .rv-arrow.next')) return go(i + 1);
      if (e.target === ov) return close();
    };
    ov.tabIndex = -1; ov.focus();
    ov.onkeydown = e => { if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(i + 1); } if (e.key === 'ArrowLeft') go(i - 1); };
    go(0);
  }
  function close() { clearTimeout(timer); ov?.remove(); ov = null; }
  function countUp(el, to) {
    const t0 = performance.now(), dur = 1400;
    const f = now => { const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e).toLocaleString(); if (k < 1 && el.isConnected) requestAnimationFrame(f); };
    requestAnimationFrame(f);
  }
  async function savePlaylist(p, d) {
    const ids = d.topSongs.map(t => t.id).filter(id => S.byId[id]);
    if (!ids.length) return toast('Those songs are no longer in your library', { error: true });
    await api.newPl({ name: `${/^\d{4}$/.test(p) ? p : MONTHS[+p.slice(5) - 1] + ' ' + p.slice(0, 4)} Recap`, songs: ids });
    toast('Recap playlist saved', { sub: `${ids.length} songs` }); refresh(true);
  }
  /** a 1080×1920 summary card to share */
  async function saveImage(p, d) {
    const cv = document.createElement('canvas'); cv.width = 1080; cv.height = 1920;
    const x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1080, 1920); g.addColorStop(0, '#2e1065'); g.addColorStop(.55, '#be185d'); g.addColorStop(1, '#ea580c');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    x.globalAlpha = .25; for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(200 + k * 160, 300 + (k % 2) * 900, 300, 0, 7); x.fillStyle = k % 2 ? '#fb923c' : '#a78bfa'; x.fill(); } x.globalAlpha = 1;
    const top = d.topSongs[0], s = top && S.byId[top.id];
    if (s && s.thumb) { const img = await new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = thumb(s); });
      if (img) { const side = Math.min(img.naturalWidth, img.naturalHeight); x.save(); x.beginPath(); x.roundRect(240, 330, 600, 600, 40); x.clip();
        x.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 240, 330, 600, 600); x.restore(); } }
    x.fillStyle = '#fff'; x.textAlign = 'center';
    x.font = '800 44px system-ui'; x.fillText('MuGo · ' + (/^\d{4}$/.test(p) ? p : MONTHS[+p.slice(5) - 1] + ' ' + p.slice(0, 4)) + ' Recap', 540, 210);
    x.font = '900 70px system-ui'; x.fillText((top ? top.title : 'My music').slice(0, 26), 540, 1040);
    x.font = '600 40px system-ui'; x.globalAlpha = .8; x.fillText('my #1 song', 540, 1100); x.globalAlpha = 1;
    const stat = (label, val, y) => { x.font = '600 38px system-ui'; x.globalAlpha = .75; x.fillText(label, 540, y); x.globalAlpha = 1; x.font = '900 76px system-ui'; x.fillText(val, 540, y + 82); };
    stat('minutes listened', d.minutes.toLocaleString(), 1230);
    stat('top artist', (d.topArtists[0]?.name || '—').slice(0, 24), 1420);
    stat('listening style', persona(d.hours)[0], 1610);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `MuGo ${name(p)}.png`; a.click();
    toast('Saved your recap image');
  }
  return { featured, fillBanner, viewHTML, afterRender, show };
})();
window.Recap = Recap;
