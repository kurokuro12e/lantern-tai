import { World, Engine, loadBodies, FPS } from './world.js'; import { CUTS } from './film.js';
const Q = new URLSearchParams(location.search), W = +(Q.get('w') || 540), H = +(Q.get('h') || Math.round(W * 16 / 9)); let G, cur = null, idx = -1, fr = 0;
const sleep = () => new Promise(r => setTimeout(r));
window.boot = async () => {
  const cv = document.getElementById('c'); cv.width = W; cv.height = H; const E = window.E = new Engine(W, H, cv);
  const txt = '灯せランタン隊ヨイヅキドンベエサラテンジガンテツヒサメりが消えるとおばけ出町のを守九尾の月影腹太鼓水皿薬師羽風天狗荒縄氷梅御前力合わて、「」！銀盾河童'; for (const f of ['Yuji Boku', 'Reggae One', 'Dela Gothic One']) await document.fonts.load(`100px "${f}"`, txt); await document.fonts.load('800 100px "Shippori Mincho B1"', txt);
  await loadBodies(); G = window.G = new World(E); return CUTS.map(c => [c.id, c.a, c.b, c.b - c.a > 500 ? [] : Array.from({ length: c.b - c.a + 1 }, (_, i) => c.time ? c.time(i) : i / 30)]);
};
// goes to a film frame, simulating the cut from its start, and draws it
function goto_(f, draw) {
  const i = CUTS.findIndex(c => f >= c.a && f < c.b); if (i < 0) throw new Error('no cut at ' + f); const c = CUTS[i];
  if (idx !== i || f < fr || window.FRESH) { if (cur) cur.end(); cur = new c.S(G, c.o); idx = i; fr = c.a - 1; E.prevVP = null; }
  while (fr < f) { fr++; const T = c.time || (i => i / FPS), t0 = T(fr - c.a), D = fr === c.a ? 1e-4 : t0 - T(fr - 1 - c.a), n = draw && fr === f ? (cur.sub ? cur.sub(t0) : 1) : 1;
    if (fr === f && draw) { const subs = [], sh = .55; for (let k = 0; k < n; k++) subs.push(() => { if (n === 1) return cur.tick(D); if (k === 0) cur.tick(fr === c.a ? 1e-4 : (1 - sh) * D); else cur.tick(sh * (fr === c.a ? T(1) - t0 : D) / (n - 1)); }); if (fr === c.a) E.prevVP = null; E.frame(G.sc, G.cam, { look: cur.look, subs, overlay: G.ov, ocam: G.ocam, hide: [G.ground, cur.pa.mesh, ...(cur.water ? [cur.water] : [])], wet: G.ground.visible || !!cur.water, seed: fr * .137 }); }
    else { cur.tick(D); if (fr === f - 1) { G.cam.updateMatrixWorld(); E.prevVP = G.cam.projectionMatrix.clone().multiply(G.cam.matrixWorldInverse); } } }
}
import { Lab } from './lab.js'; CUTS.push({ id: 'lab', a: 100000, b: 100600, S: Lab });
window.DBG = { get G() { return G; }, CUTS, get cur() { return cur; } };
window.still = f => { const t = performance.now(); goto_(f, true); const g = E.r.getContext(), px = new Uint8Array(4); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return Math.round(performance.now() - t); };
window.film = async (a, b) => { const g = E.r.getContext(), buf = new Uint8Array(W * H * 4); for (let f = a; f < b; f++) { goto_(f, true); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, buf); await fetch('/frame?f=' + f, { method: 'POST', body: buf }); } };
