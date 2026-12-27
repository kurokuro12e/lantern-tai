// ===== world: arena, lights, effects =====
const ARENA_R = 20;

function canvasTex(w, h, draw) {
  if (!HAS_DOM) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let GLOW_TEX = null;
function glowTex() {
  if (GLOW_TEX !== null) return GLOW_TEX;
  GLOW_TEX = canvasTex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  return GLOW_TEX;
}

class World {
  constructor() {
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x150f2e);
    s.fog = new THREE.Fog(0x1a1338, 26, 62);
    s.add(new THREE.HemisphereLight(0x9a8cff, 0x2a1a3a, 1.35));
    const moon = this.sun = new THREE.DirectionalLight(0xdfe4ff, 1.5); moon.position.set(-12, 22, 10); s.add(moon);
    const warm = new THREE.DirectionalLight(0xffb36b, 0.55); warm.position.set(10, 6, -12); s.add(warm);
    this.buildArena();
    this.fx = new FX(s);
  }
  buildArena() {
    const s = this.scene;
    const tileTex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#3a3157'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const l = 32 + ((x * 7 + y * 13) % 5) * 4;
        g.fillStyle = `hsl(${250 + ((x + y) % 3) * 6},22%,${l}%)`;
        g.fillRect(x * 64 + 3 + (y % 2) * 0, y * 64 + 3, 58, 58);
      }
    });
    if (tileTex) { tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.repeat.set(9, 9); }
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 1.5, 48), new THREE.MeshLambertMaterial({ color: tileTex ? 0xffffff : 0x3a3157, map: tileTex }));
    ground.rotation.x = -Math.PI / 2; s.add(ground);
    const outer = new THREE.Mesh(new THREE.RingGeometry(ARENA_R + 1.5, 70, 48), new THREE.MeshLambertMaterial({ color: 0x1f2a2a }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.01; s.add(outer);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 1.5, 0.25, 6, 64), new THREE.MeshLambertMaterial({ color: 0x5a4f78 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.05; s.add(rim);
    // centre emblem: a lantern circle
    const emb = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.0, 40), new THREE.MeshBasicMaterial({ color: 0xffc94a, transparent: true, opacity: 0.35 }));
    emb.rotation.x = -Math.PI / 2; emb.position.y = 0.02; s.add(emb);

    // houses around the plaza
    const roofCols = [0x8c3b3b, 0x3b5a8c, 0x5a3b8c, 0x3b7a5a, 0x8c6a3b];
    const wallMat = new THREE.MeshLambertMaterial({ color: 0x4a3f5c });
    const winMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    const darkWin = new THREE.MeshBasicMaterial({ color: 0x2a2440 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.1, r = ARENA_R + 7 + (i % 3) * 2.5;
      const w = 5 + (i % 3), h = 4 + (i * 7 % 4), d = 5;
      const hg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat); body.position.y = h / 2; hg.add(body);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.8, 2.6, 4), new THREE.MeshLambertMaterial({ color: roofCols[i % 5] }));
      roof.position.y = h + 1.3; roof.rotation.y = Math.PI / 4; hg.add(roof);
      for (let k = 0; k < 2; k++) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), (i + k) % 3 ? winMat : darkWin);
        win.position.set((k - 0.5) * w * 0.45, h * 0.6, d / 2 + 0.01); hg.add(win);
      }
      hg.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); hg.rotation.y = a + Math.PI; s.add(hg);
    }
    // trees
    const treeMat = new THREE.MeshLambertMaterial({ color: 0x24493f }), trunkMat = new THREE.MeshLambertMaterial({ color: 0x3a2a22 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.35, r = ARENA_R + 4 + (i % 2) * 1.5;
      const t = new THREE.Group();
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 1.4, 6), trunkMat); tr.position.y = 0.7; t.add(tr);
      for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.ConeGeometry(1.5 - k * 0.35, 1.8, 7), treeMat); c.position.y = 1.8 + k * 0.9; t.add(c); }
      t.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); t.scale.setScalar(1 + (i % 3) * 0.2); s.add(t);
    }
    // lantern posts with glow
    this.lanterns = [];
    const postMat = new THREE.MeshLambertMaterial({ color: 0x2b2433 });
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffcf6a });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU, r = ARENA_R + 2.3;
      const g = new THREE.Group();
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 3, 6), postMat); p.position.y = 1.5; g.add(p);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.55, 8), lampMat); l.position.y = 3.15; g.add(l);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.4, 0.3, 8), postMat); cap.position.y = 3.55; g.add(cap);
      if (glowTex()) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffb14a, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
        sp.scale.set(3.2, 3.2, 1); sp.position.y = 3.15; g.add(sp); this.lanterns.push(sp); }
      g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); s.add(g);
    }
    // moon + stars
    const moon = new THREE.Mesh(new THREE.SphereGeometry(3, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }));
    moon.position.set(-30, 34, -50); s.add(moon);
    if (glowTex()) { const mg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff0b0, transparent: true, opacity: 0.5, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      mg.scale.set(18, 18, 1); mg.position.copy(moon.position); s.add(mg); }
    const sg = new THREE.BufferGeometry(), sp = [];
    for (let i = 0; i < 400; i++) { const a = rnd() * TAU, e = 0.25 + rnd() * 1.1, r = 90; sp.push(Math.cos(e) * Math.sin(a) * r, Math.sin(e) * r, Math.cos(e) * Math.cos(a) * r); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    s.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xe9e4ff, size: 0.45, fog: false })));
  }
  update(dt, t) {
    this.lanterns.forEach((l, i) => l.material.opacity = 0.6 + Math.sin(t * 3 + i * 1.7) * 0.08 + Math.sin(t * 7.3 + i) * 0.04);
    this.fx.update(dt);
  }
}

