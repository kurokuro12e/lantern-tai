// ===== shaped body parts =====
// Characters are no longer fused spheres and tubes: limbs and torsos are lofted along the bones with
// real radius profiles (thigh, knee, calf, ankle...), heads are sculpted from a sphere (cheeks, jaw,
// brow, muzzle), hair is made of curved locks, and hands and feet have their own shapes.
const _V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const gauss = x => Math.exp(-x * x);
// piecewise-smooth profile: pts [[t, a, b...]] -> values at t (smooth between keys)
function prof(pts, t) {
  if (t <= pts[0][0]) return pts[0].slice(1);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (t <= b[0]) { const f = smooth((t - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, k) => lerp(v, b[k + 1], f)); }
  }
  return pts[pts.length - 1].slice(1);
}
// rings along a path. sample(t) -> { c, rx, rz, S?, F?, k?(cs, sn) }. Returns an indexed geometry with smooth
// normals and the attributes lt (0..1 along the path) and la (angle around: 0 side, PI/2 front).
function loftGeo(n, m, sample, opts = {}) {
  n = Math.max(3, Math.round(n * (opts.fixed ? 1 : DETAIL_NOW))); m = Math.max(5, Math.round(m * (opts.fixed ? 1 : DETAIL_NOW)));
  const fwd = opts.fwd || _V3(0, 0, 1), side0 = opts.side || _V3(1, 0, 0);
  const R = []; for (let i = 0; i <= n; i++) R.push(sample(i / n));
  const N = (n + 1) * m + 2, pos = new Float32Array(N * 3), lt = new Float32Array(N), la = new Float32Array(N), kw = opts.keep ? new Float32Array(N) : null;
  const T = new THREE.Vector3(), S = new THREE.Vector3(), F = new THREE.Vector3(), Fp = new THREE.Vector3(), ends = [];
  for (let i = 0; i <= n; i++) {
    const r = R[i], a = R[Math.max(0, i - 1)].c, b = R[Math.min(n, i + 1)].c;
    T.subVectors(b, a); if (T.lengthSq() < 1e-12) T.set(0, 1, 0); T.normalize();
    const sref = r.S || side0;
    S.copy(sref).addScaledVector(T, -sref.dot(T)); if (S.lengthSq() < 1e-8) S.set(0, 0, 1).addScaledVector(T, -T.z); S.normalize();
    F.crossVectors(T, S);
    // keep the frame continuous along the path (no flips when the path runs along the reference direction)
    if (i === 0 || Math.abs(F.dot(r.F || fwd)) > 0.35) { if (F.dot(r.F || fwd) < 0) F.negate(); } else if (F.dot(Fp) < 0) F.negate();
    Fp.copy(F);
    for (let j = 0; j < m; j++) {
      const th = j / m * TAU, cs = Math.cos(th), sn = Math.sin(th), k = r.k ? r.k(cs, sn) : 1, o = (i * m + j);
      pos[o * 3] = r.c.x + (S.x * cs * r.rx + F.x * sn * r.rz) * k;
      pos[o * 3 + 1] = r.c.y + (S.y * cs * r.rx + F.y * sn * r.rz) * k;
      pos[o * 3 + 2] = r.c.z + (S.z * cs * r.rx + F.z * sn * r.rz) * k;
      lt[o] = i / n; la[o] = th; if (kw) kw[o] = opts.keep(i / n, cs, sn);
    }
    if (i === 0 || i === n) ends.push(T.clone());
  }
  const cap = (o, c, t, dir, d) => { pos[o * 3] = c.x + dir.x * d; pos[o * 3 + 1] = c.y + dir.y * d; pos[o * 3 + 2] = c.z + dir.z * d; lt[o] = t; la[o] = 0; };
  const ce0 = opts.cap0 ?? Math.min(R[0].rx, R[0].rz) * 0.5, ce1 = opts.cap1 ?? Math.min(R[n].rx, R[n].rz) * 0.5;
  cap(N - 2, R[0].c, 0, ends[0], -ce0); cap(N - 1, R[n].c, 1, ends[1], ce1);
  const idx = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + (j + 1) % m, c = (i + 1) * m + j, d = (i + 1) * m + (j + 1) % m;
    idx.push(a, c, b, b, c, d);
  }
  for (let j = 0; j < m; j++) { idx.push(N - 2, j, (j + 1) % m); idx.push(N - 1, n * m + (j + 1) % m, n * m + j); }
  if (kw) { const keep = []; for (let q = 0; q < idx.length; q += 3) if (kw[idx[q]] > 0.01 || kw[idx[q + 1]] > 0.01 || kw[idx[q + 2]] > 0.01) keep.push(idx[q], idx[q + 1], idx[q + 2]); idx.length = 0; idx.push(...keep); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('lt', new THREE.BufferAttribute(lt, 1)); g.setAttribute('la', new THREE.BufferAttribute(la, 1));
  g.setIndex(idx); g.computeVertexNormals();
  // make sure the faces point outward
  const mi = Math.floor(n / 2) * m, nr = g.attributes.normal, c0 = R[Math.floor(n / 2)].c;
  let dot = 0; for (let j = 0; j < m; j++) { const o = mi + j; if (kw && kw[o] <= 0.01) continue; dot += (pos[o * 3] - c0.x) * nr.getX(o) + (pos[o * 3 + 1] - c0.y) * nr.getY(o) + (pos[o * 3 + 2] - c0.z) * nr.getZ(o); }
  if (dot < 0) { const ia = g.index.array; for (let q = 0; q < ia.length; q += 3) { const t = ia[q + 1]; ia[q + 1] = ia[q + 2]; ia[q + 2] = t; } g.computeVertexNormals(); }
  return g;
}
// a smooth curve through points, lofted with a tapering, optionally flattened section (hair locks, horns, ears, tails)
function curveLoft(pts, rad, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : _V3(...p)), false, 'centripetal');
  return loftGeo(opts.n || 10, opts.m || 8, t => {
    const r = typeof rad === 'function' ? rad(t) : lerp(rad, 0, Math.pow(t, opts.pow || 1.4));
    return { c: curve.getPoint(t), rx: r * (opts.wide || 1), rz: r * (opts.flat || 1), S: opts.S && (typeof opts.S === 'function' ? opts.S(t) : opts.S), F: opts.F, k: opts.k };
  }, { side: opts.S && !opts.S.call ? opts.S : undefined, fwd: opts.F, cap0: opts.cap0 ?? 0, cap1: opts.cap1 ?? 0, fixed: opts.fixed });
}

