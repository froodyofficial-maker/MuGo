/* =====================================================================
   MuGo glass: panels that really refract what is behind them.

   Every element with [data-glass] is treated as a slab of glass with a
   rounded (convex) edge. For each pixel the surface slope gives a normal,
   Snell's law gives the direction the light takes through the slab, and
   the distance it travels sideways is written into a displacement map.
   The browser then bends the live page behind the element with that map
   (backdrop-filter + feDisplacementMap). In the clear buttons red,
   green and blue bend by slightly different amounts, like in real glass (that
   takes three passes, too many for panels that things scroll behind). The same
   normals give the light catching the rim.

   Where the browser can't do this, app.css falls back to a plain blur.
   ===================================================================== */
const Glass = (() => {
  const NS = 'http://www.w3.org/2000/svg';
  const can = /Chrome\/|Chromium\//.test(navigator.userAgent) && CSS.supports('backdrop-filter', 'url(#a)');
  //            bezel  depth  index  frost  dispersion  rim
  const KINDS = {
    bar:   { bezel: 22, depth: 46, n: 1.5, frost: 5,  split: 0,   rim: .75 },   // floating bars
    pill:  { bezel: 14, depth: 26, n: 1.5, frost: 4,  split: 0,   rim: .8 },    // capsules and round buttons
    lens:  { bezel: 16, depth: 34, n: 1.5, frost: 1,  split: .14, rim: .9 },    // clear buttons over artwork
    slab:  { bezel: 18, depth: 60, n: 1.5, frost: 7,  split: .12, rim: 1 },     // the mini player
    rim:   { bezel: 24, depth: 40, n: 1.5, frost: 10, split: 0,   rim: .55, side: 1, sat: 1 },   // right-hand edge of a bigger panel
    panel: { bezel: 20, depth: 40, n: 1.5, frost: 12, split: 0,   rim: .55 },   // sidebar, queue, menus
  };
  let defs = null, on = true;
  const cache = new Map();          // size/shape -> filter id
  const seen = new Set();

  /** thickness of the slab at distance t (0 = edge, 1 = flat part): a squircle, so the edge meets the face smoothly */
  const height = t => Math.pow(1 - Math.pow(1 - t, 4), .25);
  /** how far (px) light is pushed sideways at t */
  function bend(t, k) {
    const e = .002, a = Math.max(0, t - e), b = Math.min(1, t + e);
    const slope = (height(b) - height(a)) / (b - a);
    const i = Math.atan(slope), r = Math.asin(Math.sin(i) / k.n);
    return Math.tan(i - r) * (height(t) * k.bezel + k.depth);
  }
  function maps(w, h, rad, k) {
    const bezel = Math.min(k.bezel, k.side ? w : w / 2, h / 2), N = 128;
    const lut = Array.from({ length: N + 1 }, (_, j) => Math.min(bend(j / N, k), bezel * 1.6)), max = Math.max(...lut) || 1;
    const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); return [c, x, x.createImageData(w, h)]; };
    const [c1, x1, d1] = mk(), [c2, x2, d2] = mk();
    const lx = -.55, ly = -.835;     // light from the top left
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      // signed distance to the rounded rectangle, and the direction to its edge
      const px = x + .5 - w / 2, py = y + .5 - h / 2;
      const qx = (k.side && px < 0 ? -1e4 : Math.abs(px) - (w / 2 - rad)), qy = Math.abs(py) - (h / 2 - rad);
      let nx, ny, dist;
      if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = qx / l; ny = qy / l; dist = rad - l; }
      else if (qx > qy) { nx = 1; ny = 0; dist = rad - qx; }
      else { nx = 0; ny = 1; dist = rad - qy; }
      nx *= Math.sign(px) || 1; ny *= Math.sign(py) || 1;
      const t = Math.min(1, Math.max(0, dist / bezel)), v = t < 1 ? lut[Math.round(t * N)] / max : 0;
      d1.data[o] = 128 - nx * v * 127; d1.data[o + 1] = 128 - ny * v * 127; d1.data[o + 2] = 128; d1.data[o + 3] = 255;
      // rim light: bright where the edge faces the light, and a weaker glint on the far side
      const f = nx * lx + ny * ly, edge = Math.exp(-Math.pow(Math.max(0, dist) / 1.5, 2));
      const s = edge * (Math.pow(Math.max(0, f), 1.6) + .55 * Math.pow(Math.max(0, -f), 2) + .12) * k.rim;
      d2.data[o] = d2.data[o + 1] = d2.data[o + 2] = 255; d2.data[o + 3] = Math.min(255, s * 255);
    }
    x1.putImageData(d1, 0, 0); x2.putImageData(d2, 0, 0);
    return { bendMap: c1.toDataURL(), rim: c2.toDataURL(), scale: max * 2 };
  }
  const el = (tag, at, parent) => { const e = document.createElementNS(NS, tag); for (const a in at) e.setAttribute(a, at[a]); parent?.appendChild(e); return e; };
  function filterFor(w, h, rad, kind) {
    const id = `glass-${kind}-${w}x${h}-${rad}`;
    if (cache.has(id)) { const f = cache.get(id); cache.delete(id); cache.set(id, f); return id; }
    if (!defs) { const svg = el('svg', { width: 0, height: 0, style: 'position:absolute;pointer-events:none', 'aria-hidden': 'true' }, document.body); defs = el('defs', {}, svg); }
    const k = KINDS[kind], m = maps(w, h, rad, k), box = { x: 0, y: 0, width: w, height: h };
    const f = el('filter', { id, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB', ...box }, defs);
    el('feImage', { href: m.bendMap, result: 'map', preserveAspectRatio: 'none', ...box }, f);
    const push = (scale, result) => el('feDisplacementMap', { in: 'SourceGraphic', in2: 'map', scale, xChannelSelector: 'R', yChannelSelector: 'G', result }, f);
    if (k.split) {
      const only = (i, src, result) => el('feColorMatrix', { in: src, type: 'matrix', values: [0, 1, 2].map(r => [0, 1, 2].map(c => +(r === i && c === i)).join(' ') + ' 0 0').join(' ') + ' 0 0 0 1 0', result }, f);
      [[1 - k.split, 'r'], [1, 'g'], [1 + k.split, 'b']].forEach(([s, c], i) => { push(m.scale * s, 'd' + c); only(i, 'd' + c, c); });
      el('feBlend', { in: 'r', in2: 'g', mode: 'screen', result: 'rg' }, f); el('feBlend', { in: 'rg', in2: 'b', mode: 'screen', result: 'bent' }, f);
    } else push(m.scale, 'bent');
    el('feColorMatrix', { in: 'bent', type: 'saturate', values: k.sat || 1.5, result: 'vivid' }, f);
    el('feImage', { href: m.rim, result: 'rim', preserveAspectRatio: 'none', ...box }, f);
    el('feBlend', { in: 'rim', in2: 'vivid', mode: 'normal' }, f);
    cache.set(id, f);
    if (cache.size > 40) { const [old, node] = cache.entries().next().value; if (![...seen].some(e => e._glass === old)) { node.remove(); cache.delete(old); } }
    return id;
  }
  function paint(e) {
    if (!e.isConnected) { ro?.unobserve(e); seen.delete(e); return; }
    const w = e.offsetWidth, h = e.offsetHeight;
    if (!on || !can) { e.style.backdropFilter = on ? '' : 'none'; e._glass = null; return; }
    if (w < 8 || h < 8) return;
    const kind = KINDS[e.dataset.glass] ? e.dataset.glass : 'bar';
    const rad = Math.round(Math.min(parseFloat(getComputedStyle(e).borderTopLeftRadius) || 0, w / 2, h / 2));
    const id = filterFor(w, h, Math.max(2, rad), kind);
    if (e._glass === id) return;
    e._glass = id; e.style.backdropFilter = `blur(${KINDS[kind].frost}px) url(#${id})`;
  }
  const timers = new WeakMap();
  // while a panel is being resized, wait for it to settle instead of drawing a new map every frame
  const ro = can ? new ResizeObserver(list => { for (const { target: t } of list) { if (!t._glass) { paint(t); continue; } clearTimeout(timers.get(t)); timers.set(t, setTimeout(() => paint(t), 60)); } }) : null;
  function add(e) { if (!seen.has(e)) { seen.add(e); ro?.observe(e); } }
  function scan(root = document) { if (!can) return; if (root.matches?.('[data-glass]')) add(root); root.querySelectorAll?.('[data-glass]').forEach(add); }
  function start() {
    document.documentElement.classList.toggle('no-refract', !can);
    if (!can) return;
    scan();
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) scan(n); }).observe(document.body, { childList: true, subtree: true });
  }
  /** turn the glass off (solid panels) or back on */
  function set(v) { on = v; document.documentElement.classList.toggle('solid', !v); seen.forEach(paint); }
  return { start, set, get works() { return can; } };
})();
window.Glass = Glass;
