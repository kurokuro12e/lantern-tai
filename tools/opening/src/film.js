import * as A from './shots_a.js'; import * as B from './shots_b.js'; import * as C from './shots_c.js';
// 75 beats a minute, three beats a bar: 1 bar = 72 frames = 2.4 s. [id, frames, shot, rate or [[frame, shot time], ...]]
const PLAN = [
  ['s1', 108, A.S1, 3.2 / 3.6], ['s2', 108, A.S2, [[0, 0], [60, 2], [108, 3.2]]], ['s3a', 72, A.S3a, .47], ['s3b', 72, A.S3b, .55], ['s3c', 72, A.S3c, [[0, 0], [24, .4], [72, 1.36]]],
  ['s4a', 72, A.S4a, 1.6 / 2.4], ['s4b', 144, A.S4b, [[0, 0], [72, .8], [144, 1.9]]],
  ['fox1', 72, B.Fox1, .56], ['foxl', 72, B.FoxL, .42], ['fox2', 72, B.Fox2, .7],
  ['don1', 72, B.Don1, [[0, 0], [24, .62], [72, 1.7]]], ['don2', 72, B.Don2, .5], ['sara1', 72, B.Sara1, 2 / 3], ['sara2', 72, B.Sara2, .7], ['ten1', 72, B.Ten1, .7], ['ten2', 72, B.Ten2, [[0, 0], [24, .42], [72, 1.5]]],
  ['gan1', 36, C.Gan1, 1], ['gan2', 72, C.Gan2, .7], ['his1', 36, C.His1, 1.1], ['his2', 72, C.His2, .7],
  ['c1', 72, C.C1, 1], ['c2', 36, C.C2, .7], ['c3a', 18, C.C3a, .7], ['c3b', 18, C.C3b, .7], ['c4', 36, C.C4, [[0, 0], [12, .36], [36, .92]]], ['c5', 36, C.C5, [[0, 0], [12, .38], [36, .94]]], ['c6', 72, C.C6, .55], ['c7', 48, C.C7, .53], ['c8', 24, C.C8, .6], ['t1', 288, C.T1, [[0, 0], [48, 1.6], [96, 2.7], [288, 7.6]]],
];
export const FPS = 30; let f = 0;
export const CUTS = PLAN.map(([id, n, S, w]) => { const a = f; f += n; const time = Array.isArray(w) ? i => { let k = 0; while (k < w.length - 2 && i > w[k + 1][0]) k++; const [x0, y0] = w[k], [x1, y1] = w[k + 1]; return y0 + (y1 - y0) * (i - x0) / (x1 - x0); } : i => i * w / FPS; return { id, a, b: f, S, time, w }; });
export const END = f;
