import * as THREE from 'three'; import { SoftParts } from './bodies.js';
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const smoothstep = (a, b, x) => smooth((x - a) / (b - a));
const angWrap = a => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const angLerp = (a, b, t) => a + angWrap(b - a) * t;
const dist2 = (a, b) => { const dx = a.x - b.x, dz = a.z - b.z; return dx * dx + dz * dz; };
const dist = (a, b) => Math.sqrt(dist2(a, b));
const angTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z); // facing angle: 0 = +z

// seeded random so simulations are repeatable
let _seed = 1234567;
function seedRandom(s) { _seed = (s >>> 0) || 1; }
function rnd() { _seed ^= _seed << 13; _seed >>>= 0; _seed ^= _seed >>> 17; _seed ^= _seed << 5; _seed >>>= 0; return _seed / 4294967296; }
const rr = (a, b) => a + (b - a) * rnd();
const pick = arr => arr[Math.floor(rnd() * arr.length)];
const ANIMS = {
  slash1: { dur: 0.32, keys: [[0, { armR: [-2.2, 0, -0.6], chest: [0, 0.5, 0], foreR: [-0.6, 0, 0] }], [0.35, { armR: [-1.2, 0, 0.9], chest: [0, -0.5, 0], foreR: [-0.1, 0, 0], rootRX: 0.12 }], [1, { armR: [-0.9, 0, 0.6], chest: [0, -0.3, 0] }]] },
  slash2: { dur: 0.32, keys: [[0, { armR: [-1.0, 0, 1.0], chest: [0, -0.5, 0] }], [0.35, { armR: [-1.6, 0, -1.1], chest: [0, 0.6, 0], rootRX: 0.12 }], [1, { armR: [-1.2, 0, -0.8], chest: [0, 0.4, 0] }]] },
  slash3: { dur: 0.5, keys: [[0, { armR: [-3.0, 0, 0], armL: [-2.6, 0, 0], chest: [-0.3, 0, 0], rootY: 0.1 }], [0.3, { armR: [-3.1, 0, 0], armL: [-2.8, 0, 0], rootY: 0.35, chest: [-0.4, 0, 0] }], [0.55, { armR: [-0.8, 0, 0], armL: [-0.6, 0, 0], chest: [0.5, 0, 0], rootRX: 0.3, rootY: 0 }], [1, { armR: [-0.6, 0, 0], armL: [-0.4, 0, 0], chest: [0.3, 0, 0] }]] },
  dash: { dur: 0.4, keys: [[0, { armR: [-1.6, 0, 0], chest: [0.3, 0, 0], rootRX: 0.4 }], [1, { armR: [-1.5, 0, 0], chest: [0.3, 0, 0], rootRX: 0.3 }]] },
  spin: { dur: 2.2, keys: [[0, { armR: [-1.57, 0, -1.4], armL: [-1.57, 0, 1.4], rootRY: 0 }], [1, { armR: [-1.57, 0, -1.4], armL: [-1.57, 0, 1.4], rootRY: TAU * 7 }]] },
  slam: { dur: 0.55, keys: [[0, { armR: [-2.9, 0, 0.2], armL: [-2.9, 0, -0.2], chest: [-0.3, 0, 0] }], [0.45, { armR: [-3.0, 0, 0.2], armL: [-3.0, 0, -0.2], rootY: 0.15 }], [0.65, { armR: [-1.0, 0, 0.2], armL: [-1.0, 0, -0.2], chest: [0.5, 0, 0], rootRX: 0.3 }], [1, { armR: [-0.8, 0, 0.2], armL: [-0.8, 0, -0.2], chest: [0.3, 0, 0] }]] },
  bash: { dur: 0.38, keys: [[0, { armL: [-0.6, 0.5, 0.3], chest: [0, 0.6, 0] }], [0.4, { armL: [-1.6, -0.3, -0.2], chest: [0, -0.5, 0], rootRX: 0.15 }], [1, { armL: [-1.4, 0, 0], chest: [0, -0.3, 0] }]] },
  guard: { dur: 0.5, keys: [[0, { armL: [-1.4, 0, -0.5], foreL: [-0.6, 0, 0], thighL: [-0.4, 0, 0], thighR: [0.3, 0, 0], rootY: -0.06 }], [1, { armL: [-1.5, 0, -0.6], foreL: [-0.7, 0, 0], thighL: [-0.4, 0, 0], thighR: [0.3, 0, 0], rootY: -0.06 }]] },
  stomp: { dur: 0.8, keys: [[0, { thighR: [-1.6, 0, 0], shinR: [1.2, 0, 0], armL: [-0.3, 0, 1.2], armR: [-0.3, 0, -1.2], rootY: 0.1 }], [0.4, { thighR: [-1.8, 0, 0], shinR: [1.3, 0, 0], armL: [-0.2, 0, 1.6], armR: [-0.2, 0, -1.6], rootY: 0.35 }], [0.55, { thighR: [-0.3, 0, 0], shinR: [0.3, 0, 0], rootY: -0.12, chest: [0.4, 0, 0] }], [1, { rootY: 0 }]] },
  shoot: { dur: 0.26, keys: [[0, { armL: [-1.57, 0, 0], armR: [-1.4, 0, 0.3], foreR: [-1.2, 0, 0], chest: [0, -0.5, 0] }], [0.5, { armL: [-1.57, 0, 0], armR: [-1.5, 0, 0.6], foreR: [-0.4, 0, 0], chest: [0, -0.5, 0] }], [1, { armL: [-1.4, 0, 0], armR: [-1.2, 0, 0.3], chest: [0, -0.4, 0] }]] },
  bigshot: { dur: 0.6, keys: [[0, { armL: [-1.57, 0, 0], armR: [-1.5, 0, 0.3], foreR: [-1.4, 0, 0], chest: [0, -0.6, 0], rootRX: -0.1 }], [0.6, { armL: [-1.6, 0, 0], armR: [-1.6, 0, 0.9], foreR: [-0.3, 0, 0], chest: [0, -0.7, 0], rootRX: -0.2 }], [1, { armL: [-1.4, 0, 0], armR: [-1.0, 0, 0.3] }]] },
  cast: { dur: 0.42, keys: [[0, { armR: [-1.0, 0, 0], foreR: [-0.8, 0, 0] }], [0.4, { armR: [-1.8, 0, 0], foreR: [-0.1, 0, 0], chest: [0, -0.3, 0] }], [1, { armR: [-1.3, 0, 0], foreR: [-0.3, 0, 0] }]] },
  pray: { dur: 1.0, keys: [[0, { armR: [-2.8, 0, -0.4], armL: [-2.8, 0, 0.4], head: [-0.4, 0, 0], rootY: 0.05 }], [0.5, { armR: [-3.0, 0, -0.7], armL: [-3.0, 0, 0.7], head: [-0.5, 0, 0], rootY: 0.25 }], [1, { armR: [-2.9, 0, -0.5], armL: [-2.9, 0, 0.5], rootY: 0.1 }]] },
  roll: { dur: 0.42, keys: [[0, { rootRX: 0, rootY: 0.05, thighL: [-1.5, 0, 0], thighR: [-1.5, 0, 0], shinL: [2, 0, 0], shinR: [2, 0, 0], armL: [-1, 0, 0], armR: [-1, 0, 0], chest: [0.6, 0, 0] }], [0.8, { rootRX: TAU, rootY: 0.25, thighL: [-1.5, 0, 0], thighR: [-1.5, 0, 0], shinL: [2, 0, 0], shinR: [2, 0, 0], armL: [-1, 0, 0], armR: [-1, 0, 0], chest: [0.6, 0, 0] }], [1, { rootRX: TAU, rootY: 0 }]] },
  hit: { dur: 0.3, keys: [[0, { chest: [-0.5, 0, 0], head: [-0.4, 0, 0], armL: [-0.4, 0, 0.6], armR: [-0.4, 0, -0.6], rootRX: -0.15 }], [1, {}]] },
  lunge: { dur: 0.45, keys: [[0, { armR: [-2.4, 0, -0.3], armL: [-2.4, 0, 0.3], chest: [-0.3, 0, 0] }], [0.5, { armR: [-1.2, 0, -0.1], armL: [-1.2, 0, 0.1], chest: [0.5, 0, 0], rootRX: 0.35 }], [1, { armR: [-0.9, 0, 0], armL: [-0.9, 0, 0], chest: [0.2, 0, 0] }]] },
  windup: { dur: 1.0, loop: true, keys: [[0, { armR: [-2.6, 0, -0.5], armL: [-2.6, 0, 0.5], chest: [-0.35, 0, 0], rootY: 0.03 }], [0.5, { armR: [-2.8, 0, -0.6], armL: [-2.8, 0, 0.6], chest: [-0.45, 0, 0], rootY: 0.08 }], [1, { armR: [-2.6, 0, -0.5], armL: [-2.6, 0, 0.5], chest: [-0.35, 0, 0], rootY: 0.03 }]] },
  sweep: { dur: 0.6, keys: [[0, { armR: [-1.57, 0, -1.3], chest: [0, 1.0, 0] }], [0.45, { armR: [-1.57, 0, 0.6], chest: [0, -1.0, 0], rootRX: 0.1 }], [1, { armR: [-1.2, 0, 0.3], chest: [0, -0.6, 0] }]] },
  throw: { dur: 0.45, keys: [[0, { armR: [-2.8, 0, -0.2], chest: [-0.2, 0.4, 0] }], [0.45, { armR: [-1.2, 0, 0], chest: [0.3, -0.3, 0] }], [1, { armR: [-0.8, 0, 0] }]] },
  roar: { dur: 1.2, keys: [[0, { armR: [-0.4, 0, -1.6], armL: [-0.4, 0, 1.6], head: [-0.6, 0, 0], chest: [-0.4, 0, 0] }], [0.5, { armR: [-0.6, 0, -2.0], armL: [-0.6, 0, 2.0], head: [-0.8, 0, 0], chest: [-0.5, 0, 0], rootY: 0.1 }], [1, { armR: [-0.4, 0, -1.6], armL: [-0.4, 0, 1.6] }]] },
  stun: { dur: 1.0, loop: true, keys: [[0, { head: [0.5, 0, 0.3], chest: [0.4, 0, 0.1], armL: [0.2, 0, 0.2], armR: [0.2, 0, -0.2], rootY: -0.1 }], [0.5, { head: [0.5, 0, -0.3], chest: [0.4, 0, -0.1], armL: [0.2, 0, 0.3], armR: [0.2, 0, -0.3], rootY: -0.12 }], [1, { head: [0.5, 0, 0.3], chest: [0.4, 0, 0.1], armL: [0.2, 0, 0.2], armR: [0.2, 0, -0.2], rootY: -0.1 }]] },
  down: { dur: 0.6, hold: true, keys: [[0, { rootRX: -0.2 }], [1, { rootRX: -1.5, rootY: -0.25, armL: [-2.6, 0, 0.5], armR: [-2.6, 0, -0.5], head: [0.3, 0, 0], thighL: [-0.2, 0, 0.2], thighR: [-0.2, 0, -0.2] }]] },
  victory: { dur: 1.2, loop: true, keys: [[0, { armR: [-3.0, 0, -0.3], armL: [-0.3, 0, 0.4], rootY: 0 }], [0.5, { armR: [-3.1, 0, -0.5], armL: [-0.3, 0, 0.6], rootY: 0.18, head: [-0.2, 0, 0] }], [1, { armR: [-3.0, 0, -0.3], armL: [-0.3, 0, 0.4], rootY: 0 }]] },
  wave: { dur: 1.0, loop: true, keys: [[0, { armR: [-2.6, 0, -0.6], foreR: [-0.6, 0, 0] }], [0.5, { armR: [-2.6, 0, -0.9], foreR: [-0.2, 0, 0], head: [0, 0, 0.15] }], [1, { armR: [-2.6, 0, -0.6], foreR: [-0.6, 0, 0] }]] },
};
const ANIM_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'tail', 'tailTip', 'earL', 'earR', 'toeL', 'toeR'];

