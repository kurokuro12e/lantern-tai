// the night town: houses, lanterns, street, sky. Everything is generated here.
import * as THREE from 'three';
import { U, NOISE, LITFN, FOGFN, patch } from './core.js';
import { rnd, rr } from './rig.js';
export const PER = 20.4, HZ = 5.4, FRONT = 3.75;     // distance between streets, house spacing, house front line

class GB {      // geometry builder: colour + kind (0 wood 1 roof 2 paper window 3 plaster 4 cloth) + uv
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.k = []; this.i = []; }
  quad(a, b, c, d, col, kind = 0, uv = [0, 0, 1, 1]) {
    const o = this.p.length / 3, A = new THREE.Vector3(...a), n = new THREE.Vector3(...b).sub(A).cross(new THREE.Vector3(...d).sub(A)).normalize(), C = new THREE.Color(col);
    for (const v of [a, b, c, d]) { this.p.push(...v); this.n.push(n.x, n.y, n.z); this.c.push(C.r, C.g, C.b); this.k.push(kind); }
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]); this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  box(x, y, z, sx, sy, sz, col, kind = 0) {
    const a = x - sx / 2, b = x + sx / 2, c = y - sy / 2, d = y + sy / 2, e = z - sz / 2, f = z + sz / 2;
    this.quad([b, c, f], [b, c, e], [b, d, e], [b, d, f], col, kind); this.quad([a, c, e], [a, c, f], [a, d, f], [a, d, e], col, kind);
    this.quad([a, c, f], [b, c, f], [b, d, f], [a, d, f], col, kind); this.quad([b, c, e], [a, c, e], [a, d, e], [b, d, e], col, kind);
    this.quad([a, d, f], [b, d, f], [b, d, e], [a, d, e], col, kind); this.quad([a, c, e], [b, c, e], [b, c, f], [a, c, f], col, kind);
  }
  geo() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('kd', new THREE.Float32BufferAttribute(this.k, 1)); g.setIndex(this.i); return g;
  }
}
const WOOD = ['#3a2c2a', '#46342c', '#332a30', '#4a3a30'], PLAST = ['#a89f98', '#8f8a94', '#b5a690', '#7d7a86'], TILE = '#39415a';
// a sloped tiled roof along z; x from the ridge outwards, slightly curved
function slope(g, x0, y0, x1, y1, L, seg = 4, curve = .16) {
  const pt = t => { const x = x0 + (x1 - x0) * t; return [x, y0 + (y1 - y0) * t - curve * Math.abs(x1 - x0) * Math.sin(Math.PI * t) * .55]; }, len = Math.hypot(x1 - x0, y1 - y0), s = Math.sign(x1 - x0);
  for (let i = 0; i < seg; i++) {
    const [ax, ay] = pt(i / seg), [bx, by] = pt((i + 1) / seg), h = L / 2, uv = [0, len * i / seg, L, len * (i + 1) / seg];
    if (s > 0) g.quad([ax, ay, h], [bx, by, h], [bx, by, -h], [ax, ay, -h], TILE, 1, uv); else g.quad([ax, ay, -h], [bx, by, -h], [bx, by, h], [ax, ay, h], TILE, 1, uv);
    // underside
    const u = .14; if (s > 0) g.quad([ax, ay - u, -h], [bx, by - u, -h], [bx, by - u, h], [ax, ay - u, h], '#2a201e'); else g.quad([ax, ay - u, h], [bx, by - u, h], [bx, by - u, -h], [ax, ay - u, -h], '#2a201e');
    for (const z of [h, -h]) { const q = [[ax, ay - u, z], [bx, by - u, z], [bx, by, z], [ax, ay, z]]; if ((s > 0) !== (z > 0)) q.reverse(); g.quad(...q, '#4b5370', 0); }
  }
  const [ex, ey] = pt(1); g.box(ex, ey - .07, 0, .08, .16, L, '#58617e', 5);     // eave edge
}
// front of the house faces +x, its street line is x = 0
function house(v) {
  const g = new GB(), W = HZ - .12, D = 6, wood = WOOD[v % 4], pl = PLAST[(v * 3) % 4], two = v !== 2, h1 = 3.0, h2 = two ? 2.5 : 0, top = h1 + h2;
  g.box(-D / 2, h1 / 2, 0, D, h1, W, wood); for (let k = 0; k < 4; k++) g.box(.06, h1 / 2, -W / 2 + .14 + k * (W - .28) / 3, .16, h1, .18, '#2b2020');
  g.box(.05, .22, 0, .2, .44, W, '#4a4650');
  for (let k = 0; k < 3; k++) {     // ground floor bays
    const z = -W / 3 + .07 * (1 - k) + k * W / 3, w = W / 3 - .34, door = (v + k) % 3 === 0;
    if (door) { g.quad([.02, .44, z + w / 2], [.02, .44, z - w / 2], [.02, 2.3, z - w / 2], [.02, 2.3, z + w / 2], '#ffffff', 2, [0, 0, 2, 4]);
      const c = ['#7a2430', '#2c3f7c', '#2f5a4c', '#6a3a7c'][v % 4]; for (let q = 0; q < 3; q++) { const a = z + w / 2 - q * w / 3 - .02, b = a - w / 3 + .04; g.quad([.2, 1.52, a], [.2, 1.52, b], [.18, 2.32, b], [.18, 2.32, a], c, 4, [q / 3, 0, (q + 1) / 3, 1]); } }
    else g.quad([.03, .8, z + w / 2], [.03, .8, z - w / 2], [.03, 2.3, z - w / 2], [.03, 2.3, z + w / 2], '#ffffff', 2, [0, 0, (v % 2 ? 7 : 3), (v % 2 ? 1 : 3)]);
  }
  slope(g, -.1, 3.15, 1.35, 2.55, W + .1, 2, .1);       // pent roof over the street
  if (two) {
    g.box(-D / 2 - .35, h1 + h2 / 2, 0, D - .7, h2, W, pl, 3); for (const z of [-W / 2 + .1, 0, W / 2 - .1]) g.box(-.66, h1 + h2 / 2, z, .12, h2, .16, '#2b2020'); g.box(-.66, top - .1, 0, .14, .2, W, '#2b2020');
    for (const s of [-1, 1]) { const z = s * W / 4, w = W / 2 - .7; g.quad([-.68, h1 + .55, z + w / 2], [-.68, h1 + .55, z - w / 2], [-.68, h1 + 1.85, z - w / 2], [-.68, h1 + 1.85, z + w / 2], '#ffffff', 2, [0, 0, v % 2 ? 4 : 8, v % 2 ? 2 : 1]); }
    g.box(-.45, h1 + .5, 0, .06, .08, W - .3, '#5a4034');
  }
  const xr = two ? -D / 2 - .35 : -D / 2, e0 = two ? .55 : 1.0, rh = two ? 1.65 : 1.8; slope(g, xr, top + rh, e0, top - .12, W + .3, 5); slope(g, xr, top + rh, 2 * xr - e0, top - .12, W + .3, 5);
  g.box(xr, top + rh + .1, 0, .34, .34, W + .36, '#4c5574', 5); g.box(xr, top + rh + .3, 0, .22, .12, W + .36, '#5f698c', 5);
  for (const s of [-1, 1]) { g.box(xr, top + rh + .28, s * (W / 2 + .12), .5, .55, .22, '#5f698c', 5);     // end tiles and gable
    const z = s * (W / 2 - .05), q = [[2 * xr - (e0 - .8), top - .1, z], [e0 - .8, top - .1, z], [xr, top + rh - .1, z], [xr, top + rh - .1, z]]; if (s < 0) { const r = [q[1], q[0], q[3], q[2]]; g.quad(...r, pl, 3); } else g.quad(...q, pl, 3); }
  return g.geo();
}
export function hall(L, y, half) { const g = new GB(); slope(g, 0, y, half, y - half * .62, L, 7, .13); slope(g, 0, y, -half, y - half * .62, L, 7, .13); g.box(0, y + .14, 0, .46, .42, L, '#4c5574', 5); g.box(0, y + .38, 0, .3, .1, L, '#69739a', 5); for (let z = -L / 2; z <= L / 2; z += .62) g.box(0, y + .2, z, .52, .1, .1, '#69739a', 5); g.box(0, (y - half * .62) / 2, 0, half * 1.7, y - half * .62, L - 1, '#3a2c2a'); return g.geo(); }
export const ridge = v => (v !== 2 ? 3 + 2.5 + 1.65 : 3 + 1.8) + .36;
export const variant = (row, k) => Math.abs((row * 7 + k * 5 + (k * k) % 3) % 4);

