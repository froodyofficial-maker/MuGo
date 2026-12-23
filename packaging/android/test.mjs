// Runs MuGo on an Android emulator and uses it for real: the native search, a download, and
// editing + saving a song with Android's encoder. Needs adb and an x86_64 debug build.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
const adb = (c, o = {}) => execSync(`adb ${c}`, { encoding: 'utf8', maxBuffer: 1e8, ...o });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const shot = n => { try { writeFileSync(`shot-${n}.png`, execSync('adb exec-out screencap -p', { maxBuffer: 1e8 })); } catch {} };
let failed = 0; const ok = (n, v, x = '') => { console.log(v ? 'ok  ' : 'FAIL', n, x); if (!v) failed++; };

adb(`install -r -g ${process.argv[2]}`); adb('logcat -c'); adb('shell am start -W -n app.mugo.music/.MainActivity');
let page = null;
for (let i = 0; i < 40 && !page; i++) {
  await sleep(1500);
  try {
    const pid = adb('shell pidof app.mugo.music').trim(); adb(`forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
    page = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(p => p.type === 'page' && /localhost/.test(p.url));
  } catch {}
}
if (!page) { shot('start'); console.log(adb('logcat -d').split('\n').filter(l => /AndroidRuntime|mugo/i.test(l)).slice(-60).join('\n')); throw new Error('the app did not start'); }
const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let n = 0; const wait = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { wait[d.id]?.(d); delete wait[d.id]; } else if (d.method === 'Runtime.exceptionThrown') console.log('page error:', d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
const send = (method, params) => new Promise(r => { wait[++n] = r; ws.send(JSON.stringify({ id: n, method, params })); });
await send('Runtime.enable', {});
const run = async (f, ...a) => { const r = await send('Runtime.evaluate', { expression: `(${f})(...${JSON.stringify(a)})`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'page error'); return r.result.result.value; };
const until = async (f, s, ...a) => { for (let i = 0; i < s; i++) { if (await run(f, ...a)) return true; await sleep(1000); } return false; };
await sleep(1500); shot('1-start');

ok('app started', await run(() => typeof S !== 'undefined' && !!Native), await run(() => navigator.userAgent.match(/Chrome\/\S+/)[0]));
ok('real glass works in the phone web view', await run(() => Glass.works && getComputedStyle(document.querySelector('nav')).backdropFilter.includes('url')));

// search: the downloader has to start (Python + yt-dlp). YouTube itself may turn away a data centre.
const s = await run(async () => { const t = Date.now(); try { const r = await Native.search({ q: 'lofi beats', n: 8 }); return { n: r.results.length, first: r.results[0], ms: Date.now() - t }; } catch (e) { return { err: e.message, ms: Date.now() - t }; } });
console.log('     search:', JSON.stringify(s)); ok('search returns songs', s.n > 3);
if (s.n) { await run(() => { go('find'); document.querySelector('#fQ').value = 'lofi beats'; document.querySelector('#fForm').requestSubmit(); }); ok('results on screen', await until(() => document.querySelectorAll('.res .get').length > 2, 60)); await sleep(1500); shot('2-find'); }
const d = await run(async () => { const t = Date.now(); try { const r = await Native.download({ id: 'jNQXAC9IVRw' }); const b = await (await fetch(Capacitor.convertFileSrc(r.path))).arrayBuffer(); const a = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(b.slice(0)); return { ...r, bytes: b.byteLength, seconds: a.duration, ms: Date.now() - t }; } catch (e) { return { err: e.message, ms: Date.now() - t }; } });
console.log('     download:', JSON.stringify(d));
if (d.err && /bot/.test(d.err)) console.log('note  YouTube turned this data centre away, so the download itself could not be checked here');
else ok('a real song downloads and plays', d.seconds > 10, `${d.seconds}s`);

// a made-up 20 s song goes through the editor and Android's encoder
await run(async () => {
  const b = new AudioBuffer({ length: 44100 * 20, numberOfChannels: 2, sampleRate: 44100 });
  for (let c = 0; c < 2; c++) { const x = b.getChannelData(c); for (let i = 0; i < x.length; i++) { const t = i / 44100; x[i] = .35 * Math.sin(2 * Math.PI * 220 * t) * Math.exp(-(t % .5) * 5) + .1 * Math.sin(2 * Math.PI * (330 + c * 5) * t); } }
  await addLocal({ id: 'emu-test-song', title: 'Emulator song', artist: 'Test', duration: 20, source: 'youtube' }, Spatial.encodeWav(b), null); go('songs'); Editor.open('emu-test-song');
});
ok('editor opens the song', await until(() => Editor.isOpen && !document.querySelector('.ed-wait') && document.querySelector('.ed-times').textContent.includes('0:20'), 30));
await run(() => { document.querySelector('[data-mode=keep]').click(); document.querySelector('[data-preset=nightcore]').click(); }); await sleep(600); shot('3-edit');
await run(() => document.querySelector('.ed .playbig').click()); ok('preview plays', await until(() => !!document.querySelector('.ed .playbig svg rect'), 40)); await run(() => document.querySelector('.ed .playbig').click());
await run(() => document.querySelector('[data-e=save]').click()); await sleep(700); shot('4-save'); await run(() => document.querySelector('.sheet [data-do=save]').click());
ok('edit is saved', await until(() => !Editor.isOpen && S.songs.some(s => s.id.startsWith('phone-')), 90));
const e = await run(async () => { const s = S.songs.find(s => s.id.startsWith('phone-')); if (!s) return {}; const b = await DB.get('files', 'a:' + s.id), a = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(await b.arrayBuffer()); let p = 0; for (const v of a.getChannelData(0)) p = Math.max(p, Math.abs(v)); return { title: s.title, bytes: b.size, type: b.type, said: s.duration, real: a.duration, peak: p }; });
console.log('     saved:', JSON.stringify(e)); ok('saved file is a real .m4a of the right length', e.type === 'audio/mp4' && Math.abs(e.real - 8) < .3 && e.peak > .1 && e.bytes < 500000);
const pt = await run(async () => {
  const n = 44100 * 4, b = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: 44100 }); for (let c = 0; c < 2; c++) { const x = b.getChannelData(c); for (let i = 0; i < n; i++) x[i] = .3 * Math.sin(2 * Math.PI * 440 * i / 44100); }
  const o = await Editor._make(b, { speed: 1, pitch: 5, natural: false, keep: false, reverb: '', amount: 0, bass: 0, warm: false, spin: false, fadeIn: 0, fadeOut: 0, fx: Effects.fresh() }), d = o.getChannelData(0); let z = 0; for (let i = 44101; i < 132300; i++) if (d[i - 1] < 0 && d[i] >= 0) z++;
  return { hz: z / 2, seconds: o.duration };
}); ok('pitch moves, length stays', Math.abs(pt.hz - 587.3) < 7 && Math.abs(pt.seconds - 4) < .05, JSON.stringify(pt));
await run(() => { const s = S.songs.find(s => s.id.startsWith('phone-')); if (s) playList([s.id]); }); ok('and it plays', await until(() => !audio.paused && audio.currentTime > .5, 10)); shot('5-songs');
adb('shell input keyevent 4'); await sleep(1200); ok('back at the start screen keeps the app alive', adb('shell pidof app.mugo.music').trim().length > 0);
ws.close(); console.log(failed ? `${failed} failed` : 'all good'); process.exit(failed ? 1 : 0);
