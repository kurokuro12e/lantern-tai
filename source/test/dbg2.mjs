import { Game, seedRandom } from './core.mjs';
seedRandom(5);
const g = new Game(); g.start('akari', 'normal', { autopilot: true });
const c = {}; const inc = k => c[k] = (c[k] || 0) + 1;
const ot = g.telegraph.bind(g); g.telegraph = o => { inc('tele_' + o.owner.kind); const f = o.onFire; o.onFire = tl => { inc('fire_' + o.owner.kind); f && f(tl); }; return ot(o); };
const od = g.damage.bind(g); g.damage = (t, a, s, o) => { if (t.isHero) inc((t.invuln > 0 ? 'miss_' : 'hit_') + (s ? s.kind : '?')); else if (s) inc('dmgsrc_' + s.kind + (s.state||'')); return od(t, a, s, o); };
const os = g.onSpecial.bind(g); g.onSpecial = a => { inc('sp_' + a.kind); os(a); };
let steps = 0;
while (g.state === 'play' && steps < 60 * 300) { g.step(1 / 60); steps++; }
console.log(Math.round(g.clock), JSON.stringify(c, null, 0));