export function houseMaterial(uniforms = {}) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  return patch(m, { key: 'house', uniforms, vpars: 'attribute float kd; varying float vK; varying vec2 vUv2; varying vec3 vL,vN2; varying vec3 vI;',
    vmain: 'vK=kd; vUv2=uv; vL=position; vN2=normal;\n#ifdef USE_INSTANCING\n vI=instanceMatrix[3].xyz;\n#else\n vI=modelMatrix[3].xyz;\n#endif\n',
    fpars: 'varying float vK; varying vec2 vUv2; varying vec3 vL,vN2; varying vec3 vI; float gTile=0.;',
    fcolor: `
      float wid=h12(floor(vI.xz*3.1)+floor(vL.yz*vec2(.42,.6)+9.));
      if(vK>.5&&vK<1.5){ float r=vUv2.x/.30, c=fract(r), row=vUv2.y/.34, q=fract(row);      // round tiles in rows
        float hump=sin(3.14159*c); float edge=smoothstep(.0,.16,q); float tone=.72+.5*h12(floor(vec2(r,row))+vI.xz);
        float fd=smoothstep(.55,.18,fwidth(r)); hump=mix(.64,hump,fd); edge=mix(.92,edge,smoothstep(.5,.15,fwidth(row))); tone=mix(.97,tone,fd); diffuseColor.rgb*=tone*(.30+.85*hump)*(.45+.55*edge); }
      else if(vK<.5){ diffuseColor.rgb*=.72+.5*vn(vec2(vL.z*14.+vL.x*14.,vL.y*1.3)); }
      else if(vK>2.5&&vK<3.5){ diffuseColor.rgb*=.75+.35*fbm(vL.zy*1.7+vI.xz); }
      else if(vK>1.5&&vK<2.5){ diffuseColor.rgb=vec3(.10,.085,.10); }`,
    fnormal: `if(vK>.5&&vK<1.5){ float c=fract(vUv2.x/.30)-.5; vec3 t=normalize((viewMatrix*vec4(0.,0.,1.,0.)).xyz); normal=normalize(normal+t*c*1.5*smoothstep(.55,.18,fwidth(vUv2.x/.30))*sign(vL.x+3.35)*sign(vL.x+3.35)); }`,
    femis: `
      float lt=litAt(vI);
      vec3 lsum=vec3(0.); for(int k=0;k<2;k++){ vec3 lp=vec3(1.15,2.12,k==0?1.35:-1.35)-vL; float d2=dot(lp,lp); lsum+=max(dot(normalize(lp),vN2)*.7+.3,0.)/(1.+d2*1.15); }
      totalEmissiveRadiance+=diffuseColor.rgb*uWarm*lsum.x*lt*5.0;
      if(vK>1.5&&vK<2.5){ vec2 g=abs(fract(vUv2)-.5); float bar=max(smoothstep(.44,.47,g.x),smoothstep(.45,.475,g.y)*.8); float on=step(.34,wid);
        vec3 paper=mix(vec3(1.0,.46,.14),vec3(1.0,.72,.36),wid)*(.55+.5*vn(vL.zy*2.+vI.xz)); totalEmissiveRadiance+=paper*TINT*(1.-bar)*on*lt*(.7+.6*wid); }
      if(vK>3.5&&vK<4.5) totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.6,.3)*lt*1.6;` });
}
// --- paper lanterns
function lanternGeo(seg, rib) {
  const pts = [], R = .235, H = .62; pts.push(new THREE.Vector2(.001, -H / 2 - .035), new THREE.Vector2(.125, -H / 2 - .035), new THREE.Vector2(.13, -H / 2 + .02));
  for (let i = 0; i <= rib; i++) { const t = i / rib, y = (-H / 2 + .02) + (H - .04) * t, e = Math.pow(Math.sin(Math.PI * (.12 + .76 * t)), .62); pts.push(new THREE.Vector2(R * e * (i % 2 ? 1 : .955), y)); }
  pts.push(new THREE.Vector2(.13, H / 2 - .02), new THREE.Vector2(.125, H / 2 + .035), new THREE.Vector2(.001, H / 2 + .035)); return new THREE.LatheGeometry(pts, seg);
}
let CREST = null;
function crest() {      // one brushed character on white paper lanterns
  if (CREST) return CREST; const c = document.createElement('canvas'); c.width = 512; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 256); x.fillStyle = '#fff'; x.font = '150px "Yuji Boku"'; x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const k of [128, 384]) x.fillText('灯', k, 132); CREST = new THREE.CanvasTexture(c); CREST.wrapS = THREE.RepeatWrapping; return CREST;
}
export function lanternMaterial() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  return patch(m, { key: 'lantern', uniforms: { tCrest: { value: crest() } }, vpars: 'attribute vec4 li; varying vec4 vLi; varying vec3 vL; varying vec3 vI; varying vec3 vNw; varying vec2 vUv2;',
    vmain: 'vLi=li; vL=position; vUv2=uv; vI=instanceMatrix[3].xyz; vNw=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);', fpars: 'varying vec4 vLi; varying vec3 vL; varying vec3 vI; varying vec3 vNw; varying vec2 vUv2; uniform sampler2D tCrest;',
    fcolor: 'float cap=step(.292,abs(vL.y)); vec3 pap=mix(vec3(.62,.075,.045),vec3(.80,.70,.55),step(.5,vLi.y)); diffuseColor.rgb=mix(pap,vec3(.045,.035,.05),cap);',
    femis: `float lt=litAt(vI)*vLi.x*(1.+.10*sin(uT*9.+vLi.z*40.)*sin(uT*5.3+vLi.z*17.)); vec3 V=normalize(cameraPosition-vW); float f=max(dot(V,vNw),0.);
      float core=pow(f,1.6)*(1.-smoothstep(.0,.34,abs(vL.y+.05))); float rib=.86+.14*sin(vL.y*120.);
      vec3 red=mix(vec3(.95,.10,.03),vec3(1.5,.62,.16),core), wh=mix(vec3(1.0,.52,.18),vec3(1.6,1.05,.52),core); vec3 e=mix(red,wh,step(.5,vLi.y))*rib;
      float ink=texture2D(tCrest,vec2(vUv2.x*2.+.25,clamp(vL.y/.62+.5,0.,1.))).r*step(.5,vLi.y); e*=1.-.86*ink; diffuseColor.rgb*=1.-.8*ink;
      totalEmissiveRadiance+=e*TINT*(1.-cap)*lt*2.1;` });
}
// soft glow around each lantern
export function haloMaterial() {
  return new THREE.ShaderMaterial({ uniforms: { ...U, uSize: { value: 1 }, uGain: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec4 li; varying vec2 vQ; varying float vA; varying vec3 vC; uniform float uSize,uGain; uniform vec4 uFog; ${LITFN}
      void main(){ vec3 c=(modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz; float lt=litAt(c)*li.x; vec4 mv=viewMatrix*vec4(c,1.); mv.xyz+=normalize(-mv.xyz)*.32; float s=1.55*uSize*(length(instanceMatrix[0].xyz));
        mv.xy+=position.xy*s; vQ=position.xy; vC=mix(vec3(1.,.22,.07),vec3(1.,.55,.22),step(.5,li.y))*TINT; vA=lt*uGain*exp(-length(mv.xyz)*uFog.x*.7); gl_Position=projectionMatrix*mv; if(lt<.002) gl_Position=vec4(2.,2.,2.,1.); }`,
    fragmentShader: `varying vec2 vQ; varying float vA; varying vec3 vC; void main(){ float r=length(vQ); float g=pow(max(1.-r,0.),2.6)*.34+pow(max(1.-r*2.6,0.),2.)*.3; gl_FragColor=vec4(vC*g*vA,1.); }` });
}
export class Lanterns {
  constructor(list, seg = 18, rib = 12) {      // list: {x,y,z,s,w(hite),tilt}
    const n = list.length, g = lanternGeo(seg, rib), q = new THREE.PlaneGeometry(2, 2); this.list = list; const li = new Float32Array(n * 4);
    list.forEach((l, i) => li.set([l.on ?? 1, l.w ? 1 : 0, rnd(), 0], i * 4)); this.li = new THREE.InstancedBufferAttribute(li, 4); g.setAttribute('li', this.li); q.setAttribute('li', this.li);
    this.mesh = new THREE.InstancedMesh(g, lanternMaterial(), n); this.halo = new THREE.InstancedMesh(q, haloMaterial(), n); this.mesh.frustumCulled = this.halo.frustumCulled = false; this.halo.renderOrder = 5; this.sway(0, 0);
  }
  sway(t, w) { const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), o = new THREE.Vector3();
    this.list.forEach((l, i) => { const a = Math.sin(t * 1.7 + l.z * .7 + l.x) * w + Math.sin(t * 2.9 + l.z) * w * .4; e.set(Math.sin(t * 1.3 + l.z) * w * .5, (l.r || 0), a); q.setFromEuler(e); s.setScalar(l.s || 1); o.set(0, -.36 * (l.s || 1), 0).applyQuaternion(q); p.set(l.x + o.x, l.y + .36 * (l.s || 1) + o.y, l.z + o.z); m.compose(p, q, s); this.mesh.setMatrixAt(i, m); this.halo.setMatrixAt(i, m); });
    this.mesh.instanceMatrix.needsUpdate = this.halo.instanceMatrix.needsUpdate = true; }
}
// --- wet stone street with mirror
export function groundMaterial(refl) {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff });
  return patch(m, { key: 'ground', uniforms: { tRef: refl.tex, uRefM: refl.mat, uWet: refl.wet, uSnow: refl.snow }, vpars: 'uniform mat4 uRefM; varying vec4 vRf;', vmain: 'vRf=uRefM*vec4(vW,1.);', fpars: 'uniform sampler2D tRef; uniform float uWet,uSnow; varying vec4 vRf; vec2 gN=vec2(0.); float gSl=0.,gPud=0.;',
    fcolor: `
      float sx=mod(vW.x+${(PER / 2).toFixed(2)},${PER.toFixed(2)})-${(PER / 2).toFixed(2)}; float st=1.-smoothstep(3.55,3.7,abs(sx));
      float rowi=floor(vW.z/.62), off=h11(rowi)*.9; vec2 cell=vec2(floor((sx+off)/.98),rowi), f=vec2(fract((sx+off)/.98),fract(vW.z/.62)); vec2 e=min(f,1.-f)*vec2(.98,.62);
      float gap=smoothstep(.0,.035,min(e.x,e.y)-.006*vn(vW.xz*9.)); float tone=h12(cell+3.); vec2 tl=h22(cell)-.5; float gr=fbm(vW.xz*3.3);
      vec3 stone=mix(vec3(.13,.135,.17),vec3(.22,.21,.24),tone)*(.7+.6*gr); vec3 earth=vec3(.06,.055,.06);
      gPud=smoothstep(.46,.62,fbm(vW.xz*.42+4.)); gN=tl*.05*(1.-gPud)+(vec2(vn(vW.xz*7.),vn(vW.xz*7.+31.))-.5)*.05*(1.-.7*gPud); gSl=st*gap;
      diffuseColor.rgb=mix(earth,mix(vec3(.03),stone,gap),st)*(1.-.35*gPud*uWet);
      float sn=smoothstep(.75,.35,fbm(vW.xz*1.3+9.)+.3*gap-.0)*uSnow; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.66,.85),clamp(sn+uSnow*.35,0.,1.));`,
    femis: `{ float sx=mod(vW.x+${(PER / 2).toFixed(2)},${PER.toFixed(2)})-${(PER / 2).toFixed(2)}; float lt=litAt(vW); float zz=vW.z/2.7*6.28318; float gl=0.;
      for(int k=0;k<2;k++){ float s=k==0?1.:-1.; float d=sx-s*2.6; gl+=exp(-d*d*.55)*(.75+.25*cos(zz)); } gl+=.22; totalEmissiveRadiance+=diffuseColor.rgb*uWarm*gl*lt*1.5; }`,
    fend: `{ vec3 V=normalize(cameraPosition-vW); float fr=.06+.94*pow(1.-max(V.y,0.),4.); vec2 uv=vRf.xy/vRf.w; vec2 dv=gN*(.8+1.4*(1.-gPud)); vec3 r=vec3(0.); float w=0.; float sp=mix(.030,.006,gPud);
        for(int i=0;i<6;i++){ float a=(float(i)-2.5)/2.5; float k=1.-.5*abs(a); vec2 q=uv+dv+vec2((h12(gl_FragCoord.xy+float(i)*7.)-.5)*sp*.5,a*sp); r+=min(texture2D(tRef,q).rgb,vec3(6.))*k; w+=k; } r/=w;
        float amt=uWet*fr*mix(.38,1.,gPud)*(.35+.65*gSl); outgoingLight=outgoingLight*(1.-.55*amt)+r*amt*1.15; }` });
}
// --- sky
export function skyMesh() {
  const u = { ...U, uTop: { value: new THREE.Color(.010, .014, .050) }, uMid: { value: new THREE.Color(.035, .05, .15) }, uHor: { value: new THREE.Color(.10, .10, .24) }, uMoonS: { value: .16 }, uMoonB: { value: 1 }, uMoonC: { value: new THREE.Color(1, .93, .74) }, uCloud: { value: .6 }, uStars: { value: 1 } };
  const m = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 uTop,uMid,uHor,uMoon,uMoonC; uniform float uMoonS,uMoonB,uCloud,uStars,uT; ${NOISE}
      void main(){ vec3 d=normalize(vD); float y=max(d.y,-.05); vec3 c=mix(uHor,uMid,smoothstep(-.02,.22,y)); c=mix(c,uTop,smoothstep(.18,.8,y));
        vec2 sp=vec2(atan(d.x,-d.z)*60.,d.y*70.); vec2 id=floor(sp); vec2 o=h22(id); float s=h12(id+7.); float tw=.6+.4*sin(uT*(2.+3.*o.x)+s*40.); c+=uStars*step(.80,s)*pow(max(1.-length(fract(sp)-.15-.7*o)*(5.+10.*o.y),0.),2.)*tw*vec3(.8,.9,1.2)*smoothstep(.02,.3,d.y)*1.3;
        float ang=acos(clamp(dot(d,uMoon),-1.,1.)); vec3 r=normalize(cross(vec3(0.,1.,0.),uMoon)), up=cross(uMoon,r); vec2 mp=vec2(dot(d,r),dot(d,up))/sin(uMoonS); float in_=smoothstep(1.,.985,length(mp));
        float mar=fbm(mp*2.1+3.)*.6+fbm(mp*5.+9.)*.4; vec3 mc=uMoonC*(1.25-.62*smoothstep(.42,.62,mar))*(1.-.25*dot(mp,mp)); c=mix(c,mc*uMoonB*.92,in_*step(0.,dot(d,uMoon)));
        float hal=exp(-max(ang-uMoonS,0.)*5.5); c+=uMoonC*vec3(.75,.85,1.1)*(hal*.10+exp(-max(ang-uMoonS,0.)*22.)*.22)*uMoonB*(1.-in_);
        vec2 cp=d.xz/max(d.y+.18,.05); float cl=fbm(cp*1.1+vec2(uT*.035,0.)); cl=cl*.65+.35*fbm(cp*3.1-vec2(uT*.05,uT*.02)); float k=smoothstep(.70-.38*uCloud,.92-.30*uCloud,cl)*smoothstep(-.02,.1,d.y);
        vec3 cc=mix(uHor*1.05,uMoonC*vec3(.62,.72,1.)*.52*uMoonB,hal*.8*(1.-.6*k)); c=mix(c,cc,k*.86*min(uCloud*1.6,1.)); gl_FragColor=vec4(c,1.); }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), m); s.frustumCulled = false; s.renderOrder = -10; return s;
}
// --- the town
export function buildTown(o = {}) {
  const grp = new THREE.Group(), geos = [0, 1, 2, 3].map(house), mat = houseMaterial(), rows = o.streets ?? 2, z0 = o.z0 ?? -118, z1 = o.z1 ?? 54, insts = [[], [], [], []], near = [], far = []; const hooks = [];
  for (let s = -rows; s <= rows; s++) for (const side of [-1, 1]) for (let k = Math.ceil(z0 / HZ); k * HZ <= z1; k++) {
    const v = variant(s * 2 + (side > 0 ? 1 : 0), k), x = s * PER + side * FRONT, z = k * HZ, rot = side < 0 ? 0 : Math.PI; insts[v].push([x, z, rot]);
    if (o.skip && o.skip(s, side, k)) { insts[v].pop(); continue; }
    for (const q of [-1.35, 1.35]) { const l = { x: x - side * 1.18, y: 1.98, z: z + q, s: .92, w: (k + (q > 0)) % 3 === 0, r: rnd() * 6 }; (s === 0 && z > -60 ? near : far).push(l); }
  }
  insts.forEach((L, v) => { if (!L.length) return; const im = new THREE.InstancedMesh(geos[v], mat, L.length); const m = new THREE.Matrix4(); L.forEach(([x, z, r], i) => { m.makeRotationY(r).setPosition(x, 0, z); im.setMatrixAt(i, m); }); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; grp.add(im); });
  const ropes = []; if (o.strings !== false) for (let z = z1 - 8; z > -62; z -= 10.8) { const pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12 * 2 - 1; pts.push(new THREE.Vector3(u * 3.6, 4.75 + .85 * u * u, z)); } ropes.push(pts); for (const u of [-.72, -.36, 0, .36, .72]) near.push({ x: u * 3.6, y: 4.75 + .85 * u * u - .34, z, s: .86, w: (Math.round(u * 3) + 9) % 2 === 0, r: rnd() * 6 }); }
  const wire = patch(new THREE.MeshLambertMaterial({ color: 0x15121a }), { key: 'plain' }); for (const p of ropes) grp.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 12, .018, 4), wire));
  const L = new Lanterns(near, 18, 12); grp.add(L.mesh, L.halo); let F = null; if (far.length) { F = new Lanterns(far, 7, 4); grp.add(F.mesh, F.halo); }
  return { grp, near: L, far: F, mat };
}
// shrine gate at the end of the street
export function torii(s = 1, col = '#a8281e') {
  const g = new GB(), b = '#5a4652', H = 6.2; for (const x of [-2.7, 2.7]) { for (let i = 0; i < 12; i++) { const a0 = i / 12 * 6.2832, a1 = (i + 1) / 12 * 6.2832, r0 = .34, r1 = .29; g.quad([x + r0 * Math.cos(a1), .0, r0 * Math.sin(a1)], [x + r0 * Math.cos(a0), .0, r0 * Math.sin(a0)], [x * .965 + r1 * Math.cos(a0), H, r1 * Math.sin(a0)], [x * .965 + r1 * Math.cos(a1), H, r1 * Math.sin(a1)], col, 3); } g.box(x, .35, 0, .95, .7, .95, b); }
  g.box(0, 4.75, 0, 6.5, .42, .34, col, 3); g.box(0, 5.35, 0, .7, .85, .2, b);
  for (let i = -6; i < 6; i++) { const y = u => 6.35 + .55 * Math.pow(Math.abs(u) / 6, 2.4), x0 = i * .72, x1 = (i + 1) * .72, a = y(i), c = y(i + 1); g.quad([x0, a - .22, .3], [x1, c - .22, .3], [x1, c + .16, .3], [x0, a + .16, .3], col, 3); g.quad([x1, c - .22, -.3], [x0, a - .22, -.3], [x0, a + .16, -.3], [x1, c + .16, -.3], col, 3);
    g.quad([x0, a - .22, -.3], [x1, c - .22, -.3], [x1, c - .22, .3], [x0, a - .22, .3], col, 3); g.quad([x0, a + .16, .42], [x1, c + .16, .42], [x1, c + .42, .5], [x0, a + .42, .5], b); g.quad([x1, c + .16, -.42], [x0, a + .16, -.42], [x0, a + .42, -.5], [x1, c + .42, -.5], b); g.quad([x0, a + .42, .5], [x1, c + .42, .5], [x1, c + .42, -.5], [x0, a + .42, -.5], '#39415a'); g.quad([x0, a + .16, -.42], [x1, c + .16, -.42], [x1, c + .16, .42], [x0, a + .16, .42], b); }
  const geo = g.geo(); geo.scale(s, s, s); const m = new THREE.Mesh(geo, houseMaterial()); m.castShadow = true; return m;
}
export function pagoda(s = 1) {
  const g = new GB(); let y = 0; for (let k = 0; k < 5; k++) { const w = 5.6 - k * .62, h = 2.5 - k * .16; g.box(0, y + h / 2, 0, w * .62, h, w * .62, '#5a2a26'); const R = w * .98;
    for (let q = 0; q < 4; q++) { const c = Math.cos(q * Math.PI / 2), n = Math.sin(q * Math.PI / 2), P = (a, b2, y2) => [a * c - b2 * n, y2, a * n + b2 * c]; const i = w * .3; g.quad(P(R, R, y + h - .15), P(-R, R, y + h - .15), P(-i, i, y + h + .95), P(i, i, y + h + .95), TILE, 1, [0, 0, R * 2, 2]); g.quad(P(-R, R, y + h - .3), P(R, R, y + h - .3), P(i, i, y + h + .5), P(-i, i, y + h + .5), '#2a201e'); g.quad(P(-R, R, y + h - .3), P(-R, R, y + h - .15), P(R, R, y + h - .15), P(R, R, y + h - .3), '#58617e');
      g.quad(P(.8, w * .312, y + .5), P(-.8, w * .312, y + .5), P(-.8, w * .312, y + 1.7), P(.8, w * .312, y + 1.7), '#fff', 2, [0, 0, 3, 2]); }
    y += h + .35; } g.box(0, y + 1.8, 0, .16, 4, .16, '#6a5a3a'); for (let i = 0; i < 6; i++) g.box(0, y + 1 + i * .42, 0, .7 - i * .06, .08, .7 - i * .06, '#8a7440');
  const geo = g.geo(); geo.scale(s, s, s); const mt = houseMaterial(); mt.side = THREE.DoubleSide; const m = new THREE.Mesh(geo, mt); m.castShadow = true; return m;
}
export function mountains() {
  const m = new THREE.ShaderMaterial({ uniforms: U, side: THREE.DoubleSide, vertexShader: 'varying vec3 vW; void main(){ vW=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }', fragmentShader: `varying vec3 vW; uniform vec3 uFogCol,uFogCol2; void main(){ gl_FragColor=vec4(mix(uFogCol*.55,uFogCol*1.6+uFogCol2*.25,exp(-max(vW.y,0.)*.045)),1.); }` });
  const g = new THREE.Group(); for (let L = 0; L < 2; L++) { const s = new THREE.BufferGeometry(), p = [], ix = [], R = 210 - L * 45; for (let i = 0; i <= 160; i++) { const a = i / 160 * 6.2832, h = (L ? 13 : 26) * (.45 + .55 * Math.abs(Math.sin(a * 3.1 + L * 2) * .6 + Math.sin(a * 7.3 + 1 + L) * .3 + Math.sin(a * 17 + L) * .1)); p.push(Math.cos(a) * R, -3, Math.sin(a) * R, Math.cos(a) * R, h, Math.sin(a) * R); if (i < 160) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } s.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); s.setIndex(ix); const q = new THREE.Mesh(s, m); q.frustumCulled = false; g.add(q); } return g;
}