// ----- limbs -----
// a leg lofted from inside the hip down through the knee to the ankle, with a real thigh, kneecap, calf and ankle
function legGeo(top, knee, ankle, R, st) {
  const kind = st.leg || 'human';
  const L1 = top.distanceTo(knee), L2 = knee.distanceTo(ankle), Lt = L1 + L2, ku = L1 / Lt;
  // [t, side radius, depth radius] as multiples of R
  const keys = kind === 'paw' ? [[0, 1.5, 1.45], [ku * 0.45, 1.42, 1.38], [ku * 0.92, 0.9, 0.95], [ku + (1 - ku) * 0.18, 0.95, 1.05], [0.9, 0.62, 0.66], [1, 0.58, 0.6]]
    : kind === 'stub' ? [[0, 1.35, 1.3], [ku, 1.0, 1.0], [0.85, 0.85, 0.86], [1, 0.72, 0.74]]
    : kind === 'heavy' ? [[0, 1.45, 1.4], [ku * 0.4, 1.38, 1.32], [ku * 0.95, 0.95, 0.95], [ku + (1 - ku) * 0.25, 1.12, 1.12], [0.88, 0.72, 0.74], [1, 0.66, 0.68]]
    : [[0, 1.32, 1.25], [ku * 0.35, 1.2, 1.16], [ku * 0.85, 0.88, 0.9], [ku, 0.78, 0.82], [ku + (1 - ku) * 0.24, 0.98, 1.06], [ku + (1 - ku) * 0.55, 0.74, 0.74], [0.9, 0.5, 0.52], [1, 0.48, 0.52]];
  const at = t => t < ku ? top.clone().lerp(knee, t / ku) : knee.clone().lerp(ankle, (t - ku) / (1 - ku));
  const g = loftGeo(14, 12, t => {
    const [rx, rz] = prof(keys, t);
    const calf = gauss((t - (ku + (1 - ku) * 0.25)) / 0.12), cap = gauss((t - ku) / 0.05), quad = gauss((t - ku * 0.45) / 0.2);
    return { c: at(t), rx: rx * R, rz: rz * R, k: (cs, sn) => 1 + (sn < 0 ? -sn * calf * (kind === 'stub' ? 0.05 : 0.32) : sn * (cap * 0.12 + quad * 0.07)) + (st.outer || 0) * cs * quad + 0.06 * calf * Math.abs(cs) };
  }, { cap1: R * 0.3, cap0: R * 0.6 });
  return { g, ku };
}
// an arm from inside the shoulder through the elbow to the wrist: deltoid, biceps, elbow, forearm, slim wrist.
// sleeve: { to (0..1 along the arm), flare } makes the upper part a wider kimono / jacket sleeve
function armGeo(top, elbow, wrist, R, st) {
  const L1 = top.distanceTo(elbow), L2 = elbow.distanceTo(wrist), eu = L1 / (L1 + L2);
  const at = t => t < eu ? top.clone().lerp(elbow, t / eu) : elbow.clone().lerp(wrist, (t - eu) / (1 - eu));
  const bulk = st.bulk || 1, sl = st.sleeve;
  const keys = [[0, 1.3, 1.25], [eu * 0.25, 1.22 * bulk, 1.18 * bulk], [eu * 0.6, 1.0 * bulk, 1.05 * bulk], [eu, 0.8, 0.84], [eu + (1 - eu) * 0.25, 0.95 * bulk, 0.92 * bulk], [0.92, 0.64, 0.6], [1, 0.62, 0.58]];
  const g = loftGeo(14, 12, t => {
    let [rx, rz] = prof(keys, t);
    if (sl) { const s = 1 + (sl.flare || 0.5) * smoothstep(0, sl.to, t) * (t < sl.to ? 1 : 0) + (t < sl.to ? 0.22 : 0); rx *= s; rz *= s * (sl.deep || 1.15); }
    const bi = gauss((t - eu * 0.55) / 0.18) * (st.muscle || 0.06);
    return { c: at(t), rx: rx * R, rz: rz * R, k: (cs, sn) => 1 + (sn > 0 ? sn * bi : 0) + (sl && t < sl.to && sn < 0 ? -sn * 0.18 * smoothstep(sl.to * 0.4, sl.to, t) : 0) };
  }, { cap1: R * 0.25, cap0: R * 0.5 });
  return { g, eu };
}
// weights that run down a two-bone chain by the loft parameter
function chainWeights(b0, b1, b2, parent, u, blend = 0.08) {
  return (v, i, geo) => {
    const t = geo.attributes.lt.getX(i);
    const top = parent != null ? (1 - smoothstep(0, 0.16, t)) * 0.55 : 0;
    const mid = smoothstep(u - blend, u + blend, t), end = smoothstep(0.86, 1.02, t) * 0.5;
    const w = [b0, (1 - mid) * (1 - top), b1, mid * (1 - end), b2, mid * end];
    if (top > 0) w.push(parent, top);
    return w;
  };
}

