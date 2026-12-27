import { Game, HERO_ORDER, seedRandom } from './core.mjs';
const args = process.argv.slice(2);
const diff = args[0] || 'normal', runs = +(args[1] || 2);
const out = [];
for (const hero of HERO_ORDER) for (let r = 0; r < runs; r++) {
  seedRandom(1000 + r * 77 + hero.length);
  const g = new Game();
  g.start({ leader: hero, party: [hero, ...['akari','iwao','mint','sora','hayate','gou','lulu','yuki'].filter(k => k !== hero)].slice(0,4) }, diff, { autopilot: true });
  let steps = 0;
  while (g.state === 'play' && steps < 60 * 500) { g.step(1 / 60); steps++; }
  const res = g.result || { win: false, time: Math.round(g.clock), note: 'timeout' };
  out.push({ hero, run: r, win: res.win, t: res.time, rank: res.rank, downs: res.downs, wave: res.waveReached, boss: res.bossHp?.toFixed(2), waves: g.stats.waveTimes.join('/'), dmg: g.heroes.map(h => h.def.name.slice(0,2) + Math.round(h.stats.dmg/1000) + "k/" + Math.round(h.stats.taken) + (h.stats.heal ? "+" + Math.round(h.stats.heal) : "")).join(" ") });
}
console.table(out);