// ---------- effects ----------
class ParticlePool {
  constructor(scene, n, size, additive = true) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.base = new Float32Array(n * 3); this.grav = new Float32Array(n);
    for (let k = 0; k < n; k++) this.pos[k * 3 + 1] = -100;
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, map: glowTex() || null, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, color, life, grav = 0) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    this.vel[k * 3] = vx; this.vel[k * 3 + 1] = vy; this.vel[k * 3 + 2] = vz;
    const c = typeof color === 'number' ? hexToRGB(color) : color;
    this.base[k * 3] = c[0]; this.base[k * 3 + 1] = c[1]; this.base[k * 3 + 2] = c[2];
    this.life[k] = life; this.max[k] = life; this.grav[k] = grav;
  }
  update(dt) {
    for (let k = 0; k < this.n; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt;
      const f = Math.max(0, this.life[k] / this.max[k]);
      this.vel[k * 3 + 1] -= this.grav[k] * dt;
      this.pos[k * 3] += this.vel[k * 3] * dt; this.pos[k * 3 + 1] += this.vel[k * 3 + 1] * dt; this.pos[k * 3 + 2] += this.vel[k * 3 + 2] * dt;
      this.col[k * 3] = this.base[k * 3] * f; this.col[k * 3 + 1] = this.base[k * 3 + 1] * f; this.col[k * 3 + 2] = this.base[k * 3 + 2] * f;
      if (this.life[k] <= 0) this.pos[k * 3 + 1] = -100;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
}

class FX {
  constructor(scene) {
    this.scene = scene;
    this.small = new ParticlePool(scene, 500, 0.35);
    this.big = new ParticlePool(scene, 200, 1.1);
    this.items = []; // timed meshes
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 40);
    this.discGeo = new THREE.CircleGeometry(1, 40);
    this.arcGeo = new THREE.RingGeometry(0.6, 1, 20, 1, -Math.PI / 2 - 1.2, 2.4);
    this.shadowGeo = new THREE.CircleGeometry(1, 20);
    this.shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
    this.boltGeo = new THREE.SphereGeometry(1, 10, 8);
    // ambient fireflies
    this.flyT = 0;
  }
  shadow(radius) {
    const m = new THREE.Mesh(this.shadowGeo, this.shadowMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.scale.setScalar(radius); this.scene.add(m); return m;
  }
  burst(p, color, n = 10, speed = 4, up = 2, life = 0.5, big = false) {
    const pool = big ? this.big : this.small;
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, s = speed * (0.4 + rnd() * 0.8);
      pool.emit(p.x, p.y, p.z, Math.sin(a) * s, up * (0.3 + rnd()), Math.cos(a) * s, color, life * (0.6 + rnd() * 0.6), big ? 0 : 6);
    }
  }
  rise(p, color, n = 6, r = 0.6, life = 1) {
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = rnd() * r;
      this.small.emit(p.x + Math.sin(a) * d, p.y + rnd() * 0.5, p.z + Math.cos(a) * d, 0, 1.5 + rnd() * 1.5, 0, color, life * (0.6 + rnd() * 0.5)); }
  }
  timed(mesh, life, upd) { this.scene.add(mesh); this.items.push({ mesh, life, max: life, upd }); return mesh; }
  ring(p, color, r0, r1, life = 0.4, y = 0.1) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, y, p.z);
    this.timed(m, life, (m, f) => { const r = lerp(r1, r0, f); m.scale.setScalar(r); m.material.opacity = f; });
  }
  slash(p, facing, color, radius = 1.8, flip = false, y = 0.9) {
    const m = new THREE.Mesh(this.arcGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, facing, 0);
    m.position.set(p.x, y, p.z);
    this.timed(m, 0.22, (m, f) => { m.scale.setScalar(radius * (1.15 - f * 0.2)); m.material.opacity = f; });
  }
  pillar(p, color, h = 6, r = 0.8, life = 0.6) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.set(p.x, h / 2, p.z); m.userData.ownGeo = true;
    this.timed(m, life, (m, f) => { m.material.opacity = f * 0.8; m.scale.set(1 + (1 - f), 1, 1 + (1 - f)); });
  }
  update(dt) {
    this.small.update(dt); this.big.update(dt);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.life -= dt;
      if (it.life <= 0) { this.scene.remove(it.mesh); it.mesh.material.dispose?.(); if (it.mesh.userData.ownGeo) it.mesh.geometry.dispose(); this.items.splice(i, 1); continue; }
      it.upd(it.mesh, it.life / it.max);
    }
    this.flyT += dt;
    if (this.flyT > 0.12) { this.flyT = 0; const a = rnd() * TAU, r = rnd() * ARENA_R;
      this.small.emit(Math.sin(a) * r, 0.3 + rnd() * 2, Math.cos(a) * r, rr(-0.3, 0.3), rr(0.1, 0.5), rr(-0.3, 0.3), [1, 0.85, 0.4], 3); }
  }
}

