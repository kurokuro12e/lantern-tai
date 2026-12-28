// Textured characters made from the user's own pictures: loader, model builder and soft-part motion.
// No imports: pass the game's own objects in ctx = { THREE, toonGradient, samplePose }.
// Joint names are the game's (BONES in 03_rig.js) with no rest rotation, so the game's Animator drives them as they are.

// ---- 1. file -> body (geometry, texture and joints). Unlike loadBodies this keeps the uv and the picture.
export function bodyFromGLTF(ctx, gltf) {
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
export function buildTexturedModel(ctx, body, spec) {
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
export class SoftParts {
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
