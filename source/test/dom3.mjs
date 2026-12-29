import { JSDOM } from 'jsdom';
import fs from 'fs';
import * as THREE_REAL from 'three';
const html = fs.readFileSync('dist/standalone/index.html', 'utf8');
const src = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*$/m, '');

// ---- mock PeerJS (in-memory signalling + data channels) ----
const registry = new Map(); let anon = 0;
class Emitter { constructor() { this.h = {}; } on(e, f) { (this.h[e] = this.h[e] || []).push(f); } emit(e, ...a) { (this.h[e] || []).forEach(f => f(...a)); } }
class MockConn extends Emitter { constructor(peerId) { super(); this.peer = peerId; this.open = false; this.other = null; }
  send(d) { const o = this.other; const c = JSON.parse(JSON.stringify(d)); setTimeout(() => o && o.open && o.emit('data', c), 1); }
  close() { if (!this.open) return; this.open = false; const o = this.other; this.emit('close'); if (o && o.open) { o.open = false; o.emit('close'); } } }
class MockPeer extends Emitter {
  constructor(id) { super(); if (typeof id !== 'string') id = 'anon' + (++anon); this.id = id; this.disconnected = false;
    setTimeout(() => { if (registry.has(id)) { this.emit('error', { type: 'unavailable-id' }); return; } registry.set(id, this); this.emit('open', id); }, 5); }
  connect(id) { const a = new MockConn(id); setTimeout(() => { const host = registry.get(id); if (!host) { this.emit('error', { type: 'peer-unavailable' }); return; }
      const b = new MockConn(this.id); a.other = b; b.other = a; host.emit('connection', b); a.open = b.open = true; b.emit('open'); a.emit('open'); }, 5); return a; }
  destroy() { if (registry.get(this.id) === this) registry.delete(this.id); }
  reconnect() {}
}

