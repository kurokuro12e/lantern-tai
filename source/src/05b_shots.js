// ===== shots: the look of every thrown or fired attack (original designs) =====
// Each style is a small group of meshes on shared geometry and materials, pooled, so a ring of 28 boss shots costs
// no new geometry. The look only: damage, speed, hit radius and range stay in the game's numbers.
// Rule for reading a fight: friends' shots are light and clean; foes' shots are darker or fiery and draw a red ring on
// the ground the exact size of what they hit.
const SHOT_STYLES = ['ball', 'drop', 'feather', 'gale', 'snow', 'umbrella', 'wisp', 'thunder', 'flame', 'rock', 'petal']; // new styles go at the end (the index travels to the second phone)
const FOE_SHOTS = new Set(['umbrella', 'wisp', 'thunder', 'flame', 'rock', 'petal']);
const Shots = (() => {
  let G = null, M = null; const pool = {}, live = [];
  const T = () => THREE;
  // a flat outline (x, y pairs) to a geometry facing +Z after rotateX, the first point leading
  function flat(pts, front) {
    const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(front ? Math.PI / 2 : -Math.PI / 2); return g;
  }
  // thick line segments in one plane, for the snow crystal and the lightning
  function strokes(list) {
    const v = [];
    for (const [ax, ay, bx, by, w] of list) {
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
      v.push(ax + nx, ay + ny, 0, ax - nx, ay - ny, 0, bx + nx, by + ny, 0, bx + nx, by + ny, 0, ax - nx, ay - ny, 0, bx - nx, by - ny, 0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
  }
  function geos() {
    if (G) return G;
    G = {};
    G.ball = new THREE.SphereGeometry(1, 10, 8);
    // water drop: round head forward, a long tail behind (unit head radius 0.5)
    const lp = [];
    for (let i = 0; i <= 8; i++) { const y = -1.5 + 1.5 * i / 8; lp.push(new THREE.Vector2(0.5 * Math.pow(1 - y / -1.5, 0.75), y)); }
    for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; lp.push(new THREE.Vector2(0.5 * Math.cos(a), 0.5 * Math.sin(a))); }
    lp[lp.length - 1].x = 0;
    G.drop = new THREE.LatheGeometry(lp, 10); G.drop.rotateX(Math.PI / 2);
    G.gem = new THREE.IcosahedronGeometry(1, 0);
    G.orb = new THREE.IcosahedronGeometry(1, 1);
    // feather: quill forward, vane with two notches, soft tip behind (length 1)
    const fp = [[0, 0.5], [0.03, 0.36], [0.13, 0.22], [0.17, 0.02], [0.1, -0.02], [0.16, -0.08], [0.14, -0.3], [0.06, -0.48], [0, -0.5],
      [-0.07, -0.44], [-0.12, -0.24], [-0.07, -0.2], [-0.13, -0.12], [-0.15, 0.1], [-0.1, 0.26], [-0.03, 0.36]];
    G.feather = flat(fp, true);
    G.featherGlow = flat(fp.map(([x, y]) => [x * 1.7, y * 1.18]), true);
    // crescent blade, bulging forward, half width 1
    const cp = [];
    for (let i = 0; i <= 14; i++) { const a = -1.25 + 2.5 * i / 14; cp.push([Math.sin(a), Math.cos(a) * 0.55 - 0.2]); }
    for (let i = 14; i >= 0; i--) { const a = -1.25 + 2.5 * i / 14; cp.push([Math.sin(a) * 0.86, Math.cos(a) * 0.22 - 0.12]); }
    G.crescent = flat(cp, true);
    // snow crystal: six arms with side branches, radius 1, in its own plane
    const sl = [];
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), at = (r, d, l) => { const bx = c * r, by = s * r, b2 = a + d; return [bx, by, bx + Math.cos(b2) * l, by + Math.sin(b2) * l, 0.09]; };
      sl.push([0, 0, c, s, 0.15], at(0.5, 0.75, 0.36), at(0.5, -0.75, 0.36), at(0.78, 0.8, 0.2), at(0.78, -0.8, 0.2));
    }
    G.snow = strokes(sl);
    // paper umbrella canopy, apex forward, with ribs
    G.canopy = new THREE.ConeGeometry(1, 0.5, 8, 1, true); G.canopy.rotateX(Math.PI / 2);
    G.ribs = new THREE.EdgesGeometry(new THREE.ConeGeometry(1.01, 0.5, 8, 1, true)); G.ribs.rotateX(Math.PI / 2);
    G.stick = new THREE.CylinderGeometry(0.06, 0.06, 1.1, 5); G.stick.rotateX(Math.PI / 2); G.stick.translate(0, 0, -0.3);
    // flame tongue around the dark wisp
    G.tongue = new THREE.ConeGeometry(0.35, 1.1, 6); G.tongue.rotateZ(-Math.PI / 2); G.tongue.translate(0.95, 0, 0);
    // three lightning shapes, swapped while it flies
    G.bolts = [0, 1, 2].map(seed => { let s = seed * 97 + 13; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280; const sg = [];
      for (let b = 0; b < 3; b++) { let a = r() * Math.PI * 2, x = 0, y = 0; for (let j = 0; j < 4; j++) { const nx = x + Math.cos(a) * 0.32, ny = y + Math.sin(a) * 0.32; sg.push([x, y, nx, ny, 0.07]); x = nx; y = ny; a += (r() - 0.5) * 2.2; } }
      return strokes(sg); });
    G.rock = new THREE.DodecahedronGeometry(1, 0);
    // plum blossom: five round petals, radius 1, facing up
    const bp = []; for (let i = 0; i < 60; i++) { const th = i / 60 * Math.PI * 2, r = 0.5 + 0.5 * Math.pow(Math.abs(Math.cos(th * 2.5)), 0.55); bp.push([Math.cos(th) * r, Math.sin(th) * r]); }
    G.blossom = flat(bp, false);
    // a fading streak behind, crossed so it reads from above and from the side (length 1 backwards)
    const tv = [], tc = [];
    for (const [ux, uy] of [[1, 0], [0, 0.35]]) {   // flat and wide, with a thin upright fin so it still reads from the side
      const P = (w, z) => [ux * w, uy * w, z];
      tv.push(...P(0.5, 0), ...P(-0.5, 0), ...P(0.1, -1), ...P(0.1, -1), ...P(-0.5, 0), ...P(-0.1, -1));
      tc.push(1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0);
    }
    G.trail = new THREE.BufferGeometry(); G.trail.setAttribute('position', new THREE.Float32BufferAttribute(tv, 3)); G.trail.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3));
    G.ring = new THREE.RingGeometry(0.82, 1, 28); G.ring.rotateX(-Math.PI / 2);
    G.disc = new THREE.CircleGeometry(0.82, 20); G.disc.rotateX(-Math.PI / 2);
    return G;
  }
  function mats() {
    if (M) return M;
    const add = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const solid = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide });
    const trail = color => new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    M = {
      water: solid(0x7fe6cf, 0.88), waterGlow: add(0x6dffc8, 0.35), white: solid(0xffffff), waterTrail: trail(0x5fd8c0),
      feather: solid(0x4b3a7e), featherGlow: add(0xc7b0ff, 0.75), featherTrail: trail(0x8f78ff),
      gale: add(0xe9e0ff, 0.85), galeIn: add(0xb18cff, 0.7), galeTrail: trail(0xa088ff),
      snow: solid(0xeef9ff), snowGlow: add(0x7cc8ff, 0.5), snowTrail: trail(0x7fc0ff),
      paper: solid(0xd8467e), rib: new THREE.LineBasicMaterial({ color: 0x3a0f22 }), stick: solid(0x4a2a1a), paperTrail: trail(0xb03068),
      wisp: solid(0x241031), wispFire: add(0xb070ff, 0.6), wispTongue: add(0xff6ac0, 0.8), wispTrail: trail(0x7a3cc0),
      bolt: add(0xfff4a0, 0.95), boltCore: add(0xfff8d8, 0.95), boltGlow: add(0xffd040, 0.4), boltTrail: trail(0xffc030),
      fire: add(0xff4a2a, 0.9), fireIn: add(0xffc040, 0.9), fireTrail: trail(0xff3a10),
      rock: new THREE.MeshLambertMaterial({ color: 0xa08a72, emissive: 0x2a2018, flatShading: true }), rockTrail: trail(0x6a5040),
      plum: solid(0xff7a95), plumWhite: solid(0xfff2f5), plumCore: solid(0xffd257),
      foeRing: add(0xff2a2a, 0.6),
    };
    return M;
  }
  const mesh = (g, m, ...xf) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; if (xf.length) { o.position.set(xf[0] || 0, xf[1] || 0, xf[2] || 0); if (xf[3]) o.scale.setScalar(xf[3]); } return o; };
  // build one shot of a style; parts are looked up in update()
  function build(style) {
    const g = geos(), m = mats(), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const P = { root, body };
    const trail = (mt, w, len) => { const t = mesh(g.trail, mt); t.userData = { w, len }; root.add(t); P.trail = t; }; // width in body units, length in metres
    if (style === 'drop') { body.add(mesh(g.drop, m.water)); body.add(mesh(g.drop, m.waterGlow, 0, 0, 0, 1.3)); body.add(mesh(g.gem, m.white, 0.12, 0.16, 0.12, 0.12)); trail(m.waterTrail, 0.6, 1.0); }
    else if (style === 'feather') { body.add(mesh(g.featherGlow, m.featherGlow)); body.add(mesh(g.feather, m.feather, 0, 0.01, 0)); trail(m.featherTrail, 0.25, 0.9); }
    else if (style === 'gale') {
      body.add(mesh(g.crescent, m.gale)); body.add(mesh(g.crescent, m.galeIn, 0, 0.02, -0.08, 0.8));
      P.f = [-0.55, 0, 0.55].map(x => { const f = mesh(g.feather, m.feather, x, 0.05, 0.1 - Math.abs(x) * 0.35, 0.5); body.add(f); return f; });
      trail(m.galeTrail, 1.2, 1.0);
    }
    else if (style === 'snow') { body.add(mesh(g.snow, m.snowGlow, 0, 0, -0.01, 1.3)); body.add(mesh(g.snow, m.snow)); body.add(mesh(g.gem, m.white, 0, 0, 0.02, 0.22)); trail(m.snowTrail, 0.6, 1.0); }
    else if (style === 'umbrella') { body.add(mesh(g.canopy, m.paper)); body.add(new THREE.LineSegments(g.ribs, m.rib)); body.add(mesh(g.stick, m.stick)); trail(m.paperTrail, 0.7, 1.2); }
    else if (style === 'wisp') {
      body.add(mesh(g.orb, m.wisp, 0, 0, 0, 0.76)); body.add(mesh(g.orb, m.wispFire));
      P.spin = new THREE.Group(); body.add(P.spin); for (let k = 0; k < 2; k++) { const t = mesh(g.tongue, m.wispTongue); t.rotation.z = k * 3.1; t.rotation.y = k * 0.7; P.spin.add(t); }
      trail(m.wispTrail, 0.9, 1.6);
    }
    else if (style === 'thunder') {
      body.add(mesh(g.orb, m.boltGlow)); body.add(mesh(g.orb, m.boltCore, 0, 0, 0, 0.5));
      P.bolts = g.bolts.map(b => { const o = mesh(b, m.bolt, 0, 0, 0, 0.95); body.add(o); return o; });
      trail(m.boltTrail, 0.8, 1.4);
    }
    else if (style === 'flame') { body.add(mesh(g.crescent, m.fire)); body.add(mesh(g.crescent, m.fireIn, 0, 0.02, -0.06, 0.72)); trail(m.fireTrail, 1.4, 1.6); }
    else if (style === 'rock') { body.add(mesh(g.rock, m.rock)); trail(m.rockTrail, 0.8, 1.0); }
    else if (style === 'petal') { P.petal = mesh(g.blossom, m.plum); body.add(P.petal); body.add(mesh(g.gem, m.plumCore, 0, 0.03, 0, 0.18)); } // many at once: two meshes, no trail
    else { P.ballMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); body.add(mesh(g.ball, P.ballMat)); }
    if (FOE_SHOTS.has(style) && style !== 'petal') { P.ring = mesh(g.ring, m.foeRing); root.add(P.ring); } // a blossom is itself the size of what it hits
    return P;
  }
  // visual size from the real hit radius, so what you see is what hits
  const SIZE = { drop: 1.6, feather: 2.8, gale: 1.15, snow: 1.0, umbrella: 1.0, wisp: 1.0, thunder: 1.0, flame: 1.0, rock: 0.85, petal: 1.0 };
  function make(style, radius, size, color) {
    if (!SHOT_STYLES.includes(style)) style = 'ball';
    const list = pool[style] || (pool[style] = []), P = list.pop() || build(style);
    P.style = style; P.t = rnd() * 10; P.radius = radius;
    const s = style === 'ball' ? (size || 0.25) : radius * SIZE[style];
    P.body.scale.setScalar(s); P.body.rotation.set(0, 0, 0); P.root.rotation.set(0, 0, 0);
    if (P.trail) { const u = P.trail.userData; P.trail.scale.set(u.w * s, u.w * s, u.len); P.trail.position.z = -0.3 * s; }
    if (P.ballMat) P.ballMat.color.setHex(color || 0xffffff);
    if (P.petal) P.petal.material = color === 0xffffff ? mats().plumWhite : mats().plum;
    if (P.ring) P.ring.scale.setScalar(radius);
    return P;
  }
  function release(P) { if (!P) return; P.root.parent && P.root.parent.remove(P.root); (pool[P.style] || (pool[P.style] = [])).push(P); }
  // motion of the shape itself while it flies (y is the flight height, so the foe ring stays on the ground)
  function update(P, dt, ang, y) {
    P.t += dt; const t = P.t, b = P.body;
    P.root.rotation.y = ang;
    if (P.style === 'drop') { const w = 1 + Math.sin(t * 22) * 0.07; b.scale.y = b.scale.x * w; }
    else if (P.style === 'feather') { b.rotation.z = Math.sin(t * 13) * 0.35; b.position.y = Math.sin(t * 9) * 0.04; }
    else if (P.style === 'gale') { P.f.forEach((f, i) => { f.rotation.z = Math.sin(t * 16 + i * 2) * 0.8; }); const s = 1 + Math.sin(t * 30) * 0.04; b.children[0].scale.set(s, 1, s); }
    else if (P.style === 'snow') { P.root.rotation.y = 0; b.rotation.set(-0.85, 0, t * 7); }
    else if (P.style === 'umbrella') b.rotation.z = t * 11;
    else if (P.style === 'wisp') { P.spin.rotation.x = t * 5; P.spin.rotation.z = t * 3.3; const s = 1 + Math.sin(t * 17) * 0.06; b.children[1].scale.setScalar(s); }
    else if (P.style === 'thunder') { const k = Math.floor(t * 18) % 3; P.bolts.forEach((o, i) => { o.visible = i === k; }); P.bolts[k].rotation.set(t * 7, t * 5, t * 9); }
    else if (P.style === 'flame') { const s = 1 + Math.sin(t * 25) * 0.08 + Math.sin(t * 41) * 0.05; b.children[0].scale.set(s, 1, 2 - s); }
    else if (P.style === 'rock') b.rotation.set(t * 6, t * 2, t * 4.5);
    else if (P.style === 'petal') b.rotation.set(-0.5, t * 4, 0);
    if (P.ring) P.ring.position.y = 0.05 - y;
  }
  // the color of the little bits it sheds
  const DUST = { petal: 0xff9ab0, ball: null, drop: 0x8dffd8, feather: 0x9f86ff, gale: 0xd6c8ff, snow: 0xcfefff, umbrella: 0xff6fb5, wisp: 0xa060ff, thunder: 0xffe070, flame: 0xff6a2a, rock: 0x8a7a68 };
  function shed(fx, P, pos, color) {
    const c = DUST[P.style] ?? color, st = P.style;
    if (st === 'drop') { if (rnd() < 0.5) fx.small.emit(pos.x, pos.y, pos.z, rr(-0.4, 0.4), 0.4, rr(-0.4, 0.4), c, 0.35, 6); }
    else if (st === 'flame' || st === 'wisp') { if (rnd() < 0.8) fx.small.emit(pos.x + rr(-0.2, 0.2), pos.y, pos.z + rr(-0.2, 0.2), 0, 1.2, 0, c, 0.4); }
    else if (st === 'thunder') { if (rnd() < 0.5) fx.small.emit(pos.x + rr(-0.4, 0.4), pos.y + rr(-0.3, 0.3), pos.z + rr(-0.4, 0.4), 0, 0, 0, c, 0.12); }
    else if (st === 'gale' || st === 'feather') { if (rnd() < 0.35) fx.small.emit(pos.x, pos.y, pos.z, 0, 0.2, 0, c, 0.25); }
    else if (st === 'petal') { if (rnd() < 0.08) fx.small.emit(pos.x, pos.y, pos.z, 0, -0.3, 0, c, 0.4); }
    else if (rnd() < 0.6) fx.small.emit(pos.x, pos.y, pos.z, 0, 0.3, 0, c, 0.3);
  }
  // as it leaves: `record` is false on the second phone, which receives the ring and slash parts as events
  function launch(fx, style, pos, ang, color, record = true) {
    const c = DUST[style] ?? color, foe = FOE_SHOTS.has(style);
    if (style === 'drop') fx.burst(pos, 0xbfffee, 6, 2, 2.5, 0.35);
    else if (style === 'feather') { fx.burst(pos, c, 3, 1.5, 0.5, 0.25); if (record) fx.slash(pos, ang, 0xc8b8ff, 0.7, false, pos.y); }
    else if (style === 'gale') { fx.burst(pos, c, 10, 4, 1, 0.35); if (record) fx.slash(pos, ang, 0xe0d6ff, 1.5, false, pos.y); }
    else if (style === 'snow') fx.burst(pos, 0xeaf8ff, 6, 2, 1, 0.35);
    else if (foe) fx.burst(pos, c, 3, 1.5, 1, 0.3);
  }
  function hit(fx, style, pos, ang, color, record = true) {
    const c = DUST[style] ?? color;
    if (style === 'drop') { fx.burst(pos, 0x9fffe6, 10, 3, 3.2, 0.45); fx.burst(pos, 0xffffff, 4, 1.5, 2, 0.3); }
    else if (style === 'feather') { fx.burst(pos, c, 6, 3, 1, 0.3); fx.burst(pos, 0x3a2a66, 4, 2, 2.5, 0.5); if (record && rnd() < 0.5) fx.slash(pos, ang + rr(-0.6, 0.6), 0xd6c8ff, 0.55, false, pos.y); }
    else if (style === 'gale') { fx.burst(pos, c, 8, 4, 1.5, 0.35); }
    else if (style === 'snow') { fx.burst(pos, 0xf0fbff, 12, 4, 2.5, 0.45); fx.burst(pos, 0x8fd4ff, 5, 2, 1, 0.3); }
    else if (style === 'umbrella') { fx.burst(pos, c, 8, 3, 2, 0.4); fx.burst(pos, 0xffe0ec, 4, 2, 3, 0.5); }
    else if (style === 'wisp') { fx.burst(pos, c, 10, 3, 1.5, 0.4); fx.burst(pos, 0xff70c0, 4, 2, 2, 0.3); }
    else if (style === 'thunder') { fx.burst(pos, 0xfff6c0, 10, 5, 1, 0.25); }
    else if (style === 'flame') { fx.burst(pos, c, 10, 3, 2.5, 0.45); fx.burst(pos, 0xffd060, 4, 2, 2, 0.3); }
    else if (style === 'rock') { fx.burst(pos, c, 10, 4, 3, 0.55); }
    else if (style === 'petal') { fx.burst(pos, 0xff9ab0, 6, 2, 1.5, 0.4); }
    else fx.burst(pos, color, 8, 3, 1.5, 0.35);
  }
  function fizzle(fx, style, pos, color) { fx.burst(pos, DUST[style] ?? color, 4, 1.5, 1, 0.3); }
  // short-lived shapes that are not shots: テンジ's falling feathers, ガンテツ's falling and thrown rocks
  const LAND = { feather: [0xe6dcff, 5, 2.5, 1.5, 0.4], rock: [0x8a7462, 16, 6, 3, 0.6] };
  function fall(game, pos, style = 'feather', record = true, o = {}) {
    const life = o.life || 0.2, h = o.height || 3.4, sc = o.scale || (style === 'rock' ? 1.2 : 1.5);
    const P = make(style, 0.42, 0, 0); P.root.position.set(pos.x, h, pos.z); P.root.rotation.y = rnd() * TAU; game.world.scene.add(P.root);
    P.body.scale.setScalar(sc); if (P.trail) P.trail.visible = style !== 'rock';
    live.push({ P, t: 0, life, h, x: pos.x, z: pos.z, game, style });
    if (record && game.netLog) game.rec('f', Math.round(pos.x * 10), Math.round(pos.z * 10), SHOT_STYLES.indexOf(style), Math.round(life * 100), Math.round(h * 10), Math.round(sc * 100));
  }
  function lob(game, from, to, dur, style = 'rock', sc = 1.1, record = true) {
    const P = make(style, 0.42, 0, 0); P.body.scale.setScalar(sc); if (P.trail) P.trail.visible = false; P.root.position.copy(from); game.world.scene.add(P.root);
    live.push({ P, t: 0, life: dur, lob: true, fx: from.x, fy: from.y, fz: from.z, x: to.x, z: to.z, game, style });
    if (record && game.netLog) game.rec('k', Math.round(from.x * 10), Math.round(from.z * 10), Math.round(to.x * 10), Math.round(to.z * 10), Math.round(dur * 100), SHOT_STYLES.indexOf(style), Math.round(sc * 100));
  }
  function tick(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const it = live[i]; it.t += dt; const f = Math.min(1, it.t / it.life), P = it.P;
      if (it.lob) { P.root.position.set(lerp(it.fx, it.x, f), lerp(it.fy, 0.4, f) + Math.sin(f * Math.PI) * 2.6, lerp(it.fz, it.z, f)); P.body.rotation.set(it.t * 7, it.t * 3, it.t * 5); }
      else { P.root.position.y = it.h - (it.h - 0.3) * f * f; if (it.style === 'rock') P.body.rotation.set(it.t * 6, it.t * 2, 0); else { P.body.rotation.x = -1.2 + f * 0.6; P.body.rotation.z = Math.sin(it.t * 30) * 0.5; } }
      if (f >= 1) { const L = LAND[it.style] || LAND.feather; it.game.world.fx.burst({ x: it.x, y: 0.3, z: it.z }, L[0], L[1], L[2], L[3], L[4]); release(P); live.splice(i, 1); }
    }
  }
  function clearAll() { for (const it of live) release(it.P); live.length = 0; }
  return { make, release, update, shed, launch, hit, fizzle, fall, lob, tick, clearAll, styleIndex: s => Math.max(0, SHOT_STYLES.indexOf(s)), styleAt: i => SHOT_STYLES[i] || 'ball' };
})();
