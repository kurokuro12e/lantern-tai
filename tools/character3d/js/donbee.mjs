// ドンベエ (kind 'iwao'): settings, motions and belly sway for the body in donbee.glb. No imports.
export const DONBEE = {
  // bone lengths measured from the model; the Animator only needs these
  P: { thigh: 0.154, shin: 0.144, foot: [0.13, 0.09, 0.2], torso: 0.37, neck: 0.06, headR: 0.4, handR: 0.11, upper: 0.236, fore: 0.150, shoulderW: 0.3, bodyW: 0.34, bodyD: 0.3 },
  scale: 1, height: 1.6,
  gait: { stride: 1.9, bounce: 1.1, waddle: 0.13, arm: 0.75, sway: 1.7, cadence: 0.86, heavy: 0.5 },
  idle: { wide: 0.05, knees: 0.16, head: [0.02, 0, -0.05], chest: [-0.04, 0, 0], armR: [-0.22, 0, -0.16], foreR: [-0.42, 0, 0], armL: [-0.22, 0, 0.16], foreL: [-0.42, 0, 0] },
};
// same names, lengths and hit moments as the shared ANIMS, posed for a round body under a wide straw hat
export const DONBEE_ANIMS = {
  bash: { dur: 0.38, keys: [
    [0, { armL: [0.5, 0, 0.45], foreL: [-1.0, 0, 0], armR: [0.4, 0, -0.5], chest: [-0.12, 0.45, 0], spine: [-0.18, 0.2, 0], rootRX: -0.16, rootY: -0.04, head: [0.15, -0.4, 0] }],
    [0.38, { armL: [-1.45, 0, -0.1], foreL: [-0.15, 0, 0], armR: [0.7, 0, -0.55], chest: [0.05, -0.5, 0], spine: [-0.22, -0.3, 0], rootRX: 0.34, rootY: 0.02, head: [-0.25, 0.5, 0], thighL: [-0.75, 0, 0.05], shinL: [0.35, 0, 0], thighR: [0.35, 0, -0.05] }],
    [0.62, { armL: [-1.35, 0, 0], foreL: [-0.2, 0, 0], armR: [0.45, 0, -0.45], chest: [0.05, -0.4, 0], spine: [-0.1, -0.2, 0], rootRX: 0.24, rootY: -0.03, head: [-0.15, 0.35, 0], thighL: [-0.5, 0, 0.05], shinL: [0.3, 0, 0], thighR: [0.2, 0, -0.05] }],
    [1, { armL: [-0.7, 0, 0.1], foreL: [-0.4, 0, 0], armR: [0, 0, -0.3], chest: [0, -0.12, 0], rootRX: 0.06 }]] },
  slam: { dur: 0.55, keys: [
    [0, { armR: [-1.3, 0, -0.55], armL: [-1.3, 0, 0.55], foreR: [-0.8, 0, 0], foreL: [-0.8, 0, 0], chest: [-0.15, 0, 0], thighL: [-0.35, 0, 0.12], thighR: [-0.35, 0, -0.12], shinL: [0.6, 0, 0], shinR: [0.6, 0, 0], rootY: -0.06 }],
    [0.38, { armR: [-2.25, 0, -0.75], armL: [-2.25, 0, 0.75], foreR: [-0.35, 0, 0], foreL: [-0.35, 0, 0], chest: [-0.3, 0, 0], spine: [-0.2, 0, 0], head: [-0.2, 0, 0], rootRX: -0.12, rootY: 0.2, thighL: [-0.5, 0, 0.15], thighR: [-0.5, 0, -0.15], shinL: [0.9, 0, 0], shinR: [0.9, 0, 0] }],
    [0.6, { armR: [-0.85, 0, 0.12], armL: [-0.85, 0, -0.12], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], chest: [0.32, 0, 0], spine: [0.22, 0, 0], head: [-0.4, 0, 0], rootRX: 0.3, rootY: -0.07, thighL: [-0.75, 0, 0.2], thighR: [-0.75, 0, -0.2], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.25, 0, 0], footR: [-0.25, 0, 0] }],
    [0.78, { armR: [-0.75, 0, 0.1], armL: [-0.75, 0, -0.1], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], chest: [0.24, 0, 0], spine: [0.15, 0, 0], head: [-0.3, 0, 0], rootRX: 0.22, rootY: -0.05, thighL: [-0.6, 0, 0.18], thighR: [-0.6, 0, -0.18], shinL: [0.6, 0, 0], shinR: [0.6, 0, 0], footL: [-0.2, 0, 0], footR: [-0.2, 0, 0] }],
    [1, { armR: [-0.4, 0, -0.1], armL: [-0.4, 0, 0.1], foreR: [-0.3, 0, 0], foreL: [-0.3, 0, 0], chest: [0.05, 0, 0], rootRX: 0.04 }]] },
  guard: { dur: 0.5, keys: [
    [0, { armL: [-0.9, 0, 0.1], foreL: [-0.9, 0, 0], armR: [-0.7, 0, -0.1], foreR: [-0.9, 0, 0], rootY: 0.02 }],
    [0.3, { armL: [-1.2, 0, -0.3], foreL: [-0.95, 0, 0], armR: [-1.05, 0, 0.25], foreR: [-1.05, 0, 0], spine: [-0.12, 0, 0], chest: [0.12, 0, 0], head: [0.16, 0, 0], thighL: [-0.42, 0, 0.26], thighR: [-0.42, 0, -0.26], shinL: [0.75, 0, 0], shinR: [0.75, 0, 0], footL: [-0.33, 0, -0.2], footR: [-0.33, 0, 0.2], rootY: -0.055, rootRX: 0.05 }],
    [1, { armL: [-1.15, 0, -0.28], foreL: [-1.0, 0, 0], armR: [-1.0, 0, 0.22], foreR: [-1.1, 0, 0], spine: [-0.1, 0, 0], chest: [0.1, 0, 0], head: [0.12, 0, 0], thighL: [-0.38, 0, 0.25], thighR: [-0.38, 0, -0.25], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.32, 0, -0.2], footR: [-0.32, 0, 0.2], rootY: -0.05, rootRX: 0.04 }]] },
  hit: { dur: 0.36, keys: [
    [0, { chest: [-0.2, 0.18, 0], spine: [-0.16, 0, 0.06], head: [-0.34, -0.2, 0.12], armL: [-0.55, 0, 0.75], armR: [-0.55, 0, -0.75], foreL: [-0.5, 0, 0], foreR: [-0.5, 0, 0], rootRX: -0.2, rootY: 0.01 }],
    [0.4, { chest: [-0.1, 0.1, 0], spine: [-0.08, 0, 0.03], head: [0.12, -0.1, 0.06], armL: [-0.35, 0, 0.5], armR: [-0.35, 0, -0.5], rootRX: -0.12, rootY: -0.04, thighR: [0.3, 0, -0.08], shinR: [0.25, 0, 0] }],
    [1, {}]] },
  stomp: { dur: 0.8, keys: [
    [0, { thighR: [-0.9, 0, -0.25], shinR: [1.0, 0, 0], armL: [-0.3, 0, 0.8], armR: [-0.3, 0, -0.8], rootRZ: 0.12 }],
    [0.4, { thighR: [-1.25, 0, -0.35], shinR: [1.2, 0, 0], armL: [-0.4, 0, 1.15], armR: [-0.4, 0, -1.15], foreL: [-0.4, 0, 0], foreR: [-0.4, 0, 0], rootY: 0.14, rootRZ: 0.24, rootRX: -0.12, head: [-0.12, 0, -0.12] }],
    [0.55, { thighL: [-0.5, 0, 0.28], thighR: [-0.5, 0, -0.28], shinL: [0.8, 0, 0], shinR: [0.8, 0, 0], footL: [-0.3, 0, -0.2], footR: [-0.3, 0, 0.2], armL: [-0.3, 0, 0.35], armR: [-0.3, 0, -0.35], rootY: -0.075, rootRX: 0.12, chest: [0.25, 0, 0], head: [-0.2, 0, 0] }],
    [0.75, { thighL: [-0.4, 0, 0.26], thighR: [-0.4, 0, -0.26], shinL: [0.65, 0, 0], shinR: [0.65, 0, 0], footL: [-0.25, 0, -0.2], footR: [-0.25, 0, 0.2], rootY: -0.05, rootRX: 0.08, chest: [0.15, 0, 0] }],
    [1, { rootY: 0 }]] },
  victory: { dur: 1.2, loop: true, keys: [
    [0, { armR: [-0.75, 0, 0.12], foreR: [-1.15, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.15, 0, 0], head: [-0.12, 0, 0.1], rootY: -0.02 }],
    [0.25, { armR: [-0.95, 0, -0.35], foreR: [-0.8, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.2, 0, 0], head: [-0.2, 0, -0.1], rootY: 0.05 }],
    [0.5, { armR: [-0.75, 0, 0.12], foreR: [-1.15, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.15, 0, 0], head: [-0.12, 0, 0.1], rootY: -0.02 }],
    [0.75, { armR: [-0.95, 0, -0.35], foreR: [-0.8, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.2, 0, 0], head: [-0.2, 0, -0.1], rootY: 0.05 }],
    [1, { armR: [-0.75, 0, 0.12], foreR: [-1.15, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.15, 0, 0], head: [-0.12, 0, 0.1], rootY: -0.02 }]] },
};
// soft belly: a damped weight hanging from the spine. Call after Animator.update(dt, speed).
export class BellySway {
  constructor(THREE, bones, amount = 1) {
    this.T = THREE; this.B = bones; this.k = amount; this.rest = bones.belly.position.clone();
    this.p = new THREE.Vector3(); this.q = null; this.v = new THREE.Vector3(); this.d = new THREE.Vector3(); this.pv = new THREE.Vector3(); this.a = new THREE.Vector3(); this.m = new THREE.Matrix4(); this.n = new THREE.Matrix4();
  }
  update(dt) {
    if (!(dt > 0)) return; dt = Math.min(dt, 0.05);
    const { root, hips, spine, belly } = this.B;
    root.updateMatrix(); hips.updateMatrix(); spine.updateMatrix();
    this.m.copy(root.matrix).multiply(hips.matrix).multiply(spine.matrix);
    this.p.copy(this.rest).applyMatrix4(this.m);
    if (!this.q) { this.q = this.p.clone(); return; }
    this.a.copy(this.p).sub(this.q).divideScalar(dt); this.q.copy(this.p);      // speed of the anchor
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps, K = 260, D = 13;
    const jx = (this.a.x - this.pv.x), jy = (this.a.y - this.pv.y), jz = (this.a.z - this.pv.z); this.pv.copy(this.a);
    this.v.x -= jx * 0.55; this.v.y -= jy * 0.75; this.v.z -= jz * 0.45;            // the weight stays behind when the body changes speed
    for (let i = 0; i < steps; i++) { this.v.addScaledVector(this.d, -K * h).multiplyScalar(Math.exp(-D * h)); this.d.addScaledVector(this.v, h); }
    const lim = 0.075; this.d.clampLength(0, lim);
    this.n.copy(this.m).invert(); const e = this.a2 || (this.a2 = new this.T.Vector3()); e.copy(this.d).multiplyScalar(this.k).transformDirection(this.n).multiplyScalar(this.d.length() * this.k);
    belly.position.copy(this.rest).add(e);
    belly.rotation.set(-e.y * 2.6, e.x * 2.2, -e.x * 1.5);
  }
}
