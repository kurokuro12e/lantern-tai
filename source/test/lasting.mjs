// boss tricks that last a while (reversed controls, the call to gather, the small sun, ice and the cage) must end when they should,
// and the friend's phone must read the host's messages the right way.
import { Game, MirrorGame, seedRandom } from './core.mjs';
let ok = true;
const check = (name, cond, note = '') => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name, note); if (!cond) ok = false; };
const party = ['akari', 'iwao', 'mint', 'sora'], levels = Object.fromEntries(party.map(k => [k, 25])), DT = 1 / 60;
const start = (boss, diff = 'normal', o = {}) => { seedRandom(3); const g = new Game(); g.start({ leader: party[0], party }, diff, Object.assign({ boss, levels }, o)); return g; };
// a fight with the boss out, standing still, and nobody acting by themselves
const quiet = (boss, o) => { const g = start(boss, 'normal', o); while (!g.boss) g.step(DT); const b = g.boss; b.ai.think = () => {}; b.lock = 0; b.target = g.player; for (const h of g.heroes) { h.ai = null; h.pos.set(12, 0, 12); } return g; };
const run = (g, s) => { for (let i = 0; i < s * 60; i++) g.step(DT); };

// 1. reversed controls: a held stick walks the other way, also when one reading of the stick lasts two steps (a slow phone)
for (const sub of [1, 2]) {
  const walk = rev => { const g = quiet('akebo'), p = g.player; for (const h of g.heroes) if (h !== p) h.pos.set(-12, 0, 0); g.boss.pos.set(0, 0, -14); p.pos.set(0, 0, 6); g.reverseT = rev ? 9 : 0;
    for (let i = 0; i < 60 / sub; i++) { p.input.mx = 1; p.input.mz = 0; for (let k = 0; k < sub; k++) g.step(DT); } return p.pos.x; };
  const a = walk(false), b = walk(true);
  check(`reversed controls walk the other way (${sub} step${sub > 1 ? 's' : ''} per reading)`, a > 2 && Math.abs(a + b) < 0.05, a.toFixed(2) + ' / ' + b.toFixed(2));
}
// 2. nothing follows you into the next fight
{ const g = quiet('akebo'); g.boss.ai.run('breakorb'); g.reverseT = 6; g.freezeT = 3; g.gatherSpot = { x: 5, z: 5 };
  g.start({ leader: party[0], party }, 'normal', { boss: 'kurayami', levels });
  check('the next fight starts clean', !g.reverseT && !g.freezeT && !g.gatherSpot && !g.breakOrb); }
// 3. gathering ends when the attack lands, and when a break stops it
{ const g = quiet('akebo'); g.boss.ai.run('gather'); check('allies are called to gather', !!g.gatherSpot); run(g, 4); check('gathering ends when it lands', !g.gatherSpot); }
{ const g = quiet('akebo'); g.boss.ai.run('gather'); run(g, 0.2); g.boss.cancelAction(); g.boss.stun = 5; run(g, 0.2); check('gathering ends when a break stops it', !g.gatherSpot); }
// 4. the small sun bursts after 6.5 s; broken in time, it does not
{ const g = quiet('akebo'); g.boss.ai.run('breakorb'); const orb = g.breakOrb, hp = g.heroes.map(h => h.hp); run(g, 6); check('the small sun waits', orb.alive && g.heroes.every((h, i) => h.hp === hp[i]));
  run(g, 1); check('then it bursts on everyone, and nobody falls from full health', !orb.alive && !g.breakOrb && g.heroes.every((h, i) => h.hp < hp[i] && h.active)); }
{ const g = quiet('akebo'); g.boss.ai.run('breakorb'); const orb = g.breakOrb, hp = g.heroes.map(h => h.hp); run(g, 1); g.kill(orb, null); run(g, 7); check('broken in time, nobody is hurt', !g.breakOrb && g.heroes.every((h, i) => h.hp === hp[i])); }
// 5. a hero who falls while frozen or caged is free of it
{ const g = quiet('akebo'), h = g.heroes[1]; h.trapped = 9; h.rescue = 0.4; g.damage(h, 1e6, null); check('falling ends the cage', h.downed && !h.trapped && !h.rescue);
  g.reviveHero(h, 0.4, g.player); const hp = h.hp; run(g, 10); check('no burn after getting up', h.active && h.hp >= hp); }
