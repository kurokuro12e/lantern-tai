import fs from 'fs'; import { THREE, Animator, ANIMS } from './core.mjs'; import { DONBEE, DONBEE_ANIMS, BellySway } from './donbee.mjs';
const J = JSON.parse(fs.readFileSync('/tmp/w/out/bones.json'));
Object.assign(ANIMS, DONBEE_ANIMS);
function make() {
  const bones = {}; J.names.forEach((n, i) => { const b = new THREE.Bone(); b.name = n; const w = J.world[i], p = J.parent[i] >= 0 ? J.world[J.parent[i]] : [0, 0, 0]; b.position.set(w[0] - p[0], w[1] - p[1], w[2] - p[2]); bones[n] = b; if (J.parent[i] >= 0) bones[J.names[J.parent[i]]].add(b); });
  const group = new THREE.Group(); group.add(bones.root); const m = { group, bones, P: DONBEE.P, gait: DONBEE.gait, idle: DONBEE.idle, lean: 0 };
  const an = new Animator(m, 'hero'); an.t = 0; an.ph = 0; return { m, an, sway: new BellySway(THREE, bones) };
}
const FPS = 30, SUB = 4, out = {};
function rec(name, { speed = 0, warm = 2, dur, action, tail = 0, loop, blend = 0.25, setLoop }) {
  const o = make(), dt = 1 / FPS / SUB; const step = v => { o.an.update(dt, v); o.sway.update(dt); };
  if (setLoop) o.an.setLoop(setLoop);
  for (let i = 0; i < warm * FPS * SUB; i++) step(speed);
  if (loop === 'gait') { const g = DONBEE.gait, L = DONBEE.P.thigh + DONBEE.P.shin; dur = 1 / Math.min(5.5, g.cadence * 1.07 * Math.sqrt(speed / L)); console.log(name, 'cycle', dur.toFixed(3)); while (o.an.ph > 0.01) step(speed); }
  if (action) o.an.play(action);
  const N = loop ? Math.round(dur * FPS) : Math.round((dur + tail) * FPS), T = loop ? dur : N / FPS, extra = loop ? Math.round(blend * FPS) : 0, fr = []; const sub = T / N / SUB;
  const snap = () => J.names.map(n => { const b = o.m.bones[n]; return [b.quaternion.toArray(), b.position.toArray()]; });
  for (let i = 0; i <= N + extra; i++) { fr.push(snap()); for (let s = 0; s < SUB; s++) { o.an.update(sub, speed); o.sway.update(sub); } }
  const res = fr.slice(0, N + 1);
  if (loop) for (let i = 0; i <= extra && i <= N; i++) { const w = 1 - i / extra, src = fr[N + i]; if (!src) break; // the start is blended from what follows the end, so the loop closes
    const s = w * w * (3 - 2 * w); res[i] = res[i].map(([q, p], b) => [new THREE.Quaternion().fromArray(q).slerp(new THREE.Quaternion().fromArray(src[b][0]), s).toArray(), p.map((x, k) => x + (src[b][1][k] - x) * s)]); }
  if (loop) res[N] = res[0];
  const t = res.map((_, i) => +(i * T / N).toFixed(5)), ch = [];
  J.names.forEach((n, b) => { const q = res.map(f => f[b][0]), p = res.map(f => f[b][1]); for (let i = 1; i < q.length; i++) if (q[i].reduce((a, x, k) => a + x * q[i - 1][k], 0) < 0) q[i] = q[i].map(x => -x);
    const mv = (a, e) => a.some(x => x.some((y, k) => Math.abs(y - a[0][k]) > e)); if (mv(q, 1e-4) || Math.abs(q[0][3]) < 0.99999) ch.push({ b: n, p: 'rotation', v: q.map(x => x.map(y => +y.toFixed(5))) }); if (mv(p, 1e-4) && ['root', 'hips', 'belly'].includes(n)) ch.push({ b: n, p: 'translation', v: p.map(x => x.map(y => +y.toFixed(5))) }); });
  out[name] = { t, ch };
}
rec('idle', { dur: 3.3, loop: true, blend: 0.8 }); rec('walk', { speed: 1.5, loop: 'gait' }); rec('run', { speed: 5.4, loop: 'gait' });
rec('attack1', { action: 'bash', dur: 0.38, tail: 0.45 }); rec('attack2', { action: 'slam', dur: 0.55, tail: 0.5 }); rec('guard', { action: 'guard', dur: 0.5, tail: 0.4 }); rec('hit', { action: 'hit', dur: 0.36, tail: 0.45 }); rec('stomp', { action: 'stomp', dur: 0.8, tail: 0.5 });
rec('victory', { setLoop: 'victory', dur: 1.2, loop: true });
fs.writeFileSync('/tmp/w/out/anims.json', JSON.stringify(out)); for (const k in out) console.log(k, out[k].t.length, out[k].t.at(-1), out[k].ch.length);
