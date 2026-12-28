// dropped materials: visible on both phones, gone after a while, and the amounts are unchanged
import { Game, MirrorGame, seedRandom } from './core.mjs';
let ok = true;
const check = (name, cond) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name); if (!cond) ok = false; };
seedRandom(42);
const host = new Game();
host.start({ party: ['akari', 'yuki', 'iwao', 'mint'], leader: 'akari' }, 'normal', { guestHero: 'yuki', boss: 'kurayami' });
host.enableNet();
const mirror = new MirrorGame({});
mirror.apply(JSON.parse(JSON.stringify(host.snapshot(1))), 0);
const drops = [];
const origSpawn = host.spawnDrop.bind(host);
host.spawnDrop = (kind, pos, n = 1) => { drops.push([kind, Math.min(n, 8)]); origSpawn(kind, pos, n); };
const fxItems = g => g.world.fx.items.length;

// a dossun always drops a fang, and the friend's phone shows it too
const fangBefore = host.loot.fang, hostFxBefore = fxItems(host), mirrorFxBefore = fxItems(mirror);
const dossun = host.spawnEnemy('dossun', 2, 2);
host.kill(dossun, host.players[0]);
check('dossun drops one fang', host.loot.fang === fangBefore + 1 && drops.some(d => d[0] === 'fang'));
check('fang drop is visible on the host', fxItems(host) > hostFxBefore);
const snap = JSON.parse(JSON.stringify(host.snapshot(1)));
check('drop event travels to the friend', (snap.e || []).some(e => e[1] === 'v'));
mirror.apply(snap, 16);
check('fang drop is visible on the friend', fxItems(mirror) > mirrorFxBefore);

// cloth drops match the cloth actually gained
let clothDrops = 0;
for (let i = 0; i < 30; i++) {
  const before = host.loot.cloth, n0 = drops.length;
  host.kill(host.spawnEnemy('kemurin', 3, 3), host.players[0]);
  const gained = host.loot.cloth - before;
  const shown = drops.slice(n0).filter(d => d[0] === 'cloth').length;
  if (gained !== shown) clothDrops = -999;
  else clothDrops += shown;
}
check('cloth shown matches cloth gained', clothDrops > 0 && host.loot.cloth === clothDrops);

// winning bursts the boss materials out, without changing the amounts
drops.length = 0;
host.finish(true);
const loot = host.result.loot;
check('boss loot amounts unchanged', loot.crystal >= 2 && loot.crystal <= 6 && loot.horn >= 0 && loot.horn <= 1 && loot.gold >= 0 && loot.gold <= 1);
check('boss materials burst out', drops.some(d => d[0] === 'crystal'));
check('shown boss drops never exceed the loot', drops.every(([k, n]) => n <= Math.max(loot[k] || 0, 0) || k === 'cloth' || k === 'fang'));

// drops disappear and leave nothing behind, even when many fall at once
const sceneBefore = host.world.scene.children.length;
const t0 = Date.now();
for (let i = 0; i < 25; i++) host.spawnDrop('crystal', { x: i % 5, z: i % 3 }, 4);
const spawnMs = Date.now() - t0;
check('many drops spawn quickly', spawnMs < 1000);
for (let i = 0; i < 40; i++) host.world.fx.update(0.1);
check('drops expire and leave nothing', fxItems(host) === 0 && host.world.scene.children.length <= sceneBefore);
console.log(ok ? 'DROP OK' : 'DROP SOME FAILED', 'spawnMs', spawnMs);
process.exit(ok ? 0 : 1);