// 6. 鬼 pays more than むずかしい, and beating the final boss pays 600 xp on ふつう
for (const o of [{}, { mission: 'toro' }]) { const pay = d => { const g = start('raigou', d, o); g.clock = 200; g.waveIdx = 3; g.finish(true); return g.result; };
  const n = pay('normal'), h = pay('hard'), x = pay('oni'), sum = r => Object.values(r.loot).reduce((a, b) => a + b, 0);
  check('鬼 pays more than むずかしい' + (o.mission ? ' (mission)' : ''), x.xp > h.xp && h.xp > n.xp && sum(x) > sum(h) && sum(h) > sum(n) && x.diff === 'oni', `xp ${n.xp}/${h.xp}/${x.xp} loot ${sum(n)}/${sum(h)}/${sum(x)}`); }
{ const pay = d => { const g = start('akebo', d); g.clock = 200; g.waveIdx = 0; g.finish(true); return g.result.xp; };
  check('the final boss pays 600/900/1200 xp', pay('normal') === 600 && pay('hard') === 900 && pay('oni') === 1200, `${pay('normal')}/${pay('hard')}/${pay('oni')}`); }
// 6b. the second form really walks 1.4x faster (a.spd used to be unset and movement read def.spd)
{ const g = start('akebo'); while (!g.boss) g.step(DT); const b = g.boss, base = b.def.spd;
  for (const h of g.heroes) { h.ai = null; h.pos.set(14, 0, 14); } b.pos.set(0, 0, 0); b.lock = 0; b.ai.phase = 2; b.hp = b.maxHp * 0.3; g.step(DT);
  check('the second form starts', !!b.form2 && Math.abs(b.spd - base * 1.4) < 1e-9, `spd ${base} -> ${b.spd}`);
  b.ai.think = () => {}; b.lock = 0; b.vx = b.vz = 0; for (let i = 0; i < 60; i++) { b.input.mx = 1; b.input.mz = 0; g.step(DT); }
  check('and it walks at the faster speed', b.vx > base * 1.3, `vx ${b.vx.toFixed(2)} vs base ${base}`); }
// 6c. oni is truly hard: pain, walk speed and warning pace, not just hp (Dec 30: beaten at Lv14-15 with no downs at hp/atk x2)
{ const bossAt = d => { const g = start('hisame', d); while (!g.boss) g.step(DT); return g.boss; };
  const n = bossAt('normal'), x = bossAt('oni');
  check('oni boss hits much harder and walks faster', x.atk > n.atk * 2.5 && x.spd > n.spd * 1.15 && x.maxHp > n.maxHp * 2.3,
    `atk ${n.atk}->${x.atk} spd ${n.spd}->${x.spd.toFixed(2)} hp ${n.maxHp}->${x.maxHp}`);
  check('oni warnings come sooner', x.ai.speed() < n.ai.speed() * 0.85, `${n.ai.speed()} -> ${x.ai.speed().toFixed(2)}`); }
// 7. the friend's phone: a thrown rock is not a shake, and a friend who comes back sees the second form and the ice
{ const g = quiet('gantetsu', { guestHero: 'iwao' }), m = new MirrorGame({}); g.enableNet(); g.boss.pos.set(10, 0, 0); g.boss.ai.run('rocks'); let host = 0, friend = 0, bad = 0, rocks = 0;
  const pe = m.playEvent.bind(m); m.playEvent = e => { if (e[1] === 'k' && e.length > 5) rocks++; pe(e); };
  for (let i = 0; i < 180; i++) { g.step(DT); host = Math.max(host, g.shakeV); if (i % 5 === 0) m.apply(JSON.parse(JSON.stringify(g.snapshot(1))), i * 16); m.mirrorStep(DT); friend = Math.max(friend, m.shakeV); m.world.scene.traverse(o => { if (Number.isNaN(o.position.x)) bad++; }); }
  check('a thrown rock does not shake the friend\'s screen', rocks > 0 && friend <= host + 0.05 && !bad, `host ${host.toFixed(2)} friend ${friend.toFixed(2)}`); }
{ const g = quiet('akebo', { guestHero: 'iwao' }); g.enableNet(); g.boss.form2 = true; const h = g.heroes[0]; h.trapped = 3; h.frozen = true; const m = new MirrorGame({}); m.apply(JSON.parse(JSON.stringify(g.snapshot(1))), 0);
  check('a friend who comes back sees the second form', !!m.boss.form2); check('the friend sees ice as ice', m.heroes.find(x => x.kind === h.kind).frozen === true); check('the final boss is not called WAVE 1', m.waves[m.waveIdx].title === 'BOSS'); }
console.log(ok ? 'LASTING OK' : 'LASTING SOME FAILED');
process.exit(ok ? 0 : 1);
