import fs from 'fs'; import * as TH from 'three'; import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { THREE, Animator, ANIMS, samplePose, toonGradient } from './core2.mjs'; import * as LB from './lantern_bodies.mjs';
globalThis.self ??= globalThis; globalThis.createImageBitmap ??= async b => ({ width: 1024, height: 1024, close() {}, size: b.size }); globalThis.ProgressEvent ??= class extends Event {};
export const ctx = { THREE, toonGradient, samplePose };
export async function load(path) { await MeshoptDecoder.ready; const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); const b = fs.readFileSync(path); return l.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), ''); }
export function make(body, spec) {
  const m = LB.buildTexturedModel(ctx, body, spec), an = new Animator(m, spec.style || 'hero'); const A = { ...ANIMS, ...spec.anims };
  an.play = function (n, k = 1) { const a = A[n]; if (!a) return; this.action = a; this.at = 0; this.aw = 1; this.aspeed = k; }; an.setLoop = function (n) { this.loopAction = n ? A[n] : null; if (n) this.lt = 0; };
  an.t = 0; an.ph = 0; const so = new LB.SoftParts(ctx, m, an); so.t = 0; return { m, an, so };
}
export { THREE, LB, ANIMS };