// ----- hands -----
function handGeo(add, hp, R, side, st, color, bone) {
  const W = rigid(bone), kind = st.hand || 'mitten', s = side; // s: +1 left hand (palm faces -x), -1 right hand
  const c = [hp.x, hp.y - R * 0.55, hp.z];
  if (kind === 'paw') {
    add(new SphereG(R * 0.95, 10, 8), color, W, trs(c, null, [0.82, 0.95, 1.0]));
    for (let i = -1; i <= 1; i++) add(new SphereG(R * 0.34, 8, 6), color, W, trs([c[0] - s * R * 0.12, c[1] - R * 0.78, c[2] + i * R * 0.42], null, [0.9, 1, 0.9]));
    add(new SphereG(R * 0.32, 8, 6), color, W, trs([c[0] - s * R * 0.3, c[1] - R * 0.2, c[2] + R * 0.7], [0.6, 0, 0]));
    return;
  }
  if (kind === 'fist') {
    add(new SphereG(R * 1.0, 10, 8), color, W, trs(c, null, [0.85, 0.95, 1.05]));
    add(new CapsuleG(R * 0.34, R * 1.1, 4, 8), color, W, trs([c[0] - s * R * 0.2, c[1] - R * 0.7, c[2]], [Math.PI / 2, 0, 0]));
    add(new CapsuleG(R * 0.26, R * 0.35, 3, 8), color, W, trs([c[0] - s * R * 0.55, c[1] - R * 0.2, c[2] + R * 0.6], [0.5, 0, 0]));
    return;
  }
  // mitten: palm, a curled block of fingers and a thumb
  add(new SphereG(R * 0.8, 10, 8), color, W, trs(c, null, [0.62, 1.0, 1.0]));
  add(new CapsuleG(R * 0.36, R * 0.7, 4, 8), color, W, trs([c[0] - s * R * 0.12, c[1] - R * 0.72, c[2] + R * 0.05], [Math.PI / 2, 0, -s * 0.25], [0.9, 1, 1]));
  add(new CapsuleG(R * 0.22, R * 0.45, 3, 8), color, W, trs([c[0] - s * R * 0.32, c[1] - R * 0.15, c[2] + R * 0.62], [0.9, 0, s * 0.4]));
}

