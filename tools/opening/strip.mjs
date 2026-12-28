// node strip.mjs w h out.png cols from step n [labv] : strip of consecutive film frames
import { open } from './lib.mjs'; import fs from 'fs'; import { execSync } from 'child_process';
const [, , w, h, out, cols, from, step, n, lv] = process.argv; const { p, close } = await open(`?w=${w}&h=${h}`); await p.evaluate(v => { window.LABV = v; return window.boot(); }, +(lv || 0)); fs.rmSync('out/st', { recursive: true, force: true }); fs.mkdirSync('out/st', { recursive: true });
for (let i = 0; i < +n; i++) { await p.evaluate(f => window.still(f), +from + i * +step); fs.writeFileSync(`out/st/${String(i).padStart(3, 0)}.png`, Buffer.from((await p.evaluate(() => document.getElementById('c').toDataURL('image/png'))).split(',')[1], 'base64')); }
await close(); execSync(`ffmpeg -y -loglevel error -i out/st/%03d.png -vf tile=${cols}x${Math.ceil(n / cols)} -frames:v 1 ${out}`);
