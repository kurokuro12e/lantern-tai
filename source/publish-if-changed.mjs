// after build.mjs: copies the build to the repository root only when it differs from what is there.
// The build time inside index.html and version.json changes on every build, so it is left out of the comparison.
// --check only says whether the published files match the source (exit code 0 either way).
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
const D = 'dist/standalone', R = '..';
const text = p => fs.existsSync(p) ? fs.readFileSync(p, 'utf8').replace(/BUILD_AT = \d+/, 'BUILD_AT = 0').replace(/"t":\d+/, '"t":0') : null;
const raw = p => fs.existsSync(p) ? fs.readFileSync(p).toString('base64') : null;
const list = d => fs.existsSync(`${D}/${d}`) ? fs.readdirSync(`${D}/${d}`).map(f => path.join(d, f)) : [];
const changed = [
  ...['index.html', 'version.json', 'sw.js', 'manifest.webmanifest'].filter(f => text(`${D}/${f}`) !== text(`${R}/${f}`)),
  ...[...list('icons'), ...list('models')].filter(f => raw(`${D}/${f}`) !== raw(`${R}/${f}`)),
];
if (!changed.length) console.log('公開用のファイルは source/ と同じです。何もしません。');
else if (process.argv.includes('--check')) console.log('source/ と公開用のファイルが違います（main に入ると自動で組み立てます）: ' + changed.join(', '));
else { execFileSync('sh', ['publish.sh'], { stdio: 'inherit' }); console.log('写しました: ' + changed.join(', ')); }
