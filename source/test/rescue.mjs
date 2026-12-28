// human rescue: the mash button must free a caught/frozen ally and break yourself out,
// not only revive a fallen ally (AI allies already knew how; human players could not).
import { Game, seedRandom } from './core.mjs';
seedRandom(11);
let ok = true;
const check = (name, cond) => { console.log((cond ? 'ok  ' : 'FAIL') + ' ' + name); if (!cond) ok = false; };
const party = ['akari', 'iwao', 'mint', 'sora'];
const g = new Game(); g.start({ leader: party[0], party }, 'normal', {});
const me = g.player, ally = g.heroes[1];
for (const h of g.heroes) { h.ai = null; h.input.mx = h.input.mz = 0; }
ally.pos.set(me.pos.x + 1.5, 0, me.pos.z);
// frozen ally next to me: my taps crack the ice
ally.trapped = 3.6; ally.frozen = true; ally.rescue = 0;
check('nearTrapped finds the frozen ally', g.nearTrapped(me) === ally);
for (let i = 0; i < 10 && ally.trapped > 0; i++) { me.input.taps = 1; me.update(1 / 60); }
check('my taps free the frozen ally', ally.trapped <= 0 && !ally.frozen);
// too far away: no rescue
ally.pos.set(me.pos.x + 8, 0, me.pos.z); ally.trapped = 5; ally.rescue = 0;
check('nearTrapped ignores a far ally', g.nearTrapped(me) === null);
me.input.taps = 2; me.update(1 / 60);
check('far ally is not rescued by taps', ally.rescue === 0);
ally.trapped = 0;
// I am frozen myself: my own taps break me out
me.trapped = 3.6; me.frozen = true; me.rescue = 0;
for (let i = 0; i < 10 && me.trapped > 0; i++) { me.input.taps = 1; me.update(1 / 60); }
check('my taps break me out of the ice', me.trapped <= 0 && !me.frozen);
console.log(ok ? 'RESCUE OK' : 'RESCUE FAIL');
process.exit(ok ? 0 : 1);
