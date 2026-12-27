
const THREE={};
{
// ===== util =====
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

const HAS_DOM = typeof document !== 'undefined' && typeof window !== 'undefined';

function hexToRGB(hex) { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; }

// ===== audio: everything synthesized, original =====
const Sound = (() => {
  let ctx = null, master = null, sfxBus = null, musicBus = null, muted = false;
  let noiseBuf = null, musicTimer = null, musicStep = 0, musicMode = 'calm', nextNoteTime = 0;
  const last = {};

  function init() {
    if (ctx || !HAS_DOM) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function resume() { init(); if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {}); }
  function setMuted(m) { muted = m; if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05); }

  function tone(type, f0, f1, dur, vol, when = 0, bus = sfxBus) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, fType, f0, f1, when = 0, q = 1) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = fType; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t); s.stop(t + dur + 0.05);
  }
  const SFX = {
    slash: () => { noise(0.16, 0.5, 'bandpass', 3000, 700, 0, 2); },
    heavy: () => { noise(0.25, 0.6, 'lowpass', 1800, 200); tone('sine', 140, 50, 0.25, 0.6); },
    hit: () => { noise(0.08, 0.45, 'highpass', 2500, 1200); tone('square', 220, 110, 0.06, 0.15); },
    crit: () => { tone('square', 880, 1320, 0.09, 0.15); noise(0.1, 0.5, 'highpass', 3000, 1500); },
    shoot: () => { tone('square', 900, 1500, 0.07, 0.1); },
    orb: () => { tone('sine', 660, 990, 0.12, 0.18); tone('triangle', 1320, 1980, 0.1, 0.06); },
    enemyShot: () => { tone('sawtooth', 300, 160, 0.2, 0.08); },
    heal: () => { [0, 0.07, 0.14].forEach((w, i) => tone('sine', 660 * [1, 1.25, 1.5][i], 660 * [1, 1.25, 1.5][i] * 1.01, 0.3, 0.12, w)); },
    roll: () => { noise(0.18, 0.25, 'lowpass', 900, 250); },
    warn: () => { tone('square', 520, 520, 0.08, 0.06); },
    stomp: () => { tone('sine', 90, 35, 0.5, 0.9); noise(0.4, 0.5, 'lowpass', 600, 80); },
    roar: () => { tone('sawtooth', 110, 55, 1.0, 0.25); tone('sawtooth', 116, 58, 1.0, 0.2); noise(0.9, 0.25, 'lowpass', 700, 150); },
    special: () => { [0, 0.06, 0.12, 0.18].forEach((w, i) => tone('triangle', [392, 494, 587, 784][i], [392, 494, 587, 784][i] * 2, 0.5, 0.12, w)); noise(0.5, 0.25, 'highpass', 800, 6000); },
    down: () => { tone('triangle', 440, 110, 0.6, 0.2); },
    revive: () => { [0, 0.1, 0.2].forEach((w, i) => tone('sine', [523, 659, 784][i], [523, 659, 784][i], 0.25, 0.15, w)); },
    ui: () => { tone('sine', 880, 1100, 0.06, 0.12); },
    tap: () => { tone('triangle', 740, 980, 0.05, 0.1); },
    wave: () => { [0, 0.12, 0.24].forEach((w, i) => tone('square', [392, 523, 659][i], [392, 523, 659][i], 0.18, 0.08, w)); },
    win: () => { [0, .15, .3, .45, .7].forEach((w, i) => tone('triangle', [523, 659, 784, 1047, 1047][i], [523, 659, 784, 1047, 1047][i], i === 4 ? 0.8 : 0.2, 0.15, w)); },
    lose: () => { [0, .25, .5].forEach((w, i) => tone('triangle', [392, 349, 262][i], [392, 349, 262][i] * 0.98, 0.45, 0.15, w)); },
    break: () => { noise(0.5, 0.6, 'bandpass', 4000, 400, 0, 1.5); tone('square', 660, 220, 0.4, 0.12); },
  };
  function play(name) {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    if (last[name] && now - last[name] < 0.045) return; // avoid stacking
    last[name] = now;
    SFX[name] && SFX[name]();
  }

  // --- original procedural BGM (A minor pentatonic, night-festival feel) ---
  const BASS = [45, 45, 48, 50, 43, 43, 47, 50]; // per bar roots (midi)
  const ARP = [0, 7, 12, 15, 12, 7, 3, 7];
  const LEAD_CALM = [69, -1, 72, 74, -1, 72, 69, -1, 67, -1, 69, -1, 64, -1, -1, -1];
  const LEAD_BOSS = [69, 72, 76, 72, 74, 72, 69, 67, 69, 72, 77, 76, 74, 72, 71, 69];
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function scheduleNote(step, t) {
    const bpm = musicMode === 'boss' ? 148 : 118;
    const bar = Math.floor(step / 16) % BASS.length, s = step % 16;
    const root = BASS[bar];
    const at = t - ctx.currentTime;
    if (s % 4 === 0) tone('triangle', mtof(root), mtof(root), 0.35, 0.5, at, musicBus);
    if (musicMode === 'boss' && s % 2 === 1) tone('triangle', mtof(root + 12), mtof(root + 12), 0.12, 0.25, at, musicBus);
    tone('square', mtof(root + 24 + ARP[s % 8]), mtof(root + 24 + ARP[s % 8]), 0.09, 0.06, at, musicBus);
    const lead = (musicMode === 'boss' ? LEAD_BOSS : LEAD_CALM)[s];
    if (lead > 0 && (bar % 2 === 1 || musicMode === 'boss')) tone('sine', mtof(lead), mtof(lead), 0.25, 0.14, at, musicBus);
    // percussion
    if (s % 4 === 0) { const s0 = ctx.createOscillator(), g = ctx.createGain(); s0.frequency.setValueAtTime(120, t); s0.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15); s0.connect(g); g.connect(musicBus); s0.start(t); s0.stop(t + 0.2); }
    if (s % 8 === 4) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500; const g = ctx.createGain(); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12); n.connect(f); f.connect(g); g.connect(musicBus); n.start(t); n.stop(t + 0.15); }
    if (s % 2 === 0) { const n = ctx.createBufferSource(); n.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000; const g = ctx.createGain(); g.gain.setValueAtTime(0.07, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04); n.connect(f); f.connect(g); g.connect(musicBus); n.start(t); n.stop(t + 0.05); }
    return 60 / bpm / 4;
  }
  function musicTick() {
    if (!ctx) return;
    if (nextNoteTime < ctx.currentTime - 0.1) nextNoteTime = ctx.currentTime + 0.05;
    while (nextNoteTime < ctx.currentTime + 0.15) {
      const len = scheduleNote(musicStep, nextNoteTime);
      nextNoteTime += len; musicStep++;
    }
  }
  function music(mode) {
    if (!ctx) return;
    if (mode === 'off') { clearInterval(musicTimer); musicTimer = null; return; }
    if (mode !== musicMode) musicStep = 0;
    musicMode = mode;
    if (!musicTimer) { nextNoteTime = ctx.currentTime + 0.1; musicTimer = setInterval(musicTick, 50); }
  }
  return { init, resume, play, music, setMuted, get muted() { return muted; } };
})();

// ===== shared skeleton + procedural skinned model builder =====
// One bone hierarchy is defined here. Every hero, ghost and the boss is built on it:
// only proportions, parts and colors change. All animations target these bone names.
const BONES = [
  // name, parent
  ['root', -1], ['hips', 0], ['spine', 1], ['chest', 2], ['neck', 3], ['head', 4],
  ['armL', 3], ['foreL', 6], ['handL', 7],
  ['armR', 3], ['foreR', 9], ['handR', 10],
  ['thighL', 1], ['shinL', 12], ['footL', 13],
  ['thighR', 1], ['shinR', 15], ['footR', 16],
  ['tail', 1], ['tailTip', 18],
];
const BI = {}; BONES.forEach((b, i) => BI[b[0]] = i);

// default proportions (chibi hero ~1.6 units tall)
const BASE_P = {
  thigh: 0.30, shin: 0.28, torso: 0.46, neck: 0.06, headR: 0.36, shoulderW: 0.22,
  upper: 0.25, fore: 0.23, hipW: 0.11, bodyW: 0.22, bodyD: 0.17, armR: 0.065, legR: 0.08,
  handR: 0.085, foot: [0.11, 0.08, 0.2], tail: 0.0, belly: 1.0,
};

function bonePositions(P) {
  // bind pose (arms hanging down), offsets relative to parent
  const leg = P.thigh + P.shin + 0.05;
  return [
    [0, 0, 0],                         // root
    [0, leg, 0],                       // hips
    [0, P.torso * 0.45, 0],            // spine
    [0, P.torso * 0.45, 0],            // chest
    [0, P.torso * 0.12, 0],            // neck
    [0, P.neck, 0],                    // head
    [P.shoulderW, -0.02, 0], [0, -P.upper, 0], [0, -P.fore, 0],
    [-P.shoulderW, -0.02, 0], [0, -P.upper, 0], [0, -P.fore, 0],
    [P.hipW, -0.02, 0], [0, -P.thigh, 0], [0, -P.shin, 0],
    [-P.hipW, -0.02, 0], [0, -P.thigh, 0], [0, -P.shin, 0],
    [0, 0.02, -P.bodyD * 0.8], [0, -P.tail * 0.3, -P.tail * 0.7],
  ];
}

// ---------- geometry helpers ----------
const _v = new THREE.Vector3();
function partGeo(geo, color, weightFn, matrix) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  if (matrix) geo.applyMatrix4(matrix);
  const pos = geo.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const c = new THREE.Color(color);
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(pos, i);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    const w = weightFn(_v);
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = w[k * 2] || 0; sw[i * 4 + k] = w[k * 2 + 1] || 0; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  return geo;
}
function mergeGeos(list) {
  let total = 0; list.forEach(g => total += g.attributes.position.count);
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'color', 'skinIndex', 'skinWeight'];
  names.forEach(nm => {
    const ref = list[0].attributes[nm], size = ref.itemSize;
    const arr = nm === 'skinIndex' ? new Uint16Array(total * size) : new Float32Array(total * size);
    let off = 0;
    list.forEach(g => { arr.set(g.attributes[nm].array, off); off += g.attributes[nm].count * size; });
    out.setAttribute(nm, nm === 'skinIndex' ? new THREE.Uint16BufferAttribute(arr, size) : new THREE.BufferAttribute(arr, size));
  });
  out.computeBoundingSphere();
  return out;
}
const M4 = () => new THREE.Matrix4();
function trs(p, r, s) {
  const m = M4();
  m.compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(r || [0, 0, 0]))), new THREE.Vector3(...(s || [1, 1, 1])));
  return m;
}

// weight functions
const rigid = b => () => [b, 1];
function segWeights(bA, bB, pA, pB, blendIn, blendOut, parentBone) {
  // vertices along A->B belong to bA; near start blend with parent, near end blend with bB
  const ab = new THREE.Vector3().subVectors(pB, pA), len2 = ab.lengthSq();
  return v => {
    const t = _v.copy(v).sub(pA).dot(ab) / len2;
    const wEnd = blendOut ? smoothstep(0.72, 1.12, t) * 0.5 : 0;
    const wStart = blendIn && parentBone != null ? (1 - smoothstep(-0.12, 0.28, t)) * 0.5 : 0;
    const out = [bA, 1 - wEnd - wStart];
    if (wEnd > 0) out.push(bB, wEnd);
    if (wStart > 0) out.push(parentBone, wStart);
    return out;
  };
}

