// title/select menu camera: measuring the start button forces a page layout, so it
// must not happen every frame, and the camera vectors are reused (lighter on phones).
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
let now = 0; const frame = (n = 1) => { for (let i = 0; i < n; i++) { now += 1000 / 60; const cb = rafCb; rafCb = null; cb && cb(now); } };
frame(3);
let fails = 0; const ok = (name, cond, extra = '') => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name + ' ' + extra); if (!cond) fails++; };
// count button measurements over many title frames: a few, not one per frame
let measures = 0;
w.document.getElementById('goSelect').getBoundingClientRect = () => { measures++; return { top: 500, height: 56 }; };
app._tlCache = null;
const TT = app.game.world.title; if (TT) TT.was = app.portrait;
for (let i = 0; i < 300; i++) app.titleLayout(TT || { was: app.portrait, layout() {} });
ok('button measured rarely', measures > 0 && measures <= 4, 'measures=' + measures + ' for 300 frames');
ok('picture shifted up for short screens', !!(app.camera.view && app.camera.view.enabled && app.camera.view.offsetY > 0), 'offsetY=' + (app.camera.view && app.camera.view.offsetY));
// a new screen size is measured again right away
global.innerHeight = 700; const before = measures;
app.titleLayout(TT || { was: app.portrait, layout() {} });
ok('resize measures again', measures === before + 1, 'measures=' + measures);
global.innerHeight = 844;
// the menu camera reuses its vectors
app.menuCam(1 / 60); const p1 = app._menuPos, t1 = app._menuTarget;
app.menuCam(1 / 60);
ok('menu camera vectors reused', app._menuPos === p1 && app._menuTarget === t1);
console.log(fails ? 'MENU FAIL ' + fails : 'MENU OK');
process.exit(fails ? 1 : 0);
