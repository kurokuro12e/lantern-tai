import { MODELS, buildModel, THREE } from './core.mjs';
for (const k of Object.keys(MODELS)) {
  const m = buildModel(MODELS[k]);
  m.group.updateMatrixWorld(true); m.mesh.skeleton.update();
  const pos = m.mesh.geometry.attributes.position, v = new THREE.Vector3(), box = new THREE.Box3();
  let nan = 0;
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); m.mesh.applyBoneTransform(i, v); if (!isFinite(v.x+v.y+v.z)) nan++; box.expandByPoint(v); }
  const s = box.getSize(new THREE.Vector3());
  console.log(k.padEnd(10), 'verts', pos.count, 'tris', pos.count/3, 'size', s.toArray().map(x=>x.toFixed(2)).join('x'), 'minY', box.min.y.toFixed(2), 'nan', nan);
}