// ----- feet -----
// a shaped foot: flat sole, rounded heel, tapered toe box, instep rising to the ankle. The front third follows the toe bone.
function footGeo(add, fp, f, st, C, bFoot, bToe) {
  const kind = st.foot || 'shoe', w = f[0], h = f[1], l = f[2];
  const bottom = fp.y - 0.05, cz = fp.z + l * 0.32, toeZ = fp.z + l * 0.5;
  const W = v => { const t = smoothstep(toeZ - l * 0.12, toeZ + l * 0.08, v.z); return [bFoot, 1 - t, bToe, t]; };
  const shape = (geo, sx, sy, sz, cy, cz2, taper) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < 0) y *= 0.32;
      if (z > 0) { x *= 1 - taper * 0.3 * z; if (y > 0) y *= 1 - taper * 0.45 * z; }
      if (z < -0.2 && y > 0) y *= 1 + 0.5 * (-z - 0.2);
      p.setXYZ(i, x * sx, cy + y * sy, cz2 + z * sz);
    }
    geo.computeVertexNormals(); return geo;
  };
  if (kind === 'paw') {
    add(shape(new SphereG(1, 12, 9), w * 1.1, h * 1.2, l * 0.62, bottom + h * 0.32, cz, 0.3), C.foot, W);
    for (let i = -1; i <= 1; i++) add(new SphereG(w * 0.42, 8, 6), C.foot, W, trs([fp.x + i * w * 0.62, bottom + w * 0.3, cz + l * 0.5 - Math.abs(i) * l * 0.08], null, [1, 0.8, 1.1]));
    return;
  }
  if (kind === 'geta') { // a single-tooth wooden sandal under a tabi sock (tengu)
    add(shape(new SphereG(1, 12, 9), w, h, l * 0.55, bottom + h * 0.62, cz, 1), C.foot, W);
    add(new THREE.BoxGeometry(w * 1.9, h * 0.32, l * 1.15), C.sole || 0x8a5a2e, W, trs([fp.x, bottom + h * 0.36, cz]));
    add(new THREE.BoxGeometry(w * 1.5, h * 0.55, l * 0.18), C.sole || 0x6a4020, rigid(bFoot), trs([fp.x, bottom - h * 0.02, cz]));
    add(new THREE.BoxGeometry(w * 0.3, h * 0.5, l * 0.6), C.strap || 0xc8361e, W, trs([fp.x, bottom + h * 0.85, cz + l * 0.1], [0.5, 0, 0]));
    return;
  }
  // shoe / tabi boot
  add(shape(new SphereG(1, 13, 9), w, h * 1.05, l * 0.6, bottom + h * 0.4, cz, 1), C.foot, W);
  if (C.sole) add(shape(new SphereG(1, 16, 6, 0, TAU, Math.PI * 0.55, Math.PI * 0.45), w * 1.08, h * 0.9, l * 0.64, bottom + h * 0.33, cz, 0.8), C.sole, W);
}

