import { Game, seedRandom } from './core.mjs';
for (const party of [['hayate','gou','lulu','yuki'], ['akari','iwao','mint','sora']]) for (const diff of ['normal','hard']) {
  seedRandom(42 + party[0].length);
  const g = new Game(); g.start({ leader: party[0], party }, diff, { autopilot: true });
  const used = {}; let bossStart = 0, phases = [];
  let steps = 0;
  while (g.state === 'play' && steps < 60 * 500) {
    g.step(1 / 60); steps++;
    const b = g.boss; if (b && b.ai) { if (!bossStart) { bossStart = g.clock; const r = b.ai.run.bind(b.ai); b.ai.run = p => { used[p] = (used[p] || 0) + 1; return r(p); }; }
      if (phases[phases.length - 1] !== b.ai.phase) phases.push(b.ai.phase); }
    if (steps % 1800 === 0 && g.player.active && g.state === 'play') g.swapNext();
  }
  const r = g.result;
  console.log(party.join(','), diff, r.win, 'total', r.time, 'boss fight', Math.round(r.time - bossStart), 's downs', r.downs, 'phases', phases.join('>'), 'loot', JSON.stringify(r.loot), '\n  patterns', JSON.stringify(used), 'player now', g.player.kind);
}
