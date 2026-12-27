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
      // a: pitch (x), b: sideways (z for hanging parts, y for parts that point back)
      const ka = (back ? j[1] * -0.5 : (j[2] + ds) * 0.55) * G, kb = (back ? j[0] * 0.5 : j[0] * -0.55) * G - dy * (c.turn ?? 1) * (back ? 5 : 2.2);
      const ta = back ? drag * (c.lift ?? 0.5) : drag;
      const st = c.stretch && pose[c.stretch] ? 1 + pose[c.stretch][0] : 1; // a pose can make a chain longer, e.g. the tongue in an attack
      o.bones.forEach((b, i) => {
        if (c.stretch && i) b.position.copy(o.len[i]).multiplyScalar(st);
        const s = o.s[i], f = i / Math.max(1, o.bones.length - 1), K = K0 * (1 - 0.55 * f), D = D0 * (1 - 0.25 * f), pa = i ? o.s[i - 1][0] : 0, pb = i ? o.s[i - 1][2] : 0, tA = ta / o.bones.length * 1.6 + pa * 0.45, tB = pb * 0.45;
        s[1] += ka * (1 + f); s[3] += kb * (1 + f);
        for (let k = 0; k < n; k++) { s[1] += ((tA - s[0]) * K - s[1] * D) * h; s[0] += s[1] * h; s[3] += ((tB - s[2]) * K - s[3] * D) * h; s[2] += s[3] * h; }
        s[0] = Math.max(-L, Math.min(L, s[0])); s[2] = Math.max(-L, Math.min(L, s[2]));
        const ph = this.t * (w.speed ?? 1.8) + (w.phase || 0) - i * (w.lag ?? 0.7), r = pose[b.name] || [0, 0, 0], a = s[0] + (w.pitch || 0) * Math.sin(ph) * (0.6 + 0.6 * f), e = s[2] + (w.side || 0) * Math.sin(ph * 0.83 + 1.1) * (0.6 + 0.6 * f);
        if (back) b.rotation.set(r[0] + a, r[1] + e, r[2]); else b.rotation.set(r[0] + a, r[1], r[2] + e);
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

const CHARACTERS = {
  donbee: { ...DONBEE, file: 'donbee.glb', anims: DONBEE_ANIMS, clips: { idle: { dur: 3.3, loop: true, blend: 0.8 }, walk: { speed: 1.5, gait: true, loop: true }, run: { speed: 5.4, gait: true, loop: true }, attack1: { action: 'bash' }, attack2: { action: 'slam' }, guard: { action: 'guard' }, hit: { action: 'hit' }, stomp: { action: 'stomp' }, victory: { setLoop: 'victory' } } },
  lantern: { ...LANTERN, file: 'lantern.glb', anims: LANTERN_ANIMS },
};
