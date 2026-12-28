import { chromium as pw } from 'playwright-core'; import chromium from '@sparticuz/chromium'; import fs from 'fs';
const src = process.argv[2], out = process.argv[3]; const svg = fs.readFileSync(src + '/icon.svg', 'utf8'); fs.mkdirSync(out, { recursive: true });
const b = await pw.launch({ executablePath: await chromium.executablePath(), args: ['--no-sandbox'] });
const shot = async (n, s, scale) => { const p = await b.newPage({ viewport: { width: s, height: s } }); const inner = Math.round(s * scale), o = (s - inner) / 2;
  await p.setContent(`<style>*{margin:0}body{background:#11163a;width:${s}px;height:${s}px;overflow:hidden}svg{position:absolute;left:${o}px;top:${o}px;width:${inner}px;height:${inner}px}</style>${svg}`); await p.screenshot({ path: `${out}/${n}.png` }); await p.close(); };
await shot('icon-512', 512, 1); await shot('icon-192', 192, 1); await shot('apple-touch-icon', 180, 1); await shot('icon-32', 32, 1);
await b.close();
