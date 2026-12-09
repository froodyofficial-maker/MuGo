/* =====================================================================
   MuGo — cover decorations (like Discord avatar decorations)
   Frames are SVG drawn on a 1080×1080 canvas, so the same frame can be
   shown live (animated, over the artwork everywhere) or baked into the
   cover image itself. Motions animate the whole cover.
   A song's decoration: song.deco = { frame, fx, color }.
   ===================================================================== */
const Deco = (() => {
  const W = 1080;
  const star = (x, y, r, cls = '', d = 0) => `<path class="${cls}" style="animation-delay:${d}s;transform-origin:${x}px ${y}px" d="M${x} ${y - r}C${x + r * .12} ${y - r * .12} ${x + r * .12} ${y - r * .12} ${x + r} ${y}C${x + r * .12} ${y + r * .12} ${x + r * .12} ${y + r * .12} ${x} ${y + r}C${x - r * .12} ${y + r * .12} ${x - r * .12} ${y + r * .12} ${x - r} ${y}C${x - r * .12} ${y - r * .12} ${x - r * .12} ${y - r * .12} ${x} ${y - r}Z" fill="#fff"/>`;
  const heart = (x, y, sz, c, d = 0) => `<g class="dk-pulse" style="animation-delay:${d}s;transform-origin:${x}px ${y}px"><path transform="translate(${x - sz / 2} ${y - sz / 2}) scale(${sz / 24})" d="M12 21s-8-5.3-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.7-8 11-8 11z" fill="${c}"/></g>`;
  const around = (n, inset, fn) => {     // n points evenly along the edges of the square
    const out = [], L = W - inset * 2, per = 4 * L / n;
    for (let i = 0; i < n; i++) {
      const p = i * per, side = Math.floor(p / L), o = p % L;
      const [x, y] = [[inset + o, inset], [W - inset, inset + o], [W - inset - o, W - inset], [inset, W - inset - o]][side];
      out.push(fn(x, y, i));
    }
    return out.join('');
  };

  /** frames: (accent colour, song) → SVG content in a 1080×1080 box */
  const FRAMES = {
    none: { label: 'None', svg: () => '' },
    neon: { label: 'Neon', color: '#f472b6', svg: c => `
      <defs><linearGradient id="dn" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c}"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
      <filter id="dng" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="14"/></filter></defs>
      <rect x="30" y="30" width="1020" height="1020" rx="80" fill="none" stroke="url(#dn)" stroke-width="34" filter="url(#dng)" opacity=".9"/>
      <rect x="30" y="30" width="1020" height="1020" rx="80" fill="none" stroke="url(#dn)" stroke-width="14"/>
      <rect class="dk-dash" x="30" y="30" width="1020" height="1020" rx="80" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray="120 260" stroke-linecap="round"/>` },
    gold: { label: 'Gold', color: '#f5c451', svg: c => `
      <defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset=".3" stop-color="${c}"/><stop offset=".6" stop-color="#9a6b12"/><stop offset="1" stop-color="#ffe08a"/></linearGradient>
      <linearGradient id="dgs" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <mask id="dgm"><rect width="1080" height="1080" fill="#fff"/><rect x="74" y="74" width="932" height="932" fill="#000"/></mask></defs>
      <rect x="0" y="0" width="1080" height="1080" fill="url(#dg)" mask="url(#dgm)"/>
      <rect x="86" y="86" width="908" height="908" fill="none" stroke="url(#dg)" stroke-width="6"/>
      ${[[37, 37], [1043, 37], [1043, 1043], [37, 1043]].map(([x, y]) => `<rect x="${x - 26}" y="${y - 26}" width="52" height="52" transform="rotate(45 ${x} ${y})" fill="#fff8de" stroke="#9a6b12" stroke-width="4"/>`).join('')}
      <g mask="url(#dgm)"><rect class="dk-sweep" x="-500" y="-200" width="360" height="1500" fill="url(#dgs)" transform="rotate(20 540 540)"/></g>` },
    rainbow: { label: 'Rainbow', svg: () => `
      <defs><linearGradient id="dr" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff4d6d"/><stop offset=".2" stop-color="#ffb84d"/><stop offset=".4" stop-color="#f9f871"/><stop offset=".6" stop-color="#5dfdcb"/><stop offset=".8" stop-color="#4d9fff"/><stop offset="1" stop-color="#b44dff"/></linearGradient></defs>
      <g class="dk-hue"><rect x="22" y="22" width="1036" height="1036" rx="60" fill="none" stroke="url(#dr)" stroke-width="44"/></g>` },
    film: { label: 'Film', svg: () => `
      <rect x="0" y="0" width="96" height="1080" fill="#0b0b0e"/><rect x="984" y="0" width="96" height="1080" fill="#0b0b0e"/>
      ${Array.from({ length: 11 }, (_, i) => `<rect x="30" y="${22 + i * 98}" width="36" height="52" rx="8" fill="#f4efe6"/><rect x="1014" y="${22 + i * 98}" width="36" height="52" rx="8" fill="#f4efe6"/>`).join('')}
      <g class="dk-scroll">${Array.from({ length: 6 }, (_, i) => `<text x="48" y="${120 + i * 190}" fill="#ffb347" font-family="monospace" font-size="26" font-weight="700" transform="rotate(-90 48 ${120 + i * 190})" text-anchor="middle">MUGO ${400 + i}</text>`).join('')}</g>` },
    polaroid: { label: 'Polaroid', svg: (c, s) => `
      <defs><mask id="dpm"><rect width="1080" height="1080" fill="#fff"/><rect x="56" y="56" width="968" height="790" fill="#000"/></mask></defs>
      <rect width="1080" height="1080" fill="#f7f3ea" mask="url(#dpm)"/>
      <rect x="56" y="56" width="968" height="790" fill="none" stroke="rgba(0,0,0,.08)" stroke-width="3"/>
      <text x="540" y="972" text-anchor="middle" fill="#2b2a33" font-family="'Segoe Print','Bradley Hand','Comic Sans MS',cursive" font-size="74" font-weight="700">${esc((s && s.title || 'my song').slice(0, 22))}</text>` },
    hearts: { label: 'Hearts', color: '#ff5d8f', svg: c => around(24, 44, (x, y, i) => heart(x, y, i % 2 ? 54 : 74, i % 3 ? c : '#ffd1dc', (i % 6) * .18)) },
    stars: { label: 'Sparkles', svg: () => `
      <rect x="26" y="26" width="1028" height="1028" rx="40" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="5"/>
      ${[[120, 120, 70], [960, 140, 52], [930, 950, 80], [150, 930, 48], [540, 60, 40], [1020, 560, 36], [60, 520, 44], [560, 1020, 34], [300, 70, 26], [790, 1010, 28]].map(([x, y, r], i) => star(x, y, r, 'dk-twinkle', i * .27)).join('')}` },
    fire: { label: 'Fire', svg: () => `
      <defs><linearGradient id="df" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#ff3d00"/><stop offset=".55" stop-color="#ff9100"/><stop offset="1" stop-color="#ffe066" stop-opacity=".2"/></linearGradient></defs>
      ${Array.from({ length: 13 }, (_, i) => { const x = i * 90, h = 170 + (i * 53 % 110); return `<path class="dk-flicker" style="animation-delay:${(i % 5) * .13}s;transform-origin:${x + 45}px 1080px" d="M${x - 30} 1080 Q${x + 5} ${1080 - h * .55} ${x + 45} ${1080 - h} Q${x + 85} ${1080 - h * .55} ${x + 120} 1080Z" fill="url(#df)"/>`; }).join('')}
      <rect x="18" y="18" width="1044" height="1044" rx="36" fill="none" stroke="#ff7b00" stroke-width="12" opacity=".8"/>` },
    sakura: { label: 'Sakura', color: '#ffb7c5', svg: c => `
      ${[[90, 90, 0], [990, 110, 40], [980, 990, 80], [100, 980, 120]].map(([x, y, r]) => Array.from({ length: 5 }, (_, k) => `<ellipse cx="${x}" cy="${y - 34}" rx="22" ry="38" fill="${c}" transform="rotate(${r + k * 72} ${x} ${y})" opacity=".95"/>`).join('') + `<circle cx="${x}" cy="${y}" r="12" fill="#ffe066"/>`).join('')}
      ${Array.from({ length: 7 }, (_, i) => `<ellipse class="dk-fall" style="animation-delay:${i * .9}s;animation-duration:${6 + i % 3}s" cx="${140 + i * 130}" cy="-40" rx="14" ry="22" fill="${c}"/>`).join('')}` },
    pixel: { label: 'Pixel', color: '#4ade80', svg: c => `
      ${around(36, 0, (x, y, i) => `<rect x="${Math.min(1040, x)}" y="${Math.min(1040, y)}" width="40" height="40" fill="${i % 2 ? c : '#111'}"/>`)}
      ${around(36, 40, (x, y, i) => i % 4 === 0 ? `<rect x="${Math.min(1000, Math.max(40, x))}" y="${Math.min(1000, Math.max(40, y))}" width="40" height="40" fill="${c}" opacity=".55"/>` : '')}` },
    vapor: { label: 'Vaporwave', svg: () => `
      <defs><linearGradient id="dv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff71ce"/><stop offset="1" stop-color="#01cdfe"/></linearGradient></defs>
      <rect x="20" y="20" width="1040" height="1040" fill="none" stroke="url(#dv)" stroke-width="28"/>
      <g opacity=".85"><rect x="34" y="870" width="1012" height="176" fill="#1a0033" opacity=".55"/>
      ${Array.from({ length: 12 }, (_, i) => `<line x1="${540 + (i - 5.5) * 30}" y1="870" x2="${540 + (i - 5.5) * 190}" y2="1046" stroke="#ff71ce" stroke-width="3"/>`).join('')}
      <g class="dk-grid">${Array.from({ length: 5 }, (_, i) => `<line x1="34" x2="1046" y1="${880 + i * 40}" y2="${880 + i * 40}" stroke="#01cdfe" stroke-width="3"/>`).join('')}</g></g>` },
    glitch: { label: 'Glitch', svg: () => `
      <g class="dk-glitch"><rect x="30" y="30" width="1020" height="1020" fill="none" stroke="#ff004c" stroke-width="16" transform="translate(-8 4)" opacity=".85"/>
      <rect x="30" y="30" width="1020" height="1020" fill="none" stroke="#00f0ff" stroke-width="16" transform="translate(8 -4)" opacity=".85"/></g>
      <rect x="30" y="30" width="1020" height="1020" fill="none" stroke="#fff" stroke-width="6"/>
      <g class="dk-glitch2"><rect x="30" y="300" width="300" height="14" fill="#00f0ff"/><rect x="700" y="720" width="350" height="10" fill="#ff004c"/></g>` },
    crown: { label: 'Crown', color: '#f5c451', svg: c => `
      <g class="dk-bob" style="transform-origin:540px 120px"><path d="M400 200 L400 90 L470 140 L540 60 L610 140 L680 90 L680 200 Z" fill="${c}" stroke="#7a5200" stroke-width="8" stroke-linejoin="round"/>
      <circle cx="540" cy="60" r="16" fill="#ff4d6d"/><circle cx="400" cy="90" r="12" fill="#4dd2ff"/><circle cx="680" cy="90" r="12" fill="#4dd2ff"/>
      <rect x="400" y="188" width="280" height="22" rx="6" fill="#ffe08a"/></g>${star(720, 80, 26, 'dk-twinkle', .3)}` },
    catears: { label: 'Cat ears', color: '#a78bfa', svg: c => `
      <g class="dk-twitch" style="transform-origin:200px 250px"><path d="M70 290 L150 40 L330 200 Z" fill="${c}" stroke="#1d1a2b" stroke-width="10" stroke-linejoin="round"/><path d="M130 230 L165 110 L255 195 Z" fill="#ffb7c5"/></g>
      <g class="dk-twitch" style="transform-origin:880px 250px;animation-delay:.6s"><path d="M1010 290 L930 40 L750 200 Z" fill="${c}" stroke="#1d1a2b" stroke-width="10" stroke-linejoin="round"/><path d="M950 230 L915 110 L825 195 Z" fill="#ffb7c5"/></g>` },
    halo: { label: 'Halo', color: '#fff6b3', svg: c => `
      <defs><filter id="dh"><feGaussianBlur stdDeviation="10"/></filter></defs>
      <g class="dk-pulse" style="transform-origin:540px 110px"><ellipse cx="540" cy="110" rx="250" ry="50" fill="none" stroke="${c}" stroke-width="30" filter="url(#dh)"/>
      <ellipse cx="540" cy="110" rx="250" ry="50" fill="none" stroke="${c}" stroke-width="14"/></g>` },
  };
  const MOTIONS = [['none', 'Still'], ['float', 'Float'], ['pulse', 'Pulse'], ['shine', 'Shine'], ['glow', 'Glow'], ['wobble', 'Wobble']];
  const COLORS = ['', '#f472b6', '#a78bfa', '#22d3ee', '#4ade80', '#f5c451', '#ff7b00', '#ff4d6d', '#ffffff'];

  let uidN = 0;
  const colorOf = (d, fr) => d.color || fr.color || '#f472b6';
  const svgOf = (s, d, still = false) => {
    const fr = FRAMES[d.frame] || FRAMES.none;
    const uid = ++uidN;   // gradients/filters need ids that are unique on the page
    const inner = fr.svg(colorOf(d, fr), s).replace(/id="(\w+)"/g, `id="$1-${uid}"`).replace(/url\(#(\w+)\)/g, `url(#$1-${uid})`);
    return inner ? `<svg class="deco${still ? ' still' : ''}" viewBox="0 0 ${W} ${W}" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">${inner}</svg>` : '';
  };
  /** the artwork HTML wrapped with its frame + motion */
  const wrap = (s, inner, d = s.deco) => `<span class="deco-art m-${(d && d.fx) || 'none'}" style="--dc:${colorOf(d || {}, FRAMES[d && d.frame] || {})}">${inner}${d ? svgOf(s, d) : ''}</span>`;
  /** frame + motion for a container that already holds the artwork (player bar, Now Playing) */
  function apply(el, s) {
    if (!el) return;
    el.querySelector(':scope > .deco')?.remove();
    [...el.classList].filter(c => c.startsWith('m-')).forEach(c => el.classList.remove(c));
    const d = s && s.deco;
    if (!d) return;
    el.classList.add('m-' + (d.fx || 'none'));
    el.style.setProperty('--dc', colorOf(d, FRAMES[d.frame] || {}));
    el.insertAdjacentHTML('beforeend', svgOf(s, d));
  }

  /* ---------------- the Decorate panel ---------------- */
  let st = null, root = null;
  function open(id) {
    const s = S.byId[id]; if (!s) return;
    if (root) close();
    st = { id, frame: 'neon', fx: 'none', color: '', bake: false, ...(s.deco || {}) };
    root = document.createElement('div');
    root.className = 'cover-ed deco-ed';
    const art = artBase(s);
    root.innerHTML = `
      <div class="ce-card">
        <div class="ce-head"><div><h3>Decorate</h3><small>${esc(s.title)} · frames and motion show everywhere this cover does</small></div><button class="icon-btn" data-a="cancel">${icon('close')}</button></div>
        <div class="ce-body">
          <div class="ce-stage"><div class="deco-preview"></div><div class="ce-hint">Live preview</div></div>
          <div class="ce-tools">
            <div class="ce-group"><h5>Frame</h5><div class="deco-grid">${Object.entries(FRAMES).map(([k, f]) => `
              <button class="deco-tile" data-frame="${k}" title="${f.label}">${wrap(s, art, k === 'none' ? null : { frame: k, fx: 'none' })}<span>${f.label}</span></button>`).join('')}</div></div>
            <div class="ce-group"><h5>Motion</h5><div class="ce-looks">${MOTIONS.map(([k, l]) => `<button class="chip" data-fx="${k}">${l}</button>`).join('')}</div></div>
            <div class="ce-group"><h5>Colour</h5><div class="deco-colors">${COLORS.map(c => `<button class="swatch ${c ? '' : 'auto'}" data-color="${c}" style="${c ? `background:${c}` : ''}" title="${c ? c : 'Frame default'}">${c ? '' : 'A'}</button>`).join('')}
              <input type="color" data-color-pick value="#f472b6" title="Any colour"></div></div>
            <label class="ce-group deco-bake"><input type="checkbox" data-bake> <span><b>Also bake it into the cover image</b><small>Saves a 1080×1080 cover with the frame drawn in (the motion stays live). Your original art is kept.</small></span></label>
          </div>
        </div>
        <div class="ce-foot">
          ${s.deco ? `<button class="btn ghost" data-a="remove">${icon('trash')}<span>Remove decoration</span></button>` : ''}
          <div style="flex:1"></div>
          <button class="btn" data-a="cancel">Cancel</button>
          <button class="btn primary" data-a="save">${icon('check')}<span>Save</span></button>
        </div>
      </div>`;
    document.body.appendChild(root);
    sync();
    document.addEventListener('keydown', onKey, true);
    root.addEventListener('click', async e => {
      const f = e.target.closest('[data-frame]'), m = e.target.closest('[data-fx]'), c = e.target.closest('[data-color]');
      if (f) { st.frame = f.dataset.frame; sync(); return; }
      if (m) { st.fx = m.dataset.fx; sync(); return; }
      if (c) { st.color = c.dataset.color; sync(); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (e.target === root || a === 'cancel') return close();
      if (a === 'remove') { await api.patchSong(st.id, { deco: null }); close(); toast('Decoration removed'); return refresh(true); }
      if (a === 'save') return save();
    });
    root.querySelector('[data-color-pick]').addEventListener('input', e => { st.color = e.target.value; sync(); });
    root.querySelector('[data-bake]').addEventListener('change', e => { st.bake = e.target.checked; });
  }
  const onKey = e => { if (e.key === 'Escape' && root) { e.stopPropagation(); close(); } };
  function close() { root?.remove(); root = null; st = null; document.removeEventListener('keydown', onKey, true); }
  function sync() {
    const s = S.byId[st.id];
    const d = { frame: st.frame, fx: st.fx, color: st.color };
    root.querySelector('.deco-preview').innerHTML = wrap(s, artBase(s), st.frame === 'none' && st.fx === 'none' ? null : d);
    root.querySelectorAll('[data-frame]').forEach(b => b.classList.toggle('on', b.dataset.frame === st.frame));
    root.querySelectorAll('[data-fx]').forEach(b => b.classList.toggle('on', b.dataset.fx === st.fx));
    root.querySelectorAll('[data-color]').forEach(b => b.classList.toggle('on', b.dataset.color === st.color));
  }
  /** cover (square-cropped) + the frame, drawn at 1080×1080 */
  async function bake(s, d) {
    const load = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
    const cv = document.createElement('canvas'); cv.width = cv.height = W;
    const x = cv.getContext('2d');
    if (s.thumb) { const img = await load(thumb(s)); const side = Math.min(img.naturalWidth, img.naturalHeight);
      x.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, W, W); }
    else { x.fillStyle = '#2b2440'; x.fillRect(0, 0, W, W); }
    const svg = svgOf(s, d, true).replace('class="deco still"', '');
    if (svg) x.drawImage(await load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)), 0, 0, W, W);
    return new Promise(r => cv.toBlob(r, 'image/jpeg', .92));
  }
  async function save() {
    const s = S.byId[st.id], id = st.id;
    const d = st.frame === 'none' && st.fx === 'none' ? null : { frame: st.frame, fx: st.fx, color: st.color };
    const bakeIt = st.bake && d && d.frame !== 'none';
    close();
    if (bakeIt) {
      const blob = await bake(s, d);
      await uploadCover(id, new File([blob], 'decorated.jpg', { type: 'image/jpeg' }));
      d.frame = 'none';     // the frame is now part of the image; keep only the motion live
    }
    await api.patchSong(id, { deco: d && (d.frame !== 'none' || d.fx !== 'none') ? d : null });
    toast(d ? 'Decoration saved ✨' : 'Decoration removed', { img: thumb(S.byId[id] || s), sub: s.title });
    refresh(true);
    if (Player.current === id) updatePlayerMeta(true);
  }

  return { FRAMES, wrap, apply, open };
})();
window.Deco = Deco;