function samplePose(anim, t, out, w) {
  const keys = anim.keys;
  let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
  const [t0, p0] = keys[i], [t1, p1] = keys[Math.min(i + 1, keys.length - 1)];
  const f = t1 > t0 ? smooth((t - t0) / (t1 - t0)) : 0;
  const seen = new Set();
  for (const k in p0) seen.add(k); for (const k in p1) seen.add(k);
  for (const k of seen) {
    const a = p0[k], b = p1[k];
    if (typeof (a ?? b) === 'number') { const v = lerp(a || 0, b || 0, f); out[k] = lerp(out[k] || 0, v, w); }
    else {
      const aa = a || [0, 0, 0], bb = b || [0, 0, 0], o = out[k] || (out[k] = [0, 0, 0]);
      for (let j = 0; j < 3; j++) o[j] = lerp(o[j], lerp(aa[j], bb[j], f), w);
    }
  }
}

class Animator {
  constructor(model, style) {
    this.m = model; this.style = style || 'hero';
    this.t = rnd() * 10; this.speed = 0; this.action = null; this.at = 0; this.aw = 0;
    this.loopAction = null; this.lw = 0; this.pose = {};
    this.baseHipsY = model.bones.hips.position.y;
    this.ph = rnd(); this.spr = {}; this.prevY = 0;
    this.g = Object.assign(this.style === 'heavy' ? { heavy: 1, cadence: 0.8 } : {}, model.gait || {});
  }
  play(name, speedMul = 1) { const a = (this.m.anims && this.m.anims[name]) || ANIMS[name]; if (!a) return; this.action = a; this.at = 0; this.aw = 1; this.aspeed = speedMul; this.aname = name; this.seq = (this.seq || 0) + 1; }
  setLoop(name) { this.loopAction = name ? ((this.m.anims && this.m.anims[name]) || ANIMS[name]) : null; this.loopName = name; if (name) this.lt = 0; }
  spring(k, target, dt, K = 90, D = 11) { const s = this.spr[k] || (this.spr[k] = { x: target, v: 0 }); const h = Math.min(dt, 0.05); s.v += ((target - s.x) * K - s.v * D) * h; s.x += s.v * h; return s.x; }
  // walking and running: stride from speed (no sliding feet), real foot contact, heel-to-toe roll, hips that turn,
  // drop and shift over the standing leg, counter-turning shoulders, swinging arms and follow-through on tails and ears
  walk(dt, P) {
    const g = this.g, M = this.m.P, sc = this.m.group.scale.x || 1, t = this.t;
    const Lm = M.thigh + M.shin, L = Lm * sc, v = this.speed;
    const move = smoothstep(0.05, Math.max(0.35, L * 0.9), v), runB = smoothstep(L * 3.2, L * 6, v);
    const beta = lerp(0.6, 0.36, runB);
    const f = clamp((g.cadence ?? 1) * 1.07 * Math.sqrt(Math.max(0, v) / L), 0, 5.5);
    this.ph = (this.ph + f * dt) % 1;
    const S = f > 0.01 ? v / f : 0, theta = Math.asin(clamp(S * beta / (2 * L), 0, 0.85)) * move;
    const kS = lerp(0.1, 0.42, runB) * move + (g.crouch || 0) * 0.5, kW = (lerp(0.7, 1.75, runB) * (0.5 + theta)) * move;
    const lean = (this.m.lean || 0) + runB * 0.16 + move * 0.04 + (g.crouch || 0) * 0.25;
    const pushoff = lerp(0.35, 0.7, runB) * move;
    const leg = p => {
      let h, k, fw, toe = 0, stance = p < beta, sw = 0;
      if (stance) { const u = p / beta; h = theta * (1 - 2 * u); k = kS * Math.sin(Math.PI * Math.min(1, u * 1.3)) + (g.crouch || 0) * 0.3;
        fw = u < 0.18 ? lerp(-0.32 * move, 0, u / 0.18) : u > 0.6 ? smooth((u - 0.6) / 0.4) * pushoff : 0; toe = -Math.max(0, fw) * 0.95; }
      else { const u = (p - beta) / (1 - beta); h = -theta + 2 * theta * smooth(u) * (1 + 0.06 * Math.sin(Math.PI * u)); k = kW * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 1.1) + (g.crouch || 0) * 0.3;
        fw = lerp(pushoff * 0.7, -0.3 * move, smooth(Math.min(1, u * 1.3))); sw = Math.sin(Math.PI * u); }
      const vert = M.thigh * Math.cos(h) + M.shin * Math.cos(h - k) + (stance ? Math.max(0, fw) * M.foot[2] * 0.45 : 0);
      return { h, k, fw, toe, stance, sw, vert };
    };
    const pL = this.ph, pR = (this.ph + 0.5) % 1, A = leg(pL), B = leg(pR);
    // body height from the standing leg(s); a little hop between steps when running
    let hip;
    if (A.stance && B.stance) hip = Math.min(A.vert, B.vert); else if (A.stance) hip = A.vert; else if (B.stance) hip = B.vert;
    else { const q = (pL % 0.5 - beta) / (0.5 - beta); hip = lerp(M.thigh * Math.cos(theta) + M.shin * Math.cos(theta), M.thigh * Math.cos(-theta) + M.shin * Math.cos(-theta), q) + Math.sin(Math.PI * clamp(q, 0, 1)) * Lm * 0.07 * (g.bounce ?? 1) * runB; }
    const rootY = (hip - Lm) - (g.crouch || 0) * Lm * 0.1 + (1 - move) * Math.sin(t * 2.2) * 0.006;
    const stL = smooth(A.stance ? 1 - Math.abs(pL / beta - 0.5) * 0.6 : 0), stR = smooth(B.stance ? 1 - Math.abs(pR / beta - 0.5) * 0.6 : 0);
    const sway = (g.sway ?? 1) * move, heavy = g.heavy || 0;
    const hipYaw = -(A.h - B.h) * 0.35 * sway * (1 - runB * 0.3);
    const hipRoll = -(A.sw - B.sw) * 0.07 * sway * (1 - runB * 0.5) * (1 + heavy);
    const shift = (stL - stR) * 0.03 * Lm * sway * (1 - runB * 0.6) * (1 + heavy) * (g.narrow ? 0.6 : 1);
    const waddle = -(g.waddle || 0) * (stL - stR) * move;
    P.hips = [0, hipYaw, hipRoll];
    P.spine = [lean * 0.2, -hipYaw * 0.4, -hipRoll * 0.6 - waddle * 0.4];
    P.chest = [runB * 0.06 + (1 - move) * 0.025 * Math.sin(t * 2.1), -hipYaw * 1.15, -hipRoll * 0.3 - heavy * (A.sw - B.sw) * 0.05];
    const legs = [['L', A, 1], ['R', B, -1]];
    for (const [s, Q, sg] of legs) {
      const spread = sg * (0.035 + heavy * 0.06 - (g.narrow ? 0.03 : 0)) * (1 - move * 0.5) - shift / Lm;
      P['thigh' + s] = [-Q.h - lean - 0 * hipRoll, 0, spread + (sg > 0 ? -hipRoll : -hipRoll) * 0.0];
      P['shin' + s] = [Q.k, 0, 0];
      P['foot' + s] = [Q.fw - (-Q.h + Q.k), 0, -spread * 0.5];
      P['toe' + s] = [Q.toe, 0, 0];
      // arms swing against the legs; elbows bend more when running and trail a little behind the shoulder
      const lagH = leg(((s === 'L' ? pL : pR) - 0.06 + 1) % 1).h;
      const am = (g.arm ?? 1) * lerp(0.75, 1.15, runB) * move;
      P['arm' + s] = [Q.h * am * 1.1 + (1 - move) * 0.03 * Math.sin(t * 2.1), 0, sg * (0.1 + heavy * 0.12 + runB * 0.08)];
      P['fore' + s] = [-(lerp(0.22, 1.3, runB) * (0.4 + 0.6 * move) + Math.max(0, -lagH) * am * 0.6 + (1 - move) * 0.12), 0, 0];
    }
    P.head = [-lean * 0.75 - P.spine[0] * 0.6 - (rootY - this.prevY) * 0, -(hipYaw + P.spine[1] + P.chest[1]) * 0.9, -(P.spine[2] + waddle) * 0.7];
    // tail: swings with the hips, the tip later; raised when running
    const tb = this.spring('tail', Math.sin(this.ph * TAU - 0.7) * 0.35 * move, dt, 60, 9), tt = this.spring('tip', tb * 1.4, dt, 40, 7);
    P.tail = [0.25 + runB * 0.3 + 0.12 * Math.sin(t * 2.4) * (1 - move), tb + Math.sin(t * 1.7) * 0.25 * (1 - move), 0];
    P.tailTip = [0.3 + runB * 0.2, tt + Math.sin(t * 1.7 - 0.8) * 0.3 * (1 - move), 0];
    // ears lag behind the bounce of the head and fold back in a fast run
    const ey = this.spring('ear', rootY, dt, 70, 8), flop = (rootY - ey) * 9;
    P.earL = [-0.35 * runB + flop, 0, -flop * 0.6 + 0.04 * Math.sin(t * 1.3) * (1 - move)]; P.earR = [-0.35 * runB + flop, 0, flop * 0.6 - 0.04 * Math.sin(t * 1.3 + 1) * (1 - move)];
    P.rootY = rootY; P.rootRX = lean; P.rootRZ = waddle; P.hipX = shift;
    this.prevY = rootY;
    // standing still: each character's own stance (weight on one leg, bent knees, head tilt, weapon held ready)
    const I = this.m.idle, q = 1 - move;
    if (I && q > 0.01) {
      const w = I.weight || 0, br = Math.sin(t * 1.9) * 0.012;
      const roll = 0.075 * w * q, kn = (I.knees || 0) * q, wide = (I.wide || 0) * q;
      P.hips[2] += roll; P.hipX += 0.032 * Lm * w * q;
      P.spine[2] -= roll * 0.8; P.chest[2] -= roll * 0.5;
      for (const [s, sg] of [['L', 1], ['R', -1]]) {
        const free = w !== 0 && (w > 0 ? s === 'R' : s === 'L'), fk = free ? (I.knee || 0) * q : 0;
        const th = P['thigh' + s], sh = P['shin' + s], ft = P['foot' + s];
        th[2] += -roll - 0.032 * w * q + sg * (wide - (I.narrow ? 0.03 * q : 0)); ft[2] -= sg * wide * 0.8;
        th[0] += -kn * 0.5 - fk * 0.45; sh[0] += kn + fk; ft[0] += -kn * 0.5 - fk * 0.3 + (free ? 0.12 * q : 0);
      }
      P.rootY -= (M.thigh * (1 - Math.cos(kn * 0.5)) + M.shin * (1 - Math.cos(kn * 0.5))) + Lm * (1 - Math.cos(wide)) - br * 0.2;
      if (I.head) for (let k = 0; k < 3; k++) P.head[k] += I.head[k] * q;
      if (I.chest) for (let k = 0; k < 3; k++) P.chest[k] += I.chest[k] * q;
      P.chest[0] += br;
      for (const b of ['armR', 'foreR', 'armL', 'foreL']) if (I[b]) for (let k = 0; k < 3; k++) P[b][k] = lerp(P[b][k], I[b][k] + (b.startsWith('arm') ? br * 0.5 : 0), q);
    }
  }
  // floating characters: no steps, a slow hover, legs dangling and trailing behind, arms out for balance
  float(dt, P) {
    const t = this.t, v = this.speed, mv = smoothstep(0.1, 3, v), lean = (this.m.lean || 0) + mv * 0.22;
    P.rootY = 0.12 + Math.sin(t * 2.6) * 0.06; P.rootRX = lean; P.rootRZ = Math.sin(t * 1.3) * 0.05 * (1 - mv);
    for (const [s, sg, o] of [['L', 1, 0], ['R', -1, 1.7]]) {
      const kick = Math.sin(t * 3.2 + o);
      P['thigh' + s] = [0.12 + mv * 0.35 + kick * (0.12 + mv * 0.1), 0, sg * 0.06];
      P['shin' + s] = [0.35 + mv * 0.3 + Math.sin(t * 3.2 + o + 0.9) * 0.18, 0, 0];
      P['foot' + s] = [0.45, 0, 0];
      P['arm' + s] = [mv * 0.35 + Math.sin(t * 2.6 + o) * 0.1, 0, sg * (0.22 + mv * 0.15)];
      P['fore' + s] = [-0.35 - Math.sin(t * 2.6 + o + 0.6) * 0.12, 0, 0];
    }
    P.chest = [0.04 * Math.sin(t * 2.6), 0, 0]; P.spine = [0, 0, 0];
    const I = this.m.idle || {}, hq = 1 - mv;
    P.head = [-lean * 0.8 + 0.06 * Math.sin(t * 2.6 + 0.5) + (I.head ? I.head[0] * hq : 0), I.head ? I.head[1] * hq : 0, 0.06 * Math.sin(t * 1.3) + (I.head ? I.head[2] * hq : 0)];
    const ey = this.spring('ear', P.rootY, dt, 50, 6);
    P.earL = [(P.rootY - ey) * 8, 0, 0]; P.earR = P.earL.slice();
    P.tail = [0.3, Math.sin(t * 2) * 0.4, 0]; P.tailTip = [0.3, Math.sin(t * 2 - 1) * 0.5, 0];
  }
  update(dt, speed) {
    this.t += dt;
    this.speed = lerp(this.speed, speed, clamp(dt * 8, 0, 1));
    const P = this.pose; for (const k in P) delete P[k];
    if (this.style === 'ghost' || this.g.float) this.float(dt, P); else this.walk(dt, P);
    // looping action layer (windup, stun, victory, guard...)
    if (this.loopAction) {
      this.lw = Math.min(1, this.lw + dt * 8); this.lt = (this.lt + dt / this.loopAction.dur) % 1;
      samplePose(this.loopAction, this.lt, P, this.lw);
    } else this.lw = 0;
    // one-shot action layer
    if (this.action) {
      this.at += dt * (this.aspeed || 1) / this.action.dur;
      if (this.at >= 1) {
        if (this.action.hold) this.at = 1; else { this.aw -= dt * 10; }
      }
      if (this.aw <= 0) this.action = null;
      else samplePose(this.action, Math.min(1, this.at), P, Math.min(1, this.aw));
    }
    // apply
    const B = this.m.bones;
    for (const name of ANIM_BONES) { const r = P[name]; const b = B[name]; if (!b) continue; if (r) b.rotation.set(r[0], r[1], r[2]); else b.rotation.set(0, 0, 0); }
    B.hips.position.y = this.baseHipsY + (P.rootY || 0);
    B.hips.position.x = P.hipX || 0;
    B.root.rotation.set(P.rootRX || 0, P.rootRY || 0, P.rootRZ || 0);
    // pivot the body pitch around the hips so rolls look right
    if (P.rootRX) {
      const h = this.baseHipsY * 0.6;
      B.root.position.set(0, h - h * Math.cos(P.rootRX), -h * Math.sin(P.rootRX));
    } else B.root.position.set(0, 0, 0);
    // soft parts of textured characters (belly, tongue, tassels) trail behind the motion
    if (this.m.spec) (this.soft || (this.soft = new SoftParts({ THREE }, this.m, this))).update(dt);
  }
}
export { ANIMS, Animator, samplePose, clamp, lerp, smooth, smoothstep, TAU, rr, rnd, seedRandom };
