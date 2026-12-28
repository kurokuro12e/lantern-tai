// saves must survive page updates, stray writes from an old copy of the page, and a lost key
import { JSDOM } from 'jsdom';
import fs from 'fs';
import * as THREE_REAL from 'three';
const html = fs.readFileSync('dist/index.html', 'utf8');
const src = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1].replace(/^import .*$/m, '');
let stored = {}; // localStorage contents kept between "page loads"
function boot() {
  const dom = new JSDOM(html.replace(/<script type="module">[\s\S]*?<\/script>/, ''), { pretendToBeVisual: true, url: 'https://example.test/' });
  const w = dom.window; for (const k in stored) w.localStorage.setItem(k, stored[k]);
  Object.assign(global, { window: w, document: w.document, localStorage: w.localStorage, getComputedStyle: w.getComputedStyle, innerWidth: 390, innerHeight: 664, addEventListener: w.addEventListener.bind(w) });
  let raf = null; global.requestAnimationFrame = cb => { raf = cb; };
  w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (t, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : (typeof k === 'string' ? (() => {}) : undefined), set: () => true }); };
  const THREE = Object.assign({}, THREE_REAL);
  THREE.WebGLRenderer = class { constructor() { this.domElement = w.document.createElement('canvas'); } setPixelRatio() {} setSize() {} render() {} };
  THREE.CanvasTexture = class extends THREE_REAL.Texture {};
  const errors = []; w.console.error = (...a) => errors.push(a.join(' '));
  const app = new Function('THREE', src + '\n;return window.__app;')(THREE);
  let now = 0; for (let i = 0; i < 5; i++) { now += 16; const cb = raf; raf = null; cb && cb(now); }
  const save = () => { stored = {}; for (let i = 0; i < w.localStorage.length; i++) { const k = w.localStorage.key(i); stored[k] = w.localStorage.getItem(k); } };
  return { app, w, save, errors, acc: w.__accounts };
}
const xpOf = (w, id, k) => (JSON.parse(w.localStorage.getItem(`lantern_u${id}_xp`) || '{}')[k] | 0);
let ok = true; const check = (name, cond) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name); if (!cond) ok = false; };

// 1) a save from the version before accounts
stored = { lantern_xp: JSON.stringify({ akari: 900, mint: 300 }), lantern_mats: JSON.stringify({ cloth: 12 }), lantern_items: JSON.stringify(['w_glow']), lantern_howto: '1' };
let P = boot(); P.save();
check('old save moved into the first record', xpOf(P.w, 1, 'akari') === 900 && xpOf(P.w, 1, 'mint') === 300);
check('old keys retired', P.w.localStorage.getItem('lantern_xp') === null);

// 2) a battle result adds experience, then the page is updated (reloaded)
P.app.ui.showResult({ xp: 270, loot: { cloth: 3 }, win: true, time: 180, party: [{ kind: 'akari', name: 'x', color: '#000', dmg: 1, heal: 0, downs: 0, revives: 0 }], downs: 0, rank: 'S', mvp: 'akari', waveReached: 4 });
P.save(); P = boot(); P.save();
check('experience kept after reload', xpOf(P.w, 1, 'akari') === 1170);

// 3) an old copy of the page writes to the old key after the update
stored.lantern_xp = JSON.stringify({ akari: 2000, sora: 500 }); P = boot(); P.save();
check('stray old-page progress merged', xpOf(P.w, 1, 'akari') === 2000 && xpOf(P.w, 1, 'sora') === 500 && xpOf(P.w, 1, 'mint') === 300);

// 4) the main key is lost: the backup copy brings it back
delete stored.lantern_u1_xp; P = boot(); P.save();
check('restored from backup', xpOf(P.w, 1, 'akari') === 2000);

// 5) a second record stays separate, and switching back shows the first one again
const id2 = P.acc.create('ともだち'); P.app.useAccount(id2); P.save();
check('new record starts empty', xpOf(P.w, id2, 'akari') === 0 && P.app.ui && true);
P = boot(); P.save();
check('last used record remembered', P.acc.current().id === id2);
P.app.useAccount(1); P.save();
check('first record still has its levels', xpOf(P.w, 1, 'akari') === 2000);

// 6) export and import a record
const code = P.acc.exportCode(1); const r = P.acc.importCode(code); P.save();
check('export/import round trip', !r.err && xpOf(P.w, r.id, 'akari') === 2000);
check('bad code refused', !!P.acc.importCode('hello').err);

// 7) the same result arriving again after a reconnect does not pay twice
const res = { rid: 'test-result-1', xp: 100, loot: { cloth: 2 }, win: true, time: 120, party: [{ kind: 'akari', name: 'x', color: '#000', dmg: 1, heal: 0, downs: 0, revives: 0 }], downs: 0, rank: 'A', mvp: 'akari', waveReached: 4 };
const xpBefore = xpOf(P.w, 1, 'akari'), clothBefore = JSON.parse(P.w.localStorage.getItem('lantern_u1_mats') || '{}').cloth | 0;
P.app.ui.showResult(res); P.app.ui.showResult(res); P.save();
check('result rewards given once', xpOf(P.w, 1, 'akari') === xpBefore + 100 && (JSON.parse(P.w.localStorage.getItem('lantern_u1_mats') || '{}').cloth | 0) === clothBefore + 2);

// 8) a cut-off export code is refused, an old code without the check value still works
check('cut-off code refused', !!P.acc.importCode(code.slice(0, -3)).err);
const oldCode = code.replace(/\.[A-Za-z0-9]+$/, ''); const rOld = P.acc.importCode(oldCode); P.save();
check('old code without check value accepted', !rOld.err && xpOf(P.w, rOld.id, 'akari') === 2000);

// 9) materials in the backup are merged, not dropped
P.save(); const bk = JSON.parse(stored.lantern_bk_u1); bk.mats = { cloth: 99 }; stored.lantern_bk_u1 = JSON.stringify(bk);
stored.lantern_u1_mats = JSON.stringify({ cloth: 1 }); P = boot(); P.save();
check('materials restored from backup', (JSON.parse(P.w.localStorage.getItem('lantern_u1_mats') || '{}').cloth | 0) === 99);

// 10) the list of records is lost: the records still on the phone are found again
P.save(); delete stored.lantern_accounts; delete stored.lantern_acct; P = boot(); P.save();
check('records recovered without the list', P.acc.list().some(a => a.id === 1) && xpOf(P.w, 1, 'akari') === xpBefore + 100);

// 11) deleting a record deletes its backups too, so a new record with the same number starts empty
const tmpId = P.acc.create('けす'); P.acc.write(tmpId, { xp: { akari: 777 } }); P.acc.remove(tmpId); P.save();
check('deleted record backups gone', !stored['lantern_bk_u' + tmpId] && !stored['lantern_bk_u' + tmpId + '_2']);
const tmpId2 = P.acc.create('あたらしい'); P.save(); P = boot(); P.save();
check('reused number does not resurrect', tmpId2 === tmpId && xpOf(P.w, tmpId2, 'akari') === 0);

// 12) the previous generation can be restored
P.w.localStorage.setItem('lantern_bk_u1_2', JSON.stringify({ t: Date.now() - 3600000, v: 3, xp: { akari: 1234 }, mats: { cloth: 5 } }));
const rr = P.acc.restorePrev(1); P.save();
check('previous generation restored', !rr.err && xpOf(P.w, 1, 'akari') === 1234);
check('no errors', P.errors.length === 0);
console.log(ok ? 'ALL OK' : 'SOME FAILED', P.errors.slice(0, 3));
