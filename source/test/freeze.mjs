// white light ("freeze"): allies must stand still even when a danger telegraph is under them,
// or their own dodge would burn them.
import { Game, seedRandom } from './core.mjs';
seedRandom(7);
const party = ['akari', 'iwao', 'mint', 'sora'];
const g = new Game(); g.start({ leader: party[0], party }, 'normal', { autopilot: true });
const ally = g.heroes[1];
let ok = true;
const check = (name, cond) => { console.log(name, cond ? 'ok' : 'FAIL'); if (!cond) ok = false; };
// a danger warning right under the ally, about to go off
ally.ai.skill = 1;
g.telegraphs.push({ hurts: 0, remaining: 0.3, t: 1, shape: 'circle', x: ally.pos.x + 1, z: ally.pos.z, react: { [ally.id]: 0 }, contains: () => true });
g.freezeT = 2;
ally.input.mx = 1; ally.input.roll = true;
ally.ai.think(1 / 60);
check('stands still in white light', ally.input.mx === 0 && ally.input.mz === 0 && !ally.input.roll && !ally.input.attack);
// and once the light ends, the same danger makes the ally move again
g.freezeT = 0;
ally.ai.think(1 / 60);
check('dodges again after the light', Math.hypot(ally.input.mx, ally.input.mz) > 0.5);
console.log(ok ? 'FREEZE OK' : 'FREEZE FAIL');
process.exit(ok ? 0 : 1);
