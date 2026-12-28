// node film.mjs W H dir id1 id2 ... : renders whole cuts, one lossless-ish file per cut (dir/<id>.mkv)
import { open } from './lib.mjs'; import { spawn } from 'child_process'; import fs from 'fs';
const [, , W, H, dir, ...ids] = process.argv; fs.mkdirSync(dir, { recursive: true }); let ff = null;
const put = b => new Promise(r => { if (ff.stdin.write(b)) r(); else ff.stdin.once('drain', r); });
const { p, close } = await open(`?w=${W}&h=${H}`, (u, b) => put(b)); const cuts = await p.evaluate(() => window.boot()); const todo = ids.length ? cuts.filter(c => ids.includes(c[0])) : cuts;
for (const [id, a, b] of todo) { const f = `${dir}/${id}.mkv`; if (process.env.SKIP && fs.existsSync(f)) continue; const t = Date.now(); ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${W}x${H}`, '-r', '30', '-i', '-', '-vf', 'vflip', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', process.env.CRF || '8', '-pix_fmt', 'yuv444p', f + '.part.mkv'], { stdio: ['pipe', 'inherit', 'inherit'] }); const done = new Promise(r => ff.on('close', r)); await p.evaluate((a, b) => window.film(a, b), a, b); ff.stdin.end(); await done; fs.renameSync(f + '.part.mkv', f); console.log(id, b - a, 'frames', ((Date.now() - t) / 1000).toFixed(0) + 's'); }
await close();
