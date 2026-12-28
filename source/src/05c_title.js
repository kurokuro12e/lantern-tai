// ===== title screen scenes: painted sky, a small set, and where the troupe and the camera stand =====
// Everything static is baked into one lit and one glowing mesh with vertex colours, so a whole scene is a handful of draw calls.
class Bake {
  constructor() { this.lit = []; this.glow = []; this.m = new THREE.Matrix4(); this.base = new THREE.Matrix4(); this.e = new THREE.Euler(); this.q = new THREE.Quaternion(); }
  // move everything added next to a place (a house, a stall)
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) { this.base.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(0, ry, 0)), new THREE.Vector3(s, s, s)); return this; }
  add(geo, color, x = 0, y = 0, z = 0, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); geo.dispose();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
    const s = o.s || [1, 1, 1];
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(o.rx || 0, o.ry || 0, o.rz || 0)), new THREE.Vector3(s[0], s[1], s[2]));
    g.applyMatrix4(this.m).applyMatrix4(this.base); if (o.flat) g.computeVertexNormals();
    (o.glow ? this.glow : this.lit).push({ g, c: new THREE.Color(color), c2: o.top !== undefined ? new THREE.Color(o.top) : null });
    return this;
  }
  box(w, h, d, color, x, y, z, o) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, o); }
  cyl(r0, r1, h, n, color, x, y, z, o) { return this.add(new THREE.CylinderGeometry(r0, r1, h, n), color, x, y, z, o); }
  ball(r, color, x, y, z, o) { return this.add(new THREE.SphereGeometry(r, 10, 7), color, x, y, z, o); }
  // gabled roof (ridge along x), eaves at y
  gable(w, h, d, color, x, y, z, o = {}) {
    const a = w / 2, b = d / 2, P = [[-a, 0, b], [a, 0, b], [a, h, 0], [-a, h, 0], [a, 0, -b], [-a, 0, -b]], F = [[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2], [1, 4, 2], [5, 0, 3], [0, 5, 4], [0, 4, 1]], v = [];
    for (const f of F) for (const i of f) v.push(...P[i]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    return this.add(g, color, x, y, z, o);
  }
  mesh(list, mat) {
    if (!list.length) return null; let n = 0; for (const l of list) n += l.g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let k = 0;
    for (const { g, c, c2 } of list) { const p = g.attributes.position.array; P.set(p, k * 3); N.set(g.attributes.normal.array, k * 3);
      let y0 = 1e9, y1 = -1e9; if (c2) for (let i = 1; i < p.length; i += 3) { y0 = Math.min(y0, p[i]); y1 = Math.max(y1, p[i]); }
      for (let i = 0; i < p.length / 3; i++) { const f = c2 ? (p[i * 3 + 1] - y0) / (y1 - y0 || 1) : 0; C[(k + i) * 3] = c.r + (c2 ? (c2.r - c.r) * f : 0); C[(k + i) * 3 + 1] = c.g + (c2 ? (c2.g - c.g) * f : 0); C[(k + i) * 3 + 2] = c.b + (c2 ? (c2.b - c.b) * f : 0); }
      k += p.length / 3; g.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    const m = new THREE.Mesh(g, mat); m.userData.keep = true; m.matrixAutoUpdate = false; return m;
  }
  into(root) { for (const m of [this.mesh(this.lit, new THREE.MeshLambertMaterial({ vertexColors: true })), this.mesh(this.glow, new THREE.MeshBasicMaterial({ vertexColors: true }))]) if (m) root.add(m); }
}
const lin = (g, x0, y0, x1, y1, stops) => { const gr = g.createLinearGradient(x0, y0, x1, y1); if (gr) stops.forEach(([p, c]) => gr.addColorStop(p, c)); return gr || '#000'; };
const rad = (g, x, y, r0, r1, stops) => { const gr = g.createRadialGradient(x, y, r0, x, y, r1); if (gr) stops.forEach(([p, c]) => gr.addColorStop(p, c)); return gr || '#000'; };
// painted boards
const board = (tex, w, h, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: o.color ?? 0xffffff, transparent: !o.solid, opacity: o.opacity ?? 1, fog: false, depthWrite: !!o.solid, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.position.set(x, y, z); m.userData.keep = true; if (o.order !== undefined) m.renderOrder = o.order; return m; };
const skyBoard = (stops, extra) => board(canvasTex(256, 512, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, stops); g.fillRect(0, 0, w, h); extra && extra(g, w, h); }), 300, 170, 0, 34, -95, { solid: true, order: -10 });
// drifting picture-scroll mist: a few long rounded bars, cut as one shape
const mistTex = (seed, c0, c1) => canvasTex(1024, 256, (g, w, h) => { let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, bar = (x, y, L, b) => { g.moveTo(x + b / 2, y); g.arc(x + L - b / 2, y + b / 2, b / 2, -Math.PI / 2, Math.PI / 2); g.arc(x + b / 2, y + b / 2, b / 2, Math.PI / 2, Math.PI * 1.5); };
  for (let i = 0; i < 5; i++) r(); g.fillStyle = lin(g, 0, 30, 0, h - 20, [[0, c1], [1, c0]]); g.beginPath(); const L0 = 560 + r() * 160, x0 = 130 + r() * 120; bar(x0, 104, L0, 46); bar(x0 + L0 * (0.12 + r() * 0.15), 60, L0 * 0.52, 46); bar(x0 - 90 + r() * 60, 148, L0 * (0.45 + r() * 0.1), 40); bar(x0 + L0 * 0.62, 148, L0 * 0.34 + 90, 34); g.fill('nonzero'); });
