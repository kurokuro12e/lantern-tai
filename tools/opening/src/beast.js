// ヨイヅキ on all fours: a galloping gait of his own. Every planted paw stays nailed to one point of the ground;
// the body, spine, head and tails are carried by the stride, and the limbs are solved to reach the paws.
import * as THREE from 'three';
import { SoftParts } from './bodies.js'; import { clamp, lerp } from './rig.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, X = V(1, 0, 0), sm = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const rx = a => new THREE.Quaternion().setFromAxisAngle(X, a);
function basis(d, n) { const y = d.clone().normalize(), x = n.clone().addScaledVector(y, -n.dot(y)).normalize(), z = x.clone().cross(y); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); }
// cubic with given end speeds (per unit of u)
const herm = (a, b, va, vb, u) => { const u2 = u * u, u3 = u2 * u; return a * (2 * u3 - 3 * u2 + 1) + va * (u3 - 2 * u2 + u) + b * (-2 * u3 + 3 * u2) + vb * (u3 - u2); };
// phase of touch-down, share of the stride on the ground, side, front?, reach forward of the joint at touch-down
export const GAIT = { hl: [.00, .24, 1, 0], hr: [.10, .24, -1, 0], fl: [.46, .19, 1, 1], fr: [.57, .19, -1, 1] };
export class Beast {
  // a: Actor of the fox. o: v (m/s), T (seconds a stride), top (height of the ground), z0
  constructor(a, o = {}) {
    Object.assign(this, { a, v: 7.2, T: .46, top: 0, ph: 0, x: 0, leap: null, width: .10 }, o); const B = this.B = a.B, an = a.an; this.an = an; an.soft || (an.soft = new SoftParts({ THREE }, an.m, an)); this.pos = V(this.x, 0, o.z0 || 0); this.t = 0;
    this.r = {}; for (const n of ['armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'toeL', 'toeR']) this.r[n] = B[n].position.clone(); this.rot = {};
    an.update = (dt, s) => this.update(dt); this.feet = {}; this.w = 1; an.speed = this.v;
  }
  // where the body is at stride phase p (0..1): height of the pelvis, pitch of the trunk, curl of the spine
  body(p) {
    const c = Math.cos(TAU * (p - .92)), c2 = Math.cos(2 * TAU * (p - .93)), rock = Math.cos(TAU * (p - .62)); // c: +1 gathered, -1 stretched out
    return { y: .575 + .035 * c2 + .020 * c + .035 * rock, pitch: 1.27 + .24 * rock + .05 * c, curl: c * 1.25, rock };
  }
  paw(k, p, ph) {         // world place of one paw, and how it is held. p: phase of the stride, body at this.pos
    const [td, du, sd, front] = GAIT[k], u = (p - td + 2) % 1, S = this.v * this.T, half = S * du * .5, off = front ? .44 : .06, x = this.x + sd * (front ? this.width : this.width * 1.15);
    if (u < du) { const q = u / du, roll = sm(seg(q, .45, 1)); return { x, y: 0, z: this.pos.z + off + half - S * u, plant: 1, q, roll }; }
    const q = (u - du) / (1 - du), k0 = -S * (1 - du), z = herm(off - half, off + half, k0 * .42, k0 * .30, q) , up = front ? .34 * Math.pow(Math.sin(Math.PI * Math.pow(q, .80)), 1.15) : .30 * Math.pow(Math.sin(Math.PI * Math.pow(q, .72)), 1.1);
    return { x: this.x + sd * lerp(front ? this.width : this.width * 1.15, front ? .16 : .20, Math.sin(Math.PI * q)), y: up, z: this.pos.z + z, plant: 0, q, roll: 1 - q };
  }
  limb(up, lo, target, bend, n) {   // two bones to a point; bend: which way the joint goes
    const B = this.B, U = B[up], L = B[lo], P = U.parent; P.updateWorldMatrix(true, false); const A = U.getWorldPosition(V()), v1 = this.r[lo], v2 = this.r[up.replace('thigh', 'foot').replace('arm', 'hand')], a = v1.length(), b = v2.length(), d = V().subVectors(target, A); const D = clamp(d.length(), .08, (a + b) * .995); d.normalize();
    const ca = (a * a + D * D - b * b) / (2 * a * D), h = a * Math.sqrt(Math.max(0, 1 - ca * ca)), side = V().crossVectors(n, d).multiplyScalar(bend).normalize(), K = A.clone().addScaledVector(d, a * ca).addScaledVector(side, h), T = A.clone().addScaledVector(d, D);
    const q1 = basis(K.clone().sub(A), n).multiply(basis(v1, X).invert()), q2 = basis(T.sub(K), n).multiply(basis(v2, X).invert()); const pq = P.getWorldQuaternion(new THREE.Quaternion()); U.quaternion.copy(pq.invert().multiply(q1)); L.quaternion.copy(q1.clone().invert().multiply(q2)); return q2;
  }
  settle(n = 90) { const z = this.pos.z, ph = this.ph; this.ph = (ph - n / 60 / this.T % 1 + 2) % 1; for (let i = 0; i < n; i++) this.update(1 / 60); this.pos.z = z; this.ph = ph; return this; }
  // the long leap: stretched out like an arrow, then gathered to meet the next roof
  jump(o = {}) { const L = this.L = { t: 0, vy: 3.6, g: 7.2, v: this.v * .92, air: 1.0, from: this.Q, z: this.pos.z, ...o }; L.rel = Object.fromEntries(Object.entries(this.Q.paws).map(([k, p]) => [k, { x: p.x - this.pos.x, y: p.y, z: p.z - this.pos.z, a: p.a_ ?? 0 }])); this.pose_ = (b, dt) => this.fly(dt); }
  fly(dt) {
    const L = this.L, F = L.from; L.t += dt; const u = L.t / L.air, mix = sm(L.t / .16), key = (...K) => { let i = 0; while (i < K.length - 2 && u > K[i + 1][0]) i++; const [a, x] = K[i], [b, y] = K[i + 1]; return lerp(x, y, sm((u - a) / (b - a))); }; this.pos.z += L.v * dt; const base = Math.max(L.floor ?? -99, L.vy * L.t - .5 * L.g * L.t * L.t);
    const tgt = { y: .66, pitch: key([0, .92], [.35, 1.12], [.75, 1.42], [1, 1.52]), curl: key([0, -1.2], [.45, -1.0], [.8, .25], [1, .5]), look: key([0, -.62], [.5, -.40], [1, -.10]) }, q = k => lerp(F[k] ?? tgt[k], tgt[k], mix), paws = {};
    for (const k in GAIT) { const [, , sd, front] = GAIT[k], lag = sd > 0 ? 0 : .06, r = front ? [key([0, .92], [.4, 1.02], [.8 + lag, .86], [1, .74]), key([0, .52], [.35, .66], [.8 + lag, .22], [1, -.02]), key([0, -.75], [.4, -1.15], [1, -1.1])] : [key([0, -.72], [.4, -.86], [.75 + lag, -.46], [1, .10]), key([0, .20], [.4, .52 + lag], [.75 + lag, .48], [1, .34]), key([0, 1.3], [.4, 1.65], [1, .9])], g = L.rel[k]; const w = V(this.pos.x + lerp(g.x, sd * (front ? .15 : .13), mix), this.top + base + lerp(g.y, r[1], mix), this.pos.z + lerp(g.z, r[0], mix)); paws[k] = { w, x: 0, y: 0, z: 0, plant: 0, q: .5, roll: 0, a: lerp(g.a, r[2], mix) }; }
    return { y: q('y'), pitch: q('pitch'), curl: q('curl'), look: lerp(-.42, tgt.look, mix), base, paws, nod: 1 - mix, tail: lerp(1, 1.12, mix), wave: lerp(1, .8, mix) };
  }
  update(dt) {
    this.t += dt; const an = this.an, B = this.B, g = this.a.g; an.t += dt; an.speed = this.v; let Q = this.pose_ ? this.pose_(this, dt) : null;
    if (!Q) { this.ph = (this.ph + dt / this.T) % 1; this.pos.z += this.v * dt; const b = this.body(this.ph); Q = { ...b, paws: Object.fromEntries(Object.keys(GAIT).map(k => [k, this.paw(k, this.ph)])), head: 0, base: 0 }; }
    this.Q = Q; g.position.set(this.pos.x, this.top + (Q.base || 0), this.pos.z); g.rotation.set(0, Q.yaw || 0, 0);
    // trunk
    B.root.position.set(0, 0, 0); B.root.rotation.set(0, 0, 0); B.hips.position.set(0, Q.y, 0); const c = Q.curl; B.hips.rotation.set(Q.pitch - .18 * c, 0, (Q.roll || 0)); B.spine.rotation.set(.20 * c - .02, 0, 0); B.chest.rotation.set(.22 * c - .06, 0, -(Q.roll || 0) * .6);
    // the head stays level and looks where he is going; it dips a little after the front paws land
    const tp = Q.pitch - .18 * c + .20 * c - .02 + .22 * c - .06, want = (Q.look ?? -.42) + .06 * Math.cos(TAU * (this.ph - .72)) * (Q.nod ?? 1), n = want - tp; B.neck.rotation.set(n * .50, 0, 0); B.head.rotation.set(n * .50, 0, 0);
    B.earL.rotation.set(-.35 - .10 * c, 0, 0); B.earR.rotation.set(-.35 - .10 * c, 0, 0); B.tail.rotation.set(0, 0, 0); B.tailTip.rotation.set(0, 0, 0);
    // limbs
    const N = V(1, 0, 0).applyQuaternion(g.quaternion); for (const k in GAIT) {
      const [, , sd, front] = GAIT[k], s = sd > 0 ? 'L' : 'R', p = Q.paws[k], pt = V(p.x, this.top + p.y, p.z); if (p.w) pt.copy(p.w);
      if (front) { const a = p.a ?? (p.plant ? lerp(-1.30, .15, Math.pow(p.roll, 1.3)) : p.q < .5 ? lerp(.15, .75, sm(p.q / .5)) : lerp(.75, -1.30, sm((p.q - .5) / .5))); p.a_ = a; const hq = g.quaternion.clone().multiply(rx(a)), wr = pt.clone().sub(V(sd * .0, -.125, .0).applyQuaternion(hq)).add(V(0, p.plant ? .035 * (1 - p.roll) : .02, 0)); const lq = this.limb('arm' + s, 'fore' + s, wr, 1, N.clone().add(V(0, .0, -.18 * sd)).normalize()); B['hand' + s].quaternion.copy(lq.invert().multiply(hq)); }
      else { const a = p.a ?? (p.plant ? lerp(.30, 1.15, p.roll) : p.q < .4 ? lerp(1.15, 1.35, sm(p.q / .4)) : lerp(1.35, .30, sm((p.q - .4) / .6))); p.a_ = a; const hq = g.quaternion.clone().multiply(rx(a)), ank = pt.clone().add(V(0, .034, 0)).sub(this.r['toe' + s].clone().setX(0).applyQuaternion(hq)); const lq = this.limb('thigh' + s, 'shin' + s, ank, -1, N.clone().add(V(0, 0, .10 * sd)).normalize()); B['foot' + s].quaternion.copy(lq.invert().multiply(hq)); B['toe' + s].rotation.set(p.plant ? -a * .9 : -a * .25, 0, 0); }
    }
    const P = an.pose; for (const k in P) delete P[k]; P.tails = [.25, .04]; an.soft.update(dt);
    // the nine tails stream behind him: a wave starts at the root on every stride and runs out to the tips
    for (let k = 1; k <= 9; k++) for (let i = 1; i <= 3; i++) { const b = B[`t${k}_${i}`], w = Math.sin(TAU * (this.ph - .15 - i * .13 - (k * .37 % 1) * .16)), up = ([-.74, -.52, -.12][i - 1] - ({ 1: .30, 5: .42, 6: .30 }[k] || 0) * (i < 3)) * (Q.tail ?? 1) + [.10, .16, .22][i - 1] * w * (Q.wave ?? 1); const pq = b.parent.getWorldQuaternion(new THREE.Quaternion()), ax = N.clone().applyQuaternion(pq.invert()); b.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(ax, up)); b.updateWorldMatrix(false, false); }
  }
}
