// the home-screen app in a real browser: icons and manifest, moving the records, kept files, updates, no connection.
// needs playwright-core and @sparticuz/chromium; serves dist/standalone at /lantern-tai/ and the libraries from node_modules
import http from 'http'; import fs from 'fs'; import path from 'path'; import { chromium as pw } from 'playwright-core'; import chromium from '@sparticuz/chromium';
const PART = process.env.PART || 'all', on = n => PART === 'all' || PART === n, P1 = +(process.env.PORT || 8701), P2 = P1 + 1000; // PART=move|shapes runs one half
const OUT = process.env.OUT || '/tmp/pwa'; fs.mkdirSync(OUT, { recursive: true });
const T = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.woff2': 'font/woff2', '.css': 'text/css' };
const LIB = { 'npm/three@0.170.0/build/three.module.min.js': 'three/build/three.module.min.js', 'npm/tone@14.7.77/build/Tone.js': 'tone/build/Tone.js', 'npm/peerjs@1.5.4/dist/peerjs.min.js': 'peerjs/dist/peerjs.min.js' };
let hits = [], next = null, slow = 0, down = false; const sockets = new Set();
const srv = (cdn) => { const s = http.createServer(async (q, r) => { const u = new URL(q.url, 'http://x'); hits.push((cdn ? 'cdn' : '') + u.pathname);
  if (down) { r.destroy(); return; }
  const H = { 'cache-control': 'no-store', 'access-control-allow-origin': '*' };
  if (cdn) { const f = LIB[u.pathname.slice(1)]; if (u.pathname === '/css2') { r.writeHead(200, { ...H, 'content-type': 'text/css' }); r.end(`@font-face{font-family:'Yuji Syuku';src:url(http://localhost:${P2}/yuji.woff2)}`); return; }
    const p = f ? 'node_modules/' + f : u.pathname === '/yuji.woff2' ? process.env.FONT || '' : ''; if (!p || !fs.existsSync(p)) { r.writeHead(404, H); r.end(); return; } r.writeHead(200, { ...H, 'content-type': T[path.extname(p)] }); r.end(fs.readFileSync(p)); return; }
  if (!u.pathname.startsWith('/lantern-tai/')) { r.writeHead(404); r.end(); return; }
  let n = u.pathname.slice(13) || 'index.html', f = 'dist/standalone/' + n; if (!fs.existsSync(f)) { r.writeHead(404); r.end(); return; }
  let b = fs.readFileSync(f); if (/\.(html|js|json)$/.test(n)) { b = b.toString().replaceAll('https://cdn.jsdelivr.net', `http://localhost:${P2}`).replaceAll('https://fonts.googleapis.com', `http://localhost:${P2}`).replaceAll("'fonts.gstatic.com'", `'localhost:${P2}'`);
    if (next) b = b.replaceAll(cur.v, next.v).replaceAll(String(cur.t), String(next.t)); }
  if (slow && n === 'index.html') await new Promise(z => setTimeout(z, slow));
  r.writeHead(200, { ...H, 'content-type': T[path.extname(n)] || 'application/octet-stream' }); r.end(b); });
  s.on('connection', c => { sockets.add(c); c.on('close', () => sockets.delete(c)); }); return s; };