const glowSprites = (pts, color, size, opacity = 0.8) => { // many soft lights in one draw call
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex(), color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); p.frustumCulled = false; return p; };
// a paper lantern: bulging body, darker rims
const chochin = (B, x, y, z, s = 1, c = 0xe8452a, top = 0xffb060) => { B.add(new THREE.SphereGeometry(0.42 * s, 10, 8), c, x, y, z, { s: [1, 1.22, 1], glow: true, top }); for (const d of [-0.5, 0.5]) B.cyl(0.22 * s, 0.22 * s, 0.1 * s, 8, 0x1b1612, x, y + d * s, z); };
const rope = (B, a, b, sag, n, col = 0x1a1420) => { const pts = []; for (let i = 0; i <= n; i++) { const f = i / n; pts.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f) - Math.sin(f * Math.PI) * sag, lerp(a[2], b[2], f)]); }
  B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n * 2, 0.03, 4), col); return pts; };

const TITLES = {
  // ---------- a boat among floating lanterns, fireworks over the river ----------
  river: {
    stage: { sky: 0x06222e, fog: 0x0f3f4a, fogNear: 22, fogFar: 80, hemi: [0xa8e0e8, 0x7a4a2a, 1.9], sun: [0xfff0dc, 2.1], sunPos: [-5, 8, 12], warm: [0xffa050, 1.6], warmPos: [6, 4, -10] },
    spots: [[-0.66, 0, 5.2], [0.68, 0, 5.25], [-1.72, 0, 4.0], [1.74, 0, 4.0]],
    spotsL: [[-0.7, 0, 5.0], [0.75, 0, 5.2], [-2.05, 0, 5.0], [1.9, 0, 4.2]],
    cam: { p: [[0, 3.1, 13.2], [0, 0.95, 4]], l: [[2.5, 2.5, 11.8], [2.5, 1.35, 3.6]] }, sway: 0.7,
    build(W, s) {
      s.add(skyBoard([[0, '#03101c'], [0.4, '#06283a'], [0.68, '#0f5a68'], [0.79, '#5b9a8c'], [0.84, '#f0b878'], [1, '#f0b878']])); W.stars(0xd8fff4, 180);
      const waterT = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#0a3542'; g.fillRect(0, 0, w, h); for (let i = 0; i < 230; i++) { const x = (i * 197) % w, y = (i * 83) % h, L = 26 + (i * 31) % 90; g.fillStyle = i % 5 ? `rgba(${40 + i % 30},${130 + i % 50},${140 + i % 40},.28)` : 'rgba(255,190,110,.30)'; for (const o of [0, -w]) { g.beginPath(); g.ellipse(x + o + L / 2, y, L / 2, 1.6 + i % 3, 0, 0, TAU); g.fill(); } } });
      if (waterT) { waterT.wrapS = waterT.wrapT = THREE.RepeatWrapping; waterT.repeat.set(14, 18); waterT.anisotropy = 4; }
      const water = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshBasicMaterial({ map: waterT, color: 0xd8f0f0 })); water.rotation.x = -Math.PI / 2; water.position.set(0, -0.75, -36); water.userData.keep = true; s.add(water);
      const B = new Bake(), lights = [], refl = [];
      // both banks: stone wall, houses facing the river, willows, strings of lanterns
      for (const k of [-1, 1]) { B.at(); B.box(3, 2.6, 60, 0x5a6a70, k * 9.6, -0.2, -24); B.box(3.2, 0.2, 60, 0x8a9a98, k * 9.6, 1.15, -24);
        for (let i = 0; i < 10; i++) { const z = 2 - i * 5.4, h = 3 + (i * 7 + (k > 0 ? 3 : 0)) % 3 * 0.7, w = 4.7; B.at(k * 12.4, 1.2, z, -k * Math.PI / 2);
          B.box(w, h, 4, i % 2 ? 0x7a5a44 : 0xb09a7c, 0, h / 2, 0); B.gable(w + 0.7, 1.9, 5.2, 0x1f3a48, 0, h, 0); B.box(w + 0.4, 0.14, 1.2, 0x28485a, 0, h * 0.55, 2.4, { rx: 0.3 });
          for (const q of [-1, 0, 1]) B.box(1.05, 0.95, 0.06, 0xffb860, q * 1.4, h * 0.27, 2.04, { glow: true, top: 0xffe0a0 }); for (const q of [-1, 1]) B.box(1.3, 0.7, 0.06, i % 3 ? 0xffa850 : 0x2a3038, q * 1.15, h * 0.78, 2.04, { glow: true });
          chochin(B, 1.9, h * 0.42, 2.9, 0.9); B.at(); const lx = k * 9.5; lights.push([lx, 1.2 + h * 0.42, z - k * 1.9]); refl.push([k * 7.3, z + 3.2, 0.9]); }
        for (let i = 0; i < 4; i++) { const z = -1 - i * 11, x = k * 8.9; B.at(x, 1.1, z); B.cyl(0.13, 0.22, 3.4, 6, 0x3a2e28, 0, 1.6, 0, { rz: k * 0.12 }); for (let j = 0; j < 30; j++) { const a = j * 2.4, r = 0.35 + (j % 5) * 0.3, L = 1.9 + (j * 7 % 5) * 0.42; B.add(new THREE.ConeGeometry(0.1, L, 4), j % 3 ? 0x5aa878 : 0x3f8a6a, Math.cos(a) * r - k * 0.5, 3.9 - L / 2 - r * 0.25, Math.sin(a) * r, { rx: Math.PI + Math.sin(a) * 0.12, rz: Math.cos(a) * 0.12 }); } B.ball(1.1, 0x3f8a6a, -k * 0.4, 3.6, 0, { s: [1.2, 0.6, 1.2] }); } }
      // the round vermilion bridge upstream
      B.at(0, 0, -19); const N = 22, arc = f => [lerp(-8.6, 8.6, f), 0.9 + Math.sin(f * Math.PI) * 2.7];
      for (let i = 0; i < N; i++) { const [x0, y0] = arc(i / N), [x1, y1] = arc((i + 1) / N), a = Math.atan2(y1 - y0, x1 - x0), l = Math.hypot(x1 - x0, y1 - y0) + 0.05, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        B.box(l, 0.36, 2.6, 0xa82c1c, cx, cy, 0, { rz: a }); for (const z of [1.25, -1.25]) { B.box(l, 0.13, 0.14, 0xe04a2c, cx, cy + 1.05, z, { rz: a }); B.box(l, 0.09, 0.1, 0xe04a2c, cx, cy + 0.65, z, { rz: a }); }
        if (i % 3 === 0) for (const z of [1.25, -1.25]) { B.box(0.2, 1.35, 0.2, 0xe04a2c, x0, y0 + 0.7, z); B.ball(0.17, 0xe8b850, x0, y0 + 1.45, z); } if (i % 5 === 2) B.box(0.4, 5, 0.4, 0x8a2418, x0, y0 - 2.6, 0.9); if (i % 3 === 1) { chochin(B, cx, cy - 0.55, 1.45, 0.8); lights.push([cx, cy - 0.55, -17.4]); refl.push([cx, -14.6, 1.1]); } }
      // their boat, bow toward us
      B.at(0, 0, 4.2); B.base.scale(new THREE.Vector3(1.16, 1, 1)); { const sh = new THREE.Shape(); sh.moveTo(-1.9, -4); sh.lineTo(1.9, -4); sh.bezierCurveTo(2.5, -1, 2.35, 1.4, 0.55, 4.6); sh.lineTo(-0.55, 4.6); sh.bezierCurveTo(-2.35, 1.4, -2.5, -1, -1.9, -4);
        B.add(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 10 }), 0xb07a48, 0, 0, 0, { rx: Math.PI / 2 }); B.add(new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: false, curveSegments: 10 }), 0x6a3a22, 0, -0.1, 0, { rx: Math.PI / 2, s: [0.96, 0.98, 1] });
        for (let i = -6; i <= 6; i++) B.box(0.03, 0.02, 6.4, 0x7a4c2a, i * 0.3, 0.012, -0.6 - Math.abs(i) * 0.08);
        const pts = sh.getPoints(10); for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = a.distanceTo(b); if (l < 0.01) continue; B.box(l + 0.04, 0.34, 0.14, 0x8a4a28, (a.x + b.x) / 2, 0.13, (a.y + b.y) / 2, { ry: -Math.atan2(b.y - a.y, b.x - a.x) }); B.box(l + 0.05, 0.06, 0.2, 0xe0a850, (a.x + b.x) / 2, 0.32, (a.y + b.y) / 2, { ry: -Math.atan2(b.y - a.y, b.x - a.x) }); }
        for (const x of [-1.85, 1.85]) { B.box(0.1, 3.3, 0.1, 0x3a2018, x, 1.6, -3.7); chochin(B, x, 2.7, -3.4, 1.1); lights.push([x, 2.7, 0.9]); } rope(B, [-1.85, 3.2, -3.7], [1.85, 3.2, -3.7], 0.35, 6); for (const x of [-0.95, 0, 0.95]) { chochin(B, x, 2.45 - 0.1 * (1 - Math.abs(x)), -3.7, 0.7, 0xf08a2a, 0xffe08a); lights.push([x, 2.4, 0.6]); } }
      B.into(s); const li = glowSprites(lights, 0xff9a48, 3.4, 0.7); s.add(li);
      // floating lanterns: paper boxes on little rafts, all instanced
      const box = new Bake(); box.box(0.5, 0.56, 0.5, 0xff9438, 0, 0.36, 0, { glow: true, top: 0xffe9a8 }); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box.box(0.05, 0.64, 0.05, 0x5a3018, x * 0.25, 0.36, z * 0.25, { glow: true }); box.box(0.72, 0.08, 0.72, 0x6a3a1c, 0, 0.03, 0, { glow: true });
      const src = box.mesh(box.glow, new THREE.MeshBasicMaterial({ vertexColors: true })), F = []; let sd = 9; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      for (let i = 0; F.length < 64 && i < 900; i++) { const z = 11.5 - Math.pow(r(), 0.8) * 46, x = (r() - 0.5) * 14.6; if (z > -1.2 && Math.abs(x) < 4.4 - Math.max(0, z - 5) * 0.4 && z < 10) continue; if (F.some(f => Math.hypot(f.x - x, f.z - z) < 1.25)) continue; F.push({ x, z, a: r() * TAU, s: 0.8 + r() * 0.35 }); }
      const inst = new THREE.InstancedMesh(src.geometry, src.material, F.length); inst.userData.keep = true; inst.frustumCulled = false; s.add(inst);
      const fg = glowSprites(F.map(f => [f.x, -0.3, f.z]), 0xff9a40, 2.0, 0.75); s.add(fg); for (const f of F) refl.push([f.x, f.z + 0.75, 0.6 * f.s]);
      // reflections: soft streaks lying on the water
      const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2); const ri = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xff8a34, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), refl.length); ri.userData.keep = true; ri.frustumCulled = false;
      const M = new THREE.Matrix4(); refl.forEach(([x, z, w], i) => ri.setMatrixAt(i, M.makeScale(w * 1.5, 1, w * 4.6).setPosition(x, -0.72, z))); s.add(ri);
      // fireworks: painted bursts that open and fade in turn
      const burst = (c1, c2, sd2) => canvasTex(256, 256, g => { g.translate(128, 128); for (let ring = 0; ring < 3; ring++) { const n = 14 + ring * 7, R = 44 + ring * 34; for (let i = 0; i < n; i++) { const a = i / n * TAU + ring * 0.2 + sd2; g.strokeStyle = ring === 1 ? c2 : c1; g.globalAlpha = 0.6; g.lineWidth = 2.4; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.45, Math.sin(a) * R * 0.55); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); g.globalAlpha = 1; g.fillStyle = ring === 1 ? c2 : c1; g.beginPath(); g.arc(Math.cos(a) * R, Math.sin(a) * R, 4, 0, TAU); g.fill(); } } });
      const FW = [['#ffb040', '#ff5a3a', 0, -8, 11, 13], ['#ff8a3a', '#ffe07a', 0.4, 9, 10, 12], ['#ff5a7a', '#ffc050', 0.9, 1, 13, 11]].map(([a, b, q, x, y, sz], i) => { const m = board(burst(a, b, q), 1, 1, x, y, -60, { add: true, order: -5 }); m.userData.fw = { sz, i, x, y }; s.add(m); return m; });
      let port = true; const E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
      return { layout(p) { port = p; }, anim(t) { if (waterT) waterT.offset.y = t * 0.012;
        F.forEach((f, i) => { P.set(f.x + Math.sin(t * 0.3 + f.a) * 0.12, -0.74 + Math.sin(t * 1.3 + f.a) * 0.035, f.z); Q.setFromEuler(E.set(0, f.a + Math.sin(t * 0.4 + f.a) * 0.15, Math.sin(t * 1.1 + f.a) * 0.05)); inst.setMatrixAt(i, M.compose(P, Q, S.setScalar(f.s))); }); inst.instanceMatrix.needsUpdate = true;
        li.material.opacity = 0.66 + Math.sin(t * 2.6) * 0.06;
        for (const m of FW) { const { sz, i, x } = m.userData.fw, c = ((t + 6.6 + i * 1.1) % 4.4) / 2.6; m.visible = c < 1; const k = 1 - Math.pow(1 - Math.min(1, c * 1.6), 3); m.scale.setScalar(sz * (0.25 + k * 0.95)); m.material.opacity = c < 0.45 ? 1 : 1 - (c - 0.45) / 0.55; m.position.x = port ? x : x * 1.7 + 8; m.position.y = port ? m.userData.fw.y : m.userData.fw.y + 9; } } };
    },
  },
  // ---------- the festival street at sunset ----------
  matsuri: {
    stage: { sky: 0xe07a58, fog: 0xe89068, fogNear: 22, fogFar: 74, hemi: [0xffd8c0, 0x8a4a50, 2.1], sun: [0xfff2de, 2.1], sunPos: [-5, 9, 12], warm: [0xff9a4a, 2.4], warmPos: [2, 7, -14] },
    spots: [[-0.68, 0, 5.1], [0.7, 0, 5.15], [-1.8, 0, 4.0], [1.8, 0, 4.0]],
    spotsL: [[-0.85, 0, 4.9], [0.75, 0, 5.0], [-2.5, 0, 4.9], [2.1, 0, 4.4]],
    cam: { p: [[0, 2.5, 13.0], [0, 1.4, 4]], l: [[2.4, 2.1, 11.4], [2.4, 1.55, 3.6]] }, sway: 0.6,
    build(W, s) {
      s.add(skyBoard([[0, '#2c2460'], [0.28, '#6a3a80'], [0.5, '#c2507a'], [0.68, '#f47e56'], [0.8, '#ffc070'], [0.86, '#ffe6a0'], [1, '#ffe6a0']]));
      const sun = board(canvasTex(256, 256, g => { g.fillStyle = lin(g, 0, 0, 0, 256, [[0, '#fffbe0'], [1, '#ffd070']]); g.beginPath(); g.arc(128, 128, 124, 0, TAU); g.fill(); }), 24, 24, 0, 6, -88, { order: -8 }), sh = board(glowTex(), 100, 100, 0, 6, -89, { add: true, color: 0xffa060, opacity: 0.7, order: -9 }); s.add(sh, sun);
      const mists = [[11, '#f08a78', '#ffb088', 54, 13.5, -24, 19, -80], [37, '#8a4488', '#a85a94', 62, 15, 20, 34, -82], [71, '#ffc080', '#ffdf9c', 50, 12, 22, 14, -78]].map(([sd, a, b, w, h, x, y, z], i) => { const m = board(mistTex(sd, a, b), w, h, x, y, z, { order: -7 + i }); s.add(m); return m; });
      const roadT = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#8a5a58'; g.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const o = (y % 2) * 64, q = (x * 7 + y * 13 + 40) % 5; g.fillStyle = `hsl(${14 + q * 4},${26 + q * 2}%,${50 + q * 3}%)`; g.beginPath(); g.roundRect ? g.roundRect(x * 128 + o + 4, y * 64 + 4, 120, 56, 9) : g.rect(x * 128 + o + 4, y * 64 + 4, 120, 56); g.fill(); } });
      if (roadT) { roadT.wrapS = roadT.wrapT = THREE.RepeatWrapping; roadT.repeat.set(5, 22); roadT.anisotropy = 4; }
      const road = new THREE.Mesh(new THREE.PlaneGeometry(22, 80), new THREE.MeshLambertMaterial({ map: roadT, color: 0xffffff })); road.rotation.x = -Math.PI / 2; road.position.set(0, -0.01, -26); road.userData.keep = true; s.add(road);
      const B = new Bake(), lights = [], wheels = [];
      const COL = [[0xe2412c, 0xfff0d8], [0x2f5aa8, 0xf6ecd4], [0x2f8a6a, 0xfff0d8], [0xe8962a, 0xfff2dc], [0x8a4a9a, 0xfbe8dc]];
      for (const k of [-1, 1]) for (let i = 0; i < 9; i++) { if (!i && k > 0) continue; const z = 7.5 - i * 4.3, [c1, c2] = COL[(i * 2 + (k > 0 ? 1 : 0)) % 5]; B.at(k * 5.3, 0, z, -k * Math.PI / 2);
        for (const x of [-1.8, 1.8]) for (const zz of [-1.1, 1.1]) B.box(0.12, 2.9, 0.12, 0x6a4028, x, 1.45, zz);
        B.box(3.9, 0.95, 1.0, 0xa86a40, 0, 0.48, 0.55); B.box(4.0, 0.1, 1.15, 0xd89a5c, 0, 0.98, 0.55); B.box(3.7, 2.4, 0.1, 0x5a2e38, 0, 1.4, -1.1);
        for (let j = 0; j < 8; j++) { const x = -1.8 + j * 0.514; B.box(0.515, 0.07, 2.9, j % 2 ? c2 : c1, x, 3.05, 0.25, { rx: 0.26 }); B.box(0.515, 0.42, 0.05, j % 2 ? c2 : c1, x, 2.5, 1.64); }
        const kind = (i + (k > 0 ? 2 : 0)) % 4;
        if (kind === 0) for (let j = 0; j < 9; j++) { B.ball(0.17, 0xd8202c, -1.5 + j * 0.375, 1.42, 0.55 + (j % 2) * 0.25); B.box(0.03, 0.3, 0.03, 0xf0dcb0, -1.5 + j * 0.375, 1.16, 0.55 + (j % 2) * 0.25); }
        else if (kind === 1) for (let j = 0; j < 8; j++) { const x = -1.4 + (j % 4) * 0.93, y = 1.65 + (j >> 2) * 0.62; B.ball(0.27, [0xfff4e4, 0xf2b84a, 0xe86a4a, 0x7ac0a0][(j * 3 + i) % 4], x, y, -0.95, { s: [1, 1.12, 0.45] }); for (const q of [-1, 1]) { B.ball(0.045, 0x1b1216, x + q * 0.1, y + 0.05, -0.82); B.add(new THREE.ConeGeometry(0.08, 0.2, 4), 0xe86a4a, x + q * 0.16, y + 0.32, -0.95); } }
        else if (kind === 2) { for (let j = 0; j < 7; j++) { const x = -1.5 + j * 0.5; B.box(0.04, 0.9, 0.04, 0xd8b070, x, 1.4, 0.6); wheels.push([k, z, x, 1.85 + (j % 2) * 0.12, 0.66, j]); } }
        else { B.cyl(1.0, 0.9, 0.3, 16, 0x3a8ac0, 0, 1.15, 0.55, { s: [1.5, 1, 0.5] }); B.cyl(0.92, 0.92, 0.04, 16, 0x9ae0f0, 0, 1.31, 0.55, { s: [1.5, 1, 0.5] }); for (let j = 0; j < 7; j++) B.ball(0.09, j % 3 ? 0xf0502c : 0xfff0e0, -1.0 + j * 0.33, 1.35, 0.45 + (j % 3) * 0.1, { s: [1.7, 0.6, 0.8] }); }
        for (const x of [-1.65, 1.65]) { chochin(B, x, 2.05, 1.75, 0.8); lights.push([k * (5.3 - 1.75), 2.05, z + (k > 0 ? 1 : -1) * x * 1]); } }
      // cloth banners by the near end of the street
      [[4.9, 6.0, 0xd8301e], [5.3, 7.2, 0x2f5aa8], [-5.2, 9.2, 0xe8962a]].forEach(([x, z, c]) => { B.at(x, 0, z, -Math.sign(x) * 0.7); B.box(0.07, 4.4, 0.07, 0x5a3426, 0, 2.2, 0); B.box(0.8, 0.06, 0.06, 0x5a3426, 0.38, 4.25, 0); B.box(0.72, 3.0, 0.03, c, 0.42, 2.7, 0); B.cyl(0.24, 0.24, 0.04, 18, 0xfff0d8, 0.42, 3.6, 0, { rx: Math.PI / 2 }); B.box(0.72, 0.22, 0.04, 0xfff0d8, 0.42, 1.5, 0); B.box(0.12, 1.1, 0.04, 0xfff0d8, 0.42, 2.5, 0); });
      // roofs and trees behind the stalls
      for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const z = 2 - i * 7, h = 4.4 + (i * 5 % 3) * 0.7; B.at(k * 11, 0, z, -k * Math.PI / 2); B.box(6, h, 5, 0x8a5a5c, 0, h / 2, 0); B.gable(7, 2.4, 6.6, 0x5a3a62, 0, h, 0); for (const q of [-1, 1]) B.box(1.5, 1.0, 0.06, 0xffd890, q * 1.4, h * 0.78, 2.54, { glow: true });
        B.at(k * 8.4, 0, z - 3.4); B.cyl(0.14, 0.24, 4.2, 6, 0x5a3430, 0, 2.1, 0); for (let j = 0; j < 4; j++) B.ball(1.15 - j * 0.12, j % 2 ? 0xe8603a : 0xf08a3c, Math.cos(j * 2.1) * 0.7, 4.2 + j * 0.45, Math.sin(j * 2.1) * 0.7, { s: [1.25, 0.75, 1.1] }); }
      // the drum tower at the end of the street
      B.at(0, 0, -20); for (const x of [-1.9, 1.9]) for (const z of [-1.9, 1.9]) B.box(0.3, 9.6, 0.3, 0x7a4028, x, 4.8, z); B.box(5, 0.3, 5, 0x8a4a2c, 0, 4.4, 0); B.box(4.6, 0.2, 4.6, 0x8a4a2c, 0, 5.9, 2.2, { s: [1, 1, 0.04] });
      for (let j = 0; j < 10; j++) { B.box(0.48, 1.7, 0.1, j % 2 ? 0xfff4e4 : 0xd8301e, -2.16 + j * 0.48, 3.4, 2.4); B.box(0.48, 0.9, 0.1, j % 2 ? 0xd8301e : 0xfff4e4, -2.16 + j * 0.48, 5.2, 2.45); }
      B.cyl(0.95, 0.95, 1.5, 16, 0xa84a24, 0, 6.6, 0, { rx: Math.PI / 2 }); B.cyl(0.88, 0.88, 1.56, 16, 0xfff0d4, 0, 6.6, 0, { rx: Math.PI / 2 }); B.gable(6.4, 1.8, 6, 0x4a2c50, 0, 9.4, 0); B.box(6.6, 0.2, 0.3, 0xe8b04a, 0, 11.2, 0); B.at();
      for (const [x, y] of [[-2.4, 9.1], [2.4, 9.1], [0, 9.0]]) { chochin(B, x, y, -17.1, 1.2); lights.push([x, y, -16.8]); }
      // strings of lanterns from the tower to the stalls, and across the street
      const str = (a, b, sag, n, sc) => { rope(B, a, b, sag, n, 0x4a2430).forEach((p, i) => { if (i && i < n) { chochin(B, p[0], p[1] - 0.55 * sc, p[2], sc, i % 2 ? 0xe8402a : 0xffb84a, i % 2 ? 0xffa860 : 0xfff0b8); lights.push([p[0], p[1] - 0.55 * sc, p[2] + 0.2]); } }); };
      for (const k of [-1, 1]) { str([0, 9.6, -17], [k * 5, 4.6, 1.5], 1.4, 9, 0.85); str([0, 9.6, -17], [k * 5, 4.4, -9], 0.9, 6, 0.85); }
      B.into(s); const li = glowSprites(lights, 0xffa050, 2.4, 0.5); s.add(li);
      // pinwheels
      const wb = new Bake(); for (let j = 0; j < 5; j++) wb.add(new THREE.CircleGeometry(0.17, 3), [0xf04a3a, 0xffd050, 0x4aa0d8, 0xfff4e4, 0x5ac08a][j], Math.cos(j / 5 * TAU) * 0.12, Math.sin(j / 5 * TAU) * 0.12, 0, { rz: j / 5 * TAU, glow: true }); const ws = wb.mesh(wb.glow, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      const wi = new THREE.InstancedMesh(ws.geometry, ws.material, wheels.length); wi.userData.keep = true; wi.frustumCulled = false; s.add(wi);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1); let lt = 0;
      return { layout(p) { sun.position.set(p ? 0 : -9, 8, -88); sh.position.set(p ? 0 : -9, 8, -89); }, anim(t) { mists.forEach((m, i) => m.position.x = [-24, 20, 22][i] + Math.sin(t * 0.05 + i * 2) * 9); li.material.opacity = 0.46 + Math.sin(t * 2.6) * 0.05;
        wheels.forEach(([k, z, x, y, zz, j], i) => { const ry = -k * Math.PI / 2, c = Math.cos(ry), sn = Math.sin(ry); P.set(k * 5.3 + x * c + zz * sn, y, z - x * sn + zz * c); wi.setMatrixAt(i, M.compose(P, Q.setFromEuler(E.set(0, ry, t * (2 + j % 3))), S)); }); wi.instanceMatrix.needsUpdate = true;
        if (t - lt > 0.3 || t < lt) { lt = t; W.fx.small.emit(rr(-6, 6), rr(4, 7), rr(-2, 8), rr(-0.5, 0.2), rr(-0.9, -0.5), rr(-0.1, 0.3), [1, 0.45, 0.2], 6); } } };
    },
  },
  // ---------- the giant lantern and its shadow parade ----------
  shadow: {
    stage: { sky: 0x140c1c, fog: 0x1c1026, fogNear: 18, fogFar: 46, hemi: [0xe8d0ff, 0x7a3a1a, 1.9], sun: [0xfff0dc, 2.4], sunPos: [-5, 8, 13], warm: [0xffa040, 3.2], warmPos: [0, 5, -10] },
    spots: [[-0.68, 0, 5.3], [0.7, 0, 5.35], [-1.8, 0, 4.3], [1.8, 0, 4.3]],
    spotsL: [[-0.85, 0, 4.9], [0.75, 0, 5.0], [-2.5, 0, 4.9], [2.1, 0, 4.4]],
    cam: { p: [[0, 1.9, 13.4], [0, 1.95, 4]], l: [[2.4, 1.6, 11.8], [2.4, 1.9, 4]] }, sway: 0.5,
    build(W, s) {
      // the paper: brightest low in the middle where the flame is, ribs, fibres
      const H = 7.0, R = 4.3, paper = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#c8481c'], [0.2, '#f0842c'], [0.55, '#ffd272'], [0.72, '#ffe9a8'], [0.9, '#ffb04a'], [1, '#d8541c']]); g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) { const x = (i * 173) % w, y = (i * 97) % h; g.strokeStyle = i % 2 ? 'rgba(255,250,220,.22)' : 'rgba(150,60,10,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y + (i % 7) - 3, x + 20 + i % 20, y + (i % 11) - 5); g.stroke(); }
        for (let i = 0; i <= 17; i++) { const y = i / 17 * h; g.fillStyle = 'rgba(120,40,8,.42)'; g.fillRect(0, y - 1.5, w, 3); g.fillStyle = lin(g, 0, y, 0, y + 14, [[0, 'rgba(160,60,10,.25)'], [1, 'rgba(160,60,10,0)']]); g.fillRect(0, y, w, 14); } });
      const prof = r0 => { const p = []; for (let i = 0; i <= 34; i++) { const f = i / 34, rib = (i % 2) * 0.05; p.push(new THREE.Vector2(r0 * (0.52 + 0.48 * Math.pow(Math.sin(f * Math.PI), 0.55)) + rib, (f - 0.5) * H)); } return p; };
      const G = new THREE.Group(); G.position.set(0, 4.1, -4.5); s.add(G);
      const body = new THREE.Mesh(new THREE.LatheGeometry(prof(R), 40), new THREE.MeshBasicMaterial({ map: paper, fog: false })); body.userData.keep = true; G.add(body);
      // the parade: night creatures from old tales, cut like paper puppets
      const parade = canvasTex(2048, 256, (g, w, h) => { const D = '#5a1c08'; g.fillStyle = g.strokeStyle = D; g.lineCap = g.lineJoin = 'round'; const O = (x, y, rx, ry = rx, a = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); }, Ln = (lw, ...p) => { g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }, Po = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); }, hole = (x, y, rx, ry = rx) => { g.globalCompositeOperation = 'destination-out'; O(x, y, rx, ry); g.globalCompositeOperation = 'source-over'; }, base = 236; g.fillRect(0, 240, w, 5);
        const cx = i => 130 + i * 256;
        { const x = cx(0); g.beginPath(); g.moveTo(x, 58); g.quadraticCurveTo(x - 64, 96, x - 74, 160); for (let i = 0; i < 6; i++) g.quadraticCurveTo(x - 62 + i * 24.6, 146, x - 49 + i * 24.6, 160); g.quadraticCurveTo(x + 64, 96, x, 58); g.fill(); Ln(6, x, 44, x, 64); hole(x + 8, 116, 17, 13); O(x + 12, 116, 6); Ln(11, x, 156, x + 4, 214); Ln(12, x - 14, base, x + 26, base); Ln(7, x + 4, 214, x + 4, base); Ln(7, x - 46, 150, x - 84, 128); Ln(7, x + 46, 150, x + 84, 176); } // the umbrella that hops
        { const x = cx(1); Po(x - 34, base, x - 22, 158, x + 22, 158, x + 40, base); g.lineWidth = 13; g.beginPath(); g.moveTo(x, 166); g.bezierCurveTo(x - 60, 110, x + 74, 104, x + 34, 56); g.stroke(); O(x + 46, 46, 22, 25); O(x + 34, 26, 17, 12); Ln(8, x + 14, 178, x + 62, 162); Ln(8, x - 14, 178, x - 54, 196); } // the long neck
        { const x = cx(2); O(x, 124, 40, 38); hole(x + 14, 122, 15, 12); O(x + 18, 122, 6); Po(x - 36, 226, x - 22, 154, x + 22, 154, x + 36, 226); Ln(10, x - 16, 224, x - 16, base); Ln(10, x + 16, 224, x + 16, base); Ln(8, x + 20, 172, x + 66, 150); Ln(4, x + 66, 60, x + 66, base); O(x + 66, 78, 19, 25); hole(x + 66, 78, 11, 17); } // the one-eyed child with a lantern pole
        { const x = cx(3); O(x, 176, 56, 54); O(x + 6, 104, 34, 30); O(x - 20, 78, 12, 14); O(x + 32, 78, 12, 14); Po(x + 34, 98, x + 58, 112, x + 32, 120); Po(x - 34, 86, x + 6, 58, x + 50, 86); O(x - 66, 206, 30, 14, -0.6); Ln(13, x - 24, 222, x - 30, base); Ln(13, x + 24, 222, x + 32, base); Ln(11, x + 40, 160, x + 74, 132); Ln(11, x - 44, 156, x - 74, 128); } // the drumming racoon dog
        { const x = cx(4); O(x - 6, 158, 26, 46, 0.2); O(x + 12, 98, 27, 23); Po(x - 8, 88, x - 6, 56, x + 12, 80); Po(x + 16, 78, x + 32, 54, x + 36, 88); Ln(10, x - 18, 192, x - 34, base); Ln(10, x + 4, 196, x + 16, base); Ln(9, x + 10, 134, x + 54, 104); Ln(9, x - 14, 140, x - 48, 112); g.lineWidth = 9; for (const q of [-1, 1]) { g.beginPath(); g.moveTo(x - 26, 196); g.bezierCurveTo(x - 86, 200, x - 60 + q * 20, 130, x - 92 + q * 14, 116 + q * 10); g.stroke(); } } // the dancing cat with two tails
        { const x = cx(5); O(x, 150, 46, 62); g.fillRect(x - 28, 80, 56, 12); g.fillRect(x - 28, 206, 56, 12); hole(x - 16, 130, 9, 11); hole(x + 18, 130, 9, 11); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(x - 38, 158); g.quadraticCurveTo(x, 186, x + 38, 156); g.quadraticCurveTo(x, 172, x - 38, 158); g.fill(); g.globalCompositeOperation = 'source-over'; Ln(4, x, 60, x, 82); } // the torn lantern
        { const x = cx(6); g.beginPath(); g.moveTo(x - 80, base); g.quadraticCurveTo(x - 80, 120, x, 112); g.quadraticCurveTo(x + 78, 120, x + 78, base); g.fill(); hole(x - 22, 164, 13, 11); hole(x + 26, 164, 13, 11); O(x - 18, 165, 5); O(x + 30, 165, 5); g.globalCompositeOperation = 'destination-out'; g.fillRect(x - 34, 196, 72, 9); g.globalCompositeOperation = 'source-over'; Ln(9, x - 30, 120, x - 44, 78); Ln(9, x + 30, 120, x + 46, 80); } // the great rolling thing
        { const x = cx(7); for (let i = 0; i < 9; i++) { const a = -2.9 + i * 0.27; O(x - 40 + Math.cos(a) * 44, 170 + Math.sin(a) * 60, 11, 38, a + Math.PI / 2); } O(x - 4, 172, 26, 44, 0.15); Po(x - 12, 128, x + 6, 84, x + 58, 116, x + 20, 142); Po(x - 8, 104, x - 14, 66, x + 12, 88); Po(x + 10, 92, x + 22, 62, x + 30, 98); Ln(11, x - 14, 208, x - 20, base); Ln(11, x + 10, 208, x + 18, base); } }); // the fox
      if (parade) { parade.wrapS = THREE.RepeatWrapping; parade.repeat.set(1.12, 1); }
      const pp = prof(R + 0.03).filter((v, i) => i >= 10 && i <= 25), pg = new THREE.LatheGeometry(pp, 40), pm = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: parade, transparent: true, opacity: 0.86, depthWrite: false, fog: false })); pm.userData.keep = true; pm.rotation.y = Math.PI; G.add(pm);
      const B = new Bake(); B.at(0, 4.1, -4.5);
      for (const k of [-1, 1]) { B.cyl(R * 0.6, R * 0.6, 0.75, 32, 0x2a1820, 0, k * (H / 2 + 0.25), 0); B.cyl(R * 0.615, R * 0.615, 0.12, 32, 0xe0a848, 0, k * (H / 2 - 0.02), 0); B.cyl(R * 0.615, R * 0.615, 0.12, 32, 0xe0a848, 0, k * (H / 2 + 0.55), 0); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; B.ball(0.13, 0xe0a848, Math.sin(a) * R * 0.605, k * (H / 2 + 0.26), Math.cos(a) * R * 0.605); } }
      B.at(); // the hanging beam, and dark timber pillars either side
      B.box(40, 1.0, 1.0, 0x3a1c20, 0, 10.6, -4.5); for (const x of [-7.4, 7.4, -14.5, 14.5]) { B.cyl(0.55, 0.6, 14, 12, 0x7a2018, x, 6, -5.2); B.cyl(0.64, 0.64, 0.4, 12, 0xd8a040, x, 1.0, -5.2); B.cyl(0.95, 1.05, 0.5, 12, 0x4a4048, x, 0.2, -5.2); }
      // a wall of small lanterns fading into the dark behind
      const lights = []; for (let r = 0; r < 4; r++) for (let i = 0; i < 25; i++) { const x = (i - 12) * 1.9 + (r % 2) * 0.95; if (Math.abs(x) < 3.2) continue; const y = 3.4 + r * 2.3; chochin(B, x, y, -11, 1.25, 0xb03418, 0xe88a3a); lights.push([x, y, -10.4]); } for (let r = 0; r < 4; r++) B.box(50, 0.1, 0.1, 0x3a1c20, 0, 4.3 + r * 2.3, -11);
      // a polished floor that holds the light
      const floorT = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#4a2018'; g.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { g.fillStyle = `hsl(${12 + i % 3 * 3},${48 + i % 4 * 3}%,${17 + (i * 5) % 7}%)`; g.fillRect(i * w / 12 + 1, 0, w / 12 - 2, h); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * w / 12 + 1, (i * 211) % h, w / 12 - 2, 3); } });
      if (floorT) { floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping; floorT.repeat.set(4, 4); floorT.anisotropy = 4; }
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 34), new THREE.MeshLambertMaterial({ map: floorT })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.01, 2); floor.userData.keep = true; s.add(floor);
      const sheen = new THREE.Mesh(new THREE.PlaneGeometry(11, 24), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xff9a40, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sheen.rotation.x = -Math.PI / 2; sheen.position.set(0, 0.01, 2.5); sheen.userData.keep = true; s.add(sheen);
      B.into(s); const li = glowSprites(lights, 0xff7a30, 2.6, 0.4); s.add(li); const halo = board(glowTex(), 24, 22, 0, 4.4, -9.5, { add: true, color: 0xff7a2a, opacity: 0.75, order: -5 }); s.add(halo);
      return { layout() {}, anim(t) { if (parade) parade.offset.x = 0.12 - t * 0.012; const f = 1 + Math.sin(t * 2.3) * 0.02 + Math.sin(t * 7.1) * 0.012; body.material.color.setScalar(f); sheen.material.opacity = 0.56 * f; G.rotation.z = Math.sin(t * 0.7) * 0.012; pm.position.y = Math.abs(Math.sin(t * 2.4)) * 0.05; } };
    },
  },
};
for (const k in TITLES) STAGES['title_' + k] = Object.assign({ name: 'タイトル' }, TITLES[k].stage);
// which scene the title shows: a random one, never the same twice in a row (also remembered between visits)
function nextTitle(last) {
  const all = Object.keys(TITLES); let rest = all.filter(k => k !== last); if (!rest.length) rest = all;
  return rest[Math.floor(Math.random() * rest.length)];
}
// where the troupe stands: four places, or a tidier line when fewer were picked
function titleSpots(def, n, portrait) {
  const S = def[portrait ? 'spots' : 'spotsL'];
  return n >= 4 ? S : n === 3 ? [[0, 0, 5.1], [-1.6, 0, 4.4], [1.6, 0, 4.4]] : n === 2 ? [[-0.75, 0, 5], [0.75, 0, 5]] : [[0, 0, 5]];
}
