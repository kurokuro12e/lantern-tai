/* 和風バトル曲（オリジナル）  Tone.js 14.7.77 / 15.x
 *
 *   const bgm = BattleBGM.create(Tone, { volume: 0.8 });
 *   await bgm.ready();          // 楽器の音を計算で作る（外部ファイルなし）
 *   await Tone.start();         // タップなどの操作の中で呼ぶ
 *   bgm.start('normal');        // ふだんの戦闘曲（くり返し）
 *   bgm.toBoss();               // 次の小節から、つなぎ → ボス戦の曲へ
 *   bgm.start('boss');          // ボス戦の曲を頭から。場面の id も指定できる
 *   bgm.toWin();                // 勝った瞬間。次の拍で戦闘曲を切り、勝利の曲へ（そのあとくり返し）
 *   bgm.start('win');           // 勝利の曲を頭から
 *   bgm.setVolume(0.5); bgm.stop(0.6); bgm.dispose();
 *
 * Every note and every sound is written here: no samples, no quoted melody.
 */
(function (root) {
  'use strict';

  const BPM = 148, STEP = 60 / BPM / 4, BAR = STEP * 16;
  const PC = { C: 0, 'C#': 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
  const midi = n => { const m = /^([A-G](?:b|#)?)(\d)$/.exec(n); if (!m || !(m[1] in PC)) throw new Error('bad note ' + n); return PC[m[1]] + 12 * (+m[2] + 1); };
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  // ---------------------------------------------------------------- 楽器の音
  // Small seeded noise so that every load sounds the same.
  function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2147483648 - 1; }; }

  // Adds decaying sine modes: {f, a, t (seconds to -60 dB), p (phase), on (bloom seconds), drop, dropT}
  function addModes(d, sr, modes) {
    for (const m of modes) {
      if (m.f > sr * 0.45 || !m.a) continue;
      const k = Math.exp(-6.908 / (m.t * sr)), n = Math.min(d.length, Math.ceil(m.t * sr * 1.1));
      const on = m.on ? Math.exp(-1 / (m.on * sr)) : 0;
      let e = m.a, b = m.on ? 1 : 0, ph = m.p || 0;
      if (m.drop) {
        const dk = Math.exp(-1 / (m.dropT * sr)); let x = m.drop; const w = 2 * Math.PI * m.f / sr;
        for (let i = 0; i < n; i++) { d[i] += e * Math.sin(ph); ph += w * (1 + x); x *= dk; e *= k; }
      } else {
        const w = 2 * Math.PI * m.f / sr, c = 2 * Math.cos(w); let y1 = Math.sin(ph - w), y2 = Math.sin(ph - 2 * w);
        for (let i = 0; i < n; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; d[i] += e * (1 - b) * y; b *= on; e *= k; }
      }
    }
  }
  // Band-passed noise burst (two-pole resonator) for bachi, skin and wood attacks.
  function addBurst(d, sr, rnd, { f, q, a, t, at = 0 }) {
    const w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, e = 1, m = 1e-9; const k = Math.exp(-6.908 / (t * sr)), i0 = Math.floor(at * sr), n = Math.min(d.length - i0, Math.ceil(t * sr * 1.2)), y0 = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = rnd() * e; e *= k; const y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; y0[i] = y; if (Math.abs(y) > m) m = Math.abs(y); }
    for (let i = 0; i < n; i++) d[i0 + i] += y0[i] * a / m;                 // a = peak of the burst
  }
  function finish(d, sr, peak, drive) {
    let m = 0; const n = d.length;
    if (drive) { for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] = Math.tanh(d[i] / m * drive); m = 0; }
    const f = Math.floor(0.02 * sr); for (let i = 0; i < f; i++) d[n - 1 - i] *= i / f;     // no click at the end
    const h = Math.floor(0.0006 * sr); for (let i = 0; i < h; i++) d[i] *= i / h;
    for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i]));
    for (let i = 0; i < n; i++) d[i] *= peak / m;
    return d;
  }
  const res = (f, list, floor) => { let s = floor; for (const [c, w, g] of list) s += g / (1 + Math.pow((f - c) / w, 2)); return s; };

  const SHAMI_BODY = [[330, 160, .7], [760, 260, 1.1], [1500, 420, 1.0], [2900, 800, .8], [4600, 1200, .35]];
  function shamisen(sr, m, rnd) {
    const f = hz(m), low = m < 58, dur = low ? 1.3 : 0.95, d = new Float32Array(Math.floor(dur * sr)), modes = [];
    const pos = 0.085, B = 0.00006;
    for (let k = 1; k <= 52 && k * f < 9500; k++) {
      const fk = k * f * Math.sqrt(1 + B * k * k), a = Math.sin(Math.PI * k * pos) / Math.pow(k, 0.62) * res(fk, SHAMI_BODY, .16) * Math.exp(-fk / 5200);
      const t = (low ? 1.5 : 1.0) / (1 + 0.05 * k + fk / 5200);
      modes.push({ f: fk, a, t });
      modes.push({ f: fk * 1.0009, a: a * .35, t: t * 1.5 });
      // sawari: a buzz in the upper partials that blooms just after the pluck
      if (k >= 5) modes.push({ f: fk * 1.0016, a: a * (low ? 1.0 : .55), t: t * 1.7, on: .03, p: k });
    }
    addModes(d, sr, modes);
    let e = 0; for (let i = 0; i < sr * .05; i++) e = Math.max(e, Math.abs(d[i]));
    addBurst(d, sr, rnd, { f: 300, q: 1.6, a: e * .55, t: .07 });     // bachi striking the skin
    addBurst(d, sr, rnd, { f: 950, q: 1.4, a: e * .55, t: .035 });
    addBurst(d, sr, rnd, { f: 3400, q: .9, a: e * .6, t: .022 });
    return finish(d, sr, .9);
  }
  const KOTO_BODY = [[260, 180, .6], [520, 300, .8], [1150, 500, .7], [2400, 900, .45]];
  function koto(sr, m, rnd) {
    const f = hz(m), dur = 2.1, d = new Float32Array(Math.floor(dur * sr)), modes = [];
    for (let k = 1; k <= 26 && k * f < 9000; k++) {
      const fk = k * f * Math.sqrt(1 + .00004 * k * k), a = Math.sin(Math.PI * k * .13) / Math.pow(k, .95) * res(fk, KOTO_BODY, .35);
      const t = 2.9 / (1 + .10 * k + fk / 1700);
      modes.push({ f: fk, a, t, drop: .0045, dropT: .03 });
      modes.push({ f: fk * 1.0006, a: a * .4, t: t * 1.35, p: .6 });
    }
    addModes(d, sr, modes);
    let e = 0; for (let i = 0; i < sr * .05; i++) e = Math.max(e, Math.abs(d[i]));
    addBurst(d, sr, rnd, { f: 2600, q: 1.2, a: e * .3, t: .014 });
    addBurst(d, sr, rnd, { f: 420, q: 2, a: e * .2, t: .05 });
    return finish(d, sr, .85);
  }
  const SKIN = [1, 1.59, 2.14, 2.30, 2.65, 2.92, 3.16, 3.5, 3.6, 4.06, 4.6];
  function drum(sr, rnd, o) {
    const d = new Float32Array(Math.floor(o.dur * sr));
    addModes(d, sr, SKIN.map((r, i) => ({ f: o.f * r, a: Math.pow(o.tilt, i) * (1 + .15 * rnd()), t: o.t / (1 + i * o.damp), drop: o.drop / (1 + i * .5), dropT: o.dropT })));
    for (const b of o.bursts) addBurst(d, sr, rnd, b);
    return finish(d, sr, .95, o.drive);
  }
  function modal(sr, rnd, dur, modes, bursts, drive) {
    const d = new Float32Array(Math.floor(dur * sr)); addModes(d, sr, modes); for (const b of bursts || []) addBurst(d, sr, rnd, b); return finish(d, sr, .9, drive);
  }
  const KIT = {
    // 大太鼓 / 長胴太鼓 / 締太鼓 / ふち / 鉦 / 拍子木 / ツケ / おりん
    dai: (sr, r) => drum(sr, r, { dur: 2.6, f: 61, t: 2.5, damp: .34, tilt: .87, drop: 1.0, dropT: .034, drive: 3.4, bursts: [{ f: 150, q: 1, a: 3.0, t: .20 }, { f: 420, q: .9, a: 2.0, t: .10 }, { f: 1300, q: .8, a: 1.3, t: .05 }, { f: 3200, q: .7, a: .9, t: .03 }] }),
    odaiko: (sr, r) => drum(sr, r, { dur: 1.3, f: 68, t: 1.2, damp: .36, tilt: .86, drop: .8, dropT: .028, drive: 2.8, bursts: [{ f: 190, q: 1, a: 2.2, t: .13 }, { f: 700, q: .8, a: 1.4, t: .06 }, { f: 2600, q: .7, a: .8, t: .025 }] }),
    chu: (sr, r) => drum(sr, r, { dur: .75, f: 104, t: .62, damp: .38, tilt: .82, drop: .40, dropT: .020, drive: 1.8, bursts: [{ f: 420, q: 1, a: 1.3, t: .08 }, { f: 1500, q: .8, a: 1.0, t: .04 }, { f: 4000, q: .7, a: .55, t: .018 }] }),
    chuHi: (sr, r) => drum(sr, r, { dur: .6, f: 148, t: .48, damp: .36, tilt: .82, drop: .35, dropT: .018, drive: 1.7, bursts: [{ f: 560, q: 1, a: 1.3, t: .07 }, { f: 1900, q: .8, a: 1.0, t: .04 }, { f: 4600, q: .7, a: .5, t: .016 }] }),
    shime: (sr, r) => drum(sr, r, { dur: .26, f: 372, t: .17, damp: .22, tilt: .86, drop: .10, dropT: .012, drive: 1.3, bursts: [{ f: 1300, q: 1, a: 1.1, t: .06 }, { f: 4200, q: .7, a: 1.5, t: .055 }] }),
    rim: (sr, r) => modal(sr, r, .14, [[880, 1, .05], [1430, .8, .045], [2210, .6, .035], [3350, .35, .025]].map(([f, a, t]) => ({ f, a, t })), [{ f: 2600, q: .8, a: 1.6, t: .014 }]),
    kane: (sr, r) => modal(sr, r, .16, [[1230, .5, .10], [2075, .9, .12], [2960, 1, .11], [3890, .8, .09], [5210, .6, .07], [6840, .6, .06], [8420, .4, .05]].map(([f, a, t]) => ({ f, a, t })), [{ f: 6000, q: .8, a: 1.4, t: .014 }]),
    kaneOpen: (sr, r) => modal(sr, r, .7, [[1228, .5, .55], [1236, .3, .6], [2071, .9, .62], [2082, .5, .6], [2963, 1, .5], [3885, .7, .4], [5218, .5, .28], [6850, .5, .22], [8430, .3, .15]].map(([f, a, t]) => ({ f, a, t })), [{ f: 6000, q: .8, a: 1.4, t: .014 }]),
    hyoshigi: (sr, r) => modal(sr, r, .3, [[1190, .7, .10], [1905, 1, .13], [1930, .6, .12], [3180, .6, .07], [4720, .35, .04]].map(([f, a, t]) => ({ f, a, t })), [{ f: 3400, q: .7, a: 1.8, t: .010 }]),
    tsuke: (sr, r) => modal(sr, r, .16, [[640, 1, .06], [1120, .9, .05], [1810, .6, .04], [2900, .3, .025]].map(([f, a, t]) => ({ f, a, t })), [{ f: 1900, q: .7, a: 1.8, t: .018 }]),
    orin: (sr, r) => modal(sr, r, 5.2, [[587.3, 1, 5], [588.9, .7, 5], [1604, .55, 3.4], [1607, .3, 3.2], [3010, .28, 1.6], [4760, .14, .8]].map(([f, a, t]) => ({ f, a, t })), [{ f: 2600, q: 1, a: .3, t: .01 }]),
  };
  // Loopable 2 s tones: every partial sits on a multiple of 0.5 Hz, so the loop joins exactly.
  function looped(sr, m, voices, parts, amp) {
    const n = 2 * sr, d = new Float32Array(n), f = hz(m), rnd = rng(m * 977 + 5);
    for (const cents of voices) for (let k = 1; k <= parts; k++) {
      const fk = Math.round(f * k * Math.pow(2, cents / 1200) * 2) / 2; if (fk > sr * .42) break;
      const a = amp(k, fk), w = 2 * Math.PI * fk / sr, c = 2 * Math.cos(w), p = Math.PI * rnd(); let y1 = Math.sin(p - w), y2 = Math.sin(p - 2 * w);
      for (let i = 0; i < n; i++) { const y = c * y1 - y2; y2 = y1; y1 = y; d[i] += a * y; }
    }
    let s = 0; for (let i = 0; i < n; i++) s += d[i] * d[i]; const g = .2 / Math.sqrt(s / n); for (let i = 0; i < n; i++) d[i] *= g;
    return d;
  }
  const sho = (sr, m) => looped(sr, m, [-3, 4], 12, (k, f) => Math.pow(k, -.55) * res(f, [[1300, 600, 1], [2700, 700, .6]], .25));     // 笙
  const strings = (sr, m) => looped(sr, m, [-9, 0, 8], 16, (k, f) => 1 / k * res(f, [[420, 300, .8], [1100, 600, .5]], .5) * Math.exp(-f / 3500));  // 低い弓の音

  // ---- ensembles: many slightly different players in one stereo sound, so thickness costs a single voice
  function wave(f, src, top) {          // one period, only partials below top
    const n = 2048, t = new Float32Array(n + 1);
    for (let k = 1; k * f < top && k < 90; k++) { const a = src(k, k * f); for (let i = 0; i <= n; i++) t[i] += a * Math.sin(2 * Math.PI * ((k * i) % n) / n + k * k * .7); }
    let e = 0; for (let i = 0; i < n; i++) e += t[i] * t[i]; const g = 1 / Math.sqrt(e / n); for (let i = 0; i <= n; i++) t[i] *= g; return t;
  }
  // notes: [{m, a}]; o: secs, voices, cents, vib (cents), src, bright (second spectrum), env(t), shine(t), scoop, loop
  function ensemble(sr, notes, o) {
    const n = Math.floor(o.secs * sr), L = new Float32Array(n), R = new Float32Array(n), rnd = rng(notes[0].m * 313 + notes.length * 17 + (o.seed || 0));
    for (const { m, a } of notes) {
      const f0 = hz(m), w1 = wave(f0, o.src, Math.min(9000, sr * .42)), w2 = o.bright && wave(f0, o.bright, Math.min(9000, sr * .42));
      for (let v = 0; v < o.voices; v++) {
        let f = f0 * Math.pow(2, (o.cents * ((v + .5) / o.voices * 2 - 1) + 1.5 * rnd()) / 1200), fv = 5.2 + rnd() * .8; if (o.loop) { f = Math.round(f * o.secs) / o.secs; fv = Math.round(fv * o.secs) / o.secs; }
        const d = f * (Math.pow(2, o.vib / 1200) - 1) / (2 * Math.PI * fv), p0 = (rnd() + 1) / 2, pv = Math.PI * rnd(), late = o.loop ? 0 : (rnd() + 1) * .5 * (o.loose || 0);
        const pan = o.voices > 1 ? (v % 2 ? 1 : -1) * (.6 + .4 * Math.abs(rnd())) : 0, gl = a * Math.sqrt((1 - pan) / 2) / Math.sqrt(o.voices), gr = a * Math.sqrt((1 + pan) / 2) / Math.sqrt(o.voices), wv = 2 * Math.PI * fv / sr;
        for (let i = 0; i < n; i++) {
          const t = i / sr - late; if (t < 0) continue;
          let ph = p0 + f * t - d * Math.cos(wv * i + pv); if (o.scoop) ph -= f * o.scoop * .04 * (1 - Math.exp(-t / .04));
          ph -= Math.floor(ph); const x = ph * 2048, j = x | 0, y = x - j; let q = w1[j] + (w1[j + 1] - w1[j]) * y;
          if (w2) { const b = o.shine(t); q = q * (1 - b) + (w2[j] + (w2[j + 1] - w2[j]) * y) * b; }
          if (o.env) q *= o.env(t); L[i] += q * gl; R[i] += q * gr;
        }
      }
    }
    if (o.bow) { const m = Math.min(n, sr * .06); let lp = 0; for (let i = 0; i < m; i++) { lp += .45 * (rnd() - lp); const z = lp * o.bow * Math.exp(-i / sr / .014); L[i] += z; R[i] += z * .8; } }
    let e = 0, c = Math.min(n, Math.floor((o.loop ? o.secs : .25) * sr)); for (let i = 0; i < c; i++) e += L[i] * L[i] + R[i] * R[i]; const g = .2 / Math.sqrt(e / c / 2);
    for (let i = 0; i < n; i++) { L[i] *= g; R[i] *= g; }
    if (!o.loop) { const f = Math.floor(.03 * sr); for (let i = 0; i < f; i++) { L[n - 1 - i] *= i / f; R[n - 1 - i] *= i / f; } const h = Math.floor(.002 * sr); for (let i = 0; i < h; i++) { L[i] *= i / h; R[i] *= i / h; } }
    return [L, R];
  }
  const BOWED = (k, f) => Math.pow(k, -.95) * res(f, [[290, 160, .7], [560, 260, .8], [1250, 500, .7], [2700, 900, .7]], .35) * Math.exp(-f / 5200);
  const OH = (k, f) => Math.pow(k, -.7) * res(f, [[470, 110, 1], [820, 150, .7], [2700, 350, .16], [3300, 400, .10]], .02);          // 男声の「オー」
  const HORN = (k, f) => Math.exp(-f / 520) * Math.pow(k, -.2), BLARE = (k, f) => Math.exp(-f / 1900) * Math.pow(k, -.35);
  const sum = (A, B, g) => A.map((d, c) => { const o = new Float32Array(d.length); for (let i = 0; i < d.length; i++) o[i] = d[i] + g * B[c][i]; return o; });
  const TUTTI = {      // strings below, a men's choir inside
    D: ['D2', 'A2', 'D3', 'A3', 'D4'], Dm: ['D2', 'A2', 'D3', 'A3', 'F4'], C: ['C2', 'G2', 'C3', 'G3', 'E4'], Am: ['A1', 'A2', 'E3', 'A3', 'C4'], Bb: ['Bb1', 'F2', 'Bb2', 'F3', 'D4'], G: ['G1', 'D3', 'G3', 'Bb3', 'D4'],
    A: ['A1', 'A2', 'D3', 'A3', 'D4'], Eb: ['Eb2', 'Bb2', 'Eb3', 'Bb3', 'G4'], F: ['F2', 'C3', 'F3', 'C4', 'A4'],
    DM: ['D2', 'A2', 'D3', 'A3', 'F#4'], GM: ['G1', 'D3', 'G3', 'B3', 'D4'], AM: ['A1', 'A2', 'E3', 'A3', 'C#4'], Bm: ['B1', 'F#2', 'B2', 'F#3', 'D4'], Em: ['E2', 'B2', 'E3', 'B3', 'G4'], 'F#m': ['F#2', 'C#3', 'F#3', 'C#4', 'A4'],
  };
  const tutti = (sr, c) => { const n = TUTTI[c].map(midi); return sum(ensemble(sr, n.map((m, i) => ({ m, a: i ? .8 : .9 })), { secs: 2, loop: 1, voices: 6, cents: 13, vib: 9, src: BOWED }), ensemble(sr, n.slice(1, 4).map(m => ({ m, a: 1 })), { secs: 2, loop: 1, voices: 6, cents: 16, vib: 22, src: OH, seed: 9 }), .85); };
  const violins = (sr, m) => ensemble(sr, [{ m, a: 1 }, { m: m - 12, a: .8 }], { secs: 2, loop: 1, voices: 6, cents: 14, vib: 17, src: BOWED });
  const cellos = (sr, m) => ensemble(sr, [{ m, a: 1 }, { m: m - 12, a: .9 }], { secs: .42, voices: 5, cents: 12, vib: 0, src: BOWED, loose: .008, bow: 1.6, env: t => (1 - Math.exp(-t / .006)) * Math.exp(-t / .11) });
  const horns = (sr, m) => ensemble(sr, [{ m, a: 1 }, { m: m + 7, a: .7 }, { m: m + 12, a: .8 }], { secs: 1.7, voices: 4, cents: 9, vib: 4, src: HORN, bright: BLARE, loose: .012, scoop: .02, env: t => (1 - Math.exp(-t / .016)) * (.62 + .38 * Math.exp(-t / .16)), shine: t => .18 + .75 * (1 - Math.exp(-t / .03)) * Math.exp(-t / .5) });
  // 銅鑼: dozens of clashing modes, the high ones swelling after the stroke
  function dora(sr, rnd) {
    const d = new Float32Array(Math.floor(4.5 * sr)), modes = [];
    for (let i = 0; i < 64; i++) { const f = 92 * Math.pow(48, (i + .4 * rnd()) / 64); modes.push({ f, a: Math.pow(f / 92, -.32) * (.7 + .3 * rnd()), t: 4.6 / (1 + f / 1500), p: Math.PI * rnd(), on: .004 + .05 * Math.min(1, f / 1500) }); }
    addModes(d, sr, modes); let e = 0; for (let i = 0; i < sr * .2; i++) e = Math.max(e, Math.abs(d[i])); addBurst(d, sr, rnd, { f: 5200, q: .6, a: e * .5, t: 1.1 }); addBurst(d, sr, rnd, { f: 240, q: 1, a: e * .6, t: .12 }); return finish(d, sr, .9);
  }
  function riser(sr, rnd) { const n = Math.floor(BAR * sr), d = new Float32Array(n); let a = 0, b = 0; for (let i = 0; i < n; i++) { const u = i / n, k = .04 + .5 * u * u; a += k * (rnd() - a); b += .03 * (a - b); d[i] = (a - b) * Math.pow(u, 2.6); } return finish(d, sr, .8); }
  KIT.dora = dora; KIT.riser = riser;
  // 手拍子（八人ほど）と小鼓。Added last: the sounds above keep their seeds.
  KIT.clap = (sr, r) => { const d = new Float32Array(Math.floor(.32 * sr)); for (let i = 0; i < 9; i++) { const at = i ? .011 + .011 * r() : .004, f = 1250 + 420 * r(); addBurst(d, sr, r, { f, q: 1.5, a: .7 + .3 * r(), t: .055 + .02 * r(), at }); addBurst(d, sr, r, { f: f * 2.1, q: 1, a: .35, t: .02, at }); } return finish(d, sr, .9, 1.4); };
  KIT.tsuzumi = (sr, r) => modal(sr, r, .7, [[322, 1, .55], [648, .35, .3], [905, .2, .18], [1290, .12, .1]].map(([f, a, t]) => ({ f, a, t, drop: -.28, dropT: .045 })), [{ f: 900, q: 1, a: .7, t: .02 }, { f: 2600, q: .8, a: .4, t: .01 }]);

  // ---------------------------------------------------------------- 楽譜
  // "A4:3" = note and length in 16ths, "-:4" = rest. Marks after the length:
  //   / slide up into the note   \ fall at the end   v strong vibrato   ! hard breath   ' short   = joined to the note before
  function line(src, bars, transpose = 0) {
    const out = []; let s = 0;
    src.trim().split('|').forEach((bar, i) => {
      const s0 = s;
      for (const tk of bar.trim().split(/\s+/)) {
        const m = /^(-|[A-G][b#]?\d):(\d+)([\/\\v!'=]*)$/.exec(tk); if (!m) throw new Error('token ' + tk);
        if (m[1] !== '-') out.push({ s, n: midi(m[1]) + transpose, len: +m[2], fx: m[3] }); s += +m[2];
      }
      if (s - s0 !== 16) throw new Error('bar ' + (i + 1) + ' has ' + (s - s0) + ': ' + bar);
    });
    if (s !== bars * 16) throw new Error('line has ' + s / 16 + ' bars, wanted ' + bars);
    return out;
  }
  // 16 cells per bar, one 16th each; ^ = accent, . = rest
  function cells(src, transpose = 0) {
    const t = src.trim().split(/\s+/); if (t.length !== 16) throw new Error('cells ' + t.length + ': ' + src);
    return t.map((x, s) => x === '.' ? null : { s, n: midi(x.replace('^', '')) + transpose, v: x.endsWith('^') ? 1 : .5 }).filter(Boolean);
  }

  const THEME_A1 = `
    A4:3/ D5:3 Eb5:2= D5:4= A4:2 G4:2= | Bb4:4/ A4:12=v |
    A4:3 D5:3 Eb5:2= G5:4! Eb5:2= D5:2= | G5:2 A5:12=v -:2 |
    Bb5:3! A5:3= G5:2= Eb5:4 G5:2 Eb5:2= | D5:6v Eb5:2 D5:2= C5:2= A4:4= |
    Bb4:3 D5:3 Eb5:2= G5:3! Eb5:3= C5:2= | D5:13/v -:3`;
  const THEME_A2 = `
    A4:3/ D5:3 Eb5:2= D5:4= A4:2 G4:2= | Bb4:4/ A4:10=v -:2 |
    A4:3 D5:3 Eb5:2= G5:4! Eb5:2= D5:2= | G5:2 A5:12=v -:2 |
    Bb5:3! A5:3= G5:2= D6:4!/ Bb5:2= G5:2= | A5:6v G5:2= Eb5:2= D5:6=v |
    Bb4:3 D5:3 Eb5:2= G5:3! A5:3= Bb5:2= | A5:3 D6:11=!v -:2`;
  // the chorus: long high notes over a rising bass, one shape said twice and then lifted
  const CHORUS = `
    A5:6! G5:2= F5:4= D5:4 | G5:12!v -:2 F5:1 G5:1= |
    A5:6! C6:2= A5:4= G5:4 | F5:4 G5:2= A5:8=v -:2 |
    D6:6! C6:2= A5:4= F5:4 | G5:4 A5:4= C6:7=v -:1 |
    Bb5:6! A5:2= G5:4= F5:2 G5:2= | A5:13!v -:3 |
    A5:6! G5:2= F5:4= D5:4 | G5:12!v -:2 F5:1 G5:1= |
    A5:6! C6:2= A5:4= G5:4 | F5:4 G5:2= A5:8=v -:2 |
    D6:6! C6:2= D6:4= F6:4 | Eb6:6!v D6:2= C6:4= Bb5:4= |
    A5:4! Bb5:2= A5:2= G5:4= Eb5:4= | A5:2 D6:11=!v -:3`;
  // the hook: a two-bar figure, low string, leap, fall
  const HOOK = ['D4^ . D5^ . . D4 . C5^ . . A4^ . G4 A4 . .', 'D4^ . D5^ . . D4 . C5^ . . A4^ . G4 F4 D4 .', 'D4^ . D5^ . . D4 . C5^ . . A4^ . G4 A4 . .', 'Eb5^ . . D5^ . . Bb4^ . A4^ . G4 . A4^ . . .'];

  // shamisen beds for each bass note
  const RIFF = {
    D: 'D4^ D4 A3 Eb4^ D4 A3 G4^ Eb4 D4 D4^ A3 Bb3 A3^ . Bb3^ D4', D2: 'D4^ . D4 D4^ A3 D4 Eb4^ D4 A3 G4^ Eb4 D4 D4^ A3 D4^ .',
    G: 'D4^ D4 G3 Eb4^ D4 G3 G4^ Eb4 D4 D4^ G3 A3 Bb3^ . A3^ G3', Eb: 'Eb4^ Eb4 Bb3 G4^ Eb4 Bb3 Bb4^ G4 Eb4 Eb4^ Bb3 D4 Eb4^ . D4^ Bb3',
    A: 'A3^ A3 D4 Bb3^ A3 D4 Eb4^ D4 Bb3 A3^ A3 Bb3 D4^ . Bb3^ A3', Bb: 'D4^ D4 Bb3 F4^ D4 Bb3 G4^ F4 D4 D4^ Bb3 C4 D4^ . C4^ Bb3',
    C: 'C4^ C4 G3 D4^ C4 G3 G4^ D4 C4 C4^ G3 Bb3 C4^ . D4^ G3',
  };
  // koto figures, eighths with a few quick notes
  const KOTO = {
    Bb: 'Bb3^ . F4 . Bb4 . D5^ . F5 . D5 . Bb4^ C5 D5 F5', C: 'C4^ . G4 . C5 . D5^ . G5 . D5 . C5^ D5 G5 .', G: 'G3^ . D4 . G4 . Bb4^ . D5 . Bb4 . G4^ A4 Bb4 D5',
    Eb: 'Eb4^ . Bb4 . Eb5 . G5^ . Bb5 . G5 . Eb5^ . Bb4 .', A: 'A3^ . D4 . A4 . D5^ . A5 . D5 . Bb4^ . A4 .', D: 'D4^ . A4 . D5 . A5^ . G5 . D5 . A4^ G4 A4 .', Am: 'A3^ . E4 . A4 . C5^ . E5 . C5 . A4^ . G4 .',
  };
  const VOICING = { D: ['D3', 'A3', 'D4'], G: ['D3', 'G3', 'Bb3'], Eb: ['Eb3', 'Bb3', 'G4'], A: ['A2', 'A3', 'D4'], Bb: ['Bb2', 'F3', 'D4'], C: ['C3', 'G3', 'D4'], F: ['F3', 'C4', 'A4'], Am: ['A2', 'E3', 'C4'] };
  const ROOT = { D: 'D2', G: 'G2', Eb: 'Eb2', A: 'A1', Bb: 'Bb1', C: 'C2', F: 'F2', Am: 'A1' };

  // drums: 16 cells per bar, digit = strength
  const G = {
    main: { odaiko: '9.....5...8.....', chu: '....7..5....7.5.', shime: '8.4348.4348.4348', kane: '6.4.6.446.4.6.44' },
    main2: { odaiko: '9.....6...8...5.', chu: '....7.55....7.57', shime: '8.4348.434834548', kane: '6.446.446.446.44', rim: '..5.....5.....5.' },
    drive: { odaiko: '9...4...8.....6.', chu: '..5.7..5..5.7.55', shime: '8344834483448354', kane: '7.4.7.4.7.4.7.44', rim: '............6...' },
    full: { odaiko: '9.....7...9...6.', chu: '..6.8.55..6.8.67', chuHi: '.....5.....5....', shime: '9344934493449454', kane: '7.557.557.557.55' },
    fillA: { odaiko: '9.....7.....8.8.', chu: '....7.55..77..77', chuHi: '........77..77..', shime: '8.4348.488668899', rim: '6.......6.6.6666' },
    fillB: { odaiko: '9.......9...9.9.', chu: '7.777.77..77..77', chuHi: '..7...7.77..77..', shime: '8448844888888999' },
    half: { odaiko: '9...............', chu: '..........5.....', rim: '........5.......' },
    half2: { odaiko: '8.....4...6.....', chu: '......3......4.5', rim: '....4.......4...', shime: '..2...2...2...2.' },
  };
  const g = (name, extra) => Object.assign({}, G[name], extra);

  const CEL = '0^ . 0 0^ . 0 0^ . 7^ . 0 0^ . 0 7^ .';          // low strings, short bows
  const CEL2 = '0^ 0 0 0^ 0 0 7^ 0 0^ 0 0 0^ 0 0 7^ 0';
  const PCS = { D: [2, 5, 9], C: [0, 4, 7], Am: [9, 0, 4], Bb: [10, 2, 5], G: [7, 10, 2], A: [9, 2, 7], Eb: [3, 7, 10] };
  // a second voice under the tune: the nearest chord note at least a third below
  const under = (notes, chords, T) => notes.map(n => { const pc = PCS[chords[Math.floor(n.s / 16)]]; let m = n.n - 3; while (!pc.includes((m - T) % 12)) m--; return Object.assign({}, n, { n: m }); });
  const SECTIONS = [];   // {id, name, bars, bar (start), events}
  function section(id, name, bars, write) {
    const start = SECTIONS.reduce((a, s) => a + s.bars, 0), ev = [];
    const add = (k, s, o) => { if (s < 0 || s >= bars * 16) throw new Error(id + ' step ' + s); ev.push(Object.assign({ k, s: start * 16 + s }, o)); };
    const api = {
      add,
      drums(bar, pat, gain = 1) { for (const k in pat) { if (pat[k].length !== 16) throw new Error(id + bar + k); [...pat[k]].forEach((c, i) => c !== '.' && add('hit', bar * 16 + i, { d: k, v: +c / 9 * gain })); } },
      play(kind, notes, bar, gain = 1, extra) { for (const n of notes) add(kind, bar * 16 + n.s, Object.assign({ n: n.n, v: (n.v || 1) * gain, len: n.len || 1 }, extra)); },
      wind(who, notes, bar, gain = 1) { notes.forEach((n, i) => add('wind', bar * 16 + n.s, { who, n: n.n, len: n.len, fx: n.fx, v: gain, prev: i && notes[i - 1].s + notes[i - 1].len === n.s ? notes[i - 1].n : null })); },
      bass(bar, note, pat, tr = 0, gain = 1) { [...pat].forEach((c, i) => { if (c !== '.') { let l = 1; while (i + l < 16 && pat[i + l] === '.' && l < 4) l++; add('bass', bar * 16 + i, { n: midi(ROOT[note]) + tr + (c === 'o' ? 12 : 0), len: l, v: (c === 'x' ? .7 : 1) * gain }); } }); },
      pad(kind, bar, len, notes, tr = 0, gain = 1, swell = .5) { for (const n of notes) add('pad', bar * 16, { p: kind, n: midi(n) + tr, len: len * 16, v: gain, swell }); },
      roll(d, from, to, v0, v1, every = 1) { for (let s = from; s < to; s += every) add('hit', s, { d, v: v0 + (v1 - v0) * (s - from) / Math.max(1, to - from - 1) }); },
      chord(bar, c, tr = 0, gain = 1, len = 16, swell = .06, at = 0) { add('chord', bar * 16 + at, { c, tr, len, v: gain, swell }); },
      cel(bar, c, tr = 0, gain = 1, pat = CEL) { const n = midi(ROOT[c]) + tr, lo = n < 36 ? n + 12 : n; pat.split(' ').forEach((t, i) => { if (t !== '.') add('cel', bar * 16 + i, { n: lo + 12 * (lo < 43) + parseInt(t, 10), v: (t.endsWith('^') ? 1 : .6) * gain, len: 1 }); }); },
      horn(bar, c, pat, tr = 0, gain = 1) { const n0 = midi(ROOT[c]) + tr, n = n0 < 36 ? n0 + 12 : n0; [...pat].forEach((q, i) => { if (q !== '.') { let l = 1; while (i + l < 16 && pat[i + l] === '-') l++; if (q !== '-') add('horn', bar * 16 + i, { n, len: l, v: +q / 9 * gain }); } }); },
      strings(notes, bar, gain = 1) { for (const n of notes) add('pad', bar * 16 + n.s, { p: 'vln', n: n.n, len: n.len, v: gain, swell: n.len < 3 ? .02 : .05 }); },
      run(kind, s, notes, tr = 0, v0 = .5, v1 = 1, every = 1) { notes.trim().split(/\s+/).forEach((n, i, a) => add(kind, s + i * every, { n: midi(n) + tr, len: 2, v: v0 + (v1 - v0) * i / Math.max(1, a.length - 1) })); },
    };
    write(api);
    SECTIONS.push({ id, name, bars, bar: start, events: ev });
  }

  // the hook in unison, big drum on its accents
  function hook(x, bar, bars, o = {}) {
    const T = o.t || 0;
    for (let i = 0; i < bars; i++) {
      const c = HOOK[i % 4], b = bar + i, last = i % 4 === 3;
      x.play('shami', cells(c, T), b, 1.75); x.play('biwa', cells(c, T - 12), b, 1.4); x.play('koto', cells(c, T + (o.high ? 12 : 0)), b, o.high ? 1.9 : 1.5);
      cells(c, T - 24).forEach(n => n.v === 1 && x.add('bass', b * 16 + n.s, { n: n.n < 33 ? n.n + 12 : n.n, len: 2, v: 1 }));
      const big = o.big ? 1 : .8, root = last ? 'Eb' : 'D';
      x.horn(b, root, last ? '9--.....' + '........' : '9-9--...........', T, big); if (last) { x.horn(b, 'D', '......8-8-7-9---', T, big); x.chord(b, 'Eb', T, .9 * big, 6, .02); x.chord(b, 'D', T, 1 * big, 10, .02, 6); } else { x.chord(b, 'D', T, (o.big ? .95 : .6), 16, .02); x.horn(b, 'C', '.......8--......', T, big * .9); x.horn(b, 'D', '..........8--7--', T, big * .9); }
      x.cel(b, 'D', T, o.big ? 1.1 : .85, last ? '1^ 1 1 0^ . . 0^ . 0^ . 0^ . 0^ 0 0^ 0' : CEL2);
      x.drums(b, last ? { dai: '9.....9.........', odaiko: '...9....9...9...', chu: '7..7..7.7.7.9.77', shime: '9..9..9.9...9.77' } : { dai: '9...............', odaiko: '..9....9..8.....', chu: o.big ? '7.7.55.7.57.55.5' : '..6....6..6....5', shime: '8.8455485.846445', kane: o.big ? '7.4.7.4.7.4.7.44' : '6...6...6...6...' }, 1);
    }
  }

  const boom = (x, s, v = 1) => { x.add('hit', s, { d: 'dora', v }); };
  section('intro', '序', 8, x => {          // the big drum alone, faster and faster
    x.add('hit', 0, { d: 'hyoshigi', v: .9 }); x.add('hit', 0, { d: 'orin', v: .6 });
    x.pad('str', 0, 4, ['D3', 'A3'], 0, .6, 2); x.pad('sho', 0, 4, ['D5', 'Eb5', 'A5'], 0, .7, 2.4);
    x.drums(0, { dai: '9...............' }); x.drums(1, { dai: '9...............', hyoshigi: '........7.......' });
    x.drums(2, { dai: '9.......9.......' }); x.drums(3, { dai: '9.......9...9...' });
    x.drums(4, { dai: '9...9...9...9...', chu: '..4...4...4...4.', rim: '..5...5...5...5.' }); x.drums(5, { dai: '9...9...9...9...', odaiko: '......7...7...7.', chu: '..5.5.5.5.5.5.55', shime: '4.4.4.4.5.5.5.55' });
    x.drums(6, { dai: '9...9...9...9...', odaiko: '..7...7...7...7.', chu: '5566556655665566', shime: '5555666666777777' }); x.drums(7, { dai: '9.......9.......', odaiko: '9.9.9.9.9.......', chu: '7788889999......', shime: '7788889999......' });
    x.wind('fue', line('-:16 | -:4 A5:4! D6:8=/v | D6:4=v\\ -:12 | -:4 Eb6:2! D6:10=v\\', 4), 0, .85);
    x.run('biwa', 120, 'D3 A2 D2', 0, .8, 1, 2);
    boom(x, 0, .9); x.chord(0, 'D', 0, .55, 64, 3); x.horn(2, 'D', '..........6-----', 0, .8); x.horn(3, 'Eb', '7-----------....', 0, .9); x.chord(4, 'D', 0, .7, 32, 1); x.chord(6, 'Eb', 0, 1, 16, .3); x.chord(7, 'D', 0, 1.1, 8, .05);
    for (let b = 4; b < 7; b++) x.cel(b, b === 6 ? 'Eb' : 'D', 0, .6 + .15 * (b - 4), b < 5 ? CEL : CEL2); x.horn(6, 'Eb', '7-------8-------', 0, 1); x.horn(7, 'D', '9-------........', 0, 1); x.add('hit', 112, { d: 'riser', v: .9 });
  });

  section('hook', '決め', 8, x => {          // the figure to remember
    hook(x, 0, 4); hook(x, 4, 4, { big: 1, high: 1 });
    x.wind('fue', line('-:16 | -:16 | -:16 | Eb6:3! D6:3= Bb5:2 A5:2= G5:2= A5:3=v -:1', 4), 4, .9);
    x.add('hit', 0, { d: 'kaneOpen', v: .9 }); x.add('hit', 64, { d: 'kaneOpen', v: .9 }); boom(x, 0, 1); boom(x, 64, .8);
  });

  const BA = ['D', 'D', 'D', 'A', 'G', 'D', 'Eb', 'D'];
  section('main', '主題', 16, x => {
    x.wind('shaku', line(THEME_A1, 8), 0); x.wind('shaku', line(THEME_A2, 8), 8);
    for (let b = 0; b < 16; b++) {
      const c = BA[b % 8], two = b >= 8;
      x.play('shami', cells(RIFF[c === 'D' && b % 2 ? 'D2' : c]), b, two ? .72 : .6);
      x.bass(b, c, b % 4 === 3 ? 'X.....x.X...x.x.' : 'X.....x...X...x.');
      x.drums(b, b === 7 ? G.fillA : b === 15 ? G.fillB : two ? G.main2 : g('main', { chu: '..........5.....', kane: '................' }), two ? .85 : .75);
      if (two) { x.play('koto', cells(KOTO[c]), b, 1); x.cel(b, c, 0, .8); x.horn(b, c, b % 2 ? '....5-------....' : '6-----------....', 0, .8); } else x.cel(b, c, 0, .5, '0^ . . . . . 0^ . . . 0 . . . 7 .');
      x.chord(b, c, 0, two ? .85 : .7, 16, two ? .1 : .3);
      if (two) x.pad('str', b, 1, VOICING[c], 0, .7, .2);
    }
    x.add('hit', 0, { d: 'kaneOpen', v: .8 }); x.add('hit', 128, { d: 'kaneOpen', v: .7 });
    x.run('koto', 124 - 4, 'D4 G4 A4 Bb4 D5 Eb5 G5 A5', 0, .4, .8);
  });

  section('rise', '高まり', 4, x => {         // the ground rises, then one beat of nothing
    ['G', 'G', 'A'].forEach((c, b) => { x.cel(b, c, 0, .85 + b * .12, CEL2); x.chord(b, c, 0, .8 + b * .15, 16, .1); x.horn(b, c, b < 2 ? '7-----7-7-------' : '8---8---8-8-9-9-', 0, 1); }); x.chord(3, 'A', 0, 1.2, 4, .01); x.horn(3, 'A', '9--.............', 0, 1); x.add('hit', 48, { d: 'riser', v: 1 }); boom(x, 48, .5);
    [['G4', 'A4'], ['G4', 'A4'], ['A4', 'Bb4']].forEach(([a, b], i) => x.play('shami', cells(`${a}^ ${a} ${a} ${b}^ ${a} ${a} ${b}^ ${a} ${a}^ ${a} ${a} ${b}^ ${a} ${a} ${b}^ ${a}`), i, .7 + i * .1));
    ['G', 'G', 'A'].forEach((c, b) => { x.bass(b, c, 'X.x.X.x.X.x.X.x.'); x.pad('str', b, 1, VOICING[c], 0, .8 + b * .15, .1); });
    x.wind('fue', line('G5:4/ D6:12=v | -:4 D6:2 Eb6:2= D6:8=v | A5:2! Bb5:2= A5:2= Bb5:2= A5:2= Bb5:2= D6:2= Eb6:2=', 3), 0, .85);
    x.drums(0, { odaiko: '9...7...9...7...', chu: '..6.6.6...6.6.66', shime: '6464646464646464', kane: '6...6...6...6...' }); x.drums(1, { odaiko: '9...8...9...8.8.', chu: '..6.6.66..6.6.66', shime: '7575757575757575', kane: '6.6.6.6.6.6.6.6.' });
    x.drums(2, { odaiko: '9.9.9.9.9.9.9.9.', chu: '6677667777887788', shime: '6677778888999999', kane: '7.7.7.7.7.7.7777' });
    x.drums(3, { dai: '9.......9.......', odaiko: '9.9.9...........' }); x.add('hit', 48, { d: 'hyoshigi', v: 1 }); x.add('hit', 56, { d: 'hyoshigi', v: .8 }); x.add('biwa', 48, { n: midi('A2'), v: 1, len: 4 }); x.bass(3, 'A', 'X...............');
    x.wind('shaku', line('-:10 D5:2! F5:2= G5:2=', 1), 3, 1);   // pick-up into the chorus
  });

  const BC = ['D', 'C', 'Am', 'D', 'Bb', 'C', 'G', 'A', 'D', 'C', 'Am', 'D', 'Bb', 'Eb', 'A', 'D'];
  function chorus(x, T, big) {
    const tune = line(CHORUS, 16, T); x.strings(tune, 0, 1); x.strings(under(tune, BC, T), 0, big ? .8 : .6);
    BC.forEach((c, b) => {
      x.chord(b, c === 'D' ? 'Dm' : c, T, big ? 1.25 : 1.1, 16, .04); x.cel(b, c, T, 1, big ? CEL2 : CEL);
      x.horn(b, c, b === 7 || b === 15 ? '9-------9--9--9-' : b % 2 ? '8-----------8-8-' : '9-------8-------', T, big ? 1.1 : .95);
    });
    boom(x, 0, 1); boom(x, 128, .9); x.add('hit', 112, { d: 'riser', v: .8 });
    x.wind('shaku', line(CHORUS, 16, T), 0, 1.05); x.wind('fue', line(CHORUS, 16, T), 0, big ? .95 : .8);
    line(CHORUS, 16, T - 12).forEach(n => { for (let i = 0; i < n.len; i += n.len < 5 || big ? 1 : 2) x.add('shami', n.s + i, { n: n.n, v: i === 0 ? 1.15 : i % 2 ? .5 : .72, len: 1 }); });
    BC.forEach((c, b) => {
      const end = b === 7 || b === 15;
      x.play('koto', cells(KOTO[c], T), b, 1.6); x.bass(b, c, 'X.X.X.X.X.X.X.X.', T, .95);
      if (b % 2 === 0) x.play('biwa', [{ s: 0, n: midi(ROOT[c]) + 12 + T, v: 1 }], b, .8);
      x.drums(b, end ? { dai: '9.......9.......', odaiko: '....9.9...9.9.9.', chu: '7.777.7777997799', shime: '8448844888999999' }
        : { dai: b % 2 ? '9.......9.......' : '9...............', odaiko: b % 2 ? '....8.......8.8.' : '....8...9...8...', chu: big ? '..6.7.66..6.7.67' : '..5.7.5...5.7.55', shime: '8344834483448344', kane: '7.4.7.4.7.4.7.44', chuHi: big ? '......6.......6.' : '................' }, 1);
      if (b % 4 === 0) x.add('hit', b * 16, { d: 'kaneOpen', v: 1 });
    });
  }
  section('chorus', 'サビ', 16, x => chorus(x, 0, false));

  section('hook2', '決め・二', 4, x => {
    hook(x, 0, 4, { big: 1, high: 1 }); x.add('hit', 0, { d: 'kaneOpen', v: .9 }); boom(x, 0, .9);
    x.wind('fue', line('-:16 | -:8 D6:2! F6:2= D6:4=v | -:16 | Eb6:3! D6:3= Bb5:2 A5:2= G5:2= A5:3=v -:1', 4), 0, .9);
  });

  section('haunt', '怪', 8, x => {        // half-time: soft rolling drums, a crying flute, clusters of reeds
    boom(x, 0, .8); x.chord(0, 'D', 0, .5, 64, 2.5); x.chord(4, 'Eb', 0, .55, 32, 1.5); x.chord(6, 'D', 0, .7, 32, 1); for (let b = 4; b < 8; b++) x.cel(b, 'D', 0, .4 + .12 * (b - 4), '0^ . . 0 . . 1^ . 0 . . 0 . . 1^ .');
    x.add('hit', 0, { d: 'dai', v: 1 }); x.add('hit', 64, { d: 'dai', v: .8 }); x.add('hit', 0, { d: 'orin', v: .8 }); x.add('hit', 64, { d: 'orin', v: .6 });
    x.pad('sho', 0, 4, ['A4', 'D5', 'Eb5'], 0, .9, 1.6); x.pad('sho', 4, 4, ['G4', 'A4', 'D5', 'Eb5'], 0, 1, 1.2); x.pad('str', 0, 4, ['D3', 'A3'], 0, .9, 2); x.pad('str', 4, 4, ['D3', 'Bb3'], 0, 1.1, 1);
    x.roll('chu', 8, 32, .05, .40); x.roll('chu', 40, 64, .06, .5); x.roll('chuHi', 72, 96, .05, .38);
    x.wind('fue', line('-:4 Bb5:3! D6:9=/v | A5:12=v\\ -:4 | -:16 | -:4 Eb6:2! D6:4= Bb5:6=v\\', 4), 0, .6);
    x.wind('shaku', line('-:16 | -:16 | -:4 D4:6! Eb4:2= D4:4= | A4:12/v\\ -:4 | Bb4:8/v A4:4= G4:4= | Bb4:4 D5:10=v -:2 | Eb5:6!v D5:2= Bb4:4= A4:4= | Bb4:12v\\ -:4', 8), 0, .9);
    [[20, 'A4'], [28, 'Bb4'], [52, 'Eb5'], [58, 'D5'], [84, 'G4'], [90, 'A4'], [116, 'Eb5'], [120, 'D5'], [122, 'A4']].forEach(([s, n]) => x.add('koto', s, { n: midi(n), v: .75, len: 8, bend: 1 }));
    for (let b = 0; b < 4; b++) x.play('biwa', cells(b % 2 ? 'D2^ . . . . . . . . . Eb2 . . . D2 .' : 'D2^ . . . . . D2 . . . . . . . . .'), b, .9);
    const o1 = 'D3^ . A3 D3^ . Bb3 D3^ . A3 D3^ . G3 Eb3^ . D3 .', o2 = 'D3^ A3 Bb3 D3^ A3 Eb4 D3^ A3 Bb3 D3^ G3 A3 Eb3^ D3 Eb3^ D3';
    for (let b = 4; b < 8; b++) { x.play('shami', cells(b < 6 ? o1 : o2), b, .55 + .08 * (b - 4)); x.drums(b, G.half2, .85); x.bass(b, 'D', 'X.....x...X.....', 0, .85); }
  });

  section('taiko', '大太鼓', 8, x => {     // the big drum in front, the others answer
    x.drums(0, { dai: '9.......9.......', hyoshigi: '8...............' }); x.drums(1, { dai: '9.....9...9.....', rim: '....6...6...6.6.' });
    x.drums(2, { dai: '9.......9.......', chu: '..........7777..' }); x.drums(3, { dai: '9.....9...9.....', chu: '....7.....7.7777', rim: '..6.....6.......' });
    x.drums(4, { dai: '9.....9.....9...', chu: '..77....77....77', shime: '9..5..9..5..9.5.' }); x.drums(5, { dai: '9.....9.....9.9.', chu: '..77..7.77..7.77', shime: '9..5..9..5..9.9.', kane: '7.4.7.4.7.4.7.44' });
    x.drums(6, { dai: '9...9...9...9...', odaiko: '..8...8...8...8.', chu: '6677667777887799', shime: '6677778888999999', kane: '7.7.7.7.7.7.7777' }); x.drums(7, { dai: '9.......9.......', odaiko: '9.9.9...........' });
    x.pad('str', 0, 4, ['D3', 'A3'], 0, .8, 1); x.pad('str', 4, 2, ['Eb3', 'Bb3'], 0, 1.1, .3); x.pad('str', 6, 1, ['F3', 'C4'], 0, 1.3, .1);
    x.wind('fue', line('-:16 | -:8 A5:2! D6:6=v\\ | -:16 | -:8 Bb5:2! Eb6:6=v\\', 4), 0, .75);
    x.play('shami', cells('Eb4^ Eb4 Eb4 F4^ Eb4 Eb4 F4^ Eb4 Eb4^ Eb4 Eb4 F4^ Eb4 Eb4 F4^ Eb4'), 4, .7); x.play('shami', cells('Eb4^ Eb4 Eb4 G4^ Eb4 Eb4 G4^ Eb4 Eb4^ Eb4 Eb4 G4^ Eb4 Eb4 G4^ Eb4'), 5, .8); x.play('shami', cells('F4^ F4 F4 A4^ F4 F4 A4^ F4 G4^ G4 G4 Bb4^ G4 G4 B4^ B4'), 6, 1);
    x.bass(4, 'Eb', 'X.x.X.x.X.x.X.x.'); x.bass(5, 'Eb', 'X.x.X.x.X.x.X.x.'); x.bass(6, 'F', 'X.x.X.x.X.x.X.x.'); x.bass(7, 'A', 'X...............', 2);
    boom(x, 0, 1); x.horn(1, 'D', '8---------------', 0, .8); x.horn(3, 'Eb', '8---------------', 0, .95); x.chord(0, 'D', 0, .5, 64, 1); x.chord(4, 'Eb', 0, .9, 32, .2); x.chord(6, 'F', 0, 1.15, 16, .1); x.chord(7, 'A', 2, 1.25, 4, .01);
    x.cel(4, 'Eb', 0, .8, CEL2); x.cel(5, 'Eb', 0, .95, CEL2); x.cel(6, 'F', 0, 1.1, CEL2); x.horn(4, 'Eb', '7-----7-----7---', 0, 1); x.horn(5, 'Eb', '7-----7-----8-8-', 0, 1); x.horn(6, 'F', '8---8---9---9---', 0, 1.05); x.horn(7, 'A', '9--.............', 2, 1.1); x.add('hit', 112, { d: 'riser', v: 1 });
    x.add('hit', 112, { d: 'hyoshigi', v: 1 }); x.add('hit', 120, { d: 'hyoshigi', v: .8 }); x.add('biwa', 112, { n: midi('B2'), v: 1, len: 4 });
    x.wind('shaku', line('-:10 E5:2! G5:2= A5:2=', 1), 7, 1.05);
  });

  section('chorus2', '大サビ', 16, x => chorus(x, 2, true));   // a whole tone higher, everyone in

  section('clash', '打ち合い', 8, x => {  // the hook once more up here, then shamisen and drums slide back down to D
    hook(x, 0, 4, { t: 2, big: 1, high: 1 }); x.add('hit', 0, { d: 'kaneOpen', v: 1 }); boom(x, 0, 1);
    x.chord(4, 'D', 2, .8, 16, .02); x.cel(4, 'D', 2, .9, CEL2); x.horn(4, 'D', '9---............', 2, 1); x.horn(5, 'D', '9-----9-----9-9-', 2, 1.1); x.chord(5, 'D', 2, 1.1, 16, .02); x.chord(6, 'D', 1, .9, 16, .02); x.cel(6, 'D', 1, 1, CEL2); x.horn(6, 'D', '9---............', 1, 1); x.horn(7, 'D', '9-------9--.....', 1, 1.1); x.chord(7, 'D', 1, 1.2, 10, .02);
    x.wind('fue', line('-:16 | -:16 | -:16 | F6:3! E6:3= C6:2 B5:2= A5:2= B5:3=v -:1', 4), 0, .9);
    const lick = ['D5^ D5 Eb5 D5^ Bb4 A4 G4^ A4 Bb4 A4^ G4 Eb4 D4^ . D4^ .', 'G4^ G4 A4 G4^ Eb4 D4 Eb4^ D4 Bb3 D4^ Bb3 A3 D4^ D4 D4^ D4'];
    [2, 1].forEach((t, i) => { const b = 4 + i * 2; x.play('shami', cells(lick[i], t), b, 1.35); x.play('biwa', cells(lick[i], t - 12).filter(n => n.v === 1), b, .9); x.bass(b, 'D', 'X...............', t); x.pad('str', b, 1, ['D3', 'A3', 'D4'], t, .8, .1);
      x.drums(b, { dai: '9...............', shime: '7..7..7..7..7.7.', kane: '7.4.7.4.7.4.7.44', rim: '....5.......5...' }, 1); });
    x.drums(5, { dai: '9.....9.....9.9.', chu: '9.77..9.77..9.99', chuHi: '....77....77....', shime: '9.....9.....9.9.' }, 1); x.play('shami', cells('D4^ . . . . . D4^ . . . . . D4^ . Eb4^ .', 2), 5, 1.35); x.play('biwa', cells('D3^ . . . . . D3^ . . . . . D3^ . D3^ .', 2), 5, 1.1); x.bass(5, 'D', 'X.....X.....X.X.', 2);
    x.drums(7, { dai: '9.......9.......', odaiko: '..9.9.9.........', chu: '7788889999......', shime: '7788889999......', tsuke: '..........6.7.8.' }, 1); x.bass(7, 'D', 'X.......X.......', 1); x.add('hit', 120, { d: 'hyoshigi', v: .9 });
  });

  const LOOP_BAR = SECTIONS[1].bar, TOTAL = SECTIONS.reduce((a, s) => a + s.bars, 0), BOSS_SECTIONS = SECTIONS.length;

  // ---- つなぎ: two bars that lead from the ordinary fight into the boss (A pulls down to D)
  section('bridge', 'つなぎ', 2, x => {
    x.drums(0, { dai: '9...............', odaiko: '......8...8...8.', chu: '3344445555666677', shime: '4444555566667777' }); x.roll('chuHi', 0, 16, .2, .7);
    x.add('hit', 0, { d: 'riser', v: .9 }); x.add('hit', 0, { d: 'hyoshigi', v: .9 }); x.cel(0, 'A', 0, .9, CEL2); x.horn(0, 'A', '8-------8-----8-', 0, .95); x.chord(0, 'A', 0, .9, 16, .3); x.bass(0, 'A', 'X.X.X.X.X.X.X.X.');
    x.drums(1, { dai: '9...9...9.......', odaiko: '..9...9.........', chu: '99..99..9.......', shime: '99999999........' }); x.horn(1, 'A', '9---9---9--.....', 0, 1.05); x.chord(1, 'A', 0, 1.1, 10, .02); x.bass(1, 'A', 'X...X...X.......'); x.cel(1, 'A', 0, 1, '0^ 0 0 0 0^ 0 0 0 1^ . . . . . . .');
    x.add('hit', 28, { d: 'hyoshigi', v: 1 });
  });

  // ================================================================ ふだんの戦闘曲
  // A, five notes, a light festival bounce: every second 16th comes a little late. No choir, horns or gong, so the boss has somewhere to go.
  const SW = .17 * STEP, NORMAL = SECTIONS.length;
  const N_TUNE = `
    E5:3 G5:1= A5:4 -:2 G5:2 E5:2= D5:2= | E5:6v -:2 C5:2 D5:2= E5:2 G5:2= |
    D5:3 E5:1= G5:4 -:2 E5:2 D5:2= B4:2= | D5:7v -:9 |
    C5:3 D5:1= E5:2= G5:2 A5:4 G5:2= E5:2= | G5:6! E5:2= D5:4 B4:4= |`;
  const N_A1 = N_TUNE + `E5:3 D5:1= B4:2= D5:2 E5:4 G5:4= | A5:8v\\ -:8`;
  const N_A2 = N_TUNE + `E5:3 G5:1= A5:2 C6:2= B5:4= G5:4= | A5:10v -:6`;
  const N_HOOK = `
    A5:2' A5:2' G5:2 A5:4= C6:2= A5:4= | G5:3 E5:3= D5:2= E5:6v -:2 |
    A5:2' A5:2' G5:2 A5:4= C6:2= D6:4= | E6:6!v D6:2= C6:4= -:4 |
    C6:3 A5:3= G5:2= A5:4 C6:4= | B5:3 G5:3= E5:2= D5:6v -:2 |
    E5:2' E5:2' G5:2 A5:4= B5:2= G5:4= | A5:10v\\ -:6 |
    A5:2' A5:2' G5:2 A5:4= C6:2= A5:4= | G5:3 E5:3= D5:2= E5:6v -:2 |
    A5:2' A5:2' G5:2 A5:4= C6:2= D6:4= | E6:6!v D6:2= C6:4= -:4 |
    F5:3 A5:3= D6:2= C6:4 A5:4= | B5:3 G5:3= B5:2= D6:4 E6:4= |
    C6:4! A5:4= C6:4 D6:4= | E6:4! D6:4= B5:6=v -:2`;
  const NC_A = ['Am', 'Am', 'G', 'G', 'F', 'G', 'Em', 'Am'], NC_H = ['F', 'G', 'Am', 'C', 'F', 'G', 'Em', 'Am', 'F', 'G', 'Am', 'C', 'Dm', 'Em', 'F', 'G'];
  const NV = { Am: ['A3', 'C4', 'E4'], F: ['A3', 'C4', 'F4'], G: ['B3', 'D4', 'G4'], Em: ['G3', 'B3', 'E4'], Dm: ['A3', 'D4', 'F4'], C: ['G3', 'C4', 'E4'] };
  const NR = { Am: 'A1', F: 'F2', G: 'G2', Em: 'E2', Dm: 'D2', C: 'C2' };
  // shamisen off the beat, koto as falling and rising broken chords
  const nBed = c => { const [a, b, d] = NV[c]; return `${a}^ . . ${b} . . ${d}^ . ${a} . ${d}^ . . ${b} . ${a}`; };
  const nKoto = (c, k) => { const v = NV[c].map(n => midi(n)), u = [v[0] + 12, v[1] + 12, v[2] + 12, v[0] + 24]; return (k ? [3, 2, 1, 2, 3, 1, 2, 0] : [0, 1, 2, 3, 2, 1, 2, 3]).map((i, j) => ({ s: j * 2, n: u[i], v: j % 4 ? .5 : 1 })); };
  const NG = {
    walk: { odaiko: '6.........5.....', chu: '....6.....5.6...', shime: '6.346.346.346.44', kane: '7..45..47..45.4.' },
    walk2: { odaiko: '7.....4...6.....', chu: '....6..4..5.6.44', shime: '6.346.346.346.44', kane: '7..45..47..45.44', rim: '..4.....4.....4.' },
    run: { odaiko: '8.....5...7.....', chu: '..4.7..4..4.7.45', shime: '7345734573457345', kane: '7.457.457.457.45' },
    rest: { rim: '....4.......4..3', kane: '5.....4...5.....' },
    fill: { odaiko: '7.......7...7.7.', chu: '6.66..66.66.7777', shime: '6.34664466667788', rim: '....5.......5...' },
  };
  function nBand(x, b, c, o = {}) {
    const n = midi(NR[c]);
    [...(o.bass || 'X..x..X...x.X...')].forEach((q, i) => q !== '.' && x.add('bass', b * 16 + i, { n: q === 'x' && n + 12 < 48 ? n + 12 : n, len: 2, v: (q === 'x' ? .5 : .72) * (o.low || 1) }));
    if (o.shami) x.play('shami', cells(nBed(c)), b, o.shami);
    if (o.koto) x.play('koto', nKoto(c, b % 2), b, o.koto);
    if (o.str) x.pad('str', b, 1, NV[c], 0, o.str, .15);
    if (o.drums) x.drums(b, o.drums, o.hit || .9);
  }

  section('n_in', '出発', 4, x => {
    x.drums(0, { hyoshigi: '8.....8.........', shime: '........34455667' }); x.add('hit', 0, { d: 'odaiko', v: .8 });
    for (let b = 1; b < 4; b++) nBand(x, b, b === 3 ? 'G' : 'Am', { shami: .7, drums: b === 3 ? NG.fill : NG.walk, low: .9 });
    x.wind('fue', line('-:16 | -:8 E5:2! G5:2= A5:4=v | -:16 | -:8 D5:2 E5:2= G5:4=', 4), 0, .9);
  });
  section('n_a', '道中', 16, x => {
    x.wind('fue', line(N_A1, 8), 0, 1.25); x.wind('fue', line(N_A2, 8), 8, 1.25);
    for (let b = 0; b < 16; b++) nBand(x, b, NC_A[b % 8], { shami: .62, koto: b < 8 ? 0 : .95, str: b < 8 ? .35 : .55, drums: b % 8 === 7 ? NG.fill : b < 8 ? NG.walk : NG.walk2 });
    x.add('hit', 0, { d: 'kaneOpen', v: .7 });
  });
  section('n_b', '三味線', 8, x => {          // shamisen asks, koto and drums answer
    const L = ['A4^ . A4 C5 . A4 G4 . E4^ . G4 A4^ . . . .', 'D5^ . D5 C5 . A4 G4 . A4^ . . . E4 . G4 .', 'A4^ . A4 C5 . A4 G4 . E4^ . D4 E4^ . . . .', 'C5^ B4 G4 . E4^ . G4 . A4^ . . . . . . .',
      'E5^ . E5 D5 . C5 A4 . D5^ . C5 A4^ . . . .', 'G4^ . A4 C5 . D5 C5 . E5^ . . . D5 . C5 .', 'A4^ . A4 C5 . A4 G4 . E4^ . G4 A4^ . . . .', 'E4^ G4 A4 B4 D5^ . B4 . A4^ . A4 . A4^ . . .'];
    ['Am', 'F', 'C', 'Am', 'Am', 'F', 'Em', 'Am'].forEach((c, b) => { x.play('shami', cells(L[b]), b, 1.3); x.play('biwa', cells(L[b], -12).filter(n => n.v === 1), b, .7); nBand(x, b, c, { str: .45, drums: b === 7 ? NG.fill : NG.walk2 }); });
    [[12, 'A5 G5 E5 D5'], [44, 'E5 G5 A5 C6'], [58, 'E5 G5 A5 G5 E5 D5'], [76, 'A5 C6 A5 G5'], [108, 'G5 A5 C6 D6']].forEach(([s0, n]) => x.run('koto', s0, n, 0, .9, 1.3));
  });
  const nHook = (x, src, chords, o) => {
    const tune = line(src, chords.length); x.wind('fue', tune, 0, 1.2); if (o.shaku) x.wind('shaku', line(src, chords.length, -12), 0, .5);
    line(src, chords.length, -12).forEach(n => { for (let i = 0; i < n.len; i += 2) x.add('shami', n.s + i, { n: n.n, v: i ? .48 : .86, len: 1 }); });
    chords.forEach((c, b) => { nBand(x, b, c, { koto: .95, str: .75, bass: 'X.x.X.x.X.x.X.x.', drums: b % 8 === 7 ? NG.fill : NG.run, hit: .84 }); const n = midi(NR[c]) + 12; '0^ . 0 . 0^ . 0 0 . 0 0^ . 0 . 0^ .'.split(' ').forEach((t, i) => t !== '.' && x.add('cel', b * 16 + i, { n: n < 43 ? n + 12 : n, v: t === '0^' ? .55 : .35, len: 1 })); });
    x.add('hit', 0, { d: 'kaneOpen', v: .8 });
  };
  section('n_c', '駆ける', 16, x => nHook(x, N_HOOK, NC_H, {}));
  section('n_d', '小休止', 8, x => {          // the drums step back, the fight breathes
    x.wind('shaku', line('C5:6/v A4:2= G4:4= -:4 | B4:4 G4:4= E4:6=v -:2 | D4:4 F4:4= A4:7=v -:1 | G4:4 E4:8=v -:4 | C5:6/v D5:2= E5:4= -:4 | D5:4 B4:4= G4:6=v -:2 | A4:4 C5:4= E5:7=v -:1 | D5:4 B4:8=v\\ -:4', 8), 0, .75);
    ['F', 'Em', 'Dm', 'Am', 'F', 'G', 'Am', 'Em'].forEach((c, b) => nBand(x, b, c, { koto: 1.1, str: .7, shami: b < 4 ? 0 : .5, bass: b < 4 ? 'X...............' : 'X.....x...X.....', drums: b === 7 ? NG.fill : b < 4 ? NG.rest : Object.assign({}, NG.rest, { shime: '4...4.4.4...4.4.', chu: '..........4.....' }) }));
  });
  section('n_a2', '道中・二', 8, x => {       // the tune again, two flutes
    x.wind('fue', line(N_A2, 8), 0, 1.25); x.wind('shaku', line(N_A2, 8, -12), 0, .55);
    NC_A.forEach((c, b) => nBand(x, b, c, { shami: .6, koto: .95, str: .6, drums: b === 7 ? NG.fill : NG.walk2 })); x.add('hit', 0, { d: 'kaneOpen', v: .7 });
  });
  section('n_c2', '駆ける・二', 8, x => nHook(x, N_HOOK.split('|').slice(8).join('|'), NC_H.slice(8), { shaku: 1 }));
  section('n_t', 'ひと回り', 4, x => {        // drums alone for a moment, then round again
    x.drums(0, { odaiko: '8.....7...8.....', chu: '..6.77..6.6.77..', shime: '7.447.447.447.44', kane: '7..45..47..45.4.' }); x.drums(1, { odaiko: '8.....7.....8...', chu: '7.66..77.66.7.66', shime: '7.447.447.447.44', kane: '7..45..47..45.44' });
    x.drums(2, NG.walk2); x.drums(3, NG.fill); ['Am', 'Am', 'F', 'G'].forEach((c, b) => nBand(x, b, c, { shami: b > 1 ? .8 : 0, bass: b > 1 ? null : 'X...............' }));
    x.play('shami', cells('A4^ . . A4 . . A4^ . . . C5^ . A4 . . .'), 0, 1.3); x.play('shami', cells('A4^ . . A4 . . G4^ . . . E4^ . G4 . . .'), 1, 1.3); x.wind('fue', line('-:8 A4:2! C5:2= D5:4= | E5:12=v\\ -:4', 2), 2, 1.1);
  });
  for (const sec of SECTIONS.slice(NORMAL)) for (const e of sec.events) { if (e.s % 2) e.late = SW; e.v *= { hit: 1.36, shami: 1.3, biwa: 1.3, koto: 1.2, pad: 1.7, bass: 1.35, wind: 1.3, cel: 1.6 }[e.k] || 1; if (e.k === 'bass') e.v = Math.min(1, e.v); }
  const pub = ({ id, name, bars, bar }) => ({ id, name, bars, bar });
  // first bar, where the repeat goes back to, and the bar after the last
  const SONGS = {
    normal: { first: SECTIONS[NORMAL].bar, loop: SECTIONS[NORMAL + 1].bar, end: SECTIONS.reduce((a, s) => a + s.bars, 0), sections: SECTIONS.slice(NORMAL).map(pub) },
    boss: { first: 0, loop: LOOP_BAR, end: TOTAL, sections: SECTIONS.slice(0, BOSS_SECTIONS).map(pub) },
  };
  const BRIDGE = SECTIONS[BOSS_SECTIONS];

  // ================================================================ 勝利の曲
  // D, bright five-note scale. A short fanfare at the fight's own tempo, a round of ceremonial clapping, then an easy festival bounce that repeats under the result screen.
  const W_FAN = { hit: .95, wind: .95, chord: .9, vln: .9 }, W_LOOP = { hit: 1.12, shami: 1.36, biwa: 1.05, koto: 1, pad: 1.45, bass: 1.08, wind: 1.1, chord: .85, horn: .85 };
  const W_BPM = 126, W_STEP = 60 / W_BPM / 4, WIN = SECTIONS.length, WARP = [0, 4 / 3, 8 / 3, 10 / 3];
  Object.assign(PCS, { DM: [2, 6, 9], GM: [7, 11, 2], AM: [9, 1, 4], Bm: [11, 2, 6], Em: [4, 7, 11], 'F#m': [6, 9, 1] });
  const WV = { DM: ['A3', 'D4', 'F#4'], Bm: ['B3', 'D4', 'F#4'], GM: ['B3', 'D4', 'G4'], AM: ['A3', 'C#4', 'E4'], Em: ['B3', 'E4', 'G4'], 'F#m': ['A3', 'C#4', 'F#4'] };
  const WR = { DM: 'D2', Bm: 'B1', GM: 'G2', AM: 'A1', Em: 'E2', 'F#m': 'F#2' };
  // second voice: nearest chord note at least a third below; at(step) gives the chord
  const below = (notes, at) => notes.map(n => { const pc = PCS[at(n.s)]; let m = n.n - 3; while (!pc.includes(m % 12)) m--; return Object.assign({}, n, { n: m }); });
  const CLAP = [{ clap: '9.9.9...9.9.9...' }, { clap: '9.9.9...9.......' }];      // three, three, three and one

  section('w_fan', '勝ちどき', 6, x => {      // enters on the last beat of bar 1; the big stroke is five beats later
    x.drums(0, { dai: '............9...', dora: '............9...', hyoshigi: '............9...', chu: '.............678', shime: '.............789' });
    x.run('koto', 12, 'A4 D5 E5 A5', 0, 1, 1.7); x.chord(0, 'D', 0, 1, 4, .01, 12); x.add('horn', 12, { n: midi('D3'), len: 3, v: .9 }); x.bass(0, 'D', '............X...');
    const tune = line('D5:3! E5:3= A5:2! B5:2 A5:2= B5:4! | D6:10!v A5:2 B5:2= D6:2= | E6:4!v D6:2= B5:2= D6:4! B5:2= A5:2= | D6:14!v -:2', 4), at = s => ['GM', 'AM', 'DM', 'DM', 'GM', 'AM', 'DM', 'DM'][s >> 3];
    x.wind('fue', tune, 1, 1.1); x.wind('shaku', line('D5:3! E5:3= A5:2! B5:2 A5:2= B5:4! | D6:10!v A5:2 B5:2= D6:2= | E6:4!v D6:2= B5:2= D6:4! B5:2= A5:2= | D6:14!v -:2', 4, -12), 1, .9);
    x.strings(tune, 1, 1); x.strings(below(tune, at), 1, .75);
    tune.forEach(n => { for (let i = 0; i < Math.min(n.len, 8); i++) x.add('shami', 16 + n.s + i, { n: n.n - 12, v: i === 0 ? 1.2 : i % 2 ? .5 : .75, len: 1 }); });
    x.chord(1, 'GM', 0, 1, 8, .02); x.chord(1, 'AM', 0, 1.1, 8, .02, 8); x.chord(2, 'DM', 0, 1.3, 16, .01); x.chord(3, 'GM', 0, 1.05, 8, .02); x.chord(3, 'AM', 0, 1.15, 8, .02, 8); x.chord(4, 'DM', 0, 1.15, 14, .01);
    [[1, 0, 'G2', 3], [1, 3, 'G2', 3], [1, 6, 'G2', 2], [1, 8, 'A2', 4], [1, 12, 'A2', 4], [2, 0, 'D3', 10], [2, 10, 'D3', 2], [2, 12, 'D3', 4], [3, 0, 'G2', 6], [3, 6, 'G2', 2], [3, 8, 'A2', 4], [3, 12, 'A2', 4], [4, 0, 'D3', 14]].forEach(([b, s, n, len]) => x.add('horn', b * 16 + s, { n: midi(n), len, v: s ? .85 : 1 }));
    [['GM', 'AM'], ['DM', 'DM'], ['GM', 'AM'], ['DM', 'DM']].forEach(([p, q], i) => [p, q].forEach((c, h) => { if (i === 3 && h) return; for (let s = 0; s < 8; s += i === 3 ? 8 : 2) x.add('bass', (i + 1) * 16 + h * 8 + s, { n: midi(WR[c]), len: i === 3 ? 8 : 2, v: .95 }); }));
    x.drums(1, { dai: '9..9..9.9...9...', chu: '7.77.77.9.8.9999', shime: '8448448484888999' }); x.drums(2, { dai: '9.........9.9...', dora: '9...............', kaneOpen: '9...............', odaiko: '......8...8.8.8.', chu: '......77.7.7.777', shime: '9...4.774.7.7.77' });
    x.drums(3, { dai: '9.....9.9...9.9.', chu: '7.7.7.7.9.9.9999', shime: '8448448484888999', kane: '7.4.7.4.7.4.7.7.' }); x.drums(4, { dai: '9.......9.......', dora: '8...............', kaneOpen: '9...............' }); x.drums(5, { dai: '9.......9.......', kaneOpen: '........7.......', tsuzumi: '..............7.', shime: '............4.57' });
    x.drums(4, CLAP[0]); x.drums(5, CLAP[1]); [0, 8, 16, 24].forEach(s => x.add('biwa', 64 + s, { n: midi('D3'), len: 2, v: .9 }));
    [['D4', 'A4', 'D5', 'F#5']].forEach(c => c.forEach((n, i) => { x.add('koto', 32 + i, { n: midi(n), v: 1.7, len: 8 }); x.add('koto', 64 + i, { n: midi(n), v: 1.6, len: 8 }); x.add('koto', 88, { n: midi(n), v: 1.2, len: 8 }); })); x.run('koto', 92, 'D5 E5 F#5 A5', 0, .6, 1.1);
  });

  const W_A = `
    A5:2 B5:2= A5:4 F#5:2 A5:2= E5:4 | D5:2 E5:2= F#5:4 A5:6=v -:2 |
    B5:2 D6:2= B5:4 A5:2 B5:2= F#5:4 | E5:2 F#5:2= A5:4 E5:6=v -:2 |
    A5:2 B5:2= A5:4 F#5:2 A5:2= E5:4 | D5:2 E5:2= F#5:4 B5:6=!v -:2 |
    D6:4! B5:2 A5:2= B5:2 A5:2= F#5:4= | E5:4 F#5:2 E5:2= D5:6=v -:2`;
  const W_C = `
    B5:6! A5:2= B5:4 D6:4= | E6:6!v D6:2= B5:4= A5:4= |
    A5:6! F#5:2= A5:4 B5:4= | B5:2 A5:2= F#5:8=v -:4 |
    B5:6! A5:2= B5:4 D6:4= | E6:4! F#6:4= E6:4= D6:4= |
    B5:2 D6:2= B5:4 A5:2 B5:2= F#5:4 | E5:4! F#5:2 A5:2= B5:4! A5:4=`;
  const WC_A = [['DM', 'DM'], ['Bm', 'Bm'], ['GM', 'DM'], ['AM', 'AM'], ['DM', 'DM'], ['Bm', 'Bm'], ['GM', 'Bm'], ['AM', 'DM']];
  const WC_C = [['GM', 'GM'], ['AM', 'AM'], ['F#m', 'F#m'], ['Bm', 'Bm'], ['GM', 'GM'], ['AM', 'AM'], ['GM', 'Bm'], ['Em', 'AM']];
  const WG = {
    a: { odaiko: '7.......5.......', chu: '....4.......4.5.', shime: '6..34.4.6..34.44', kane: '6...4.4.7...4.4.' },
    a2: { odaiko: '8.....4.6.......', chu: '....5..45...5.5.', shime: '7..45.4.7..45.45', kane: '7..34.4.7..34.4.', clap: '....5.......5...' },
    b: { rim: '....5.......5..3', shime: '4.....3.4...3.3.', odaiko: '6...............' },
    c: { odaiko: '9.....5.8.....5.', chu: '..4.6..5..4.6.56', shime: '7.456.457.456.45', kane: '7.4.7.4.7.4.7.44', clap: '....7.......7...' },
    fill: { odaiko: '8.......7...7.7.', chu: '6..66.6.7..77.77', shime: '6..56.6.7..77.78', kane: '7...4.4.7...7.7.' },
  };
  function wBand(x, b, [p, q], o) {
    [p, q].forEach((c, h) => {
      const v = WV[c], s = b * 16 + h * 8, r = midi(WR[c]);
      x.add('bass', s, { n: r, len: 4, v: .85 }); x.add('bass', s + 6, { n: r < 36 ? r + 12 : r, len: 2, v: .55 });
      if (o.shami) [[0, 0, .6], [3, 1, .45], [4, 2, 1], [6, 1, .6]].forEach(([d, i, g0]) => x.add('shami', s + d, { n: midi(v[i]), v: g0 * o.shami, len: 1 }));
      if (o.koto) (h ^ b & 1 ? [3, 2, 1, 0] : [0, 1, 2, 3]).forEach((i, j) => x.add('koto', s + j * 2, { n: midi(v[i % 3]) + (i === 3 ? 24 : 12), v: (j % 2 ? .6 : 1) * o.koto, len: 2 }));
      if (o.str && (h === 0 || p !== q)) for (const n of v) x.add('pad', s, { p: 'str', n: midi(n), len: p === q ? 16 : 8, v: o.str, swell: .12 });
      if (o.chord && (h === 0 || p !== q)) x.chord(b, c, 0, o.chord, p === q ? 16 : 8, .06, h * 8);
    });
    if (o.drums) x.drums(b, o.drums, o.hit || 1);
  }
  section('w_a', '祭りばやし', 8, x => {
    x.wind('fue', line(W_A, 8), 0, 1.15); WC_A.forEach((c, b) => wBand(x, b, c, { shami: .8, str: .4, drums: b === 7 ? WG.fill : WG.a })); x.add('hit', 0, { d: 'kaneOpen', v: .7 });
    [[28, 'A4 B4 D5 F#5'], [60, 'E5 F#5 A5 B5'], [92, 'B4 D5 F#5 B5'], [122, 'D5 F#5 A5 B5 D6 E6']].forEach(([s, n]) => x.run('koto', s, n, 0, .75, 1.05)); [1, 3, 5].forEach(b => x.add('hit', b * 16 + 14, { d: 'tsuzumi', v: .8 }));
  });
  section('w_a2', '祭りばやし・二', 8, x => {
    x.wind('fue', line(W_A, 8), 0, 1.15); x.wind('shaku', line(W_A, 8, -12), 0, .6); WC_A.forEach((c, b) => wBand(x, b, c, { shami: .8, koto: 1, str: .55, drums: b === 7 ? WG.fill : WG.a2 })); x.add('hit', 0, { d: 'kaneOpen', v: .7 });
  });
  section('w_b', '三味線と琴', 8, x => {      // shamisen asks, shakuhachi and koto answer; the drums step back
    const L = ['B4^ . B4 . D5^ . B4 A4 F#4^ . A4 . B4^ . . .', 'E5^ . E5 . G5^ . E5 D5 B4^ . D5 . E5^ . . .', 'D5^ . D5 . E5^ . D5 B4 A4^ . B4 . D5^ . . .', 'E4^ . G4 . A4^ . B4 . D5^ . B4 . A4^ . G4 .'];
    L.forEach((c, i) => { x.play('shami', cells(c), i * 2, 1.35); x.play('biwa', cells(c, -12).filter(n => n.v === 1), i * 2, .75); });
    x.wind('shaku', line('-:16 | F#5:4! E5:2= D5:2= B4:6=v -:2 | -:16 | A4:4 B4:2 D5:2= E5:6=v -:2 | -:16 | F#5:4! A5:2 F#5:2= E5:4= D5:4= | -:16 | -:16', 8), 0, .95);
    [[20, 'B4 D5 F#5 B5'], [28, 'B5 A5 F#5 D5'], [52, 'A4 C#5 E5 A5'], [60, 'A5 E5 C#5 A4'], [84, 'D5 F#5 A5 D6'], [92, 'D6 A5 F#5 D5']].forEach(([s, n]) => x.run('koto', s, n, 0, .8, 1.2));
    x.play('shami', cells('A4^ . . A4 A4^ . B4 . D5^ . E5 . A5^ . A5 .'), 7, 1.35);
    [['Bm', 'Bm'], ['Bm', 'Bm'], ['Em', 'Em'], ['AM', 'AM'], ['GM', 'GM'], ['DM', 'DM'], ['Em', 'Em'], ['AM', 'AM']].forEach((c, b) => wBand(x, b, c, { str: .5, drums: b === 7 ? { odaiko: '7...7...8...8.8.', chu: '5..55.5.6..67.78', shime: '5..55.6.7..78.89' } : WG.b })); [0, 2, 4].forEach(b => x.add('hit', b * 16 + 14, { d: 'tsuzumi', v: .9 }));
  });
  section('w_c', '晴れ舞台', 8, x => {        // everyone in, high over the rising chords
    const t = line(W_C, 8); x.wind('fue', t, 0, 1.15); x.wind('shaku', line(W_C, 8, -12), 0, .7); x.strings(t, 0, .6); x.strings(below(t, s => WC_C[s >> 4][(s >> 3) & 1]), 0, .5);
    WC_C.forEach((c, b) => { wBand(x, b, c, { shami: .8, koto: 1.05, chord: .5, drums: b === 7 ? WG.fill : WG.c }); x.add('horn', b * 16, { n: midi(WR[c[0]]) + (midi(WR[c[0]]) < 38 ? 12 : 0), len: 12, v: .6 }); }); x.add('hit', 0, { d: 'kaneOpen', v: .9 }); boom(x, 0, .5);
  });
  section('w_tag', '手締め', 4, x => {        // the fanfare's figure in the easy tempo, then the claps, and round again
    const src = 'D5:4! E5:2 A5:2= B5:2 A5:2= B5:4! | D6:12!v -:4', t = line(src, 2); x.wind('fue', t, 0, 1.15); x.wind('shaku', line(src, 2, -12), 0, .8); x.strings(t, 0, .7);
    t.forEach(n => x.add('shami', n.s, { n: n.n - 12, v: 1.3, len: 1 })); wBand(x, 0, ['GM', 'AM'], { chord: .7, koto: 1 }); x.chord(1, 'DM', 0, .8, 12, .02); x.add('bass', 16, { n: midi('D2'), len: 8, v: .95 }); x.add('horn', 0, { n: midi('G2'), len: 8, v: .7 }); x.add('horn', 8, { n: midi('A2'), len: 8, v: .75 }); x.add('horn', 16, { n: midi('D3'), len: 12, v: .8 });
    x.drums(0, { odaiko: '9...7.7.7.7.9...', chu: '7...6.6.6.6.7.77', shime: '7..46.6.6.6.7.77' }); x.drums(1, { dai: '8...............', kaneOpen: '8...............', chu: '........5..56.67', shime: '........5..56.67' });
    x.drums(2, CLAP[0]); x.drums(3, CLAP[1]); x.drums(2, { odaiko: '8.......8.......' }); x.drums(3, { odaiko: '8.......9.......', kaneOpen: '........6.......', shime: '...........34.56', tsuzumi: '............8...' });
    [32, 40, 48, 56].forEach((s, i) => { x.add('biwa', s, { n: midi('D3'), len: 2, v: .8 }); ['D4', 'A4', 'D5'].forEach(n => x.add('koto', s, { n: midi(n), v: i === 3 ? 1.3 : .8, len: 8 })); }); x.run('koto', 60, 'D5 E5 F#5 A5', 0, .6, 1.1);
  });
  // levels, and the bounce: each beat is a triplet, its last sixteenth a short pick-up
  const warp = s => { const f = Math.floor(s); return Math.floor(f / 4) * 4 + WARP[f % 4]; };
  SECTIONS.slice(WIN).forEach((sec, i) => { const lift = i ? W_LOOP : W_FAN, up = sec.id === 'w_a' ? 1.12 : 1; for (const e of sec.events) { e.v *= (lift[e.k] || 1) * up; if (e.k === 'bass') e.v = Math.min(1, e.v); if (i) { e.st = W_STEP; e.late = (warp(e.s) - e.s) * W_STEP; if (e.len) e.wl = warp(e.s + e.len) - warp(e.s); } } });
  const FAN = SECTIONS[WIN], W_LEN = SECTIONS.slice(WIN + 1).reduce((a, s) => a + s.bars, 0);
  SONGS.win = { first: FAN.bar, loop: SECTIONS[WIN + 1].bar, end: SECTIONS[WIN + 1].bar + W_LEN, sections: SECTIONS.slice(WIN).map(pub) };
  const W_BAR = W_STEP * 16, W_ACCENT = 5 * 4 * STEP;      // from the first stroke of the fanfare to its big one

  // ---------------------------------------------------------------- 演奏
  // Level of each part (linear). Measured on the rendered mix, see README.
  const DRUM_OUT = .52;
  const MIX = { shami: .92, koto: .4, biwa: .95, drums: 1.25, sho: .2, str: .2, bass: .36, sub: .22, shaku: .31, fue: .17, chord: .58, vln: .5, cel: .58, horn: .72 };
  const PAN = { shami: -.34, koto: .45, biwa: -.15, sho: .1, str: 0, bass: 0, shaku: .06, fue: -.12 };
  const SEND = { shami: .16, koto: .26, biwa: .22, drums: .14, sho: .4, str: .25, bass: 0, shaku: .34, fue: .5, chord: .28, vln: .34, cel: .2, horn: .3 };
  const DRUM = { dai: [1.35, 0], odaiko: [1, 0], chu: [.62, -.42], chuHi: [.5, .46], shime: [.42, .16], rim: [.34, -.4], kane: [.17, .42], kaneOpen: [.24, .42], hyoshigi: [.5, 0], tsuke: [.5, .2], orin: [.22, -.1], dora: [.42, .12], riser: [.3, 0], clap: [.62, .08], tsuzumi: [.42, -.28] };

  function create(Tone, opt = {}) {
    const nodes = [], own = n => (nodes.push(n), n), live = new Set();
    const only = opt.only ? new Set([].concat(opt.only)) : null;          // for measuring one part
    const T = () => (opt.transport || Tone.Transport);
    let bank = null, making = null, built = null, ids = [], playing = false, song = 'boss', began = { t: 0, bar: 0 }, disposed = false, level = opt.volume == null ? .8 : opt.volume;

    const used = {}, extra = {}, more = {}; SECTIONS.forEach((s, i) => { const to = i < BOSS_SECTIONS ? used : i < WIN ? extra : more; for (const e of s.events) if (e.n != null && e.k !== 'wind' && e.k !== 'bass' && e.k !== 'chord') { const k = e.k === 'pad' ? e.p : e.k; (to[k] = to[k] || new Set()).add(e.n); } });
    async function make(progress) {
      const ctx = Tone.getContext().rawContext, sr = ctx.sampleRate, half = 22050, jobs = [], b = {};
      const put = (key, rate, fn) => jobs.push(() => { const d = [].concat(fn(rate)), buf = ctx.createBuffer(d.length, d[0].length, rate); d.forEach((x, c) => buf.copyToChannel ? buf.copyToChannel(x, c) : buf.getChannelData(c).set(x)); b[key] = new Tone.ToneAudioBuffer(buf); });
      // one sound for every two semitones at most: the neighbour is played a little faster
      const grid = (kind, gap, rate, fn) => { let last = -99; [...(used[kind] || [])].sort((p, q) => p - q).forEach(n => { if (n - last >= gap) { last = n; put(kind + n, rate, r => fn(r, n, rng(n * 131 + 7))); } b.map = b.map || {}; b.map[kind + n] = [kind + last, Math.pow(2, (n - last) / 12)]; }); b.map = b.map || {}; const have = [...new Set(Object.keys(b.map || {}).filter(k => k.startsWith(kind)).map(k => +b.map[k][0].slice(kind.length)))];
        for (const set of [extra, more]) [...(set[kind] || [])].sort((p, q) => p - q).forEach(n => { if (b.map[kind + n]) return; let m = have.find(h => n - h >= 0 && n - h < gap); if (m == null) { m = n; have.push(n); put(kind + n, rate, r => fn(r, n, rng(n * 131 + 7))); } b.map[kind + n] = [kind + m, Math.pow(2, (n - m) / 12)]; }); };
      grid('shami', 1, sr, shamisen); grid('biwa', 2, sr, (r, n, rnd) => shamisen(r, n, rnd)); grid('koto', 2, sr, koto); grid('sho', 3, half, sho); grid('str', 3, half, strings); grid('vln', 2, half, violins); grid('cel', 2, half, cellos); grid('horn', 2, half, horns);
      for (const c in TUTTI) put('chord' + c, half, q => tutti(q, c));
      Object.keys(KIT).forEach((k, i) => { put(k, sr, r => KIT[k](r, rng(i * 71 + 3))); if (/^(chu|shime|kane|odaiko|dai|clap)$/.test(k)) put(k + '#2', sr, r => KIT[k](r, rng(i * 71 + 40))); });
      put('ir', sr, r => new Float32Array(8));
      let t0 = Date.now();
      for (let i = 0; i < jobs.length; i++) { jobs[i](); if (Date.now() - t0 > 24) { progress && progress((i + 1) / jobs.length); await new Promise(r => setTimeout(r, 0)); t0 = Date.now(); } }
      // hall: short early echoes and a dark 2.3 s tail, different left and right
      const n = Math.floor(2.3 * sr), ir = ctx.createBuffer(2, n, sr);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c), r = rng(901 + c * 77); let lp = 0, e = 0; for (let i = 0; i < n; i++) { const t = i / sr, k = .6 * Math.exp(-t * 1.7) + .07; lp += k * (r() - lp); d[i] = t < .018 ? 0 : lp * Math.exp(-t * 2.9); } [.013, .021, .034, .047].forEach((t, j) => { d[Math.floor((t + c * .003) * sr)] += (j % 2 ? -.5 : .6) / (j + 1); }); for (let i = 0; i < n; i++) e += d[i] * d[i]; e = Math.sqrt(e); for (let i = 0; i < n; i++) d[i] /= e; }
      b.ir = new Tone.ToneAudioBuffer(ir); progress && progress(1); bank = b;
    }
    const ready = progress => making || (making = make(progress));

    function build() {
      const out = own(new Tone.Gain(0)), dest = opt.destination || Tone.getDestination();
      out.connect(dest);
      const clip = own(new Tone.WaveShaper(v => { const a = Math.abs(v), s = Math.sign(v); return a < .6 ? v : s * (.6 + .34 * Math.tanh((a - .6) / .34)); }, 2049)).connect(out);
      const comp = own(new Tone.Compressor({ threshold: -18, ratio: 2.6, attack: .012, release: .16, knee: 10 })).connect(clip);
      const duck = own(new Tone.Gain(1)).connect(comp), air = own(new Tone.Filter({ type: 'highshelf', frequency: 2600, gain: 6.5 })).connect(duck);
      const bus = own(new Tone.Gain(opt.drive || .33)).connect(air), rev = own(new Tone.Convolver({ url: bank.ir, normalize: false })), revOut = own(new Tone.Gain(.9)).connect(bus);
      const dAir = own(new Tone.Filter({ type: 'highshelf', frequency: 2400, gain: 5 })).connect(clip), drumBus = own(new Tone.Gain(DRUM_OUT)).connect(dAir);
      const cut = own(new Tone.Filter(180, 'highpass')).connect(revOut); rev.connect(cut);
      const ch = {};
      for (const k in MIX) { const g0 = own(new Tone.Gain(!only || only.has(k) ? MIX[k] : 0)); if (PAN[k]) g0.connect(own(new Tone.Panner(PAN[k])).connect(bus)); else g0.connect(k === 'drums' ? drumBus : bus); if (SEND[k]) g0.connect(own(new Tone.Gain(SEND[k])).connect(rev)); ch[k] = g0; }
      const dr = {}; for (const k in DRUM) { const p = own(new Tone.Panner(DRUM[k][1])).connect(ch.drums); if (k === 'hyoshigi' || k === 'orin' || k === 'dai') p.connect(own(new Tone.Gain(k === 'dai' ? .28 : .35)).connect(rev)); dr[k] = p; }
      const bass = own(new Tone.MonoSynth({ oscillator: { type: 'sawtooth' }, envelope: { attack: .004, decay: .22, sustain: .35, release: .06 }, filter: { type: 'lowpass', Q: 1.2, rolloff: -24 }, filterEnvelope: { attack: .002, decay: .16, sustain: .25, release: .08, baseFrequency: 130, octaves: 3 } })).connect(ch.bass);
      const sub = own(new Tone.Synth({ oscillator: { type: 'custom', partials: [1, .22, .08] }, envelope: { attack: .008, decay: .3, sustain: .6, release: .07 } })).connect(ch.sub);
      built = { out, duck: duck.gain, ch, dr, bass, sub, wind: { shaku: flute(ch.shaku, false), fue: flute(ch.fue, true) }, last: {} };
    }

    // 尺八 / 笛: one held voice, so that notes can slide into each other
    function flute(to, high) {
      const amp = own(new Tone.Gain(0)).connect(to), trem = own(new Tone.Gain(1)).connect(amp);
      const body = own(new Tone.Oscillator({ type: 'custom', partials: high ? [1, .30, .16, .07, .03] : [1, .42, .20, .10, .05, .025], frequency: 440 })).connect(trem);
      const edgeG = own(new Tone.Gain(0)).connect(trem), edge = own(new Tone.Oscillator({ type: 'custom', partials: [0, .5, .7, .6, .45, .35, .22, .14], frequency: 440 })).connect(edgeG);
      const airG = own(new Tone.Gain(0)).connect(to), air = own(new Tone.Filter({ type: 'bandpass', frequency: 900, Q: high ? 1.6 : 1.1 })).connect(airG), noise = own(new Tone.Noise('white')).connect(air);
      const vibG = own(new Tone.Gain(0)), vib = own(new Tone.Oscillator(high ? 5.9 : 5.1, 'sine')).connect(vibG);
      vibG.connect(body.detune); vibG.connect(edge.detune);
      const tg = own(new Tone.Gain(.0032)); vibG.connect(tg); tg.connect(trem.gain);
      return { amp: amp.gain, body, edge, edgeG: edgeG.gain, airG: airG.gain, air, noise, vib, vibG: vibG.gain, high, all: [body, edge, noise, vib], params: [amp.gain, edgeG.gain, airG.gain, vibG.gain, body.frequency, edge.frequency, air.frequency] };
    }
    function blow(w, e, t) {
      const f = hz(e.n), L = len(e), fx = e.fx || '', hard = fx.includes('!'), tied = fx.includes('=') && e.prev != null, slide = fx.includes('/');
      const v = e.v * (hard ? 1.08 : .94), end = t + L * (fx.includes("'") ? .5 : 1), off = Math.max(t + .05, end - (e.len <= 2 ? .012 : .035));
      const fq = [[w.body.frequency, 1], [w.edge.frequency, 1], [w.air.frequency, w.high ? 1.5 : 2]];
      const at = tied ? .035 : hard ? .022 : .045;
      if (tied) { const g0 = slide ? .13 : .032; fq.forEach(([p, m]) => { p.setValueAtTime(hz(e.prev) * m, t); p.exponentialRampToValueAtTime(f * m, t + g0); }); w.amp.setTargetAtTime(v, t, .02); }
      else {
        const from = slide ? Math.pow(2, -1.6 / 12) : hard ? Math.pow(2, -.7 / 12) : Math.pow(2, -.25 / 12), g0 = slide ? .12 : .05;
        fq.forEach(([p, m]) => { p.setValueAtTime(f * m * from, t); p.exponentialRampToValueAtTime(f * m, t + g0); });
        w.amp.setTargetAtTime(0, Math.max(0, t - .001), .004); w.amp.setTargetAtTime(v, t + .008, at / 2.2);
      }
      if (e.len >= 6) w.amp.setTargetAtTime(v * .8, t + .25, .35);
      // breath: a burst at the start of a hard note, then a thin stream
      const puff = (tied ? .10 : hard ? .75 : .32) * v; w.airG.setTargetAtTime(puff, t, .006); w.airG.setTargetAtTime(.10 * v, t + .05, .05);
      w.edgeG.setTargetAtTime(hard ? .5 : .16, t, .01); w.edgeG.setTargetAtTime(hard ? .2 : .1, t + .09, .12);
      const deep = fx.includes('v') ? (w.high ? 26 : 34) : e.len >= 4 ? 12 : 0; w.vibG.setTargetAtTime(0, t, .015); if (deep) w.vibG.setTargetAtTime(deep, t + Math.min(.28, L * .35), .16);
      if (fx.includes('\\')) { const s = Math.max(t + .2, end - .32); fq.forEach(([p, m]) => { p.setValueAtTime(f * m, s); p.exponentialRampToValueAtTime(f * m * Math.pow(2, -2.2 / 12), end); }); w.amp.setTargetAtTime(0, s + .06, .09); w.airG.setTargetAtTime(.22 * v, s, .05); w.airG.setTargetAtTime(0, end - .05, .03); }
      else if (!e.joined) { w.amp.setTargetAtTime(0, off, e.len <= 2 ? .008 : .022); w.airG.setTargetAtTime(0, off, .025); }
    }

    // env: {hold, in, out, v} shapes a note that has to swell or be cut short
    function shot(key, to, t, gain, rate = 1, env) {
      const context = built.out.context, s = new Tone.ToneBufferSource({ context, url: bank[key], playbackRate: rate, loop: !!(env && env.loop), fadeIn: 0, fadeOut: 0 });
      let g = null;
      if (env) {
        g = new Tone.Gain({ context, gain: 0 }).connect(to); s.connect(g); const end = t + env.hold;
        g.gain.setValueAtTime(env.in ? 0 : gain, t); if (env.in) g.gain.linearRampToValueAtTime(gain, t + env.in);
        g.gain.setValueAtTime(gain, end - env.out); g.gain.linearRampToValueAtTime(0, end);
      } else s.connect(to);
      s.t0 = t; live.add(s); s.onended = () => { live.delete(s); if (context.isOffline) return; s.dispose(); if (g) g.dispose(); };   // offline, the graph is rendered after the clock has run
      s.start(t, 0, undefined, env ? 1 : gain); if (env) s.stop(t + env.hold + .02); return s;
    }
    const jit = () => Math.random() * .005, len = e => (e.wl || e.len) * (e.st || STEP);
    function perform(e, t) {
      const b = built;
      if (e.k === 'hit') {
        if ((e.d === 'dai' || e.d === 'odaiko') && e.v > .8) { b.duck.setTargetAtTime(e.d === 'dai' ? .55 : .74, t, .004); b.duck.setTargetAtTime(1, t + .07, .07); }
        const alt = bank[e.d + '#2'] && (b.last[e.d] = !b.last[e.d]) ? '#2' : '';
        shot(e.d + alt, b.dr[e.d], t + (e.v < .6 ? jit() : 0), DRUM[e.d][0] * Math.pow(e.v, 1.35), 1 + (Math.random() - .5) * .016);
      } else if (e.k === 'wind') blow(b.wind[e.who], e, t);
      else if (e.k === 'bass') { b.bass.triggerAttackRelease(hz(e.n), len(e) * .9, t, e.v); b.sub.triggerAttackRelease(hz(e.n < 31 ? e.n + 12 : e.n), len(e) * .85, t, e.v); }
      else if (e.k === 'pad') { const [key, r] = bank.map[e.p + e.n], L = len(e); shot(key, b.ch[e.p], t, e.v, r, { loop: true, hold: L + .06, in: Math.min(e.swell, L * .6), out: e.p === 'vln' ? .07 : Math.min(.5, L * .3) }); }
      else if (e.k === 'chord') { const L = len(e); shot('chord' + e.c, b.ch.chord, t, e.v, Math.pow(2, e.tr / 12), { loop: true, hold: L + .07, in: Math.min(e.swell, L * .7), out: Math.min(.12, L * .3) }); }
      else if (e.k === 'horn') { const [key, r] = bank.map['horn' + e.n]; shot(key, b.ch.horn, t, Math.pow(e.v, 1.2), r, { hold: Math.min(1.6 / r, len(e) + .03), in: 0, out: .07 }); }
      else {
        const [key, r] = bank.map[e.k + e.n], v = Math.pow(e.v, 1.2), env = e.k === 'koto' && e.len < 8 ? { hold: 1.1, in: 0, out: .35 } : null;
        const s = shot(key, b.ch[e.k], t + (e.v < .7 ? jit() : 0), v, r * (1 + (Math.random() - .5) * .0016), env);
        if (e.bend) { s.playbackRate.setValueAtTime(r, t + .12); s.playbackRate.linearRampToValueAtTime(r * Math.pow(2, 1 / 12), t + .3); s.playbackRate.linearRampToValueAtTime(r, t + .62); }   // 押し手
      }
    }

    // ties need to know whether the next note joins on
    for (const s of SECTIONS) { const by = {}; s.events.filter(e => e.k === 'wind').sort((p, q) => p.s - q.s).forEach(e => { const l = by[e.who]; if (l) l.joined = l.s + l.len === e.s && e.fx.includes('=') && !l.fx.includes('\\'); if (l && l.s + l.len !== e.s) e.prev = null; by[e.who] = e; }); }

    function start(where, at) {
      if (!bank) throw new Error('call ready() first');
      if (disposed) return; if (playing) halt(); if (!built) build();
      const tr = T(), sec = SECTIONS.find(s => s.id === (SONGS[where] ? SONGS[where].sections[0].id : where)) || SECTIONS[0];
      tr.stop(); tr.bpm.value = sec.bar > FAN.bar ? W_BPM : BPM; tr.swing = 0;
      // events that share a step are sent together: one timer per step
      const steps = new Map(); for (const s of SECTIONS) for (const e of s.events) (steps.get(e.s) || steps.set(e.s, []).get(e.s)).push(e);
      ids = [...steps].map(([s, list]) => tr.schedule(t => { if (s === FAN.bar * 16 + 12) { loopTo(SONGS.win.loop, SONGS.win.end); cut(t); } if (playing) for (const e of list) perform(e, t + (e.late || 0)); }, `${s} * 16n`.replace(/^(\d+) \* 16n$/, (_, n) => `0:0:${n}`)));
      // the hand-over: bridge -> bar 0 of the boss, then the boss repeats as usual
      ids.push(tr.schedule(() => song === 'boss' && loopTo(0, BRIDGE.bar + BRIDGE.bars), `${BRIDGE.bar}:0:1`), tr.schedule(() => song === 'boss' && loopTo(SONGS.boss.loop, SONGS.boss.end), '1:0:0'));
      // after the fanfare the festival part runs at its own tempo
      ids.push(tr.schedule(t => tr.bpm.setValueAtTime(W_BPM, t), `${SONGS.win.loop}:0:0`));
      song = sec.bar >= FAN.bar ? 'win' : sec.bar >= SONGS.normal.first ? 'normal' : 'boss'; if (sec === BRIDGE) loopTo(0, BRIDGE.bar + BRIDGE.bars); else loopTo(SONGS[song].loop, SONGS[song].end); tr.loop = opt.loop !== false;
      const t = at == null ? Tone.now() + .08 : at;
      built.out.gain.cancelScheduledValues(t); built.out.gain.setValueAtTime(level, t);
      for (const w of Object.values(built.wind)) if (!w.on) { w.all.forEach(o => o.start(t)); w.on = true; }
      playing = true; began = { t, bar: sec.bar }; tr.start(t, sec === FAN ? `${sec.bar}:3:0` : `${sec.bar}:0:0`);
    }
    let turn = 1e9;   // the bar where the repeat turns back
    const loopTo = (a, b) => { turn = b; T().setLoopPoints(`${a}:0:0`, `${b}:0:0`); };
    // from the ordinary fight into the boss: finish the bar, two bars of bridge, then the boss from its first stroke
    function toBoss() {
      if (!playing || song !== 'normal') return false; const tr = T(), ahead = Tone.now() + .05;
      const bar = ahead < began.t + .1 ? began.bar + Math.max(0, ahead - began.t) / BAR : tr.getTicksAtTime(ahead) / tr.PPQ / 4;
      const next = Math.max(SONGS.normal.first + 1, Math.min(SONGS.normal.end, Math.ceil(bar + .02))); song = 'boss'; loopTo(BRIDGE.bar, next); return (next - bar) * BAR;
    }
    // the moment of victory: the fight is cut on its next beat by the first stroke of the fanfare. Returns the seconds until the fanfare's big stroke
    function toWin() {
      if (!playing || song === 'win') return false; const tr = T(), ahead = Tone.now() + .05;
      const beat = ahead < began.t + .1 ? began.bar * 4 + Math.max(0, ahead - began.t) / STEP / 4 : tr.getTicksAtTime(ahead) / tr.PPQ;
      const next = Math.min(turn * 4, Math.ceil(beat + .1)); song = 'win';
      tr.setLoopPoints(`${FAN.bar}:3:0`, `${Math.floor(next / 4)}:${next % 4}:0`); return ahead - Tone.now() + Math.max(0, next - beat) * 4 * STEP + W_ACCENT;
    }
    // everything that began before t dies away under the stroke at t; the hall keeps ringing
    function cut(t) { for (const s of [...live]) if (s.t0 < t - .001) { try { s.fadeOut = .14; s.stop(t); } catch (e) { /* already over */ } } for (const w of Object.values(built.wind)) { w.params.forEach(p => p.cancelScheduledValues(t)); w.amp.setTargetAtTime(0, t, .02); w.airG.setTargetAtTime(0, t, .02); } built.duck.cancelScheduledValues(t); }
    function hush(t) { for (const s of [...live]) { try { s.stop(Math.max(t, s.t0 + .002)); } catch (e) { /* already over */ } } for (const w of Object.values(built.wind)) { w.params.forEach(p => p.cancelScheduledValues(t)); w.amp.setTargetAtTime(0, t, .01); w.airG.setTargetAtTime(0, t, .01); } built.duck.cancelScheduledValues(t); built.duck.setTargetAtTime(1, t, .02); built.bass.triggerRelease(t); built.sub.triggerRelease(t); }
    function halt() { playing = false; const tr = T(); tr.stop(); ids.forEach(i => tr.clear(i)); ids = []; const t = Tone.now(), g0 = built.out.gain; g0.cancelScheduledValues(t); g0.setValueAtTime(level, t); g0.linearRampToValueAtTime(0, t + .03); hush(t + .03); }
    function stop(fade = .4) {
      if (!playing) return; playing = false; const t = Tone.now(), g0 = built.out.gain; g0.cancelScheduledValues(t); g0.setValueAtTime(level, t); g0.linearRampToValueAtTime(0, t + fade);
      const tr = T(); tr.stop(t); ids.forEach(i => tr.clear(i)); ids = []; hush(t + fade);
    }
    return {
      ready, start, stop, toBoss, toWin,
      setVolume(v) { level = Math.max(0, Math.min(1, v)); if (built && playing) built.out.gain.rampTo(level, .05); },
      get playing() { return playing; }, get song() { return song; }, get voices() { return live.size; },
      /** seconds into the piece and the section being played */
      position() { const tr = T(), bar = Math.max(0, tr.getTicksAtTime(Tone.immediate()) / tr.PPQ / 4), i = SECTIONS.findIndex(s => bar < s.bar + s.bars); return { seconds: bar < SONGS.win.loop ? bar * BAR : SONGS.win.loop * BAR + (bar - SONGS.win.loop) * W_BAR, bar, section: SECTIONS[i < 0 ? 0 : i].id }; },
      dispose() { if (playing) halt(); disposed = true; nodes.forEach(n => n.dispose()); nodes.length = 0; built = null; if (bank) Object.values(bank).forEach(x => x.dispose && x.dispose()); bank = null; },
    };
  }

  root.BattleBGM = { create, BPM, BAR, LOOP_BAR, TOTAL, W_BPM, W_BAR, W_ACCENT, sections: SONGS.boss.sections, songs: SONGS, bridge: pub(BRIDGE), _score: SECTIONS, _synth: { tutti, violins, cellos, horns, shamisen, koto, KIT, sho, strings, rng } };
})(typeof window !== 'undefined' ? window : globalThis);