// ----- torso -----
// lofted from the crotch to the neck: round seat, narrow waist, full chest, sloped shoulders
function torsoProfile(P, st) {
  const hipHalf = Math.max(P.bodyW * 0.92, P.hipW + P.legR * 1.15) * P.belly, bw = P.bodyW * P.belly, bd = P.bodyD * P.belly;
  const waist = st.waist ?? 0.86, chest = st.chest ?? 1.0, sh = Math.max(P.bodyW * 0.95, P.shoulderW * 0.82);
  return [[0, hipHalf * 0.55, bd * 0.55], [0.1, hipHalf * 0.95, bd * 0.95], [0.22, hipHalf, bd], [0.42, bw * waist, bd * 0.9 * (st.belly ? 1.12 : 1)],
    [0.66, bw * chest, bd * 1.02], [0.82, sh, bd * 0.9], [0.93, sh * 0.72, bd * 0.7], [1, P.armR * 1.25, P.armR * 1.15]];
}
function torsoGeo(y0, y1, P, st, grow = 1, z0 = 0, shell) {
  const keys = torsoProfile(P, st), h = y1 - y0;
  return loftGeo(16, 16, t => {
    const [rx, rz] = prof(keys, t);
    const pec = gauss((t - 0.68) / 0.1) * (st.pec || 0), belly = gauss((t - 0.38) / 0.16) * (st.belly || 0), seat = gauss((t - 0.15) / 0.1) * 0.08;
    return { c: _V3(0, y0 + t * h, z0 + (st.sway ?? 0.02) * Math.sin(t * Math.PI)), rx: rx * grow, rz: rz * grow,
      k: (cs, sn) => (1 + (sn > 0 ? sn * (pec + belly) : -sn * (seat - (st.flatBack ?? 0.06)))) * (shell ? lerp(0.96, 1.018, shell(t, cs, sn)) : 1) };
  }, { side: _V3(1, 0, 0), cap0: P.legR * 0.4, cap1: 0.01, keep: shell });
}

