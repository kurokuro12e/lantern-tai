// shared uniforms, noise, and the helper that every lit material goes through (fog, mist, lantern light)
import * as THREE from 'three';
export const U = {
  uT: { value: 0 },
  uFogCol: { value: new THREE.Color(0.030, 0.040, 0.095) }, uFogCol2: { value: new THREE.Color(0.10, 0.12, 0.26) },
  uFog: { value: new THREE.Vector4(0.012, 0.0, 1.2, 0) },          // distance density, ground mist strength, mist height
  uMoon: { value: new THREE.Vector3(0.1, 0.35, -1).normalize() },
  uLit: { value: new THREE.Vector4(0, 0, 1.5, 1) },                // mode (0 all, 1 along z, 2 from a point), front, softness, level
  uLitC: { value: new THREE.Vector3() }, uLitS: { value: new THREE.Vector4(1, 0, 0, 0) },   // direction sign, base level, step, flicker
  uWarm: { value: new THREE.Color(1.0, 0.50, 0.17) },
};
export const NOISE = `
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 h22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.3;a*=.5;}return s;}
`;
export const LITFN = `
uniform vec4 uLit,uLitS; uniform vec3 uLitC,uWarm; uniform float uT;
#define TINT (uWarm/vec3(1.,.5,.17))
float litAt(vec3 p){
  float d = uLit.x<1.5 ? p.z*uLitS.x : length(p.xz-uLitC.xz); if(uLitS.z>0.) d=floor(d/uLitS.z)*uLitS.z;
  float k = uLit.x<.5 ? 1. : smoothstep(uLit.y+uLit.z,uLit.y-uLit.z,d);
  float over = uLit.x<.5 ? 0. : exp(-pow((d-uLit.y+uLit.z*1.4)/(uLit.z*1.2),2.))*uLitS.w;   // a flare just behind the moving edge
  return max(uLitS.y,k*uLit.w*(1.+over)); }
`;
export const FOGFN = `
uniform vec3 uFogCol,uFogCol2,uMoon; uniform vec4 uFog;
vec3 foggy(vec3 c, vec3 w){
  vec3 v=w-cameraPosition; float d=length(v); vec3 r=v/max(d,1e-3);
  float f=1.-exp(-d*uFog.x*(.6+.8*exp(-max(w.y,0.)*.12)));
  float m=uFog.y*exp(-max(w.y,0.)/uFog.z)*(1.-exp(-d*.11));
  vec3 fc=mix(uFogCol,uFogCol2,pow(max(dot(r,uMoon),0.),4.));
  return mix(c,fc,clamp(f+m*(1.-f),0.,1.)); }
`;
// adds world position, fog and extra code to a built-in material
export function patch(mat, o = {}) {
  mat.fog = false; const key = o.key || 'p' + (patch.n = (patch.n || 0) + 1);
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    s.vertexShader = `varying vec3 vW; ${o.vpars || ''}\n` + s.vertexShader
      .replace('#include <project_vertex>', `#include <project_vertex>\n vW=(inverse(viewMatrix)*mvPosition).xyz; ${o.vmain || ''}`);
    if (o.vbegin) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vbegin}`);
    s.fragmentShader = `varying vec3 vW; ${NOISE} ${LITFN} ${FOGFN} ${o.fpars || ''}\n` + s.fragmentShader
      .replace('#include <opaque_fragment>', `${o.fend || ''}\n outgoingLight=foggy(outgoingLight,vW);\n#include <opaque_fragment>`);
    if (o.fcolor) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${o.fcolor}`);
    if (o.fnormal) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.fnormal}`);
    if (o.femis) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.femis}`);
  };
  return mat;
}
