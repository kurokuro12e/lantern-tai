// each mission auto-played at its recommended level: win rate, time, how the goal was kept, no errors
import { Game, seedRandom } from './core.mjs';
const IDS = (process.env.M || 'toro,akari,maigo').split(','), RUNS = +(process.env.RUNS || 3);
const REC = { toro: 3, akari: 6, maigo: 9 };
for (const id of IDS) {
  const out = { wins: 0, t: [], keep: [], downs: [], errs: [], rank: [] };
  for (let run = 0; run < RUNS; run++) {
    const party = ['akari', 'iwao', 'mint', 'sora'], lv = +(process.env.LV || REC[id]);
    seedRandom(3 + run * 11 + id.length);
    const g = new Game(); g.start({ leader: party[0], party }, process.env.HARD ? 'hard' : 'normal', { autopilot: true, mission: id, levels: Object.fromEntries(party.map(k => [k, lv])) });
    let steps = 0;
    try { while (g.state === 'play' && steps < 60 * 400) { g.step(1 / 60); steps++; if (steps % 1800 === 0 && g.player.active && g.state === 'play') g.swapNext(); } }
    catch (e) { out.errs.push(e.stack.split('\n').slice(0, 3).join(' | ')); }
    const r = g.result || {}, m = g.mission;
    if (r.win) out.wins++; out.t.push(r.time); out.downs.push(r.downs); out.rank.push(r.rank);
    out.keep.push(id === 'akari' ? m.lamps.filter(l => l.lit).length + '/5' : Math.round(m.obj.hp / m.obj.maxHp * 100) + '%' + (id === 'maigo' ? ' prog ' + Math.round(m.progress() * 100) + '%' : ''));
    if (run === 0) out.loot = JSON.stringify(r.loot) + ' xp ' + r.xp;
  }
  console.log(id, 'Lv' + (process.env.LV || REC[id]), 'wins', out.wins + '/' + RUNS, 'time', out.t.join(','), 'keep', out.keep.join(' | '), 'downs', out.downs.join(','), 'rank', out.rank.join(''), '\n  loot', out.loot, out.errs.length ? '\n  ERR ' + out.errs[0] : '');
}
