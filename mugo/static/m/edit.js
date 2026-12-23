/* =====================================================================
   MuGo for Android — the editor. Everything happens on the phone, with the
   same effects (effects.js) and 16D engine (spatial.js) as the Studio on
   the PC. What you hear in the preview is made by the same code that makes
   the saved song.
   ===================================================================== */
'use strict';
const Editor = (() => {
  const RATE = 44100, MAX = 15 * 60;
  const REVERBS = { room: [1.4, .018, 7500], hall: [3.2, .035, 6000], dreamy: [5.8, .055, 4500] };
  const mmss = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
  let st = null, el = null, player = null;
  const fresh = () => ({ speed: 1, pitch: 0, natural: false, keep: false, reverb: '', amount: 0, bass: 0, warm: false, spin: false, fadeIn: 0, fadeOut: 0, fx: Effects.fresh(), preset: '' });

  /* ---------------- sound ---------------- */
  /** the kept parts, joined with 6 ms crossfades so a cut doesn't click */
  function pieces() {
    const { a, b, dur, mode } = st;
    const p = mode === 'keep' ? [[a, b]] : mode === 'cut' ? [[0, a], [b, dur]] : [[0, dur]];
    return p.filter(([x, y]) => y - x > .02);
  }
  function join(buf, parts) {
    if (parts.length === 1 && parts[0][0] <= 0 && parts[0][1] >= buf.duration - .001) return buf;
    const R = parts.map(([x, y]) => [Math.floor(x * RATE), Math.min(buf.length, Math.floor(y * RATE))]), n = R.reduce((s, [x, y]) => s + y - x, 0), f = Math.round(RATE * .006);
    const out = new AudioBuffer({ length: Math.max(1, n), numberOfChannels: 2, sampleRate: RATE });
    for (let ch = 0; ch < 2; ch++) {
      const src = buf.getChannelData(Math.min(ch, buf.numberOfChannels - 1)), d = out.getChannelData(ch); let o = 0;
      for (const [x, y] of R) {
        d.set(src.subarray(x, y), o);
        if (x > 0) for (let i = 0; i < f && i < y - x; i++) d[o + i] *= i / f;
        if (y < buf.length) for (let i = 0; i < f && i < y - x; i++) d[o + y - x - 1 - i] *= i / f;
        o += y - x;
      }
    }
    return out;
  }
  function impulse(ctx, name) {
    const [tail, , lp] = REVERBS[name], n = Math.floor(tail * RATE), b = ctx.createBuffer(2, n, RATE), a = Math.exp(-2 * Math.PI * lp / RATE);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let y = 0, e = 0, p0 = 0, p1 = 0, p2 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1; p0 = .99765 * p0 + w * .099046; p1 = .963 * p1 + w * .2965164; p2 = .57 * p2 + w * 1.0526913;
        y = (1 - a) * (p0 + p1 + p2 + w * .1848) + a * y;
        d[i] = y * Math.pow(1 - i / n, 4) * Math.min(1, i / (RATE * .012)); e += d[i] * d[i];
      }
      const k = 1 / Math.sqrt(e || 1); for (let i = 0; i < n; i++) d[i] *= k;
    }
    return b;
  }
  /** pitch, and speed that leaves the pitch alone (the same engine the Studio uses live) */
  async function retune(src, semitones, rate, natural, step) {
    const c = new OfflineAudioContext(2, Math.max(1, Math.ceil(src.length / rate)), RATE), n = await SignalsmithStretch(c, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    await n.addBuffers([src.getChannelData(0), src.getChannelData(Math.min(1, src.numberOfChannels - 1))]);
    await n.schedule({ output: 0, active: true, input: 0, rate, semitones, tonalityHz: 8000, formantCompensation: natural });
    n.connect(c.destination);
    if (step) for (let i = 1; i < 10; i++) c.suspend(c.length / RATE * i / 10).then(() => { step(i / 10); c.resume(); }).catch(() => {});
    return c.startRendering();
  }
  /** the edited sound of `src`: speed → tone → effects → reverb → 16D → loudness → fades */
  async function make(src, p, { fades = true, step } = {}) {
    const original = src, tuned = p.pitch || (p.keep && p.speed !== 1), all = step;
    if (tuned) { src = await retune(src, p.pitch, p.keep ? p.speed : 1, p.natural, all && (k => all(k * .45))); if (p.keep) p = { ...p, speed: 1 }; if (all) step = k => all(.45 + k * .55); }
    const tail = p.reverb && !p.spin ? REVERBS[p.reverb][0] * .6 : 0, n = Math.ceil((src.duration / p.speed + tail) * RATE);
    const c = new OfflineAudioContext(2, Math.max(1, n), RATE), s = c.createBufferSource(); s.buffer = src; s.playbackRate.value = p.speed;
    const bq = (type, f, gain, q) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.gain.value = gain; if (q) b.Q.value = q; return b; };
    const low = bq('lowshelf', 95, (p.warm ? 5 : 0) + p.bass), mid = bq('peaking', 250, p.warm ? 1.5 : 0, 1), high = bq('highshelf', 5500, p.warm ? -4 : 0);
    const fx = Effects.build(c); await fx.ready; fx.update(p.fx);
    s.connect(low).connect(mid).connect(high).connect(fx.pre.input); fx.pre.output.connect(fx.post.input);
    if (p.reverb && !p.spin) {
      const d = c.createDelay(1), hp = c.createBiquadFilter(), cv = c.createConvolver(), wet = c.createGain();
      d.delayTime.value = REVERBS[p.reverb][1]; hp.type = 'highpass'; hp.frequency.value = 180; cv.normalize = false; cv.buffer = impulse(c, p.reverb); wet.gain.value = Math.pow(10, (-16 + 17 * p.amount - 4.6) / 20);   // the Studio's scale
      fx.pre.output.connect(d).connect(hp).connect(cv).connect(wet).connect(fx.post.input);
    }
    fx.post.output.connect(c.destination); s.start();
    if (step) for (let i = 1; i < 12; i++) c.suspend(n / RATE * i / 12).then(() => { step(i / 12 * (p.spin ? .4 : 1)); c.resume(); }).catch(() => {});
    let out = await c.startRendering();
    if (p.spin) out = await Spatial.renderOffline(out, { ...Spatial.DEFAULTS, room: 'studio', roomAmt: .7 }, null, step && (k => step(.4 + k * .6)));
    // effects change the sound, not the volume: as loud as the original, with only the peaks held back
    const k = Math.min(4, Math.max(.2, Spatial.loudness(original, 0, original.length) / Math.max(1e-9, Spatial.loudness(out, 0, Math.min(out.length, Math.ceil(src.length / p.speed))))));
    const L = out.getChannelData(0), R = out.getChannelData(1), fi = fades ? p.fadeIn * RATE : 0, fo = fades ? p.fadeOut * RATE : 0, N = out.length; let peak = 0;
    for (let i = 0; i < N; i++) { L[i] *= k; R[i] *= k; const m = Math.max(Math.abs(L[i]), Math.abs(R[i])); if (m > peak) peak = m; }
    if (peak > Spatial.CEIL) Spatial.limit(out);
    for (let i = 0; i < fi && i < N; i++) { const g = i / fi; L[i] *= g; R[i] *= g; }
    for (let i = 0; i < fo && i < N; i++) { const g = i / fo; L[N - 1 - i] *= g; R[N - 1 - i] *= g; }
    return out;
  }

  /* ---------------- saving ---------------- */
  const pause = () => new Promise(r => setTimeout(r));
  async function toFile(ab, id, step) {
    if (!Native) return Spatial.encodeWav(ab);                   // in a browser: lossless, but large
    const L = ab.getChannelData(0), R = ab.getChannelData(1), N = 1 << 17;
    await Native.encodeStart({ id, sampleRate: RATE, channels: 2 });
    for (let at = 0; at < ab.length; at += N) {
      const n = Math.min(N, ab.length - at), pcm = new Int16Array(n * 2);
      for (let i = 0; i < n; i++) { pcm[i * 2] = Math.max(-1, Math.min(1, L[at + i])) * 32767; pcm[i * 2 + 1] = Math.max(-1, Math.min(1, R[at + i])) * 32767; }
      const u = new Uint8Array(pcm.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
      await Native.encodeChunk({ id, data: btoa(s) }); step(at / ab.length);
    }
    const f = await Native.encodeEnd({ id }), r = await fetch(window.Capacitor.convertFileSrc(f.path)), blob = new Blob([await r.arrayBuffer()], { type: 'audio/mp4' });
    Native.release({ path: f.path });
    if (blob.size < 500) throw new Error('The saved file came out empty');
    return blob;
  }
  function name() {
    const p = Effects.PRESETS.find(x => x.id === st.p.preset), t = [];
    if (p) t.push(p.label.toLowerCase()); else { if (st.p.speed !== 1) t.push(st.p.speed < 1 ? 'slowed' : 'sped up'); if (st.p.pitch) t.push(`${st.p.pitch > 0 ? 'higher' : 'lower'}`); if (st.p.reverb) t.push('reverb'); if (st.p.spin) t.push('16D'); if (st.p.bass > 0) t.push('bass'); }
    return `${st.song.title} (${t.join(' + ') || (st.mode === 'all' ? 'edit' : 'cut')})`.replace('16d', '16D');
  }
  async function save(title) {
    stop(); const my = st, id = 'phone-' + Date.now().toString(36);
    const bar = wait('Making your song'), at = k => { bar.style.width = Math.round(k * 100) + '%'; };
    try {
      await pause(); const out = await make(join(st.buf, pieces()), st.p, { step: k => at(k * .8) });
      const blob = await toFile(out, id, k => at(.8 + k * .2)); if (st !== my) return;
      const cover = await DB.get('files', 't:' + my.song.id).catch(() => null);
      await addLocal({ id, title, artist: my.song.artist || '', duration: out.duration, source: 'edit', parent: my.song.id, scene: null, tags: [Effects.PRESETS.find(x => x.id === my.p.preset)?.label.toLowerCase(), my.mode !== 'all' && 'trimmed'].filter(Boolean), size: blob.size }, blob, cover);
      close(); toast('Saved to your songs'); sendToPC();
    } catch (e) { wait(null); toast('Couldn\'t save: ' + (e.message || e), true); }
  }

  /* ---------------- preview: 25 seconds from the marker ---------------- */
  let job = 0;
  async function play(again) {
    if (player && !again) return stop();
    const my = ++job, parts = pieces(); if (!parts.length) return toast('Nothing is left. Move the handles.', true);
    let from = again && player ? where() : st.at; if (!parts.some(([x, y]) => from >= x && from < y - .1)) from = (parts.find(([x]) => x >= from) || parts[0])[0];
    const cut = []; let left = 25 * st.p.speed;                    // seconds of the original still to take
    for (const [x, y] of parts) { if (y <= from || left <= 0) continue; const s = Math.max(x, from), e = Math.min(y, s + left); cut.push([s, e]); left -= e - s; }
    if (!again) btn('busy');
    try {
      const ctx = st.ctx ||= new AudioContext({ sampleRate: RATE, latencyHint: 'playback' }), t0 = ctx.currentTime, was = player?.speed || 1; ctx.resume();
      await pause(); const out = await make(join(st.buf, cut), st.p, { fades: false });
      if (my !== job || !st) return;
      if (!audio.paused) audio.pause();
      const s = ctx.createBufferSource(), g = ctx.createGain(), old = player, now = ctx.currentTime; s.buffer = out; s.connect(g).connect(ctx.destination); s.onended = () => { if (player?.s === s) stop(); };
      // the old sound went on while the new one was made: start the new one at the same place
      const skip = old ? Math.min(Math.max(0, (now - t0) * was / st.p.speed), out.duration - .1) : 0; s.start(now, skip);
      if (old) { g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(1, now + .08); old.g.gain.setValueAtTime(1, now); old.g.gain.linearRampToValueAtTime(0, now + .08); old.s.onended = null; old.s.stop(now + .1); }
      player = { s, g, t0: now - skip, cut, speed: st.p.speed }; btn('pause'); if (!old) tick();
    } catch (e) { btn('play'); toast('Preview failed: ' + (e.message || e), true); }
  }
  function stop() { clearTimeout(soon); job++; if (player) { const p = player; player = null; try { p.s.stop(); } catch {} } if (st) { btn('play'); draw(); } }
  function where() { let t = (st.ctx.currentTime - player.t0) * player.speed; for (const [x, y] of player.cut) { if (t < y - x) return x + t; t -= y - x; } return player.cut.at(-1)[1]; }
  function tick() { if (!player || !st) return; draw(where()); requestAnimationFrame(tick); }
  function btn(k) { const b = el?.querySelector('.playbig'); if (!b) return; b.classList.toggle('get-wait', k === 'busy'); b.innerHTML = icon(k === 'pause' ? 'pause' : k === 'busy' ? 'sync' : 'play'); b.querySelector('svg').style.animation = k === 'busy' ? 'spin 1s linear infinite' : ''; }

  /* ---------------- waveform ---------------- */
  function draw(now) {
    const cv = el?.querySelector('canvas'); if (!cv || !st.peaks) return;
    const d = devicePixelRatio || 1, w = cv.clientWidth, h = cv.clientHeight; if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
    const x = cv.getContext('2d'); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
    const ac = getComputedStyle(cv).getPropertyValue('--ac').trim() || '#e2352b';
    const X = t => t / st.dur * w, n = Math.floor(w / 4), P = st.peaks;
    for (let i = 0; i < n; i++) {
      const t = (i + .5) / n * st.dur, i0 = Math.floor(i / n * P.length), i1 = Math.max(i0 + 1, Math.floor((i + 1) / n * P.length)); let m = 0; for (let j = i0; j < i1; j++) if (P[j] > m) m = P[j];
      const kept = st.mode === 'all' || (st.mode === 'keep') === (t >= st.a && t <= st.b), bh = Math.max(2, m * (h - 34));
      x.fillStyle = kept ? now != null && t < now && t > player.cut[0][0] ? ac : 'rgba(255,238,235,.62)' : 'rgba(255,238,235,.16)'; x.fillRect(i * 4, (h - bh) / 2, 3, bh);
    }
    if (st.mode !== 'all') for (const t of [st.a, st.b]) { const px = Math.max(1.5, Math.min(w - 1.5, X(t))); x.fillStyle = ac; x.fillRect(px - 1.5, 0, 3, h); x.beginPath(); x.roundRect(Math.max(0, Math.min(w - 16, px - 8)), h / 2 - 17, 16, 34, 8); x.fill(); }
    x.fillStyle = '#f7f4f3'; x.fillRect(X(now ?? st.at) - 1, 0, 2, h);
    const kept = pieces().reduce((s, [a, b]) => s + b - a, 0) / st.p.speed;
    el.querySelector('.ed-times').innerHTML = `<span>${st.mode === 'all' ? mmss(now ?? st.at) : `${mmss(st.a)} to ${mmss(st.b)}`}</span><span>New length ${fmt(kept)}</span>`;
  }
  function touch(cv) {
    let grab = null;
    const T = e => { const r = cv.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * st.dur; };
    cv.onpointerdown = e => {
      const t = T(e), tol = 26 / cv.clientWidth * st.dur; stop(); cv.setPointerCapture(e.pointerId);
      const da = Math.abs(t - st.a), db = Math.abs(t - st.b); grab = st.mode !== 'all' && Math.min(da, db) < tol ? (da < db ? 'a' : 'b') : 'at'; move(t);
    };
    const move = t => { if (grab === 'a') st.a = Math.min(t, st.b - .5); else if (grab === 'b') st.b = Math.max(t, st.a + .5); else st.at = t; st.a = Math.max(0, st.a); st.b = Math.min(st.dur, st.b); draw(); };
    cv.onpointermove = e => { if (grab) move(T(e)); };
    cv.onpointerup = cv.onpointercancel = () => { if (grab === 'a' && st.mode === 'keep') st.at = st.a; grab = null; draw(); };
  }

  /* ---------------- screen ---------------- */
  function wait(text) {
    let w = el?.querySelector('.ed-wait'); if (!text) { w?.remove(); return null; }
    if (!w) { w = document.createElement('div'); w.className = 'ed-wait'; el.appendChild(w); }
    w.innerHTML = `<b>${esc(text)}</b><div class="pb"><i style="width:0"></i></div>`; return w.querySelector('i');
  }
  const slider = (k, label, min, max, stepv) => `<label class="sl"><span>${label}</span><b data-v="${k}"></b><input type="range" min="${min}" max="${max}" step="${stepv}" data-k="${k}"></label>`;
  function sync() {
    const p = st.p, show = { speed: p.speed.toFixed(2) + '×', pitch: p.pitch ? `${p.pitch > 0 ? '+' : '−'}${Math.abs(p.pitch)}` : 'original', amount: p.spin ? 'not with 16D' : p.reverb ? Math.round(p.amount * 100) + '%' : 'off', bass: (p.bass > 0 ? '+' : '') + p.bass + ' dB', fadeIn: p.fadeIn ? p.fadeIn + ' s' : 'off', fadeOut: p.fadeOut ? p.fadeOut + ' s' : 'off' };
    for (const k in show) { el.querySelector(`[data-v="${k}"]`).textContent = show[k]; el.querySelector(`[data-k="${k}"]`).value = p[k]; }
    el.querySelector('[data-k="amount"]').disabled = p.spin;
    el.querySelectorAll('[data-preset]').forEach(b => b.classList.toggle('on', b.dataset.preset === p.preset));
    el.querySelectorAll('[data-flag]').forEach(b => b.classList.toggle('on', !!p[b.dataset.flag]));
    el.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === st.mode)); draw();
  }
  function preset(id) {
    const p = Effects.PRESETS.find(x => x.id === id), same = st.p.preset === id;
    st.p = { ...fresh(), pitch: st.p.pitch, natural: st.p.natural, fadeIn: st.p.fadeIn, fadeOut: st.p.fadeOut };
    if (!same) Object.assign(st.p, { preset: id, speed: p.speed || 1, reverb: p.reverb || '', amount: p.reverbAmount || 0, warm: !!p.warm, spin: p.eightD === 'all', fx: { ...Effects.fresh(), ...(p.fx || {}) } });
    sync(); changed();
  }
  let soon = 0;
  /** something changed: if the preview is playing, let it go on and switch to the new sound */
  function changed() { if (!player) return; clearTimeout(soon); soon = setTimeout(() => { if (player) play(true); }, 220); }
  async function open(id) {
    const s = S.byId[id]; if (!s || el) return;
    if ((s.duration || 0) > MAX) return toast('The phone can edit songs up to 15 minutes. Use MuGo on your PC for longer ones.', true);
    st = { song: s, p: fresh(), mode: 'all', a: 0, b: 0, at: 0, dur: s.duration || 1, buf: null, peaks: null, ctx: null };
    el = document.createElement('div'); el.className = 'ed';
    el.innerHTML = `<div class="ed-top"><button class="ib" data-e="close" aria-label="Close">${icon('close')}</button><div class="rt"><b>${esc(s.title)}</b></div><button class="pill grad" data-e="save">Save</button></div>
      <div class="ed-body"><div class="ed-wave"><canvas></canvas></div><div class="ed-times"></div>
        <div class="seg"><button data-mode="all">Whole song</button><button data-mode="keep">Keep part</button><button data-mode="cut">Cut part out</button></div>
        <h4>Sound</h4><div class="chips">${Effects.PRESETS.map(p => `<button class="chip" data-preset="${p.id}">${p.label}</button>`).join('')}</div>
        <h4>Adjust</h4>${slider('pitch', 'Pitch', -12, 12, .5)}<div class="chips"><button class="chip" data-flag="natural">Keep the voice natural</button></div>${slider('speed', 'Speed', .5, 1.5, .01)}<div class="chips"><button class="chip" data-flag="keep">Speed without changing pitch</button></div>${slider('amount', 'Reverb', 0, 1, .05)}${slider('bass', 'Bass', -10, 12, 1)}${slider('fadeIn', 'Fade in', 0, 10, .5)}${slider('fadeOut', 'Fade out', 0, 10, .5)}</div>
      <div class="ed-bar" data-glass="bar"><button class="playbig" data-e="play" aria-label="Preview">${icon('play')}</button><div class="rt"><b>Preview</b><small>25 seconds from the marker</small></div></div>`;
    document.body.appendChild(el); touch(el.querySelector('canvas')); wait('Opening the song');
    el.addEventListener('input', e => { const k = e.target.dataset.k; if (!k) return; st.p[k] = +e.target.value; if (k === 'amount') st.p.reverb = st.p.amount ? st.p.reverb || 'hall' : ''; if (!['fadeIn', 'fadeOut', 'pitch'].includes(k)) st.p.preset = ''; sync(); if (k !== 'fadeIn' && k !== 'fadeOut') changed(); });
    el.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.preset) return preset(b.dataset.preset);
      if (b.dataset.flag) { st.p[b.dataset.flag] = !st.p[b.dataset.flag]; sync(); return changed(); }
      if (b.dataset.mode) { stop(); st.mode = b.dataset.mode; if (st.mode !== 'all' && !(st.b > st.a)) { st.a = st.dur * .25; st.b = st.dur * .75; } return sync(); }
      if (b.dataset.e === 'close') close(); if (b.dataset.e === 'play') play(false); if (b.dataset.e === 'save') ask();
    });
    const my = st;
    try {
      const blob = await DB.get('files', 'a:' + id); if (!blob) throw new Error('this song isn\'t on the phone yet');
      const buf = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await blob.arrayBuffer()); if (st !== my) return;
      const n = 1200, P = new Float32Array(n), d = buf.getChannelData(0), per = d.length / n; let max = 0;
      for (let i = 0; i < n; i++) { let m = 0; for (let j = Math.floor(i * per); j < (i + 1) * per; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; } P[i] = m; if (m > max) max = m; }
      for (let i = 0; i < n; i++) P[i] = Math.pow(P[i] / (max || 1), .8);
      Object.assign(st, { buf, peaks: P, dur: buf.duration }); wait(null); sync();
    } catch (e) { if (st === my) { close(); toast('Can\'t open this song: ' + (e.message || e), true); } }
  }
  function ask() {
    if (!st.buf) return; if (!pieces().length) return toast('Nothing is left. Move the handles.', true);
    stop(); sheet(`<h3>Save as a new song</h3><p class="muted">The original stays as it is.</p><label class="field"><input id="edName" value="${esc(name())}" maxlength="120"></label><button class="pill grad big" data-do="save">Save</button>`, () => save($('#edName').value.trim() || name()));
  }
  function close() { stop(); st?.ctx?.close().catch(() => {}); st = null; const e = el; el = null; if (e) { e.style.transition = 'transform .35s cubic-bezier(.32,.72,0,1)'; e.style.transform = 'translateY(100%)'; setTimeout(() => e.remove(), 340); } }
  return { open, close, get isOpen() { return !!el; }, _make: make, _join: join, _toFile: toFile };
})();
