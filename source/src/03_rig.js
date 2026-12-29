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
  ['earL', 5], ['earR', 5], ['toeL', 14], ['toeR', 17],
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
    [P.headR * (P.earX ?? 0.55), P.headR * (0.85 + (P.earY ?? 0.66)), 0], [-P.headR * (P.earX ?? 0.55), P.headR * (0.85 + (P.earY ?? 0.66)), 0],
    [0, -0.035, P.foot[2] * 0.5], [0, -0.035, P.foot[2] * 0.5],
  ];
}

// ---------- geometry helpers ----------
const _v = new THREE.Vector3();
// color: a hex value or a function (v, i, geo) -> hex; weightFn (v, i, geo) -> [bone, w, bone, w...]
// ol: how much of the ink outline this part gets (0 for eyes and other face details)
function partGeo(geo, color, weightFn, matrix, ol = 1) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  if (matrix) geo.applyMatrix4(matrix);
  const pos = geo.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), ola = new Float32Array(n).fill(ol);
  const fixed = typeof color === 'function' ? null : new THREE.Color(color), c = new THREE.Color();
  const cen = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(pos, i);
    // patterned parts are colored per triangle (at its centre), so color borders stay crisp like painted cel shading
    if (fixed) c.copy(fixed); else if (i % 3 === 0) { cen.set(0, 0, 0); for (let k = 0; k < 3 && i + k < n; k++) cen.add(_V3(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k))); cen.multiplyScalar(1 / 3); c.set(color(cen.clone(), i, geo)); }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    const w = weightFn(_v, i, geo);
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = w[k * 2] || 0; sw[i * 4 + k] = w[k * 2 + 1] || 0; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setAttribute('ol', new THREE.BufferAttribute(ola, 1));
  return geo;
}
function mergeGeos(list) {
  let total = 0; list.forEach(g => total += g.attributes.position.count);
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'ol'];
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
    sh.vertexShader = 'attribute float ol;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(objectNormal) * ${width.toFixed(4)} * ol;`);
  };
  return m;
}

