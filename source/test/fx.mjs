// particles: a pool with nothing showing must not re-upload its buffers every
// frame (lighter on phones), and a particle still shows, moves and disappears.
import { JSDOM } from 'jsdom';
import fs from 'fs';
import * as THREE_REAL from 'three';
const html = fs.readFileSync('dist/index.html', 'utf8');
const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ''), { pretendToBeVisual: true, url: 'https://example.test/' });
const w = dom.window;
global.window = w; global.document = w.document; global.localStorage = w.localStorage; global.getComputedStyle = w.getComputedStyle;
global.innerWidth = 390; global.innerHeight = 844; global.addEventListener = w.addEventListener.bind(w);
let rafCb = null; global.requestAnimationFrame = cb => { rafCb = cb; };
w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (typeof k === 'string' ? (() => {}) : undefined), set: () => true }); };
const THREE = Object.assign({}, THREE_REAL);
THREE.WebGLRenderer = class { constructor() { this.domElement = w.document.createElement('canvas'); } setPixelRatio() {} setSize() {} render() {} };
THREE.CanvasTexture = class extends THREE_REAL.Texture {};
const src = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*$/m, '');
const app = new Function('THREE', src + '\n;return window.__app;')(THREE);
let fails = 0; const ok = (name, cond, extra = '') => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name + ' ' + extra); if (!cond) fails++; };
const pool = app.game.world.fx.big; // the big bursts: idle unless something just happened
pool.update(10); // let anything showing finish
ok('pool empty', pool.alive === 0, 'alive=' + pool.alive);
const v0 = pool.geo.attributes.position.version;
for (let i = 0; i < 120; i++) pool.update(1 / 60);
ok('idle pool does not re-upload', pool.geo.attributes.position.version === v0, 'version ' + v0 + ' -> ' + pool.geo.attributes.position.version);
const slot = pool.i;
pool.emit(1, 2, 3, 6, 0, 0, 0xffc83a, 0.5);
ok('emit counts one', pool.alive === 1, 'alive=' + pool.alive);
pool.update(1 / 60);
ok('showing pool uploads and moves', pool.geo.attributes.position.version > v0 && pool.pos[slot * 3] > 1, 'x=' + pool.pos[slot * 3]);
pool.update(10);
ok('last particle hides and is counted out', pool.alive === 0 && pool.pos[slot * 3 + 1] === -100, 'alive=' + pool.alive + ' y=' + pool.pos[slot * 3 + 1]);
const v1 = pool.geo.attributes.position.version;
for (let i = 0; i < 120; i++) pool.update(1 / 60);
ok('idle again after the burst', pool.geo.attributes.position.version === v1);
// filling past the end reuses showing particles without losing count
for (let i = 0; i < pool.n + 50; i++) pool.emit(0, 1, 0, 0, 1, 0, 0xffffff, 1);
ok('reuse keeps the count at the pool size', pool.alive === pool.n, 'alive=' + pool.alive + ' n=' + pool.n);
pool.update(10);
ok('all reused particles finish', pool.alive === 0, 'alive=' + pool.alive);
// spinning props are collected once at build: a flame-handed ghost keeps exactly its
// spinning prop, and syncing the model still turns it (no per-frame bone scan)
const ghost = app.game.spawnEnemy('hitotsume', 0, 0);
ok('spinning prop collected once', ghost.spinProps.length === 1 && ghost.spinProps[0].userData.spin, 'n=' + ghost.spinProps.length);
const ry = ghost.spinProps[0].rotation.y; ghost.syncModel();
ok('spinning prop still turns', Math.abs(ghost.spinProps[0].rotation.y - ry - 0.1) < 1e-9);
ok('heroes without spinning props walk an empty list', app.game.heroes.every(h => Array.isArray(h.spinProps)));
// particle colours are converted once and remembered: emitting the same colour
// again (and a different one in between) still gives the exact same base colour
const want = new THREE_REAL.Color(0xffc83a), slots = [];
for (const hex of [0xffc83a, 0x123456, 0xffc83a]) { slots.push(pool.i); pool.emit(0, 1, 0, 0, 0, 0, hex, 1); }
const [s1, s2, s3] = slots, near = (a, b) => Math.abs(a - b) < 1e-6;
ok('remembered colour is exact', near(pool.base[s1 * 3], want.r) && near(pool.base[s1 * 3 + 1], want.g) && near(pool.base[s1 * 3 + 2], want.b));
ok('same colour again is identical', pool.base[s3 * 3] === pool.base[s1 * 3] && pool.base[s3 * 3 + 2] === pool.base[s1 * 3 + 2]);
ok('different colour in between differs', pool.base[s2 * 3] !== pool.base[s1 * 3]);
pool.update(10);
console.log(fails ? 'FX FAIL ' + fails : 'FX OK');
process.exit(fails ? 1 : 0);
