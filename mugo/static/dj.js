/* =====================================================================
   MuGo — DJ show. Songs saved in 16D with the "DJ hall" room play with a
   live night-club scene: a DJ on stage between two speaker stacks, the
   song's cover on the big screen behind, moving lights, lasers and a crowd,
   all driven by the music (bass = speakers + crowd, kicks = strobes).
   Can be turned off in Settings → Fun, or from the scene itself.
   ===================================================================== */
const DJ = (() => {
  let ov = null, cv = null, x = null, raf = 0, songId = null, cover = null, scene = null;
  const lvl = { bass: 0, mid: 0, high: 0, kick: 0, hist: [], last: 0, drop: 0, energy: 0 };
  const rnd = (a, b) => a + Math.random() * (b - a);
  const isOpen = () => !!ov;

  /** decide whether a song gets the show (called on every track change) */
  function onSong(s) {
    // DJ hall versions, and every 16D song (including ones made before the DJ hall existed)
    const is16D = s && (s.scene === 'dj' || (s.tags || []).includes('16D') || /\b16D\b/i.test(s.title || ''));
    const want = is16D && store.get('djShow', true) && Player.userStarted;
    if (!want) { if (ov) close(); return; }
    if (ov) { setSong(s); return; }
    const go = () => { if (Player.current === s.id && !ov) open(); };
    if (!audio.paused) setTimeout(go, 350); else audio.addEventListener('playing', go, { once: true });
  }

  function setSong(s) {
    songId = s.id; cover = null;
    if (s.thumb) { const i = new Image(); i.onload = () => { if (songId === s.id) cover = i; }; i.src = thumb(s); }
    if (ov) { ov.querySelector('.dj-t b').textContent = s.title; ov.querySelector('.dj-t span').textContent = s.artist || ''; }
  }

  function build() {
    // a fixed random world, re-made for each opening
    const HAIR = ['short', 'long', 'bun', 'cap', 'curly', 'pony'];
    scene = {
      stars: Array.from({ length: 180 }, () => ({ x: Math.random(), y: Math.random() * .42, r: rnd(.4, 1.5), p: rnd(0, 6) })),
      city: Array.from({ length: 46 }, (_, i) => ({ x: i / 46, w: rnd(.012, .03), h: rnd(.03, .11), win: Math.random() })),
      heads: Array.from({ length: 10 }, (_, i) => ({ x: (i + .5) / 10, ph: rnd(0, 6), ang: Math.PI / 2, I: 0 })),
      light: { pat: 0, pal: 0, kicks: 0, since: 0, last: 0, dropOn: false, laser: 0 },
      crowd: [], confetti: [], jets: 0,
      flash: 0, hue: 280, t0: performance.now(),
    };
    for (let row = 0; row < 6; row++) {
      const n = 22 + row * 7;
      for (let i = 0; i < n; i++) scene.crowd.push({
        row, x: (i + rnd(-.4, .4)) / n, s: rnd(.86, 1.14), ph: rnd(0, 6), hands: Math.random(), hair: HAIR[Math.floor(Math.random() * HAIR.length)],
        stick: Math.random() < .12 ? Math.floor(rnd(0, 360)) : -1, phone: Math.random() < .06, lean: rnd(-.15, .15), shade: rnd(0, 1),
      });
    }
    scene.crowd.sort((a, b) => a.row - b.row);
  }

  function open() {
    const s = S.byId[Player.current]; if (!s || ov) return;
    build();
    ov = document.createElement('div');
    ov.className = 'dj-ov';
    ov.innerHTML = `<canvas></canvas>
      <div class="dj-top"><div class="dj-badge"><i></i>LIVE · DJ HALL</div>
        <button class="icon-btn dj-x" title="Close (Esc)">${icon('close')}</button></div>
      <div class="dj-bottom"><div class="dj-t"><b></b><span></span></div>
        <div class="dj-ctl"><button class="icon-btn" data-dj="prev">${icon('prev')}</button>
          <button class="dj-play" data-dj="play"></button><button class="icon-btn" data-dj="next">${icon('next')}</button></div>
        <label class="dj-off"><input type="checkbox"> Don't show the DJ scene</label></div>`;
    document.body.appendChild(ov);
    cv = ov.querySelector('canvas'); x = cv.getContext('2d');
    setSong(s); syncPlay();
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-dj]');
      if (e.target.closest('.dj-x')) return close();
      if (!b) return;
      if (b.dataset.dj === 'play') audio.paused ? Player.play() : audio.pause();
      if (b.dataset.dj === 'next') $('#pNext')?.click();
      if (b.dataset.dj === 'prev') $('#pPrev')?.click();
    });
    ov.querySelector('.dj-off input').onchange = e => { store.set('djShow', !e.target.checked); if (e.target.checked) { toast('DJ scene turned off', { sub: 'Turn it back on in Settings → Fun' }); close(); } };
    audio.addEventListener('play', syncPlay); audio.addEventListener('pause', syncPlay);
    document.addEventListener('keydown', key, true);
    requestAnimationFrame(() => ov && ov.classList.add('on'));
    raf = requestAnimationFrame(frame);
  }
  function syncPlay() { const b = ov?.querySelector('.dj-play'); if (b) b.innerHTML = icon(audio.paused ? 'play' : 'pause'); }
  function key(e) { if (e.key === 'Escape' && ov) { e.stopPropagation(); close(); } }
  function close() {
    if (!ov) return;
    cancelAnimationFrame(raf); raf = 0;
    audio.removeEventListener('play', syncPlay); audio.removeEventListener('pause', syncPlay);
    document.removeEventListener('keydown', key, true);
    const o = ov; ov = null; o.classList.remove('on'); setTimeout(() => o.remove(), 400);
  }

  /* ---------- music analysis (reuses the player's analyser) ---------- */
  function listen() {
    let bass = 0, mid = 0, high = 0;
    if (typeof analyser !== 'undefined' && analyser && freq && !audio.paused) {
      analyser.getByteFrequencyData(freq);
      const n = freq.length;   // 128 bins over 0–24 kHz → ~187 Hz each
      bass = (freq[0] + freq[1] + freq[2]) / 765;
      for (let i = 3; i < 24; i++) mid += freq[i]; mid /= 21 * 255;
      for (let i = 24; i < n * .7; i++) high += freq[i]; high /= (n * .7 - 24) * 255;
    }
    lvl.bass += (bass - lvl.bass) * .5; lvl.mid += (mid - lvl.mid) * .3; lvl.high += (high - lvl.high) * .3;
    // kick = bass jumps above its recent average
    lvl.hist.push(bass); if (lvl.hist.length > 40) lvl.hist.shift();
    const avg = lvl.hist.reduce((a, b) => a + b, 0) / lvl.hist.length, now = performance.now();
    lvl.kick *= .86;
    if (bass > avg * 1.18 + .04 && bass > .35 && now - lvl.last > 230) { lvl.kick = 1; lvl.last = now; }
    lvl.energy += ((bass + mid + high) / 3 - lvl.energy) * .02;
    lvl.drop = Math.max(0, Math.min(1, (lvl.energy - .22) * 4));   // loud part of the song → crowd goes wild
  }

  /* ---------- drawing ---------- */
  let G = 1;   // scene scale: 1 = a 1600×900 stage
  function frame(now) {
    if (!ov) return;
    raf = requestAnimationFrame(frame);
    const dpr = Math.min(1.5, devicePixelRatio || 1), W = innerWidth, H = innerHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    listen();
    const t = (now - scene.t0) / 1000;
    G = Math.min(W / 1600, H / 900);
    const dt = Math.min(.05, t - (scene.lastT || t)); scene.lastT = t;
    if (lvl.kick > .95) { scene.flash = .25 + lvl.drop * .35; if (lvl.drop > .5) { burst(W); scene.jets = 1; } }
    scene.flash *= .82; scene.jets *= .965;
    director(t, dt);
    const hue = scene.hue, floor = H * .64;
    sky(W, H, t, hue, floor);
    const scr = screen(W, H, t, hue, floor);
    truss(W, H, t, hue, floor);
    stage(W, H, floor, hue, t);
    lineArrays(W, H, hue, floor);
    dj(W, H, floor, t, hue);
    booth(W, H, floor, t, hue);
    subs(W, H, floor, hue);
    jets(W, H, floor, t);
    haze(W, H, t, hue, floor);
    beams(W, H, t, floor, scr);
    lasers(W, H, t, floor);
    flares(W, H, t);
    barrier(W, H, floor, hue);
    crowd(W, H, t, hue, floor);
    confetti(H);
    if (scene.flash > .02) { x.fillStyle = `rgba(255,255,255,${scene.flash * .16})`; x.fillRect(0, 0, W, H); }
    // vignette
    const v = x.createRadialGradient(W / 2, H * .45, H * .3, W / 2, H * .45, Math.max(W, H) * .8);
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.6)'); x.fillStyle = v; x.fillRect(0, 0, W, H);
  }
  const col = (h, s, l, a = 1) => `hsla(${(h % 360 + 360) % 360},${s}%,${l}%,${a})`;
  function rr(px, py, w, h, r) { x.beginPath(); x.roundRect ? x.roundRect(px, py, w, h, r) : x.rect(px, py, w, h); }

  function sky(W, H, t, hue, floor) {
    const g = x.createLinearGradient(0, 0, 0, floor);
    g.addColorStop(0, '#020109'); g.addColorStop(.7, col(hue + 200, 40, 9)); g.addColorStop(1, col(hue, 45, 13));
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    for (const s of scene.stars) { x.globalAlpha = .3 + .5 * Math.sin(t * 1.3 + s.p) ** 2; x.fillStyle = '#fff'; x.fillRect(s.x * W, s.y * H, s.r, s.r); }
    x.globalAlpha = 1;
    const mx = W * .9, my = H * .1, mr = 26 * G;
    const mg = x.createRadialGradient(mx, my, mr * .3, mx, my, mr * 5); mg.addColorStop(0, 'rgba(255,248,230,.3)'); mg.addColorStop(1, 'rgba(255,248,230,0)');
    x.fillStyle = mg; x.fillRect(mx - mr * 5, my - mr * 5, mr * 10, mr * 10);
    x.fillStyle = '#f4efe0'; x.beginPath(); x.arc(mx, my, mr, 0, 7); x.fill();
    x.fillStyle = 'rgba(0,0,0,.07)'; x.beginPath(); x.arc(mx - mr * .35, my - mr * .2, mr * .25, 0, 7); x.arc(mx + mr * .3, my + mr * .35, mr * .16, 0, 7); x.fill();
    // city skyline with lit windows
    for (const b of scene.city) {
      const bx = b.x * W, bw = b.w * W, bh = b.h * H, by = floor - bh;
      x.fillStyle = '#0a0714'; x.fillRect(bx, by, bw, bh);
      x.fillStyle = 'rgba(255,214,140,.5)';
      for (let wy = by + 4; wy < floor - 4; wy += 7) for (let wx = bx + 3; wx < bx + bw - 3; wx += 6) if ((Math.sin(wx * 12.9 + wy * 78.2) * 43758) % 1 > b.win * .9 + .25) x.fillRect(wx, wy, 2, 3);
    }
    x.fillStyle = '#05030a'; x.fillRect(0, floor, W, H - floor);
  }

  /** LED wall behind the DJ, showing the song's cover */
  function screen(W, H, t, hue, floor) {
    const sw = Math.min(W * .46, 760 * G), sh = sw * .5, sx = (W - sw) / 2, sy = floor - sh - 120 * G;
    x.save(); x.shadowColor = col(hue, 90, 60, .45 + lvl.bass * .5); x.shadowBlur = 50 + lvl.bass * 70;
    x.fillStyle = '#000'; x.fillRect(sx - 6 * G, sy - 6 * G, sw + 12 * G, sh + 12 * G); x.restore();
    x.save(); x.beginPath(); x.rect(sx, sy, sw, sh); x.clip();
    x.fillStyle = col(hue, 60, 10); x.fillRect(sx, sy, sw, sh);
    if (!cover) {   // the wall's own visuals: a tunnel of rings and a mirrored spectrum
      const pal = PALETTES[scene.light.pal], cx = sx + sw / 2, cy = sy + sh / 2;
      const bgG = x.createRadialGradient(cx, cy, 0, cx, cy, sw * .6); bgG.addColorStop(0, lc(pal[0], 30, 1)); bgG.addColorStop(1, '#05030a');
      x.fillStyle = bgG; x.fillRect(sx, sy, sw, sh);
      x.lineWidth = 6 * G;
      for (let k = 0; k < 9; k++) {
        const f = ((t * .35 + k / 9) % 1), r = f * f * sw * .75;
        x.strokeStyle = lc(pal[k % 2], 60, (1 - f) * (.35 + lvl.bass * .5)); x.beginPath(); x.ellipse(cx, cy, r, r * .62, 0, 0, 7); x.stroke();
      }
      if (typeof freq !== 'undefined' && freq) {
        const nb = 48, w = sw / nb;
        for (let i = 0; i < nb; i++) {   // mirrored: bass in the middle, highs at the edges
          const d = Math.abs(i - (nb - 1) / 2) / (nb / 2), bin = Math.floor(Math.pow(d, 1.6) * 60);
          const v = Math.min(1, freq[bin] / 255 * (1 + d * 1.5)), bh = v * sh * .42;
          x.fillStyle = lc(pal[i % 2], 60, .5 + v * .5);
          x.fillRect(sx + i * w + 1, cy - bh, w - 2, bh); x.fillStyle = lc(pal[i % 2], 50, .25 * v); x.fillRect(sx + i * w + 1, cy, w - 2, bh);
        }
      }
      x.fillStyle = `rgba(255,255,255,${.75 + lvl.kick * .25})`; x.font = `900 ${sh * .2}px system-ui`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText('MuGo', cx, cy); x.textBaseline = 'alphabetic';
    }
    if (cover) {
      const iw = cover.naturalWidth, ih = cover.naturalHeight, k = Math.max(sw / iw, sh / ih) * 1.15;
      x.globalAlpha = .4; x.drawImage(cover, sx + (sw - iw * k) / 2, sy + (sh - ih * k) / 2 + Math.sin(t * .4) * 10 * G, iw * k, ih * k); x.globalAlpha = 1;
      const side = Math.min(iw, ih), d = sh * .82 * (1 + lvl.bass * .02);
      x.drawImage(cover, (iw - side) / 2, (ih - side) / 2, side, side, sx + (sw - d) / 2, sy + (sh - d) / 2, d, d);
      // side panels: mirrored strips of the cover
      x.globalAlpha = .55;
      x.drawImage(cover, (iw - side) / 2, (ih - side) / 2, side * .3, side, sx + 8 * G, sy + sh * .1, sh * .24, sh * .8);
      x.drawImage(cover, (iw + side) / 2 - side * .3, (ih - side) / 2, side * .3, side, sx + sw - 8 * G - sh * .24, sy + sh * .1, sh * .24, sh * .8);
      x.globalAlpha = 1;
    }
    x.fillStyle = 'rgba(0,0,0,.3)';
    for (let gx = sx; gx < sx + sw; gx += 3) x.fillRect(gx, sy, 1, sh);
    for (let gy = sy; gy < sy + sh; gy += 3) x.fillRect(sx, gy, sw, 1);
    const scan = sy + ((t * .3) % 1) * sh, sg = x.createLinearGradient(0, scan - 24, 0, scan + 3);
    sg.addColorStop(0, 'rgba(255,255,255,0)'); sg.addColorStop(1, 'rgba(255,255,255,.1)'); x.fillStyle = sg; x.fillRect(sx, scan - 24, sw, 27);
    x.fillStyle = col(hue, 100, 60, lvl.kick * .16); x.fillRect(sx, sy, sw, sh);
    x.restore();
    // panel seams
    x.strokeStyle = 'rgba(0,0,0,.5)'; x.lineWidth = 1;
    for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(sx + sw * i / 8, sy); x.lineTo(sx + sw * i / 8, sy + sh); x.stroke(); }
    for (let i = 1; i < 4; i++) { x.beginPath(); x.moveTo(sx, sy + sh * i / 4); x.lineTo(sx + sw, sy + sh * i / 4); x.stroke(); }
    // side LED pillars
    for (const side of [-1, 1]) {
      const px = side < 0 ? sx - 40 * G : sx + sw + 22 * G;
      for (let k = 0; k < 14; k++) {
        const v = typeof freq !== 'undefined' && freq ? freq[k * 3] / 255 : 0;
        x.fillStyle = lc(PALETTES[scene.light.pal][k % 4 < 2 ? 0 : 1], 50 + v * 20, .2 + v * .8);
        x.fillRect(px, sy + sh - (k + 1) * sh / 14 + 2, 18 * G, sh / 14 - 3);
      }
    }
    return { sx, sy, sw, sh };
  }

  /** lattice truss: two towers + a top span with moving heads and strobes */
  function lattice(x0, y0, x1, y1, w) {
    const len = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / len, uy = (y1 - y0) / len, nx = -uy * w / 2, ny = ux * w / 2;
    x.strokeStyle = '#3a3646'; x.lineWidth = 2.2 * G;
    x.beginPath(); x.moveTo(x0 + nx, y0 + ny); x.lineTo(x1 + nx, y1 + ny); x.moveTo(x0 - nx, y0 - ny); x.lineTo(x1 - nx, y1 - ny); x.stroke();
    x.strokeStyle = '#2a2734'; x.lineWidth = 1.2 * G; x.beginPath();
    for (let d = 0, k = 0; d < len; d += w, k++) { const ax = x0 + ux * d, ay = y0 + uy * d, bx = x0 + ux * Math.min(len, d + w), by = y0 + uy * Math.min(len, d + w);
      x.moveTo(ax + (k % 2 ? nx : -nx), ay + (k % 2 ? ny : -ny)); x.lineTo(bx + (k % 2 ? -nx : nx), by + (k % 2 ? -ny : ny)); }
    x.stroke();
  }
  function truss(W, H, t, hue, floor) {
    const tw = 26 * G, ty = H * .07, lx = W * .2, rx = W * .8;
    scene.rig = { ty, lx, rx };
    lattice(lx, floor, lx, ty, tw); lattice(rx, floor, rx, ty, tw); lattice(lx - tw, ty, rx + tw, ty, tw);
    // moving heads hanging under the truss: yoke + a head that really points where its beam goes
    for (const h of scene.heads) {
      const hx = lx + h.x * (rx - lx), py = ty + 10 * G, r = h.ang - Math.PI / 2;
      x.fillStyle = '#1c1925';
      rr(hx - 13 * G, ty + 2 * G, 26 * G, 6 * G, 2 * G); x.fill();
      rr(hx - 13 * G, ty + 2 * G, 4 * G, 16 * G, 2 * G); x.fill(); rr(hx + 9 * G, ty + 2 * G, 4 * G, 16 * G, 2 * G); x.fill();
      x.save(); x.translate(hx, py + 4 * G); x.rotate(r);
      const bg = x.createLinearGradient(-9 * G, 0, 9 * G, 0); bg.addColorStop(0, '#15121c'); bg.addColorStop(.5, '#2e2939'); bg.addColorStop(1, '#15121c');
      x.fillStyle = bg; rr(-9 * G, -8 * G, 18 * G, 20 * G, 6 * G); x.fill();
      x.fillStyle = '#0a090d'; x.beginPath(); x.ellipse(0, 12 * G, 7.5 * G, 2.6 * G, 0, 0, 7); x.fill();
      x.restore();
      const dx = -Math.sin(r), dy = Math.cos(r);
      h.lx = hx + dx * 16 * G; h.ly = py + 4 * G + dy * 16 * G;   // lens = where the beam starts
    }
    // blinders (4 warm cells each) at both ends of the top truss
    scene.blind = [];
    for (const bx of [lx + 40 * G, rx - 40 * G]) {
      x.fillStyle = '#17141e'; rr(bx - 24 * G, ty - 24 * G, 48 * G, 16 * G, 3 * G); x.fill();
      for (let i = 0; i < 4; i++) { const cx = bx - 18 * G + i * 12 * G; x.fillStyle = '#2a2433'; x.beginPath(); x.arc(cx, ty - 16 * G, 4.5 * G, 0, 7); x.fill(); scene.blind.push([cx, ty - 16 * G]); }
    }
  }

  /* ---------- the light show ----------
     A small "lighting director": the moving heads run a pattern with a two-colour palette and
     switch to the next pattern every few bars (counted in kicks), or straight away when a drop hits. */
  const PALETTES = [[300, 190], [28, -1], [220, 280], [350, -1], [165, 200], [265, 325], [195, -1], [45, 330]];   // -1 = white
  const PATTERNS = ['fan', 'sweep', 'cross', 'chase', 'sky', 'wave', 'ballyhoo'];
  const lc = (h, l, a) => h < 0 ? `hsla(40,30%,${Math.max(l, 80)}%,${a})` : col(h, 100, l, a);
  function director(t, dt) {
    const L = scene.light, n = scene.heads.length;
    if (lvl.kick > .95) L.kicks++;
    const dropNow = lvl.drop > .6;
    const next = (pat) => { L.pat = pat ?? (L.pat + 1 + Math.floor(Math.random() * 2)) % PATTERNS.length; L.pal = (L.pal + 1 + Math.floor(Math.random() * 3)) % PALETTES.length; L.kicks = 0; L.since = t; L.laser = Math.random() < .5 ? 1 : 0; };
    if (dropNow && !L.dropOn) next(PATTERNS.indexOf('ballyhoo'));
    else if (L.kicks >= 32 || t - L.since > 14) next();
    L.dropOn = dropNow;
    // scene colour follows the palette (eases round the colour wheel the short way)
    const target = PALETTES[L.pal][0], d = ((target - scene.hue + 540) % 360) - 180;
    scene.hue = (scene.hue + d * Math.min(1, dt * 2) + 360) % 360;
    const pat = PATTERNS[L.pat], music = audio.paused ? .25 : 1;
    scene.heads.forEach((h, i) => {
      const u = n > 1 ? i / (n - 1) * 2 - 1 : 0;
      let a = Math.PI / 2, I = .55 + lvl.mid * .5 + lvl.kick * .45 + lvl.drop * .35;
      if (pat === 'fan') a += u * (.5 + .12 * Math.sin(t * .9)) * (.75 + lvl.bass * .35);
      else if (pat === 'sweep') a += Math.sin(t * 1.1) * .75 + u * .08;
      else if (pat === 'cross') a += (i % 2 ? 1 : -1) * (.15 + .55 * Math.sin(t * 1.4) ** 2) + u * .05;
      else if (pat === 'chase') { a += u * .42; const k = Math.floor(t * 7) % n; I *= i === k || i === n - 1 - k ? 1.5 : .18; }
      else if (pat === 'sky') a = -Math.PI / 2 + u * (.55 + .1 * Math.sin(t * .6)) + Math.sin(t * .8 + i) * .05;
      else if (pat === 'wave') a += Math.sin(t * 2 - i * .55) * .55;
      else if (pat === 'ballyhoo') a += Math.sin(t * 2.4 + h.ph) * .7 + Math.sin(t * 1.3 + i) * .25;
      if (pat !== 'sky') a += lvl.kick * u * .12;          // flick outwards on the kick
      h.ang += (a - h.ang) * Math.min(1, dt * (pat === 'chase' ? 10 : 5));
      h.I += (Math.min(1.6, I) * music - h.I) * Math.min(1, dt * 14);
      h.c = PALETTES[L.pal][i % 2];
    });
  }

  let bcv = null, bx = null, noise = null, npat = null;
  function makeNoise() {   // soft haze blobs, tiled
    noise = document.createElement('canvas'); noise.width = noise.height = 256;
    const n = noise.getContext('2d');
    for (let i = 0; i < 90; i++) {
      const px = Math.random() * 256, py = Math.random() * 256, r = rnd(18, 60);
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) {
        const g = n.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
        g.addColorStop(0, `rgba(0,0,0,${rnd(.15, .4)})`); g.addColorStop(1, 'rgba(0,0,0,0)'); n.fillStyle = g; n.fillRect(px + ox - r, py + oy - r, r * 2, r * 2);
      }
    }
  }
  /** volumetric beams: drawn at a third of the resolution (soft edges for free), broken up by drifting haze */
  function beams(W, H, t, floor, scr) {
    const q = 1 / 3, bw = Math.max(2, Math.round(W * q)), bh = Math.max(2, Math.round(H * q));
    if (!bcv) { bcv = document.createElement('canvas'); bx = bcv.getContext('2d'); makeNoise(); npat = bx.createPattern(noise, 'repeat'); }
    if (bcv.width !== bw || bcv.height !== bh) { bcv.width = bw; bcv.height = bh; npat = bx.createPattern(noise, 'repeat'); }
    const b = bx;
    b.setTransform(1, 0, 0, 1, 0, 0); b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, bw, bh);
    b.setTransform(q, 0, 0, q, 0, 0); b.globalCompositeOperation = 'lighter';
    const len = Math.hypot(W, H) * 1.1, crowdY = floor + 150 * G;
    const cone = (ox, oy, ang, spread, L, stops) => {
      const ex = ox + Math.cos(ang) * L, ey = oy + Math.sin(ang) * L;
      const g = b.createLinearGradient(ox, oy, ex, ey); stops.forEach(([o, c]) => g.addColorStop(o, c));
      b.fillStyle = g; b.beginPath(); b.moveTo(ox + Math.cos(ang + Math.PI / 2) * 3, oy + Math.sin(ang + Math.PI / 2) * 3);
      b.lineTo(ox + Math.cos(ang - spread) * L, oy + Math.sin(ang - spread) * L); b.lineTo(ox + Math.cos(ang + spread) * L, oy + Math.sin(ang + spread) * L);
      b.lineTo(ox + Math.cos(ang - Math.PI / 2) * 3, oy + Math.sin(ang - Math.PI / 2) * 3); b.fill();
    };
    // uplights from the stage lip, washing the screen and truss
    for (let i = 0; i < 6; i++) {
      const ux = W * (.22 + i * .112), c = PALETTES[scene.light.pal][(i + 1) % 2], a = .14 + lvl.bass * .18;
      cone(ux, floor + 30 * G, -Math.PI / 2 + (i - 2.5) * .06, .16, H * .75, [[0, lc(c, 60, a)], [.6, lc(c, 55, a * .25)], [1, lc(c, 50, 0)]]);
    }
    // moving-head beams: wide soft halo + bright core
    for (const h of scene.heads) {
      if (h.lx == null || h.I < .03) continue;
      const I = Math.min(1.4, h.I), sp = .045 + lvl.bass * .015;
      cone(h.lx, h.ly, h.ang, sp * 2.6, len, [[0, lc(h.c, 62, .30 * I)], [.25, lc(h.c, 58, .12 * I)], [.7, lc(h.c, 55, .03 * I)], [1, lc(h.c, 55, 0)]]);
      cone(h.lx, h.ly, h.ang, sp, len, [[0, lc(h.c, 85, .95 * I)], [.12, lc(h.c, 70, .5 * I)], [.5, lc(h.c, 62, .16 * I)], [1, lc(h.c, 60, 0)]]);
      // where it lands on the crowd: a soft pool of light
      const s = Math.sin(h.ang);
      if (s > .25) {
        const d = (crowdY - h.ly) / s, px = h.lx + Math.cos(h.ang) * d, r = d * sp * 2.2;
        if (px > -r && px < W + r) {
          b.save(); b.translate(px, crowdY); b.scale(1, .32);
          const g = b.createRadialGradient(0, 0, 0, 0, 0, r * 1.6); g.addColorStop(0, lc(h.c, 62, .2 * I)); g.addColorStop(1, lc(h.c, 60, 0));
          b.fillStyle = g; b.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 3.2); b.restore();
        }
      }
    }
    // haze: knock holes in the light so the beams look like they're cutting through smoke
    b.globalCompositeOperation = 'destination-out';
    b.setTransform(1, 0, 0, 1, 0, 0);
    npat.setTransform?.(new DOMMatrix().translate(-t * 9 % 256, Math.sin(t * .1) * 30).scale(1.4));
    b.fillStyle = npat; b.fillRect(0, 0, bw, bh);
    x.save(); x.globalCompositeOperation = 'lighter'; x.imageSmoothingQuality = 'high';
    x.drawImage(bcv, 0, 0, W, H); x.restore();
  }

  /** lasers: a projector on the top truss and one on each tower; fans, sheets and tunnels */
  function lasers(W, H, t, floor) {
    const L = scene.light, want = lvl.drop > .35 || (L.laser && lvl.mid > .18) || lvl.high > .4;
    L.la = (L.la || 0) + ((want && !audio.paused ? 1 : 0) - (L.la || 0)) * .08;
    if (L.la < .02 || !scene.rig) return;
    const { ty, lx, rx } = scene.rig, a = L.la, n = 16, mode = Math.floor(t / 8) % 3;
    const hue = [120, 185, 0, 300][L.pal % 4];
    const srcs = [[W / 2, ty + 14 * G, 0], [lx, ty + (floor - ty) * .45, 1], [rx, ty + (floor - ty) * .45, -1]];
    x.save(); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round';
    for (const [ox, oy, side] of srcs) {
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1) * 2 - 1;
        let ang;
        if (mode === 0) ang = Math.PI / 2 + u * .9 + Math.sin(t * 1.3) * .25 + side * .45;                       // fan sweeping over the crowd
        else if (mode === 1) ang = Math.PI / 2 + side * .5 + u * .05 + Math.sin(t * .9 + side) * .55;            // tight sheet
        else ang = Math.PI / 2 + Math.sin(t * 2 + i * .7) * .8 + side * .3;                                     // tunnel / scan
        const L2 = H * 1.6, ex = ox + Math.cos(ang) * L2, ey = oy + Math.sin(ang) * L2;
        const c = i % 3 === 0 && hue === 120 ? 185 : hue;
        x.strokeStyle = col(c, 100, 55, .07 * a); x.lineWidth = 7 * G; x.beginPath(); x.moveTo(ox, oy); x.lineTo(ex, ey); x.stroke();
        x.strokeStyle = col(c, 100, 60, .28 * a); x.lineWidth = 2.4 * G; x.stroke();
        x.strokeStyle = col(c, 100, 85, .8 * a); x.lineWidth = .9 * G; x.stroke();
      }
      const g = x.createRadialGradient(ox, oy, 0, ox, oy, 26 * G); g.addColorStop(0, col(hue, 100, 90, .9 * a)); g.addColorStop(1, col(hue, 100, 60, 0));
      x.fillStyle = g; x.fillRect(ox - 26 * G, oy - 26 * G, 52 * G, 52 * G);
    }
    x.restore();
  }

  /** lens flares on the fixtures, blinders on the big hits */
  function flares(W, H, t) {
    x.save(); x.globalCompositeOperation = 'lighter';
    for (const h of scene.heads) {
      if (h.lx == null) continue;
      const I = Math.min(1.4, h.I), r = (14 + I * 26) * G;
      const g = x.createRadialGradient(h.lx, h.ly, 0, h.lx, h.ly, r);
      g.addColorStop(0, `rgba(255,255,255,${.95 * Math.min(1, I)})`); g.addColorStop(.18, lc(h.c, 75, .6 * I)); g.addColorStop(1, lc(h.c, 60, 0));
      x.fillStyle = g; x.fillRect(h.lx - r, h.ly - r, r * 2, r * 2);
      if (I > .9) {   // anamorphic streak
        const sl = 90 * G * (I - .8), sg = x.createLinearGradient(h.lx - sl, 0, h.lx + sl, 0);
        sg.addColorStop(0, lc(h.c, 70, 0)); sg.addColorStop(.5, lc(h.c, 85, .35 * (I - .8))); sg.addColorStop(1, lc(h.c, 70, 0));
        x.fillStyle = sg; x.fillRect(h.lx - sl, h.ly - 1.5 * G, sl * 2, 3 * G);
      }
    }
    const hit = lvl.kick > .6 && lvl.drop > .45 ? lvl.kick : 0;
    for (const [bx, by] of scene.blind || []) {
      const r = (8 + hit * 120) * G, g = x.createRadialGradient(bx, by, 0, bx, by, r);
      g.addColorStop(0, `rgba(255,236,200,${.25 + hit * .75})`); g.addColorStop(.25, `rgba(255,190,120,${hit * .35})`); g.addColorStop(1, 'rgba(255,170,90,0)');
      x.fillStyle = g; x.fillRect(bx - r, by - r, r * 2, r * 2);
    }
    x.restore();
  }

  function stage(W, H, floor, hue, t) {
    const sx0 = W * .16, sx1 = W * .84, depth = 36 * G;
    x.fillStyle = '#14111b'; x.beginPath(); x.moveTo(sx0, floor); x.lineTo(sx1, floor); x.lineTo(sx1 + 30 * G, floor + depth); x.lineTo(sx0 - 30 * G, floor + depth); x.fill();
    // glossy floor reflection of the screen colours
    const rg = x.createLinearGradient(0, floor, 0, floor + depth); rg.addColorStop(0, col(hue, 80, 50, .22 + lvl.bass * .2)); rg.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = rg; x.fillRect(sx0, floor, sx1 - sx0, depth);
    x.fillStyle = '#0b0910'; x.fillRect(sx0 - 30 * G, floor + depth, sx1 - sx0 + 60 * G, 40 * G);
    for (let i = 0; i < 70; i++) {
      const pal = PALETTES[scene.light.pal], on = (i + Math.floor(t * 12)) % 10 < 5;
      x.fillStyle = lc(pal[on ? 0 : 1], 50 + lvl.kick * 25, .45 + lvl.bass * .55);
      x.fillRect(sx0 - 30 * G + i * (sx1 - sx0 + 60 * G) / 70, floor + depth + 4 * G, (sx1 - sx0 + 60 * G) / 70 - 2, 4 * G);
    }
  }

  /** speakers: hanging line arrays (J-shaped curve) */
  function lineArrays(W, H, hue, floor) {
    for (const side of [-1, 1]) {
      const cx = side < 0 ? W * .12 : W * .88, top = H * .1, bw = 96 * G, bh = 20 * G;
      x.strokeStyle = '#2a2733'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(cx, H * .07); x.lineTo(cx, top); x.stroke();
      let y = top, ang = 0;
      for (let k = 0; k < 8; k++) {
        x.save(); x.translate(cx, y); x.rotate(ang * -side);
        x.fillStyle = '#0d0b12'; rr(-bw / 2, 0, bw, bh, 3 * G); x.fill();
        x.strokeStyle = '#26222f'; x.lineWidth = 1; x.stroke();
        x.fillStyle = '#1b1823'; for (let g = 0; g < 9; g++) x.fillRect(-bw / 2 + 6 * G + g * (bw - 12 * G) / 9, 4 * G, (bw - 12 * G) / 9 - 2, bh - 8 * G);
        x.fillStyle = col(hue, 100, 60, .2 + lvl.bass * .6); x.fillRect(-bw / 2 + 4 * G, bh - 3 * G, 6 * G, 1.5 * G);
        x.restore();
        y += bh + 1; ang += .035 + k * .012;
      }
    }
  }
  function subs(W, H, floor, hue) {
    for (const side of [-1, 1]) {
      for (let k = 0; k < 2; k++) {
        const bw = 120 * G, bh = 78 * G, bx = (side < 0 ? W * .17 - bw : W * .83) + side * k * 4, by = floor + 36 * G - (k + 1) * bh;
        x.fillStyle = '#0c0a11'; rr(bx, by, bw, bh, 4 * G); x.fill(); x.strokeStyle = '#2a2535'; x.lineWidth = 1.5; x.stroke();
        for (const wx of [bx + bw * .28, bx + bw * .72]) {
          const r = bh * .32, p = 1 + lvl.bass * .12 + lvl.kick * .05, wy = by + bh / 2;
          x.fillStyle = '#050408'; x.beginPath(); x.arc(wx, wy, r * 1.15, 0, 7); x.fill();
          const g = x.createRadialGradient(wx, wy, 0, wx, wy, r * p); g.addColorStop(0, '#3c3548'); g.addColorStop(.3, '#141119'); g.addColorStop(.9, '#28232f'); g.addColorStop(1, col(hue, 90, 60, .2 + lvl.bass * .6));
          x.fillStyle = g; x.beginPath(); x.arc(wx, wy, r * p, 0, 7); x.fill();
          x.fillStyle = '#4d4659'; x.beginPath(); x.arc(wx, wy, r * .22 * p, 0, 7); x.fill();
        }
      }
    }
  }

  function dj(W, H, floor, t, hue) {
    const g = G, cx = W / 2, deskY = floor - 92 * g, beat = lvl.kick;
    const bob = Math.sin(t * 9.5) * lvl.bass * 3 * g + beat * 4 * g;
    const sh = 34 * g, torsoTop = deskY - 78 * g + bob, headY = torsoTop - 26 * g;
    const rim = col(hue, 100, 70, .9);
    x.save(); x.shadowColor = rim; x.shadowBlur = 14 * g;
    // hoodie body
    const hood = x.createLinearGradient(cx - sh, 0, cx + sh, 0); hood.addColorStop(0, '#0b0910'); hood.addColorStop(.5, '#17131f'); hood.addColorStop(1, '#0b0910');
    x.fillStyle = hood;
    x.beginPath(); x.moveTo(cx - sh, torsoTop + 10 * g); x.quadraticCurveTo(cx - sh, torsoTop, cx - sh * .5, torsoTop - 3 * g);
    x.lineTo(cx + sh * .5, torsoTop - 3 * g); x.quadraticCurveTo(cx + sh, torsoTop, cx + sh, torsoTop + 10 * g); x.lineTo(cx + sh * .92, deskY + 6 * g); x.lineTo(cx - sh * .92, deskY + 6 * g); x.fill();
    x.shadowBlur = 0;
    // hood behind the neck, drawstrings, logo
    x.fillStyle = '#100d16'; x.beginPath(); x.ellipse(cx, torsoTop + 2 * g, 15 * g, 7 * g, 0, 0, Math.PI); x.fill();
    x.strokeStyle = '#d8d4e4'; x.lineWidth = 1.2 * g; x.beginPath(); x.moveTo(cx - 5 * g, torsoTop + 5 * g); x.lineTo(cx - 6 * g, torsoTop + 24 * g); x.moveTo(cx + 5 * g, torsoTop + 5 * g); x.lineTo(cx + 6 * g, torsoTop + 22 * g); x.stroke();
    x.fillStyle = col(hue, 100, 65, .9); x.font = `900 ${9 * g}px system-ui`; x.textAlign = 'center'; x.fillText('MuGo', cx, torsoTop + 40 * g);
    // neck + head, nodding to the beat
    x.fillStyle = '#c99b7a'; x.fillRect(cx - 6 * g, headY + 14 * g, 12 * g, 12 * g);
    x.translate(cx, headY + 16 * g); x.rotate(Math.sin(t * 4.75) * .1 * (lvl.bass + .25)); x.translate(0, beat * 2 * g); x.translate(-cx, -(headY + 16 * g));
    const skin = x.createLinearGradient(cx - 14 * g, 0, cx + 14 * g, 0); skin.addColorStop(0, '#8a614a'); skin.addColorStop(.5, '#d6a988'); skin.addColorStop(1, '#7a523d');
    x.fillStyle = skin; x.beginPath(); x.ellipse(cx, headY, 13 * g, 16 * g, 0, 0, 7); x.fill();
    // screen light on the face
    x.fillStyle = col(hue, 100, 70, .18 + lvl.bass * .2); x.beginPath(); x.ellipse(cx, headY + 2 * g, 12 * g, 14 * g, 0, 0, 7); x.fill();
    // sunglasses + mouth
    x.fillStyle = '#07060a'; rr(cx - 11 * g, headY - 3 * g, 9.5 * g, 5.5 * g, 2 * g); x.fill(); rr(cx + 1.5 * g, headY - 3 * g, 9.5 * g, 5.5 * g, 2 * g); x.fill();
    x.fillRect(cx - 2 * g, headY - 2 * g, 4 * g, 1.4 * g);
    x.fillStyle = col(hue, 100, 80, .7); x.fillRect(cx - 9 * g, headY - 2 * g, 3 * g, 1.2 * g); x.fillRect(cx + 3.5 * g, headY - 2 * g, 3 * g, 1.2 * g);
    x.strokeStyle = '#5a3426'; x.lineWidth = 1.2 * g; x.beginPath(); x.arc(cx, headY + 7 * g, 4 * g, .2, Math.PI - .2); x.stroke();
    // cap (backwards) + headphones
    x.fillStyle = '#0d0b12'; x.beginPath(); x.ellipse(cx, headY - 9 * g, 14 * g, 9 * g, 0, Math.PI, 0); x.fill();
    x.fillRect(cx - 18 * g, headY - 11 * g, 8 * g, 4 * g);
    x.strokeStyle = '#0a090e'; x.lineWidth = 3.4 * g; x.beginPath(); x.arc(cx, headY - 2 * g, 17 * g, Math.PI * 1.08, Math.PI * 1.92); x.stroke();
    x.fillStyle = '#121019'; rr(cx - 19 * g, headY - 4 * g, 7 * g, 13 * g, 3 * g); x.fill(); rr(cx + 12 * g, headY - 4 * g, 7 * g, 13 * g, 3 * g); x.fill();
    x.fillStyle = col(hue, 90, 60); x.fillRect(cx - 18 * g, headY + 1 * g, 1.6 * g, 4 * g); x.fillRect(cx + 16.5 * g, headY + 1 * g, 1.6 * g, 4 * g);
    x.restore();
    // arms: one works the mixer, the other goes up on big moments
    const upSide = Math.floor(t / 4) % 2 ? 1 : -1, raise = Math.min(1, lvl.drop * .7 + beat * .6);
    x.save(); x.lineCap = 'round'; x.lineJoin = 'round';
    for (const side of [-1, 1]) {
      const sx = cx + side * sh * .88, sy = torsoTop + 8 * g;
      let ex, ey, hx, hy;
      if (side === upSide && raise > .3) { ex = sx + side * 14 * g; ey = sy - 22 * g * raise; hx = sx + side * 10 * g; hy = sy - 52 * g * raise - beat * 6 * g; }
      else { const tw = Math.sin(t * 3 + side) * 5 * g; ex = sx + side * 16 * g; ey = deskY - 12 * g; hx = cx + side * 28 * g + tw; hy = deskY - 2 * g; }
      x.strokeStyle = '#120f18'; x.lineWidth = 11 * g; x.beginPath(); x.moveTo(sx, sy); x.lineTo(ex, ey); x.lineTo(hx, hy); x.stroke();
      x.strokeStyle = col(hue, 100, 70, .35); x.lineWidth = 1.2 * g; x.beginPath(); x.moveTo(sx + side * 5 * g, sy); x.lineTo(ex + side * 5 * g, ey); x.stroke();
      x.fillStyle = '#c99b7a'; x.beginPath(); x.arc(hx, hy, 5 * g, 0, 7); x.fill();
    }
    x.restore();
  }

  /** DJ booth: CDJs with spinning jog wheels, mixer, laptop, LED front panel */
  function booth(W, H, floor, t, hue) {
    const g = G, cx = W / 2, bw = 330 * g, bh = 92 * g, bx = cx - bw / 2, by = floor - bh;
    // gear on top (seen slightly from the front)
    const top = by - 14 * g;
    for (const side of [-1, 1]) {   // CDJs
      const px = cx + side * 96 * g;
      x.fillStyle = '#1b1822'; rr(px - 52 * g, top, 104 * g, 16 * g, 3 * g); x.fill();
      x.fillStyle = '#0a090d'; x.beginPath(); x.ellipse(px, top + 7 * g, 30 * g, 6 * g, 0, 0, 7); x.fill();
      x.strokeStyle = col(hue + side * 40, 100, 65, .9); x.lineWidth = 1.5 * g;
      const a = (t * 3.2 * side) % (Math.PI * 2);
      x.beginPath(); x.ellipse(px, top + 7 * g, 30 * g, 6 * g, 0, a, a + 1.8); x.stroke();
      x.fillStyle = col(200, 90, 60, .9); x.fillRect(px - 14 * g, top + 1 * g, 28 * g, 2.5 * g);
    }
    x.fillStyle = '#211d29'; rr(cx - 34 * g, top - 2 * g, 68 * g, 18 * g, 3 * g); x.fill();   // mixer
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { x.fillStyle = j ? '#8d879b' : col(hue + i * 30, 90, 60); x.beginPath(); x.arc(cx - 24 * g + i * 16 * g, top + 3 * g + j * 6 * g, 2 * g, 0, 7); x.fill(); }
    // laptop on a stand, lid glowing
    x.fillStyle = '#2a2632'; x.fillRect(cx + 150 * g, top - 18 * g, 3 * g, 18 * g);
    x.fillStyle = '#cfcbd8'; x.save(); x.translate(cx + 152 * g, top - 18 * g); x.rotate(-.12); rr(-30 * g, -34 * g, 60 * g, 36 * g, 3 * g); x.fill();
    x.fillStyle = col(hue, 100, 70, .9); x.beginPath(); x.arc(0, -16 * g, 4 * g, 0, 7); x.fill(); x.restore();
    // booth body
    const bg = x.createLinearGradient(0, by, 0, floor); bg.addColorStop(0, '#16131c'); bg.addColorStop(1, '#0a080e');
    x.fillStyle = bg; rr(bx, by, bw, bh, 6 * g); x.fill(); x.strokeStyle = '#2d2838'; x.lineWidth = 1.5; x.stroke();
    // LED dot panel on the front showing the spectrum
    const cols = 36, rows = 8, dx = (bw - 30 * g) / cols, dy = (bh - 34 * g) / rows;
    for (let i = 0; i < cols; i++) {
      const v = typeof freq !== 'undefined' && freq ? freq[Math.floor(i * 2.2)] / 255 : 0, lit = Math.round(v * rows);
      for (let j = 0; j < rows; j++) {
        const on = rows - j <= lit;
        x.fillStyle = on ? col(hue + i * 6, 100, 60, .95) : 'rgba(255,255,255,.05)';
        x.beginPath(); x.arc(bx + 15 * g + i * dx + dx / 2, by + 10 * g + j * dy + dy / 2, Math.min(dx, dy) * .32, 0, 7); x.fill();
      }
    }
    x.fillStyle = col(hue, 100, 70, .6 + lvl.bass * .4); x.font = `800 ${12 * g}px system-ui`; x.textAlign = 'center';
    x.fillText('M U G O   ·   D J   H A L L', cx, floor - 9 * g);
  }

  function jets(W, H, floor, t) {
    if (scene.jets < .05) return;
    x.save(); x.globalCompositeOperation = 'lighter';
    for (const jx of [W * .27, W * .73]) {
      const h = H * .45 * scene.jets, g = x.createLinearGradient(0, floor, 0, floor - h);
      g.addColorStop(0, `rgba(235,240,255,${.5 * scene.jets})`); g.addColorStop(1, 'rgba(235,240,255,0)');
      x.fillStyle = g; x.beginPath(); x.moveTo(jx - 6 * G, floor); x.quadraticCurveTo(jx - 50 * G * scene.jets, floor - h * .6, jx + Math.sin(t * 7) * 10 * G, floor - h);
      x.quadraticCurveTo(jx + 50 * G * scene.jets, floor - h * .6, jx + 6 * G, floor); x.fill();
    }
    x.restore();
  }

  function haze(W, H, t, hue, floor) {
    x.save(); x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const hx = W * (.1 + .2 * i) + Math.sin(t * .15 + i * 2) * W * .06, hy = floor - 20 * G + Math.sin(t * .2 + i) * 14 * G, r = W * .22;
      const g = x.createRadialGradient(hx, hy, 0, hx, hy, r);
      g.addColorStop(0, col(hue + i * 50, 70, 55, .05 + lvl.bass * .05)); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(hx - r, hy - r, r * 2, r * 2);
    }
    x.restore();
  }

  function barrier(W, H, floor, hue) {
    const y = floor + 92 * G, h = 34 * G;
    x.fillStyle = '#121019'; x.fillRect(0, y, W, h);
    x.strokeStyle = '#3a3546'; x.lineWidth = 2 * G; x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke();
    x.strokeStyle = '#24202d'; x.lineWidth = 1;
    for (let px = 0; px < W; px += 14 * G) { x.beginPath(); x.moveTo(px, y); x.lineTo(px, y + h); x.stroke(); }
    x.strokeStyle = col(hue, 100, 70, .35); x.beginPath(); x.moveTo(0, y + 1); x.lineTo(W, y + 1); x.stroke();
  }

  function crowd(W, H, t, hue, floor) {
    const base = floor + 112 * G;
    for (const p of scene.crowd) {
      const sc = (.8 + p.row * .14) * p.s * G * 1.25, y0 = base + p.row * 30 * G;
      if (y0 > H + 30) continue;
      const jump = Math.max(0, Math.sin(t * 9.4 + p.ph)) * lvl.bass * sc * (5 + lvl.drop * 7) + lvl.kick * sc * 3 * (p.hands > .5 ? 1 : .4);
      const px = p.x * W + Math.sin(t * 1.3 + p.ph) * sc * 2, y = y0 - jump;
      const L = 8 + p.row * 2 - p.shade * 3;
      x.fillStyle = `hsl(${hue},28%,${L}%)`;
      x.save(); x.translate(px, y); x.rotate(p.lean * Math.sin(t * 4.7 + p.ph) * (lvl.bass + .2));
      // shoulders + body
      x.beginPath(); x.ellipse(0, 22 * sc, 15 * sc, 13 * sc, 0, Math.PI, 0); x.lineTo(15 * sc, H); x.lineTo(-15 * sc, H); x.fill();
      // head + hair
      x.beginPath(); x.ellipse(0, 0, 7.5 * sc, 9 * sc, 0, 0, 7); x.fill();
      if (p.hair === 'bun') { x.beginPath(); x.arc(0, -10 * sc, 4 * sc, 0, 7); x.fill(); }
      if (p.hair === 'long') { x.beginPath(); x.ellipse(0, 6 * sc, 9.5 * sc, 13 * sc, 0, Math.PI * 1.05, Math.PI * 1.95, true); x.fill(); x.fillRect(-9 * sc, 2 * sc, 18 * sc, 12 * sc); }
      if (p.hair === 'cap') { x.fillRect(-8 * sc, -7 * sc, 16 * sc, 4 * sc); x.fillRect(2 * sc, -5 * sc, 10 * sc, 2.5 * sc); }
      if (p.hair === 'curly') for (let k = 0; k < 5; k++) { x.beginPath(); x.arc(-6 * sc + k * 3 * sc, -7 * sc, 3.4 * sc, 0, 7); x.fill(); }
      if (p.hair === 'pony') { x.beginPath(); x.ellipse(8 * sc, 2 * sc, 3 * sc, 8 * sc, .4, 0, 7); x.fill(); }
      // rim light from the stage
      x.strokeStyle = col(hue, 100, 70, .16 + lvl.kick * .25); x.lineWidth = 1;
      x.beginPath(); x.arc(0, 0, 8 * sc, Math.PI * 1.15, Math.PI * 1.85); x.stroke();
      // hands up on the loud parts / big beats
      const up = p.hands < .22 + lvl.drop * .55 ? Math.min(1, .35 + lvl.drop + lvl.kick * .5) : 0;
      if (up > 0) {
        x.strokeStyle = `hsl(${hue},28%,${L}%)`; x.lineWidth = 4.5 * sc; x.lineCap = 'round';
        const wave = Math.sin(t * 4.7 + p.ph) * 5 * sc, both = p.hands < .1;
        const arm = s => { x.beginPath(); x.moveTo(s * 11 * sc, 14 * sc); x.lineTo(s * 15 * sc + wave, -4 * sc * up); x.lineTo(s * 13 * sc + wave, -20 * sc * up); x.stroke(); };
        arm(-1); if (both) arm(1);
        const hx = -13 * sc + wave, hy = -20 * sc * up;
        if (p.stick >= 0) { x.save(); x.globalCompositeOperation = 'lighter'; x.strokeStyle = col(p.stick, 100, 60); x.lineWidth = 2.4 * sc; x.shadowColor = col(p.stick, 100, 60); x.shadowBlur = 10;
          x.beginPath(); x.moveTo(hx, hy); x.lineTo(hx + Math.sin(t * 6 + p.ph) * 4 * sc, hy - 14 * sc); x.stroke(); x.restore(); }
        else if (p.phone) { x.fillStyle = 'rgba(225,238,255,.95)'; x.fillRect(hx - 2.5 * sc, hy - 9 * sc, 5 * sc, 8 * sc); }
      }
      x.restore();
    }
  }

  function burst(W) {
    for (let i = 0; i < 30; i++) scene.confetti.push({ x: rnd(.2, .8) * W, y: -10, vx: rnd(-1.5, 1.5), vy: rnd(1.5, 4), r: rnd(0, 6), vr: rnd(-.2, .2), h: rnd(0, 360) });
    if (scene.confetti.length > 300) scene.confetti.splice(0, scene.confetti.length - 300);
  }
  function confetti(H) {
    for (const c of scene.confetti) {
      c.x += c.vx; c.y += c.vy; c.r += c.vr; c.vx *= .99;
      x.save(); x.translate(c.x, c.y); x.rotate(c.r); x.fillStyle = `hsl(${c.h},95%,62%)`; x.fillRect(-3, -1.5, 6, 3); x.restore();
    }
    scene.confetti = scene.confetti.filter(c => c.y < H + 10);
  }
  return { onSong, open, close, isOpen };
})();
window.DJ = DJ;
