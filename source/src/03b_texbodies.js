// ===== textured characters made from the user's own pictures (loaded from .glb with their painted texture) =====
// Textured characters made from the user's own pictures: loader, model builder and soft-part motion.
// No imports: pass the game's own objects in ctx = { THREE, toonGradient, samplePose }.
// Joint names are the game's (BONES in 03_rig.js) with no rest rotation, so the game's Animator drives them as they are.

// ---- 1. file -> body (geometry, texture and joints). Unlike loadBodies this keeps the uv and the picture.
function bodyFromGLTF(ctx, gltf) {
  const { THREE } = ctx; gltf.scene.updateMatrixWorld(true);
  let sm = null; gltf.scene.traverse(o => { if (o.isSkinnedMesh && !sm) sm = o; });
  if (!sm) throw new Error('no skinned mesh');
  const g = sm.geometry, n = g.attributes.position.count, sk = sm.skeleton, v = new THREE.Vector3();
  const M = new THREE.Matrix4().multiplyMatrices(sk.bones[0].matrixWorld, sk.boneInverses[0]).multiply(sm.bindMatrix), nm = new THREE.Matrix3().getNormalMatrix(M);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), J = new Uint8Array(n * 4), W = new Float32Array(n * 4);
  const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ja = g.attributes.skinIndex, wa = g.attributes.skinWeight;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pa, i).applyMatrix4(M); P.set([v.x, v.y, v.z], i * 3); v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3);
    U[i * 2] = ua.getX(i); U[i * 2 + 1] = ua.getY(i); let s = 0; for (let k = 0; k < 4; k++) { J[i * 4 + k] = ja.getComponent(i, k); s += W[i * 4 + k] = wa.getComponent(i, k); } for (let k = 0; k < 4; k++) W[i * 4 + k] /= s || 1;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(J, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1)); geo.computeBoundingSphere(); geo.userData.shared = true;
  const idx = new Map(sk.bones.map((b, i) => [b, i])), wp = sk.bones.map(b => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
  const joints = sk.bones.map((b, i) => { const p = idx.has(b.parent) ? idx.get(b.parent) : -1; return { name: b.name, parent: p, pos: wp[i].clone().sub(p >= 0 ? wp[p] : new THREE.Vector3()) }; });
  const m0 = Array.isArray(sm.material) ? sm.material[0] : sm.material, map = m0.map; if (map) { map.anisotropy = 2; map.userData.shared = true; }
  let top = 0; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  return { geo, map, joints, top };
}

