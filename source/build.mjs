import fs from 'fs';
const dir = 'src';
const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();
const core = files.filter(f => f < '08').map(f => fs.readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
const browser = files.filter(f => f >= '08').map(f => fs.readFileSync(`${dir}/${f}`, 'utf8')).join('\n');
// three.js's own glTF loader and meshopt decoder (MIT), inlined so the page stays one file
function vendor() {
  let gl = fs.readFileSync('node_modules/three/examples/jsm/loaders/GLTFLoader.js', 'utf8');
  gl = gl.replace(/import\s*\{([^}]*)\}\s*from\s*'three';/, (m, names) => 'const {' + names.replace(/\b(\w+)\s+as\s+(\w+)/g, '$1: $2') + '} = THREE;');
  gl = gl.replace(/import \{ toTrianglesDrawMode \} from '..\/utils\/BufferGeometryUtils.js';/, 'const toTrianglesDrawMode = g => g;').replace(/export \{ GLTFLoader \};/, '');
  let mo = fs.readFileSync('node_modules/three/examples/jsm/libs/meshopt_decoder.module.js', 'utf8').replace(/export \{ MeshoptDecoder \};/, '');
  return `const GLTF_VENDOR = (() => {\n${gl}\n${mo}\nreturn { GLTFLoader, MeshoptDecoder };\n})();`;
}
// the smoothed bodies made with Blender: fetched next to the page (GitHub) or embedded (one-file Claude page)
const modelsDir = 'models', glbKinds = fs.existsSync(modelsDir) ? fs.readdirSync(modelsDir).filter(f => f.endsWith('.glb')).map(f => f.slice(0, -4)) : [];
const embed = () => 'window.__GLB = {' + glbKinds.map(k => `${JSON.stringify(k)}:${JSON.stringify(fs.readFileSync(`${modelsDir}/${k}.glb`).toString('base64'))}`).join(',') + '};';
// node simulation bundle
fs.writeFileSync('test/core.mjs', `import * as THREE from 'three';\nconst GLB_KINDS = [];\n${core}\nexport { MirrorGame, Game, HEROES, HERO_ORDER, seedRandom, WAVES, ENEMIES, MODELS, buildModel, BONES, THREE, Animator, ANIMS };\n`);
if (fs.existsSync('template.html')) {
  const tpl = fs.readFileSync('template.html', 'utf8');
  const kinds = `const GLB_KINDS = ${JSON.stringify(glbKinds)};`;
  // the battle music score (original, written for this game); it plays through Tone.js, loaded after the first tap
  const bgm = fs.existsSync('vendor/battle-bgm.js') ? fs.readFileSync('vendor/battle-bgm.js', 'utf8') : '';
  const sfx = fs.existsSync('vendor/game-sfx.js') ? fs.readFileSync('vendor/game-sfx.js', 'utf8') : ''; // the sound effects (original, computed in the browser)
  const js = `import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';\n${bgm}\n${sfx}\n{\n${vendor()}\n${kinds}\n${core}\n${browser}\n}`;
  fs.mkdirSync('dist', { recursive: true });
  fs.writeFileSync('dist/index.html', tpl.replace('/*__GAME__*/', () => js).replace('<script type="module">', () => `<script>${embed()}</script>\n<script type="module">`));
  // self-hosted build: link-only two-phone play over WebRTC
  fs.mkdirSync('dist/standalone', { recursive: true });
  const sa = tpl.replace('/*__GAME__*/', () => js.replace('const STANDALONE = false;', 'const STANDALONE = true;'))
    .replace('<script type="module">', '<script src="https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js"></script>\n<script type="module">')
    .replace(/<meta name="claude:search"[^>]*>\n/, '');
  fs.writeFileSync('dist/standalone/index.html', sa);
  fs.mkdirSync('dist/standalone/models', { recursive: true });
  for (const k of glbKinds) fs.copyFileSync(`${modelsDir}/${k}.glb`, `dist/standalone/models/${k}.glb`);
}
console.log('built', files.join(','));
