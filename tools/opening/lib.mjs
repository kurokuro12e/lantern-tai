import http from 'http'; import fs from 'fs'; import path from 'path'; import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const ROOT = '/tmp/op', T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.png': 'image/png' };
export async function open(q = '', onFrame) {
  const srv = http.createServer((a, b) => { const u = new URL(a.url, 'http://x'); if (a.method === 'POST') { const c = []; a.on('data', d => c.push(d)); a.on('end', async () => { await onFrame(u, Buffer.concat(c)); b.end('ok'); }); return; } const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { b.writeHead(404); return b.end(); } b.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(b); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const port = srv.address().port;
  const br = await puppeteer.launch({ executablePath: await chromium.executablePath(), headless: 'shell', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=' + (process.env.ANGLE || 'swiftshader'), '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-proxy-server', '--disable-dev-shm-usage', '--mute-audio'], protocolTimeout: 0 });
  const p = await br.newPage(); p.on('console', m => console.log('[page]', m.text().slice(0, 1500))); p.on('pageerror', e => console.log('[err]', e.message.slice(0, 1500))); await p.goto(`http://127.0.0.1:${port}/index.html${q}`); await p.waitForFunction('window.boot');
  return { p, br, close: async () => { await br.close(); srv.close(); } };
}
