import { Game, seedRandom, HERO_ORDER } from './core.mjs';
const party = ['akari', 'iwao', 'mint', 'sora'];
for (const [boss, lvs] of [['kurayami', [1]], ['raigou', [1, 8]], ['yasha', [1, 10, 18]]]) for (const lv of lvs) for (const seed of [3, 9]) {
  seedRandom(seed); const levels = {}; for (const k of HERO_ORDER) levels[k] = lv;
  const g = new Game(); g.start({ leader: party[0], party }, 'normal', { autopilot: true, boss, levels });
  let steps = 0; while (g.state === 'play' && steps < 60 * 500) { g.step(1 / 60); steps++; if (steps % 1800 === 0 && g.player.active && g.state === 'play') g.swapNext(); }
  const r = g.result; console.log(boss, 'Lv' + lv, 'seed', seed, 'win', r.win, 'time', r.time, 'downs', r.downs, 'bossHp', r.bossHp.toFixed(2));
}
