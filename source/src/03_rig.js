// ===== shared skeleton + procedural skinned model builder =====
// One bone hierarchy is defined here. Every hero, ghost and the boss is built on it:
// only proportions, parts and colors change. All animations target these bone names.
const BONES = [
  // name, parent
  ['root', -1], ['hips', 0], ['spine', 1], ['chest', 2], ['neck', 3], ['head', 4],
  ['armL', 3], ['foreL', 6], ['handL', 7],
  ['armR', 3], ['foreR', 9], ['handR', 10],
  ['thighL', 1], ['shinL', 12], ['footL', 13],
  ['thighR', 1], ['shinR', 15], ['footR', 16],
  ['tail', 1], ['tailTip', 18],
];
const BI = {}; BONES.forEach((b, i) => BI[b[0]] = i);

// default proportions (chibi hero ~1.6 units tall)
const BASE_P = {
  thigh: 0.30, shin: 0.28, torso: 0.46, neck: 0.06, headR: 0.36, shoulderW: 0.22,
  upper: 0.25, fore: 0.23, hipW: 0.11, bodyW: 0.22, bodyD: 0.17, armR: 0.065, legR: 0.08,
  handR: 0.085, foot: [0.11, 0.08, 0.2], tail: 0.0, belly: 1.0,
};

function bonePositions(P) {
  // bind pose (arms hanging down), offsets relative to parent
  const leg = P.thigh + P.shin + 0.05;
  return [
    [0, 0, 0],                         // root
    [0, leg, 0],                       // hips
    [0, P.torso * 0.45, 0],            // spine
    [0, P.torso * 0.45, 0],            // chest
    [0, P.torso * 0.12, 0],            // neck
    [0, P.neck, 0],                    // head
    [P.shoulderW, -0.02, 0], [0, -P.upper, 0], [0, -P.fore, 0],
    [-P.shoulderW, -0.02, 0], [0, -P.upper, 0], [0, -P.fore, 0],
    [P.hipW, -0.02, 0], [0, -P.thigh, 0], [0, -P.shin, 0],
    [-P.hipW, -0.02, 0], [0, -P.thigh, 0], [0, -P.shin, 0],
    [0, 0.02, -P.bodyD * 0.8], [0, -P.tail * 0.3, -P.tail * 0.7],
  ];
}

// ---------- geometry helpers ----------
const _v = new THREE.Vector3();
function partGeo(geo, color, weightFn, matrix) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  if (matrix) geo.applyMatrix4(matrix);
  const pos = geo.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(pos, i);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    const w = weightFn(_v);
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = w[k * 2] || 0; sw[i * 4 + k] = w[k * 2 + 1] || 0; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}
function mergeGeos(list) {
  let total = 0; list.forEach(g => total += g.attributes.position.count);
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'color', 'skinIndex', 'skinWeight'];
  names.forEach(nm => {
    const ref = list[0].attributes[nm], size = ref.itemSize;
    const arr = nm === 'skinIndex' ? new Uint16Array(total * size) : new Float32Array(total * size);
    let off = 0;
    list.forEach(g => { arr.set(g.attributes[nm].array, off); off += g.attributes[nm].count * size; });
    out.setAttribute(nm, nm === 'skinIndex' ? new THREE.Uint16BufferAttribute(arr, size) : new THREE.BufferAttribute(arr, size));
  });
  out.computeBoundingSphere();
  return out;
}
const M4 = () => new THREE.Matrix4();
function trs(p, r, s) {
  const m = M4();
  m.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))), new THREE.Vector3(...(s || [1, 1, 1])));
  return m;
}

// weight functions
const rigid = b => () => [b, 1];
function segWeights(bA, bB, pA, pB, blendIn, blendOut, parentBone) {
  // vertices along A->B belong to bA; near start blend with parent, near end blend with bB
  const ab = new THREE.Vector3().subVectors(pB, pA), len2 = ab.lengthSq();
  return v => {
    const t = _v.copy(v).sub(pA).dot(ab) / len2;
    const wEnd = blendOut ? smoothstep(0.72, 1.12, t) * 0.5 : 0;
    const wStart = blendIn && parentBone != null ? (1 - smoothstep(-0.12, 0.28, t)) * 0.5 : 0;
    const out = [bA, 1 - wEnd - wStart];
    if (wEnd > 0) out.push(bB, wEnd);
    if (wStart > 0) out.push(parentBone, wStart);
    return out;
  };
}