// ----- head -----
// the face spec bends a sphere: fuller cranium, jaw and chin, cheeks, brow, and an animal muzzle or beak
function headShape(d, F) {
  const x = d.x, y = d.y, z = d.z;
  const low = smoothstep(0.05, 0.95, -y), front = smoothstep(-0.1, 0.8, z);
  const jaw = 1 - (F.jaw ?? 0.2) * low * (0.6 + 0.4 * front);
  const cheek = (F.cheek ?? 0.08) * gauss((Math.abs(x) - 0.6) / 0.28) * gauss((y + 0.25) / 0.3) * front;
  const chin = (F.chin ?? 0.04) * gauss((y + 0.82) / 0.22) * smoothstep(0.2, 0.9, z);
  const brow = (F.brow ?? 0.02) * gauss((y - 0.3) / 0.12) * smoothstep(0.55, 0.95, z) * gauss(x / 0.7);
  const crown = 1 + (F.crown ?? 0.04) * smoothstep(0.1, 0.9, y);
  const back = 1 - (F.flatBack ?? 0.04) * smoothstep(0.3, 0.95, -z);
  const temple = 1 - (F.temple ?? 0.03) * gauss((Math.abs(x) - 0.85) / 0.2) * gauss((y - 0.15) / 0.25) * front;
  const cbone = (F.cheekbone ?? 0) * gauss((Math.abs(x) - 0.74) / 0.2) * gauss((y + 0.04) / 0.17) * front;
  let px = x * (F.w ?? 1) * jaw * crown * temple * (1 + cheek + cbone), py = y * (F.h ?? 0.95) * crown, pz = z * (F.d ?? 0.96) * back * (1 + chin + brow);
  // square jaw (oni, generals): keep the lower face wide and flat at the front
  if (F.square) { const sq = F.square * low * front; px = px * (1 + sq * 0.6); pz += sq * 0.08; }
  const M = F.muzzle;
  if (M) { // muzzle / snout / beak: pushed forward from below the eyes, tapered toward the nose
    const mw = muzzleW(d, M);
    pz += M.len * Math.pow(mw, M.sharp ?? 1.2); py -= M.drop * mw;
    px *= 1 - (M.pinch ?? 0.15) * mw;
  }
  return _V3(px, py, pz);
}
function muzzleW(d, M) { return Math.exp(-((d.x / M.w) ** 2) - (((d.y - M.y) / M.h) ** 2)) * smoothstep(0.25, 0.85, d.z); }
function headGeo(hc, R, F, shell) {
  const g = loftGeo(28, 34, t => { const a = t * Math.PI; return { c: _V3(0, -Math.cos(a), 0), rx: Math.sin(a), rz: Math.sin(a) }; }, { side: _V3(1, 0, 0), cap0: 0, cap1: 0 });
  const p = g.attributes.position, wv = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const d = _V3(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const q = headShape(d, F);
    // a shell (hair, muzzle, face markings) dips under the skin outside its region, so its border is a clean curved edge
    if (shell) { const w = shell.w(d); wv[i] = w; q.multiplyScalar(lerp(shell.dip ?? 0.95, 1 + (shell.puff ?? 0.015), w)); }
    p.setXYZ(i, hc.x + q.x * R, hc.y + q.y * R, hc.z + q.z * R);
  }
  if (shell) { // keep only the triangles near the region
    const ia = g.index.array, keep = [];
    for (let k = 0; k < ia.length; k += 3) if (wv[ia[k]] > 0.01 || wv[ia[k + 1]] > 0.01 || wv[ia[k + 2]] > 0.01) keep.push(ia[k], ia[k + 1], ia[k + 2]);
    g.setIndex(keep);
  }
  g.computeVertexNormals();
  return g;
}
// the shells a face spec asks for: hair cap, muzzle color, lighter lower face, eye mask
function faceShells(F, C) {
  const out = [];
  if (F.hair) out.push({ c: F.hair.c, w: d => hairW(d, F.hair, 0.2), puff: F.hair.puff ?? 0.07, dip: 0.9, ol: 1 });
  if (F.lower) { const y0 = F.lower.y ?? -0.2, z0 = F.lower.z ?? 0.1;
    out.push({ c: F.lower.c, w: d => smoothstep(0.1, -0.1, d.y - (y0 + 0.12 * Math.abs(d.x))) * smoothstep(z0 - 0.15, z0 + 0.15, d.z), puff: 0.012, ol: 0 }); }
  if (F.muzzle && F.muzzle.c != null) out.push({ c: F.muzzle.c, w: d => smoothstep(0.18, 0.45, muzzleW(d, F.muzzle)), puff: 0.02, ol: 0 });
  if (F.mask) { const M = F.mask, r = M.r ?? 0.24;
    out.push({ c: M.c, w: d => smoothstep(0.25, 0.55, gauss((Math.abs(d.x) - (M.x ?? 0.34)) / r) * gauss((d.y - (M.y ?? 0.02)) / (r * 0.85)) * smoothstep(0.2, 0.6, d.z)), puff: 0.016, ol: 0 }); }
  return out;
}
// 0..1: how far inside the hairline a head direction is
function hairW(d, H, soft = 0.06) {
  const fr = H.front ?? 0.45, sd = H.side ?? 0.0, bk = H.back ?? -0.5;
  const zf = smoothstep(-0.4, 0.75, d.z), side = gauss(d.x / 0.95);
  let line = lerp(bk, lerp(sd, fr, Math.pow(Math.abs(d.z) * side, 0.7) * (d.z > 0 ? 1 : 0)), zf);
  if (H.part && d.z > 0.3) line += H.part * gauss(d.x / 0.15); // a centre part lifts the hairline
  return smoothstep(line - soft, line + soft, d.y);
}
// a point on the sculpted head surface (model space) and its outward normal, for placing eyes, mouths, ears
function headSurf(hc, R, F, dir, lift = 0) {
  const d = _V3(...dir).normalize(), q = headShape(d, F);
  if (F.hair) q.multiplyScalar(1 + (F.hair.puff ?? 0.07) * hairW(d, F.hair));
  const e = 0.02, a = new THREE.Vector3(), b = new THREE.Vector3();
  const t1 = Math.abs(d.y) < 0.9 ? _V3(0, 1, 0).cross(d).normalize() : _V3(1, 0, 0);
  const t2 = d.clone().cross(t1).normalize();
  a.copy(headShape(d.clone().addScaledVector(t1, e).normalize(), F)).sub(headShape(d.clone().addScaledVector(t1, -e).normalize(), F));
  b.copy(headShape(d.clone().addScaledVector(t2, e).normalize(), F)).sub(headShape(d.clone().addScaledVector(t2, -e).normalize(), F));
  const n = a.cross(b).normalize(); if (n.dot(d) < 0) n.negate();
  return { p: q.multiplyScalar(R).add(hc).addScaledVector(n, lift * R), n };
}
// orient a flat decal (eye, mouth) so its +z faces along the surface normal and +x stays horizontal
function decalM(p, n, sx, sy, sz, roll = 0) {
  const zA = n.clone().normalize(), xA = _V3(0, 1, 0).cross(zA); if (xA.lengthSq() < 1e-6) xA.set(1, 0, 0); xA.normalize();
  const yA = zA.clone().cross(xA);
  const m = new THREE.Matrix4().makeBasis(xA, yA, zA);
  if (roll) m.multiply(new THREE.Matrix4().makeRotationZ(roll));
  m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz)); m.setPosition(p);
  return m;
}