// smoother shapes: every curved part of a character gets more segments (fewer on slow phones)
const MODEL_DETAIL = (() => { if (typeof globalThis !== 'undefined' && globalThis.__MODEL_DETAIL) return globalThis.__MODEL_DETAIL; try { const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 8, mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 8; return cores <= 4 || mem <= 2 ? 1.0 : 1.35; } catch (e) { return 1.2; } })();
let DETAIL_NOW = MODEL_DETAIL; // per model: small, numerous ghosts get fewer segments
const _seg = (n, min) => Math.max(min, Math.round((n === undefined ? 12 : n) * DETAIL_NOW));
class SphereG extends THREE.SphereGeometry { constructor(r, w, h, ...a) { super(r, _seg(w ?? 32, 4), _seg(h ?? 16, 3), ...a); } }
class CylinderG extends THREE.CylinderGeometry { constructor(rt, rb, h, rs, hs, ...a) { super(rt, rb, h, _seg(rs ?? 32, 4), hs ?? 1, ...a); } }
class ConeG extends THREE.ConeGeometry { constructor(r, h, rs, hs, ...a) { super(r, h, rs !== undefined && rs <= 6 ? rs : _seg(rs ?? 32, 4), hs ?? 1, ...a); } }
class CapsuleG extends THREE.CapsuleGeometry { constructor(r, l, cs, rs, ...a) { super(r, l, _seg(cs ?? 4, 2), _seg(rs ?? 8, 4), ...a); } }
class TorusG extends THREE.TorusGeometry { constructor(r, t, rs, ts, ...a) { super(r, t, _seg(rs ?? 12, 3), _seg(ts ?? 48, 6), ...a); } }
const GLB_BODIES = {};
// textured bodies: game kind -> character file (bodies arrive from loadBodies; slow phones keep the procedural ones)
const TEX_BODIES = {}, TEX_KINDS = { akari: 'fox', iwao: 'donbee', yabure: 'lantern', mint: 'kappa', sora: 'tengu', gantetsu: 'oni', hisame: 'hisame' };
const TEX_LATER = new Set(['gantetsu', 'hisame']); // boss bodies: read only when that boss is chosen
function buildModel(def) {
  const tb = TEX_BODIES[def.id];
  if (tb && !def.noGlb && typeof CHARACTERS !== 'undefined') {
    const c = CHARACTERS[TEX_KINDS[def.id]], m = buildTexturedModel({ THREE, toonGradient }, tb, Object.assign({}, c, { scale: (def.texScale || c.scale || 1) * (def.scale || 1) / (def.scale || 1) }));
    m.textured = true;
    // equipped weapons and charms still show in hand (the picture has none of its own)
    // a character with claws (the fox) carries an equipped weapon at the hip instead of in the hand
    const atHip = c.weaponAtHip ?? ['fox', 'kappa', 'tengu'].includes(TEX_KINDS[def.id]); // claws, or hands the picture keeps busy (the dish water, the feather fan)
    (def.props || []).forEach(pr => { if (!pr.gear) return; const hand = pr.bone === 'handR' || pr.bone === 'handL', bone = atHip && hand ? 'hips' : pr.bone; if (!m.bones[bone]) return;
      const obj = makeProp(pr, m.P); if (!obj) return; if (pr.s && !['claw', 'flame'].includes(pr.t)) obj.scale.multiplyScalar(pr.s);
      if (atHip && hand) { obj.position.set(pr.bone === 'handR' ? -0.24 : 0.24, -0.02, -0.04); obj.rotation.set(Math.PI * 0.82, 0, pr.bone === 'handR' ? 0.12 : -0.12); }
      m.bones[bone].add(obj); });
    return m;
  }
  DETAIL_NOW = MODEL_DETAIL * (def.detail ?? 1);
  try { return buildModelInner(def); } finally { DETAIL_NOW = MODEL_DETAIL; }
}
function buildModelInner(def) {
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
  const add = (geo, color, wfn, m, ol) => parts.push(partGeo(geo, color, wfn, m, ol));
  const seg = 10;

  const st = def.st || {}, F = def.face;
  const torsoW = v => {
    const yH = wp[BI.hips].y, yN = wp[BI.neck].y, t = (v.y - yH) / (yN - yH + 1e-6);
    if (t < 0.4) return [BI.hips, 1 - smoothstep(0.1, 0.4, t), BI.spine, smoothstep(0.1, 0.4, t)];
    return [BI.spine, 1 - smoothstep(0.45, 0.75, t), BI.chest, smoothstep(0.45, 0.75, t)];
  };
  // torso: lofted from the crotch to the base of the neck (seat, waist, chest, sloped shoulders)
  const tY0 = wp[BI.hips].y - P.legR * 1.1, tY1 = wp[BI.neck].y + 0.03;
  {
    const bp = st.bellyPatch;
    add(torsoGeo(tY0, tY1, P, st), C.body, torsoW);
    // a lighter belly as a thin shell with a clean oval edge
    if (bp) add(torsoGeo(tY0, tY1, P, st, 1, 0, (t, cs, sn) => smoothstep(0.3, 0.6, (sn > 0 ? sn : 0) * gauss(cs / (bp.w ?? 0.55)) * gauss((t - (bp.t ?? 0.42)) / (bp.h ?? 0.26)))), bp.c, torsoW, null, 0);
    if (C.belt) add(new CylinderG(1, 1, 0.07, 16, 1), C.belt, rigid(BI.spine),
      trs([0, wp[BI.spine].y - 0.04, 0], null, [prof(torsoProfile(P, st), (wp[BI.spine].y - 0.04 - tY0) / (tY1 - tY0))[0] * 1.06, 1, prof(torsoProfile(P, st), (wp[BI.spine].y - 0.04 - tY0) / (tY1 - tY0))[1] * 1.08]));
  }
  // head
  const hc = wp[BI.head].clone().add(new THREE.Vector3(0, P.headR * 0.85, 0));
  const H = rigid(BI.head);
  if (F) {
    const R = P.headR, skin = C.skin;
    add(headGeo(hc, R, F), skin, H);
    faceShells(F, C).forEach(sh => add(headGeo(hc, R, F, sh), sh.c, H, null, sh.ol));
    addEyes((g, c, w, m) => add(g, c, w, m, 0), hc, R, F, def.eyes || {}, H);
    if (F.mouth) addMouth((g, c, w, m) => add(g, c, w, m, 0), hc, R, F, F.mouth, H);
    if (F.nose) { const ny = F.muzzle ? F.muzzle.y + 0.04 : -0.12, s = headSurf(hc, R, F, [0, ny, Math.sqrt(1 - ny * ny)], 0);
      add(new SphereG(1, 10, 8), F.nose.c ?? 0x1b1612, H, decalM(s.p, s.n, R * (F.nose.w ?? 0.09), R * (F.nose.h ?? 0.065), R * (F.nose.d ?? 0.07)), F.nose.ol ?? 0); }
    if (F.blush) [-1, 1].forEach(sx => { const s = headSurf(hc, R, F, [sx * 0.56, -0.24, 0.79], 0.004);
      add(new SphereG(1, 10, 6), F.blush, H, decalM(s.p, s.n, R * 0.13, R * 0.07, R * 0.03), 0); });
  } else {
    add(new SphereG(P.headR, 18, 14), C.skin, H, trs([hc.x, hc.y, hc.z], null, def.headScale || [1, 0.94, 0.96]));
    // eyes
    const eye = def.eyes || { n: 2, y: 0.0, x: 0.36, size: 0.17, color: 0x1b1530 };
    const eyeList = eye.n === 1 ? [0] : eye.n === 4 ? [-1, 1, -0.45, 0.45] : [-1, 1];
    eyeList.forEach((sx, i) => {
      const up = eye.n === 4 && i >= 2 ? 0.28 : 0;
      const ex = sx * eye.x * P.headR, ey = hc.y + (eye.y + up) * P.headR;
      const ez = hc.z + Math.sqrt(Math.max(0.01, 1 - (sx * eye.x) ** 2 - (eye.y + up) ** 2)) * P.headR * 0.93;
      const s = eye.size * P.headR * (up ? 0.7 : 1);
      add(new SphereG(s, 10, 8), eye.white || 0xffffff, H, trs([ex, ey, ez - s * 0.2], null, [1, eye.tall || 1.25, 0.45]), 0);
      add(new SphereG(s * 0.62, 8, 6), eye.color, H, trs([ex, ey - s * 0.08, ez + s * 0.08], null, [1, eye.tall || 1.25, 0.45]), 0);
      add(new SphereG(s * 0.2, 6, 4), 0xffffff, H, trs([ex + s * 0.2, ey + s * 0.3, ez + s * 0.22], null, [1, 1, 0.5]), 0);
    });
  }
  // hair / hat / horns / ears (head accessories)
  const torsoAt = y => prof(torsoProfile(P, st), clamp((y - tY0) / (tY1 - tY0), 0, 1));
  const FF = F || {};
  const surf = (dir, lift) => headSurf(hc, P.headR, FF, dir, lift);
  const lockTo = (d0, d1, d2, lift, r, c, opt = {}) => { // a curved lock of hair from the scalp outward
    const R = P.headR, a0 = surf(d0, -0.04), a1 = surf(d1, lift * 0.8), a2 = d2.isVector3 ? { p: d2 } : surf(d2, lift);
    const pts = [a0.p, a1.p, a2.p]; if (opt.tip) pts.push(a2.p.clone().add(opt.tip.clone().multiplyScalar(R)));
    const g = curveLoft(pts, t => r * R * Math.pow(1 - t, opt.pow ?? 0.8) * (t < 0.1 ? 0.75 + t * 2.5 : 1), { fixed: true, n: 9, m: 7, wide: opt.wide ?? 1.5, flat: opt.flat ?? 0.42, S: opt.S || _V3(1, 0, 0), F: a1.n });
    add(g, c, opt.w || (opt.chest ? (v, i, geo) => { const t = geo.attributes.lt.getX(i); return [BI.head, 1 - t * 0.45, BI.chest, t * 0.45]; } : H));
  };
  (def.head || []).forEach(a => {
    const R = P.headR;
    if (a.t === 'ears2') [['L', 1], ['R', -1]].forEach(([sd, sg]) => {
      const base = wp[BI['ear' + sd]], h = (a.h ?? 0.8) * R, w = (a.w ?? 0.3) * R, out = _V3(sg, 0, 0), up = _V3(0, 1, 0), tilt = a.tilt ?? 0.35;
      const style = a.style || 'fox';
      const pts = style === 'fox' ? [base.clone().addScaledVector(out, -w * 0.4).addScaledVector(up, -w * 0.3), base.clone().addScaledVector(out, h * tilt * 0.3).addScaledVector(up, h * 0.45), base.clone().addScaledVector(out, h * tilt * 0.75).addScaledVector(up, h * 0.92).add(_V3(0, 0, -h * 0.06))]
        : [base.clone().addScaledVector(out, -w * 0.3).addScaledVector(up, -w * 0.3), base.clone().addScaledVector(out, h * tilt * 0.3).addScaledVector(up, h * 0.4), base.clone().addScaledVector(out, h * tilt * 0.5).addScaledVector(up, h * 0.75)];
      const rad = style === 'fox' ? t => w * Math.pow(1 - t, 0.85) * (t < 0.08 ? 0.85 : 1) : t => w * Math.pow(Math.sin(Math.min(1, 0.15 + t * 0.85) * Math.PI), 0.55);
      const g = curveLoft(pts, rad, { n: 10, m: 10, wide: 1, flat: a.flat ?? 0.42, S: _V3(1, 0, 0), F: _V3(0, 0.3, 1), cap0: 0, cap1: style === 'fox' ? 0 : w * 0.2 });
      add(g, (v, i, geo) => { const t = geo.attributes.lt.getX(i), an = geo.attributes.la.getX(i), sn = Math.sin(an), cs = Math.cos(an);
        return a.c2 != null && sn > 0.25 && Math.abs(cs) < 0.75 && t > 0.08 && t < 0.88 ? a.c2 : (a.tip != null && t > 0.72 ? a.tip : a.c); },
        (v, i, geo) => { const t = geo.attributes.lt.getX(i), k = smoothstep(0.02, 0.35, t); return [BI.head, 1 - k, BI['ear' + sd], k]; });
    });
    if (a.t === 'locks') {
      const n = a.n ?? 5, c = a.c, L = a.len ?? 0.5, sp = a.spread ?? 0.62;
      if (a.style === 'bangs') for (let i = 0; i < n; i++) { const x = n === 1 ? 0 : lerp(-sp, sp, i / (n - 1)), cr = (a.curl ?? 0.25) * Math.sign(x || 0.01);
        lockTo([x * 0.5, 0.86, 0.12], [x * 0.95, 0.58, 0.72], [x * 1.12 + cr * 0.2, 0.42 - L, 0.9], a.lift ?? 0.1, a.r ?? 0.22, c, { tip: _V3(cr * 0.15, -0.05, 0.06), wide: a.wide ?? 1.6 }); }
      if (a.style === 'hime') for (let i = 0; i < n; i++) { const x = lerp(-sp, sp, i / (n - 1)); // straight-cut fringe
        lockTo([x * 0.5, 0.86, 0.1], [x * 0.98, 0.6, 0.74], [x * 1.08, 0.3 - L * 0.4, 0.94], a.lift ?? 0.09, a.r ?? 0.2, c, { wide: 1.9, pow: 0.25, flat: 0.38 }); }
      if (a.style === 'side') [-1, 1].forEach(sx => { for (let k = 0; k < (a.n ?? 1); k++) lockTo([sx * 0.72, 0.5, 0.36 - k * 0.2], [sx * 1.0, 0.0, 0.35 - k * 0.22], [sx * 0.98, -0.55 - L, 0.3 - k * 0.25], a.lift ?? 0.1, a.r ?? 0.2, c, { S: _V3(0, 0, 1), wide: 1.4, chest: L > 0.6 }); });
      if (a.style === 'back') for (let i = 0; i < n; i++) { const x = lerp(-0.8, 0.8, i / Math.max(1, n - 1));
        lockTo([x * 0.55, 0.55, -0.6], [x * 0.95, -0.3, -1.0], [x * 0.9, -0.9 - L, -0.92], a.lift ?? 0.12, a.r ?? 0.26, c, { wide: 1.6, chest: true, pow: 0.5 }); }
      if (a.style === 'spiky') for (let i = 0; i < n; i++) { const an = lerp(-1.1, 1.1, i / Math.max(1, n - 1)), sx = Math.sin(an), cz = a.back ?? -0.25;
        lockTo([sx * 0.4, 0.9, cz + 0.2], [sx * 0.75, 0.95, cz], _V3(hc.x + sx * R * 1.05, hc.y + R * (1.25 + L * Math.cos(an)), hc.z + R * (cz - 0.35)), 0.1, a.r ?? 0.26, c, { wide: 1.15, flat: 0.75, pow: 1.1 }); }
      if (a.style === 'tuft') lockTo([0.05, 0.92, 0.3], [0.15, 0.95, 0.75], [0.28 + (a.curl ?? 0.2), 0.62 - L, 1.0], a.lift ?? 0.18, a.r ?? 0.24, c, { tip: _V3(a.curl ?? 0.2, 0.12, 0.05), wide: 1.3 });
      if (a.style === 'cheek') [-1, 1].forEach(sx => { for (let k = 0; k < (a.n ?? 2); k++) { const y = -0.18 - k * 0.2;
        lockTo([sx * 0.8, y, 0.5], [sx * 1.0, y - 0.05, 0.25], _V3(hc.x + sx * R * (1.08 + L), hc.y + R * (y - 0.12 - k * 0.05), hc.z + R * (0.1 - k * 0.12)), 0.05, a.r ?? 0.2, c, { S: _V3(0, 1, 0), wide: 1.3, flat: 0.5 }); } });
      if (a.style === 'fringe') for (let i = 0; i < n; i++) { const an = i / n * TAU, sx = Math.sin(an), cz = Math.cos(an);
        lockTo([sx * 0.55, 0.82, cz * 0.55], [sx * 0.85, 0.5, cz * 0.85], [sx * 0.95, 0.25 - L, cz * 0.98], a.lift ?? 0.08, a.r ?? 0.2, c, { S: _V3(cz, 0, -sx), wide: 1.5 }); }
      if (a.style === 'swept') for (let i = 0; i < n; i++) { const x = lerp(-sp, sp, i / Math.max(1, n - 1)); // swept back, pointing behind
        lockTo([x * 0.5, 0.75, 0.55], [x * 0.85, 0.85, -0.2], _V3(hc.x + x * R * 0.9, hc.y + R * (0.7 - Math.abs(x) * 0.3), hc.z - R * (1.2 + L)), 0.14, a.r ?? 0.24, c, { wide: 1.4, flat: 0.55 }); }
    }
    if (a.t === 'horn2') [-1, 1].forEach(sx => { if (a.one && sx < 0) return;
      const b = surf([sx * (a.x ?? 0.45), a.y ?? 0.78, a.z ?? 0.2], -0.08).p, h = (a.h ?? 0.7) * R, o = _V3(a.one ? 0 : sx, 0, 0);
      const pts = [b, b.clone().add(_V3(0, h * 0.45, 0)).addScaledVector(o, h * (a.out ?? 0.18)), b.clone().add(_V3(0, h * 0.85, -h * (a.back ?? 0.1))).addScaledVector(o, h * (a.out ?? 0.18) * 1.5 + h * (a.curve ?? 0.1)), b.clone().add(_V3(0, h, -h * (a.back ?? 0.1) * 1.8)).addScaledVector(o, h * (a.curve ?? 0.1) * 2.2)];
      add(curveLoft(pts, t => (a.w ?? 0.16) * R * Math.pow(1 - t, 0.9), { n: 10, m: 8, cap0: 0 }), (v, i, geo) => a.c2 != null && geo.attributes.lt.getX(i) < 0.18 ? a.c2 : a.c, H); });
    if (a.t === 'nose2') { const s0 = surf([0, a.y ?? -0.06, 1], -0.06), L = (a.l ?? 0.8) * R, r0 = (a.r ?? 0.13) * R;
      add(curveLoft([s0.p, s0.p.clone().add(_V3(0, L * 0.05, L * 0.5)), s0.p.clone().add(_V3(0, L * (a.up ?? 0.12), L))], t => r0 * (1 - 0.4 * t), { n: 10, m: 10, cap0: 0, cap1: r0 * 0.7 }), a.c, H, null, 0.45); }
    if (a.t === 'moon') { const q = surf([0, 0.42, 0.9], 0.01); add(new THREE.TorusGeometry(1, 0.22, 4, 14, Math.PI * 1.1), a.c, H, decalM(q.p, q.n, R * 0.13, R * 0.13, R * 0.05, -Math.PI * 0.05), 0); }
    if (a.t === 'leaf') { // a little leaf on the head (a tanuki's shape-changing charm)
      const b = surf([0.12, 0.98, 0.1], -0.02).p, L = R * 0.7;
      const g = curveLoft([b, b.clone().add(_V3(L * 0.15, L * 0.35, -L * 0.05)), b.clone().add(_V3(L * 0.1, L * 0.75, -L * 0.25)), b.clone().add(_V3(-L * 0.05, L * 1.0, -L * 0.5))],
        t => R * 0.28 * Math.pow(Math.sin(Math.min(1, 0.05 + t) * Math.PI), 0.7), { n: 10, m: 8, wide: 1, flat: 0.12, S: _V3(1, 0, 0), F: _V3(0, 0, 1) });
      add(g, (v, i, geo) => { const an = geo.attributes.la.getX(i); return Math.abs(Math.cos(an)) < 0.25 ? a.c2 : a.c; }, H);
    }
    if (a.t === 'hood2') { // a round hood with an opening for the face and a soft rim
      const g = headGeo(hc, R * (a.s ?? 1.2), Object.assign({}, FF, { hair: null, muzzle: null, cheek: 0.02, jaw: 0.05 }));
      const p2 = g.attributes.position, op = a.open ?? 0.62;
      for (let i = 0; i < p2.count; i++) { const v = _V3(p2.getX(i), p2.getY(i), p2.getZ(i)).sub(hc), d = v.clone().normalize();
        const f = smoothstep(op - 0.3, op + 0.12, d.z - Math.max(0, -d.y - 0.1) * 0.4 + Math.max(0, d.y - 0.45) * 0.3); v.multiplyScalar(1 - f * 0.32); p2.setXYZ(i, hc.x + v.x, hc.y + v.y, hc.z + v.z); }
      g.computeVertexNormals(); add(g, a.c, H);
      if (a.rim) add(new TorusG(R * a.rim, R * 0.06, 8, 28), a.c2 ?? a.c, H, trs([hc.x, hc.y - R * 0.02, hc.z + R * 0.84], [-0.12, 0, 0], [1.02, 1.04, 0.7]));
      if (a.tail != null) { // the hood's soft tail droops down the back and ends in a pompom
        const s2 = a.s ?? 1.2, pts = [_V3(0, 0.48, -0.55), _V3(0, 0.62, -1.08), _V3(0.04, 0.22, -1.3), _V3(0.1, -0.22, -1.22)].map(v => v.multiplyScalar(R * s2).add(hc));
        add(curveLoft(pts, t => R * lerp(0.4, 0.14, Math.pow(t, 0.8)), { n: 12, m: 10, cap0: R * 0.2, cap1: R * 0.05 }), a.tail, H, null, 0.5);
        if (a.pom) add(new SphereG(R * 0.24, 10, 8), a.pom, H, trs([pts[3].x, pts[3].y - R * 0.08, pts[3].z]));
      } else if (a.pom) add(new SphereG(R * 0.22, 10, 8), a.pom, H, trs([hc.x, hc.y + R * 1.12, hc.z - R * 0.35]));
    }
  });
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
    if (a.t === 'helmet') { add(new SphereG(r * 1.12, 16, 10, 0, TAU, 0, Math.PI * (F ? 0.44 : 0.55)), a.c, H, trs([hc.x, hc.y + r * (F ? 0.14 : 0.05), hc.z], F ? [-0.12, 0, 0] : null));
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
    if (a.t === 'hachimaki') { add(new TorusG(r * (F ? 0.99 : 1.0), r * (F ? 0.065 : 0.09), 6, 26), a.c, H, trs([hc.x, hc.y + r * (F ? 0.42 : 0.32), hc.z], [Math.PI / 2 - (F ? 0.2 : 0.12), 0, 0], F ? [1.0, 0.98, 1] : [1, 1.02, 1]));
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
    if (a.t === 'hairpin') { const q = surf([-0.62, 0.55, 0.45], 0.04).p; add(new THREE.OctahedronGeometry(r * 0.15), a.c, H, trs([q.x, q.y, q.z], [0.3, 0.4, 0])); }
    if (a.t === 'blush') [-1, 1].forEach(s => add(new SphereG(r * 0.12, 8, 6), a.c, H,
      trs([hc.x + s * r * 0.55, hc.y - r * 0.25, hc.z + r * 0.75], null, [1, 0.55, 0.3])));
  });

  // limbs: one continuous shaped loft per arm and leg (no joint balls), hands and feet with their own shapes
  const armC = C.arm || C.body, legC = C.leg || C.body;
  ['L', 'R'].forEach(s => {
    const sg = s === 'L' ? 1 : -1;
    const aT = wp[BI['arm' + s]].clone().add(_V3(-sg * P.armR * 0.7, 0.03, 0)), aE = wp[BI['fore' + s]], aW = wp[BI['hand' + s]];
    const A = armGeo(aT, aE, aW, P.armR, st.arm || {});
    const cuff = st.arm && st.arm.sleeve ? st.arm.sleeve.to : A.eu + 0.04, foreC = C.fore || armC;
    add(A.g, (v, i, geo) => geo.attributes.lt.getX(i) < cuff ? armC : foreC, chainWeights(BI['arm' + s], BI['fore' + s], BI['hand' + s], BI.chest, A.eu));
    handGeo(add, aW, P.handR, sg, st, C.hand || C.skin, BI['hand' + s]);
    const lT = wp[BI['thigh' + s]].clone().add(_V3(0, P.legR * 0.9, 0)), lK = wp[BI['shin' + s]], lA = wp[BI['foot' + s]];
    const Lg = legGeo(lT, lK, lA, P.legR, st);
    const shinFrom = st.shinFrom ?? (Lg.ku + 0.08), shinC = C.shin || legC;
    add(Lg.g, (v, i, geo) => geo.attributes.lt.getX(i) < shinFrom ? legC : shinC, chainWeights(BI['thigh' + s], BI['shin' + s], BI['foot' + s], BI.hips, Lg.ku, 0.07));
    if (st.wrap) add(new TorusG(P.legR * 0.62, P.legR * 0.12, 5, 16), st.wrap, rigid(BI['shin' + s]), trs([lA.x, lA.y + P.shin * 0.12, lA.z], [Math.PI / 2, 0, 0]));
    footGeo(add, lA, P.foot, st, C, BI['foot' + s], BI['toe' + s]);
  });
  if (P.tail > 0) {
    const pA = wp[BI.tail], pB = wp[BI.tailTip], dir = pB.clone().sub(pA), L = dir.length(), ts = st.tail || {};
    const kind = ts.t || 'brush', up = _V3(0, 1, 0);
    const pts = [pA.clone().add(_V3(0, 0.02, P.bodyD * 0.15)), pA.clone().addScaledVector(dir, 0.45).addScaledVector(up, L * 0.05), pB.clone().addScaledVector(up, L * (ts.curl ?? 0.15)), pB.clone().addScaledVector(dir, 0.55).addScaledVector(up, L * (ts.curl ?? 0.15) * 2.4)];
    const big = P.tail * (ts.r ?? (kind === 'brush' ? 0.3 : kind === 'ringed' ? 0.3 : 0.14));
    const rad = kind === 'slim' ? t => big * Math.sqrt(Math.max(0, 1 - t)) * (0.8 + 0.4 * Math.sin(t * Math.PI))
      : t => big * Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI), 0.65) * (t < 0.12 ? 0.5 + t * 4 : 1);
    const tg = curveLoft(pts, rad, { n: 14, m: 10, cap0: big * 0.2, cap1: 0 });
    const tipC = C.tailTip, ringC = ts.ring;
    add(tg, (v, i, geo) => { const t = geo.attributes.lt.getX(i); if (tipC != null && t > (ts.tipFrom ?? 0.72)) return tipC; if (ringC != null && Math.sin(t * Math.PI * 2 * (ts.rings ?? 3)) > 0.55 && t > 0.15) return ringC; return C.tail || C.body; },
      (v, i, geo) => { const t = geo.attributes.lt.getX(i); const k = smoothstep(0.2, 0.75, t); return [BI.tail, 1 - k, BI.tailTip, k]; });
  }
  // body extras
  (def.body || []).forEach(a => {
    const ch = wp[BI.chest], sp = wp[BI.spine], hp = wp[BI.hips];
    if (a.t === 'cape') add(new ConeG(P.bodyW * 1.5, (wp[BI.neck].y - hp.y) * 1.5, 14, 4, true, Math.PI * 0.6, Math.PI * 0.8), a.c,
      v => { const t = clamp((wp[BI.neck].y - v.y) / ((wp[BI.neck].y - hp.y) * 1.5), 0, 1); return [BI.chest, 1 - t * 0.6, BI.hips, t * 0.6]; },
      trs([0, wp[BI.neck].y - (wp[BI.neck].y - hp.y) * 0.65, -P.bodyD * 0.4]));
    if (a.t === 'skirt' || a.t === 'hakama') { // pleated, flaring from the waist
      const top = a.t === 'skirt' ? hp.y + 0.02 : sp.y - 0.02, h = a.h || (a.t === 'skirt' ? 0.25 : P.thigh + P.shin * 0.6), [w0, d0] = torsoAt(top), fl = a.flare || (a.t === 'skirt' ? 1.45 : 1.9);
      const pl = a.pleats ?? (a.t === 'hakama' ? 10 : 12);
      const g = loftGeo(8, 28, t => ({ c: _V3(0, top - t * h, -t * 0.02), rx: w0 * 1.06 * lerp(1, fl, Math.pow(t, 0.8)), rz: d0 * 1.1 * lerp(1, fl * 0.92, Math.pow(t, 0.8)),
        k: (cs, sn) => 1 + 0.035 * t * Math.cos(Math.atan2(sn, cs) * pl) }), { cap0: 0.001, cap1: 0.001 });
      add(g, (v, i, geo) => a.hem != null && geo.attributes.lt.getX(i) > 0.88 ? a.hem : a.c, (v, i, geo) => { const t = geo.attributes.lt.getX(i); return [BI.hips, 1 - t * 0.55, v.x > 0 ? BI.thighL : BI.thighR, t * 0.55]; });
    }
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
    if (a.t === 'happi') { // a festival jacket: follows the torso, open V collar with a trim, flared hem
      const bot = hp.y - (a.len ?? 0.13), top = wp[BI.neck].y + 0.02, y0 = tY0, H2 = tY1 - tY0;
      const ow = t => 0.04 + 0.4 * smoothstep(0.3, 1, t);
      const jacket = trimW => loftGeo(24, 36, t => { const y = lerp(bot, top, t), [rx, rz] = torsoAt(y), fl = 1 + 0.18 * smoothstep(0.35, 0, t);
        return { c: _V3(0, y, 0.004), rx: rx * 1.09 * fl + 0.01, rz: rz * 1.12 * fl + 0.01,
          k: (cs, sn) => { const dv = Math.abs(Math.atan2(sn, cs) - Math.PI / 2); const base = 1 - 0.13 * smoothstep(ow(t) + 0.2, ow(t) - 0.12, dv);
            return trimW ? base * lerp(0.95, 1.025, trimW(t, cs, sn)) : base; } }; }, { cap0: 0.001, cap1: 0.001, keep: trimW });
      add(jacket(null), a.c, torsoW);
      // the collar and hem trim: a thin band that rises out of the jacket with a smooth edge
      if (a.trim != null) add(jacket((t, cs, sn) => { const dv = Math.abs(Math.atan2(sn, cs) - Math.PI / 2); return Math.max(smoothstep(ow(t) + 0.3, ow(t) + 0.18, dv) * smoothstep(ow(t) - 0.12, ow(t) - 0.02, dv), smoothstep(0.09, 0.04, t)); }), a.trim, torsoW, null, 0);
    }
    if (false) add(new CylinderG(P.bodyW * 1.0, P.bodyW * (a.flare || 1.9), a.h || (P.thigh + P.shin * 0.6), 16, 3, true), a.c,
      v => { const t = clamp((hp.y - v.y) / (a.h || (P.thigh + P.shin * 0.6)), 0, 1); return [BI.hips, 1 - t * 0.5, v.x > 0 ? BI.thighL : BI.thighR, t * 0.5]; },
      trs([0, hp.y - (a.h || (P.thigh + P.shin * 0.6)) * 0.45, 0], null, [1, 1, P.bodyD / P.bodyW * 1.15]));
    if (a.t === 'obiBow') { [-1, 1].forEach(s => add(new SphereG(P.bodyW * 0.38, 8, 6), a.c, rigid(BI.spine), trs([s * P.bodyW * 0.35, sp.y - 0.03, -P.bodyD * 1.05], null, [1.2, 0.8, 0.45])));
      add(new SphereG(P.bodyW * 0.18, 6, 5), a.c, rigid(BI.spine), trs([0, sp.y - 0.03, -P.bodyD * 1.15])); }
    if (a.t === 'tiger') { add(new CylinderG(P.bodyW * 1.02, P.bodyW * 1.18, 0.22, 14, 1, true), 0xe8b030, rigid(BI.hips), trs([0, hp.y - 0.06, 0], null, [1, 1, P.bodyD / P.bodyW * 1.1]));
      for (let i = 0; i < 6; i++) { const ang = i / 6 * TAU; add(new THREE.BoxGeometry(0.03, 0.18, 0.02), 0x1a1410, rigid(BI.hips), trs([Math.sin(ang) * P.bodyW * 1.12, hp.y - 0.06, Math.cos(ang) * P.bodyD * 1.18], [0, ang, 0.3])); } }
    if (a.t === 'tasuki') { const [w0, d0] = torsoAt(sp.y + P.torso * 0.25); [1].forEach(sg => add(new TorusG(1, 0.035 / Math.max(w0, 0.1), 5, 30), a.c, v => [BI.chest, 0.6, BI.spine, 0.4],
      trs([0, sp.y + P.torso * 0.22, 0], [Math.PI / 2, sg * 0.62, 0], [w0 * 1.12, d0 * 1.2, w0 * 1.12]))); }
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
  return { group, mesh, outline, bones: B, P, mat, lean: def.lean || 0, gait: def.gait, idle: def.idle, height: (wp[BI.head].y + P.headR * 1.8) * scale };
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
// fixed lists the per-frame pose code walks: made once, not rebuilt for every character every frame
const LR_SIDES = [['L', 1], ['R', -1]], FLOAT_SIDES = [['L', 1, 0], ['R', -1, 1.7]], IDLE_ARMS = ['armR', 'foreR', 'armL', 'foreL'];
const SPIN_BONES = ['handR', 'handL', 'head', 'hips']; // props that spin (flames etc.) hang off these
// collect a model's spinning props once when it is built: per frame, walk only those,
// not every child of four bones for every character (props never change after build)
function spinPropsOf(model) { const out = []; for (const k of SPIN_BONES) { const b = model.bones[k]; if (b) for (const c of b.children) if (c.userData.spin) out.push(c); } return out; }
const ANIM_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'tail', 'tailTip', 'earL', 'earR', 'toeL', 'toeR'];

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
    this.ph = Math.random(); this.spr = {}; this.prevY = 0;
    this.g = Object.assign(this.style === 'heavy' ? { heavy: 1, cadence: 0.8 } : {}, model.gait || {});
  }
  play(name, speedMul = 1) { const a = (this.m.anims && this.m.anims[name]) || ANIMS[name]; if (!a) return; this.action = a; this.at = 0; this.aw = 1; this.aspeed = speedMul; this.aname = name; this.seq = (this.seq || 0) + 1; }
  setLoop(name) { this.loopAction = name ? ((this.m.anims && this.m.anims[name]) || ANIMS[name]) : null; this.loopName = name; if (name) this.lt = 0; }
  spring(k, target, dt, K = 90, D = 11) { const s = this.spr[k] || (this.spr[k] = { x: target, v: 0 }); const h = Math.min(dt, 0.05); s.v += ((target - s.x) * K - s.v * D) * h; s.x += s.v * h; return s.x; }
  // walking and running: stride from speed (no sliding feet), real foot contact, heel-to-toe roll, hips that turn,
  // drop and shift over the standing leg, counter-turning shoulders, swinging arms and follow-through on tails and ears
  walk(dt, P) {
    const g = this.g, M = this.m.P, sc = this.m.group.scale.x || 1, t = this.t;
    const Lm = M.thigh + M.shin, L = Lm * sc, v = this.speed;
    const move = smoothstep(0.05, Math.max(0.35, L * 0.9), v), runB = smoothstep(L * 3.2, L * 6, v);
    const beta = lerp(0.6, 0.36, runB);
    const f = clamp((g.cadence ?? 1) * 1.07 * Math.sqrt(Math.max(0, v) / L), 0, 5.5);
    this.ph = (this.ph + f * dt) % 1;
    const S = f > 0.01 ? v / f : 0, theta = Math.asin(clamp(S * beta / (2 * L), 0, 0.85)) * move;
    const kS = lerp(0.1, 0.42, runB) * move + (g.crouch || 0) * 0.5, kW = (lerp(0.7, 1.75, runB) * (0.5 + theta)) * move;
    const lean = (this.m.lean || 0) + runB * 0.16 + move * 0.04 + (g.crouch || 0) * 0.25;
    const pushoff = lerp(0.35, 0.7, runB) * move;
    const leg = p => {
      let h, k, fw, toe = 0, stance = p < beta, sw = 0;
      if (stance) { const u = p / beta; h = theta * (1 - 2 * u); k = kS * Math.sin(Math.PI * Math.min(1, u * 1.3)) + (g.crouch || 0) * 0.3;
        fw = u < 0.18 ? lerp(-0.32 * move, 0, u / 0.18) : u > 0.6 ? smooth((u - 0.6) / 0.4) * pushoff : 0; toe = -Math.max(0, fw) * 0.95; }
      else { const u = (p - beta) / (1 - beta); h = -theta + 2 * theta * smooth(u) * (1 + 0.06 * Math.sin(Math.PI * u)); k = kW * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 1.1) + (g.crouch || 0) * 0.3;
        fw = lerp(pushoff * 0.7, -0.3 * move, smooth(Math.min(1, u * 1.3))); sw = Math.sin(Math.PI * u); }
      const vert = M.thigh * Math.cos(h) + M.shin * Math.cos(h - k) + (stance ? Math.max(0, fw) * M.foot[2] * 0.45 : 0);
      return { h, k, fw, toe, stance, sw, vert };
    };
    const pL = this.ph, pR = (this.ph + 0.5) % 1, A = leg(pL), B = leg(pR);
    // body height from the standing leg(s); a little hop between steps when running
    let hip;
    if (A.stance && B.stance) hip = Math.min(A.vert, B.vert); else if (A.stance) hip = A.vert; else if (B.stance) hip = B.vert;
    else { const q = (pL % 0.5 - beta) / (0.5 - beta); hip = lerp(M.thigh * Math.cos(theta) + M.shin * Math.cos(theta), M.thigh * Math.cos(-theta) + M.shin * Math.cos(-theta), q) + Math.sin(Math.PI * clamp(q, 0, 1)) * Lm * 0.07 * (g.bounce ?? 1) * runB; }
    const rootY = (hip - Lm) - (g.crouch || 0) * Lm * 0.1 + (1 - move) * Math.sin(t * 2.2) * 0.006;
    const stL = smooth(A.stance ? 1 - Math.abs(pL / beta - 0.5) * 0.6 : 0), stR = smooth(B.stance ? 1 - Math.abs(pR / beta - 0.5) * 0.6 : 0);
    const sway = (g.sway ?? 1) * move, heavy = g.heavy || 0;
    const hipYaw = -(A.h - B.h) * 0.35 * sway * (1 - runB * 0.3);
    const hipRoll = -(A.sw - B.sw) * 0.07 * sway * (1 - runB * 0.5) * (1 + heavy);
    const shift = (stL - stR) * 0.03 * Lm * sway * (1 - runB * 0.6) * (1 + heavy) * (g.narrow ? 0.6 : 1);
    const waddle = -(g.waddle || 0) * (stL - stR) * move;
    P.hips = [0, hipYaw, hipRoll];
    P.spine = [lean * 0.2, -hipYaw * 0.4, -hipRoll * 0.6 - waddle * 0.4];
    P.chest = [runB * 0.06 + (1 - move) * 0.025 * Math.sin(t * 2.1), -hipYaw * 1.15, -hipRoll * 0.3 - heavy * (A.sw - B.sw) * 0.05];
    const legs = [['L', A, 1], ['R', B, -1]];
    for (const [s, Q, sg] of legs) {
      const spread = sg * (0.035 + heavy * 0.06 - (g.narrow ? 0.03 : 0)) * (1 - move * 0.5) - shift / Lm;
      P['thigh' + s] = [-Q.h - lean - 0 * hipRoll, 0, spread + (sg > 0 ? -hipRoll : -hipRoll) * 0.0];
      P['shin' + s] = [Q.k, 0, 0];
      P['foot' + s] = [Q.fw - (-Q.h + Q.k), 0, -spread * 0.5];
      P['toe' + s] = [Q.toe, 0, 0];
      // arms swing against the legs; elbows bend more when running and trail a little behind the shoulder
      const lagH = leg(((s === 'L' ? pL : pR) - 0.06 + 1) % 1).h;
      const am = (g.arm ?? 1) * lerp(0.75, 1.15, runB) * move;
      P['arm' + s] = [Q.h * am * 1.1 + (1 - move) * 0.03 * Math.sin(t * 2.1), 0, sg * (0.1 + heavy * 0.12 + runB * 0.08)];
      P['fore' + s] = [-(lerp(0.22, 1.3, runB) * (0.4 + 0.6 * move) + Math.max(0, -lagH) * am * 0.6 + (1 - move) * 0.12), 0, 0];
    }
    P.head = [-lean * 0.75 - P.spine[0] * 0.6 - (rootY - this.prevY) * 0, -(hipYaw + P.spine[1] + P.chest[1]) * 0.9, -(P.spine[2] + waddle) * 0.7];
    // tail: swings with the hips, the tip later; raised when running
    const tb = this.spring('tail', Math.sin(this.ph * TAU - 0.7) * 0.35 * move, dt, 60, 9), tt = this.spring('tip', tb * 1.4, dt, 40, 7);
    P.tail = [0.25 + runB * 0.3 + 0.12 * Math.sin(t * 2.4) * (1 - move), tb + Math.sin(t * 1.7) * 0.25 * (1 - move), 0];
    P.tailTip = [0.3 + runB * 0.2, tt + Math.sin(t * 1.7 - 0.8) * 0.3 * (1 - move), 0];
    // ears lag behind the bounce of the head and fold back in a fast run
    const ey = this.spring('ear', rootY, dt, 70, 8), flop = (rootY - ey) * 9;
    P.earL = [-0.35 * runB + flop, 0, -flop * 0.6 + 0.04 * Math.sin(t * 1.3) * (1 - move)]; P.earR = [-0.35 * runB + flop, 0, flop * 0.6 - 0.04 * Math.sin(t * 1.3 + 1) * (1 - move)];
    P.rootY = rootY; P.rootRX = lean; P.rootRZ = waddle; P.hipX = shift;
    this.prevY = rootY;
    // standing still: each character's own stance (weight on one leg, bent knees, head tilt, weapon held ready)
    const I = this.m.idle, q = 1 - move;
    if (I && q > 0.01) {
      const w = I.weight || 0, br = Math.sin(t * 1.9) * 0.012;
      const roll = 0.075 * w * q, kn = (I.knees || 0) * q, wide = (I.wide || 0) * q;
      P.hips[2] += roll; P.hipX += 0.032 * Lm * w * q;
      P.spine[2] -= roll * 0.8; P.chest[2] -= roll * 0.5;
      for (const [s, sg] of LR_SIDES) {
        const free = w !== 0 && (w > 0 ? s === 'R' : s === 'L'), fk = free ? (I.knee || 0) * q : 0;
        const th = P['thigh' + s], sh = P['shin' + s], ft = P['foot' + s];
        th[2] += -roll - 0.032 * w * q + sg * (wide - (I.narrow ? 0.03 * q : 0)); ft[2] -= sg * wide * 0.8;
        th[0] += -kn * 0.5 - fk * 0.45; sh[0] += kn + fk; ft[0] += -kn * 0.5 - fk * 0.3 + (free ? 0.12 * q : 0);
      }
      P.rootY -= (M.thigh * (1 - Math.cos(kn * 0.5)) + M.shin * (1 - Math.cos(kn * 0.5))) + Lm * (1 - Math.cos(wide)) - br * 0.2;
      if (I.head) for (let k = 0; k < 3; k++) P.head[k] += I.head[k] * q;
      if (I.chest) for (let k = 0; k < 3; k++) P.chest[k] += I.chest[k] * q;
      P.chest[0] += br;
      for (const b of IDLE_ARMS) if (I[b]) for (let k = 0; k < 3; k++) P[b][k] = lerp(P[b][k], I[b][k] + (b.startsWith('arm') ? br * 0.5 : 0), q);
    }
  }
  // floating characters: no steps, a slow hover, legs dangling and trailing behind, arms out for balance
  float(dt, P) {
    const t = this.t, v = this.speed, mv = smoothstep(0.1, 3, v), lean = (this.m.lean || 0) + mv * 0.22;
    P.rootY = 0.12 + Math.sin(t * 2.6) * 0.06; P.rootRX = lean; P.rootRZ = Math.sin(t * 1.3) * 0.05 * (1 - mv);
    for (const [s, sg, o] of FLOAT_SIDES) {
      const kick = Math.sin(t * 3.2 + o);
      P['thigh' + s] = [0.12 + mv * 0.35 + kick * (0.12 + mv * 0.1), 0, sg * 0.06];
      P['shin' + s] = [0.35 + mv * 0.3 + Math.sin(t * 3.2 + o + 0.9) * 0.18, 0, 0];
      P['foot' + s] = [0.45, 0, 0];
      P['arm' + s] = [mv * 0.35 + Math.sin(t * 2.6 + o) * 0.1, 0, sg * (0.22 + mv * 0.15)];
      P['fore' + s] = [-0.35 - Math.sin(t * 2.6 + o + 0.6) * 0.12, 0, 0];
    }
    P.chest = [0.04 * Math.sin(t * 2.6), 0, 0]; P.spine = [0, 0, 0];
    const I = this.m.idle || {}, hq = 1 - mv;
    P.head = [-lean * 0.8 + 0.06 * Math.sin(t * 2.6 + 0.5) + (I.head ? I.head[0] * hq : 0), I.head ? I.head[1] * hq : 0, 0.06 * Math.sin(t * 1.3) + (I.head ? I.head[2] * hq : 0)];
    const ey = this.spring('ear', P.rootY, dt, 50, 6);
    P.earL = [(P.rootY - ey) * 8, 0, 0]; P.earR = P.earL.slice();
    P.tail = [0.3, Math.sin(t * 2) * 0.4, 0]; P.tailTip = [0.3, Math.sin(t * 2 - 1) * 0.5, 0];
  }
  update(dt, speed) {
    this.t += dt;
    this.speed = lerp(this.speed, speed, clamp(dt * 8, 0, 1));
    const P = this.pose; for (const k in P) delete P[k];
    if (this.style === 'ghost' || this.g.float) this.float(dt, P); else this.walk(dt, P);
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
    for (const name of ANIM_BONES) { const r = P[name]; const b = B[name]; if (!b) continue; if (r) b.rotation.set(r[0], r[1], r[2]); else b.rotation.set(0, 0, 0); }
    B.hips.position.y = this.baseHipsY + (P.rootY || 0);
    B.hips.position.x = P.hipX || 0;
    B.root.rotation.set(P.rootRX || 0, P.rootRY || 0, P.rootRZ || 0);
    // pivot the body pitch around the hips so rolls look right
    if (P.rootRX) {
      const h = this.baseHipsY * 0.6;
      B.root.position.set(0, h - h * Math.cos(P.rootRX), -h * Math.sin(P.rootRX));
    } else B.root.position.set(0, 0, 0);
    // soft parts of textured characters (belly, tongue, tassels) trail behind the motion
    if (this.m.spec) (this.soft || (this.soft = new SoftParts({ THREE }, this.m, this))).update(dt);
  }
}
