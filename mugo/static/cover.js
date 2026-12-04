/* =====================================================================
   MuGo — cover art editor
   Brightness / contrast / saturation / hue / warmth / tint / blur /
   vignette / grain, zoom + drag to reposition, an optional text label,
   and one-click looks. Always starts from the ORIGINAL art (the server
   keeps it), so editing again never stacks on earlier edits.
   ===================================================================== */
const CoverEditor = (() => {
  const SIZE = 720;
  const DEF = { bright: 100, contrast: 100, sat: 100, hue: 0, warm: 0, blur: 0, vig: 0, grain: 0, tint: '#a78bfa', tintAmt: 0,
                zoom: 100, px: 0, py: 0, text: '', textPos: 'bottom', textStyle: 'bold' };
  const LOOKS = [
    ['original', 'Original', {}],
    ['vivid', 'Vivid', { sat: 150, contrast: 115, bright: 104 }],
    ['moody', 'Moody', { bright: 82, contrast: 125, sat: 70, vig: 55 }],
    ['mono', 'Mono', { sat: 0, contrast: 120 }],
    ['sepia', 'Sepia', { sat: 30, warm: 70, contrast: 105 }],
    ['vapor', 'Vaporwave', { tint: '#f472b6', tintAmt: 35, hue: -20, sat: 130, contrast: 105 }],
    ['night', 'Night', { tint: '#3b82f6', tintAmt: 40, bright: 80, contrast: 115, vig: 40 }],
    ['warm', 'Warm', { warm: 45, sat: 115 }],
    ['faded', 'Faded', { contrast: 78, sat: 70, bright: 110, grain: 25 }],
    ['neon', 'Neon', { sat: 190, contrast: 130, hue: 25, vig: 30 }],
  ];
  let st = null, root = null, img = null, noise = null;

  function open(id) {
    const s = S.byId[id]; if (!s) return;
    if (!s.thumb) return toast('This song has no cover yet', { error: true, sub: 'Use “Replace cover with an image…” first' });
    st = { id, ...DEF };
    root = document.createElement('div');
    root.className = 'cover-ed';
    const sl = (k, label, min, max, unit = '') => `<label class="ce-row"><span>${label}</span><input type="range" min="${min}" max="${max}" data-k="${k}"><b data-out="${k}"></b><i hidden>${unit}</i></label>`;
    root.innerHTML = `
      <div class="ce-card">
        <div class="ce-head"><div><h3>Edit cover art</h3><small>${esc(s.title)}</small></div><button class="icon-btn" data-a="cancel" title="Close">${icon('close')}</button></div>
        <div class="ce-body">
          <div class="ce-stage"><canvas width="${SIZE}" height="${SIZE}"></canvas><div class="ce-hint">Drag to move · scroll to zoom</div></div>
          <div class="ce-tools">
            <div class="ce-looks">${LOOKS.map(([k, l]) => `<button class="chip" data-look="${k}">${l}</button>`).join('')}</div>
            <div class="ce-group"><h5>Light & colour</h5>
              ${sl('bright', 'Brightness', 40, 160)}${sl('contrast', 'Contrast', 40, 180)}${sl('sat', 'Saturation', 0, 220)}
              ${sl('hue', 'Hue', -180, 180)}${sl('warm', 'Warmth', -100, 100)}</div>
            <div class="ce-group"><h5>Tint</h5>
              <label class="ce-row"><span>Colour</span><input type="color" data-k="tint"><input type="range" min="0" max="80" data-k="tintAmt"><b data-out="tintAmt"></b></label></div>
            <div class="ce-group"><h5>Texture</h5>${sl('blur', 'Blur', 0, 20)}${sl('vig', 'Vignette', 0, 100)}${sl('grain', 'Grain', 0, 100)}</div>
            <div class="ce-group"><h5>Framing</h5>${sl('zoom', 'Zoom', 100, 300)}</div>
            <div class="ce-group"><h5>Label</h5>
              <input class="input" data-k="text" placeholder="e.g. slowed + reverb" maxlength="40">
              <div class="ce-opts">
                <div class="seg-toggle" data-seg="textPos"><button data-v="top">Top</button><button data-v="center">Middle</button><button data-v="bottom">Bottom</button></div>
                <div class="seg-toggle" data-seg="textStyle"><button data-v="bold">Bold</button><button data-v="script">Script</button><button data-v="mono">Mono</button></div>
              </div></div>
          </div>
        </div>
        <div class="ce-foot">
          <button class="btn ghost" data-a="reset">${icon('refresh')}<span>Reset</span></button>
          ${s.customThumb ? `<button class="btn ghost" data-a="restore">${icon('image')}<span>Back to original cover</span></button>` : ''}
          <div style="flex:1"></div>
          <button class="btn" data-a="cancel">Cancel</button>
          <button class="btn primary" data-a="save">${icon('check')}<span>Save cover</span></button>
        </div>
      </div>`;
    document.body.appendChild(root);
    img = new Image();
    img.onload = () => { sync(); draw(); };
    img.onerror = () => { toast('Could not load the cover', { error: true }); close(); };
    img.src = `/media/thumb/${id}?orig=1&v=${s.thumbVer || 0}`;   // always edit the ORIGINAL art
    bind();
  }
  function close() { root?.remove(); root = null; st = null; }

  function sync() {
    root.querySelectorAll('[data-k]').forEach(el => { if (document.activeElement !== el) el.value = st[el.dataset.k]; });
    root.querySelectorAll('[data-out]').forEach(el => {
      const k = el.dataset.out, v = st[k];
      el.textContent = k === 'hue' ? `${v}°` : k === 'warm' ? (v > 0 ? `+${v}` : `${v}`) : k === 'blur' ? `${v}px` : `${v}%`;
    });
    root.querySelectorAll('[data-seg]').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === st[g.dataset.seg])));
  }

  /* ---------------- rendering ---------------- */
  function grain() {
    if (noise) return noise;
    noise = document.createElement('canvas'); noise.width = noise.height = 256;
    const x = noise.getContext('2d'), d = x.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    return noise;
  }
  function draw(target) {
    if (!img?.naturalWidth) return;
    const cv = target || root.querySelector('canvas'), x = cv.getContext('2d'), W = cv.width;
    x.save(); x.clearRect(0, 0, W, W);
    // square crop (covers are shown square everywhere), zoomed and moved
    const iw = img.naturalWidth, ih = img.naturalHeight, base = Math.min(iw, ih), side = base / (st.zoom / 100);
    const maxX = (iw - side) / 2, maxY = (ih - side) / 2;
    const sx = (iw - side) / 2 + st.px * maxX, sy = (ih - side) / 2 + st.py * maxY;
    x.filter = `brightness(${st.bright}%) contrast(${st.contrast}%) saturate(${st.sat}%) hue-rotate(${st.hue}deg) blur(${st.blur * W / 720}px)`;
    const pad = st.blur ? st.blur * 3 : 0;   // keep blurred edges from going see-through
    x.drawImage(img, sx, sy, side, side, -pad, -pad, W + pad * 2, W + pad * 2);
    x.filter = 'none';
    if (st.warm) { x.globalCompositeOperation = 'soft-light'; x.fillStyle = st.warm > 0 ? `rgba(255,140,40,${st.warm / 140})` : `rgba(60,130,255,${-st.warm / 140})`; x.fillRect(0, 0, W, W); }
    if (st.tintAmt) { x.globalCompositeOperation = 'color'; x.globalAlpha = st.tintAmt / 100; x.fillStyle = st.tint; x.fillRect(0, 0, W, W); x.globalAlpha = 1; }
    if (st.grain) { x.globalCompositeOperation = 'overlay'; x.globalAlpha = st.grain / 250; x.fillStyle = x.createPattern(grain(), 'repeat'); x.fillRect(0, 0, W, W); x.globalAlpha = 1; }
    x.globalCompositeOperation = 'source-over';
    if (st.vig) {
      const g = x.createRadialGradient(W / 2, W / 2, W * .25, W / 2, W / 2, W * .75);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${st.vig / 100 * .85})`);
      x.fillStyle = g; x.fillRect(0, 0, W, W);
    }
    if (st.text.trim()) {
      const fs = W * (st.textStyle === 'script' ? .11 : .09);
      x.font = st.textStyle === 'script' ? `italic 700 ${fs}px "Segoe Script", "Brush Script MT", cursive`
        : st.textStyle === 'mono' ? `700 ${fs * .85}px ui-monospace, Consolas, monospace` : `900 ${fs}px "Segoe UI", system-ui, sans-serif`;
      x.textAlign = 'center'; x.textBaseline = 'middle';
      const y = st.textPos === 'top' ? W * .13 : st.textPos === 'center' ? W / 2 : W * .87;
      const t = st.textStyle === 'mono' ? st.text.toUpperCase() : st.text;
      x.shadowColor = 'rgba(0,0,0,.65)'; x.shadowBlur = W * .03; x.fillStyle = '#fff';
      x.fillText(t, W / 2, y, W * .9); x.shadowBlur = 0;
    }
    x.restore();
  }

  /* ---------------- events ---------------- */
  function bind() {
    root.addEventListener('input', e => {
      const k = e.target.dataset.k; if (!k) return;
      st[k] = e.target.type === 'range' ? +e.target.value : e.target.value;
      root.querySelectorAll('[data-look]').forEach(b => b.classList.remove('on'));
      sync(); draw();
    });
    root.addEventListener('click', async e => {
      const look = e.target.closest('[data-look]');
      if (look) {
        const L = LOOKS.find(l => l[0] === look.dataset.look);
        Object.assign(st, { ...DEF, zoom: st.zoom, px: st.px, py: st.py, text: st.text, textPos: st.textPos, textStyle: st.textStyle }, L[2]);
        root.querySelectorAll('[data-look]').forEach(b => b.classList.toggle('on', b === look));
        sync(); draw(); return;
      }
      const seg = e.target.closest('[data-seg] button');
      if (seg) { st[seg.parentElement.dataset.seg] = seg.dataset.v; sync(); draw(); return; }
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (e.target === root || a === 'cancel') return close();
      if (a === 'reset') { Object.assign(st, DEF); root.querySelectorAll('[data-look]').forEach(b => b.classList.remove('on')); sync(); draw(); }
      if (a === 'restore') { const id = st.id; close(); return resetCover(id); }
      if (a === 'save') return save(e.target.closest('[data-a]'));
    });
    // drag to reposition, wheel to zoom
    const cv = root.querySelector('canvas');
    let drag = null;
    cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, px: st.px, py: st.py }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => {
      if (!drag) return;
      const r = cv.getBoundingClientRect(), k = 2 / Math.max(.01, 1 - 100 / st.zoom) / r.width;
      st.px = Math.max(-1, Math.min(1, drag.px - (e.clientX - drag.x) * k));
      st.py = Math.max(-1, Math.min(1, drag.py - (e.clientY - drag.y) * k));
      draw();
    });
    cv.addEventListener('pointerup', () => drag = null);
    cv.addEventListener('wheel', e => { e.preventDefault(); st.zoom = Math.max(100, Math.min(300, st.zoom - Math.sign(e.deltaY) * 8)); sync(); draw(); }, { passive: false });
    root.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
  }
  async function save(btn) {
    btn.disabled = true;
    const out = document.createElement('canvas'); out.width = out.height = SIZE;
    draw(out);
    const blob = await new Promise(r => out.toBlob(r, 'image/jpeg', .9));
    const id = st.id; close();
    await uploadCover(id, new File([blob], 'cover.jpg', { type: 'image/jpeg' }));
  }

  return { open };
})();
