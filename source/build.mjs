import fs from 'fs';
const dir = 'src';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const core = files.filter(f => f < '08').map(f => fs.readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const browser = files.filter(f => f >= '08').map(f => fs.readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
// node simulation bundle
fs.writeFileSync('test/core.mjs', `import * as THREE from 'three';\n${core}\nexport { MirrorGame, Game, HEROES, HERO_ORDER, seedRandom, WAVES, ENEMIES, MODELS, buildModel, BONES, THREE };\n`);
if (fs.existsSync('template.html')) {
  const tpl = fs.readFileSync('template.html', 'utf8');
  const js = `import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';\n{\n${core}\n${browser}\n}`;
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/index.html', tpl.replace('/*__GAME__*/', () => js));
  // self-hosted build: link-only two-phone play over WebRTC
  fs.mkdirSync('dist/standalone', { recursive: true });
  const sa = tpl.replace('/*__GAME__*/', () => js.replace('const STANDALONE = false;', 'const STANDALONE = true;'))
    .replace('<script type="module">', '<script src="https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js"></script>\n<script type="module">')
    .replace(/<meta name="claude:search"[^>]*>\n/, '');
  fs.writeFileSync('dist/standalone/index.html', sa);
}
console.log('built', files.join(','));
