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
const A = makeClient('a', 844, 390), B = makeClient('b', 390, 844);
const tick = async (n = 1) => { for (let i = 0; i < n; i++) { A.frame(); B.frame(); if (i % 5 === 0) await new Promise(r => setTimeout(r, 10)); } };
await tick(5);
A.w.localStorage.setItem('lantern_howto', '1'); B.w.localStorage.setItem('lantern_howto', '1');
await tick(10);
const ca = A.app.friends.myCode(), cb = B.app.friends.myCode();
console.log('codes', ca, cb, 'listening', !!A.app.friends.peer, !!B.app.friends.peer);
// A adds B by code
A.$('friendBtn').click(); await tick(5); A.$('frAdd').value = cb; A.$('frAddBtn').click(); await tick(30);
console.log('A friends', JSON.stringify(A.app.friends.list()), '| B friends', JSON.stringify(B.app.friends.list()));
await A.app.friends.checkAll(); await tick(10); A.app.ui.renderFriends();
console.log('B seen online by A:', A.app.friends.status[cb], '| row:', A.$('frList').textContent.slice(0, 40));
// A invites B
A.w.document.querySelector(`[data-inv="${cb}"]`).click(); await tick(60);
console.log('A in room as host', A.app.online.role, A.app.online.code, '| B invite shown', B.vis('invite'), B.$('invText').textContent.slice(0, 40));
B.$('invJoin').click(); await tick(60);
console.log('B joined', B.app.online.role, B.app.online.code === A.app.online.code, '| A sees guest', !!A.app.online.guestPeer());
// phase 2: ready check, guest proposal, stamps, last mate, rematch wish
let ok2 = true; const check2 = (name, cond) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name); if (!cond) ok2 = false; };
B.app.online.hero = 'yuki'; B.app.online.sendLobby(); await tick(20);
check2('go waits for both ready', A.$('onGo').disabled === true);
B.app.online.propose({ boss: 'gantetsu', mi: null, diff: 'hard' }); await tick(20);
check2('host sees guest proposal', !!A.app.online.proposal() && A.vis('onAdopt'));
A.$('onAdopt').click(); await tick(20);
check2('proposal adopted', A.app.online.boss === 'gantetsu' && A.app.online.diff === 'hard');
A.app.online.diff = 'normal'; A.app.online.boss = 'kurayami'; A.app.online.sendLobby(); await tick(10);
A.$('onReady').click(); B.$('onReady').click(); await tick(30);
check2('both ready enables go', A.$('onGo').disabled === false);
check2('qr library in standalone build', html.includes('QR Code Generator for JavaScript'));
B.app.online.sendStamp('thanks'); await tick(20);
check2('stamp reaches host', A.app.online.seenStampN === 1 && A.$('banner').textContent.includes('ありがとう'));
A.$('onGo').click(); await tick(90);
check2('two-player game started', A.app.mode === 'play' && B.app.mode === 'mirror');
check2('last mate remembered', (JSON.parse(A.w.localStorage.getItem('lantern_u1_lastmate') || '{}').code === cb));
check2('stamp button shown in game', A.vis('stampBtn') && B.vis('stampBtn'));
B.app.online.toggleWish('again'); await tick(30);
check2('rematch wish reaches host', !!(A.app.online.guestPeer() && A.app.online.guestPeer().presence.ag));
console.log(ok2 ? 'PHASE2 OK' : 'PHASE2 SOME FAILED');
// someone who is not a friend cannot invite
const C = makeClient('c', 390, 844); await tick(5); for (let i = 0; i < 10; i++) { C.frame(); await new Promise(r => setTimeout(r, 10)); }
await C.app.friends.say(cb, { t: 'invite', room: '1234' }); await tick(20);
console.log('stranger invite ignored', B.app.friends.invite && B.app.friends.invite.room !== '1234');
// a friend whose game is closed shows as offline
B.app.friends.stop(); await A.app.friends.check(cb); console.log('closed game offline:', A.app.friends.status[cb]);
// friends are in the save export
const code = A.w.__accounts.exportCode(A.w.__accounts.current().id); const r = A.w.__accounts.importCode(code);
console.log('friends kept in export', JSON.stringify(A.w.__accounts.read(r.id).friends));
console.log('errors A', A.errors.slice(0, 3), 'B', B.errors.slice(0, 3));
