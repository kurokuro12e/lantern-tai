// usage: node shot.mjs <distdir> <outprefix> [query] [views]
import http from 'http'; import fs from 'fs'; import path from 'path'; import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const [,, dist, out, q = '', views = 'p,l'] = process.argv; const NM = new URL("../node_modules/", import.meta.url).pathname;
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const fonts = ['yuji-syuku/index.css', 'zen-kaku-gothic-new/500.css', 'zen-kaku-gothic-new/700.css'].map(f => fs.readFileSync(NM + '@fontsource/' + f, 'utf8').replaceAll('url(./files/', `url(/nm/@fontsource/${f.split('/')[0]}/files/`)).join('\n');
const srv = http.createServer((a, b) => { const u = new URL(a.url, 'http://x'); let p = decodeURIComponent(u.pathname); if (p === '/') p = '/index.html'; if (p === '/fonts.css') { b.writeHead(200, { 'content-type': 'text/css' }); return b.end(fonts); }
  const f = p.startsWith('/nm/') ? NM + p.slice(4) : path.join(dist, p); if (!fs.existsSync(f)) { b.writeHead(404); return b.end(); }
  let d = fs.readFileSync(f); if (f.endsWith('.html')) d = d.toString().replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\//g, '/nm/three/').replace(/<link href="https:\/\/fonts[^>]*>/, '<link href="/fonts.css" rel="stylesheet">').replace(/<link rel="preconnect"[^>]*>/g, '').replace(/<script src="https:\/\/cdn[^>]*><\/script>/g, '');
  b.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); b.end(d); });
await new Promise(r => srv.listen(0, '127.0.0.1', r)); const url = `http://127.0.0.1:${srv.address().port}/${q}`;
const br = await puppeteer.launch({ executablePath: await chromium.executablePath(), headless: 'shell', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server', '--disable-dev-shm-usage', '--mute-audio'], protocolTimeout: 0 });
const V = { p: [390, 844, 2], l: [844, 390, 2], s: [360, 640, 2], t: [1024, 768, 1], w:[932,430,2] };
for (const v of views.split(',')) {
  const p = await br.newPage(); const [w, h, d] = V[v]; await p.setViewport({ width: w, height: h, deviceScaleFactor: d, hasTouch: true, isMobile: true });
  p.on('console', m => { if (!/GPU stall|404/.test(m.text())) console.log('[page]', m.text().slice(0, 600)); }); p.on('pageerror', e => console.log('[err]', e.message.slice(0, 900)));
  await p.evaluateOnNewDocument(() => { let q = [], id = 0; window.__fake = 0; window.requestAnimationFrame = f => { q.push(f); return ++id; }; window.__pump = (n, dt) => { for (let i = 0; i < n; i++) { window.__fake += dt * 1000; const c = q; q = []; for (const f of c) f(performance.now.__t = window.__fake); } }; });
  const T0 = Date.now(); await p.goto(url); await p.waitForFunction('window.__app && window.__bodies && window.__bodies.length>=4', { timeout: 60000, polling: 200 }).catch(e => console.log('wait', e.message));
  await p.evaluate(() => { document.getElementById('acct').classList.add('hide'); document.fonts && document.fonts.ready; });
  await new Promise(r => setTimeout(r, 500));
  const T1 = Date.now();
  const info = await p.evaluate(({ at, js }) => { const a = window.__app, r = a.renderer, real = r.render.bind(r); r.render = () => {}; if (a.pv) a.pv.frame = () => {}; if (js) (0, eval)(js); a.last = window.__fake; __pump(Math.round(at / 0.05), 0.05); r.render = real;
    r.info.autoReset = false; r.info.reset(); const t = performance.now(); a.menuSkip = 1; r.render(a.game.world.scene, a.camera); const gl = r.getContext(), px = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const o = { ms: Math.round(performance.now() - t), calls: r.info.render.calls, tris: r.info.render.triangles, tex: r.info.memory.textures, geo: r.info.memory.geometries }; r.info.autoReset = true; r.render(a.game.world.scene, a.camera); return o; }, { at: +(process.env.AT || 6), js: process.env.JS || '' });
  info.load = T1 - T0;
  console.log(v, JSON.stringify(info));
  await p.screenshot({ path: `${out}-${v}.png` }); await p.close();
}
await br.close(); srv.close();
