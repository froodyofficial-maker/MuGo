/* =====================================================================
   MuGo — Tape table (optional "Tape mode", Settings → Fun)
   Every song is a 3D cassette lying on a wooden table next to a cassette
   player. Drag tapes around (they stay where you leave them). Click a tape
   to pick it up and look at it in 3D. To play one: press ⏏ to open the
   player's door, drag the tape into it, and the door shuts and it plays.
   ===================================================================== */
const Tapes = (() => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const SHELLS = [
    { shell: 'rgba(28,27,34,.95)', edge: '#1b1a21' }, { shell: 'rgba(206,213,228,.55)', edge: 'rgba(170,178,196,.85)' },
    { shell: 'rgba(238,235,228,.97)', edge: '#d4d0c5' }, { shell: 'rgba(214,40,74,.86)', edge: '#9c1c37' },
    { shell: 'rgba(37,99,235,.84)', edge: '#1e3a8a' }, { shell: 'rgba(30,180,150,.82)', edge: '#11705f' },
    { shell: 'rgba(245,165,30,.88)', edge: '#b06a0a' }, { shell: 'rgba(139,72,220,.86)', edge: '#5b21b6' },
  ];
  const STRIPES = [['#f472b6', '#a78bfa'], ['#fb923c', '#facc15'], ['#22d3ee', '#3b82f6'], ['#4ade80', '#14b8a6'], ['#f43f5e', '#fb923c'], ['#a78bfa', '#22d3ee']];
  function hash(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  const styleFor = s => { const h = hash(s.parent || s.id), sh = SHELLS[h % SHELLS.length], st = STRIPES[(h >>> 8) % STRIPES.length];
    return `--shell:${sh.shell};--shell-edge:${sh.edge};--label-accent:${st[0]};--label-accent2:${st[1]}`; };
  const screws = seed => [1, 2, 3, 4, 5].map(i => `<span class="screw s${i}" style="--sr:${(seed * (i + 3) * 37) % 180}deg"></span>`).join('');
  function modelHTML(s, side = 'A') {
    const h = hash(s.id);
    const art = s.thumb ? `<img src="${thumb(s)}" alt="" loading="lazy" draggable="false">` : `<div class="noart">${icon('music')}</div>`;
    const mins = Math.max(30, Math.ceil((s.duration || 0) / 60 / 15) * 15 * 2);
    return `<div class="tape-model">
      <div class="tf tf-back">${screws(h)}<div class="t-label back"><div class="t-strip"><span class="t-side">B</span><span class="t-title">${esc(s.artist || 'MuGo mixtape')}</span><span class="t-type">${fmt(s.duration || 0)}</span></div></div></div>
      <div class="tf tf-top"></div><div class="tf tf-bottom"></div><div class="tf tf-left"></div><div class="tf tf-right"></div>
      <div class="tf tf-front"><div class="t-label"><div class="t-art">${art}</div>
          <div class="t-strip"><span class="t-side">${side}</span><span class="t-title">${esc(s.title)}</span><span class="t-type">C-${mins}</span></div>
          <div class="t-window"><div class="t-band"></div>
            <div class="reel l"><div class="pack"></div><div class="hub"></div></div>
            <div class="reel r"><div class="pack"></div><div class="hub"></div></div></div></div>
        <div class="t-bottom"><i></i><i></i><i></i><i></i><b></b></div>${screws(h)}</div></div>`;
  }

  /* ---------------- synthesised sound effects ---------------- */
  let sctx;
  function sfx(kind) {
    try {
      sctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (sctx.state === 'suspended') sctx.resume();
      const t = sctx.currentTime, out = sctx.createGain(); out.gain.value = .3; out.connect(sctx.destination);
      const noise = dur => { const b = sctx.createBuffer(1, Math.ceil(sctx.sampleRate * dur), sctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const n = sctx.createBufferSource(); n.buffer = b; return n; };
      const env = (node, a, d, peak = 1) => { const g = sctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(.001, t + a + d); node.connect(g); g.connect(out); };
      if (kind === 'clunk') {
        const n = noise(.2), f = sctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; n.connect(f); env(f, .002, .14, 1.2); n.start(t);
        const o = sctx.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(55, t + .15); env(o, .002, .18, .9); o.start(t); o.stop(t + .25);
      } else if (kind === 'click') {
        const n = noise(.05), f = sctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2600; f.Q.value = 2; n.connect(f); env(f, .001, .035, 1.4); n.start(t);
      } else if (kind === 'tap') {
        const n = noise(.06), f = sctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 1.4; n.connect(f); env(f, .001, .05, .8); n.start(t);
      } else if (kind === 'spring') {
        const o = sctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(420, t); o.frequency.exponentialRampToValueAtTime(180, t + .25); env(o, .003, .25, .35); o.start(t); o.stop(t + .3);
        const n = noise(.08), f = sctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1800; n.connect(f); env(f, .001, .06, .7); n.start(t);
      }
    } catch {}
  }

  /* ---------------- state ---------------- */
  const POS_KEY = 'tapePos', DECK_KEY = 'tapeDeck';
  let root = null, table = null, deck = null, raf = 0, drag = null, inspectEl = null;
  let pos = store.get(POS_KEY, {});          // id → {x: fraction of table width, y: px, r: degrees}
  let inDeck = store.get(DECK_KEY, null);    // id of the tape in the player
  let doorOpen = false;
  const TAPE_W = 168, TAPE_H = 106;          // on-table size (model 260×164 × .645)
  let page = 0, src = store.get('tapeSrc', 'all');
  /** the tapes for the chosen source (all songs, Liked or a playlist), most played first */
  function list() {
    let arr = S.songs.filter(ready);
    if (src === 'liked') arr = arr.filter(s => s.liked);
    else if (src !== 'all') { const p = S.playlists.find(p => p.id === src); if (!p) { src = 'all'; } else { const ids = new Set(p.songs); arr = arr.filter(s => ids.has(s.id)); } }
    const order = new Map(S.songs.map((s, i) => [s.id, i]));
    return arr.sort((a, b) => (b.plays || 0) - (a.plays || 0) || order.get(a.id) - order.get(b.id));
  }
  /** spots on the table that don't need scrolling: beside the player, then two rows under it */
  function grid() {
    const W = table.clientWidth, k = Math.min(.62, Math.max(.36, (W - 40) / 980 * .62));
    const dw = 980 * k, dh = 560 * k, dx = 24, dy = 34, cellW = TAPE_W + 26, cellH = TAPE_H + 46;
    const spots = [];
    const rightX = dx + dw + 30, rightCols = Math.max(0, Math.floor((W - rightX - 10) / cellW));
    for (let row = 0; row < Math.floor((dh + 20) / cellH); row++) for (let c = 0; c < rightCols; c++) spots.push([rightX + c * cellW, dy + row * cellH]);
    const cols = Math.max(1, Math.floor((W - 20) / cellW)), y0 = dy + dh + 50;
    return { W, k, dx, dy, dw, dh, cellW, cellH, spots, cols, y0, per: Math.max(6, spots.length + cols * 2) };
  }
  let perPage = 12;
  function pageInfo() {
    const all = list(), pages = Math.max(1, Math.ceil(all.length / perPage));
    page = Math.min(page, pages - 1);
    return { all, pages, shown: all.slice(page * perPage, page * perPage + perPage) };
  }
  const songs = () => pageInfo().shown;

  const deckHTML = () => `<div class="tt-deck"><div class="tt-deck-in"><div class="deck-model">
      <div class="deck-handle"></div>
      <div class="deck-body">
        <div class="spk"><div class="spk-grill"><div class="spk-cone"></div></div><div class="spk-brand">MUGO</div></div>
        <div class="deck-center">
          <div class="deck-display">
            <div class="vu" data-vu="l"><div class="vu-face"></div><div class="vu-needle"></div><div class="vu-label">VU · L</div></div>
            <div class="vfd"><div class="vfd-marquee"><span>OPEN THE DOOR · INSERT A TAPE</span></div>
              <div class="vfd-row"><span class="vfd-time">--:--</span><div class="vfd-bars">${'<i></i>'.repeat(14)}</div></div></div>
            <div class="vu" data-vu="r"><div class="vu-face"></div><div class="vu-needle"></div><div class="vu-label">VU · R</div></div>
          </div>
          <div class="deck-bay"><div class="bay-slot"></div><div class="deck-door"></div><div class="bay-hint">Drop the tape here</div></div>
          <div class="deck-keys">
            <button class="dkey rec" data-dk="rec" title="REC · open this song in the Studio">${icon('disc')}</button>
            <button class="dkey" data-dk="rew" title="Rewind 10 s">${icon('rew')}</button>
            <button class="dkey" data-dk="play" title="Play / pause">${icon('play')}</button>
            <button class="dkey" data-dk="ffwd" title="Forward 10 s">${icon('ffwd')}</button>
            <button class="dkey" data-dk="stop" title="Stop">${icon('stop')}</button>
            <button class="dkey eject" data-dk="eject" title="Open the door / eject">${icon('eject')}</button>
          </div>
        </div>
        <div class="spk"><div class="spk-grill"><div class="spk-cone"></div></div><div class="spk-brand">MUGO</div></div>
      </div>
      <div class="deck-brand">MuGo<small>STEREO CASSETTE DECK</small></div>
      <div class="deck-leds"><span class="led on"></span>POWER<span class="led play"></span>PLAY</div>
    </div></div></div>`;

  function mount(view, animate) {
    if (root && root.isConnected) return sync();
    view.innerHTML = `<div class="tt ${animate ? 'enter' : ''}">
      <div class="hero tt-hero"><div><h1>Tape table<span class="g">.</span></h1>
        <p>Press <b>⏏</b> to open the player, drag a tape in, and it plays. Click a tape to pick it up and look at it.</p></div>
        <div class="tt-actions"><button class="btn ghost" data-tt="tidy">${icon('grip')}<span>Tidy up</span></button>
        <button class="btn ghost" data-tt="scatter">${icon('shuffle')}<span>Scatter</span></button></div></div>
      <div class="tt-bar"><label class="tt-src"><span>Tapes from</span><select data-tt="src"></select></label>
        <span class="tt-sort">${icon('chart')}Most played first</span>
        <div class="tt-pager"><button class="icon-btn" data-tt="prev" title="Previous tapes">${icon('chevronLeft')}</button>
          <span class="tt-count"></span>
          <button class="icon-btn" data-tt="next" title="Next tapes">${icon('chevronRight')}</button></div></div>
      <div class="tt-table"><div class="tt-wood"></div>${deckHTML()}</div></div>`;
    root = view.firstElementChild; table = root.querySelector('.tt-table'); deck = root.querySelector('.tt-deck');
    root.querySelector('[data-tt="tidy"]').onclick = () => { pos = {}; store.set(POS_KEY, pos); layout(true); };
    root.querySelector('[data-tt="scatter"]').onclick = () => { scatter(); layout(true); };
    root.querySelector('[data-tt="prev"]').onclick = () => turn(-1);
    root.querySelector('[data-tt="next"]').onclick = () => turn(1);
    root.querySelector('[data-tt="src"]').onchange = e => { src = e.target.value; store.set('tapeSrc', src); page = 0; turn(0); };
    deck.addEventListener('click', deckClick);
    table.addEventListener('pointerdown', down);
    addEventListener('resize', onResize);
    sync();
    if (inDeck && S.byId[inDeck]) putInSlot(inDeck); else inDeck = null;
    setDoor(false, true);
    loop();
  }
  const onResize = () => layout();
  function unmount() {
    if (!root) return;
    cancelAnimationFrame(raf); raf = 0;
    removeEventListener('resize', onResize);
    closeInspect();
    root = table = deck = null;
  }

  /** the source menu, page counter and arrows */
  function bar(info) {
    const sel = root.querySelector('[data-tt="src"]');
    const opts = [['all', 'All songs'], ['liked', 'Liked songs'], ...S.playlists.filter(p => p.songs.length).map(p => [p.id, p.name])];
    const html = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    if (sel.dataset.h !== html) { sel.innerHTML = html; sel.dataset.h = html; }
    sel.value = src;
    const n = info.all.length, a = n ? page * perPage + 1 : 0, b = Math.min(n, (page + 1) * perPage);
    root.querySelector('.tt-count').innerHTML = n ? `<b>${a}–${b}</b> of ${n}` : 'No tapes';
    root.querySelector('[data-tt="prev"]').disabled = page <= 0;
    root.querySelector('[data-tt="next"]').disabled = page >= info.pages - 1;
    root.querySelector('.tt-pager').hidden = info.pages <= 1;
  }
  /** flip to the next / previous set of tapes (0 = redraw this one) */
  function turn(d) {
    const info = pageInfo(), to = Math.max(0, Math.min(info.pages - 1, page + d));
    if (d && to === page) return;
    const old = [...table.querySelectorAll('.tt-tape:not(.in-deck)')];
    old.forEach(el => { el.classList.add('leaving'); el.style.setProperty('--dir', d < 0 ? 1 : -1); });
    if (d) sfx('tap');
    page = to;
    setTimeout(() => { old.forEach(el => el.remove()); sync(true, d); }, old.length ? 260 : 0);
  }
  /** add/remove tape elements to match this page of the library */
  function sync(dealt, dir = 1) {
    if (!table) return;
    perPage = grid().per;
    const info = pageInfo();
    bar(info);
    const want = info.shown.map(s => s.id);
    if (inDeck && S.byId[inDeck] && !want.includes(inDeck)) want.push(inDeck);   // the tape in the player stays
    const have = new Map([...table.querySelectorAll('.tt-tape')].map(el => [el.dataset.id, el]));
    want.forEach((id, i) => {
      const s = S.byId[id];
      let el = have.get(id);
      if (el) have.delete(id);
      else {
        el = document.createElement('div');
        el.className = 'tt-tape'; el.dataset.id = s.id;
        el.style.cssText = styleFor(s);
        el.innerHTML = `<div class="tape">${modelHTML(s)}</div><div class="tt-shadow"></div><div class="tt-name">${esc(s.title)}</div>`;
        if (dealt) { el.classList.add('dealt'); el.style.setProperty('--dir', dir < 0 ? -1 : 1); el.style.animationDelay = Math.min(i, 14) * 35 + 'ms';
          el.addEventListener('animationend', () => el.classList.remove('dealt'), { once: true }); }
      }
      el.title = `${s.title}${s.plays ? ` · played ${s.plays} time${s.plays === 1 ? '' : 's'}` : ''}`;
      table.appendChild(el);            // keeps DOM order = most played first
    });
    for (const el of have.values()) el.remove();
    layout();
  }

  /** where every tape sits; un-placed tapes go into a neat grid beside/below the player */
  function layout(animated) {
    if (!table) return;
    const { W, k, dx, dy, dh, cellW, cellH, spots, cols, y0, per } = grid();
    if (per !== perPage && !animated && root) { const first = page * perPage; perPage = per; page = Math.floor(first / per); return sync(); }
    deck.style.setProperty('--k', k);
    deck.style.left = dx + 'px'; deck.style.top = dy + 'px';
    const els = [...table.querySelectorAll('.tt-tape:not(.leaving)')];
    // free spots: right of the deck while there is room, then full-width rows below it
    let maxY = dy + dh;
    let si = 0;
    for (const el of els) {
      const id = el.dataset.id, inPlayer = id === inDeck;
      el.classList.toggle('in-deck', inPlayer);
      if (inPlayer) continue;
      let p = pos[id], x, y, r;
      if (p) { x = p.x * W; y = p.y; r = p.r; }
      else {
        if (si < spots.length) [x, y] = spots[si];
        else { const j = si - spots.length; x = 14 + (j % cols) * cellW; y = y0 + Math.floor(j / cols) * cellH; }
        si++; r = ((hash(id) % 15) - 7);
      }
      x = Math.max(0, Math.min(W - TAPE_W, x));
      el.classList.toggle('glide', !!animated);
      el.style.transform = `translate(${x}px, ${y}px)`; el.style.setProperty('--r', r + 'deg');
      el._x = x; el._y = y; el._r = r;
      maxY = Math.max(maxY, y + cellH);
    }
    table.style.height = Math.max(maxY + 60, innerHeight - 260) + 'px';
    if (animated) setTimeout(() => els.forEach(e => e.classList.remove('glide')), 700);
  }
  function scatter() {
    const W = table.clientWidth, H = table.clientHeight, dk = deck.getBoundingClientRect(), tb = table.getBoundingClientRect();
    const box = { x0: dk.left - tb.left - TAPE_W, x1: dk.right - tb.left, y0: dk.top - tb.top - TAPE_H, y1: dk.bottom - tb.top };
    for (const s of songs()) {
      let x, y, n = 0;
      do { x = Math.random() * (W - TAPE_W); y = 20 + Math.random() * (Math.max(H, 700) - TAPE_H - 80); } while (n++ < 30 && x > box.x0 && x < box.x1 && y > box.y0 && y < box.y1);
      pos[s.id] = { x: x / W, y, r: Math.round(Math.random() * 50 - 25) };
    }
    store.set(POS_KEY, pos);
  }

  /* ---------------- dragging + clicking tapes ---------------- */
  function down(e) {
    const el = e.target.closest('.tt-tape'); if (!el || e.button > 0 || el.classList.contains('in-deck')) return;
    e.preventDefault();
    const tb = table.getBoundingClientRect();
    drag = { el, sx: e.clientX, sy: e.clientY, ox: el._x, oy: el._y, moved: false, tb };
    el.setPointerCapture(e.pointerId);
    el.onpointermove = move; el.onpointerup = el.onpointercancel = up;
  }
  function move(e) {
    if (!drag) return;
    const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) { drag.moved = true; drag.el.classList.add('lifted'); sfx('tap'); }
    const x = drag.ox + dx, y = Math.max(-20, drag.oy + dy);
    drag.el.style.transform = `translate(${x}px, ${y}px)`; drag.el._x = x; drag.el._y = y;
    // tilt with the motion, like it's being carried
    drag.el.style.setProperty('--tilt', Math.max(-14, Math.min(14, (e.movementX || 0) * 1.5)) + 'deg');
    deck.classList.toggle('hover', overBay(e));
  }
  function overBay(e) {
    const b = deck.querySelector('.deck-bay').getBoundingClientRect();
    return e.clientX > b.left - 30 && e.clientX < b.right + 30 && e.clientY > b.top - 30 && e.clientY < b.bottom + 30;
  }
  function up(e) {
    const d = drag; drag = null; if (!d) return;
    d.el.onpointermove = d.el.onpointerup = d.el.onpointercancel = null;
    d.el.classList.remove('lifted'); d.el.style.removeProperty('--tilt'); deck.classList.remove('hover');
    if (!d.moved) return inspect(d.el.dataset.id);
    if (overBay(e)) {
      if (!doorOpen) { bump(d); return hint(inDeck ? 'There is already a tape in the player. Press ⏏ to eject it.' : 'The door is closed. Press ⏏ to open the cassette door first.'); }
      if (inDeck) { bump(d); return hint('Eject the tape that is in the player first (⏏).'); }
      return insert(d.el);
    }
    sfx('tap');
    pos[d.el.dataset.id] = { x: d.el._x / table.clientWidth, y: d.el._y, r: d.el._r ?? 0 };
    store.set(POS_KEY, pos);
    layout();
  }
  function bump(d) {   // slide back to where it came from
    sfx('tap');
    d.el.classList.add('glide'); d.el.style.transform = `translate(${d.ox}px, ${d.oy}px)`; d.el._x = d.ox; d.el._y = d.oy;
    deck.classList.add('nope'); setTimeout(() => { d.el.classList.remove('glide'); deck.classList.remove('nope'); }, 600);
  }
  let hintT = 0;
  function hint(msg) {
    let h = root.querySelector('.tt-hint');
    if (!h) { h = document.createElement('div'); h.className = 'tt-hint'; deck.appendChild(h); }
    h.textContent = msg; h.classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => h.classList.remove('on'), 3200);
  }

  /* ---------------- the player ---------------- */
  function setDoor(open, silent) {
    doorOpen = open;
    deck.querySelector('.deck-model').classList.toggle('open', open);
    if (!silent) sfx(open ? 'spring' : 'clunk');
    vfd();
  }
  function putInSlot(id) {
    const s = S.byId[id], slot = deck.querySelector('.bay-slot');
    slot.innerHTML = s ? `<div class="tape" style="${styleFor(s)};--s:${(slot.offsetWidth || 400) / 260}">${modelHTML(s)}</div>` : '';
    vfd();
  }
  async function insert(el) {
    const id = el.dataset.id, s = S.byId[id]; if (!s) return;
    const slot = deck.querySelector('.bay-slot').getBoundingClientRect(), tb = table.getBoundingClientRect();
    // fly the tape into the bay, upright
    el.classList.add('glide', 'inserting');
    el.style.transform = `translate(${slot.left - tb.left + (slot.width - TAPE_W) / 2}px, ${slot.top - tb.top + (slot.height - TAPE_H) / 2}px)`;
    el.style.setProperty('--r', '0deg');
    inDeck = id; store.set(DECK_KEY, id);
    await wait(480);
    el.classList.remove('glide', 'inserting');
    putInSlot(id); layout();
    sfx('click');
    await wait(160);
    setDoor(false);
    await wait(380);
    press('play');
    Player.playList([id]);   // only this tape: the deck stops at its end, like a real one
  }
  async function eject() {
    if (!inDeck) return setDoor(!doorOpen);
    const id = inDeck;
    Player.pause();
    setDoor(true);
    await wait(260);
    sfx('spring');
    inDeck = null; store.set(DECK_KEY, null);
    putInSlot(null);
    // the tape pops out onto the table just below the player
    const dk = deck.getBoundingClientRect(), tb = table.getBoundingClientRect();
    pos[id] = { x: (dk.left - tb.left + dk.width / 2 - TAPE_W / 2) / table.clientWidth, y: dk.bottom - tb.top + 14, r: Math.round(Math.random() * 16 - 8) };
    store.set(POS_KEY, pos);
    layout();
    const el = table.querySelector(`.tt-tape[data-id="${CSS.escape(id)}"]`);
    if (el) { el.classList.add('popped'); setTimeout(() => el.classList.remove('popped'), 700); }
  }
  function press(k) {
    const b = deck.querySelector(`[data-dk="${k}"]`); if (!b) return;
    b.classList.add('down'); sfx('click'); setTimeout(() => b.classList.remove('down'), 160);
  }
  function deckClick(e) {
    const b = e.target.closest('[data-dk]');
    if (!b) { if (e.target.closest('.deck-bay') && !inDeck) { press('eject'); setDoor(!doorOpen); } return; }
    const k = b.dataset.dk; press(k);
    if (k === 'eject') return eject();
    if (!inDeck) return hint('Open the door (⏏) and drag a tape in to play it.');
    if (doorOpen) setDoor(false);
    const mine = Player.current === inDeck;
    if (k === 'play') { if (!mine) Player.playList([inDeck]); else audio.paused ? Player.play() : Player.pause(); }
    if (k === 'stop' && mine) { Player.pause(); audio.currentTime = 0; }
    if (k === 'rew' && mine) audio.currentTime = Math.max(0, audio.currentTime - 10);
    if (k === 'ffwd' && mine) audio.currentTime = Math.min((audio.duration || 0) - .5, audio.currentTime + 10);
    if (k === 'rec') location.hash = '#/editor/' + inDeck;
  }
  function vfd() {
    if (!deck) return;
    const s = inDeck && S.byId[inDeck], m = deck.querySelector('.vfd-marquee span');
    const txt = s ? `${s.title}${s.artist ? ' · ' + s.artist : ''}`.toUpperCase() : doorOpen ? 'DRAG A TAPE INTO THE PLAYER' : 'PRESS ⏏ TO OPEN · INSERT A TAPE';
    if (m.textContent !== txt) m.textContent = txt;
  }

  /** VU needles, speaker cones, reels and the display follow the music */
  let vuL = 0, vuR = 0;
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!deck) return;
    const mine = inDeck && Player.current === inDeck, playing = mine && !audio.paused;
    deck.classList.toggle('playing', !!playing);
    let lvl = 0, bass = 0;
    if (playing && typeof analyser !== 'undefined' && analyser && freq) {
      analyser.getByteFrequencyData(freq);
      for (let i = 0; i < 40; i++) lvl += freq[i]; lvl /= 40 * 255; bass = (freq[0] + freq[1] + freq[2]) / 765;
    }
    vuL += (lvl * 1.25 + Math.random() * .03 * lvl - vuL) * .25; vuR += (lvl * 1.2 + Math.random() * .05 * lvl - vuR) * .25;
    deck.querySelector('[data-vu="l"] .vu-needle').style.setProperty('--needle', `${-48 + Math.min(1.05, vuL) * 92}deg`);
    deck.querySelector('[data-vu="r"] .vu-needle').style.setProperty('--needle', `${-48 + Math.min(1.05, vuR) * 92}deg`);
    deck.querySelectorAll('.spk-cone').forEach(c => c.style.setProperty('--pump', 1 + bass * .09));
    deck.querySelector('.led.play').classList.toggle('on', !!playing);
    const tm = deck.querySelector('.vfd-time'); tm.textContent = mine ? fmt(audio.currentTime || 0) : '--:--';
    const bars = deck.querySelectorAll('.vfd-bars i');
    bars.forEach((b, i) => { b.style.height = (playing && freq ? 2 + freq[Math.floor(i * 4)] / 255 * 20 : 2) + 'px'; });
    deck.querySelector('[data-dk="play"]').innerHTML = icon(playing ? 'pause' : 'play');
    // tape winds from the left reel to the right one as the song plays
    if (mine && audio.duration) {
      const f = audio.currentTime / audio.duration, slot = deck.querySelector('.bay-slot');
      slot.style.setProperty('--packL', .55 + .45 * (1 - f)); slot.style.setProperty('--packR', .55 + .45 * f);
    }
    vfd();
  }

  /* ---------------- 3D inspect ---------------- */
  function inspect(id) {
    const s = S.byId[id]; if (!s) return;
    closeInspect(); sfx('tap');
    inspectEl = document.createElement('div');
    inspectEl.className = 'tt-inspect';
    inspectEl.innerHTML = `<div class="tti-stage"><div class="tape tti-tape" style="${styleFor(s)}">${modelHTML(s)}</div><div class="tti-shadow"></div></div>
      <div class="tti-info"><small>Cassette</small><b>${esc(s.title)}</b><span>${esc(s.artist || 'Unknown artist')} · ${fmt(s.duration || 0)}</span>
        <p>Drag to turn it around. To play it, put it in the player.</p>
        <div class="tti-btns"><button class="btn white" data-tti="load">${icon('eject')}<span>Put it in the player</span></button>
        <button class="btn ghost" data-tti="flip">${icon('refresh')}<span>Flip</span></button>
        <button class="btn ghost" data-tti="close">${icon('close')}<span>Put it down</span></button></div></div>`;
    document.body.appendChild(inspectEl);
    const model = inspectEl.querySelector('.tape-model');
    let rx = -12, ry = -24, vx = 0, vy = .12, dragging = false, lx = 0, ly = 0, raf2 = 0;
    const spin = () => {
      if (!inspectEl) return;
      if (!dragging) { ry += vy; rx += vx; vx *= .95; vy += (.12 - vy) * .02; rx += (-12 - rx) * .015; }
      model.style.transform = `scale(var(--s)) rotateX(${rx}deg) rotateY(${ry}deg)`;
      raf2 = requestAnimationFrame(spin);
    };
    spin();
    const st = inspectEl.querySelector('.tti-stage');
    st.onpointerdown = e => { dragging = true; lx = e.clientX; ly = e.clientY; st.setPointerCapture(e.pointerId); };
    st.onpointermove = e => { if (!dragging) return; vy = (e.clientX - lx) * .5; vx = -(e.clientY - ly) * .5; ry += vy; rx += vx; lx = e.clientX; ly = e.clientY; };
    st.onpointerup = st.onpointercancel = () => { dragging = false; };
    inspectEl.onclick = async e => {
      const b = e.target.closest('[data-tti]');
      if (!b) { if (e.target === inspectEl) closeInspect(); return; }
      if (b.dataset.tti === 'close') closeInspect();
      if (b.dataset.tti === 'flip') { vy = 9; }
      if (b.dataset.tti === 'load') {
        closeInspect();
        if (inDeck === id) return hint('This tape is already in the player.');
        if (inDeck) await eject(); else { press('eject'); setDoor(true); }
        await wait(450);
        const el = table?.querySelector(`.tt-tape[data-id="${CSS.escape(id)}"]`); if (el) insert(el);
      }
    };
    inspectEl._stop = () => cancelAnimationFrame(raf2);
    requestAnimationFrame(() => inspectEl?.classList.add('on'));
  }
  function closeInspect() { if (!inspectEl) return; inspectEl._stop(); const el = inspectEl; inspectEl = null; el.classList.remove('on'); setTimeout(() => el.remove(), 300); }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && inspectEl) { e.stopPropagation(); closeInspect(); } }, true);

  return { mount, unmount, sync };
})();
window.Tapes = Tapes;