// ---------- ground telegraphs (enemy attack warnings) ----------
class Telegraph {
  // shape: circle {r} | cone {r, ang} | donut {r0, r} | line {len, w}
  constructor(game, opts) {
    Object.assign(this, opts);
    this.game = game; this.t = 0; this.done = false;
    const s = game.world.scene;
    const color = opts.color || 0xff3355;
    const mk = geo => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; return m; };
    let outerGeo, innerGeo;
    if (this.shape === 'circle') { outerGeo = new THREE.CircleGeometry(this.r, 40); innerGeo = outerGeo; }
    if (this.shape === 'cone') { outerGeo = new THREE.CircleGeometry(this.r, 30, Math.PI / 2 - this.ang / 2, this.ang); innerGeo = outerGeo; }
    if (this.shape === 'donut') { outerGeo = new THREE.RingGeometry(this.r0, this.r, 48); innerGeo = outerGeo; }
    if (this.shape === 'line') { outerGeo = new THREE.PlaneGeometry(this.w, this.len); outerGeo.translate(0, this.len / 2, 0); innerGeo = outerGeo; }
    this.outer = mk(outerGeo); this.inner = mk(innerGeo); this.inner.material.opacity = 0.45;
    this.edge = null;
    const g = this.group = new THREE.Group();
    g.add(this.outer); g.add(this.inner);
    g.position.set(this.x, 0.04 + (opts.layer || 0) * 0.005, this.z);
    // cone/line: rotate so local +y of the shape (after -90° x) points along facing
    g.rotation.y = (this.facing || 0) + Math.PI;
    if (this.shape === 'cone') g.rotation.y = this.facing || 0;
    if (this.shape === 'line') g.rotation.y = (this.facing || 0);
    this.outer.rotation.z = 0; this.inner.rotation.z = 0;
    if (this.shape === 'cone' || this.shape === 'line') { this.outer.rotation.x = this.inner.rotation.x = Math.PI / 2; }
    s.add(g);
    this.inner.scale.setScalar(0.001);
  }
  contains(a) {
    const p = a.pos || a;
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz);
    const pr = (a.radius || 0.4) * 0.6;
    if (this.shape === 'circle') return d < this.r + pr;
    if (this.shape === 'donut') return d > this.r0 - pr && d < this.r + pr;
    if (this.shape === 'cone') return d < this.r + pr && Math.abs(angWrap(Math.atan2(dx, dz) - this.facing)) < this.ang / 2 + 0.1;
    if (this.shape === 'line') {
      const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
      const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      return along > -pr && along < this.len + pr && side < this.w / 2 + pr;
    }
    return false;
  }
  get remaining() { return this.delay - this.t; }
  update(dt) {
    this.t += dt;
    const f = clamp(this.t / this.delay, 0, 1);
    if (this.shape === 'line') this.inner.scale.set(1, f, 1); else this.inner.scale.setScalar(Math.max(0.001, f));
    if (this.shape === 'donut') { this.inner.scale.setScalar(1); this.inner.material.opacity = 0.15 + f * 0.4; }
    if (this.t >= this.delay && !this.done) { this.done = true; this.onFire && this.onFire(this); this.remove(); }
  }
  remove() { this.game.world.scene.remove(this.group); this.outer.geometry.dispose(); this.outer.material.dispose(); this.inner.material.dispose(); this.done = true; }
}