// ---- fake room server (unused here) ----
const rooms = {}; let peerN = 0;
function roomClient() {
  const me = 'p' + (++peerN);
  return {
    async join(name) {
      const R = rooms[name] || (rooms[name] = { pres: {}, subs: new Set() });
      R.pres[me] = {};
      const notify = () => { for (const fn of R.subs) setTimeout(() => fn({}), 0); };
      notify();
      return {
        name,
        presence(patch) { R.pres[me] = Object.freeze(Object.assign({}, R.pres[me], JSON.parse(JSON.stringify(patch)))); for (const fn of R.subs) fn({}); return Promise.resolve(); },
        peers() { return Object.entries(R.pres).map(([peer, presence]) => ({ peer, presence, isMe: peer === me, sameTab: peer === me, kind: 'viewer', guest: false, by: null, updatedAt: 0 })); },
        onPeers(fn) { R.subs.add(fn); return () => R.subs.delete(fn); },
        async leave() { delete R.pres[me]; notify(); },
      };
    },
  };
}
function makeClient(label, W, H) {
  const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ''), { pretendToBeVisual: true, url: 'https://example.test/' + label });
  const w = dom.window;
  w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (typeof k === 'string' ? (() => {}) : undefined), set: () => true }); };
  const room = roomClient();
  w.Peer = MockPeer;
  const g = { window: w, document: w.document, localStorage: w.localStorage, getComputedStyle: w.getComputedStyle, innerWidth: W, innerHeight: H, addEventListener: w.addEventListener.bind(w), location: w.location, navigator: w.navigator };
  let raf = null;
  const THREE = Object.assign({}, THREE_REAL);
  THREE.WebGLRenderer = class { setPixelRatio() {} setSize() {} render() {} };
  THREE.CanvasTexture = class extends THREE_REAL.Texture {};
  const errors = []; w.console.error = (...a) => errors.push(a.join(' '));
  const names = Object.keys(g);
  const fn = new Function('THREE', ...names, 'requestAnimationFrame', src + '\n;return window.__app;');
  const app = fn(THREE, ...names.map(k => g[k]), cb => { raf = cb; });
  let now = 0;
  return { w, app, errors, frame(n = 1) { for (let i = 0; i < n; i++) { now += 1000 / 60; const cb = raf; raf = null; cb && cb(now); } }, $: id => w.document.getElementById(id), vis: id => !w.document.getElementById(id).classList.contains('hide') };
}
const A = makeClient('host', 844, 390), B = makeClient('guest', 390, 844);
const tick = async (n = 1) => { for (let i = 0; i < n; i++) { A.frame(); B.frame(); if (i % 10 === 0) await new Promise(r => setTimeout(r, 8)); } };
// the two pages talk through real timers, so a busy machine needs longer: wait for what a person would see, up to 5 s
const until = async (f, ms = 5000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await tick(1); return f(); };
await tick(5);
A.w.localStorage.setItem('lantern_howto', '1'); B.w.localStorage.setItem('lantern_howto', '1');
A.$('goOnline').click(); await tick(2); A.$('onHost').click(); await tick(10); await until(() => A.vis('onLobby'));
const code = A.$('onCodeShow').textContent; console.log('host code', code, 'lobby', A.vis('onLobby'));
B.$('goOnline').click(); await tick(2); B.$('onCode').value = code; B.$('onJoin').click(); await tick(10); await until(() => B.vis('onLobby'));
console.log('guest lobby', B.vis('onLobby'), 'guest status:', B.$('onStatus').textContent);
B.w.document.querySelector('#onHeroes button[data-k="lulu"]').click(); await tick(5); await until(() => A.app.online.guestPeer() && B.app.online.hostPeer());
console.log('host members:', A.$('onMembers').textContent, '| go disabled', A.$('onGo').disabled);
console.log('host lobby info:', A.$('onInfo').textContent.slice(0, 50), '| mate:', A.$('onMate').textContent.slice(0, 40));
console.log('guest lobby info:', B.$('onInfo').textContent.slice(0, 30), '| mate:', B.$('onMate').textContent.slice(0, 30), '| guest 3D focus', B.app.lobbyFocus);
A.$('onReady').click(); B.$('onReady').click(); await tick(5); await until(() => !A.$('onGo').disabled); A.$('onGo').click(); await tick(30); await until(() => B.app.mode === 'mirror' && B.app.game.player);
console.log('host mode', A.app.mode, 'guest mode', B.app.mode, 'guest HUD', B.vis('hud'), 'guest player', B.app.game.player && B.app.game.player.kind, 'actors on guest', B.app.game.actors.length);
// guest holds attack + presses skill
const ev = (type, id) => { const e = new B.w.Event(type, { bubbles: true, cancelable: true }); e.pointerId = id; e.clientX = 300; e.clientY = 700; return e; };
B.$('bAtk').dispatchEvent(ev('pointerdown', 2));
await tick(400);
B.$('bSk').dispatchEvent(ev('pointerdown', 3)); await tick(2); B.$('bSk').dispatchEvent(ev('pointerup', 3));
await tick(60);
const gh = A.app.game.players[1];
console.log('host sees guest hero', gh && gh.kind, 'dmg', gh && Math.round(gh.stats.dmg), 'skill cd on host', gh && gh.cd.skill.toFixed(1), 'guest HUD skill cd', B.app.game.player.cd.skill.toFixed(1));
B.$('bSwap').dispatchEvent(ev('pointerdown', 4)); await tick(30); B.$('bSwap').dispatchEvent(ev('pointerup', 4));
console.log('after guest swap: host players', A.app.game.players.map(p => p && p.kind).join(','), 'guest player', B.app.game.player.kind, 'guest me', B.w.document.querySelector('.pm.me')?.id, 'p2', B.w.document.querySelector('.pm.p2')?.id);
// guest revives a fallen ally by tapping
{ const gp = A.app.game.players[1]; const ally = A.app.game.heroes.find(h => !A.app.game.players.includes(h)); ally.pos.copy(gp.pos); ally.pos.x += 0.8; A.app.game.kill(ally, null); await tick(20);
  console.log('guest revive button shown', B.vis('bRev'));
  for (let i = 0; i < 18; i++) { B.$('bRev').dispatchEvent(ev('pointerdown', 40 + i)); await tick(4); B.$('bRev').dispatchEvent(ev('pointerup', 40 + i)); }
  await tick(10); console.log('ally revived from guest taps', !ally.downed); }
// host autopilots to finish
A.app.game.player.ai = new (A.app.game.heroes.find(h => h.ai).ai.constructor)(A.app.game.player);
let k = 0; while (A.app.game.state === 'play' && k < 60 * 400) { await tick(30); k += 30; }
await tick(20); await new Promise(r => setTimeout(r, 2600)); await tick(5);
console.log('host result', A.vis('result'), A.$('resTitle').textContent, '| guest result', B.vis('result'), B.$('resTitle').textContent, 'guest wait msg', B.vis('resWait'), 'guest again hidden', !B.vis('again'));
console.log('guest levels', B.$('resBars').textContent.slice(0, 60), '| xp', B.w.localStorage.getItem('lantern_u1_xp'));
console.log('guest loot stored', B.w.localStorage.getItem('lantern_u1_mats'));
A.$('again').click(); await tick(40);
console.log('rematch: guest mode', B.app.mode, 'guest result hidden', !B.vis('result'), 'guest state', B.app.game.state, 'host state', A.app.game.state);
A.$('pauseBtn').click(); await tick(5); console.log('host menu shown', A.vis('pause'), 'game still running', !A.app.paused);
A.$('toTitle').click(); await tick(10); await new Promise(r => setTimeout(r, 10)); await tick(400);
console.log('guest after host left: mode', B.app.mode, 'online modal', B.vis('online'));
console.log('errors host', A.errors.slice(0, 3), 'guest', B.errors.slice(0, 3));
process.exit(0);
