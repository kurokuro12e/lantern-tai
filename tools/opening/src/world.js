import * as THREE from 'three';
import { Engine } from './engine.js'; import { U, patch } from './core.js'; import * as SET from './set.js'; import { loadBodies, Actor, CHARACTERS } from './chars.js'; import { seedRandom, rnd, rr, clamp, lerp } from './rig.js'; import * as FX from './fx.js'; import * as TY from './type.js';
export const FPS = 30, BAR = 48, BEAT = 12;
export const ease = { io: t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }, o: t => 1 - Math.pow(1 - clamp(t, 0, 1), 3), i: t => Math.pow(clamp(t, 0, 1), 3), o5: t => 1 - Math.pow(1 - clamp(t, 0, 1), 5), back: t => { t = clamp(t, 0, 1) - 1; return 1 + 2.3 * t * t * t + 1.3 * t * t; } };
export const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
export class World {
  constructor(E) {
    this.E = E; const sc = this.sc = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(42, E.w / E.h, .08, 700); this.ov = new THREE.Scene(); const a = E.w / E.h, port = a < 1; const oh = port ? 1920 : 1080, ow = oh * a; this.port = port; this.ocam = new THREE.OrthographicCamera(-ow / 2, ow / 2, oh / 2, -oh / 2, -10, 10); this.ow = ow; this.oh = oh;
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), SET.groundMaterial(E.refl)); this.ground.receiveShadow = true; this.sky = SET.skyMesh(); this.mts = SET.mountains(); sc.add(this.ground, this.sky, this.mts);
    const s = this.sun = new THREE.DirectionalLight(0x9db4ff, 1.4); s.castShadow = true; s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -.0005; s.shadow.normalBias = .02; s.shadow.camera.far = 60; sc.add(s, s.target); this.hemi = new THREE.HemisphereLight(0x6f86d8, 0x2a2030, .8); sc.add(this.hemi);
    this.P = [0, 1, 2].map(() => { const p = new THREE.PointLight(0xffa050, 0, 14, 1.6); sc.add(p); return p; }); this.sets = {};
  }
  set(name) {      // town sets are built once and shared
    if (!this.sets[name]) { seedRandom(77); const g = { street: () => SET.buildTown({ streets: 1 }), wide: () => SET.buildTown({ streets: 5, z0: -190, z1: 70 }), roofs: () => SET.buildTown({ streets: 3, z0: -150, z1: 80, strings: false }) }[name](); this.sets[name] = g; this.sc.add(g.grp); } return this.sets[name];
  }
  show(name) { for (const k in this.sets) { this.sets[k].grp.visible = k === name; this.sets[k].grp.position.z = 0; } if (name) { this.set(name).grp.visible = true; } return name && this.sets[name]; }
  reset() {      // neutral night before each shot
    U.uFogCol.value.setRGB(.014, .020, .055); U.uFogCol2.value.setRGB(.05, .065, .16); U.uFog.value.set(.011, .0, 1.2, 0); U.uMoon.value.set(.12, .34, -1).normalize(); U.uLit.value.set(0, 0, 1.5, 1); U.uLitS.value.set(1, 0, 0, 1.2); U.uWarm.value.setRGB(1, .50, .17);
    const k = this.sky.material.uniforms; k.uTop.value.setRGB(.004, .007, .028); k.uMid.value.setRGB(.014, .024, .085); k.uHor.value.setRGB(.045, .055, .15); k.uMoonS.value = .13; k.uMoonB.value = 1; k.uMoonC.value.setRGB(1, .92, .72); k.uCloud.value = .55; k.uStars.value = 1; this.sky.visible = this.mts.visible = this.ground.visible = true;
    this.sun.color.set(0x9db4ff); this.sun.intensity = 1.3; this.hemi.color.set(0x6f86d8); this.hemi.groundColor.set(0x2a2030); this.hemi.intensity = .75; this.P.forEach(p => { p.intensity = 0; p.color.set(0xffa050); p.distance = 14; }); this.E.refl.wet.value = 1; this.E.refl.snow.value = 0; this.cam.up.set(0, 1, 0); this.shadow(0, 0, 0, 9); this.sunDir = [.4, 1, -.65];
  }
  shadow(x, y, z, r) { const c = this.sun.shadow.camera; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); } this.sun.target.position.set(x, y, z); const d = this.sunDir || [.4, 1, -.65]; this.sun.position.set(x + d[0] * 24, y + d[1] * 24, z + d[2] * 24); this.sun.target.updateMatrixWorld(); }
}
// one cut. Subclasses fill setup(), step(t, dt) and look(t). Time t is in seconds from the cut.
export class Shot {
  constructor(W, seed = 1) { this.W = W; this.grp = new THREE.Group(); this.og = new THREE.Group(); W.sc.add(this.grp); W.ov.add(this.og); this.acts = []; this.ev = []; this.t = 0; this.steps = []; this.shk = 0; seedRandom(seed * 7919 + 13); W.reset(); this.look = {}; this.pa = new FX.Particles(1400, true); this.pn = new FX.Particles(1200, false); this.grp.add(this.pa.mesh, this.pn.mesh); this.c = { p: [0, 1, 5], q: [0, 1, 0], f: 42, r: 0 }; this.n = 1; this.seed = seed; }
  add(o) { this.grp.add(o); return o; }
  over(o, x = 0, y = 0, z = 0) { o.position.set(x, y, z); o.renderOrder = z; this.og.add(o); return o; }
  actor(n, o) { const a = new Actor(n, o); this.acts.push(a); this.grp.add(a.g); return a; }
  at(t, f) { this.ev.push([t, f]); return this; }
  on(f) { this.steps.push(f); return this; }
  shake(a) { this.shk = Math.max(this.shk, a); }
  tick(dt) { const t0 = this.t; this.t += dt; const t = this.t; U.uT.value = t + this.seed * 11; for (const e of this.ev) if (e[0] >= t0 && e[0] < t) e[1](t); for (const a of this.acts) a.step(dt * (this.slow ? this.slow(t) : 1)); for (const f of this.steps) f(t, dt); this.pa.step(dt * (this.slow ? this.slow(t) : 1)); this.pn.step(dt * (this.slow ? this.slow(t) : 1)); this.shk *= Math.exp(-dt * 5.5); this.camera(t); }
  camera(t) { const c = this.c, C = this.W.cam, k = this.shk, T = t * 31; C.position.set(c.p[0] + Math.sin(T * 1.3) * k * .5, c.p[1] + Math.sin(T * 1.7 + 1) * k * .5, c.p[2]); if (C.position.y < .06 && c.p[1] >= .06) C.position.y = .06; C.fov = this.W.port ? c.f : c.f * .72; C.up.set(Math.sin(c.r + Math.sin(T * 1.1) * k * .06), Math.cos(c.r + Math.sin(T * 1.1) * k * .06), 0); C.lookAt(c.q[0] + Math.sin(T * 1.9 + 2) * k * .4, c.q[1] + Math.sin(T * 1.5) * k * .4, c.q[2]); C.updateProjectionMatrix(); C.updateMatrixWorld(); this.W.sky.position.copy(C.position); }
  end() { this.W.sc.remove(this.grp); this.W.ov.remove(this.og); this.og.traverse(o => { if (o.material) { o.material.uniforms?.tM?.value?.dispose(); o.material.dispose(); } if (o.geometry) o.geometry.dispose(); }); this.grp.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); if (o.material) o.material.dispose(); if (o.skeleton) o.skeleton.dispose(); }); }
  // ambient helpers
  embers(n, box, o = {}) { for (let i = 0; i < n; i++) this.pa.add({ x: rr(box[0], box[1]), y: rr(box[2], box[3]), z: rr(box[4], box[5]), vx: rr(-.15, .25), vy: rr(.1, .5), vz: rr(-.1, .1), s: rr(.008, .026), c: [2.6, .9, .25], life: rr(2, 7), t: rr(0, 2), cell: 'ember', flut: .7, ...o }); }
  spark(x, y, z, n, sp, c = [3, 1.6, .6], o = {}) { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, e = Math.acos(rr(-1, 1)), v = sp * rr(.25, 1); this.pa.add({ x, y, z, vx: Math.sin(e) * Math.cos(a) * v, vy: Math.cos(e) * v + sp * .15, vz: Math.sin(e) * Math.sin(a) * v, s: rr(.012, .03), stretch: .05, c, life: rr(.25, .8), cell: 'streak', g: 6, d: 1.5, ...o }); } }
  dust(x, z, n, sp, c = [.34, .30, .33], o = {}) { for (let i = 0; i < n; i++) { const a = rnd() * 6.283, v = sp * rr(.35, 1); this.pn.add({ x: x + Math.cos(a) * .3, y: rr(.05, .3), z: z + Math.sin(a) * .3, vx: Math.cos(a) * v, vy: rr(.3, 1.4), vz: Math.sin(a) * v, s: rr(.2, .5), s1: rr(.9, 2.0), c, a: .5, life: rr(.7, 1.7), cell: 'smoke', d: 2.6, r: rnd() * 6, vr: rr(-1, 1), ...o }); } }
}
export { THREE, U, SET, FX, TY, Actor, loadBodies, seedRandom, rnd, rr, clamp, lerp, patch, CHARACTERS, Engine };
