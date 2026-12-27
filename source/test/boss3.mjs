// every boss at its recommended level, auto-played: win rate, fight length, downs, which attacks ran, and no errors
import { Game, seedRandom } from './core.mjs';
const BOSSES_ = (process.env.BOSSES || 'kurayami,gantetsu,raigou,hisame,yasha').split(','), RUNS = +(process.env.RUNS || 3);
const REC = { kurayami: 1, gantetsu: 5, raigou: 8, hisame: 13, yasha: 18 };
for (const boss of BOSSES_) {
  const out = { wins: 0, fights: [], downs: [], used: {}, errs: [] };
  for (let run = 0; run < RUNS; run++) {
    const party = ['akari', 'iwao', 'mint', 'sora'], lv = +(process.env.LV || REC[boss]);
    seedRandom(11 + run * 7 + boss.length);
    const g = new Game(); g.start({ leader: party[0], party }, 'normal', { autopilot: true, boss, levels: Object.fromEntries(party.map(k => [k, lv])) });
    let bossStart = 0, steps = 0;
    try {
      while (g.state === 'play' && steps < 60 * 600) {
        g.step(1 / 60); steps++;
        const b = g.boss; if (b && b.ai && !bossStart) { bossStart = g.clock; const r = b.ai.run.bind(b.ai); b.ai.run = p => { out.used[p] = (out.used[p] || 0) + 1; return r(p); }; }
        if (steps % 1800 === 0 && g.player.active && g.state === 'play') g.swapNext();
      }
    } catch (e) { out.errs.push(e.stack.split('\n').slice(0, 3).join(' | ')); }
    const r = g.result || {};
    if (r.win) out.wins++; out.fights.push(Math.round((r.time || g.clock) - bossStart)); out.downs.push(r.downs);
    if (run === 0) out.loot = JSON.stringify(r.loot);
  }
  console.log(boss, 'Lv' + REC[boss], 'wins', out.wins + '/' + RUNS, 'fight s', out.fights.join(','), 'downs', out.downs.join(','), 'loot', out.loot, '\n  used', JSON.stringify(out.used), out.errs.length ? '\n  ERR ' + out.errs[0] : '');
}
