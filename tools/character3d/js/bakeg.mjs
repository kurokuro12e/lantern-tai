import fs from 'fs'; import { load, make, THREE, LB } from './load.mjs';
const [,, who, rig, outp] = process.argv, spec = LB.CHARACTERS[who], body = LB.bodyFromGLTF((await import('./load.mjs')).ctx, await load(rig)); console.log(who, 'top', body.top.toFixed(3), 'map', !!body.map, 'joints', body.joints.length);
const names = body.joints.map(j => j.name), out = {}, FPS = 30, SUB = 4;
function rec(name, { speed = 0, warm = 2, dur, action, tail = 0, gait, loop, blend = 0.25, setLoop }) {
  const o = make(body, spec), dt = 1 / FPS / SUB, step = d => { o.an.update(d, speed); o.so.update(d); }; if (setLoop) o.an.setLoop(setLoop);
  for (let i = 0; i < warm * FPS * SUB; i++) step(dt);
  if (gait) { const L = (spec.P.thigh + spec.P.shin) * (spec.scale || 1); dur = 1 / Math.min(5.5, (spec.gait.cadence ?? 1) * 1.07 * Math.sqrt(speed / L)); let k = 0; while (o.an.ph > 0.012 && k++ < 9e3) step(dt / 2); }
  if (action) o.an.play(action);
  const N = loop ? Math.max(8, Math.round(dur * FPS)) : Math.round((dur + tail) * FPS), T = loop ? dur : N / FPS, ex = loop ? Math.min(N, Math.round(blend * FPS)) : 0, sub = T / N / SUB, fr = [];
  for (let i = 0; i <= N + ex; i++) { fr.push(names.map(n => { const b = o.m.bones[n]; return [b.quaternion.toArray(), b.position.toArray()]; })); for (let s = 0; s < SUB; s++) step(sub); }
  const res = fr.slice(0, N + 1);
  if (loop) { for (let i = 0; i <= ex; i++) { const w = 1 - i / ex, src = fr[N + i], s = w * w * (3 - 2 * w); res[i] = res[i].map(([q, p], b) => [new THREE.Quaternion().fromArray(q).slerp(new THREE.Quaternion().fromArray(src[b][0]), s).toArray(), p.map((x, k) => x + (src[b][1][k] - x) * s)]); } res[N] = res[0]; }
  const ch = []; names.forEach((n, b) => { const q = res.map(f => f[b][0].slice()), p = res.map(f => f[b][1]); for (let i = 1; i < q.length; i++) if (q[i].reduce((a, x, k) => a + x * q[i - 1][k], 0) < 0) q[i] = q[i].map(x => -x);
    const mv = (a, e) => a.some(x => x.some((y, k) => Math.abs(y - a[0][k]) > e)), r5 = x => x.map(y => +y.toFixed(5)); if (mv(q, 1e-4) || Math.abs(q[0][3]) < 0.99999) ch.push({ b: n, p: 'rotation', v: q.map(r5) }); if (mv(p, 1e-4)) ch.push({ b: n, p: 'translation', v: p.map(r5) }); });
  if (ch.some(c => c.v.some(x => x.some(y => !Number.isFinite(y))))) throw new Error('NaN in ' + name);
  out[name] = { t: res.map((_, i) => +(i * T / N).toFixed(5)), ch };
}
for (const [n, o] of Object.entries(spec.clips)) rec(n, o.action && !o.dur ? { ...o, dur: (spec.anims[o.action] || (await import('./load.mjs')).ANIMS[o.action]).dur, tail: o.tail ?? 0.45 } : o.setLoop && !o.dur ? { ...o, dur: spec.anims[o.setLoop].dur, loop: true } : o);
fs.writeFileSync(outp, JSON.stringify(out)); console.log(Object.entries(out).map(([k, v]) => k + ' ' + v.t.at(-1)).join(', '));
