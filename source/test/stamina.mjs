// running uses stamina: it empties, the hero walks until a third is back, it refills; revive refills; the friend's phone sees the same
import { Game, MirrorGame, seedRandom } from './core.mjs';
seedRandom(5);
const g = new Game(); g.start({ party: ['akari', 'iwao', 'mint', 'sora'], leader: 'iwao' }, 'normal', { guestHero: 'sora' }); g.enableNet();
const p = g.player, sp = g.players[1]; const out = {};
const run = (a, on, secs) => { const pos0 = a.pos.clone(); for (let i = 0; i < secs * 60; i++) { a.input.mx = on ? 1 : 0; a.input.mz = 0; a.input.dash = on; g.step(1 / 60); } return a.pos.distanceTo(pos0); };
for (const e of g.actors) if (e.team === 1) { e.hp = 0; e.alive = false; e.active = false; }
g.waveT = 999;
let t = 0; while (p.stamina > 0 && t < 10 * 60) { p.input.mx = Math.sin(t / 40); p.input.mz = Math.cos(t / 40); p.input.dash = true; g.step(1 / 60); t++; }
out.emptyAfter = (t / 60).toFixed(2) + 's'; out.tired = p.tired;
const sp0 = Math.hypot(p.vx, p.vz); run(p, true, 0.5); out.speedTired = Math.hypot(p.vx, p.vz).toFixed(2) + ' (walk ' + p.def.spd + ')';
let r = 0; while (p.tired && r < 10 * 60) { p.input.dash = false; p.input.mx = 0; g.step(1 / 60); r++; } out.canRunAgainAfter = (r / 60).toFixed(2) + 's';
let f = 0; while (p.stamina < 100 && f < 10 * 60) { g.step(1 / 60); f++; } out.fullAfterMore = (f / 60).toFixed(2) + 's';
p.input.mx = 1; p.input.dash = true; for (let i = 0; i < 30; i++) g.step(1 / 60); out.runSpeed = Math.hypot(p.vx, p.vz).toFixed(2);
// revive refills
p.stamina = 0; p.tired = true; g.kill(p, null); g.reviveHero(p, 0.5, null); out.afterRevive = [p.stamina, p.tired];
// diagonal dashing is normalised to the same speed as straight dashing, and a
// small tilt (below the run threshold) does not drain stamina
p.pos.set(-10, 0, -10); p.vx = p.vz = 0; p.stamina = 100; p.tired = false; p.lock = 0;
for (let i = 0; i < 60; i++) { p.input.mx = 1; p.input.mz = 1; p.input.dash = true; g.step(1 / 60); }
out.diagSpeed = Math.hypot(p.vx, p.vz).toFixed(2);
out.diagEqual = Math.abs(p.vx - p.vz) < 0.3 && Math.abs(Math.hypot(p.vx, p.vz) - p.def.spd * 1.6) < 0.6;
p.stamina = 50; p.restT = 0;
for (let i = 0; i < 60; i++) { p.input.mx = 0.2; p.input.mz = 0; p.input.dash = true; g.step(1 / 60); }
out.smallInputRuns = p.stamina < 50;
// the friend's hero runs through remote input, and the mirror sees its stamina
const m = new MirrorGame({}); let now = 0;
for (let i = 0; i < 120; i++) { g.applyRemoteInput({ mx: 1, mz: 0, a: 0, d: 1, s: 0, p: 0, r: 0, w: 0, v: 0 }); g.step(1 / 60); now += 16; if (i % 5 === 0) m.apply(JSON.parse(JSON.stringify(g.snapshot(1))), now); }
out.friendHost = Math.round(sp.stamina); out.friendMirror = m.player && Math.round(m.player.stamina);
// AI allies never run, so they are untouched
out.aiStamina = g.heroes.filter(h => h.ai).map(h => Math.round(h.stamina));
console.log(JSON.stringify(out));
