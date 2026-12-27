import { Game, seedRandom } from './core.mjs';
seedRandom(5);
const g = new Game(); g.start('akari', 'normal', { autopilot: true });
const c = { tele: 0, teleFired: 0, teleRemoved: 0, heroHits: 0, miss: 0, proj: 0, cancel: 0 };
const ot = g.telegraph.bind(g); g.telegraph = o => { c.tele++; const f = o.onFire; o.onFire = tl => { c.teleFired++; f && f(tl); }; return ot(o); };
const od = g.damage.bind(g); g.damage = (t, a, s, o) => { if (t.isHero) { if (t.invuln > 0) c.miss++; else c.heroHits++; } return od(t, a, s, o); };
const op = g.projectile.bind(g); g.projectile = o => { if (o.owner.team === 1) c.proj++; return op(o); };
let steps = 0;
while (g.state === 'play' && steps < 60 * 300) { g.step(1 / 60); steps++; if (steps % 600 === 0) console.log(Math.round(g.clock), 'wave', g.waveIdx, JSON.stringify(c), 'enemies', g.actors.filter(a=>a.team===1&&a.alive).map(a=>a.kind+':'+a.state+':'+Math.round(a.hp)).join(',')); }
console.log(JSON.stringify(c));
