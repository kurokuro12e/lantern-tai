// lettering: words are drawn once to a texture and revealed by a shader (brush wipe, stamp, ink edge)
import * as THREE from 'three';
import { NOISE } from './core.js';
const FS = `varying vec2 vUv; uniform sampler2D tM; uniform float uP,uA,uDir,uOut,uT,uAsp; uniform vec3 uC,uC2,uE; ${NOISE}
 void main(){ vec4 m=texture2D(tM,vUv); float d=uDir<.5?1.-vUv.y:vUv.x; float n=fbm(vUv*vec2(9.*uAsp,9.))*.5+vn(vUv*vec2(60.*uAsp,60.))*.12; float w=smoothstep(d*.82+n*.28-.02,d*.82+n*.28+.03,uP*1.25);
  float o=smoothstep(.0,.08,1.-uOut*1.2-n*.0-(.3+n)*step(.001,uOut)*uOut); float fill=m.r*w, edge=max(m.g*w-m.r*w,0.); vec3 c=mix(uC,uC2,smoothstep(.15,.85,vUv.y+n*.1-.05)); float a=max(fill,m.g*w*uE.r*0.+m.g*w)*o*uA; gl_FragColor=vec4(mix(vec3(uE),c,fill/max(fill+edge,1e-4)),a); }`;
// chars: [{t:'文字', x, y, s, r, sx}] placed on a w x h canvas; returns mesh in pixels (1080 wide space)
export function word({ w, h, items, font = 'Yuji Boku', col = [1, 1, 1], col2 = null, edge = [.02, .01, .04], ew = 14, dir = 0, k = 1, paint }) {
  const c = document.createElement('canvas'), q = 1; c.width = w * q; c.height = h * q; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round';
  x.globalCompositeOperation = 'lighter'; const each = f => items.forEach(i => { x.save(); x.translate(i.x, i.y); x.rotate(i.r || 0); x.scale(i.sx || 1, i.sy || 1); x.font = `${i.s}px "${i.f || font}"`; f(i); x.restore(); });
  if (ew) { x.strokeStyle = '#0f0'; x.fillStyle = '#0f0'; x.lineWidth = ew; each(i => { x.strokeText(i.t, 0, 0); }); } if (paint) paint(x, '#0f0', ew);
  x.globalCompositeOperation = 'lighter'; x.fillStyle = '#f00'; x.strokeStyle = '#f00'; each(i => { if (i.b) { x.lineWidth = i.b; x.strokeText(i.t, 0, 0); } x.fillText(i.t, 0, 0); }); if (paint) paint(x, '#f00', 0);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { tM: { value: t }, uP: { value: 0 }, uA: { value: 1 }, uDir: { value: dir }, uOut: { value: 0 }, uT: { value: 0 }, uAsp: { value: w / h }, uC: { value: new THREE.Vector3(...col) }, uC2: { value: new THREE.Vector3(...(col2 || col)) }, uE: { value: new THREE.Vector3(...edge) } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: FS });
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w * k, h * k), m); s.u = m.uniforms; s.show = (p, out = 0, a = 1) => { s.u.uP.value = p; s.u.uOut.value = out; s.u.uA.value = a; s.visible = p > 0 && out < 1 && a > 0; }; s.show(0); return s;
}
// a stroke of ink behind a name
export function swash({ w, h, col = [.5, .1, .1], dir = 0, seed = 1, a = 1 }) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { uP: { value: 0 }, uOut: { value: 0 }, uC: { value: new THREE.Vector3(...col) }, uDir: { value: dir }, uS: { value: seed }, uAl: { value: a }, uAsp: { value: w / h } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vUv; uniform float uP,uOut,uDir,uS,uAl,uAsp; uniform vec3 uC; ${NOISE} void main(){ vec2 q=uDir<.5?vec2(1.-vUv.y,vUv.x):vec2(vUv.x,vUv.y); float len=q.x, acr=q.y*2.-1.; float wob=(vn(vec2(len*2.3+uS,1.))-.5)*.28; float e=abs(acr+wob)/(.62+.22*sin(3.14*min(len*1.15,1.))); float br=vn(vec2(len*5.+uS*3.,acr*34.))*.6+vn(vec2(len*13.,acr*70.+uS))*.4; float dry=smoothstep(.25,1.,len); float a=smoothstep(1.,.86,e+br*.24*(.4+dry)); a*=1.-smoothstep(.52-.0*dry,.75,br)*dry*.9; a*=smoothstep(uP*1.15,uP*1.15-.05,len+br*.10); a*=smoothstep(0.,.03,len-.01+br*.02); a*=smoothstep(uOut*1.2-.1,uOut*1.2,len+br*.1+(uOut<.001?1.:0.)); gl_FragColor=vec4(uC*(.8+.3*br),a*uAl); }` });
  const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m); s.u = m.uniforms; s.show = (p, out = 0) => { s.u.uP.value = p; s.u.uOut.value = out; s.visible = p > 0 && out < 1; }; s.show(0); return s;
}
