// each mission auto-played at its recommended level: win rate, time, how the goal was kept, no errors
import { Game, seedRandom } from './core.mjs';
// lantern mission counts in place (no per-frame arrays): the bar, heroes
// relighting together, and a ghost haunting a lantern all behave as before
{
  seedRandom(7);
  const g = new Game(); g.start({ leader: 'akari', party: ['akari', 'iwao', 'mint', 'sora'] }, 'normal', { mission: 'akari' });
  const m = g.mission; m.guarded = true; m.spawnT = 999;
  for (const e of g.actors) if (e.team === 1) { e.alive = false; e.hp = 0; }
  m.lamps[2].lit = true; m.lamps[3].lit = true;
  const bar = m.bar();
  if (bar.name !== '灯り 2 / 5' || bar.frac !== 0.4) { console.log('FAIL lantern bar', JSON.stringify(bar)); process.exit(1); }
  const [l0, l1] = m.lamps;
  g.heroes[0].pos.set(l0.pos.x, 0, l0.pos.z); g.heroes[1].pos.set(l0.pos.x + 0.5, 0, l0.pos.z);
  g.heroes[2].pos.set(l1.pos.x, 0, l1.pos.z); g.heroes[3].pos.set(0, 0, 0);
  const ghost = g.spawnEnemy('kemurin', l1.pos.x + 1, l1.pos.z);
  m.update(0.42);
  const want = 0.42 / 4.2 * 1.3; // two heroes relight 30% faster
  if (Math.abs(l0.prog - want) > 1e-9 || l0.haunted) { console.log('FAIL relight together', l0.prog, want, l0.haunted); process.exit(1); }
  if (!l1.haunted || l1.prog !== 0) { console.log('FAIL haunted lantern', l1.haunted, l1.prog); process.exit(1); }
  console.log('ok lantern counting (bar, together, haunted)');
}
// mission targets are walked in place for projectile/telegraph hits (no
// per-frame list): only lit lanterns and a live objective can be hit, a
// lantern still takes two puffs, and heroes' own shots never count
{
  seedRandom(11);
  const g = new Game(); g.start({ leader: 'akari', party: ['akari', 'iwao', 'mint', 'sora'] }, 'normal', { mission: 'akari' });
  const m = g.mission, foe = { team: 1, atk: 10 };
  const shot = (o, team = 1) => ({ team, pos: { x: o.pos.x, z: o.pos.z }, radius: 0.3, owner: foe, mult: 1 });
  m.lamps[2].lit = true; m.lamps[2].fl = 2; m.lamps[3].lit = true; m.lamps[3].fl = 2;
  if (m.projHit(shot(m.lamps[0]))) { console.log('FAIL unlit lantern hit'); process.exit(1); }
  if (m.projHit(shot(m.lamps[2], 0)) || m.lamps[2].fl !== 2) { console.log('FAIL hero shot hit lantern'); process.exit(1); }
  if (!m.projHit(shot(m.lamps[2])) || !m.lamps[2].lit || m.lamps[2].fl !== 1) { console.log('FAIL first puff', m.lamps[2].lit, m.lamps[2].fl); process.exit(1); }
  if (!m.projHit(shot(m.lamps[2])) || m.lamps[2].lit) { console.log('FAIL second puff blows out', m.lamps[2].lit); process.exit(1); }
  m.teleHit({ contains: o => o === m.lamps[3] || o === m.lamps[0] }, foe, 1);
  if (!m.lamps[3].lit || m.lamps[3].fl !== 1) { console.log('FAIL telegraph hits lit lantern only', m.lamps[3].fl); process.exit(1); }
  const g2 = new Game(); g2.start({ leader: 'akari', party: ['akari', 'iwao', 'mint', 'sora'] }, 'normal', { mission: 'toro' });
  const m2 = g2.mission, hp0 = m2.obj.hp;
  if (m2.projHit(shot(m2.obj, 0)) || m2.obj.hp !== hp0) { console.log('FAIL hero shot hit shrine lantern'); process.exit(1); }
  if (!m2.projHit(shot(m2.obj)) || m2.obj.hp !== hp0 - 10) { console.log('FAIL shrine lantern hit', m2.obj.hp, hp0); process.exit(1); }
  m2.obj.active = false;
  if (m2.projHit(shot(m2.obj)) || m2.obj.hp !== hp0 - 10) { console.log('FAIL broken shrine lantern hit again'); process.exit(1); }
  console.log('ok mission target hits (lit only, two puffs, live objective)');
}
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
