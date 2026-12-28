import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { bodyFromGLTF, buildTexturedModel, CHARACTERS, SoftParts } from './bodies.js';
import { ANIMS, Animator, samplePose, rnd, clamp, lerp } from './rig.js';
import { U, patch } from './core.js';
const BODY = {}; let grad = null;
function gradient() { if (grad) return grad; const n = 64, d = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, s = (a, b) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; const v = .05 + .38 * s(-.25, .05) + .57 * s(.18, .62); d.set([v * 255, v * 255, v * 255, 255], i * 4); } grad = new THREE.DataTexture(d, n, 1); grad.minFilter = grad.magFilter = THREE.LinearFilter; grad.needsUpdate = true; return grad; }
export async function loadBodies(names = Object.keys(CHARACTERS)) {
  await MeshoptDecoder.ready; const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder);
  await Promise.all(names.map(async n => { const b = BODY[n] = bodyFromGLTF({ THREE }, await l.loadAsync('assets/' + CHARACTERS[n].file)); b.map.anisotropy = 8; b.map.colorSpace = THREE.SRGBColorSpace; }));
}
// an actor: model + the game's own animator, with film light on top. All motion goes through step(dt).
export class Actor {
  constructor(name, o = {}) {
    const c = CHARACTERS[name]; this.name = name; this.L = { uRim: { value: new THREE.Color(.55, .7, 1.5) }, uRimD: { value: new THREE.Vector3(.5, .6, -.8).normalize() }, uRimP: { value: 2.4 }, uSelf: { value: o.self ?? .10 }, uTint: { value: new THREE.Color(1, 1, 1) }, uSil: { value: 0 }, uSilC: { value: new THREE.Color(.01, .01, .03) }, uUp: { value: new THREE.Color(0, 0, 0) } };
    this.m = buildTexturedModel({ THREE, toonGradient: gradient }, BODY[name], { ...c, scale: (o.scale || 1) * (c.scale || 1) }); const mat = this.m.mat; this.m.mesh.castShadow = true; this.m.mesh.receiveShadow = true; this.m.outline.visible = o.outline !== false;
    patch(mat, { key: 'char', uniforms: this.L, fpars: 'uniform vec3 uRim,uRimD,uTint,uSilC,uUp; uniform float uRimP,uSelf,uSil;',
      femis: 'totalEmissiveRadiance+=diffuseColor.rgb*uSelf; ',
      fend: `{ vec3 Vv=normalize(vViewPosition); vec3 Nn=normalize(normal); vec3 Rd=normalize((viewMatrix*vec4(uRimD,0.)).xyz); float fr=pow(1.-clamp(dot(Vv,Nn),0.,1.),uRimP); float side=smoothstep(-.15,.55,dot(Nn,Rd)); outgoingLight+=uRim*fr*side*(.25+diffuseColor.rgb*1.6);
        vec3 Nw=inverseTransformDirection(Nn,viewMatrix); outgoingLight+=uUp*diffuseColor.rgb*max(0.,.35-.65*Nw.y); outgoingLight=mix(outgoingLight*uTint,uSilC+uRim*fr*side*.9,uSil); }` });
    const om = this.m.outline.material; const w = c.outline ?? .012; om.color.set(0x07060f); om.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(objectNormal) * ${(w * .62).toFixed(4)};`).replace('#include <project_vertex>', '#include <project_vertex>\n vW=(inverse(viewMatrix)*mvPosition).xyz;'); }; om.customProgramCacheKey = () => 'ol' + w;
    this.an = new Animator(this.m, c.style || 'hero'); this.g = this.m.group; this.B = this.m.bones; this.vel = 0; this.post = []; this.t = 0; this.rate = 1; this.jumpY = 0;
    const self = this.an, base = self.m.anims || {}; self.play = function (n, k = 1) { const a = base[n] || ANIMS[n]; if (!a) throw new Error(name + ' has no ' + n); this.action = a; this.at = 0; this.aw = 1; this.aspeed = k; }; self.setLoop = function (n) { this.loopAction = n ? base[n] || ANIMS[n] : null; if (n) this.lt = 0; };
  }
  at(x, y, z, yaw) { this.g.position.set(x, y, z); if (yaw !== undefined) this.g.rotation.y = yaw; return this; }
  play(n, k) { this.an.play(n, k); return this; } loop(n) { this.an.setLoop(n); return this; }
  // hold the current one-shot at a fraction of its length
  hold(f) { this.holdAt = f; return this; }
  step(dt) {
    dt *= this.rate; if (dt <= 0) return; this.t += dt; const n = Math.max(1, Math.ceil(dt / .017)); for (let i = 0; i < n; i++) { const a = this.an; if (this.holdAt != null && a.action && a.at >= this.holdAt) { a.at = this.holdAt; const s = a.aspeed; a.aspeed = 0; a.update(dt / n, this.vel); a.aspeed = s; } else a.update(dt / n, this.vel); }
    for (const f of this.post) f(this.B, this.t);
  }
  warm(sec = 1) { const r = this.rate; this.rate = 1; for (let i = 0; i < sec * 60; i++) this.step(1 / 60); this.rate = r; return this; }
  bone(n, v = new THREE.Vector3()) { this.g.updateMatrixWorld(true); return v.setFromMatrixPosition(this.B[n].matrixWorld); }
  sil(k, c) { this.L.uSil.value = k; if (c) this.L.uSilC.value.set(...c); return this; }
  rim(c, d, p) { if (c) this.L.uRim.value.setRGB(...c); if (d) this.L.uRimD.value.set(...d).normalize(); if (p) this.L.uRimP.value = p; return this; }
}
export { CHARACTERS };
