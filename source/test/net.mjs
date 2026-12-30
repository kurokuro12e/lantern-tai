import { Game, MirrorGame, seedRandom } from './core.mjs';
seedRandom(7);
const host = new Game(); host.start({ party: ['akari', 'yuki', 'iwao', 'mint'], leader: 'akari' }, 'normal', { guestHero: 'yuki', autopilot: true, boss: process.env.BOSS || 'kurayami', mission: process.env.MI, levels: process.env.LV ? Object.fromEntries(['akari', 'yuki', 'iwao', 'mint'].map(k => [k, +process.env.LV])) : undefined });
host.enableNet();
const mirror = new MirrorGame({});
// guest is driven by a scripted input: walk around and attack, press skill sometimes
let cnt = { s: 0, p: 0, r: 0, w: 0 }, steps = 0, sizes = [], maxActors = 0, now = 0, errors = 0;
while (host.state === 'play' && steps < 60 * 400) {
  const t = steps / 60;
  if (steps % 180 === 0) cnt.s++; if (steps % 240 === 0) cnt.r++; if (steps % 600 === 0) cnt.p++; if (steps === 1200) cnt.w++;
  host.applyRemoteInput({ mx: Math.sin(t * 0.7), mz: Math.cos(t * 0.5), a: 1, ...cnt });
  host.step(1 / 60); steps++; now += 1000 / 60;
  if (steps % 5 === 0) {
    const s = host.snapshot(1); const txt = JSON.stringify(s); sizes.push(txt.length); maxActors = Math.max(maxActors, s.a.length);
    try { mirror.apply(JSON.parse(txt), now); } catch (e) { errors++; if (errors < 3) console.log('apply error', e.stack); }
  }
  try { mirror.mirrorStep(1 / 60); } catch (e) { errors++; if (errors < 3) console.log('step error', e.stack); }
}
// final snapshots so the mirror sees the result
for (let i = 0; i < 3; i++) { host.step(1 / 60); mirror.apply(JSON.parse(JSON.stringify(host.snapshot(1))), now); }
sizes.sort((a, b) => a - b);
console.log('host', host.state, host.result.win, 'time', host.result.time, 'guest hero dmg', Math.round(host.players[1] ? host.players[1].stats.dmg : -1), 'guest now', host.players[1] && host.players[1].kind);
console.log('snapshot bytes median', sizes[sizes.length >> 1], 'p95', sizes[Math.floor(sizes.length * 0.95)], 'max', sizes[sizes.length - 1], 'max actors', maxActors);
console.log('mirror state', mirror.state, 'actors', mirror.actors.length, 'heroes', mirror.heroes.map(h => h.kind).join(','), 'player', mirror.player && mirror.player.kind, 'teles', mirror.teleById.size, 'errors', errors);
// the wire format must not change with the lightening above: party order,
// event time order with each sound once, projectile cap
{
  const s = host.snapshot(1);
  const seqs = s.e.map(e => e[0]), sfx = s.e.filter(e => e[1] === 's').map(e => e[2]);
  const ok = s.pt.length === host.heroes.length && s.a.every(r => r.length >= 11)
    && seqs.every((v, i) => i === 0 || v > seqs[i - 1]) && new Set(sfx).size === sfx.length && s.p.length <= 28;
  console.log('wire format', ok ? 'ok' : 'BROKEN', 'events', s.e.length, 'projs', s.p.length);
  if (!ok || errors) process.exit(1);
}
