// melee/aoe hit checks walk the actor list in place (no foes list built per
// swing): who gets hit must be exactly who got hit before — in range and in
// front for melee, in radius for aoe, never allies, the fallen, or twice
// through a hitSet.
import { Game, seedRandom } from './core.mjs';
let ok = true;
const check = (name, cond) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name); if (!cond) ok = false; };
seedRandom(7);
const g = new Game();
g.start({ party: ['akari', 'iwao', 'mint', 'sora'], leader: 'akari' }, 'normal', {});
const p = g.players[0];
p.pos.set(0, 0, 0); p.facing = 0; // facing +z
for (const h of g.heroes) if (h !== p) h.pos.set(9, 0, 9);
const front = g.spawnEnemy('kemurin', 0, 1.5);
const behind = g.spawnEnemy('kemurin', 0, -1.5);
const far = g.spawnEnemy('kemurin', 0, 8);
const allyNear = g.heroes[1]; allyNear.pos.set(0, 0, 1);
for (const e of [front, behind, far]) e.hp = e.maxHp = 100000;
const hp = e => e.hp;
let before = [hp(front), hp(behind), hp(far), hp(allyNear)];
const n1 = g.melee(p, 2.4, 2.2, 1, {});
check('melee hits only the foe in front', n1 === 1 && hp(front) < before[0] && hp(behind) === before[1] && hp(far) === before[2]);
check('melee never hits an ally', hp(allyNear) === before[3]);
// a full-circle melee reaches behind, and a hitSet stops a second hit
const hitSet = new Set();
before = [hp(front), hp(behind)];
const n2 = g.melee(p, 2.4, Math.PI * 2, 1, { hitSet, noFace: true });
const n3 = g.melee(p, 2.4, Math.PI * 2, 1, { hitSet, noFace: true });
check('full-circle melee hits front and behind once', n2 === 2 && hp(front) < before[0] && hp(behind) < before[1]);
check('hitSet prevents hitting twice', n3 === 0);
// aoe hits everything hostile in radius, nothing outside, no allies
before = [hp(front), hp(behind), hp(far), hp(allyNear)];
const n4 = g.aoe(p, p.pos, 2.5, 1, {});
check('aoe hits foes in radius only', n4 === 2 && hp(front) < before[0] && hp(behind) < before[1] && hp(far) === before[2] && hp(allyNear) === before[3]);
// a fallen foe is not hit again, and the swing still reaches the living
front.alive = false;
before = [hp(front), hp(behind)];
const n5 = g.aoe(p, p.pos, 2.5, 1, {});
check('aoe skips the fallen, still hits the living', n5 === 1 && hp(front) === before[0] && hp(behind) < before[1]);
// many swings stay cheap with a crowd on screen
for (let i = 0; i < 40; i++) { const e = g.spawnEnemy('kemurin', (i % 8) - 4, Math.floor(i / 8)); e.hp = e.maxHp = 100000; }
const t0 = Date.now();
let hits = 0;
for (let i = 0; i < 2000; i++) hits += g.melee(p, 3, Math.PI * 2, 0.01, { noFace: true }) + g.aoe(p, p.pos, 3, 0.01, {});
check('crowd swings hit and stay fast', hits > 0 && Date.now() - t0 < 5000, );
console.log(ok ? 'HITS OK' : 'HITS SOME FAILED');
process.exit(ok ? 0 : 1);
