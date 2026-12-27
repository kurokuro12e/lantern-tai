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
    s.background = new THREE.Color(0x141a33);
    s.fog = new THREE.Fog(0x161c36, 26, 62);
    s.add(new THREE.HemisphereLight(0xa8b0ff, 0x3a2a2a, 1.35));
    const moon = this.sun = new THREE.DirectionalLight(0xdfe4ff, 1.5); moon.position.set(-12, 22, 10); s.add(moon);
    const warm = new THREE.DirectionalLight(0xffb36b, 0.55); warm.position.set(10, 6, -12); s.add(warm);
    this.buildArena();
    this.mergeStatic();
    this.fx = new FX(s);
  }
  buildArena() {
    const s = this.scene;
    const tileTex = canvasTex(512, 512, (g, w, h) => { // worn stone paving
      g.fillStyle = '#2c2a33'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const off = (y % 2) * 32, l = 30 + ((x * 7 + y * 13) % 6) * 3;
        g.fillStyle = `hsl(${30 + ((x + y) % 3) * 8},8%,${l}%)`;
        g.fillRect(x * 64 + 3 + off - (off && x === 7 ? 64 : 0), y * 64 + 3, 58, 58);
      }
    });
    if (tileTex) { tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.repeat.set(9, 9); }
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 1.5, 48), new THREE.MeshLambertMaterial({ color: tileTex ? 0xffffff : 0x4a4650, map: tileTex }));
    ground.rotation.x = -Math.PI / 2; s.add(ground);
    const outer = new THREE.Mesh(new THREE.RingGeometry(ARENA_R + 1.5, 70, 48), new THREE.MeshLambertMaterial({ color: 0x1e2620 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.01; s.add(outer);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 1.5, 0.3, 6, 64), new THREE.MeshLambertMaterial({ color: 0x5a5560 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.05; s.add(rim);
    // vermilion crest painted on the stones at the centre
    const emb = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.1, 40), new THREE.MeshBasicMaterial({ color: 0xc8361e, transparent: true, opacity: 0.55 }));
    emb.rotation.x = -Math.PI / 2; emb.position.y = 0.02; s.add(emb);
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshBasicMaterial({ color: 0xc8361e, transparent: true, opacity: 0.45 }));
      const a = i / 3 * TAU; c.rotation.x = -Math.PI / 2; c.position.set(Math.sin(a) * 1.1, 0.021, Math.cos(a) * 1.1); s.add(c); }

    // wooden town houses: plaster walls, dark beams, tiled roofs, glowing paper windows
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xcfc2a2 }), beamMat = new THREE.MeshLambertMaterial({ color: 0x3a2618 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x3a4050 }), shoji = new THREE.MeshBasicMaterial({ color: 0xffd99a }), darkWin = new THREE.MeshBasicMaterial({ color: 0x2a2030 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.1, r = ARENA_R + 7 + (i % 3) * 2.5;
      const w = 5 + (i % 3), h = 3.6 + (i * 7 % 3) * 0.8, d = 5;
      const hg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat); body.position.y = h / 2; hg.add(body);
      for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.25, h, 0.25), beamMat); b.position.set(x, h / 2, d / 2); hg.add(b); }
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.25, 0.2), beamMat); band.position.set(0, h * 0.55, d / 2 + 0.02); hg.add(band);
      const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.18, d + 1.2), roofMat); eave.position.y = h + 0.05; hg.add(eave);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.2, Math.max(w, d) * 0.78, 2.0, 4), roofMat); roof.position.y = h + 1.1; roof.rotation.y = Math.PI / 4; hg.add(roof);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.6, 1.2), i % 3 ? shoji : darkWin); win.position.set(0, h * 0.28, d / 2 + 0.01); hg.add(win);
      for (let k = 1; k < 4; k++) { const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 1.2), beamMat); bar.position.set((k / 4 - 0.5) * w * 0.6, h * 0.28, d / 2 + 0.02); hg.add(bar); }
      hg.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); hg.rotation.y = a + Math.PI; s.add(hg);
    }
    // a vermilion shrine gate on the far side of the plaza
    { const gate = new THREE.Group(), red = new THREE.MeshLambertMaterial({ color: 0xc8361e }), blk = new THREE.MeshLambertMaterial({ color: 0x1b1612 });
      for (const x of [-3, 3]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 6, 10), red); p.position.set(x, 3, 0); gate.add(p); }
      const top = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.5, 0.7), blk); top.position.y = 6.2; gate.add(top);
      const top2 = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.4, 0.55), red); top2.position.y = 5.75; gate.add(top2);
      const mid = new THREE.Mesh(new THREE.BoxGeometry(7, 0.35, 0.45), red); mid.position.y = 4.7; gate.add(mid);
      gate.position.set(0, 0, -(ARENA_R + 4)); s.add(gate); }
    // pines and blossoming trees
    const pine = new THREE.MeshLambertMaterial({ color: 0x24493f }), bloom = new THREE.MeshLambertMaterial({ color: 0xe9a6b8 }), trunkMat = new THREE.MeshLambertMaterial({ color: 0x3a2a22 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.35, r = ARENA_R + 4 + (i % 2) * 1.5;
      if (Math.abs(angWrap(a - Math.PI)) < 0.35) continue; // keep the gate clear
      const t = new THREE.Group(), mat = i % 3 === 0 ? bloom : pine;
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6), trunkMat); tr.position.y = 1.1; tr.rotation.z = (i % 2 ? 0.12 : -0.12); t.add(tr);
      for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.SphereGeometry(1.1 - k * 0.15, 8, 6), mat); c.scale.set(1.4, 0.55, 1.2); c.position.set((k - 1) * 0.6, 2.2 + k * 0.6, (k % 2) * 0.3); t.add(c); }
      t.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); t.scale.setScalar(1 + (i % 3) * 0.2); s.add(t);
    }
    // stone lanterns around the edge and strings of red paper lanterns overhead
    this.lanterns = [];
    const stone = new THREE.MeshLambertMaterial({ color: 0x77737a }), lampMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    const redLamp = new THREE.MeshBasicMaterial({ color: 0xe0442a }), capMat = new THREE.MeshLambertMaterial({ color: 0x1b1612 });
    const glow = (parent, y, color, size) => { if (!glowTex()) return; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.set(size, size, 1); sp.position.y = y; parent.add(sp); this.lanterns.push(sp); };
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.31, r = ARENA_R + 2.3;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.4, 6), stone); base.position.y = 0.2; g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.4, 6), stone); pole.position.y = 1.1; g.add(pole);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.6, 0.75), lampMat); box.position.y = 2.1; g.add(box);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.55, 6), stone); roof.position.y = 2.65; g.add(roof);
      glow(g, 2.1, 0xffb14a, 2.6);
      g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); s.add(g);
    }
    for (let i = 0; i < 18; i++) { // paper lanterns hung on lines between the houses
      const a = (i / 18) * TAU, r = ARENA_R + 3.6;
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), redLamp); body.scale.set(1, 1.25, 1); g.add(body);
      for (const y of [-0.5, 0.5]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 8), capMat); c.position.y = y; g.add(c); }
      glow(g, 0, 0xff6a3a, 2.2);
      g.position.set(Math.sin(a) * r, 5.2 + Math.sin(i * 1.3) * 0.3, Math.cos(a) * r); s.add(g);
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
  // lighter scene: bake every static, untextured, opaque piece of the town into one mesh per material
  mergeStatic() {
    const s = this.scene, groups = new Map(), drop = [];
    s.updateMatrixWorld(true);
    s.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh || o.material.map || o.material.transparent || o.userData.keep) return;
      const key = o.material.uuid; if (!groups.has(key)) groups.set(key, { mat: o.material, geos: [] });
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(o.matrixWorld); groups.get(key).geos.push(g); drop.push(o);
    });
    for (const o of drop) o.parent.remove(o);
    for (const { mat, geos } of groups.values()) {
      let n = 0; for (const g of geos) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let off = 0;
      for (const g of geos) { pos.set(g.attributes.position.array, off * 3); nor.set(g.attributes.normal.array, off * 3); off += g.attributes.position.count; g.dispose(); }
      const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      mg.computeBoundingSphere(); s.add(new THREE.Mesh(mg, mat));
    }
    // empty groups left behind
    const empty = []; s.traverse(o => { if (o.isGroup && !o.children.length) empty.push(o); }); for (const o of empty) o.parent && o.parent.remove(o);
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
