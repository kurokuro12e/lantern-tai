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
      // 斬る: 空気を裂く帯、低い振りの重さ、刃の細い鳴り
      slash: { n: 4, level: -19.5, make(v) {
        const o = st(.75), a = buf(.75), b = buf(.75), p = v.r(.03, .042), h = v.r(.88, 1.14), e = swell(p, 2, .04);
        wind(a, 0, .4, v, { fc: curve([[0, 620 * h], [p, 3300 * h], [.2, 850 * h]], 1), q: 1.5, a: 1, env: e });
        wind(a, 0, .4, v, { fc: curve([[0, 2100 * h], [p, 6900 * h], [.16, 2900 * h]], 1), q: 2.6, a: .55, env: swell(p, 3, .026) });
        wind(a, 0, .4, v, { fc: curve([[0, 1100 * h], [p * 1.1, 2500 * h], [.2, 1250 * h]], 1), q: 11, a: .34, env: swell(p * 1.1, 2, .05) });
        wind(b, 0, .4, v, { fc: curve([[0, 160], [p, 480 * h], [.2, 190]], 1), q: .9, a: 1.15, env: swell(p, 1.4, .05) });
        thump(b, p * .5, { f0: 260 * h, f1: 95, tau: .03, t: .16, a: .2, drive: 1.6 });
        metal(b, p * .8, v, 2350 * h, .06, .34, BLADE, { on: .004, tilt: .86 });
        mix(o, a, 1, sweepPan(v, .55, .16)); mix(o, b, 1); press(o, 1.5); room(o, { t: .5, a: .16, size: .6 }); return o; } },
      // 重い一撃: 振り下ろし、太鼓の胴、割れる当たり
      heavy: { n: 4, level: -14.5, make(v) {
        const o = st(1.35), a = buf(1.35), b = buf(1.35), h = v.r(.92, 1.09), p = .026;
        wind(a, 0, .4, v, { fc: curve([[0, 300 * h], [p, 1900 * h], [.24, 260]], 1), q: 1, a: .9, env: swell(p, 1.6, .07) });
        thump(b, p, { f0: 230 * h, f1: 56 * h, tau: .032, t: .5, a: 1, drive: 2.8 }); drum(b, p, v, { f: 84 * h, t: .6, a: .34 });
        knock(b, p, v, 950 * h, .6, 1.25, .16); knock(b, p, v, 2700 * h, .6, 1.1, .08); knock(b, p + .018, v, 1700 * h, .7, .7, .1); wind(b, p, .3, v, { fc: curve([[0, 5200], [.25, 420]], 1), q: .7, type: 0, a: 1.0, env: hitEnv(.36) });
        metal(b, p, v, 1480 * h, .075, .7, BLADE, { tilt: .84, on: .002 }); crumbs(b, p + .03, v, { n: 9, span: .3, f: [500, 2600], t: [.015, .05], a: .4, tone: .2 });
        mix(o, a, 1, sweepPan(v, .4, .14)); mix(o, b); press(o, 2.1); room(o, { t: 1.2, a: .33, size: .95, damp: .28, low: 200 }); return o; } },
      // 当たる: 乾いた打点、体に響く芯、ふっと散る霊気
      hit: { n: 6, level: -16.5, make(v) {
        const o = st(.62), b = buf(.62), a = buf(.62), h = v.r(.84, 1.2);
        knock(b, 0, v, 3400 * h, .6, 1.1, .035); knock(b, 0, v, 1250 * h, .7, 1.25, .085); knock(b, .012, v, 2100 * h, .8, .6, .06); thump(b, 0, { f0: 420 * h, f1: 118 * h, tau: .02, t: .2, a: .8, drive: 3 });
        modes(b, 0, [[410, .22, .09], [690, .2, .07], [1130, .14, .05], [1720, .08, .04]].map(([f, x, t]) => ({ f: f * h * v.r(.96, 1.04), a: x, t })));
        crumbs(b, .004, v, { n: 8, span: .07, k: 1, f: [700, 3200], t: [.01, .03], a: .6, tone: .1 });
        wind(a, .01, .3, v, { fc: curve([[0, 1700 * h], [.2, 480]], 1), q: 2.2, a: .3, env: swell(.02, 1, .05) });
        mix(o, b); mix(o, a, 1, v.r(-.5, .5)); press(o, 1.9); room(o, { t: .5, a: .22, size: .6, low: 320, damp: .25 }); return o; } },
      // 会心: 二段に裂ける当たりと、澄んだ刃鳴り、深い落ち込み
      crit: { n: 3, level: -14.5, make(v) {
        const o = st(1.7), b = buf(1.7), a = buf(1.7), h = v.r(.94, 1.07);
        for (const [t, g] of [[0, 1], [.038, .8]]) { knock(b, t, v, 4200 * h, .6, 1.1 * g, .06); knock(b, t, v, 1400 * h, .6, 1.3 * g, .11); }
        thump(b, 0, { f0: 520 * h, f1: 60, tau: .034, t: .5, a: 1, drive: 2.8 }); drum(b, .038, v, { f: 98 * h, t: .5, a: .22 });
        metal(a, .002, v, 1900 * h, .17, 1.35, BLADE, { tilt: .9, beat: 5, damp: .22 }); metal(a, .038, v, 2830 * h, .1, .9, BLADE, { tilt: .85, beat: 7 });
        wind(a, 0, .3, v, { fc: curve([[0, 2500], [.03, 9000], [.2, 3000]], 1), q: 1.2, a: .55, env: swell(.02, 1, .045) }); crumbs(a, .05, v, { n: 16, span: .45, f: [3000, 9500], t: [.03, .14], a: .07 });
        mix(o, b); mix(o, a, 1, .12); press(o, 2.1); room(o, { t: 1.6, a: .34, size: 1, low: 420, damp: .22 }); return o; } },
      // 矢: 弦の弾け、弓の木、羽の風切り
      shoot: { n: 4, level: -22, make(v) {
        const o = st(.65), b = buf(.65), a = buf(.65), h = v.r(.92, 1.1);
        pluck(b, 0, v, 172 * h, .8, { t: .2, pos: .3, bright: .7 }); knock(b, 0, v, 560 * h, 3, .7, .05); knock(b, 0, v, 2300 * h, .8, .5, .016); thump(b, 0, { f0: 300 * h, f1: 130, tau: .012, t: .09, a: .55, drive: 1.6 });
        wind(a, .004, .4, v, { fc: curve([[0, 6200 * h], [.05, 4300 * h], [.26, 1700 * h]], 1), q: 3.2, a: .95, env: swell(.022, 1.2, .06), am: t => 1 - .4 * (.5 + .5 * Math.sin(TAU * 58 * t)) });
        wind(a, .004, .3, v, { fc: curve([[0, 1500], [.2, 600]], 1), q: 1, a: .5, env: swell(.02, 1, .045) });
        mix(o, b); mix(o, a, 1, sweepPan(v, .6, .25)); press(o, 1.4); room(o, { t: .5, a: .15, size: .6 }); return o; } },
      // 術の玉: 灯がふくらむ低い息、ガラスの芯、回りながら飛ぶ粒
      orb: { n: 3, level: -21, make(v) {
        const o = st(1.3), b = buf(1.3), a = buf(1.3), k = v.pick([24, 31, 29]);
        wind(b, 0, .5, v, { fc: curve([[0, 240], [.07, 900], [.4, 280]], 1), q: 1.6, a: 1, env: swell(.05, 1.3, .09) }); thump(b, .012, { f0: 130, f1: 270, tau: .07, t: .28, a: .7, drive: 1.4 });
        metal(a, .02, v, N(k), .2, .9, CHIME, { tilt: .45, beat: 4, on: .003, damp: .8 }); metal(a, .05, v, N(k + 12), .09, .6, CHIME, { tilt: .4, beat: 6, on: .002, damp: .8 });
        wind(a, .01, .7, v, { fc: curve([[0, 1800], [.1, 5200], [.6, 2300]], 1), q: 6, a: .34, env: swell(.08, 1.2, .16), am: t => .6 + .4 * Math.sin(TAU * 11 * t) }); crumbs(a, .06, v, { n: 14, span: .55, k: 1.2, f: [2300, 8000], t: [.03, .11], a: .055 });
        mix(o, b); mix(o, a, 1, t => .6 * Math.sin(TAU * 2.6 * t)); press(o, 1.2); room(o, { t: 1.1, a: .2, size: .9 }); return o; } },
      // 敵の弾: 口から吐く鬼火。うなる低い声と、すきま風
      enemyShot: { n: 3, level: -20.5, make(v) {
        const o = st(1.05), b = buf(1.05), a = buf(1.05), h = v.r(.9, 1.12);
        throat(b, 0, .6, v, { f0: curve([[0, 95 * h], [.07, 190 * h], [.5, 88 * h]], 1), env: swell(.045, 1, .14), form: [{ f: curve([[0, 260], [.08, 620], [.5, 300]], 1), q: 5, a: 1.5 }, { f: curve([[0, 700], [.08, 1250], [.5, 620]], 1), q: 6, a: .9 }, { f: () => 2500, q: 5, a: .35 }], rough: .5, breath: .5, a: .8, drive: 2.2, flutter: 21 });
        wind(b, 0, .6, v, { fc: curve([[0, 260], [.07, 1100 * h], [.5, 220]], 1), q: .8, type: 0, a: .9, env: swell(.045, 1.2, .11) }); thump(b, .008, { f0: 210 * h, f1: 78, tau: .03, t: .24, a: .5 });
        wind(a, .02, .8, v, { fc: t => 760 * h * Math.pow(.42, t / .6) * (1 + .05 * Math.sin(TAU * 7 * t)), q: 16, a: .55, env: swell(.07, 1.3, .17) });
        mix(o, b); mix(o, a, 1, sweepPan(v, .5, .6)); press(o, 1.5); room(o, { t: 1.0, a: .18, size: .9 }); return o; } },
      // 癒やし: 琴の駆け上がり、おりん、あたたかい息
      heal: { n: 2, level: -20, make(v, i) {
        const o = st(2.6), b = buf(2.6), a = buf(2.6), seq = i ? [12, 19, 24, 29, 31, 36] : [12, 17, 19, 24, 31, 36];
        seq.forEach((k, j) => { const t = j * .058; pluck(b, t, v, N(k), .34, { t: 1.7, bright: .8 }); if (j > 2) metal(a, t, v, N(k + 12), .1, 1.5, CHIME, { tilt: .3, beat: 2.5, on: .004, damp: .9 }); });
        modes(b, 0, [0, 7, 12, 19].flatMap(k => [{ f: N(k + 12) * .998, a: .085, t: 2.6, on: .22 }, { f: N(k + 12) * 1.003, a: .085, t: 2.6, on: .3 }])); wind(a, 0, 1.4, v, { fc: curve([[0, 700], [.5, 3600], [1.3, 2200]], 1), q: 2, a: .22, env: swell(.3, 1.2, .25) });
        crumbs(a, .2, v, { n: 22, span: 1.1, k: 1, f: [4200, 10500], t: [.04, .16], a: .035 }); mix(o, b); mix(o, a, 1, t => .5 * Math.sin(TAU * .9 * t)); press(o, .9); room(o, { t: 2.0, a: .22, size: 1.1, damp: .25 }); return o; } },
      // よける: 羽織がひるがえる音と足のすり
      roll: { n: 4, level: -25, make(v) {
        const o = st(.55), b = buf(.55), a = buf(.55), h = v.r(.88, 1.14), am = t => .55 + .45 * Math.sin(TAU * 27 * h * t + 1);
        wind(a, 0, .45, v, { fc: curve([[0, 350 * h], [.08, 1500 * h], [.32, 420]], 1), q: 1, a: 1, env: swell(.07, 1.2, .07), am }); wind(a, 0, .4, v, { fc: curve([[0, 1800], [.08, 4200 * h], [.3, 1700]], 1), q: 1.5, a: .3, env: swell(.06, 1.6, .05) });
        thump(b, .004, { f0: 190 * h, f1: 85, tau: .02, t: .12, a: .4, drive: 1.6 }); crumbs(b, 0, v, { n: 11, span: .09, k: 1, f: [500, 2600], t: [.006, .02], a: .24, tone: 0 }); thump(b, .2, { f0: 150 * h, f1: 80, tau: .02, t: .09, a: .13, drive: 1.4 });
        mix(o, a, 1, sweepPan(v, .5, .25)); mix(o, b); press(o, 1.3); room(o, { t: .35, a: .1, size: .5 }); return o; } },
      // 予兆: 当たり鉦を手で止めた二打ち
      warn: { n: 3, level: -24.5, make(v) {
        const o = st(.6), b = buf(.6), h = v.r(.98, 1.02);
        for (const [t, g] of [[0, .75], [.085, 1]]) { metal(b, t, v, 905 * h, .3 * g, .17, GONG, { tilt: .82, beat: 34, damp: .12 }); knock(b, t, v, 3200, .9, .4 * g, .012); thump(b, t, { f0: 330, f1: 170, tau: .012, t: .08, a: .35 * g }); }
        mix(o, b); press(o, 1.3); room(o, { t: .5, a: .14, size: .7 }); return o; } },
      // 地を叩く: 大太鼓より低い落下、割れる地面、転がる石
      stomp: { n: 4, level: -10.5, make(v) {
        const o = st(2.1), b = buf(2.1), a = buf(2.1), h = v.r(.92, 1.08);
        thump(b, 0, { f0: 210 * h, f1: 41 * h, tau: .055, t: .95, a: 1.15, drive: 3.2 }); drum(b, 0, v, { f: 60 * h, t: 1.2, a: .36, tilt: .86 });
        knock(b, 0, v, 680 * h, .5, 1.5, .26); knock(b, 0, v, 2300 * h, .5, 1.3, .11); wind(b, 0, .9, v, { fc: curve([[0, 5500], [.1, 1500], [.7, 170]], 1), q: .7, type: 0, a: 1.5, env: hitEnv(.75) });
        crumbs(a, .03, v, { n: 34, span: .85, k: 1.7, f: [230, 2400], t: [.025, .09], a: .8, tone: .4 }); crumbs(a, .12, v, { n: 9, span: .6, k: 1, f: [140, 420], t: [.04, .09], a: .7, tone: .3 });
        mix(o, b); mix(o, a, 1, t => .5 * Math.sin(31 * t)); press(o, 2.6); room(o, { t: 2.0, a: .3, size: 1.25, damp: .42 }); return o; } },
      // ボスの咆哮: 荒れた喉を三つ重ね、奥で風が泣く
      roar: { n: 3, level: -12.5, make(v) {
        const T = 1.75, o = st(3.1), a = buf(3.1), b = buf(3.1), c = buf(3.1), h = v.r(.9, 1.1), env = t => Math.min(1, (t / .11) ** 1.3) * (t < .85 ? 1 : Math.max(0, 1 - (t - .85) / (T - .85)) ** 1.5) * (1 - .12 * Math.sin(TAU * 3.1 * t));
        const pit = m => curve([[0, 72 * h * m], [.16, 128 * h * m], [.6, 112 * h * m], [T, 54 * h * m]], 1), form = s => [{ f: curve([[0, 300 * s], [.22, 820 * s], [.9, 640 * s], [T, 320 * s]], 1), q: 4, a: 1.7 }, { f: curve([[0, 760 * s], [.22, 1450 * s], [.9, 1080 * s], [T, 700 * s]], 1), q: 5, a: 1.2 }, { f: () => 2650 * s, q: 5, a: .6 }, { f: () => 3700 * s, q: 4, a: .35 }];
        throat(a, 0, T, v, { f0: pit(1), env, form: form(.86), rough: .6, breath: .55, a: .8, drive: 3.4, flutter: 26 }); throat(b, .012, T, v, { f0: pit(1.27), env, form: form(1), rough: .75, breath: .8, a: .55, drive: 3.2, flutter: 33 }); throat(c, .02, T, v, { f0: pit(.5), env, form: form(.7), rough: .4, breath: .3, a: .6, drive: 3 });
        thump(c, 0, { f0: 150, f1: 44, tau: .07, t: 1.1, a: .7, drive: 2.4 }); wind(c, .05, 2.2, v, { fc: t => 520 * h * (1 + .7 * Math.sin(Math.PI * Math.min(1, t / 1.8))) * (1 + .03 * Math.sin(TAU * 5.5 * t)), q: 14, a: .5, env: t => Math.min(1, t / .5) * Math.exp(-Math.max(0, t - .8) / .4) }); wind(c, 0, 1.8, v, { fc: 260, q: .7, type: 0, a: .7, env });
        mix(o, a, 1, -.35); mix(o, b, 1, .4); mix(o, c); press(o, 2.2); room(o, { t: 2.3, a: .25, size: 1.4, damp: .35 }); return o; } },
      // 奥義: 琴をかき上げ、光が吸い込まれ、大太鼓と銅鑼と声が一度に開く
      special: { n: 2, level: -11.5, make(v, i) {
        const o = st(3.4), a = buf(3.4), b = buf(3.4), c = buf(3.4), X = .25;
        drum(b, 0, v, { f: 104, t: .4, a: .3 }); [0, 5, 7, 12, 17, 19, 24, 29, 31, 36].forEach((k, j) => pluck(a, .01 + j * .023, v, N(k + 12), .2 + .018 * j, { t: 1.2, bright: 1.1 }));
        wind(a, 0, .3, v, { fc: curve([[0, 500], [X, 7500]], 1), q: 1.4, a: .9, env: t => t < X ? (t / X) ** 2.2 : Math.max(0, 1 - (t - X) / .02) });
        thump(b, X, { f0: 330, f1: 46, tau: .06, t: 1.0, a: 1.15, drive: 3 }); drum(b, X, v, { f: 64, t: 1.5, a: .4 }); knock(b, X, v, 1500, .5, 1.2, .16); knock(b, X, v, 4200, .6, 1, .09); wind(b, X, 1.1, v, { fc: curve([[0, 9000], [.15, 3200], [.9, 360]], 1), q: .7, type: 0, a: 1.4, env: hitEnv(1) });
        metal(c, X, v, 176, .15, 2.6, GONG.concat([6.3, 7.9, 9.6]), { tilt: .93, beat: 3, on: .02, damp: .12 }); metal(c, X, v, N(36), .07, 1.8, CHIME, { tilt: .5, beat: 5, damp: .5 });
        for (const [k, g, p] of [[0, .32, 0], [7, .26, 0], [12, .26, 1], [i ? 17 : 19, .2, 1]]) { const f = N(k) * (p ? 1.004 : .997); throat(p ? c : a, X, 1.7, v, { f0: t => f * (1 + .006 * Math.sin(TAU * 5 * t + k)), env: t => Math.min(1, t / .06) * Math.exp(-Math.max(0, t - .35) / .42), form: [{ f: () => 780, q: 7, a: 1.6 }, { f: () => 1180, q: 8, a: 1.1 }, { f: () => 2900, q: 8, a: .35 }], rough: .04, breath: .12, a: g, drive: 1.6 }); }
        crumbs(c, X + .03, v, { n: 40, span: 1.3, k: 1.3, f: [2600, 10500], t: [.04, .2], a: .055 });
        mix(o, a, 1, t => t < X ? -.7 + 1.4 * t / X : -.25); mix(o, b); mix(o, c, 1, .2); press(o, 2.3); room(o, { t: 2.5, a: .28, size: 1.4, damp: .3 }); return o; } },
      // 倒れる: 体が落ち、尺八が息を失う
      down: { n: 1, level: -16, make(v) {
        const o = st(2.4), b = buf(2.4), a = buf(2.4); thump(b, 0, { f0: 190, f1: 52, tau: .035, t: .45, a: .95, drive: 2.4 }); knock(b, 0, v, 700, .6, 1, .14); knock(b, 0, v, 2200, .7, .5, .05); thump(b, .13, { f0: 140, f1: 60, tau: .03, t: .25, a: .5 }); crumbs(b, .02, v, { n: 10, span: .25, f: [400, 1900], t: [.01, .03], a: .2, tone: .1 });
        flute(a, .05, 1.15, v, curve([[0, N(20)], [.09, N(19)], [.4, N(17.6)], [1.1, N(7)]], 1), .6, { vib: .014, air: .5, env: t => Math.min(1, t / .05) * Math.max(0, 1 - t / 1.15) ** 1.1 }); metal(b, .04, v, 147, .12, 2.1, TEMPLE, { beat: 1.6, tilt: .78, on: .006 });
        mix(o, b); mix(o, a, 1, .1); press(o, 1.5); room(o, { t: 1.7, a: .19, size: 1.2 }); return o; } },
      // 復活・交代: 灯がともる。息、太鼓ひとつ、のぼる鈴
      revive: { n: 2, level: -17, make(v, i) {
        const o = st(2.0), b = buf(2.0), a = buf(2.0); drum(b, .0, v, { f: 92, t: .45, a: .3, slap: .8 }); wind(a, 0, .7, v, { fc: curve([[0, 400], [.24, 3200], [.6, 1800]], 1), q: 1.6, a: .7, env: swell(.2, 1.3, .1) });
        (i ? [12, 19, 24, 31] : [12, 17, 24, 31]).forEach((k, j) => { pluck(b, .05 + j * .055, v, N(k), .42, { t: 1.3 }); metal(a, .05 + j * .055, v, N(k + 12), .1, 1.2, CHIME, { tilt: .35, beat: 3, on: .003, damp: .9 }); }); crumbs(a, .2, v, { n: 16, span: .7, k: 1, f: [3800, 9800], t: [.04, .14], a: .045 });
        mix(o, b); mix(o, a, 1, t => -.4 + .8 * Math.min(1, t / .5)); press(o, 1.3); room(o, { t: 1.6, a: .19, size: 1.1, damp: .25 }); return o; } },
      // ボタン: 拍子木の先と琴の一音
      ui: { n: 3, level: -27, make(v, i) {
        const o = st(.7), b = buf(.7); knock(b, 0, v, 1900, 3, .5, .02); modes(b, 0, [{ f: 1180, a: .28, t: .06 }, { f: 1870, a: .14, t: .04 }]); pluck(b, .004, v, N([24, 24, 24][i]) * [1, 1.003, .997][i], .75, { t: .55, bright: .9 }); pluck(b, .03, v, N(31), .3, { t: .4 });
        mix(o, b); press(o, .9); room(o, { t: .5, a: .12, size: .6 }); return o; } },
      // 連打: 小さな木魚。続けて押しても耳に障らない
      tap: { n: 4, level: -27, make(v, i) {
        const o = st(.35), b = buf(.35), f = [540, 575, 610, 560][i]; modes(b, 0, [{ f, a: .8, t: .1, drop: .12, dropT: .008 }, { f: f * 2.42, a: .25, t: .05 }, { f: f * 4.1, a: .1, t: .025 }]); knock(b, 0, v, 2600, 1, .35, .01); thump(b, 0, { f0: 260, f1: 150, tau: .01, t: .07, a: .35, drive: 1.5 });
        mix(o, b); press(o, 1.1); room(o, { t: .3, a: .1, size: .5 }); return o; } },
      // 次の波: 太鼓の「ドン、ドドン」に三味線の一撃
      wave: { n: 1, level: -13.5, make(v) {
        const o = st(2.7), b = buf(2.7), a = buf(2.7);
        for (const [t, f, g] of [[0, 72, .85], [.3, 78, .6], [.45, 68, 1]]) { drum(b, t, v, { f, t: .95, a: .4 * g }); thump(b, t, { f0: 210, f1: f * .82, tau: .035, t: .55, a: .85 * g, drive: 2.4 }); }
        for (const t of [.15, .225]) knock(a, t, v, 1100, 1.2, .3, .05); [[0, 0], [0, 7], [.45, 0], [.45, 7], [.452, 12]].forEach(([t, k]) => pluck(a, t, v, N(k), t ? .75 : .5, { t: 1.1, buzz: .8, pos: .09, bright: 1.2 })); metal(a, .45, v, 640, .09, 1.7, GONG.concat([6.1, 7.7]), { tilt: .93, beat: 6, damp: .2 });
        mix(o, b); mix(o, a, 1, .1); press(o, 1.9); room(o, { t: 1.9, a: .28, size: 1.3 }); return o; } },
      // 勝ち: 祭りの笛と太鼓、最後に銅鑼
      win: { n: 1, level: -14, make(v) {
        const o = st(4.2), b = buf(4.2), a = buf(4.2), c = buf(4.2), Q = .135, mel = [[0, 7, 1], [1, 12, 1], [2, 14, 1], [3, 16, 2], [5, 14, 1], [6, 19, 9]];
        mel.forEach(([s, k, l]) => { const t = s * Q; pluck(a, t, v, N(k + 12), .5, { t: 1.5, buzz: .25 }); pluck(a, t + .004, v, N(k), .4, { t: 1.4, buzz: .6, pos: .09 }); flute(c, t, l * Q + (l > 2 ? .25 : .02), v, x => N(k + 24) * (x < .03 ? 1.05 - 1.7 * x : 1), .2, { env: x => Math.min(1, x / .015) * Math.min(1, Math.max(0, (l * Q + (l > 2 ? .25 : .02) - x) / (l > 2 ? .7 : .03))) }); });
        for (const [s, g] of [[0, .8], [2, .5], [3, .8], [5, .55], [5.5, .55], [6, 1.2]]) { drum(b, s * Q, v, { f: s === 6 ? 62 : 84, t: s === 6 ? 1.5 : .5, a: .36 * g }); thump(b, s * Q, { f0: 220, f1: s === 6 ? 50 : 70, tau: .035, t: s === 6 ? .9 : .3, a: .75 * g, drive: 2.2 }); }
        [0, 7, 12, 16, 19].forEach((k, j) => pluck(a, 6 * Q + j * .012, v, N(k), .5, { t: 2.4, buzz: .3 })); metal(c, 6 * Q, v, 183.5, .1, 3, GONG.concat([6.3, 7.9, 9.6]), { tilt: .92, beat: 3, on: .02, damp: .12 }); crumbs(c, 6 * Q, v, { n: 34, span: 1.6, k: 1.1, f: [3000, 10000], t: [.05, .2], a: .05 });
        mix(o, b); mix(o, a, 1, -.15); mix(o, c, 1, .2); press(o, 1.7); room(o, { t: 2.2, a: .17, size: 1.3, damp: .3 }); return o; } },
      // 負け: 寺の鐘と、下りていく尺八
      lose: { n: 1, level: -16, make(v) {
        const o = st(4.6), b = buf(4.6), a = buf(4.6); metal(b, 0, v, 147, .3, 4.6, TEMPLE, { beat: 1.1, tilt: .84, on: .004, damp: .35 }); knock(b, 0, v, 620, .8, .7, .14); drum(b, 0, v, { f: 58, t: 1.2, a: .26, slap: .8 }); drum(b, 1.35, v, { f: 55, t: 1.3, a: .22, slap: .7 });
        [[.3, .5, 19, 19], [.78, .5, 17, 17], [1.26, 1.5, 13.4, 12]].forEach(([t, l, x, y], j) => flute(a, t, l, v, curve([[0, N(x + .7)], [.07, N(x)], [.3, N(y)], [l, N(y - (j === 2 ? .5 : .1))]], 1), .62, { vib: .012, air: .42, env: q => Math.min(1, q / .06) * Math.max(0, 1 - q / l) ** (j === 2 ? .9 : .5) }));
        mix(o, b); mix(o, a, 1, .12); press(o, 1.3); room(o, { t: 2.6, a: .2, size: 1.4, damp: .4 }); return o; } },
      // ブレイク: 面が割れて砕け散る
      break: { n: 2, level: -10.5, make(v) {
        const o = st(2.4), b = buf(2.4), a = buf(2.4), c = buf(2.4), h = v.r(.95, 1.06);
        knock(b, 0, v, 2600, .5, 1.6, .12); knock(b, 0, v, 6200, .6, 1.1, .07); knock(b, .03, v, 1300, .6, 1.2, .15); thump(b, 0, { f0: 420, f1: 50, tau: .045, t: .8, a: 1.1, drive: 3 }); drum(b, .03, v, { f: 70, t: .9, a: .3 }); wind(b, 0, .6, v, { fc: curve([[0, 9000], [.1, 3200], [.5, 600]], 1), q: .7, type: 0, a: .6, env: hitEnv(.5) });
        crumbs(a, .004, v, { n: 46, span: 1.15, k: 2.1, f: [1500 * h, 9500], t: [.03, .2], a: .42, tone: .85 }); crumbs(c, .02, v, { n: 40, span: 1.3, k: 1.7, f: [900 * h, 6500], t: [.03, .16], a: .36, tone: .8 }); metal(c, 0, v, 1240 * h, .14, 1.3, BLADE, { tilt: .9, beat: 9 }); crumbs(b, .2, v, { n: 12, span: .8, k: 1, f: [250, 900], t: [.02, .06], a: .2, tone: .3 });
        mix(o, b); mix(o, a, 1, -.55); mix(o, c, 1, .55); press(o, 2.3); room(o, { t: 1.9, a: .32, size: 1.1, damp: .2, low: 380 }); return o; } },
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
      const v = bank[k][i].gain * (o.gain == null ? 1 : o.gain) * Math.pow(10, (-14 * Math.log10(crowd) + (Math.random() * 2 - 1) * (q.pit ? 1 + Math.min(2, crowd * .4) : .4)) / 20);
      s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); let tail = g; const pan = o.pan != null ? o.pan : q.pit ? (Math.random() * 2 - 1) * .18 : 0;
      if (canPan && pan) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); tail = p; } tail.connect(q.pri < BIG ? small : bus);
      if (q.pri >= BIG && q.pri < 9) { const z = small.gain; z.cancelScheduledValues(t); z.setTargetAtTime(.38, t, .012); z.setTargetAtTime(1, t + .22, .16); }
      const x = { k, s, g, v, t, pri: q.pri, end: t + b.duration / rate }; live.push(x); if (crowd > 1.7 && q.pri < BIG) { const h = Math.max(.07, .3 / crowd); g.gain.setValueAtTime(v, t + h); g.gain.setTargetAtTime(0, t + h, .05); }                // no pile-up of tails in a flurry
      s.onended = () => { try { tail.disconnect(); g.disconnect(); } catch (e) {} const j = live.indexOf(x); if (j >= 0) live.splice(j, 1); }; s.start(t); return true;
    }
    return { play, stopAll() { const t = ctx.currentTime; live.slice().forEach(x => drop(x, t)); }, setVolume(x) { out.gain.setTargetAtTime(x, ctx.currentTime, .03); }, get voices() { return live.length; }, out };
  }

  root.GameSFX = { prepare, ready, create, names: Object.keys(RULE), get progress() { return left < 0 ? 0 : 1 - left / S.jobs.length; }, get info() { return { how, ms: left === 0 ? took : null }; }, _synth: synth, _bank: bank };
})(typeof window !== 'undefined' ? window : globalThis);
