// renderer, mirror pass for the wet street, and the film look (depth blur, motion blur, bloom, grade)
import * as THREE from 'three';
import { NOISE } from './core.js';
const FS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
export class Engine {
  constructor(w, h, canvas) {
    this.w = w; this.h = h; const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); r.setPixelRatio(1); r.setSize(w, h, false);
    r.outputColorSpace = THREE.LinearSRGBColorSpace; r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.autoClear = false; r.info.autoReset = false;
    const HF = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }, rt = (a, b, o) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { ...HF, depthBuffer: false, ...o });
    this.main = rt(w, h, { depthBuffer: true, samples: 4 }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.a = rt(w, h); this.b = rt(w, h); this.half = rt(w / 2, h / 2); this.half2 = rt(w / 2, h / 2); this.acc = rt(w, h, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.bl = []; for (let i = 0; i < 6; i++) this.bl.push([rt(w >> (i + 1), h >> (i + 1)), rt(w >> (i + 1), h >> (i + 1))]);
    this.refl = { rt: rt(w * .4, h * .4, { depthBuffer: true }), tex: { value: null }, mat: { value: new THREE.Matrix4() }, wet: { value: 1 }, snow: { value: 0 } }; this.refl.tex.value = this.refl.rt.texture; this.vc = new THREE.PerspectiveCamera();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.oc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.qs = new THREE.Scene(); this.qs.add(this.quad);
    const M = (fs, u) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: FS, fragmentShader: 'varying vec2 vUv;\n' + fs, depthTest: false, depthWrite: false });
    const T = () => ({ value: null }), px = new THREE.Vector2(1 / w, 1 / h);
    this.mBlur = M(`uniform sampler2D tD,tC; uniform mat4 uInv,uPrev; uniform vec2 uPx; uniform float uAmt; ${NOISE}
      void main(){ float z=texture2D(tD,vUv).r; vec4 p=uInv*vec4(vUv*2.-1.,z*2.-1.,1.); p/=p.w; vec4 q=uPrev*p; vec2 v=(vUv-(q.xy/q.w*.5+.5))*uAmt; float l=length(v); v*=min(1.,.09/max(l,1e-5)); vec3 c=vec3(0.); float j=h12(gl_FragCoord.xy)-.5; if(l<.0012){ gl_FragColor=texture2D(tC,vUv); return; }
        for(int i=0;i<9;i++){ c+=texture2D(tC,clamp(vUv+v*((float(i)+j)/8.-.5),uPx,1.-uPx)).rgb; } gl_FragColor=vec4(c/9.,1.); }`, { tD: T(), tC: T(), uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uPx: { value: px }, uAmt: { value: .5 } });
    const LZ = 'uniform float uN,uF; float lz(float d){ return uN*uF/(uF-d*(uF-uN)); }';
    this.mCoc = M(`uniform sampler2D tC,tD; uniform float uFoc,uAp,uNear; ${LZ} void main(){ float z=lz(texture2D(tD,vUv).r); float c=(z-uFoc)/z*uAp; c=c<0.?c*uNear:c; gl_FragColor=vec4(min(texture2D(tC,vUv).rgb,vec3(14.)),clamp(c,-1.,1.)); }`, { tC: T(), tD: T(), uFoc: { value: 5 }, uAp: { value: 1 }, uNear: { value: 1 }, uN: { value: .1 }, uF: { value: 500 } });
    this.mDof = M(`uniform sampler2D tC; uniform vec2 uPx; uniform float uR; void main(){ vec4 c0=texture2D(tC,vUv); vec3 s=c0.rgb; float w=1.; float asp=uPx.x/uPx.y; 
        for(int i=1;i<34;i++){ float fi=float(i), a=fi*2.39996, r=sqrt(fi/33.)*uR; vec2 o=vec2(cos(a),sin(a))*r*vec2(1.,1./asp)*vec2(1.); vec4 t=texture2D(tC,vUv+o); float cr=(t.a<0.||t.a<=c0.a+.03)?abs(t.a):min(abs(t.a),abs(c0.a)); float k=smoothstep(r-.0018,r+.0018,cr*uR); k*=1.+dot(t.rgb,vec3(.18)); s+=t.rgb*k; w+=k; } gl_FragColor=vec4(s/w,clamp(max(abs(c0.a),(w-1.)/33.),0.,1.)); }`, { tC: T(), uPx: { value: new THREE.Vector2(2 / w, 2 / h) }, uR: { value: .03 } });
    this.mMix = M(`uniform sampler2D tC,tB,tK; void main(){ vec3 a=texture2D(tC,vUv).rgb; vec4 b=texture2D(tB,vUv); float k=texture2D(tK,vUv).a; gl_FragColor=vec4(mix(a,b.rgb,smoothstep(.04,.17,max(abs(k),k<0.?abs(k):0.)+.35*b.a*step(.12,b.a))),1.); }`, { tC: T(), tB: T(), tK: T() });
    this.mDown = M(`uniform sampler2D tC; uniform vec2 uPx; uniform float uTh; void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec3 c=min(texture2D(tC,vUv+vec2(x,y)*uPx).rgb,vec3(18.)); s+=c*(x==0?2.:1.)*(y==0?2.:1.); } s/=16.; if(uTh>0.){ float l=max(s.r,max(s.g,s.b)); s*=smoothstep(uTh*.55,uTh*1.8,l); } gl_FragColor=vec4(s,1.); }`, { tC: T(), uPx: { value: new THREE.Vector2() }, uTh: { value: 0 } });
    this.mUp = M(`uniform sampler2D tC,tL; uniform vec2 uPx; uniform float uK; void main(){ vec3 s=vec3(0.); for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) s+=texture2D(tL,vUv+vec2(x,y)*uPx).rgb*(x==0?2.:1.)*(y==0?2.:1.); gl_FragColor=vec4(texture2D(tC,vUv).rgb+s/16.*uK,1.); }`, { tC: T(), tL: T(), uPx: { value: new THREE.Vector2() }, uK: { value: .9 } });
    this.mAdd = M('uniform sampler2D tC; uniform float uK; void main(){ gl_FragColor=vec4(texture2D(tC,vUv).rgb*uK,1.); }', { tC: T(), uK: { value: 1 } }); this.mAdd.blending = THREE.CustomBlending; this.mAdd.blendSrc = this.mAdd.blendDst = THREE.OneFactor; this.mAdd.transparent = true;
    this.mFin = M(`uniform sampler2D tC,tB; uniform vec2 uPx; uniform float uBloom,uExp,uVig,uGrain,uCA,uT,uFade,uSat,uCon,uRad,uInk,uLines,uSeed,uInkT; uniform vec3 uLift,uGain,uFlash,uInkA,uInkB; uniform vec2 uC; ${NOISE}
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      vec3 smp(vec2 uv){ return texture2D(tC,uv).rgb+texture2D(tB,uv).rgb*uBloom; }
      void main(){ vec2 d=vUv-uC; float r2=dot((vUv-.5)*vec2(1.,1.35),(vUv-.5)*vec2(1.,1.35)); vec3 c;
        if(uRad>.0005){ c=vec3(0.); float j=h12(gl_FragCoord.xy+uSeed); for(int i=0;i<10;i++){ float k=1.-uRad*(float(i)+j)/10.*smoothstep(.02,.45,length(d)); c+=smp(uC+d*k); } c/=10.; } else { vec2 o=(vUv-.5)*uCA*(r2*2.+.15); c=vec3(smp(vUv+o).r,smp(vUv).g,smp(vUv-o).b); }
        c*=uExp; c=c*uGain; c=aces(c); c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.59,.11)); c=mix(vec3(l),c,uSat); c=(c-.5)*uCon+.5; c+=uLift*(1.-l);
        if(uLines>.001){ float a=atan(d.y*1.6,d.x)*38.; float n=vn(vec2(a,uSeed*3.))*.6+vn(vec2(a*3.1,uSeed*7.+4.))*.4; float m=smoothstep(.62-.12*uLines,.80,n)*smoothstep(.20,.62,length(d*vec2(1.,.8))); c=mix(c,vec3(1.,.97,.9),m*uLines); }
        c*=1.-uVig*smoothstep(.10,.62,r2); if(uInk>.001){ float t=smoothstep(uInkT,uInkT+.07,l+(vn(gl_FragCoord.xy*.02)-.5)*.08); c=mix(c,mix(uInkA,uInkB,t),uInk); }
        c+=uFlash; c+=(h12(gl_FragCoord.xy+fract(uSeed*.37)*977.)-.5)*uGrain; c*=uFade; gl_FragColor=vec4(clamp(c,0.,1.),1.); }`,
      { tC: T(), tB: T(), uPx: { value: px }, uBloom: { value: .5 }, uExp: { value: 1 }, uVig: { value: .45 }, uGrain: { value: .035 }, uCA: { value: .004 }, uT: { value: 0 }, uFade: { value: 1 }, uSat: { value: 1.08 }, uCon: { value: 1.05 }, uRad: { value: 0 }, uInk: { value: 0 }, uInkT: { value: .3 }, uLines: { value: 0 }, uSeed: { value: 0 }, uLift: { value: new THREE.Color(0, 0, 0) }, uGain: { value: new THREE.Color(1, 1, 1) }, uFlash: { value: new THREE.Color(0, 0, 0) }, uInkA: { value: new THREE.Color(.04, .02, .05) }, uInkB: { value: new THREE.Color(.96, .93, .86) }, uC: { value: new THREE.Vector2(.5, .5) } });
    this.look = {}; this.prevVP = null;
  }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.qs, this.oc); }
  mirror(scene, cam, hide) {       // the street is y = 0
    const v = this.vc, vp = new THREE.Vector3(0, 0, 0), cp = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), n = new THREE.Vector3(0, 1, 0); if (cp.y < .02) return;
    const rot = new THREE.Matrix4().extractRotation(cam.matrixWorld), look = new THREE.Vector3(0, 0, -1).applyMatrix4(rot).add(cp), view = vp.clone().sub(cp).reflect(n).negate().add(vp), tg = vp.clone().sub(look).reflect(n).negate().add(vp);
    v.position.copy(view); v.up.set(0, 1, 0).applyMatrix4(rot).reflect(n); v.lookAt(tg); v.near = cam.near; v.far = cam.far; v.updateMatrixWorld(); v.projectionMatrix.copy(cam.projectionMatrix);
    this.refl.mat.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, vp).applyMatrix4(v.matrixWorldInverse), cl = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = v.projectionMatrix, e = P.elements, q = new THREE.Vector4((Math.sign(cl.x) + e[8]) / e[0], (Math.sign(cl.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cl.multiplyScalar(2 / cl.dot(q)); e[2] = cl.x; e[6] = cl.y; e[10] = cl.z + 1 - .003; e[14] = cl.w;
    const was = hide.map(o => o.visible); hide.forEach(o => o.visible = false); const au = this.r.shadowMap.autoUpdate; this.r.shadowMap.autoUpdate = false; this.r.setRenderTarget(this.refl.rt); this.r.setClearColor(0x05060f, 1); this.r.clear(); this.r.render(scene, v); this.r.shadowMap.autoUpdate = au; hide.forEach((o, i) => o.visible = was[i]);
  }
  // one picture from subs = [fn that poses the scene] (more than one gives true motion blur); overlay is drawn on top, unblurred
  frame(scene, cam, o) {
    const r = this.r, L = o.look, subs = o.subs || [null]; r.info.reset(); let src;
    if (subs.length > 1) { r.setRenderTarget(this.acc); r.setClearColor(0, 1); r.clear(); }
    let q = 0; for (const s of subs) { if (s) s(); cam.updateMatrixWorld(); r.shadowMap.autoUpdate = q++ === 0; if (q === 1 && o.wet !== false && this.refl.wet.value > .01) this.mirror(scene, cam, o.hide || []); r.setRenderTarget(this.main); r.setClearColor(0x05060f, 1); r.clear(); r.render(scene, cam);
      if (subs.length > 1) { this.mAdd.uniforms.tC.value = this.main.texture; this.mAdd.uniforms.uK.value = 1 / subs.length; this.pass(this.mAdd, this.acc); } }
    r.shadowMap.autoUpdate = true; src = subs.length > 1 ? this.acc.texture : this.main.texture;
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), D = this.main.depthTexture;
    { const u = this.mBlur.uniforms; u.tD.value = D; u.tC.value = src; u.uInv.value.copy(vp).invert(); u.uPrev.value.copy(this.prevVP || vp); u.uAmt.value = L.mblur ?? (subs.length > 1 ? 0 : .55); this.pass(this.mBlur, this.a); src = this.a.texture; this.prevVP = vp; }
    if ((L.dof ?? 0) > 0) { let u = this.mCoc.uniforms; u.tC.value = src; u.tD.value = D; u.uFoc.value = L.focus ?? 5; u.uAp.value = L.dof; u.uNear.value = L.near ?? 1; u.uN.value = cam.near; u.uF.value = cam.far; this.pass(this.mCoc, this.half); u = this.mDof.uniforms; u.tC.value = this.half.texture; u.uR.value = L.bokeh ?? .03; this.pass(this.mDof, this.half2); u = this.mMix.uniforms; u.tC.value = src; u.tB.value = this.half2.texture; u.tK.value = this.half.texture; this.pass(this.mMix, this.b); src = this.b.texture; }
    let p = src, pw = this.w, ph = this.h; this.bl.forEach(([d], i) => { const u = this.mDown.uniforms; u.tC.value = p; u.uPx.value.set(1 / pw, 1 / ph); u.uTh.value = i ? 0 : (L.thresh ?? .8); this.pass(this.mDown, d); p = d.texture; pw = d.width; ph = d.height; });
    for (let i = this.bl.length - 2; i >= 0; i--) { const u = this.mUp.uniforms, lo = i === this.bl.length - 2 ? this.bl[i + 1][0] : this.bl[i + 1][1]; u.tC.value = this.bl[i][0].texture; u.tL.value = lo.texture; u.uPx.value.set(1 / lo.width, 1 / lo.height); this.pass(this.mUp, this.bl[i][1]); }
    const f = this.mFin.uniforms, set = (k, v) => { if (f[k].value && f[k].value.set && !(typeof v === 'number')) f[k].value.set(...v); else f[k].value = v; }; f.tC.value = src; f.tB.value = this.bl[0][1].texture;
    const def = { uBloom: .20, uExp: 1.0, uVig: .45, uGrain: .03, uCA: .004, uFade: 1, uSat: 1.1, uCon: 1.06, uRad: 0, uInk: 0, uInkT: .3, uLines: 0, uSeed: o.seed || 0, uLift: [0, 0, .012], uGain: [1, 1, 1], uFlash: [0, 0, 0], uInkA: [.04, .02, .05], uInkB: [.96, .93, .86], uC: [.5, .5] }; for (const k in def) set(k, L[k] ?? def[k]);
    this.pass(this.mFin, null); if (o.overlay) { r.setRenderTarget(null); r.clearDepth(); r.render(o.overlay, o.ocam); }
  }
}
