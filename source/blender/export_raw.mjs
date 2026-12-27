// step 1: write each character's procedural body (one skinned mesh + the shared skeleton) as a plain .glb
// so Blender can smooth it. Props (weapons) stay procedural in the game.
globalThis.__MODEL_DETAIL = 1.0;
const { MODELS, buildModel, BONES, THREE } = await import('../test/core.mjs');
import fs from 'fs';
const out = process.argv[2] || 'blender/raw'; fs.mkdirSync(out, { recursive: true });
function glb(json, bin) {
  const jb = Buffer.from(JSON.stringify(json)); const jpad = Buffer.alloc((4 - jb.length % 4) % 4, 0x20); const bpad = Buffer.alloc((4 - bin.length % 4) % 4, 0);
  const J = Buffer.concat([jb, jpad]), B = Buffer.concat([bin, bpad]);
  const h = Buffer.alloc(12); h.writeUInt32LE(0x46546C67, 0); h.writeUInt32LE(2, 4); h.writeUInt32LE(12 + 8 + J.length + 8 + B.length, 8);
  const c1 = Buffer.alloc(8); c1.writeUInt32LE(J.length, 0); c1.writeUInt32LE(0x4E4F534A, 4);
  const c2 = Buffer.alloc(8); c2.writeUInt32LE(B.length, 0); c2.writeUInt32LE(0x004E4942, 4);
  return Buffer.concat([h, c1, J, c2, B]);
}
for (const kind of Object.keys(MODELS)) {
  const def = Object.assign({}, MODELS[kind], { props: [], scale: 1 });
  const m = buildModel(def);
  const geo = m.mesh.geometry.index ? m.mesh.geometry : m.mesh.geometry;
  const pos = geo.attributes.position, nor = geo.attributes.normal, col = geo.attributes.color, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight;
  const n = pos.count, idx = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  const bufs = []; let off = 0; const views = [], accs = [];
  const push = (arr, target) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength); const pad = (4 - off % 4) % 4; if (pad) { bufs.push(Buffer.alloc(pad)); off += pad; }
    views.push({ buffer: 0, byteOffset: off, byteLength: b.length, ...(target ? { target } : {}) }); bufs.push(b); off += b.length; return views.length - 1; };
  const P = Float32Array.from(pos.array), N = Float32Array.from(nor.array);
  let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i * 3 + k]); mx[k] = Math.max(mx[k], P[i * 3 + k]); }
  accs.push({ bufferView: push(P, 34962), componentType: 5126, count: n, type: 'VEC3', min: mn, max: mx });
  accs.push({ bufferView: push(N, 34962), componentType: 5126, count: n, type: 'VEC3' });
  const C = new Float32Array(n * 4); for (let i = 0; i < n; i++) { C[i * 4] = col.getX(i); C[i * 4 + 1] = col.getY(i); C[i * 4 + 2] = col.getZ(i); C[i * 4 + 3] = 1; }
  accs.push({ bufferView: push(C, 34962), componentType: 5126, count: n, type: 'VEC4' });
  const J = new Uint16Array(n * 4); for (let i = 0; i < n * 4; i++) J[i] = si.array[i];
  accs.push({ bufferView: push(J, 34962), componentType: 5123, count: n, type: 'VEC4' });
  const W = Float32Array.from(sw.array); accs.push({ bufferView: push(W, 34962), componentType: 5126, count: n, type: 'VEC4' });
  const I = Uint32Array.from(idx); accs.push({ bufferView: push(I, 34963), componentType: 5125, count: I.length, type: 'SCALAR' });
  // skeleton: same names and rest pose as the game's bones
  const bones = m.mesh.skeleton.bones; const nodes = [], jointNodes = [];
  bones.forEach((b, i) => { nodes.push({ name: b.name, translation: b.position.toArray(), rotation: b.quaternion.toArray(), children: [] }); jointNodes.push(i); });
  bones.forEach((b, i) => { if (b.parent && b.parent.isBone) nodes[bones.indexOf(b.parent)].children.push(i); });
  for (const nd of nodes) if (!nd.children.length) delete nd.children;
  const ibm = new Float32Array(bones.length * 16); m.mesh.skeleton.boneInverses.forEach((mtx, i) => ibm.set(mtx.elements, i * 16));
  accs.push({ bufferView: push(ibm), componentType: 5126, count: bones.length, type: 'MAT4' });
  const meshNode = nodes.length; nodes.push({ name: kind + '_body', mesh: 0, skin: 0 });
  const rootNode = nodes.length; nodes.push({ name: kind, children: [0, meshNode] });
  const json = { asset: { version: '2.0', generator: 'lantern-tai procedural' }, scene: 0, scenes: [{ nodes: [rootNode] }], nodes,
    meshes: [{ name: kind, primitives: [{ attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2, JOINTS_0: 3, WEIGHTS_0: 4 }, indices: 5, material: 0 }] }],
    materials: [{ name: 'toon', pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 } }],
    skins: [{ joints: jointNodes, inverseBindMatrices: 6, skeleton: 0 }],
    buffers: [{ byteLength: off }], bufferViews: views, accessors: accs };
  fs.writeFileSync(`${out}/${kind}.glb`, glb(json, Buffer.concat(bufs)));
  console.log(kind, 'verts', n, 'tris', I.length / 3);
}