// ---------- the builder ----------
let TOON_GRAD = null;
function toonGradient() {
  if (TOON_GRAD) return TOON_GRAD;
  const d = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  TOON_GRAD = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
  TOON_GRAD.minFilter = TOON_GRAD.magFilter = THREE.NearestFilter;
  TOON_GRAD.needsUpdate = true;
  return TOON_GRAD;
}
function outlineMaterial(width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x14101f, side: THREE.BackSide });
  m.customProgramCacheKey = () => 'outline' + width.toFixed(4);
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(objectNormal) * ${width.toFixed(4)};`);
  };
  return m;
}

function buildModel(def) {
  const P = Object.assign({}, BASE_P, def.P || {});
  const offs = bonePositions(P);
  // world bind positions
  const wp = [];
  BONES.forEach(([, parent], i) => {
    const o = new THREE.Vector3(...offs[i]);
    wp[i] = parent < 0 ? o : o.add(wp[parent]);
  });
  const C = def.colors;
  const parts = [];
  const add = (geo, color, wfn, m) => parts.push(partGeo(geo, color, wfn, m));
  const seg = 10;

  // torso: blended ellipsoid from hips to neck
  {
    const yH = wp[BI.hips].y - 0.06, yN = wp[BI.neck].y + 0.02, h = yN - yH;
    const g = new THREE.SphereGeometry(1, 14, 12);
    const m = trs([0, (yH + yN) / 2, 0], [0, 0, 0], [P.bodyW * P.belly, h / 2, P.bodyD * P.belly]);
    add(g, C.body, v => {
      const t = (v.y - yH) / h;
      if (t < 0.4) return [BI.hips, 1 - smoothstep(0.15, 0.4, t), BI.spine, smoothstep(0.15, 0.4, t)];
      return [BI.spine, 1 - smoothstep(0.45, 0.75, t), BI.chest, smoothstep(0.45, 0.75, t)];
    }, m);
    if (C.belt) add(new THREE.CylinderGeometry(P.bodyW * P.belly * 0.98, P.bodyW * P.belly * 0.98, 0.07, 14, 1),
      C.belt, rigid(BI.spine), trs([0, wp[BI.spine].y - 0.04, 0], null, [1, 1, P.bodyD / P.bodyW]));
  }
  // head
  const hc = wp[BI.head].clone().add(new THREE.Vector3(0, P.headR * 0.85, 0));
  const H = rigid(BI.head);
  add(new THREE.SphereGeometry(P.headR, 18, 14), C.skin, H, trs([hc.x, hc.y, hc.z], null, def.headScale || [1, 0.94, 0.96]));
  // eyes
  const eye = def.eyes || { n: 2, y: 0.0, x: 0.36, size: 0.17, color: 0x1b1530 };
  const eyeList = eye.n === 1 ? [0] : eye.n === 4 ? [-1, 1, -0.45, 0.45] : [-1, 1];
  eyeList.forEach((sx, i) => {
    const up = eye.n === 4 && i >= 2 ? 0.28 : 0;
    const ex = sx * eye.x * P.headR, ey = hc.y + (eye.y + up) * P.headR;
    const ez = hc.z + Math.sqrt(Math.max(0.01, 1 - (sx * eye.x) ** 2 - (eye.y + up) ** 2)) * P.headR * 0.93;
    const s = eye.size * P.headR * (up ? 0.7 : 1);
    add(new THREE.SphereGeometry(s, 10, 8), eye.white || 0xffffff, H, trs([ex, ey, ez - s * 0.2], null, [1, eye.tall || 1.25, 0.45]));
    add(new THREE.SphereGeometry(s * 0.62, 8, 6), eye.color, H, trs([ex, ey - s * 0.08, ez + s * 0.08], null, [1, eye.tall || 1.25, 0.45]));
    add(new THREE.SphereGeometry(s * 0.2, 6, 4), 0xffffff, H, trs([ex + s * 0.2, ey + s * 0.3, ez + s * 0.22], null, [1, 1, 0.5]));
  });
  // hair / hat / horns / ears (head accessories)
  (def.head || []).forEach(a => {
    const r = P.headR;
    if (a.t === 'cap') add(new THREE.SphereGeometry(r * (a.s || 1.06), 16, 10, 0, TAU, 0, Math.PI * (a.cover || 0.5)), a.c, H,
      trs([hc.x, hc.y + r * (a.dy || 0.02), hc.z - r * (a.dz || 0.06)], [a.tilt || -0.25, 0, 0]));
    if (a.t === 'bangs') for (let i = -2; i <= 2; i++) add(new THREE.ConeGeometry(r * 0.2, r * 0.5, 6), a.c, H,
      trs([hc.x + i * r * 0.22, hc.y + r * 0.62, hc.z + r * 0.72], [2.6, 0, i * 0.2]));
    if (a.t === 'spikes') for (let i = 0; i < (a.n || 5); i++) {
      const ang = (i / ((a.n || 5) - 1) - 0.5) * 2.2;
      add(new THREE.ConeGeometry(r * 0.22, r * 0.75, 6), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.7, hc.y + Math.cos(ang) * r * 0.75, hc.z - r * 0.25], [-0.5, 0, -ang * 0.9]));
    }
    if (a.t === 'horns') [-1, 1].forEach(s => add(new THREE.ConeGeometry(r * (a.w || 0.16), r * (a.h || 0.7), 7), a.c, H,
      trs([hc.x + s * r * (a.x || 0.55), hc.y + r * (a.y || 0.75), hc.z], [0, 0, -s * (a.ang || 0.45)])));
    if (a.t === 'ears') [-1, 1].forEach(s => add(new THREE.ConeGeometry(r * 0.28, r * 0.6, 4), a.c, H,
      trs([hc.x + s * r * 0.62, hc.y + r * 0.7, hc.z - r * 0.05], [0, 0.78, -s * 0.5])));
    if (a.t === 'helmet') { add(new THREE.SphereGeometry(r * 1.1, 16, 10, 0, TAU, 0, Math.PI * 0.55), a.c, H, trs([hc.x, hc.y + r * 0.05, hc.z]));
      add(new THREE.BoxGeometry(r * 0.18, r * 0.5, r * 0.18), a.c2 || a.c, H, trs([hc.x, hc.y + r * 1.05, hc.z])); }
    if (a.t === 'hood') add(new THREE.ConeGeometry(r * 1.18, r * 1.9, 12, 1, true), a.c, H, trs([hc.x, hc.y + r * 0.55, hc.z - r * 0.1], [-0.15, 0, 0]));
    if (a.t === 'tophat') { add(new THREE.CylinderGeometry(r * 0.5, r * 0.55, r * 0.8, 12), a.c, H, trs([hc.x, hc.y + r * 1.25, hc.z], [-0.1, 0, 0.1]));
      add(new THREE.CylinderGeometry(r * 0.85, r * 0.85, r * 0.08, 14), a.c, H, trs([hc.x, hc.y + r * 0.85, hc.z], [-0.1, 0, 0.1])); }
    if (a.t === 'crown') for (let i = 0; i < 5; i++) { const ang = (i / 5) * TAU;
      add(new THREE.ConeGeometry(r * 0.13, r * 0.55, 5), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.55, hc.y + r * 0.95, hc.z + Math.cos(ang) * r * 0.55])); }
    if (a.t === 'mouth') add(new THREE.SphereGeometry(r * (a.w || 0.22), 10, 6), a.c, H, trs([hc.x, hc.y - r * (a.y || 0.35), hc.z + r * 0.85], null, [1, a.h || 0.45, 0.35]));
    if (a.t === 'fangs') [-1, 1].forEach(s => add(new THREE.ConeGeometry(r * 0.06, r * 0.18, 5), 0xffffff, H,
      trs([hc.x + s * r * 0.12, hc.y - r * 0.42, hc.z + r * 0.86], [Math.PI, 0, 0])));
    if (a.t === 'scarf') add(new THREE.TorusGeometry(P.bodyW * 0.85, 0.05, 6, 14), a.c, rigid(BI.chest),
      trs([0, wp[BI.neck].y - 0.01, 0], [Math.PI / 2, 0, 0], [1, P.bodyD / P.bodyW + 0.1, 1]));
    if (a.t === 'hachimaki') { add(new THREE.TorusGeometry(r * 1.0, r * 0.09, 6, 22), a.c, H, trs([hc.x, hc.y + r * 0.32, hc.z], [Math.PI / 2 - 0.12, 0, 0], [1, 1.02, 1]));
      [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.12, r * 0.6, r * 0.04), a.c, H, trs([hc.x + s * r * 0.12, hc.y + r * 0.05, hc.z - r * 1.02], [0.4, 0, s * 0.35]))); }
    if (a.t === 'foxmask') { const x = hc.x + r * 0.72, y = hc.y + r * 0.45, z = hc.z + r * 0.35;
      add(new THREE.SphereGeometry(r * 0.38, 12, 8), 0xfaf6ee, H, trs([x, y, z], [0, 0.9, -0.3], [1, 0.9, 0.55]));
      [-1, 1].forEach(s => add(new THREE.ConeGeometry(r * 0.1, r * 0.25, 4), 0xfaf6ee, H, trs([x + s * r * 0.12, y + r * 0.35, z - r * 0.05], [0, 0, -s * 0.3])));
      [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.16, r * 0.03, r * 0.03), 0xc8361e, H, trs([x + r * 0.2, y + r * 0.05, z + s * r * 0.12], [0, 0.9, s * 0.3]))); }
    if (a.t === 'kasa') add(new THREE.ConeGeometry(r * (a.w || 1.7), r * (a.h || 0.7), 18, 1), a.c, H, trs([hc.x, hc.y + r * (a.y || 0.95), hc.z]));
    if (a.t === 'crest') add(new THREE.TorusGeometry(r * 0.5, r * 0.07, 5, 16, Math.PI), a.c, H, trs([hc.x, hc.y + r * 0.95, hc.z + r * 0.85], [0, 0, 0]));
    if (a.t === 'longhair') add(new THREE.CylinderGeometry(r * 0.9, r * 1.15, r * (a.h || 2.2), 14, 2, true, Math.PI * 0.75, Math.PI * 1.5), a.c, v => [BI.head, 0.7, BI.chest, 0.3],
      trs([hc.x, hc.y - r * (a.h || 2.2) * 0.32, hc.z - r * 0.15]));
    if (a.t === 'tongue') add(new THREE.CapsuleGeometry(r * 0.12, r * (a.l || 0.6), 4, 8), 0xd8455a, H, trs([hc.x, hc.y - r * (a.y || 0.55), hc.z + r * 0.95], [1.1, 0, 0]));
    if (a.t === 'rings') for (let i = -2; i <= 2; i++) { const yy = i * r * 0.36; const rr0 = r * Math.sqrt(Math.max(0.05, 1 - (yy / r) ** 2)) * 1.02;
      add(new THREE.TorusGeometry(rr0, r * 0.045, 5, 22), a.c, H, trs([hc.x, hc.y + yy * (def.headScale ? def.headScale[1] : 1), hc.z], [Math.PI / 2, 0, 0], [def.headScale ? def.headScale[0] : 1, def.headScale ? def.headScale[2] : 1, 1])); }
    if (a.t === 'lidcaps') [-1, 1].forEach(s => add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, r * 0.14, 16), a.c, H, trs([hc.x, hc.y + s * r * (def.headScale ? def.headScale[1] : 1) * 0.98, hc.z])));
    if (a.t === 'canopy') { add(new THREE.ConeGeometry(r * 1.9, r * 1.3, 10, 1, true), a.c, H, trs([hc.x, hc.y + r * 0.9, hc.z]));
      for (let i = 0; i < 10; i++) { const ang = i / 10 * TAU; add(new THREE.CylinderGeometry(r * 0.03, r * 0.03, r * 2.0, 4), a.c2 || 0x3a2a1c, H, trs([hc.x + Math.sin(ang) * r * 0.95, hc.y + r * 0.88, hc.z + Math.cos(ang) * r * 0.95], [Math.cos(ang) * 1.0, 0, -Math.sin(ang) * 1.0])); }
      add(new THREE.CylinderGeometry(r * 0.06, r * 0.06, r * 0.7, 5), a.c2 || 0x3a2a1c, H, trs([hc.x, hc.y + r * 1.75, hc.z])); }
    if (a.t === 'blush') [-1, 1].forEach(s => add(new THREE.SphereGeometry(r * 0.12, 8, 6), a.c, H,
      trs([hc.x + s * r * 0.55, hc.y - r * 0.25, hc.z + r * 0.75], null, [1, 0.55, 0.3])));
  });

  // limbs (blended tubes)
  const tube = (bA, bB, rA, rB, color, parentBone) => {
    const pA = wp[bA], pB = wp[bB], len = pA.distanceTo(pB);
    const g = new THREE.CylinderGeometry(rB, rA, len, seg, 3);
    const mid = pA.clone().add(pB).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
    const m = M4().compose(mid, q, new THREE.Vector3(1, 1, 1));
    add(g, color, segWeights(bA, bB, pA, pB, true, true, parentBone), m);
    // joint ball
    add(new THREE.SphereGeometry(rA, 8, 6), color, rigid(bA), trs([pA.x, pA.y, pA.z]));
  };
  const armC = C.arm || C.body, legC = C.leg || C.body;
  ['L', 'R'].forEach(s => {
    tube(BI['arm' + s], BI['fore' + s], P.armR, P.armR * 0.9, armC, BI.chest);
    tube(BI['fore' + s], BI['hand' + s], P.armR * 0.9, P.armR * 0.8, C.fore || armC, BI['arm' + s]);
    const hp = wp[BI['hand' + s]];
    add(new THREE.SphereGeometry(P.handR, 10, 8), C.hand || C.skin, rigid(BI['hand' + s]), trs([hp.x, hp.y - P.handR * 0.6, hp.z]));
    tube(BI['thigh' + s], BI['shin' + s], P.legR, P.legR * 0.9, legC, BI.hips);
    tube(BI['shin' + s], BI['foot' + s], P.legR * 0.9, P.legR * 0.8, C.shin || legC, BI['thigh' + s]);
    const fp = wp[BI['foot' + s]], f = P.foot;
    add(new THREE.SphereGeometry(1, 10, 8), C.foot || 0x2b2433, rigid(BI['foot' + s]), trs([fp.x, fp.y - f[1] * 0.3, fp.z + f[2] * 0.3], null, f));
  });
  if (P.tail > 0) {
    const pA = wp[BI.tail], pB = wp[BI.tailTip];
    const g = new THREE.ConeGeometry(P.tail * 0.22, pA.distanceTo(pB) * 1.6, 8);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), pB.clone().sub(pA).normalize());
    const mid = pA.clone().lerp(pB, 0.75);
    add(g, C.tail || C.body, v => { const t = clamp((v.distanceTo(pA)) / (pA.distanceTo(pB) * 1.6), 0, 1); return [BI.tail, 1 - t, BI.tailTip, t]; },
      M4().compose(mid, q, new THREE.Vector3(1, 1, 1)));
  }
  // body extras
  (def.body || []).forEach(a => {
    const ch = wp[BI.chest], sp = wp[BI.spine], hp = wp[BI.hips];
    if (a.t === 'cape') add(new THREE.ConeGeometry(P.bodyW * 1.5, (wp[BI.neck].y - hp.y) * 1.5, 14, 4, true, Math.PI * 0.6, Math.PI * 0.8), a.c,
      v => { const t = clamp((wp[BI.neck].y - v.y) / ((wp[BI.neck].y - hp.y) * 1.5), 0, 1); return [BI.chest, 1 - t * 0.6, BI.hips, t * 0.6]; },
      trs([0, wp[BI.neck].y - (wp[BI.neck].y - hp.y) * 0.65, -P.bodyD * 0.4]));
    if (a.t === 'skirt') add(new THREE.CylinderGeometry(P.bodyW * 0.95, P.bodyW * (a.flare || 1.45), a.h || 0.25, 14, 2, true), a.c,
      v => [BI.hips, 1], trs([0, hp.y - (a.h || 0.25) * 0.4, 0], null, [1, 1, P.bodyD / P.bodyW * 1.1]));
    if (a.t === 'pack') { // lantern backpack (signature of the team)
      add(new THREE.BoxGeometry(P.bodyW * 1.1, P.torso * 0.55, P.bodyD * 0.8), a.c, rigid(BI.chest), trs([0, ch.y - 0.02, -P.bodyD - P.bodyD * 0.25]));
      add(new THREE.CylinderGeometry(P.bodyW * 0.32, P.bodyW * 0.32, P.torso * 0.4, 10), a.glow, rigid(BI.chest), trs([0, ch.y + P.torso * 0.32, -P.bodyD - P.bodyD * 0.3]));
      add(new THREE.ConeGeometry(P.bodyW * 0.42, P.torso * 0.18, 10), a.c, rigid(BI.chest), trs([0, ch.y + P.torso * 0.6, -P.bodyD - P.bodyD * 0.3]));
    }
    if (a.t === 'pads') [-1, 1].forEach(s => add(new THREE.SphereGeometry(P.armR * 2.1, 10, 8, 0, TAU, 0, Math.PI / 2), a.c, rigid(BI[s > 0 ? 'armL' : 'armR']),
      trs([s * P.shoulderW, wp[BI.armL].y + 0.02, 0], null, [1, 0.8, 1])));
    if (a.t === 'spikesBack') for (let i = 0; i < 4; i++) add(new THREE.ConeGeometry(P.bodyW * 0.18, P.bodyW * 0.6, 6), a.c,
      rigid(i < 2 ? BI.chest : BI.spine), trs([0, ch.y + 0.1 - i * P.torso * 0.22, -P.bodyD * 0.95], [-1.2, 0, 0]));
    if (a.t === 'ghostTail') add(new THREE.ConeGeometry(P.bodyW * 0.9, P.thigh * 2.2, 12, 1), a.c, rigid(BI.hips),
      trs([0, hp.y - P.thigh * 0.9, -0.05], [Math.PI + 0.25, 0, 0]));
    if (a.t === 'happi') { const top = wp[BI.neck].y, bot = hp.y - 0.12, h = top - bot;
      add(new THREE.CylinderGeometry(P.bodyW * P.belly * 1.12, P.bodyW * P.belly * 1.3, h, 14, 3, true, Math.PI * 0.12, Math.PI * 1.76), a.c,
        v => { const t = clamp((top - v.y) / h, 0, 1); return t < 0.5 ? [BI.chest, 1 - t, BI.spine, t] : [BI.spine, 1.5 - t, BI.hips, t - 0.5]; },
        trs([0, bot + h / 2, 0], null, [1, 1, P.bodyD / P.bodyW + 0.12]));
      if (a.trim) add(new THREE.TorusGeometry(P.bodyW * P.belly * 1.28, 0.025, 4, 18), a.trim, rigid(BI.hips), trs([0, bot + 0.01, 0], [Math.PI / 2, 0, 0], [1, P.bodyD / P.bodyW + 0.12, 1])); }
    if (a.t === 'hakama') add(new THREE.CylinderGeometry(P.bodyW * 1.0, P.bodyW * (a.flare || 1.9), a.h || (P.thigh + P.shin * 0.6), 16, 3, true), a.c,
      v => { const t = clamp((hp.y - v.y) / (a.h || (P.thigh + P.shin * 0.6)), 0, 1); return [BI.hips, 1 - t * 0.5, v.x > 0 ? BI.thighL : BI.thighR, t * 0.5]; },
      trs([0, hp.y - (a.h || (P.thigh + P.shin * 0.6)) * 0.45, 0], null, [1, 1, P.bodyD / P.bodyW * 1.15]));
    if (a.t === 'obiBow') { [-1, 1].forEach(s => add(new THREE.SphereGeometry(P.bodyW * 0.38, 8, 6), a.c, rigid(BI.spine), trs([s * P.bodyW * 0.35, sp.y - 0.03, -P.bodyD * 1.05], null, [1.2, 0.8, 0.45])));
      add(new THREE.SphereGeometry(P.bodyW * 0.18, 6, 5), a.c, rigid(BI.spine), trs([0, sp.y - 0.03, -P.bodyD * 1.15])); }
    if (a.t === 'tiger') { add(new THREE.CylinderGeometry(P.bodyW * 1.02, P.bodyW * 1.18, 0.22, 14, 1, true), 0xe8b030, rigid(BI.hips), trs([0, hp.y - 0.06, 0], null, [1, 1, P.bodyD / P.bodyW * 1.1]));
      for (let i = 0; i < 6; i++) { const ang = i / 6 * TAU; add(new THREE.BoxGeometry(0.03, 0.18, 0.02), 0x1a1410, rigid(BI.hips), trs([Math.sin(ang) * P.bodyW * 1.12, hp.y - 0.06, Math.cos(ang) * P.bodyD * 1.18], [0, ang, 0.3])); } }
    if (a.t === 'tasuki') [-1, 1].forEach(s => add(new THREE.BoxGeometry(0.05, (wp[BI.neck].y - sp.y) * 2.3, P.bodyD * 2.2), a.c, v => [BI.chest, 0.6, BI.spine, 0.4], trs([0, sp.y + 0.08, 0], [0, 0, s * 0.55])));
    if (a.t === 'belly') add(new THREE.SphereGeometry(P.bodyW * 0.7, 12, 8), a.c, v => [BI.spine, 0.6, BI.hips, 0.4],
      trs([0, sp.y - 0.03, P.bodyD * 0.55], null, [1, 1.1, 0.5]));
  });

  const geo = mergeGeos(parts);
  // bones
  const bones = BONES.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
  BONES.forEach(([, parent], i) => { bones[i].position.set(...offs[i]); if (parent >= 0) bones[parent].add(bones[i]); });
  const skeleton = new THREE.Skeleton(bones);
  const mat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient() });
  mat.emissive = new THREE.Color(0x000000);
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.add(bones[0]);
  mesh.bind(skeleton);
  mesh.frustumCulled = false;
  const outline = new THREE.SkinnedMesh(geo, outlineMaterial(def.outline || 0.018));
  outline.bind(skeleton, mesh.bindMatrix);
  outline.frustumCulled = false;
  const group = new THREE.Group();
  group.add(mesh); group.add(outline);
  const scale = def.scale || 1;
  group.scale.setScalar(scale);

  // props attached to bones (weapons etc.)
  const B = {}; bones.forEach(b => B[b.name] = b);
  (def.props || []).forEach(pr => {
    const obj = makeProp(pr, P);
    if (obj) B[pr.bone].add(obj);
  });
  return { group, mesh, outline, bones: B, P, mat, height: (wp[BI.head].y + P.headR * 1.8) * scale };
}

const _propMats = {};
function propMat(color, glow) {
  const k = color + (glow ? 'g' : '');
  if (!_propMats[k]) _propMats[k] = glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
  return _propMats[k];
}
function makeProp(pr, P) {
  const g = new THREE.Group();
  const y = -P.handR * 0.6;
  if (pr.t === 'blade') { // lantern-staff blade (attacker)
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.35, 6), propMat(0x4a2d1e)); h.position.y = 0;
    const gd = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), propMat(0xffc94a));
    gd.position.y = 0.16;
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.75, 0.025), propMat(0xfff1d6, true)); bl.position.y = 0.55;
    g.add(h, gd, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'shield') {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.07, 8), propMat(0x5a7db8));
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 8), propMat(0xe8c15a));
    const st = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), propMat(0xffe7a0, true));
    st.position.y = 0.05; r.rotation.x = Math.PI / 2;
    g.add(s, r, st); g.rotation.z = Math.PI / 2; g.position.set(0.1, y, 0.06);
  }
  if (pr.t === 'hammer') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 6), propMat(0x5a3b26));
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.22), propMat(0x8b8f9c));
    hd.position.y = 0.4; h.position.y = 0.05;
    g.add(h, hd); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'wand') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.7, 6), propMat(0xe9e2c7));
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), propMat(pr.c || 0x8dffb5, true));
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.18, 4), propMat(0x3fae6a));
    orb.position.y = 0.4; leaf.position.set(0.08, 0.32, 0); leaf.rotation.z = -0.8; h.position.y = 0.05;
    g.add(h, orb, leaf); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'bow') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.025, 6, 16, Math.PI * 1.1), propMat(0x7a4fd0));
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.66, 3), propMat(0xfff6c8, true));
    arc.rotation.z = Math.PI / 2 - Math.PI * 0.55; str.position.x = -0.02;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), propMat(0xb9a4ff, true)); gem.position.x = 0.38;
    g.add(arc, str, gem); g.rotation.y = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'katana') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.26, 6), propMat(0x2a1a14));
    const tsuba = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.025, 10), propMat(0xd9b44a)); tsuba.position.y = 0.14;
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.8, 0.018), propMat(0xf2f6ff, true)); bl.position.y = 0.55; bl.rotation.z = 0.04;
    g.add(h, tsuba, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'taiko') {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.16, 14), propMat(0x8a3a1e));
    const f = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.17, 14), propMat(0xf0e2c0)); 
    const tomoe = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.03, 5, 12, Math.PI * 1.4), propMat(0x1b1612)); tomoe.rotation.x = Math.PI / 2; tomoe.position.y = 0.09;
    g.add(s, f, tomoe); g.rotation.z = Math.PI / 2; g.position.set(0.1, y, 0.06);
  }
  if (pr.t === 'kine') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.85, 6), propMat(0x7a5230));
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.42, 10), propMat(0xa8743e)); hd.rotation.z = Math.PI / 2; hd.position.y = 0.45;
    g.add(h, hd); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'gohei') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.7, 6), propMat(0xd9c49a)); h.position.y = 0.05;
    g.add(h);
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.01), propMat(0xffffff, true)); p.position.set(i % 2 ? 0.05 : -0.05, 0.38 - i * 0.07, 0); p.rotation.z = i % 2 ? -0.5 : 0.5; g.add(p); }
    g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'yumi') {
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.022, 5, 18, Math.PI * 0.8), propMat(0x5a3218));
    arc.rotation.z = Math.PI / 2 - Math.PI * 0.4; arc.position.y = 0.12;
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1.0, 3), propMat(0xfff6c8, true)); str.position.set(-0.17, 0.12, 0);
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 6), propMat(0xc8361e)); grip.position.set(0.38, 0, 0);
    g.add(arc, str, grip); g.rotation.y = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'fan') {
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshToonMaterial({ color: pr.c || 0xdff4ff, side: THREE.DoubleSide, gradientMap: toonGradient() }));
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.1, 8, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: 0x6aaee8, side: THREE.DoubleSide })); d.position.z = 0.002; d.position.y = 0.16;
    g.add(f, d); g.rotation.x = -0.3; g.position.set(0, y - 0.05, 0.08);
  }
  if (pr.t === 'kanabo') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.05, 1.0, 8), propMat(0x2b2433)); h.position.y = 0.45;
    g.add(h);
    for (let i = 0; i < 10; i++) { const s = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.07, 4), propMat(0xd9c49a)); const ang = i * 2.4; s.position.set(Math.sin(ang) * 0.1, 0.35 + (i % 5) * 0.13, Math.cos(ang) * 0.1); s.rotation.set(Math.cos(ang) * 1.5, 0, -Math.sin(ang) * 1.5); g.add(s); }
    g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'ofuda') {
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.3), new THREE.MeshBasicMaterial({ color: 0xf6efd8, side: THREE.DoubleSide }));
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.2), new THREE.MeshBasicMaterial({ color: 0xc8361e, side: THREE.DoubleSide })); mark.position.z = 0.002; o.add(mark);
      const ang = i / 3 * TAU; o.position.set(Math.sin(ang) * 0.55, 0.3 + i * 0.12, Math.cos(ang) * 0.55); o.rotation.y = ang; g.add(o); }
    g.userData.spin = true; g.position.y = 0.3;
  }
  if (pr.t === 'dagger') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.16, 6), propMat(0x2b1d14));
    const bl = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.42, 4), propMat(0xcff6ff, true)); bl.position.y = 0.28;
    g.add(h, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'fist') {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8), propMat(0xb8652a));
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.04, 6, 12), propMat(0xe8c15a)); band.rotation.x = Math.PI / 2; band.position.y = 0.1;
    f.scale.set(1, 0.95, 1.1); g.add(f, band); g.position.set(0, y - 0.04, 0.02);
  }
  if (pr.t === 'bell') {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.5, 6), propMat(0xffe6f2));
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8, 0, TAU, 0, Math.PI * 0.6), propMat(0xffd34a));
    const c = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), propMat(0xfff4b0, true));
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.02, 5, 10), propMat(0xe86aa8));
    h.position.y = 0.05; b.position.y = 0.42; b.rotation.x = Math.PI; c.position.y = 0.32; rib.position.y = 0.3;
    g.add(h, b, c, rib); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'claw') {
    for (let i = -1; i <= 1; i++) { const c = new THREE.Mesh(new THREE.ConeGeometry(0.05 * pr.s, 0.3 * pr.s, 5), propMat(pr.c || 0xe8e0ff));
      c.position.set(i * 0.07 * pr.s, y - 0.15 * pr.s, 0.05); c.rotation.x = Math.PI; g.add(c); }
  }
  if (pr.t === 'flame') {
    const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12 * (pr.s || 1), 0), propMat(pr.c || 0xb78cff, true));
    f.position.y = y - 0.05; g.add(f); g.userData.spin = true;
  }
  return g;
}

// ---------- animation: keyframed poses on the shared bones ----------
// pose: { bone: [rx, ry, rz] }, plus special keys: rootY (height offset), rootRX (body pitch), rootRY (spin)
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
const ANIM_BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR', 'tail', 'tailTip'];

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
    this.t = Math.random() * 10; this.speed = 0; this.action = null; this.at = 0; this.aw = 0;
    this.loopAction = null; this.lw = 0; this.pose = {};
    this.baseHipsY = model.bones.hips.position.y;
  }
  play(name, speedMul = 1) { const a = ANIMS[name]; if (!a) return; this.action = a; this.at = 0; this.aw = 1; this.aspeed = speedMul; this.aname = name; this.seq = (this.seq || 0) + 1; }
  setLoop(name) { this.loopAction = name ? ANIMS[name] : null; this.loopName = name; if (name) this.lt = 0; }
  update(dt, speed) {
    this.t += dt;
    this.speed = lerp(this.speed, speed, clamp(dt * 10, 0, 1));
    const P = this.pose; for (const k in P) delete P[k];
    const run = clamp(this.speed / 5, 0, 1), t = this.t;
    const ghost = this.style === 'ghost', heavy = this.style === 'heavy';
    // locomotion
    const fr = (heavy ? 7 : 11) * (0.6 + run * 0.6);
    const s = Math.sin(t * fr), c = Math.cos(t * fr);
    const sw = ghost ? 0.25 * run : (heavy ? 0.6 : 0.95) * run;
    const idle = Math.sin(t * 2.2);
    P.thighL = [-s * sw, 0, 0.03]; P.thighR = [s * sw, 0, -0.03];
    P.shinL = [Math.max(0, c) * sw * 1.2, 0, 0]; P.shinR = [Math.max(0, -c) * sw * 1.2, 0, 0];
    P.armL = [s * sw * 0.9, 0, 0.12 + (1 - run) * 0.05 * idle]; P.armR = [-s * sw * 0.9, 0, -0.12 - (1 - run) * 0.05 * idle];
    P.foreL = [-0.3 - run * 0.5, 0, 0]; P.foreR = [-0.3 - run * 0.5, 0, 0];
    P.chest = [0.06 * idle * (1 - run) + run * 0.12, 0, 0]; P.spine = [run * 0.08, -s * 0.12 * run, 0];
    P.head = [-0.04 * idle, 0, 0];
    P.tail = [0.3 + 0.2 * Math.sin(t * 3), Math.sin(t * 4) * 0.5, 0]; P.tailTip = [0.3, Math.sin(t * 4 + 1) * 0.4, 0];
    P.rootY = Math.abs(s) * 0.08 * run + idle * 0.012 + (ghost ? 0.12 + Math.sin(t * 2.6) * 0.07 : 0);
    P.rootRX = run * (ghost ? 0.3 : 0.12); P.rootRY = 0;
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
    for (const name of ANIM_BONES) { const r = P[name]; const b = B[name]; if (r) b.rotation.set(r[0], r[1], r[2]); else b.rotation.set(0, 0, 0); }
    B.hips.position.y = this.baseHipsY + (P.rootY || 0);
    B.root.rotation.set(P.rootRX || 0, P.rootRY || 0, 0);
    // pivot the body pitch around the hips so rolls look right
    if (P.rootRX) {
      const h = this.baseHipsY * 0.6;
      B.root.position.set(0, h - h * Math.cos(P.rootRX), -h * Math.sin(P.rootRX));
    } else B.root.position.set(0, 0, 0);
  }
}

// ===== character designs (all original) — every one reuses the same skeleton =====
const PACK = { t: 'pack', c: 0x6b4a2f, glow: 0xffd77a };
const MODELS = {
  // ----- heroes: a night-watch troupe in festival and travel clothes -----
  akari: { // attacker: vermilion happi coat, headband, lantern-lit blade
    colors: { body: 0xc8361e, skin: 0xffdcc0, arm: 0xc8361e, fore: 0xffdcc0, leg: 0x23253a, shin: 0xf0e8d8, foot: 0xb88a4a, belt: 0x1b1612, hand: 0xffdcc0 },
    head: [{ t: 'cap', c: 0x1b1612, cover: 0.55, s: 1.08 }, { t: 'spikes', c: 0x1b1612, n: 5 }, { t: 'bangs', c: 0x1b1612 }, { t: 'hachimaki', c: 0xf6f1e6 }, { t: 'blush', c: 0xff9a8a }],
    body: [PACK, { t: 'happi', c: 0xc8361e, trim: 0xf6f1e6 }],
    eyes: { n: 2, y: -0.05, x: 0.36, size: 0.18, color: 0x5a1a0e },
    props: [{ bone: 'handR', t: 'katana' }],
  },
  iwao: { // tank: indigo armour, horned crest, drum shield and mallet
    P: { bodyW: 0.3, bodyD: 0.22, shoulderW: 0.3, armR: 0.09, legR: 0.1, handR: 0.11, thigh: 0.28, shin: 0.26, torso: 0.5, headR: 0.34, belly: 1.05, foot: [0.14, 0.09, 0.23] },
    colors: { body: 0x2f3f62, skin: 0xf1c7a3, arm: 0x2f3f62, fore: 0x7a5230, leg: 0x2a2433, shin: 0x7a5230, foot: 0x2b2a33, belt: 0xd9b44a, hand: 0x7a5230 },
    head: [{ t: 'helmet', c: 0x2f3f62, c2: 0xd9b44a }, { t: 'crest', c: 0xd9b44a }, { t: 'mouth', c: 0x7a3b2e, w: 0.16, h: 0.3 }],
    body: [PACK, { t: 'pads', c: 0x2f3f62 }, { t: 'hakama', c: 0x4a3a2a, flare: 1.5, h: 0.32 }],
    eyes: { n: 2, y: -0.1, x: 0.34, size: 0.15, color: 0x1d2a44 },
    props: [{ bone: 'handL', t: 'taiko' }, { bone: 'handR', t: 'kine' }],
  },
  mint: { // healer: white top, green hakama, paper-streamer wand
    P: { bodyW: 0.2, bodyD: 0.16, headR: 0.37, thigh: 0.28, shin: 0.27 },
    colors: { body: 0xf6f1e6, skin: 0xffe3cc, arm: 0xf6f1e6, fore: 0xffe3cc, leg: 0x2f7a4f, shin: 0xf6f1e6, foot: 0x8a5a2e, hand: 0xffe3cc },
    head: [{ t: 'cap', c: 0x1b1612, cover: 0.62, s: 1.1 }, { t: 'bangs', c: 0x1b1612 }, { t: 'longhair', c: 0x1b1612, h: 1.9 }, { t: 'hachimaki', c: 0x3fae6a }, { t: 'blush', c: 0xffa3b1 }],
    body: [PACK, { t: 'hakama', c: 0x2f7a4f }],
    eyes: { n: 2, y: -0.06, x: 0.35, size: 0.19, color: 0x1f4b2d, tall: 1.35 },
    props: [{ bone: 'handR', t: 'gohei' }],
  },
  sora: { // ranger: wide straw hat, dusk-purple haori, longbow
    P: { bodyW: 0.2, bodyD: 0.16, thigh: 0.33, shin: 0.31, torso: 0.44, headR: 0.34, shoulderW: 0.21 },
    colors: { body: 0x4a3270, skin: 0xf6d1b5, arm: 0x4a3270, fore: 0xf6d1b5, leg: 0x232036, shin: 0xf0e8d8, foot: 0xb88a4a, belt: 0xd9b44a, hand: 0xf6d1b5 },
    head: [{ t: 'cap', c: 0xdfe6f5, cover: 0.55, s: 1.07 }, { t: 'spikes', c: 0xdfe6f5, n: 3 }, { t: 'kasa', c: 0xc9a86a }, { t: 'blush', c: 0xf7a3a3 }],
    body: [PACK, { t: 'happi', c: 0x2a2440, trim: 0xd9b44a }],
    eyes: { n: 2, y: -0.06, x: 0.34, size: 0.16, color: 0x3a2270 },
    props: [{ bone: 'handL', t: 'yumi' }],
  },
  hayate: { // swift attacker: dark teal garb, red scarf, fox mask worn to the side
    P: { bodyW: 0.19, bodyD: 0.15, thigh: 0.32, shin: 0.3, headR: 0.34, armR: 0.058, legR: 0.07 },
    colors: { body: 0x1f4a4a, skin: 0xf3cfb0, arm: 0x1a2f36, fore: 0x1a2f36, leg: 0x1a2f36, shin: 0x1a2f36, foot: 0x111820, belt: 0xd9b44a, hand: 0x1a2f36 },
    head: [{ t: 'cap', c: 0xe9f1f2, cover: 0.55, s: 1.08 }, { t: 'spikes', c: 0xe9f1f2, n: 4 }, { t: 'scarf', c: 0xc8361e }, { t: 'foxmask' }],
    body: [PACK],
    eyes: { n: 2, y: -0.05, x: 0.35, size: 0.15, color: 0x1f5f5a, tall: 1.0 },
    props: [{ bone: 'handR', t: 'dagger' }, { bone: 'handL', t: 'dagger' }],
  },
  gou: { // grappler tank: festival bearer coat, cross sash, big gauntlets
    P: { bodyW: 0.31, bodyD: 0.23, shoulderW: 0.31, armR: 0.1, legR: 0.1, handR: 0.15, thigh: 0.27, shin: 0.25, torso: 0.5, headR: 0.33, belly: 1.08, foot: [0.14, 0.09, 0.22] },
    colors: { body: 0xe0a77c, skin: 0xe0a77c, arm: 0xe0a77c, fore: 0xe0a77c, leg: 0x23253a, shin: 0x23253a, foot: 0xb88a4a, belt: 0xf6f1e6, hand: 0x6b4a2f },
    head: [{ t: 'cap', c: 0x2b1d14, cover: 0.4, s: 1.05 }, { t: 'spikes', c: 0x2b1d14, n: 3 }, { t: 'hachimaki', c: 0xd98a2a }, { t: 'mouth', c: 0x7a3b2e, w: 0.2, h: 0.35 }],
    body: [PACK, { t: 'happi', c: 0xd98a2a, trim: 0x23253a }, { t: 'tasuki', c: 0xf6f1e6 }],
    eyes: { n: 2, y: -0.08, x: 0.34, size: 0.14, color: 0x3b2410 },
    props: [{ bone: 'handR', t: 'fist' }, { bone: 'handL', t: 'fist' }],
  },
  lulu: { // healer: fox-eared girl in a pink kimono with a big obi bow and a bell
    P: { bodyW: 0.19, bodyD: 0.16, headR: 0.38, thigh: 0.27, shin: 0.26 },
    colors: { body: 0xe07aa8, skin: 0xffe6d6, arm: 0xe07aa8, fore: 0xffe6d6, leg: 0xe07aa8, shin: 0xffe6d6, foot: 0x8a2a4a, hand: 0xffe6d6, belt: 0xf2c84a },
    head: [{ t: 'cap', c: 0xf0e2c0, cover: 0.62, s: 1.1 }, { t: 'bangs', c: 0xf0e2c0 }, { t: 'ears', c: 0xf0e2c0 }, { t: 'blush', c: 0xff8fb8 }],
    body: [PACK, { t: 'hakama', c: 0xe07aa8, flare: 1.5, h: 0.42 }, { t: 'obiBow', c: 0xf2c84a }],
    eyes: { n: 2, y: -0.06, x: 0.35, size: 0.19, color: 0x7a2f4b, tall: 1.35 },
    props: [{ bone: 'handR', t: 'bell' }],
  },
  yuki: { // snow ranger: white kimono, pale blue sash, snow-pattern fan
    P: { bodyW: 0.2, bodyD: 0.16, thigh: 0.31, shin: 0.3, headR: 0.35 },
    colors: { body: 0xf4f8ff, skin: 0xfbe3d4, arm: 0xf4f8ff, fore: 0xfbe3d4, leg: 0xdfeeff, shin: 0xfbe3d4, foot: 0x6aaee8, belt: 0x6aaee8, hand: 0xfbe3d4 },
    head: [{ t: 'cap', c: 0xe8f4ff, cover: 0.6, s: 1.09 }, { t: 'bangs', c: 0xe8f4ff }, { t: 'longhair', c: 0xe8f4ff, h: 2.0 }, { t: 'blush', c: 0xffb0c0 }],
    body: [PACK, { t: 'hakama', c: 0xdfeeff, flare: 1.6, h: 0.45 }, { t: 'obiBow', c: 0x6aaee8 }],
    eyes: { n: 2, y: -0.06, x: 0.35, size: 0.17, color: 0x2a6fb0 },
    props: [{ bone: 'handR', t: 'fan', c: 0xdff4ff }],
  },
  // ----- yokai of the night town (all original designs) -----
  kemurin: { // paper-lantern ghost (shown as "ボンボリ")
    P: { thigh: 0.14, shin: 0.12, torso: 0.22, headR: 0.5, bodyW: 0.2, bodyD: 0.18, upper: 0.15, fore: 0.13, armR: 0.045, legR: 0.06, handR: 0.07, shoulderW: 0.17, foot: [0.08, 0.05, 0.12] },
    colors: { body: 0x3a2a1c, skin: 0xf2c06a, arm: 0x3a2a1c, leg: 0x3a2a1c, foot: 0x2b1d14, hand: 0xf2c06a },
    headScale: [0.95, 1.15, 0.95],
    head: [{ t: 'rings', c: 0x2a1a10 }, { t: 'lidcaps', c: 0x2a1a10 }, { t: 'mouth', c: 0x5a1a10, w: 0.42, h: 0.4, y: 0.4 }, { t: 'tongue', l: 0.7, y: 0.5 }],
    eyes: { n: 1, y: 0.18, x: 0, size: 0.3, color: 0x1b1612, white: 0xfff8e0 },
    props: [{ bone: 'handR', t: 'claw', s: 0.7, c: 0x2a1a10 }, { bone: 'handL', t: 'claw', s: 0.7, c: 0x2a1a10 }],
  },
  hitotsume: { // one-eyed old-umbrella ghost (shown as "ヒトツガサ")
    P: { thigh: 0.22, shin: 0.2, torso: 0.3, headR: 0.32, bodyW: 0.16, bodyD: 0.15, upper: 0.18, fore: 0.16, armR: 0.04, legR: 0.045, handR: 0.06, shoulderW: 0.17, hipW: 0.03, foot: [0.07, 0.06, 0.13] },
    colors: { body: 0x7a2a3e, skin: 0x8c3048, arm: 0x5a3a2a, leg: 0x5a3a2a, foot: 0x3a2a1c, hand: 0x5a3a2a },
    head: [{ t: 'canopy', c: 0x8c3048, c2: 0x3a2a1c }, { t: 'mouth', c: 0x2a0a14, w: 0.4, h: 0.3, y: 0.42 }, { t: 'tongue', l: 0.9, y: 0.48 }],
    eyes: { n: 1, y: 0.08, x: 0, size: 0.45, color: 0xd6a020, white: 0xfffbe8, tall: 1.0 },
    props: [{ bone: 'handR', t: 'flame', c: 0x7affd0 }],
    style: 'ghost',
  },
  dossun: { // red oni with an iron club (shown as "ドンガラ")
    P: { thigh: 0.24, shin: 0.22, torso: 0.62, headR: 0.3, bodyW: 0.42, bodyD: 0.34, upper: 0.34, fore: 0.32, armR: 0.13, legR: 0.13, handR: 0.17, shoulderW: 0.42, hipW: 0.16, belly: 1.05, foot: [0.16, 0.1, 0.24] },
    colors: { body: 0xb8382a, skin: 0xc8452e, arm: 0xb8382a, fore: 0xc8452e, leg: 0xb8382a, foot: 0x3a1a10, hand: 0xc8452e, belt: 0x1a1410 },
    head: [{ t: 'cap', c: 0x1a1410, cover: 0.4, s: 1.06 }, { t: 'horns', c: 0xf0e6c8, w: 0.18, h: 0.85, x: 0.35, y: 0.85, ang: 0.25 }, { t: 'mouth', c: 0x2a0a08, w: 0.36, h: 0.35, y: 0.38 }, { t: 'fangs' }],
    body: [{ t: 'tiger' }, { t: 'belly', c: 0xd8664a }],
    eyes: { n: 2, y: 0.05, x: 0.35, size: 0.14, color: 0x1a1410, white: 0xffe082 },
    props: [{ bone: 'handR', t: 'kanabo' }],
    scale: 1.55,
    style: 'heavy',
  },
  kage: { // ink-shadow double the boss conjures
    P: { thigh: 0.28, shin: 0.26, torso: 0.62, headR: 0.36, bodyW: 0.36, bodyD: 0.28, upper: 0.38, fore: 0.36, armR: 0.11, legR: 0.12, handR: 0.15, shoulderW: 0.38, hipW: 0.15, foot: [0.14, 0.09, 0.24] },
    colors: { body: 0x0e0a12, skin: 0x1a1420, arm: 0x0e0a12, fore: 0x1a1420, leg: 0x0e0a12, foot: 0x08060e, hand: 0x1a1420 },
    head: [{ t: 'horns', c: 0x3a3048, w: 0.14, h: 0.9, x: 0.5, y: 0.7, ang: 0.5 }, { t: 'longhair', c: 0x08060e, h: 2.2 }, { t: 'mouth', c: 0xc8361e, w: 0.4, h: 0.3, y: 0.42 }],
    body: [{ t: 'cape', c: 0x1a1420 }],
    eyes: { n: 2, y: 0.0, x: 0.38, size: 0.17, color: 0xc8361e, white: 0x2a0a10 },
    props: [{ bone: 'handR', t: 'claw', s: 1.4, c: 0xc8361e }, { bone: 'handL', t: 'claw', s: 1.4, c: 0xc8361e }],
    scale: 2.0, outline: 0.014, style: 'heavy',
  },
  kurayami: { // boss: the Shadow Lord of the night town, pale masked face and floating talismans
    P: { thigh: 0.28, shin: 0.26, torso: 0.62, headR: 0.36, bodyW: 0.36, bodyD: 0.28, upper: 0.38, fore: 0.36, armR: 0.11, legR: 0.12, handR: 0.15, shoulderW: 0.38, hipW: 0.15, foot: [0.14, 0.09, 0.24] },
    colors: { body: 0x231a3a, skin: 0xeee6d2, arm: 0x231a3a, fore: 0x3a2a5a, leg: 0x1a1428, foot: 0x120d20, hand: 0x3a2a5a, belt: 0xd9b44a },
    head: [{ t: 'longhair', c: 0x0c0a14, h: 2.6 }, { t: 'horns', c: 0xd9b44a, w: 0.14, h: 1.0, x: 0.45, y: 0.8, ang: 0.35 }, { t: 'mouth', c: 0x8a1020, w: 0.4, h: 0.28, y: 0.42 }, { t: 'fangs' }],
    body: [{ t: 'cape', c: 0x4a1a3a }, { t: 'pads', c: 0xd9b44a }, { t: 'hakama', c: 0x231a3a, flare: 1.6 }],
    eyes: { n: 4, y: 0.0, x: 0.38, size: 0.15, color: 0xc8361e, white: 0xfff0c0 },
    props: [{ bone: 'handR', t: 'claw', s: 1.4, c: 0xd9b44a }, { bone: 'handL', t: 'claw', s: 1.4, c: 0xd9b44a }, { bone: 'head', t: 'ofuda' }],
    scale: 3.0, outline: 0.012, style: 'heavy',
  },
};

// gameplay definitions
const HEROES = {
  akari: { name: 'アカリ', skillDesc: '前へ一気に突っこんで斬る', specialDesc: '回転斬りで周りの敵をまとめて斬る', role: 'アタッカー', color: '#e8553c', hp: 950, atk: 62, spd: 6.4, radius: 0.45,
    desc: '近距離の連続斬り。とっしんで一気に間合いを詰める。', skill: 'ほむら突き', special: 'ぐれんつむじ', skillCd: 5, rangeAI: 2.0, ai: 'melee' },
  iwao: { name: 'イワオ', skillDesc: '敵を引きつけ、受けるダメージを大きく減らす', specialDesc: '地面をゆらして敵を気絶させ、仲間に守りの壁を張る', role: 'タンク', color: '#4f6fa8', hp: 1900, atk: 44, spd: 5.4, radius: 0.55,
    desc: '敵を引きつけて仲間を守る。かまえ中は受けるダメージが大きく減る。', skill: 'どっしりかまえ', special: 'だいちゆらし', skillCd: 12, rangeAI: 2.2, ai: 'tank' },
  mint: { name: 'ミント', skillDesc: '立っている場所に回復の輪を出す', specialDesc: '全員を大きく回復し、倒れた仲間を起こす', role: 'ヒーラー', color: '#3fae6a', hp: 1050, atk: 38, spd: 6.0, radius: 0.45,
    desc: '光の玉で攻撃し、回復の輪で仲間を立て直す。倒れた仲間の救助が得意。', skill: 'みどりのわ', special: 'ひだまりのいのり', skillCd: 13, rangeAI: 7.5, ai: 'healer' },
  sora: { name: 'ソラ', skillDesc: '一直線の敵をまとめて射ぬく', specialDesc: '敵の群れに光の矢を降らせる', role: 'レンジャー', color: '#6a4fc4', hp: 880, atk: 46, spd: 6.2, radius: 0.45,
    desc: '遠くから素早く射つ。つらぬき矢は一直線の敵をまとめて射ぬく。', skill: 'つらぬき矢', special: 'ほしふりの雨', skillCd: 6, rangeAI: 9.5, ai: 'ranged' },
  hayate: { name: 'ハヤテ', skillDesc: '敵の背後に回りこんで大きく斬る', specialDesc: '敵から敵へ飛びまわって斬りまくる', role: 'アタッカー', color: '#2f9c9a', hp: 880, atk: 56, spd: 7.0, radius: 0.43,
    desc: '目にも止まらぬ二刀流。影ぬいで敵の背後へ回りこむ。', skill: '影ぬい', special: 'せんぷうらんぶ', skillCd: 6, rangeAI: 1.9, ai: 'melee' },
  gou: { name: 'ゴウ', skillDesc: '体当たりで敵をはね飛ばし、引きつける', specialDesc: '飛びこんで地面ごと敵を砕き、気絶させる', role: 'タンク', color: '#c2702e', hp: 2000, atk: 48, spd: 5.2, radius: 0.58,
    desc: '大きなこぶしで殴りこむ。ぶちかましで敵をはね飛ばして引きつける。', skill: 'ぶちかまし', special: 'いわくだき', skillCd: 10, rangeAI: 2.2, ai: 'tank' },
  lulu: { name: 'ルル', skillDesc: '仲間全員にバリアを張る', specialDesc: '敵を眠らせ、仲間全員を回復する', role: 'ヒーラー', color: '#e86aa8', hp: 1000, atk: 36, spd: 6.0, radius: 0.45,
    desc: '鈴の音で攻撃と回復。まもりの鈴で仲間全員にバリアを張る。', skill: 'まもりの鈴', special: 'ねむりの音色', skillCd: 12, rangeAI: 5.0, ai: 'healer' },
  yuki: { name: 'ユキ', skillDesc: '敵の足元を凍らせて動きをにぶくする', specialDesc: '大きな吹雪で敵をまとめて凍えさせる', role: 'レンジャー', color: '#4f9fe0', hp: 900, atk: 44, spd: 6.0, radius: 0.45,
    desc: '雪玉で敵をまとめて凍えさせる。こおりの床で足止めが得意。', skill: 'こおりの床', special: 'ふぶき', skillCd: 9, rangeAI: 8.5, ai: 'ranged' },
};
const HERO_ORDER = ['akari', 'iwao', 'mint', 'sora', 'hayate', 'gou', 'lulu', 'yuki'];
const DEFAULT_PARTY = ['akari', 'iwao', 'mint', 'sora'];
const ENEMIES = {
  kemurin: { name: 'ボンボリ', hp: 680, atk: 70, spd: 3.8, radius: 0.5, range: 1.6, windup: 0.6, cd: 1.8, gauge: 5 },
  hitotsume: { name: 'ヒトツガサ', hp: 760, atk: 80, spd: 3.0, radius: 0.5, range: 9, windup: 0.8, cd: 2.6, gauge: 6, ranged: true },
  dossun: { name: 'ドンガラ', hp: 4300, atk: 150, spd: 2.8, radius: 1.0, range: 3.0, windup: 1.1, cd: 3.0, gauge: 20, armor: true },
  kage: { name: 'カゲ武者', hp: 2600, atk: 150, spd: 4.5, radius: 1.2, range: 3, windup: 1.0, cd: 2, gauge: 10, armor: true },
  kurayami: { name: 'クラヤミ大王', hp: 62000, atk: 190, spd: 3.2, radius: 1.8, range: 4.5, windup: 1.0, cd: 1.6, gauge: 0, armor: true, boss: true },
};

// ===== materials & equipment (crafted from what you collect) =====
const MATS = {
  cloth: { name: 'おばけ布', desc: '雑魚おばけが落とす' },
  fang: { name: 'ドンガラの牙', desc: 'ドンガラが落とす' },
  crystal: { name: 'ヤミの結晶', desc: 'クラヤミ大王が落とす' },
  horn: { name: '大王の角', desc: 'クラヤミ大王がまれに落とす' },
  gold: { name: '金のランタン片', desc: 'Sランクでもらえる' },
};
const MAT_ORDER = ['cloth', 'fang', 'crystal', 'horn', 'gold'];
const GEAR = {
  // weapons
  w_glow: { slot: 'w', name: '夜光のつるぎ', fx: { atk: 0.12 }, cost: { crystal: 2, fang: 1 }, text: '攻撃 +12%' },
  w_moon: { slot: 'w', name: '月影の刃', fx: { atk: 0.18, crit: 0.06 }, cost: { crystal: 4, horn: 1 }, text: '攻撃 +18%・会心 +6%' },
  w_king: { slot: 'w', name: '大王くだき', fx: { atk: 0.25, boss: 0.15 }, cost: { crystal: 6, horn: 2, gold: 1 }, text: '攻撃 +25%・ボスへのダメージ +15%' },
  w_wall: { slot: 'w', name: '鉄壁のうでわ', fx: { dr: 0.12, hp: 0.1 }, cost: { fang: 3, crystal: 2 }, text: '受けるダメージ -12%・体力 +10%' },
  w_heal: { slot: 'w', name: 'いやしの花かざり', fx: { heal: 0.3, cd: 0.1 }, cost: { cloth: 8, crystal: 2 }, text: '回復量 +30%・スキル待ち -10%' },
  // charms
  c_cloth: { slot: 'c', name: '布のお守り', fx: { hp: 0.12 }, cost: { cloth: 6 }, text: '体力 +12%' },
  c_fang: { slot: 'c', name: '牙のお守り', fx: { atk: 0.08 }, cost: { fang: 2, cloth: 4 }, text: '攻撃 +8%' },
  c_crystal: { slot: 'c', name: '結晶のお守り', fx: { cd: 0.18 }, cost: { crystal: 3, cloth: 4 }, text: 'スキル待ち -18%' },
  c_horn: { slot: 'c', name: '角のお守り', fx: { gauge: 0.3 }, cost: { horn: 1, crystal: 2 }, text: '必殺ゲージ +30%' },
  c_gold: { slot: 'c', name: '金のランタン', fx: { atk: 0.1, hp: 0.1, revive: 0.6 }, cost: { gold: 1, horn: 1, crystal: 3 }, text: '攻撃・体力 +10%・救助が速い' },
};
function gearMods(ids) {
  const m = { atk: 1, hp: 1, cd: 1, gauge: 1, heal: 1, dr: 0, crit: 0, boss: 1, revive: 1 };
  for (const id of ids || []) { const g = GEAR[id]; if (!g) continue; const f = g.fx;
    if (f.atk) m.atk += f.atk; if (f.hp) m.hp += f.hp; if (f.cd) m.cd -= f.cd; if (f.gauge) m.gauge += f.gauge; if (f.heal) m.heal += f.heal;
    if (f.dr) m.dr += f.dr; if (f.crit) m.crit += f.crit; if (f.boss) m.boss += f.boss; if (f.revive) m.revive += f.revive; }
  return m;
}

// ===== levels (saved per character on the device) =====
const MAX_LV = 30;
const xpNeed = lv => 80 + 40 * (lv - 1);
function levelFromXp(xp) { let lv = 1; xp = Math.max(0, xp | 0); while (lv < MAX_LV && xp >= xpNeed(lv)) { xp -= xpNeed(lv); lv++; } return { lv, into: xp, need: lv < MAX_LV ? xpNeed(lv) : 0 }; }
const levelHp = lv => 1 + 0.04 * (lv - 1), levelAtk = lv => 1 + 0.03 * (lv - 1);

const ROLE_SEAL = { 'アタッカー': ['攻', '#b8321c'], 'タンク': ['守', '#2f4f8f'], 'ヒーラー': ['癒', '#2f7a4f'], 'レンジャー': ['射', '#5a3a8a'] };

// ===== world: arena, lights, effects =====
const ARENA_R = 20;

function canvasTex(w, h, draw) {
  if (!HAS_DOM) return null;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
let GLOW_TEX = null;
function glowTex() {
  if (GLOW_TEX !== null) return GLOW_TEX;
  GLOW_TEX = canvasTex(64, 64, (g, w) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  return GLOW_TEX;
}

class World {
  constructor() {
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x141a33);
    s.fog = new THREE.Fog(0x161c36, 26, 62);
    s.add(new THREE.HemisphereLight(0xa8b0ff, 0x3a2a2a, 1.35));
    const moon = this.sun = new THREE.DirectionalLight(0xdfe4ff, 1.5); moon.position.set(-12, 22, 10); s.add(moon);
    const warm = new THREE.DirectionalLight(0xffb36b, 0.55); warm.position.set(10, 6, -12); s.add(warm);
    this.buildArena();
    this.fx = new FX(s);
  }
  buildArena() {
    const s = this.scene;
    const tileTex = canvasTex(512, 512, (g, w, h) => { // worn stone paving
      g.fillStyle = '#2c2a33'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const off = (y % 2) * 32, l = 30 + ((x * 7 + y * 13) % 6) * 3;
        g.fillStyle = `hsl(${30 + ((x + y) % 3) * 8},8%,${l}%)`;
        g.fillRect(x * 64 + 3 + off - (off && x === 7 ? 64 : 0), y * 64 + 3, 58, 58);
      }
    });
    if (tileTex) { tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping; tileTex.repeat.set(9, 9); }
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 1.5, 48), new THREE.MeshLambertMaterial({ color: tileTex ? 0xffffff : 0x4a4650, map: tileTex }));
    ground.rotation.x = -Math.PI / 2; s.add(ground);
    const outer = new THREE.Mesh(new THREE.RingGeometry(ARENA_R + 1.5, 70, 48), new THREE.MeshLambertMaterial({ color: 0x1e2620 }));
    outer.rotation.x = -Math.PI / 2; outer.position.y = -0.01; s.add(outer);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 1.5, 0.3, 6, 64), new THREE.MeshLambertMaterial({ color: 0x5a5560 }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.05; s.add(rim);
    // vermilion crest painted on the stones at the centre
    const emb = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.1, 40), new THREE.MeshBasicMaterial({ color: 0xc8361e, transparent: true, opacity: 0.55 }));
    emb.rotation.x = -Math.PI / 2; emb.position.y = 0.02; s.add(emb);
    for (let i = 0; i < 3; i++) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshBasicMaterial({ color: 0xc8361e, transparent: true, opacity: 0.45 }));
      const a = i / 3 * TAU; c.rotation.x = -Math.PI / 2; c.position.set(Math.sin(a) * 1.1, 0.021, Math.cos(a) * 1.1); s.add(c); }

    // wooden town houses: plaster walls, dark beams, tiled roofs, glowing paper windows
    const wallMat = new THREE.MeshLambertMaterial({ color: 0xcfc2a2 }), beamMat = new THREE.MeshLambertMaterial({ color: 0x3a2618 });
    const roofMat = new THREE.MeshLambertMaterial({ color: 0x3a4050 }), shoji = new THREE.MeshBasicMaterial({ color: 0xffd99a }), darkWin = new THREE.MeshBasicMaterial({ color: 0x2a2030 });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + 0.1, r = ARENA_R + 7 + (i % 3) * 2.5;
      const w = 5 + (i % 3), h = 3.6 + (i * 7 % 3) * 0.8, d = 5;
      const hg = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat); body.position.y = h / 2; hg.add(body);
      for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.25, h, 0.25), beamMat); b.position.set(x, h / 2, d / 2); hg.add(b); }
      const band = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.25, 0.2), beamMat); band.position.set(0, h * 0.55, d / 2 + 0.02); hg.add(band);
      const eave = new THREE.Mesh(new THREE.BoxGeometry(w + 1.2, 0.18, d + 1.2), roofMat); eave.position.y = h + 0.05; hg.add(eave);
      const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.2, Math.max(w, d) * 0.78, 2.0, 4), roofMat); roof.position.y = h + 1.1; roof.rotation.y = Math.PI / 4; hg.add(roof);
      const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.6, 1.2), i % 3 ? shoji : darkWin); win.position.set(0, h * 0.28, d / 2 + 0.01); hg.add(win);
      for (let k = 1; k < 4; k++) { const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 1.2), beamMat); bar.position.set((k / 4 - 0.5) * w * 0.6, h * 0.28, d / 2 + 0.02); hg.add(bar); }
      hg.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); hg.rotation.y = a + Math.PI; s.add(hg);
    }
    // a vermilion shrine gate on the far side of the plaza
    { const gate = new THREE.Group(), red = new THREE.MeshLambertMaterial({ color: 0xc8361e }), blk = new THREE.MeshLambertMaterial({ color: 0x1b1612 });
      for (const x of [-3, 3]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 6, 10), red); p.position.set(x, 3, 0); gate.add(p); }
      const top = new THREE.Mesh(new THREE.BoxGeometry(8.6, 0.5, 0.7), blk); top.position.y = 6.2; gate.add(top);
      const top2 = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.4, 0.55), red); top2.position.y = 5.75; gate.add(top2);
      const mid = new THREE.Mesh(new THREE.BoxGeometry(7, 0.35, 0.45), red); mid.position.y = 4.7; gate.add(mid);
      gate.position.set(0, 0, -(ARENA_R + 4)); s.add(gate); }
    // pines and blossoming trees
    const pine = new THREE.MeshLambertMaterial({ color: 0x24493f }), bloom = new THREE.MeshLambertMaterial({ color: 0xe9a6b8 }), trunkMat = new THREE.MeshLambertMaterial({ color: 0x3a2a22 });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU + 0.35, r = ARENA_R + 4 + (i % 2) * 1.5;
      if (Math.abs(angWrap(a - Math.PI)) < 0.35) continue; // keep the gate clear
      const t = new THREE.Group(), mat = i % 3 === 0 ? bloom : pine;
      const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.3, 2.2, 6), trunkMat); tr.position.y = 1.1; tr.rotation.z = (i % 2 ? 0.12 : -0.12); t.add(tr);
      for (let k = 0; k < 3; k++) { const c = new THREE.Mesh(new THREE.SphereGeometry(1.1 - k * 0.15, 8, 6), mat); c.scale.set(1.4, 0.55, 1.2); c.position.set((k - 1) * 0.6, 2.2 + k * 0.6, (k % 2) * 0.3); t.add(c); }
      t.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); t.scale.setScalar(1 + (i % 3) * 0.2); s.add(t);
    }
    // stone lanterns around the edge and strings of red paper lanterns overhead
    this.lanterns = [];
    const stone = new THREE.MeshLambertMaterial({ color: 0x77737a }), lampMat = new THREE.MeshBasicMaterial({ color: 0xffd27a });
    const redLamp = new THREE.MeshBasicMaterial({ color: 0xe0442a }), capMat = new THREE.MeshLambertMaterial({ color: 0x1b1612 });
    const glow = (parent, y, color, size) => { if (!glowTex()) return; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.set(size, size, 1); sp.position.y = y; parent.add(sp); this.lanterns.push(sp); };
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU + 0.31, r = ARENA_R + 2.3;
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 0.4, 6), stone); base.position.y = 0.2; g.add(base);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 1.4, 6), stone); pole.position.y = 1.1; g.add(pole);
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.6, 0.75), lampMat); box.position.y = 2.1; g.add(box);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(0.75, 0.55, 6), stone); roof.position.y = 2.65; g.add(roof);
      glow(g, 2.1, 0xffb14a, 2.6);
      g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); s.add(g);
    }
    for (let i = 0; i < 18; i++) { // paper lanterns hung on lines between the houses
      const a = (i / 18) * TAU, r = ARENA_R + 3.6;
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), redLamp); body.scale.set(1, 1.25, 1); g.add(body);
      for (const y of [-0.5, 0.5]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 8), capMat); c.position.y = y; g.add(c); }
      glow(g, 0, 0xff6a3a, 2.2);
      g.position.set(Math.sin(a) * r, 5.2 + Math.sin(i * 1.3) * 0.3, Math.cos(a) * r); s.add(g);
    }
    // moon + stars
    const moon = new THREE.Mesh(new THREE.SphereGeometry(3, 20, 14), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }));
    moon.position.set(-30, 34, -50); s.add(moon);
    if (glowTex()) { const mg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff0b0, transparent: true, opacity: 0.5, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
      mg.scale.set(18, 18, 1); mg.position.copy(moon.position); s.add(mg); }
    const sg = new THREE.BufferGeometry(), sp = [];
    for (let i = 0; i < 400; i++) { const a = rnd() * TAU, e = 0.25 + rnd() * 1.1, r = 90; sp.push(Math.cos(e) * Math.sin(a) * r, Math.sin(e) * r, Math.cos(e) * Math.cos(a) * r); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    s.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xe9e4ff, size: 0.45, fog: false })));
  }
  update(dt, t) {
    this.lanterns.forEach((l, i) => l.material.opacity = 0.6 + Math.sin(t * 3 + i * 1.7) * 0.08 + Math.sin(t * 7.3 + i) * 0.04);
    this.fx.update(dt);
  }
}

// ---------- effects ----------
class ParticlePool {
  constructor(scene, n, size, additive = true) {
    this.n = n; this.i = 0;
    this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.max = new Float32Array(n); this.base = new Float32Array(n * 3); this.grav = new Float32Array(n);
    for (let k = 0; k < n; k++) this.pos[k * 3 + 1] = -100;
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    const m = new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, depthWrite: false, map: glowTex() || null, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true });
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, color, life, grav = 0) {
    const k = this.i; this.i = (this.i + 1) % this.n;
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    this.vel[k * 3] = vx; this.vel[k * 3 + 1] = vy; this.vel[k * 3 + 2] = vz;
    const c = typeof color === 'number' ? hexToRGB(color) : color;
    this.base[k * 3] = c[0]; this.base[k * 3 + 1] = c[1]; this.base[k * 3 + 2] = c[2];
    this.life[k] = life; this.max[k] = life; this.grav[k] = grav;
  }
  update(dt) {
    for (let k = 0; k < this.n; k++) {
      if (this.life[k] <= 0) continue;
      this.life[k] -= dt;
      const f = Math.max(0, this.life[k] / this.max[k]);
      this.vel[k * 3 + 1] -= this.grav[k] * dt;
      this.pos[k * 3] += this.vel[k * 3] * dt; this.pos[k * 3 + 1] += this.vel[k * 3 + 1] * dt; this.pos[k * 3 + 2] += this.vel[k * 3 + 2] * dt;
      this.col[k * 3] = this.base[k * 3] * f; this.col[k * 3 + 1] = this.base[k * 3 + 1] * f; this.col[k * 3 + 2] = this.base[k * 3 + 2] * f;
      if (this.life[k] <= 0) this.pos[k * 3 + 1] = -100;
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  }
}

class FX {
  constructor(scene) {
    this.scene = scene;
    this.small = new ParticlePool(scene, 500, 0.35);
    this.big = new ParticlePool(scene, 200, 1.1);
    this.items = []; // timed meshes
    this.ringGeo = new THREE.RingGeometry(0.85, 1, 40);
    this.discGeo = new THREE.CircleGeometry(1, 40);
    this.arcGeo = new THREE.RingGeometry(0.6, 1, 20, 1, -Math.PI / 2 - 1.2, 2.4);
    this.shadowGeo = new THREE.CircleGeometry(1, 20);
    this.shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
    this.boltGeo = new THREE.SphereGeometry(1, 10, 8);
    // ambient fireflies
    this.flyT = 0;
  }
  shadow(radius) {
    const m = new THREE.Mesh(this.shadowGeo, this.shadowMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.03; m.scale.setScalar(radius); this.scene.add(m); return m;
  }
  burst(p, color, n = 10, speed = 4, up = 2, life = 0.5, big = false) {
    const pool = big ? this.big : this.small;
    for (let i = 0; i < n; i++) {
      const a = rnd() * TAU, s = speed * (0.4 + rnd() * 0.8);
      pool.emit(p.x, p.y, p.z, Math.sin(a) * s, up * (0.3 + rnd()), Math.cos(a) * s, color, life * (0.6 + rnd() * 0.6), big ? 0 : 6);
    }
  }
  rise(p, color, n = 6, r = 0.6, life = 1) {
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, d = rnd() * r;
      this.small.emit(p.x + Math.sin(a) * d, p.y + rnd() * 0.5, p.z + Math.cos(a) * d, 0, 1.5 + rnd() * 1.5, 0, color, life * (0.6 + rnd() * 0.5)); }
  }
  timed(mesh, life, upd) { this.scene.add(mesh); this.items.push({ mesh, life, max: life, upd }); return mesh; }
  ring(p, color, r0, r1, life = 0.4, y = 0.1) {
    const m = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(p.x, y, p.z);
    this.timed(m, life, (m, f) => { const r = lerp(r1, r0, f); m.scale.setScalar(r); m.material.opacity = f; });
  }
  slash(p, facing, color, radius = 1.8, flip = false, y = 0.9) {
    const m = new THREE.Mesh(this.arcGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, facing, 0);
    m.position.set(p.x, y, p.z);
    this.timed(m, 0.22, (m, f) => { m.scale.setScalar(radius * (1.15 - f * 0.2)); m.material.opacity = f; });
  }
  pillar(p, color, h = 6, r = 0.8, life = 0.6) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 16, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.position.set(p.x, h / 2, p.z); m.userData.ownGeo = true;
    this.timed(m, life, (m, f) => { m.material.opacity = f * 0.8; m.scale.set(1 + (1 - f), 1, 1 + (1 - f)); });
  }
  update(dt) {
    this.small.update(dt); this.big.update(dt);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.life -= dt;
      if (it.life <= 0) { this.scene.remove(it.mesh); it.mesh.material.dispose?.(); if (it.mesh.userData.ownGeo) it.mesh.geometry.dispose(); this.items.splice(i, 1); continue; }
      it.upd(it.mesh, it.life / it.max);
    }
    this.flyT += dt;
    if (this.flyT > 0.12) { this.flyT = 0; const a = rnd() * TAU, r = rnd() * ARENA_R;
      this.small.emit(Math.sin(a) * r, 0.3 + rnd() * 2, Math.cos(a) * r, rr(-0.3, 0.3), rr(0.1, 0.5), rr(-0.3, 0.3), [1, 0.85, 0.4], 3); }
  }
}

// ---------- ground telegraphs (enemy attack warnings) ----------
class Telegraph {
  // shape: circle {r} | cone {r, ang} | donut {r0, r} | line {len, w}
  constructor(game, opts) {
    Object.assign(this, opts);
    this.game = game; this.t = 0; this.done = false;
    const s = game.world.scene;
    const color = opts.color || 0xff3355;
    const mk = geo => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; return m; };
    let outerGeo, innerGeo;
    if (this.shape === 'circle') { outerGeo = new THREE.CircleGeometry(this.r, 40); innerGeo = outerGeo; }
    if (this.shape === 'cone') { outerGeo = new THREE.CircleGeometry(this.r, 30, Math.PI / 2 - this.ang / 2, this.ang); innerGeo = outerGeo; }
    if (this.shape === 'donut') { outerGeo = new THREE.RingGeometry(this.r0, this.r, 48); innerGeo = outerGeo; }
    if (this.shape === 'line') { outerGeo = new THREE.PlaneGeometry(this.w, this.len); outerGeo.translate(0, this.len / 2, 0); innerGeo = outerGeo; }
    this.outer = mk(outerGeo); this.inner = mk(innerGeo); this.inner.material.opacity = 0.45;
    this.edge = null;
    const g = this.group = new THREE.Group();
    g.add(this.outer); g.add(this.inner);
    g.position.set(this.x, 0.04 + (opts.layer || 0) * 0.005, this.z);
    // cone/line: rotate so local +y of the shape (after -90° x) points along facing
    g.rotation.y = (this.facing || 0) + Math.PI;
    if (this.shape === 'cone') g.rotation.y = this.facing || 0;
    if (this.shape === 'line') g.rotation.y = (this.facing || 0);
    this.outer.rotation.z = 0; this.inner.rotation.z = 0;
    if (this.shape === 'cone' || this.shape === 'line') { this.outer.rotation.x = this.inner.rotation.x = Math.PI / 2; }
    s.add(g);
    this.inner.scale.setScalar(0.001);
  }
  contains(a) {
    const p = a.pos || a;
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz);
    const pr = (a.radius || 0.4) * 0.6;
    if (this.shape === 'circle') return d < this.r + pr;
    if (this.shape === 'donut') return d > this.r0 - pr && d < this.r + pr;
    if (this.shape === 'cone') return d < this.r + pr && Math.abs(angWrap(Math.atan2(dx, dz) - this.facing)) < this.ang / 2 + 0.1;
    if (this.shape === 'line') {
      const fx = Math.sin(this.facing), fz = Math.cos(this.facing);
      const along = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
      return along > -pr && along < this.len + pr && side < this.w / 2 + pr;
    }
    return false;
  }
  get remaining() { return this.delay - this.t; }
  update(dt) {
    this.t += dt;
    const f = clamp(this.t / this.delay, 0, 1);
    if (this.shape === 'line') this.inner.scale.set(1, f, 1); else this.inner.scale.setScalar(Math.max(0.001, f));
    if (this.shape === 'donut') { this.inner.scale.setScalar(1); this.inner.material.opacity = 0.15 + f * 0.4; }
    if (this.t >= this.delay && !this.done) { this.done = true; this.onFire && this.onFire(this); this.remove(); }
  }
  remove() { this.game.world.scene.remove(this.group); this.outer.geometry.dispose(); this.outer.material.dispose(); this.inner.material.dispose(); this.done = true; }
}

// ===== actors: heroes, ghosts, boss =====
let ACTOR_ID = 0;
class Actor {
  constructor(game, kind, team, x, z) {
    this.id = ++ACTOR_ID; this.game = game; this.kind = kind; this.team = team;
    const isHero = team === 0;
    this.def = isHero ? HEROES[kind] : ENEMIES[kind];
    const mdef = MODELS[kind];
    this.model = buildModel(mdef);
    this.anim = new Animator(this.model, mdef.style);
    this.pos = new THREE.Vector3(x, 0, z); this.vx = 0; this.vz = 0; this.facing = isHero ? Math.PI : 0;
    const diff = game.diff;
    this.mods = gearMods(isHero && game.gear ? game.gear[kind] : null);
    this.lv = isHero ? clamp((game.levels && game.levels[kind]) | 0 || 1, 1, MAX_LV) : 1;
    this.maxHp = isHero ? Math.round(this.def.hp * this.mods.hp * levelHp(this.lv)) : Math.round(this.def.hp * diff.hp);
    this.hp = this.maxHp;
    this.atk = isHero ? this.def.atk * this.mods.atk * levelAtk(this.lv) : this.def.atk * diff.atk;
    this.skillCd = isHero ? this.def.skillCd * this.mods.cd : 0;
    this.slowT = 0;
    this.radius = this.def.radius * (mdef.scale && !isHero ? Math.min(mdef.scale, 1.2) : 1);
    if (this.def.boss) this.radius = this.def.radius;
    this.alive = true; this.downed = false; this.removeT = -1;
    this.lock = 0; this.events = []; this.moveMul = 0; this.invuln = 0; this.stun = 0; this.dr = 0; this.drT = 0;
    this.shield = 0; this.shieldT = 0; this.taunt = 0; this.regen = 0; this.regenT = 0; this.flash = 0;
    this.cd = { atk: 0, skill: 0, roll: 0, special: 0 }; this.gauge = 0; this.combo = 0; this.comboT = 0;
    this.input = { mx: 0, mz: 0, attack: false, skill: false, special: false, roll: false, taps: 0 };
    this.stats = { dmg: 0, heal: 0, taken: 0, downs: 0, revives: 0 };
    this.revive = 0; this.isPlayer = false; this.ai = null; this.target = null; this.state = 'idle';
    this.heightY = this.model.height;
    this.model.group.position.copy(this.pos);
    game.world.scene.add(this.model.group);
    this.shadowMesh = game.world.fx.shadow(this.radius * 1.3);
    if (isHero) { // glowing ring under heroes, so it is easy to see who is who
      this.ringMesh = new THREE.Mesh(game.world.fx.ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(this.def.color), transparent: true, opacity: 0.8, depthWrite: false }));
      this.ringMesh.rotation.x = -Math.PI / 2; this.ringMesh.scale.setScalar(0.75); game.world.scene.add(this.ringMesh);
    }
  }
  get isHero() { return this.team === 0; }
  get active() { return this.alive && !this.downed; }
  get busy() { return this.lock > 0; }
  // start an action: anim, lock time, and timed events
  act(anim, lock, events = [], opts = {}) {
    this.lock = lock; this.events = events.map(e => ({ t: e[0], fn: e[1], done: false })); this.actT = 0;
    this.moveMul = opts.move || 0; this.state = opts.state || 'attack';
    if (anim) this.anim.play(anim, opts.animSpeed || 1);
  }
  cancelAction() { this.lock = 0; this.events = []; this.state = 'idle'; this.dashing = false; this.anim.setLoop(null); if (this.tele) { this.tele.forEach(t => t.remove()); this.tele = null; } }
  faceTo(p, instant = true) { const a = angTo(this.pos, p); this.facing = instant ? a : angLerp(this.facing, a, 0.5); }
  forward(d = 1) { return new THREE.Vector3(this.pos.x + Math.sin(this.facing) * d, 0, this.pos.z + Math.cos(this.facing) * d); }

  update(dt) {
    const g = this.game;
    for (const k in this.cd) if (this.cd[k] > 0) this.cd[k] -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.drT > 0) { this.drT -= dt; if (this.drT <= 0) this.dr = 0; }
    if (this.shieldT > 0) { this.shieldT -= dt; if (this.shieldT <= 0) this.shield = 0; }
    if (this.taunt > 0) this.taunt -= dt;
    if (this.slowT > 0) { this.slowT -= dt; this.slowMul = 0.5; } else this.slowMul = 1;
    if (this.regenT > 0 && this.active) { this.regenT -= dt; g.heal(this, this.maxHp * this.regen * dt, this.regenSrc, true); }
    if (this.flash > 0) this.flash -= dt;
    if (this.comboT > 0) { this.comboT -= dt; if (this.comboT <= 0) this.combo = 0; }

    if (!this.alive) { this.removeT -= dt; this.model.group.position.y -= dt * 0.6; this.anim.update(dt, 0); this.syncModel(); return; }
    if (this.downed) { this.vx = this.vz = 0; this.anim.update(dt, 0); this.syncModel(); return; }

    if (this.stun > 0) {
      this.stun -= dt; this.vx *= 0.8; this.vz *= 0.8;
      if (this.stun <= 0) { this.anim.setLoop(null); }
      this.integrate(dt); this.anim.update(dt, 0); this.syncModel(); return;
    }
    // controller decides intent
    if (this.ai) this.ai.think(dt);
    // action timeline
    if (this.lock > 0) {
      this.actT += dt; this.lock -= dt;
      for (const e of this.events) if (!e.done && this.actT >= e.t) { e.done = true; e.fn(); if (!this.alive || this.stun > 0) break; }
      if (this.lock <= 0) { this.events = []; this.state = 'idle'; }
    }
    const inp = this.input, buf = this.buf || (this.buf = { roll: 0, skill: 0, special: 0 });
    if (inp.taps > 0) { const n = Math.min(4, inp.taps); inp.taps = 0; if (this.isHero) for (let i = 0; i < n; i++) g.reviveTap(this); }
    for (const k of ['roll', 'skill', 'special']) { if (inp[k]) buf[k] = 0.3; else if (buf[k] > 0) buf[k] -= dt; inp[k] = false; }
    if (this.isHero) {
      // a roll may cancel the recovery of a basic attack
      if (buf.roll > 0 && this.cd.roll <= 0 && this.lock > 0 && this.state === 'attack' && this.actT > 0.12) { this.cancelAction(); }
      if (this.lock <= 0) {
        if (buf.roll > 0 && this.cd.roll <= 0) { buf.roll = 0; HeroKit.roll(this); }
        else if (buf.special > 0 && this.gauge >= 100) { buf.special = 0; HeroKit[this.kind].special(this); }
        else if (buf.skill > 0 && this.cd.skill <= 0) { buf.skill = 0; HeroKit[this.kind].skill(this); }
        else if (inp.attack && this.cd.atk <= 0) HeroKit[this.kind].attack(this);
      }
    }
    // movement
    const spd = this.def.spd * (this.slowMul || 1);
    let mx = inp.mx, mz = inp.mz; const ml = Math.hypot(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    const mm = this.lock > 0 ? this.moveMul : 1;
    if (this.lock <= 0 || this.moveMul > 0) {
      const tx = mx * spd * mm, tz = mz * spd * mm;
      const acc = Math.min(1, dt * 14);
      this.vx = lerp(this.vx, tx, acc); this.vz = lerp(this.vz, tz, acc);
      if (ml > 0.15 && (this.lock <= 0 || this.state === 'special')) this.facing = angLerp(this.facing, Math.atan2(mx, mz), Math.min(1, dt * 16));
    } else if (!this.dashing) { this.vx *= Math.max(0, 1 - dt * 12); this.vz *= Math.max(0, 1 - dt * 12); }
    this.integrate(dt);
    this.anim.update(dt, Math.hypot(this.vx, this.vz) * (this.def.boss ? 0.8 : 1));
    this.syncModel();
  }
  integrate(dt) {
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    const r = Math.hypot(this.pos.x, this.pos.z), lim = ARENA_R - this.radius * 0.5;
    if (r > lim) { this.pos.x *= lim / r; this.pos.z *= lim / r; }
  }
  syncModel() {
    const grp = this.model.group;
    grp.position.x = this.pos.x; grp.position.z = this.pos.z;
    if (this.alive) grp.position.y = 0;
    if (!grp.visible && this.lock <= 0) grp.visible = true;
    grp.rotation.y = this.facing;
    this.shadowMesh.position.x = this.pos.x; this.shadowMesh.position.z = this.pos.z;
    if (this.ringMesh) {
      this.ringMesh.position.set(this.pos.x, 0.04, this.pos.z);
      this.ringMesh.material.opacity = this.downed ? 0.25 + 0.25 * Math.sin(this.game.time * 6) : (this.isPlayer ? 0.95 : 0.55);
      this.ringMesh.scale.setScalar(this.isPlayer ? 0.85 : 0.7);
    }
    const e = this.model.mat.emissive;
    if (this.flash > 0) e.setRGB(0.9, 0.9, 0.9);
    else if (this.taunt > 0) e.setRGB(0.05, 0.12, 0.3 + 0.1 * Math.sin(this.game.time * 8));
    else if (this.breakStun > 0) e.setRGB(0.25, 0.2, 0.0);
    else if (this.enraged) e.setRGB(0.18 + 0.06 * Math.sin(this.game.time * 5), 0.0, 0.12);
    else e.setRGB(0, 0, 0);
    // spin flame props
    for (const k of ['handR', 'handL', 'head']) { const b = this.model.bones[k]; for (const c of b.children) if (c.userData.spin) c.rotation.y += 0.1; }
  }
  dispose() {
    const s = this.game.world.scene;
    s.remove(this.model.group); s.remove(this.shadowMesh); if (this.ringMesh) s.remove(this.ringMesh);
    this.model.mesh.geometry.dispose(); this.model.mat.dispose(); this.model.outline.material.dispose();
  }
}

// ---------- targeting helpers ----------
function nearestFoe(a, maxD = 1e9, filter) {
  let best = null, bd = maxD * maxD;
  for (const o of a.game.actors) {
    if (o.team === a.team || !o.active) continue;
    if (filter && !filter(o)) continue;
    const d = dist2(a.pos, o.pos) - o.radius * o.radius;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function autoAim(a, range) {
  // prefer foes near the input direction, else the nearest
  const inp = a.input, ml = Math.hypot(inp.mx, inp.mz);
  let best = null, bs = 1e9;
  for (const o of a.game.actors) {
    if (o.team === a.team || !o.active) continue;
    const d = dist(a.pos, o.pos) - o.radius; if (d > range) continue;
    let score = d;
    if (ml > 0.3) { const da = Math.abs(angWrap(angTo(a.pos, o.pos) - Math.atan2(inp.mx, inp.mz))); score += da * 3; }
    if (o.def.boss) score -= 1;
    if (score < bs) { bs = score; best = o; }
  }
  return best;
}

// ---------- hero kits ----------
const HeroKit = {
  roll(a) {
    let mx = a.input.mx, mz = a.input.mz; const l = Math.hypot(mx, mz);
    let ang = l > 0.2 ? Math.atan2(mx, mz) : a.facing;
    a.facing = ang; a.cd.roll = 1.0; a.invuln = 0.4;
    a.vx = Math.sin(ang) * 12; a.vz = Math.cos(ang) * 12; a.dashing = true;
    a.act('roll', 0.4, [[0.3, () => { a.dashing = false; }]], { state: 'roll' });
    a.game.sfx('roll'); a.game.world.fx.burst(a.pos.clone().setY(0.2), 0xbfb6e0, 6, 2, 0.5, 0.4);
  },
  akari: {
    attack(a) {
      const t = autoAim(a, 4.5); if (t) a.faceTo(t.pos);
      const i = a.combo; a.combo = (a.combo + 1) % 3; a.comboT = 0.75;
      const heavy = i === 2;
      const lock = heavy ? 0.46 : 0.28;
      a.cd.atk = lock;
      a.act(['slash1', 'slash2', 'slash3'][i], lock, [[heavy ? 0.22 : 0.08, () => {
        a.vx += Math.sin(a.facing) * 5; a.vz += Math.cos(a.facing) * 5;
        const n = a.game.melee(a, heavy ? 2.8 : 2.4, heavy ? 2.6 : 2.2, heavy ? 2.0 : 1.0, { knock: heavy ? 6 : 1.5, stagger: true, heavy });
        a.game.world.fx.slash(a.pos, a.facing, heavy ? 0xffb03a : 0xfff0c8, heavy ? 2.6 : 2.1, i === 1);
        a.game.sfx(heavy ? 'heavy' : 'slash');
        if (heavy && n) a.game.shake(0.25);
      }]], { move: 0.25 });
    },
    skill(a) {
      const t = autoAim(a, 9); if (t) a.faceTo(t.pos);
      a.cd.skill = a.skillCd; a.invuln = 0.4; a.dashing = true;
      const hitSet = new Set();
      a.vx = Math.sin(a.facing) * 24; a.vz = Math.cos(a.facing) * 24;
      const ev = [];
      for (let k = 0; k < 6; k++) ev.push([k * 0.05, () => {
        a.game.melee(a, 1.7, TAU, 2.6, { knock: 4, stagger: true, hitSet, heavy: true, noFace: true });
        a.game.world.fx.burst(a.pos.clone().setY(0.8), 0xff7a3a, 4, 2, 1, 0.35);
      }]);
      ev.push([0.3, () => { a.dashing = false; a.vx *= 0.2; a.vz *= 0.2; }]);
      a.act('dash', 0.38, ev, { state: 'skill' });
      a.game.sfx('slash'); a.game.sfx('heavy');
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      a.dr = 0.5; a.drT = 2.4;
      const ev = [];
      for (let k = 0; k < 12; k++) ev.push([0.1 + k * 0.17, () => {
        a.game.aoe(a, a.pos, 3.8, 0.8, { knock: 1.5, stagger: true });
        a.game.world.fx.ring(a.pos, 0xff8a3a, 1, 3.8, 0.25, 0.8);
        a.game.world.fx.burst(a.pos.clone().setY(0.8), 0xffb03a, 6, 6, 1, 0.4);
        a.game.sfx('slash');
      }]);
      ev.push([2.2, () => {
        a.game.aoe(a, a.pos, 5, 3.2, { knock: 9, stagger: true, heavy: true, breakMul: 2 });
        a.game.world.fx.ring(a.pos, 0xffd04a, 1, 5.5, 0.5); a.game.world.fx.pillar(a.pos, 0xff7a3a, 7, 1.5, 0.6);
        a.game.world.fx.burst(a.pos.clone().setY(1), 0xffb03a, 30, 9, 4, 0.7, true);
        a.game.shake(0.6); a.game.hitstop(0.08); a.game.sfx('stomp');
      }]);
      a.act('spin', 2.35, ev, { move: 0.65, state: 'special' });
    },
  },
  iwao: {
    attack(a) {
      const t = autoAim(a, 4.5); if (t) a.faceTo(t.pos);
      const i = a.combo; a.combo = (a.combo + 1) % 2; a.comboT = 0.9;
      if (i === 0) {
        a.cd.atk = 0.36;
        a.act('bash', 0.36, [[0.13, () => {
          a.game.melee(a, 2.5, 2.6, 1.15, { knock: 3, stagger: true });
          a.game.world.fx.slash(a.pos, a.facing, 0x9fc0ff, 2.2, true); a.game.sfx('hit');
        }]], { move: 0.2 });
      } else {
        a.cd.atk = 0.55;
        a.act('slam', 0.55, [[0.33, () => {
          const c = a.forward(1.5);
          const n = a.game.aoe(a, c, 2.5, 1.9, { knock: 4, stagger: true, heavy: true });
          a.game.world.fx.ring(c, 0xc8d8ff, 0.5, 2.6, 0.35); a.game.world.fx.burst(c.clone().setY(0.3), 0xc0b8a0, 12, 4, 2, 0.5);
          a.game.sfx('heavy'); a.game.shake(n ? 0.3 : 0.15);
        }]], { move: 0.15 });
      }
    },
    skill(a) {
      a.cd.skill = a.skillCd;
      a.act('guard', 0.45, [[0.15, () => {
        a.taunt = 6; a.dr = 0.65; a.drT = 6;
        a.game.world.fx.ring(a.pos, 0x6fa0ff, 1, 12, 0.6); a.game.world.fx.rise(a.pos, 0x8fb8ff, 14, 0.8, 1);
        a.game.sfx('roar'); a.game.floatText(a, 'ひきつけ！', 'buff');
        for (const e of a.game.actors) if (e.team !== a.team && e.active && dist(e.pos, a.pos) < 14 && e.ai) e.ai.forceTarget(a, 6);
      }]], { state: 'skill' });
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      a.act('stomp', 0.85, [[0.45, () => {
        a.game.aoe(a, a.pos, 8.5, 3.0, { knock: 5, stun: 3, heavy: true, breakMul: 3 });
        a.game.world.fx.ring(a.pos, 0xe8d8a0, 1, 9, 0.6); a.game.world.fx.ring(a.pos, 0x8fb8ff, 1, 6, 0.5);
        a.game.world.fx.burst(a.pos.clone().setY(0.3), 0xc0b8a0, 40, 10, 3, 0.8, true);
        for (const h of a.game.heroes) if (h.active) { h.shield = h.maxHp * 0.3; h.shieldT = 9; a.game.world.fx.rise(h.pos, 0x8fb8ff, 8); }
        a.game.shake(0.8); a.game.hitstop(0.1); a.game.sfx('stomp');
      }]], { state: 'special' });
    },
  },
  mint: {
    attack(a) {
      const t = autoAim(a, 12); if (t) a.faceTo(t.pos);
      a.cd.atk = 0.42;
      a.act('cast', 0.38, [[0.14, () => {
        const from = a.forward(0.6).setY(1.0);
        a.game.projectile({ owner: a, pos: from, ang: a.facing, speed: 17, radius: 0.35, range: 13, mult: 1.0, color: 0x8dffb5, homing: t, size: 0.22,
          onHit: () => { const w = a.game.lowestAlly(a, 11); if (w) a.game.heal(w, a.atk * 0.9, a); } });
        a.game.sfx('orb');
      }]], { move: 0.35 });
    },
    skill(a) {
      a.cd.skill = a.skillCd;
      a.act('cast', 0.4, [[0.15, () => { a.game.addZone({ owner: a, x: a.pos.x, z: a.pos.z, r: 4.6, t: 5.5, tick: 0.5, heal: 0.05, color: 0x6dff9c }); a.game.sfx('heal'); }]], { state: 'skill' });
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      a.act('pray', 1.0, [[0.5, () => {
        for (const h of a.game.heroes) {
          if (h.downed) a.game.reviveHero(h, 0.6, a);
          else if (h.alive) a.game.heal(h, h.maxHp * 0.6, a);
          h.regen = 0.025; h.regenT = 7; h.regenSrc = a;
          a.game.world.fx.pillar(h.pos, 0x8dffb5, 6, 0.9, 0.8); a.game.world.fx.rise(h.pos, 0xc8ffd8, 16, 0.8, 1.4);
        }
        a.game.world.fx.ring(a.pos, 0x8dffb5, 1, 14, 0.8); a.game.sfx('heal');
      }]], { state: 'special' });
    },
  },
  sora: {
    attack(a) {
      const t = autoAim(a, 16); if (t) a.faceTo(t.pos);
      a.cd.atk = 0.27;
      a.act('shoot', 0.24, [[0.07, () => {
        a.game.projectile({ owner: a, pos: a.forward(0.5).setY(1.0), ang: a.facing, speed: 30, radius: 0.3, range: 17, mult: 0.85, color: 0xd6c8ff, homing: t, size: 0.16 });
        a.game.sfx('shoot');
      }]], { move: 0.45 });
    },
    skill(a) {
      const t = autoAim(a, 18); if (t) a.faceTo(t.pos);
      a.cd.skill = a.skillCd;
      a.act('bigshot', 0.58, [[0.34, () => {
        a.game.projectile({ owner: a, pos: a.forward(0.6).setY(1.0), ang: a.facing, speed: 34, radius: 0.85, range: 22, mult: 3.6, color: 0xb18cff, pierce: true, knock: 5, size: 0.5, breakMul: 1.5 });
        a.game.sfx('heavy'); a.game.shake(0.12);
        a.vx -= Math.sin(a.facing) * 5; a.vz -= Math.cos(a.facing) * 5;
      }]], { state: 'skill' });
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      const t = nearestFoe(a, 30);
      const c = t ? t.pos.clone() : a.forward(6);
      a.faceTo(c);
      const ev = [];
      for (let k = 0; k < 24; k++) ev.push([0.3 + k * 0.1, () => {
        const tt = nearestFoe({ game: a.game, team: a.team, pos: c }, 7);
        if (tt) c.lerp(tt.pos, 0.25);
        const ang = rnd() * TAU, d = Math.sqrt(rnd()) * 4;
        const p = new THREE.Vector3(c.x + Math.sin(ang) * d, 0, c.z + Math.cos(ang) * d);
        a.game.aoe(a, p, 1.6, 1.35, { stagger: true, knock: 1 });
        a.game.world.fx.pillar(p, 0xcdb8ff, 9, 0.18, 0.25); a.game.world.fx.ring(p, 0xb18cff, 0.3, 1.6, 0.3);
        a.game.world.fx.burst(p.clone().setY(0.2), 0xe6dcff, 5, 3, 2, 0.4);
        if (k % 3 === 0) a.game.sfx('shoot');
      }]);
      a.act('pray', 1.0, ev, { state: 'special', move: 0 });
      a.lock = 1.0; // stars keep falling after she can move again
      const keep = a.events; a.events = keep.filter(e => e.t < 1.0);
      a.game.later(1.0, keep.filter(e => e.t >= 1.0).map(e => [e.t - 1.0, e.fn]));
    },
  },
};


// ----- second roster -----
Object.assign(HeroKit, {
  hayate: {
    attack(a) {
      const t = autoAim(a, 4.5); if (t) a.faceTo(t.pos);
      const i = a.combo; a.combo = (a.combo + 1) % 4; a.comboT = 0.6;
      const last = i === 3, lock = last ? 0.38 : 0.2;
      a.cd.atk = lock;
      a.act(['slash1', 'slash2', 'slash1', 'slash3'][i], lock, [[last ? 0.18 : 0.06, () => {
        a.vx += Math.sin(a.facing) * 4; a.vz += Math.cos(a.facing) * 4;
        a.game.melee(a, 2.2, 2.2, last ? 1.6 : 0.7, { knock: last ? 4 : 0.8, stagger: true, heavy: last });
        a.game.world.fx.slash(a.pos, a.facing, 0xbff8ff, last ? 2.3 : 1.8);
        a.game.sfx('slash');
      }]], { move: 0.3, animSpeed: last ? 1 : 1.5 });
    },
    skill(a) {
      const t = autoAim(a, 11) || nearestFoe(a, 11);
      a.cd.skill = a.skillCd; a.invuln = 0.5;
      if (t) { // appear behind the target
        const back = angTo(t.pos, a.pos) + Math.PI;
        a.game.world.fx.burst(a.pos.clone().setY(0.8), 0x2f9c9a, 12, 3, 1, 0.4, true);
        a.pos.x = t.pos.x + Math.sin(back) * (t.radius + 0.7); a.pos.z = t.pos.z + Math.cos(back) * (t.radius + 0.7);
        a.faceTo(t.pos);
      }
      a.act('slash3', 0.42, [[0.2, () => {
        a.game.melee(a, 2.6, 2.4, 3.4, { knock: 5, stagger: true, heavy: true, crit: true, breakMul: 1.5 });
        a.game.world.fx.slash(a.pos, a.facing, 0x6affe8, 2.8); a.game.sfx('heavy'); a.game.shake(0.2);
      }]], { state: 'skill' });
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      a.invuln = 2.0; const ev = [];
      for (let k = 0; k < 9; k++) ev.push([0.1 + k * 0.19, () => {
        const foes = a.game.foesOf(a).filter(f => dist(f.pos, a.pos) < 14);
        const t = foes.length ? foes[k % foes.length] : null;
        if (t) { const ang = rnd() * TAU; a.pos.x = t.pos.x + Math.sin(ang) * (t.radius + 0.8); a.pos.z = t.pos.z + Math.cos(ang) * (t.radius + 0.8); a.faceTo(t.pos); }
        a.anim.play(k % 2 ? 'slash1' : 'slash2', 1.6);
        a.game.melee(a, 2.6, TAU, 1.7, { knock: 2, stagger: true, noFace: true });
        a.game.world.fx.slash(a.pos, a.facing, 0x6affe8, 2.6); a.game.world.fx.burst(a.pos.clone().setY(0.9), 0xbff8ff, 8, 5, 2, 0.35);
        a.game.sfx('slash');
      }]);
      ev.push([1.9, () => { a.game.aoe(a, a.pos, 4.5, 2.5, { knock: 7, heavy: true, breakMul: 2 }); a.game.world.fx.ring(a.pos, 0x6affe8, 1, 5, 0.5); a.game.shake(0.4); a.game.sfx('heavy'); }]);
      a.act(null, 2.0, ev, { state: 'special' });
    },
  },
  gou: {
    attack(a) {
      const t = autoAim(a, 4.5); if (t) a.faceTo(t.pos);
      const i = a.combo; a.combo = (a.combo + 1) % 3; a.comboT = 0.85;
      if (i < 2) {
        a.cd.atk = 0.32;
        a.act(i ? 'slash2' : 'slash1', 0.32, [[0.1, () => {
          a.vx += Math.sin(a.facing) * 3; a.vz += Math.cos(a.facing) * 3;
          a.game.melee(a, 2.3, 2.0, 1.1, { knock: 2.5, stagger: true }); a.game.sfx('hit');
          a.game.world.fx.burst(a.forward(1.3).setY(1), 0xffc08a, 6, 3, 1, 0.3);
        }]], { move: 0.2 });
      } else {
        a.cd.atk = 0.6;
        a.act('slam', 0.6, [[0.35, () => {
          const c = a.forward(1.4); const n = a.game.aoe(a, c, 2.8, 2.0, { knock: 6, stagger: true, heavy: true });
          a.game.world.fx.ring(c, 0xffc08a, 0.5, 2.9, 0.35); a.game.world.fx.burst(c.clone().setY(0.3), 0xc0a080, 14, 5, 2, 0.5);
          a.game.sfx('heavy'); a.game.shake(n ? 0.35 : 0.15);
        }]], { move: 0.1 });
      }
    },
    skill(a) {
      const t = autoAim(a, 9); if (t) a.faceTo(t.pos);
      a.cd.skill = a.skillCd; a.dashing = true; a.dr = 0.5; a.drT = 4; a.taunt = 4;
      const hitSet = new Set();
      a.vx = Math.sin(a.facing) * 18; a.vz = Math.cos(a.facing) * 18;
      const ev = [];
      for (let k = 0; k < 7; k++) ev.push([k * 0.05, () => {
        a.game.melee(a, 1.9, TAU, 1.8, { knock: 9, stun: 1.0, hitSet, heavy: true, noFace: true });
        a.game.world.fx.burst(a.pos.clone().setY(0.6), 0xffc08a, 4, 2, 1, 0.3);
      }]);
      ev.push([0.36, () => { a.dashing = false; a.vx *= 0.2; a.vz *= 0.2; for (const e of a.game.foesOf(a)) if (dist(e.pos, a.pos) < 10 && e.ai) e.ai.forceTarget(a, 5); a.game.floatText(a, 'ひきつけ！', 'buff'); }]);
      a.act('dash', 0.45, ev, { state: 'skill' });
      a.game.sfx('roar');
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      const t = nearestFoe(a, 14); const from = a.pos.clone(), to = t ? t.pos.clone().lerp(a.pos, (t.radius + 0.6) / Math.max(1, dist(t.pos, a.pos))) : a.forward(5);
      a.invuln = 1.1; if (t) a.faceTo(t.pos);
      const ev = [];
      for (let k = 1; k <= 6; k++) ev.push([k * 0.08, () => { a.pos.x = lerp(from.x, to.x, k / 6); a.pos.z = lerp(from.z, to.z, k / 6); }]);
      ev.push([0.55, () => {
        a.game.aoe(a, a.pos, 6.5, 3.6, { knock: 8, stun: 2.5, heavy: true, breakMul: 3 });
        a.game.world.fx.ring(a.pos, 0xffc08a, 1, 7, 0.6); a.game.world.fx.pillar(a.pos, 0xff9a4a, 6, 2, 0.5);
        a.game.world.fx.burst(a.pos.clone().setY(0.3), 0xc0a080, 40, 10, 4, 0.8, true);
        a.game.shake(0.8); a.game.hitstop(0.1); a.game.sfx('stomp');
      }]);
      a.act('stomp', 0.95, ev, { state: 'special' });
    },
  },
  lulu: {
    attack(a) {
      const t = autoAim(a, 7); if (t) a.faceTo(t.pos);
      a.cd.atk = 0.48;
      a.act('cast', 0.42, [[0.15, () => {
        const n = a.game.melee(a, 6, 1.1, 0.95, { knock: 1.5, stagger: true });
        const c = a.forward(3); a.game.world.fx.ring(c, 0xffb8e0, 0.4, 2.2, 0.3, 1.0); a.game.world.fx.ring(a.forward(1.5), 0xffb8e0, 0.3, 1.2, 0.25, 1.0);
        if (n) { const w = a.game.lowestAlly(a, 11); if (w) a.game.heal(w, a.atk * 0.7, a); }
        a.game.sfx('orb');
      }]], { move: 0.35 });
    },
    skill(a) {
      a.cd.skill = a.skillCd;
      a.act('pray', 0.6, [[0.3, () => {
        for (const h of a.game.heroes) if (h.active && dist(h.pos, a.pos) < 13) {
          h.shield = Math.max(h.shield, h.maxHp * 0.24 * a.mods.heal); h.shieldT = 8;
          a.game.world.fx.rise(h.pos, 0xffd0ec, 8, 0.6, 0.9); a.game.floatText(h, 'バリア', 'buff');
        }
        a.game.world.fx.ring(a.pos, 0xffb8e0, 1, 13, 0.6); a.game.sfx('heal');
      }]], { state: 'skill' });
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      a.act('pray', 1.0, [[0.5, () => {
        for (const e of a.game.foesOf(a)) if (dist(e.pos, a.pos) < 13) {
          if (e.def.boss) { e.breakVal += e.breakMax * 0.45; a.game.damage(e, a.atk * 2, a, { breakMul: 1 }); }
          else { a.game.damage(e, a.atk * 1.5, a, { stun: 4 }); }
          a.game.world.fx.rise(e.pos, 0xffb8e0, 6, 0.8, 1);
        }
        for (const h of a.game.heroes) if (h.active) a.game.heal(h, h.maxHp * 0.35, a);
        a.game.world.fx.ring(a.pos, 0xffb8e0, 1, 13, 0.9); a.game.world.fx.ring(a.pos, 0xffffff, 1, 9, 0.7); a.game.sfx('heal');
      }]], { state: 'special' });
    },
  },
  yuki: {
    attack(a) {
      const t = autoAim(a, 13); if (t) a.faceTo(t.pos);
      a.cd.atk = 0.4;
      a.act('throw', 0.34, [[0.12, () => {
        a.game.projectile({ owner: a, pos: a.forward(0.6).setY(1.0), ang: a.facing, speed: 16, radius: 0.4, range: 14, mult: 0.8, color: 0xdff4ff, homing: t, size: 0.26,
          onHit: (tgt, p) => { a.game.aoe(a, p.pos, 1.6, 0.35, { slow: 1.6 }); a.game.world.fx.ring(p.pos, 0xbfe8ff, 0.3, 1.6, 0.25, 0.6); } });
        a.game.sfx('orb');
      }]], { move: 0.4 });
    },
    skill(a) {
      const t = autoAim(a, 14) || nearestFoe(a, 14);
      const c = t ? t.pos : a.forward(4);
      a.cd.skill = a.skillCd;
      a.act('cast', 0.4, [[0.15, () => { a.game.addZone({ owner: a, x: c.x, z: c.z, r: 4, t: 5, tick: 0.5, dmg: 0.55, slow: 1, color: 0x9fd8ff }); a.game.sfx('orb'); }]], { state: 'skill' });
    },
    special(a) {
      a.gauge = 0; a.game.onSpecial(a);
      const t = nearestFoe(a, 25); const c = t ? t.pos : a.forward(6);
      a.act('pray', 0.9, [[0.4, () => {
        a.game.addZone({ owner: a, x: c.x, z: c.z, r: 7, t: 4.2, tick: 0.35, dmg: 0.95, slow: 1, breakMul: 2, color: 0xe8f8ff, storm: true });
        a.game.world.fx.ring(c, 0xffffff, 1, 7, 0.6); a.game.sfx('special');
      }]], { state: 'special' });
    },
  },
});

// ---------- hero AI (allies, and autopilot) ----------
class HeroAI {
  constructor(a) { this.a = a; this.t = 0; this.wander = rnd() * TAU; this.dodgeT = 0; this.decide = 0; this.skill = 0.72; this.goal = null; this.mode = 'fight'; }
  forceTarget() {}
  think(dt) {
    const a = this.a, g = a.game, inp = a.input;
    this.t += dt; this.decide -= dt;
    inp.attack = false;
    // 1) dodge danger
    let danger = null;
    // allies react with a human-like delay and are not perfect
    for (const tl of g.telegraphs) if (tl.hurts === 0 && tl.remaining < 0.7 && tl.contains(a)) {
      if (tl.react === undefined) tl.react = {};
      if (tl.react[a.id] === undefined) tl.react[a.id] = rnd() < this.skill ? rr(0.2, 0.45) : 99;
      if (tl.t > tl.react[a.id]) { danger = tl; break; }
    }
    for (const p of g.projectiles) if (p.team !== 0 && dist2(p.pos, a.pos) < 9) {
      const toA = Math.atan2(a.pos.x - p.pos.x, a.pos.z - p.pos.z);
      if (Math.abs(angWrap(toA - p.ang)) < 0.35 && (p.seen = p.seen || (rnd() < this.skill ? 1 : -1)) > 0) { danger = { x: p.pos.x, z: p.pos.z, proj: p }; break; }
    }
    if (danger) {
      let ax = a.pos.x - danger.x, az = a.pos.z - danger.z;
      if (danger.proj) { ax = Math.cos(danger.proj.ang); az = -Math.sin(danger.proj.ang); }
      if (danger.shape === 'donut') { const d = Math.hypot(ax, az); if (d < (danger.r0 + danger.r) / 2) { ax = -ax; az = -az; } }
      if (danger.shape === 'cone' || danger.shape === 'line') { // step sideways
        const fx = Math.sin(danger.facing), fz = Math.cos(danger.facing); const side = (a.pos.x - danger.x) * fz - (a.pos.z - danger.z) * fx >= 0 ? 1 : -1;
        ax = fz * side; az = -fx * side;
      }
      const l = Math.hypot(ax, az) || 1; inp.mx = ax / l; inp.mz = az / l;
      if (a.cd.roll <= 0 && (danger.remaining === undefined || danger.remaining < 0.45) && rnd() < 0.08) inp.roll = true;
      return;
    }
    const foes = g.actors.filter(o => o.team !== 0 && o.active);
    const boss = foes.find(o => o.def.boss);
    // 2) revive downed allies
    const downed = g.heroes.filter(h => h.downed && h !== a);
    const role = a.def.ai;
    if (downed.length && (role === 'healer' || downed.length >= 2 || !foes.some(f => dist(f.pos, downed[0].pos) < 3) || this.reviving)) {
      const d = downed.sort((p, q) => dist(p.pos, a.pos) - dist(q.pos, a.pos))[0];
      if (a.kind === 'mint' && a.gauge >= 100 && downed.length >= 1) { inp.special = true; }
      if (dist(d.pos, a.pos) < 15 || role === 'healer') {
        this.reviving = true;
        this.moveTo(d.pos, 0.9);
        if (dist(d.pos, a.pos) < 2.0) { this.tapT = (this.tapT || 0) - dt; if (this.tapT <= 0) { this.tapT = 0.19 + rnd() * 0.06; inp.taps++; } }
        if (a.kind === 'mint' && a.cd.skill <= 0 && dist(d.pos, a.pos) < 3) inp.skill = true;
        return;
      }
    }
    this.reviving = false;
    if (!foes.length) { // regroup
      const p = g.player || a; if (p !== a && dist(p.pos, a.pos) > 3) this.moveTo(p.pos, 2.5); else { inp.mx = inp.mz = 0; }
      return;
    }
    // choose target
    if (this.decide <= 0 || !this.target || !this.target.active) {
      this.decide = 0.8 + rnd() * 0.6;
      if (role === 'tank') this.target = boss || foes.reduce((b, f) => (f.target && f.target !== a && f.target.isHero ? (b && dist(b.pos, a.pos) < dist(f.pos, a.pos) ? b : f) : b), null) || nearestFoe(a);
      else if (role === 'ranged') this.target = boss && foes.length < 3 ? boss : foes.reduce((b, f) => !b || f.hp < b.hp ? f : b, null);
      else this.target = boss && foes.length <= 3 ? boss : nearestFoe(a);
    }
    const t = this.target; if (!t) return;
    const d = dist(t.pos, a.pos) - t.radius;
    // skills & specials
    const hurt = g.heroes.filter(h => h.active && h.hp < h.maxHp * 0.6 && dist(h.pos, a.pos) < 9).length;
    const lowest = g.lowestAlly(a, 30);
    if (a.gauge >= 100) {
      if (a.kind === 'mint' && (downed.length || (lowest && lowest.hp < lowest.maxHp * 0.45) || hurt >= 2)) inp.special = true;
      if (a.kind === 'lulu' && (foes.filter(f => dist(f.pos, a.pos) < 12).length >= 3 || (boss && d < 11) || hurt >= 2)) inp.special = true;
      if (role === 'melee' && (boss ? d < 2.8 : foes.filter(f => dist(f.pos, a.pos) < (a.kind === 'hayate' ? 12 : 4)).length >= 3)) inp.special = true;
      if (role === 'tank' && (foes.filter(f => dist(f.pos, a.pos) < 8).length >= 3 || (boss && d < 6))) inp.special = true;
      if (role === 'ranged' && (boss || foes.length >= 3) && d < 14) inp.special = true;
    }
    if (a.cd.skill <= 0) {
      if (a.kind === 'akari' && d > 3 && d < 7.5) inp.skill = true;
      if (a.kind === 'hayate' && d < 9) inp.skill = true;
      if (a.kind === 'gou' && d > 1.5 && d < 7) inp.skill = true;
      if (a.kind === 'lulu' && (hurt >= 1 || (boss && d < 12) || g.heroes.some(h => h.active && h.hp < h.maxHp * 0.7))) inp.skill = true;
      if (a.kind === 'yuki' && d < 13) inp.skill = true;
      if (a.kind === 'iwao' && a.taunt <= 0 && (foes.filter(f => dist(f.pos, a.pos) < 10).length >= 2 || (boss && d < 8))) inp.skill = true;
      if (a.kind === 'mint' && (hurt >= 2 || (lowest && lowest.hp < lowest.maxHp * 0.5 && dist(lowest.pos, a.pos) < 4))) inp.skill = true;
      if (a.kind === 'sora' && d < 15) inp.skill = true;
    }
    // positioning
    const want = a.def.rangeAI;
    if (role === 'healer' && lowest && lowest.hp < lowest.maxHp * 0.5 && dist(lowest.pos, a.pos) > 3.5 && a.cd.skill <= 0.5) { this.moveTo(lowest.pos, 2.0); return; }
    if (d > want + 0.5) { this.moveTo(t.pos, want); if (want > 4 && d < want + 4) inp.attack = true; }
    else if (want > 4 && d < want - 3) { // kite away
      const ax = a.pos.x - t.pos.x, az = a.pos.z - t.pos.z, l = Math.hypot(ax, az) || 1;
      const side = Math.sin(this.t * 0.7 + a.id) * 0.6;
      inp.mx = ax / l + az / l * side; inp.mz = az / l - ax / l * side; inp.attack = true;
      if (Math.hypot(a.pos.x, a.pos.z) > ARENA_R - 3) { inp.mx = -a.pos.x / ARENA_R + az / l; inp.mz = -a.pos.z / ARENA_R - ax / l; }
    } else {
      // strafe a little while attacking
      const ax = t.pos.x - a.pos.x, az = t.pos.z - a.pos.z, l = Math.hypot(ax, az) || 1;
      const s = Math.sin(this.t * 1.3 + a.id * 2) * (want > 4 ? 0.5 : 0.15);
      inp.mx = az / l * s; inp.mz = -ax / l * s; inp.attack = true;
      if (want < 4) { a.facing = angTo(a.pos, t.pos); }
    }
    // avoid crowding into the boss with ranged heroes
  }
  moveTo(p, stop) {
    const a = this.a, dx = p.x - a.pos.x, dz = p.z - a.pos.z, d = Math.hypot(dx, dz);
    if (d < stop) { a.input.mx = a.input.mz = 0; return; }
    a.input.mx = dx / d; a.input.mz = dz / d;
  }
}

// ---------- enemy AI ----------
class EnemyAI {
  constructor(a) { this.a = a; this.retarget = 0; this.forced = 0; this.strafe = rnd() < 0.5 ? 1 : -1; this.t = rnd() * 5; a.cd.atk = 0.8 + rnd() * 1.2; }
  forceTarget(h, t) { if (this.a.def.boss) { this.tauntT = t; this.taunter = h; return; } this.a.target = h; this.forced = t; }
  pickTarget() {
    const a = this.a, g = a.game;
    const tank = g.heroes.find(h => h.active && h.taunt > 0 && dist(h.pos, a.pos) < 14);
    if (tank) return tank;
    let best = null, bs = 1e9;
    for (const h of g.heroes) { if (!h.active) continue; const s = dist(h.pos, a.pos) + (h.isPlayer ? -1.5 : 0) + rnd() * 2; if (s < bs) { bs = s; best = h; } }
    return best;
  }
  think(dt) {
    const a = this.a, g = a.game, inp = a.input, d = a.def;
    this.t += dt; this.retarget -= dt; if (this.forced > 0) this.forced -= dt;
    if (!a.target || !a.target.active || (this.retarget <= 0 && this.forced <= 0)) { a.target = this.pickTarget(); this.retarget = 1.5 + rnd(); }
    const t = a.target;
    inp.mx = inp.mz = 0;
    if (!t || a.lock > 0) return;
    const dd = dist(t.pos, a.pos) - t.radius - a.radius * 0.5;
    if (dd <= d.range && a.cd.atk <= 0) { this.attack(t); return; }
    const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, l = Math.hypot(dx, dz) || 1;
    if (d.ranged && dd < d.range * 0.55) { inp.mx = -dx / l * 0.7 + dz / l * this.strafe * 0.5; inp.mz = -dz / l * 0.7 - dx / l * this.strafe * 0.5; }
    else if (dd > d.range * 0.85) { const s = 0.35 * this.strafe * Math.sin(this.t); inp.mx = dx / l + dz / l * s; inp.mz = dz / l - dx / l * s; }
    else { inp.mx = dz / l * this.strafe * 0.4; inp.mz = -dx / l * this.strafe * 0.4; a.facing = angLerp(a.facing, angTo(a.pos, t.pos), 0.2); }
  }
  attack(t) {
    const a = this.a, g = a.game, d = a.def;
    a.faceTo(t.pos); a.cd.atk = d.cd * (0.85 + rnd() * 0.3);
    if (a.kind === 'kemurin') {
      a.anim.setLoop('windup');
      const tl = g.telegraph({ owner: a, shape: 'cone', x: a.pos.x, z: a.pos.z, facing: a.facing, r: 2.4, ang: 1.6, delay: d.windup, hurts: 0,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('lunge'); a.vx = Math.sin(a.facing) * 7; a.vz = Math.cos(a.facing) * 7; a.dashing = true;
          g.teleHit(tl, a, 1.0, { knock: 3 }); g.sfx('slash'); g.world.fx.slash(a.pos, a.facing, 0xc8a0ff, 2.0); } });
      a.tele = [tl];
      a.act(null, d.windup + 0.4, [[d.windup + 0.25, () => { a.dashing = false; a.tele = null; }]], { state: 'windup' });
    } else if (a.kind === 'hitotsume') {
      a.anim.setLoop('windup');
      const tl = g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: a.facing, len: 10, w: 0.8, delay: d.windup, hurts: -1, color: 0xff6fb5 });
      a.tele = [tl];
      a.act(null, d.windup + 0.3, [[d.windup, () => {
        a.anim.setLoop(null); a.anim.play('throw'); a.tele = null;
        g.projectile({ owner: a, pos: a.forward(0.6).setY(1.1), ang: a.facing, speed: 11, radius: 0.45, range: 13, mult: 1.0, color: 0xff6fb5, size: 0.35 });
        g.sfx('enemyShot');
      }]], { state: 'windup' });
    } else if (a.kind === 'dossun') {
      a.anim.setLoop('windup');
      const c = a.forward(2.0);
      const tl = g.telegraph({ owner: a, shape: 'circle', x: c.x, z: c.z, r: 3.0, delay: d.windup, hurts: 0,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('slam'); g.teleHit(tl, a, 1.0, { knock: 7 });
          g.world.fx.ring(c, 0xffb0a0, 0.5, 3.2, 0.4); g.world.fx.burst(c.clone().setY(0.3), 0xa08070, 16, 5, 2, 0.6); g.shake(0.35); g.sfx('stomp'); } });
      a.tele = [tl];
      a.act(null, d.windup + 0.6, [[d.windup + 0.1, () => { a.tele = null; }]], { state: 'windup' });
    }
  }
}

// ---------- boss AI: three phases, many patterns ----------
const BOSS_PATTERNS = {
  1: ['sweep', 'slam', 'ring', 'orbs', 'charge'],
  2: ['sweep', 'slam', 'ring', 'orbs', 'charge', 'meteor', 'cross', 'pull', 'clones', 'warp'],
  3: ['slam', 'ring', 'charge', 'meteor', 'cross', 'pull', 'clones', 'warp', 'beam', 'puddles', 'combo'],
};
class BossAI extends EnemyAI {
  constructor(a) { super(a); this.patternCd = 2.0; this.phase = 1; this.summons = [0.8, 0.45]; this.last = []; this.tauntT = 0; a.breakVal = 0; a.breakT = 0; a.breakStun = 0; a.cd.atk = 1.5; }
  think(dt) {
    const a = this.a, g = a.game, inp = a.input;
    this.t += dt; this.patternCd -= dt; if (this.tauntT > 0) this.tauntT -= dt;
    a.breakT -= dt; if (a.breakT <= 0 && a.breakVal > 0) a.breakVal = Math.max(0, a.breakVal - a.breakMax * 0.03 * dt);
    if (a.lock <= 0) {
      if (this.phase === 1 && a.hp < a.maxHp * 0.66) { this.phase = 2; a.enraged = true; g.banner('クラヤミ大王が本気を出した！\n新しい技に注意', 'boss'); this.roar(); this.patternCd = 1.2; return; }
      if (this.phase === 2 && a.hp < a.maxHp * 0.33) { this.phase = 3; g.banner('クラヤミ大王が暴走した！', 'boss'); this.roar(); this.patternCd = 1.0; return; }
      for (let i = 0; i < this.summons.length; i++) if (a.hp < a.maxHp * this.summons[i]) { this.summons.splice(i, 1); this.summon(); return; }
    }
    if (!a.target || !a.target.active || this.retarget <= 0) { a.target = (this.tauntT > 0 && this.taunter?.active) ? this.taunter : this.pickTarget(); this.retarget = 2.5; }
    this.retarget -= dt;
    inp.mx = inp.mz = 0;
    if (a.lock > 0 || !a.target) return;
    const t = a.target, d = dist(t.pos, a.pos);
    if (this.patternCd <= 0) { this.pattern(); return; }
    if (d < 5.5 && a.cd.atk <= 0) { this.claw(t); return; }
    if (d > 4.5) { const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z; inp.mx = dx / d; inp.mz = dz / d; }
    a.facing = angLerp(a.facing, angTo(a.pos, t.pos), Math.min(1, dt * 3));
  }
  speed() { return this.phase === 3 ? 0.72 : this.phase === 2 ? 0.85 : 1; }
  roar() {
    const a = this.a, g = a.game;
    a.cancelAction();
    a.anim.play('roar'); g.sfx('roar'); g.shake(0.5);
    g.world.fx.ring(a.pos, 0xa070ff, 2, 14, 0.9);
    for (const h of g.heroes) if (h.active && dist(h.pos, a.pos) < 7) { const ang = angTo(a.pos, h.pos); h.vx += Math.sin(ang) * 10; h.vz += Math.cos(ang) * 10; }
    a.act(null, 1.3, [], { state: 'roar' });
  }
  summon() {
    const a = this.a, g = a.game; this.roar();
    g.banner('手下を呼んだ！', 'warn');
    for (let i = 0; i < 3; i++) { const ang = a.facing + (i - 1) * 1.2; g.spawnEnemy('kemurin', a.pos.x + Math.sin(ang) * 5, a.pos.z + Math.cos(ang) * 5); }
    if (this.phase >= 2) g.spawnEnemy('hitotsume', -a.pos.x * 0.5, -a.pos.z * 0.5 + 6);
  }
  claw(t) {
    const a = this.a, g = a.game, w = 0.85 * this.speed();
    a.faceTo(t.pos); a.cd.atk = 1.7 * this.speed();
    a.anim.setLoop('windup');
    a.tele = [g.telegraph({ owner: a, shape: 'cone', x: a.pos.x, z: a.pos.z, facing: a.facing, r: 6.0, ang: 1.6, delay: w, hurts: 0,
      onFire: tl => { a.anim.setLoop(null); a.anim.play('sweep'); g.teleHit(tl, a, 0.9, { knock: 6 }); g.world.fx.slash(a.pos, a.facing, 0xffe14a, 5.5, false, 2.0); g.sfx('heavy'); } })];
    a.act(null, w + 0.5, [[w, () => a.tele = null]], { state: 'attack' });
  }
  pattern() {
    const a = this.a, list = BOSS_PATTERNS[this.phase].filter(p => !this.last.includes(p));
    const p = pick(list); this.last.push(p); if (this.last.length > 3) this.last.shift();
    this.patternCd = (this.phase === 3 ? 2.0 : this.phase === 2 ? 2.6 : 3.3) + rnd();
    this.run(p);
  }
  run(p) {
    const a = this.a, g = a.game, sp = this.speed(), t = a.target || g.heroes.find(h => h.active);
    if (!t) return;
    const circleAt = (x, z, r, delay, mult, extra = {}) => g.telegraph(Object.assign({ owner: a, shape: 'circle', x, z, r, delay, hurts: 0,
      onFire: tl => { g.teleHit(tl, a, mult, { knock: 6 }); g.world.fx.pillar(tl, 0x9a6aff, 8, r * 0.7, 0.5); g.world.fx.burst(new THREE.Vector3(tl.x, 0.3, tl.z), 0xb08aff, 14, 6, 3, 0.6, true); g.shake(0.3); g.sfx('stomp'); } }, extra));
    if (p === 'sweep') {
      a.faceTo(t.pos); a.anim.setLoop('windup'); const w = 1.15 * sp;
      a.tele = [g.telegraph({ owner: a, shape: 'cone', x: a.pos.x, z: a.pos.z, facing: a.facing, r: 9, ang: 2.4, delay: w, hurts: 0,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('sweep'); g.teleHit(tl, a, 1.3, { knock: 9 }); g.world.fx.slash(a.pos, a.facing, 0xffe14a, 8, false, 1.5); g.shake(0.4); g.sfx('heavy'); } })];
      a.act(null, w + 0.7, [[w, () => a.tele = null]]);
    }
    if (p === 'slam') {
      const targets = this.phase >= 2 ? g.heroes.filter(h => h.active) : [t];
      a.anim.setLoop('windup'); const w = 1.3 * sp;
      a.tele = targets.map((h, i) => circleAt(h.pos.x, h.pos.z, 3.2, w + i * 0.18, 1.4, { layer: i }));
      a.act(null, w + targets.length * 0.18 + 0.6, [[w, () => { a.anim.setLoop(null); a.anim.play('slam'); }], [w + 0.6, () => a.tele = null]]);
    }
    if (p === 'ring') {
      a.anim.setLoop('windup'); const w = 1.6 * sp;
      a.tele = [g.telegraph({ owner: a, shape: 'donut', x: a.pos.x, z: a.pos.z, r0: 4.2, r: 13, delay: w, hurts: 0,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('roar'); g.teleHit(tl, a, 1.2, { knock: 8 }); g.world.fx.ring(a.pos, 0xa070ff, 4, 13, 0.6); g.world.fx.ring(a.pos, 0xff70c0, 4, 11, 0.5); g.shake(0.5); g.sfx('stomp'); } })];
      if (this.phase === 3) a.tele.push(g.telegraph({ owner: a, shape: 'circle', x: a.pos.x, z: a.pos.z, r: 4.6, delay: w + 1.0, hurts: 0, layer: 1,
        onFire: tl => { g.teleHit(tl, a, 1.2, { knock: 9 }); g.world.fx.ring(a.pos, 0xff70c0, 1, 5, 0.5); g.sfx('stomp'); } }));
      a.act(null, w + (this.phase === 3 ? 1.6 : 0.9), [[w + 1.0, () => a.tele = null]]);
    }
    if (p === 'orbs') {
      a.anim.play('roar');
      const n = this.phase >= 2 ? 14 : 10, ev = [];
      for (let wv = 0; wv < (this.phase >= 2 ? 2 : 1); wv++) ev.push([0.6 + wv * 0.7, () => {
        for (let i = 0; i < n; i++) g.projectile({ owner: a, pos: a.pos.clone().setY(2.2), ang: (i / n) * TAU + wv * 0.3 + a.facing, speed: 7.5, radius: 0.55, range: 24, mult: 0.55, color: 0xb070ff, size: 0.45 });
        g.sfx('enemyShot');
      }]);
      a.act(null, 1.8, ev);
    }
    if (p === 'charge') {
      a.faceTo(t.pos); a.anim.setLoop('windup'); const w = 1.15 * sp;
      const dashes = this.phase === 3 ? 2 : 1, ev = [];
      const doDash = (k) => {
        const tt = g.heroes.filter(h => h.active)[k % Math.max(1, g.heroes.filter(h => h.active).length)] || t;
        a.faceTo(tt.pos);
        a.tele = [g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: a.facing, len: 15, w: 3.6, delay: w, hurts: 0,
          onFire: tl => { a.anim.setLoop(null); a.anim.play('lunge'); g.teleHit(tl, a, 1.35, { knock: 10 }); a.vx = Math.sin(a.facing) * 30; a.vz = Math.cos(a.facing) * 30; a.dashing = true; g.shake(0.4); g.sfx('roar'); } })];
      };
      doDash(0);
      ev.push([w + 0.45, () => { a.dashing = false; a.vx *= 0.1; a.vz *= 0.1; a.tele = null; }]);
      if (dashes > 1) { ev.push([w + 0.6, () => { a.anim.setLoop('windup'); doDash(1); }]); ev.push([w * 2 + 1.05, () => { a.dashing = false; a.vx *= 0.1; a.vz *= 0.1; a.tele = null; }]); }
      a.act(null, (w + 0.9) * dashes + (dashes > 1 ? 0.3 : 0), ev);
    }
    if (p === 'meteor') { // dark meteors rain over the plaza
      a.anim.play('pray'); g.sfx('roar');
      const n = this.phase === 3 ? 16 : 11, ev = [];
      for (let i = 0; i < n; i++) ev.push([0.3 + i * 0.22, () => {
        const h = rnd() < 0.5 ? g.heroes.filter(x => x.active)[Math.floor(rnd() * 4)] : null;
        const ang = rnd() * TAU, r = Math.sqrt(rnd()) * (ARENA_R - 2);
        const x = h ? h.pos.x + rr(-1.5, 1.5) : Math.sin(ang) * r, z = h ? h.pos.z + rr(-1.5, 1.5) : Math.cos(ang) * r;
        circleAt(x, z, 2.4, 1.2, 1.0, { layer: i % 4 });
      }]);
      a.act(null, 0.3 + n * 0.22 + 0.3, ev);
      g.banner('やみの流れ星', 'warn');
    }
    if (p === 'cross') { // long beams through the boss
      a.anim.setLoop('windup'); const w = 1.35 * sp;
      const base = a.facing + (rnd() < 0.5 ? 0 : Math.PI / 4), n = this.phase === 3 ? 4 : 2;
      a.tele = [];
      for (let i = 0; i < n * 2; i++) {
        const f = base + i * Math.PI / n;
        a.tele.push(g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: f, len: 22, w: 2.4, delay: w, hurts: 0, layer: i % 3,
          onFire: tl => { if (i === 0) { a.anim.setLoop(null); a.anim.play('roar'); g.shake(0.4); g.sfx('stomp'); } g.teleHit(tl, a, 1.1, { knock: 5 });
            for (let k = 2; k < 20; k += 3) g.world.fx.burst(new THREE.Vector3(tl.x + Math.sin(f) * k, 0.6, tl.z + Math.cos(f) * k), 0xff70c0, 3, 2, 2, 0.4); } }));
      }
      a.act(null, w + 0.7, [[w, () => a.tele = null]]);
    }
    if (p === 'pull') { // drag everyone in, then explode
      a.anim.setLoop('windup'); const w = 2.0 * sp;
      g.banner('吸いこまれる！ 外へ逃げて', 'warn');
      const ev = [];
      for (let k = 0; k < 16; k++) ev.push([k * 0.11, () => {
        for (const h of g.heroes) if (h.active && h.invuln <= 0) { const ang = angTo(h.pos, a.pos), d = dist(h.pos, a.pos); if (d > 2) { h.vx += Math.sin(ang) * 1.6; h.vz += Math.cos(ang) * 1.6; } }
        g.world.fx.ring(a.pos, 0x7040c0, 2, 10, 0.25);
      }]);
      a.tele = [g.telegraph({ owner: a, shape: 'circle', x: a.pos.x, z: a.pos.z, r: 6.5, delay: w, hurts: 0,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('roar'); g.teleHit(tl, a, 1.6, { knock: 12 }); g.world.fx.ring(a.pos, 0xff70c0, 1, 7, 0.6); g.world.fx.burst(a.pos.clone().setY(2), 0xb070ff, 40, 10, 4, 0.8, true); g.shake(0.7); g.sfx('stomp'); } })];
      ev.push([w, () => a.tele = null]);
      a.act(null, w + 0.8, ev);
    }
    if (p === 'clones') { // shadow doubles appear and strike
      this.roarLite();
      const n = this.phase === 3 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const h = g.heroes.filter(x => x.active)[i % 4] || t, ang = rnd() * TAU;
        const c = g.spawnEnemy('kage', clamp(h.pos.x + Math.sin(ang) * 4, -16, 16), clamp(h.pos.z + Math.cos(ang) * 4, -16, 16));
        c.ai = new CloneAI(c); c.target = h;
      }
      g.banner('カゲ武者が現れた！', 'warn');
      a.act(null, 1.4, []);
    }
    if (p === 'warp') { // vanish and drop on a hero
      const h = g.heroes.filter(x => x.active).sort(() => rnd() - 0.5)[0] || t;
      g.world.fx.burst(a.pos.clone().setY(2), 0x6a40c0, 30, 6, 3, 0.6, true);
      a.model.group.visible = false; a.invuln = 1.6; const w = 1.2 * sp;
      const tl = circleAt(h.pos.x, h.pos.z, 4.0, w, 1.6);
      a.act(null, w + 0.8, [[w - 0.05, () => { a.pos.x = tl.x; a.pos.z = tl.z; a.model.group.visible = true; a.anim.play('slam'); }]]);
    }
    if (p === 'beam') { // rotating beam sweeping around the boss
      a.anim.setLoop('windup'); g.banner('回転ビーム！ 回避で抜けて', 'warn');
      const dir = rnd() < 0.5 ? 1 : -1, steps = 12, start = a.facing, ev = [];
      a.tele = [];
      for (let i = 0; i < steps; i++) {
        const f = start + dir * i * (TAU / steps) * 0.9;
        a.tele.push(g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: f, len: 18, w: 2.2, delay: 1.1 + i * 0.16, hurts: 0, layer: i % 3, color: 0xff3388,
          onFire: tl => { g.teleHit(tl, a, 0.8, { knock: 4 }); a.facing = f; for (let k = 2; k < 18; k += 4) g.world.fx.burst(new THREE.Vector3(tl.x + Math.sin(f) * k, 1.2, tl.z + Math.cos(f) * k), 0xff70c0, 3, 1.5, 1, 0.3); if (i % 3 === 0) g.sfx('enemyShot'); } }));
      }
      ev.push([1.1 + steps * 0.16, () => { a.anim.setLoop(null); a.tele = null; }]);
      a.act(null, 1.4 + steps * 0.16, ev);
    }
    if (p === 'puddles') { // poison shadows that linger on the ground
      a.anim.play('throw'); g.sfx('enemyShot');
      const n = 5, ev = [];
      for (let i = 0; i < n; i++) ev.push([0.3 + i * 0.12, () => {
        const h = g.heroes.filter(x => x.active)[i % 4] || t;
        const x = clamp(h.pos.x + rr(-2, 2), -17, 17), z = clamp(h.pos.z + rr(-2, 2), -17, 17);
        g.telegraph({ owner: a, shape: 'circle', x, z, r: 2.6, delay: 1.0, hurts: 0, color: 0x9a3aff, layer: i % 4,
          onFire: tl => g.addZone({ owner: a, x: tl.x, z: tl.z, r: 2.6, t: 6, tick: 0.5, dmg: 0.25, color: 0x7a2aff, hostile: true }) });
      }]);
      a.act(null, 1.2, ev);
    }
    if (p === 'combo') { // claw -> ring -> slam on everyone
      this.run('sweep');
      const ev = a.events.map(e => [e.t, e.fn]);
      ev.push([1.9, () => { const ring = 'ring'; this.lastCombo = true; a.lock = 0; this.run(ring); }]);
      a.act(null, 2.0, ev);
    }
  }
  roarLite() { const a = this.a; a.anim.play('roar'); a.game.sfx('roar'); a.game.world.fx.ring(a.pos, 0x6a40c0, 2, 8, 0.6); }
}

class CloneAI extends EnemyAI {
  constructor(a) { super(a); this.life = 7; a.cd.atk = 0.4; }
  pickTarget() { return this.a.target && this.a.target.active ? this.a.target : super.pickTarget(); }
  think(dt) {
    const a = this.a, g = a.game;
    this.life -= dt;
    if (this.life <= 0 && a.lock <= 0) { a.hp = 0; g.world.fx.burst(a.pos.clone().setY(2), 0x2a1a40, 20, 4, 2, 0.6, true); a.alive = false; a.removeT = 0.4; return; }
    super.think(dt);
  }
  attack(t) {
    const a = this.a, g = a.game; a.faceTo(t.pos); a.cd.atk = 2.2;
    a.anim.setLoop('windup');
    const c = a.forward(2.5);
    a.tele = [g.telegraph({ owner: a, shape: 'circle', x: c.x, z: c.z, r: 3.0, delay: 1.0, hurts: 0,
      onFire: tl => { a.anim.setLoop(null); a.anim.play('slam'); g.teleHit(tl, a, 1.0, { knock: 7 }); g.world.fx.ring(c, 0xff4a8a, 0.5, 3.2, 0.4); g.shake(0.3); g.sfx('stomp'); } })];
    a.act(null, 1.6, [[1.1, () => a.tele = null]], { state: 'windup' });
  }
}

// ===== game core (simulation; runs without a DOM too) =====
const DIFFS = { normal: { hp: 1, atk: 1, label: 'ふつう' }, hard: { hp: 1.45, atk: 1.4, label: 'むずかしい' } };
const WAVES = [
  { title: 'WAVE 1', sub: 'ボンボリの群れ', spawns: [['kemurin', 4], ['kemurin', 4, 5]] },
  { title: 'WAVE 2', sub: 'ヒトツガサの鬼火に注意', spawns: [['kemurin', 5], ['hitotsume', 3, 1.5], ['kemurin', 4, 8]] },
  { title: 'WAVE 3', sub: '大物ドンガラ出現', spawns: [['dossun', 1], ['kemurin', 5, 1.5], ['hitotsume', 3, 6], ['dossun', 1, 12]] },
  { title: 'BOSS', sub: 'クラヤミ大王', spawns: [['kurayami', 1]], boss: true },
];
const TIME_LIMIT = 420;

class Game {
  constructor(opts = {}) {
    this.world = new World();
    this.ui = opts.ui || null;
    this.actors = []; this.heroes = []; this.projectiles = []; this.telegraphs = []; this.zones = []; this.timers = [];
    this.time = 0; this.diff = DIFFS.normal; this.state = 'menu'; this.hitstopT = 0; this.shakeV = 0; this.players = []; this.netLog = null; this.netSeq = 0; this.uid = 0;
    this.waveIdx = -1; this.waveT = 0; this.pending = []; this.clock = 0;
    this.projGeo = new THREE.SphereGeometry(1, 10, 8);
  }
  get player() { return this.players[0] || null; }
  set player(v) { this.players[0] = v; }
  rec(...a) { if (this.netLog) { this.netLog.push([++this.netSeq, this.time, ...a]); if (this.netLog.length > 60) this.netLog.splice(0, 20); } }
  sfx(n) { Sound.play(n); this.rec('s', n); }
  shake(v) { this.shakeV = Math.max(this.shakeV, v); if (v >= 0.3) this.rec('k', Math.round(v * 10)); }
  hitstop(t) { this.hitstopT = Math.max(this.hitstopT, t); }
  banner(text, kind) { this.ui && this.ui.banner(text, kind); this.rec('n', text, kind || ''); }
  floatText(a, text, kind) { this.ui && this.ui.floatText(a.pos.x, a.heightY + 0.3, a.pos.z, text, kind); this.rec('d', r1(a.pos.x), r1(a.heightY + 0.3), r1(a.pos.z), text, kind || 'buff'); }
  swapTo(h, slot = 0) {
    const p = this.players[slot];
    if (!h || h === p || !h.active || this.state !== 'play' || this.players.includes(h)) return false;
    if ((this.swapCds[slot] || 0) > 0 && p && p.active) return false;
    if (p) { p.isPlayer = false; p.ai = new HeroAI(p); p.input.attack = false; p.slot = -1; }
    h.isPlayer = true; h.ai = null; h.input.mx = h.input.mz = 0; h.input.attack = false; h.slot = slot;
    this.players[slot] = h; this.swapCds[slot] = 1.2;
    h.gauge = Math.min(100, h.gauge + 4); h.invuln = Math.max(h.invuln, 0.3);
    this.world.fx.ring(h.pos, new THREE.Color(h.def.color).getHex(), 0.4, 2.4, 0.4); this.world.fx.rise(h.pos, 0xffffff, 8, 0.5, 0.6);
    this.sfx('revive'); if (slot === 0) this.ui && this.ui.onSwap(h);
    return true;
  }
  get swapCd() { return this.swapCds ? this.swapCds[0] || 0 : 0; }
  swapNext(slot = 0) {
    const i = this.heroes.indexOf(this.players[slot]);
    for (let k = 1; k < this.heroes.length; k++) { const h = this.heroes[(i + k) % this.heroes.length]; if (h.active && !this.players.includes(h)) return this.swapTo(h, slot); }
    return false;
  }
  onSpecial(a) {
    this.sfx('special');
    this.world.fx.ring(a.pos, new THREE.Color(a.def.color).getHex(), 0.5, 4, 0.5);
    this.world.fx.rise(a.pos, 0xffffff, 14, 0.7, 0.9);
    if (a === this.players[0] && !this.netLog) this.hitstop(0.35);
    this.ui && this.ui.cutIn(a); this.rec('c', a.id);
  }
  later(delay, evs) { for (const [t, fn] of evs) this.timers.push({ t: delay + t, fn }); }

  clear() {
    for (const a of this.actors) a.dispose();
    for (const p of this.projectiles) this.world.scene.remove(p.mesh);
    for (const t of this.telegraphs) t.remove();
    for (const z of this.zones) this.world.scene.remove(z.mesh);
    this.actors = []; this.heroes = []; this.projectiles = []; this.telegraphs = []; this.zones = []; this.timers = [];
  }
  start(cfg, diffKey = 'normal', opts = {}) {
    this.clear();
    if (typeof cfg === 'string') cfg = { leader: cfg, party: DEFAULT_PARTY.includes(cfg) ? DEFAULT_PARTY : [cfg, ...DEFAULT_PARTY.slice(1)] };
    const party = cfg.party.slice(0, 4), heroKind = cfg.leader || party[0];
    this.levels = opts.levels || {}; this.gear = opts.gear || {}; this.loot = { cloth: 0, fang: 0 }; this.swapCds = [0, 0]; this.players = [];
    this.diff = DIFFS[diffKey] || DIFFS.normal; this.diffKey = diffKey;
    this.time = 0; this.clock = 0; this.result = null; this.boss = null; this.hitstopT = 0; this.shakeV = 0; this.waveIdx = -1; this.pending = []; this.waveT = 2.2;
    party.forEach((k, i) => {
      const a = new Actor(this, k, 0, (i - 1.5) * 1.8, 6);
      a.ai = new HeroAI(a);
      if (k === heroKind) { a.isPlayer = true; a.slot = 0; this.players[0] = a; if (!opts.autopilot) a.ai = null; }
      if (opts.guestHero && k === opts.guestHero) { a.isPlayer = true; a.slot = 1; a.remote = true; this.players[1] = a; a.ai = null; }
      this.actors.push(a); this.heroes.push(a);
    });
    this.state = 'play';
    this.stats = { waveTimes: [] };
    this.banner('出動！ よるのまち広場', 'big');
  }
  spawnEnemy(kind, x, z) {
    const a = new Actor(this, kind, 1, x, z);
    a.ai = ENEMIES[kind].boss ? new BossAI(a) : new EnemyAI(a);
    if (ENEMIES[kind].boss) { a.breakMax = a.maxHp * 0.08; this.boss = a; }
    a.facing = angTo(a.pos, { x: 0, z: 0 });
    this.actors.push(a);
    this.world.fx.burst(new THREE.Vector3(x, 0.8, z), 0x9a70ff, 14, 3, 2, 0.6, true);
    this.world.fx.ring(a.pos, 0x9a70ff, 0.4, 1.8 * (a.def.boss ? 3 : 1), 0.5);
    return a;
  }
  nextWave() {
    this.waveIdx++;
    if (this.waveIdx > 0) this.stats.waveTimes.push(Math.round(this.clock));
    if (this.waveIdx >= WAVES.length) { this.finish(true); return; }
    const w = WAVES[this.waveIdx];
    this.banner(w.title + '\n' + w.sub, w.boss ? 'boss' : 'big');
    this.sfx(w.boss ? 'roar' : 'wave');
    if (w.boss) { Sound.music('boss'); }
    // revive downed heroes between waves
    for (const h of this.heroes) if (h.downed) this.reviveHero(h, 0.35, null);
    for (const s of w.spawns) this.pending.push({ kind: s[0], n: s[1], t: s[2] || 0.6 });
  }
  spawnGroup(kind, n) {
    const base = rnd() * TAU;
    for (let i = 0; i < n; i++) {
      const ang = base + (i / n) * 1.4 - 0.7, r = kind === 'kurayami' ? 0 : ARENA_R - 3 - rnd() * 3;
      const x = kind === 'kurayami' ? 0 : Math.sin(ang) * r, z = kind === 'kurayami' ? -6 : Math.cos(ang) * r;
      this.spawnEnemy(kind, x, z);
    }
  }
  finish(win) {
    if (this.state !== 'play') return;
    this.state = 'result';
    const t = Math.round(this.clock);
    const party = this.heroes.map(h => ({ kind: h.kind, name: h.def.name, color: h.def.color, dmg: Math.round(h.stats.dmg), heal: Math.round(h.stats.heal), downs: h.stats.downs, revives: h.stats.revives, player: h.isPlayer }));
    const downs = party.reduce((s, p) => s + p.downs, 0);
    let score = 0;
    if (win) score = 100 - Math.max(0, (t - 180) / 4) - downs * 6 + (this.diffKey === 'hard' ? 10 : 0);
    const rank = !win ? '-' : score >= 85 ? 'S' : score >= 70 ? 'A' : score >= 50 ? 'B' : 'C';
    const mvp = party.reduce((b, p) => (p.dmg + p.heal * 1.2 + p.revives * 300) > (b.dmg + b.heal * 1.2 + b.revives * 300) ? p : b, party[0]);
    const loot = { cloth: this.loot.cloth, fang: this.loot.fang, crystal: 0, horn: 0, gold: 0 };
    if (win) {
      const hard = this.diffKey === 'hard';
      loot.crystal = (hard ? 4 : 2) + (rank === 'S' ? 2 : rank === 'A' ? 1 : 0) + Math.floor(rnd() * 2);
      loot.horn = (hard ? 1 : 0) + (rnd() < (hard ? 0.6 : 0.45) ? 1 : 0);
      loot.gold = rank === 'S' ? (hard ? 2 : 1) : 0;
    } else { loot.cloth = Math.floor(loot.cloth / 2); loot.fang = Math.floor(loot.fang / 2); }
    const xp = Math.round(((win ? 150 : 50) + 30 * Math.max(0, Math.min(this.waveIdx, 4))) * (this.diffKey === 'hard' ? 1.5 : 1));
    this.result = { xp, loot, win, time: t, party, downs, rank, mvp: mvp.kind, waveReached: this.waveIdx + 1, bossHp: this.boss ? this.boss.hp / this.boss.maxHp : 1 };
    for (const h of this.heroes) if (h.active) { h.cancelAction(); h.anim.setLoop(win ? 'victory' : null); }
    this.sfx(win ? 'win' : 'lose');
    Sound.music('calm');
    this.ui && this.ui.showResult(this.result);
  }

  // ---------- combat ----------
  foesOf(a) { return this.actors.filter(o => o.team !== a.team && o.active); }
  melee(a, range, arc, mult, o = {}) {
    let n = 0;
    for (const t of this.foesOf(a)) {
      if (o.hitSet && o.hitSet.has(t)) continue;
      const d = dist(a.pos, t.pos) - t.radius;
      if (d > range) continue;
      if (!o.noFace && arc < TAU && Math.abs(angWrap(angTo(a.pos, t.pos) - a.facing)) > arc / 2 && d > 0.4) continue;
      o.hitSet && o.hitSet.add(t);
      this.damage(t, a.atk * mult, a, o); n++;
    }
    return n;
  }
  aoe(a, c, r, mult, o = {}) {
    let n = 0;
    for (const t of this.foesOf(a)) {
      if (dist(c, t.pos) - t.radius > r) continue;
      this.damage(t, a.atk * mult, a, Object.assign({ from: c }, o)); n++;
    }
    return n;
  }
  teleHit(tl, a, mult, o = {}) {
    for (const h of this.actors) {
      if (h.team === a.team || !h.active) continue;
      if (tl.contains(h)) this.damage(h, a.atk * mult, a, Object.assign({ from: { x: tl.x, z: tl.z } }, o));
    }
  }
  damage(t, amt, src, o = {}) {
    if (!t.active || this.state !== 'play') return 0;
    if (t.invuln > 0) { this.floatText(t, 'MISS', 'miss'); return 0; }
    let crit = false;
    if (src && src.isHero) { crit = o.crit || rnd() < 0.12 + src.mods.crit; if (crit) amt *= 1.6; if (t.def.boss) amt *= src.mods.boss; }
    amt *= 0.9 + rnd() * 0.2;
    if (t.breakStun > 0) amt *= 1.5;
    amt *= 1 - t.dr; if (t.isHero) amt *= 1 - t.mods.dr;
    if (o.slow) t.slowT = Math.max(t.slowT, o.slow);
    amt = Math.max(1, Math.round(amt));
    let absorbed = 0;
    if (t.shield > 0) { absorbed = Math.min(t.shield, amt); t.shield -= absorbed; }
    const real = amt - absorbed;
    t.hp -= real; t.flash = 0.08;
    t.stats.taken += real;
    if (src) {
      src.stats.dmg += amt;
      if (src.isHero) src.gauge = Math.min(100, src.gauge + (amt / src.atk) * 0.75 * (o.gaugeMul || 1) * src.mods.gauge);
    }
    if (t.isHero) t.gauge = Math.min(100, t.gauge + (amt / t.maxHp) * 45);
    // feedback
    const hp = new THREE.Vector3(t.pos.x, t.heightY * 0.6, t.pos.z);
    this.world.fx.burst(hp, t.isHero ? 0xff5a5a : (crit ? 0xffe14a : 0xffffff), crit ? 10 : 6, 4, 2, 0.35);
    const nk = t.isHero ? 'hurt' : crit ? 'crit' : (src && src.isPlayer ? 'normal' : 'ally');
    this.ui && this.ui.dmgNumber(t.pos.x, t.heightY + 0.2, t.pos.z, amt, nk); this.rec('d', r1(t.pos.x), r1(t.heightY + 0.2), r1(t.pos.z), amt, nk);
    if (t === this.players[0]) { this.shake(0.25); this.ui && this.ui.hurtFlash(); }
    if (crit) this.sfx('crit'); else this.sfx('hit');
    // knockback / stagger
    const armored = t.def.armor && !(t.def.boss ? false : t.lock <= 0);
    if (o.knock && !(t.def.boss)) {
      const from = o.from || src.pos; const ang = Math.atan2(t.pos.x - from.x, t.pos.z - from.z);
      const k = o.knock * (t.def.armor ? 0.25 : 1) * (t.isHero ? 0.6 : 1);
      t.vx += Math.sin(ang) * k; t.vz += Math.cos(ang) * k;
    }
    if (o.stagger && !t.isHero && !t.def.armor && t.lock > 0 && t.state === 'windup' && o.heavy) {
      t.cancelAction(); t.anim.play('hit'); t.cd.atk = Math.max(t.cd.atk, 0.8);
    } else if (o.stagger && !t.isHero && !t.def.armor && t.lock <= 0) t.anim.play('hit');
    if (t.isHero && real > t.maxHp * 0.08 && t.lock <= 0) t.anim.play('hit');
    if (o.stun && !t.def.boss && t.hp > 0) { t.cancelAction(); t.stun = o.stun; t.anim.setLoop('stun'); this.floatText(t, 'ピヨリ', 'buff'); }
    // boss break
    if (t.def.boss && src && src.isHero && t.breakStun <= 0) {
      t.breakVal += amt * (o.breakMul || 1); t.breakT = 3;
      if (t.breakVal >= t.breakMax) {
        t.breakVal = 0; t.breakStun = 5.5; t.cancelAction(); t.stun = 5.5; t.anim.setLoop('stun');
        this.banner('ブレイク！ 大チャンス', 'break'); this.sfx('break'); this.shake(0.6); this.hitstop(0.12);
        this.world.fx.burst(new THREE.Vector3(t.pos.x, 4, t.pos.z), 0xffe14a, 40, 10, 5, 0.8, true);
        setTimeout0(this, 5.5, () => { t.breakStun = 0; });
      }
    }
    if (t.hp <= 0) this.kill(t, src);
    return amt;
  }
  heal(t, amt, src, quiet) {
    if (!t.active) return;
    if (src && src.mods && !quiet) amt *= src.mods.heal;
    const before = t.hp; t.hp = Math.min(t.maxHp, t.hp + amt);
    const real = t.hp - before;
    if (src) { src.stats.heal += real; if (src.isHero && src !== t) src.gauge = Math.min(100, src.gauge + real / t.maxHp * 30); }
    if (!quiet && real > 1) { this.ui && this.ui.dmgNumber(t.pos.x, t.heightY + 0.2, t.pos.z, Math.round(real), 'heal'); this.rec('d', r1(t.pos.x), r1(t.heightY + 0.2), r1(t.pos.z), Math.round(real), 'heal'); this.world.fx.rise(t.pos, 0x8dffb5, 5, 0.5, 0.8); }
  }
  lowestAlly(a, range) {
    let best = null, bf = 1.01;
    for (const h of this.heroes) { if (!h.active || dist(h.pos, a.pos) > range) continue; const f = h.hp / h.maxHp; if (f < bf) { bf = f; best = h; } }
    return bf < 0.98 ? best : null;
  }
  kill(t, src) {
    if (t.isHero) {
      t.hp = 0; t.downed = true; t.revive = 0; t.stats.downs++; t.cancelAction(); t.stun = 0; t.taunt = 0; t.shield = 0; t.regenT = 0;
      t.anim.setLoop(null); t.anim.play('down'); this.sfx('down');
      this.banner(t.isPlayer && this.heroes.some(h => h.active) ? t.def.name + ' がやられた！\n交代して仲間で助けに行こう' : t.def.name + ' がやられた！ そばで蘇生ボタンを連打', 'warn');
      if (this.heroes.every(h => !h.active)) this.later(1.2, [[0, () => this.finish(false)]]);
      return;
    }
    t.alive = false; t.hp = 0; t.removeT = 1.6; t.cancelAction(); t.stun = 0; t.anim.setLoop(null); t.anim.play('down');
    this.world.fx.burst(new THREE.Vector3(t.pos.x, 1, t.pos.z), 0xb48cff, t.def.boss ? 60 : 18, t.def.boss ? 10 : 4, 3, 0.9, true);
    this.world.fx.rise(t.pos, 0xe0d0ff, 10, 0.8, 1.2);
    if (src && src.isHero) src.gauge = Math.min(100, src.gauge + t.def.gauge);
    if (this.loot && this.state === 'play') { if (t.kind === 'dossun') this.loot.fang++; else if (!t.def.boss && t.kind !== 'kage' && rnd() < 0.4) this.loot.cloth++; }
    for (const h of this.heroes) if (h.active && h !== src) h.gauge = Math.min(100, h.gauge + t.def.gauge * 0.3);
    if (t.def.boss) {
      this.hitstop(0.35); this.shake(1);
      for (const e of this.actors) if (e.team === 1 && e.active) { e.hp = 0; this.kill(e, null); }
      this.banner('クラヤミ大王をたおした！', 'big');
    }
  }
  nearDowned(a, range = 2.2) {
    if (!a || !a.active) return null;
    let best = null, bd = range;
    for (const h of this.heroes) if (h.downed && h !== a) { const d = dist(h.pos, a.pos); if (d < bd) { bd = d; best = h; } }
    return best;
  }
  reviveTap(a) {
    const h = this.nearDowned(a); if (!h || this.state !== 'play') return false;
    const zone = this.zones.some(z => z.heal && dist(z, h.pos) < z.r) ? 1.5 : 1;
    h.revive += 0.075 * a.mods.revive * zone; h.reviveT = 0.6;
    if (a === this.players[0]) this.sfx('tap');
    if (rnd() < 0.5) this.world.fx.rise(h.pos, 0xffe8a0, 2, 0.4, 0.6);
    if (h.revive >= 1) this.reviveHero(h, 0.4, a);
    return true;
  }
  reviveHero(h, frac, src) {
    h.downed = false; h.hp = Math.max(1, h.maxHp * frac); h.invuln = 1.5; h.anim.action = null; h.anim.play('victory');
    h.anim.action = null;
    if (src) { src.stats.revives++; }
    this.world.fx.pillar(h.pos, 0xffe8a0, 5, 0.8, 0.7); this.world.fx.rise(h.pos, 0xffe8a0, 12, 0.6, 1);
    this.sfx('revive'); this.floatText(h, '復活！', 'heal');
  }
  projectile(o) {
    const mesh = new THREE.Mesh(this.projGeo, new THREE.MeshBasicMaterial({ color: o.color }));
    mesh.scale.setScalar(o.size || 0.25); mesh.position.copy(o.pos);
    this.world.scene.add(mesh);
    const p = Object.assign({ id: ++this.uid, team: o.owner.team, mesh, traveled: 0, hit: new Set() }, o);
    p.pos = o.pos.clone();
    this.projectiles.push(p);
  }
  telegraph(o) { const t = new Telegraph(this, o); t.id = ++this.uid; this.telegraphs.push(t); if (o.hurts === 0) this.sfx('warn'); return t; }
  addZone(z) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(z.r, 40), new THREE.MeshBasicMaterial({ color: z.color, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2; m.position.set(z.x, 0.05, z.z); this.world.scene.add(m);
    z.mesh = m; z.acc = 0; z.max = z.t; z.id = ++this.uid; this.zones.push(z);
  }

  // ---------- main step ----------
  step(dt) {
    if (this.hitstopT > 0) { this.hitstopT -= dt; dt *= 0.05; }
    this.time += dt;
    if (this.state === 'play') this.clock += dt;
    if (this.swapCds) for (let i = 0; i < 2; i++) if (this.swapCds[i] > 0) this.swapCds[i] -= dt;
    // timers
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.fn(); } }
    for (const a of this.actors) a.update(dt);
    this.separate();
    // revive gauge: filled by tapping the revive button next to a fallen ally, it drains when nobody taps
    if (this.state === 'play') for (const h of this.heroes) if (h.downed) {
      if (h.reviveT > 0) h.reviveT -= dt; else h.revive = Math.max(0, h.revive - dt * 0.15);
    }
    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.homing && p.homing.active) { const want = Math.atan2(p.homing.pos.x - p.pos.x, p.homing.pos.z - p.pos.z); p.ang = angLerp(p.ang, want, Math.min(1, dt * 8)); }
      const step = p.speed * dt;
      p.pos.x += Math.sin(p.ang) * step; p.pos.z += Math.cos(p.ang) * step; p.traveled += step;
      p.mesh.position.copy(p.pos);
      if (rnd() < 0.7) this.world.fx.small.emit(p.pos.x, p.pos.y, p.pos.z, 0, 0.3, 0, p.color, 0.3);
      let dead = p.traveled > p.range;
      for (const t of this.actors) {
        if (t.team === p.team || !t.active || p.hit.has(t)) continue;
        if (dist2(t.pos, p.pos) < (t.radius + p.radius) ** 2) {
          p.hit.add(t);
          this.damage(t, p.owner.atk * p.mult, p.owner.alive ? p.owner : null, { knock: p.knock || 1, from: p.pos, stagger: true, breakMul: p.breakMul });
          this.world.fx.burst(p.pos, p.color, 8, 3, 1.5, 0.35);
          p.onHit && p.onHit(t, p);
          if (!p.pierce) { dead = true; break; }
        }
      }
      if (dead) { this.world.scene.remove(p.mesh); p.mesh.material.dispose(); this.projectiles.splice(i, 1); }
    }
    // telegraphs
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const t = this.telegraphs[i];
      if (t.owner && (!t.owner.alive || t.owner.stun > 0) && !t.done) t.remove();
      if (!t.done) t.update(dt);
      if (t.done) this.telegraphs.splice(i, 1);
    }
    // zones
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]; z.t -= dt; z.acc += dt;
      z.mesh.material.opacity = 0.18 + 0.08 * Math.sin(this.time * 6);
      if (rnd() < 0.5) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * z.r; this.world.fx.small.emit(z.x + Math.sin(a) * r, 0.1, z.z + Math.cos(a) * r, 0, 1.6, 0, z.color, 0.8); }
      if (z.acc >= z.tick) { z.acc -= z.tick;
        if (z.heal) for (const h of this.heroes) if (h.active && dist(h.pos, z) < z.r) this.heal(h, h.maxHp * z.heal * (z.owner.mods ? z.owner.mods.heal : 1), z.owner, true);
        if (z.dmg) for (const e of this.actors) if (e.active && e.team !== z.owner.team && dist(e.pos, z) < z.r + e.radius * 0.5) {
          this.damage(e, z.owner.atk * z.dmg, z.owner.alive ? z.owner : null, { slow: z.slow, breakMul: z.breakMul, gaugeMul: 0.5 });
        }
        if (z.storm) for (let k = 0; k < 6; k++) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * z.r; this.world.fx.small.emit(z.x + Math.sin(a) * r, 4, z.z + Math.cos(a) * r, rr(-2, 2), -6, rr(-2, 2), 0xffffff, 0.7); }
      }
      if (z.t <= 0) { this.world.scene.remove(z.mesh); z.mesh.geometry.dispose(); this.zones.splice(i, 1); }
    }
    // remove dead enemies
    for (let i = this.actors.length - 1; i >= 0; i--) { const a = this.actors[i]; if (!a.alive && a.removeT <= 0) { a.dispose(); this.actors.splice(i, 1); } }
    // waves
    if (this.state === 'play') {
      for (let i = this.pending.length - 1; i >= 0; i--) { const p = this.pending[i]; p.t -= dt; if (p.t <= 0) { this.pending.splice(i, 1); this.spawnGroup(p.kind, p.n); } }
      const enemiesLeft = this.actors.some(a => a.team === 1 && a.alive) || this.pending.length;
      if (!enemiesLeft) { this.waveT -= dt; if (this.waveT <= 0) { this.waveT = 3.0; this.nextWave(); } }
      if (this.clock > TIME_LIMIT) { this.banner('時間切れ…', 'warn'); this.finish(false); }
    }
    this.world.update(dt, this.time);
    if (this.shakeV > 0) this.shakeV = Math.max(0, this.shakeV - dt * 2.5);
  }
  separate() {
    const A = this.actors;
    for (let i = 0; i < A.length; i++) {
      const a = A[i]; if (!a.alive || a.downed) continue;
      for (let j = i + 1; j < A.length; j++) {
        const b = A[j]; if (!b.alive || b.downed) continue;
        const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, r = (a.radius + b.radius) * 0.85, d2 = dx * dx + dz * dz;
        if (d2 < r * r && d2 > 1e-6) {
          const d = Math.sqrt(d2), push = (r - d) * 0.5, nx = dx / d, nz = dz / d;
          const wa = a.def.boss ? 0.1 : b.def.boss ? 1.9 : 1, wb = 2 - wa;
          a.pos.x -= nx * push * wa; a.pos.z -= nz * push * wa; b.pos.x += nx * push * wb; b.pos.z += nz * push * wb;
        }
      }
    }
  }
}
function setTimeout0(game, t, fn) { game.timers.push({ t, fn }); }
function r1(v) { return Math.round(v * 10) / 10; }

// ===== two-phone play: the host runs the battle, the friend's phone mirrors it =====
// Everything travels in room "presence" (about 4 KiB, ~30 updates a second),
// so the friend only needs to be able to open the page.
const KINDS = Object.keys(MODELS);
const ANIM_NAMES = Object.keys(ANIMS);
const SHAPES = ['circle', 'cone', 'donut', 'line'];
const NUM_KINDS = ['normal', 'crit', 'hurt', 'heal', 'ally', 'miss', 'buff'];
const q10 = v => Math.round(v * 10);

// ---------- host side ----------
Game.prototype.enableNet = function () {
  this.netLog = [];
  const fx = this.world.fx, g = this;
  if (!fx._wrapped) {
    fx._wrapped = true;
    const ring = fx.ring.bind(fx), slash = fx.slash.bind(fx), pillar = fx.pillar.bind(fx);
    fx.ring = (p, color, r0, r1v, life = 0.4, y = 0.1) => { ring(p, color, r0, r1v, life, y); if (g.netLog) g.rec('r', q10(p.x), q10(p.z), color, q10(r0), q10(r1v), q10(life), q10(y)); };
    fx.slash = (p, f, color, radius = 1.8, flip, y = 0.9) => { slash(p, f, color, radius, flip, y); if (g.netLog) g.rec('l', q10(p.x), q10(p.z), Math.round(f * 100), color, q10(radius), q10(y)); };
    fx.pillar = (p, color, h = 6, r = 0.8, life = 0.6) => { pillar(p, color, h, r, life); if (g.netLog) g.rec('p', q10(p.x), q10(p.z), color, q10(h), q10(r), q10(life)); };
  }
};
Game.prototype.disableNet = function () { this.netLog = null; };
// input sent by the friend: absolute stick + counters for button presses (so a dropped update loses nothing)
Game.prototype.applyRemoteInput = function (inp) {
  const a = this.players[1]; if (!a || !inp) return;
  const last = this._remoteLast || (this._remoteLast = { s: inp.s || 0, p: inp.p || 0, r: inp.r || 0, w: inp.w || 0, v: inp.v || 0 });
  a.input.mx = clamp(+inp.mx || 0, -1, 1); a.input.mz = clamp(+inp.mz || 0, -1, 1); a.input.attack = !!inp.a;
  if ((inp.s | 0) > last.s) a.input.skill = true;
  if ((inp.p | 0) > last.p) a.input.special = true;
  if ((inp.r | 0) > last.r) a.input.roll = true;
  if ((inp.w | 0) > last.w) this.swapNext(1);
  if ((inp.v | 0) > last.v) a.input.taps += Math.min(6, (inp.v | 0) - last.v);
  last.s = inp.s | 0; last.p = inp.p | 0; last.r = inp.r | 0; last.w = inp.w | 0; last.v = inp.v | 0;
};
Game.prototype.snapshot = function (gid, budget = 3700) {
  const me = this.players[1];
  const s = { g: gid, st: this.state === 'play' ? 0 : 1, c: q10(this.clock), w: this.waveIdx, me: me ? me.id : 0, hp: this.players[0] ? this.players[0].id : 0,
    pt: this.heroes.map(h => KINDS.indexOf(h.kind)), mu: this.boss && this.boss.alive ? 1 : 0, a: [], t: [], p: [], z: [], e: [] };
  for (const a of this.actors) {
    let fl = (a.alive ? 1 : 0) | (a.downed ? 2 : 0) | (a.stun > 0 ? 4 : 0) | (a.taunt > 0 ? 8 : 0) | (a.breakStun > 0 ? 16 : 0) | (a.enraged ? 32 : 0) |
      (a.model.group.visible ? 0 : 64) | (a.flash > 0 ? 128 : 0) | (a.shield > 0 ? 256 : 0);
    const row = [a.id, KINDS.indexOf(a.kind), q10(a.pos.x), q10(a.pos.z), Math.round(a.facing * 100), Math.round(a.hp), a.maxHp, fl,
      a.anim.action ? ANIM_NAMES.indexOf(a.anim.aname) : -1, a.anim.seq || 0, a.anim.loopName ? ANIM_NAMES.indexOf(a.anim.loopName) : -1];
    if (a.isHero) row.push(Math.round(a.gauge), Math.round(a.revive * 100));
    if (a.def.boss) row.push(Math.round((a.breakStun > 0 ? 1 : a.breakVal / a.breakMax) * 100));
    s.a.push(row);
  }
  if (me) s.mc = [q10(Math.max(0, me.cd.skill)), q10(me.skillCd), q10(Math.max(0, me.cd.roll)), q10(Math.max(0, this.swapCds[1] || 0))];
  for (const t of this.telegraphs) if (!t.done) s.t.push([t.id, SHAPES.indexOf(t.shape), q10(t.x), q10(t.z), Math.round((t.facing || 0) * 100),
    q10(t.r || t.len || 0), q10(t.shape === 'cone' ? t.ang : t.shape === 'donut' ? t.r0 : t.shape === 'line' ? t.w : 0), t.color || 0, q10(t.t), q10(t.delay), t.layer || 0]);
  for (const z of this.zones) s.z.push([z.id, q10(z.x), q10(z.z), q10(z.r), z.color]);
  if (this.state !== 'play' && this.result) s.r = this.result;
  // events from the last ~0.6 s; projectiles and events are trimmed to keep within the presence budget
  const recent = (this.netLog || []).filter(e => this.time - e[1] < 0.6);
  const seenSfx = new Set();
  for (let i = recent.length - 1; i >= 0; i--) { const e = recent[i]; if (e[2] === 's') { if (seenSfx.has(e[3])) continue; seenSfx.add(e[3]); } s.e.unshift([e[0], ...e.slice(2)]); }
  const projs = this.projectiles.slice(-28).map(p => [p.id, q10(p.pos.x), q10(p.pos.y), q10(p.pos.z), p.color, Math.round((p.size || 0.25) * 100)]);
  s.p = projs;
  let txt = JSON.stringify(s);
  while (txt.length > budget && (s.e.length > 4 || s.p.length > 6)) {
    if (s.e.length > 4) s.e.splice(0, Math.ceil(s.e.length / 4)); else s.p.splice(0, Math.ceil(s.p.length / 3));
    txt = JSON.stringify(s);
  }
  return s;
};

// ---------- friend side: a puppet world that follows the host ----------
class MirrorGame extends Game {
  constructor(opts) { super(opts); this.byId = new Map(); this.teleById = new Map(); this.projById = new Map(); this.zoneById = new Map(); this.lastSeq = 0; this.gid = null; this.swapCds = [0, 0]; this.lastSnapAt = 0; }
  reset() { this.clear(); this.byId.clear(); this.teleById.clear(); for (const p of this.projById.values()) this.world.scene.remove(p.mesh); this.projById.clear(); this.zoneById.clear(); this.boss = null; this.result = null; this.lastSeq = 0; this.players = []; }
  apply(s, now) {
    if (!s || !Array.isArray(s.a)) return;
    this.lastSnapAt = now;
    if (s.g !== this.gid) { this.reset(); this.gid = s.g; this.state = 'play'; this.startClock = s.c; }
    this.clock = (s.c || 0) / 10; this.waveIdx = s.w | 0;
    if (s.mu !== this.musicMode) { this.musicMode = s.mu; Sound.music(s.mu ? 'boss' : 'calm'); }
    // actors
    const seen = new Set();
    for (const row of s.a) {
      const [id, ki, x, z, f, hp, maxHp, fl, an, sq, lp, gauge, rev] = row;
      const kind = KINDS[ki]; if (!kind || !(MODELS[kind] && (HEROES[kind] || ENEMIES[kind]))) continue;
      seen.add(id);
      let a = this.byId.get(id);
      if (!a) {
        a = new Actor(this, kind, HEROES[kind] && !ENEMIES[kind] ? 0 : 1, x / 10, z / 10); a.netId = id; a.lastSeq = sq; a.tx = x / 10; a.tz = z / 10; a.facing = f / 100;
        this.byId.set(id, a); this.actors.push(a); if (a.isHero) this.heroes.push(a);
        if (a.def.boss) { this.boss = a; a.breakMax = 1; }
      }
      a.tx = x / 10; a.tz = z / 10; a.tf = f / 100;
      const prevHp = a.hp; a.hp = hp; a.maxHp = maxHp;
      a.alive = !!(fl & 1); a.downed = !!(fl & 2); a.stun = fl & 4 ? 1 : 0; a.taunt = fl & 8 ? 1 : 0; a.breakStun = fl & 16 ? 1 : 0; a.enraged = !!(fl & 32);
      a.model.group.visible = !(fl & 64); if (fl & 128) a.flash = 0.08; a.shield = fl & 256 ? 1 : 0;
      if (a.isHero) { a.gauge = gauge || 0; a.revive = (rev || 0) / 100; }
      if (a.def.boss) { a.breakVal = (row[11] || 0) / 100; }
      if (sq !== a.lastSeq) { a.lastSeq = sq; if (an >= 0) a.anim.play(ANIM_NAMES[an]); }
      const ln = lp >= 0 ? ANIM_NAMES[lp] : null; if (ln !== (a.anim.loopName || null)) a.anim.setLoop(ln);
      if (!a.alive && a.removeT < 0) a.removeT = 99;
      a.isPlayer = id === s.me || id === s.hp; a.slot = id === s.me ? 0 : id === s.hp ? 1 : -1;
      if (id === s.me && prevHp > hp && this.ui && this.state === 'play') { this.ui.hurtFlash(); this.shakeV = Math.max(this.shakeV, 0.25); }
    }
    for (const [id, a] of this.byId) if (!seen.has(id)) { a.dispose(); this.byId.delete(id); this.actors.splice(this.actors.indexOf(a), 1); const hi = this.heroes.indexOf(a); if (hi >= 0) this.heroes.splice(hi, 1); if (this.boss === a) this.boss = null; }
    // keep the party in the host's order for the HUD
    if (Array.isArray(s.pt)) this.heroes.sort((p, q) => s.pt.indexOf(KINDS.indexOf(p.kind)) - s.pt.indexOf(KINDS.indexOf(q.kind)));
    const me = this.byId.get(s.me);
    const changed = me && this.players[0] !== me;
    this.players[0] = me || null;
    if (me && Array.isArray(s.mc)) { me.cd.skill = s.mc[0] / 10; me.skillCd = Math.max(0.1, s.mc[1] / 10); me.cd.roll = s.mc[2] / 10; this.swapCds[0] = s.mc[3] / 10; }
    if (changed && this.ui && this.ui.pm) this.ui.onSwap(me, true);
    // telegraphs
    const tseen = new Set();
    for (const r of s.t || []) {
      const [id, si, x, z, f, a1, a2, color, t, delay, layer] = r; tseen.add(id);
      let tl = this.teleById.get(id);
      if (!tl) {
        const shape = SHAPES[si]; if (!shape) continue;
        const o = { shape, x: x / 10, z: z / 10, facing: f / 100, delay: Math.max(0.1, delay / 10), color: color || 0xff3355, layer, hurts: -1 };
        if (shape === 'circle') o.r = a1 / 10; if (shape === 'cone') { o.r = a1 / 10; o.ang = a2 / 10; }
        if (shape === 'donut') { o.r = a1 / 10; o.r0 = a2 / 10; } if (shape === 'line') { o.len = a1 / 10; o.w = a2 / 10; }
        tl = new Telegraph(this, o); this.teleById.set(id, tl);
      }
      if (!tl.done) tl.t = Math.max(tl.t, t / 10);
    }
    for (const [id, tl] of this.teleById) if (!tseen.has(id)) { if (!tl.done) tl.remove(); this.teleById.delete(id); }
    // projectiles
    const pseen = new Set();
    for (const r of s.p || []) {
      const [id, x, y, z, color, size] = r; pseen.add(id);
      let p = this.projById.get(id);
      if (!p) { const mesh = new THREE.Mesh(this.projGeo, new THREE.MeshBasicMaterial({ color })); mesh.scale.setScalar(size / 100); mesh.position.set(x / 10, y / 10, z / 10); this.world.scene.add(mesh); p = { mesh, color, vx: 0, vz: 0 }; this.projById.set(id, p); }
      p.tx = x / 10; p.ty = y / 10; p.tz = z / 10;
    }
    for (const [id, p] of this.projById) if (!pseen.has(id)) { this.world.scene.remove(p.mesh); p.mesh.material.dispose(); this.projById.delete(id); }
    // zones
    const zseen = new Set();
    for (const r of s.z || []) {
      const [id, x, z, rr0, color] = r; zseen.add(id);
      if (!this.zoneById.has(id)) { const m = new THREE.Mesh(new THREE.CircleGeometry(rr0 / 10, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending }));
        m.rotation.x = -Math.PI / 2; m.position.set(x / 10, 0.05, z / 10); this.world.scene.add(m); this.zoneById.set(id, { mesh: m, x: x / 10, z: z / 10, r: rr0 / 10, color }); }
    }
    for (const [id, zz] of this.zoneById) if (!zseen.has(id)) { this.world.scene.remove(zz.mesh); zz.mesh.geometry.dispose(); this.zoneById.delete(id); }
    // one-off events
    for (const e of s.e || []) { if (e[0] <= this.lastSeq) continue; this.lastSeq = e[0]; this.playEvent(e); }
    if (s.st === 1 && s.r && this.state === 'play') {
      this.state = 'result'; this.result = s.r;
      for (const h of this.heroes) if (!h.downed) h.anim.setLoop(s.r.win ? 'victory' : null);
      Sound.play(s.r.win ? 'win' : 'lose'); Sound.music('calm');
      this.ui && this.ui.showResult(s.r, true);
    }
  }
  playEvent(e) {
    const fx = this.world.fx, ui = this.ui, t = e[1];
    if (t === 'd') { const [, , x, y, z, v, k] = e; ui && ui.dmgNumber(x, y, z, typeof v === 'number' ? v : String(v).slice(0, 12), NUM_KINDS.includes(k) ? k : 'normal');
      if (typeof v === 'number') fx.burst(new THREE.Vector3(x, y - 0.4, z), k === 'hurt' ? 0xff5a5a : k === 'heal' ? 0x8dffb5 : k === 'crit' ? 0xffe14a : 0xffffff, 5, 4, 2, 0.35); }
    if (t === 'n') ui && ui.banner(String(e[2]).slice(0, 60), e[3]);
    if (t === 'c') { const a = [...this.byId.values()].find(x => x.netId === e[2]); if (a && ui) ui.cutIn(a); if (a) fx.ring(a.pos, new THREE.Color(a.def.color).getHex(), 0.5, 4, 0.5); }
    if (t === 's') Sound.play(String(e[2]));
    if (t === 'k') this.shakeV = Math.max(this.shakeV, (e[2] | 0) / 10);
    if (t === 'r') fx.ring({ x: e[2] / 10, z: e[3] / 10 }, e[4], e[5] / 10, e[6] / 10, e[7] / 10, e[8] / 10);
    if (t === 'l') fx.slash({ x: e[2] / 10, z: e[3] / 10 }, e[4] / 100, e[5], e[6] / 10, false, e[7] / 10);
    if (t === 'p') fx.pillar({ x: e[2] / 10, z: e[3] / 10 }, e[4], e[5] / 10, e[6] / 10, e[7] / 10);
  }
  mirrorStep(dt) {
    this.time += dt;
    if (this.state === 'play') this.clock += dt;
    const k = 1 - Math.exp(-dt * 14);
    for (const a of this.actors) {
      const ox = a.pos.x, oz = a.pos.z;
      if (a.tx !== undefined) { a.pos.x = lerp(a.pos.x, a.tx, k); a.pos.z = lerp(a.pos.z, a.tz, k); a.facing = angLerp(a.facing, a.tf, k); }
      const spd = Math.hypot(a.pos.x - ox, a.pos.z - oz) / Math.max(dt, 1e-3);
      if (a.flash > 0) a.flash -= dt;
      if (!a.alive) a.model.group.position.y -= dt * 0.6;
      a.anim.update(dt, a.downed || a.stun ? 0 : spd);
      a.syncModel();
    }
    for (const p of this.projById.values()) {
      if (p.tx === undefined) continue;
      p.mesh.position.x = lerp(p.mesh.position.x, p.tx, k); p.mesh.position.y = lerp(p.mesh.position.y, p.ty, k); p.mesh.position.z = lerp(p.mesh.position.z, p.tz, k);
      if (rnd() < 0.6) this.world.fx.small.emit(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, 0, 0.3, 0, p.color, 0.3);
    }
    for (const tl of this.teleById.values()) if (!tl.done) { tl.t += dt; if (tl.t < tl.delay) tl.update(0); }
    for (const z of this.zoneById.values()) { z.mesh.material.opacity = 0.18 + 0.08 * Math.sin(this.time * 6); if (rnd() < 0.5) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * z.r; this.world.fx.small.emit(z.x + Math.sin(a) * r, 0.1, z.z + Math.cos(a) * r, 0, 1.6, 0, z.color, 0.8); } }
    this.world.update(dt, this.time);
    if (this.shakeV > 0) this.shakeV = Math.max(0, this.shakeV - dt * 2.5);
  }
}

// ===== link-only version: the same room interface over WebRTC (PeerJS) =====
// Used only by the self-hosted build, where pages may reach the public PeerJS
// signalling server. The host takes the id "lantern-tai-<code>", the friend connects to it.
const STANDALONE = false;
class PeerRoom {
  constructor(PeerCls) { this.Peer = PeerCls; }
  join(name, role) {
    const Peer = this.Peer;
    return new Promise((resolve, reject) => {
      const id = 'lantern-tai-' + name.replace(/[^a-z0-9-]/g, '');
      const subs = new Set(); let mine = Object.freeze({}), theirs = null, conn = null, closed = false, retry = null;
      const notify = () => { for (const fn of subs) setTimeout(() => { try { fn({}); } catch (e) {} }, 0); };
      const send = () => { if (conn && conn.open) { try { conn.send({ t: 'p', d: mine }); } catch (e) {} } };
      const attach = c => {
        if (conn && conn.open && c !== conn) { try { c.close(); } catch (e) {} return; } // one friend per room
        conn = c;
        c.on('open', () => { send(); notify(); });
        c.on('data', m => { if (m && m.t === 'p' && m.d && typeof m.d === 'object') { theirs = Object.freeze(m.d); notify(); } });
        c.on('close', () => { if (conn === c) { conn = null; theirs = null; notify(); if (role === 'guest' && !closed) schedule(); } });
        c.on('error', () => {});
      };
      const peer = role === 'host' ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
      const connect = () => { if (closed || (conn && conn.open)) return; try { attach(peer.connect(id, { reliable: true, serialization: 'json' })); } catch (e) { schedule(); } };
      const schedule = () => { clearTimeout(retry); retry = setTimeout(connect, 2500); };
      let opened = false;
      peer.on('open', () => {
        opened = true;
        if (role === 'guest') connect();
        resolve({
          name,
          presence(patch) { const m = Object.assign({}, mine); for (const k in patch) { if (patch[k] === null) delete m[k]; else m[k] = patch[k]; } mine = Object.freeze(m); send(); return Promise.resolve(); },
          peers() {
            const out = [{ peer: 'me', isMe: true, sameTab: true, kind: 'viewer', guest: false, by: null, presence: mine, updatedAt: Date.now() }];
            if (conn && conn.open && theirs) out.push({ peer: 'friend', isMe: false, sameTab: false, kind: 'viewer', guest: false, by: null, presence: theirs, updatedAt: Date.now() });
            return out;
          },
          onPeers(fn) { subs.add(fn); return () => subs.delete(fn); },
          connected() { return !peer.disconnected; },
          leave() { closed = true; clearTimeout(retry); try { conn && conn.close(); } catch (e) {} try { peer.destroy(); } catch (e) {} subs.clear(); return Promise.resolve(); },
        });
      });
      if (role === 'host') peer.on('connection', attach);
      peer.on('error', err => {
        const type = err && err.type;
        if (!opened) { try { peer.destroy(); } catch (e) {} reject({ code: type === 'unavailable-id' ? 'code_in_use' : 'network' }); return; }
        if (type === 'peer-unavailable' && role === 'guest') schedule();
      });
      peer.on('disconnected', () => { if (!closed) { try { peer.reconnect(); } catch (e) {} } });
    });
  }
}
// ===== two-phone lobby and connection (browser only) =====
class Online {
  constructor(app) {
    this.app = app; this.room = null; this.named = null; this.role = null; this.code = '';
    this.hero = app.party[0] || 'akari'; this.diff = 'normal'; this.cnt = { s: 0, p: 0, r: 0, w: 0, wt: 0 };
    this.lastSend = 0; this.lastIn = 0; this.lastHostPresence = null; this.hostSeenAt = 0; this.guestSeenAt = 0; this.gid = 0; this.guestKind = null;
    this.ready = (async () => {
      try {
        if (STANDALONE) this.room = window.Peer ? new PeerRoom(window.Peer) : null;
        else this.room = window.claude && window.claude.use ? await window.claude.use('room') : null;
      } catch (e) { this.room = null; }
      return this.room;
    })();
    this.bind();
  }
  get active() { return !!this.named; }
  bind() {
    const tap = (id, fn) => $(id).addEventListener('click', e => { Sound.resume(); Sound.play('ui'); fn(e); });
    tap('onHost', () => this.host());
    tap('onJoin', () => this.join($('onCode').value));
    $('onCode').addEventListener('keydown', e => { if (e.key === 'Enter') this.join($('onCode').value); });
    tap('onGo', () => this.startHostGame());
    tap('onLeave', () => this.leave());
    tap('onClose', () => { $('online').classList.add('hide'); });
    tap('onShare', () => this.shareLink());
    $('onDiff').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); this.diff = b.dataset.d; this.renderLobby(); this.sendLobby(); }));
  }
  open() {
    $('online').classList.remove('hide');
    if (this.named) this.showLobby(); else this.showStart();
    this.ready.then(r => { if (!r && !this.named) this.msg(STANDALONE ? '通信の部品を読みこめませんでした。電波のよい所でページを開き直してください。' : 'このページでは2台プレイの接続が使えません。共有されたページを、Claudeにログインした状態で開いてください。'); });
  }
  msg(t) { $('onMsg').textContent = t || ''; }
  showStart() { $('onStart').classList.remove('hide'); $('onLobby').classList.add('hide'); }
  showLobby() { $('onStart').classList.add('hide'); $('onLobby').classList.remove('hide'); this.renderLobby(); }
  async enter(code, role) {
    const room = await this.ready;
    if (!room) { this.msg('接続できませんでした。ページを開き直してみてください。'); return false; }
    try { this.named = await room.join('lantern-' + code, role); }
    catch (e) {
      const c = String(e && e.code || 'error').replace(/[^a-z_]/g, '');
      this.msg(c === 'code_in_use' ? 'そのコードは使われていました。もう一度「ルームを作る」を押してください。' : c === 'network' ? 'つなぎ役のサーバーに届きませんでした。電波のよい所で、少し待ってためしてください。' : 'ルームに入れませんでした（' + c + '）。少し待ってもう一度ためしてください。');
      return false;
    }
    this.role = role; this.code = code; this.hostSeenAt = this.guestSeenAt = performance.now();
    this.unsub = this.named.onPeers(() => this.onPeers());
    this.sendLobby();
    this.showLobby();
    return true;
  }
  async host() {
    this.msg('ルームを作っています…');
    const code = String(1000 + Math.floor(Math.random() * 9000));
    await this.enter(code, 'host');
  }
  async join(raw) {
    const code = String(raw || '').replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) { this.msg('4けたの数字を入れてください。'); return; }
    this.msg('参加しています…');
    await this.enter(code, 'guest');
  }
  async leave() {
    const n = this.named; this.named = null; this.role = null;
    try { this.unsub && this.unsub(); } catch (e) {}
    try { n && await n.leave(); } catch (e) {}
    if (this.app.mode === 'mirror' || (this.app.mode === 'play' && this.app.game.netLog)) { this.app.game.disableNet && this.app.game.disableNet(); this.app.toTitle(); }
    this.showStart(); this.msg('');
  }
  // ---------- presence ----------
  sendLobby() {
    if (!this.named) return;
    const gear = this.app.ui.gearFor()[this.hero] || [];
    const p = this.role === 'host' ? { r: 'host', st: 'lobby', hero: this.hero, diff: this.diff, s: null } : { r: 'guest', hero: this.hero, gear, lv: levelOf(this.hero).lv, in: null };
    this.named.presence(p).catch(() => {});
  }
  others() { return this.named ? this.named.peers().filter(p => !p.sameTab && p.kind === 'viewer') : []; }
  hostPeer() { return this.others().find(p => p.presence && p.presence.r === 'host'); }
  guestPeer() { return this.others().find(p => p.presence && p.presence.r === 'guest'); }
  onPeers() { if (!$('online').classList.contains('hide')) this.renderLobby(); }
  inviteUrl() { return location.origin + location.pathname + '?room=' + this.code; }
  shareLink() {
    const url = this.inviteUrl();
    const done = t => { $('onShareMsg').textContent = t; };
    if (navigator.share) navigator.share({ title: 'ランタン隊', text: 'ランタン隊でいっしょに遊ぼう', url }).then(() => done('送りました'), () => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => done('リンクをコピーしました'), () => done(url));
    else done(url);
  }
  renderLobby() {
    if (!this.named) return;
    $('onCodeShow').textContent = this.code;
    $('onShare').classList.toggle('hide', !(STANDALONE && this.role === 'host'));
    const other = this.role === 'host' ? this.guestPeer() : this.hostPeer();
    const oh = other && HEROES[other.presence.hero] ? HEROES[other.presence.hero].name : null;
    $('onMembers').innerHTML = `<div class="mem you">あなた（${this.role === 'host' ? 'ホスト' : 'なかま'}）: <b>${HEROES[this.hero].name}</b></div>` +
      `<div class="mem">${other ? `${this.role === 'host' ? 'なかま' : 'ホスト'}: <b>${oh || 'えらび中'}</b>` : (this.role === 'host' ? 'なかまの参加を待っています…' : 'ホストを探しています…')}</div>`;
    $('onHeroes').innerHTML = HERO_ORDER.map(k => `<button data-k="${k}" style="--c:${HEROES[k].color}" class="${k === this.hero ? 'on' : ''}">${HEROES[k].name}</button>`).join('');
    $('onHeroes').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); this.hero = b.dataset.k; this.renderLobby(); this.sendLobby(); }));
    $('onHostOnly').classList.toggle('hide', this.role !== 'host');
    $('onDiff').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.d === this.diff));
    const go = $('onGo'); go.classList.toggle('hide', this.role !== 'host');
    let status = '';
    if (this.role === 'host') {
      if (!other) status = '友だちのスマホで同じページを開き、「ふたりで遊ぶ」からこのコードを入れてもらってください。';
      else if (other.presence.hero === this.hero) status = 'なかまと同じキャラです。どちらかが別のキャラをえらんでください。';
      else status = '準備OK。出発すると、残り2人はAIの仲間になります。';
      go.disabled = !other || other.presence.hero === this.hero || !HEROES[other.presence.hero];
    } else {
      const hp = other && other.presence;
      status = !other ? 'コードが合っているか確認してください。ホストがルームを作ると表示されます。' : hp.hero === this.hero ? 'ホストと同じキャラです。別のキャラをえらんでください。' :
        `ホストが出発するのを待っています（むずかしさ: ${hp.diff === 'hard' ? 'むずかしい' : 'ふつう'}）`;
    }
    $('onStatus').textContent = status;
  }
  // ---------- host: start and run ----------
  startHostGame() {
    const g = this.guestPeer(); if (!g) return;
    const gh = g.presence.hero; if (!HEROES[gh] || gh === this.hero) return;
    const gearIn = Array.isArray(g.presence.gear) ? g.presence.gear.filter(id => GEAR[id]).slice(0, 2) : [];
    const party = [this.hero, gh];
    for (const k of [...this.app.party, ...HERO_ORDER]) if (party.length < 4 && !party.includes(k)) party.push(k);
    const gear = this.app.ui.gearFor(); gear[gh] = gearIn;
    const levels = levelsMap(); levels[gh] = clamp(g.presence.lv | 0 || 1, 1, MAX_LV);
    this.guestKind = gh; this.gid = (this.gid + 1) % 1000000 || 1; this.app.game._remoteLast = null;
    $('online').classList.add('hide');
    this.app.beginPlay({ party, leader: this.hero, diff: this.diff, gear, guestHero: gh, levels });
    this.app.game.enableNet();
    this.guestSeenAt = performance.now();
  }
  hostTick(now) {
    const game = this.app.game; if (!this.named || this.role !== 'host' || !game.netLog) return;
    const gp = this.guestPeer();
    if (gp) {
      this.guestSeenAt = now;
      if (game.state === 'play') {
        // friend came back after a drop: hand their hero back to them
        if (!game.players[1] && gp.presence.hero === this.guestKind) { const h = game.heroes.find(x => x.kind === this.guestKind && x.active && !game.players.includes(x)); if (h) { h.ai = null; h.isPlayer = true; h.slot = 1; h.remote = true; game.players[1] = h; game._remoteLast = null; game.banner('なかまがもどってきた！', 'small'); this.app.ui.markPlayers(game); } }
        const inp = gp.presence.in;
        if (inp && typeof inp === 'object' && !game._remoteLast) game.applyRemoteInput(inp);
        else if (inp && typeof inp === 'object') {
          if (inp.wt && game.players[1] && (inp.w | 0) > ((game._remoteLast && game._remoteLast.w) || 0)) { const h = game.heroes.find(x => x.id === inp.wt); if (h && game.swapTo(h, 1)) { game._remoteLast.w = inp.w | 0; } }
          game.applyRemoteInput(inp);
        }
      }
    } else if (game.players[1] && now - this.guestSeenAt > 4000 && game.state === 'play') {
      const a = game.players[1]; a.isPlayer = false; a.remote = false; a.slot = -1; a.ai = new HeroAI(a); game.players[1] = null;
      game.banner('なかまの接続が切れました。AIが代わりに戦います', 'warn'); this.app.ui.markPlayers(game);
    }
    if (now - this.lastSend > 80) {
      this.lastSend = now;
      const s = game.snapshot(this.gid);
      this.named.presence({ r: 'host', st: game.state === 'play' ? 'play' : 'result', hero: this.hero, diff: this.diff, s }).catch(() => {});
    }
  }
  backToLobby() { // host after a result
    this.app.game.disableNet(); this.app.toTitle(); this.sendLobby(); this.open();
  }
  // ---------- guest: follow and send input ----------
  guestTick(now) {
    if (!this.named || this.role !== 'guest') return;
    const hp = this.hostPeer();
    if (hp) {
      this.hostSeenAt = now;
      const pr = hp.presence;
      if (pr !== this.lastHostPresence) {
        this.lastHostPresence = pr;
        if ((pr.st === 'play' || pr.st === 'result') && pr.s && typeof pr.s === 'object') {
          if (this.app.mode !== 'mirror') { if (pr.st === 'play') this.app.beginMirror(); else return; }
          const m = this.app.game;
          const newGame = pr.s.g !== m.gid;
          m.apply(pr.s, now);
          if (newGame) { this.app.ui.setupHUD(m); this.app.ui.show('play'); $('result').classList.add('hide'); $('online').classList.add('hide'); }
        } else if (pr.st === 'lobby' && this.app.mode === 'mirror') { this.app.toTitle(); this.open(); }
        else if (!$('online').classList.contains('hide')) this.renderLobby();
      }
    } else if (now - this.hostSeenAt > 6000 && this.app.mode === 'mirror') {
      this.app.ui.banner('ホストとの接続が切れました', 'warn');
      this.app.toTitle(); this.open();
    }
    if (this.app.mode === 'mirror' && now - this.lastIn > 60) {
      this.lastIn = now;
      const p = this.app.game.player, c = this.cnt;
      if (p) {
        if (p.input.taps) { c.v = (c.v || 0) + Math.min(6, p.input.taps); p.input.taps = 0; }
        if (p.input.skill) { c.s++; p.input.skill = false; } if (p.input.special) { c.p++; p.input.special = false; } if (p.input.roll) { c.r++; p.input.roll = false; }
        this.named.presence({ in: { mx: Math.round(p.input.mx * 100) / 100, mz: Math.round(p.input.mz * 100) / 100, a: p.input.attack ? 1 : 0, s: c.s, p: c.p, r: c.r, w: c.w, wt: c.wt, v: c.v || 0 } }).catch(() => {});
      }
    }
  }
  requestSwap(target) { this.cnt.w++; this.cnt.wt = target ? target.netId || 0 : 0; }
}
// a friend's swap request goes to the host
MirrorGame.prototype.swapNext = function () { const o = this.ui && this.ui.app.online; if (o) o.requestSwap(null); return true; };
MirrorGame.prototype.swapTo = function (h) { const o = this.ui && this.ui.app.online; if (o && h && h !== this.player) o.requestSwap(h); return true; };

// ===== browser UI: HUD, touch controls, menus =====
const $ = id => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem('lantern_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('lantern_' + k, JSON.stringify(v)); } catch (e) {} },
};

class UI {
  constructor(app) {
    this.app = app;
    this.numPool = []; this.nums = []; this.tags = {};
    this.v3 = new THREE.Vector3();
    this.bannerT = 0; this.cutT = 0; this.hurtT = 0;
    this.buildCards(); this.bindMenus(); this.bindControls();
  }
  // ---------- menus ----------
  buildCards() {
    const best = store.get('best', {});
    $('cards').innerHTML = HERO_ORDER.map(k => { const h = HEROES[k]; const b = best[k]; const [seal, rc] = ROLE_SEAL[h.role];
      return `<button class="card" data-k="${k}" style="--c:${h.color};--rc:${rc}"><span class="rs">${seal}</span>${b ? `<span class="best">${b}</span>` : ''}<b>${h.name}</b><i>${h.role}</i><span class="lv">Lv${levelOf(k).lv}</span><span class="ord"></span></button>`; }).join('');
    $('cards').querySelectorAll('.card').forEach(c => c.addEventListener('click', () => { Sound.resume(); Sound.play('ui'); this.app.toggleHero(c.dataset.k); }));
    if (this.app.party) this.markCard();
  }
  markCard() {
    const A = this.app;
    $('cards').querySelectorAll('.card').forEach(c => { const i = A.party.indexOf(c.dataset.k); c.classList.toggle('on', i >= 0); c.classList.toggle('focus', c.dataset.k === A.focus); c.querySelector('.ord').textContent = i < 0 ? '' : (A.party[0] === c.dataset.k ? '先頭' : '隊員'); });
    this.renderInfo(A.focus);
    const slots = [0, 1, 2, 3].map(i => { const k = A.party[i]; if (!k) return `<button class="slot" disabled>あき</button>`; const h = HEROES[k];
      return `<button class="slot f ${i === 0 ? 'lead' : ''}" data-k="${k}" style="--c:${h.color}">${h.name}</button>`; }).join('');
    $('slots').innerHTML = slots;
    $('slots').querySelectorAll('.slot.f').forEach(s => s.addEventListener('click', () => { Sound.play('ui'); A.setLeader(s.dataset.k); }));
    const n = A.party.length, go = $('goPlay');
    go.disabled = n < 4; go.textContent = n < 4 ? `あと${4 - n}人` : '出発する';
  }
  renderInfo(k) {
    const h = HEROES[k]; if (!h) return;
    const [seal, rc] = ROLE_SEAL[h.role], L = levelOf(k), eq = store.get('equip', {})[k] || {};
    const bar = (label, v) => `<span>${label}</span><i><b style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></b></i>`;
    const gear = [eq.w, eq.c].filter(id => GEAR[id]).map(id => GEAR[id].name).join('・');
    $('heroInfo').style.setProperty('--rc', rc);
    $('heroInfo').innerHTML = `<div class="top"><span class="rseal">${seal}</span><div><h3>${h.name}</h3><span class="role">${h.role}</span></div></div>
      <p class="desc">${h.desc}</p>
      <div class="stats">${bar('体力', h.hp / 2000)}${bar('攻撃', h.atk / 62)}${bar('速さ', (h.spd - 4) / 3)}${bar('射程', h.rangeAI / 9.5)}</div>
      <div class="moves"><div><b>技 ${h.skill}</b>${h.skillDesc}</div><div><b>奥義 ${h.special}</b>${h.specialDesc}</div></div>
      <div class="lvbar">Lv${L.lv}<i><b style="width:${L.need ? Math.round(L.into / L.need * 100) : 100}%"></b></i>${gear ? '装備: ' + gear : ''}</div>`;
  }
  // ---------- craft & equip ----------
  openCraft() { this.renderCraft(); $('craft').classList.remove('hide'); }
  renderCraft() {
    const mats = store.get('mats', {}), items = store.get('items', []);
    $('mats').innerHTML = MAT_ORDER.map(m => `<span class="mat" title="${MATS[m].desc}">${MATS[m].name}<b>${mats[m] || 0}</b></span>`).join('');
    $('recipes').innerHTML = Object.keys(GEAR).map(id => { const g = GEAR[id], own = items.includes(id);
      const ok = Object.entries(g.cost).every(([m, n]) => (mats[m] || 0) >= n);
      const cost = Object.entries(g.cost).map(([m, n]) => `<span class="${(mats[m] || 0) >= n ? '' : 'no'}">${MATS[m].name} ${mats[m] || 0}/${n}</span>`).join('、');
      return `<div class="rc"><b>${g.name}<span class="s">${g.slot === 'w' ? '武器' : 'お守り'}</span></b><p>${g.text}</p><div class="cost">${cost}</div><button data-id="${id}" ${own || !ok ? 'disabled' : ''}>${own ? '作成ずみ' : '作る'}</button></div>`; }).join('');
    $('recipes').querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', () => this.craft(b.dataset.id)));
  }
  craft(id) {
    const mats = store.get('mats', {}), items = store.get('items', []), g = GEAR[id];
    if (items.includes(id) || !Object.entries(g.cost).every(([m, n]) => (mats[m] || 0) >= n)) return;
    for (const [m, n] of Object.entries(g.cost)) mats[m] -= n;
    items.push(id); store.set('mats', mats); store.set('items', items);
    // equip it right away on the focused hero if that slot is empty
    const eq = store.get('equip', {}), k = this.app.focus || this.app.party[0];
    if (k && !(eq[k] && eq[k][g.slot]) && !Object.values(eq).some(e => e && e[g.slot] === id)) { eq[k] = eq[k] || {}; eq[k][g.slot] = id; store.set('equip', eq); }
    Sound.play('win'); this.renderCraft();
    this.banner(g.name + ' を作った！', 'small');
  }
  openEquip(k) { this.eqHero = k || this.app.focus || this.app.party[0] || 'akari'; this.renderEquip(); $('equip').classList.remove('hide'); }
  renderEquip() {
    const eq = store.get('equip', {}), items = store.get('items', []), k = this.eqHero;
    const order = [...this.app.party, ...HERO_ORDER.filter(x => !this.app.party.includes(x))];
    $('eqTabs').innerHTML = order.map(h => `<button data-k="${h}" style="--c:${HEROES[h].color}" class="${h === k ? 'on' : ''}">${HEROES[h].name}</button>`).join('');
    $('eqTabs').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); this.eqHero = b.dataset.k; this.renderEquip(); }));
    const owner = id => Object.keys(eq).find(h => eq[h] && (eq[h].w === id || eq[h].c === id));
    const m = gearMods([eq[k]?.w, eq[k]?.c]);
    const sum = `体力 ${Math.round(HEROES[k].hp * m.hp)} ・ 攻撃 ${Math.round(HEROES[k].atk * m.atk)}`;
    let html = `<p class="note" style="text-align:left;margin:0 0 6px">${HEROES[k].name}（${HEROES[k].role}）: ${sum}</p>`;
    for (const slot of ['w', 'c']) {
      const list = items.filter(id => GEAR[id].slot === slot);
      html += `<div class="eqslot">${slot === 'w' ? '武器' : 'お守り'}</div><div class="eqlist">`;
      if (!list.length) html += `<p class="note" style="text-align:left;margin:0">まだありません。工房で作れます。</p>`;
      for (const id of list) { const g = GEAR[id], o = owner(id), on = eq[k] && eq[k][slot] === id;
        html += `<button class="eqi ${on ? 'on' : ''}" data-id="${id}" data-s="${slot}"><b>${g.name}</b><small>${g.text}</small><i>${on ? 'はずす' : o ? HEROES[o].name + 'から移す' : 'つける'}</i></button>`; }
      html += '</div>';
    }
    $('eqBody').innerHTML = html;
    $('eqBody').querySelectorAll('.eqi').forEach(b => b.addEventListener('click', () => {
      const eq = store.get('equip', {}), id = b.dataset.id, slot = b.dataset.s;
      for (const h in eq) if (eq[h] && eq[h][slot] === id) delete eq[h][slot];
      if (!(b.classList.contains('on'))) { eq[k] = eq[k] || {}; eq[k][slot] = id; }
      store.set('equip', eq); Sound.play('ui'); this.renderEquip();
    }));
  }
  gearFor() { const eq = store.get('equip', {}); const out = {}; for (const k in eq) out[k] = [eq[k].w, eq[k].c].filter(Boolean); return out; }
  markPlayers(game) { for (const h of game.heroes) { const p = this.pm && this.pm[h.kind]; if (!p) continue; p.el.classList.toggle('me', h === game.player); p.el.classList.toggle('p2', h !== game.player && !!h.isPlayer); } }
  onSwap(h, quiet) {
    this.markPlayers(this.app.game);
    $('skName').textContent = h.def.skill.length > 5 ? h.def.skill.slice(0, 5) : h.def.skill;
    this.spReady = null; this.held.attack = false;
    if (!quiet) this.banner(h.def.name + ' に交代！', 'small');
  }
  markDiff(d) { $('diff').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.d === d)); }
  show(screen) {
    for (const id of ['title', 'select', 'hud', 'ctl']) $(id).classList.add('hide');
    for (const id of ['pause', 'result']) $(id).classList.add('hide');
    if (screen === 'title') $('title').classList.remove('hide');
    if (screen === 'select') $('select').classList.remove('hide');
    if (screen === 'play') { $('hud').classList.remove('hide'); $('ctl').classList.remove('hide'); }
  }
  bindMenus() {
    const A = this.app, tap = (id, fn) => $(id).addEventListener('click', e => { Sound.resume(); Sound.play('ui'); fn(e); });
    tap('goSelect', () => A.toSelect());
    for (const id of ['craftBtn', 'craftBtn2', 'craftBtn3']) tap(id, () => this.openCraft());
    tap('craftClose', () => { $('craft').classList.add('hide'); });
    tap('equipBtn', () => this.openEquip());
    tap('equipClose', () => { $('equip').classList.add('hide'); });
    tap('howBtn', () => $('howto').classList.remove('hide'));
    tap('howBtn2', () => $('howto').classList.remove('hide'));
    tap('howOk', () => { $('howto').classList.add('hide'); store.set('howto', 1); if (A.pendingStart) { A.pendingStart = false; A.beginPlay(); } });
    tap('backTitle', () => A.toTitle());
    tap('goPlay', () => A.startPlay());
    $('diff').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); A.setDiff(b.dataset.d); }));
    tap('pauseBtn', () => A.pause(true));
    tap('goOnline', () => A.online.open());
    tap('leaveRoom', () => A.online.leave());
    tap('resume', () => A.pause(false));
    tap('retry', () => A.startPlay(true));
    tap('toTitle', () => { if (A.online.active) A.online.leave(); A.toTitle(); });
    tap('again', () => { if (A.online.active && A.online.role === 'host') A.online.startHostGame(); else A.startPlay(true); });
    tap('change', () => { if (A.online.active && A.online.role === 'host') A.online.backToLobby(); else A.toSelect(); });
    tap('muteBtn', () => A.setMuted(!Sound.muted));
    const fs = $('fsBtn');
    if (!document.fullscreenEnabled && !document.webkitFullscreenEnabled) fs.classList.add('hide');
    fs.addEventListener('click', () => {
      const el = document.documentElement;
      try { const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); r && r.catch && r.catch(() => {}); } catch (e) {}
    });
  }
  setMuteLabel(m) { $('muteBtn').textContent = m ? '消音' : '音'; $('muteBtn').style.opacity = m ? 0.6 : 1; }

  // ---------- controls ----------
  bindControls() {
    const ctl = $('ctl'), stick = $('stick'), knob = $('knob');
    this.joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 };
    this.held = { attack: false };
    const placeIdle = () => { const r = innerHeight; stick.style.left = (90 + parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sal') || 0)) + 'px'; stick.style.top = (r - 110) + 'px'; };
    placeIdle(); addEventListener('resize', placeIdle);
    const R = 56;
    ctl.addEventListener('pointerdown', e => {
      if (e.target.closest('.ab')) return;
      if (this.joy.id !== null) return;
      e.preventDefault();
      this.joy.id = e.pointerId; this.joy.ox = e.clientX; this.joy.oy = e.clientY; this.joy.x = this.joy.y = 0;
      stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on'); knob.style.transform = '';
      try { ctl.setPointerCapture(e.pointerId); } catch (_) {}
      Sound.resume();
    });
    ctl.addEventListener('pointermove', e => {
      if (e.pointerId !== this.joy.id) return;
      let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy; const l = Math.hypot(dx, dy);
      if (l > R) { // let the stick follow the thumb
        this.joy.ox += dx * (1 - R / l); this.joy.oy += dy * (1 - R / l); dx *= R / l; dy *= R / l;
        stick.style.left = this.joy.ox + 'px'; stick.style.top = this.joy.oy + 'px';
      }
      this.joy.x = dx / R; this.joy.y = dy / R;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    });
    const end = e => { if (e.pointerId !== this.joy.id) return; this.joy.id = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; stick.classList.remove('on'); placeIdle(); };
    ctl.addEventListener('pointerup', end); ctl.addEventListener('pointercancel', end);
    const btn = (id, down, up) => {
      const el = $(id); const ids = new Set();
      el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); ids.add(e.pointerId); el.classList.add('press'); try { el.setPointerCapture(e.pointerId); } catch (_) {} Sound.resume(); down(); });
      const u = e => { if (!ids.has(e.pointerId)) return; ids.delete(e.pointerId); if (!ids.size) { el.classList.remove('press'); up && up(); } };
      el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('lostpointercapture', u);
    };
    const P = () => this.app.game.player;
    btn('bAtk', () => this.held.attack = true, () => this.held.attack = false);
    btn('bSk', () => { if (P()) P().input.skill = true; });
    btn('bSp', () => { if (P()) P().input.special = true; });
    btn('bRoll', () => { if (P()) P().input.roll = true; });
    btn('bSwap', () => this.app.game.swapNext());
    btn('bRev', () => { if (P()) P().input.taps++; });
    $('party').addEventListener('pointerdown', e => { const el = e.target.closest('.pm'); if (!el || this.app.mode !== 'play') return; e.preventDefault();
      const h = this.app.game.heroes.find(x => x.kind === el.id.slice(3)); if (h) this.app.game.swapTo(h); });
    // keyboard
    this.keys = {};
    addEventListener('keydown', e => {
      if (e.repeat) { this.keys[e.code] = true; return; }
      this.keys[e.code] = true; const p = P(); Sound.resume();
      if (e.code === 'Escape' || e.code === 'KeyP') { if (this.app.mode === 'play') this.app.pause(!this.app.paused); }
      if (!p || this.app.mode !== 'play') return;
      if (e.code === 'KeyK' || e.code === 'KeyX') p.input.skill = true;
      if (e.code === 'KeyL' || e.code === 'KeyC') p.input.special = true;
      if (e.code === 'Space' || e.code === 'ShiftLeft') { p.input.roll = true; e.preventDefault(); }
      if (e.code === 'KeyQ' || e.code === 'Tab') { this.app.game.swapNext(); e.preventDefault(); }
      if (e.code === 'KeyE') p.input.taps++;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; this.held.attack = false; });
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => e.preventDefault());
  }
  readInput(p) {
    const K = this.keys;
    let x = this.joy.x, y = this.joy.y;
    const kx = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0), ky = (K.KeyS || K.ArrowDown ? 1 : 0) - (K.KeyW || K.ArrowUp ? 1 : 0);
    if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; }
    const l = Math.hypot(x, y); if (l < 0.18) { x = 0; y = 0; }
    // screen space -> world (camera looks toward -z)
    p.input.mx = x; p.input.mz = y;
    p.input.attack = this.held.attack || !!K.KeyJ || !!K.KeyZ;
  }

  // ---------- HUD ----------
  setupHUD(game) {
    $('party').innerHTML = game.heroes.map(h => `<div class="pm ${h === game.player ? 'me' : h.isPlayer ? 'p2' : ''}" id="pm_${h.kind}" style="--c:${h.def.color}"><div class="dot">${h.def.name[0]}</div><div><div class="nm"><span>${h.def.name}</span><small>Lv${h.lv || 1}</small></div><div class="hp"><i></i></div><div class="sh"><i></i></div></div></div>`).join('');
    this.pm = {}; game.heroes.forEach(h => { const el = $('pm_' + h.kind); this.pm[h.kind] = { el, hp: el.querySelector('.hp i'), g: el.querySelector('.sh i'), lw: -1, lg: -1, low: null, down: null }; });
    $('skName').textContent = game.player.def.skill.length > 5 ? game.player.def.skill.slice(0, 5) : game.player.def.skill;
    this.revShown = null;
    $('bossbar').classList.add('hide');
    this.lastBoss = -1; this.lastTime = ''; this.lastWave = '';
    for (const k in this.tags) { this.tags[k].remove(); } this.tags = {};
    this.nums.forEach(n => { n.el.style.opacity = 0; this.numPool.push(n); }); this.nums = [];
  }
  updateHUD(game, cam, dt) {
    for (const h of game.heroes) {
      const p = this.pm[h.kind]; if (!p) continue;
      const w = Math.round(h.hp / h.maxHp * 100), gg = Math.round(h.gauge);
      if (w !== p.lw) { p.hp.style.width = w + '%'; p.lw = w; const low = w < 30; if (low !== p.low) { p.hp.classList.toggle('low', low); p.low = low; } }
      if (gg !== p.lg) { p.g.style.width = gg + '%'; p.lg = gg; }
      if (h.downed !== p.down) { p.el.classList.toggle('down', h.downed); p.down = h.downed; }
      // downed tag with revive progress
      if (h.downed && game.state === 'play') {
        let tg = this.tags[h.kind];
        if (!tg) { tg = this.tags[h.kind] = document.createElement('div'); tg.className = 'tag'; tg.innerHTML = `${h.def.name} たすけて！<i><b></b></i>`; $('nums').appendChild(tg); }
        tg.querySelector('b').style.width = Math.round(h.revive * 100) + '%';
        this.place(tg, h.pos.x, 1.4, h.pos.z, cam);
      } else if (this.tags[h.kind]) { this.tags[h.kind].remove(); delete this.tags[h.kind]; }
    }
    const p = game.player;
    if (p) {
      const sp = $('bSp'); const ready = p.gauge >= 100;
      if (ready !== this.spReady) { sp.classList.toggle('ready', ready); this.spReady = ready; }
      sp.style.setProperty('--g', (p.gauge / 100).toFixed(3));
      $('bSk').style.setProperty('--p', Math.max(0, p.cd.skill / p.def.skillCd).toFixed(3));
      $('bRoll').style.setProperty('--p', Math.max(0, p.cd.roll / 1.0).toFixed(3));
      $('bSwap').style.setProperty('--p', Math.max(0, game.swapCd / 1.2).toFixed(3));
      const near = game.state === 'play' && !!game.nearDowned(p);
      if (near !== this.revShown) { $('bRev').classList.toggle('hide', !near); this.revShown = near; }
      $('bSk').style.setProperty('--p', Math.max(0, p.cd.skill / p.skillCd).toFixed(3));
    }
    const left = Math.max(0, TIME_LIMIT - game.clock), ts = Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0');
    if (ts !== this.lastTime) { $('timeTx').textContent = ts; this.lastTime = ts; $('timeTx').style.color = left < 60 ? '#ff8a7a' : ''; }
    const wv = game.waveIdx < 0 ? 'じゅんび' : (WAVES[game.waveIdx] || WAVES[WAVES.length - 1]).title;
    if (wv !== this.lastWave) { $('waveTx').textContent = wv; this.lastWave = wv; }
    const b = game.boss && game.boss.alive ? game.boss : null;
    if (b) {
      if (this.lastBoss < 0) $('bossbar').classList.remove('hide');
      const bw = (b.hp / b.maxHp * 100).toFixed(1); if (bw !== this.lastBoss) { $('bossHp').style.width = bw + '%'; this.lastBoss = bw; }
      $('bossBk').style.width = (b.breakStun > 0 ? 100 : b.breakVal / b.breakMax * 100).toFixed(1) + '%';
    } else if (this.lastBoss !== -1) { $('bossbar').classList.add('hide'); this.lastBoss = -1; }
    // floating numbers
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt;
      const f = n.t / n.life;
      if (f >= 1) { n.el.style.opacity = 0; this.nums.splice(i, 1); this.numPool.push(n); continue; }
      this.v3.set(n.x, n.y + f * 1.2, n.z).project(cam);
      if (this.v3.z > 1) { n.el.style.opacity = 0; continue; }
      const sx = (this.v3.x * 0.5 + 0.5) * innerWidth + n.dx, sy = (-this.v3.y * 0.5 + 0.5) * innerHeight;
      const sc = f < 0.15 ? 0.6 + f / 0.15 * 0.6 : 1.2 - Math.min(0.2, (f - 0.15));
      n.el.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) translate(-50%,-50%) scale(${sc.toFixed(2)})`;
      n.el.style.opacity = f > 0.7 ? (1 - f) / 0.3 : 1;
    }
    // banner / cutin / hurt timers
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').classList.remove('on'); }
    if (this.cutT > 0) { this.cutT -= dt; if (this.cutT <= 0) $('cutin').classList.remove('on'); }
    if (this.hurtT > 0) { this.hurtT -= dt; if (this.hurtT <= 0) $('hurt').classList.remove('on'); }
  }
  place(el, x, y, z, cam) {
    this.v3.set(x, y, z).project(cam);
    el.style.transform = `translate(${((this.v3.x * 0.5 + 0.5) * innerWidth).toFixed(1)}px,${((-this.v3.y * 0.5 + 0.5) * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
  }
  dmgNumber(x, y, z, v, kind) {
    if (this.nums.length > 45) { const o = this.nums.shift(); o.el.style.opacity = 0; this.numPool.push(o); }
    let n = this.numPool.pop();
    if (!n) { const el = document.createElement('div'); $('nums').appendChild(el); n = { el }; }
    n.el.className = 'num ' + kind; n.el.textContent = v;
    n.x = x; n.y = y; n.z = z; n.t = 0; n.life = kind === 'crit' ? 0.9 : 0.75; n.dx = (Math.random() - 0.5) * 30;
    this.nums.push(n);
  }
  floatText(x, y, z, text, kind) { this.dmgNumber(x, y, z, text, kind || 'buff'); }
  banner(text, kind) {
    const b = $('banner'); b.textContent = text;
    b.className = 'on ' + (kind === 'warn' ? 'warn small' : kind === 'big' ? '' : kind || '');
    this.bannerT = kind === 'warn' ? 1.6 : 2.0;
  }
  cutIn(a) {
    const c = $('cutin'); c.style.setProperty('--c', a.def.color);
    $('cutWho').textContent = a.def.name + (a.isPlayer ? ' の必殺わざ' : ' の必殺');
    $('cutMove').textContent = a.def.special + '！';
    c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); this.cutT = a.isPlayer ? 1.2 : 0.9;
  }
  hurtFlash() { $('hurt').classList.add('on'); this.hurtT = 0.12; }
  showResult(r, mirror) {
    if (mirror) r = sanitizeResult(r);
    const on = this.app.online && this.app.online.active, guest = on && this.app.online.role === 'guest';
    $('again').classList.toggle('hide', guest); $('change').classList.toggle('hide', guest); $('resWait').classList.toggle('hide', !guest);
    $('leaveRoom').classList.toggle('hide', !on); $('craftBtn3').classList.toggle('hide', on);
    $('change').textContent = on ? 'ロビーへ' : 'チームを変える';
    setTimeout(() => {
      if (this.app.game.state !== 'result') return;
      $('resTitle').textContent = r.win ? 'おばけ退治 成功！' : (r.time >= TIME_LIMIT ? '時間切れ…' : '全滅してしまった…');
      $('resRank').textContent = r.win ? r.rank : 'ざんねん';
      $('resRank').style.fontSize = r.win ? '' : '40px';
      const mm = Math.floor(r.time / 60) + '分' + String(r.time % 60).padStart(2, '0') + '秒';
      $('resSum').innerHTML = `<div><span>タイム</span>${mm}</div><div><span>ダウン</span>${r.downs}回</div><div><span>到達</span>${r.win ? 'ボス撃破' : (WAVES[Math.min(r.waveReached, WAVES.length) - 1] || WAVES[0]).title}</div>`;
      const mx = Math.max(...r.party.map(p => p.dmg + p.heal)) || 1;
      $('resBars').innerHTML = r.party.map(p => `<div class="bar" style="--c:${p.color}"><span>${p.name}${p.kind === r.mvp ? '<span class="mvp">MVP</span>' : ''}</span><div class="t"><i style="width:${((p.dmg + p.heal) / mx * 100).toFixed(1)}%"></i></div><span class="v">${p.dmg.toLocaleString()}${p.heal ? '<br>回復 ' + p.heal.toLocaleString() : ''}</span></div>`).join('');
      const lt = MAT_ORDER.filter(m => r.loot && r.loot[m]).map(m => `<span class="mat">${MATS[m].name}<b>+${r.loot[m]}</b></span>`).join('');
      $('resLoot').innerHTML = lt ? lt : '';
      $('result').classList.remove('hide');
      $('hud').classList.add('hide'); $('ctl').classList.add('hide');
    }, r.win ? 2200 : 1400);
    const lvLines = [];
    if (r.xp > 0 && Array.isArray(r.party)) {
      const xp = store.get('xp', {});
      for (const p of r.party) { if (!HEROES[p.kind]) continue; const before = levelFromXp(xp[p.kind] || 0).lv; xp[p.kind] = (xp[p.kind] || 0) + Math.min(400, r.xp | 0); const after = levelFromXp(xp[p.kind]).lv;
        lvLines.push(`<span>${HEROES[p.kind].name} +${Math.min(400, r.xp | 0)}けいけん${after > before ? ` <b>Lv${before}→Lv${after}</b>` : ''}</span>`); }
      store.set('xp', xp); this.buildCards();
    }
    setTimeout(() => { $('resLv').innerHTML = lvLines.join(''); }, 0);
    if (r.loot) { const mats = store.get('mats', {}); for (const m in r.loot) mats[m] = (mats[m] || 0) + r.loot[m]; store.set('mats', mats); }
    if (r.win) {
      const best = store.get('best', {}); const order = ['C', 'B', 'A', 'S'];
      const k = on ? this.app.online.hero : this.app.party[0]; const tag = r.rank + (this.app.diff === 'hard' ? '+' : '');
      const old = best[k]; const score = s => s ? order.indexOf(s[0]) + (s.length > 1 ? 4 : 0) : -1;
      if (score(tag) > score(old)) { best[k] = tag; store.set('best', best); this.buildCards(); }
    }
  }
}

function sanitizeResult(r) {
  const n = v => Math.max(0, Math.min(1e7, Math.round(+v || 0)));
  const party = (Array.isArray(r.party) ? r.party : []).filter(p => p && HEROES[p.kind]).slice(0, 4)
    .map(p => ({ kind: p.kind, name: HEROES[p.kind].name, color: HEROES[p.kind].color, dmg: n(p.dmg), heal: n(p.heal), downs: n(p.downs), revives: n(p.revives) }));
  const loot = {}; for (const m of MAT_ORDER) loot[m] = Math.min(20, n(r.loot && r.loot[m]));
  return { xp: Math.min(400, n(r.xp)), win: !!r.win, time: n(r.time), party, downs: n(r.downs), rank: ['S', 'A', 'B', 'C', '-'].includes(r.rank) ? r.rank : '-', mvp: HEROES[r.mvp] ? r.mvp : '', waveReached: Math.min(5, n(r.waveReached)), loot };
}

function levelOf(kind) { const xp = store.get('xp', {}); return levelFromXp(xp[kind] || 0); }
function levelsMap() { const m = {}; for (const k of HERO_ORDER) m[k] = levelOf(k).lv; return m; }

// ===== app: renderer, camera, loop =====
class App {
  constructor() {
    const canvas = $('gl');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 1.5, powerPreference: 'high-performance' });
    this.pr = Math.min(dpr, 1.75); this.renderer.setPixelRatio(this.pr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    this.ui = new UI(this);
    this.game = this.local = new Game({ ui: this.ui });
    this.camPos = new THREE.Vector3(0, 12, 18); this.camLook = new THREE.Vector3();
    this.mode = 'title'; this.paused = false; this.party = store.get('party', DEFAULT_PARTY.slice()).filter(k => HEROES[k]).slice(0, 4); this.focus = this.party[0] || 'akari'; this.diff = 'normal';
    this.menuT = 0; this.frameTimes = []; this.lowQ = 0;
    this.online = new Online(this);
    this.onResize(); addEventListener('resize', () => this.onResize());
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play' && !this.paused && !this.online.active) this.pause(true); });
    this.last = performance.now();
    requestAnimationFrame(t => this.loop(t));
  }
  restore(d) {
    if (d && Array.isArray(d.party) && d.party.every(k => HEROES[k])) this.party = d.party.slice(0, 4);
    this.focus = this.party[0] || 'akari';
    if (d && DIFFS[d.diff]) this.diff = d.diff;
    const m = d && typeof d.muted === 'boolean' ? d.muted : store.get('muted', false);
    this.setMuted(m, true);
    this.ui.markDiff(this.diff);
    this.toTitle();
    if (STANDALONE) {
      $('onHow').textContent = '1台が「ルームを作る」を押して、出てきた招待リンクを友だちに送ります。友だちはそのリンクを開くだけで参加できます。コードを入れて参加することもできます。';
      const m = /[?&]room=(\d{4})/.exec(location.search);
      if (m) { this.online.open(); $('onCode').value = m[1]; this.online.join(m[1]); }
    }
    if (window.claude?.hot) window.claude.hot.snapshot(() => ({ party: this.party, diff: this.diff, muted: Sound.muted }));
  }
  setMuted(m, quiet) { Sound.setMuted(m); this.ui.setMuteLabel(m); store.set('muted', m); }
  onResize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = h > w;
    this.camera.fov = this.portrait ? 62 : 48;
    this.camera.updateProjectionMatrix();
  }
  // ---------- menu scenes ----------
  menuScene() {
    const g = this.game; g.clear(); g.state = 'menu'; g.boss = null;
    g.gear = this.ui.gearFor();
    HERO_ORDER.forEach((k, i) => {
      const off = i - 3.5;
      const a = new Actor(g, k, 0, off * 1.75, 2.4 - Math.abs(off) * 0.35); a.facing = -off * 0.08; a.isPlayer = false;
      g.actors.push(a); g.heroes.push(a);
    });
    // a few ghosts lurking in the back for the title screen
    const ghosts = [['kemurin', -5, -5], ['hitotsume', 4.5, -6], ['kemurin', 7, -3]];
    for (const [k, x, z] of ghosts) { const e = new Actor(g, k, 1, x, z); e.facing = angTo(e.pos, { x: 0, z: 3 }); g.actors.push(e); }
    g.player = null;
  }
  toTitle() {
    if (this.game !== this.local) { this.mirror && this.mirror.reset(); this.game = this.local; }
    this.mode = 'title'; this.paused = false; Sound.music('calm');
    this.menuScene(); this.ui.show('title');
    $('boot').classList.add('hide');
  }
  toSelect() {
    if (this.mode !== 'select') { this.menuScene(); }
    this.mode = 'select'; this.ui.show('select');
    this.ui.markCard(); this.focusHero(this.focus, true);
    Sound.resume(); Sound.music('calm');
  }
  focusHero(k, quiet) {
    this.focus = k;
    for (const h of this.game.heroes) { h.anim.setLoop(h.kind === k ? 'wave' : (this.party.includes(h.kind) ? 'guard' : null)); if (h.kind === k && !quiet) h.anim.play('victory'); }
    this.ui.markCard();
  }
  toggleHero(k) {
    const i = this.party.indexOf(k);
    if (this.focus !== k) { this.focusHero(k); return; } // first tap shows the character
    if (i >= 0) this.party.splice(i, 1);
    else { if (this.party.length >= 4) this.party.pop(); this.party.push(k); }
    store.set('party', this.party);
    this.ui.markCard(); this.focusHero(k);
  }
  setLeader(k) {
    const i = this.party.indexOf(k); if (i < 0) return;
    this.party.splice(i, 1); this.party.unshift(k); store.set('party', this.party);
    this.ui.markCard(); this.focusHero(k);
  }
  setDiff(d) { this.diff = d; this.ui.markDiff(d); }
  startPlay(fromModal) {
    Sound.resume();
    $('pause').classList.add('hide'); $('result').classList.add('hide');
    if (!store.get('howto', 0)) { this.pendingStart = true; $('howto').classList.remove('hide'); return; }
    this.beginPlay();
  }
  beginPlay(net) {
    if (this.game !== this.local) { this.mirror && this.mirror.reset(); this.game = this.local; }
    this.mode = 'play'; this.paused = false;
    $('pause').classList.add('hide'); $('result').classList.add('hide');
    if (this.party.length < 4) for (const k of HERO_ORDER) if (this.party.length < 4 && !this.party.includes(k)) this.party.push(k);
    if (net) this.game.start({ party: net.party, leader: net.leader }, net.diff, { gear: net.gear, guestHero: net.guestHero, levels: net.levels });
    else { this.game.disableNet(); this.game.start({ party: this.party, leader: this.party[0] }, this.diff, { gear: this.ui.gearFor(), levels: levelsMap() }); }
    this.ui.show('play'); this.ui.setupHUD(this.game);
    this.camPos.set(this.game.player.pos.x, 30, this.game.player.pos.z + 26);
    Sound.music('calm');
  }
  beginMirror() {
    if (!this.mirror) this.mirror = new MirrorGame({ ui: this.ui });
    this.mirror.reset(); this.mirror.gid = null;
    this.game = this.mirror; this.mode = 'mirror'; this.paused = false;
    $('pause').classList.add('hide'); $('result').classList.add('hide'); $('online').classList.add('hide');
    this.ui.show('play'); this.camPos.set(0, 30, 26);
  }
  pause(p) {
    if (this.online.active && (this.mode === 'mirror' || this.mode === 'play')) { // online: the battle keeps going
      $('pause').classList.toggle('hide', !p); $('pauseTitle').textContent = 'メニュー'; $('pauseNote').classList.remove('hide');
      $('retry').classList.add('hide'); $('resume').textContent = 'もどる'; return;
    }
    $('pauseTitle').textContent = '一時停止'; $('pauseNote').classList.add('hide'); $('retry').classList.remove('hide'); $('resume').textContent = 'つづける';
    if (this.mode !== 'play' || this.game.state !== 'play') { if (!p) { this.paused = false; $('pause').classList.add('hide'); } return; }
    this.paused = p; $('pause').classList.toggle('hide', !p);
    if (p) this.ui.held.attack = false;
  }
  // ---------- loop ----------
  loop(now) {
    requestAnimationFrame(t => this.loop(t));
    let dt = (now - this.last) / 1000; this.last = now;
    if (dt > 0.1) dt = 0.1;
    this.adaptQuality(dt);
    if (this.online.role === 'guest') this.online.guestTick(now);
    const g = this.game;
    if (this.mode === 'mirror') {
      if (g.player && g.state === 'play') this.ui.readInput(g.player);
      g.mirrorStep(dt);
      this.followCam(dt);
      this.ui.updateHUD(g, this.camera, dt);
    } else if (this.mode === 'play') {
      if (!this.paused) {
        if (g.player && g.state === 'play') this.ui.readInput(g.player);
        const sub = dt > 1 / 40 ? 2 : 1;
        for (let i = 0; i < sub; i++) g.step(dt / sub);
      }
      if (this.online.role === 'host') this.online.hostTick(now);
      this.followCam(dt);
      this.ui.updateHUD(g, this.camera, this.paused ? 0 : dt);
    } else {
      this.menuT += dt;
      g.step(dt);
      this.menuCam(dt);
    }
    this.renderer.render(g.world.scene, this.camera);
  }
  followCam(dt) {
    const g = this.game, p = g.player || g.heroes[0]; if (!p) return;
    const portrait = this.portrait;
    let back = portrait ? 13 : 10, up = portrait ? 16 : 11;
    if (g.boss && g.boss.alive) { back += 2.5; up += 3; }
    const tx = p.pos.x, tz = p.pos.z + (portrait ? 1.5 : 0.5);
    const k = 1 - Math.exp(-dt * 5);
    this.camPos.x = lerp(this.camPos.x, tx, k); this.camPos.y = lerp(this.camPos.y, up, k); this.camPos.z = lerp(this.camPos.z, tz + back, k);
    this.camLook.x = lerp(this.camLook.x, tx, k); this.camLook.y = 0.8; this.camLook.z = lerp(this.camLook.z, tz - (portrait ? 1.2 : 0.4), k);
    const s = g.shakeV * 0.6;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * s, this.camPos.y + (Math.random() - 0.5) * s, this.camPos.z + (Math.random() - 0.5) * s);
    this.camera.lookAt(this.camLook);
  }
  menuCam(dt) {
    const t = this.menuT;
    let target, pos;
    if (this.mode === 'select') {
      const h = this.game.heroes.find(h => h.kind === this.focus) || this.game.heroes[0];
      for (const o of this.game.actors) o.model.group.visible = o === h;
      h.facing = Math.sin(t * 0.6) * 0.5;
      // landscape: hero sits in the left half beside the roster; portrait: in the top area above it
      target = new THREE.Vector3(h.pos.x + (this.portrait ? 0 : 1.15), this.portrait ? 0.15 : 0.85, h.pos.z);
      pos = new THREE.Vector3(target.x, this.portrait ? 1.6 : 1.35, h.pos.z + (this.portrait ? 6.8 : 4.6));
    } else {
      for (const o of this.game.actors) o.model.group.visible = true;
      target = new THREE.Vector3(0, 1.2, 0);
      const a = Math.sin(t * 0.15) * 0.35;
      pos = new THREE.Vector3(Math.sin(a) * 11, this.portrait ? 6 : 3.8, 2 + Math.cos(a) * (this.portrait ? 19 : 11.5));
    }
    const k = 1 - Math.exp(-dt * 3);
    this.camPos.lerp(pos, k); this.camLook.lerp(target, k);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
  }
  adaptQuality(dt) {
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 90) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length; this.frameTimes = [];
    if (avg > 1 / 42 && this.pr > 0.8) { this.pr = Math.max(0.8, this.pr - 0.25); this.renderer.setPixelRatio(this.pr); this.onResize(); }
  }
}

// ---------- boot ----------
try {
  const app = window.__app = new App();
  const h = window.claude?.hot;
  let booted = false; const go = d => { if (booted) return; booted = true; app.restore(d || {}); };
  if (h && h.ready) { h.ready(go); setTimeout(() => go(h.data ?? {}), 2500); } else go(h?.data ?? {});
} catch (err) {
  const b = document.getElementById('boot');
  b.classList.remove('hide');
  b.innerHTML = 'ゲームを起動できませんでした<small>この端末のブラウザでは3D表示が使えないようです（' + String(err && err.message || err).replace(/[<>&]/g, '') + '）</small>';
  console.error(err);
}

}
