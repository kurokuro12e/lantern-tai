// the title lettering: our own drawn katakana (the dots of ン are little lanterns) and 隊 on a big paper lantern
import * as THREE from 'three';
const cat = (a, b, c, d, t) => .5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
function brush(pts) {      // pts [x, y, width]; returns a closed outline
  const P = [], n = pts.length, g = (i, k) => pts[Math.max(0, Math.min(n - 1, i))][k]; for (let i = 0; i < n - 1; i++) for (let q = 0; q < 14; q++) { const t = q / 14; P.push([0, 1, 2].map(k => cat(g(i - 1, k), g(i, k), g(i + 1, k), g(i + 2, k), t))); } P.push(pts[n - 1]);
  const L = [], R = []; P.forEach((p, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = p[2] / 2; L.push([p[0] - dy / l * w, p[1] + dx / l * w]); R.push([p[0] + dy / l * w, p[1] - dx / l * w]); }); return [...L, ...R.reverse()];
}
const G = {
  ラ: [[[46, 40, 30], [100, 33, 25], [158, 26, 36]], [[26, 90, 34], [98, 82, 27], [160, 74, 38], [150, 112, 34], [112, 160, 26], [62, 198, 7]]],
  ン: [[[34, 184, 44], [70, 172, 36], [120, 136, 29], [180, 58, 6]]],
  タ: [[[104, 4, 30], [78, 52, 27], [20, 112, 7]], [[74, 56, 26], [122, 50, 24], [168, 42, 34], [150, 96, 33], [108, 156, 26], [46, 202, 7]], [[66, 92, 12], [98, 112, 26], [134, 140, 32]]],
};
const poly = (x, p) => { x.beginPath(); p.forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q))); x.closePath(); };
function lantern(x, w, h, rot) { x.beginPath(); x.moveTo(-w * .28, -h / 2); x.bezierCurveTo(-w * .62, -h * .36, -w * .62, h * .36, -w * .28, h / 2); x.lineTo(w * .28, h / 2); x.bezierCurveTo(w * .62, h * .36, w * .62, -h * .36, w * .28, -h / 2); x.closePath(); }
function paperFill(x, y0, y1) { const g = x.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, '#fff7de'); g.addColorStop(.38, '#ffe9a8'); g.addColorStop(.62, '#ffc04a'); g.addColorStop(1, '#f2741c'); return g; }
export function letters(s, S = 270) {
  const pad = 70, k = S / 210, W = s.length * S + pad * 2, H = S + pad * 2, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.lineJoin = 'round';
  const glyph = f => [...s].forEach((ch, i) => { x.save(); x.translate(pad + i * S + S * .02, pad); x.scale(k, k); f(ch); x.restore(); });
  const layer = (lw, col) => glyph(ch => { x.strokeStyle = x.fillStyle = col; x.lineWidth = lw; for (const st of G[ch]) { poly(x, brush(st)); x.stroke(); x.fill(); } if (ch === 'ン') { x.save(); x.translate(50, 62); x.rotate(-.30); lantern(x, 58, 66); x.stroke(); x.fill(); x.fillRect(-19, -42, 38, 84); x.lineWidth = lw * .9; x.strokeRect(-17, -40, 34, 80); x.restore(); } });
  x.shadowColor = 'rgba(255,90,20,.85)'; x.shadowBlur = 46; layer(26, '#1c0812'); x.shadowBlur = 0; x.save(); x.translate(0, 9); layer(26, '#12050c'); x.restore(); layer(24, '#1c0812'); layer(11, '#c2321c');
  glyph(ch => { for (const st of G[ch]) { poly(x, brush(st)); x.fillStyle = paperFill(x, 0, 205); x.fill(); x.save(); x.clip(); x.strokeStyle = 'rgba(190,84,16,.20)'; x.lineWidth = 2; for (let y = 6; y < 210; y += 11) { x.beginPath(); x.moveTo(0, y); x.lineTo(210, y - 5); x.stroke(); } x.restore(); }
    if (ch === 'ン') { x.save(); x.translate(50, 62); x.rotate(-.30); lantern(x, 58, 66); const g = x.createRadialGradient(0, 4, 2, 0, 0, 38); g.addColorStop(0, '#fff2c0'); g.addColorStop(.45, '#ff9a3c'); g.addColorStop(1, '#d8261a'); x.fillStyle = g; x.fill(); x.save(); x.clip(); x.strokeStyle = 'rgba(110,10,10,.45)'; x.lineWidth = 2; for (let y = -28; y < 32; y += 8) { x.beginPath(); x.ellipse(0, y - 3, 36, 5, 0, 0, Math.PI); x.stroke(); } x.restore(); x.fillStyle = '#1c0812'; x.fillRect(-17, -40, 34, 9); x.fillRect(-17, 31, 34, 9); x.restore(); } });
  return mesh(c);
}
export function bigLantern(w = 380, h = 470) {
  const pad = 80, W = w + pad * 2, H = h + pad * 2, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); x.translate(W / 2, H / 2); x.lineJoin = 'round'; const b = h * .84;
  x.shadowColor = 'rgba(255,80,20,.9)'; x.shadowBlur = 70; x.fillStyle = x.strokeStyle = '#1c0812'; x.lineWidth = 26; lantern(x, w, b); x.stroke(); x.fill(); x.shadowBlur = 0;
  lantern(x, w, b); const g = x.createRadialGradient(0, h * .06, 10, 0, 0, w * .62); g.addColorStop(0, '#ff8a3a'); g.addColorStop(.4, '#ee3f22'); g.addColorStop(.8, '#b81518'); g.addColorStop(1, '#7c0c16'); x.fillStyle = g; x.fill(); x.save(); x.clip(); for (let y = -b / 2 + 8; y < b / 2; y += 23) { x.strokeStyle = 'rgba(80,4,14,.55)'; x.lineWidth = 3; x.beginPath(); x.ellipse(0, y - 12, w * .6, 16, 0, 0, Math.PI); x.stroke(); x.strokeStyle = 'rgba(255,170,90,.28)'; x.lineWidth = 2.5; x.beginPath(); x.ellipse(0, y - 9, w * .6, 16, 0, 0, Math.PI); x.stroke(); } x.restore();
  for (const s of [-1, 1]) { x.fillStyle = '#17070f'; x.fillRect(-w * .31, s * b / 2 - 20, w * .62, 40); x.fillStyle = '#d99a3a'; x.fillRect(-w * .31, s * b / 2 - 4 + s * 8, w * .62, 5); }
  x.font = `${w * .72}px "Reggae One"`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeStyle = '#1c0812'; x.lineWidth = 34; x.strokeText('隊', 0, 8); x.strokeStyle = '#fff'; x.lineWidth = 7; x.fillStyle = paperFill(x, -w * .36, w * .36); x.strokeStyle = x.fillStyle; x.strokeText('隊', 0, 6); x.fillText('隊', 0, 6);
  return mesh(c);
}
function mesh(c) { const t = new THREE.CanvasTexture(c); t.anisotropy = 4; const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, uniforms: { tM: { value: t }, uA: { value: 1 }, uGlow: { value: 0 }, uSh: { value: -1 } }, vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying vec2 vUv; uniform sampler2D tM; uniform float uA,uGlow,uSh; void main(){ vec4 c=texture2D(tM,vUv); c.rgb/=max(c.a,.001); float l=dot(c.rgb,vec3(.4,.5,.1)); float s=smoothstep(.10,0.,abs(vUv.x+vUv.y*.35-uSh))*smoothstep(.35,.7,l); c.rgb+=vec3(1.,.8,.5)*(uGlow*(.15+l)+s*.55); gl_FragColor=vec4(c.rgb,c.a*uA); }' });
  t.premultiplyAlpha = true; const q = new THREE.Mesh(new THREE.PlaneGeometry(c.width, c.height), m); q.u = m.uniforms; return q; }