// expressive eyes: white, a big two-tone iris, pupil, two catch-lights, a thick upper lid line (and lashes or a wing)
function addEyes(add, hc, R, F, E, W) {
  const n = E.n ?? 2, list = n === 1 ? [0] : n === 4 ? [-1, 1, -0.5, 0.5] : [-1, 1];
  list.forEach((sx, i) => {
    const up = n === 4 && i >= 2 ? 0.3 : 0, sm = up ? 0.65 : 1;
    const ex = sx * (E.x ?? 0.34), ey = (E.y ?? 0.0) + up;
    const s = headSurf(hc, R, F, [ex, ey, Math.sqrt(Math.max(0.05, 1 - ex * ex - ey * ey))], 0.0);
    const w = (E.size ?? 0.16) * R * sm, h = w * (E.tall ?? 1.25), tilt = (E.tilt ?? 0) * (sx >= 0 ? 1 : -1) * (sx === 0 ? 0 : 1);
    const at = (dx, dy, dz) => s.p.clone().add(_V3(0, 0, 0)).addScaledVector(s.n, dz * w);
    const off = (dx, dy, dz) => { const m = decalM(at(0, 0, dz), s.n, 1, 1, 1, tilt); return _V3(dx, dy, 0).applyMatrix4(new THREE.Matrix4().extractRotation(m)).add(at(0, 0, dz)); };
    const piece = (geo, col, dx, dy, dz, sx2, sy2, sz2, roll = 0) => add(geo, col, W, decalM(off(dx * w, dy * w, dz), s.n, sx2, sy2, sz2, tilt + roll));
    const style = E.style || 'round';
    if (style !== 'dot') piece(new THREE.SphereGeometry(1, 12, 8), E.white ?? 0xffffff, 0, 0, 0.02, w, h, w * 0.32);
    piece(new THREE.SphereGeometry(1, 10, 8), E.color, (E.look || 0) * 0.15, -0.08, 0.14, w * (E.iris ?? 0.72), h * 0.82, w * 0.3);
    if (E.color2 !== null) piece(new THREE.SphereGeometry(1, 8, 6), E.color2 ?? shade(E.color, 1.55), (E.look || 0) * 0.15, -0.38, 0.22, w * (E.iris ?? 0.72) * 0.7, h * 0.32, w * 0.26);
    piece(new THREE.SphereGeometry(1, 8, 6), E.pupil ?? 0x0c0a14, (E.look || 0) * 0.15, -0.02, 0.26, w * (E.slit ? 0.14 : 0.32), h * (E.slit ? 0.62 : 0.4), w * 0.26);
    piece(new THREE.SphereGeometry(1, 6, 4), 0xffffff, 0.28 * (sx || 1) , 0.38, 0.36, w * 0.24, w * 0.26, w * 0.2);
    if (style !== 'sharp') piece(new THREE.SphereGeometry(1, 5, 3), 0xffffff, -0.22 * (sx || 1), -0.42, 0.36, w * 0.1, w * 0.1, w * 0.18);
    // upper lid line, flatter and angled for a sharp look, arched with lashes for a cute look
    const lid = E.lid ?? 0x1b1424, arc = style === 'sharp' ? 1.5 : 2.4;
    piece(new THREE.TorusGeometry(1, 0.13, 4, 12, arc), lid, 0, style === 'sharp' ? -0.05 : 0, 0.3, w * 1.06, h * (style === 'sharp' ? 0.62 : 0.88), w * 0.5, Math.PI / 2 - arc / 2);
    if (style === 'sharp') piece(new THREE.ConeGeometry(0.14, 0.7, 5), lid, 1.05 * (sx || 1), 0.42, 0.28, w, w, w * 0.4, -(sx || 1) * 1.15);
    if (style === 'lash') [0.7, 1.0].forEach(k => piece(new THREE.ConeGeometry(0.12, 0.5, 4), lid, k * (sx || 1), 0.55 + (1 - k) * 0.5, 0.28, w, w, w * 0.4, -(sx || 1) * (0.7 + k * 0.4)));
    if (E.lower) piece(new THREE.TorusGeometry(1, 0.08, 4, 12, 1.2), lid, 0, 0, 0.3, w * 0.9, h * 0.82, w * 0.4, -Math.PI / 2 - 0.6);
    if (E.brow) { const b = E.brow; piece(new THREE.CapsuleGeometry(0.16, 1.1, 2, 6), b.c, 0.05 * (sx || 1), (b.y ?? 1.55), 0.24, w * (b.w ?? 1), w, w * 0.45, Math.PI / 2 + (b.ang ?? 0.15) * (sx || 1)); }
  });
}
function shade(hex, k) { const c = new THREE.Color(hex); c.r = Math.min(1, c.r * k + 0.04); c.g = Math.min(1, c.g * k + 0.04); c.b = Math.min(1, c.b * k + 0.04); return c.getHex(); }
// a small expressive mouth on the face surface
function addMouth(add, hc, R, F, Mo, W) {
  const kind = Mo.t || 'smile', y = Mo.y ?? -0.42, s = headSurf(hc, R, F, [0, y, Math.sqrt(1 - y * y)], 0.01), w = (Mo.w ?? 0.16) * R;
  const col = Mo.c ?? 0x3a1420;
  if (kind === 'smile' || kind === 'smirk') add(new THREE.TorusGeometry(1, 0.16, 5, 14, kind === 'smirk' ? 1.6 : 2.2), col, W, decalM(s.p, s.n, w, w * 0.8, w * 0.5, kind === 'smirk' ? -Math.PI / 2 - 0.5 : -Math.PI / 2 - 1.1));
  if (kind === 'open' || kind === 'grin' || kind === 'roar') {
    const hgt = kind === 'roar' ? 0.75 : kind === 'grin' ? 0.42 : 0.55;
    add(new THREE.SphereGeometry(1, 12, 8, 0, TAU, Math.PI * 0.5, Math.PI * 0.5), col, W, decalM(s.p.clone().addScaledVector(s.n, 0.004), s.n, w * 1.05, w * hgt * 1.6, w * 0.28));
    if (Mo.tongue) add(new THREE.SphereGeometry(1, 8, 6), 0xd8556a, W, decalM(s.p.clone().addScaledVector(s.n, 0.012).add(_V3(0, -w * hgt * 0.9, 0)), s.n, w * 0.55, w * 0.3, w * 0.2));
    if (kind !== 'open') add(new THREE.BoxGeometry(1, 1, 1), 0xfffaf0, W, decalM(s.p.clone().addScaledVector(s.n, 0.01).add(_V3(0, -w * 0.12, 0)), s.n, w * 1.7, w * 0.22, w * 0.12));
  }
  if (Mo.fang) [-1, 1].forEach(k => { if (Mo.fang === 1 && k < 0) return; add(new THREE.ConeGeometry(1, 1, 5), 0xfffaf0, W, decalM(s.p.clone().addScaledVector(s.n, 0.012).add(_V3(k * w * 0.55, -w * 0.32, 0)), s.n, w * 0.16, w * 0.38, w * 0.12, Math.PI)); });
}
