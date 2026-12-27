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
  // four soft steps, blended at the edges, so curved surfaces shade smoothly but still read as hand-painted
  const d = new Uint8Array([84, 84, 84, 255, 140, 140, 140, 255, 205, 205, 205, 255, 255, 255, 255, 255]);
  TOON_GRAD = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  TOON_GRAD.minFilter = TOON_GRAD.magFilter = THREE.LinearFilter;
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

// smoother shapes: every curved part of a character gets more segments (fewer on slow phones)
const MODEL_DETAIL = (() => { if (typeof globalThis !== 'undefined' && globalThis.__MODEL_DETAIL) return globalThis.__MODEL_DETAIL; try { const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 8, mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 8; return cores <= 4 || mem <= 2 ? 1.25 : 1.75; } catch (e) { return 1.5; } })();
const _seg = (n, min) => Math.max(min, Math.round((n === undefined ? 12 : n) * MODEL_DETAIL));
class SphereG extends THREE.SphereGeometry { constructor(r, w, h, ...a) { super(r, _seg(w ?? 32, 4), _seg(h ?? 16, 3), ...a); } }
class CylinderG extends THREE.CylinderGeometry { constructor(rt, rb, h, rs, hs, ...a) { super(rt, rb, h, _seg(rs ?? 32, 4), hs ?? 1, ...a); } }
class ConeG extends THREE.ConeGeometry { constructor(r, h, rs, hs, ...a) { super(r, h, rs !== undefined && rs <= 6 ? rs : _seg(rs ?? 32, 4), hs ?? 1, ...a); } }
class CapsuleG extends THREE.CapsuleGeometry { constructor(r, l, cs, rs, ...a) { super(r, l, _seg(cs ?? 4, 2), _seg(rs ?? 8, 4), ...a); } }
class TorusG extends THREE.TorusGeometry { constructor(r, t, rs, ts, ...a) { super(r, t, _seg(rs ?? 12, 3), _seg(ts ?? 48, 6), ...a); } }
const GLB_BODIES = {};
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
    const g = new SphereG(1, 14, 12);
    const m = trs([0, (yH + yN) / 2, 0], [0, 0, 0], [P.bodyW * P.belly, h / 2, P.bodyD * P.belly]);
    add(g, C.body, v => {
      const t = (v.y - yH) / h;
      if (t < 0.4) return [BI.hips, 1 - smoothstep(0.15, 0.4, t), BI.spine, smoothstep(0.15, 0.4, t)];
      return [BI.spine, 1 - smoothstep(0.45, 0.75, t), BI.chest, smoothstep(0.45, 0.75, t)];
    }, m);
    if (C.belt) add(new CylinderG(P.bodyW * P.belly * 0.98, P.bodyW * P.belly * 0.98, 0.07, 14, 1),
      C.belt, rigid(BI.spine), trs([0, wp[BI.spine].y - 0.04, 0], null, [1, 1, P.bodyD / P.bodyW]));
  }
  // head
  const hc = wp[BI.head].clone().add(new THREE.Vector3(0, P.headR * 0.85, 0));
  const H = rigid(BI.head);
  add(new SphereG(P.headR, 18, 14), C.skin, H, trs([hc.x, hc.y, hc.z], null, def.headScale || [1, 0.94, 0.96]));
  // eyes
  const eye = def.eyes || { n: 2, y: 0.0, x: 0.36, size: 0.17, color: 0x1b1530 };
  const eyeList = eye.n === 1 ? [0] : eye.n === 4 ? [-1, 1, -0.45, 0.45] : [-1, 1];
  eyeList.forEach((sx, i) => {
    const up = eye.n === 4 && i >= 2 ? 0.28 : 0;
    const ex = sx * eye.x * P.headR, ey = hc.y + (eye.y + up) * P.headR;
    const ez = hc.z + Math.sqrt(Math.max(0.01, 1 - (sx * eye.x) ** 2 - (eye.y + up) ** 2)) * P.headR * 0.93;
    const s = eye.size * P.headR * (up ? 0.7 : 1);
    add(new SphereG(s, 10, 8), eye.white || 0xffffff, H, trs([ex, ey, ez - s * 0.2], null, [1, eye.tall || 1.25, 0.45]));
    add(new SphereG(s * 0.62, 8, 6), eye.color, H, trs([ex, ey - s * 0.08, ez + s * 0.08], null, [1, eye.tall || 1.25, 0.45]));
    add(new SphereG(s * 0.2, 6, 4), 0xffffff, H, trs([ex + s * 0.2, ey + s * 0.3, ez + s * 0.22], null, [1, 1, 0.5]));
  });
  // hair / hat / horns / ears (head accessories)
  (def.head || []).forEach(a => {
    const r = P.headR;
    if (a.t === 'cap') add(new SphereG(r * (a.s || 1.06), 16, 10, 0, TAU, 0, Math.PI * (a.cover || 0.5)), a.c, H,
      trs([hc.x, hc.y + r * (a.dy || 0.02), hc.z - r * (a.dz || 0.06)], [a.tilt || -0.25, 0, 0]));
    if (a.t === 'bangs') for (let i = -2; i <= 2; i++) add(new ConeG(r * 0.2, r * 0.5, 6), a.c, H,
      trs([hc.x + i * r * 0.22, hc.y + r * 0.62, hc.z + r * 0.72], [2.6, 0, i * 0.2]));
    if (a.t === 'spikes') for (let i = 0; i < (a.n || 5); i++) {
      const ang = (i / ((a.n || 5) - 1) - 0.5) * 2.2;
      add(new ConeG(r * 0.22, r * 0.75, 6), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.7, hc.y + Math.cos(ang) * r * 0.75, hc.z - r * 0.25], [-0.5, 0, -ang * 0.9]));
    }
    if (a.t === 'horns') [-1, 1].forEach(s => add(new ConeG(r * (a.w || 0.16), r * (a.h || 0.7), 7), a.c, H,
      trs([hc.x + s * r * (a.x || 0.55), hc.y + r * (a.y || 0.75), hc.z], [0, 0, -s * (a.ang || 0.45)])));
    if (a.t === 'ears') [-1, 1].forEach(s => add(new ConeG(r * 0.28, r * 0.6, 4), a.c, H,
      trs([hc.x + s * r * 0.62, hc.y + r * 0.7, hc.z - r * 0.05], [0, 0.78, -s * 0.5])));
    if (a.t === 'helmet') { add(new SphereG(r * 1.1, 16, 10, 0, TAU, 0, Math.PI * 0.55), a.c, H, trs([hc.x, hc.y + r * 0.05, hc.z]));
      add(new THREE.BoxGeometry(r * 0.18, r * 0.5, r * 0.18), a.c2 || a.c, H, trs([hc.x, hc.y + r * 1.05, hc.z])); }
    if (a.t === 'hood') add(new ConeG(r * 1.18, r * 1.9, 12, 1, true), a.c, H, trs([hc.x, hc.y + r * 0.55, hc.z - r * 0.1], [-0.15, 0, 0]));
    if (a.t === 'tophat') { add(new CylinderG(r * 0.5, r * 0.55, r * 0.8, 12), a.c, H, trs([hc.x, hc.y + r * 1.25, hc.z], [-0.1, 0, 0.1]));
      add(new CylinderG(r * 0.85, r * 0.85, r * 0.08, 14), a.c, H, trs([hc.x, hc.y + r * 0.85, hc.z], [-0.1, 0, 0.1])); }
    if (a.t === 'crown') for (let i = 0; i < 5; i++) { const ang = (i / 5) * TAU;
      add(new ConeG(r * 0.13, r * 0.55, 5), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.55, hc.y + r * 0.95, hc.z + Math.cos(ang) * r * 0.55])); }
    if (a.t === 'mouth') add(new SphereG(r * (a.w || 0.22), 10, 6), a.c, H, trs([hc.x, hc.y - r * (a.y || 0.35), hc.z + r * 0.85], null, [1, a.h || 0.45, 0.35]));
    if (a.t === 'fangs') [-1, 1].forEach(s => add(new ConeG(r * 0.06, r * 0.18, 5), 0xffffff, H,
      trs([hc.x + s * r * 0.12, hc.y - r * 0.42, hc.z + r * 0.86], [Math.PI, 0, 0])));
    if (a.t === 'scarf') add(new TorusG(P.bodyW * 0.85, 0.05, 6, 14), a.c, rigid(BI.chest),
      trs([0, wp[BI.neck].y - 0.01, 0], [Math.PI / 2, 0, 0], [1, P.bodyD / P.bodyW + 0.1, 1]));
    if (a.t === 'hachimaki') { add(new TorusG(r * 1.0, r * 0.09, 6, 22), a.c, H, trs([hc.x, hc.y + r * 0.32, hc.z], [Math.PI / 2 - 0.12, 0, 0], [1, 1.02, 1]));
      [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.12, r * 0.6, r * 0.04), a.c, H, trs([hc.x + s * r * 0.12, hc.y + r * 0.05, hc.z - r * 1.02], [0.4, 0, s * 0.35]))); }
    if (a.t === 'foxmask') { const x = hc.x + r * 0.72, y = hc.y + r * 0.45, z = hc.z + r * 0.35;
      add(new SphereG(r * 0.38, 12, 8), 0xfaf6ee, H, trs([x, y, z], [0, 0.9, -0.3], [1, 0.9, 0.55]));
      [-1, 1].forEach(s => add(new ConeG(r * 0.1, r * 0.25, 4), 0xfaf6ee, H, trs([x + s * r * 0.12, y + r * 0.35, z - r * 0.05], [0, 0, -s * 0.3])));
      [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.16, r * 0.03, r * 0.03), 0xc8361e, H, trs([x + r * 0.2, y + r * 0.05, z + s * r * 0.12], [0, 0.9, s * 0.3]))); }
    if (a.t === 'kasa') add(new ConeG(r * (a.w || 1.7), r * (a.h || 0.7), 18, 1), a.c, H, trs([hc.x, hc.y + r * (a.y || 0.95), hc.z]));
    if (a.t === 'crest') add(new TorusG(r * 0.5, r * 0.07, 5, 16, Math.PI), a.c, H, trs([hc.x, hc.y + r * 0.95, hc.z + r * 0.85], [0, 0, 0]));
    if (a.t === 'longhair') add(new CylinderG(r * 0.9, r * 1.15, r * (a.h || 2.2), 14, 2, true, Math.PI * 0.75, Math.PI * 1.5), a.c, v => [BI.head, 0.7, BI.chest, 0.3],
      trs([hc.x, hc.y - r * (a.h || 2.2) * 0.32, hc.z - r * 0.15]));
    if (a.t === 'tongue') add(new CapsuleG(r * 0.12, r * (a.l || 0.6), 4, 8), 0xd8455a, H, trs([hc.x, hc.y - r * (a.y || 0.55), hc.z + r * 0.95], [1.1, 0, 0]));
    if (a.t === 'rings') for (let i = -2; i <= 2; i++) { const yy = i * r * 0.36; const rr0 = r * Math.sqrt(Math.max(0.05, 1 - (yy / r) ** 2)) * 1.02;
      add(new TorusG(rr0, r * 0.045, 5, 22), a.c, H, trs([hc.x, hc.y + yy * (def.headScale ? def.headScale[1] : 1), hc.z], [Math.PI / 2, 0, 0], [def.headScale ? def.headScale[0] : 1, def.headScale ? def.headScale[2] : 1, 1])); }
    if (a.t === 'lidcaps') [-1, 1].forEach(s => add(new CylinderG(r * 0.55, r * 0.55, r * 0.14, 16), a.c, H, trs([hc.x, hc.y + s * r * (def.headScale ? def.headScale[1] : 1) * 0.98, hc.z])));
    if (a.t === 'canopy') { add(new ConeG(r * 1.9, r * 1.3, 10, 1, true), a.c, H, trs([hc.x, hc.y + r * 0.9, hc.z]));
      for (let i = 0; i < 10; i++) { const ang = i / 10 * TAU; add(new CylinderG(r * 0.03, r * 0.03, r * 2.0, 4), a.c2 || 0x3a2a1c, H, trs([hc.x + Math.sin(ang) * r * 0.95, hc.y + r * 0.88, hc.z + Math.cos(ang) * r * 0.95], [Math.cos(ang) * 1.0, 0, -Math.sin(ang) * 1.0])); }
      add(new CylinderG(r * 0.06, r * 0.06, r * 0.7, 5), a.c2 || 0x3a2a1c, H, trs([hc.x, hc.y + r * 1.75, hc.z])); }
    if (a.t === 'snout') { add(new SphereG(r * (a.w || 0.34), 12, 8), a.c, H, trs([hc.x, hc.y - r * (a.y || 0.18), hc.z + r * 0.86], null, [1, 0.75, a.l || 1.1]));
      add(new SphereG(r * 0.09, 8, 6), a.n || 0x1b1612, H, trs([hc.x, hc.y - r * (a.y || 0.18) + r * 0.05, hc.z + r * (0.86 + 0.32 * (a.l || 1.1))])); }
    if (a.t === 'pointyEars') [-1, 1].forEach(s => { add(new ConeG(r * (a.w || 0.3), r * (a.h || 0.75), 5), a.c, H, trs([hc.x + s * r * 0.55, hc.y + r * 0.82, hc.z - r * 0.05], [0, 0, -s * 0.35]));
      add(new ConeG(r * (a.w || 0.3) * 0.55, r * (a.h || 0.75) * 0.6, 5), a.c2 || 0xffe0c8, H, trs([hc.x + s * r * 0.55, hc.y + r * 0.76, hc.z + r * 0.06], [0, 0, -s * 0.35])); });
    if (a.t === 'roundEars') [-1, 1].forEach(s => add(new SphereG(r * (a.s || 0.24), 10, 8), a.c, H, trs([hc.x + s * r * 0.7, hc.y + r * 0.72, hc.z - r * 0.05], null, [1, 1, 0.55])));
    if (a.t === 'patches') [-1, 1].forEach(s => add(new SphereG(r * 0.24, 10, 8), a.c, H, trs([hc.x + s * r * 0.34, hc.y - r * 0.02, hc.z + r * 0.8], [0, 0, s * 0.4], [1.25, 0.9, 0.35])));
    if (a.t === 'dish') { add(new CylinderG(r * 0.55, r * 0.5, r * 0.1, 16), a.c || 0xf4f8ff, H, trs([hc.x, hc.y + r * 0.95, hc.z]));
      add(new TorusG(r * 0.56, r * 0.05, 5, 18), a.c2 || 0xc8d8e8, H, trs([hc.x, hc.y + r * 1.0, hc.z], [Math.PI / 2, 0, 0]));
      for (let i = 0; i < 10; i++) { const ang = i / 10 * TAU; add(new ConeG(r * 0.13, r * 0.4, 4), a.hair || 0x2a6a3a, H, trs([hc.x + Math.sin(ang) * r * 0.72, hc.y + r * 0.7, hc.z + Math.cos(ang) * r * 0.72], [Math.cos(ang) * 0.9, 0, -Math.sin(ang) * 0.9])); } }
    if (a.t === 'beak') add(new ConeG(r * 0.2, r * 0.42, 6), a.c || 0xf2c84a, H, trs([hc.x, hc.y - r * 0.22, hc.z + r * 1.0], [Math.PI / 2, 0, 0], [1.3, 1, 0.6]));
    if (a.t === 'longnose') add(new ConeG(r * 0.13, r * (a.l || 0.9), 8), a.c, H, trs([hc.x, hc.y - r * 0.06, hc.z + r * (0.9 + (a.l || 0.9) / 2)], [Math.PI / 2, 0, 0]));
    if (a.t === 'tokin') add(new CylinderG(r * 0.18, r * 0.28, r * 0.3, 6), a.c, H, trs([hc.x, hc.y + r * 1.05, hc.z + r * 0.2], [0.2, 0, 0]));
    if (a.t === 'brows') [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.3, r * 0.07, r * 0.05), a.c, H, trs([hc.x + s * r * 0.33, hc.y + r * 0.27, hc.z + r * 0.9], [0, 0, s * (a.ang || -0.3)])));
    if (a.t === 'hairpin') add(new THREE.OctahedronGeometry(r * 0.16), a.c, H, trs([hc.x - r * 0.62, hc.y + r * 0.55, hc.z + r * 0.2], [0.3, 0.4, 0]));
    if (a.t === 'blush') [-1, 1].forEach(s => add(new SphereG(r * 0.12, 8, 6), a.c, H,
      trs([hc.x + s * r * 0.55, hc.y - r * 0.25, hc.z + r * 0.75], null, [1, 0.55, 0.3])));
  });

  // limbs (blended tubes)
  const tube = (bA, bB, rA, rB, color, parentBone) => {
    const pA = wp[bA], pB = wp[bB], len = pA.distanceTo(pB);
    const g = new CylinderG(rB, rA, len, seg, 3);
    const mid = pA.clone().add(pB).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
    const m = M4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    add(g, color, segWeights(bA, bB, pA, pB, true, true, parentBone), m);
    // joint ball
    add(new SphereG(rA, 8, 6), color, rigid(bA), trs([pA.x, pA.y, pA.z]));
  };
  const armC = C.arm || C.body, legC = C.leg || C.body;
  ['L', 'R'].forEach(s => {
    tube(BI['arm' + s], BI['fore' + s], P.armR, P.armR * 0.9, armC, BI.chest);
    tube(BI['fore' + s], BI['hand' + s], P.armR * 0.9, P.armR * 0.8, C.fore || armC, BI['arm' + s]);
    const hp = wp[BI['hand' + s]];
    add(new SphereG(P.handR, 10, 8), C.hand || C.skin, rigid(BI['hand' + s]), trs([hp.x, hp.y - P.handR * 0.6, hp.z]));
    tube(BI['thigh' + s], BI['shin' + s], P.legR, P.legR * 0.9, legC, BI.hips);
    tube(BI['shin' + s], BI['foot' + s], P.legR * 0.9, P.legR * 0.8, C.shin || legC, BI['thigh' + s]);
    const fp = wp[BI['foot' + s]], f = P.foot;
    add(new SphereG(1, 10, 8), C.foot || 0x2b2433, rigid(BI['foot' + s]), trs([fp.x, fp.y - f[1] * 0.3, fp.z + f[2] * 0.3], null, f));
  });
  if (P.tail > 0) {
    const pA = wp[BI.tail], pB = wp[BI.tailTip];
    const g = new ConeG(P.tail * 0.22, pA.distanceTo(pB) * 1.6, 8);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
    const mid = pA.clone().lerp(pB, 0.75);
    add(g, C.tail || C.body, v => { const t = clamp((v.distanceTo(pA)) / (pA.distanceTo(pB) * 1.6), 0, 1); return [BI.tail, 1 - t, BI.tailTip, t]; },
      M4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  }
  // body extras
  (def.body || []).forEach(a => {
    const ch = wp[BI.chest], sp = wp[BI.spine], hp = wp[BI.hips];
    if (a.t === 'cape') add(new ConeG(P.bodyW * 1.5, (wp[BI.neck].y - hp.y) * 1.5, 14, 4, true, Math.PI * 0.6, Math.PI * 0.8), a.c,
      v => { const t = clamp((wp[BI.neck].y - v.y) / ((wp[BI.neck].y - hp.y) * 1.5), 0, 1); return [BI.chest, 1 - t * 0.6, BI.hips, t * 0.6]; },
      trs([0, wp[BI.neck].y - (wp[BI.neck].y - hp.y) * 0.65, -P.bodyD * 0.4]));
    if (a.t === 'skirt') add(new CylinderG(P.bodyW * 0.95, P.bodyW * (a.flare || 1.45), a.h || 0.25, 14, 2, true), a.c,
      v => [BI.hips, 1], trs([0, hp.y - (a.h || 0.25) * 0.4, 0], null, [1, 1, P.bodyD / P.bodyW * 1.1]));
    if (a.t === 'drumring') { const cy = ch.y + P.torso * 0.3, cz = -P.bodyD - P.bodyW * 0.45, R = P.bodyW * 1.35;
      add(new TorusG(R, P.bodyW * 0.07, 5, 24), a.c2 || 0xd9b44a, rigid(BI.chest), trs([0, cy, cz]));
      for (let i = 0; i < 8; i++) { const ang = i / 8 * TAU;
        add(new CylinderG(P.bodyW * 0.32, P.bodyW * 0.32, P.bodyW * 0.28, 10), a.c, rigid(BI.chest), trs([Math.sin(ang) * R, cy + Math.cos(ang) * R, cz], [Math.PI / 2, 0, 0])); } }
    if (a.t === 'pack') { // lantern backpack (signature of the team)
      add(new THREE.BoxGeometry(P.bodyW * 1.1, P.torso * 0.55, P.bodyD * 0.8), a.c, rigid(BI.chest), trs([0, ch.y - 0.02, -P.bodyD - P.bodyD * 0.25]));
      add(new CylinderG(P.bodyW * 0.32, P.bodyW * 0.32, P.torso * 0.4, 10), a.glow, rigid(BI.chest), trs([0, ch.y + P.torso * 0.32, -P.bodyD - P.bodyD * 0.3]));
      add(new ConeG(P.bodyW * 0.42, P.torso * 0.18, 10), a.c, rigid(BI.chest), trs([0, ch.y + P.torso * 0.6, -P.bodyD - P.bodyD * 0.3]));
    }
    if (a.t === 'pads') [-1, 1].forEach(s => add(new SphereG(P.armR * 2.1, 10, 8, 0, TAU, 0, Math.PI / 2), a.c, rigid(BI[s > 0 ? 'armL' : 'armR']),
      trs([s * P.shoulderW, wp[BI.armL].y + 0.02, 0], null, [1, 0.8, 1])));
    if (a.t === 'spikesBack') for (let i = 0; i < 4; i++) add(new ConeG(P.bodyW * 0.18, P.bodyW * 0.6, 6), a.c,
      rigid(i < 2 ? BI.chest : BI.spine), trs([0, ch.y + 0.1 - i * P.torso * 0.22, -P.bodyD * 0.95], [-1.2, 0, 0]));
    if (a.t === 'ghostTail') add(new ConeG(P.bodyW * 0.9, P.thigh * 2.2, 12, 1), a.c, rigid(BI.hips),
      trs([0, hp.y - P.thigh * 0.9, -0.05], [Math.PI + 0.25, 0, 0]));
    if (a.t === 'happi') { const top = wp[BI.neck].y, bot = hp.y - 0.12, h = top - bot;
      add(new CylinderG(P.bodyW * P.belly * 1.12, P.bodyW * P.belly * 1.3, h, 14, 3, true, Math.PI * 0.12, Math.PI * 1.76), a.c,
        v => { const t = clamp((top - v.y) / h, 0, 1); return t < 0.5 ? [BI.chest, 1 - t, BI.spine, t] : [BI.spine, 1.5 - t, BI.hips, t - 0.5]; },
        trs([0, bot + h / 2, 0], null, [1, 1, P.bodyD / P.bodyW + 0.12]));
      if (a.trim) add(new TorusG(P.bodyW * P.belly * 1.28, 0.025, 4, 18), a.trim, rigid(BI.hips), trs([0, bot + 0.01, 0], [Math.PI / 2, 0, 0], [1, P.bodyD / P.bodyW + 0.12, 1])); }
    if (a.t === 'hakama') add(new CylinderG(P.bodyW * 1.0, P.bodyW * (a.flare || 1.9), a.h || (P.thigh + P.shin * 0.6), 16, 3, true), a.c,
      v => { const t = clamp((hp.y - v.y) / (a.h || (P.thigh + P.shin * 0.6)), 0, 1); return [BI.hips, 1 - t * 0.5, v.x > 0 ? BI.thighL : BI.thighR, t * 0.5]; },
      trs([0, hp.y - (a.h || (P.thigh + P.shin * 0.6)) * 0.45, 0], null, [1, 1, P.bodyD / P.bodyW * 1.15]));
    if (a.t === 'obiBow') { [-1, 1].forEach(s => add(new SphereG(P.bodyW * 0.38, 8, 6), a.c, rigid(BI.spine), trs([s * P.bodyW * 0.35, sp.y - 0.03, -P.bodyD * 1.05], null, [1.2, 0.8, 0.45])));
      add(new SphereG(P.bodyW * 0.18, 6, 5), a.c, rigid(BI.spine), trs([0, sp.y - 0.03, -P.bodyD * 1.15])); }
    if (a.t === 'tiger') { add(new CylinderG(P.bodyW * 1.02, P.bodyW * 1.18, 0.22, 14, 1, true), 0xe8b030, rigid(BI.hips), trs([0, hp.y - 0.06, 0], null, [1, 1, P.bodyD / P.bodyW * 1.1]));
      for (let i = 0; i < 6; i++) { const ang = i / 6 * TAU; add(new THREE.BoxGeometry(0.03, 0.18, 0.02), 0x1a1410, rigid(BI.hips), trs([Math.sin(ang) * P.bodyW * 1.12, hp.y - 0.06, Math.cos(ang) * P.bodyD * 1.18], [0, ang, 0.3])); } }
    if (a.t === 'tasuki') [-1, 1].forEach(s => add(new THREE.BoxGeometry(0.05, (wp[BI.neck].y - sp.y) * 2.3, P.bodyD * 2.2), a.c, v => [BI.chest, 0.6, BI.spine, 0.4], trs([0, sp.y + 0.08, 0], [0, 0, s * 0.55])));
    if (a.t === 'shell') { add(new SphereG(P.bodyW * 1.1, 14, 10, 0, TAU, 0, Math.PI / 2), a.c, v => [BI.chest, 0.6, BI.spine, 0.4], trs([0, sp.y + 0.05, -P.bodyD * 0.55], [-Math.PI / 2, 0, 0], [1, 0.6, 1.15]));
      add(new TorusG(P.bodyW * 1.08, 0.025, 4, 18), a.c2 || 0xd9c49a, v => [BI.chest, 0.6, BI.spine, 0.4], trs([0, sp.y + 0.05, -P.bodyD * 0.55], null, [1, 1.15, 1])); }
    if (a.t === 'wings') [-1, 1].forEach(s => { for (let k = 0; k < 3; k++) add(new ConeG(0.07, 0.55 - k * 0.1, 4), a.c, rigid(BI.chest),
      trs([s * (0.12 + k * 0.05), ch.y + 0.05 - k * 0.08, -P.bodyD - 0.1], [-0.4, 0, s * (1.0 + k * 0.35)], [1, 1, 0.35])); });
    if (a.t === 'longneck') { const n0 = wp[BI.neck], n1 = wp[BI.head], len = n1.y - n0.y + 0.08;
      add(new CylinderG(P.armR * 1.15, P.armR * 1.3, len, 10, 4), a.c, v => { const t = clamp((v.y - n0.y) / len, 0, 1); return [BI.neck, 1 - t, BI.head, t]; }, trs([0, n0.y + len / 2 - 0.04, 0])); }
    if (a.t === 'belly') add(new SphereG(P.bodyW * 0.7, 12, 8), a.c, v => [BI.spine, 0.6, BI.hips, 0.4],
      trs([0, sp.y - 0.03, P.bodyD * 0.55], null, [1, 1.1, 0.5]));
  });

  // a smoothed body made in Blender replaces the procedural one when it has been loaded (same bones and weights)
  const geo = (def.id && GLB_BODIES[def.id] && !def.noGlb) ? GLB_BODIES[def.id] : mergeGeos(parts);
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
    if (obj && pr.s && !['claw', 'flame'].includes(pr.t)) obj.scale.multiplyScalar(pr.s);
    if (obj) B[pr.bone].add(obj);
  });
  return { group, mesh, outline, bones: B, P, mat, lean: def.lean || 0, height: (wp[BI.head].y + P.headR * 1.8) * scale };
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
    const h = new THREE.Mesh(new CylinderG(0.03, 0.03, 0.35, 6), propMat(0x4a2d1e)); h.position.y = 0;
    const gd = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), propMat(0xffc94a));
    gd.position.y = 0.16;
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.75, 0.025), propMat(pr.c || 0xfff1d6, true)); bl.position.y = 0.55;
    g.add(h, gd, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'shield') {
    const s = new THREE.Mesh(new CylinderG(0.34, 0.34, 0.07, 8), propMat(pr.c || 0x5a7db8));
    const r = new THREE.Mesh(new TorusG(0.34, 0.035, 6, 8), propMat(0xe8c15a));
    const st = new THREE.Mesh(new SphereG(0.09, 8, 6), propMat(0xffe7a0, true));
    st.position.y = 0.05; r.rotation.x = Math.PI / 2;
    g.add(s, r, st); g.rotation.z = Math.PI / 2; g.position.set(0.1, y, 0.06);
  }
  if (pr.t === 'hammer') {
    const h = new THREE.Mesh(new CylinderG(0.035, 0.035, 0.8, 6), propMat(0x5a3b26));
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.22), propMat(pr.c || 0x8b8f9c));
    hd.position.y = 0.4; h.position.y = 0.05;
    g.add(h, hd); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'wand') {
    const h = new THREE.Mesh(new CylinderG(0.025, 0.03, 0.7, 6), propMat(0xe9e2c7));
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), propMat(pr.c || 0x8dffb5, true));
    const leaf = new THREE.Mesh(new ConeG(0.07, 0.18, 4), propMat(0x3fae6a));
    orb.position.y = 0.4; leaf.position.set(0.08, 0.32, 0); leaf.rotation.z = -0.8; h.position.y = 0.05;
    g.add(h, orb, leaf); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'bow') {
    const arc = new THREE.Mesh(new TorusG(0.38, 0.025, 6, 16, Math.PI * 1.1), propMat(0x7a4fd0));
    const str = new THREE.Mesh(new CylinderG(0.006, 0.006, 0.66, 3), propMat(0xfff6c8, true));
    arc.rotation.z = Math.PI / 2 - Math.PI * 0.55; str.position.x = -0.02;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), propMat(0xb9a4ff, true)); gem.position.x = 0.38;
    g.add(arc, str, gem); g.rotation.y = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'katana') {
    const h = new THREE.Mesh(new CylinderG(0.028, 0.028, 0.26, 6), propMat(0x2a1a14));
    const tsuba = new THREE.Mesh(new CylinderG(0.09, 0.09, 0.025, 10), propMat(0xd9b44a)); tsuba.position.y = 0.14;
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.8, 0.018), propMat(pr.c || 0xf2f6ff, true)); bl.position.y = 0.55; bl.rotation.z = 0.04;
    g.add(h, tsuba, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'taiko') {
    const s = new THREE.Mesh(new CylinderG(0.3, 0.3, 0.16, 14), propMat(0x8a3a1e));
    const f = new THREE.Mesh(new CylinderG(0.27, 0.27, 0.17, 14), propMat(0xf0e2c0)); 
    const tomoe = new THREE.Mesh(new TorusG(0.12, 0.03, 5, 12, Math.PI * 1.4), propMat(0x1b1612)); tomoe.rotation.x = Math.PI / 2; tomoe.position.y = 0.09;
    g.add(s, f, tomoe); g.rotation.z = Math.PI / 2; g.position.set(0.1, y, 0.06);
  }
  if (pr.t === 'kine') {
    const h = new THREE.Mesh(new CylinderG(0.035, 0.035, 0.85, 6), propMat(0x7a5230));
    const hd = new THREE.Mesh(new CylinderG(0.15, 0.15, 0.42, 10), propMat(0xa8743e)); hd.rotation.z = Math.PI / 2; hd.position.y = 0.45;
    g.add(h, hd); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'gohei') {
    const h = new THREE.Mesh(new CylinderG(0.02, 0.025, 0.7, 6), propMat(0xd9c49a)); h.position.y = 0.05;
    g.add(h);
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.01), propMat(0xffffff, true)); p.position.set(i % 2 ? 0.05 : -0.05, 0.38 - i * 0.07, 0); p.rotation.z = i % 2 ? -0.5 : 0.5; g.add(p); }
    g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'yumi') {
    const arc = new THREE.Mesh(new TorusG(0.55, 0.022, 5, 18, Math.PI * 0.8), propMat(0x5a3218));
    arc.rotation.z = Math.PI / 2 - Math.PI * 0.4; arc.position.y = 0.12;
    const str = new THREE.Mesh(new CylinderG(0.005, 0.005, 1.0, 3), propMat(0xfff6c8, true)); str.position.set(-0.17, 0.12, 0);
    const grip = new THREE.Mesh(new CylinderG(0.03, 0.03, 0.1, 6), propMat(0xc8361e)); grip.position.set(0.38, 0, 0);
    g.add(arc, str, grip); g.rotation.y = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'fan') {
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshToonMaterial({ color: pr.c || 0xdff4ff, side: THREE.DoubleSide, gradientMap: toonGradient() }));
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.1, 8, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: 0x6aaee8, side: THREE.DoubleSide })); d.position.z = 0.002; d.position.y = 0.16;
    g.add(f, d); g.rotation.x = -0.3; g.position.set(0, y - 0.05, 0.08);
  }
  if (pr.t === 'kanabo') {
    const h = new THREE.Mesh(new CylinderG(0.11, 0.05, 1.0, 8), propMat(pr.c || 0x2b2433)); h.position.y = 0.45;
    g.add(h);
    for (let i = 0; i < 10; i++) { const s = new THREE.Mesh(new ConeG(0.025, 0.07, 4), propMat(0xd9c49a)); const ang = i * 2.4; s.position.set(Math.sin(ang) * 0.1, 0.35 + (i % 5) * 0.13, Math.cos(ang) * 0.1); s.rotation.set(Math.cos(ang) * 1.5, 0, -Math.sin(ang) * 1.5); g.add(s); }
    g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'ofuda') {
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.3), new THREE.MeshBasicMaterial({ color: 0xf6efd8, side: THREE.DoubleSide }));
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.2), new THREE.MeshBasicMaterial({ color: 0xc8361e, side: THREE.DoubleSide })); mark.position.z = 0.002; o.add(mark);
      const ang = i / 3 * TAU; o.position.set(Math.sin(ang) * 0.55, 0.3 + i * 0.12, Math.cos(ang) * 0.55); o.rotation.y = ang; g.add(o); }
    g.userData.spin = true; g.position.y = 0.3;
  }
  if (pr.t === 'sickle') {
    const h = new THREE.Mesh(new CylinderG(0.025, 0.025, 0.32, 6), propMat(0x5a3a22));
    const bl = new THREE.Mesh(new TorusG(0.17, 0.03, 4, 12, Math.PI * 0.9), propMat(0xe8fbff, true)); bl.position.set(0.12, 0.17, 0); bl.rotation.z = Math.PI * 0.1;
    g.add(h, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'dagger') {
    const h = new THREE.Mesh(new CylinderG(0.025, 0.025, 0.16, 6), propMat(0x2b1d14));
    const bl = new THREE.Mesh(new ConeG(0.05, 0.42, 4), propMat(0xcff6ff, true)); bl.position.y = 0.28;
    g.add(h, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'fist') {
    const f = new THREE.Mesh(new SphereG(0.19, 10, 8), propMat(0xb8652a));
    const band = new THREE.Mesh(new TorusG(0.13, 0.04, 6, 12), propMat(0xe8c15a)); band.rotation.x = Math.PI / 2; band.position.y = 0.1;
    f.scale.set(1, 0.95, 1.1); g.add(f, band); g.position.set(0, y - 0.04, 0.02);
  }
  if (pr.t === 'bell') {
    const h = new THREE.Mesh(new CylinderG(0.022, 0.022, 0.5, 6), propMat(0xffe6f2));
    const b = new THREE.Mesh(new SphereG(0.13, 10, 8, 0, TAU, 0, Math.PI * 0.6), propMat(0xffd34a));
    const c = new THREE.Mesh(new SphereG(0.045, 6, 4), propMat(0xfff4b0, true));
    const rib = new THREE.Mesh(new TorusG(0.06, 0.02, 5, 10), propMat(0xe86aa8));
    h.position.y = 0.05; b.position.y = 0.42; b.rotation.x = Math.PI; c.position.y = 0.32; rib.position.y = 0.3;
    g.add(h, b, c, rib); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'claw') {
    for (let i = -1; i <= 1; i++) { const c = new THREE.Mesh(new ConeG(0.05 * pr.s, 0.3 * pr.s, 5), propMat(pr.c || 0xe8e0ff));
      c.position.set(i * 0.07 * pr.s, y - 0.15 * pr.s, 0.05); c.rotation.x = Math.PI; g.add(c); }
  }
  if (pr.t === 'blades') { // a ring of floating swords
    for (let i = 0; i < 6; i++) { const ang = i / 6 * TAU, k = new THREE.Group();
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.016), propMat(pr.c || 0xff5a4a, true)); bl.position.y = 0.2;
      const hd = new THREE.Mesh(new CylinderG(0.025, 0.025, 0.18, 5), propMat(0x1b1612)); hd.position.y = -0.18;
      k.add(bl, hd); k.position.set(Math.sin(ang) * 0.75, 0.25, Math.cos(ang) * 0.75); k.rotation.set(0, ang, 0.35); g.add(k); }
    g.userData.spin = true; g.position.y = 0.2;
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
    P.rootRX = run * (ghost ? 0.3 : 0.12) + (this.m.lean || 0); P.rootRY = 0;
    if (this.m.lean) { P.head = [-0.04 * idle - this.m.lean * 0.9, 0, 0]; } // keep a leaning body's face looking ahead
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