const cur = JSON.parse(fs.readFileSync('dist/standalone/version.json', 'utf8'));
await new Promise(r => srv(false).listen(P1, r)); await new Promise(r => srv(true).listen(P2, r));
const T0 = Date.now(); let bad = 0; const ok = (n, c, x = '') => { process.stdout.write(((Date.now() - T0) / 1000).toFixed(0).padStart(4) + 's '); console.log((c ? 'ok   ' : 'FAIL ') + n, x); if (!c) bad++; };
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server', '--mute-audio'] });
const URL0 = `http://localhost:${P1}/lantern-tai/`;
const UA = { ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1', and: 'Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36' };
const errs = [];
async function ctx(kind, { app = false, w = 390, h = 844, ls = null, fsMode = false } = {}) {
  const c = await b.newContext({ userAgent: UA[kind], viewport: { width: w, height: h }, hasTouch: true, deviceScaleFactor: 1, permissions: ['clipboard-read', 'clipboard-write'] });
  await c.addInitScript(([app, ls, fsMode]) => { if (app) Object.defineProperty(navigator, 'standalone', { get: () => true });
    if (fsMode) { const mm = window.matchMedia.bind(window); window.matchMedia = q => /display-mode: fullscreen/.test(q) ? { matches: true } : mm(q); }
    if (ls && !localStorage.getItem('seeded')) { for (const k in ls) localStorage.setItem(k, JSON.stringify(ls[k])); localStorage.setItem('seeded', '1'); } }, [app, ls, fsMode]);
  const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return { c, p };
}
const open = async (p, q = '') => { await p.goto(URL0 + q); await p.waitForFunction(() => window.__app && document.getElementById('boot').classList.contains('hide'), null, { timeout: 40000, polling: 200 }); await p.evaluate(() => { const r = __app.renderer; r.__d = r.render.bind(r); r.render = () => {}; }); };
const shot = async (p, f) => { await p.evaluate(() => { const r = __app.renderer; if (r.__d) r.render = r.__d; return new Promise(z => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(z)))); }); await p.screenshot({ path: f }); await p.evaluate(() => { const r = __app.renderer; r.__d = r.__d || r.render.bind(r); r.render = () => {}; }); };
const vis = (p, id) => p.evaluate(i => { const e = document.getElementById(i); return !!e && !e.classList.contains('hide'); }, id);
const SAVE = { lantern_accounts: [{ id: 1, name: 'たろう', at: 1 }, { id: 2, name: 'いもうと', at: 2 }], lantern_acct: 1, lantern_howto: 1, lantern_muted: true, lantern_ctl: { mode: 'fixed', size: 1.2, x: 100, y: 120, btn: 1.1 },
  lantern_u1_xp: { akari: 9000, mint: 3000 }, lantern_u1_mats: { cloth: 40 }, lantern_u1_items: ['w_glow'], lantern_u1_equip: { akari: { w: 'w_glow' } }, lantern_u1_party: ['akari', 'mint', 'sora', 'gou'], lantern_u1_best: { akari: 'A' }, lantern_u1_fcode: 'ABCDEF', lantern_u1_friends: [{ code: 'GHJKLM', name: 'とも' }], lantern_u2_xp: { yuki: 700 } };
const saveOf = p => p.evaluate(() => { const o = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^lantern_/.test(k) && !/_bk_/.test(k)) o[k] = localStorage.getItem(k); } return o; });