// ---- 2. body -> the same kind of object buildModel() returns. Geometry and texture are shared between copies.
function buildTexturedModel(ctx, body, spec) {
  const { THREE } = ctx, bones = body.joints.map(j => { const b = new THREE.Bone(); b.name = j.name; b.position.copy(j.pos); return b; });
  body.joints.forEach((j, i) => { if (j.parent >= 0) bones[j.parent].add(bones[i]); });
  const skeleton = new THREE.Skeleton(bones), mat = new THREE.MeshToonMaterial({ map: body.map, gradientMap: ctx.toonGradient() }); mat.emissive = new THREE.Color(0);
  const mesh = new THREE.SkinnedMesh(body.geo, mat); mesh.add(bones[0]); mesh.bind(skeleton); mesh.frustumCulled = false;
  const w = (spec.outline ?? 0.012), om = new THREE.MeshBasicMaterial({ color: 0x14101f, side: THREE.BackSide }); om.customProgramCacheKey = () => 'texoutline' + w;
  om.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(objectNormal) * ${w.toFixed(4)};`); };
  const outline = new THREE.SkinnedMesh(body.geo, om); outline.bind(skeleton, mesh.bindMatrix); outline.frustumCulled = false;
  const group = new THREE.Group(), scale = spec.scale || 1; group.add(mesh, outline); group.scale.setScalar(scale);
  const B = {}; bones.forEach(b => B[b.name] = b);
  return { group, mesh, outline, bones: B, P: spec.P, mat, lean: spec.lean || 0, gait: spec.gait, idle: spec.idle, height: (spec.height || body.top) * scale, anims: spec.anims, spec };
}

// ---- 3. soft parts: belly, tongue, hair, sleeves, tails. Call right after animator.update(dt, speed), with the same dt.
// Every chain hangs from its parent bone. It trails when the body speeds up, turns or stops, and the later links move later.
// Poses in spec.anims may also name these bones (e.g. tongue1); that pose is added under the sway.
class SoftParts {
  constructor(ctx, model, animator) {
    const T = ctx.THREE; this.m = model; this.an = animator; this.t = Math.random() * 20; this.first = true; this.v = new T.Vector3(); this.pyaw = null; this.pspd = 0;
    this.M = new T.Matrix4(); const s = model.spec.soft || {}, B = model.bones;
    this.chains = (s.chains || []).map(c => ({ c, bones: c.bones.map(n => B[n]), par: this.path(B[c.bones[0]].parent), at: B[c.bones[0]].position, prev: new T.Vector3(), pv: new T.Vector3(), s: c.bones.map(() => [0, 0, 0, 0]), len: c.bones.map(n => B[n].position.clone()) }));
    this.belly = s.belly && { c: s.belly, b: B[s.belly.bone], rest: B[s.belly.bone].position.clone(), par: this.path(B[s.belly.bone].parent), prev: new T.Vector3(), pv: new T.Vector3(), d: new T.Vector3(), dv: new T.Vector3() };
  }
  path(b) { const r = []; while (b && b.isBone) { r.unshift(b); b = b.parent; } return r; }
  anchor(par, at, out) { this.M.identity(); for (const b of par) { b.updateMatrix(); this.M.multiply(b.matrix); } return out.copy(at).applyMatrix4(this.M); }
  kick(o, dt) { // change of speed of the anchor point since the last frame, in body space
    const p = this.anchor(o.par, o.rest || o.at, this.v); if (this.first) { o.prev.copy(p); return [0, 0, 0]; }
    const x = (p.x - o.prev.x) / dt, y = (p.y - o.prev.y) / dt, z = (p.z - o.prev.z) / dt; o.prev.copy(p);
    const lim = a => Math.max(-3, Math.min(3, a)), j = [lim(x - o.pv.x), lim(y - o.pv.y), lim(z - o.pv.z)]; o.pv.set(x, y, z); return j;
  }
  update(dt) {
    if (!(dt > 0)) return; dt = Math.min(dt, 0.05); this.t += dt;
    const an = this.an, g = this.m.group, sc = g.scale.x || 1, spd = (an.speed || 0) / sc, yaw = g.rotation.y; let dy = this.pyaw === null ? 0 : yaw - this.pyaw; this.pyaw = yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); dy = Math.max(-0.35, Math.min(0.35, dy));
    const ds = this.first ? 0 : Math.max(-1.5, Math.min(1.5, spd - this.pspd)); this.pspd = spd; const pose = an.pose || {}, n = Math.ceil(dt / 0.011), h = dt / n;
    for (const o of this.chains) {
      const c = o.c, j = this.kick(o, dt), back = c.dir === 'back', K0 = c.stiff ?? 70, D0 = c.damp ?? 7, G = c.gain ?? 1, w = c.wave || {}, drag = Math.min(1.2, spd * (c.drag ?? 0.06)), L = c.limit ?? 0.7;
      // a: up and down or front and back swing, b: sideways. dir: hanging (none), 'back', or [x, y] for a part that points out of the back that way, like a fan of tails
      const fan = Array.isArray(c.dir) ? c.dir : null, fx = fan ? fan[0] : 0, fy = fan ? fan[1] : 0, pv = c.pose && pose[c.pose] || [0, 0], nb = o.bones.length;
      const ka = fan ? ((j[2] + ds) * 0.5 - dy * fx * 4) * G : (back ? j[1] * -0.5 : (j[2] + ds) * 0.55) * G;
      const kb = fan ? (j[0] * fy - j[1] * fx) * 0.45 * G : (back ? j[0] * 0.5 : j[0] * -0.55) * G - dy * (c.turn ?? 1) * (back ? 5 : 2.2);
      const ta = back ? drag * (c.lift ?? 0.5) : drag;
      const st = c.stretch && pose[c.stretch] ? 1 + pose[c.stretch][0] : 1; // a pose can make a chain longer, e.g. the tongue in an attack
      // level: how much a hanging part keeps pointing at the ground when the arm or the head it hangs from tilts (0 to 1)
      const lev = [[0, 0], [0, 0], [0, 0]]; if (c.level) { const m = this.M.elements, la = Math.max(-1.9, Math.min(1.9, Math.atan2(m[9], m[5]))) * c.level, lb = -Math.asin(Math.max(-1, Math.min(1, m[1]))) * c.level; if (nb > 1) { lev[0] = [la * 0.62, lb * 0.62]; lev[1] = [la * 0.38, lb * 0.38]; } else lev[0] = [la, lb]; }
      o.bones.forEach((b, i) => {
        if (c.stretch && i) b.position.copy(o.len[i]).multiplyScalar(st);
        const s = o.s[i], f = i / Math.max(1, o.bones.length - 1), K = K0 * (1 - 0.55 * f), D = D0 * (1 - 0.25 * f), pa = i ? o.s[i - 1][0] : 0, pb = i ? o.s[i - 1][2] : 0, tA = ta / o.bones.length * 1.6 + pa * 0.45, tB = pb * 0.45;
        s[1] += ka * (1 + f); s[3] += kb * (1 + f);
        for (let k = 0; k < n; k++) { s[1] += ((tA - s[0]) * K - s[1] * D) * h; s[0] += s[1] * h; s[3] += ((tB - s[2]) * K - s[3] * D) * h; s[2] += s[3] * h; }
        s[0] = Math.max(-L, Math.min(L, s[0])); s[2] = Math.max(-L, Math.min(L, s[2]));
        const ph = this.t * (w.speed ?? 1.8) + (w.phase || 0) - i * (w.lag ?? 0.7), r = pose[b.name] || [0, 0, 0], a = s[0] + (w.pitch || 0) * Math.sin(ph) * (0.6 + 0.6 * f), e = s[2] + (w.side || 0) * Math.sin(ph * 0.83 + 1.1) * (0.6 + 0.6 * f);
        const lv = i < 2 ? lev[i] : lev[2];
        if (fan) { const q = a + pv[0] / nb * (0.7 + 0.6 * f); b.rotation.set(-q * fy, q * fx, e + pv[1] / nb * (fx < 0 ? -1 : 1)); }
        else if (back) b.rotation.set(r[0] + a, r[1] + e, r[2]); else b.rotation.set(r[0] + a + lv[0], r[1], r[2] + e + lv[1]);
      });
    }
    const o = this.belly; if (o) {
      const c = o.c, j = this.kick(o, dt), K = c.stiff ?? 260, D = c.damp ?? 13; o.dv.x -= j[0] * 0.55; o.dv.y -= j[1] * 0.75; o.dv.z -= (j[2] + ds * 0.4) * 0.45; o.dv.x -= dy * 1.5;
      for (let k = 0; k < n; k++) { o.dv.addScaledVector(o.d, -K * h).multiplyScalar(Math.exp(-D * h)); o.d.addScaledVector(o.dv, h); } o.d.clampLength(0, c.limit ?? 0.075);
      o.b.position.copy(o.rest).add(o.d); o.b.rotation.set(-o.d.y * 2.6, o.d.x * 2.2, -o.d.x * 1.5);
    }
    this.first = false;
  }
}

// ---- 4. the characters: sizes, stance, own motions (same names, lengths and hit moments as the shared ANIMS) and soft parts
const DONBEE = {
  // bone lengths measured from the model; the Animator only needs these
  P: { thigh: 0.154, shin: 0.144, foot: [0.13, 0.09, 0.2], torso: 0.37, neck: 0.06, headR: 0.4, handR: 0.11, upper: 0.236, fore: 0.150, shoulderW: 0.3, bodyW: 0.34, bodyD: 0.3 },
  scale: 1, height: 1.6,
  gait: { stride: 1.9, bounce: 1.1, waddle: 0.13, arm: 0.75, sway: 1.7, cadence: 0.86, heavy: 0.5 },
  soft: { belly: { bone: 'belly', stiff: 260, damp: 13, limit: 0.075 } },
  idle: { wide: 0.05, knees: 0.16, head: [0.02, 0, -0.05], chest: [-0.04, 0, 0], armR: [-0.22, 0, -0.16], foreR: [-0.42, 0, 0], armL: [-0.22, 0, 0.16], foreL: [-0.42, 0, 0] },
};
// same names, lengths and hit moments as the shared ANIMS, posed for a round body under a wide straw hat
const DONBEE_ANIMS = {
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
// torn lantern: springy small steps, the paper body bends like an accordion, the tongue is the weapon
const LANTERN = {
  P: { thigh: 0.127, shin: 0.182, foot: [0.09, 0.05, 0.12], torso: 0.5, neck: 0.1, headR: 0.2, handR: 0.07, upper: 0.13, fore: 0.17, shoulderW: 0.27, bodyW: 0.28, bodyD: 0.28 },
  scale: 1, height: 1.5, outline: 0.009,
  gait: { cadence: 1.15, bounce: 1.8, waddle: 0.1, arm: 0.9, sway: 1.5 },
  idle: { knees: 0.35, wide: 0.06, head: [0, 0, 0], chest: [0.04, 0, 0], armR: [-0.35, 0, -0.1], foreR: [-0.6, 0, 0], armL: [-0.35, 0, 0.1], foreL: [-0.6, 0, 0] },
  clips: { idle: { dur: 3.3, loop: true, blend: 0.8 }, walk: { speed: 1.4, gait: true, loop: true }, run: { speed: 3.8, gait: true, loop: true }, windup: { setLoop: 'windup' }, attack: { action: 'lunge' }, spit: { action: 'throw' }, hit: { action: 'hit' }, stun: { setLoop: 'stun' } },
  soft: { chains: [
    { bones: ['tongue1', 'tongue2', 'tongue3', 'tongue4'], stretch: 'tongueLen', stiff: 60, damp: 5.5, gain: 1.1, drag: -0.03, limit: 0.55, wave: { pitch: 0.05, side: 0.10, speed: 2.4, lag: 0.8 } },
    { bones: ['handle'], stiff: 95, damp: 4.5, gain: 1.5, drag: 0.05, limit: 0.7 },
    { bones: ['tassel1', 'tassel2'], stiff: 55, damp: 4, gain: 1.4, drag: 0.1, limit: 1.0, wave: { side: 0.05, speed: 1.6 } } ] },
};
const T4 = (a, b, c, d) => ({ tongue1: [a, 0, 0], tongue2: [b, 0, 0], tongue3: [c, 0, 0], tongue4: [d, 0, 0] });
const LANTERN_ANIMS = {
  // leans back with the tongue rolled up, trembling
  windup: { dur: 0.5, loop: true, keys: [
    [0, { rootRX: -0.2, rootY: -0.04, spine: [-0.12, 0, 0.03], chest: [-0.14, 0, 0.03], armL: [-0.3, 0, 0.9], armR: [-0.3, 0, -0.9], foreL: [-1.1, 0, 0], foreR: [-1.1, 0, 0], thighL: [-0.35, 0, 0.1], thighR: [-0.35, 0, -0.1], shinL: [0.9, 0, 0], shinR: [0.9, 0, 0], footL: [-0.35, 0, 0], footR: [-0.35, 0, 0], ...T4(-0.5, -0.8, -1.0, -1.0) }],
    [0.5, { rootRX: -0.23, rootY: -0.055, spine: [-0.13, 0, -0.03], chest: [-0.16, 0, -0.03], armL: [-0.35, 0, 1.0], armR: [-0.35, 0, -1.0], foreL: [-1.2, 0, 0], foreR: [-1.2, 0, 0], thighL: [-0.38, 0, 0.1], thighR: [-0.38, 0, -0.1], shinL: [0.98, 0, 0], shinR: [0.98, 0, 0], footL: [-0.38, 0, 0], footR: [-0.38, 0, 0], ...T4(-0.55, -0.9, -1.1, -1.1) }],
    [1, { rootRX: -0.2, rootY: -0.04, spine: [-0.12, 0, 0.03], chest: [-0.14, 0, 0.03], armL: [-0.3, 0, 0.9], armR: [-0.3, 0, -0.9], foreL: [-1.1, 0, 0], foreR: [-1.1, 0, 0], thighL: [-0.35, 0, 0.1], thighR: [-0.35, 0, -0.1], shinL: [0.9, 0, 0], shinR: [0.9, 0, 0], footL: [-0.35, 0, 0], footR: [-0.35, 0, 0], ...T4(-0.5, -0.8, -1.0, -1.0) }]] },
  // tongue lash: the hit lands at 0.35 of the way
  lunge: { dur: 0.45, keys: [
    [0, { tongueLen: [0, 0, 0], rootRX: -0.15, chest: [-0.1, 0.15, 0], ...T4(-0.4, -0.7, -0.9, -0.9), armL: [0.2, 0, 0.7], armR: [0.2, 0, -0.7] }],
    [0.35, { rootRX: 0.16, rootY: 0.03, spine: [0.05, 0, 0], chest: [0.03, -0.1, 0], ...T4(-1.62, -0.1, 0.05, 0.05), tongueLen: [1.5, 0, 0], armL: [0.7, 0, 0.9], armR: [0.7, 0, -0.9], thighL: [-0.7, 0, 0], shinL: [0.4, 0, 0], thighR: [0.4, 0, 0] }],
    [0.6, { rootRX: 0.16, spine: [0.05, 0, 0], chest: [0.03, -0.05, 0], ...T4(-1.4, 0.1, 0.25, 0.3), tongueLen: [1.0, 0, 0], armL: [0.5, 0, 0.8], armR: [0.5, 0, -0.8], thighL: [-0.5, 0, 0], shinL: [0.35, 0, 0], thighR: [0.3, 0, 0] }],
    [1, { rootRX: 0.05, ...T4(-0.3, 0.1, 0.1, 0), tongueLen: [0, 0, 0] }]] },
  // spits a flame: puffs up, then leans in with the tongue flicked aside
  throw: { dur: 0.45, keys: [
    [0, { rootRX: -0.2, chest: [-0.15, 0, 0], ...T4(-0.3, -0.5, -0.6, -0.6) }],
    [0.4, { rootRX: 0.26, chest: [0.12, 0, 0], tongue1: [-0.35, 0, 0.45], tongue2: [-0.1, 0, 0.4], tongue3: [0, 0, 0.3], tongue4: [0, 0, 0.3], armL: [0.5, 0, 0.8], armR: [0.5, 0, -0.8] }],
    [1, { rootRX: 0.03 }]] },
  hit: { dur: 0.34, keys: [
    [0, { rootRX: -0.32, spine: [-0.14, 0, 0.1], chest: [-0.22, 0.2, 0.1], armL: [-0.7, 0, 0.9], armR: [-0.7, 0, -0.9], ...T4(-0.7, -0.4, -0.2, 0) }],
    [0.45, { rootRX: -0.12, spine: [0.05, 0, -0.06], chest: [0.08, 0.05, -0.08], armL: [-0.4, 0, 0.5], armR: [-0.4, 0, -0.5] }],
    [1, {}]] },
  stun: { dur: 1.1, loop: true, keys: [
    [0, { spine: [0.14, 0, 0.1], chest: [0.2, 0, 0.14], rootY: -0.05, armL: [0.3, 0, 0], armR: [0.3, 0, 0] }],
    [0.5, { spine: [0.14, 0, -0.1], chest: [0.2, 0, -0.14], rootY: -0.06, armL: [0.3, 0, 0], armR: [0.3, 0, 0] }],
    [1, { spine: [0.14, 0, 0.1], chest: [0.2, 0, 0.14], rootY: -0.05, armL: [0.3, 0, 0], armR: [0.3, 0, 0] }]] },
};
// silver nine-tailed fox: low and light on the feet, fights with claws; each tail follows on its own, a little later than the next
const FOX_TAILS = [[0.55, 0.83], [0.88, 0.47], [0.98, 0.18], [1, 0], [-0.36, 0.93], [-0.68, 0.73], [-0.96, 0.27], [-0.99, 0.12], [-0.9, -0.44]];
const FOX = {
  P: { thigh: 0.3, shin: 0.324, foot: [0.1, 0.1, 0.17], torso: 0.45, neck: 0.07, headR: 0.2, handR: 0.09, upper: 0.317, fore: 0.223, shoulderW: 0.26, bodyW: 0.24, bodyD: 0.18 },
  scale: 1, height: 1.58, outline: 0.007, lean: 0.06,
  gait: { cadence: 1.0, bounce: 1.1, sway: 1.1, arm: 0.8, crouch: 0.32 },
  idle: { wide: 0.2, knees: 0.3, weight: 0.25, head: [0.02, 0.1, 0.03], chest: [0.07, -0.08, 0], armR: [-0.12, 0, -0.08], foreR: [-0.35, 0, 0], armL: [0.05, 0, 0.1], foreL: [-0.4, 0, 0] },
  clips: { idle: { dur: 3.6, loop: true, blend: 0.9 }, walk: { speed: 1.8, gait: true, loop: true }, run: { speed: 6.4, gait: true, loop: true }, slash1: { action: 'slash1' }, slash2: { action: 'slash2' }, slash3: { action: 'slash3' }, dash: { action: 'dash' }, spin: { action: 'spin' }, evade: { action: 'roll' }, hit: { action: 'hit' }, victory: { setLoop: 'victory' }, stun: { setLoop: 'stun' }, down: { action: 'down' } },
  soft: { chains: [
    ...FOX_TAILS.map((d, k) => ({ bones: [1, 2, 3, 4].map(i => `t${k + 1}_${i}`), dir: d, pose: 'tails', stiff: 58 - (k * 5) % 17, damp: 6.2, gain: 0.8, drag: 0.085, limit: 0.5, wave: { pitch: 0.055, side: 0.05, speed: 1.35 + (k * 0.37) % 0.5, phase: k * 1.9, lag: 0.75 } })),
    { bones: ['coatL1', 'coatL2'], stiff: 70, damp: 6, gain: 0.9, drag: 0.07, limit: 0.7, wave: { pitch: 0.02, side: 0.02, speed: 1.6 } },
    { bones: ['coatR1', 'coatR2'], stiff: 66, damp: 6, gain: 0.9, drag: 0.07, limit: 0.7, wave: { pitch: 0.02, side: 0.02, speed: 1.5, phase: 1 } },
    { bones: ['coatB1', 'coatB2'], stiff: 62, damp: 6, gain: 0.9, drag: 0.09, limit: 0.8, wave: { pitch: 0.03, speed: 1.4, phase: 2 } } ] },
};
// tails: [swept back (+) or forward (-), raised (+) or lowered (-)]
const LOWL = { thighL: [-0.85, 0, 0.14], shinL: [0.95, 0, 0], footL: [-0.25, 0, -0.1], thighR: [0.42, 0, -0.12], shinR: [0.5, 0, 0], footR: [-0.35, 0, 0.1] };
const LOWR = { thighR: [-0.85, 0, -0.14], shinR: [0.95, 0, 0], footR: [-0.25, 0, 0.1], thighL: [0.42, 0, 0.12], shinL: [0.5, 0, 0], footL: [-0.35, 0, -0.1] };
const FOX_ANIMS = {
  // right claw, rising from the hip across the body
  slash1: { dur: 0.32, keys: [
    [0, { armR: [0.35, 0, -0.75], foreR: [-0.9, 0, 0], armL: [-0.5, 0, 0.2], foreL: [-0.8, 0, 0], chest: [0.1, 0.65, 0], spine: [0.05, 0.25, 0], head: [-0.05, -0.75, 0], rootRX: 0.08, rootY: -0.05, tails: [0.25, -0.1] }],
    [0.3, { ...LOWL, armR: [-1.75, 0, 0.55], foreR: [-0.25, 0, 0], handR: [-0.3, 0, 0], armL: [0.6, 0, 0.45], foreL: [-0.7, 0, 0], chest: [0.12, -0.65, 0], spine: [0.08, -0.25, 0], head: [-0.2, 0.75, 0], rootRX: 0.2, rootY: -0.1, tails: [-0.1, 0.25] }],
    [0.6, { ...LOWL, armR: [-1.95, 0, 0.75], foreR: [-0.5, 0, 0], armL: [0.55, 0, 0.45], foreL: [-0.8, 0, 0], chest: [0.1, -0.7, 0], spine: [0.06, -0.28, 0], head: [-0.2, 0.8, 0], rootRX: 0.17, rootY: -0.1, tails: [0.0, 0.3] }],
    [1, { armR: [-1.2, 0, 0.4], foreR: [-0.7, 0, 0], armL: [0.3, 0, 0.35], foreL: [-0.8, 0, 0], chest: [0.08, -0.4, 0], head: [-0.1, 0.4, 0], rootRX: 0.1, rootY: -0.05 }]] },
  // left claw, straight after it
  slash2: { dur: 0.32, keys: [
    [0, { armL: [-0.6, 0, 0.9], foreL: [-0.9, 0, 0], armR: [-1.0, 0, 0.4], foreR: [-0.8, 0, 0], chest: [0.08, -0.65, 0], spine: [0.05, -0.25, 0], head: [-0.05, 0.75, 0], rootRX: 0.1, rootY: -0.05, tails: [0.2, 0.1] }],
    [0.3, { ...LOWR, armL: [-1.5, 0, -0.6], foreL: [-0.2, 0, 0], handL: [-0.3, 0, 0], armR: [0.6, 0, -0.45], foreR: [-0.7, 0, 0], chest: [0.15, 0.7, 0], spine: [0.08, 0.25, 0], head: [-0.22, -0.8, 0], rootRX: 0.22, rootY: -0.1, tails: [-0.1, -0.2] }],
    [0.6, { ...LOWR, armL: [-1.1, 0, -0.7], foreL: [-0.45, 0, 0], armR: [0.55, 0, -0.45], foreR: [-0.8, 0, 0], chest: [0.15, 0.72, 0], spine: [0.08, 0.28, 0], head: [-0.22, -0.85, 0], rootRX: 0.19, rootY: -0.1, tails: [0.05, -0.25] }],
    [1, { armL: [-0.8, 0, -0.3], foreL: [-0.7, 0, 0], armR: [0.3, 0, -0.35], foreR: [-0.8, 0, 0], chest: [0.08, 0.4, 0], head: [-0.1, -0.4, 0], rootRX: 0.1, rootY: -0.05 }]] },
  // leaps, then both claws come down and all nine tails whip forward over the shoulders
  slash3: { dur: 0.5, keys: [
    [0, { armR: [-2.3, 0, -0.35], armL: [-2.3, 0, 0.35], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.25, 0, 0], spine: [-0.12, 0, 0], head: [0.1, 0, 0], rootY: 0.05, thighL: [-0.7, 0, 0.1], shinL: [1.1, 0, 0], thighR: [-0.2, 0, -0.1], shinR: [0.8, 0, 0], tails: [0.5, 0.3] }],
    [0.28, { armR: [-2.65, 0, -0.35], armL: [-2.65, 0, 0.35], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], chest: [-0.38, 0, 0], spine: [-0.18, 0, 0], head: [0.15, 0, 0], rootY: 0.34, thighL: [-1.0, 0, 0.12], shinL: [1.5, 0, 0], thighR: [-0.4, 0, -0.12], shinR: [1.2, 0, 0], footL: [0.4, 0, 0], footR: [0.5, 0, 0], tails: [0.75, 0.4] }],
    [0.48, { ...LOWL, armR: [-0.95, 0, 0.12], armL: [-0.95, 0, -0.12], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], chest: [0.38, 0, 0], spine: [0.25, 0, 0], head: [-0.5, 0, 0], rootRX: 0.28, rootY: -0.14, tails: [-1.0, 0.45] }],
    [0.7, { ...LOWL, armR: [-0.8, 0, 0.1], armL: [-0.8, 0, -0.1], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], chest: [0.33, 0, 0], spine: [0.2, 0, 0], head: [-0.42, 0, 0], rootRX: 0.24, rootY: -0.14, tails: [-0.75, 0.2] }],
    [1, { armR: [-0.4, 0, 0], armL: [-0.4, 0, 0], chest: [0.12, 0, 0], rootRX: 0.08, rootY: -0.05, tails: [0, 0] }]] },
  // a low, straight rush with the tails streaming behind
  dash: { dur: 0.4, keys: [
    [0, { ...LOWL, rootRX: 0.45, rootY: -0.12, chest: [0.2, 0, 0], spine: [0.1, 0, 0], head: [-0.75, 0, 0], armR: [0.9, 0, -0.3], armL: [0.9, 0, 0.3], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], tails: [0.9, 0.1] }],
    [0.6, { ...LOWR, rootRX: 0.5, rootY: -0.12, chest: [0.22, 0, 0], spine: [0.1, 0, 0], head: [-0.8, 0, 0], armR: [1.0, 0, -0.35], armL: [1.0, 0, 0.35], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], tails: [1.15, 0.05] }],
    [1, { ...LOWL, rootRX: 0.25, rootY: -0.1, chest: [0.12, 0, 0], head: [-0.4, 0, 0], armR: [-1.4, 0, 0.2], foreR: [-0.3, 0, 0], armL: [0.7, 0, 0.3], tails: [0.4, 0.1] }]] },
  // special: spins with the nine tails spread like blades
  spin: { dur: 2.2, keys: [
    [0, { rootRY: 0, rootY: -0.06, armR: [-0.5, 0, -1.0], armL: [-0.5, 0, 1.0], foreR: [-0.4, 0, 0], foreL: [-0.4, 0, 0], chest: [0.1, 0, 0], tails: [0, 0], thighL: [-0.5, 0, 0.2], shinL: [0.8, 0, 0], thighR: [0, 0, -0.2], shinR: [0.4, 0, 0] }],
    [0.12, { rootRY: 5.28, rootY: 0.1, armR: [-0.35, 0, -1.25], armL: [-0.35, 0, 1.25], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], chest: [0.08, 0, 0], tails: [0.2, -0.35], thighL: [-0.7, 0, 0.12], shinL: [1.2, 0, 0], thighR: [0.05, 0, -0.08], shinR: [0.25, 0, 0], footR: [0.5, 0, 0] }],
    [0.88, { rootRY: 38.7, rootY: 0.1, armR: [-0.35, 0, -1.25], armL: [-0.35, 0, 1.25], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], chest: [0.08, 0, 0], tails: [0.2, -0.35], thighL: [-0.7, 0, 0.12], shinL: [1.2, 0, 0], thighR: [0.05, 0, -0.08], shinR: [0.25, 0, 0], footR: [0.5, 0, 0] }],
    [1, { rootRY: 43.98, ...LOWL, rootY: -0.12, armR: [0.3, 0, -0.7], armL: [-1.0, 0, 0.3], foreR: [-0.5, 0, 0], foreL: [-0.5, 0, 0], rootRX: 0.12, tails: [-0.2, 0.3] }]] },
  // sidesteps like smoke instead of rolling: sinks low, the tails close around the body
  roll: { dur: 0.42, keys: [
    [0, { ...LOWL, rootRX: 0.3, rootY: -0.12, rootRY: 0, head: [-0.45, 0, 0], armR: [0.4, 0, -0.2], armL: [-0.8, 0, -0.2], foreL: [-1.0, 0, 0], tails: [0.4, -0.2] }],
    [0.5, { ...LOWR, rootRX: 0.42, rootY: -0.17, rootRY: 3.4, chest: [0.25, 0, 0], head: [-0.4, 0, 0], armR: [-0.7, 0, 0.3], armL: [-0.7, 0, -0.3], foreR: [-1.2, 0, 0], foreL: [-1.2, 0, 0], tails: [-0.9, -0.1] }],
    [1, { rootRY: 6.2832, rootY: -0.06, rootRX: 0.1, tails: [0.2, 0] }]] },
  hit: { dur: 0.3, keys: [
    [0, { chest: [-0.35, 0.2, 0], spine: [-0.15, 0, 0], head: [-0.3, -0.25, 0.1], armL: [-0.5, 0, 0.6], armR: [-0.5, 0, -0.6], rootRX: -0.16, tails: [-0.4, 0.2] }], [1, {}]] },
  stun: { dur: 1.2, loop: true, keys: [
    [0, { chest: [0.3, 0, 0.08], spine: [0.15, 0, 0], head: [0.35, 0, 0.18], armL: [-0.2, 0, 0.05], armR: [-0.2, 0, -0.05], rootY: -0.08, tails: [0.1, -0.6] }],
    [0.5, { chest: [0.32, 0, -0.08], spine: [0.15, 0, 0], head: [0.38, 0, -0.18], armL: [-0.2, 0, 0.05], armR: [-0.2, 0, -0.05], rootY: -0.1, tails: [0.1, -0.65] }],
    [1, { chest: [0.3, 0, 0.08], spine: [0.15, 0, 0], head: [0.35, 0, 0.18], armL: [-0.2, 0, 0.05], armR: [-0.2, 0, -0.05], rootY: -0.08, tails: [0.1, -0.6] }]] },
  down: { dur: 0.7, hold: true, keys: [
    [0, { rootRX: 0.1, chest: [0.2, 0, 0] }],
    [1, { thighL: [-1.35, 0, 0.2], shinL: [2.2, 0, 0], footL: [0.5, 0, 0], thighR: [-1.2, 0, -0.2], shinR: [2.25, 0, 0], footR: [0.6, 0, 0], rootY: -0.36, chest: [0.55, 0, 0], spine: [0.35, 0, 0], head: [0.35, 0, 0], armL: [-0.75, 0, 0.1], armR: [-0.75, 0, -0.1], tails: [0.1, -0.8] }]] },
  victory: { dur: 1.6, loop: true, keys: [
    [0, { armR: [-1.0, 0, 0.35], foreR: [-1.9, 0, 0], armL: [0.1, 0, 0.25], foreL: [-0.5, 0, 0], chest: [-0.1, -0.15, 0], head: [-0.12, 0.2, 0.06], tails: [-0.15, 0.25] }],
    [0.5, { armR: [-1.08, 0, 0.35], foreR: [-1.95, 0, 0], armL: [0.1, 0, 0.28], foreL: [-0.5, 0, 0], chest: [-0.14, -0.15, 0], head: [-0.18, 0.2, 0.06], rootY: 0.015, tails: [-0.05, 0.4] }],
    [1, { armR: [-1.0, 0, 0.35], foreR: [-1.9, 0, 0], armL: [0.1, 0, 0.25], foreL: [-0.5, 0, 0], chest: [-0.1, -0.15, 0], head: [-0.12, 0.2, 0.06], tails: [-0.15, 0.25] }]] },
};
// river kappa healer: short steps, a big head and a heavy shell; the box, the flask and the sash swing from the belt
const KAPPA = {
  P: { thigh: 0.167, shin: 0.163, foot: [0.12, 0.08, 0.2], torso: 0.36, neck: 0.05, headR: 0.3, handR: 0.07, upper: 0.21, fore: 0.189, shoulderW: 0.2, bodyW: 0.2, bodyD: 0.18 },
  scale: 1, height: 1.42, outline: 0.009, lean: 0.04,
  gait: { stride: 1.7, cadence: 1.12, bounce: 1.35, waddle: 0.1, arm: 0.8, sway: 1.2 },
  idle: { weight: 0.35, knee: 0.1, wide: 0.0, head: [0.03, 0.05, 0.09], chest: [0.03, 0, 0], armR: [-0.35, 0, 0.12], foreR: [-0.75, 0, 0.1], armL: [-0.12, 0, -0.1], foreL: [-0.35, 0, 0] },
  clips: { idle: { dur: 3.2, loop: true, blend: 0.8 }, walk: { speed: 1.5, gait: true, loop: true }, run: { speed: 6.0, gait: true, loop: true }, cast: { action: 'cast' }, pray: { action: 'pray' }, roll: { action: 'roll' }, hit: { action: 'hit' }, victory: { setLoop: 'victory' }, stun: { setLoop: 'stun' }, down: { action: 'down' } },
  soft: { chains: [
    { bones: ['box'], stiff: 62, damp: 4.6, gain: 0.8, drag: 0.02, limit: 0.42, wave: { pitch: 0.012, side: 0.02, speed: 1.5 } },
    { bones: ['flask'], stiff: 74, damp: 4.4, gain: 0.9, drag: 0.02, limit: 0.42, wave: { pitch: 0.015, side: 0.025, speed: 1.9, phase: 1.3 } },
    { bones: ['sash'], stiff: 50, damp: 4.2, gain: 1, drag: 0.03, limit: 0.6, wave: { pitch: 0.02, side: 0.04, speed: 1.7, phase: 2.2 } },
    { bones: ['hairL'], stiff: 80, damp: 6, gain: 0.7, drag: 0.035, limit: 0.35, wave: { pitch: 0.03, side: 0.03, speed: 1.4 } },
    { bones: ['hairR'], stiff: 72, damp: 6, gain: 0.7, drag: 0.035, limit: 0.35, wave: { pitch: 0.035, side: 0.04, speed: 1.3, phase: 1 } },
    { bones: ['hemL'], stiff: 90, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemR'], stiff: 90, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemB'], stiff: 70, damp: 6, gain: 0.8, drag: 0.04, limit: 0.4 } ] },
};
const KAPPA_ANIMS = {
  // lifts water from the dish with the right hand and flicks it at the target
  cast: { dur: 0.42, keys: [
    [0, { armR: [-1.6, 0, -0.55], foreR: [-1.45, 0, 0], armL: [-0.5, 0, 0.1], foreL: [-0.9, 0, 0], chest: [-0.08, 0.4, 0], spine: [-0.04, 0.15, 0], head: [-0.05, -0.4, 0.05], rootRX: -0.05, rootY: 0.01 }],
    [0.34, { armR: [-1.5, 0, 0.32], foreR: [-0.08, 0, 0], handR: [-0.45, 0, 0], armL: [0.45, 0, 0.3], foreL: [-0.7, 0, 0], chest: [0.1, -0.45, 0], spine: [0.06, -0.2, 0], head: [-0.12, 0.5, -0.05], rootRX: 0.14, rootY: 0.05, thighL: [-0.55, 0, 0.06], shinL: [0.5, 0, 0], thighR: [0.35, 0, -0.06], shinR: [0.35, 0, 0] }],
    [0.62, { armR: [-1.35, 0, 0.3], foreR: [-0.2, 0, 0], handR: [0.25, 0, 0], armL: [0.35, 0, 0.3], foreL: [-0.7, 0, 0], chest: [0.08, -0.35, 0], spine: [0.04, -0.15, 0], head: [-0.1, 0.4, -0.04], rootRX: 0.1, rootY: -0.02, thighL: [-0.4, 0, 0.06], shinL: [0.45, 0, 0], thighR: [0.2, 0, -0.05], shinR: [0.25, 0, 0] }],
    [1, { armR: [-0.6, 0, 0.15], foreR: [-0.6, 0, 0], chest: [0.03, -0.1, 0], rootRX: 0.03 }]] },
  // bows with the palms together, then throws both arms open while the dish shines
  pray: { dur: 1.0, keys: [
    [0, { armR: [-1.05, 0, 0.55], armL: [-1.05, 0, -0.55], foreR: [-0.95, 0, 0.35], foreL: [-0.95, 0, -0.35], head: [0.2, 0, 0], chest: [0.1, 0, 0], rootY: -0.03, thighL: [-0.3, 0, 0.05], thighR: [-0.3, 0, -0.05], shinL: [0.5, 0, 0], shinR: [0.5, 0, 0], footL: [-0.2, 0, 0], footR: [-0.2, 0, 0] }],
    [0.3, { armR: [-1.15, 0, 0.6], armL: [-1.15, 0, -0.6], foreR: [-1.05, 0, 0.35], foreL: [-1.05, 0, -0.35], head: [0.3, 0, 0], chest: [0.16, 0, 0], spine: [0.08, 0, 0], rootY: -0.045, thighL: [-0.42, 0, 0.06], thighR: [-0.42, 0, -0.06], shinL: [0.72, 0, 0], shinR: [0.72, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }],
    [0.52, { armR: [-1.95, 0, -0.95], armL: [-1.95, 0, 0.95], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], head: [-0.22, 0, 0], chest: [-0.14, 0, 0], spine: [-0.08, 0, 0], rootY: 0.2, rootRX: -0.05, thighL: [-0.35, 0, 0.15], thighR: [0.15, 0, -0.15], shinL: [0.8, 0, 0], shinR: [0.5, 0, 0], footL: [0.35, 0, 0], footR: [0.4, 0, 0] }],
    [0.8, { armR: [-1.8, 0, -1.0], armL: [-1.8, 0, 1.0], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], head: [-0.18, 0, 0.06], chest: [-0.1, 0, 0], rootY: 0.02 }],
    [1, { armR: [-1.2, 0, -0.6], armL: [-1.2, 0, 0.6], foreR: [-0.3, 0, 0], foreL: [-0.3, 0, 0], head: [-0.08, 0, 0.04], rootY: 0 }]] },
  // pulls the arms and legs in and tumbles over the shell
  roll: { dur: 0.42, keys: [
    [0, { rootRX: 0, rootY: 0.04, thighL: [-1.4, 0, 0.1], thighR: [-1.4, 0, -0.1], shinL: [1.7, 0, 0], shinR: [1.7, 0, 0], armL: [-0.9, 0, -0.4], armR: [-0.9, 0, 0.4], foreL: [-1.4, 0, 0], foreR: [-1.4, 0, 0], chest: [0.35, 0, 0], head: [0.3, 0, 0] }],
    [0.8, { rootRX: 6.2832, rootY: 0.12, thighL: [-1.4, 0, 0.1], thighR: [-1.4, 0, -0.1], shinL: [1.7, 0, 0], shinR: [1.7, 0, 0], armL: [-0.9, 0, -0.4], armR: [-0.9, 0, 0.4], foreL: [-1.4, 0, 0], foreR: [-1.4, 0, 0], chest: [0.35, 0, 0], head: [0.3, 0, 0] }],
    [1, { rootRX: 6.2832, rootY: -0.03, thighL: [-0.4, 0, 0.06], thighR: [-0.4, 0, -0.06], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }]] },
  hit: { dur: 0.3, keys: [
    [0, { chest: [-0.2, 0.15, 0], spine: [-0.12, 0, 0], head: [-0.2, -0.2, 0.18], armL: [-0.9, 0, 0.5], armR: [-0.9, 0, -0.5], foreL: [-0.6, 0, 0], foreR: [-0.6, 0, 0], rootRX: -0.18, rootY: 0.03 }], [1, {}]] },
  stun: { dur: 1.2, loop: true, keys: [
    [0, { chest: [0.14, 0, 0.08], head: [0.12, 0, 0.24], armL: [-0.1, 0, -0.1], armR: [-0.1, 0, 0.1], rootY: -0.03, rootRZ: 0.04 }],
    [0.5, { chest: [0.14, 0, -0.08], head: [0.12, 0, -0.24], armL: [-0.1, 0, -0.1], armR: [-0.1, 0, 0.1], rootY: -0.04, rootRZ: -0.04 }],
    [1, { chest: [0.14, 0, 0.08], head: [0.12, 0, 0.24], armL: [-0.1, 0, -0.1], armR: [-0.1, 0, 0.1], rootY: -0.03, rootRZ: 0.04 }]] },
  // tips forward and lies flat under the shell, arms and legs out
  down: { dur: 0.6, hold: true, keys: [
    [0, { rootRX: 0.15, armL: [-0.8, 0, 0.5], armR: [-0.8, 0, -0.5] }],
    [0.7, { rootRX: 1.42, rootY: 0.02, armL: [-1.5, 0, 0.9], armR: [-1.5, 0, -0.9], head: [-0.42, 0.1, 0], chest: [-0.06, 0, 0], thighL: [0.12, 0, 0.3], thighR: [0.12, 0, -0.3], footL: [0.6, 0, 0], footR: [0.6, 0, 0] }],
    [1, { rootRX: 1.42, rootY: 0, armL: [-1.45, 0, 1.0], armR: [-1.45, 0, -1.0], head: [-0.38, 0.12, 0.05], chest: [-0.06, 0, 0], thighL: [0.1, 0, 0.32], thighR: [0.1, 0, -0.32], footL: [0.7, 0, 0], footR: [0.7, 0, 0] }]] },
  victory: { dur: 1.1, loop: true, keys: [
    [0, { armR: [-1.7, 0, -0.7], foreR: [-0.5, 0, 0], armL: [-1.7, 0, 0.7], foreL: [-0.5, 0, 0], head: [-0.05, 0, 0.12], rootY: -0.04, thighL: [-0.4, 0, 0.05], thighR: [-0.4, 0, -0.05], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }],
    [0.45, { armR: [-2.05, 0, -0.85], foreR: [-0.2, 0, 0], armL: [-2.05, 0, 0.85], foreL: [-0.2, 0, 0], head: [-0.16, 0, -0.1], rootY: 0.16, thighL: [-0.1, 0, 0.18], thighR: [-0.1, 0, -0.18], shinL: [0.4, 0, 0], shinR: [0.4, 0, 0], footL: [0.35, 0, 0], footR: [0.35, 0, 0] }],
    [1, { armR: [-1.7, 0, -0.7], foreR: [-0.5, 0, 0], armL: [-1.7, 0, 0.7], foreL: [-0.5, 0, 0], head: [-0.05, 0, 0.12], rootY: -0.04, thighL: [-0.4, 0, 0.05], thighR: [-0.4, 0, -0.05], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }]] },
};
// young tengu on high clogs: light, showy, every shot is a swing of the feather fan in the right hand.
// The model's own rest pose already has the elbows bent and the hands raised, so the forearms need little extra bend.
const TENGU = {
  P: { thigh: 0.227, shin: 0.241, foot: [0.11, 0.2, 0.2], torso: 0.5, neck: 0.05, headR: 0.22, handR: 0.08, upper: 0.165, fore: 0.165, shoulderW: 0.2, bodyW: 0.2, bodyD: 0.18 },
  scale: 1, height: 1.72, outline: 0.008, lean: 0.05,
  gait: { stride: 1.7, cadence: 0.95, bounce: 1.15, sway: 1.1, arm: 0.45 },
  idle: { weight: 0.6, knee: 0.15, wide: 0.02, head: [-0.04, 0.12, 0.05], chest: [-0.04, -0.1, 0], armR: [0.08, 0, 0.06], foreR: [-0.1, 0, 0], armL: [0.2, 0, -0.12], foreL: [0.1, 0, 0] },
  clips: { idle: { dur: 3.4, loop: true, blend: 0.8 }, walk: { speed: 1.7, gait: true, loop: true }, run: { speed: 6.2, gait: true, loop: true }, shoot: { action: 'shoot' }, bigshot: { action: 'bigshot' }, pray: { action: 'pray' }, roll: { action: 'roll' }, hit: { action: 'hit' }, victory: { setLoop: 'victory' }, stun: { setLoop: 'stun' }, down: { action: 'down' } },
  soft: { chains: [
    { bones: ['pony1', 'pony2', 'pony3', 'pony4'], dir: [0.95, 0.3], stiff: 52, damp: 5.6, gain: 0.7, drag: 0.07, limit: 0.5, wave: { pitch: 0.045, side: 0.05, speed: 1.5, lag: 0.8 } },
    { bones: ['cord1', 'cord2'], level: 0.6, stiff: 58, damp: 4.6, gain: 0.8, drag: 0.05, limit: 0.6, wave: { pitch: 0.03, side: 0.03, speed: 1.8, phase: 1 } },
    { bones: ['hairB1', 'hairB2', 'hairB3'], level: 0.55, stiff: 62, damp: 6, gain: 0.7, drag: 0.07, limit: 0.5, wave: { pitch: 0.03, side: 0.03, speed: 1.4, phase: 2 } },
    { bones: ['slvL1', 'slvL2'], level: 0.8, stiff: 60, damp: 5.4, gain: 0.9, drag: 0.06, limit: 0.6, wave: { pitch: 0.03, side: 0.02, speed: 1.6 } },
    { bones: ['slvR1', 'slvR2'], level: 0.8, stiff: 57, damp: 5.4, gain: 0.9, drag: 0.06, limit: 0.6, wave: { pitch: 0.03, side: 0.02, speed: 1.5, phase: 1.4 } },
    { bones: ['stole1', 'stole2'], level: 0.4, stiff: 72, damp: 6, gain: 0.7, drag: 0.02, limit: 0.4, wave: { pitch: 0.015, side: 0.02, speed: 1.4 } },
    { bones: ['stoB'], stiff: 66, damp: 6, gain: 0.8, drag: 0.08, limit: 0.5, wave: { pitch: 0.03, speed: 1.5 } },
    { bones: ['tas1', 'tas2'], level: 0.7, stiff: 50, damp: 4.2, gain: 1, drag: 0.03, limit: 0.6, wave: { pitch: 0.02, side: 0.04, speed: 1.8, phase: 0.6 } },
    { bones: ['bell'], level: 0.8, stiff: 80, damp: 3.8, gain: 1.1, drag: 0.02, limit: 0.5, wave: { side: 0.03, speed: 2.1 } },
    { bones: ['fanT'], level: 0.9, stiff: 55, damp: 4, gain: 1, drag: 0.05, limit: 0.7, wave: { side: 0.05, speed: 1.9 } },
    { bones: ['fan'], dir: [-0.15, 1], stiff: 130, damp: 7, gain: 0.8, drag: 0.03, limit: 0.35 },
    { bones: ['hemL'], stiff: 85, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemR'], stiff: 85, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemB'], stiff: 64, damp: 6, gain: 0.8, drag: 0.05, limit: 0.45, wave: { pitch: 0.02, speed: 1.4 } } ] },
};
const TENGU_ANIMS = {
  // one flick of the fan from the outside across the body; a feather leaves it at 0.3
  shoot: { dur: 0.26, keys: [
    [0, { armR: [-0.45, -0.9, -0.8], foreR: [0, 0, 0], handR: [-0.2, 0, -0.6], armL: [0.3, 0, 0.15], chest: [-0.02, 0.5, 0], spine: [0, 0.15, 0], head: [0, -0.55, 0], rootRX: 0.02 }],
    [0.32, { armR: [-0.7, 0.6, 0.3], foreR: [0.35, 0, 0], handR: [0.75, 0, 0.35], armL: [0.45, 0, 0.3], chest: [0.08, -0.45, 0], spine: [0.04, -0.15, 0], head: [-0.06, 0.5, 0], rootRX: 0.1, thighL: [-0.45, 0, 0.05], shinL: [0.45, 0, 0], thighR: [0.25, 0, -0.05], shinR: [0.25, 0, 0] }],
    [1, { armR: [-0.55, 0.55, 0.4], foreR: [0.2, 0, 0], handR: [0.5, 0, 0.3], armL: [0.35, 0, 0.25], chest: [0.05, -0.4, 0], spine: [0.03, -0.1, 0], head: [-0.04, 0.42, 0], rootRX: 0.06, thighL: [-0.3, 0, 0.05], shinL: [0.35, 0, 0], thighR: [0.15, 0, -0.05], shinR: [0.2, 0, 0] }]] },
  // lifts the fan high behind the head, then cuts straight down with a long step; the gust leaves at 0.59
  bigshot: { dur: 0.6, keys: [
    [0, { armR: [-1.3, 0, -0.5], foreR: [-0.2, 0, 0], armL: [-0.5, 0, 0.1], chest: [-0.1, 0.35, 0], head: [-0.05, -0.35, 0], rootY: -0.03, thighL: [-0.3, 0, 0.05], shinL: [0.5, 0, 0], thighR: [-0.2, 0, -0.05], shinR: [0.5, 0, 0], footL: [-0.2, 0, 0], footR: [-0.3, 0, 0] }],
    [0.4, { armR: [-2.0, 0, -0.45], foreR: [0.35, 0, 0], handR: [0.1, 0, 0], armL: [-0.75, 0, 0.0], foreL: [0.3, 0, 0], chest: [-0.28, 0.5, 0], spine: [-0.12, 0.2, 0], head: [0.05, -0.6, 0], rootRX: -0.12, rootY: 0.1, thighL: [-0.95, 0, 0.05], shinL: [1.1, 0, 0], thighR: [0.12, 0, -0.05], shinR: [0.12, 0, 0] }],
    [0.6, { armR: [-0.35, 0.2, 0.3], foreR: [0.45, 0, 0], handR: [0.5, 0, 0], armL: [0.7, 0, 0.35], chest: [0.3, -0.45, 0], spine: [0.18, -0.2, 0], head: [-0.35, 0.55, 0], rootRX: 0.25, rootY: -0.07, thighL: [-0.85, 0, 0.08], shinL: [0.75, 0, 0], footL: [-0.15, 0, 0], thighR: [0.5, 0, -0.08], shinR: [0.35, 0, 0], footR: [-0.25, 0, 0] }],
    [0.8, { armR: [-0.2, 0.2, 0.3], foreR: [0.35, 0, 0], handR: [0.3, 0, 0], armL: [0.6, 0, 0.35], chest: [0.24, -0.42, 0], spine: [0.14, -0.18, 0], head: [-0.3, 0.5, 0], rootRX: 0.2, rootY: -0.07, thighL: [-0.75, 0, 0.08], shinL: [0.75, 0, 0], footL: [-0.15, 0, 0], thighR: [0.42, 0, -0.08], shinR: [0.4, 0, 0], footR: [-0.25, 0, 0] }],
    [1, { armR: [-0.1, 0, 0.1], chest: [0.06, -0.12, 0], head: [-0.06, 0.15, 0], rootRX: 0.05, rootY: -0.02 }]] },
  // special: turns once on one clog and throws the fan up to the sky
  pray: { dur: 1.0, keys: [
    [0, { rootRY: 0, armR: [-0.3, 0, -0.7], armL: [-0.2, 0, 0.7], chest: [0.05, 0.3, 0], rootY: -0.05, thighL: [-0.4, 0, 0.08], shinL: [0.7, 0, 0], footL: [-0.3, 0, 0], thighR: [-0.3, 0, -0.08], shinR: [0.65, 0, 0], footR: [-0.3, 0, 0] }],
    [0.32, { rootRY: 6.2832, armR: [-1.95, 0, -0.35], foreR: [0.75, 0, 0], handR: [0.5, 0, 0], armL: [0.1, 0, 0.6], foreL: [0.3, 0, 0], chest: [-0.2, 0.1, 0], spine: [-0.1, 0, 0], head: [-0.25, 0.1, 0], rootY: 0.2, thighL: [-0.9, 0, 0.1], shinL: [1.3, 0, 0], thighR: [0.05, 0, -0.03], shinR: [0.1, 0, 0], footR: [0.25, 0, 0] }],
    [0.6, { rootRY: 6.2832, armR: [-2.15, 0, -0.35], foreR: [0.8, 0, 0], handR: [0.85, 0, 0.15], armL: [0.1, 0, 0.6], foreL: [0.3, 0, 0], chest: [-0.2, 0.05, 0], spine: [-0.1, 0, 0], head: [-0.28, 0.05, 0], rootY: 0.05, thighL: [-0.6, 0, 0.1], shinL: [1.0, 0, 0], thighR: [0, 0, -0.03] }],
    [1, { rootRY: 6.2832, armR: [-1.6, 0, -0.35], foreR: [0.6, 0, 0], handR: [0.4, 0, 0], armL: [0.1, 0, 0.45], chest: [-0.1, 0, 0], head: [-0.15, 0, 0], rootY: 0 }]] },
  // a flat, quick turn on the clogs instead of a tumble; the sleeves and the hair fly out
  roll: { dur: 0.42, keys: [
    [0, { rootRY: 0, rootRX: 0.3, rootY: -0.06, chest: [0.2, 0.2, 0], head: [-0.35, 0, 0], armR: [-0.3, 0, 0.3], armL: [-0.3, 0, -0.3], thighL: [-0.7, 0, 0.08], shinL: [0.9, 0, 0], thighR: [0.3, 0, -0.08], shinR: [0.5, 0, 0] }],
    [0.5, { rootRY: 3.4, rootRX: 0.32, rootY: 0.12, chest: [0.25, 0, 0], head: [-0.3, 0, 0], armR: [-0.5, 0, 0.35], armL: [-0.5, 0, -0.35], thighL: [-0.8, 0, 0.05], shinL: [1.4, 0, 0], thighR: [-0.5, 0, -0.05], shinR: [1.3, 0, 0] }],
    [1, { rootRY: 6.2832, rootRX: 0.08, rootY: -0.05, thighL: [-0.4, 0, 0.06], shinL: [0.65, 0, 0], footL: [-0.25, 0, 0], thighR: [-0.25, 0, -0.06], shinR: [0.6, 0, 0], footR: [-0.35, 0, 0] }]] },
  hit: { dur: 0.3, keys: [
    [0, { chest: [-0.3, 0.2, 0], spine: [-0.12, 0, 0], head: [-0.25, -0.2, 0.12], armL: [-0.5, 0, 0.5], armR: [-0.4, 0, -0.5], rootRX: -0.15, thighR: [0.2, 0, -0.05] }], [1, {}]] },
  stun: { dur: 1.2, loop: true, keys: [
    [0, { chest: [0.25, 0, 0.08], head: [0.25, 0, 0.2], armL: [0.45, 0, -0.1], armR: [0.45, 0, 0.1], foreL: [0.6, 0, 0], foreR: [0.6, 0, 0], rootY: -0.04, rootRZ: 0.05 }],
    [0.5, { chest: [0.27, 0, -0.08], head: [0.28, 0, -0.2], armL: [0.45, 0, -0.1], armR: [0.45, 0, 0.1], foreL: [0.6, 0, 0], foreR: [0.6, 0, 0], rootY: -0.05, rootRZ: -0.05 }],
    [1, { chest: [0.25, 0, 0.08], head: [0.25, 0, 0.2], armL: [0.45, 0, -0.1], armR: [0.45, 0, 0.1], foreL: [0.6, 0, 0], foreR: [0.6, 0, 0], rootY: -0.04, rootRZ: 0.05 }]] },
  // drops onto one knee and hangs over the fan
  down: { dur: 0.65, hold: true, keys: [
    [0, { chest: [0.2, 0, 0], rootRX: 0.05 }],
    [1, { rootY: -0.24, rootRX: 0.12, thighL: [-1.55, 0, 0.15], shinL: [1.4, 0, 0], footL: [0.05, 0, 0], thighR: [0.0, 0, -0.12], shinR: [1.7, 0, 0], footR: [0.35, 0, 0], chest: [0.5, 0, 0.05], spine: [0.3, 0, 0], head: [0.3, 0.1, 0.1], armR: [0.0, 0, 0.0], foreR: [0.7, 0, 0], armL: [-0.1, 0, 0], foreL: [0.7, 0, 0] }]] },
  // fans himself, chin up, the free hand open
  victory: { dur: 0.9, loop: true, keys: [
    [0, { armR: [-0.55, 0.1, 0.2], foreR: [-0.3, 0, 0], handR: [-0.2, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.12, -0.12, 0], head: [-0.16, 0.12, 0.06] }],
    [0.25, { armR: [-0.5, 0.1, 0.25], foreR: [-0.15, 0, 0], handR: [0.3, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.13, -0.12, 0], head: [-0.18, 0.12, 0.05], rootY: 0.01 }],
    [0.5, { armR: [-0.55, 0.1, 0.2], foreR: [-0.3, 0, 0], handR: [-0.2, 0, 0.1], armL: [0.08, 0, 0.38], foreL: [0.1, 0, 0], chest: [-0.14, -0.12, 0], head: [-0.2, 0.12, 0.04] }],
    [0.75, { armR: [-0.5, 0.1, 0.25], foreR: [-0.15, 0, 0], handR: [0.3, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.13, -0.12, 0], head: [-0.18, 0.12, 0.05], rootY: 0.01 }],
    [1, { armR: [-0.55, 0.1, 0.2], foreR: [-0.3, 0, 0], handR: [-0.2, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.12, -0.12, 0], head: [-0.16, 0.12, 0.06] }]] },
};
// red oni boss: slow and heavy, wide stance; sumo stamps, rope-belt charge and two-fisted blows. The mane and the tiger skin swing late.
const ONI = {
  P: { thigh: 0.284, shin: 0.253, foot: [0.2, 0.11, 0.3], torso: 0.55, neck: 0.08, headR: 0.2, handR: 0.14, upper: 0.38, fore: 0.24, shoulderW: 0.35, bodyW: 0.4, bodyD: 0.3 },
  scale: 2.7, height: 1.72, outline: 0.009, style: 'heavy',
  gait: { cadence: 0.78, bounce: 0.8, waddle: 0.09, arm: 0.7, sway: 1.5, heavy: 1 },
  idle: { wide: 0.12, knees: 0.32, head: [0.05, 0, 0], chest: [0.12, 0, 0], armR: [-0.12, 0, -0.14], foreR: [-0.35, 0, 0], armL: [-0.12, 0, 0.14], foreL: [-0.35, 0, 0] },
  clips: { idle: { dur: 3.3, loop: true, blend: 0.8 }, walk: { speed: 3.2, gait: true, loop: true }, run: { speed: 9, gait: true, loop: true }, windup: { setLoop: 'windup' }, sweep: { action: 'sweep' }, slam: { action: 'slam' }, stomp: { action: 'stomp' }, charge: { action: 'lunge' }, rock: { action: 'throw' }, roar: { action: 'roar' }, pray: { action: 'pray' }, hit: { action: 'hit' }, stun: { setLoop: 'stun' }, down: { action: 'down', tail: 0.4 } },
  soft: { chains: [
    { bones: ['mane1', 'mane2'], level: 0.45, stiff: 75, damp: 7, gain: 0.9, drag: 0.08, limit: 0.35, wave: { pitch: 0.025, side: 0.03, speed: 1.9 } },
    { bones: ['flap1', 'flap2'], level: 0.7, stiff: 60, damp: 6, gain: 1.2, drag: 0.02, limit: 0.6, wave: { pitch: 0.03, side: 0.04, speed: 1.7, phase: 1 } } ] },
};
const CROUCH = (k, w = 0.3) => ({ thighL: [-0.62 * k, 0, w], thighR: [-0.62 * k, 0, -w], shinL: [1.15 * k, 0, 0], shinR: [1.15 * k, 0, 0], footL: [-0.53 * k, 0, -w * 0.8], footR: [-0.53 * k, 0, w * 0.8], rootY: -0.085 * k - 0.02 });
const ONI_ANIMS = {
  windup: { dur: 1.0, loop: true, keys: [
    [0, { ...CROUCH(0.7), armR: [-2.2, 0, -0.5], armL: [-2.2, 0, 0.5], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.28, 0, 0], spine: [-0.12, 0, 0], head: [0.2, 0, 0] }],
    [0.5, { ...CROUCH(0.78), armR: [-2.32, 0, -0.55], armL: [-2.32, 0, 0.55], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [-0.34, 0, 0], spine: [-0.14, 0, 0], head: [0.24, 0, 0] }],
    [1, { ...CROUCH(0.7), armR: [-2.2, 0, -0.5], armL: [-2.2, 0, 0.5], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.28, 0, 0], spine: [-0.12, 0, 0], head: [0.2, 0, 0] }]] },
  // both fists down, the whole weight behind them
  slam: { dur: 0.6, keys: [
    [0, { armR: [-2.4, 0, -0.4], armL: [-2.4, 0, 0.4], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], chest: [-0.36, 0, 0], spine: [-0.16, 0, 0], rootY: 0.05 }],
    [0.35, { armR: [-2.6, 0, -0.35], armL: [-2.6, 0, 0.35], foreR: [-0.5, 0, 0], foreL: [-0.5, 0, 0], chest: [-0.42, 0, 0], spine: [-0.18, 0, 0], rootY: 0.13, thighL: [-0.4, 0, 0.15], shinL: [0.6, 0, 0] }],
    [0.58, { ...CROUCH(1), armR: [-0.95, 0, 0.12], armL: [-0.95, 0, -0.12], foreR: [-0.05, 0, 0], foreL: [-0.05, 0, 0], chest: [0.4, 0, 0], spine: [0.3, 0, 0], head: [-0.45, 0, 0], rootRX: 0.22 }],
    [0.75, { ...CROUCH(0.9), armR: [-0.85, 0, 0.1], armL: [-0.85, 0, -0.1], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], chest: [0.34, 0, 0], spine: [0.24, 0, 0], head: [-0.38, 0, 0], rootRX: 0.17 }],
    [1, { ...CROUCH(0.4), armR: [-0.4, 0, 0], armL: [-0.4, 0, 0], chest: [0.15, 0, 0] }]] },
  // backhand with the arm behind the armour
  sweep: { dur: 0.65, keys: [
    [0, { ...CROUCH(0.6), armR: [-1.1, 0, -0.9], foreR: [-0.7, 0, 0], chest: [0.05, 0.75, 0], spine: [0, 0.35, 0], head: [0, -0.7, 0], armL: [-0.3, 0, 0.5] }],
    [0.42, { ...CROUCH(0.75), armR: [-1.45, 0, 0.55], foreR: [-0.2, 0, 0], chest: [0.12, -0.85, 0], spine: [0.05, -0.4, 0], head: [-0.05, 0.85, 0], armL: [0.6, 0, 0.7], rootRX: 0.08 }],
    [0.65, { ...CROUCH(0.7), armR: [-1.25, 0, 0.6], foreR: [-0.4, 0, 0], chest: [0.1, -0.75, 0], spine: [0.05, -0.35, 0], head: [-0.05, 0.75, 0], armL: [0.45, 0, 0.6], rootRX: 0.06 }],
    [1, { ...CROUCH(0.4), armR: [-0.5, 0, 0], chest: [0.05, -0.2, 0], head: [0, 0.2, 0] }]] },
  // sumo stamp: one leg high to the side, then down
  stomp: { dur: 0.9, keys: [
    [0, { ...CROUCH(1, 0.42), armR: [-0.5, 0, -0.25], armL: [-0.5, 0, 0.25], foreR: [-0.6, 0, 0], foreL: [-0.6, 0, 0], chest: [0.15, 0, 0] }],
    [0.42, { thighL: [0.05, 0, 0.10], thighR: [-0.5, 0, -1.4], shinR: [0.3, 0, 0], footR: [0, 0, 0.6], rootRZ: 0.4, spine: [0, 0, -0.14], chest: [0, 0, -0.12], head: [0, 0, 0.1], armL: [-0.2, 0, 0.9], armR: [-0.3, 0, -0.7], rootY: 0.01 }],
    [0.58, { ...CROUCH(1.1, 0.42), armR: [-0.45, 0, -0.2], armL: [-0.45, 0, 0.2], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], chest: [0.25, 0, 0], spine: [0.1, 0, 0], head: [-0.2, 0, 0] }],
    [0.8, { ...CROUCH(0.95, 0.4), armR: [-0.4, 0, -0.2], armL: [-0.4, 0, 0.2], foreR: [-0.6, 0, 0], foreL: [-0.6, 0, 0], chest: [0.18, 0, 0] }],
    [1, { ...CROUCH(0.4) }]] },
  // shoulder charge, armour first
  lunge: { dur: 0.6, keys: [
    [0, { ...CROUCH(0.9, 0.15), chest: [0.25, 0.3, 0], spine: [0.12, 0.1, 0], armL: [-0.7, 0, 0.3], foreL: [-1.3, 0, 0], armR: [0.4, 0, -0.4], rootRX: 0.1, head: [-0.2, -0.3, 0] }],
    [0.4, { thighL: [-1.0, 0, 0.1], shinL: [0.8, 0, 0], thighR: [0.45, 0, -0.1], shinR: [0.35, 0, 0], chest: [0.3, -0.7, 0], spine: [0.2, -0.25, 0], armL: [-0.8, 0, 0.35], foreL: [-1.5, 0, 0], armR: [0.7, 0, -0.5], rootRX: 0.38, rootY: -0.05, head: [-0.55, 0.75, 0] }],
    [0.75, { thighL: [-0.8, 0, 0.1], shinL: [0.8, 0, 0], thighR: [0.35, 0, -0.1], shinR: [0.35, 0, 0], chest: [0.25, -0.6, 0], spine: [0.15, -0.2, 0], armL: [-0.7, 0, 0.35], foreL: [-1.4, 0, 0], armR: [0.5, 0, -0.5], rootRX: 0.3, rootY: -0.05, head: [-0.45, 0.65, 0] }],
    [1, { ...CROUCH(0.4), rootRX: 0.05 }]] },
  // tears a rock out of the ground and throws it
  throw: { dur: 0.6, keys: [
    [0, { ...CROUCH(0.8), armR: [-2.3, 0, -0.35], foreR: [-0.9, 0, 0], chest: [-0.2, 0.5, 0], spine: [-0.1, 0.2, 0], head: [0.1, -0.5, 0], armL: [-0.9, 0, 0.3] }],
    [0.4, { armR: [-1.35, 0, 0.1], foreR: [-0.1, 0, 0], chest: [0.3, -0.5, 0], spine: [0.15, -0.2, 0], head: [-0.25, 0.55, 0], armL: [0.5, 0, 0.5], rootRX: 0.22, thighL: [-0.7, 0, 0.1], shinL: [0.6, 0, 0], thighR: [0.3, 0, -0.1] }],
    [1, { ...CROUCH(0.4), armR: [-0.4, 0, 0] }]] },
  roar: { dur: 1.2, keys: [
    [0, { ...CROUCH(0.8), armR: [-0.5, 0, -0.1], armL: [-0.5, 0, 0.1], foreR: [-1.2, 0, 0], foreL: [-1.2, 0, 0], chest: [0.35, 0, 0], head: [0.25, 0, 0] }],
    [0.3, { ...CROUCH(0.6, 0.36), armR: [-0.35, 0, -1.0], armL: [-0.35, 0, 1.0], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [-0.32, 0, 0], spine: [-0.14, 0, 0], head: [-0.12, 0, 0], rootRX: -0.06 }],
    [0.45, { ...CROUCH(0.6, 0.36), armR: [-0.4, 0, -1.08], armL: [-0.4, 0, 1.08], foreR: [-1.1, 0, 0], foreL: [-1.1, 0, 0], chest: [-0.36, 0, 0.03], spine: [-0.14, 0, 0], head: [-0.18, 0.06, 0], rootRX: -0.06 }],
    [0.6, { ...CROUCH(0.6, 0.36), armR: [-0.35, 0, -1.0], armL: [-0.35, 0, 1.0], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [-0.33, 0, -0.03], spine: [-0.14, 0, 0], head: [-0.13, -0.06, 0], rootRX: -0.06 }],
    [0.8, { ...CROUCH(0.6, 0.36), armR: [-0.4, 0, -1.05], armL: [-0.4, 0, 1.05], foreR: [-1.1, 0, 0], foreL: [-1.1, 0, 0], chest: [-0.35, 0, 0.02], spine: [-0.14, 0, 0], head: [-0.17, 0.04, 0], rootRX: -0.06 }],
    [1, { ...CROUCH(0.4), armR: [-0.2, 0, -0.3], armL: [-0.2, 0, 0.3] }]] },
  // legs planted, both fists lifted, then held high while rocks or sparks come down
  pray: { dur: 1.0, keys: [
    [0, { ...CROUCH(0.9, 0.36), armR: [-0.7, 0, 0.1], armL: [-0.7, 0, -0.1], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [0.3, 0, 0], spine: [0.12, 0, 0], head: [0.1, 0, 0] }],
    [0.35, { ...CROUCH(0.5, 0.36), armR: [-2.5, 0, -0.55], armL: [-2.5, 0, 0.55], foreR: [-0.35, 0, 0], foreL: [-0.35, 0, 0], chest: [-0.3, 0, 0], spine: [-0.14, 0, 0], head: [-0.05, 0, 0] }],
    [0.8, { ...CROUCH(0.6, 0.36), armR: [-2.55, 0, -0.65], armL: [-2.55, 0, 0.65], foreR: [-0.45, 0, 0], foreL: [-0.45, 0, 0], chest: [-0.34, 0, 0], spine: [-0.14, 0, 0], head: [-0.1, 0, 0] }],
    [1, { ...CROUCH(0.45), armR: [-1.4, 0, -0.4], armL: [-1.4, 0, 0.4], foreR: [-0.6, 0, 0], foreL: [-0.6, 0, 0], chest: [-0.05, 0, 0] }]] },
  hit: { dur: 0.34, keys: [
    [0, { chest: [-0.16, 0.14, 0], spine: [-0.08, 0, 0.04], head: [-0.25, -0.15, 0.06], armL: [-0.25, 0, 0.35], armR: [-0.25, 0, -0.35], rootRX: -0.07 }], [0.5, { chest: [0.04, 0.05, 0], head: [0.08, -0.05, 0] }], [1, {}]] },
  // down on one knee, a fist on the ground
  stun: { dur: 1.6, loop: true, keys: [
    [0, { thighL: [-1.25, 0, 0.2], shinL: [1.3, 0, 0], footL: [-0.25, 0, 0], thighR: [0.05, 0, -0.15], shinR: [1.55, 0, 0], footR: [0.5, 0, 0], rootY: -0.215, chest: [0.42, 0, 0.05], spine: [0.24, 0, 0], head: [0.3, 0, 0.1], armR: [-0.75, 0, -0.05], armL: [-0.75, 0, 0.1], foreL: [-0.6, 0, 0], foreR: [0, 0, 0] }],
    [0.5, { thighL: [-1.25, 0, 0.2], shinL: [1.3, 0, 0], footL: [-0.25, 0, 0], thighR: [0.05, 0, -0.15], shinR: [1.55, 0, 0], footR: [0.5, 0, 0], rootY: -0.222, chest: [0.5, 0, -0.03], spine: [0.28, 0, 0], head: [0.35, 0, -0.08], armR: [-0.85, 0, -0.05], armL: [-0.8, 0, 0.1], foreL: [-0.6, 0, 0], foreR: [0, 0, 0] }],
    [1, { thighL: [-1.25, 0, 0.2], shinL: [1.3, 0, 0], footL: [-0.25, 0, 0], thighR: [0.05, 0, -0.15], shinR: [1.55, 0, 0], footR: [0.5, 0, 0], rootY: -0.215, chest: [0.42, 0, 0.05], spine: [0.24, 0, 0], head: [0.3, 0, 0.1], armR: [-0.75, 0, -0.05], armL: [-0.75, 0, 0.1], foreL: [-0.6, 0, 0], foreR: [0, 0, 0] }]] },
};
// snow woman boss: glides just above the ground. Slow, wide sleeves, long hair that arrives late; she never hurries.
const YUKI = {
  P: { thigh: 0.38, shin: 0.38, foot: [0.1, 0.08, 0.2], torso: 0.5, neck: 0.06, headR: 0.17, handR: 0.07, upper: 0.26, fore: 0.25, shoulderW: 0.15, bodyW: 0.17, bodyD: 0.14 },
  scale: 2.55, height: 1.74, outline: 0.006, style: 'ghost', lean: 0.02,
  gait: { float: true },
  idle: { head: [0.04, 0.06, 0.05] },
  clips: { idle: { dur: 4.8, loop: true, blend: 1.2 }, walk: { speed: 1.6, loop: true, dur: 4.8, blend: 1.2 }, run: { speed: 4.5, loop: true, dur: 4.8, blend: 1.2 }, windup: { setLoop: 'windup' }, sweep: { action: 'sweep' }, slam: { action: 'slam' }, charge: { action: 'lunge' }, icicles: { action: 'throw' }, roar: { action: 'roar' }, pray: { action: 'pray' }, hit: { action: 'hit' }, stun: { setLoop: 'stun' }, down: { action: 'down', tail: 0.4 } },
  soft: { chains: [
    { bones: ['hairC1', 'hairC2', 'hairC3', 'hairC4'], level: 0.45, stiff: 34, damp: 5.2, gain: 0.7, drag: 0.13, limit: 0.45, wave: { pitch: 0.05, side: 0.035, speed: 1.25, lag: 0.8 } },
    { bones: ['hairL1', 'hairL2', 'hairL3', 'hairL4'], level: 0.45, stiff: 32, damp: 5, gain: 0.7, drag: 0.13, limit: 0.45, wave: { pitch: 0.05, side: 0.05, speed: 1.15, phase: 1.2, lag: 0.8 } },
    { bones: ['hairR1', 'hairR2', 'hairR3', 'hairR4'], level: 0.45, stiff: 33, damp: 5, gain: 0.7, drag: 0.13, limit: 0.45, wave: { pitch: 0.05, side: 0.05, speed: 1.2, phase: 2.7, lag: 0.8 } },
    { bones: ['slvL1', 'slvL2'], level: 0.8, stiff: 42, damp: 5.2, gain: 0.8, drag: 0.09, limit: 0.55, wave: { pitch: 0.04, side: 0.03, speed: 1.3, phase: 0.5 } },
    { bones: ['slvR1', 'slvR2'], level: 0.8, stiff: 41, damp: 5.2, gain: 0.8, drag: 0.09, limit: 0.55, wave: { pitch: 0.04, side: 0.03, speed: 1.25, phase: 2 } },
    { bones: ['sash1', 'sash2'], level: 0.6, stiff: 46, damp: 4.4, gain: 1, drag: 0.03, limit: 0.5, wave: { pitch: 0.02, side: 0.04, speed: 1.5 } },
    { bones: ['sk1', 'sk2', 'sk3'], level: 0.5, stiff: 48, damp: 6.5, gain: 0.45, drag: 0.075, limit: 0.32, wave: { pitch: 0.028, side: 0.022, speed: 1.1, lag: 0.7 } } ] },
};
const YUKI_ANIMS = {
  // both palms rise slowly while the cold gathers
  windup: { dur: 1.6, loop: true, keys: [
    [0, { armR: [-0.95, 0, -0.1], armL: [-0.95, 0, 0.1], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], handR: [-0.3, 0, 0], handL: [-0.3, 0, 0], chest: [-0.06, 0, 0], head: [0.12, 0, 0.04], rootY: 0.13 }],
    [0.5, { armR: [-1.12, 0, -0.16], armL: [-1.12, 0, 0.16], foreR: [-0.8, 0, 0], foreL: [-0.8, 0, 0], handR: [-0.45, 0, 0], handL: [-0.45, 0, 0], chest: [-0.1, 0, 0], head: [0.16, 0, -0.04], rootY: 0.17 }],
    [1, { armR: [-0.95, 0, -0.1], armL: [-0.95, 0, 0.1], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], handR: [-0.3, 0, 0], handL: [-0.3, 0, 0], chest: [-0.06, 0, 0], head: [0.12, 0, 0.04], rootY: 0.13 }]] },
  // one long sweep of the sleeve, the body turning with it
  sweep: { dur: 0.7, keys: [
    [0, { armR: [-0.9, 0, -0.85], foreR: [-0.3, 0, 0], armL: [-0.3, 0, 0.1], foreL: [-0.6, 0, 0], chest: [0, 0.6, 0], spine: [0, 0.3, 0], head: [0, -0.7, 0], rootY: 0.12 }],
    [0.4, { armR: [-1.45, 0, 0.6], foreR: [-0.1, 0, 0], handR: [0.2, 0, 0], armL: [0.3, 0, 0.4], foreL: [-0.4, 0, 0], chest: [0.06, -0.6, 0], spine: [0.03, -0.3, 0], head: [-0.04, 0.75, 0.06], rootRX: 0.1, rootY: 0.1 }],
    [0.7, { armR: [-1.2, 0, 0.7], foreR: [-0.3, 0, 0], handR: [0.3, 0, 0], armL: [0.25, 0, 0.35], foreL: [-0.4, 0, 0], chest: [0.05, -0.55, 0], spine: [0.03, -0.26, 0], head: [-0.03, 0.65, 0.05], rootRX: 0.07, rootY: 0.11 }],
    [1, { armR: [-0.4, 0, 0.1], chest: [0, -0.1, 0], head: [0, 0.1, 0], rootY: 0.12 }]] },
  // both sleeves lifted, then drawn down; pillars of ice answer
  slam: { dur: 0.7, keys: [
    [0, { armR: [-2.0, 0, -0.35], armL: [-2.0, 0, 0.35], foreR: [-0.4, 0, 0], foreL: [-0.4, 0, 0], chest: [-0.16, 0, 0], head: [-0.05, 0, 0], rootY: 0.22 }],
    [0.32, { armR: [-2.4, 0, -0.45], armL: [-2.4, 0, 0.45], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], chest: [-0.22, 0, 0], head: [-0.08, 0, 0], rootY: 0.28 }],
    [0.55, { armR: [-0.7, 0, -0.1], armL: [-0.7, 0, 0.1], foreR: [-0.05, 0, 0], foreL: [-0.05, 0, 0], handR: [-0.6, 0, 0], handL: [-0.6, 0, 0], chest: [0.24, 0, 0], spine: [0.1, 0, 0], head: [-0.1, 0, 0], rootY: 0.05 }],
    [0.78, { armR: [-0.6, 0, -0.12], armL: [-0.6, 0, 0.12], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], handR: [-0.5, 0, 0], handL: [-0.5, 0, 0], chest: [0.18, 0, 0], spine: [0.08, 0, 0], head: [-0.06, 0, 0], rootY: 0.07 }],
    [1, { armR: [-0.2, 0, -0.1], armL: [-0.2, 0, 0.1], chest: [0.03, 0, 0], rootY: 0.12 }]] },
  // slides forward, arms swept back, hair streaming
  lunge: { dur: 0.7, keys: [
    [0, { rootRX: -0.08, rootY: 0.14, armR: [-0.6, 0, 0.1], armL: [-0.6, 0, -0.1], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.05, 0, 0], head: [0.1, 0, 0] }],
    [0.35, { rootRX: 0.42, rootY: 0.12, armR: [0.75, 0, -0.35], armL: [0.75, 0, 0.35], foreR: [-0.05, 0, 0], foreL: [-0.05, 0, 0], chest: [0.12, 0, 0], head: [-0.48, 0, 0] }],
    [0.75, { rootRX: 0.34, rootY: 0.12, armR: [0.65, 0, -0.32], armL: [0.65, 0, 0.32], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], chest: [0.1, 0, 0], head: [-0.4, 0, 0] }],
    [1, { rootRX: 0.05, rootY: 0.12 }]] },
  // a flick of the fingers sends the icicles out
  throw: { dur: 0.6, keys: [
    [0, { armR: [-0.8, 0, 0.55], foreR: [-1.2, 0, 0], handR: [0.4, 0, 0], armL: [0.05, 0, 0.1], foreL: [-0.4, 0, 0], chest: [0.02, -0.4, 0], spine: [0, -0.15, 0], head: [0, 0.45, 0], rootY: 0.13 }],
    [0.35, { armR: [-1.5, 0, -0.35], foreR: [-0.05, 0, 0], handR: [-0.5, 0, 0], armL: [0.2, 0, 0.25], foreL: [-0.3, 0, 0], chest: [0.05, 0.4, 0], spine: [0.02, 0.15, 0], head: [-0.03, -0.45, 0.05], rootRX: 0.08, rootY: 0.12 }],
    [0.65, { armR: [-1.4, 0, -0.38], foreR: [-0.1, 0, 0], handR: [-0.2, 0, 0], armL: [0.18, 0, 0.25], foreL: [-0.3, 0, 0], chest: [0.04, 0.35, 0], spine: [0.02, 0.12, 0], head: [-0.02, -0.4, 0.05], rootRX: 0.06, rootY: 0.13 }],
    [1, { armR: [-0.4, 0, -0.1], chest: [0, 0.05, 0], rootY: 0.12 }]] },
  // no roar: she opens both arms, lifts her chin and the blizzard screams for her
  roar: { dur: 1.3, keys: [
    [0, { armR: [-0.9, 0, 0.5], armL: [-0.9, 0, -0.5], foreR: [-1.2, 0, 0], foreL: [-1.2, 0, 0], chest: [0.16, 0, 0], spine: [0.08, 0, 0], head: [0.3, 0, 0], rootY: 0.08 }],
    [0.28, { armR: [-0.75, 0, -0.95], armL: [-0.75, 0, 0.95], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], handR: [-0.4, 0, 0], handL: [-0.4, 0, 0], chest: [-0.2, 0, 0], spine: [-0.08, 0, 0], head: [-0.16, 0, 0], rootY: 0.3 }],
    [0.75, { armR: [-0.8, 0, -1.05], armL: [-0.8, 0, 1.05], foreR: [-0.12, 0, 0], foreL: [-0.12, 0, 0], handR: [-0.45, 0, 0], handL: [-0.45, 0, 0], chest: [-0.22, 0, 0], spine: [-0.08, 0, 0], head: [-0.18, 0, 0.05], rootY: 0.33 }],
    [1, { armR: [-0.2, 0, -0.3], armL: [-0.2, 0, 0.3], rootY: 0.14 }]] },
  // one hand held up as if a petal had landed on it
  pray: { dur: 1.2, keys: [
    [0, { armR: [-0.6, 0, 0.1], foreR: [-0.8, 0, 0], armL: [0, 0, 0.1], foreL: [-0.3, 0, 0], head: [0.15, 0, 0], rootY: 0.12 }],
    [0.35, { armR: [-1.95, 0, -0.2], foreR: [-0.25, 0, 0], handR: [-0.6, 0, 0], armL: [-0.25, 0, 0.5], foreL: [-0.3, 0, 0], chest: [-0.12, 0.12, 0], spine: [-0.05, 0, 0], head: [-0.14, 0.1, 0.08], rootY: 0.22 }],
    [0.75, { armR: [-2.05, 0, -0.25], foreR: [-0.2, 0, 0], handR: [-0.75, 0, 0], armL: [-0.3, 0, 0.55], foreL: [-0.3, 0, 0], chest: [-0.14, 0.1, 0], spine: [-0.05, 0, 0], head: [-0.17, 0.08, 0.1], rootY: 0.24 }],
    [1, { armR: [-1.0, 0, -0.1], foreR: [-0.4, 0, 0], armL: [-0.1, 0, 0.3], rootY: 0.14 }]] },
  hit: { dur: 0.4, keys: [
    [0, { chest: [-0.18, 0.22, 0.04], spine: [-0.08, 0.1, 0], head: [-0.12, -0.3, 0.14], armL: [-0.35, 0, 0.35], armR: [-0.35, 0, -0.35], rootRX: -0.1, rootY: 0.13 }], [1, { rootY: 0.12 }]] },
  // sinks into her own skirt, one sleeve over her face
  stun: { dur: 1.8, loop: true, keys: [
    [0, { chest: [0.3, 0, 0.06], spine: [0.18, 0, 0], head: [0.3, 0, 0.12], armR: [-1.0, 0, 0.5], foreR: [-1.3, 0, 0], armL: [-0.2, 0, 0], foreL: [-0.2, 0, 0], rootY: 0.05 }],
    [0.5, { chest: [0.34, 0, -0.04], spine: [0.2, 0, 0], head: [0.34, 0, 0.04], armR: [-1.05, 0, 0.5], foreR: [-1.35, 0, 0], armL: [-0.25, 0, 0], foreL: [-0.2, 0, 0], rootY: 0.04 }],
    [1, { chest: [0.3, 0, 0.06], spine: [0.18, 0, 0], head: [0.3, 0, 0.12], armR: [-1.0, 0, 0.5], foreR: [-1.3, 0, 0], armL: [-0.2, 0, 0], foreL: [-0.2, 0, 0], rootY: 0.05 }]] },
  // bows lower and lower; the game fades her out
  down: { dur: 1.1, hold: true, keys: [
    [0, { chest: [-0.1, 0, 0], head: [-0.2, 0, 0.1], armL: [-0.3, 0, 0.4], armR: [-0.3, 0, -0.4], rootY: 0.12 }],
    [1, { chest: [0.6, 0, 0], spine: [0.45, 0, 0], head: [0.4, 0, 0.08], armL: [-0.7, 0, 0], armR: [-0.7, 0, 0], foreL: [-0.2, 0, 0], foreR: [-0.2, 0, 0], rootRX: 0.12, rootY: 0.0 }]] },
};

const CHARACTERS = {
  donbee: { ...DONBEE, file: 'donbee.glb', anims: DONBEE_ANIMS, clips: { idle: { dur: 3.3, loop: true, blend: 0.8 }, walk: { speed: 1.5, gait: true, loop: true }, run: { speed: 5.4, gait: true, loop: true }, attack1: { action: 'bash' }, attack2: { action: 'slam' }, guard: { action: 'guard' }, hit: { action: 'hit' }, stomp: { action: 'stomp' }, victory: { setLoop: 'victory' } } },
  lantern: { ...LANTERN, file: 'lantern.glb', anims: LANTERN_ANIMS },
  fox: { ...FOX, file: 'fox.glb', anims: FOX_ANIMS },
  kappa: { ...KAPPA, file: 'kappa.glb', anims: KAPPA_ANIMS },
  tengu: { ...TENGU, file: 'tengu.glb', anims: TENGU_ANIMS },
  oni: { ...ONI, file: 'oni.glb', anims: ONI_ANIMS },
  hisame: { ...YUKI, file: 'hisame.glb', anims: YUKI_ANIMS },
};