// ---------- the builder ----------
let TOON_GRAD = null;
function toonGradient() {
  if (TOON_GRAD) return TOON_GRAD;
  const d = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  TOON_GRAD = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  TOON_GRAD.minFilter = TOON_GRAD.magFilter = THREE.NearestFilter;
  TOON_GRAD.needsUpdate = true;
  return TOON_GRAD;
}
function outlineMaterial(width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x14101f, side: THREE.BackSide });
  m.customProgramCacheKey = () => 'outline' + width.toFixed(4);
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(objectNormal) * ${width.toFixed(4)};`);
  };
  return m;
}

function buildModel(def) {
  const P = Object.assign({}, BASE_P, def.P || {});
  const offs = bonePositions(P);
  // world bind positions
  const wp = [];
  BONES.forEach(([, parent], i) => {
    const o = new THREE.Vector3(...offs[i]);
    wp[i] = parent < 0 ? o : o.add(wp[parent]);
  });
  const C = def.colors;
  const parts = [];
  const add = (geo, color, wfn, m) => parts.push(partGeo(geo, color, wfn, m));
  const seg = 10;

  // torso: blended ellipsoid from hips to neck
  {
    const yH = wp[BI.hips].y - 0.06, yN = wp[BI.neck].y + 0.02, h = yN - yH;
    const g = new THREE.SphereGeometry(1, 14, 12);
    const m = trs([0, (yH + yN) / 2, 0], [0, 0, 0], [P.bodyW * P.belly, h / 2, P.bodyD * P.belly]);
    add(g, C.body, v => {
      const t = (v.y - yH) / h;
      if (t < 0.4) return [BI.hips, 1 - smoothstep(0.15, 0.4, t), BI.spine, smoothstep(0.15, 0.4, t)];
      return [BI.spine, 1 - smoothstep(0.45, 0.75, t), BI.chest, smoothstep(0.45, 0.75, t)];
    }, m);
    if (C.belt) add(new THREE.CylinderGeometry(P.bodyW * P.belly * 0.98, P.bodyW * P.belly * 0.98, 0.07, 14, 1),
      C.belt, rigid(BI.spine), trs([0, wp[BI.spine].y - 0.04, 0], null, [1, 1, P.bodyD / P.bodyW]));
  }
  // head
  const hc = wp[BI.head].clone().add(new THREE.Vector3(0, P.headR * 0.85, 0));
  const H = rigid(BI.head);
  add(new THREE.SphereGeometry(P.headR, 18, 14), C.skin, H, trs([hc.x, hc.y, hc.z], null, def.headScale || [1, 0.94, 0.96]));
  // eyes
  const eye = def.eyes || { n: 2, y: 0.0, x: 0.36, size: 0.17, color: 0x1b1530 };
  const eyeList = eye.n === 1 ? [0] : eye.n === 4 ? [-1, 1, -0.45, 0.45] : [-1, 1];
  eyeList.forEach((sx, i) => {
    const up = eye.n === 4 && i >= 2 ? 0.28 : 0;
    const ex = sx * eye.x * P.headR, ey = hc.y + (eye.y + up) * P.headR;
    const ez = hc.z + Math.sqrt(Math.max(0.01, 1 - (sx * eye.x) ** 2 - (eye.y + up) ** 2)) * P.headR * 0.93;
    const s = eye.size * P.headR * (up ? 0.7 : 1);
    add(new THREE.SphereGeometry(s, 10, 8), eye.white || 0xffffff, H, trs([ex, ey, ez - s * 0.2], null, [1, eye.tall || 1.25, 0.45]));
    add(new THREE.SphereGeometry(s * 0.62, 8, 6), eye.color, H, trs([ex, ey - s * 0.08, ez + s * 0.08], null, [1, eye.tall || 1.25, 0.45]));
    add(new THREE.SphereGeometry(s * 0.2, 6, 4), 0xffffff, H, trs([ex + s * 0.2, ey + s * 0.3, ez + s * 0.22], null, [1, 1, 0.5]));
  });
  // hair / hat / horns / ears (head accessories)
  (def.head || []).forEach(a => {
    const r = P.headR;
    if (a.t === 'cap') add(new THREE.SphereGeometry(r * (a.s || 1.06), 16, 10, 0, TAU, 0, Math.PI * (a.cover || 0.5)), a.c, H,
      trs([hc.x, hc.y + r * (a.dy || 0.02), hc.z - r * (a.dz || 0.06)], [a.tilt || -0.25, 0, 0]));
    if (a.t === 'bangs') for (let i = -2; i <= 2; i++) add(new THREE.ConeGeometry(r * 0.2, r * 0.5, 6), a.c, H,
      trs([hc.x + i * r * 0.22, hc.y + r * 0.62, hc.z + r * 0.72], [2.6, 0, i * 0.2]));
    if (a.t === 'spikes') for (let i = 0; i < (a.n || 5); i++) {
      const ang = (i / ((a.n || 5) - 1) - 0.5) * 2.2;
      add(new THREE.ConeGeometry(r * 0.22, r * 0.75, 6), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.7, hc.y + Math.cos(ang) * r * 0.75, hc.z - r * 0.25], [-0.5, 0, -ang * 0.9]));
    }
    if (a.t === 'horns') [-1, 1].forEach(s => add(new THREE.ConeGeometry(r * (a.w || 0.16), r * (a.h || 0.7), 7), a.c, H,
      trs([hc.x + s * r * (a.x || 0.55), hc.y + r * (a.y || 0.75), hc.z], [0, 0, -s * (a.ang || 0.45)])));
    if (a.t === 'ears') [-1, 1].forEach(s => add(new THREE.ConeGeometry(r * 0.28, r * 0.6, 4), a.c, H,
      trs([hc.x + s * r * 0.62, hc.y + r * 0.7, hc.z - r * 0.05], [0, 0.78, -s * 0.5])));
    if (a.t === 'helmet') { add(new THREE.SphereGeometry(r * 1.1, 16, 10, 0, TAU, 0, Math.PI * 0.55), a.c, H, trs([hc.x, hc.y + r * 0.05, hc.z]));
      add(new THREE.BoxGeometry(r * 0.18, r * 0.5, r * 0.18), a.c2 || a.c, H, trs([hc.x, hc.y + r * 1.05, hc.z])); }
    if (a.t === 'hood') add(new THREE.ConeGeometry(r * 1.18, r * 1.9, 12, 1, true), a.c, H, trs([hc.x, hc.y + r * 0.55, hc.z - r * 0.1], [-0.15, 0, 0]));
    if (a.t === 'tophat') { add(new THREE.CylinderGeometry(r * 0.5, r * 0.55, r * 0.8, 12), a.c, H, trs([hc.x, hc.y + r * 1.25, hc.z], [-0.1, 0, 0.1]));
      add(new THREE.CylinderGeometry(r * 0.85, r * 0.85, r * 0.08, 14), a.c, H, trs([hc.x, hc.y + r * 0.85, hc.z], [-0.1, 0, 0.1])); }
    if (a.t === 'crown') for (let i = 0; i < 5; i++) { const ang = (i / 5) * TAU;
      add(new THREE.ConeGeometry(r * 0.13, r * 0.55, 5), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.55, hc.y + r * 0.95, hc.z + Math.cos(ang) * r * 0.55])); }
    if (a.t === 'mouth') add(new THREE.SphereGeometry(r * (a.w || 0.22), 10, 6), a.c, H, trs([hc.x, hc.y - r * (a.y || 0.35), hc.z + r * 0.85], null, [1, a.h || 0.45, 0.35]));
    if (a.t === 'fangs') [-1, 1].forEach(s => add(new THREE.ConeGeometry(r * 0.06, r * 0.18, 5), 0xffffff, H,
      trs([hc.x + s * r * 0.12, hc.y - r * 0.42, hc.z + r * 0.86], [Math.PI, 0, 0])));
    if (a.t === 'scarf') add(new THREE.TorusGeometry(P.bodyW * 0.85, 0.05, 6, 14), a.c, rigid(BI.chest),
      trs([0, wp[BI.neck].y - 0.01, 0], [Math.PI / 2, 0, 0], [1, P.bodyD / P.bodyW + 0.1, 1]));
    if (a.t === 'blush') [-1, 1].forEach(s => add(new THREE.SphereGeometry(r * 0.12, 8, 6), a.c, H,
      trs([hc.x + s * r * 0.55, hc.y - r * 0.25, hc.z + r * 0.75], null, [1, 0.55, 0.3])));
  });

  // limbs (blended tubes)
  const tube = (bA, bB, rA, rB, color, parentBone) => {
    const pA = wp[bA], pB = wp[bB], len = pA.distanceTo(pB);
    const g = new THREE.CylinderGeometry(rB, rA, len, seg, 3);
    const mid = pA.clone().add(pB).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
    const m = M4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    add(g, color, segWeights(bA, bB, pA, pB, true, true, parentBone), m);
    // joint ball
    add(new THREE.SphereGeometry(rA, 8, 6), color, rigid(bA), trs([pA.x, pA.y, pA.z]));
  };
  const armC = C.arm || C.body, legC = C.leg || C.body;
  ['L', 'R'].forEach(s => {
    tube(BI['arm' + s], BI['fore' + s], P.armR, P.armR * 0.9, armC, BI.chest);
    tube(BI['fore' + s], BI['hand' + s], P.armR * 0.9, P.armR * 0.8, C.fore || armC, BI['arm' + s]);
    const hp = wp[BI['hand' + s]];
    add(new THREE.SphereGeometry(P.handR, 10, 8), C.hand || C.skin, rigid(BI['hand' + s]), trs([hp.x, hp.y - P.handR * 0.6, hp.z]));
    tube(BI['thigh' + s], BI['shin' + s], P.legR, P.legR * 0.9, legC, BI.hips);
    tube(BI['shin' + s], BI['foot' + s], P.legR * 0.9, P.legR * 0.8, C.shin || legC, BI['thigh' + s]);
    const fp = wp[BI['foot' + s]], f = P.foot;
    add(new THREE.SphereGeometry(1, 10, 8), C.foot || 0x2b2433, rigid(BI['foot' + s]), trs([fp.x, fp.y - f[1] * 0.3, fp.z + f[2] * 0.3], null, f));
  });
  if (P.tail > 0) {
    const pA = wp[BI.tail], pB = wp[BI.tailTip];
    const g = new THREE.ConeGeometry(P.tail * 0.22, pA.distanceTo(pB) * 1.6, 8);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
    const mid = pA.clone().lerp(pB, 0.75);
    add(g, C.tail || C.body, v => { const t = clamp((v.distanceTo(pA)) / (pA.distanceTo(pB) * 1.6), 0, 1); return [BI.tail, 1 - t, BI.tailTip, t]; },
      M4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  }
  // body extras
  (def.body || []).forEach(a => {
    const ch = wp[BI.chest], sp = wp[BI.spine], hp = wp[BI.hips];
    if (a.t === 'cape') add(new THREE.ConeGeometry(P.bodyW * 1.5, (wp[BI.neck].y - hp.y) * 1.5, 14, 4, true, Math.PI * 0.6, Math.PI * 0.8), a.c,
      v => { const t = clamp((wp[BI.neck].y - v.y) / ((wp[BI.neck].y - hp.y) * 1.5), 0, 1); return [BI.chest, 1 - t * 0.6, BI.hips, t * 0.6]; },
      trs([0, wp[BI.neck].y - (wp[BI.neck].y - hp.y) * 0.65, -P.bodyD * 0.4]));
    if (a.t === 'skirt') add(new THREE.CylinderGeometry(P.bodyW * 0.95, P.bodyW * (a.flare || 1.45), a.h || 0.25, 14, 2, true), a.c,
      v => [BI.hips, 1], trs([0, hp.y - (a.h || 0.25) * 0.4, 0], null, [1, 1, P.bodyD / P.bodyW * 1.1]));
    if (a.t === 'pack') { // lantern backpack (signature of the team)
      add(new THREE.BoxGeometry(P.bodyW * 1.1, P.torso * 0.55, P.bodyD * 0.8), a.c, rigid(BI.chest), trs([0, ch.y - 0.02, -P.bodyD - P.bodyD * 0.25]));
      add(new THREE.CylinderGeometry(P.bodyW * 0.32, P.bodyW * 0.32, P.torso * 0.4, 10), a.glow, rigid(BI.chest), trs([0, ch.y + P.torso * 0.32, -P.bodyD - P.bodyD * 0.3]));
      add(new THREE.ConeGeometry(P.bodyW * 0.42, P.torso * 0.18, 10), a.c, rigid(BI.chest), trs([0, ch.y + P.torso * 0.6, -P.bodyD - P.bodyD * 0.3]));
    }
    if (a.t === 'pads') [-1, 1].forEach(s => add(new THREE.SphereGeometry(P.armR * 2.1, 10, 8, 0, TAU, 0, Math.PI / 2), a.c, rigid(BI[s > 0 ? 'armL' : 'armR']),
      trs([s * P.shoulderW, wp[BI.armL].y + 0.02, 0], null, [1, 0.8, 1])));
    if (a.t === 'spikesBack') for (let i = 0; i < 4; i++) add(new THREE.ConeGeometry(P.bodyW * 0.18, P.bodyW * 0.6, 6), a.c,
      rigid(i < 2 ? BI.chest : BI.spine), trs([0, ch.y + 0.1 - i * P.torso * 0.22, -P.bodyD * 0.95], [-1.2, 0, 0]));
    if (a.t === 'ghostTail') add(new THREE.ConeGeometry(P.bodyW * 0.9, P.thigh * 2.2, 12, 1), a.c, rigid(BI.hips),
      trs([0, hp.y - P.thigh * 0.9, -0.05], [Math.PI + 0.25, 0, 0]));
    if (a.t === 'belly') add(new THREE.SphereGeometry(P.bodyW * 0.7, 12, 8), a.c, v => [BI.spine, 0.6, BI.hips, 0.4],
      trs([0, sp.y - 0.03, P.bodyD * 0.55], null, [1, 1.1, 0.5]));
  });

  const geo = mergeGeos(parts);
  // bones
  const bones = BONES.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
  BONES.forEach(([, parent], i) => { bones[i].position.set(...offs[i]); if (parent >= 0) bones[parent].add(bones[i]); });
  const skeleton = new THREE.Skeleton(bones);
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
  mat.emissive = new THREE.Color(0x000000);
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(bones[0]);
  mesh.bind(skeleton);
  mesh.frustumCulled = false;
  const outline = new THREE.SkinnedMesh(geo, outlineMaterial(def.outline || 0.018));
  outline.bind(skeleton, mesh.bindMatrix);
  outline.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh); group.add(outline);
  const scale = def.scale || 1;
  group.scale.setScalar(scale);

  // props attached to bones (weapons etc.)
  const B = {}; bones.forEach(b => B[b.name] = b);
  (def.props || []).forEach(pr => {
    const obj = makeProp(pr, P);
    if (obj) B[pr.bone].add(obj);
  });
  return { group, mesh, outline, bones: B, P, mat, height: (wp[BI.head].y + P.headR * 1.8) * scale };
}

const _propMats = {};
function propMat(color, glow) {
  const k = color + (glow ? 'g' : '');
  if (!_propMats[k]) _propMats[k] = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
  return _propMats[k];
}
function makeProp(pr, P) {
  const g = new THREE.Group();
  const y = -P.handR * 0.6;
  if (pr.t === 'blade') { // lantern-staff blade (attacker)
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 6), propMat(0x4a2d1e)); h.position.y = 0;
    const gd = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), propMat(0xffc94a));
    gd.position.y = 0.16;
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.75, 0.025), propMat(0xfff1d6, true)); bl.position.y = 0.55;
    g.add(h, gd, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'shield') {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 8), propMat(0x5a7db8));
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 8), propMat(0xe8c15a));
    const st = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), propMat(0xffe7a0, true));
    st.position.y = 0.05; r.rotation.x = Math.PI / 2;
    g.add(s, r, st); g.rotation.z = Math.PI / 2; g.position.set(0.1, y, 0.06);
  }
  if (pr.t === 'hammer') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 6), propMat(0x5a3b26));
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.22), propMat(0x8b8f9c));
    hd.position.y = 0.4; h.position.y = 0.05;
    g.add(h, hd); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'wand') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.7, 6), propMat(0xe9e2c7));
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), propMat(pr.c || 0x8dffb5, true));
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 4), propMat(0x3fae6a));
    orb.position.y = 0.4; leaf.position.set(0.08, 0.32, 0); leaf.rotation.z = -0.8; h.position.y = 0.05;
    g.add(h, orb, leaf); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'bow') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 6, 16, Math.PI * 1.1), propMat(0x7a4fd0));
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.66, 3), propMat(0xfff6c8, true));
    arc.rotation.z = Math.PI / 2 - Math.PI * 0.55; str.position.x = -0.02;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), propMat(0xb9a4ff, true)); gem.position.x = 0.38;
    g.add(arc, str, gem); g.rotation.y = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'dagger') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 6), propMat(0x2b1d14));
    const bl = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.42, 4), propMat(0xcff6ff, true)); bl.position.y = 0.28;
    g.add(h, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'fist') {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), propMat(0xb8652a));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 6, 12), propMat(0xe8c15a)); band.rotation.x = Math.PI / 2; band.position.y = 0.1;
    f.scale.set(1, 0.95, 1.1); g.add(f, band); g.position.set(0, y - 0.04, 0.02);
  }
  if (pr.t === 'bell') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6), propMat(0xffe6f2));
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8, 0, TAU, 0, Math.PI * 0.6), propMat(0xffd34a));
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), propMat(0xfff4b0, true));
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 5, 10), propMat(0xe86aa8));
    h.position.y = 0.05; b.position.y = 0.42; b.rotation.x = Math.PI; c.position.y = 0.32; rib.position.y = 0.3;
    g.add(h, b, c, rib); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'claw') {
    for (let i = -1; i <= 1; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05 * pr.s, 0.3 * pr.s, 5), propMat(pr.c || 0xe8e0ff));
      c.position.set(i * 0.07 * pr.s, y - 0.15 * pr.s, 0.05); c.rotation.x = Math.PI; g.add(c); }
  }
  if (pr.t === 'flame') {
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12 * (pr.s || 1), 0), propMat(pr.c || 0xb78cff, true));
    f.position.y = y - 0.05; g.add(f); g.userData.spin = true;
  }
  return g;
}

// ---------- animation: keyframed poses on the shared bones ----------
// pose: { bone: [rx, ry, rz] }, plus special keys: rootY (height offset), rootRX (body pitch), rootRY (spin)
const ANIMS = {
  slash1: { dur: 0.32, keys: [[0, { armR: [-2.2, 0, -0.6], chest: [0, 0.5, 0], foreR: [-0.6, 0, 0] }], [0.35, { armR: [-1.2, 0, 0.9], chest: [0, -0.5, 0], foreR: [-0.1, 0, 0], rootRX: 0.12 }], [1, { armR: [-0.9, 0, 0.6], chest: [0, -0.3, 0] }]] },
  slash2: { dur: 0.32, keys: [[0, { armR: [-1.0, 0, 1.0], chest: [0, -0.5, 0] }], [0.35, { armR: [-1.6, 0, -1.1], chest: [0, 0.6, 0], rootRX: 0.12 }], [1, { armR: [-1.2, 0, -0.8], chest: [0, 0.4, 0] }]] },
  slash3: { dur: 0.5, keys: [[0, { armR: [-3.0, 0, 0], armL: [-2.6, 0, 0], chest: [-0.3, 0, 0], rootY: 0.1 }], [0.3, { armR: [-3.1, 0, 0], armL: [-2.8, 0, 0], rootY: 0.35, chest: [-0.4, 0, 0] }], [0.55, { armR: [-0.8, 0, 0], armL: [-0.6, 0, 0], chest: [0.5, 0, 0], rootRX: 0.3, rootY: 0 }], [1, { armR: [-0.6, 0, 0], armL: [-0.4, 0, 0], chest: [0.3, 0, 0] }]] },
  dash: { dur: 0.4, keys: [[0, { armR: [-1.6, 0, 0], chest: [0.3, 0, 0], rootRX: 0.4 }], [1, { armR: [-1.5, 0, 0], chest: [0.3, 0, 0], rootRX: 0.3 }]] },
  spin: { dur: 2.2, keys: [[0, { armR: [-1.57, 0, -1.4], armL: [-1.57, 0, 1.4], rootRY: 0 }], [1, { armR: [-1.57, 0, -1.4], armL: [-1.57, 0, 1.4], rootRY: TAU * 7 }]] },
  slam: { dur: 0.55, keys: [[0, { armR: [-2.9, 0, 0.2], armL: [-2.9, 0, -0.2], chest: [-0.3, 0, 0] }], [0.45, { armR: [-3.0, 0, 0.2], armL: [-3.0, 0, -0.2], rootY: 0.15 }], [0.65, { armR: [-1.0, 0, 0.2], armL: [-1.0, 0, -0.2], chest: [0.5, 0, 0], rootRX: 0.3 }], [1, { armR: [-0.8, 0, 0.2], armL: [-0.8, 0, -0.2], chest: [0.3, 0, 0] }]] },
  bash: { dur: 0.38, keys: [[0, { armL: [-0.6, 0.5, 0.3], chest: [0, 0.6, 0] }], [0.4, { armL: [-1.6, -0.3, -0.2], chest: [0, -0.5, 0], rootRX: 0.15 }], [1, { armL: [-1.4, 0, 0], chest: [0, -0.3, 0] }]] },
  guard: { dur: 0.5, keys: [[0, { armL: [-1.4, 0, -0.5], foreL: [-0.6, 0, 0], thighL: [-0.4, 0, 0], thighR: [0.3, 0, 0], rootY: -0.06 }], [1, { armL: [-1.5, 0, -0.6], foreL: [-0.7, 0, 0], thighL: [-0.4, 0, 0], thighR: [0.3, 0, 0], rootY: -0.06 }]] },
  stomp: { dur: 0.8, keys: [[0, { thighR: [-1.6, 0, 0], shinR: [1.2, 0, 0], armL: [-0.3, 0, 1.2], armR: [-0.3, 0, -1.2], rootY: 0.1 }], [0.4, { thighR: [-1.8, 0, 0], shinR: [1.3, 0, 0], armL: [-0.2, 0, 1.6], armR: [-0.2, 0, -1.6], rootY: 0.35 }], [0.55, { thighR: [-0.3, 0, 0], shinR: [0.3, 0, 0], rootY: -0.12, chest: [0.4, 0, 0] }], [1, { rootY: 0 }]] },
  shoot: { dur: 0.26, keys: [[0, { armL: [-1.57, 0, 0], armR: [-1.4, 0, 0.3], foreR: [-1.2, 0, 0], chest: [0, -0.5, 0] }], [0.5, { armL: [-1.57, 0, 0], armR: [-1.5, 0, 0.6], foreR: [-0.4, 0, 0], chest: [0, -0.5, 0] }], [1, { armL: [-1.4, 0, 0], armR: [-1.2, 0, 0.3], chest: [0, -0.4, 0] }]] },
  bigshot: { dur: 0.6, keys: [[0, { armL: [-1.57, 0, 0], armR: [-1.5, 0, 0.3], foreR: [-1.4, 0, 0], chest: [0, -0.6, 0], rootRX: -0.1 }], [0.6, { armL: [-1.6, 0, 0], armR: [-1.6, 0, 0.9], foreR: [-0.3, 0, 0], chest: [0, -0.7, 0], rootRX: -0.2 }], [1, { armL: [-1.4, 0, 0], armR: [-1.0, 0, 0.3] }]] },
  cast: { dur: 0.42, keys: [[0, { armR: [-1.0, 0, 0], foreR: [-0.8, 0, 0] }], [0.4, { armR: [-1.8, 0, 0], foreR: [-0.1, 0, 0], chest: [0, -0.3, 0] }], [1, { armR: [-1.3, 0, 0], foreR: [-0.3, 0, 0] }]] },
  pray: { dur: 1.0, keys: [[0, { armR: [-2.8, 0, -0.4], armL: [-2.8, 0, 0.4], head: [-0.4, 0, 0], rootY: 0.05 }], [0.5, { armR: [-3.0, 0, -0.7], armL: [-3.0, 0, 0.7], head: [-0.5, 0, 0], rootY: 0.25 }], [1, { armR: [-2.9, 0, -0.5], armL: [-2.9, 0, 0.5], rootY: 0.1 }]] },
  roll: { dur: 0.42, keys: [[0, { rootRX: 0, rootY: 0.05, thighL: [-1.5, 0, 0], thighR: [-1.5, 0, 0], shinL: [2, 0, 0], shinR: [2, 0, 0], armL: [-1, 0, 0], armR: [-1, 0, 0], chest: [0.6, 0, 0] }], [0.8, { rootRX: TAU, rootY: 0.25, thighL: [-1.5, 0, 0], thighR: [-1.5, 0, 0], shinL: [2, 0, 0], shinR: [2, 0, 0], armL: [-1, 0, 0], armR: [-1, 0, 0], chest: [0.6, 0, 0] }], [1, { rootRX: TAU, rootY: 0 }]] },
  hit: { dur: 0.3, keys: [[0, { chest: [-0.5, 0, 0], head: [-0.4, 0, 0], armL: [-0.4, 0, 0.6], armR: [-0.4, 0, -0.6], rootRX: -0.15 }], [1, {}]] },
  lunge: { dur: 0.45, keys: [[0, { armR: [-2.4, 0, -0.3], armL: [-2.4, 0, 0.3], chest: [-0.3, 0, 0] }], [0.5, { armR: [-1.2, 0, -0.1], armL: [-1.2, 0, 0.1], chest: [0.5, 0, 0], rootRX: 0.35 }], [1, { armR: [-0.9, 0, 0], armL: [-0.9, 0, 0], chest: [0.2, 0, 0] }]] },
  windup: { dur: 1.0, loop: true, keys: [[0, { armR: [-2.6, 0, -0.5], armL: [-2.6, 0, 0.5], chest: [-0.35, 0, 0], rootY: 0.03 }], [0.5, { armR: [-2.8, 0, -0.6], armL: [-2.8, 0, 0.6], chest: [-0.45, 0, 0], rootY: 0.08 }], [1, { armR: [-2.6, 0, -0.5], armL: [-2.6, 0, 0.5], chest: [-0.35, 0, 0], rootY: 0.03 }]] },
  sweep: { dur: 0.6, keys: [[0, { armR: [-1.57, 0, -1.3], chest: [0, 1.0, 0] }], [0.45, { armR: [-1.57, 0, 0.6], chest: [0, -1.0, 0], rootRX: 0.1 }], [1, { armR: [-1.2, 0, 0.3], chest: [0, -0.6, 0] }]] },
  throw: { dur: 0.45, keys: [[0, { armR: [-2.8, 0, -0.2], chest: [-0.2, 0.4, 0] }], [0.45, { armR: [-1.2, 0, 0], chest: [0.3, -0.3, 0] }], [1, { armR: [-0.8, 0, 0] }]] },
  roar: { dur: 1.2, keys: [[0, { armR: [-0.4, 0, -1.6], armL: [-0.4, 0, 1.6], head: [-0.6, 0, 0], chest: [-0.4, 0, 0] }], [0.5, { armR: [-0.6, 0, -2.0], armL: [-0.6, 0, 2.0], head: [-0.8, 0, 0], chest: [-0.5, 0, 0], rootY: 0.1 }], [1, { armR: [-0.4, 0, -1.6], armL: [-0.4, 0, 1.6] }]] },
  stun: { dur: 1.0, loop: true, keys: [[0, { head: [0.5, 0, 0.3], chest: [0.4, 0, 0.1], armL: [0.2, 0, 0.2], armR: [0.2, 0, -0.2], rootY: -0.1 }], [0.5, { head: [0.5, 0, -0.3], chest: [0.4, 0, -0.1], armL: [0.2, 0, 0.3], armR: [0.2, 0, -0.3], rootY: -0.12 }], [1, { head: [0.5, 0, 0.3], chest: [0.4, 0, 0.1], armL: [0.2, 0, 0.2], armR: [0.2, 0, -0.2], rootY: -0.1 }]] },
  down: { dur: 0.6, hold: true, keys: [[0, { rootRX: -0.2 }], [1, { rootRX: -1.5, rootY: -0.25, armL: [-2.6, 0, 0.5], armR: [-2.6, 0, -0.5], head: [0.3, 0, 0], thighL: [-0.2, 0, 0.2], thighR: [-0.2, 0, -0.2] }]] },
  victory: { dur: 1.2, loop: true, keys: [[0, { armR: [-3.0, 0, -0.3], armL: [-0.3, 0, 0.4], rootY: 0 }], [0.5, { armR: [-3.1, 0, -0.5], armL: [-0.3, 0, 0.6], rootY: 0.18, head: [-0.2, 0, 0] }], [1, { armR: [-3.0, 0, -0.3], armL: [-0.3, 0, 0.4], rootY: 0 }]] },
  wave: { dur: 1.0, loop: true, keys: [[0, { armR: [-2.6, 0, -0.6], foreR: [-0.6, 0, 0] }], [0.5, { armR: [-2.6, 0, -0.9], foreR: [-0.2, 0, 0], head: [0, 0, 0.15] }], [1, { armR: [-2.6, 0, -0.6], foreR: [-0.6, 0, 0] }]] },
};
const ANIM_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'tail', 'tailTip'];

function samplePose(anim, t, out, w) {
  const keys = anim.keys;
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, p0] = keys[i], [t1, p1] = keys[Math.min(i + 1, keys.length - 1)];
  const f = t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 0;
  const seen = new Set();
  for (const k in p0) seen.add(k); for (const k in p1) seen.add(k);
  for (const k of seen) {
    const a = p0[k], b = p1[k];
    if (typeof (a ?? b) === 'number') { const v = lerp(a || 0, b || 0, f); out[k] = lerp(out[k] || 0, v, w); }
    else {
      const aa = a || [0, 0, 0], bb = b || [0, 0, 0], o = out[k] || (out[k] = [0, 0, 0]);
      for (let j = 0; j < 3; j++) o[j] = lerp(o[j], lerp(aa[j], bb[j], f), w);
    }
  }
}

class Animator {
  constructor(model, style) {
    this.m = model; this.style = style || 'hero';
    this.t = Math.random() * 10; this.speed = 0; this.action = null; this.at = 0; this.aw = 0;
    this.loopAction = null; this.lw = 0; this.pose = {};
    this.baseHipsY = model.bones.hips.position.y;
  }
  play(name, speedMul = 1) { const a = ANIMS[name]; if (!a) return; this.action = a; this.at = 0; this.aw = 1; this.aspeed = speedMul; this.aname = name; this.seq = (this.seq || 0) + 1; }
  setLoop(name) { this.loopAction = name ? ANIMS[name] : null; this.loopName = name; if (name) this.lt = 0; }
  update(dt, speed) {
    this.t += dt;
    this.speed = lerp(this.speed, speed, clamp(dt * 10, 0, 1));
    const P = this.pose; for (const k in P) delete P[k];
    const run = clamp(this.speed / 5, 0, 1), t = this.t;
    const ghost = this.style === 'ghost', heavy = this.style === 'heavy';
    // locomotion
    const fr = (heavy ? 7 : 11) * (0.6 + run * 0.6);
    const s = Math.sin(t * fr), c = Math.cos(t * fr);
    const sw = ghost ? 0.25 * run : (heavy ? 0.6 : 0.95) * run;
    const idle = Math.sin(t * 2.2);
    P.thighL = [-s * sw, 0, 0.03]; P.thighR = [s * sw, 0, -0.03];
    P.shinL = [Math.max(0, c) * sw * 1.2, 0, 0]; P.shinR = [Math.max(0, -c) * sw * 1.2, 0, 0];
    P.armL = [s * sw * 0.9, 0, 0.12 + (1 - run) * 0.05 * idle]; P.armR = [-s * sw * 0.9, 0, -0.12 - (1 - run) * 0.05 * idle];
    P.foreL = [-0.3 - run * 0.5, 0, 0]; P.foreR = [-0.3 - run * 0.5, 0, 0];
    P.chest = [0.06 * idle * (1 - run) + run * 0.12, 0, 0]; P.spine = [run * 0.08, -s * 0.12 * run, 0];
    P.head = [-0.04 * idle, 0, 0];
    P.tail = [0.3 + 0.2 * Math.sin(t * 3), Math.sin(t * 4) * 0.5, 0]; P.tailTip = [0.3, Math.sin(t * 4 + 1) * 0.4, 0];
    P.rootY = Math.abs(s) * 0.08 * run + idle * 0.012 + (ghost ? 0.12 + Math.sin(t * 2.6) * 0.07 : 0);
    P.rootRX = run * (ghost ? 0.3 : 0.12); P.rootRY = 0;
    // looping action layer (windup, stun, victory, guard...)
    if (this.loopAction) {
      this.lw = Math.min(1, this.lw + dt * 8); this.lt = (this.lt + dt / this.loopAction.dur) % 1;
      samplePose(this.loopAction, this.lt, P, this.lw);
    } else this.lw = 0;
    // one-shot action layer
    if (this.action) {
      this.at += dt * (this.aspeed || 1) / this.action.dur;
      if (this.at >= 1) {
        if (this.action.hold) this.at = 1; else { this.aw -= dt * 10; }
      }
      if (this.aw <= 0) this.action = null;
      else samplePose(this.action, Math.min(1, this.at), P, Math.min(1, this.aw));
    }
    // apply
    const B = this.m.bones;
    for (const name of ANIM_BONES) { const r = P[name]; const b = B[name]; if (r) b.rotation.set(r[0], r[1], r[2]); else b.rotation.set(0, 0, 0); }
    B.hips.position.y = this.baseHipsY + (P.rootY || 0);
    B.root.rotation.set(P.rootRX || 0, P.rootRY || 0, 0);
    // pivot the body pitch around the hips so rolls look right
    if (P.rootRX) {
      const h = this.baseHipsY * 0.6;
      B.root.position.set(0, h - h * Math.cos(P.rootRX), -h * Math.sin(P.rootRX));
    } else B.root.position.set(0, 0, 0);
  }
}
