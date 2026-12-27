/* ランタン隊の効果音（オリジナル）
 *
 *   GameSFX.prepare();                         // ページを開いたらすぐ。音を計算で作る（タップ前でよい、外部ファイルなし）
 *   const sfx = GameSFX.create(ctx, sfxBus);   // ゲームの AudioContext と効果音のバス
 *   sfx.play('slash');                         // 鳴らせたら true。まだ作っている途中なら false
 *
 * Every sound is computed here from noise, damped modes and pulses: no samples, nothing imitated.
 * How to put it in the game: README.md beside this file.
 */
(function (root) {
  'use strict';

  // ================================================================ synthesis (runs in a worker, or in slices on the page)
  function synth() {
    const SR = 44100, TAU = Math.PI * 2, D3 = 146.832, N = n => D3 * Math.pow(2, n / 12);   // N(0)=D3 N(7)=A3 N(12)=D4
    function rng(seed) { let s = (seed * 2654435761 + 12345) >>> 0; const u = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; u(); u();
      return { u, n: () => u() * 2 - 1, r: (a, b) => a + (b - a) * u(), pick: a => a[Math.floor(u() * a.length)] }; }
    const buf = s => new Float32Array(Math.ceil(s * SR));
    // piecewise curve through [time, value] points, interpolated on a log scale when `log`
    const curve = (pts, log) => t => { if (t <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) { const [a, x] = pts[i - 1], [b, y] = pts[i], k = (t - a) / (b - a); return log ? x * Math.pow(y / x, k) : x + (y - x) * k; } return pts[pts.length - 1][1]; };
    // swell to a peak, then fall: the shape of anything passing by
    const swell = (p, k, fall) => t => t < p ? Math.pow(t / p, k) : Math.exp(-(t - p) / fall);
    const hitEnv = (t60, att = .0008) => t => (t < att ? t / att : 1) * Math.exp(-6.908 * t / t60);

    // damped sine modes {f, a, t(-60dB), at, on(bloom), drop, dropT}
    function modes(d, at, list) {
      const i0 = Math.floor(at * SR);
      for (const m of list) {
        if (m.f > 17000 || m.f < 18 || !m.a) continue;
        const o = i0 + Math.floor((m.at || 0) * SR), n = Math.min(d.length - o, Math.ceil(m.t * SR * 1.05)), k = Math.exp(-6.908 / (m.t * SR));
        const bk = Math.exp(-1 / ((m.on || .0004) * SR)), w0 = TAU * m.f / SR; let e = m.a, b = 1, ph = 0, x = m.drop || 0; const dk = Math.exp(-1 / ((m.dropT || .03) * SR));
        if (x) for (let i = 0; i < n; i++) { d[o + i] += e * (1 - b) * Math.sin(ph); ph += w0 * (1 + x); x *= dk; e *= k; b *= bk; }
        else { const c = 2 * Math.cos(w0); let y1 = 0, y2 = -Math.sin(w0); for (let i = 0; i < n; i++) { const y = y1; d[o + i] += e * (1 - b) * y; const z = c * y1 - y2; y2 = y1; y1 = z; e *= k; b *= bk; } }
      }
    }
    // filtered noise with moving cutoff, resonance and level. type: 0 low, 1 band, 2 high
    function wind(d, at, dur, v, { fc, q = 1, a = 1, env, type = 1, pink = 0, am }) {
      const i0 = Math.floor(at * SR), n = Math.min(d.length - i0, Math.ceil(dur * SR)); let s1 = 0, s2 = 0, g = 0, A1 = 0, A2 = 0, A3 = 0, e = 0, de = 0, p = 0; const k = 1 / q, B = 32, norm = type === 1 ? k * Math.sqrt(q) * 1.6 : 1;
      for (let i = 0; i < n; i++) {
        if (i % B === 0) { const t = i / SR, f = Math.min(16000, typeof fc === 'function' ? fc(t) : fc); g = Math.tan(Math.PI * f / SR); A1 = 1 / (1 + g * (g + k)); A2 = g * A1; A3 = g * A2; const e1 = env(t + B / SR) * (am ? am(t) : 1); if (!i) e = env(0) * (am ? am(0) : 1); de = (e1 - e) / B; }
        let x = v.n(); if (pink) { p += .12 * (x - p); x = x * (1 - pink) + p * 3 * pink; }
        const v3 = x - s2, v1 = A1 * s1 + A2 * v3, v2 = s2 + A2 * s1 + A3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
        e += de; d[i0 + i] += a * e * norm * (type === 0 ? v2 : type === 1 ? v1 : x - k * v1 - v2);
      }
    }
    // short noise knock of a given colour, a = peak
    function knock(d, at, v, f, q, a, t, att) {
      const n = Math.ceil(t * SR * 1.1), y = new Float32Array(n); wind(y, 0, t * 1.1, v, { fc: f, q, env: hitEnv(t, att || .0003) });
      let m = 1e-9; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(y[i])); const o = Math.floor(at * SR), L = Math.min(n, d.length - o); for (let i = 0; i < L; i++) d[o + i] += y[i] * a / m;
    }
    // falling-pitch thump, overdriven so that its weight is still heard on a phone speaker
    function thump(d, at, { f0, f1, tau, t, a, drive = 2, bias = .25 }) {
      const o = Math.floor(at * SR), n = Math.min(d.length - o, Math.ceil(t * SR * 1.05)), k = Math.exp(-6.908 / (t * SR)), dk = Math.exp(-1 / (tau * SR)); let ph = 0, x = 1, e = 1; const dc = Math.tanh(bias), nr = 1 / Math.tanh(drive);
      for (let i = 0; i < n; i++) { ph += TAU * (f1 + (f0 - f1) * x) / SR; x *= dk; e *= k; const at1 = i < 60 ? i / 60 : 1; d[o + i] += a * at1 * nr * (Math.tanh(drive * e * Math.sin(ph) + bias * e) - dc * 0 - Math.tanh(bias * e)); }
    }
    const SKIN = [1, 1.59, 2.14, 2.3, 2.65, 2.92, 3.5, 4.06];
    function drum(d, at, v, { f, t, a, drop = .9, dropT = .03, tilt = .84, slap = 1 }) {
      modes(d, at, SKIN.map((r, i) => ({ f: f * r * v.r(.99, 1.01), a: a * Math.pow(tilt, i), t: t / (1 + i * .4), drop: drop / (1 + i * .5), dropT })));
      knock(d, at, v, 170, 1, a * 1.5 * slap, .16); knock(d, at, v, 460, .9, a * 1.1 * slap, .09); knock(d, at, v, 1500, .8, a * .8 * slap, .045); knock(d, at, v, 3800, .7, a * .45 * slap, .02);
    }
    // plucked string with a wooden body; buzz = the rattle of a shamisen
    const BODY = [[270, 190, .7], [620, 300, .9], [1350, 500, .8], [2700, 900, .5]], res = f => BODY.reduce((s, [c, w, g]) => s + g / (1 + ((f - c) / w) ** 2), .3);
    function pluck(d, at, v, f, a, { t = 1.6, buzz = 0, pos = .13, bright = 1 } = {}) {
      const l = []; for (let k = 1; k <= 28 && k * f < 11000; k++) { const fk = k * f * Math.sqrt(1 + .00005 * k * k), am = a * Math.sin(Math.PI * k * pos) / Math.pow(k, .85) * res(fk) * Math.exp(-fk / (6000 * bright)), tk = t / (1 + .09 * k + fk / 2200);
        l.push({ f: fk, a: am, t: tk, drop: .004, dropT: .03 }); if (buzz && k > 3) l.push({ f: fk * 1.0018, a: am * buzz, t: tk * 1.6, on: .025 }); }
      modes(d, at, l); knock(d, at, v, 2700, 1.1, a * .3, .014); knock(d, at, v, 430, 1.6, a * .3, .05);
    }
    // struck metal: ratios of the partials decide whether it is a blade, a hand gong or a temple bell
    const BLADE = [1, 1.53, 2.17, 2.71, 3.46, 4.31, 5.2], GONG = [1, 1.47, 2.09, 2.56, 3.21, 4.1, 5.43], TEMPLE = [.5, 1, 1.19, 1.71, 2.01, 2.74, 3.01, 3.76, 4.4], CHIME = [1, 2.76, 5.4, 8.93];
    function metal(d, at, v, f, a, t, R, { tilt = .8, beat = 0, on = 0, damp = .3 } = {}) {
      const l = []; R.forEach((r, i) => { const x = { f: f * r * v.r(.994, 1.006), a: a * Math.pow(tilt, i), t: t / (1 + i * damp), on }; l.push(x); if (beat) l.push({ ...x, f: x.f + beat * v.r(.6, 1.4), a: x.a * .7 }); }); modes(d, at, l);
    }
    // scattered little pings or crumbs: shards, gravel, sparkles
    function crumbs(d, at, v, { n, span, k = 1.6, f, t, a, tone = 1, fall = 1 }) {
      for (let i = 0; i < n; i++) { const w = Math.pow(v.u(), k), x = at + w * span, fr = f[0] * Math.pow(f[1] / f[0], v.u()), am = a * v.r(.3, 1) * Math.pow(1 - w, fall), tt = v.r(t[0], t[1]);
        if (x >= d.length / SR - .01) continue; if (tone > 0) modes(d, x, [{ f: fr, a: am * tone, t: tt }, { f: fr * v.r(1.4, 1.9), a: am * tone * .5, t: tt * .6 }]); if (tone < 1) knock(d, x, v, fr, 2.2, am * (1 - tone), tt, .0018); }
    }
    // a throat: rough pulses through moving formants
    function throat(d, at, dur, v, { f0, env, form, rough = .4, breath = .3, a = 1, drive = 2, flutter = 0 }) {
      const o = Math.floor(at * SR), n = Math.min(d.length - o, Math.ceil(dur * SR)), F = form.map(x => ({ ...x, s1: 0, s2: 0, A1: 0, A2: 0, A3: 0 })); let ph = 0, jit = 1, cyc = 1, sm = 0, e = 0, f = 100, hp = 0;
      for (let i = 0; i < n; i++) {
        if (i % 32 === 0) { const t = i / SR; f = f0(t); e = env(t) * (flutter ? 1 - .45 * (1 + Math.sin(TAU * flutter * t + 2 * Math.sin(t * 17))) / 2 : 1); for (const x of F) { const g = Math.tan(Math.PI * Math.min(9000, x.f(t)) / SR), k = 1 / x.q; x.k = k; x.A1 = 1 / (1 + g * (g + k)); x.A2 = g * x.A1; x.A3 = g * x.A2; } }
        sm += .002 * (e - sm); ph += f * jit / SR; if (ph >= 1) { ph -= 1; jit = 1 + rough * .16 * v.n(); cyc = 1 - rough * v.u(); }
        const puls = ph < .55 ? Math.sin(Math.PI * ph / .55) ** 2 * (ph < .4 ? 1 : 1.6) : -.25; const x = cyc * (puls - .35) + breath * v.n() * (ph < .6 ? 1 : .25); let y = 0;
        for (const q of F) { const v3 = x - q.s2, v1 = q.A1 * q.s1 + q.A2 * v3, v2 = q.s2 + q.A2 * q.s1 + q.A3 * v3; q.s1 = 2 * v1 - q.s1; q.s2 = 2 * v2 - q.s2; y += q.a * q.k * v1; }
        hp += .004 * (y - hp); d[o + i] += a * sm * Math.tanh(drive * (y - hp));
      }
    }
    // breathy bamboo flute note with a bend
    function flute(d, at, dur, v, f, a, { vib = .006, air = .25, env } = {}) {
      const ev = env || (t => Math.min(1, t / .05) * Math.min(1, Math.max(0, (dur - t) / .12))), o = Math.floor(at * SR), n = Math.min(d.length - o, Math.ceil(dur * SR)); let ph = 0;
      for (let i = 0; i < n; i++) { const t = i / SR; ph += TAU * f(t) * (1 + vib * Math.min(1, t * 3) * Math.sin(TAU * 5.3 * t)) / SR; d[o + i] += a * ev(t) * (Math.sin(ph) + .32 * Math.sin(2 * ph) + .16 * Math.sin(3 * ph) + .05 * Math.sin(4 * ph)); }
      wind(d, at, dur, v, { fc: t => f(t) * 1.02, q: 9, a: a * air * 2.4, env: ev }); wind(d, at, dur, v, { fc: t => f(t) * 3, q: 2, a: a * air * .5, env: ev });
    }

    // ------------------------------------------------------------ mixing one sound
    // pan: number, or a function of time for something that crosses in front of the player
    function mix(out, d, g = 1, pan = 0) { const L = out[0], R = out[1], n = Math.min(d.length, L.length); let l = 0, r = 0; for (let i = 0; i < n; i++) { if (i % 64 === 0) { const p = (Math.max(-1, Math.min(1, typeof pan === 'function' ? pan(i / SR) : pan)) + 1) * Math.PI / 4; l = Math.cos(p) * 1.414 * g; r = Math.sin(p) * 1.414 * g; } L[i] += d[i] * l; R[i] += d[i] * r; } }
    // room: diffusers into eight crossed delay lines
    function room(out, { t, a, pre = .008, size = 1, damp = .35, low = 120 }) {
      const n = out[0].length, len = [23.1, 29.7, 34.9, 41.3, 47.9, 53.3, 61.7, 67.9].map(x => Math.round(x * size * SR / 1000)), M = 8, D = len.map(l => new Float32Array(l)), P = new Int32Array(M), S = new Float32Array(M), G = len.map(l => Math.pow(10, -3 * l / (t * SR)) / Math.sqrt(8)), y = new Float32Array(M);
      const ap = [[3.1, 4.7, 7.9, 11.3], [3.7, 5.3, 8.3, 10.7]].map(c => c.map(x => ({ b: new Float32Array(Math.round(x * size * SR / 1000)), i: 0 }))), pd = Math.round(pre * SR), IL = new Float32Array(n), IR = new Float32Array(n), hk = 1 - Math.exp(-TAU * low / SR); let h0 = 0, h1 = 0;
      for (let i = pd; i < n; i++) { let l = out[0][i - pd], r = out[1][i - pd]; h0 += hk * (l - h0); h1 += hk * (r - h1); IL[i] = l - h0; IR[i] = r - h1; }
      for (let i = 0; i < n; i++) {
        let l = IL[i], r = IR[i];
        for (const c of ap[0]) { const z = c.b[c.i], w = l - .62 * z; c.b[c.i] = w; l = z + .62 * w; if (++c.i === c.b.length) c.i = 0; }
        for (const c of ap[1]) { const z = c.b[c.i], w = r - .62 * z; c.b[c.i] = w; r = z + .62 * w; if (++c.i === c.b.length) c.i = 0; }
        for (let j = 0; j < M; j++) { S[j] += (1 - damp) * (D[j][P[j]] - S[j]); y[j] = S[j] * G[j]; }
        out[0][i] += a * 2.4 * (y[0] - y[2] + y[4] - y[6] + .3 * l); out[1][i] += a * 2.4 * (y[1] - y[3] + y[5] - y[7] + .3 * r);
        for (let s = 1; s < 8; s <<= 1) for (let j = 0; j < 8; j++) if (!(j & s)) { const p = y[j], q = y[j | s]; y[j] = p + q; y[j | s] = p - q; }
        for (let j = 0; j < M; j++) { D[j][P[j]] = y[j] + (j & 1 ? r : l) * .5; if (++P[j] === len[j]) P[j] = 0; }
      }
    }
    // warm saturation of the whole sound, x = how hard
    function press(out, x) { let m = 1e-9; for (const c of out) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i])); const g = x / m; for (const c of out) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * g); }
    function biquad(x, b0, b1, b2, a1, a2) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; const y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v; } return y; }
    // loudest 200 ms, weighted the way hearing is (dB)
    function loud(ch) {
      const W = Math.round(.2 * SR), n = ch[0].length, e = new Float64Array(n + 1);
      for (const c of ch) { const y = biquad(biquad(c, 1.53084, -2.65098, 1.16918, -1.66365, .7126), 1, -2, 1, -1.98917, .9892); for (let i = 0; i < n; i++) e[i + 1] += y[i] * y[i]; }
      if (ch.length === 1) for (let i = 0; i <= n; i++) e[i] *= 2; for (let i = 0; i < n; i++) e[i + 1] += e[i]; let m = 0; for (let i = 0; i <= n; i += 220) m = Math.max(m, e[Math.min(n, i + W)] - e[i]); return -.691 + 10 * Math.log10(m / W + 1e-12);
    }
    function finish(out, level) {
      const w = Math.tan(Math.PI * 32 / SR), q = 1 / (1 + 1.414 * w + w * w);                                 // no useless rumble below 32 Hz
      out = out.map(c => biquad(c, q, -2 * q, q, 2 * (w * w - 1) * q, (1 - 1.414 * w + w * w) * q));
      let m = 1e-9; for (const c of out) for (let i = 0; i < c.length; i++) m = Math.max(m, Math.abs(c[i]));
      let end = out[0].length; const th = m * .0012; while (end > 2000 && out.every(c => Math.abs(c[end - 1]) < th)) end--;     // drop the silent end
      out = out.map(c => c.slice(0, end)); const f = Math.min(end >> 1, Math.floor(.04 * SR)), g = .92 / m;
      for (const c of out) for (let i = 0; i < end; i++) { c[i] *= g; if (i >= end - f) { const k = (end - i) / f; c[i] *= k * k; } }
      return { ch: out, sr: SR, gain: Math.pow(10, (level - loud(out)) / 20) };
    }

    // ------------------------------------------------------------ the sounds.  n = how many different takes, level = loudness in dB
    const st = s => [buf(s), buf(s)], sweepPan = (v, w, t) => { const s = v.pick([-1, 1]); return x => s * (-w + 2 * w * Math.min(1, x / t)); };
    const S = {
      // 斬る: 袖が風を切るような、短くやわらかい一振り
      slash: { n: 4, level: -25.5, make(v) {
        const o = st(.42), a = buf(.42), p = v.r(.036, .048), h = v.r(.88, 1.14);
        wind(a, 0, .3, v, { fc: curve([[0, 480 * h], [p, 1900 * h], [.2, 620 * h]], 1), q: 1.3, a: 1, env: swell(p, 1.8, .032) });
        wind(a, 0, .3, v, { fc: curve([[0, 1300 * h], [p, 3900 * h], [.16, 1900 * h]], 1), q: 2, a: .32, env: swell(p, 2.4, .022) });
        mix(o, a, 1, sweepPan(v, .35, .14)); press(o, .8); room(o, { t: .3, a: .1, size: .5, damp: .5 }); return o; } },
      // 重い一撃: 低い振りと、布を巻いた太鼓の一打
      heavy: { n: 4, level: -20.5, make(v) {
        const o = st(.75), a = buf(.75), b = buf(.75), h = v.r(.92, 1.09), p = .024;
        wind(a, 0, .3, v, { fc: curve([[0, 260 * h], [p, 1150 * h], [.2, 260]], 1), q: 1, a: .6, env: swell(p, 1.6, .045) });
        thump(b, p, { f0: 210 * h, f1: 76 * h, tau: .026, t: .26, a: .8, drive: 1.8 }); knock(b, p, v, 820 * h, .7, 1.0, .1, .002); knock(b, p, v, 1900 * h, .8, .45, .04, .002);
        mix(o, a, 1, sweepPan(v, .3, .14)); mix(o, b); press(o, 1.1); room(o, { t: .5, a: .14, size: .7, damp: .45, low: 220 }); return o; } },
      // 当たる: 木と布の、小さな「トン」
      hit: { n: 6, level: -22.5, make(v) {
        const o = st(.34), b = buf(.34), h = v.r(.86, 1.18);
        knock(b, 0, v, 980 * h, .9, .8, .055, .0024); knock(b, 0, v, 2100 * h, .8, .25, .022, .0024); thump(b, 0, { f0: 330 * h, f1: 150 * h, tau: .016, t: .11, a: .55, drive: 1.6 });
        modes(b, 0, [[430, .2, .07], [760, .13, .05]].map(([f, x, t]) => ({ f: f * h * v.r(.97, 1.03), a: x, t, on: .001 })));
        mix(o, b); press(o, 1); room(o, { t: .28, a: .12, size: .45, damp: .45, low: 300 }); return o; } },
      // 会心: 少し深い一打に、細い刃鳴りをひとすじ
      crit: { n: 3, level: -20.5, make(v) {
        const o = st(1.05), b = buf(1.05), a = buf(1.05), h = v.r(.95, 1.06);
        knock(b, 0, v, 1250 * h, .7, 1.0, .08, .002); knock(b, 0, v, 3000 * h, .7, .4, .035, .001); thump(b, 0, { f0: 380 * h, f1: 92, tau: .026, t: .24, a: .75, drive: 1.9 });
        metal(a, .004, v, 1720 * h, .1, .75, BLADE.slice(0, 4), { tilt: .62, beat: 4, on: .004, damp: .5 });
        mix(o, b); mix(o, a, 1, .1); press(o, 1.1); room(o, { t: .8, a: .16, size: .8, low: 420, damp: .4 }); return o; } },
      // 矢: 弦の軽い弾けと、短い風
      shoot: { n: 4, level: -27, make(v) {
        const o = st(.38), b = buf(.38), a = buf(.38), h = v.r(.92, 1.1);
        pluck(b, 0, v, 196 * h, .6, { t: .14, pos: .3, bright: .5 }); knock(b, 0, v, 520 * h, 2, .4, .04, .001);
        wind(a, .004, .28, v, { fc: curve([[0, 3600 * h], [.05, 2700 * h], [.2, 1200 * h]], 1), q: 2, a: .6, env: swell(.022, 1.4, .04) });
        mix(o, b); mix(o, a, 1, sweepPan(v, .4, .2)); press(o, .8); room(o, { t: .3, a: .1, size: .5, damp: .5 }); return o; } },
      // 術の玉: ふっと灯る息と、小さなガラスの芯
      orb: { n: 3, level: -26.5, make(v) {
        const o = st(.8), b = buf(.8), a = buf(.8), k = v.pick([24, 31, 29]);
        wind(b, 0, .4, v, { fc: curve([[0, 260], [.07, 760], [.3, 300]], 1), q: 1.4, a: .8, env: swell(.05, 1.4, .06) }); thump(b, .012, { f0: 150, f1: 250, tau: .06, t: .2, a: .4, drive: 1.2 });
        metal(a, .02, v, N(k), .2, .55, CHIME, { tilt: .28, beat: 3, on: .006, damp: 1 });
        mix(o, b); mix(o, a, 1, t => .4 * Math.sin(TAU * 2 * t)); press(o, .8); room(o, { t: .7, a: .16, size: .8, damp: .4 }); return o; } },
      // 敵の弾: 遠くで鳴くような、低いひと息
      enemyShot: { n: 3, level: -26, make(v) {
        const o = st(.75), b = buf(.75), a = buf(.75), h = v.r(.9, 1.12);
        wind(b, 0, .45, v, { fc: curve([[0, 260], [.07, 780 * h], [.4, 220]], 1), q: .9, type: 0, a: .8, env: swell(.05, 1.4, .08) }); thump(b, .01, { f0: 190 * h, f1: 100, tau: .03, t: .18, a: .35, drive: 1.4 });
        wind(a, .01, .6, v, { fc: t => 620 * h * Math.pow(.5, t / .5) * (1 + .04 * Math.sin(TAU * 7 * t)), q: 12, a: .8, env: swell(.06, 1.4, .11) });
        mix(o, b); mix(o, a, 1, sweepPan(v, .35, .5)); press(o, .9); room(o, { t: .6, a: .15, size: .8, damp: .45 }); return o; } },
      // 癒やし: 琴を三つ、そっと
      heal: { n: 2, level: -25, make(v, i) {
        const o = st(1.7), b = buf(1.7), a = buf(1.7), seq = i ? [19, 24, 31] : [17, 24, 31];
        seq.forEach((k, j) => pluck(b, j * .075, v, N(k), .4, { t: 1.2, bright: .55 })); metal(a, .15, v, N(36), .07, 1.1, CHIME, { tilt: .2, beat: 2, on: .008, damp: 1 });
        modes(b, 0, [12, 19].flatMap(k => [{ f: N(k + 12) * .998, a: .05, t: 1.6, on: .15 }, { f: N(k + 12) * 1.003, a: .05, t: 1.6, on: .2 }]));
        mix(o, b); mix(o, a, 1, .15); press(o, .7); room(o, { t: 1.2, a: .18, size: 1, damp: .35 }); return o; } },
      // よける: 羽織がひらりと鳴る
      roll: { n: 4, level: -30, make(v) {
        const o = st(.4), a = buf(.4), h = v.r(.88, 1.14);
        wind(a, 0, .34, v, { fc: curve([[0, 340 * h], [.07, 1100 * h], [.26, 400]], 1), q: .9, a: 1, env: swell(.06, 1.4, .05), am: t => .7 + .3 * Math.sin(TAU * 24 * h * t + 1) });
        mix(o, a, 1, sweepPan(v, .35, .22)); press(o, .8); room(o, { t: .25, a: .08, size: .5, damp: .5 }); return o; } },
      // 予兆: 小さな木の二打ち
      warn: { n: 3, level: -26, make(v) {
        const o = st(.4), b = buf(.4), h = v.r(.98, 1.02);
        for (const [t, g] of [[0, .7], [.09, 1]]) { modes(b, t, [{ f: 830 * h, a: .5 * g, t: .11, on: .0008 }, { f: 1240 * h, a: .22 * g, t: .08, on: .0008 }, { f: 2150 * h, a: .1 * g, t: .04 }]); knock(b, t, v, 1700, 1.2, .16 * g, .014, .001); }
        mix(o, b); press(o, .8); room(o, { t: .35, a: .12, size: .6, damp: .4 }); return o; } },
      // 地を叩く: 足もとに沈む低い一打と、少しの砂利
      stomp: { n: 4, level: -16.5, make(v) {
        const o = st(1.15), b = buf(1.15), a = buf(1.15), h = v.r(.93, 1.07);
        thump(b, 0, { f0: 190 * h, f1: 54 * h, tau: .042, t: .5, a: 1, drive: 2.2 }); knock(b, 0, v, 640 * h, .6, 1.5, .2, .002); knock(b, 0, v, 1500 * h, .7, .7, .08, .002);
        wind(b, 0, .5, v, { fc: curve([[0, 2600], [.12, 1100], [.4, 260]], 1), q: .7, type: 0, a: 1.2, env: hitEnv(.4, .002) }); crumbs(a, .04, v, { n: 10, span: .35, k: 1.5, f: [300, 1500], t: [.015, .05], a: .4, tone: .2 });
        mix(o, b); mix(o, a, 1, .2); press(o, 1.4); room(o, { t: .9, a: .18, size: 1, damp: .5, low: 180 }); return o; } },
      // ボスの声: 奥から響く、短い低いうなり
      roar: { n: 3, level: -18.5, make(v) {
        const T = 1.0, o = st(1.8), a = buf(1.8), c = buf(1.8), h = v.r(.92, 1.08), env = t => Math.min(1, (t / .13) ** 1.4) * (t < .4 ? 1 : Math.max(0, 1 - (t - .4) / (T - .4)) ** 1.5);
        const pit = m => curve([[0, 70 * h * m], [.18, 104 * h * m], [.5, 94 * h * m], [T, 56 * h * m]], 1), form = s => [{ f: curve([[0, 280 * s], [.2, 600 * s], [T, 300 * s]], 1), q: 4, a: 1.7 }, { f: curve([[0, 640 * s], [.2, 1050 * s], [T, 600 * s]], 1), q: 5, a: .9 }, { f: () => 2300 * s, q: 5, a: .2 }];
        throat(a, 0, T, v, { f0: pit(1), env, form: form(.9), rough: .45, breath: .4, a: .8, drive: 1.9, flutter: 24 }); throat(c, .015, T, v, { f0: pit(.5), env, form: form(.75), rough: .3, breath: .2, a: .5, drive: 1.7 }); wind(c, 0, 1.1, v, { fc: 300, q: .7, type: 0, a: .45, env });
        mix(o, a, 1, -.15); mix(o, c, 1, .1); press(o, 1.2); room(o, { t: 1.2, a: .2, size: 1.2, damp: .5 }); return o; } },
      // 奥義: 琴をかき上げ、やわらかい太鼓でひらく
      special: { n: 2, level: -17.5, make(v, i) {
        const o = st(2.0), a = buf(2), b = buf(2), c = buf(2), X = .2;
        [0, 7, 12, 19, 24, 31].forEach((k, j) => pluck(a, .005 + j * .033, v, N(k + 12), .2 + .02 * j, { t: 1.0, bright: .7 })); wind(a, 0, .24, v, { fc: curve([[0, 450], [X, 3200]], 1), q: 1.2, a: .4, env: t => t < X ? (t / X) ** 2 : Math.max(0, 1 - (t - X) / .03) });
        thump(b, X, { f0: 240, f1: 62, tau: .045, t: .5, a: .9, drive: 2 }); knock(b, X, v, 700, .6, .6, .12, .0015); wind(b, X, .6, v, { fc: curve([[0, 3200], [.12, 1300], [.5, 320]], 1), q: .7, type: 0, a: .55, env: hitEnv(.5, .002) });
        metal(c, X, v, N(i ? 36 : 31), .11, 1.5, CHIME, { tilt: .3, beat: 3, on: .008, damp: .8 }); modes(c, X, [0, 7, 12].flatMap(k => [{ f: N(k + 12) * .998, a: .07, t: 1.5, on: .05 }, { f: N(k + 12) * 1.004, a: .07, t: 1.5, on: .06 }]));
        mix(o, a, 1, t => t < X ? -.4 + .8 * t / X : 0); mix(o, b); mix(o, c, 1, .1); press(o, 1.2); room(o, { t: 1.4, a: .2, size: 1.2, damp: .4 }); return o; } },
      // 倒れる: 小さく崩れる音と、笛の細い息
      down: { n: 1, level: -22, make(v) {
        const o = st(1.5), b = buf(1.5), a = buf(1.5); thump(b, 0, { f0: 170, f1: 72, tau: .03, t: .26, a: .7, drive: 1.6 }); knock(b, 0, v, 560, .8, .4, .08, .002);
        flute(a, .06, .8, v, curve([[0, N(18)], [.08, N(17)], [.35, N(16)], [.8, N(10)]], 1), .5, { vib: .01, air: .5, env: t => Math.min(1, t / .06) * Math.max(0, 1 - t / .8) ** 1.2 });
        mix(o, b); mix(o, a, 1, .08); press(o, .9); room(o, { t: 1.0, a: .18, size: 1, damp: .45 }); return o; } },
      // 復活・交代: 琴をふたつ、灯がともるように
      revive: { n: 2, level: -23.5, make(v, i) {
        const o = st(1.25), b = buf(1.25), a = buf(1.25); wind(a, 0, .45, v, { fc: curve([[0, 400], [.16, 1700], [.4, 900]], 1), q: 1.2, a: .3, env: swell(.13, 1.4, .07) });
        (i ? [19, 24] : [17, 24]).forEach((k, j) => pluck(b, .03 + j * .085, v, N(k), .45, { t: 1.0, bright: .6 })); metal(a, .115, v, N(36), .07, .9, CHIME, { tilt: .22, beat: 2.5, on: .006, damp: 1 });
        mix(o, b); mix(o, a, 1, .1); press(o, .8); room(o, { t: 1.0, a: .16, size: .9, damp: .4 }); return o; } },
      // ボタン: 琴の一音を、ごく短く
      ui: { n: 3, level: -31, make(v, i) {
        const o = st(.4), b = buf(.4); knock(b, 0, v, 1200, 1.6, .16, .018, .001); pluck(b, .002, v, N(24) * [1, 1.003, .997][i], .6, { t: .3, bright: .5 });
        mix(o, b); press(o, .7); room(o, { t: .3, a: .08, size: .5, damp: .5 }); return o; } },
      // 連打: 小さな木魚
      tap: { n: 4, level: -30, make(v, i) {
        const o = st(.24), b = buf(.24), f = [480, 510, 540, 495][i]; modes(b, 0, [{ f, a: .8, t: .08, drop: .1, dropT: .008, on: .001 }, { f: f * 2.42, a: .12, t: .035 }]); knock(b, 0, v, 1600, 1, .14, .01, .001);
        mix(o, b); press(o, .8); room(o, { t: .22, a: .08, size: .45, damp: .5 }); return o; } },
      // 次の波: やわらかい太鼓の「トン、トトン」
      wave: { n: 1, level: -20, make(v) {
        const o = st(1.5), b = buf(1.5), a = buf(1.5);
        for (const [t, f, g] of [[0, 84, .75], [.3, 92, .5], [.45, 78, 1]]) { thump(b, t, { f0: 190, f1: f, tau: .03, t: .34, a: .8 * g, drive: 1.7 }); knock(b, t, v, 480, .8, .5 * g, .08, .0015); knock(b, t, v, 1400, .8, .2 * g, .03, .0015); }
        [[.45, 0], [.455, 7]].forEach(([t, k]) => pluck(a, t, v, N(k), .5, { t: .9, buzz: .3, pos: .12, bright: .7 }));
        mix(o, b); mix(o, a, 1, .08); press(o, 1.1); room(o, { t: 1.0, a: .17, size: 1.1, damp: .45 }); return o; } },
      // 勝ち: 琴と笛の短い祭り節
      win: { n: 1, level: -19, make(v) {
        const o = st(3.1), b = buf(3.1), a = buf(3.1), c = buf(3.1), Q = .135, mel = [[0, 7, 1], [1, 12, 1], [2, 14, 1], [3, 16, 2], [5, 14, 1], [6, 19, 7]];
        mel.forEach(([s, k, l]) => { const t = s * Q, L = l * Q + (l > 2 ? .2 : .02); pluck(a, t, v, N(k + 12), .5, { t: 1.4, bright: .7 }); flute(c, t, L, v, x => N(k + 24), .1, { air: .35, env: x => Math.min(1, x / .025) * Math.min(1, Math.max(0, (L - x) / (l > 2 ? .7 : .04))) }); });
        for (const [s, g] of [[0, .6], [3, .6], [6, 1]]) { thump(b, s * Q, { f0: 180, f1: s === 6 ? 68 : 84, tau: .03, t: s === 6 ? .5 : .28, a: .6 * g, drive: 1.7 }); knock(b, s * Q, v, 480, .8, .3 * g, .08, .0015); }
        [0, 7, 12, 16].forEach((k, j) => pluck(a, 6 * Q + j * .018, v, N(k), .36, { t: 1.8, bright: .7 })); metal(c, 6 * Q, v, N(36), .06, 1.6, CHIME, { tilt: .25, beat: 2.5, on: .006, damp: .9 });
        mix(o, b); mix(o, a, 1, -.1); mix(o, c, 1, .15); press(o, 1); room(o, { t: 1.5, a: .17, size: 1.2, damp: .4 }); return o; } },
      // 負け: 遠い鐘と、笛をふた声
      lose: { n: 1, level: -21, make(v) {
        const o = st(3.3), b = buf(3.3), a = buf(3.3); metal(b, 0, v, 147, .3, 3, TEMPLE, { beat: 1.1, tilt: .72, on: .01, damp: .45 }); knock(b, 0, v, 420, .8, .2, .08, .003);
        [[.35, .5, 17, 17], [.85, 1.2, 13.4, 12]].forEach(([t, l, x, y], j) => flute(a, t, l, v, curve([[0, N(x + .5)], [.07, N(x)], [.3, N(y)], [l, N(y - (j ? .4 : .1))]], 1), .42, { vib: .01, air: .42, env: q => Math.min(1, q / .07) * Math.max(0, 1 - q / l) ** (j ? 1 : .6) }));
        mix(o, b); mix(o, a, 1, .1); press(o, .9); room(o, { t: 1.8, a: .19, size: 1.3, damp: .45 }); return o; } },
      // ブレイク: 薄い面が割れて、破片が少しこぼれる
      break: { n: 2, level: -17, make(v) {
        const o = st(1.35), b = buf(1.35), a = buf(1.35), h = v.r(.95, 1.06);
        knock(b, 0, v, 1700, .6, .95, .09, .001); knock(b, 0, v, 3800, .7, .4, .045, .001); thump(b, 0, { f0: 330, f1: 70, tau: .035, t: .4, a: .85, drive: 2 }); wind(b, 0, .4, v, { fc: curve([[0, 4200], [.1, 1800], [.35, 500]], 1), q: .7, type: 0, a: .45, env: hitEnv(.32, .0015) });
        crumbs(a, .01, v, { n: 22, span: .6, k: 1.8, f: [1300 * h, 5200], t: [.03, .13], a: .2, tone: .9 });
        mix(o, b); mix(o, a, 1, t => .4 * Math.sin(29 * t)); press(o, 1.3); room(o, { t: 1.1, a: .2, size: 1, damp: .4, low: 320 }); return o; } },
    };
    const names = Object.keys(S);
    // short, frequent sounds first, so that the menus and the first fight have them as early as possible
    const order = ['ui', 'tap', 'slash', 'hit', 'heavy', 'roll', 'shoot', 'orb', 'warn', 'wave', 'crit', 'heal', 'special', 'stomp', 'enemyShot', 'revive', 'roar', 'break', 'down', 'win', 'lose'];
    const jobs = []; for (let i = 0; i < 6; i++) for (const k of order) if (i < S[k].n) jobs.push([k, i]);
    return { names, jobs, count: k => S[k].n, render(k, i) { const v = rng(names.indexOf(k) * 97 + i * 13 + 5); return finish(S[k].make(v, i), S[k].level); } };
  }

  // ================================================================ making the sounds once per page
  const bank = {}, waiters = []; let S = null, started = false, left = -1, how = '', took = 0;
  function store(k, i, r) { (bank[k] = bank[k] || [])[i] = r; if (--left === 0) { took = Date.now() - took; waiters.splice(0).forEach(f => f()); } }
  function prepare() {
    if (started) return ready(); started = true; took = Date.now(); S = synth(); left = S.jobs.length; const jobs = S.jobs.slice();
    const slices = () => { how = 'slices'; const step = () => { const t0 = Date.now(); while (jobs.length && Date.now() - t0 < 12) { const [k, i] = jobs.shift(); store(k, i, S.render(k, i)); } if (jobs.length) setTimeout(step, 8); }; setTimeout(step, 0); };
    try {
      if (typeof Worker === 'undefined' || typeof Blob === 'undefined') throw 0;
      const url = URL.createObjectURL(new Blob(['const S=(' + synth + ')();for(const [k,i] of S.jobs){const r=S.render(k,i);postMessage([k,i,r],r.ch.map(c=>c.buffer))}'], { type: 'text/javascript' })), w = new Worker(url); let on = true;
      const end = () => { on = false; clearTimeout(guard); w.terminate(); URL.revokeObjectURL(url); };
      let guard = setTimeout(() => { end(); slices(); }, 5000);                    // a page that silently blocks workers
      w.onmessage = e => { if (!on) return; clearTimeout(guard); const [k, i, r] = e.data; jobs.splice(jobs.findIndex(j => j[0] === k && j[1] === i), 1); store(k, i, r); if (!jobs.length) end(); else guard = setTimeout(() => { end(); slices(); }, 5000); };
      w.onerror = e => { if (e && e.preventDefault) e.preventDefault(); if (on) { end(); slices(); } }; how = 'worker';
    } catch (e) { slices(); }
    return ready();
  }
  const ready = () => left === 0 ? Promise.resolve() : new Promise(f => waiters.push(f));

  // ================================================================ playing
  // gap: shortest time between two of the same, poly: how many of the same may overlap, pit: random pitch range, pri: who gives way when it is crowded
  const RULE = {
    slash: { gap: .05, poly: 3, pit: .07, pri: 2 }, heavy: { gap: .06, poly: 3, pit: .05, pri: 4 }, hit: { gap: .04, poly: 4, pit: .08, pri: 3 }, crit: { gap: .07, poly: 2, pit: .04, pri: 5 }, shoot: { gap: .05, poly: 3, pit: .07, pri: 2 }, orb: { gap: .07, poly: 3, pit: 0, pri: 2 },
    enemyShot: { gap: .08, poly: 2, pit: .08, pri: 2 }, heal: { gap: .25, poly: 2, pit: 0, pri: 3 }, roll: { gap: .08, poly: 2, pit: .07, pri: 2 }, warn: { gap: .14, poly: 1, pit: .01, pri: 3 }, stomp: { gap: .1, poly: 3, pit: .06, pri: 6 }, roar: { gap: .5, mem: 2.5, poly: 1, pit: .05, pri: 7 },
    special: { gap: .3, mem: 1.2, poly: 2, pit: 0, pri: 8 }, down: { gap: .2, poly: 2, pit: 0, pri: 6 }, revive: { gap: .1, poly: 2, pit: 0, pri: 4 }, ui: { gap: .03, poly: 2, pit: 0, pri: 9 }, tap: { gap: .03, poly: 3, pit: .03, pri: 5 }, wave: { gap: .5, poly: 1, pit: 0, pri: 8 }, win: { gap: .5, poly: 1, pit: 0, pri: 9 }, lose: { gap: .5, poly: 1, pit: 0, pri: 9 }, break: { gap: .3, poly: 1, pit: .03, pri: 8 },
  };
  const VOICES = 18, BIG = 6;   // a real fight asks for about 25 sounds a second, so a stream of one sound sits back and the big ones make room for themselves
  function create(ctx, dest, opt) {
    prepare(); opt = opt || {};
    const bus = ctx.createGain(), comp = ctx.createDynamicsCompressor(), clip = ctx.createWaveShaper(), out = ctx.createGain(), live = [], last = {}, prev = {}, bufs = {}, dens = {}, small = ctx.createGain();
    comp.threshold.value = -7; comp.knee.value = 8; comp.ratio.value = 8; comp.attack.value = .002; comp.release.value = .14; bus.gain.value = 1;
    // the browser adds make-up gain of its own to a compressor; this takes it back out, so quiet sounds pass unchanged
    const undo = ctx.createGain(); undo.gain.value = .834;
    const cv = new Float32Array(2049); for (let i = 0; i < 2049; i++) { const x = i / 1024 - 1, a = Math.abs(x), k = .7; cv[i] = Math.sign(x) * (a < k ? a : k + (1 - k) * .8 * Math.tanh((a - k) / ((1 - k) * .8))); } clip.curve = cv;
    out.gain.value = opt.volume == null ? 1 : opt.volume; small.connect(bus); bus.connect(comp); comp.connect(undo); undo.connect(clip); clip.connect(out); out.connect(dest || ctx.destination);
    const canPan = typeof ctx.createStereoPanner === 'function';
    function buffer(k, i) { const r = bank[k] && bank[k][i]; if (!r) return null; const id = k + i; if (!bufs[id]) { const b = ctx.createBuffer(r.ch.length, r.ch[0].length, r.sr); r.ch.forEach((c, j) => { if (b.copyToChannel) b.copyToChannel(c, j); else b.getChannelData(j).set(c); }); bufs[id] = b; } return bufs[id]; }
    function drop(x, t) { const i = live.indexOf(x); if (i >= 0) live.splice(i, 1); try { x.g.gain.cancelScheduledValues(t); x.g.gain.setTargetAtTime(0, t, .008); x.s.stop(t + .05); } catch (e) {} }
    function play(k, o) {
      const q = RULE[k]; if (!q) return false; const have = (bank[k] || []).map((r, i) => r ? i : -1).filter(i => i >= 0); if (!have.length) return false;
      const t = ctx.currentTime; const ago = last[k] == null || t < last[k] ? 9 : t - last[k]; if (ago < q.gap) return true; last[k] = t; o = o || {}; const crowd = dens[k] = (dens[k] || 0) * Math.exp(-ago / (q.mem || .5)) + 1;
      for (let i = live.length - 1; i >= 0; i--) if (live[i].end < t) live.splice(i, 1);
      let i = have[Math.floor(Math.random() * have.length)]; if (have.length > 1 && i === prev[k]) i = have[(have.indexOf(i) + 1) % have.length]; prev[k] = i;
      const b = buffer(k, i), same = live.filter(x => x.k === k); if (same.length >= q.poly) drop(same[0], t);
      if (live.length >= VOICES) { const w = live.reduce((a, x) => x.pri < a.pri || (x.pri === a.pri && x.t < a.t) ? x : a); if (w.pri > q.pri) return true; drop(w, t); }
      const s = ctx.createBufferSource(), g = ctx.createGain(), rate = (o.rate || 1) * (1 + q.pit * (Math.random() * 2 - 1));
      const v = bank[k][i].gain * (o.gain == null ? 1 : o.gain) * Math.pow(10, (-15 * Math.log10(crowd) + (Math.random() * 2 - 1) * (q.pit ? 1 + Math.min(2, crowd * .4) : .4)) / 20);
      s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); let tail = g; const pan = o.pan != null ? o.pan : q.pit ? (Math.random() * 2 - 1) * .18 : 0;
      if (canPan && pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); tail = p; } tail.connect(q.pri < BIG ? small : bus);
      if (q.pri >= BIG && q.pri < 9) { const z = small.gain; z.cancelScheduledValues(t); z.setTargetAtTime(.65, t, .015); z.setTargetAtTime(1, t + .22, .16); }
      const x = { k, s, g, v, t, pri: q.pri, end: t + b.duration / rate }; live.push(x); if (crowd > 1.7 && q.pri < BIG) { const h = Math.max(.07, .3 / crowd); g.gain.setValueAtTime(v, t + h); g.gain.setTargetAtTime(0, t + h, .05); }                // no pile-up of tails in a flurry
      s.onended = () => { try { tail.disconnect(); g.disconnect(); } catch (e) {} const j = live.indexOf(x); if (j >= 0) live.splice(j, 1); }; s.start(t); return true;
    }
    return { play, stopAll() { const t = ctx.currentTime; live.slice().forEach(x => drop(x, t)); }, setVolume(x) { out.gain.setTargetAtTime(x, ctx.currentTime, .03); }, get voices() { return live.length; }, out };
  }

  root.GameSFX = { prepare, ready, create, names: Object.keys(RULE), get progress() { return left < 0 ? 0 : 1 - left / S.jobs.length; }, get info() { return { how, ms: left === 0 ? took : null }; }, _synth: synth, _bank: bank };
})(typeof window !== 'undefined' ? window : globalThis);
