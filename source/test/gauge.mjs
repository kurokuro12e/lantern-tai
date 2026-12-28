// how often the special gauge fills: first fill time, fills per minute, and where it comes from (normal waves, boss fight, missions)
import { Game, seedRandom } from './core.mjs';
const CASES = (process.env.C || 'waves:kurayami:1,boss:gantetsu:5,boss:hisame:13,mission:toro:3,mission:akari:6,mission:maigo:9').split(',');
for (const c of CASES) {
  const [kind, id, lv] = c.split(':'); const agg = { fills: 0, mins: 0, first: [], src: {}, wins: 0, uses: 0 };
  for (let run = 0; run < +(process.env.RUNS || 2); run++) {
    seedRandom(21 + run * 5); const party = ['akari', 'iwao', 'mint', 'sora'];
    const g = new Game(); g.start({ leader: party[0], party }, 'normal', { autopilot: true, boss: kind !== 'mission' ? id : 'kurayami', mission: kind === 'mission' ? id : undefined, levels: Object.fromEntries(party.map(k => [k, +lv])) });
    g.gaugeLog = {}; const first = {}; let steps = 0, t0 = 0, logBoss = null;
    const sp = {}; for (const h of g.heroes) { const f = h.constructor; }
    while (g.state === 'play' && steps < 60 * 500) {
      g.step(1 / 60); steps++;
      if (kind === 'boss' && g.boss && !logBoss) { logBoss = true; g.gaugeLog = {}; t0 = g.clock; }
      for (const h of g.heroes) { if (h.gauge >= 100 && first[h.kind] === undefined) first[h.kind] = g.clock - t0; if (h.state === 'special' && !h._sp) { h._sp = true; agg.uses++; } if (h.state !== 'special') h._sp = false; }
      if (steps % 1800 === 0 && g.player.active && g.state === 'play') g.swapNext();
    }
    const mins = (g.clock - t0) / 60; agg.mins += mins; agg.fills += g.gaugeLog.fills || 0; if (g.result && g.result.win) agg.wins++;
    agg.first.push(Math.round(Object.values(first).reduce((a, b) => Math.min(a, b), 999)));
    for (const k in g.gaugeLog) if (k !== 'fills') agg.src[k] = (agg.src[k] || 0) + g.gaugeLog[k];
  }
  const tot = Object.values(agg.src).reduce((a, b) => a + b, 0) || 1;
  console.log(c.padEnd(18), 'fills/hero/min', (agg.fills / agg.mins / 4).toFixed(2), 'first fill s', agg.first.join(','), 'uses', agg.uses, 'wins', agg.wins, 'from', Object.entries(agg.src).map(([k, v]) => k + ' ' + Math.round(v / tot * 100) + '%').join(' '));
}