if (on('move')) {
// 1) the page people play on now, in Safari on an iPhone, with a save
const S = await ctx('ios', { ls: SAVE }); await open(S.p);
const man = await S.p.evaluate(async () => { const m = await (await fetch(document.querySelector('link[rel=manifest]').href)).json(); const ic = []; for (const u of [...m.icons.map(i => i.src), document.querySelector('link[rel=apple-touch-icon]').getAttribute('href')]) { const i = new Image(); i.src = u; await i.decode(); ic.push(i.naturalWidth); } return { m, ic }; });
ok('manifest and icons load', man.m.display === 'standalone' && man.ic.join() === '192,512,512,180', man.ic.join());
ok('normal page: record screen as before, no move screen', await vis(S.p, 'acct') && !await vis(S.p, 'move'));
const before = await saveOf(S.p);
await S.p.evaluate(() => document.getElementById('acct').classList.add('hide')); await S.p.waitForTimeout(1500); await shot(S.p, OUT + '/title-ios.png');
await S.p.click('#appBtn'); await S.p.click('#agCopy'); await S.p.waitForTimeout(400); await shot(S.p, OUT + '/get-ios.png');
const code = await S.p.evaluate(() => navigator.clipboard.readText()); ok('copied code', /^LTNALL1:/.test(code), code.length + ' chars');
ok('the save on the page is untouched', JSON.stringify(before) === JSON.stringify(await saveOf(S.p)));

// 2) the new app on the home screen: empty storage
const A = await ctx('ios', { app: true }); await open(A.p);
ok('app: move screen first', await vis(A.p, 'move') && !await vis(A.p, 'acct')); ok('app: no "make an app" and no full-screen button', !await vis(A.p, 'appBtn') && !await vis(A.p, 'fsBtn'));
await A.p.waitForTimeout(500); await shot(A.p, OUT + '/move-ios.png');
await A.p.evaluate(() => navigator.clipboard.writeText('こんにちは')); await A.p.click('#mvPaste'); await A.p.waitForTimeout(300);
ok('other text is refused, nothing lost', await vis(A.p, 'move') && await vis(A.p, 'mvHand'), await A.p.textContent('#mvMsg'));
await A.p.evaluate(c => navigator.clipboard.writeText(c), code); await A.p.click('#mvPaste'); await A.p.waitForTimeout(600); await shot(A.p, OUT + '/moved-ios.png');
const a = await A.p.evaluate(() => ({ l: __accounts.list().map(x => x.name), cur: __accounts.current().name, sum: __accounts.list().map(x => __accounts.read(x.id)), party: __app.party, ctl: __app.ui.cs, muted: __sound.muted, fc: __app.friends.myCode() }));
ok('both people arrive under their own names', a.l.join() === 'たろう,いもうと' && a.cur === 'たろう', a.l.join());
ok('levels, gear, materials, team, rank, friends', a.sum[0].xp.akari === 9000 && a.sum[0].xp.mint === 3000 && a.sum[0].mats.cloth === 40 && a.sum[0].items[0] === 'w_glow' && a.sum[0].equip.akari.w === 'w_glow' && a.sum[0].best.akari === 'A' && a.sum[0].friends[0].code === 'GHJKLM' && a.sum[1].xp.yuki === 700 && a.party.join() === 'akari,mint,sora,gou' && a.fc === 'ABCDEF');
ok('settings', a.ctl.mode === 'fixed' && a.ctl.size === 1.2 && a.muted === true);
await A.p.waitForTimeout(3000); // the worker takes over and keeps what was read
const files = () => A.p.evaluate(async () => (await (await caches.open('lantern-files')).keys()).map(r => r.url.split('/').pop()));
const f1 = await files(); ok('files kept after the first start', ['fox.glb', 'three.module.min.js', 'peerjs.min.js'].every(n => f1.some(f => f.startsWith(n))), f1.length);
hits = []; let t = Date.now(); await open(A.p); const t2 = Date.now() - t; await A.p.waitForTimeout(2500);
ok('second start reads no model or library from the network', !hits.some(h => /glb|three|peerjs|Tone/.test(h)), [...new Set(hits)].join(' ') + ' ' + t2 + 'ms');
ok('progress is there and the move screen is not', !await vis(A.p, 'move') && await A.p.evaluate(() => __accounts.read(__accounts.current().id).xp.akari) === 9000);
// adding the same code again to an app with progress only adds
const again = await A.p.evaluate(c => { const x = JSON.stringify(__accounts.read(__accounts.list()[0].id)); const r = __accounts.importCode(c); return { n: __accounts.list().map(a => a.name), same: x === JSON.stringify(__accounts.read(__accounts.list()[0].id)), r }; }, code);
ok('pasting twice changes nothing that exists', again.same && again.n.length === 4, again.n.join()); await A.p.evaluate(() => { const l = __accounts.list(); __accounts.remove(l[3].id); __accounts.remove(l[2].id); });

// 3) an update: the app is resting on the title screen, comes back, and opens the new version by itself
next = { v: 'abcdef0123', t: cur.t + 1000 };
const back = ms => A.p.evaluate(ms => { const n = Date.now; Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); __app.pwa.hiddenAt -= ms; Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); }, ms);
await A.p.evaluate(() => { window.__old = 1; }); await back(60000); await A.p.waitForFunction(() => !window.__old && window.__app, null, { timeout: 40000, polling: 200 }); await A.p.waitForTimeout(1500);
ok('returned to the app: new version opened', await A.p.evaluate(() => [...document.scripts].some(s => s.textContent.includes('abcdef0123'))) && !await vis(A.p, 'updBtn'));
ok('progress after the update', await A.p.evaluate(() => __accounts.read(__accounts.current().id).xp.akari) === 9000);
// during a battle nothing reloads; the title shows a button afterwards
await A.p.evaluate(() => { document.getElementById('acct').classList.add('hide'); __app.toSelect(); __app.startPlay(); window.__old = 1; }); next = { v: 'bbbbbb0123', t: cur.t + 2000 }; await A.p.waitForTimeout(1500); await back(60000); await A.p.waitForTimeout(1500);
ok('in a battle: no reload', await A.p.evaluate(() => window.__old === 1 && __app.mode === 'play' && __app.paused)); await shot(A.p, OUT + '/pause-ios.png');
await A.p.evaluate(() => { __app.toTitle(); }); await A.p.waitForTimeout(800); ok('back on the title: update button', await vis(A.p, 'updBtn')); await shot(A.p, OUT + '/title-app-upd.png');
await A.p.click('#updBtn'); await A.p.waitForFunction(() => !window.__old && window.__app, null, { timeout: 40000, polling: 200 }); ok('update button opens the new version', await A.p.evaluate(() => [...document.scripts].some(s => s.textContent.includes('bbbbbb0123')))); await A.p.waitForTimeout(1500);
// slow network: the kept page after about 4 seconds
await A.p.waitForTimeout(3000); slow = 9000; await A.p.goto('about:blank'); t = Date.now(); await A.p.goto(URL0, { waitUntil: 'commit' }); const tc = Date.now() - t; ok('slow network: kept page shown', tc > 3500 && tc < 7000, tc + 'ms'); slow = 0; await A.p.waitForTimeout(1500);
// no connection
down = true; for (const s of sockets) s.destroy(); await open(A.p); await A.p.waitForTimeout(2500);
ok('no connection: starts, with painted bodies and the save', await A.p.evaluate(() => (window.__bodies || []).includes('akari') && __accounts.read(__accounts.current().id).xp.akari === 9000));
ok('no connection: the battle music part is there too', await A.p.evaluate(async () => { __sound.setMuted(false); __sound.resume(); for (let i = 0; i < 60 && !window.__bgmReady; i++) await new Promise(r => setTimeout(r, 200)); return !!window.__bgmReady; })); down = false;

}
if (on('shapes')) {
// 4) shapes: an app in landscape, a small phone, an iPad, an Android phone
for (const [n, k, o] of [['ios-land', 'ios', { app: true, w: 844, h: 390, ls: { ...SAVE, lantern_moved: 1 } }], ['ios-land-safari', 'ios', { w: 750, h: 342, ls: SAVE }], ['ios-se', 'ios', { w: 320, h: 568, ls: SAVE }], ['ipad', 'ios', { w: 820, h: 1180, ls: SAVE }], ['android', 'and', { w: 412, h: 915, ls: SAVE }]]) {
  const X = await ctx(k, o); await open(X.p); await X.p.evaluate(() => document.getElementById('acct').classList.add('hide')); await X.p.waitForTimeout(1200); await shot(X.p, `${OUT}/t-${n}.png`);
  if (!o.app) { await X.p.click('#appBtn'); await X.p.waitForTimeout(300); await shot(X.p, `${OUT}/g-${n}.png`); const box = await X.p.evaluate(() => { const b = document.querySelector('#appGet .box'), r = b.getBoundingClientRect(); return [r.top >= 0, r.bottom <= innerHeight + 1, b.scrollWidth <= b.clientWidth + 1]; }); ok('panel fits on ' + n, box.every(Boolean), box.join()); }
  if (o.app) { // the notch side in landscape, in a battle
    const cdp = await X.c.newCDPSession(X.p); let set = true; try { await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 59, right: 59, bottom: 21 } }); } catch (e) { set = false; }
    await X.p.evaluate(() => { __app.toSelect(); __app.startPlay(); }); await X.p.waitForTimeout(1500); await shot(X.p, `${OUT}/play-${n}.png`);
    const r = await X.p.evaluate(() => { const q = i => document.getElementById(i).getBoundingClientRect(); return [q('party').left >= 59, q('topr').right <= innerWidth - 59, q('btns').right <= innerWidth - 59, q('btns').bottom <= innerHeight - 21]; }); ok('battle screen keeps clear of the notch' + (set ? '' : ' (not set)'), r.every(Boolean), r.join()); }
  await X.c.close(); }
const F = await ctx('and', { fsMode: true }); await open(F.p); ok('Android app: no move screen, no app button', !await vis(F.p, 'move') && !await vis(F.p, 'appBtn'));
}
ok('no page errors', !errs.length, errs.slice(0, 3).join(' | '));
await b.close(); console.log(bad ? bad + ' FAILED' : 'ALL OK'); process.exit(bad ? 1 : 0);
