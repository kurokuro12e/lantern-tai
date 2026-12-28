import * as THREE from 'three';
const GLB_KINDS = [], GLB_VER = {};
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
  let ctx = null, master = null, sfxBus = null, musicBus = null, bgmBus = null, muted = false;
  // the two battle tracks and the victory music (original score, played live with Tone.js on the game's own audio context)
  let bgm = null, bgmState = 'none', bgmSong = null, want = 'calm', bgmPaused = false;
  const BGM_LEVEL = 0.8, TONE_URL = 'https://cdn.jsdelivr.net/npm/tone@14.7.77/build/Tone.js';
  let noiseBuf = null, musicTimer = null, musicStep = 0, musicMode = 'calm', nextNoteTime = 0;
  // sound effects (original, computed in the browser): made at load, played through the effects bus
  let fx = null;
  if (HAS_DOM && window.GameSFX && (window.AudioContext || window.webkitAudioContext)) { try { window.GameSFX.prepare(); } catch (e) {} } // no sound possible, no work

  function init() {
    if (ctx || !HAS_DOM) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { ctx = new AC(); } catch (e) { return; }
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.8; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.gain.value = 0.7; sfxBus.connect(master);
    musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(master);
    bgmBus = ctx.createGain(); bgmBus.gain.value = 0.42; bgmBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    if (window.GameSFX) { try { fx = window.GameSFX.create(ctx, sfxBus); } catch (e) { fx = null; } }
  }
  function resume() { init(); if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {}); /* an iPhone says 'interrupted' after a call */ if (ctx) loadBgm(); }
  // load Tone.js and build the instruments once, after the first tap, while the player is still in the menus
  function loadBgm() {
    if (bgmState !== 'none' || !HAS_DOM || !window.BattleBGM) return;
    bgmState = 'loading';
    const go = async () => {
      try {
        const T = window.Tone; T.setContext(new T.Context(ctx));
        bgm = window.BattleBGM.create(T, { destination: bgmBus, volume: BGM_LEVEL });
        await bgm.ready(); bgmState = 'ready'; window.__bgmReady = true; apply(true);
      } catch (e) { bgmState = 'failed'; bgm = null; apply(true); }
    };
    if (window.Tone) { go(); return; }
    const sc = document.createElement('script'); sc.src = TONE_URL; sc.async = true;
    sc.onload = go; sc.onerror = () => { bgmState = 'failed'; };
    document.head.appendChild(sc);
  }
  function apply(force) {
    if (!ctx) return;
    const live = bgmState === 'ready' && bgm;
    if (want === 'battle' || want === 'boss') {
      if (!live) { oldMusic(want === 'boss' ? 'boss' : 'calm'); return; }
      oldMusic('off');
      const song = want === 'boss' ? 'boss' : 'normal';
      if (song === bgmSong && !force) return;
      try {
        if (song === 'boss' && bgmSong === 'normal' && !force) bgm.toBoss(); // finish the bar, the bridge, then the boss track
        else if (song !== bgmSong || force === 'restart') bgm.start(song);
        bgmSong = song; bgm.setVolume(bgmPaused ? 0 : BGM_LEVEL);
      } catch (e) { /* keep quiet rather than break the game */ }
    } else if (want === 'win') { // the moment of victory: the fight is cut on its next beat by the fanfare, and the festival part goes on under the result screen
      if (!live) { if (!force) play('win'); oldMusic('calm'); return; } // the live music has not loaded: the short tune, then the menu music
      if (bgmSong === 'win') return;
      oldMusic('off');
      try { if (force) bgm.start('w_a'); else if (!bgmSong || bgm.toWin() === false) bgm.start('win'); bgmSong = 'win'; bgm.setVolume(bgmPaused ? 0 : BGM_LEVEL); } catch (e) { bgmSong = null; } // force: it finished loading under the result screen, too late for the fanfare
    } else {
      if (live && bgmSong) { try { bgm.stop(0.6); } catch (e) {} bgmSong = null; }
      oldMusic(want);
    }
  }
  // the battle music goes quiet while the game is paused and comes back on resume
  function pauseMusic(p) { bgmPaused = p; if (bgm && bgmState === 'ready' && bgmSong) bgm.setVolume(p ? 0 : BGM_LEVEL); if (musicBus) musicBus.gain.setTargetAtTime(p ? 0 : 0.32, ctx.currentTime, 0.05); }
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
  function play(name) { return !!(ctx && !muted && fx && fx.play(name)); }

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
  // mode: 'calm' (menus), 'battle' (waves), 'boss', 'win' (victory and its result screen), 'off'; restart: start the battle track from its beginning
  function music(mode, restart) {
    want = mode; if (!ctx) return;
    if (restart && bgmSong && (mode === 'battle' || mode === 'boss')) { apply('restart'); return; }
    apply(false);
  }
  function oldMusic(mode) {
    if (!ctx) return;
    if (mode === 'off') { clearInterval(musicTimer); musicTimer = null; return; }
    if (mode !== musicMode) musicStep = 0;
    musicMode = mode;
    if (!musicTimer) { nextNoteTime = ctx.currentTime + 0.1; musicTimer = setInterval(musicTick, 50); }
  }
  return { init, resume, play, music, pauseMusic, setMuted, get muted() { return muted; }, get bgmState() { return bgmState; }, get bgmSong() { return bgmSong; }, _bus: () => ({ ctx, sfxBus, bgmBus, master }) };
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
  ['earL', 5], ['earR', 5], ['toeL', 14], ['toeR', 17],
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
    [P.headR * (P.earX ?? 0.55), P.headR * (0.85 + (P.earY ?? 0.66)), 0], [-P.headR * (P.earX ?? 0.55), P.headR * (0.85 + (P.earY ?? 0.66)), 0],
    [0, -0.035, P.foot[2] * 0.5], [0, -0.035, P.foot[2] * 0.5],
  ];
}

// ---------- geometry helpers ----------
const _v = new THREE.Vector3();
// color: a hex value or a function (v, i, geo) -> hex; weightFn (v, i, geo) -> [bone, w, bone, w...]
// ol: how much of the ink outline this part gets (0 for eyes and other face details)
function partGeo(geo, color, weightFn, matrix, ol = 1) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  if (matrix) geo.applyMatrix4(matrix);
  const pos = geo.attributes.position, n = pos.count;
  const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), ola = new Float32Array(n).fill(ol);
  const fixed = typeof color === 'function' ? null : new THREE.Color(color), c = new THREE.Color();
  const cen = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    _v.fromBufferAttribute(pos, i);
    // patterned parts are colored per triangle (at its centre), so color borders stay crisp like painted cel shading
    if (fixed) c.copy(fixed); else if (i % 3 === 0) { cen.set(0, 0, 0); for (let k = 0; k < 3 && i + k < n; k++) cen.add(_V3(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k))); cen.multiplyScalar(1 / 3); c.set(color(cen.clone(), i, geo)); }
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    const w = weightFn(_v, i, geo);
    for (let k = 0; k < 4; k++) { si[i * 4 + k] = w[k * 2] || 0; sw[i * 4 + k] = w[k * 2 + 1] || 0; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  geo.setAttribute('ol', new THREE.BufferAttribute(ola, 1));
  return geo;
}
function mergeGeos(list) {
  let total = 0; list.forEach(g => total += g.attributes.position.count);
  const out = new THREE.BufferGeometry();
  const names = ['position', 'normal', 'color', 'skinIndex', 'skinWeight', 'ol'];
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
  // four soft steps, blended at the edges, so curved surfaces shade smoothly but still read as hand-painted
  const d = new Uint8Array([84, 84, 84, 255, 140, 140, 140, 255, 205, 205, 205, 255, 255, 255, 255, 255]);
  TOON_GRAD = new THREE.DataTexture(d, 4, 1, THREE.RGBAFormat);
  TOON_GRAD.minFilter = TOON_GRAD.magFilter = THREE.LinearFilter;
  TOON_GRAD.needsUpdate = true;
  return TOON_GRAD;
}
function outlineMaterial(width) {
  const m = new THREE.MeshBasicMaterial({ color: 0x14101f, side: THREE.BackSide });
  m.customProgramCacheKey = () => 'outline' + width.toFixed(4);
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float ol;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(objectNormal) * ${width.toFixed(4)} * ol;`);
  };
  return m;
}

// smoother shapes: every curved part of a character gets more segments (fewer on slow phones)
const MODEL_DETAIL = (() => { if (typeof globalThis !== 'undefined' && globalThis.__MODEL_DETAIL) return globalThis.__MODEL_DETAIL; try { const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 8, mem = (typeof navigator !== 'undefined' && navigator.deviceMemory) || 8; return cores <= 4 || mem <= 2 ? 1.0 : 1.35; } catch (e) { return 1.2; } })();
let DETAIL_NOW = MODEL_DETAIL; // per model: small, numerous ghosts get fewer segments
const _seg = (n, min) => Math.max(min, Math.round((n === undefined ? 12 : n) * DETAIL_NOW));
class SphereG extends THREE.SphereGeometry { constructor(r, w, h, ...a) { super(r, _seg(w ?? 32, 4), _seg(h ?? 16, 3), ...a); } }
class CylinderG extends THREE.CylinderGeometry { constructor(rt, rb, h, rs, hs, ...a) { super(rt, rb, h, _seg(rs ?? 32, 4), hs ?? 1, ...a); } }
class ConeG extends THREE.ConeGeometry { constructor(r, h, rs, hs, ...a) { super(r, h, rs !== undefined && rs <= 6 ? rs : _seg(rs ?? 32, 4), hs ?? 1, ...a); } }
class CapsuleG extends THREE.CapsuleGeometry { constructor(r, l, cs, rs, ...a) { super(r, l, _seg(cs ?? 4, 2), _seg(rs ?? 8, 4), ...a); } }
class TorusG extends THREE.TorusGeometry { constructor(r, t, rs, ts, ...a) { super(r, t, _seg(rs ?? 12, 3), _seg(ts ?? 48, 6), ...a); } }
const GLB_BODIES = {};
// textured bodies: game kind -> character file (bodies arrive from loadBodies; slow phones keep the procedural ones)
const TEX_BODIES = {}, TEX_KINDS = { akari: 'fox', iwao: 'donbee', yabure: 'lantern', mint: 'kappa', sora: 'tengu', gantetsu: 'oni', hisame: 'hisame' };
const TEX_LATER = new Set(['gantetsu', 'hisame']); // boss bodies: read only when that boss is chosen
function buildModel(def) {
  const tb = TEX_BODIES[def.id];
  if (tb && !def.noGlb && typeof CHARACTERS !== 'undefined') {
    const c = CHARACTERS[TEX_KINDS[def.id]], m = buildTexturedModel({ THREE, toonGradient }, tb, Object.assign({}, c, { scale: (def.texScale || c.scale || 1) * (def.scale || 1) / (def.scale || 1) }));
    m.textured = true;
    // equipped weapons and charms still show in hand (the picture has none of its own)
    // a character with claws (the fox) carries an equipped weapon at the hip instead of in the hand
    const atHip = c.weaponAtHip ?? ['fox', 'kappa', 'tengu'].includes(TEX_KINDS[def.id]); // claws, or hands the picture keeps busy (the dish water, the feather fan)
    (def.props || []).forEach(pr => { if (!pr.gear) return; const hand = pr.bone === 'handR' || pr.bone === 'handL', bone = atHip && hand ? 'hips' : pr.bone; if (!m.bones[bone]) return;
      const obj = makeProp(pr, m.P); if (!obj) return; if (pr.s && !['claw', 'flame'].includes(pr.t)) obj.scale.multiplyScalar(pr.s);
      if (atHip && hand) { obj.position.set(pr.bone === 'handR' ? -0.24 : 0.24, -0.02, -0.04); obj.rotation.set(Math.PI * 0.82, 0, pr.bone === 'handR' ? 0.12 : -0.12); }
      m.bones[bone].add(obj); });
    return m;
  }
  DETAIL_NOW = MODEL_DETAIL * (def.detail ?? 1);
  try { return buildModelInner(def); } finally { DETAIL_NOW = MODEL_DETAIL; }
}
function buildModelInner(def) {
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
  const add = (geo, color, wfn, m, ol) => parts.push(partGeo(geo, color, wfn, m, ol));
  const seg = 10;

  const st = def.st || {}, F = def.face;
  const torsoW = v => {
    const yH = wp[BI.hips].y, yN = wp[BI.neck].y, t = (v.y - yH) / (yN - yH + 1e-6);
    if (t < 0.4) return [BI.hips, 1 - smoothstep(0.1, 0.4, t), BI.spine, smoothstep(0.1, 0.4, t)];
    return [BI.spine, 1 - smoothstep(0.45, 0.75, t), BI.chest, smoothstep(0.45, 0.75, t)];
  };
  // torso: lofted from the crotch to the base of the neck (seat, waist, chest, sloped shoulders)
  const tY0 = wp[BI.hips].y - P.legR * 1.1, tY1 = wp[BI.neck].y + 0.03;
  {
    const bp = st.bellyPatch;
    add(torsoGeo(tY0, tY1, P, st), C.body, torsoW);
    // a lighter belly as a thin shell with a clean oval edge
    if (bp) add(torsoGeo(tY0, tY1, P, st, 1, 0, (t, cs, sn) => smoothstep(0.3, 0.6, (sn > 0 ? sn : 0) * gauss(cs / (bp.w ?? 0.55)) * gauss((t - (bp.t ?? 0.42)) / (bp.h ?? 0.26)))), bp.c, torsoW, null, 0);
    if (C.belt) add(new CylinderG(1, 1, 0.07, 16, 1), C.belt, rigid(BI.spine),
      trs([0, wp[BI.spine].y - 0.04, 0], null, [prof(torsoProfile(P, st), (wp[BI.spine].y - 0.04 - tY0) / (tY1 - tY0))[0] * 1.06, 1, prof(torsoProfile(P, st), (wp[BI.spine].y - 0.04 - tY0) / (tY1 - tY0))[1] * 1.08]));
  }
  // head
  const hc = wp[BI.head].clone().add(new THREE.Vector3(0, P.headR * 0.85, 0));
  const H = rigid(BI.head);
  if (F) {
    const R = P.headR, skin = C.skin;
    add(headGeo(hc, R, F), skin, H);
    faceShells(F, C).forEach(sh => add(headGeo(hc, R, F, sh), sh.c, H, null, sh.ol));
    addEyes((g, c, w, m) => add(g, c, w, m, 0), hc, R, F, def.eyes || {}, H);
    if (F.mouth) addMouth((g, c, w, m) => add(g, c, w, m, 0), hc, R, F, F.mouth, H);
    if (F.nose) { const ny = F.muzzle ? F.muzzle.y + 0.04 : -0.12, s = headSurf(hc, R, F, [0, ny, Math.sqrt(1 - ny * ny)], 0);
      add(new SphereG(1, 10, 8), F.nose.c ?? 0x1b1612, H, decalM(s.p, s.n, R * (F.nose.w ?? 0.09), R * (F.nose.h ?? 0.065), R * (F.nose.d ?? 0.07)), F.nose.ol ?? 0); }
    if (F.blush) [-1, 1].forEach(sx => { const s = headSurf(hc, R, F, [sx * 0.56, -0.24, 0.79], 0.004);
      add(new SphereG(1, 10, 6), F.blush, H, decalM(s.p, s.n, R * 0.13, R * 0.07, R * 0.03), 0); });
  } else {
    add(new SphereG(P.headR, 18, 14), C.skin, H, trs([hc.x, hc.y, hc.z], null, def.headScale || [1, 0.94, 0.96]));
    // eyes
    const eye = def.eyes || { n: 2, y: 0.0, x: 0.36, size: 0.17, color: 0x1b1530 };
    const eyeList = eye.n === 1 ? [0] : eye.n === 4 ? [-1, 1, -0.45, 0.45] : [-1, 1];
    eyeList.forEach((sx, i) => {
      const up = eye.n === 4 && i >= 2 ? 0.28 : 0;
      const ex = sx * eye.x * P.headR, ey = hc.y + (eye.y + up) * P.headR;
      const ez = hc.z + Math.sqrt(Math.max(0.01, 1 - (sx * eye.x) ** 2 - (eye.y + up) ** 2)) * P.headR * 0.93;
      const s = eye.size * P.headR * (up ? 0.7 : 1);
      add(new SphereG(s, 10, 8), eye.white || 0xffffff, H, trs([ex, ey, ez - s * 0.2], null, [1, eye.tall || 1.25, 0.45]), 0);
      add(new SphereG(s * 0.62, 8, 6), eye.color, H, trs([ex, ey - s * 0.08, ez + s * 0.08], null, [1, eye.tall || 1.25, 0.45]), 0);
      add(new SphereG(s * 0.2, 6, 4), 0xffffff, H, trs([ex + s * 0.2, ey + s * 0.3, ez + s * 0.22], null, [1, 1, 0.5]), 0);
    });
  }
  // hair / hat / horns / ears (head accessories)
  const torsoAt = y => prof(torsoProfile(P, st), clamp((y - tY0) / (tY1 - tY0), 0, 1));
  const FF = F || {};
  const surf = (dir, lift) => headSurf(hc, P.headR, FF, dir, lift);
  const lockTo = (d0, d1, d2, lift, r, c, opt = {}) => { // a curved lock of hair from the scalp outward
    const R = P.headR, a0 = surf(d0, -0.04), a1 = surf(d1, lift * 0.8), a2 = d2.isVector3 ? { p: d2 } : surf(d2, lift);
    const pts = [a0.p, a1.p, a2.p]; if (opt.tip) pts.push(a2.p.clone().add(opt.tip.clone().multiplyScalar(R)));
    const g = curveLoft(pts, t => r * R * Math.pow(1 - t, opt.pow ?? 0.8) * (t < 0.1 ? 0.75 + t * 2.5 : 1), { fixed: true, n: 9, m: 7, wide: opt.wide ?? 1.5, flat: opt.flat ?? 0.42, S: opt.S || _V3(1, 0, 0), F: a1.n });
    add(g, c, opt.w || (opt.chest ? (v, i, geo) => { const t = geo.attributes.lt.getX(i); return [BI.head, 1 - t * 0.45, BI.chest, t * 0.45]; } : H));
  };
  (def.head || []).forEach(a => {
    const R = P.headR;
    if (a.t === 'ears2') [['L', 1], ['R', -1]].forEach(([sd, sg]) => {
      const base = wp[BI['ear' + sd]], h = (a.h ?? 0.8) * R, w = (a.w ?? 0.3) * R, out = _V3(sg, 0, 0), up = _V3(0, 1, 0), tilt = a.tilt ?? 0.35;
      const style = a.style || 'fox';
      const pts = style === 'fox' ? [base.clone().addScaledVector(out, -w * 0.4).addScaledVector(up, -w * 0.3), base.clone().addScaledVector(out, h * tilt * 0.3).addScaledVector(up, h * 0.45), base.clone().addScaledVector(out, h * tilt * 0.75).addScaledVector(up, h * 0.92).add(_V3(0, 0, -h * 0.06))]
        : [base.clone().addScaledVector(out, -w * 0.3).addScaledVector(up, -w * 0.3), base.clone().addScaledVector(out, h * tilt * 0.3).addScaledVector(up, h * 0.4), base.clone().addScaledVector(out, h * tilt * 0.5).addScaledVector(up, h * 0.75)];
      const rad = style === 'fox' ? t => w * Math.pow(1 - t, 0.85) * (t < 0.08 ? 0.85 : 1) : t => w * Math.pow(Math.sin(Math.min(1, 0.15 + t * 0.85) * Math.PI), 0.55);
      const g = curveLoft(pts, rad, { n: 10, m: 10, wide: 1, flat: a.flat ?? 0.42, S: _V3(1, 0, 0), F: _V3(0, 0.3, 1), cap0: 0, cap1: style === 'fox' ? 0 : w * 0.2 });
      add(g, (v, i, geo) => { const t = geo.attributes.lt.getX(i), an = geo.attributes.la.getX(i), sn = Math.sin(an), cs = Math.cos(an);
        return a.c2 != null && sn > 0.25 && Math.abs(cs) < 0.75 && t > 0.08 && t < 0.88 ? a.c2 : (a.tip != null && t > 0.72 ? a.tip : a.c); },
        (v, i, geo) => { const t = geo.attributes.lt.getX(i), k = smoothstep(0.02, 0.35, t); return [BI.head, 1 - k, BI['ear' + sd], k]; });
    });
    if (a.t === 'locks') {
      const n = a.n ?? 5, c = a.c, L = a.len ?? 0.5, sp = a.spread ?? 0.62;
      if (a.style === 'bangs') for (let i = 0; i < n; i++) { const x = n === 1 ? 0 : lerp(-sp, sp, i / (n - 1)), cr = (a.curl ?? 0.25) * Math.sign(x || 0.01);
        lockTo([x * 0.5, 0.86, 0.12], [x * 0.95, 0.58, 0.72], [x * 1.12 + cr * 0.2, 0.42 - L, 0.9], a.lift ?? 0.1, a.r ?? 0.22, c, { tip: _V3(cr * 0.15, -0.05, 0.06), wide: a.wide ?? 1.6 }); }
      if (a.style === 'hime') for (let i = 0; i < n; i++) { const x = lerp(-sp, sp, i / (n - 1)); // straight-cut fringe
        lockTo([x * 0.5, 0.86, 0.1], [x * 0.98, 0.6, 0.74], [x * 1.08, 0.3 - L * 0.4, 0.94], a.lift ?? 0.09, a.r ?? 0.2, c, { wide: 1.9, pow: 0.25, flat: 0.38 }); }
      if (a.style === 'side') [-1, 1].forEach(sx => { for (let k = 0; k < (a.n ?? 1); k++) lockTo([sx * 0.72, 0.5, 0.36 - k * 0.2], [sx * 1.0, 0.0, 0.35 - k * 0.22], [sx * 0.98, -0.55 - L, 0.3 - k * 0.25], a.lift ?? 0.1, a.r ?? 0.2, c, { S: _V3(0, 0, 1), wide: 1.4, chest: L > 0.6 }); });
      if (a.style === 'back') for (let i = 0; i < n; i++) { const x = lerp(-0.8, 0.8, i / Math.max(1, n - 1));
        lockTo([x * 0.55, 0.55, -0.6], [x * 0.95, -0.3, -1.0], [x * 0.9, -0.9 - L, -0.92], a.lift ?? 0.12, a.r ?? 0.26, c, { wide: 1.6, chest: true, pow: 0.5 }); }
      if (a.style === 'spiky') for (let i = 0; i < n; i++) { const an = lerp(-1.1, 1.1, i / Math.max(1, n - 1)), sx = Math.sin(an), cz = a.back ?? -0.25;
        lockTo([sx * 0.4, 0.9, cz + 0.2], [sx * 0.75, 0.95, cz], _V3(hc.x + sx * R * 1.05, hc.y + R * (1.25 + L * Math.cos(an)), hc.z + R * (cz - 0.35)), 0.1, a.r ?? 0.26, c, { wide: 1.15, flat: 0.75, pow: 1.1 }); }
      if (a.style === 'tuft') lockTo([0.05, 0.92, 0.3], [0.15, 0.95, 0.75], [0.28 + (a.curl ?? 0.2), 0.62 - L, 1.0], a.lift ?? 0.18, a.r ?? 0.24, c, { tip: _V3(a.curl ?? 0.2, 0.12, 0.05), wide: 1.3 });
      if (a.style === 'cheek') [-1, 1].forEach(sx => { for (let k = 0; k < (a.n ?? 2); k++) { const y = -0.18 - k * 0.2;
        lockTo([sx * 0.8, y, 0.5], [sx * 1.0, y - 0.05, 0.25], _V3(hc.x + sx * R * (1.08 + L), hc.y + R * (y - 0.12 - k * 0.05), hc.z + R * (0.1 - k * 0.12)), 0.05, a.r ?? 0.2, c, { S: _V3(0, 1, 0), wide: 1.3, flat: 0.5 }); } });
      if (a.style === 'fringe') for (let i = 0; i < n; i++) { const an = i / n * TAU, sx = Math.sin(an), cz = Math.cos(an);
        lockTo([sx * 0.55, 0.82, cz * 0.55], [sx * 0.85, 0.5, cz * 0.85], [sx * 0.95, 0.25 - L, cz * 0.98], a.lift ?? 0.08, a.r ?? 0.2, c, { S: _V3(cz, 0, -sx), wide: 1.5 }); }
      if (a.style === 'swept') for (let i = 0; i < n; i++) { const x = lerp(-sp, sp, i / Math.max(1, n - 1)); // swept back, pointing behind
        lockTo([x * 0.5, 0.75, 0.55], [x * 0.85, 0.85, -0.2], _V3(hc.x + x * R * 0.9, hc.y + R * (0.7 - Math.abs(x) * 0.3), hc.z - R * (1.2 + L)), 0.14, a.r ?? 0.24, c, { wide: 1.4, flat: 0.55 }); }
    }
    if (a.t === 'horn2') [-1, 1].forEach(sx => { if (a.one && sx < 0) return;
      const b = surf([sx * (a.x ?? 0.45), a.y ?? 0.78, a.z ?? 0.2], -0.08).p, h = (a.h ?? 0.7) * R, o = _V3(a.one ? 0 : sx, 0, 0);
      const pts = [b, b.clone().add(_V3(0, h * 0.45, 0)).addScaledVector(o, h * (a.out ?? 0.18)), b.clone().add(_V3(0, h * 0.85, -h * (a.back ?? 0.1))).addScaledVector(o, h * (a.out ?? 0.18) * 1.5 + h * (a.curve ?? 0.1)), b.clone().add(_V3(0, h, -h * (a.back ?? 0.1) * 1.8)).addScaledVector(o, h * (a.curve ?? 0.1) * 2.2)];
      add(curveLoft(pts, t => (a.w ?? 0.16) * R * Math.pow(1 - t, 0.9), { n: 10, m: 8, cap0: 0 }), (v, i, geo) => a.c2 != null && geo.attributes.lt.getX(i) < 0.18 ? a.c2 : a.c, H); });
    if (a.t === 'nose2') { const s0 = surf([0, a.y ?? -0.06, 1], -0.06), L = (a.l ?? 0.8) * R, r0 = (a.r ?? 0.13) * R;
      add(curveLoft([s0.p, s0.p.clone().add(_V3(0, L * 0.05, L * 0.5)), s0.p.clone().add(_V3(0, L * (a.up ?? 0.12), L))], t => r0 * (1 - 0.4 * t), { n: 10, m: 10, cap0: 0, cap1: r0 * 0.7 }), a.c, H, null, 0.45); }
    if (a.t === 'moon') { const q = surf([0, 0.42, 0.9], 0.01); add(new THREE.TorusGeometry(1, 0.22, 4, 14, Math.PI * 1.1), a.c, H, decalM(q.p, q.n, R * 0.13, R * 0.13, R * 0.05, -Math.PI * 0.05), 0); }
    if (a.t === 'leaf') { // a little leaf on the head (a tanuki's shape-changing charm)
      const b = surf([0.12, 0.98, 0.1], -0.02).p, L = R * 0.7;
      const g = curveLoft([b, b.clone().add(_V3(L * 0.15, L * 0.35, -L * 0.05)), b.clone().add(_V3(L * 0.1, L * 0.75, -L * 0.25)), b.clone().add(_V3(-L * 0.05, L * 1.0, -L * 0.5))],
        t => R * 0.28 * Math.pow(Math.sin(Math.min(1, 0.05 + t) * Math.PI), 0.7), { n: 10, m: 8, wide: 1, flat: 0.12, S: _V3(1, 0, 0), F: _V3(0, 0, 1) });
      add(g, (v, i, geo) => { const an = geo.attributes.la.getX(i); return Math.abs(Math.cos(an)) < 0.25 ? a.c2 : a.c; }, H);
    }
    if (a.t === 'hood2') { // a round hood with an opening for the face and a soft rim
      const g = headGeo(hc, R * (a.s ?? 1.2), Object.assign({}, FF, { hair: null, muzzle: null, cheek: 0.02, jaw: 0.05 }));
      const p2 = g.attributes.position, op = a.open ?? 0.62;
      for (let i = 0; i < p2.count; i++) { const v = _V3(p2.getX(i), p2.getY(i), p2.getZ(i)).sub(hc), d = v.clone().normalize();
        const f = smoothstep(op - 0.3, op + 0.12, d.z - Math.max(0, -d.y - 0.1) * 0.4 + Math.max(0, d.y - 0.45) * 0.3); v.multiplyScalar(1 - f * 0.32); p2.setXYZ(i, hc.x + v.x, hc.y + v.y, hc.z + v.z); }
      g.computeVertexNormals(); add(g, a.c, H);
      if (a.rim) add(new TorusG(R * a.rim, R * 0.06, 8, 28), a.c2 ?? a.c, H, trs([hc.x, hc.y - R * 0.02, hc.z + R * 0.84], [-0.12, 0, 0], [1.02, 1.04, 0.7]));
      if (a.tail != null) { // the hood's soft tail droops down the back and ends in a pompom
        const s2 = a.s ?? 1.2, pts = [_V3(0, 0.48, -0.55), _V3(0, 0.62, -1.08), _V3(0.04, 0.22, -1.3), _V3(0.1, -0.22, -1.22)].map(v => v.multiplyScalar(R * s2).add(hc));
        add(curveLoft(pts, t => R * lerp(0.4, 0.14, Math.pow(t, 0.8)), { n: 12, m: 10, cap0: R * 0.2, cap1: R * 0.05 }), a.tail, H, null, 0.5);
        if (a.pom) add(new SphereG(R * 0.24, 10, 8), a.pom, H, trs([pts[3].x, pts[3].y - R * 0.08, pts[3].z]));
      } else if (a.pom) add(new SphereG(R * 0.22, 10, 8), a.pom, H, trs([hc.x, hc.y + R * 1.12, hc.z - R * 0.35]));
    }
  });
  (def.head || []).forEach(a => {
    const r = P.headR;

    if (a.t === 'cap') add(new SphereG(r * (a.s || 1.06), 16, 10, 0, TAU, 0, Math.PI * (a.cover || 0.5)), a.c, H,
      trs([hc.x, hc.y + r * (a.dy || 0.02), hc.z - r * (a.dz || 0.06)], [a.tilt || -0.25, 0, 0]));
    if (a.t === 'bangs') for (let i = -2; i <= 2; i++) add(new ConeG(r * 0.2, r * 0.5, 6), a.c, H,
      trs([hc.x + i * r * 0.22, hc.y + r * 0.62, hc.z + r * 0.72], [2.6, 0, i * 0.2]));
    if (a.t === 'spikes') for (let i = 0; i < (a.n || 5); i++) {
      const ang = (i / ((a.n || 5) - 1) - 0.5) * 2.2;
      add(new ConeG(r * 0.22, r * 0.75, 6), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.7, hc.y + Math.cos(ang) * r * 0.75, hc.z - r * 0.25], [-0.5, 0, -ang * 0.9]));
    }
    if (a.t === 'horns') [-1, 1].forEach(s => add(new ConeG(r * (a.w || 0.16), r * (a.h || 0.7), 7), a.c, H,
      trs([hc.x + s * r * (a.x || 0.55), hc.y + r * (a.y || 0.75), hc.z], [0, 0, -s * (a.ang || 0.45)])));
    if (a.t === 'ears') [-1, 1].forEach(s => add(new ConeG(r * 0.28, r * 0.6, 4), a.c, H,
      trs([hc.x + s * r * 0.62, hc.y + r * 0.7, hc.z - r * 0.05], [0, 0.78, -s * 0.5])));
    if (a.t === 'helmet') { add(new SphereG(r * 1.12, 16, 10, 0, TAU, 0, Math.PI * (F ? 0.44 : 0.55)), a.c, H, trs([hc.x, hc.y + r * (F ? 0.14 : 0.05), hc.z], F ? [-0.12, 0, 0] : null));
      add(new THREE.BoxGeometry(r * 0.18, r * 0.5, r * 0.18), a.c2 || a.c, H, trs([hc.x, hc.y + r * 1.05, hc.z])); }
    if (a.t === 'hood') add(new ConeG(r * 1.18, r * 1.9, 12, 1, true), a.c, H, trs([hc.x, hc.y + r * 0.55, hc.z - r * 0.1], [-0.15, 0, 0]));
    if (a.t === 'tophat') { add(new CylinderG(r * 0.5, r * 0.55, r * 0.8, 12), a.c, H, trs([hc.x, hc.y + r * 1.25, hc.z], [-0.1, 0, 0.1]));
      add(new CylinderG(r * 0.85, r * 0.85, r * 0.08, 14), a.c, H, trs([hc.x, hc.y + r * 0.85, hc.z], [-0.1, 0, 0.1])); }
    if (a.t === 'crown') for (let i = 0; i < 5; i++) { const ang = (i / 5) * TAU;
      add(new ConeG(r * 0.13, r * 0.55, 5), a.c, H, trs([hc.x + Math.sin(ang) * r * 0.55, hc.y + r * 0.95, hc.z + Math.cos(ang) * r * 0.55])); }
    if (a.t === 'mouth') add(new SphereG(r * (a.w || 0.22), 10, 6), a.c, H, trs([hc.x, hc.y - r * (a.y || 0.35), hc.z + r * 0.85], null, [1, a.h || 0.45, 0.35]));
    if (a.t === 'fangs') [-1, 1].forEach(s => add(new ConeG(r * 0.06, r * 0.18, 5), 0xffffff, H,
      trs([hc.x + s * r * 0.12, hc.y - r * 0.42, hc.z + r * 0.86], [Math.PI, 0, 0])));
    if (a.t === 'scarf') add(new TorusG(P.bodyW * 0.85, 0.05, 6, 14), a.c, rigid(BI.chest),
      trs([0, wp[BI.neck].y - 0.01, 0], [Math.PI / 2, 0, 0], [1, P.bodyD / P.bodyW + 0.1, 1]));
    if (a.t === 'hachimaki') { add(new TorusG(r * (F ? 0.99 : 1.0), r * (F ? 0.065 : 0.09), 6, 26), a.c, H, trs([hc.x, hc.y + r * (F ? 0.42 : 0.32), hc.z], [Math.PI / 2 - (F ? 0.2 : 0.12), 0, 0], F ? [1.0, 0.98, 1] : [1, 1.02, 1]));
      [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.12, r * 0.6, r * 0.04), a.c, H, trs([hc.x + s * r * 0.12, hc.y + r * 0.05, hc.z - r * 1.02], [0.4, 0, s * 0.35]))); }
    if (a.t === 'foxmask') { const x = hc.x + r * 0.72, y = hc.y + r * 0.45, z = hc.z + r * 0.35;
      add(new SphereG(r * 0.38, 12, 8), 0xfaf6ee, H, trs([x, y, z], [0, 0.9, -0.3], [1, 0.9, 0.55]));
      [-1, 1].forEach(s => add(new ConeG(r * 0.1, r * 0.25, 4), 0xfaf6ee, H, trs([x + s * r * 0.12, y + r * 0.35, z - r * 0.05], [0, 0, -s * 0.3])));
      [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.16, r * 0.03, r * 0.03), 0xc8361e, H, trs([x + r * 0.2, y + r * 0.05, z + s * r * 0.12], [0, 0.9, s * 0.3]))); }
    if (a.t === 'kasa') add(new ConeG(r * (a.w || 1.7), r * (a.h || 0.7), 18, 1), a.c, H, trs([hc.x, hc.y + r * (a.y || 0.95), hc.z]));
    if (a.t === 'crest') add(new TorusG(r * 0.5, r * 0.07, 5, 16, Math.PI), a.c, H, trs([hc.x, hc.y + r * 0.95, hc.z + r * 0.85], [0, 0, 0]));
    if (a.t === 'longhair') add(new CylinderG(r * 0.9, r * 1.15, r * (a.h || 2.2), 14, 2, true, Math.PI * 0.75, Math.PI * 1.5), a.c, v => [BI.head, 0.7, BI.chest, 0.3],
      trs([hc.x, hc.y - r * (a.h || 2.2) * 0.32, hc.z - r * 0.15]));
    if (a.t === 'tongue') add(new CapsuleG(r * 0.12, r * (a.l || 0.6), 4, 8), 0xd8455a, H, trs([hc.x, hc.y - r * (a.y || 0.55), hc.z + r * 0.95], [1.1, 0, 0]));
    if (a.t === 'rings') for (let i = -2; i <= 2; i++) { const yy = i * r * 0.36; const rr0 = r * Math.sqrt(Math.max(0.05, 1 - (yy / r) ** 2)) * 1.02;
      add(new TorusG(rr0, r * 0.045, 5, 22), a.c, H, trs([hc.x, hc.y + yy * (def.headScale ? def.headScale[1] : 1), hc.z], [Math.PI / 2, 0, 0], [def.headScale ? def.headScale[0] : 1, def.headScale ? def.headScale[2] : 1, 1])); }
    if (a.t === 'lidcaps') [-1, 1].forEach(s => add(new CylinderG(r * 0.55, r * 0.55, r * 0.14, 16), a.c, H, trs([hc.x, hc.y + s * r * (def.headScale ? def.headScale[1] : 1) * 0.98, hc.z])));
    if (a.t === 'canopy') { add(new ConeG(r * 1.9, r * 1.3, 10, 1, true), a.c, H, trs([hc.x, hc.y + r * 0.9, hc.z]));
      for (let i = 0; i < 10; i++) { const ang = i / 10 * TAU; add(new CylinderG(r * 0.03, r * 0.03, r * 2.0, 4), a.c2 || 0x3a2a1c, H, trs([hc.x + Math.sin(ang) * r * 0.95, hc.y + r * 0.88, hc.z + Math.cos(ang) * r * 0.95], [Math.cos(ang) * 1.0, 0, -Math.sin(ang) * 1.0])); }
      add(new CylinderG(r * 0.06, r * 0.06, r * 0.7, 5), a.c2 || 0x3a2a1c, H, trs([hc.x, hc.y + r * 1.75, hc.z])); }
    if (a.t === 'snout') { add(new SphereG(r * (a.w || 0.34), 12, 8), a.c, H, trs([hc.x, hc.y - r * (a.y || 0.18), hc.z + r * 0.86], null, [1, 0.75, a.l || 1.1]));
      add(new SphereG(r * 0.09, 8, 6), a.n || 0x1b1612, H, trs([hc.x, hc.y - r * (a.y || 0.18) + r * 0.05, hc.z + r * (0.86 + 0.32 * (a.l || 1.1))])); }
    if (a.t === 'pointyEars') [-1, 1].forEach(s => { add(new ConeG(r * (a.w || 0.3), r * (a.h || 0.75), 5), a.c, H, trs([hc.x + s * r * 0.55, hc.y + r * 0.82, hc.z - r * 0.05], [0, 0, -s * 0.35]));
      add(new ConeG(r * (a.w || 0.3) * 0.55, r * (a.h || 0.75) * 0.6, 5), a.c2 || 0xffe0c8, H, trs([hc.x + s * r * 0.55, hc.y + r * 0.76, hc.z + r * 0.06], [0, 0, -s * 0.35])); });
    if (a.t === 'roundEars') [-1, 1].forEach(s => add(new SphereG(r * (a.s || 0.24), 10, 8), a.c, H, trs([hc.x + s * r * 0.7, hc.y + r * 0.72, hc.z - r * 0.05], null, [1, 1, 0.55])));
    if (a.t === 'patches') [-1, 1].forEach(s => add(new SphereG(r * 0.24, 10, 8), a.c, H, trs([hc.x + s * r * 0.34, hc.y - r * 0.02, hc.z + r * 0.8], [0, 0, s * 0.4], [1.25, 0.9, 0.35])));
    if (a.t === 'dish') { add(new CylinderG(r * 0.55, r * 0.5, r * 0.1, 16), a.c || 0xf4f8ff, H, trs([hc.x, hc.y + r * 0.95, hc.z]));
      add(new TorusG(r * 0.56, r * 0.05, 5, 18), a.c2 || 0xc8d8e8, H, trs([hc.x, hc.y + r * 1.0, hc.z], [Math.PI / 2, 0, 0]));
      for (let i = 0; i < 10; i++) { const ang = i / 10 * TAU; add(new ConeG(r * 0.13, r * 0.4, 4), a.hair || 0x2a6a3a, H, trs([hc.x + Math.sin(ang) * r * 0.72, hc.y + r * 0.7, hc.z + Math.cos(ang) * r * 0.72], [Math.cos(ang) * 0.9, 0, -Math.sin(ang) * 0.9])); } }
    if (a.t === 'beak') add(new ConeG(r * 0.2, r * 0.42, 6), a.c || 0xf2c84a, H, trs([hc.x, hc.y - r * 0.22, hc.z + r * 1.0], [Math.PI / 2, 0, 0], [1.3, 1, 0.6]));
    if (a.t === 'longnose') add(new ConeG(r * 0.13, r * (a.l || 0.9), 8), a.c, H, trs([hc.x, hc.y - r * 0.06, hc.z + r * (0.9 + (a.l || 0.9) / 2)], [Math.PI / 2, 0, 0]));
    if (a.t === 'tokin') add(new CylinderG(r * 0.18, r * 0.28, r * 0.3, 6), a.c, H, trs([hc.x, hc.y + r * 1.05, hc.z + r * 0.2], [0.2, 0, 0]));
    if (a.t === 'brows') [-1, 1].forEach(s => add(new THREE.BoxGeometry(r * 0.3, r * 0.07, r * 0.05), a.c, H, trs([hc.x + s * r * 0.33, hc.y + r * 0.27, hc.z + r * 0.9], [0, 0, s * (a.ang || -0.3)])));
    if (a.t === 'hairpin') { const q = surf([-0.62, 0.55, 0.45], 0.04).p; add(new THREE.OctahedronGeometry(r * 0.15), a.c, H, trs([q.x, q.y, q.z], [0.3, 0.4, 0])); }
    if (a.t === 'blush') [-1, 1].forEach(s => add(new SphereG(r * 0.12, 8, 6), a.c, H,
      trs([hc.x + s * r * 0.55, hc.y - r * 0.25, hc.z + r * 0.75], null, [1, 0.55, 0.3])));
  });

  // limbs: one continuous shaped loft per arm and leg (no joint balls), hands and feet with their own shapes
  const armC = C.arm || C.body, legC = C.leg || C.body;
  ['L', 'R'].forEach(s => {
    const sg = s === 'L' ? 1 : -1;
    const aT = wp[BI['arm' + s]].clone().add(_V3(-sg * P.armR * 0.7, 0.03, 0)), aE = wp[BI['fore' + s]], aW = wp[BI['hand' + s]];
    const A = armGeo(aT, aE, aW, P.armR, st.arm || {});
    const cuff = st.arm && st.arm.sleeve ? st.arm.sleeve.to : A.eu + 0.04, foreC = C.fore || armC;
    add(A.g, (v, i, geo) => geo.attributes.lt.getX(i) < cuff ? armC : foreC, chainWeights(BI['arm' + s], BI['fore' + s], BI['hand' + s], BI.chest, A.eu));
    handGeo(add, aW, P.handR, sg, st, C.hand || C.skin, BI['hand' + s]);
    const lT = wp[BI['thigh' + s]].clone().add(_V3(0, P.legR * 0.9, 0)), lK = wp[BI['shin' + s]], lA = wp[BI['foot' + s]];
    const Lg = legGeo(lT, lK, lA, P.legR, st);
    const shinFrom = st.shinFrom ?? (Lg.ku + 0.08), shinC = C.shin || legC;
    add(Lg.g, (v, i, geo) => geo.attributes.lt.getX(i) < shinFrom ? legC : shinC, chainWeights(BI['thigh' + s], BI['shin' + s], BI['foot' + s], BI.hips, Lg.ku, 0.07));
    if (st.wrap) add(new TorusG(P.legR * 0.62, P.legR * 0.12, 5, 16), st.wrap, rigid(BI['shin' + s]), trs([lA.x, lA.y + P.shin * 0.12, lA.z], [Math.PI / 2, 0, 0]));
    footGeo(add, lA, P.foot, st, C, BI['foot' + s], BI['toe' + s]);
  });
  if (P.tail > 0) {
    const pA = wp[BI.tail], pB = wp[BI.tailTip], dir = pB.clone().sub(pA), L = dir.length(), ts = st.tail || {};
    const kind = ts.t || 'brush', up = _V3(0, 1, 0);
    const pts = [pA.clone().add(_V3(0, 0.02, P.bodyD * 0.15)), pA.clone().addScaledVector(dir, 0.45).addScaledVector(up, L * 0.05), pB.clone().addScaledVector(up, L * (ts.curl ?? 0.15)), pB.clone().addScaledVector(dir, 0.55).addScaledVector(up, L * (ts.curl ?? 0.15) * 2.4)];
    const big = P.tail * (ts.r ?? (kind === 'brush' ? 0.3 : kind === 'ringed' ? 0.3 : 0.14));
    const rad = kind === 'slim' ? t => big * Math.sqrt(Math.max(0, 1 - t)) * (0.8 + 0.4 * Math.sin(t * Math.PI))
      : t => big * Math.pow(Math.sin(Math.min(1, t * 1.05) * Math.PI), 0.65) * (t < 0.12 ? 0.5 + t * 4 : 1);
    const tg = curveLoft(pts, rad, { n: 14, m: 10, cap0: big * 0.2, cap1: 0 });
    const tipC = C.tailTip, ringC = ts.ring;
    add(tg, (v, i, geo) => { const t = geo.attributes.lt.getX(i); if (tipC != null && t > (ts.tipFrom ?? 0.72)) return tipC; if (ringC != null && Math.sin(t * Math.PI * 2 * (ts.rings ?? 3)) > 0.55 && t > 0.15) return ringC; return C.tail || C.body; },
      (v, i, geo) => { const t = geo.attributes.lt.getX(i); const k = smoothstep(0.2, 0.75, t); return [BI.tail, 1 - k, BI.tailTip, k]; });
  }
  // body extras
  (def.body || []).forEach(a => {
    const ch = wp[BI.chest], sp = wp[BI.spine], hp = wp[BI.hips];
    if (a.t === 'cape') add(new ConeG(P.bodyW * 1.5, (wp[BI.neck].y - hp.y) * 1.5, 14, 4, true, Math.PI * 0.6, Math.PI * 0.8), a.c,
      v => { const t = clamp((wp[BI.neck].y - v.y) / ((wp[BI.neck].y - hp.y) * 1.5), 0, 1); return [BI.chest, 1 - t * 0.6, BI.hips, t * 0.6]; },
      trs([0, wp[BI.neck].y - (wp[BI.neck].y - hp.y) * 0.65, -P.bodyD * 0.4]));
    if (a.t === 'skirt' || a.t === 'hakama') { // pleated, flaring from the waist
      const top = a.t === 'skirt' ? hp.y + 0.02 : sp.y - 0.02, h = a.h || (a.t === 'skirt' ? 0.25 : P.thigh + P.shin * 0.6), [w0, d0] = torsoAt(top), fl = a.flare || (a.t === 'skirt' ? 1.45 : 1.9);
      const pl = a.pleats ?? (a.t === 'hakama' ? 10 : 12);
      const g = loftGeo(8, 28, t => ({ c: _V3(0, top - t * h, -t * 0.02), rx: w0 * 1.06 * lerp(1, fl, Math.pow(t, 0.8)), rz: d0 * 1.1 * lerp(1, fl * 0.92, Math.pow(t, 0.8)),
        k: (cs, sn) => 1 + 0.035 * t * Math.cos(Math.atan2(sn, cs) * pl) }), { cap0: 0.001, cap1: 0.001 });
      add(g, (v, i, geo) => a.hem != null && geo.attributes.lt.getX(i) > 0.88 ? a.hem : a.c, (v, i, geo) => { const t = geo.attributes.lt.getX(i); return [BI.hips, 1 - t * 0.55, v.x > 0 ? BI.thighL : BI.thighR, t * 0.55]; });
    }
    if (a.t === 'drumring') { const cy = ch.y + P.torso * 0.3, cz = -P.bodyD - P.bodyW * 0.45, R = P.bodyW * 1.35;
      add(new TorusG(R, P.bodyW * 0.07, 5, 24), a.c2 || 0xd9b44a, rigid(BI.chest), trs([0, cy, cz]));
      for (let i = 0; i < 8; i++) { const ang = i / 8 * TAU;
        add(new CylinderG(P.bodyW * 0.32, P.bodyW * 0.32, P.bodyW * 0.28, 10), a.c, rigid(BI.chest), trs([Math.sin(ang) * R, cy + Math.cos(ang) * R, cz], [Math.PI / 2, 0, 0])); } }
    if (a.t === 'pack') { // lantern backpack (signature of the team)
      add(new THREE.BoxGeometry(P.bodyW * 1.1, P.torso * 0.55, P.bodyD * 0.8), a.c, rigid(BI.chest), trs([0, ch.y - 0.02, -P.bodyD - P.bodyD * 0.25]));
      add(new CylinderG(P.bodyW * 0.32, P.bodyW * 0.32, P.torso * 0.4, 10), a.glow, rigid(BI.chest), trs([0, ch.y + P.torso * 0.32, -P.bodyD - P.bodyD * 0.3]));
      add(new ConeG(P.bodyW * 0.42, P.torso * 0.18, 10), a.c, rigid(BI.chest), trs([0, ch.y + P.torso * 0.6, -P.bodyD - P.bodyD * 0.3]));
    }
    if (a.t === 'pads') [-1, 1].forEach(s => add(new SphereG(P.armR * 2.1, 10, 8, 0, TAU, 0, Math.PI / 2), a.c, rigid(BI[s > 0 ? 'armL' : 'armR']),
      trs([s * P.shoulderW, wp[BI.armL].y + 0.02, 0], null, [1, 0.8, 1])));
    if (a.t === 'spikesBack') for (let i = 0; i < 4; i++) add(new ConeG(P.bodyW * 0.18, P.bodyW * 0.6, 6), a.c,
      rigid(i < 2 ? BI.chest : BI.spine), trs([0, ch.y + 0.1 - i * P.torso * 0.22, -P.bodyD * 0.95], [-1.2, 0, 0]));
    if (a.t === 'ghostTail') add(new ConeG(P.bodyW * 0.9, P.thigh * 2.2, 12, 1), a.c, rigid(BI.hips),
      trs([0, hp.y - P.thigh * 0.9, -0.05], [Math.PI + 0.25, 0, 0]));
    if (a.t === 'happi') { // a festival jacket: follows the torso, open V collar with a trim, flared hem
      const bot = hp.y - (a.len ?? 0.13), top = wp[BI.neck].y + 0.02, y0 = tY0, H2 = tY1 - tY0;
      const ow = t => 0.04 + 0.4 * smoothstep(0.3, 1, t);
      const jacket = trimW => loftGeo(24, 36, t => { const y = lerp(bot, top, t), [rx, rz] = torsoAt(y), fl = 1 + 0.18 * smoothstep(0.35, 0, t);
        return { c: _V3(0, y, 0.004), rx: rx * 1.09 * fl + 0.01, rz: rz * 1.12 * fl + 0.01,
          k: (cs, sn) => { const dv = Math.abs(Math.atan2(sn, cs) - Math.PI / 2); const base = 1 - 0.13 * smoothstep(ow(t) + 0.2, ow(t) - 0.12, dv);
            return trimW ? base * lerp(0.95, 1.025, trimW(t, cs, sn)) : base; } }; }, { cap0: 0.001, cap1: 0.001, keep: trimW });
      add(jacket(null), a.c, torsoW);
      // the collar and hem trim: a thin band that rises out of the jacket with a smooth edge
      if (a.trim != null) add(jacket((t, cs, sn) => { const dv = Math.abs(Math.atan2(sn, cs) - Math.PI / 2); return Math.max(smoothstep(ow(t) + 0.3, ow(t) + 0.18, dv) * smoothstep(ow(t) - 0.12, ow(t) - 0.02, dv), smoothstep(0.09, 0.04, t)); }), a.trim, torsoW, null, 0);
    }
    if (false) add(new CylinderG(P.bodyW * 1.0, P.bodyW * (a.flare || 1.9), a.h || (P.thigh + P.shin * 0.6), 16, 3, true), a.c,
      v => { const t = clamp((hp.y - v.y) / (a.h || (P.thigh + P.shin * 0.6)), 0, 1); return [BI.hips, 1 - t * 0.5, v.x > 0 ? BI.thighL : BI.thighR, t * 0.5]; },
      trs([0, hp.y - (a.h || (P.thigh + P.shin * 0.6)) * 0.45, 0], null, [1, 1, P.bodyD / P.bodyW * 1.15]));
    if (a.t === 'obiBow') { [-1, 1].forEach(s => add(new SphereG(P.bodyW * 0.38, 8, 6), a.c, rigid(BI.spine), trs([s * P.bodyW * 0.35, sp.y - 0.03, -P.bodyD * 1.05], null, [1.2, 0.8, 0.45])));
      add(new SphereG(P.bodyW * 0.18, 6, 5), a.c, rigid(BI.spine), trs([0, sp.y - 0.03, -P.bodyD * 1.15])); }
    if (a.t === 'tiger') { add(new CylinderG(P.bodyW * 1.02, P.bodyW * 1.18, 0.22, 14, 1, true), 0xe8b030, rigid(BI.hips), trs([0, hp.y - 0.06, 0], null, [1, 1, P.bodyD / P.bodyW * 1.1]));
      for (let i = 0; i < 6; i++) { const ang = i / 6 * TAU; add(new THREE.BoxGeometry(0.03, 0.18, 0.02), 0x1a1410, rigid(BI.hips), trs([Math.sin(ang) * P.bodyW * 1.12, hp.y - 0.06, Math.cos(ang) * P.bodyD * 1.18], [0, ang, 0.3])); } }
    if (a.t === 'tasuki') { const [w0, d0] = torsoAt(sp.y + P.torso * 0.25); [1].forEach(sg => add(new TorusG(1, 0.035 / Math.max(w0, 0.1), 5, 30), a.c, v => [BI.chest, 0.6, BI.spine, 0.4],
      trs([0, sp.y + P.torso * 0.22, 0], [Math.PI / 2, sg * 0.62, 0], [w0 * 1.12, d0 * 1.2, w0 * 1.12]))); }
    if (a.t === 'shell') { add(new SphereG(P.bodyW * 1.1, 14, 10, 0, TAU, 0, Math.PI / 2), a.c, v => [BI.chest, 0.6, BI.spine, 0.4], trs([0, sp.y + 0.05, -P.bodyD * 0.55], [-Math.PI / 2, 0, 0], [1, 0.6, 1.15]));
      add(new TorusG(P.bodyW * 1.08, 0.025, 4, 18), a.c2 || 0xd9c49a, v => [BI.chest, 0.6, BI.spine, 0.4], trs([0, sp.y + 0.05, -P.bodyD * 0.55], null, [1, 1.15, 1])); }
    if (a.t === 'wings') [-1, 1].forEach(s => { for (let k = 0; k < 3; k++) add(new ConeG(0.07, 0.55 - k * 0.1, 4), a.c, rigid(BI.chest),
      trs([s * (0.12 + k * 0.05), ch.y + 0.05 - k * 0.08, -P.bodyD - 0.1], [-0.4, 0, s * (1.0 + k * 0.35)], [1, 1, 0.35])); });
    if (a.t === 'longneck') { const n0 = wp[BI.neck], n1 = wp[BI.head], len = n1.y - n0.y + 0.08;
      add(new CylinderG(P.armR * 1.15, P.armR * 1.3, len, 10, 4), a.c, v => { const t = clamp((v.y - n0.y) / len, 0, 1); return [BI.neck, 1 - t, BI.head, t]; }, trs([0, n0.y + len / 2 - 0.04, 0])); }
    if (a.t === 'belly') add(new SphereG(P.bodyW * 0.7, 12, 8), a.c, v => [BI.spine, 0.6, BI.hips, 0.4],
      trs([0, sp.y - 0.03, P.bodyD * 0.55], null, [1, 1.1, 0.5]));
  });

  // a smoothed body made in Blender replaces the procedural one when it has been loaded (same bones and weights)
  const geo = (def.id && GLB_BODIES[def.id] && !def.noGlb) ? GLB_BODIES[def.id] : mergeGeos(parts);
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
    if (obj && pr.s && !['claw', 'flame'].includes(pr.t)) obj.scale.multiplyScalar(pr.s);
    if (obj) B[pr.bone].add(obj);
  });
  return { group, mesh, outline, bones: B, P, mat, lean: def.lean || 0, gait: def.gait, idle: def.idle, height: (wp[BI.head].y + P.headR * 1.8) * scale };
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
    const h = new THREE.Mesh(new CylinderG(0.03, 0.03, 0.35, 6), propMat(0x4a2d1e)); h.position.y = 0;
    const gd = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.05, 0.08), propMat(0xffc94a));
    gd.position.y = 0.16;
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.75, 0.025), propMat(pr.c || 0xfff1d6, true)); bl.position.y = 0.55;
    g.add(h, gd, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'shield') {
    const s = new THREE.Mesh(new CylinderG(0.34, 0.34, 0.07, 8), propMat(pr.c || 0x5a7db8));
    const r = new THREE.Mesh(new TorusG(0.34, 0.035, 6, 8), propMat(0xe8c15a));
    const st = new THREE.Mesh(new SphereG(0.09, 8, 6), propMat(0xffe7a0, true));
    st.position.y = 0.05; r.rotation.x = Math.PI / 2;
    g.add(s, r, st); g.rotation.z = Math.PI / 2; g.position.set(0.1, y, 0.06);
  }
  if (pr.t === 'hammer') {
    const h = new THREE.Mesh(new CylinderG(0.035, 0.035, 0.8, 6), propMat(0x5a3b26));
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.22, 0.22), propMat(pr.c || 0x8b8f9c));
    hd.position.y = 0.4; h.position.y = 0.05;
    g.add(h, hd); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'wand') {
    const h = new THREE.Mesh(new CylinderG(0.025, 0.03, 0.7, 6), propMat(0xe9e2c7));
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 1), propMat(pr.c || 0x8dffb5, true));
    const leaf = new THREE.Mesh(new ConeG(0.07, 0.18, 4), propMat(0x3fae6a));
    orb.position.y = 0.4; leaf.position.set(0.08, 0.32, 0); leaf.rotation.z = -0.8; h.position.y = 0.05;
    g.add(h, orb, leaf); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'bow') {
    const arc = new THREE.Mesh(new TorusG(0.38, 0.025, 6, 16, Math.PI * 1.1), propMat(0x7a4fd0));
    const str = new THREE.Mesh(new CylinderG(0.006, 0.006, 0.66, 3), propMat(0xfff6c8, true));
    arc.rotation.z = Math.PI / 2 - Math.PI * 0.55; str.position.x = -0.02;
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), propMat(0xb9a4ff, true)); gem.position.x = 0.38;
    g.add(arc, str, gem); g.rotation.y = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'katana') {
    const h = new THREE.Mesh(new CylinderG(0.028, 0.028, 0.26, 6), propMat(0x2a1a14));
    const tsuba = new THREE.Mesh(new CylinderG(0.09, 0.09, 0.025, 10), propMat(0xd9b44a)); tsuba.position.y = 0.14;
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.8, 0.018), propMat(pr.c || 0xf2f6ff, true)); bl.position.y = 0.55; bl.rotation.z = 0.04;
    g.add(h, tsuba, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'taiko') {
    const s = new THREE.Mesh(new CylinderG(0.3, 0.3, 0.16, 14), propMat(0x8a3a1e));
    const f = new THREE.Mesh(new CylinderG(0.27, 0.27, 0.17, 14), propMat(0xf0e2c0)); 
    const tomoe = new THREE.Mesh(new TorusG(0.12, 0.03, 5, 12, Math.PI * 1.4), propMat(0x1b1612)); tomoe.rotation.x = Math.PI / 2; tomoe.position.y = 0.09;
    g.add(s, f, tomoe); g.rotation.z = Math.PI / 2; g.position.set(0.1, y, 0.06);
  }
  if (pr.t === 'kine') {
    const h = new THREE.Mesh(new CylinderG(0.035, 0.035, 0.85, 6), propMat(0x7a5230));
    const hd = new THREE.Mesh(new CylinderG(0.15, 0.15, 0.42, 10), propMat(0xa8743e)); hd.rotation.z = Math.PI / 2; hd.position.y = 0.45;
    g.add(h, hd); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'gohei') {
    const h = new THREE.Mesh(new CylinderG(0.02, 0.025, 0.7, 6), propMat(0xd9c49a)); h.position.y = 0.05;
    g.add(h);
    for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.01), propMat(0xffffff, true)); p.position.set(i % 2 ? 0.05 : -0.05, 0.38 - i * 0.07, 0); p.rotation.z = i % 2 ? -0.5 : 0.5; g.add(p); }
    g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'yumi') {
    const arc = new THREE.Mesh(new TorusG(0.55, 0.022, 5, 18, Math.PI * 0.8), propMat(0x5a3218));
    arc.rotation.z = Math.PI / 2 - Math.PI * 0.4; arc.position.y = 0.12;
    const str = new THREE.Mesh(new CylinderG(0.005, 0.005, 1.0, 3), propMat(0xfff6c8, true)); str.position.set(-0.17, 0.12, 0);
    const grip = new THREE.Mesh(new CylinderG(0.03, 0.03, 0.1, 6), propMat(0xc8361e)); grip.position.set(0.38, 0, 0);
    g.add(arc, str, grip); g.rotation.y = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'fan') {
    const f = new THREE.Mesh(new THREE.CircleGeometry(0.32, 12, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshToonMaterial({ color: pr.c || 0xdff4ff, side: THREE.DoubleSide, gradientMap: toonGradient() }));
    const d = new THREE.Mesh(new THREE.CircleGeometry(0.1, 8, Math.PI * 0.2, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: 0x6aaee8, side: THREE.DoubleSide })); d.position.z = 0.002; d.position.y = 0.16;
    g.add(f, d); g.rotation.x = -0.3; g.position.set(0, y - 0.05, 0.08);
  }
  if (pr.t === 'kanabo') {
    const h = new THREE.Mesh(new CylinderG(0.11, 0.05, 1.0, 8), propMat(pr.c || 0x2b2433)); h.position.y = 0.45;
    g.add(h);
    for (let i = 0; i < 10; i++) { const s = new THREE.Mesh(new ConeG(0.025, 0.07, 4), propMat(0xd9c49a)); const ang = i * 2.4; s.position.set(Math.sin(ang) * 0.1, 0.35 + (i % 5) * 0.13, Math.cos(ang) * 0.1); s.rotation.set(Math.cos(ang) * 1.5, 0, -Math.sin(ang) * 1.5); g.add(s); }
    g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'ofuda') {
    for (let i = 0; i < 3; i++) { const o = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.3), new THREE.MeshBasicMaterial({ color: 0xf6efd8, side: THREE.DoubleSide }));
      const mark = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.2), new THREE.MeshBasicMaterial({ color: 0xc8361e, side: THREE.DoubleSide })); mark.position.z = 0.002; o.add(mark);
      const ang = i / 3 * TAU; o.position.set(Math.sin(ang) * 0.55, 0.3 + i * 0.12, Math.cos(ang) * 0.55); o.rotation.y = ang; g.add(o); }
    g.userData.spin = true; g.position.y = 0.3;
  }
  if (pr.t === 'sickle') {
    const h = new THREE.Mesh(new CylinderG(0.025, 0.025, 0.32, 6), propMat(0x5a3a22));
    const bl = new THREE.Mesh(new TorusG(0.17, 0.03, 4, 12, Math.PI * 0.9), propMat(0xe8fbff, true)); bl.position.set(0.12, 0.17, 0); bl.rotation.z = Math.PI * 0.1;
    g.add(h, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'dagger') {
    const h = new THREE.Mesh(new CylinderG(0.025, 0.025, 0.16, 6), propMat(0x2b1d14));
    const bl = new THREE.Mesh(new ConeG(0.05, 0.42, 4), propMat(0xcff6ff, true)); bl.position.y = 0.28;
    g.add(h, bl); g.rotation.x = Math.PI / 2; g.position.set(0, y, 0.04);
  }
  if (pr.t === 'fist') {
    const f = new THREE.Mesh(new SphereG(0.19, 10, 8), propMat(0xb8652a));
    const band = new THREE.Mesh(new TorusG(0.13, 0.04, 6, 12), propMat(0xe8c15a)); band.rotation.x = Math.PI / 2; band.position.y = 0.1;
    f.scale.set(1, 0.95, 1.1); g.add(f, band); g.position.set(0, y - 0.04, 0.02);
  }
  if (pr.t === 'bell') {
    const h = new THREE.Mesh(new CylinderG(0.022, 0.022, 0.5, 6), propMat(0xffe6f2));
    const b = new THREE.Mesh(new SphereG(0.13, 10, 8, 0, TAU, 0, Math.PI * 0.6), propMat(0xffd34a));
    const c = new THREE.Mesh(new SphereG(0.045, 6, 4), propMat(0xfff4b0, true));
    const rib = new THREE.Mesh(new TorusG(0.06, 0.02, 5, 10), propMat(0xe86aa8));
    h.position.y = 0.05; b.position.y = 0.42; b.rotation.x = Math.PI; c.position.y = 0.32; rib.position.y = 0.3;
    g.add(h, b, c, rib); g.rotation.x = Math.PI / 2.4; g.position.set(0, y, 0.05);
  }
  if (pr.t === 'claw') {
    for (let i = -1; i <= 1; i++) { const c = new THREE.Mesh(new ConeG(0.05 * pr.s, 0.3 * pr.s, 5), propMat(pr.c || 0xe8e0ff));
      c.position.set(i * 0.07 * pr.s, y - 0.15 * pr.s, 0.05); c.rotation.x = Math.PI; g.add(c); }
  }
  if (pr.t === 'blades') { // a ring of floating swords
    for (let i = 0; i < 6; i++) { const ang = i / 6 * TAU, k = new THREE.Group();
      const bl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.62, 0.016), propMat(pr.c || 0xff5a4a, true)); bl.position.y = 0.2;
      const hd = new THREE.Mesh(new CylinderG(0.025, 0.025, 0.18, 5), propMat(0x1b1612)); hd.position.y = -0.18;
      k.add(bl, hd); k.position.set(Math.sin(ang) * 0.75, 0.25, Math.cos(ang) * 0.75); k.rotation.set(0, ang, 0.35); g.add(k); }
    g.userData.spin = true; g.position.y = 0.2;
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
    this.t = Math.random() * 10; this.speed = 0; this.action = null; this.at = 0; this.aw = 0;
    this.loopAction = null; this.lw = 0; this.pose = {};
    this.baseHipsY = model.bones.hips.position.y;
    this.ph = Math.random(); this.spr = {}; this.prevY = 0;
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

// ===== shaped body parts =====
// Characters are no longer fused spheres and tubes: limbs and torsos are lofted along the bones with
// real radius profiles (thigh, knee, calf, ankle...), heads are sculpted from a sphere (cheeks, jaw,
// brow, muzzle), hair is made of curved locks, and hands and feet have their own shapes.
const _V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const gauss = x => Math.exp(-x * x);
// piecewise-smooth profile: pts [[t, a, b...]] -> values at t (smooth between keys)
function prof(pts, t) {
  if (t <= pts[0][0]) return pts[0].slice(1);
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (t <= b[0]) { const f = smooth((t - a[0]) / (b[0] - a[0])); return a.slice(1).map((v, k) => lerp(v, b[k + 1], f)); }
  }
  return pts[pts.length - 1].slice(1);
}
// rings along a path. sample(t) -> { c, rx, rz, S?, F?, k?(cs, sn) }. Returns an indexed geometry with smooth
// normals and the attributes lt (0..1 along the path) and la (angle around: 0 side, PI/2 front).
function loftGeo(n, m, sample, opts = {}) {
  n = Math.max(3, Math.round(n * (opts.fixed ? 1 : DETAIL_NOW))); m = Math.max(5, Math.round(m * (opts.fixed ? 1 : DETAIL_NOW)));
  const fwd = opts.fwd || _V3(0, 0, 1), side0 = opts.side || _V3(1, 0, 0);
  const R = []; for (let i = 0; i <= n; i++) R.push(sample(i / n));
  const N = (n + 1) * m + 2, pos = new Float32Array(N * 3), lt = new Float32Array(N), la = new Float32Array(N), kw = opts.keep ? new Float32Array(N) : null;
  const T = new THREE.Vector3(), S = new THREE.Vector3(), F = new THREE.Vector3(), Fp = new THREE.Vector3(), ends = [];
  for (let i = 0; i <= n; i++) {
    const r = R[i], a = R[Math.max(0, i - 1)].c, b = R[Math.min(n, i + 1)].c;
    T.subVectors(b, a); if (T.lengthSq() < 1e-12) T.set(0, 1, 0); T.normalize();
    const sref = r.S || side0;
    S.copy(sref).addScaledVector(T, -sref.dot(T)); if (S.lengthSq() < 1e-8) S.set(0, 0, 1).addScaledVector(T, -T.z); S.normalize();
    F.crossVectors(T, S);
    // keep the frame continuous along the path (no flips when the path runs along the reference direction)
    if (i === 0 || Math.abs(F.dot(r.F || fwd)) > 0.35) { if (F.dot(r.F || fwd) < 0) F.negate(); } else if (F.dot(Fp) < 0) F.negate();
    Fp.copy(F);
    for (let j = 0; j < m; j++) {
      const th = j / m * TAU, cs = Math.cos(th), sn = Math.sin(th), k = r.k ? r.k(cs, sn) : 1, o = (i * m + j);
      pos[o * 3] = r.c.x + (S.x * cs * r.rx + F.x * sn * r.rz) * k;
      pos[o * 3 + 1] = r.c.y + (S.y * cs * r.rx + F.y * sn * r.rz) * k;
      pos[o * 3 + 2] = r.c.z + (S.z * cs * r.rx + F.z * sn * r.rz) * k;
      lt[o] = i / n; la[o] = th; if (kw) kw[o] = opts.keep(i / n, cs, sn);
    }
    if (i === 0 || i === n) ends.push(T.clone());
  }
  const cap = (o, c, t, dir, d) => { pos[o * 3] = c.x + dir.x * d; pos[o * 3 + 1] = c.y + dir.y * d; pos[o * 3 + 2] = c.z + dir.z * d; lt[o] = t; la[o] = 0; };
  const ce0 = opts.cap0 ?? Math.min(R[0].rx, R[0].rz) * 0.5, ce1 = opts.cap1 ?? Math.min(R[n].rx, R[n].rz) * 0.5;
  cap(N - 2, R[0].c, 0, ends[0], -ce0); cap(N - 1, R[n].c, 1, ends[1], ce1);
  const idx = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + (j + 1) % m, c = (i + 1) * m + j, d = (i + 1) * m + (j + 1) % m;
    idx.push(a, c, b, b, c, d);
  }
  for (let j = 0; j < m; j++) { idx.push(N - 2, j, (j + 1) % m); idx.push(N - 1, n * m + (j + 1) % m, n * m + j); }
  if (kw) { const keep = []; for (let q = 0; q < idx.length; q += 3) if (kw[idx[q]] > 0.01 || kw[idx[q + 1]] > 0.01 || kw[idx[q + 2]] > 0.01) keep.push(idx[q], idx[q + 1], idx[q + 2]); idx.length = 0; idx.push(...keep); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('lt', new THREE.BufferAttribute(lt, 1)); g.setAttribute('la', new THREE.BufferAttribute(la, 1));
  g.setIndex(idx); g.computeVertexNormals();
  // make sure the faces point outward
  const mi = Math.floor(n / 2) * m, nr = g.attributes.normal, c0 = R[Math.floor(n / 2)].c;
  let dot = 0; for (let j = 0; j < m; j++) { const o = mi + j; if (kw && kw[o] <= 0.01) continue; dot += (pos[o * 3] - c0.x) * nr.getX(o) + (pos[o * 3 + 1] - c0.y) * nr.getY(o) + (pos[o * 3 + 2] - c0.z) * nr.getZ(o); }
  if (dot < 0) { const ia = g.index.array; for (let q = 0; q < ia.length; q += 3) { const t = ia[q + 1]; ia[q + 1] = ia[q + 2]; ia[q + 2] = t; } g.computeVertexNormals(); }
  return g;
}
// a smooth curve through points, lofted with a tapering, optionally flattened section (hair locks, horns, ears, tails)
function curveLoft(pts, rad, opts = {}) {
  const curve = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : _V3(...p)), false, 'centripetal');
  return loftGeo(opts.n || 10, opts.m || 8, t => {
    const r = typeof rad === 'function' ? rad(t) : lerp(rad, 0, Math.pow(t, opts.pow || 1.4));
    return { c: curve.getPoint(t), rx: r * (opts.wide || 1), rz: r * (opts.flat || 1), S: opts.S && (typeof opts.S === 'function' ? opts.S(t) : opts.S), F: opts.F, k: opts.k };
  }, { side: opts.S && !opts.S.call ? opts.S : undefined, fwd: opts.F, cap0: opts.cap0 ?? 0, cap1: opts.cap1 ?? 0, fixed: opts.fixed });
}

// ----- limbs -----
// a leg lofted from inside the hip down through the knee to the ankle, with a real thigh, kneecap, calf and ankle
function legGeo(top, knee, ankle, R, st) {
  const kind = st.leg || 'human';
  const L1 = top.distanceTo(knee), L2 = knee.distanceTo(ankle), Lt = L1 + L2, ku = L1 / Lt;
  // [t, side radius, depth radius] as multiples of R
  const keys = kind === 'paw' ? [[0, 1.5, 1.45], [ku * 0.45, 1.42, 1.38], [ku * 0.92, 0.9, 0.95], [ku + (1 - ku) * 0.18, 0.95, 1.05], [0.9, 0.62, 0.66], [1, 0.58, 0.6]]
    : kind === 'stub' ? [[0, 1.35, 1.3], [ku, 1.0, 1.0], [0.85, 0.85, 0.86], [1, 0.72, 0.74]]
    : kind === 'heavy' ? [[0, 1.45, 1.4], [ku * 0.4, 1.38, 1.32], [ku * 0.95, 0.95, 0.95], [ku + (1 - ku) * 0.25, 1.12, 1.12], [0.88, 0.72, 0.74], [1, 0.66, 0.68]]
    : [[0, 1.32, 1.25], [ku * 0.35, 1.2, 1.16], [ku * 0.85, 0.88, 0.9], [ku, 0.78, 0.82], [ku + (1 - ku) * 0.24, 0.98, 1.06], [ku + (1 - ku) * 0.55, 0.74, 0.74], [0.9, 0.5, 0.52], [1, 0.48, 0.52]];
  const at = t => t < ku ? top.clone().lerp(knee, t / ku) : knee.clone().lerp(ankle, (t - ku) / (1 - ku));
  const g = loftGeo(14, 12, t => {
    const [rx, rz] = prof(keys, t);
    const calf = gauss((t - (ku + (1 - ku) * 0.25)) / 0.12), cap = gauss((t - ku) / 0.05), quad = gauss((t - ku * 0.45) / 0.2);
    return { c: at(t), rx: rx * R, rz: rz * R, k: (cs, sn) => 1 + (sn < 0 ? -sn * calf * (kind === 'stub' ? 0.05 : 0.32) : sn * (cap * 0.12 + quad * 0.07)) + (st.outer || 0) * cs * quad + 0.06 * calf * Math.abs(cs) };
  }, { cap1: R * 0.3, cap0: R * 0.6 });
  return { g, ku };
}
// an arm from inside the shoulder through the elbow to the wrist: deltoid, biceps, elbow, forearm, slim wrist.
// sleeve: { to (0..1 along the arm), flare } makes the upper part a wider kimono / jacket sleeve
function armGeo(top, elbow, wrist, R, st) {
  const L1 = top.distanceTo(elbow), L2 = elbow.distanceTo(wrist), eu = L1 / (L1 + L2);
  const at = t => t < eu ? top.clone().lerp(elbow, t / eu) : elbow.clone().lerp(wrist, (t - eu) / (1 - eu));
  const bulk = st.bulk || 1, sl = st.sleeve;
  const keys = [[0, 1.3, 1.25], [eu * 0.25, 1.22 * bulk, 1.18 * bulk], [eu * 0.6, 1.0 * bulk, 1.05 * bulk], [eu, 0.8, 0.84], [eu + (1 - eu) * 0.25, 0.95 * bulk, 0.92 * bulk], [0.92, 0.64, 0.6], [1, 0.62, 0.58]];
  const g = loftGeo(14, 12, t => {
    let [rx, rz] = prof(keys, t);
    if (sl) { const s = 1 + (sl.flare || 0.5) * smoothstep(0, sl.to, t) * (t < sl.to ? 1 : 0) + (t < sl.to ? 0.22 : 0); rx *= s; rz *= s * (sl.deep || 1.15); }
    const bi = gauss((t - eu * 0.55) / 0.18) * (st.muscle || 0.06);
    return { c: at(t), rx: rx * R, rz: rz * R, k: (cs, sn) => 1 + (sn > 0 ? sn * bi : 0) + (sl && t < sl.to && sn < 0 ? -sn * 0.18 * smoothstep(sl.to * 0.4, sl.to, t) : 0) };
  }, { cap1: R * 0.25, cap0: R * 0.5 });
  return { g, eu };
}
// weights that run down a two-bone chain by the loft parameter
function chainWeights(b0, b1, b2, parent, u, blend = 0.08) {
  return (v, i, geo) => {
    const t = geo.attributes.lt.getX(i);
    const top = parent != null ? (1 - smoothstep(0, 0.16, t)) * 0.55 : 0;
    const mid = smoothstep(u - blend, u + blend, t), end = smoothstep(0.86, 1.02, t) * 0.5;
    const w = [b0, (1 - mid) * (1 - top), b1, mid * (1 - end), b2, mid * end];
    if (top > 0) w.push(parent, top);
    return w;
  };
}

// ----- hands -----
function handGeo(add, hp, R, side, st, color, bone) {
  const W = rigid(bone), kind = st.hand || 'mitten', s = side; // s: +1 left hand (palm faces -x), -1 right hand
  const c = [hp.x, hp.y - R * 0.55, hp.z];
  if (kind === 'paw') {
    add(new SphereG(R * 0.95, 10, 8), color, W, trs(c, null, [0.82, 0.95, 1.0]));
    for (let i = -1; i <= 1; i++) add(new SphereG(R * 0.34, 8, 6), color, W, trs([c[0] - s * R * 0.12, c[1] - R * 0.78, c[2] + i * R * 0.42], null, [0.9, 1, 0.9]));
    add(new SphereG(R * 0.32, 8, 6), color, W, trs([c[0] - s * R * 0.3, c[1] - R * 0.2, c[2] + R * 0.7], [0.6, 0, 0]));
    return;
  }
  if (kind === 'fist') {
    add(new SphereG(R * 1.0, 10, 8), color, W, trs(c, null, [0.85, 0.95, 1.05]));
    add(new CapsuleG(R * 0.34, R * 1.1, 4, 8), color, W, trs([c[0] - s * R * 0.2, c[1] - R * 0.7, c[2]], [Math.PI / 2, 0, 0]));
    add(new CapsuleG(R * 0.26, R * 0.35, 3, 8), color, W, trs([c[0] - s * R * 0.55, c[1] - R * 0.2, c[2] + R * 0.6], [0.5, 0, 0]));
    return;
  }
  // mitten: palm, a curled block of fingers and a thumb
  add(new SphereG(R * 0.8, 10, 8), color, W, trs(c, null, [0.62, 1.0, 1.0]));
  add(new CapsuleG(R * 0.36, R * 0.7, 4, 8), color, W, trs([c[0] - s * R * 0.12, c[1] - R * 0.72, c[2] + R * 0.05], [Math.PI / 2, 0, -s * 0.25], [0.9, 1, 1]));
  add(new CapsuleG(R * 0.22, R * 0.45, 3, 8), color, W, trs([c[0] - s * R * 0.32, c[1] - R * 0.15, c[2] + R * 0.62], [0.9, 0, s * 0.4]));
}

// ----- feet -----
// a shaped foot: flat sole, rounded heel, tapered toe box, instep rising to the ankle. The front third follows the toe bone.
function footGeo(add, fp, f, st, C, bFoot, bToe) {
  const kind = st.foot || 'shoe', w = f[0], h = f[1], l = f[2];
  const bottom = fp.y - 0.05, cz = fp.z + l * 0.32, toeZ = fp.z + l * 0.5;
  const W = v => { const t = smoothstep(toeZ - l * 0.12, toeZ + l * 0.08, v.z); return [bFoot, 1 - t, bToe, t]; };
  const shape = (geo, sx, sy, sz, cy, cz2, taper) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      if (y < 0) y *= 0.32;
      if (z > 0) { x *= 1 - taper * 0.3 * z; if (y > 0) y *= 1 - taper * 0.45 * z; }
      if (z < -0.2 && y > 0) y *= 1 + 0.5 * (-z - 0.2);
      p.setXYZ(i, x * sx, cy + y * sy, cz2 + z * sz);
    }
    geo.computeVertexNormals(); return geo;
  };
  if (kind === 'paw') {
    add(shape(new SphereG(1, 12, 9), w * 1.1, h * 1.2, l * 0.62, bottom + h * 0.32, cz, 0.3), C.foot, W);
    for (let i = -1; i <= 1; i++) add(new SphereG(w * 0.42, 8, 6), C.foot, W, trs([fp.x + i * w * 0.62, bottom + w * 0.3, cz + l * 0.5 - Math.abs(i) * l * 0.08], null, [1, 0.8, 1.1]));
    return;
  }
  if (kind === 'geta') { // a single-tooth wooden sandal under a tabi sock (tengu)
    add(shape(new SphereG(1, 12, 9), w, h, l * 0.55, bottom + h * 0.62, cz, 1), C.foot, W);
    add(new THREE.BoxGeometry(w * 1.9, h * 0.32, l * 1.15), C.sole || 0x8a5a2e, W, trs([fp.x, bottom + h * 0.36, cz]));
    add(new THREE.BoxGeometry(w * 1.5, h * 0.55, l * 0.18), C.sole || 0x6a4020, rigid(bFoot), trs([fp.x, bottom - h * 0.02, cz]));
    add(new THREE.BoxGeometry(w * 0.3, h * 0.5, l * 0.6), C.strap || 0xc8361e, W, trs([fp.x, bottom + h * 0.85, cz + l * 0.1], [0.5, 0, 0]));
    return;
  }
  // shoe / tabi boot
  add(shape(new SphereG(1, 13, 9), w, h * 1.05, l * 0.6, bottom + h * 0.4, cz, 1), C.foot, W);
  if (C.sole) add(shape(new SphereG(1, 16, 6, 0, TAU, Math.PI * 0.55, Math.PI * 0.45), w * 1.08, h * 0.9, l * 0.64, bottom + h * 0.33, cz, 0.8), C.sole, W);
}

// ----- torso -----
// lofted from the crotch to the neck: round seat, narrow waist, full chest, sloped shoulders
function torsoProfile(P, st) {
  const hipHalf = Math.max(P.bodyW * 0.92, P.hipW + P.legR * 1.15) * P.belly, bw = P.bodyW * P.belly, bd = P.bodyD * P.belly;
  const waist = st.waist ?? 0.86, chest = st.chest ?? 1.0, sh = Math.max(P.bodyW * 0.95, P.shoulderW * 0.82);
  return [[0, hipHalf * 0.55, bd * 0.55], [0.1, hipHalf * 0.95, bd * 0.95], [0.22, hipHalf, bd], [0.42, bw * waist, bd * 0.9 * (st.belly ? 1.12 : 1)],
    [0.66, bw * chest, bd * 1.02], [0.82, sh, bd * 0.9], [0.93, sh * 0.72, bd * 0.7], [1, P.armR * 1.25, P.armR * 1.15]];
}
function torsoGeo(y0, y1, P, st, grow = 1, z0 = 0, shell) {
  const keys = torsoProfile(P, st), h = y1 - y0;
  return loftGeo(16, 16, t => {
    const [rx, rz] = prof(keys, t);
    const pec = gauss((t - 0.68) / 0.1) * (st.pec || 0), belly = gauss((t - 0.38) / 0.16) * (st.belly || 0), seat = gauss((t - 0.15) / 0.1) * 0.08;
    return { c: _V3(0, y0 + t * h, z0 + (st.sway ?? 0.02) * Math.sin(t * Math.PI)), rx: rx * grow, rz: rz * grow,
      k: (cs, sn) => (1 + (sn > 0 ? sn * (pec + belly) : -sn * (seat - (st.flatBack ?? 0.06)))) * (shell ? lerp(0.96, 1.018, shell(t, cs, sn)) : 1) };
  }, { side: _V3(1, 0, 0), cap0: P.legR * 0.4, cap1: 0.01, keep: shell });
}

// ----- head -----
// the face spec bends a sphere: fuller cranium, jaw and chin, cheeks, brow, and an animal muzzle or beak
function headShape(d, F) {
  const x = d.x, y = d.y, z = d.z;
  const low = smoothstep(0.05, 0.95, -y), front = smoothstep(-0.1, 0.8, z);
  const jaw = 1 - (F.jaw ?? 0.2) * low * (0.6 + 0.4 * front);
  const cheek = (F.cheek ?? 0.08) * gauss((Math.abs(x) - 0.6) / 0.28) * gauss((y + 0.25) / 0.3) * front;
  const chin = (F.chin ?? 0.04) * gauss((y + 0.82) / 0.22) * smoothstep(0.2, 0.9, z);
  const brow = (F.brow ?? 0.02) * gauss((y - 0.3) / 0.12) * smoothstep(0.55, 0.95, z) * gauss(x / 0.7);
  const crown = 1 + (F.crown ?? 0.04) * smoothstep(0.1, 0.9, y);
  const back = 1 - (F.flatBack ?? 0.04) * smoothstep(0.3, 0.95, -z);
  const temple = 1 - (F.temple ?? 0.03) * gauss((Math.abs(x) - 0.85) / 0.2) * gauss((y - 0.15) / 0.25) * front;
  const cbone = (F.cheekbone ?? 0) * gauss((Math.abs(x) - 0.74) / 0.2) * gauss((y + 0.04) / 0.17) * front;
  let px = x * (F.w ?? 1) * jaw * crown * temple * (1 + cheek + cbone), py = y * (F.h ?? 0.95) * crown, pz = z * (F.d ?? 0.96) * back * (1 + chin + brow);
  // square jaw (oni, generals): keep the lower face wide and flat at the front
  if (F.square) { const sq = F.square * low * front; px = px * (1 + sq * 0.6); pz += sq * 0.08; }
  const M = F.muzzle;
  if (M) { // muzzle / snout / beak: pushed forward from below the eyes, tapered toward the nose
    const mw = muzzleW(d, M);
    pz += M.len * Math.pow(mw, M.sharp ?? 1.2); py -= M.drop * mw;
    px *= 1 - (M.pinch ?? 0.15) * mw;
  }
  return _V3(px, py, pz);
}
function muzzleW(d, M) { return Math.exp(-((d.x / M.w) ** 2) - (((d.y - M.y) / M.h) ** 2)) * smoothstep(0.25, 0.85, d.z); }
function headGeo(hc, R, F, shell) {
  const g = loftGeo(28, 34, t => { const a = t * Math.PI; return { c: _V3(0, -Math.cos(a), 0), rx: Math.sin(a), rz: Math.sin(a) }; }, { side: _V3(1, 0, 0), cap0: 0, cap1: 0 });
  const p = g.attributes.position, wv = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const d = _V3(p.getX(i), p.getY(i), p.getZ(i)).normalize();
    const q = headShape(d, F);
    // a shell (hair, muzzle, face markings) dips under the skin outside its region, so its border is a clean curved edge
    if (shell) { const w = shell.w(d); wv[i] = w; q.multiplyScalar(lerp(shell.dip ?? 0.95, 1 + (shell.puff ?? 0.015), w)); }
    p.setXYZ(i, hc.x + q.x * R, hc.y + q.y * R, hc.z + q.z * R);
  }
  if (shell) { // keep only the triangles near the region
    const ia = g.index.array, keep = [];
    for (let k = 0; k < ia.length; k += 3) if (wv[ia[k]] > 0.01 || wv[ia[k + 1]] > 0.01 || wv[ia[k + 2]] > 0.01) keep.push(ia[k], ia[k + 1], ia[k + 2]);
    g.setIndex(keep);
  }
  g.computeVertexNormals();
  return g;
}
// the shells a face spec asks for: hair cap, muzzle color, lighter lower face, eye mask
function faceShells(F, C) {
  const out = [];
  if (F.hair) out.push({ c: F.hair.c, w: d => hairW(d, F.hair, 0.2), puff: F.hair.puff ?? 0.07, dip: 0.9, ol: 1 });
  if (F.lower) { const y0 = F.lower.y ?? -0.2, z0 = F.lower.z ?? 0.1;
    out.push({ c: F.lower.c, w: d => smoothstep(0.1, -0.1, d.y - (y0 + 0.12 * Math.abs(d.x))) * smoothstep(z0 - 0.15, z0 + 0.15, d.z), puff: 0.012, ol: 0 }); }
  if (F.muzzle && F.muzzle.c != null) out.push({ c: F.muzzle.c, w: d => smoothstep(0.18, 0.45, muzzleW(d, F.muzzle)), puff: 0.02, ol: 0 });
  if (F.mask) { const M = F.mask, r = M.r ?? 0.24;
    out.push({ c: M.c, w: d => smoothstep(0.25, 0.55, gauss((Math.abs(d.x) - (M.x ?? 0.34)) / r) * gauss((d.y - (M.y ?? 0.02)) / (r * 0.85)) * smoothstep(0.2, 0.6, d.z)), puff: 0.016, ol: 0 }); }
  return out;
}
// 0..1: how far inside the hairline a head direction is
function hairW(d, H, soft = 0.06) {
  const fr = H.front ?? 0.45, sd = H.side ?? 0.0, bk = H.back ?? -0.5;
  const zf = smoothstep(-0.4, 0.75, d.z), side = gauss(d.x / 0.95);
  let line = lerp(bk, lerp(sd, fr, Math.pow(Math.abs(d.z) * side, 0.7) * (d.z > 0 ? 1 : 0)), zf);
  if (H.part && d.z > 0.3) line += H.part * gauss(d.x / 0.15); // a centre part lifts the hairline
  return smoothstep(line - soft, line + soft, d.y);
}
// a point on the sculpted head surface (model space) and its outward normal, for placing eyes, mouths, ears
function headSurf(hc, R, F, dir, lift = 0) {
  const d = _V3(...dir).normalize(), q = headShape(d, F);
  if (F.hair) q.multiplyScalar(1 + (F.hair.puff ?? 0.07) * hairW(d, F.hair));
  const e = 0.02, a = new THREE.Vector3(), b = new THREE.Vector3();
  const t1 = Math.abs(d.y) < 0.9 ? _V3(0, 1, 0).cross(d).normalize() : _V3(1, 0, 0);
  const t2 = d.clone().cross(t1).normalize();
  a.copy(headShape(d.clone().addScaledVector(t1, e).normalize(), F)).sub(headShape(d.clone().addScaledVector(t1, -e).normalize(), F));
  b.copy(headShape(d.clone().addScaledVector(t2, e).normalize(), F)).sub(headShape(d.clone().addScaledVector(t2, -e).normalize(), F));
  const n = a.cross(b).normalize(); if (n.dot(d) < 0) n.negate();
  return { p: q.multiplyScalar(R).add(hc).addScaledVector(n, lift * R), n };
}
// orient a flat decal (eye, mouth) so its +z faces along the surface normal and +x stays horizontal
function decalM(p, n, sx, sy, sz, roll = 0) {
  const zA = n.clone().normalize(), xA = _V3(0, 1, 0).cross(zA); if (xA.lengthSq() < 1e-6) xA.set(1, 0, 0); xA.normalize();
  const yA = zA.clone().cross(xA);
  const m = new THREE.Matrix4().makeBasis(xA, yA, zA);
  if (roll) m.multiply(new THREE.Matrix4().makeRotationZ(roll));
  m.multiply(new THREE.Matrix4().makeScale(sx, sy, sz)); m.setPosition(p);
  return m;
}

// expressive eyes: white, a big two-tone iris, pupil, two catch-lights, a thick upper lid line (and lashes or a wing)
function addEyes(add, hc, R, F, E, W) {
  const n = E.n ?? 2, list = n === 1 ? [0] : n === 4 ? [-1, 1, -0.5, 0.5] : [-1, 1];
  list.forEach((sx, i) => {
    const up = n === 4 && i >= 2 ? 0.3 : 0, sm = up ? 0.65 : 1;
    const ex = sx * (E.x ?? 0.34), ey = (E.y ?? 0.0) + up;
    const s = headSurf(hc, R, F, [ex, ey, Math.sqrt(Math.max(0.05, 1 - ex * ex - ey * ey))], 0.0);
    const w = (E.size ?? 0.16) * R * sm, h = w * (E.tall ?? 1.25), tilt = (E.tilt ?? 0) * (sx >= 0 ? 1 : -1) * (sx === 0 ? 0 : 1);
    const at = (dx, dy, dz) => s.p.clone().add(_V3(0, 0, 0)).addScaledVector(s.n, dz * w);
    const off = (dx, dy, dz) => { const m = decalM(at(0, 0, dz), s.n, 1, 1, 1, tilt); return _V3(dx, dy, 0).applyMatrix4(new THREE.Matrix4().extractRotation(m)).add(at(0, 0, dz)); };
    const piece = (geo, col, dx, dy, dz, sx2, sy2, sz2, roll = 0) => add(geo, col, W, decalM(off(dx * w, dy * w, dz), s.n, sx2, sy2, sz2, tilt + roll));
    const style = E.style || 'round';
    if (style !== 'dot') piece(new THREE.SphereGeometry(1, 12, 8), E.white ?? 0xffffff, 0, 0, 0.02, w, h, w * 0.32);
    piece(new THREE.SphereGeometry(1, 10, 8), E.color, (E.look || 0) * 0.15, -0.08, 0.14, w * (E.iris ?? 0.72), h * 0.82, w * 0.3);
    if (E.color2 !== null) piece(new THREE.SphereGeometry(1, 8, 6), E.color2 ?? shade(E.color, 1.55), (E.look || 0) * 0.15, -0.38, 0.22, w * (E.iris ?? 0.72) * 0.7, h * 0.32, w * 0.26);
    piece(new THREE.SphereGeometry(1, 8, 6), E.pupil ?? 0x0c0a14, (E.look || 0) * 0.15, -0.02, 0.26, w * (E.slit ? 0.14 : 0.32), h * (E.slit ? 0.62 : 0.4), w * 0.26);
    piece(new THREE.SphereGeometry(1, 6, 4), 0xffffff, 0.28 * (sx || 1) , 0.38, 0.36, w * 0.24, w * 0.26, w * 0.2);
    if (style !== 'sharp') piece(new THREE.SphereGeometry(1, 5, 3), 0xffffff, -0.22 * (sx || 1), -0.42, 0.36, w * 0.1, w * 0.1, w * 0.18);
    // upper lid line, flatter and angled for a sharp look, arched with lashes for a cute look
    const lid = E.lid ?? 0x1b1424, arc = style === 'sharp' ? 1.5 : 2.4;
    piece(new THREE.TorusGeometry(1, 0.13, 4, 12, arc), lid, 0, style === 'sharp' ? -0.05 : 0, 0.3, w * 1.06, h * (style === 'sharp' ? 0.62 : 0.88), w * 0.5, Math.PI / 2 - arc / 2);
    if (style === 'sharp') piece(new THREE.ConeGeometry(0.14, 0.7, 5), lid, 1.05 * (sx || 1), 0.42, 0.28, w, w, w * 0.4, -(sx || 1) * 1.15);
    if (style === 'lash') [0.7, 1.0].forEach(k => piece(new THREE.ConeGeometry(0.12, 0.5, 4), lid, k * (sx || 1), 0.55 + (1 - k) * 0.5, 0.28, w, w, w * 0.4, -(sx || 1) * (0.7 + k * 0.4)));
    if (E.lower) piece(new THREE.TorusGeometry(1, 0.08, 4, 12, 1.2), lid, 0, 0, 0.3, w * 0.9, h * 0.82, w * 0.4, -Math.PI / 2 - 0.6);
    if (E.brow) { const b = E.brow; piece(new THREE.CapsuleGeometry(0.16, 1.1, 2, 6), b.c, 0.05 * (sx || 1), (b.y ?? 1.55), 0.24, w * (b.w ?? 1), w, w * 0.45, Math.PI / 2 + (b.ang ?? 0.15) * (sx || 1)); }
  });
}
function shade(hex, k) { const c = new THREE.Color(hex); c.r = Math.min(1, c.r * k + 0.04); c.g = Math.min(1, c.g * k + 0.04); c.b = Math.min(1, c.b * k + 0.04); return c.getHex(); }
// a small expressive mouth on the face surface
function addMouth(add, hc, R, F, Mo, W) {
  const kind = Mo.t || 'smile', y = Mo.y ?? -0.42, s = headSurf(hc, R, F, [0, y, Math.sqrt(1 - y * y)], 0.01), w = (Mo.w ?? 0.16) * R;
  const col = Mo.c ?? 0x3a1420;
  if (kind === 'smile' || kind === 'smirk') add(new THREE.TorusGeometry(1, 0.16, 5, 14, kind === 'smirk' ? 1.6 : 2.2), col, W, decalM(s.p, s.n, w, w * 0.8, w * 0.5, kind === 'smirk' ? -Math.PI / 2 - 0.5 : -Math.PI / 2 - 1.1));
  if (kind === 'open' || kind === 'grin' || kind === 'roar') {
    const hgt = kind === 'roar' ? 0.75 : kind === 'grin' ? 0.42 : 0.55;
    add(new THREE.SphereGeometry(1, 12, 8, 0, TAU, Math.PI * 0.5, Math.PI * 0.5), col, W, decalM(s.p.clone().addScaledVector(s.n, 0.004), s.n, w * 1.05, w * hgt * 1.6, w * 0.28));
    if (Mo.tongue) add(new THREE.SphereGeometry(1, 8, 6), 0xd8556a, W, decalM(s.p.clone().addScaledVector(s.n, 0.012).add(_V3(0, -w * hgt * 0.9, 0)), s.n, w * 0.55, w * 0.3, w * 0.2));
    if (kind !== 'open') add(new THREE.BoxGeometry(1, 1, 1), 0xfffaf0, W, decalM(s.p.clone().addScaledVector(s.n, 0.01).add(_V3(0, -w * 0.12, 0)), s.n, w * 1.7, w * 0.22, w * 0.12));
  }
  if (Mo.fang) [-1, 1].forEach(k => { if (Mo.fang === 1 && k < 0) return; add(new THREE.ConeGeometry(1, 1, 5), 0xfffaf0, W, decalM(s.p.clone().addScaledVector(s.n, 0.012).add(_V3(k * w * 0.55, -w * 0.32, 0)), s.n, w * 0.16, w * 0.38, w * 0.12, Math.PI)); });
}

// ===== textured characters made from the user's own pictures (loaded from .glb with their painted texture) =====
// Textured characters made from the user's own pictures: loader, model builder and soft-part motion.
// No imports: pass the game's own objects in ctx = { THREE, toonGradient, samplePose }.
// Joint names are the game's (BONES in 03_rig.js) with no rest rotation, so the game's Animator drives them as they are.

// ---- 1. file -> body (geometry, texture and joints). Unlike loadBodies this keeps the uv and the picture.
function bodyFromGLTF(ctx, gltf) {
  const { THREE } = ctx; gltf.scene.updateMatrixWorld(true);
  let sm = null; gltf.scene.traverse(o => { if (o.isSkinnedMesh && !sm) sm = o; });
  if (!sm) throw new Error('no skinned mesh');
  const g = sm.geometry, n = g.attributes.position.count, sk = sm.skeleton, v = new THREE.Vector3();
  const M = new THREE.Matrix4().multiplyMatrices(sk.bones[0].matrixWorld, sk.boneInverses[0]).multiply(sm.bindMatrix), nm = new THREE.Matrix3().getNormalMatrix(M);
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), J = new Uint8Array(n * 4), W = new Float32Array(n * 4);
  const pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, ja = g.attributes.skinIndex, wa = g.attributes.skinWeight;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pa, i).applyMatrix4(M); P.set([v.x, v.y, v.z], i * 3); v.fromBufferAttribute(na, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3);
    U[i * 2] = ua.getX(i); U[i * 2 + 1] = ua.getY(i); let s = 0; for (let k = 0; k < 4; k++) { J[i * 4 + k] = ja.getComponent(i, k); s += W[i * 4 + k] = wa.getComponent(i, k); } for (let k = 0; k < 4; k++) W[i * 4 + k] /= s || 1;
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  geo.setAttribute('skinIndex', new THREE.Uint8BufferAttribute(J, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4)); geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1)); geo.computeBoundingSphere(); geo.userData.shared = true;
  const idx = new Map(sk.bones.map((b, i) => [b, i])), wp = sk.bones.map(b => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld));
  const joints = sk.bones.map((b, i) => { const p = idx.has(b.parent) ? idx.get(b.parent) : -1; return { name: b.name, parent: p, pos: wp[i].clone().sub(p >= 0 ? wp[p] : new THREE.Vector3()) }; });
  const m0 = Array.isArray(sm.material) ? sm.material[0] : sm.material, map = m0.map; if (map) { map.anisotropy = 2; map.userData.shared = true; }
  let top = 0; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  return { geo, map, joints, top };
}

// ---- 2. body -> the same kind of object buildModel() returns. Geometry and texture are shared between copies.
function buildTexturedModel(ctx, body, spec) {
  const { THREE } = ctx, bones = body.joints.map(j => { const b = new THREE.Bone(); b.name = j.name; b.position.copy(j.pos); return b; });
  body.joints.forEach((j, i) => { if (j.parent >= 0) bones[j.parent].add(bones[i]); });
  const skeleton = new THREE.Skeleton(bones), mat = new THREE.MeshToonMaterial({ map: body.map, gradientMap: ctx.toonGradient() }); mat.emissive = new THREE.Color(0);
  const mesh = new THREE.SkinnedMesh(body.geo, mat); mesh.add(bones[0]); mesh.bind(skeleton); mesh.frustumCulled = false;
  const w = (spec.outline ?? 0.012), om = new THREE.MeshBasicMaterial({ color: 0x14101f, side: THREE.BackSide }); om.customProgramCacheKey = () => 'texoutline' + w;
  om.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(objectNormal) * ${w.toFixed(4)};`); };
  const outline = new THREE.SkinnedMesh(body.geo, om); outline.bind(skeleton, mesh.bindMatrix); outline.frustumCulled = false;
  const group = new THREE.Group(), scale = spec.scale || 1; group.add(mesh, outline); group.scale.setScalar(scale);
  const B = {}; bones.forEach(b => B[b.name] = b);
  return { group, mesh, outline, bones: B, P: spec.P, mat, lean: spec.lean || 0, gait: spec.gait, idle: spec.idle, height: (spec.height || body.top) * scale, anims: spec.anims, spec };
}

// ---- 3. soft parts: belly, tongue, hair, sleeves, tails. Call right after animator.update(dt, speed), with the same dt.
// Every chain hangs from its parent bone. It trails when the body speeds up, turns or stops, and the later links move later.
// Poses in spec.anims may also name these bones (e.g. tongue1); that pose is added under the sway.
class SoftParts {
  constructor(ctx, model, animator) {
    const T = ctx.THREE; this.m = model; this.an = animator; this.t = Math.random() * 20; this.first = true; this.v = new T.Vector3(); this.pyaw = null; this.pspd = 0;
    this.M = new T.Matrix4(); const s = model.spec.soft || {}, B = model.bones;
    this.chains = (s.chains || []).map(c => ({ c, bones: c.bones.map(n => B[n]), par: this.path(B[c.bones[0]].parent), at: B[c.bones[0]].position, prev: new T.Vector3(), pv: new T.Vector3(), s: c.bones.map(() => [0, 0, 0, 0]), len: c.bones.map(n => B[n].position.clone()) }));
    this.belly = s.belly && { c: s.belly, b: B[s.belly.bone], rest: B[s.belly.bone].position.clone(), par: this.path(B[s.belly.bone].parent), prev: new T.Vector3(), pv: new T.Vector3(), d: new T.Vector3(), dv: new T.Vector3() };
  }
  path(b) { const r = []; while (b && b.isBone) { r.unshift(b); b = b.parent; } return r; }
  anchor(par, at, out) { this.M.identity(); for (const b of par) { b.updateMatrix(); this.M.multiply(b.matrix); } return out.copy(at).applyMatrix4(this.M); }
  kick(o, dt) { // change of speed of the anchor point since the last frame, in body space
    const p = this.anchor(o.par, o.rest || o.at, this.v); if (this.first) { o.prev.copy(p); return [0, 0, 0]; }
    const x = (p.x - o.prev.x) / dt, y = (p.y - o.prev.y) / dt, z = (p.z - o.prev.z) / dt; o.prev.copy(p);
    const lim = a => Math.max(-3, Math.min(3, a)), j = [lim(x - o.pv.x), lim(y - o.pv.y), lim(z - o.pv.z)]; o.pv.set(x, y, z); return j;
  }
  update(dt) {
    if (!(dt > 0)) return; dt = Math.min(dt, 0.05); this.t += dt;
    const an = this.an, g = this.m.group, sc = g.scale.x || 1, spd = (an.speed || 0) / sc, yaw = g.rotation.y; let dy = this.pyaw === null ? 0 : yaw - this.pyaw; this.pyaw = yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); dy = Math.max(-0.35, Math.min(0.35, dy));
    const ds = this.first ? 0 : Math.max(-1.5, Math.min(1.5, spd - this.pspd)); this.pspd = spd; const pose = an.pose || {}, n = Math.ceil(dt / 0.011), h = dt / n;
    for (const o of this.chains) {
      const c = o.c, j = this.kick(o, dt), back = c.dir === 'back', K0 = c.stiff ?? 70, D0 = c.damp ?? 7, G = c.gain ?? 1, w = c.wave || {}, drag = Math.min(1.2, spd * (c.drag ?? 0.06)), L = c.limit ?? 0.7;
      // a: up and down or front and back swing, b: sideways. dir: hanging (none), 'back', or [x, y] for a part that points out of the back that way, like a fan of tails
      const fan = Array.isArray(c.dir) ? c.dir : null, fx = fan ? fan[0] : 0, fy = fan ? fan[1] : 0, pv = c.pose && pose[c.pose] || [0, 0], nb = o.bones.length;
      const ka = fan ? ((j[2] + ds) * 0.5 - dy * fx * 4) * G : (back ? j[1] * -0.5 : (j[2] + ds) * 0.55) * G;
      const kb = fan ? (j[0] * fy - j[1] * fx) * 0.45 * G : (back ? j[0] * 0.5 : j[0] * -0.55) * G - dy * (c.turn ?? 1) * (back ? 5 : 2.2);
      const ta = back ? drag * (c.lift ?? 0.5) : drag;
      const st = c.stretch && pose[c.stretch] ? 1 + pose[c.stretch][0] : 1; // a pose can make a chain longer, e.g. the tongue in an attack
      // level: how much a hanging part keeps pointing at the ground when the arm or the head it hangs from tilts (0 to 1)
      const lev = [[0, 0], [0, 0], [0, 0]]; if (c.level) { const m = this.M.elements, la = Math.max(-1.9, Math.min(1.9, Math.atan2(m[9], m[5]))) * c.level, lb = -Math.asin(Math.max(-1, Math.min(1, m[1]))) * c.level; if (nb > 1) { lev[0] = [la * 0.62, lb * 0.62]; lev[1] = [la * 0.38, lb * 0.38]; } else lev[0] = [la, lb]; }
      o.bones.forEach((b, i) => {
        if (c.stretch && i) b.position.copy(o.len[i]).multiplyScalar(st);
        const s = o.s[i], f = i / Math.max(1, o.bones.length - 1), K = K0 * (1 - 0.55 * f), D = D0 * (1 - 0.25 * f), pa = i ? o.s[i - 1][0] : 0, pb = i ? o.s[i - 1][2] : 0, tA = ta / o.bones.length * 1.6 + pa * 0.45, tB = pb * 0.45;
        s[1] += ka * (1 + f); s[3] += kb * (1 + f);
        for (let k = 0; k < n; k++) { s[1] += ((tA - s[0]) * K - s[1] * D) * h; s[0] += s[1] * h; s[3] += ((tB - s[2]) * K - s[3] * D) * h; s[2] += s[3] * h; }
        s[0] = Math.max(-L, Math.min(L, s[0])); s[2] = Math.max(-L, Math.min(L, s[2]));
        const ph = this.t * (w.speed ?? 1.8) + (w.phase || 0) - i * (w.lag ?? 0.7), r = pose[b.name] || [0, 0, 0], a = s[0] + (w.pitch || 0) * Math.sin(ph) * (0.6 + 0.6 * f), e = s[2] + (w.side || 0) * Math.sin(ph * 0.83 + 1.1) * (0.6 + 0.6 * f);
        const lv = i < 2 ? lev[i] : lev[2];
        if (fan) { const q = a + pv[0] / nb * (0.7 + 0.6 * f); b.rotation.set(-q * fy, q * fx, e + pv[1] / nb * (fx < 0 ? -1 : 1)); }
        else if (back) b.rotation.set(r[0] + a, r[1] + e, r[2]); else b.rotation.set(r[0] + a + lv[0], r[1], r[2] + e + lv[1]);
      });
    }
    const o = this.belly; if (o) {
      const c = o.c, j = this.kick(o, dt), K = c.stiff ?? 260, D = c.damp ?? 13; o.dv.x -= j[0] * 0.55; o.dv.y -= j[1] * 0.75; o.dv.z -= (j[2] + ds * 0.4) * 0.45; o.dv.x -= dy * 1.5;
      for (let k = 0; k < n; k++) { o.dv.addScaledVector(o.d, -K * h).multiplyScalar(Math.exp(-D * h)); o.d.addScaledVector(o.dv, h); } o.d.clampLength(0, c.limit ?? 0.075);
      o.b.position.copy(o.rest).add(o.d); o.b.rotation.set(-o.d.y * 2.6, o.d.x * 2.2, -o.d.x * 1.5);
    }
    this.first = false;
  }
}

// ---- 4. the characters: sizes, stance, own motions (same names, lengths and hit moments as the shared ANIMS) and soft parts
const DONBEE = {
  // bone lengths measured from the model; the Animator only needs these
  P: { thigh: 0.154, shin: 0.144, foot: [0.13, 0.09, 0.2], torso: 0.37, neck: 0.06, headR: 0.4, handR: 0.11, upper: 0.236, fore: 0.150, shoulderW: 0.3, bodyW: 0.34, bodyD: 0.3 },
  scale: 1, height: 1.6,
  gait: { stride: 1.9, bounce: 1.1, waddle: 0.13, arm: 0.75, sway: 1.7, cadence: 0.86, heavy: 0.5 },
  soft: { belly: { bone: 'belly', stiff: 260, damp: 13, limit: 0.075 } },
  idle: { wide: 0.05, knees: 0.16, head: [0.02, 0, -0.05], chest: [-0.04, 0, 0], armR: [-0.22, 0, -0.16], foreR: [-0.42, 0, 0], armL: [-0.22, 0, 0.16], foreL: [-0.42, 0, 0] },
};
// same names, lengths and hit moments as the shared ANIMS, posed for a round body under a wide straw hat
const DONBEE_ANIMS = {
  bash: { dur: 0.38, keys: [
    [0, { armL: [0.5, 0, 0.45], foreL: [-1.0, 0, 0], armR: [0.4, 0, -0.5], chest: [-0.12, 0.45, 0], spine: [-0.18, 0.2, 0], rootRX: -0.16, rootY: -0.04, head: [0.15, -0.4, 0] }],
    [0.38, { armL: [-1.45, 0, -0.1], foreL: [-0.15, 0, 0], armR: [0.7, 0, -0.55], chest: [0.05, -0.5, 0], spine: [-0.22, -0.3, 0], rootRX: 0.34, rootY: 0.02, head: [-0.25, 0.5, 0], thighL: [-0.75, 0, 0.05], shinL: [0.35, 0, 0], thighR: [0.35, 0, -0.05] }],
    [0.62, { armL: [-1.35, 0, 0], foreL: [-0.2, 0, 0], armR: [0.45, 0, -0.45], chest: [0.05, -0.4, 0], spine: [-0.1, -0.2, 0], rootRX: 0.24, rootY: -0.03, head: [-0.15, 0.35, 0], thighL: [-0.5, 0, 0.05], shinL: [0.3, 0, 0], thighR: [0.2, 0, -0.05] }],
    [1, { armL: [-0.7, 0, 0.1], foreL: [-0.4, 0, 0], armR: [0, 0, -0.3], chest: [0, -0.12, 0], rootRX: 0.06 }]] },
  slam: { dur: 0.55, keys: [
    [0, { armR: [-1.3, 0, -0.55], armL: [-1.3, 0, 0.55], foreR: [-0.8, 0, 0], foreL: [-0.8, 0, 0], chest: [-0.15, 0, 0], thighL: [-0.35, 0, 0.12], thighR: [-0.35, 0, -0.12], shinL: [0.6, 0, 0], shinR: [0.6, 0, 0], rootY: -0.06 }],
    [0.38, { armR: [-2.25, 0, -0.75], armL: [-2.25, 0, 0.75], foreR: [-0.35, 0, 0], foreL: [-0.35, 0, 0], chest: [-0.3, 0, 0], spine: [-0.2, 0, 0], head: [-0.2, 0, 0], rootRX: -0.12, rootY: 0.2, thighL: [-0.5, 0, 0.15], thighR: [-0.5, 0, -0.15], shinL: [0.9, 0, 0], shinR: [0.9, 0, 0] }],
    [0.6, { armR: [-0.85, 0, 0.12], armL: [-0.85, 0, -0.12], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], chest: [0.32, 0, 0], spine: [0.22, 0, 0], head: [-0.4, 0, 0], rootRX: 0.3, rootY: -0.07, thighL: [-0.75, 0, 0.2], thighR: [-0.75, 0, -0.2], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.25, 0, 0], footR: [-0.25, 0, 0] }],
    [0.78, { armR: [-0.75, 0, 0.1], armL: [-0.75, 0, -0.1], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], chest: [0.24, 0, 0], spine: [0.15, 0, 0], head: [-0.3, 0, 0], rootRX: 0.22, rootY: -0.05, thighL: [-0.6, 0, 0.18], thighR: [-0.6, 0, -0.18], shinL: [0.6, 0, 0], shinR: [0.6, 0, 0], footL: [-0.2, 0, 0], footR: [-0.2, 0, 0] }],
    [1, { armR: [-0.4, 0, -0.1], armL: [-0.4, 0, 0.1], foreR: [-0.3, 0, 0], foreL: [-0.3, 0, 0], chest: [0.05, 0, 0], rootRX: 0.04 }]] },
  guard: { dur: 0.5, keys: [
    [0, { armL: [-0.9, 0, 0.1], foreL: [-0.9, 0, 0], armR: [-0.7, 0, -0.1], foreR: [-0.9, 0, 0], rootY: 0.02 }],
    [0.3, { armL: [-1.2, 0, -0.3], foreL: [-0.95, 0, 0], armR: [-1.05, 0, 0.25], foreR: [-1.05, 0, 0], spine: [-0.12, 0, 0], chest: [0.12, 0, 0], head: [0.16, 0, 0], thighL: [-0.42, 0, 0.26], thighR: [-0.42, 0, -0.26], shinL: [0.75, 0, 0], shinR: [0.75, 0, 0], footL: [-0.33, 0, -0.2], footR: [-0.33, 0, 0.2], rootY: -0.055, rootRX: 0.05 }],
    [1, { armL: [-1.15, 0, -0.28], foreL: [-1.0, 0, 0], armR: [-1.0, 0, 0.22], foreR: [-1.1, 0, 0], spine: [-0.1, 0, 0], chest: [0.1, 0, 0], head: [0.12, 0, 0], thighL: [-0.38, 0, 0.25], thighR: [-0.38, 0, -0.25], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.32, 0, -0.2], footR: [-0.32, 0, 0.2], rootY: -0.05, rootRX: 0.04 }]] },
  hit: { dur: 0.36, keys: [
    [0, { chest: [-0.2, 0.18, 0], spine: [-0.16, 0, 0.06], head: [-0.34, -0.2, 0.12], armL: [-0.55, 0, 0.75], armR: [-0.55, 0, -0.75], foreL: [-0.5, 0, 0], foreR: [-0.5, 0, 0], rootRX: -0.2, rootY: 0.01 }],
    [0.4, { chest: [-0.1, 0.1, 0], spine: [-0.08, 0, 0.03], head: [0.12, -0.1, 0.06], armL: [-0.35, 0, 0.5], armR: [-0.35, 0, -0.5], rootRX: -0.12, rootY: -0.04, thighR: [0.3, 0, -0.08], shinR: [0.25, 0, 0] }],
    [1, {}]] },
  stomp: { dur: 0.8, keys: [
    [0, { thighR: [-0.9, 0, -0.25], shinR: [1.0, 0, 0], armL: [-0.3, 0, 0.8], armR: [-0.3, 0, -0.8], rootRZ: 0.12 }],
    [0.4, { thighR: [-1.25, 0, -0.35], shinR: [1.2, 0, 0], armL: [-0.4, 0, 1.15], armR: [-0.4, 0, -1.15], foreL: [-0.4, 0, 0], foreR: [-0.4, 0, 0], rootY: 0.14, rootRZ: 0.24, rootRX: -0.12, head: [-0.12, 0, -0.12] }],
    [0.55, { thighL: [-0.5, 0, 0.28], thighR: [-0.5, 0, -0.28], shinL: [0.8, 0, 0], shinR: [0.8, 0, 0], footL: [-0.3, 0, -0.2], footR: [-0.3, 0, 0.2], armL: [-0.3, 0, 0.35], armR: [-0.3, 0, -0.35], rootY: -0.075, rootRX: 0.12, chest: [0.25, 0, 0], head: [-0.2, 0, 0] }],
    [0.75, { thighL: [-0.4, 0, 0.26], thighR: [-0.4, 0, -0.26], shinL: [0.65, 0, 0], shinR: [0.65, 0, 0], footL: [-0.25, 0, -0.2], footR: [-0.25, 0, 0.2], rootY: -0.05, rootRX: 0.08, chest: [0.15, 0, 0] }],
    [1, { rootY: 0 }]] },
  victory: { dur: 1.2, loop: true, keys: [
    [0, { armR: [-0.75, 0, 0.12], foreR: [-1.15, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.15, 0, 0], head: [-0.12, 0, 0.1], rootY: -0.02 }],
    [0.25, { armR: [-0.95, 0, -0.35], foreR: [-0.8, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.2, 0, 0], head: [-0.2, 0, -0.1], rootY: 0.05 }],
    [0.5, { armR: [-0.75, 0, 0.12], foreR: [-1.15, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.15, 0, 0], head: [-0.12, 0, 0.1], rootY: -0.02 }],
    [0.75, { armR: [-0.95, 0, -0.35], foreR: [-0.8, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.2, 0, 0], head: [-0.2, 0, -0.1], rootY: 0.05 }],
    [1, { armR: [-0.75, 0, 0.12], foreR: [-1.15, 0, 0], armL: [-0.4, 0, 0.5], foreL: [-0.9, 0, 0], spine: [-0.15, 0, 0], head: [-0.12, 0, 0.1], rootY: -0.02 }]] },
};
// torn lantern: springy small steps, the paper body bends like an accordion, the tongue is the weapon
const LANTERN = {
  P: { thigh: 0.127, shin: 0.182, foot: [0.09, 0.05, 0.12], torso: 0.5, neck: 0.1, headR: 0.2, handR: 0.07, upper: 0.13, fore: 0.17, shoulderW: 0.27, bodyW: 0.28, bodyD: 0.28 },
  scale: 1, height: 1.5, outline: 0.009,
  gait: { cadence: 1.15, bounce: 1.8, waddle: 0.1, arm: 0.9, sway: 1.5 },
  idle: { knees: 0.35, wide: 0.06, head: [0, 0, 0], chest: [0.04, 0, 0], armR: [-0.35, 0, -0.1], foreR: [-0.6, 0, 0], armL: [-0.35, 0, 0.1], foreL: [-0.6, 0, 0] },
  clips: { idle: { dur: 3.3, loop: true, blend: 0.8 }, walk: { speed: 1.4, gait: true, loop: true }, run: { speed: 3.8, gait: true, loop: true }, windup: { setLoop: 'windup' }, attack: { action: 'lunge' }, spit: { action: 'throw' }, hit: { action: 'hit' }, stun: { setLoop: 'stun' } },
  soft: { chains: [
    { bones: ['tongue1', 'tongue2', 'tongue3', 'tongue4'], stretch: 'tongueLen', stiff: 60, damp: 5.5, gain: 1.1, drag: -0.03, limit: 0.55, wave: { pitch: 0.05, side: 0.10, speed: 2.4, lag: 0.8 } },
    { bones: ['handle'], stiff: 95, damp: 4.5, gain: 1.5, drag: 0.05, limit: 0.7 },
    { bones: ['tassel1', 'tassel2'], stiff: 55, damp: 4, gain: 1.4, drag: 0.1, limit: 1.0, wave: { side: 0.05, speed: 1.6 } } ] },
};
const T4 = (a, b, c, d) => ({ tongue1: [a, 0, 0], tongue2: [b, 0, 0], tongue3: [c, 0, 0], tongue4: [d, 0, 0] });
const LANTERN_ANIMS = {
  // leans back with the tongue rolled up, trembling
  windup: { dur: 0.5, loop: true, keys: [
    [0, { rootRX: -0.2, rootY: -0.04, spine: [-0.12, 0, 0.03], chest: [-0.14, 0, 0.03], armL: [-0.3, 0, 0.9], armR: [-0.3, 0, -0.9], foreL: [-1.1, 0, 0], foreR: [-1.1, 0, 0], thighL: [-0.35, 0, 0.1], thighR: [-0.35, 0, -0.1], shinL: [0.9, 0, 0], shinR: [0.9, 0, 0], footL: [-0.35, 0, 0], footR: [-0.35, 0, 0], ...T4(-0.5, -0.8, -1.0, -1.0) }],
    [0.5, { rootRX: -0.23, rootY: -0.055, spine: [-0.13, 0, -0.03], chest: [-0.16, 0, -0.03], armL: [-0.35, 0, 1.0], armR: [-0.35, 0, -1.0], foreL: [-1.2, 0, 0], foreR: [-1.2, 0, 0], thighL: [-0.38, 0, 0.1], thighR: [-0.38, 0, -0.1], shinL: [0.98, 0, 0], shinR: [0.98, 0, 0], footL: [-0.38, 0, 0], footR: [-0.38, 0, 0], ...T4(-0.55, -0.9, -1.1, -1.1) }],
    [1, { rootRX: -0.2, rootY: -0.04, spine: [-0.12, 0, 0.03], chest: [-0.14, 0, 0.03], armL: [-0.3, 0, 0.9], armR: [-0.3, 0, -0.9], foreL: [-1.1, 0, 0], foreR: [-1.1, 0, 0], thighL: [-0.35, 0, 0.1], thighR: [-0.35, 0, -0.1], shinL: [0.9, 0, 0], shinR: [0.9, 0, 0], footL: [-0.35, 0, 0], footR: [-0.35, 0, 0], ...T4(-0.5, -0.8, -1.0, -1.0) }]] },
  // tongue lash: the hit lands at 0.35 of the way
  lunge: { dur: 0.45, keys: [
    [0, { tongueLen: [0, 0, 0], rootRX: -0.15, chest: [-0.1, 0.15, 0], ...T4(-0.4, -0.7, -0.9, -0.9), armL: [0.2, 0, 0.7], armR: [0.2, 0, -0.7] }],
    [0.35, { rootRX: 0.16, rootY: 0.03, spine: [0.05, 0, 0], chest: [0.03, -0.1, 0], ...T4(-1.62, -0.1, 0.05, 0.05), tongueLen: [1.5, 0, 0], armL: [0.7, 0, 0.9], armR: [0.7, 0, -0.9], thighL: [-0.7, 0, 0], shinL: [0.4, 0, 0], thighR: [0.4, 0, 0] }],
    [0.6, { rootRX: 0.16, spine: [0.05, 0, 0], chest: [0.03, -0.05, 0], ...T4(-1.4, 0.1, 0.25, 0.3), tongueLen: [1.0, 0, 0], armL: [0.5, 0, 0.8], armR: [0.5, 0, -0.8], thighL: [-0.5, 0, 0], shinL: [0.35, 0, 0], thighR: [0.3, 0, 0] }],
    [1, { rootRX: 0.05, ...T4(-0.3, 0.1, 0.1, 0), tongueLen: [0, 0, 0] }]] },
  // spits a flame: puffs up, then leans in with the tongue flicked aside
  throw: { dur: 0.45, keys: [
    [0, { rootRX: -0.2, chest: [-0.15, 0, 0], ...T4(-0.3, -0.5, -0.6, -0.6) }],
    [0.4, { rootRX: 0.26, chest: [0.12, 0, 0], tongue1: [-0.35, 0, 0.45], tongue2: [-0.1, 0, 0.4], tongue3: [0, 0, 0.3], tongue4: [0, 0, 0.3], armL: [0.5, 0, 0.8], armR: [0.5, 0, -0.8] }],
    [1, { rootRX: 0.03 }]] },
  hit: { dur: 0.34, keys: [
    [0, { rootRX: -0.32, spine: [-0.14, 0, 0.1], chest: [-0.22, 0.2, 0.1], armL: [-0.7, 0, 0.9], armR: [-0.7, 0, -0.9], ...T4(-0.7, -0.4, -0.2, 0) }],
    [0.45, { rootRX: -0.12, spine: [0.05, 0, -0.06], chest: [0.08, 0.05, -0.08], armL: [-0.4, 0, 0.5], armR: [-0.4, 0, -0.5] }],
    [1, {}]] },
  stun: { dur: 1.1, loop: true, keys: [
    [0, { spine: [0.14, 0, 0.1], chest: [0.2, 0, 0.14], rootY: -0.05, armL: [0.3, 0, 0], armR: [0.3, 0, 0] }],
    [0.5, { spine: [0.14, 0, -0.1], chest: [0.2, 0, -0.14], rootY: -0.06, armL: [0.3, 0, 0], armR: [0.3, 0, 0] }],
    [1, { spine: [0.14, 0, 0.1], chest: [0.2, 0, 0.14], rootY: -0.05, armL: [0.3, 0, 0], armR: [0.3, 0, 0] }]] },
};
// silver nine-tailed fox: low and light on the feet, fights with claws; each tail follows on its own, a little later than the next
const FOX_TAILS = [[0.55, 0.83], [0.88, 0.47], [0.98, 0.18], [1, 0], [-0.36, 0.93], [-0.68, 0.73], [-0.96, 0.27], [-0.99, 0.12], [-0.9, -0.44]];
const FOX = {
  P: { thigh: 0.3, shin: 0.324, foot: [0.1, 0.1, 0.17], torso: 0.45, neck: 0.07, headR: 0.2, handR: 0.09, upper: 0.317, fore: 0.223, shoulderW: 0.26, bodyW: 0.24, bodyD: 0.18 },
  scale: 1, height: 1.58, outline: 0.007, lean: 0.06,
  gait: { cadence: 1.0, bounce: 1.1, sway: 1.1, arm: 0.8, crouch: 0.32 },
  idle: { wide: 0.2, knees: 0.3, weight: 0.25, head: [0.02, 0.1, 0.03], chest: [0.07, -0.08, 0], armR: [-0.12, 0, -0.08], foreR: [-0.35, 0, 0], armL: [0.05, 0, 0.1], foreL: [-0.4, 0, 0] },
  clips: { idle: { dur: 3.6, loop: true, blend: 0.9 }, walk: { speed: 1.8, gait: true, loop: true }, run: { speed: 6.4, gait: true, loop: true }, slash1: { action: 'slash1' }, slash2: { action: 'slash2' }, slash3: { action: 'slash3' }, dash: { action: 'dash' }, spin: { action: 'spin' }, evade: { action: 'roll' }, hit: { action: 'hit' }, victory: { setLoop: 'victory' }, stun: { setLoop: 'stun' }, down: { action: 'down' } },
  soft: { chains: [
    ...FOX_TAILS.map((d, k) => ({ bones: [1, 2, 3, 4].map(i => `t${k + 1}_${i}`), dir: d, pose: 'tails', stiff: 58 - (k * 5) % 17, damp: 6.2, gain: 0.8, drag: 0.085, limit: 0.5, wave: { pitch: 0.055, side: 0.05, speed: 1.35 + (k * 0.37) % 0.5, phase: k * 1.9, lag: 0.75 } })),
    { bones: ['coatL1', 'coatL2'], stiff: 70, damp: 6, gain: 0.9, drag: 0.07, limit: 0.7, wave: { pitch: 0.02, side: 0.02, speed: 1.6 } },
    { bones: ['coatR1', 'coatR2'], stiff: 66, damp: 6, gain: 0.9, drag: 0.07, limit: 0.7, wave: { pitch: 0.02, side: 0.02, speed: 1.5, phase: 1 } },
    { bones: ['coatB1', 'coatB2'], stiff: 62, damp: 6, gain: 0.9, drag: 0.09, limit: 0.8, wave: { pitch: 0.03, speed: 1.4, phase: 2 } } ] },
};
// tails: [swept back (+) or forward (-), raised (+) or lowered (-)]
const LOWL = { thighL: [-0.85, 0, 0.14], shinL: [0.95, 0, 0], footL: [-0.25, 0, -0.1], thighR: [0.42, 0, -0.12], shinR: [0.5, 0, 0], footR: [-0.35, 0, 0.1] };
const LOWR = { thighR: [-0.85, 0, -0.14], shinR: [0.95, 0, 0], footR: [-0.25, 0, 0.1], thighL: [0.42, 0, 0.12], shinL: [0.5, 0, 0], footL: [-0.35, 0, -0.1] };
const FOX_ANIMS = {
  // right claw, rising from the hip across the body
  slash1: { dur: 0.32, keys: [
    [0, { armR: [0.35, 0, -0.75], foreR: [-0.9, 0, 0], armL: [-0.5, 0, 0.2], foreL: [-0.8, 0, 0], chest: [0.1, 0.65, 0], spine: [0.05, 0.25, 0], head: [-0.05, -0.75, 0], rootRX: 0.08, rootY: -0.05, tails: [0.25, -0.1] }],
    [0.3, { ...LOWL, armR: [-1.75, 0, 0.55], foreR: [-0.25, 0, 0], handR: [-0.3, 0, 0], armL: [0.6, 0, 0.45], foreL: [-0.7, 0, 0], chest: [0.12, -0.65, 0], spine: [0.08, -0.25, 0], head: [-0.2, 0.75, 0], rootRX: 0.2, rootY: -0.1, tails: [-0.1, 0.25] }],
    [0.6, { ...LOWL, armR: [-1.95, 0, 0.75], foreR: [-0.5, 0, 0], armL: [0.55, 0, 0.45], foreL: [-0.8, 0, 0], chest: [0.1, -0.7, 0], spine: [0.06, -0.28, 0], head: [-0.2, 0.8, 0], rootRX: 0.17, rootY: -0.1, tails: [0.0, 0.3] }],
    [1, { armR: [-1.2, 0, 0.4], foreR: [-0.7, 0, 0], armL: [0.3, 0, 0.35], foreL: [-0.8, 0, 0], chest: [0.08, -0.4, 0], head: [-0.1, 0.4, 0], rootRX: 0.1, rootY: -0.05 }]] },
  // left claw, straight after it
  slash2: { dur: 0.32, keys: [
    [0, { armL: [-0.6, 0, 0.9], foreL: [-0.9, 0, 0], armR: [-1.0, 0, 0.4], foreR: [-0.8, 0, 0], chest: [0.08, -0.65, 0], spine: [0.05, -0.25, 0], head: [-0.05, 0.75, 0], rootRX: 0.1, rootY: -0.05, tails: [0.2, 0.1] }],
    [0.3, { ...LOWR, armL: [-1.5, 0, -0.6], foreL: [-0.2, 0, 0], handL: [-0.3, 0, 0], armR: [0.6, 0, -0.45], foreR: [-0.7, 0, 0], chest: [0.15, 0.7, 0], spine: [0.08, 0.25, 0], head: [-0.22, -0.8, 0], rootRX: 0.22, rootY: -0.1, tails: [-0.1, -0.2] }],
    [0.6, { ...LOWR, armL: [-1.1, 0, -0.7], foreL: [-0.45, 0, 0], armR: [0.55, 0, -0.45], foreR: [-0.8, 0, 0], chest: [0.15, 0.72, 0], spine: [0.08, 0.28, 0], head: [-0.22, -0.85, 0], rootRX: 0.19, rootY: -0.1, tails: [0.05, -0.25] }],
    [1, { armL: [-0.8, 0, -0.3], foreL: [-0.7, 0, 0], armR: [0.3, 0, -0.35], foreR: [-0.8, 0, 0], chest: [0.08, 0.4, 0], head: [-0.1, -0.4, 0], rootRX: 0.1, rootY: -0.05 }]] },
  // leaps, then both claws come down and all nine tails whip forward over the shoulders
  slash3: { dur: 0.5, keys: [
    [0, { armR: [-2.3, 0, -0.35], armL: [-2.3, 0, 0.35], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.25, 0, 0], spine: [-0.12, 0, 0], head: [0.1, 0, 0], rootY: 0.05, thighL: [-0.7, 0, 0.1], shinL: [1.1, 0, 0], thighR: [-0.2, 0, -0.1], shinR: [0.8, 0, 0], tails: [0.5, 0.3] }],
    [0.28, { armR: [-2.65, 0, -0.35], armL: [-2.65, 0, 0.35], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], chest: [-0.38, 0, 0], spine: [-0.18, 0, 0], head: [0.15, 0, 0], rootY: 0.34, thighL: [-1.0, 0, 0.12], shinL: [1.5, 0, 0], thighR: [-0.4, 0, -0.12], shinR: [1.2, 0, 0], footL: [0.4, 0, 0], footR: [0.5, 0, 0], tails: [0.75, 0.4] }],
    [0.48, { ...LOWL, armR: [-0.95, 0, 0.12], armL: [-0.95, 0, -0.12], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], chest: [0.38, 0, 0], spine: [0.25, 0, 0], head: [-0.5, 0, 0], rootRX: 0.28, rootY: -0.14, tails: [-1.0, 0.45] }],
    [0.7, { ...LOWL, armR: [-0.8, 0, 0.1], armL: [-0.8, 0, -0.1], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], chest: [0.33, 0, 0], spine: [0.2, 0, 0], head: [-0.42, 0, 0], rootRX: 0.24, rootY: -0.14, tails: [-0.75, 0.2] }],
    [1, { armR: [-0.4, 0, 0], armL: [-0.4, 0, 0], chest: [0.12, 0, 0], rootRX: 0.08, rootY: -0.05, tails: [0, 0] }]] },
  // a low, straight rush with the tails streaming behind
  dash: { dur: 0.4, keys: [
    [0, { ...LOWL, rootRX: 0.45, rootY: -0.12, chest: [0.2, 0, 0], spine: [0.1, 0, 0], head: [-0.75, 0, 0], armR: [0.9, 0, -0.3], armL: [0.9, 0, 0.3], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], tails: [0.9, 0.1] }],
    [0.6, { ...LOWR, rootRX: 0.5, rootY: -0.12, chest: [0.22, 0, 0], spine: [0.1, 0, 0], head: [-0.8, 0, 0], armR: [1.0, 0, -0.35], armL: [1.0, 0, 0.35], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], tails: [1.15, 0.05] }],
    [1, { ...LOWL, rootRX: 0.25, rootY: -0.1, chest: [0.12, 0, 0], head: [-0.4, 0, 0], armR: [-1.4, 0, 0.2], foreR: [-0.3, 0, 0], armL: [0.7, 0, 0.3], tails: [0.4, 0.1] }]] },
  // special: spins with the nine tails spread like blades
  spin: { dur: 2.2, keys: [
    [0, { rootRY: 0, rootY: -0.06, armR: [-0.5, 0, -1.0], armL: [-0.5, 0, 1.0], foreR: [-0.4, 0, 0], foreL: [-0.4, 0, 0], chest: [0.1, 0, 0], tails: [0, 0], thighL: [-0.5, 0, 0.2], shinL: [0.8, 0, 0], thighR: [0, 0, -0.2], shinR: [0.4, 0, 0] }],
    [0.12, { rootRY: 5.28, rootY: 0.1, armR: [-0.35, 0, -1.25], armL: [-0.35, 0, 1.25], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], chest: [0.08, 0, 0], tails: [0.2, -0.35], thighL: [-0.7, 0, 0.12], shinL: [1.2, 0, 0], thighR: [0.05, 0, -0.08], shinR: [0.25, 0, 0], footR: [0.5, 0, 0] }],
    [0.88, { rootRY: 38.7, rootY: 0.1, armR: [-0.35, 0, -1.25], armL: [-0.35, 0, 1.25], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], chest: [0.08, 0, 0], tails: [0.2, -0.35], thighL: [-0.7, 0, 0.12], shinL: [1.2, 0, 0], thighR: [0.05, 0, -0.08], shinR: [0.25, 0, 0], footR: [0.5, 0, 0] }],
    [1, { rootRY: 43.98, ...LOWL, rootY: -0.12, armR: [0.3, 0, -0.7], armL: [-1.0, 0, 0.3], foreR: [-0.5, 0, 0], foreL: [-0.5, 0, 0], rootRX: 0.12, tails: [-0.2, 0.3] }]] },
  // sidesteps like smoke instead of rolling: sinks low, the tails close around the body
  roll: { dur: 0.42, keys: [
    [0, { ...LOWL, rootRX: 0.3, rootY: -0.12, rootRY: 0, head: [-0.45, 0, 0], armR: [0.4, 0, -0.2], armL: [-0.8, 0, -0.2], foreL: [-1.0, 0, 0], tails: [0.4, -0.2] }],
    [0.5, { ...LOWR, rootRX: 0.42, rootY: -0.17, rootRY: 3.4, chest: [0.25, 0, 0], head: [-0.4, 0, 0], armR: [-0.7, 0, 0.3], armL: [-0.7, 0, -0.3], foreR: [-1.2, 0, 0], foreL: [-1.2, 0, 0], tails: [-0.9, -0.1] }],
    [1, { rootRY: 6.2832, rootY: -0.06, rootRX: 0.1, tails: [0.2, 0] }]] },
  hit: { dur: 0.3, keys: [
    [0, { chest: [-0.35, 0.2, 0], spine: [-0.15, 0, 0], head: [-0.3, -0.25, 0.1], armL: [-0.5, 0, 0.6], armR: [-0.5, 0, -0.6], rootRX: -0.16, tails: [-0.4, 0.2] }], [1, {}]] },
  stun: { dur: 1.2, loop: true, keys: [
    [0, { chest: [0.3, 0, 0.08], spine: [0.15, 0, 0], head: [0.35, 0, 0.18], armL: [-0.2, 0, 0.05], armR: [-0.2, 0, -0.05], rootY: -0.08, tails: [0.1, -0.6] }],
    [0.5, { chest: [0.32, 0, -0.08], spine: [0.15, 0, 0], head: [0.38, 0, -0.18], armL: [-0.2, 0, 0.05], armR: [-0.2, 0, -0.05], rootY: -0.1, tails: [0.1, -0.65] }],
    [1, { chest: [0.3, 0, 0.08], spine: [0.15, 0, 0], head: [0.35, 0, 0.18], armL: [-0.2, 0, 0.05], armR: [-0.2, 0, -0.05], rootY: -0.08, tails: [0.1, -0.6] }]] },
  down: { dur: 0.7, hold: true, keys: [
    [0, { rootRX: 0.1, chest: [0.2, 0, 0] }],
    [1, { thighL: [-1.35, 0, 0.2], shinL: [2.2, 0, 0], footL: [0.5, 0, 0], thighR: [-1.2, 0, -0.2], shinR: [2.25, 0, 0], footR: [0.6, 0, 0], rootY: -0.36, chest: [0.55, 0, 0], spine: [0.35, 0, 0], head: [0.35, 0, 0], armL: [-0.75, 0, 0.1], armR: [-0.75, 0, -0.1], tails: [0.1, -0.8] }]] },
  victory: { dur: 1.6, loop: true, keys: [
    [0, { armR: [-1.0, 0, 0.35], foreR: [-1.9, 0, 0], armL: [0.1, 0, 0.25], foreL: [-0.5, 0, 0], chest: [-0.1, -0.15, 0], head: [-0.12, 0.2, 0.06], tails: [-0.15, 0.25] }],
    [0.5, { armR: [-1.08, 0, 0.35], foreR: [-1.95, 0, 0], armL: [0.1, 0, 0.28], foreL: [-0.5, 0, 0], chest: [-0.14, -0.15, 0], head: [-0.18, 0.2, 0.06], rootY: 0.015, tails: [-0.05, 0.4] }],
    [1, { armR: [-1.0, 0, 0.35], foreR: [-1.9, 0, 0], armL: [0.1, 0, 0.25], foreL: [-0.5, 0, 0], chest: [-0.1, -0.15, 0], head: [-0.12, 0.2, 0.06], tails: [-0.15, 0.25] }]] },
};
// river kappa healer: short steps, a big head and a heavy shell; the box, the flask and the sash swing from the belt
const KAPPA = {
  P: { thigh: 0.167, shin: 0.163, foot: [0.12, 0.08, 0.2], torso: 0.36, neck: 0.05, headR: 0.3, handR: 0.07, upper: 0.21, fore: 0.189, shoulderW: 0.2, bodyW: 0.2, bodyD: 0.18 },
  scale: 1, height: 1.42, outline: 0.009, lean: 0.04,
  gait: { stride: 1.7, cadence: 1.12, bounce: 1.35, waddle: 0.1, arm: 0.8, sway: 1.2 },
  idle: { weight: 0.35, knee: 0.1, wide: 0.0, head: [0.03, 0.05, 0.09], chest: [0.03, 0, 0], armR: [-0.35, 0, 0.12], foreR: [-0.75, 0, 0.1], armL: [-0.12, 0, -0.1], foreL: [-0.35, 0, 0] },
  clips: { idle: { dur: 3.2, loop: true, blend: 0.8 }, walk: { speed: 1.5, gait: true, loop: true }, run: { speed: 6.0, gait: true, loop: true }, cast: { action: 'cast' }, pray: { action: 'pray' }, roll: { action: 'roll' }, hit: { action: 'hit' }, victory: { setLoop: 'victory' }, stun: { setLoop: 'stun' }, down: { action: 'down' } },
  soft: { chains: [
    { bones: ['box'], stiff: 62, damp: 4.6, gain: 0.8, drag: 0.02, limit: 0.42, wave: { pitch: 0.012, side: 0.02, speed: 1.5 } },
    { bones: ['flask'], stiff: 74, damp: 4.4, gain: 0.9, drag: 0.02, limit: 0.42, wave: { pitch: 0.015, side: 0.025, speed: 1.9, phase: 1.3 } },
    { bones: ['sash'], stiff: 50, damp: 4.2, gain: 1, drag: 0.03, limit: 0.6, wave: { pitch: 0.02, side: 0.04, speed: 1.7, phase: 2.2 } },
    { bones: ['hairL'], stiff: 80, damp: 6, gain: 0.7, drag: 0.035, limit: 0.35, wave: { pitch: 0.03, side: 0.03, speed: 1.4 } },
    { bones: ['hairR'], stiff: 72, damp: 6, gain: 0.7, drag: 0.035, limit: 0.35, wave: { pitch: 0.035, side: 0.04, speed: 1.3, phase: 1 } },
    { bones: ['hemL'], stiff: 90, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemR'], stiff: 90, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemB'], stiff: 70, damp: 6, gain: 0.8, drag: 0.04, limit: 0.4 } ] },
};
const KAPPA_ANIMS = {
  // lifts water from the dish with the right hand and flicks it at the target
  cast: { dur: 0.42, keys: [
    [0, { armR: [-1.6, 0, -0.55], foreR: [-1.45, 0, 0], armL: [-0.5, 0, 0.1], foreL: [-0.9, 0, 0], chest: [-0.08, 0.4, 0], spine: [-0.04, 0.15, 0], head: [-0.05, -0.4, 0.05], rootRX: -0.05, rootY: 0.01 }],
    [0.34, { armR: [-1.5, 0, 0.32], foreR: [-0.08, 0, 0], handR: [-0.45, 0, 0], armL: [0.45, 0, 0.3], foreL: [-0.7, 0, 0], chest: [0.1, -0.45, 0], spine: [0.06, -0.2, 0], head: [-0.12, 0.5, -0.05], rootRX: 0.14, rootY: 0.05, thighL: [-0.55, 0, 0.06], shinL: [0.5, 0, 0], thighR: [0.35, 0, -0.06], shinR: [0.35, 0, 0] }],
    [0.62, { armR: [-1.35, 0, 0.3], foreR: [-0.2, 0, 0], handR: [0.25, 0, 0], armL: [0.35, 0, 0.3], foreL: [-0.7, 0, 0], chest: [0.08, -0.35, 0], spine: [0.04, -0.15, 0], head: [-0.1, 0.4, -0.04], rootRX: 0.1, rootY: -0.02, thighL: [-0.4, 0, 0.06], shinL: [0.45, 0, 0], thighR: [0.2, 0, -0.05], shinR: [0.25, 0, 0] }],
    [1, { armR: [-0.6, 0, 0.15], foreR: [-0.6, 0, 0], chest: [0.03, -0.1, 0], rootRX: 0.03 }]] },
  // bows with the palms together, then throws both arms open while the dish shines
  pray: { dur: 1.0, keys: [
    [0, { armR: [-1.05, 0, 0.55], armL: [-1.05, 0, -0.55], foreR: [-0.95, 0, 0.35], foreL: [-0.95, 0, -0.35], head: [0.2, 0, 0], chest: [0.1, 0, 0], rootY: -0.03, thighL: [-0.3, 0, 0.05], thighR: [-0.3, 0, -0.05], shinL: [0.5, 0, 0], shinR: [0.5, 0, 0], footL: [-0.2, 0, 0], footR: [-0.2, 0, 0] }],
    [0.3, { armR: [-1.15, 0, 0.6], armL: [-1.15, 0, -0.6], foreR: [-1.05, 0, 0.35], foreL: [-1.05, 0, -0.35], head: [0.3, 0, 0], chest: [0.16, 0, 0], spine: [0.08, 0, 0], rootY: -0.045, thighL: [-0.42, 0, 0.06], thighR: [-0.42, 0, -0.06], shinL: [0.72, 0, 0], shinR: [0.72, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }],
    [0.52, { armR: [-1.95, 0, -0.95], armL: [-1.95, 0, 0.95], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], head: [-0.22, 0, 0], chest: [-0.14, 0, 0], spine: [-0.08, 0, 0], rootY: 0.2, rootRX: -0.05, thighL: [-0.35, 0, 0.15], thighR: [0.15, 0, -0.15], shinL: [0.8, 0, 0], shinR: [0.5, 0, 0], footL: [0.35, 0, 0], footR: [0.4, 0, 0] }],
    [0.8, { armR: [-1.8, 0, -1.0], armL: [-1.8, 0, 1.0], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], head: [-0.18, 0, 0.06], chest: [-0.1, 0, 0], rootY: 0.02 }],
    [1, { armR: [-1.2, 0, -0.6], armL: [-1.2, 0, 0.6], foreR: [-0.3, 0, 0], foreL: [-0.3, 0, 0], head: [-0.08, 0, 0.04], rootY: 0 }]] },
  // pulls the arms and legs in and tumbles over the shell
  roll: { dur: 0.42, keys: [
    [0, { rootRX: 0, rootY: 0.04, thighL: [-1.4, 0, 0.1], thighR: [-1.4, 0, -0.1], shinL: [1.7, 0, 0], shinR: [1.7, 0, 0], armL: [-0.9, 0, -0.4], armR: [-0.9, 0, 0.4], foreL: [-1.4, 0, 0], foreR: [-1.4, 0, 0], chest: [0.35, 0, 0], head: [0.3, 0, 0] }],
    [0.8, { rootRX: 6.2832, rootY: 0.12, thighL: [-1.4, 0, 0.1], thighR: [-1.4, 0, -0.1], shinL: [1.7, 0, 0], shinR: [1.7, 0, 0], armL: [-0.9, 0, -0.4], armR: [-0.9, 0, 0.4], foreL: [-1.4, 0, 0], foreR: [-1.4, 0, 0], chest: [0.35, 0, 0], head: [0.3, 0, 0] }],
    [1, { rootRX: 6.2832, rootY: -0.03, thighL: [-0.4, 0, 0.06], thighR: [-0.4, 0, -0.06], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }]] },
  hit: { dur: 0.3, keys: [
    [0, { chest: [-0.2, 0.15, 0], spine: [-0.12, 0, 0], head: [-0.2, -0.2, 0.18], armL: [-0.9, 0, 0.5], armR: [-0.9, 0, -0.5], foreL: [-0.6, 0, 0], foreR: [-0.6, 0, 0], rootRX: -0.18, rootY: 0.03 }], [1, {}]] },
  stun: { dur: 1.2, loop: true, keys: [
    [0, { chest: [0.14, 0, 0.08], head: [0.12, 0, 0.24], armL: [-0.1, 0, -0.1], armR: [-0.1, 0, 0.1], rootY: -0.03, rootRZ: 0.04 }],
    [0.5, { chest: [0.14, 0, -0.08], head: [0.12, 0, -0.24], armL: [-0.1, 0, -0.1], armR: [-0.1, 0, 0.1], rootY: -0.04, rootRZ: -0.04 }],
    [1, { chest: [0.14, 0, 0.08], head: [0.12, 0, 0.24], armL: [-0.1, 0, -0.1], armR: [-0.1, 0, 0.1], rootY: -0.03, rootRZ: 0.04 }]] },
  // tips forward and lies flat under the shell, arms and legs out
  down: { dur: 0.6, hold: true, keys: [
    [0, { rootRX: 0.15, armL: [-0.8, 0, 0.5], armR: [-0.8, 0, -0.5] }],
    [0.7, { rootRX: 1.42, rootY: 0.02, armL: [-1.5, 0, 0.9], armR: [-1.5, 0, -0.9], head: [-0.42, 0.1, 0], chest: [-0.06, 0, 0], thighL: [0.12, 0, 0.3], thighR: [0.12, 0, -0.3], footL: [0.6, 0, 0], footR: [0.6, 0, 0] }],
    [1, { rootRX: 1.42, rootY: 0, armL: [-1.45, 0, 1.0], armR: [-1.45, 0, -1.0], head: [-0.38, 0.12, 0.05], chest: [-0.06, 0, 0], thighL: [0.1, 0, 0.32], thighR: [0.1, 0, -0.32], footL: [0.7, 0, 0], footR: [0.7, 0, 0] }]] },
  victory: { dur: 1.1, loop: true, keys: [
    [0, { armR: [-1.7, 0, -0.7], foreR: [-0.5, 0, 0], armL: [-1.7, 0, 0.7], foreL: [-0.5, 0, 0], head: [-0.05, 0, 0.12], rootY: -0.04, thighL: [-0.4, 0, 0.05], thighR: [-0.4, 0, -0.05], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }],
    [0.45, { armR: [-2.05, 0, -0.85], foreR: [-0.2, 0, 0], armL: [-2.05, 0, 0.85], foreL: [-0.2, 0, 0], head: [-0.16, 0, -0.1], rootY: 0.16, thighL: [-0.1, 0, 0.18], thighR: [-0.1, 0, -0.18], shinL: [0.4, 0, 0], shinR: [0.4, 0, 0], footL: [0.35, 0, 0], footR: [0.35, 0, 0] }],
    [1, { armR: [-1.7, 0, -0.7], foreR: [-0.5, 0, 0], armL: [-1.7, 0, 0.7], foreL: [-0.5, 0, 0], head: [-0.05, 0, 0.12], rootY: -0.04, thighL: [-0.4, 0, 0.05], thighR: [-0.4, 0, -0.05], shinL: [0.7, 0, 0], shinR: [0.7, 0, 0], footL: [-0.3, 0, 0], footR: [-0.3, 0, 0] }]] },
};
// young tengu on high clogs: light, showy, every shot is a swing of the feather fan in the right hand.
// The model's own rest pose already has the elbows bent and the hands raised, so the forearms need little extra bend.
const TENGU = {
  P: { thigh: 0.227, shin: 0.241, foot: [0.11, 0.2, 0.2], torso: 0.5, neck: 0.05, headR: 0.22, handR: 0.08, upper: 0.165, fore: 0.165, shoulderW: 0.2, bodyW: 0.2, bodyD: 0.18 },
  scale: 1, height: 1.72, outline: 0.008, lean: 0.05,
  gait: { stride: 1.7, cadence: 0.95, bounce: 1.15, sway: 1.1, arm: 0.45 },
  idle: { weight: 0.6, knee: 0.15, wide: 0.02, head: [-0.04, 0.12, 0.05], chest: [-0.04, -0.1, 0], armR: [0.08, 0, 0.06], foreR: [-0.1, 0, 0], armL: [0.2, 0, -0.12], foreL: [0.1, 0, 0] },
  clips: { idle: { dur: 3.4, loop: true, blend: 0.8 }, walk: { speed: 1.7, gait: true, loop: true }, run: { speed: 6.2, gait: true, loop: true }, shoot: { action: 'shoot' }, bigshot: { action: 'bigshot' }, pray: { action: 'pray' }, roll: { action: 'roll' }, hit: { action: 'hit' }, victory: { setLoop: 'victory' }, stun: { setLoop: 'stun' }, down: { action: 'down' } },
  soft: { chains: [
    { bones: ['pony1', 'pony2', 'pony3', 'pony4'], dir: [0.95, 0.3], stiff: 52, damp: 5.6, gain: 0.7, drag: 0.07, limit: 0.5, wave: { pitch: 0.045, side: 0.05, speed: 1.5, lag: 0.8 } },
    { bones: ['cord1', 'cord2'], level: 0.6, stiff: 58, damp: 4.6, gain: 0.8, drag: 0.05, limit: 0.6, wave: { pitch: 0.03, side: 0.03, speed: 1.8, phase: 1 } },
    { bones: ['hairB1', 'hairB2', 'hairB3'], level: 0.55, stiff: 62, damp: 6, gain: 0.7, drag: 0.07, limit: 0.5, wave: { pitch: 0.03, side: 0.03, speed: 1.4, phase: 2 } },
    { bones: ['slvL1', 'slvL2'], level: 0.8, stiff: 60, damp: 5.4, gain: 0.9, drag: 0.06, limit: 0.6, wave: { pitch: 0.03, side: 0.02, speed: 1.6 } },
    { bones: ['slvR1', 'slvR2'], level: 0.8, stiff: 57, damp: 5.4, gain: 0.9, drag: 0.06, limit: 0.6, wave: { pitch: 0.03, side: 0.02, speed: 1.5, phase: 1.4 } },
    { bones: ['stole1', 'stole2'], level: 0.4, stiff: 72, damp: 6, gain: 0.7, drag: 0.02, limit: 0.4, wave: { pitch: 0.015, side: 0.02, speed: 1.4 } },
    { bones: ['stoB'], stiff: 66, damp: 6, gain: 0.8, drag: 0.08, limit: 0.5, wave: { pitch: 0.03, speed: 1.5 } },
    { bones: ['tas1', 'tas2'], level: 0.7, stiff: 50, damp: 4.2, gain: 1, drag: 0.03, limit: 0.6, wave: { pitch: 0.02, side: 0.04, speed: 1.8, phase: 0.6 } },
    { bones: ['bell'], level: 0.8, stiff: 80, damp: 3.8, gain: 1.1, drag: 0.02, limit: 0.5, wave: { side: 0.03, speed: 2.1 } },
    { bones: ['fanT'], level: 0.9, stiff: 55, damp: 4, gain: 1, drag: 0.05, limit: 0.7, wave: { side: 0.05, speed: 1.9 } },
    { bones: ['fan'], dir: [-0.15, 1], stiff: 130, damp: 7, gain: 0.8, drag: 0.03, limit: 0.35 },
    { bones: ['hemL'], stiff: 85, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemR'], stiff: 85, damp: 7, gain: 0.7, drag: 0.03, limit: 0.35 }, { bones: ['hemB'], stiff: 64, damp: 6, gain: 0.8, drag: 0.05, limit: 0.45, wave: { pitch: 0.02, speed: 1.4 } } ] },
};
const TENGU_ANIMS = {
  // one flick of the fan from the outside across the body; a feather leaves it at 0.3
  shoot: { dur: 0.26, keys: [
    [0, { armR: [-0.45, -0.9, -0.8], foreR: [0, 0, 0], handR: [-0.2, 0, -0.6], armL: [0.3, 0, 0.15], chest: [-0.02, 0.5, 0], spine: [0, 0.15, 0], head: [0, -0.55, 0], rootRX: 0.02 }],
    [0.32, { armR: [-0.7, 0.6, 0.3], foreR: [0.35, 0, 0], handR: [0.75, 0, 0.35], armL: [0.45, 0, 0.3], chest: [0.08, -0.45, 0], spine: [0.04, -0.15, 0], head: [-0.06, 0.5, 0], rootRX: 0.1, thighL: [-0.45, 0, 0.05], shinL: [0.45, 0, 0], thighR: [0.25, 0, -0.05], shinR: [0.25, 0, 0] }],
    [1, { armR: [-0.55, 0.55, 0.4], foreR: [0.2, 0, 0], handR: [0.5, 0, 0.3], armL: [0.35, 0, 0.25], chest: [0.05, -0.4, 0], spine: [0.03, -0.1, 0], head: [-0.04, 0.42, 0], rootRX: 0.06, thighL: [-0.3, 0, 0.05], shinL: [0.35, 0, 0], thighR: [0.15, 0, -0.05], shinR: [0.2, 0, 0] }]] },
  // lifts the fan high behind the head, then cuts straight down with a long step; the gust leaves at 0.59
  bigshot: { dur: 0.6, keys: [
    [0, { armR: [-1.3, 0, -0.5], foreR: [-0.2, 0, 0], armL: [-0.5, 0, 0.1], chest: [-0.1, 0.35, 0], head: [-0.05, -0.35, 0], rootY: -0.03, thighL: [-0.3, 0, 0.05], shinL: [0.5, 0, 0], thighR: [-0.2, 0, -0.05], shinR: [0.5, 0, 0], footL: [-0.2, 0, 0], footR: [-0.3, 0, 0] }],
    [0.4, { armR: [-2.0, 0, -0.45], foreR: [0.35, 0, 0], handR: [0.1, 0, 0], armL: [-0.75, 0, 0.0], foreL: [0.3, 0, 0], chest: [-0.28, 0.5, 0], spine: [-0.12, 0.2, 0], head: [0.05, -0.6, 0], rootRX: -0.12, rootY: 0.1, thighL: [-0.95, 0, 0.05], shinL: [1.1, 0, 0], thighR: [0.12, 0, -0.05], shinR: [0.12, 0, 0] }],
    [0.6, { armR: [-0.35, 0.2, 0.3], foreR: [0.45, 0, 0], handR: [0.5, 0, 0], armL: [0.7, 0, 0.35], chest: [0.3, -0.45, 0], spine: [0.18, -0.2, 0], head: [-0.35, 0.55, 0], rootRX: 0.25, rootY: -0.07, thighL: [-0.85, 0, 0.08], shinL: [0.75, 0, 0], footL: [-0.15, 0, 0], thighR: [0.5, 0, -0.08], shinR: [0.35, 0, 0], footR: [-0.25, 0, 0] }],
    [0.8, { armR: [-0.2, 0.2, 0.3], foreR: [0.35, 0, 0], handR: [0.3, 0, 0], armL: [0.6, 0, 0.35], chest: [0.24, -0.42, 0], spine: [0.14, -0.18, 0], head: [-0.3, 0.5, 0], rootRX: 0.2, rootY: -0.07, thighL: [-0.75, 0, 0.08], shinL: [0.75, 0, 0], footL: [-0.15, 0, 0], thighR: [0.42, 0, -0.08], shinR: [0.4, 0, 0], footR: [-0.25, 0, 0] }],
    [1, { armR: [-0.1, 0, 0.1], chest: [0.06, -0.12, 0], head: [-0.06, 0.15, 0], rootRX: 0.05, rootY: -0.02 }]] },
  // special: turns once on one clog and throws the fan up to the sky
  pray: { dur: 1.0, keys: [
    [0, { rootRY: 0, armR: [-0.3, 0, -0.7], armL: [-0.2, 0, 0.7], chest: [0.05, 0.3, 0], rootY: -0.05, thighL: [-0.4, 0, 0.08], shinL: [0.7, 0, 0], footL: [-0.3, 0, 0], thighR: [-0.3, 0, -0.08], shinR: [0.65, 0, 0], footR: [-0.3, 0, 0] }],
    [0.32, { rootRY: 6.2832, armR: [-1.95, 0, -0.35], foreR: [0.75, 0, 0], handR: [0.5, 0, 0], armL: [0.1, 0, 0.6], foreL: [0.3, 0, 0], chest: [-0.2, 0.1, 0], spine: [-0.1, 0, 0], head: [-0.25, 0.1, 0], rootY: 0.2, thighL: [-0.9, 0, 0.1], shinL: [1.3, 0, 0], thighR: [0.05, 0, -0.03], shinR: [0.1, 0, 0], footR: [0.25, 0, 0] }],
    [0.6, { rootRY: 6.2832, armR: [-2.15, 0, -0.35], foreR: [0.8, 0, 0], handR: [0.85, 0, 0.15], armL: [0.1, 0, 0.6], foreL: [0.3, 0, 0], chest: [-0.2, 0.05, 0], spine: [-0.1, 0, 0], head: [-0.28, 0.05, 0], rootY: 0.05, thighL: [-0.6, 0, 0.1], shinL: [1.0, 0, 0], thighR: [0, 0, -0.03] }],
    [1, { rootRY: 6.2832, armR: [-1.6, 0, -0.35], foreR: [0.6, 0, 0], handR: [0.4, 0, 0], armL: [0.1, 0, 0.45], chest: [-0.1, 0, 0], head: [-0.15, 0, 0], rootY: 0 }]] },
  // a flat, quick turn on the clogs instead of a tumble; the sleeves and the hair fly out
  roll: { dur: 0.42, keys: [
    [0, { rootRY: 0, rootRX: 0.3, rootY: -0.06, chest: [0.2, 0.2, 0], head: [-0.35, 0, 0], armR: [-0.3, 0, 0.3], armL: [-0.3, 0, -0.3], thighL: [-0.7, 0, 0.08], shinL: [0.9, 0, 0], thighR: [0.3, 0, -0.08], shinR: [0.5, 0, 0] }],
    [0.5, { rootRY: 3.4, rootRX: 0.32, rootY: 0.12, chest: [0.25, 0, 0], head: [-0.3, 0, 0], armR: [-0.5, 0, 0.35], armL: [-0.5, 0, -0.35], thighL: [-0.8, 0, 0.05], shinL: [1.4, 0, 0], thighR: [-0.5, 0, -0.05], shinR: [1.3, 0, 0] }],
    [1, { rootRY: 6.2832, rootRX: 0.08, rootY: -0.05, thighL: [-0.4, 0, 0.06], shinL: [0.65, 0, 0], footL: [-0.25, 0, 0], thighR: [-0.25, 0, -0.06], shinR: [0.6, 0, 0], footR: [-0.35, 0, 0] }]] },
  hit: { dur: 0.3, keys: [
    [0, { chest: [-0.3, 0.2, 0], spine: [-0.12, 0, 0], head: [-0.25, -0.2, 0.12], armL: [-0.5, 0, 0.5], armR: [-0.4, 0, -0.5], rootRX: -0.15, thighR: [0.2, 0, -0.05] }], [1, {}]] },
  stun: { dur: 1.2, loop: true, keys: [
    [0, { chest: [0.25, 0, 0.08], head: [0.25, 0, 0.2], armL: [0.45, 0, -0.1], armR: [0.45, 0, 0.1], foreL: [0.6, 0, 0], foreR: [0.6, 0, 0], rootY: -0.04, rootRZ: 0.05 }],
    [0.5, { chest: [0.27, 0, -0.08], head: [0.28, 0, -0.2], armL: [0.45, 0, -0.1], armR: [0.45, 0, 0.1], foreL: [0.6, 0, 0], foreR: [0.6, 0, 0], rootY: -0.05, rootRZ: -0.05 }],
    [1, { chest: [0.25, 0, 0.08], head: [0.25, 0, 0.2], armL: [0.45, 0, -0.1], armR: [0.45, 0, 0.1], foreL: [0.6, 0, 0], foreR: [0.6, 0, 0], rootY: -0.04, rootRZ: 0.05 }]] },
  // drops onto one knee and hangs over the fan
  down: { dur: 0.65, hold: true, keys: [
    [0, { chest: [0.2, 0, 0], rootRX: 0.05 }],
    [1, { rootY: -0.24, rootRX: 0.12, thighL: [-1.55, 0, 0.15], shinL: [1.4, 0, 0], footL: [0.05, 0, 0], thighR: [0.0, 0, -0.12], shinR: [1.7, 0, 0], footR: [0.35, 0, 0], chest: [0.5, 0, 0.05], spine: [0.3, 0, 0], head: [0.3, 0.1, 0.1], armR: [0.0, 0, 0.0], foreR: [0.7, 0, 0], armL: [-0.1, 0, 0], foreL: [0.7, 0, 0] }]] },
  // fans himself, chin up, the free hand open
  victory: { dur: 0.9, loop: true, keys: [
    [0, { armR: [-0.55, 0.1, 0.2], foreR: [-0.3, 0, 0], handR: [-0.2, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.12, -0.12, 0], head: [-0.16, 0.12, 0.06] }],
    [0.25, { armR: [-0.5, 0.1, 0.25], foreR: [-0.15, 0, 0], handR: [0.3, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.13, -0.12, 0], head: [-0.18, 0.12, 0.05], rootY: 0.01 }],
    [0.5, { armR: [-0.55, 0.1, 0.2], foreR: [-0.3, 0, 0], handR: [-0.2, 0, 0.1], armL: [0.08, 0, 0.38], foreL: [0.1, 0, 0], chest: [-0.14, -0.12, 0], head: [-0.2, 0.12, 0.04] }],
    [0.75, { armR: [-0.5, 0.1, 0.25], foreR: [-0.15, 0, 0], handR: [0.3, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.13, -0.12, 0], head: [-0.18, 0.12, 0.05], rootY: 0.01 }],
    [1, { armR: [-0.55, 0.1, 0.2], foreR: [-0.3, 0, 0], handR: [-0.2, 0, 0.1], armL: [0.1, 0, 0.35], foreL: [0.1, 0, 0], chest: [-0.12, -0.12, 0], head: [-0.16, 0.12, 0.06] }]] },
};
// red oni boss: slow and heavy, wide stance; sumo stamps, rope-belt charge and two-fisted blows. The mane and the tiger skin swing late.
const ONI = {
  P: { thigh: 0.284, shin: 0.253, foot: [0.2, 0.11, 0.3], torso: 0.55, neck: 0.08, headR: 0.2, handR: 0.14, upper: 0.38, fore: 0.24, shoulderW: 0.35, bodyW: 0.4, bodyD: 0.3 },
  scale: 2.7, height: 1.72, outline: 0.009, style: 'heavy',
  gait: { cadence: 0.78, bounce: 0.8, waddle: 0.09, arm: 0.7, sway: 1.5, heavy: 1 },
  idle: { wide: 0.12, knees: 0.32, head: [0.05, 0, 0], chest: [0.12, 0, 0], armR: [-0.12, 0, -0.14], foreR: [-0.35, 0, 0], armL: [-0.12, 0, 0.14], foreL: [-0.35, 0, 0] },
  clips: { idle: { dur: 3.3, loop: true, blend: 0.8 }, walk: { speed: 3.2, gait: true, loop: true }, run: { speed: 9, gait: true, loop: true }, windup: { setLoop: 'windup' }, sweep: { action: 'sweep' }, slam: { action: 'slam' }, stomp: { action: 'stomp' }, charge: { action: 'lunge' }, rock: { action: 'throw' }, roar: { action: 'roar' }, pray: { action: 'pray' }, hit: { action: 'hit' }, stun: { setLoop: 'stun' }, down: { action: 'down', tail: 0.4 } },
  soft: { chains: [
    { bones: ['mane1', 'mane2'], level: 0.45, stiff: 75, damp: 7, gain: 0.9, drag: 0.08, limit: 0.35, wave: { pitch: 0.025, side: 0.03, speed: 1.9 } },
    { bones: ['flap1', 'flap2'], level: 0.7, stiff: 60, damp: 6, gain: 1.2, drag: 0.02, limit: 0.6, wave: { pitch: 0.03, side: 0.04, speed: 1.7, phase: 1 } } ] },
};
const CROUCH = (k, w = 0.3) => ({ thighL: [-0.62 * k, 0, w], thighR: [-0.62 * k, 0, -w], shinL: [1.15 * k, 0, 0], shinR: [1.15 * k, 0, 0], footL: [-0.53 * k, 0, -w * 0.8], footR: [-0.53 * k, 0, w * 0.8], rootY: -0.085 * k - 0.02 });
const ONI_ANIMS = {
  windup: { dur: 1.0, loop: true, keys: [
    [0, { ...CROUCH(0.7), armR: [-2.2, 0, -0.5], armL: [-2.2, 0, 0.5], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.28, 0, 0], spine: [-0.12, 0, 0], head: [0.2, 0, 0] }],
    [0.5, { ...CROUCH(0.78), armR: [-2.32, 0, -0.55], armL: [-2.32, 0, 0.55], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [-0.34, 0, 0], spine: [-0.14, 0, 0], head: [0.24, 0, 0] }],
    [1, { ...CROUCH(0.7), armR: [-2.2, 0, -0.5], armL: [-2.2, 0, 0.5], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.28, 0, 0], spine: [-0.12, 0, 0], head: [0.2, 0, 0] }]] },
  // both fists down, the whole weight behind them
  slam: { dur: 0.6, keys: [
    [0, { armR: [-2.4, 0, -0.4], armL: [-2.4, 0, 0.4], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], chest: [-0.36, 0, 0], spine: [-0.16, 0, 0], rootY: 0.05 }],
    [0.35, { armR: [-2.6, 0, -0.35], armL: [-2.6, 0, 0.35], foreR: [-0.5, 0, 0], foreL: [-0.5, 0, 0], chest: [-0.42, 0, 0], spine: [-0.18, 0, 0], rootY: 0.13, thighL: [-0.4, 0, 0.15], shinL: [0.6, 0, 0] }],
    [0.58, { ...CROUCH(1), armR: [-0.95, 0, 0.12], armL: [-0.95, 0, -0.12], foreR: [-0.05, 0, 0], foreL: [-0.05, 0, 0], chest: [0.4, 0, 0], spine: [0.3, 0, 0], head: [-0.45, 0, 0], rootRX: 0.22 }],
    [0.75, { ...CROUCH(0.9), armR: [-0.85, 0, 0.1], armL: [-0.85, 0, -0.1], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], chest: [0.34, 0, 0], spine: [0.24, 0, 0], head: [-0.38, 0, 0], rootRX: 0.17 }],
    [1, { ...CROUCH(0.4), armR: [-0.4, 0, 0], armL: [-0.4, 0, 0], chest: [0.15, 0, 0] }]] },
  // backhand with the arm behind the armour
  sweep: { dur: 0.65, keys: [
    [0, { ...CROUCH(0.6), armR: [-1.1, 0, -0.9], foreR: [-0.7, 0, 0], chest: [0.05, 0.75, 0], spine: [0, 0.35, 0], head: [0, -0.7, 0], armL: [-0.3, 0, 0.5] }],
    [0.42, { ...CROUCH(0.75), armR: [-1.45, 0, 0.55], foreR: [-0.2, 0, 0], chest: [0.12, -0.85, 0], spine: [0.05, -0.4, 0], head: [-0.05, 0.85, 0], armL: [0.6, 0, 0.7], rootRX: 0.08 }],
    [0.65, { ...CROUCH(0.7), armR: [-1.25, 0, 0.6], foreR: [-0.4, 0, 0], chest: [0.1, -0.75, 0], spine: [0.05, -0.35, 0], head: [-0.05, 0.75, 0], armL: [0.45, 0, 0.6], rootRX: 0.06 }],
    [1, { ...CROUCH(0.4), armR: [-0.5, 0, 0], chest: [0.05, -0.2, 0], head: [0, 0.2, 0] }]] },
  // sumo stamp: one leg high to the side, then down
  stomp: { dur: 0.9, keys: [
    [0, { ...CROUCH(1, 0.42), armR: [-0.5, 0, -0.25], armL: [-0.5, 0, 0.25], foreR: [-0.6, 0, 0], foreL: [-0.6, 0, 0], chest: [0.15, 0, 0] }],
    [0.42, { thighL: [0.05, 0, 0.10], thighR: [-0.5, 0, -1.4], shinR: [0.3, 0, 0], footR: [0, 0, 0.6], rootRZ: 0.4, spine: [0, 0, -0.14], chest: [0, 0, -0.12], head: [0, 0, 0.1], armL: [-0.2, 0, 0.9], armR: [-0.3, 0, -0.7], rootY: 0.01 }],
    [0.58, { ...CROUCH(1.1, 0.42), armR: [-0.45, 0, -0.2], armL: [-0.45, 0, 0.2], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], chest: [0.25, 0, 0], spine: [0.1, 0, 0], head: [-0.2, 0, 0] }],
    [0.8, { ...CROUCH(0.95, 0.4), armR: [-0.4, 0, -0.2], armL: [-0.4, 0, 0.2], foreR: [-0.6, 0, 0], foreL: [-0.6, 0, 0], chest: [0.18, 0, 0] }],
    [1, { ...CROUCH(0.4) }]] },
  // shoulder charge, armour first
  lunge: { dur: 0.6, keys: [
    [0, { ...CROUCH(0.9, 0.15), chest: [0.25, 0.3, 0], spine: [0.12, 0.1, 0], armL: [-0.7, 0, 0.3], foreL: [-1.3, 0, 0], armR: [0.4, 0, -0.4], rootRX: 0.1, head: [-0.2, -0.3, 0] }],
    [0.4, { thighL: [-1.0, 0, 0.1], shinL: [0.8, 0, 0], thighR: [0.45, 0, -0.1], shinR: [0.35, 0, 0], chest: [0.3, -0.7, 0], spine: [0.2, -0.25, 0], armL: [-0.8, 0, 0.35], foreL: [-1.5, 0, 0], armR: [0.7, 0, -0.5], rootRX: 0.38, rootY: -0.05, head: [-0.55, 0.75, 0] }],
    [0.75, { thighL: [-0.8, 0, 0.1], shinL: [0.8, 0, 0], thighR: [0.35, 0, -0.1], shinR: [0.35, 0, 0], chest: [0.25, -0.6, 0], spine: [0.15, -0.2, 0], armL: [-0.7, 0, 0.35], foreL: [-1.4, 0, 0], armR: [0.5, 0, -0.5], rootRX: 0.3, rootY: -0.05, head: [-0.45, 0.65, 0] }],
    [1, { ...CROUCH(0.4), rootRX: 0.05 }]] },
  // tears a rock out of the ground and throws it
  throw: { dur: 0.6, keys: [
    [0, { ...CROUCH(0.8), armR: [-2.3, 0, -0.35], foreR: [-0.9, 0, 0], chest: [-0.2, 0.5, 0], spine: [-0.1, 0.2, 0], head: [0.1, -0.5, 0], armL: [-0.9, 0, 0.3] }],
    [0.4, { armR: [-1.35, 0, 0.1], foreR: [-0.1, 0, 0], chest: [0.3, -0.5, 0], spine: [0.15, -0.2, 0], head: [-0.25, 0.55, 0], armL: [0.5, 0, 0.5], rootRX: 0.22, thighL: [-0.7, 0, 0.1], shinL: [0.6, 0, 0], thighR: [0.3, 0, -0.1] }],
    [1, { ...CROUCH(0.4), armR: [-0.4, 0, 0] }]] },
  roar: { dur: 1.2, keys: [
    [0, { ...CROUCH(0.8), armR: [-0.5, 0, -0.1], armL: [-0.5, 0, 0.1], foreR: [-1.2, 0, 0], foreL: [-1.2, 0, 0], chest: [0.35, 0, 0], head: [0.25, 0, 0] }],
    [0.3, { ...CROUCH(0.6, 0.36), armR: [-0.35, 0, -1.0], armL: [-0.35, 0, 1.0], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [-0.32, 0, 0], spine: [-0.14, 0, 0], head: [-0.12, 0, 0], rootRX: -0.06 }],
    [0.45, { ...CROUCH(0.6, 0.36), armR: [-0.4, 0, -1.08], armL: [-0.4, 0, 1.08], foreR: [-1.1, 0, 0], foreL: [-1.1, 0, 0], chest: [-0.36, 0, 0.03], spine: [-0.14, 0, 0], head: [-0.18, 0.06, 0], rootRX: -0.06 }],
    [0.6, { ...CROUCH(0.6, 0.36), armR: [-0.35, 0, -1.0], armL: [-0.35, 0, 1.0], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [-0.33, 0, -0.03], spine: [-0.14, 0, 0], head: [-0.13, -0.06, 0], rootRX: -0.06 }],
    [0.8, { ...CROUCH(0.6, 0.36), armR: [-0.4, 0, -1.05], armL: [-0.4, 0, 1.05], foreR: [-1.1, 0, 0], foreL: [-1.1, 0, 0], chest: [-0.35, 0, 0.02], spine: [-0.14, 0, 0], head: [-0.17, 0.04, 0], rootRX: -0.06 }],
    [1, { ...CROUCH(0.4), armR: [-0.2, 0, -0.3], armL: [-0.2, 0, 0.3] }]] },
  // legs planted, both fists lifted, then held high while rocks or sparks come down
  pray: { dur: 1.0, keys: [
    [0, { ...CROUCH(0.9, 0.36), armR: [-0.7, 0, 0.1], armL: [-0.7, 0, -0.1], foreR: [-1.0, 0, 0], foreL: [-1.0, 0, 0], chest: [0.3, 0, 0], spine: [0.12, 0, 0], head: [0.1, 0, 0] }],
    [0.35, { ...CROUCH(0.5, 0.36), armR: [-2.5, 0, -0.55], armL: [-2.5, 0, 0.55], foreR: [-0.35, 0, 0], foreL: [-0.35, 0, 0], chest: [-0.3, 0, 0], spine: [-0.14, 0, 0], head: [-0.05, 0, 0] }],
    [0.8, { ...CROUCH(0.6, 0.36), armR: [-2.55, 0, -0.65], armL: [-2.55, 0, 0.65], foreR: [-0.45, 0, 0], foreL: [-0.45, 0, 0], chest: [-0.34, 0, 0], spine: [-0.14, 0, 0], head: [-0.1, 0, 0] }],
    [1, { ...CROUCH(0.45), armR: [-1.4, 0, -0.4], armL: [-1.4, 0, 0.4], foreR: [-0.6, 0, 0], foreL: [-0.6, 0, 0], chest: [-0.05, 0, 0] }]] },
  hit: { dur: 0.34, keys: [
    [0, { chest: [-0.16, 0.14, 0], spine: [-0.08, 0, 0.04], head: [-0.25, -0.15, 0.06], armL: [-0.25, 0, 0.35], armR: [-0.25, 0, -0.35], rootRX: -0.07 }], [0.5, { chest: [0.04, 0.05, 0], head: [0.08, -0.05, 0] }], [1, {}]] },
  // down on one knee, a fist on the ground
  stun: { dur: 1.6, loop: true, keys: [
    [0, { thighL: [-1.25, 0, 0.2], shinL: [1.3, 0, 0], footL: [-0.25, 0, 0], thighR: [0.05, 0, -0.15], shinR: [1.55, 0, 0], footR: [0.5, 0, 0], rootY: -0.215, chest: [0.42, 0, 0.05], spine: [0.24, 0, 0], head: [0.3, 0, 0.1], armR: [-0.75, 0, -0.05], armL: [-0.75, 0, 0.1], foreL: [-0.6, 0, 0], foreR: [0, 0, 0] }],
    [0.5, { thighL: [-1.25, 0, 0.2], shinL: [1.3, 0, 0], footL: [-0.25, 0, 0], thighR: [0.05, 0, -0.15], shinR: [1.55, 0, 0], footR: [0.5, 0, 0], rootY: -0.222, chest: [0.5, 0, -0.03], spine: [0.28, 0, 0], head: [0.35, 0, -0.08], armR: [-0.85, 0, -0.05], armL: [-0.8, 0, 0.1], foreL: [-0.6, 0, 0], foreR: [0, 0, 0] }],
    [1, { thighL: [-1.25, 0, 0.2], shinL: [1.3, 0, 0], footL: [-0.25, 0, 0], thighR: [0.05, 0, -0.15], shinR: [1.55, 0, 0], footR: [0.5, 0, 0], rootY: -0.215, chest: [0.42, 0, 0.05], spine: [0.24, 0, 0], head: [0.3, 0, 0.1], armR: [-0.75, 0, -0.05], armL: [-0.75, 0, 0.1], foreL: [-0.6, 0, 0], foreR: [0, 0, 0] }]] },
};
// snow woman boss: glides just above the ground. Slow, wide sleeves, long hair that arrives late; she never hurries.
const YUKI = {
  P: { thigh: 0.38, shin: 0.38, foot: [0.1, 0.08, 0.2], torso: 0.5, neck: 0.06, headR: 0.17, handR: 0.07, upper: 0.26, fore: 0.25, shoulderW: 0.15, bodyW: 0.17, bodyD: 0.14 },
  scale: 2.55, height: 1.74, outline: 0.006, style: 'ghost', lean: 0.02,
  gait: { float: true },
  idle: { head: [0.04, 0.06, 0.05] },
  clips: { idle: { dur: 4.8, loop: true, blend: 1.2 }, walk: { speed: 1.6, loop: true, dur: 4.8, blend: 1.2 }, run: { speed: 4.5, loop: true, dur: 4.8, blend: 1.2 }, windup: { setLoop: 'windup' }, sweep: { action: 'sweep' }, slam: { action: 'slam' }, charge: { action: 'lunge' }, icicles: { action: 'throw' }, roar: { action: 'roar' }, pray: { action: 'pray' }, hit: { action: 'hit' }, stun: { setLoop: 'stun' }, down: { action: 'down', tail: 0.4 } },
  soft: { chains: [
    { bones: ['hairC1', 'hairC2', 'hairC3', 'hairC4'], level: 0.45, stiff: 34, damp: 5.2, gain: 0.7, drag: 0.13, limit: 0.45, wave: { pitch: 0.05, side: 0.035, speed: 1.25, lag: 0.8 } },
    { bones: ['hairL1', 'hairL2', 'hairL3', 'hairL4'], level: 0.45, stiff: 32, damp: 5, gain: 0.7, drag: 0.13, limit: 0.45, wave: { pitch: 0.05, side: 0.05, speed: 1.15, phase: 1.2, lag: 0.8 } },
    { bones: ['hairR1', 'hairR2', 'hairR3', 'hairR4'], level: 0.45, stiff: 33, damp: 5, gain: 0.7, drag: 0.13, limit: 0.45, wave: { pitch: 0.05, side: 0.05, speed: 1.2, phase: 2.7, lag: 0.8 } },
    { bones: ['slvL1', 'slvL2'], level: 0.8, stiff: 42, damp: 5.2, gain: 0.8, drag: 0.09, limit: 0.55, wave: { pitch: 0.04, side: 0.03, speed: 1.3, phase: 0.5 } },
    { bones: ['slvR1', 'slvR2'], level: 0.8, stiff: 41, damp: 5.2, gain: 0.8, drag: 0.09, limit: 0.55, wave: { pitch: 0.04, side: 0.03, speed: 1.25, phase: 2 } },
    { bones: ['sash1', 'sash2'], level: 0.6, stiff: 46, damp: 4.4, gain: 1, drag: 0.03, limit: 0.5, wave: { pitch: 0.02, side: 0.04, speed: 1.5 } },
    { bones: ['sk1', 'sk2', 'sk3'], level: 0.5, stiff: 48, damp: 6.5, gain: 0.45, drag: 0.075, limit: 0.32, wave: { pitch: 0.028, side: 0.022, speed: 1.1, lag: 0.7 } } ] },
};
const YUKI_ANIMS = {
  // both palms rise slowly while the cold gathers
  windup: { dur: 1.6, loop: true, keys: [
    [0, { armR: [-0.95, 0, -0.1], armL: [-0.95, 0, 0.1], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], handR: [-0.3, 0, 0], handL: [-0.3, 0, 0], chest: [-0.06, 0, 0], head: [0.12, 0, 0.04], rootY: 0.13 }],
    [0.5, { armR: [-1.12, 0, -0.16], armL: [-1.12, 0, 0.16], foreR: [-0.8, 0, 0], foreL: [-0.8, 0, 0], handR: [-0.45, 0, 0], handL: [-0.45, 0, 0], chest: [-0.1, 0, 0], head: [0.16, 0, -0.04], rootY: 0.17 }],
    [1, { armR: [-0.95, 0, -0.1], armL: [-0.95, 0, 0.1], foreR: [-0.7, 0, 0], foreL: [-0.7, 0, 0], handR: [-0.3, 0, 0], handL: [-0.3, 0, 0], chest: [-0.06, 0, 0], head: [0.12, 0, 0.04], rootY: 0.13 }]] },
  // one long sweep of the sleeve, the body turning with it
  sweep: { dur: 0.7, keys: [
    [0, { armR: [-0.9, 0, -0.85], foreR: [-0.3, 0, 0], armL: [-0.3, 0, 0.1], foreL: [-0.6, 0, 0], chest: [0, 0.6, 0], spine: [0, 0.3, 0], head: [0, -0.7, 0], rootY: 0.12 }],
    [0.4, { armR: [-1.45, 0, 0.6], foreR: [-0.1, 0, 0], handR: [0.2, 0, 0], armL: [0.3, 0, 0.4], foreL: [-0.4, 0, 0], chest: [0.06, -0.6, 0], spine: [0.03, -0.3, 0], head: [-0.04, 0.75, 0.06], rootRX: 0.1, rootY: 0.1 }],
    [0.7, { armR: [-1.2, 0, 0.7], foreR: [-0.3, 0, 0], handR: [0.3, 0, 0], armL: [0.25, 0, 0.35], foreL: [-0.4, 0, 0], chest: [0.05, -0.55, 0], spine: [0.03, -0.26, 0], head: [-0.03, 0.65, 0.05], rootRX: 0.07, rootY: 0.11 }],
    [1, { armR: [-0.4, 0, 0.1], chest: [0, -0.1, 0], head: [0, 0.1, 0], rootY: 0.12 }]] },
  // both sleeves lifted, then drawn down; pillars of ice answer
  slam: { dur: 0.7, keys: [
    [0, { armR: [-2.0, 0, -0.35], armL: [-2.0, 0, 0.35], foreR: [-0.4, 0, 0], foreL: [-0.4, 0, 0], chest: [-0.16, 0, 0], head: [-0.05, 0, 0], rootY: 0.22 }],
    [0.32, { armR: [-2.4, 0, -0.45], armL: [-2.4, 0, 0.45], foreR: [-0.2, 0, 0], foreL: [-0.2, 0, 0], chest: [-0.22, 0, 0], head: [-0.08, 0, 0], rootY: 0.28 }],
    [0.55, { armR: [-0.7, 0, -0.1], armL: [-0.7, 0, 0.1], foreR: [-0.05, 0, 0], foreL: [-0.05, 0, 0], handR: [-0.6, 0, 0], handL: [-0.6, 0, 0], chest: [0.24, 0, 0], spine: [0.1, 0, 0], head: [-0.1, 0, 0], rootY: 0.05 }],
    [0.78, { armR: [-0.6, 0, -0.12], armL: [-0.6, 0, 0.12], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], handR: [-0.5, 0, 0], handL: [-0.5, 0, 0], chest: [0.18, 0, 0], spine: [0.08, 0, 0], head: [-0.06, 0, 0], rootY: 0.07 }],
    [1, { armR: [-0.2, 0, -0.1], armL: [-0.2, 0, 0.1], chest: [0.03, 0, 0], rootY: 0.12 }]] },
  // slides forward, arms swept back, hair streaming
  lunge: { dur: 0.7, keys: [
    [0, { rootRX: -0.08, rootY: 0.14, armR: [-0.6, 0, 0.1], armL: [-0.6, 0, -0.1], foreR: [-0.9, 0, 0], foreL: [-0.9, 0, 0], chest: [-0.05, 0, 0], head: [0.1, 0, 0] }],
    [0.35, { rootRX: 0.42, rootY: 0.12, armR: [0.75, 0, -0.35], armL: [0.75, 0, 0.35], foreR: [-0.05, 0, 0], foreL: [-0.05, 0, 0], chest: [0.12, 0, 0], head: [-0.48, 0, 0] }],
    [0.75, { rootRX: 0.34, rootY: 0.12, armR: [0.65, 0, -0.32], armL: [0.65, 0, 0.32], foreR: [-0.1, 0, 0], foreL: [-0.1, 0, 0], chest: [0.1, 0, 0], head: [-0.4, 0, 0] }],
    [1, { rootRX: 0.05, rootY: 0.12 }]] },
  // a flick of the fingers sends the icicles out
  throw: { dur: 0.6, keys: [
    [0, { armR: [-0.8, 0, 0.55], foreR: [-1.2, 0, 0], handR: [0.4, 0, 0], armL: [0.05, 0, 0.1], foreL: [-0.4, 0, 0], chest: [0.02, -0.4, 0], spine: [0, -0.15, 0], head: [0, 0.45, 0], rootY: 0.13 }],
    [0.35, { armR: [-1.5, 0, -0.35], foreR: [-0.05, 0, 0], handR: [-0.5, 0, 0], armL: [0.2, 0, 0.25], foreL: [-0.3, 0, 0], chest: [0.05, 0.4, 0], spine: [0.02, 0.15, 0], head: [-0.03, -0.45, 0.05], rootRX: 0.08, rootY: 0.12 }],
    [0.65, { armR: [-1.4, 0, -0.38], foreR: [-0.1, 0, 0], handR: [-0.2, 0, 0], armL: [0.18, 0, 0.25], foreL: [-0.3, 0, 0], chest: [0.04, 0.35, 0], spine: [0.02, 0.12, 0], head: [-0.02, -0.4, 0.05], rootRX: 0.06, rootY: 0.13 }],
    [1, { armR: [-0.4, 0, -0.1], chest: [0, 0.05, 0], rootY: 0.12 }]] },
  // no roar: she opens both arms, lifts her chin and the blizzard screams for her
  roar: { dur: 1.3, keys: [
    [0, { armR: [-0.9, 0, 0.5], armL: [-0.9, 0, -0.5], foreR: [-1.2, 0, 0], foreL: [-1.2, 0, 0], chest: [0.16, 0, 0], spine: [0.08, 0, 0], head: [0.3, 0, 0], rootY: 0.08 }],
    [0.28, { armR: [-0.75, 0, -0.95], armL: [-0.75, 0, 0.95], foreR: [-0.15, 0, 0], foreL: [-0.15, 0, 0], handR: [-0.4, 0, 0], handL: [-0.4, 0, 0], chest: [-0.2, 0, 0], spine: [-0.08, 0, 0], head: [-0.16, 0, 0], rootY: 0.3 }],
    [0.75, { armR: [-0.8, 0, -1.05], armL: [-0.8, 0, 1.05], foreR: [-0.12, 0, 0], foreL: [-0.12, 0, 0], handR: [-0.45, 0, 0], handL: [-0.45, 0, 0], chest: [-0.22, 0, 0], spine: [-0.08, 0, 0], head: [-0.18, 0, 0.05], rootY: 0.33 }],
    [1, { armR: [-0.2, 0, -0.3], armL: [-0.2, 0, 0.3], rootY: 0.14 }]] },
  // one hand held up as if a petal had landed on it
  pray: { dur: 1.2, keys: [
    [0, { armR: [-0.6, 0, 0.1], foreR: [-0.8, 0, 0], armL: [0, 0, 0.1], foreL: [-0.3, 0, 0], head: [0.15, 0, 0], rootY: 0.12 }],
    [0.35, { armR: [-1.95, 0, -0.2], foreR: [-0.25, 0, 0], handR: [-0.6, 0, 0], armL: [-0.25, 0, 0.5], foreL: [-0.3, 0, 0], chest: [-0.12, 0.12, 0], spine: [-0.05, 0, 0], head: [-0.14, 0.1, 0.08], rootY: 0.22 }],
    [0.75, { armR: [-2.05, 0, -0.25], foreR: [-0.2, 0, 0], handR: [-0.75, 0, 0], armL: [-0.3, 0, 0.55], foreL: [-0.3, 0, 0], chest: [-0.14, 0.1, 0], spine: [-0.05, 0, 0], head: [-0.17, 0.08, 0.1], rootY: 0.24 }],
    [1, { armR: [-1.0, 0, -0.1], foreR: [-0.4, 0, 0], armL: [-0.1, 0, 0.3], rootY: 0.14 }]] },
  hit: { dur: 0.4, keys: [
    [0, { chest: [-0.18, 0.22, 0.04], spine: [-0.08, 0.1, 0], head: [-0.12, -0.3, 0.14], armL: [-0.35, 0, 0.35], armR: [-0.35, 0, -0.35], rootRX: -0.1, rootY: 0.13 }], [1, { rootY: 0.12 }]] },
  // sinks into her own skirt, one sleeve over her face
  stun: { dur: 1.8, loop: true, keys: [
    [0, { chest: [0.3, 0, 0.06], spine: [0.18, 0, 0], head: [0.3, 0, 0.12], armR: [-1.0, 0, 0.5], foreR: [-1.3, 0, 0], armL: [-0.2, 0, 0], foreL: [-0.2, 0, 0], rootY: 0.05 }],
    [0.5, { chest: [0.34, 0, -0.04], spine: [0.2, 0, 0], head: [0.34, 0, 0.04], armR: [-1.05, 0, 0.5], foreR: [-1.35, 0, 0], armL: [-0.25, 0, 0], foreL: [-0.2, 0, 0], rootY: 0.04 }],
    [1, { chest: [0.3, 0, 0.06], spine: [0.18, 0, 0], head: [0.3, 0, 0.12], armR: [-1.0, 0, 0.5], foreR: [-1.3, 0, 0], armL: [-0.2, 0, 0], foreL: [-0.2, 0, 0], rootY: 0.05 }]] },
  // bows lower and lower; the game fades her out
  down: { dur: 1.1, hold: true, keys: [
    [0, { chest: [-0.1, 0, 0], head: [-0.2, 0, 0.1], armL: [-0.3, 0, 0.4], armR: [-0.3, 0, -0.4], rootY: 0.12 }],
    [1, { chest: [0.6, 0, 0], spine: [0.45, 0, 0], head: [0.4, 0, 0.08], armL: [-0.7, 0, 0], armR: [-0.7, 0, 0], foreL: [-0.2, 0, 0], foreR: [-0.2, 0, 0], rootRX: 0.12, rootY: 0.0 }]] },
};

const CHARACTERS = {
  donbee: { ...DONBEE, file: 'donbee.glb', anims: DONBEE_ANIMS, clips: { idle: { dur: 3.3, loop: true, blend: 0.8 }, walk: { speed: 1.5, gait: true, loop: true }, run: { speed: 5.4, gait: true, loop: true }, attack1: { action: 'bash' }, attack2: { action: 'slam' }, guard: { action: 'guard' }, hit: { action: 'hit' }, stomp: { action: 'stomp' }, victory: { setLoop: 'victory' } } },
  lantern: { ...LANTERN, file: 'lantern.glb', anims: LANTERN_ANIMS },
  fox: { ...FOX, file: 'fox.glb', anims: FOX_ANIMS },
  kappa: { ...KAPPA, file: 'kappa.glb', anims: KAPPA_ANIMS },
  tengu: { ...TENGU, file: 'tengu.glb', anims: TENGU_ANIMS },
  oni: { ...ONI, file: 'oni.glb', anims: ONI_ANIMS },
  hisame: { ...YUKI, file: 'hisame.glb', anims: YUKI_ANIMS },
};

// ===== character designs (all original) — every one reuses the same skeleton =====
const PACK = { t: 'pack', c: 0x6b4a2f, glow: 0xffd77a };
const MODELS = {
  // ----- heroes: a night-watch troupe in festival and travel clothes -----
  akari: { // attacker: a silver nine-tailed fox with a crescent on the brow (name in HEROES.akari); the painted body is fox.glb, this is the light one for slow phones
    P: { tail: 0.8, headR: 0.29, thigh: 0.38, shin: 0.36, torso: 0.52, upper: 0.29, fore: 0.27, shoulderW: 0.24, earX: 0.5, earY: 0.5, foot: [0.1, 0.075, 0.21] },
    colors: { body: 0xd8d4e8, skin: 0xd8d4e8, arm: 0x3a2a5a, fore: 0xd8d4e8, leg: 0x2a2040, shin: 0xd8d4e8, foot: 0x6a5a8a, belt: 0x1b1428, hand: 0xd8d4e8, tail: 0xe4e0f0, tailTip: 0x4a3a7a },
    st: { leg: 'paw', foot: 'paw', hand: 'paw', arm: { sleeve: { to: 0.55, flare: 0.4 } }, tail: { t: 'brush', curl: 0.3, r: 0.32 }, waist: 0.78, chest: 1.08 },
    face: { jaw: 0.28, cheek: 0.06, cheekbone: 0.06, chin: 0.04, brow: 0.05, muzzle: { len: 0.6, w: 0.3, h: 0.22, y: -0.2, drop: 0.07, sharp: 1.35, c: 0xf4f2fa }, lower: { c: 0xf4f2fa, y: -0.32, z: 0.2 }, nose: { c: 0x2a2040, w: 0.08, h: 0.06 }, mouth: { t: 'smirk', y: -0.52, w: 0.12 } },
    head: [{ t: 'ears2', style: 'fox', c: 0xd8d4e8, c2: 0xf4f2fa, tip: 0x4a3a7a, h: 0.9, w: 0.3, tilt: 0.3 }, { t: 'locks', style: 'cheek', c: 0xf4f2fa, n: 2, len: 0.08, r: 0.14 }, { t: 'moon', c: 0xc8b8ff }],
    body: [PACK, { t: 'happi', c: 0x3a2a5a, trim: 0xc8b8ff, len: 0.22 }],
    eyes: { style: 'sharp', size: 0.15, tall: 0.85, x: 0.37, y: 0.05, iris: 0.66, color: 0x6a4ac8, color2: 0xc8b8ff, tilt: 0.3, brow: { c: 0x4a3a7a, ang: -0.4 } },
    props: [{ bone: 'handR', t: 'claw', s: 0.8, c: 0xe8e4f4 }, { bone: 'handL', t: 'claw', s: 0.8, c: 0xe8e4f4 }, { bone: 'tailTip', t: 'flame', c: 0xb8a8ff, s: 1.0 }],
    idle: { weight: -1, knee: 0.3, head: [0.06, 0.18, 0.05], armR: [-0.4, 0, -0.35], foreR: [-0.9, 0, 0], armL: [-0.3, 0, 0.35], foreL: [-0.8, 0, 0], chest: [0.05, -0.15, 0] },
    gait: { stride: 1.8, bounce: 0.9, arm: 0.9, sway: 1.0, crouch: 0.08 },
  },
  iwao: { // tank: tanuki guardian in drum armour ("ドンベエ")
    P: { bodyW: 0.34, bodyD: 0.3, shoulderW: 0.3, armR: 0.09, legR: 0.1, handR: 0.11, thigh: 0.16, shin: 0.14, torso: 0.36, headR: 0.4, belly: 1.25, upper: 0.18, fore: 0.16, tail: 0.5, foot: [0.13, 0.09, 0.2], earX: 0.6, earY: 0.58 }, scale: 0.92,
    colors: { body: 0x7a5a3a, skin: 0x8a6a4a, arm: 0x2f3f62, fore: 0x6a4e34, leg: 0x6a4e34, shin: 0x5a4030, foot: 0x3a2a20, belt: 0xd9b44a, hand: 0x3a2a20, tail: 0x7a5a3a },
    st: { leg: 'heavy', foot: 'paw', hand: 'paw', arm: { sleeve: { to: 0.45, flare: 0.25 }, bulk: 1.1 }, bellyPatch: { c: 0xf0e2c6, w: 0.62, t: 0.38, h: 0.3 }, belly: 0.12, waist: 1.02, tail: { t: 'ringed', ring: 0x3a2a1e, rings: 3, r: 0.34, curl: 0.05 } },
    face: { w: 1.08, h: 0.92, jaw: 0.1, cheek: 0.16, chin: 0.02, crown: 0.02, muzzle: { len: 0.3, w: 0.4, h: 0.27, y: -0.24, drop: 0.04, sharp: 0.9, c: 0xf0e2c6 }, mask: { c: 0x3a2a1e, x: 0.34, y: 0.0, r: 0.22 }, nose: { c: 0x1b1612, w: 0.1, h: 0.07 }, mouth: { t: 'smile', y: -0.5, w: 0.12 } },
    head: [{ t: 'ears2', style: 'round', c: 0x5a4030, c2: 0x2a1e16, h: 0.42, w: 0.22, tilt: 0.25 }, { t: 'leaf', c: 0x5aa04a, c2: 0x3a7a32 }],
    body: [PACK, { t: 'pads', c: 0x2f3f62 }],
    eyes: { size: 0.125, tall: 1.15, x: 0.34, y: 0.0, color: 0x3a2214, color2: 0x8a5a30 },
    props: [{ bone: 'handL', t: 'taiko' }, { bone: 'handR', t: 'kine' }],
    idle: { wide: 0.1, knees: 0.22, head: [0, 0, -0.06], armR: [-0.35, 0, -0.3], foreR: [-0.55, 0, 0], armL: [-0.35, 0, 0.35], foreL: [-0.5, 0, 0] }, gait: { stride: 1.9, bounce: 0.8, waddle: 0.11, arm: 0.6, sway: 1.4, cadence: 0.85 },
  },
  mint: { // healer: river kappa with a water dish ("サラ")
    P: { bodyW: 0.22, bodyD: 0.19, headR: 0.38, thigh: 0.2, shin: 0.18, torso: 0.34, upper: 0.19, fore: 0.17, foot: [0.1, 0.07, 0.17] }, scale: 0.88,
    colors: { body: 0x5fbe8a, skin: 0x7ad09a, arm: 0x7ad09a, fore: 0x7ad09a, leg: 0x7ad09a, shin: 0x7ad09a, foot: 0x5aae7a, hand: 0x7ad09a, belt: 0xf2c84a },
    st: { leg: 'stub', foot: 'paw', hand: 'paw', bellyPatch: { c: 0xf4ecc0, w: 0.6, t: 0.4, h: 0.3 }, belly: 0.06 },
    face: { w: 1.04, jaw: 0.14, cheek: 0.14, crown: 0.06, muzzle: { len: 0.3, w: 0.36, h: 0.14, y: -0.2, drop: 0.02, sharp: 0.7, pinch: 0.04, c: 0xf2c84a }, mouth: { t: 'smile', y: -0.47, w: 0.1 }, blush: 0xff9ab0 },
    head: [{ t: 'dish', c: 0xeaf6ff, c2: 0x9fd0e8, hair: 0x2a7a4a }, { t: 'locks', style: 'fringe', c: 0x2a7a4a, n: 11, len: 0.16, r: 0.17 }],
    body: [PACK, { t: 'shell', c: 0x2f7a4f, c2: 0xd9c49a }],
    eyes: { style: 'lash', size: 0.2, tall: 1.25, x: 0.36, y: 0.03, color: 0x1f5a3d, color2: 0x5ac8a0 },
    props: [{ bone: 'handR', t: 'gohei' }],
    idle: { weight: 1, knee: 0.35, head: [0.05, 0, 0.2], armR: [-1.0, 0, -0.1], foreR: [-0.7, 0, 0], armL: [-0.35, 0, 0.15], foreL: [-1.2, 0, 0], narrow: 1 }, gait: { stride: 1.5, bounce: 1.3, waddle: 0.08, arm: 1.2, cadence: 1.25 },
  },
  sora: { // ranger: young tengu archer with little black wings ("テンジ")
    P: { bodyW: 0.19, bodyD: 0.15, thigh: 0.42, shin: 0.4, torso: 0.56, headR: 0.27, shoulderW: 0.24, upper: 0.3, fore: 0.28, foot: [0.085, 0.07, 0.2] }, scale: 1.1,
    colors: { body: 0xf6f1e6, skin: 0xd8463a, arm: 0x4a3270, fore: 0xd8463a, leg: 0x2a2440, shin: 0xf6f1e6, foot: 0xf6f1e6, sole: 0x8a5a2e, strap: 0xc8361e, belt: 0xd9b44a, hand: 0xd8463a },
    st: { foot: 'geta', arm: { sleeve: { to: 0.55, flare: 0.5 } }, waist: 0.78, chest: 1.05, shinFrom: 0.6 },
    face: { jaw: 0.36, cheek: 0.0, cheekbone: 0.07, chin: 0.12, brow: 0.08, h: 1.02, d: 0.98, hair: { c: 0xf4f0e8, front: 0.7, side: 0.48, back: -0.42, puff: 0.09 }, mouth: { t: 'smirk', y: -0.52, w: 0.14 } },
    head: [{ t: 'nose2', c: 0xe4553f, l: 1.1, r: 0.15, up: 0.22, y: -0.1 }, { t: 'locks', style: 'swept', c: 0xf4f0e8, n: 6, len: 0.5, spread: 0.75, r: 0.24 }, { t: 'tokin', c: 0x1b1612 }],
    body: [PACK, { t: 'happi', c: 0x4a3270, trim: 0xd9b44a, len: 0.2 }, { t: 'wings', c: 0x1b1612 }],
    eyes: { style: 'sharp', size: 0.15, tall: 0.78, x: 0.36, y: 0.06, iris: 0.62, color: 0xb8780e, color2: 0xffe070, tilt: 0.38, brow: { c: 0xf4f0e8, ang: -0.5, w: 1.25, y: 1.3 } },
    props: [{ bone: 'handL', t: 'yumi' }],
    idle: { weight: 1, knee: 0.25, head: [-0.08, -0.2, 0], armL: [-0.25, 0, 0.2], foreL: [-0.35, 0, 0], armR: [0.1, 0, -0.2], foreR: [-0.3, 0, 0], chest: [0, 0.2, 0] }, gait: { stride: 1.8, bounce: 0.9, arm: 0.9, cadence: 0.9 },
  },
  hayate: { // swift attacker: wind weasel with twin sickles ("カマチ")
    P: { bodyW: 0.18, bodyD: 0.2, thigh: 0.2, shin: 0.18, torso: 0.58, headR: 0.29, armR: 0.055, legR: 0.065, upper: 0.24, fore: 0.22, tail: 0.55, earX: 0.62, earY: 0.45, foot: [0.08, 0.06, 0.17] }, lean: 0.3,
    colors: { body: 0xd8b07a, skin: 0xd8b07a, arm: 0x1f4a4a, fore: 0xd8b07a, leg: 0x1a2f36, shin: 0xd8b07a, foot: 0xc89a64, belt: 0xd9b44a, hand: 0xd8b07a, tail: 0xc89a64, tailTip: 0x6a4a2a },
    st: { leg: 'paw', foot: 'paw', hand: 'paw', arm: { sleeve: { to: 0.4, flare: 0.2 } }, bellyPatch: { c: 0xfff1dc, w: 0.5, t: 0.55, h: 0.45 }, tail: { t: 'slim', curl: 0.3, r: 0.17, tipFrom: 0.8 }, waist: 0.8 },
    face: { w: 0.92, h: 0.93, d: 1.0, jaw: 0.24, cheek: 0.04, cheekbone: 0.06, brow: 0.05, hair: { c: 0x9a6a3a, front: 0.42, side: 0.2, back: -0.55, puff: 0.06 }, muzzle: { len: 0.45, w: 0.27, h: 0.2, y: -0.18, drop: 0.04, sharp: 1.4, c: 0xfff1dc }, lower: { c: 0xfff1dc, y: -0.3, z: 0.25 }, nose: { c: 0x2a1a12, w: 0.07, h: 0.05 }, mouth: { t: 'smirk', y: -0.5, w: 0.13, fang: 1 } },
    head: [{ t: 'ears2', style: 'round', c: 0xd8b07a, c2: 0xfff1dc, h: 0.36, w: 0.19, tilt: 0.5 }, { t: 'locks', style: 'cheek', c: 0xfff1dc, n: 2, len: 0.12, r: 0.15 }, { t: 'locks', style: 'swept', c: 0x9a6a3a, n: 5, len: 0.3, spread: 0.6, r: 0.22 }, { t: 'scarf', c: 0xc8361e }],
    body: [PACK],
    eyes: { style: 'sharp', size: 0.14, tall: 0.8, x: 0.36, y: 0.04, iris: 0.66, color: 0x1a6a5a, color2: 0x7ae0c0, tilt: 0.42, brow: { c: 0x5a3a1a, ang: -0.45, w: 1.1 } },
    props: [{ bone: 'handR', t: 'sickle' }, { bone: 'handL', t: 'sickle' }],
    idle: { knees: 0.35, wide: 0.06, head: [0.1, 0.1, 0.1], armR: [-0.65, 0, -0.45], foreR: [-1.0, 0, 0], armL: [-0.55, 0, 0.5], foreL: [-1.05, 0, 0] }, gait: { stride: 2.0, bounce: 0.7, arm: 0.7, crouch: 0.25, cadence: 1.1 },
  },
  gou: { // grappler tank: young blue oni with big gauntlets ("アオジ")
    P: { bodyW: 0.36, bodyD: 0.26, shoulderW: 0.36, armR: 0.12, legR: 0.11, handR: 0.17, thigh: 0.3, shin: 0.28, torso: 0.6, headR: 0.3, upper: 0.32, fore: 0.3, belly: 1.08, foot: [0.14, 0.1, 0.24] }, scale: 1.15,
    colors: { body: 0x4a7ac8, skin: 0x5a8ad8, arm: 0x5a8ad8, fore: 0x5a8ad8, leg: 0x3a5a9a, shin: 0x5a8ad8, foot: 0x2a3a6a, sole: 0x1b1612, belt: 0x1b1612, hand: 0x6b4a2f },
    st: { leg: 'heavy', hand: 'fist', arm: { bulk: 1.25, muscle: 0.14 }, chest: 1.12, pec: 0.1, waist: 0.92, shinFrom: 0.75 },
    face: { w: 1.06, h: 0.9, jaw: -0.04, square: 0.75, cheek: 0.02, cheekbone: 0.08, brow: 0.16, chin: 0.1, crown: -0.02, hair: { c: 0xf2c84a, front: 0.5, side: 0.12, back: -0.35, puff: 0.12 }, mouth: { t: 'grin', y: -0.5, w: 0.2, fang: 2 } },
    head: [{ t: 'locks', style: 'spiky', c: 0xf2c84a, n: 6, len: 0.3, r: 0.3, back: -0.45 }, { t: 'locks', style: 'bangs', c: 0xf2c84a, n: 3, len: 0.02, spread: 0.45, curl: 0.45, r: 0.2 }, { t: 'horn2', c: 0xf6efe0, x: 0.45, y: 0.72, h: 0.62, w: 0.17, out: 0.22, curve: 0.04 }],
    body: [PACK, { t: 'tiger' }, { t: 'tasuki', c: 0xc8361e }],
    eyes: { style: 'sharp', size: 0.14, tall: 0.78, x: 0.35, y: -0.04, iris: 0.62, color: 0xd8a020, color2: 0xfff07a, white: 0xfff6d0, tilt: 0.32, brow: { c: 0xc89020, ang: -0.6, w: 1.35, y: 1.15 } },
    props: [{ bone: 'handR', t: 'fist' }, { bone: 'handL', t: 'fist' }],
    idle: { wide: 0.1, knees: 0.25, head: [0.12, 0, 0], armR: [-0.85, 0, -0.35], foreR: [-1.5, 0, 0], armL: [-0.75, 0, 0.4], foreL: [-1.55, 0, 0], chest: [0.1, -0.1, 0] }, gait: { stride: 1.8, bounce: 1.1, arm: 0.9, sway: 1.3, heavy: 0.6 },
  },
  lulu: { // healer: long-necked lantern-light girl with a bell ("ノビコ")
    P: { bodyW: 0.18, bodyD: 0.15, headR: 0.28, thigh: 0.4, shin: 0.38, torso: 0.5, neck: 0.42, armR: 0.055, upper: 0.28, fore: 0.26, foot: [0.075, 0.065, 0.17] }, scale: 1.05,
    colors: { body: 0xe07aa8, skin: 0xfff0e6, arm: 0xe07aa8, fore: 0xfff0e6, leg: 0xb8487a, shin: 0xfaf4ee, foot: 0x8a2a4a, sole: 0x5a3020, hand: 0xfff0e6, belt: 0xf2c84a },
    st: { arm: { sleeve: { to: 0.62, flare: 0.75 } }, waist: 0.76, shinFrom: 0.8 },
    face: { jaw: 0.26, cheek: 0.12, chin: 0.04, crown: 0.05, hair: { c: 0x1b1612, front: 0.5, side: -0.05, back: -0.7, puff: 0.05 }, mouth: { t: 'smile', y: -0.5, w: 0.09 }, blush: 0xff9ac0 },
    head: [{ t: 'locks', style: 'hime', c: 0x1b1612, n: 7, len: 0.5, spread: 0.7 }, { t: 'locks', style: 'side', c: 0x1b1612, n: 1, len: 0.5, r: 0.15 }, { t: 'locks', style: 'back', c: 0x1b1612, n: 5, len: 0.8, r: 0.2 }, { t: 'hairpin', c: 0xf2c84a }],
    body: [PACK, { t: 'longneck', c: 0xfff0e6 }, { t: 'hakama', c: 0xe07aa8, flare: 1.55, h: 0.62, hem: 0xb8487a }, { t: 'obiBow', c: 0xf2c84a }],
    eyes: { style: 'lash', size: 0.17, tall: 1.35, x: 0.35, y: -0.03, color: 0x8a1a5a, color2: 0xe880b8, white: 0xfffbf2 },
    props: [{ bone: 'handR', t: 'bell' }],
    idle: { weight: 1, knee: 0.3, head: [0, 0.1, -0.18], armR: [-0.6, 0, -0.12], foreR: [-1.0, 0, 0], armL: [-0.35, 0, 0.15], foreL: [-1.35, 0, 0], narrow: 1 }, gait: { stride: 1.4, bounce: 0.6, arm: 0.5, sway: 0.7, narrow: 1 },
  },
  yuki: { // snow ranger: a tiny floating snow-spirit child in a round snowball hood ("ユキメ")
    P: { bodyW: 0.2, bodyD: 0.18, thigh: 0.12, shin: 0.1, torso: 0.3, headR: 0.36, upper: 0.17, fore: 0.15, foot: [0.08, 0.06, 0.13] }, scale: 0.82,
    colors: { body: 0xcfe8ff, skin: 0xf6fbff, arm: 0xcfe8ff, fore: 0xf6fbff, leg: 0xf6fbff, shin: 0xf6fbff, foot: 0x8fc8f0, belt: 0x5aa0e0, hand: 0xf6fbff },
    st: { leg: 'stub', arm: { sleeve: { to: 0.7, flare: 0.5 } } },
    face: { jaw: 0.2, cheek: 0.16, crown: 0.08, hair: { c: 0xb8dcff, front: 0.5, side: 0.1, back: -0.3, puff: 0.06 }, mouth: { t: 'open', y: -0.5, w: 0.07 }, blush: 0xb0c8ff },
    head: [{ t: 'locks', style: 'bangs', c: 0xb8dcff, n: 5, len: 0.28, spread: 0.6, curl: 0.2 }, { t: 'hood2', c: 0xffffff, c2: 0xdff0ff, pom: 0x9fd8ff, s: 1.13, open: 0.55, tail: 0xe6f4ff }, { t: 'hairpin', c: 0x8fd8ff }],
    body: [PACK, { t: 'skirt', c: 0x9ccff6, flare: 1.9, h: 0.3, hem: 0xffffff }],
    eyes: { size: 0.17, tall: 1.3, x: 0.34, y: -0.05, color: 0x2f6fc0, color2: 0x8fd0ff, white: 0xffffff },
    props: [{ bone: 'handR', t: 'fan', c: 0xdff4ff }],
    style: 'ghost', idle: { head: [0, 0, 0.15] }, gait: { float: 1 },
  },
  // ----- yokai of the night town (all original designs) -----
  kemurin: { // paper-lantern ghost (shown as "ボンボリ")
    detail: 0.7,
    P: { thigh: 0.14, shin: 0.12, torso: 0.22, headR: 0.5, bodyW: 0.2, bodyD: 0.18, upper: 0.15, fore: 0.13, armR: 0.045, legR: 0.06, handR: 0.07, shoulderW: 0.17, foot: [0.08, 0.05, 0.12] },
    colors: { body: 0x3a2a1c, skin: 0xf2c06a, arm: 0x3a2a1c, leg: 0x3a2a1c, foot: 0x2b1d14, hand: 0xf2c06a },
    headScale: [0.95, 1.15, 0.95],
    head: [{ t: 'rings', c: 0x2a1a10 }, { t: 'lidcaps', c: 0x2a1a10 }, { t: 'mouth', c: 0x5a1a10, w: 0.42, h: 0.4, y: 0.4 }, { t: 'tongue', l: 0.7, y: 0.5 }],
    eyes: { n: 1, y: 0.18, x: 0, size: 0.3, color: 0x1b1612, white: 0xfff8e0 },
    props: [{ bone: 'handR', t: 'claw', s: 0.7, c: 0x2a1a10 }, { bone: 'handL', t: 'claw', s: 0.7, c: 0x2a1a10 }],
  },
  hitotsume: { // one-eyed old-umbrella ghost (shown as "ヒトツガサ")
    detail: 0.7,
    P: { thigh: 0.22, shin: 0.2, torso: 0.3, headR: 0.32, bodyW: 0.16, bodyD: 0.15, upper: 0.18, fore: 0.16, armR: 0.04, legR: 0.045, handR: 0.06, shoulderW: 0.17, hipW: 0.03, foot: [0.07, 0.06, 0.13] },
    colors: { body: 0x7a2a3e, skin: 0x8c3048, arm: 0x5a3a2a, leg: 0x5a3a2a, foot: 0x3a2a1c, hand: 0x5a3a2a },
    head: [{ t: 'canopy', c: 0x8c3048, c2: 0x3a2a1c }, { t: 'mouth', c: 0x2a0a14, w: 0.4, h: 0.3, y: 0.42 }, { t: 'tongue', l: 0.9, y: 0.48 }],
    eyes: { n: 1, y: 0.08, x: 0, size: 0.45, color: 0xd6a020, white: 0xfffbe8, tall: 1.0 },
    props: [{ bone: 'handR', t: 'flame', c: 0x7affd0 }],
    style: 'ghost',
  },
  dossun: { // red oni with an iron club (shown as "ドンガラ")
    detail: 0.85,
    P: { thigh: 0.24, shin: 0.22, torso: 0.62, headR: 0.3, bodyW: 0.42, bodyD: 0.34, upper: 0.34, fore: 0.32, armR: 0.13, legR: 0.13, handR: 0.17, shoulderW: 0.42, hipW: 0.16, belly: 1.05, foot: [0.16, 0.1, 0.24] },
    colors: { body: 0xb8382a, skin: 0xc8452e, arm: 0xb8382a, fore: 0xc8452e, leg: 0xb8382a, foot: 0x3a1a10, hand: 0xc8452e, belt: 0x1a1410 },
    st: { leg: 'heavy', hand: 'fist', arm: { bulk: 1.3, muscle: 0.15 }, chest: 1.1, pec: 0.12, belly: 0.1, bellyPatch: { c: 0xe0784e, w: 0.6, t: 0.42, h: 0.28 } },
    face: { w: 1.05, jaw: 0.02, square: 0.6, brow: 0.1, cheek: 0.04, chin: 0.06, hair: { c: 0x1a1410, front: 0.62, side: 0.2, back: -0.3, puff: 0.1 }, mouth: { t: 'roar', y: -0.46, w: 0.2, fang: 2, tongue: 1 } },
    head: [{ t: 'locks', style: 'spiky', c: 0x1a1410, n: 6, len: 0.3, r: 0.26 }, { t: 'horn2', c: 0xf0e6c8, c2: 0xc8b48a, x: 0.42, y: 0.74, h: 0.85, w: 0.18, out: 0.25, curve: 0.08 }],
    body: [{ t: 'tiger' }],
    eyes: { style: 'sharp', n: 2, y: 0.04, x: 0.36, size: 0.14, color: 0x1a1410, color2: 0x8a2a10, white: 0xffe082, tilt: 0.2, brow: { c: 0x1a1410, ang: -0.5, w: 1.2 } },
    props: [{ bone: 'handR', t: 'kanabo' }],
    scale: 1.55,
    style: 'heavy',
  },
  kage: { // ink-shadow double the boss conjures
    detail: 0.8,
    P: { thigh: 0.28, shin: 0.26, torso: 0.62, headR: 0.29, bodyW: 0.36, bodyD: 0.28, upper: 0.38, fore: 0.36, armR: 0.11, legR: 0.12, handR: 0.15, shoulderW: 0.38, hipW: 0.15, foot: [0.14, 0.09, 0.24] },
    colors: { body: 0x0e0a12, skin: 0x1a1420, arm: 0x0e0a12, fore: 0x1a1420, leg: 0x0e0a12, foot: 0x08060e, hand: 0x1a1420 },
    st: { leg: 'heavy', hand: 'fist', arm: { bulk: 1.2 }, chest: 1.1, waist: 0.8 },
    face: { jaw: 0.3, chin: 0.1, brow: 0.08, cheek: 0.02, mouth: { t: 'grin', y: -0.45, w: 0.18, c: 0xc8361e, fang: 2 } },
    head: [{ t: 'horn2', c: 0x3a3048, x: 0.5, y: 0.65, h: 1.0, w: 0.13, out: 0.3, curve: 0.2 }, { t: 'locks', style: 'back', c: 0x08060e, n: 7, len: 1.2, r: 0.24 }, { t: 'locks', style: 'side', c: 0x08060e, n: 1, len: 0.7, r: 0.16 }],
    body: [{ t: 'cape', c: 0x1a1420 }],
    eyes: { style: 'sharp', n: 2, y: 0.0, x: 0.38, size: 0.16, color: 0xff3a1e, color2: 0xffb040, white: 0x2a0a10, lid: 0x000000, tilt: 0.3 },
    props: [{ bone: 'handR', t: 'claw', s: 1.4, c: 0xc8361e }, { bone: 'handL', t: 'claw', s: 1.4, c: 0xc8361e }],
    scale: 2.0, outline: 0.014, style: 'heavy',
  },
  kurayami: { // boss: the Shadow Lord of the night town, pale masked face and floating talismans
    P: { thigh: 0.28, shin: 0.26, torso: 0.62, headR: 0.27, bodyW: 0.36, bodyD: 0.28, upper: 0.38, fore: 0.36, armR: 0.11, legR: 0.12, handR: 0.15, shoulderW: 0.38, hipW: 0.15, foot: [0.14, 0.09, 0.24] },
    colors: { body: 0x231a3a, skin: 0xeee6d2, arm: 0x231a3a, fore: 0x3a2a5a, leg: 0x1a1428, foot: 0x120d20, hand: 0x3a2a5a, belt: 0xd9b44a },
    st: { leg: 'heavy', arm: { sleeve: { to: 0.55, flare: 0.6 } }, chest: 1.1, waist: 0.82 },
    face: { jaw: 0.32, chin: 0.1, brow: 0.06, cheek: 0.02, hair: { c: 0x0c0a14, front: 0.6, side: 0.1, back: -0.6, puff: 0.06 }, mouth: { t: 'grin', y: -0.46, w: 0.18, c: 0x8a1020, fang: 2 } },
    head: [{ t: 'locks', style: 'back', c: 0x0c0a14, n: 8, len: 1.6, r: 0.26 }, { t: 'locks', style: 'side', c: 0x0c0a14, n: 2, len: 0.9, r: 0.17 }, { t: 'locks', style: 'bangs', c: 0x0c0a14, n: 3, len: 0.25, spread: 0.5, curl: 0.3, r: 0.18 }, { t: 'horn2', c: 0xd9b44a, x: 0.46, y: 0.72, h: 1.05, w: 0.15, out: 0.25, curve: 0.15 }],
    body: [{ t: 'cape', c: 0x4a1a3a }, { t: 'pads', c: 0xd9b44a }, { t: 'hakama', c: 0x231a3a, flare: 1.6 }],
    eyes: { style: 'sharp', n: 4, y: 0.0, x: 0.38, size: 0.15, color: 0xc8361e, color2: 0xff8a3a, white: 0xfff0c0, tilt: 0.25 },
    props: [{ bone: 'handR', t: 'claw', s: 1.4, c: 0xd9b44a }, { bone: 'handL', t: 'claw', s: 1.4, c: 0xd9b44a }, { bone: 'head', t: 'ofuda' }],
    scale: 3.0, outline: 0.012, style: 'heavy',
  },
  raigou: { // boss: the thunder-drum general, a towering oni with a ring of drums on his back (original design)
    P: { thigh: 0.3, shin: 0.27, torso: 0.66, headR: 0.27, bodyW: 0.42, bodyD: 0.32, upper: 0.38, fore: 0.36, armR: 0.13, legR: 0.13, handR: 0.16, shoulderW: 0.44, hipW: 0.16, belly: 1.05, foot: [0.16, 0.1, 0.26] },
    colors: { body: 0x2a3048, skin: 0x3aa89a, arm: 0x3aa89a, fore: 0x3aa89a, leg: 0x2a3048, shin: 0x3aa89a, foot: 0x12141f, hand: 0x3aa89a, belt: 0xd9b44a },
    st: { leg: 'heavy', hand: 'fist', arm: { bulk: 1.3, muscle: 0.15 }, chest: 1.12, pec: 0.12, belly: 0.06 },
    face: { w: 1.04, jaw: 0.02, square: 0.55, brow: 0.1, chin: 0.06, hair: { c: 0xf6f1e6, front: 0.6, side: 0.15, back: -0.4, puff: 0.09 }, mouth: { t: 'roar', y: -0.46, w: 0.2, fang: 2, tongue: 1 } },
    head: [{ t: 'locks', style: 'swept', c: 0xf6f1e6, n: 7, len: 0.6, r: 0.26, spread: 0.8 }, { t: 'locks', style: 'back', c: 0xf6f1e6, n: 5, len: 0.7, r: 0.24 }, { t: 'horn2', c: 0xd9b44a, x: 0.42, y: 0.75, h: 1.1, w: 0.17, out: 0.22, curve: 0.1 }, { t: 'crest', c: 0xd9b44a }],
    body: [{ t: 'drumring', c: 0x8a2a1e, c2: 0xd9b44a }, { t: 'pads', c: 0xd9b44a }, { t: 'tiger' }, { t: 'cape', c: 0x1a2a5a }],
    eyes: { style: 'sharp', n: 2, y: 0.04, x: 0.36, size: 0.15, color: 0x1b1612, color2: 0x3aa89a, white: 0xfff04a, tilt: 0.2, brow: { c: 0xf6f1e6, ang: -0.5, w: 1.25 } },
    props: [{ bone: 'handR', t: 'hammer', c: 0xd9b44a, s: 0.85 }, { bone: 'handL', t: 'flame', c: 0xfff06a, s: 1.6 }],
    scale: 2.9, outline: 0.012, style: 'heavy',
  },
  yasha: { // boss: the crimson-masked demon samurai, black lacquer armour and a ring of floating swords (original design)
    P: { thigh: 0.34, shin: 0.32, torso: 0.6, headR: 0.25, bodyW: 0.3, bodyD: 0.24, upper: 0.36, fore: 0.34, armR: 0.09, legR: 0.1, handR: 0.12, shoulderW: 0.38, hipW: 0.13, foot: [0.12, 0.08, 0.24] },
    colors: { body: 0x16101c, skin: 0xc8261e, arm: 0x16101c, fore: 0x2a1a26, leg: 0x16101c, shin: 0x2a1a26, foot: 0x0a080e, hand: 0x2a1a26, belt: 0xd9b44a },
    st: { leg: 'human', arm: { bulk: 1.1 }, chest: 1.08, waist: 0.8 },
    face: { jaw: 0.2, square: 0.25, brow: 0.08, chin: 0.06, mouth: { t: 'grin', y: -0.46, w: 0.17, c: 0x0a0408, fang: 2 } },
    head: [{ t: 'locks', style: 'back', c: 0x8a8aa8, n: 6, len: 0.9, r: 0.24 }, { t: 'helmet', c: 0x16101c }, { t: 'horn2', c: 0xd9b44a, x: 0.3, y: 0.85, z: 0.35, h: 1.4, w: 0.09, out: 0.55, curve: -0.08, back: 0.05 }],
    body: [{ t: 'pads', c: 0xa81e18 }, { t: 'cape', c: 0x7a1018 }, { t: 'hakama', c: 0x1c1424, flare: 1.8 }],
    eyes: { style: 'sharp', n: 2, y: -0.06, x: 0.36, size: 0.14, color: 0xffd040, color2: 0xfff0a0, white: 0x2a0a10, tall: 0.75, tilt: 0.3, lid: 0x000000, brow: { c: 0xd9b44a, ang: -0.55 } },
    props: [{ bone: 'handR', t: 'katana', c: 0xffe0d8, s: 1.6 }, { bone: 'head', t: 'blades', c: 0xff4a3a }],
    scale: 2.6, outline: 0.012, style: 'heavy',
  },
  yabure: { // a torn red paper lantern on thin legs, one eye and a long whip of a tongue ("ヤブレ灯"); the painted body comes from the user's picture
    detail: 0.7,
    P: { thigh: 0.127, shin: 0.182, torso: 0.3, headR: 0.42, bodyW: 0.16, bodyD: 0.15, upper: 0.13, fore: 0.17, armR: 0.035, legR: 0.04, handR: 0.06, shoulderW: 0.27, hipW: 0.06, foot: [0.07, 0.05, 0.12] },
    colors: { body: 0x2a1c16, skin: 0xc8361e, arm: 0x2a1c16, leg: 0x2a1c16, foot: 0x1b1210, hand: 0x2a1c16 },
    headScale: [0.95, 1.2, 0.95],
    head: [{ t: 'rings', c: 0x5a1a10 }, { t: 'lidcaps', c: 0x1b1612 }, { t: 'mouth', c: 0x1a0606, w: 0.42, h: 0.4, y: 0.4 }, { t: 'tongue', l: 1.0, y: 0.5 }],
    eyes: { n: 1, y: 0.2, x: 0, size: 0.32, color: 0xd69a20, white: 0xfff4e0 },
    props: [{ bone: 'handR', t: 'claw', s: 0.6, c: 0x2a1c16 }, { bone: 'handL', t: 'claw', s: 0.6, c: 0x2a1c16 }],
  },
};

for (const k in MODELS) MODELS[k].id = k;

// how a weapon or charm looks when it is equipped: weapons replace what the hero holds, charms hang at the belt
function heroModelDef(k, ids) {
  const base = MODELS[k], gs = (ids || []).map(id => GEAR[id]).filter(Boolean);
  const w = gs.find(g => g.slot === 'w' && g.prop), c = gs.find(g => g.slot === 'c' && g.prop);
  if (!w && !c) return base;
  let props = base.props.slice();
  if (w) {
    const pr = w.prop;
    if (pr.off) props = props.filter(p => p.bone !== 'handL');
    else props = props.filter(p => p.bone !== 'handR' && p.bone !== 'handL');
    props.push(Object.assign({ bone: pr.off ? 'handL' : 'handR', gear: true }, pr));
    if (pr.twin) props.push(Object.assign({}, pr, { bone: 'handL', gear: true }));
  }
  if (c) props.push(Object.assign({ bone: 'hips', gear: true }, c.prop));
  return Object.assign({}, base, { props });
}

// gameplay definitions
const HEROES = {
  akari: { name: 'ヨイヅキ', skillDesc: '低く走りぬけ、通り道の敵を爪で切る', specialDesc: '九本の尾を広げて回り、周りの敵をまとめて切る', role: 'アタッカー', color: '#8f84e0', hp: 950, atk: 62, spd: 6.4, radius: 0.45,
    desc: '額に三日月をもつ銀の九尾。静かに近づき、爪と九本の尾で切りこむ。', skill: '宵ばしり', special: '九尾の月輪', skillCd: 5, rangeAI: 2.0, ai: 'melee' },
  iwao: { name: 'ドンベエ', skillDesc: '敵を引きつけ、受けるダメージを大きく減らす', specialDesc: '地面をゆらして敵を気絶させ、仲間に守りの壁を張る', role: 'タンク', color: '#4f6fa8', hp: 1900, atk: 44, spd: 5.4, radius: 0.55,
    desc: '太鼓のよろいを着た狸。敵を引きつけて仲間を守る。', skill: 'どっしりかまえ', special: 'だいちゆらし', skillCd: 12, rangeAI: 2.2, ai: 'tank' },
  mint: { name: 'サラ', skillDesc: '立っている場所に回復の輪を出す', specialDesc: '全員を大きく回復し、倒れた仲間を起こす', role: 'ヒーラー', color: '#3fae6a', hp: 1050, atk: 38, spd: 6.0, radius: 0.42,
    desc: '頭の皿に水をたたえた河童。光の玉と回復で隊を支える。', skill: 'みどりのわ', special: 'ひだまりのいのり', skillCd: 13, rangeAI: 7.5, ai: 'healer' },
  sora: { name: 'テンジ', skillDesc: '一直線の敵をまとめて風で切りぬく', specialDesc: '敵の群れに光る羽を降らせる', role: 'レンジャー', color: '#6a4fc4', hp: 880, atk: 46, spd: 6.2, radius: 0.45,
    desc: '羽うちわを持つ若い天狗。羽を飛ばして遠くから攻める。', skill: 'つらぬき羽', special: 'ほしふりの雨', skillCd: 6, rangeAI: 9.5, ai: 'ranged' },
  hayate: { name: 'カマチ', skillDesc: '敵の背後に回りこんで大きく斬る', specialDesc: '敵から敵へ飛びまわって斬りまくる', role: 'アタッカー', color: '#2f9c9a', hp: 880, atk: 56, spd: 7.0, radius: 0.43,
    desc: 'つむじ風に乗る鎌いたち。二丁の鎌で背後を取る。', skill: '影ぬい', special: 'せんぷうらんぶ', skillCd: 6, rangeAI: 1.9, ai: 'melee' },
  gou: { name: 'アオジ', skillDesc: '体当たりで敵をはね飛ばし、引きつける', specialDesc: '飛びこんで地面ごと敵を砕き、気絶させる', role: 'タンク', color: '#c2702e', hp: 2000, atk: 48, spd: 5.2, radius: 0.62,
    desc: '大きなこぶしの青鬼の子。体当たりで敵をはね飛ばす。', skill: 'ぶちかまし', special: 'いわくだき', skillCd: 10, rangeAI: 2.2, ai: 'tank' },
  lulu: { name: 'ノビコ', skillDesc: '仲間全員にバリアを張る', specialDesc: '敵を眠らせ、仲間全員を回復する', role: 'ヒーラー', color: '#e86aa8', hp: 1000, atk: 36, spd: 6.0, radius: 0.45,
    desc: '首がのびる鈴の娘。鈴の音で攻撃し、仲間にバリアを張る。', skill: 'まもりの鈴', special: 'ねむりの音色', skillCd: 12, rangeAI: 5.0, ai: 'healer' },
  yuki: { name: 'ユキメ', skillDesc: '敵の足元を凍らせて動きをにぶくする', specialDesc: '大きな吹雪で敵をまとめて凍えさせる', role: 'レンジャー', color: '#4f9fe0', hp: 900, atk: 44, spd: 6.0, radius: 0.4,
    desc: 'ふわふわ浮かぶ小さな雪ん子。扇で雪玉を飛ばし、敵を凍えさせる。', skill: 'こおりの床', special: 'ふぶき', skillCd: 9, rangeAI: 8.5, ai: 'ranged' },
};
const HERO_ORDER = ['akari', 'iwao', 'mint', 'sora', 'hayate', 'gou', 'lulu', 'yuki'];
const DEFAULT_PARTY = ['akari', 'iwao', 'mint', 'sora'];
const ENEMIES = {
  kemurin: { name: 'ボンボリ', hp: 680, atk: 70, spd: 3.8, radius: 0.5, range: 1.6, windup: 0.6, cd: 1.8, gauge: 5 },
  yabure: { name: 'ヤブレ灯', hp: 900, atk: 85, spd: 3.4, radius: 0.5, range: 2.4, windup: 0.7, cd: 2.2, gauge: 6 },
  hitotsume: { name: 'ヒトツガサ', hp: 760, atk: 80, spd: 3.0, radius: 0.5, range: 9, windup: 0.8, cd: 2.6, gauge: 6, ranged: true },
  dossun: { name: 'ドンガラ', hp: 4300, atk: 150, spd: 2.8, radius: 1.0, range: 3.0, windup: 1.1, cd: 3.0, gauge: 20, armor: true },
  kage: { name: 'カゲ武者', hp: 2600, atk: 150, spd: 4.5, radius: 1.2, range: 3, windup: 1.0, cd: 2, gauge: 10, armor: true },
  kurayami: { name: 'クラヤミ大王', hp: 57000, atk: 190, spd: 3.2, radius: 1.8, range: 4.5, windup: 1.0, cd: 1.6, gauge: 0, armor: true, boss: true },
  raigou: { name: '雷鼓将ライゴウ', hp: 88000, atk: 230, spd: 3.4, radius: 1.9, range: 4.8, windup: 0.95, cd: 1.5, gauge: 0, armor: true, boss: true },
  yasha: { name: '朱鬼丸シュキマル', hp: 118000, atk: 300, spd: 4.4, radius: 1.5, range: 4.5, windup: 0.8, cd: 1.3, gauge: 0, armor: true, boss: true },
};
// bosses you can choose to fight, with how hard they are and what they do
const BOSSES = {
  kurayami: { stars: 2, rec: 1, stage: 'town', title: '夜の町の影の王', color: '#7a4ac8', fx: 0x9a6aff, desc: '影の術で手下や分身を呼ぶ。まずはこの相手から。',
    moves: ['爪のなぎはらい', 'やみの流れ星', '回転ビーム', 'カゲ武者よび'], mat: 'crystal', mat2: 'horn',
    patterns: { 1: ['sweep', 'slam', 'ring', 'orbs', 'charge'], 2: ['sweep', 'slam', 'ring', 'orbs', 'charge', 'meteor', 'cross', 'pull', 'clones', 'warp'],
      3: ['slam', 'ring', 'charge', 'meteor', 'cross', 'pull', 'clones', 'warp', 'beam', 'puddles', 'combo'] } },
  raigou: { stars: 3, rec: 8, stage: 'peak', title: '雷太鼓を背負う鬼の大将', color: '#2f9c8a', fx: 0xfff06a, desc: '太鼓を鳴らして雷を落とす。足元に出る黄色い円から素早くはなれよう。',
    moves: ['落雷', '太鼓の衝撃波', '金槌の突進', '雷の嵐'], mat: 'bolt', mat2: 'horn',
    patterns: { 1: ['sweep', 'thunder', 'drumring', 'charge', 'slam'], 2: ['sweep', 'thunder', 'drumring', 'charge', 'slam', 'cross', 'orbs', 'warp', 'thunderAll'],
      3: ['thunder', 'drumring', 'charge', 'cross', 'storm', 'thunderAll', 'beam', 'combo', 'warp'] } },
  yasha: { stars: 5, rec: 18, stage: 'keep', title: '紅い面の鬼武者', color: '#c8261e', fx: 0xff4a3a, desc: '目にも止まらぬ居合い斬りと刃の雨。とにかく強い、最後の相手。',
    moves: ['居合い一閃', '三連居合い', '刃の雨', '紅蓮の波', '影分身'], mat: 'blade', mat2: 'horn',
    patterns: { 1: ['iai', 'sweep', 'bladeRain', 'flameWave', 'warp'], 2: ['iai', 'iaiTriple', 'sweep', 'bladeRain', 'flameWave', 'warp', 'cross', 'clones'],
      3: ['iaiTriple', 'bladeRain', 'flameWave', 'clones', 'cross', 'beam', 'storm', 'pull', 'combo'] } },
};
const BOSS_ORDER = ['kurayami', 'gantetsu', 'raigou', 'hisame', 'yasha']; // by strength (★2 ★3 ★3 ★4 ★5); every boss stays open to choose

// ===== materials & equipment (crafted from what you collect) =====
const MATS = {
  cloth: { name: 'おばけ布', desc: '雑魚おばけが落とす' },
  fang: { name: 'ドンガラの牙', desc: 'ドンガラが落とす' },
  crystal: { name: 'ヤミの結晶', desc: 'クラヤミ大王が落とす' },
  horn: { name: '大王の角', desc: 'ボスがまれに落とす' },
  gold: { name: '金のランタン片', desc: 'Sランクでもらえる' },
  bolt: { name: '雷の宝玉', desc: 'ライゴウが落とす' },
  blade: { name: '朱鬼の刃金', desc: 'シュキマルが落とす' },
};
const MAT_ORDER = ['cloth', 'fang', 'crystal', 'horn', 'gold', 'bolt', 'blade'];
const GEAR = {
  // weapons
  w_glow: { slot: 'w', name: '夜光のつるぎ', prop: { t: 'blade', c: 0x9fe8ff },  fx: { atk: 0.12 }, cost: { crystal: 2, fang: 1 }, text: '攻撃 +12%' },
  w_moon: { slot: 'w', name: '月影の刃', prop: { t: 'katana', c: 0xc8d8ff, s: 1.15 },  fx: { atk: 0.18, crit: 0.06 }, cost: { crystal: 4, horn: 1 }, text: '攻撃 +18%・会心 +6%' },
  w_king: { slot: 'w', name: '大王くだき', prop: { t: 'kanabo', c: 0x5a3a8a, s: 1.1 },  fx: { atk: 0.25, boss: 0.15 }, cost: { crystal: 6, horn: 2, gold: 1 }, text: '攻撃 +25%・ボスへのダメージ +15%' },
  w_wall: { slot: 'w', name: '鉄壁のうでわ', prop: { t: 'shield', c: 0x8a9ab0, off: true },  fx: { dr: 0.12, hp: 0.1 }, cost: { fang: 3, crystal: 2 }, text: '受けるダメージ -12%・体力 +10%' },
  w_heal: { slot: 'w', name: 'いやしの花かざり', prop: { t: 'wand', c: 0xff9ac8 },  fx: { heal: 0.3, cd: 0.1 }, cost: { cloth: 8, crystal: 2 }, text: '回復量 +30%・スキル待ち -10%' },
  w_thunder: { slot: 'w', name: '雷鳴のつち', prop: { t: 'hammer', c: 0xf2c84a, s: 1.1 }, fx: { atk: 0.22, gauge: 0.15 }, cost: { bolt: 3, crystal: 2 }, text: '攻撃 +22%・必殺ゲージ +15%' },
  w_yasha: { slot: 'w', name: '朱鬼の太刀', prop: { t: 'katana', c: 0xff5a4a, s: 1.3 }, fx: { atk: 0.32, crit: 0.1, boss: 0.15 }, cost: { blade: 3, bolt: 1, horn: 1 }, text: '攻撃 +32%・会心 +10%・ボスへのダメージ +15%' },
  // charms
  c_cloth: { slot: 'c', name: '布のお守り', prop: { t: 'bell', s: 0.55 },  fx: { hp: 0.12 }, cost: { cloth: 6 }, text: '体力 +12%' },
  c_fang: { slot: 'c', name: '牙のお守り', prop: { t: 'claw', c: 0xf6efe0, s: 0.8 },  fx: { atk: 0.08 }, cost: { fang: 2, cloth: 4 }, text: '攻撃 +8%' },
  c_crystal: { slot: 'c', name: '結晶のお守り', prop: { t: 'flame', c: 0xb78cff, s: 0.8 },  fx: { cd: 0.18 }, cost: { crystal: 3, cloth: 4 }, text: 'スキル待ち -18%' },
  c_horn: { slot: 'c', name: '角のお守り', prop: { t: 'flame', c: 0xd9b44a, s: 0.9 },  fx: { gauge: 0.3 }, cost: { horn: 1, crystal: 2 }, text: '必殺ゲージ +30%' },
  c_bolt: { slot: 'c', name: '雷のお守り', prop: { t: 'flame', c: 0xfff06a, s: 0.9 }, fx: { cd: 0.12, gauge: 0.15 }, cost: { bolt: 2, cloth: 4 }, text: 'スキル待ち -12%・必殺ゲージ +15%' },
  c_gold: { slot: 'c', name: '金のランタン', prop: { t: 'flame', c: 0xffd77a, s: 1.1 },  fx: { atk: 0.1, hp: 0.1, revive: 0.6 }, cost: { gold: 1, horn: 1, crystal: 3 }, text: '攻撃・体力 +10%・救助が速い' },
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

// ===== new bosses made from the user's own pictures: 荒縄のガンテツ (red oni) and 氷梅御前ヒサメ (snow woman) =====
// numbers, stories and attacks from the 3D thread's new_bosses.js; their thrown rocks and plum petals use the shot shapes

Object.assign(ENEMIES, {
  hisame: { name: '氷梅御前ヒサメ', hp: 98000, atk: 255, spd: 3.6, radius: 1.5, range: 5.0, windup: 0.95, cd: 1.5, gauge: 0, armor: true, boss: true },
  gantetsu: { name: '荒縄のガンテツ', hp: 76000, atk: 225, spd: 2.9, radius: 2.0, range: 4.8, windup: 1.05, cd: 1.6, gauge: 0, armor: true, boss: true },
});
Object.assign(BOSSES, {
  hisame: { stars: 4, rec: 13, stage: 'peak', title: '吹雪をまとう梅の御前', color: '#7fb4ea', fx: 0xa8dcff, desc: '音もなくすべって近づき、梅の花びらと氷の柱でかこむ。足元の青い印から早めにはなれよう。',
    moves: ['梅吹雪', '氷柱の道', '白い世界', '袖のひと払い'], mat: 'crystal', mat2: 'cloth',
    patterns: { 1: ['sweep', 'petals', 'icepath', 'charge'], 2: ['sweep', 'petals', 'icepath', 'whiteout', 'charge', 'slam'], 3: ['petals', 'icepath', 'whiteout', 'slam', 'charge', 'combo'] } },
  gantetsu: { stars: 3, rec: 5, stage: 'peak', title: '山をゆらす荒縄の鬼', color: '#c8452e', fx: 0xffa24a, desc: '四股をふんで地面をゆらし、岩を投げる。動きは重いが、一発が大きい。',
    moves: ['四股の地ひびき', '岩なげ', '肩からの突進', '岩の雨'], mat: 'horn', mat2: 'crystal',
    patterns: { 1: ['sweep', 'slam', 'shiko', 'charge', 'rocks'], 2: ['sweep', 'slam', 'shiko', 'charge', 'rocks', 'ring', 'rockfall'], 3: ['slam', 'shiko', 'charge', 'rocks', 'rockfall', 'ring', 'combo'] } },
});

function newBossPattern(ai, p, t, sp, circleAt) {
  const a = ai.a, g = a.game, alive = () => g.heroes.filter(h => h.active);
  if (p === 'shiko') { // stamps two or three times; each stamp sends a ring out, near, far, then near again
    const n = ai.phase >= 2 ? 3 : 2, gap = 1.25 * sp, ev = []; a.tele = [];
    for (let k = 0; k < n; k++) {
      const at = 0.95 * sp + k * gap, far = k % 2 === 1;
      a.tele.push(g.telegraph({ owner: a, shape: far ? 'donut' : 'circle', x: a.pos.x, z: a.pos.z, r0: far ? 5.2 : 0, r: far ? 12 : 5.6, delay: at, hurts: 0, layer: k, color: 0xffa24a,
        onFire: tl => { g.teleHit(tl, a, 1.05, { knock: 7 }); g.world.fx.ring(a.pos, 0xffc27a, far ? 5 : 1, far ? 12 : 5.6, 0.45); g.world.fx.burst(a.pos.clone().setY(0.3), 0xa08070, 22, 8, 3, 0.7); g.shake(0.5); g.sfx('stomp'); } }));
      ev.push([Math.max(0, at - 0.52), () => { a.anim.setLoop(null); a.anim.play('stomp'); }]); // the foot lands 0.52 s into the move
    }
    ev.push([0.95 * sp + n * gap, () => a.tele = null]);
    a.act(null, 0.95 * sp + n * gap + 0.2, ev);
  }
  if (p === 'rocks') { // tears a rock out of the ground and throws it where a hero stands; it bursts there
    const n = ai.phase === 3 ? 3 : ai.phase === 2 ? 2 : 1, step = 1.0 * sp, ev = [];
    for (let k = 0; k < n; k++) {
      ev.push([k * step, () => { const h = alive()[k % Math.max(1, alive().length)] || t; ai.rockAt = { x: h.pos.x, z: h.pos.z }; a.faceTo(h.pos); a.anim.setLoop('windup'); circleAt(h.pos.x, h.pos.z, 3.0, step + 0.35, 1.25, { layer: k, color: 0xffa24a }); }]);
      ev.push([k * step + step * 0.72, () => { a.anim.setLoop(null); a.anim.play('throw'); g.sfx('enemyShot'); const q = ai.rockAt, from = a.forward(1.5).setY(3.2);
        Shots.lob(g, from, q, step * 0.28 + 0.35, 'rock', 1.1); }]); // lands as the circle under it fires
    }
    a.act(null, n * step + 0.7, ev);
  }
  if (p === 'rockfall') { // lifts both fists; rocks shaken loose from the peak come down around the heroes
    a.anim.play('pray'); g.sfx('roar'); g.banner('岩がふってくる！', 'warn');
    const n = ai.phase === 3 ? 15 : 10, ev = [];
    for (let i = 0; i < n; i++) ev.push([0.35 + i * 0.2, () => { const h = alive()[i % Math.max(1, alive().length)] || t; const x = clamp(h.pos.x + rr(-2.6, 2.6), -17, 17), z = clamp(h.pos.z + rr(-2.6, 2.6), -17, 17); circleAt(x, z, 2.2, 1.1, 0.95, { layer: i % 4, color: 0xffa24a });
      g.later(0.62, [[0, () => Shots.fall(g, { x, z }, 'rock', true, { life: 0.48, height: 9, scale: 1.25 })]]); }]);
    a.act(null, 0.35 + n * 0.2 + 0.4, ev);
  }
  if (p === 'petals') { // plum petals turn out of her raised hand in slow spirals; walk between the arms
    a.anim.play('pray'); g.banner('梅吹雪', 'warn'); const arms = ai.phase === 3 ? 5 : ai.phase === 2 ? 4 : 3, turns = 16, dir = rnd() < 0.5 ? 1 : -1, base = a.facing, ev = [];
    for (let i = 0; i < turns; i++) ev.push([0.42 + i * 0.13, () => { for (let k = 0; k < arms; k++) g.projectile({ owner: a, pos: a.pos.clone().setY(1.6), ang: base + k / arms * TAU + dir * i * 0.17, speed: 6.4, radius: 0.5, range: 20, mult: 0.22, color: i % 4 === 0 ? 0xffffff : 0xff6f86, size: 0.34, style: 'petal' }); if (i % 4 === 0) g.sfx('enemyShot'); }]);
    a.act(null, 0.42 + turns * 0.13 + 0.5, ev);
  }
  if (p === 'icepath') { // pillars of ice run along the ground from her to the heroes, one after the other
    const hs = alive().slice(0, ai.phase === 1 ? 2 : 4), ev = [], n = 6, w = 0.75 * sp; a.anim.setLoop('windup'); if (hs[0]) a.faceTo(hs[0].pos); a.tele = [];
    hs.forEach((h, j) => { const f = angTo(a.pos, h.pos); for (let k = 0; k < n; k++) { const r = 2.6 + k * 2.3; a.tele.push(circleAt(clamp(a.pos.x + Math.sin(f) * r, -17, 17), clamp(a.pos.z + Math.cos(f) * r, -17, 17), 1.35, w + k * 0.13 + j * 0.1, 0.85, { layer: (j + k) % 4, color: 0x8fd0ff })); } });
    ev.push([Math.max(0, w - 0.36), () => { a.anim.setLoop(null); a.anim.play('slam'); }]); ev.push([w + n * 0.13 + 0.4, () => a.tele = null]);
    a.act(null, w + n * 0.13 + 0.7, ev);
  }
  if (p === 'whiteout') { // the whole plaza turns white; the only calm place is right beside her, then that freezes too
    a.anim.setLoop('windup'); g.banner('白い世界！ ヒサメのそばへ', 'warn'); const w = 2.1 * sp; a.tele = [];
    const safe = g.safeMark && g.safeMark(a.pos.x, a.pos.z, 0, 5, w);   // a calm green ring where to stand
    a.tele.push(g.telegraph({ owner: a, shape: 'donut', x: a.pos.x, z: a.pos.z, r0: 5, r: 18, delay: w, hurts: 0, color: 0xbfe6ff, onFire: tl => { a.anim.setLoop(null); a.anim.play('roar'); g.teleHit(tl, a, 1.15, { knock: 4, slow: 2.5 }); g.world.fx.ring(a.pos, 0xe6f6ff, 5, 18, 0.7); g.world.fx.burst(a.pos.clone().setY(2), 0xffffff, 46, 14, 3, 1.0, true); g.shake(0.4); g.sfx('stomp');
      if (!a.alive || a.stun > 0) return;
      g.banner('今度は外へ！', 'warn'); g.safeMark && g.safeMark(a.pos.x, a.pos.z, 5.6, 9, 1.15);
      const inner = g.telegraph({ owner: a, shape: 'circle', x: a.pos.x, z: a.pos.z, r: 5.2, delay: 1.15, hurts: 0, layer: 1, color: 0x8fd0ff, onFire: tl => { g.teleHit(tl, a, 1.1, { knock: 7, slow: 2.5 }); g.world.fx.ring(a.pos, 0xbfe6ff, 1, 5.4, 0.5); g.sfx('stomp'); } });
      if (a.tele) a.tele.push(inner); } }));
    a.act(null, w + 1.7, [[w + 1.3, () => a.tele = null]]);
  }
}

// stand-ins when the painted body cannot be loaded (both are loaded only when the boss is chosen)
MODELS.gantetsu = Object.assign({}, MODELS.raigou, { id: 'gantetsu', scale: (MODELS.raigou.scale || 1) * 0.88 });
MODELS.hisame = Object.assign({}, MODELS.raigou, { id: 'hisame', style: 'ghost' });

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

// the battlefields: sky, fog and light colours for each
const STAGES = {
  town: { name: 'よるのまち広場', sky: 0x141a33, fog: 0x161c36, hemi: [0xa8b0ff, 0x3a2a2a, 1.35], sun: [0xdfe4ff, 1.5], warm: [0xffb36b, 0.55] },
  peak: { name: '雷雲の山頂', sky: 0x1a1c34, fog: 0x2a2c48, fogNear: 30, fogFar: 70, hemi: [0xb8c0ff, 0x2a2a3a, 1.25], sun: [0xe8ecff, 1.3], warm: [0xfff06a, 0.45] },
  keep: { name: '紅蓮の天守', sky: 0x2a0c0c, fog: 0x3a1210, fogNear: 28, fogFar: 64, hemi: [0xffb0a0, 0x3a1a10, 1.2], sun: [0xffd0b0, 1.1], warm: [0xff6a2a, 1.1] },
};
class World {
  constructor() {
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color(0x141a33);
    s.fog = new THREE.Fog(0x161c36, 26, 62);
    s.add(this.hemi = new THREE.HemisphereLight(0xa8b0ff, 0x3a2a2a, 1.35));
    const moon = this.sun = new THREE.DirectionalLight(0xdfe4ff, 1.5); moon.position.set(-12, 22, 10); s.add(moon);
    const warm = this.warm = new THREE.DirectionalLight(0xffb36b, 0.55); warm.position.set(10, 6, -12); s.add(warm);
    this.stage = null; this.setStage('town');
    this.fx = new FX(s);
  }
  // each boss can bring its own battlefield; the same plaza is used for the waves before it unless told otherwise
  setStage(name) {
    if (!STAGES[name]) name = 'town';
    if (name === this.stage) return;
    this.stage = name;
    if (this.arena) { this.scene.remove(this.arena); this.arena.traverse(o => { // give everything back, pictures too (the shared soft-light picture stays)
      if (o.geometry && !o.isSprite) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose();
      if (o.material) { if (o.material.map && o.material.map !== GLOW_TEX) o.material.map.dispose(); o.material.dispose(); } }); }
    this.arena = new THREE.Group(); this.scene.add(this.arena);
    this.lanterns = []; this.flicker = null;
    const st = STAGES[name];
    this.scene.background.setHex(st.sky); this.scene.fog.color.setHex(st.fog); this.scene.fog.near = st.fogNear || 26; this.scene.fog.far = st.fogFar || 62;
    this.hemi.color.setHex(st.hemi[0]); this.hemi.groundColor.setHex(st.hemi[1]); this.hemi.intensity = st.hemi[2];
    this.sun.color.setHex(st.sun[0]); this.sun.intensity = st.sun[1]; this.warm.color.setHex(st.warm[0]); this.warm.intensity = st.warm[1];
    this.baseSun = st.sun[1];
    this.sun.position.fromArray(st.sunPos || [-12, 22, 10]); this.warm.position.fromArray(st.warmPos || [10, 6, -12]);
    this.title = null;
    if (name.startsWith('title_')) { const d = TITLES[name.slice(6)]; this.title = d.build(this, this.arena); this.title.def = d; } // title screen scenes (05c_title.js)
    else if (name === 'town') this.buildArena(); else if (name === 'peak') this.buildPeak(); else this.buildKeep();
    this.mergeStatic(this.arena);
  }
  buildArena() {
    const s = this.arena;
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
  // lighter scene: bake every static, untextured, opaque piece of the town into one mesh per material
  mergeStatic(root) {
    const s = root || this.scene, groups = new Map(), drop = [];
    s.updateMatrixWorld(true);
    s.traverse(o => {
      if (!o.isMesh || o.isSkinnedMesh || o.material.map || o.material.transparent || o.userData.keep) return;
      const key = o.material.uuid; if (!groups.has(key)) groups.set(key, { mat: o.material, geos: [] });
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(o.matrixWorld); groups.get(key).geos.push(g); drop.push(o);
    });
    for (const o of drop) o.parent.remove(o);
    for (const { mat, geos } of groups.values()) {
      let n = 0; for (const g of geos) n += g.attributes.position.count;
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3); let off = 0;
      for (const g of geos) { pos.set(g.attributes.position.array, off * 3); nor.set(g.attributes.normal.array, off * 3); off += g.attributes.position.count; g.dispose(); }
      const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); mg.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      mg.computeBoundingSphere(); s.add(new THREE.Mesh(mg, mat));
    }
    // empty groups left behind
    const empty = []; s.traverse(o => { if (o.isGroup && !o.children.length) empty.push(o); }); for (const o of empty) o.parent && o.parent.remove(o);
  }
  // ---------- 雷雲の山頂: a rocky summit above the storm clouds ----------
  buildPeak() {
    const s = this.arena;
    const tex = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#2a2d3a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 140; i++) { const x = (i * 97) % w, y = (i * 61) % h, r = 18 + (i * 13) % 34; g.fillStyle = `hsl(${225 + (i % 4) * 6},10%,${22 + (i * 7) % 14}%)`; g.beginPath(); g.ellipse(x, y, r, r * 0.7, i, 0, TAU); g.fill(); }
      g.strokeStyle = 'rgba(255,230,120,.18)'; g.lineWidth = 3; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo((i * 83) % w, 0); for (let k = 1; k < 6; k++) g.lineTo((i * 83 + k * 37 * (k % 2 ? 1 : -1)) % w, k * h / 5); g.stroke(); } });
    if (tex) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(6, 6); }
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 1.5, 40), new THREE.MeshLambertMaterial({ color: tex ? 0xffffff : 0x3a3d4a, map: tex }));
    ground.rotation.x = -Math.PI / 2; s.add(ground);
    const cliff = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_R + 1.5, ARENA_R - 4, 14, 32, 1, true), new THREE.MeshLambertMaterial({ color: 0x23252f }));
    cliff.position.y = -7; s.add(cliff);
    const rock = new THREE.MeshLambertMaterial({ color: 0x4a4d5c }), rock2 = new THREE.MeshLambertMaterial({ color: 0x3a3c48 }), rope = new THREE.MeshLambertMaterial({ color: 0xd8c08a });
    const paper = new THREE.MeshBasicMaterial({ color: 0xf6f1e6 }), gold = new THREE.MeshLambertMaterial({ color: 0xd9b44a });
    for (let i = 0; i < 18; i++) { // jagged rocks around the edge
      const a = (i / 18) * TAU + 0.15, r = ARENA_R + 1.6 + (i % 3) * 1.2, hgt = 2 + (i * 5 % 4) * 1.4;
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(1.4 + (i % 3) * 0.5, 0), i % 2 ? rock : rock2); m.scale.set(1, hgt / 2, 1.1); m.position.set(Math.sin(a) * r, hgt / 2 - 0.4, Math.cos(a) * r); m.rotation.set(i * 0.7, i, 0); s.add(m);
    }
    // a great sacred boulder bound with a rope and paper streamers, and a small gilded shrine behind the plaza
    { const b = new THREE.Mesh(new THREE.DodecahedronGeometry(4, 1), rock); b.scale.set(1.3, 1.1, 1); b.position.set(0, 3.6, -(ARENA_R + 6)); s.add(b);
      const r = new THREE.Mesh(new THREE.TorusGeometry(4.9, 0.28, 6, 28), rope); r.position.set(0, 4.1, -(ARENA_R + 6)); r.rotation.x = Math.PI / 2 - 0.2; s.add(r);
      for (let i = 0; i < 5; i++) { const z = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, 0.04), paper); z.position.set(-3 + i * 1.5, 2.9, -(ARENA_R + 6) + 4.6); s.add(z); }
      for (const x of [-6, 6]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.3, 5, 8), gold); p.position.set(x, 2.5, -(ARENA_R + 3)); s.add(p); } }
    // storm clouds drifting below the summit
    const cloud = new THREE.MeshLambertMaterial({ color: 0x5a5e78 }), cloudD = new THREE.MeshLambertMaterial({ color: 0x3e4258 });
    for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU, r = ARENA_R + 9 + (i % 4) * 4;
      const c = new THREE.Mesh(new THREE.SphereGeometry(3 + (i % 3), 8, 6), i % 3 ? cloud : cloudD); c.scale.set(1.8, 0.5, 1.2); c.position.set(Math.sin(a) * r, -2 - (i % 3) * 1.5, Math.cos(a) * r); s.add(c); }
    // glowing thunder orbs on poles
    const glowM = new THREE.MeshBasicMaterial({ color: 0xfff06a });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.4, r = ARENA_R + 1.0, g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 2.6, 6), rock2); pole.position.y = 1.3; g.add(pole);
      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35, 0), glowM); orb.position.y = 2.8; g.add(orb);
      this.addGlow(g, 2.8, 0xfff06a, 2.4); g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); s.add(g); }
    this.stars(0xc8d0ff, 160);
    this.flicker = 'thunder';
  }
  // ---------- 紅蓮の天守: the burning top floor of a castle keep ----------
  buildKeep() {
    const s = this.arena;
    const tex = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#2a1812'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 16; y++) { const off = (y % 2) * 90; for (let x = -1; x < 4; x++) { g.fillStyle = `hsl(${18 + ((x + y) % 3) * 4},38%,${17 + ((x * 3 + y) % 4) * 2}%)`; g.fillRect(x * 180 + off + 2, y * 32 + 2, 176, 28); } } });
    if (tex) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(5, 5); }
    const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 1.5, 40), new THREE.MeshLambertMaterial({ color: tex ? 0xffffff : 0x4a2a1e, map: tex }));
    ground.rotation.x = -Math.PI / 2; s.add(ground);
    const emb = new THREE.Mesh(new THREE.RingGeometry(3.4, 3.9, 6), new THREE.MeshBasicMaterial({ color: 0xd9b44a, transparent: true, opacity: 0.5 }));
    emb.rotation.x = -Math.PI / 2; emb.position.y = 0.02; s.add(emb);
    const black = new THREE.MeshLambertMaterial({ color: 0x1a1418 }), plaster = new THREE.MeshLambertMaterial({ color: 0xe4dccb }), gold = new THREE.MeshLambertMaterial({ color: 0xd9b44a });
    const red = new THREE.MeshLambertMaterial({ color: 0x8a1e14 }), roof = new THREE.MeshLambertMaterial({ color: 0x2a2a34 }), ember = new THREE.MeshBasicMaterial({ color: 0xff7a2a });
    // a ring of pillars and lacquered rails around the floor
    for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, r = ARENA_R + 1.4;
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 7, 8), i % 2 ? red : black); p.position.set(Math.sin(a) * r, 3.5, Math.cos(a) * r); s.add(p); }
    const rail = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 1.4, 0.18, 5, 48), gold); rail.rotation.x = Math.PI / 2; rail.position.y = 1.1; s.add(rail);
    const beam = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 1.4, 0.4, 5, 48), black); beam.rotation.x = Math.PI / 2; beam.position.y = 7; s.add(beam);
    // castle roofs and walls in the distance, lit from below by fire
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + 0.3, r = ARENA_R + 14 + (i % 3) * 4, g = new THREE.Group(), w = 7 + (i % 3) * 2;
      const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 4, 5), plaster); wall.position.y = -1; g.add(wall);
      const base = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 1, 5.6), black); base.position.y = -3.2; g.add(base);
      const rf = new THREE.Mesh(new THREE.CylinderGeometry(0.3, w * 0.8, 2.4, 4), roof); rf.rotation.y = Math.PI / 4; rf.position.y = 2.2; g.add(rf);
      const ridge = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.5), gold); ridge.position.y = 3.5; g.add(ridge);
      g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); g.rotation.y = a; s.add(g); }
    // braziers with flames
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + 0.2, r = ARENA_R - 0.2, g = new THREE.Group();
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.35, 0.5, 8), black); bowl.position.y = 1.2; g.add(bowl);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.18, 1.0, 6), black); leg.position.y = 0.5; g.add(leg);
      const fl = new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 7), ember); fl.position.y = 1.9; fl.userData.keep = true; g.add(fl);
      this.addGlow(g, 1.9, 0xff6a2a, 3.2); g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r); s.add(g); }
    // a blood-red moon
    const moon = new THREE.Mesh(new THREE.SphereGeometry(3.5, 20, 14), new THREE.MeshBasicMaterial({ color: 0xff5a3a, fog: false })); moon.position.set(28, 30, -50); s.add(moon);
    if (glowTex()) { const mg = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xff4a2a, transparent: true, opacity: 0.55, fog: false, depthWrite: false, blending: THREE.AdditiveBlending })); mg.scale.set(22, 22, 1); mg.position.copy(moon.position); s.add(mg); }
    this.flicker = 'fire';
  }
  addGlow(parent, y, color, size) { if (!glowTex()) return; const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: 0.7, depthWrite: false, blending: THREE.AdditiveBlending }));
    sp.scale.set(size, size, 1); sp.position.y = y; parent.add(sp); this.lanterns.push(sp); }
  stars(color, n) { const sg = new THREE.BufferGeometry(), sp = [];
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, e = 0.25 + rnd() * 1.1, r = 90; sp.push(Math.cos(e) * Math.sin(a) * r, Math.sin(e) * r, Math.cos(e) * Math.cos(a) * r); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); this.arena.add(new THREE.Points(sg, new THREE.PointsMaterial({ color, size: 0.45, fog: false }))); }
  update(dt, t) {
    if (this.title) this.title.anim(t);
    this.lanterns.forEach((l, i) => l.material.opacity = 0.6 + Math.sin(t * 3 + i * 1.7) * 0.08 + Math.sin(t * 7.3 + i) * 0.04);
    // distant lightning on the summit, flickering firelight in the keep
    if (this.flicker === 'thunder') { this.boltT = (this.boltT || 3) - dt; if (this.boltT <= 0) { this.boltT = 2.5 + Math.random() * 4; this.flash = 0.25; }
      if (this.flash > 0) this.flash -= dt; this.sun.intensity = this.baseSun + (this.flash > 0 ? 2.2 * (this.flash / 0.25) : 0); }
    else if (this.flicker === 'fire') this.warm.intensity = 1.1 + Math.sin(t * 9) * 0.15 + Math.sin(t * 23) * 0.08;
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

// ===== shots: the look of every thrown or fired attack (original designs) =====
// Each style is a small group of meshes on shared geometry and materials, pooled, so a ring of 28 boss shots costs
// no new geometry. The look only: damage, speed, hit radius and range stay in the game's numbers.
// Rule for reading a fight: friends' shots are light and clean; foes' shots are darker or fiery and draw a red ring on
// the ground the exact size of what they hit.
const SHOT_STYLES = ['ball', 'drop', 'feather', 'gale', 'snow', 'umbrella', 'wisp', 'thunder', 'flame', 'rock', 'petal']; // new styles go at the end (the index travels to the second phone)
const FOE_SHOTS = new Set(['umbrella', 'wisp', 'thunder', 'flame', 'rock', 'petal']);
const Shots = (() => {
  let G = null, M = null; const pool = {}, live = [];
  const T = () => THREE;
  // a flat outline (x, y pairs) to a geometry facing +Z after rotateX, the first point leading
  function flat(pts, front) {
    const sh = new THREE.Shape(); pts.forEach(([x, y], i) => i ? sh.lineTo(x, y) : sh.moveTo(x, y));
    const g = new THREE.ShapeGeometry(sh); g.rotateX(front ? Math.PI / 2 : -Math.PI / 2); return g;
  }
  // thick line segments in one plane, for the snow crystal and the lightning
  function strokes(list) {
    const v = [];
    for (const [ax, ay, bx, by, w] of list) {
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2;
      v.push(ax + nx, ay + ny, 0, ax - nx, ay - ny, 0, bx + nx, by + ny, 0, bx + nx, by + ny, 0, ax - nx, ay - ny, 0, bx - nx, by - ny, 0);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); return g;
  }
  function geos() {
    if (G) return G;
    G = {};
    G.ball = new THREE.SphereGeometry(1, 10, 8);
    // water drop: round head forward, a long tail behind (unit head radius 0.5)
    const lp = [];
    for (let i = 0; i <= 8; i++) { const y = -1.5 + 1.5 * i / 8; lp.push(new THREE.Vector2(0.5 * Math.pow(1 - y / -1.5, 0.75), y)); }
    for (let i = 1; i <= 6; i++) { const a = (i / 6) * Math.PI / 2; lp.push(new THREE.Vector2(0.5 * Math.cos(a), 0.5 * Math.sin(a))); }
    lp[lp.length - 1].x = 0;
    G.drop = new THREE.LatheGeometry(lp, 10); G.drop.rotateX(Math.PI / 2);
    G.gem = new THREE.IcosahedronGeometry(1, 0);
    G.orb = new THREE.IcosahedronGeometry(1, 1);
    // feather: quill forward, vane with two notches, soft tip behind (length 1)
    const fp = [[0, 0.5], [0.03, 0.36], [0.13, 0.22], [0.17, 0.02], [0.1, -0.02], [0.16, -0.08], [0.14, -0.3], [0.06, -0.48], [0, -0.5],
      [-0.07, -0.44], [-0.12, -0.24], [-0.07, -0.2], [-0.13, -0.12], [-0.15, 0.1], [-0.1, 0.26], [-0.03, 0.36]];
    G.feather = flat(fp, true);
    G.featherGlow = flat(fp.map(([x, y]) => [x * 1.7, y * 1.18]), true);
    // crescent blade, bulging forward, half width 1
    const cp = [];
    for (let i = 0; i <= 14; i++) { const a = -1.25 + 2.5 * i / 14; cp.push([Math.sin(a), Math.cos(a) * 0.55 - 0.2]); }
    for (let i = 14; i >= 0; i--) { const a = -1.25 + 2.5 * i / 14; cp.push([Math.sin(a) * 0.86, Math.cos(a) * 0.22 - 0.12]); }
    G.crescent = flat(cp, true);
    // snow crystal: six arms with side branches, radius 1, in its own plane
    const sl = [];
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), at = (r, d, l) => { const bx = c * r, by = s * r, b2 = a + d; return [bx, by, bx + Math.cos(b2) * l, by + Math.sin(b2) * l, 0.09]; };
      sl.push([0, 0, c, s, 0.15], at(0.5, 0.75, 0.36), at(0.5, -0.75, 0.36), at(0.78, 0.8, 0.2), at(0.78, -0.8, 0.2));
    }
    G.snow = strokes(sl);
    // paper umbrella canopy, apex forward, with ribs
    G.canopy = new THREE.ConeGeometry(1, 0.5, 8, 1, true); G.canopy.rotateX(Math.PI / 2);
    G.ribs = new THREE.EdgesGeometry(new THREE.ConeGeometry(1.01, 0.5, 8, 1, true)); G.ribs.rotateX(Math.PI / 2);
    G.stick = new THREE.CylinderGeometry(0.06, 0.06, 1.1, 5); G.stick.rotateX(Math.PI / 2); G.stick.translate(0, 0, -0.3);
    // flame tongue around the dark wisp
    G.tongue = new THREE.ConeGeometry(0.35, 1.1, 6); G.tongue.rotateZ(-Math.PI / 2); G.tongue.translate(0.95, 0, 0);
    // three lightning shapes, swapped while it flies
    G.bolts = [0, 1, 2].map(seed => { let s = seed * 97 + 13; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280; const sg = [];
      for (let b = 0; b < 3; b++) { let a = r() * Math.PI * 2, x = 0, y = 0; for (let j = 0; j < 4; j++) { const nx = x + Math.cos(a) * 0.32, ny = y + Math.sin(a) * 0.32; sg.push([x, y, nx, ny, 0.07]); x = nx; y = ny; a += (r() - 0.5) * 2.2; } }
      return strokes(sg); });
    G.rock = new THREE.DodecahedronGeometry(1, 0);
    // plum blossom: five round petals, radius 1, facing up
    const bp = []; for (let i = 0; i < 60; i++) { const th = i / 60 * Math.PI * 2, r = 0.5 + 0.5 * Math.pow(Math.abs(Math.cos(th * 2.5)), 0.55); bp.push([Math.cos(th) * r, Math.sin(th) * r]); }
    G.blossom = flat(bp, false);
    // a fading streak behind, crossed so it reads from above and from the side (length 1 backwards)
    const tv = [], tc = [];
    for (const [ux, uy] of [[1, 0], [0, 0.35]]) {   // flat and wide, with a thin upright fin so it still reads from the side
      const P = (w, z) => [ux * w, uy * w, z];
      tv.push(...P(0.5, 0), ...P(-0.5, 0), ...P(0.1, -1), ...P(0.1, -1), ...P(-0.5, 0), ...P(-0.1, -1));
      tc.push(1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0);
    }
    G.trail = new THREE.BufferGeometry(); G.trail.setAttribute('position', new THREE.Float32BufferAttribute(tv, 3)); G.trail.setAttribute('color', new THREE.Float32BufferAttribute(tc, 3));
    G.ring = new THREE.RingGeometry(0.82, 1, 28); G.ring.rotateX(-Math.PI / 2);
    G.disc = new THREE.CircleGeometry(0.82, 20); G.disc.rotateX(-Math.PI / 2);
    return G;
  }
  function mats() {
    if (M) return M;
    const add = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const solid = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, side: THREE.DoubleSide });
    const trail = color => new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    M = {
      water: solid(0x7fe6cf, 0.88), waterGlow: add(0x6dffc8, 0.35), white: solid(0xffffff), waterTrail: trail(0x5fd8c0),
      feather: solid(0x4b3a7e), featherGlow: add(0xc7b0ff, 0.75), featherTrail: trail(0x8f78ff),
      gale: add(0xe9e0ff, 0.85), galeIn: add(0xb18cff, 0.7), galeTrail: trail(0xa088ff),
      snow: solid(0xeef9ff), snowGlow: add(0x7cc8ff, 0.5), snowTrail: trail(0x7fc0ff),
      paper: solid(0xd8467e), rib: new THREE.LineBasicMaterial({ color: 0x3a0f22 }), stick: solid(0x4a2a1a), paperTrail: trail(0xb03068),
      wisp: solid(0x241031), wispFire: add(0xb070ff, 0.6), wispTongue: add(0xff6ac0, 0.8), wispTrail: trail(0x7a3cc0),
      bolt: add(0xfff4a0, 0.95), boltCore: add(0xfff8d8, 0.95), boltGlow: add(0xffd040, 0.4), boltTrail: trail(0xffc030),
      fire: add(0xff4a2a, 0.9), fireIn: add(0xffc040, 0.9), fireTrail: trail(0xff3a10),
      rock: new THREE.MeshLambertMaterial({ color: 0xa08a72, emissive: 0x2a2018, flatShading: true }), rockTrail: trail(0x6a5040),
      plum: solid(0xff7a95), plumWhite: solid(0xfff2f5), plumCore: solid(0xffd257),
      foeRing: add(0xff2a2a, 0.6),
    };
    return M;
  }
  const mesh = (g, m, ...xf) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; if (xf.length) { o.position.set(xf[0] || 0, xf[1] || 0, xf[2] || 0); if (xf[3]) o.scale.setScalar(xf[3]); } return o; };
  // build one shot of a style; parts are looked up in update()
  function build(style) {
    const g = geos(), m = mats(), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
    const P = { root, body };
    const trail = (mt, w, len) => { const t = mesh(g.trail, mt); t.userData = { w, len }; root.add(t); P.trail = t; }; // width in body units, length in metres
    if (style === 'drop') { body.add(mesh(g.drop, m.water)); body.add(mesh(g.drop, m.waterGlow, 0, 0, 0, 1.3)); body.add(mesh(g.gem, m.white, 0.12, 0.16, 0.12, 0.12)); trail(m.waterTrail, 0.6, 1.0); }
    else if (style === 'feather') { body.add(mesh(g.featherGlow, m.featherGlow)); body.add(mesh(g.feather, m.feather, 0, 0.01, 0)); trail(m.featherTrail, 0.25, 0.9); }
    else if (style === 'gale') {
      body.add(mesh(g.crescent, m.gale)); body.add(mesh(g.crescent, m.galeIn, 0, 0.02, -0.08, 0.8));
      P.f = [-0.55, 0, 0.55].map(x => { const f = mesh(g.feather, m.feather, x, 0.05, 0.1 - Math.abs(x) * 0.35, 0.5); body.add(f); return f; });
      trail(m.galeTrail, 1.2, 1.0);
    }
    else if (style === 'snow') { body.add(mesh(g.snow, m.snowGlow, 0, 0, -0.01, 1.3)); body.add(mesh(g.snow, m.snow)); body.add(mesh(g.gem, m.white, 0, 0, 0.02, 0.22)); trail(m.snowTrail, 0.6, 1.0); }
    else if (style === 'umbrella') { body.add(mesh(g.canopy, m.paper)); body.add(new THREE.LineSegments(g.ribs, m.rib)); body.add(mesh(g.stick, m.stick)); trail(m.paperTrail, 0.7, 1.2); }
    else if (style === 'wisp') {
      body.add(mesh(g.orb, m.wisp, 0, 0, 0, 0.76)); body.add(mesh(g.orb, m.wispFire));
      P.spin = new THREE.Group(); body.add(P.spin); for (let k = 0; k < 2; k++) { const t = mesh(g.tongue, m.wispTongue); t.rotation.z = k * 3.1; t.rotation.y = k * 0.7; P.spin.add(t); }
      trail(m.wispTrail, 0.9, 1.6);
    }
    else if (style === 'thunder') {
      body.add(mesh(g.orb, m.boltGlow)); body.add(mesh(g.orb, m.boltCore, 0, 0, 0, 0.5));
      P.bolts = g.bolts.map(b => { const o = mesh(b, m.bolt, 0, 0, 0, 0.95); body.add(o); return o; });
      trail(m.boltTrail, 0.8, 1.4);
    }
    else if (style === 'flame') { body.add(mesh(g.crescent, m.fire)); body.add(mesh(g.crescent, m.fireIn, 0, 0.02, -0.06, 0.72)); trail(m.fireTrail, 1.4, 1.6); }
    else if (style === 'rock') { body.add(mesh(g.rock, m.rock)); trail(m.rockTrail, 0.8, 1.0); }
    else if (style === 'petal') { P.petal = mesh(g.blossom, m.plum); body.add(P.petal); body.add(mesh(g.gem, m.plumCore, 0, 0.03, 0, 0.18)); } // many at once: two meshes, no trail
    else { P.ballMat = new THREE.MeshBasicMaterial({ color: 0xffffff }); body.add(mesh(g.ball, P.ballMat)); }
    if (FOE_SHOTS.has(style) && style !== 'petal') { P.ring = mesh(g.ring, m.foeRing); root.add(P.ring); } // a blossom is itself the size of what it hits
    return P;
  }
  // visual size from the real hit radius, so what you see is what hits
  const SIZE = { drop: 1.6, feather: 2.8, gale: 1.15, snow: 1.0, umbrella: 1.0, wisp: 1.0, thunder: 1.0, flame: 1.0, rock: 0.85, petal: 1.0 };
  function make(style, radius, size, color) {
    if (!SHOT_STYLES.includes(style)) style = 'ball';
    const list = pool[style] || (pool[style] = []), P = list.pop() || build(style);
    P.style = style; P.t = rnd() * 10; P.radius = radius;
    const s = style === 'ball' ? (size || 0.25) : radius * SIZE[style];
    P.body.scale.setScalar(s); P.body.rotation.set(0, 0, 0); P.root.rotation.set(0, 0, 0);
    if (P.trail) { const u = P.trail.userData; P.trail.scale.set(u.w * s, u.w * s, u.len); P.trail.position.z = -0.3 * s; }
    if (P.ballMat) P.ballMat.color.setHex(color || 0xffffff);
    if (P.petal) P.petal.material = color === 0xffffff ? mats().plumWhite : mats().plum;
    if (P.ring) P.ring.scale.setScalar(radius);
    return P;
  }
  function release(P) { if (!P) return; P.root.parent && P.root.parent.remove(P.root); (pool[P.style] || (pool[P.style] = [])).push(P); }
  // motion of the shape itself while it flies (y is the flight height, so the foe ring stays on the ground)
  function update(P, dt, ang, y) {
    P.t += dt; const t = P.t, b = P.body;
    P.root.rotation.y = ang;
    if (P.style === 'drop') { const w = 1 + Math.sin(t * 22) * 0.07; b.scale.y = b.scale.x * w; }
    else if (P.style === 'feather') { b.rotation.z = Math.sin(t * 13) * 0.35; b.position.y = Math.sin(t * 9) * 0.04; }
    else if (P.style === 'gale') { P.f.forEach((f, i) => { f.rotation.z = Math.sin(t * 16 + i * 2) * 0.8; }); const s = 1 + Math.sin(t * 30) * 0.04; b.children[0].scale.set(s, 1, s); }
    else if (P.style === 'snow') { P.root.rotation.y = 0; b.rotation.set(-0.85, 0, t * 7); }
    else if (P.style === 'umbrella') b.rotation.z = t * 11;
    else if (P.style === 'wisp') { P.spin.rotation.x = t * 5; P.spin.rotation.z = t * 3.3; const s = 1 + Math.sin(t * 17) * 0.06; b.children[1].scale.setScalar(s); }
    else if (P.style === 'thunder') { const k = Math.floor(t * 18) % 3; P.bolts.forEach((o, i) => { o.visible = i === k; }); P.bolts[k].rotation.set(t * 7, t * 5, t * 9); }
    else if (P.style === 'flame') { const s = 1 + Math.sin(t * 25) * 0.08 + Math.sin(t * 41) * 0.05; b.children[0].scale.set(s, 1, 2 - s); }
    else if (P.style === 'rock') b.rotation.set(t * 6, t * 2, t * 4.5);
    else if (P.style === 'petal') b.rotation.set(-0.5, t * 4, 0);
    if (P.ring) P.ring.position.y = 0.05 - y;
  }
  // the color of the little bits it sheds
  const DUST = { petal: 0xff9ab0, ball: null, drop: 0x8dffd8, feather: 0x9f86ff, gale: 0xd6c8ff, snow: 0xcfefff, umbrella: 0xff6fb5, wisp: 0xa060ff, thunder: 0xffe070, flame: 0xff6a2a, rock: 0x8a7a68 };
  function shed(fx, P, pos, color) {
    const c = DUST[P.style] ?? color, st = P.style;
    if (st === 'drop') { if (rnd() < 0.5) fx.small.emit(pos.x, pos.y, pos.z, rr(-0.4, 0.4), 0.4, rr(-0.4, 0.4), c, 0.35, 6); }
    else if (st === 'flame' || st === 'wisp') { if (rnd() < 0.8) fx.small.emit(pos.x + rr(-0.2, 0.2), pos.y, pos.z + rr(-0.2, 0.2), 0, 1.2, 0, c, 0.4); }
    else if (st === 'thunder') { if (rnd() < 0.5) fx.small.emit(pos.x + rr(-0.4, 0.4), pos.y + rr(-0.3, 0.3), pos.z + rr(-0.4, 0.4), 0, 0, 0, c, 0.12); }
    else if (st === 'gale' || st === 'feather') { if (rnd() < 0.35) fx.small.emit(pos.x, pos.y, pos.z, 0, 0.2, 0, c, 0.25); }
    else if (st === 'petal') { if (rnd() < 0.08) fx.small.emit(pos.x, pos.y, pos.z, 0, -0.3, 0, c, 0.4); }
    else if (rnd() < 0.6) fx.small.emit(pos.x, pos.y, pos.z, 0, 0.3, 0, c, 0.3);
  }
  // as it leaves: `record` is false on the second phone, which receives the ring and slash parts as events
  function launch(fx, style, pos, ang, color, record = true) {
    const c = DUST[style] ?? color, foe = FOE_SHOTS.has(style);
    if (style === 'drop') fx.burst(pos, 0xbfffee, 6, 2, 2.5, 0.35);
    else if (style === 'feather') { fx.burst(pos, c, 3, 1.5, 0.5, 0.25); if (record) fx.slash(pos, ang, 0xc8b8ff, 0.7, false, pos.y); }
    else if (style === 'gale') { fx.burst(pos, c, 10, 4, 1, 0.35); if (record) fx.slash(pos, ang, 0xe0d6ff, 1.5, false, pos.y); }
    else if (style === 'snow') fx.burst(pos, 0xeaf8ff, 6, 2, 1, 0.35);
    else if (foe) fx.burst(pos, c, 3, 1.5, 1, 0.3);
  }
  function hit(fx, style, pos, ang, color, record = true) {
    const c = DUST[style] ?? color;
    if (style === 'drop') { fx.burst(pos, 0x9fffe6, 10, 3, 3.2, 0.45); fx.burst(pos, 0xffffff, 4, 1.5, 2, 0.3); }
    else if (style === 'feather') { fx.burst(pos, c, 6, 3, 1, 0.3); fx.burst(pos, 0x3a2a66, 4, 2, 2.5, 0.5); if (record && rnd() < 0.5) fx.slash(pos, ang + rr(-0.6, 0.6), 0xd6c8ff, 0.55, false, pos.y); }
    else if (style === 'gale') { fx.burst(pos, c, 8, 4, 1.5, 0.35); }
    else if (style === 'snow') { fx.burst(pos, 0xf0fbff, 12, 4, 2.5, 0.45); fx.burst(pos, 0x8fd4ff, 5, 2, 1, 0.3); }
    else if (style === 'umbrella') { fx.burst(pos, c, 8, 3, 2, 0.4); fx.burst(pos, 0xffe0ec, 4, 2, 3, 0.5); }
    else if (style === 'wisp') { fx.burst(pos, c, 10, 3, 1.5, 0.4); fx.burst(pos, 0xff70c0, 4, 2, 2, 0.3); }
    else if (style === 'thunder') { fx.burst(pos, 0xfff6c0, 10, 5, 1, 0.25); }
    else if (style === 'flame') { fx.burst(pos, c, 10, 3, 2.5, 0.45); fx.burst(pos, 0xffd060, 4, 2, 2, 0.3); }
    else if (style === 'rock') { fx.burst(pos, c, 10, 4, 3, 0.55); }
    else if (style === 'petal') { fx.burst(pos, 0xff9ab0, 6, 2, 1.5, 0.4); }
    else fx.burst(pos, color, 8, 3, 1.5, 0.35);
  }
  function fizzle(fx, style, pos, color) { fx.burst(pos, DUST[style] ?? color, 4, 1.5, 1, 0.3); }
  // short-lived shapes that are not shots: テンジ's falling feathers, ガンテツ's falling and thrown rocks
  const LAND = { feather: [0xe6dcff, 5, 2.5, 1.5, 0.4], rock: [0x8a7462, 16, 6, 3, 0.6] };
  function fall(game, pos, style = 'feather', record = true, o = {}) {
    const life = o.life || 0.2, h = o.height || 3.4, sc = o.scale || (style === 'rock' ? 1.2 : 1.5);
    const P = make(style, 0.42, 0, 0); P.root.position.set(pos.x, h, pos.z); P.root.rotation.y = rnd() * TAU; game.world.scene.add(P.root);
    P.body.scale.setScalar(sc); if (P.trail) P.trail.visible = style !== 'rock';
    live.push({ P, t: 0, life, h, x: pos.x, z: pos.z, game, style });
    if (record && game.netLog) game.rec('f', Math.round(pos.x * 10), Math.round(pos.z * 10), SHOT_STYLES.indexOf(style), Math.round(life * 100), Math.round(h * 10), Math.round(sc * 100));
  }
  function lob(game, from, to, dur, style = 'rock', sc = 1.1, record = true) {
    const P = make(style, 0.42, 0, 0); P.body.scale.setScalar(sc); if (P.trail) P.trail.visible = false; P.root.position.copy(from); game.world.scene.add(P.root);
    live.push({ P, t: 0, life: dur, lob: true, fx: from.x, fy: from.y, fz: from.z, x: to.x, z: to.z, game, style });
    if (record && game.netLog) game.rec('k', Math.round(from.x * 10), Math.round(from.z * 10), Math.round(to.x * 10), Math.round(to.z * 10), Math.round(dur * 100), SHOT_STYLES.indexOf(style), Math.round(sc * 100));
  }
  function tick(dt) {
    for (let i = live.length - 1; i >= 0; i--) {
      const it = live[i]; it.t += dt; const f = Math.min(1, it.t / it.life), P = it.P;
      if (it.lob) { P.root.position.set(lerp(it.fx, it.x, f), lerp(it.fy, 0.4, f) + Math.sin(f * Math.PI) * 2.6, lerp(it.fz, it.z, f)); P.body.rotation.set(it.t * 7, it.t * 3, it.t * 5); }
      else { P.root.position.y = it.h - (it.h - 0.3) * f * f; if (it.style === 'rock') P.body.rotation.set(it.t * 6, it.t * 2, 0); else { P.body.rotation.x = -1.2 + f * 0.6; P.body.rotation.z = Math.sin(it.t * 30) * 0.5; } }
      if (f >= 1) { const L = LAND[it.style] || LAND.feather; it.game.world.fx.burst({ x: it.x, y: 0.3, z: it.z }, L[0], L[1], L[2], L[3], L[4]); release(P); live.splice(i, 1); }
    }
  }
  function clearAll() { for (const it of live) release(it.P); live.length = 0; }
  return { make, release, update, shed, launch, hit, fizzle, fall, lob, tick, clearAll, styleIndex: s => Math.max(0, SHOT_STYLES.indexOf(s)), styleAt: i => SHOT_STYLES[i] || 'ball' };
})();

// ===== title screen scenes: painted sky, a small set, and where the troupe and the camera stand =====
// Everything static is baked into one lit and one glowing mesh with vertex colours, so a whole scene is a handful of draw calls.
class Bake {
  constructor() { this.lit = []; this.glow = []; this.m = new THREE.Matrix4(); this.base = new THREE.Matrix4(); this.e = new THREE.Euler(); this.q = new THREE.Quaternion(); }
  // move everything added next to a place (a house, a stall)
  at(x = 0, y = 0, z = 0, ry = 0, s = 1) { this.base.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(0, ry, 0)), new THREE.Vector3(s, s, s)); return this; }
  add(geo, color, x = 0, y = 0, z = 0, o = {}) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone(); geo.dispose();
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal') g.deleteAttribute(n);
    const s = o.s || [1, 1, 1];
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromEuler(this.e.set(o.rx || 0, o.ry || 0, o.rz || 0)), new THREE.Vector3(s[0], s[1], s[2]));
    g.applyMatrix4(this.m).applyMatrix4(this.base); if (o.flat) g.computeVertexNormals();
    (o.glow ? this.glow : this.lit).push({ g, c: new THREE.Color(color), c2: o.top !== undefined ? new THREE.Color(o.top) : null });
    return this;
  }
  box(w, h, d, color, x, y, z, o) { return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, o); }
  cyl(r0, r1, h, n, color, x, y, z, o) { return this.add(new THREE.CylinderGeometry(r0, r1, h, n), color, x, y, z, o); }
  ball(r, color, x, y, z, o) { return this.add(new THREE.SphereGeometry(r, 10, 7), color, x, y, z, o); }
  // gabled roof (ridge along x), eaves at y
  gable(w, h, d, color, x, y, z, o = {}) {
    const a = w / 2, b = d / 2, P = [[-a, 0, b], [a, 0, b], [a, h, 0], [-a, h, 0], [a, 0, -b], [-a, 0, -b]], F = [[0, 1, 2], [0, 2, 3], [4, 5, 3], [4, 3, 2], [1, 4, 2], [5, 0, 3], [0, 5, 4], [0, 4, 1]], v = [];
    for (const f of F) for (const i of f) v.push(...P[i]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
    return this.add(g, color, x, y, z, o);
  }
  mesh(list, mat) {
    if (!list.length) return null; let n = 0; for (const l of list) n += l.g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let k = 0;
    for (const { g, c, c2 } of list) { const p = g.attributes.position.array; P.set(p, k * 3); N.set(g.attributes.normal.array, k * 3);
      let y0 = 1e9, y1 = -1e9; if (c2) for (let i = 1; i < p.length; i += 3) { y0 = Math.min(y0, p[i]); y1 = Math.max(y1, p[i]); }
      for (let i = 0; i < p.length / 3; i++) { const f = c2 ? (p[i * 3 + 1] - y0) / (y1 - y0 || 1) : 0; C[(k + i) * 3] = c.r + (c2 ? (c2.r - c.r) * f : 0); C[(k + i) * 3 + 1] = c.g + (c2 ? (c2.g - c.g) * f : 0); C[(k + i) * 3 + 2] = c.b + (c2 ? (c2.b - c.b) * f : 0); }
      k += p.length / 3; g.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
    const m = new THREE.Mesh(g, mat); m.userData.keep = true; m.matrixAutoUpdate = false; return m;
  }
  into(root) { for (const m of [this.mesh(this.lit, new THREE.MeshLambertMaterial({ vertexColors: true })), this.mesh(this.glow, new THREE.MeshBasicMaterial({ vertexColors: true }))]) if (m) root.add(m); }
}
const lin = (g, x0, y0, x1, y1, stops) => { const gr = g.createLinearGradient(x0, y0, x1, y1); if (gr) stops.forEach(([p, c]) => gr.addColorStop(p, c)); return gr || '#000'; };
const rad = (g, x, y, r0, r1, stops) => { const gr = g.createRadialGradient(x, y, r0, x, y, r1); if (gr) stops.forEach(([p, c]) => gr.addColorStop(p, c)); return gr || '#000'; };
// painted boards
const board = (tex, w, h, x, y, z, o = {}) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, color: o.color ?? 0xffffff, transparent: !o.solid, opacity: o.opacity ?? 1, fog: false, depthWrite: !!o.solid, blending: o.add ? THREE.AdditiveBlending : THREE.NormalBlending }));
  m.position.set(x, y, z); m.userData.keep = true; if (o.order !== undefined) m.renderOrder = o.order; return m; };
const skyBoard = (stops, extra) => board(canvasTex(256, 512, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, stops); g.fillRect(0, 0, w, h); extra && extra(g, w, h); }), 300, 170, 0, 34, -95, { solid: true, order: -10 });
// drifting picture-scroll mist: a few long rounded bars, cut as one shape
const mistTex = (seed, c0, c1) => canvasTex(1024, 256, (g, w, h) => { let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, bar = (x, y, L, b) => { g.moveTo(x + b / 2, y); g.arc(x + L - b / 2, y + b / 2, b / 2, -Math.PI / 2, Math.PI / 2); g.arc(x + b / 2, y + b / 2, b / 2, Math.PI / 2, Math.PI * 1.5); };
  for (let i = 0; i < 5; i++) r(); g.fillStyle = lin(g, 0, 30, 0, h - 20, [[0, c1], [1, c0]]); g.beginPath(); const L0 = 560 + r() * 160, x0 = 130 + r() * 120; bar(x0, 104, L0, 46); bar(x0 + L0 * (0.12 + r() * 0.15), 60, L0 * 0.52, 46); bar(x0 - 90 + r() * 60, 148, L0 * (0.45 + r() * 0.1), 40); bar(x0 + L0 * 0.62, 148, L0 * 0.34 + 90, 34); g.fill('nonzero'); });
const glowSprites = (pts, color, size, opacity = 0.8) => { // many soft lights in one draw call
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ map: glowTex(), color, size, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); p.frustumCulled = false; return p; };
// a paper lantern: bulging body, darker rims
const chochin = (B, x, y, z, s = 1, c = 0xe8452a, top = 0xffb060) => { B.add(new THREE.SphereGeometry(0.42 * s, 10, 8), c, x, y, z, { s: [1, 1.22, 1], glow: true, top }); for (const d of [-0.5, 0.5]) B.cyl(0.22 * s, 0.22 * s, 0.1 * s, 8, 0x1b1612, x, y + d * s, z); };
const rope = (B, a, b, sag, n, col = 0x1a1420) => { const pts = []; for (let i = 0; i <= n; i++) { const f = i / n; pts.push([lerp(a[0], b[0], f), lerp(a[1], b[1], f) - Math.sin(f * Math.PI) * sag, lerp(a[2], b[2], f)]); }
  B.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n * 2, 0.03, 4), col); return pts; };

const TITLES = {
  // ---------- a boat among floating lanterns, fireworks over the river ----------
  river: {
    stage: { sky: 0x06222e, fog: 0x0f3f4a, fogNear: 22, fogFar: 80, hemi: [0xa8e0e8, 0x7a4a2a, 1.9], sun: [0xfff0dc, 2.1], sunPos: [-5, 8, 12], warm: [0xffa050, 1.6], warmPos: [6, 4, -10] },
    spots: [[-0.66, 0, 5.2], [0.68, 0, 5.25], [-1.72, 0, 4.0], [1.74, 0, 4.0]],
    spotsL: [[-0.7, 0, 5.0], [0.75, 0, 5.2], [-2.05, 0, 5.0], [1.9, 0, 4.2]],
    cam: { p: [[0, 3.1, 13.2], [0, 0.95, 4]], l: [[2.5, 2.5, 11.8], [2.5, 1.35, 3.6]] }, sway: 0.7,
    build(W, s) {
      s.add(skyBoard([[0, '#03101c'], [0.4, '#06283a'], [0.68, '#0f5a68'], [0.79, '#5b9a8c'], [0.84, '#f0b878'], [1, '#f0b878']])); W.stars(0xd8fff4, 180);
      const waterT = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#0a3542'; g.fillRect(0, 0, w, h); for (let i = 0; i < 230; i++) { const x = (i * 197) % w, y = (i * 83) % h, L = 26 + (i * 31) % 90; g.fillStyle = i % 5 ? `rgba(${40 + i % 30},${130 + i % 50},${140 + i % 40},.28)` : 'rgba(255,190,110,.30)'; for (const o of [0, -w]) { g.beginPath(); g.ellipse(x + o + L / 2, y, L / 2, 1.6 + i % 3, 0, 0, TAU); g.fill(); } } });
      if (waterT) { waterT.wrapS = waterT.wrapT = THREE.RepeatWrapping; waterT.repeat.set(14, 18); waterT.anisotropy = 4; }
      const water = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshBasicMaterial({ map: waterT, color: 0xd8f0f0 })); water.rotation.x = -Math.PI / 2; water.position.set(0, -0.75, -36); water.userData.keep = true; s.add(water);
      const B = new Bake(), lights = [], refl = [];
      // both banks: stone wall, houses facing the river, willows, strings of lanterns
      for (const k of [-1, 1]) { B.at(); B.box(3, 2.6, 60, 0x5a6a70, k * 9.6, -0.2, -24); B.box(3.2, 0.2, 60, 0x8a9a98, k * 9.6, 1.15, -24);
        for (let i = 0; i < 10; i++) { const z = 2 - i * 5.4, h = 3 + (i * 7 + (k > 0 ? 3 : 0)) % 3 * 0.7, w = 4.7; B.at(k * 12.4, 1.2, z, -k * Math.PI / 2);
          B.box(w, h, 4, i % 2 ? 0x7a5a44 : 0xb09a7c, 0, h / 2, 0); B.gable(w + 0.7, 1.9, 5.2, 0x1f3a48, 0, h, 0); B.box(w + 0.4, 0.14, 1.2, 0x28485a, 0, h * 0.55, 2.4, { rx: 0.3 });
          for (const q of [-1, 0, 1]) B.box(1.05, 0.95, 0.06, 0xffb860, q * 1.4, h * 0.27, 2.04, { glow: true, top: 0xffe0a0 }); for (const q of [-1, 1]) B.box(1.3, 0.7, 0.06, i % 3 ? 0xffa850 : 0x2a3038, q * 1.15, h * 0.78, 2.04, { glow: true });
          chochin(B, 1.9, h * 0.42, 2.9, 0.9); B.at(); const lx = k * 9.5; lights.push([lx, 1.2 + h * 0.42, z - k * 1.9]); refl.push([k * 7.3, z + 3.2, 0.9]); }
        for (let i = 0; i < 4; i++) { const z = -1 - i * 11, x = k * 8.9; B.at(x, 1.1, z); B.cyl(0.13, 0.22, 3.4, 6, 0x3a2e28, 0, 1.6, 0, { rz: k * 0.12 }); for (let j = 0; j < 30; j++) { const a = j * 2.4, r = 0.35 + (j % 5) * 0.3, L = 1.9 + (j * 7 % 5) * 0.42; B.add(new THREE.ConeGeometry(0.1, L, 4), j % 3 ? 0x5aa878 : 0x3f8a6a, Math.cos(a) * r - k * 0.5, 3.9 - L / 2 - r * 0.25, Math.sin(a) * r, { rx: Math.PI + Math.sin(a) * 0.12, rz: Math.cos(a) * 0.12 }); } B.ball(1.1, 0x3f8a6a, -k * 0.4, 3.6, 0, { s: [1.2, 0.6, 1.2] }); } }
      // the round vermilion bridge upstream
      B.at(0, 0, -19); const N = 22, arc = f => [lerp(-8.6, 8.6, f), 0.9 + Math.sin(f * Math.PI) * 2.7];
      for (let i = 0; i < N; i++) { const [x0, y0] = arc(i / N), [x1, y1] = arc((i + 1) / N), a = Math.atan2(y1 - y0, x1 - x0), l = Math.hypot(x1 - x0, y1 - y0) + 0.05, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        B.box(l, 0.36, 2.6, 0xa82c1c, cx, cy, 0, { rz: a }); for (const z of [1.25, -1.25]) { B.box(l, 0.13, 0.14, 0xe04a2c, cx, cy + 1.05, z, { rz: a }); B.box(l, 0.09, 0.1, 0xe04a2c, cx, cy + 0.65, z, { rz: a }); }
        if (i % 3 === 0) for (const z of [1.25, -1.25]) { B.box(0.2, 1.35, 0.2, 0xe04a2c, x0, y0 + 0.7, z); B.ball(0.17, 0xe8b850, x0, y0 + 1.45, z); } if (i % 5 === 2) B.box(0.4, 5, 0.4, 0x8a2418, x0, y0 - 2.6, 0.9); if (i % 3 === 1) { chochin(B, cx, cy - 0.55, 1.45, 0.8); lights.push([cx, cy - 0.55, -17.4]); refl.push([cx, -14.6, 1.1]); } }
      // their boat, bow toward us
      B.at(0, 0, 4.2); B.base.scale(new THREE.Vector3(1.16, 1, 1)); { const sh = new THREE.Shape(); sh.moveTo(-1.9, -4); sh.lineTo(1.9, -4); sh.bezierCurveTo(2.5, -1, 2.35, 1.4, 0.55, 4.6); sh.lineTo(-0.55, 4.6); sh.bezierCurveTo(-2.35, 1.4, -2.5, -1, -1.9, -4);
        B.add(new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 10 }), 0xb07a48, 0, 0, 0, { rx: Math.PI / 2 }); B.add(new THREE.ExtrudeGeometry(sh, { depth: 0.8, bevelEnabled: false, curveSegments: 10 }), 0x6a3a22, 0, -0.1, 0, { rx: Math.PI / 2, s: [0.96, 0.98, 1] });
        for (let i = -6; i <= 6; i++) B.box(0.03, 0.02, 6.4, 0x7a4c2a, i * 0.3, 0.012, -0.6 - Math.abs(i) * 0.08);
        const pts = sh.getPoints(10); for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], l = a.distanceTo(b); if (l < 0.01) continue; B.box(l + 0.04, 0.34, 0.14, 0x8a4a28, (a.x + b.x) / 2, 0.13, (a.y + b.y) / 2, { ry: -Math.atan2(b.y - a.y, b.x - a.x) }); B.box(l + 0.05, 0.06, 0.2, 0xe0a850, (a.x + b.x) / 2, 0.32, (a.y + b.y) / 2, { ry: -Math.atan2(b.y - a.y, b.x - a.x) }); }
        for (const x of [-1.85, 1.85]) { B.box(0.1, 3.3, 0.1, 0x3a2018, x, 1.6, -3.7); chochin(B, x, 2.7, -3.4, 1.1); lights.push([x, 2.7, 0.9]); } rope(B, [-1.85, 3.2, -3.7], [1.85, 3.2, -3.7], 0.35, 6); for (const x of [-0.95, 0, 0.95]) { chochin(B, x, 2.45 - 0.1 * (1 - Math.abs(x)), -3.7, 0.7, 0xf08a2a, 0xffe08a); lights.push([x, 2.4, 0.6]); } }
      B.into(s); const li = glowSprites(lights, 0xff9a48, 3.4, 0.7); s.add(li);
      // floating lanterns: paper boxes on little rafts, all instanced
      const box = new Bake(); box.box(0.5, 0.56, 0.5, 0xff9438, 0, 0.36, 0, { glow: true, top: 0xffe9a8 }); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box.box(0.05, 0.64, 0.05, 0x5a3018, x * 0.25, 0.36, z * 0.25, { glow: true }); box.box(0.72, 0.08, 0.72, 0x6a3a1c, 0, 0.03, 0, { glow: true });
      const src = box.mesh(box.glow, new THREE.MeshBasicMaterial({ vertexColors: true })), F = []; let sd = 9; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
      for (let i = 0; F.length < 64 && i < 900; i++) { const z = 11.5 - Math.pow(r(), 0.8) * 46, x = (r() - 0.5) * 14.6; if (z > -1.2 && Math.abs(x) < 4.4 - Math.max(0, z - 5) * 0.4 && z < 10) continue; if (F.some(f => Math.hypot(f.x - x, f.z - z) < 1.25)) continue; F.push({ x, z, a: r() * TAU, s: 0.8 + r() * 0.35 }); }
      const inst = new THREE.InstancedMesh(src.geometry, src.material, F.length); inst.userData.keep = true; inst.frustumCulled = false; s.add(inst);
      const fg = glowSprites(F.map(f => [f.x, -0.3, f.z]), 0xff9a40, 2.0, 0.75); s.add(fg); for (const f of F) refl.push([f.x, f.z + 0.75, 0.6 * f.s]);
      // reflections: soft streaks lying on the water
      const rg = new THREE.PlaneGeometry(1, 1); rg.rotateX(-Math.PI / 2); const ri = new THREE.InstancedMesh(rg, new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xff8a34, transparent: true, opacity: 0.62, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), refl.length); ri.userData.keep = true; ri.frustumCulled = false;
      const M = new THREE.Matrix4(); refl.forEach(([x, z, w], i) => ri.setMatrixAt(i, M.makeScale(w * 1.5, 1, w * 4.6).setPosition(x, -0.72, z))); s.add(ri);
      // fireworks: painted bursts that open and fade in turn
      const burst = (c1, c2, sd2) => canvasTex(256, 256, g => { g.translate(128, 128); for (let ring = 0; ring < 3; ring++) { const n = 14 + ring * 7, R = 44 + ring * 34; for (let i = 0; i < n; i++) { const a = i / n * TAU + ring * 0.2 + sd2; g.strokeStyle = ring === 1 ? c2 : c1; g.globalAlpha = 0.6; g.lineWidth = 2.4; g.beginPath(); g.moveTo(Math.cos(a) * R * 0.45, Math.sin(a) * R * 0.55); g.lineTo(Math.cos(a) * R, Math.sin(a) * R); g.stroke(); g.globalAlpha = 1; g.fillStyle = ring === 1 ? c2 : c1; g.beginPath(); g.arc(Math.cos(a) * R, Math.sin(a) * R, 4, 0, TAU); g.fill(); } } });
      const FW = [['#ffb040', '#ff5a3a', 0, -8, 11, 13], ['#ff8a3a', '#ffe07a', 0.4, 9, 10, 12], ['#ff5a7a', '#ffc050', 0.9, 1, 13, 11]].map(([a, b, q, x, y, sz], i) => { const m = board(burst(a, b, q), 1, 1, x, y, -60, { add: true, order: -5 }); m.userData.fw = { sz, i, x, y }; s.add(m); return m; });
      let port = true; const E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
      return { layout(p) { port = p; }, anim(t) { if (waterT) waterT.offset.y = t * 0.012;
        F.forEach((f, i) => { P.set(f.x + Math.sin(t * 0.3 + f.a) * 0.12, -0.74 + Math.sin(t * 1.3 + f.a) * 0.035, f.z); Q.setFromEuler(E.set(0, f.a + Math.sin(t * 0.4 + f.a) * 0.15, Math.sin(t * 1.1 + f.a) * 0.05)); inst.setMatrixAt(i, M.compose(P, Q, S.setScalar(f.s))); }); inst.instanceMatrix.needsUpdate = true;
        li.material.opacity = 0.66 + Math.sin(t * 2.6) * 0.06;
        for (const m of FW) { const { sz, i, x } = m.userData.fw, c = ((t + 6.6 + i * 1.1) % 4.4) / 2.6; m.visible = c < 1; const k = 1 - Math.pow(1 - Math.min(1, c * 1.6), 3); m.scale.setScalar(sz * (0.25 + k * 0.95)); m.material.opacity = c < 0.45 ? 1 : 1 - (c - 0.45) / 0.55; m.position.x = port ? x : x * 1.7 + 8; m.position.y = port ? m.userData.fw.y : m.userData.fw.y + 9; } } };
    },
  },
  // ---------- the festival street at sunset ----------
  matsuri: {
    stage: { sky: 0xe07a58, fog: 0xe89068, fogNear: 22, fogFar: 74, hemi: [0xffd8c0, 0x8a4a50, 2.1], sun: [0xfff2de, 2.1], sunPos: [-5, 9, 12], warm: [0xff9a4a, 2.4], warmPos: [2, 7, -14] },
    spots: [[-0.68, 0, 5.1], [0.7, 0, 5.15], [-1.8, 0, 4.0], [1.8, 0, 4.0]],
    spotsL: [[-0.85, 0, 4.9], [0.75, 0, 5.0], [-2.5, 0, 4.9], [2.1, 0, 4.4]],
    cam: { p: [[0, 2.5, 13.0], [0, 1.4, 4]], l: [[2.4, 2.1, 11.4], [2.4, 1.55, 3.6]] }, sway: 0.6,
    build(W, s) {
      s.add(skyBoard([[0, '#2c2460'], [0.28, '#6a3a80'], [0.5, '#c2507a'], [0.68, '#f47e56'], [0.8, '#ffc070'], [0.86, '#ffe6a0'], [1, '#ffe6a0']]));
      const sun = board(canvasTex(256, 256, g => { g.fillStyle = lin(g, 0, 0, 0, 256, [[0, '#fffbe0'], [1, '#ffd070']]); g.beginPath(); g.arc(128, 128, 124, 0, TAU); g.fill(); }), 24, 24, 0, 6, -88, { order: -8 }), sh = board(glowTex(), 100, 100, 0, 6, -89, { add: true, color: 0xffa060, opacity: 0.7, order: -9 }); s.add(sh, sun);
      const mists = [[11, '#f08a78', '#ffb088', 54, 13.5, -24, 19, -80], [37, '#8a4488', '#a85a94', 62, 15, 20, 34, -82], [71, '#ffc080', '#ffdf9c', 50, 12, 22, 14, -78]].map(([sd, a, b, w, h, x, y, z], i) => { const m = board(mistTex(sd, a, b), w, h, x, y, z, { order: -7 + i }); s.add(m); return m; });
      const roadT = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#8a5a58'; g.fillRect(0, 0, w, h); for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const o = (y % 2) * 64, q = (x * 7 + y * 13 + 40) % 5; g.fillStyle = `hsl(${14 + q * 4},${26 + q * 2}%,${50 + q * 3}%)`; g.beginPath(); g.roundRect ? g.roundRect(x * 128 + o + 4, y * 64 + 4, 120, 56, 9) : g.rect(x * 128 + o + 4, y * 64 + 4, 120, 56); g.fill(); } });
      if (roadT) { roadT.wrapS = roadT.wrapT = THREE.RepeatWrapping; roadT.repeat.set(5, 22); roadT.anisotropy = 4; }
      const road = new THREE.Mesh(new THREE.PlaneGeometry(22, 80), new THREE.MeshLambertMaterial({ map: roadT, color: 0xffffff })); road.rotation.x = -Math.PI / 2; road.position.set(0, -0.01, -26); road.userData.keep = true; s.add(road);
      const B = new Bake(), lights = [], wheels = [];
      const COL = [[0xe2412c, 0xfff0d8], [0x2f5aa8, 0xf6ecd4], [0x2f8a6a, 0xfff0d8], [0xe8962a, 0xfff2dc], [0x8a4a9a, 0xfbe8dc]];
      for (const k of [-1, 1]) for (let i = 0; i < 9; i++) { if (!i && k > 0) continue; const z = 7.5 - i * 4.3, [c1, c2] = COL[(i * 2 + (k > 0 ? 1 : 0)) % 5]; B.at(k * 5.3, 0, z, -k * Math.PI / 2);
        for (const x of [-1.8, 1.8]) for (const zz of [-1.1, 1.1]) B.box(0.12, 2.9, 0.12, 0x6a4028, x, 1.45, zz);
        B.box(3.9, 0.95, 1.0, 0xa86a40, 0, 0.48, 0.55); B.box(4.0, 0.1, 1.15, 0xd89a5c, 0, 0.98, 0.55); B.box(3.7, 2.4, 0.1, 0x5a2e38, 0, 1.4, -1.1);
        for (let j = 0; j < 8; j++) { const x = -1.8 + j * 0.514; B.box(0.515, 0.07, 2.9, j % 2 ? c2 : c1, x, 3.05, 0.25, { rx: 0.26 }); B.box(0.515, 0.42, 0.05, j % 2 ? c2 : c1, x, 2.5, 1.64); }
        const kind = (i + (k > 0 ? 2 : 0)) % 4;
        if (kind === 0) for (let j = 0; j < 9; j++) { B.ball(0.17, 0xd8202c, -1.5 + j * 0.375, 1.42, 0.55 + (j % 2) * 0.25); B.box(0.03, 0.3, 0.03, 0xf0dcb0, -1.5 + j * 0.375, 1.16, 0.55 + (j % 2) * 0.25); }
        else if (kind === 1) for (let j = 0; j < 8; j++) { const x = -1.4 + (j % 4) * 0.93, y = 1.65 + (j >> 2) * 0.62; B.ball(0.27, [0xfff4e4, 0xf2b84a, 0xe86a4a, 0x7ac0a0][(j * 3 + i) % 4], x, y, -0.95, { s: [1, 1.12, 0.45] }); for (const q of [-1, 1]) { B.ball(0.045, 0x1b1216, x + q * 0.1, y + 0.05, -0.82); B.add(new THREE.ConeGeometry(0.08, 0.2, 4), 0xe86a4a, x + q * 0.16, y + 0.32, -0.95); } }
        else if (kind === 2) { for (let j = 0; j < 7; j++) { const x = -1.5 + j * 0.5; B.box(0.04, 0.9, 0.04, 0xd8b070, x, 1.4, 0.6); wheels.push([k, z, x, 1.85 + (j % 2) * 0.12, 0.66, j]); } }
        else { B.cyl(1.0, 0.9, 0.3, 16, 0x3a8ac0, 0, 1.15, 0.55, { s: [1.5, 1, 0.5] }); B.cyl(0.92, 0.92, 0.04, 16, 0x9ae0f0, 0, 1.31, 0.55, { s: [1.5, 1, 0.5] }); for (let j = 0; j < 7; j++) B.ball(0.09, j % 3 ? 0xf0502c : 0xfff0e0, -1.0 + j * 0.33, 1.35, 0.45 + (j % 3) * 0.1, { s: [1.7, 0.6, 0.8] }); }
        for (const x of [-1.65, 1.65]) { chochin(B, x, 2.05, 1.75, 0.8); lights.push([k * (5.3 - 1.75), 2.05, z + (k > 0 ? 1 : -1) * x * 1]); } }
      // cloth banners by the near end of the street
      [[4.9, 6.0, 0xd8301e], [5.3, 7.2, 0x2f5aa8], [-5.2, 9.2, 0xe8962a]].forEach(([x, z, c]) => { B.at(x, 0, z, -Math.sign(x) * 0.7); B.box(0.07, 4.4, 0.07, 0x5a3426, 0, 2.2, 0); B.box(0.8, 0.06, 0.06, 0x5a3426, 0.38, 4.25, 0); B.box(0.72, 3.0, 0.03, c, 0.42, 2.7, 0); B.cyl(0.24, 0.24, 0.04, 18, 0xfff0d8, 0.42, 3.6, 0, { rx: Math.PI / 2 }); B.box(0.72, 0.22, 0.04, 0xfff0d8, 0.42, 1.5, 0); B.box(0.12, 1.1, 0.04, 0xfff0d8, 0.42, 2.5, 0); });
      // roofs and trees behind the stalls
      for (const k of [-1, 1]) for (let i = 0; i < 6; i++) { const z = 2 - i * 7, h = 4.4 + (i * 5 % 3) * 0.7; B.at(k * 11, 0, z, -k * Math.PI / 2); B.box(6, h, 5, 0x8a5a5c, 0, h / 2, 0); B.gable(7, 2.4, 6.6, 0x5a3a62, 0, h, 0); for (const q of [-1, 1]) B.box(1.5, 1.0, 0.06, 0xffd890, q * 1.4, h * 0.78, 2.54, { glow: true });
        B.at(k * 8.4, 0, z - 3.4); B.cyl(0.14, 0.24, 4.2, 6, 0x5a3430, 0, 2.1, 0); for (let j = 0; j < 4; j++) B.ball(1.15 - j * 0.12, j % 2 ? 0xe8603a : 0xf08a3c, Math.cos(j * 2.1) * 0.7, 4.2 + j * 0.45, Math.sin(j * 2.1) * 0.7, { s: [1.25, 0.75, 1.1] }); }
      // the drum tower at the end of the street
      B.at(0, 0, -20); for (const x of [-1.9, 1.9]) for (const z of [-1.9, 1.9]) B.box(0.3, 9.6, 0.3, 0x7a4028, x, 4.8, z); B.box(5, 0.3, 5, 0x8a4a2c, 0, 4.4, 0); B.box(4.6, 0.2, 4.6, 0x8a4a2c, 0, 5.9, 2.2, { s: [1, 1, 0.04] });
      for (let j = 0; j < 10; j++) { B.box(0.48, 1.7, 0.1, j % 2 ? 0xfff4e4 : 0xd8301e, -2.16 + j * 0.48, 3.4, 2.4); B.box(0.48, 0.9, 0.1, j % 2 ? 0xd8301e : 0xfff4e4, -2.16 + j * 0.48, 5.2, 2.45); }
      B.cyl(0.95, 0.95, 1.5, 16, 0xa84a24, 0, 6.6, 0, { rx: Math.PI / 2 }); B.cyl(0.88, 0.88, 1.56, 16, 0xfff0d4, 0, 6.6, 0, { rx: Math.PI / 2 }); B.gable(6.4, 1.8, 6, 0x4a2c50, 0, 9.4, 0); B.box(6.6, 0.2, 0.3, 0xe8b04a, 0, 11.2, 0); B.at();
      for (const [x, y] of [[-2.4, 9.1], [2.4, 9.1], [0, 9.0]]) { chochin(B, x, y, -17.1, 1.2); lights.push([x, y, -16.8]); }
      // strings of lanterns from the tower to the stalls, and across the street
      const str = (a, b, sag, n, sc) => { rope(B, a, b, sag, n, 0x4a2430).forEach((p, i) => { if (i && i < n) { chochin(B, p[0], p[1] - 0.55 * sc, p[2], sc, i % 2 ? 0xe8402a : 0xffb84a, i % 2 ? 0xffa860 : 0xfff0b8); lights.push([p[0], p[1] - 0.55 * sc, p[2] + 0.2]); } }); };
      for (const k of [-1, 1]) { str([0, 9.6, -17], [k * 5, 4.6, 1.5], 1.4, 9, 0.85); str([0, 9.6, -17], [k * 5, 4.4, -9], 0.9, 6, 0.85); }
      B.into(s); const li = glowSprites(lights, 0xffa050, 2.4, 0.5); s.add(li);
      // pinwheels
      const wb = new Bake(); for (let j = 0; j < 5; j++) wb.add(new THREE.CircleGeometry(0.17, 3), [0xf04a3a, 0xffd050, 0x4aa0d8, 0xfff4e4, 0x5ac08a][j], Math.cos(j / 5 * TAU) * 0.12, Math.sin(j / 5 * TAU) * 0.12, 0, { rz: j / 5 * TAU, glow: true }); const ws = wb.mesh(wb.glow, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      const wi = new THREE.InstancedMesh(ws.geometry, ws.material, wheels.length); wi.userData.keep = true; wi.frustumCulled = false; s.add(wi);
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1); let lt = 0;
      return { layout(p) { sun.position.set(p ? 0 : -9, 8, -88); sh.position.set(p ? 0 : -9, 8, -89); }, anim(t) { mists.forEach((m, i) => m.position.x = [-24, 20, 22][i] + Math.sin(t * 0.05 + i * 2) * 9); li.material.opacity = 0.46 + Math.sin(t * 2.6) * 0.05;
        wheels.forEach(([k, z, x, y, zz, j], i) => { const ry = -k * Math.PI / 2, c = Math.cos(ry), sn = Math.sin(ry); P.set(k * 5.3 + x * c + zz * sn, y, z - x * sn + zz * c); wi.setMatrixAt(i, M.compose(P, Q.setFromEuler(E.set(0, ry, t * (2 + j % 3))), S)); }); wi.instanceMatrix.needsUpdate = true;
        if (t - lt > 0.3 || t < lt) { lt = t; W.fx.small.emit(rr(-6, 6), rr(4, 7), rr(-2, 8), rr(-0.5, 0.2), rr(-0.9, -0.5), rr(-0.1, 0.3), [1, 0.45, 0.2], 6); } } };
    },
  },
  // ---------- the giant lantern and its shadow parade ----------
  shadow: {
    stage: { sky: 0x140c1c, fog: 0x1c1026, fogNear: 18, fogFar: 46, hemi: [0xe8d0ff, 0x7a3a1a, 1.9], sun: [0xfff0dc, 2.4], sunPos: [-5, 8, 13], warm: [0xffa040, 3.2], warmPos: [0, 5, -10] },
    spots: [[-0.68, 0, 5.3], [0.7, 0, 5.35], [-1.8, 0, 4.3], [1.8, 0, 4.3]],
    spotsL: [[-0.85, 0, 4.9], [0.75, 0, 5.0], [-2.5, 0, 4.9], [2.1, 0, 4.4]],
    cam: { p: [[0, 1.9, 13.4], [0, 1.95, 4]], l: [[2.4, 1.6, 11.8], [2.4, 1.9, 4]] }, sway: 0.5,
    build(W, s) {
      // the paper: brightest low in the middle where the flame is, ribs, fibres
      const H = 7.0, R = 4.3, paper = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = lin(g, 0, 0, 0, h, [[0, '#c8481c'], [0.2, '#f0842c'], [0.55, '#ffd272'], [0.72, '#ffe9a8'], [0.9, '#ffb04a'], [1, '#d8541c']]); g.fillRect(0, 0, w, h);
        for (let i = 0; i < 260; i++) { const x = (i * 173) % w, y = (i * 97) % h; g.strokeStyle = i % 2 ? 'rgba(255,250,220,.22)' : 'rgba(150,60,10,.12)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 14, y + (i % 7) - 3, x + 20 + i % 20, y + (i % 11) - 5); g.stroke(); }
        for (let i = 0; i <= 17; i++) { const y = i / 17 * h; g.fillStyle = 'rgba(120,40,8,.42)'; g.fillRect(0, y - 1.5, w, 3); g.fillStyle = lin(g, 0, y, 0, y + 14, [[0, 'rgba(160,60,10,.25)'], [1, 'rgba(160,60,10,0)']]); g.fillRect(0, y, w, 14); } });
      const prof = r0 => { const p = []; for (let i = 0; i <= 34; i++) { const f = i / 34, rib = (i % 2) * 0.05; p.push(new THREE.Vector2(r0 * (0.52 + 0.48 * Math.pow(Math.sin(f * Math.PI), 0.55)) + rib, (f - 0.5) * H)); } return p; };
      const G = new THREE.Group(); G.position.set(0, 4.1, -4.5); s.add(G);
      const body = new THREE.Mesh(new THREE.LatheGeometry(prof(R), 40), new THREE.MeshBasicMaterial({ map: paper, fog: false })); body.userData.keep = true; G.add(body);
      // the parade: night creatures from old tales, cut like paper puppets
      const parade = canvasTex(2048, 256, (g, w, h) => { const D = '#5a1c08'; g.fillStyle = g.strokeStyle = D; g.lineCap = g.lineJoin = 'round'; const O = (x, y, rx, ry = rx, a = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, TAU); g.fill(); }, Ln = (lw, ...p) => { g.lineWidth = lw; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); }, Po = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.fill(); }, hole = (x, y, rx, ry = rx) => { g.globalCompositeOperation = 'destination-out'; O(x, y, rx, ry); g.globalCompositeOperation = 'source-over'; }, base = 236; g.fillRect(0, 240, w, 5);
        const cx = i => 130 + i * 256;
        { const x = cx(0); g.beginPath(); g.moveTo(x, 58); g.quadraticCurveTo(x - 64, 96, x - 74, 160); for (let i = 0; i < 6; i++) g.quadraticCurveTo(x - 62 + i * 24.6, 146, x - 49 + i * 24.6, 160); g.quadraticCurveTo(x + 64, 96, x, 58); g.fill(); Ln(6, x, 44, x, 64); hole(x + 8, 116, 17, 13); O(x + 12, 116, 6); Ln(11, x, 156, x + 4, 214); Ln(12, x - 14, base, x + 26, base); Ln(7, x + 4, 214, x + 4, base); Ln(7, x - 46, 150, x - 84, 128); Ln(7, x + 46, 150, x + 84, 176); } // the umbrella that hops
        { const x = cx(1); Po(x - 34, base, x - 22, 158, x + 22, 158, x + 40, base); g.lineWidth = 13; g.beginPath(); g.moveTo(x, 166); g.bezierCurveTo(x - 60, 110, x + 74, 104, x + 34, 56); g.stroke(); O(x + 46, 46, 22, 25); O(x + 34, 26, 17, 12); Ln(8, x + 14, 178, x + 62, 162); Ln(8, x - 14, 178, x - 54, 196); } // the long neck
        { const x = cx(2); O(x, 124, 40, 38); hole(x + 14, 122, 15, 12); O(x + 18, 122, 6); Po(x - 36, 226, x - 22, 154, x + 22, 154, x + 36, 226); Ln(10, x - 16, 224, x - 16, base); Ln(10, x + 16, 224, x + 16, base); Ln(8, x + 20, 172, x + 66, 150); Ln(4, x + 66, 60, x + 66, base); O(x + 66, 78, 19, 25); hole(x + 66, 78, 11, 17); } // the one-eyed child with a lantern pole
        { const x = cx(3); O(x, 176, 56, 54); O(x + 6, 104, 34, 30); O(x - 20, 78, 12, 14); O(x + 32, 78, 12, 14); Po(x + 34, 98, x + 58, 112, x + 32, 120); Po(x - 34, 86, x + 6, 58, x + 50, 86); O(x - 66, 206, 30, 14, -0.6); Ln(13, x - 24, 222, x - 30, base); Ln(13, x + 24, 222, x + 32, base); Ln(11, x + 40, 160, x + 74, 132); Ln(11, x - 44, 156, x - 74, 128); } // the drumming racoon dog
        { const x = cx(4); O(x - 6, 158, 26, 46, 0.2); O(x + 12, 98, 27, 23); Po(x - 8, 88, x - 6, 56, x + 12, 80); Po(x + 16, 78, x + 32, 54, x + 36, 88); Ln(10, x - 18, 192, x - 34, base); Ln(10, x + 4, 196, x + 16, base); Ln(9, x + 10, 134, x + 54, 104); Ln(9, x - 14, 140, x - 48, 112); g.lineWidth = 9; for (const q of [-1, 1]) { g.beginPath(); g.moveTo(x - 26, 196); g.bezierCurveTo(x - 86, 200, x - 60 + q * 20, 130, x - 92 + q * 14, 116 + q * 10); g.stroke(); } } // the dancing cat with two tails
        { const x = cx(5); O(x, 150, 46, 62); g.fillRect(x - 28, 80, 56, 12); g.fillRect(x - 28, 206, 56, 12); hole(x - 16, 130, 9, 11); hole(x + 18, 130, 9, 11); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.moveTo(x - 38, 158); g.quadraticCurveTo(x, 186, x + 38, 156); g.quadraticCurveTo(x, 172, x - 38, 158); g.fill(); g.globalCompositeOperation = 'source-over'; Ln(4, x, 60, x, 82); } // the torn lantern
        { const x = cx(6); g.beginPath(); g.moveTo(x - 80, base); g.quadraticCurveTo(x - 80, 120, x, 112); g.quadraticCurveTo(x + 78, 120, x + 78, base); g.fill(); hole(x - 22, 164, 13, 11); hole(x + 26, 164, 13, 11); O(x - 18, 165, 5); O(x + 30, 165, 5); g.globalCompositeOperation = 'destination-out'; g.fillRect(x - 34, 196, 72, 9); g.globalCompositeOperation = 'source-over'; Ln(9, x - 30, 120, x - 44, 78); Ln(9, x + 30, 120, x + 46, 80); } // the great rolling thing
        { const x = cx(7); for (let i = 0; i < 9; i++) { const a = -2.9 + i * 0.27; O(x - 40 + Math.cos(a) * 44, 170 + Math.sin(a) * 60, 11, 38, a + Math.PI / 2); } O(x - 4, 172, 26, 44, 0.15); Po(x - 12, 128, x + 6, 84, x + 58, 116, x + 20, 142); Po(x - 8, 104, x - 14, 66, x + 12, 88); Po(x + 10, 92, x + 22, 62, x + 30, 98); Ln(11, x - 14, 208, x - 20, base); Ln(11, x + 10, 208, x + 18, base); } }); // the fox
      if (parade) { parade.wrapS = THREE.RepeatWrapping; parade.repeat.set(1.12, 1); }
      const pp = prof(R + 0.03).filter((v, i) => i >= 10 && i <= 25), pg = new THREE.LatheGeometry(pp, 40), pm = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: parade, transparent: true, opacity: 0.86, depthWrite: false, fog: false })); pm.userData.keep = true; pm.rotation.y = Math.PI; G.add(pm);
      const B = new Bake(); B.at(0, 4.1, -4.5);
      for (const k of [-1, 1]) { B.cyl(R * 0.6, R * 0.6, 0.75, 32, 0x2a1820, 0, k * (H / 2 + 0.25), 0); B.cyl(R * 0.615, R * 0.615, 0.12, 32, 0xe0a848, 0, k * (H / 2 - 0.02), 0); B.cyl(R * 0.615, R * 0.615, 0.12, 32, 0xe0a848, 0, k * (H / 2 + 0.55), 0); for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; B.ball(0.13, 0xe0a848, Math.sin(a) * R * 0.605, k * (H / 2 + 0.26), Math.cos(a) * R * 0.605); } }
      B.at(); // the hanging beam, and dark timber pillars either side
      B.box(40, 1.0, 1.0, 0x3a1c20, 0, 10.6, -4.5); for (const x of [-7.4, 7.4, -14.5, 14.5]) { B.cyl(0.55, 0.6, 14, 12, 0x7a2018, x, 6, -5.2); B.cyl(0.64, 0.64, 0.4, 12, 0xd8a040, x, 1.0, -5.2); B.cyl(0.95, 1.05, 0.5, 12, 0x4a4048, x, 0.2, -5.2); }
      // a wall of small lanterns fading into the dark behind
      const lights = []; for (let r = 0; r < 4; r++) for (let i = 0; i < 25; i++) { const x = (i - 12) * 1.9 + (r % 2) * 0.95; if (Math.abs(x) < 3.2) continue; const y = 3.4 + r * 2.3; chochin(B, x, y, -11, 1.25, 0xb03418, 0xe88a3a); lights.push([x, y, -10.4]); } for (let r = 0; r < 4; r++) B.box(50, 0.1, 0.1, 0x3a1c20, 0, 4.3 + r * 2.3, -11);
      // a polished floor that holds the light
      const floorT = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#4a2018'; g.fillRect(0, 0, w, h); for (let i = 0; i < 12; i++) { g.fillStyle = `hsl(${12 + i % 3 * 3},${48 + i % 4 * 3}%,${17 + (i * 5) % 7}%)`; g.fillRect(i * w / 12 + 1, 0, w / 12 - 2, h); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(i * w / 12 + 1, (i * 211) % h, w / 12 - 2, 3); } });
      if (floorT) { floorT.wrapS = floorT.wrapT = THREE.RepeatWrapping; floorT.repeat.set(4, 4); floorT.anisotropy = 4; }
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(44, 34), new THREE.MeshLambertMaterial({ map: floorT })); floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.01, 2); floor.userData.keep = true; s.add(floor);
      const sheen = new THREE.Mesh(new THREE.PlaneGeometry(11, 24), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xff9a40, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); sheen.rotation.x = -Math.PI / 2; sheen.position.set(0, 0.01, 2.5); sheen.userData.keep = true; s.add(sheen);
      B.into(s); const li = glowSprites(lights, 0xff7a30, 2.6, 0.4); s.add(li); const halo = board(glowTex(), 24, 22, 0, 4.4, -9.5, { add: true, color: 0xff7a2a, opacity: 0.75, order: -5 }); s.add(halo);
      return { layout() {}, anim(t) { if (parade) parade.offset.x = 0.12 - t * 0.012; const f = 1 + Math.sin(t * 2.3) * 0.02 + Math.sin(t * 7.1) * 0.012; body.material.color.setScalar(f); sheen.material.opacity = 0.56 * f; G.rotation.z = Math.sin(t * 0.7) * 0.012; pm.position.y = Math.abs(Math.sin(t * 2.4)) * 0.05; } };
    },
  },
};
for (const k in TITLES) STAGES['title_' + k] = Object.assign({ name: 'タイトル' }, TITLES[k].stage);
// which scene the title shows: a random one, never the same twice in a row (also remembered between visits)
function nextTitle(last) {
  const all = Object.keys(TITLES); let rest = all.filter(k => k !== last); if (!rest.length) rest = all;
  return rest[Math.floor(Math.random() * rest.length)];
}
// where the troupe stands: four places, or a tidier line when fewer were picked
function titleSpots(def, n, portrait) {
  const S = def[portrait ? 'spots' : 'spotsL'];
  return n >= 4 ? S : n === 3 ? [[0, 0, 5.1], [-1.6, 0, 4.4], [1.6, 0, 4.4]] : n === 2 ? [[-0.75, 0, 5], [0.75, 0, 5]] : [[0, 0, 5]];
}

// ===== actors: heroes, ghosts, boss =====
let ACTOR_ID = 0;
// running: about 2.6 s of dash from full, back to full in about 3.5 s after a short rest; once empty, you walk until a third is back
const STAMINA = { max: 100, drain: 38, regen: 30, delay: 0.45, ready: 33 }; // Dec 28: drain 32 → 38 (about 3.1 s → 2.6 s of running)
class Actor {
  constructor(game, kind, team, x, z) {
    this.id = ++ACTOR_ID; this.game = game; this.kind = kind; this.team = team;
    this.stamina = STAMINA.max; this.tired = false; this.restT = 0;
    const isHero = team === 0;
    this.def = isHero ? HEROES[kind] : ENEMIES[kind];
    const mdef = isHero ? heroModelDef(kind, game.gear && game.gear[kind]) : MODELS[kind];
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
        else if (buf.special > 0 && this.gauge >= 100) { buf.special = 0; HeroKit[this.kind].special(this); this.invuln = Math.max(this.invuln, this.lock + 0.25); this.specialGuard = true; }
        else if (buf.skill > 0 && this.cd.skill <= 0) { buf.skill = 0; HeroKit[this.kind].skill(this); }
        else if (inp.attack && this.cd.atk <= 0) HeroKit[this.kind].attack(this);
      }
    }
    // no damage while a special move plays out
    if (this.specialGuard) { if (this.lock > 0 && this.state === 'special') this.invuln = Math.max(this.invuln, 0.1); else this.specialGuard = false; }
    // movement (holding dash runs faster when not attacking); running uses stamina, which comes back when not running
    const wantRun = this.isHero && inp.dash && this.lock <= 0 && Math.hypot(inp.mx, inp.mz) > 0.3;
    const dashing = wantRun && !this.tired && this.stamina > 0;
    if (this.isHero) {
      if (dashing) { this.stamina = Math.max(0, this.stamina - STAMINA.drain * dt); this.restT = STAMINA.delay; if (this.stamina <= 0) { this.tired = true; if (this.isPlayer) g.floatText(this, 'へとへと', 'miss'); } }
      else { if (this.restT > 0) this.restT -= dt; else this.stamina = Math.min(STAMINA.max, this.stamina + STAMINA.regen * (this.tired ? 0.8 : 1) * dt); if (this.tired && this.stamina >= STAMINA.ready) this.tired = false; }
    }
    const spd = this.def.spd * (this.slowMul || 1) * (dashing ? 1.6 : 1);
    if (dashing && Math.hypot(inp.mx, inp.mz) > 0.3 && (this.dashFx = (this.dashFx || 0) - dt) <= 0) { this.dashFx = 0.12; g.world.fx.burst(new THREE.Vector3(this.pos.x, 0.15, this.pos.z), 0xd8d0c0, 2, 1.2, 0.5, 0.35); }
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
    if (this.flash > 0) { const f = this.def.boss || this.kind === 'kage' ? 0.28 : 0.9; e.setRGB(f, f, f); }
    else if (this.taunt > 0) e.setRGB(0.05, 0.12, 0.3 + 0.1 * Math.sin(this.game.time * 8));
    else if (this.breakStun > 0) e.setRGB(0.25, 0.2, 0.0);
    else if (this.enraged) e.setRGB(0.18 + 0.06 * Math.sin(this.game.time * 5), 0.0, 0.12);
    else e.setRGB(0, 0, 0);
    // spin flame props
    for (const k of ['handR', 'handL', 'head', 'hips']) { const b = this.model.bones[k]; for (const c of b.children) if (c.userData.spin) c.rotation.y += 0.1; }
  }
  dispose() {
    const s = this.game.world.scene;
    s.remove(this.model.group); s.remove(this.shadowMesh); if (this.ringMesh) s.remove(this.ringMesh);
    if (!this.model.mesh.geometry.userData.shared) this.model.mesh.geometry.dispose(); this.model.mat.dispose(); this.model.outline.material.dispose();
    if (this.model.mesh.skeleton) this.model.mesh.skeleton.dispose(); // the bones' small picture on the graphics side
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
        a.game.world.fx.slash(a.pos, a.facing, heavy ? 0x9a86ff : 0xd9d4ff, heavy ? 2.6 : 2.1, i === 1);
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
        a.game.world.fx.burst(a.pos.clone().setY(0.8), 0xb3a4ff, 4, 2, 1, 0.35);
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
        a.game.world.fx.ring(a.pos, 0x8f7bff, 1, 3.8, 0.25, 0.8);
        a.game.world.fx.burst(a.pos.clone().setY(0.8), 0x9a86ff, 6, 6, 1, 0.4);
        a.game.sfx('slash');
      }]);
      ev.push([2.2, () => {
        a.game.aoe(a, a.pos, 5, 3.2, { knock: 9, stagger: true, heavy: true, breakMul: 2 });
        a.game.world.fx.ring(a.pos, 0xc8b8ff, 1, 5.5, 0.5); a.game.world.fx.pillar(a.pos, 0xb3a4ff, 7, 1.5, 0.6);
        a.game.world.fx.burst(a.pos.clone().setY(1), 0x9a86ff, 30, 9, 4, 0.7, true);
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
        a.game.projectile({ owner: a, pos: from, ang: a.facing, speed: 17, radius: 0.35, range: 13, mult: 1.0, color: 0x8dffb5, homing: t, size: 0.22, style: 'drop', muzzle: 'handR',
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
        a.game.projectile({ owner: a, pos: a.forward(0.5).setY(1.0), ang: a.facing, speed: 30, radius: 0.3, range: 17, mult: 0.85, color: 0xd6c8ff, homing: t, size: 0.16, style: 'feather', muzzle: a.model && a.model.bones && a.model.bones.fan ? 'fan' : 'handR' });
        a.game.sfx('shoot');
      }]], { move: 0.45 });
    },
    skill(a) {
      const t = autoAim(a, 18); if (t) a.faceTo(t.pos);
      a.cd.skill = a.skillCd;
      a.act('bigshot', 0.58, [[0.34, () => {
        a.game.projectile({ owner: a, pos: a.forward(0.6).setY(1.0), ang: a.facing, speed: 34, radius: 0.85, range: 22, mult: 3.6, color: 0xb18cff, pierce: true, knock: 5, size: 0.5, breakMul: 1.5, style: 'gale', muzzle: a.model && a.model.bones && a.model.bones.fan ? 'fan' : 'handR' });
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
        Shots.fall(a.game, p); a.game.world.fx.ring(p, 0xb18cff, 0.3, 1.6, 0.3);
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
        a.game.projectile({ owner: a, pos: a.forward(0.6).setY(1.0), ang: a.facing, speed: 16, radius: 0.4, range: 14, mult: 0.8, color: 0xdff4ff, homing: t, size: 0.26, style: 'snow', muzzle: 'handR',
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
    for (const tl of g.telegraphs) if (tl.hurts === 0 && tl.remaining < (tl.shape === 'donut' && tl.r > 12 ? 2.0 : 0.7) && tl.contains(a)) {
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
      if (danger.shape === 'donut') { const d = Math.hypot(ax, az); if (d < (danger.r0 + danger.r) / 2 || danger.r > ARENA_R - 4) { ax = -ax; az = -az; } } // a plaza-wide one: the calm spot is inside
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
    if (g.mission && g.state === 'play') { const goal = g.mission.aiGoal(a, foes); if (goal) { this.moveTo(goal, 0.7); return; } } // light a lantern, stay by the lost child
    if (!foes.length) { // regroup
      const p = g.player || a; if (p !== a && dist(p.pos, a.pos) > 3) this.moveTo(p.pos, 2.5); else { inp.mx = inp.mz = 0; }
      return;
    }
    // choose target
    if (this.decide <= 0 || !this.target || !this.target.active) {
      this.decide = 0.8 + rnd() * 0.6;
      const mt = g.mission && g.mission.aiTarget(a, foes); // a mission's most urgent ghost (the one blowing out lanterns, or going for what we guard)
      if (mt) this.target = mt;
      else if (role === 'tank') this.target = boss || foes.reduce((b, f) => (f.target && f.target !== a && f.target.isHero ? (b && dist(b.pos, a.pos) < dist(f.pos, a.pos) ? b : f) : b), null) || nearestFoe(a);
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
    const mt = g.mission && g.mission.pickTarget(a); if (mt) return mt; // a mission's lantern or lost child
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
    if (t.idle) { const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z, l = Math.hypot(dx, dz); if (l > t.radius) { inp.mx = dx / l * 0.6; inp.mz = dz / l * 0.6; } else if (this.retarget > 0.6) this.retarget = 0.6; return; } // haunting a dark lantern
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
    } else if (a.kind === 'yabure') { // tongue whip: a long thin warning in front, then the lash
      a.anim.setLoop('windup');
      const tl = g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: a.facing, len: 2.6, w: 0.8, delay: d.windup, hurts: 0, color: 0xff7a5a,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('lunge'); g.teleHit(tl, a, 1.0, { knock: 3 }); g.sfx('slash'); } });
      a.tele = [tl];
      a.act(null, d.windup + 0.45, [[d.windup + 0.2, () => { a.tele = null; }]], { state: 'windup' });
    } else if (a.kind === 'hitotsume') {
      a.anim.setLoop('windup');
      const tl = g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: a.facing, len: 10, w: 0.8, delay: d.windup, hurts: -1, color: 0xff6fb5 });
      a.tele = [tl];
      a.act(null, d.windup + 0.3, [[d.windup, () => {
        a.anim.setLoop(null); a.anim.play('throw'); a.tele = null;
        g.projectile({ owner: a, pos: a.forward(0.6).setY(1.1), ang: a.facing, speed: 11, radius: 0.45, range: 13, mult: 1.0, color: 0xff6fb5, size: 0.35, style: 'umbrella' });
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
  constructor(a) { super(a); this.patternCd = 2.0; this.phase = 1; this.summons = [0.8, 0.45]; this.last = []; this.tauntT = 0; a.breakVal = 0; a.breakT = 0; a.breakStun = 0; a.cd.atk = 1.5;
    this.meta = BOSSES[a.kind] || BOSSES.kurayami; this.fxc = this.meta.fx; this.name = a.def.name; }
  think(dt) {
    const a = this.a, g = a.game, inp = a.input;
    this.t += dt; this.patternCd -= dt; if (this.tauntT > 0) this.tauntT -= dt;
    a.breakT -= dt; if (a.breakT <= 0 && a.breakVal > 0) a.breakVal = Math.max(0, a.breakVal - a.breakMax * 0.03 * dt);
    if (a.lock <= 0) {
      if (this.phase === 1 && a.hp < a.maxHp * 0.66) { this.phase = 2; a.enraged = true; g.banner(this.name + 'が本気を出した！\n新しい技に注意', 'boss'); this.roar(); this.patternCd = 1.2; return; }
      if (this.phase === 2 && a.hp < a.maxHp * 0.33) { this.phase = 3; g.banner(a.kind === 'yasha' ? 'シュキマルが覚醒した！\n刃が速くなる' : this.name + 'が暴走した！', 'boss'); this.roar(); this.patternCd = 1.0; return; }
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
  speed() { return (this.phase === 3 ? 0.72 : this.phase === 2 ? 0.85 : 1) * (this.a.kind === 'yasha' ? 0.9 : 1); }
  roar() {
    const a = this.a, g = a.game;
    a.cancelAction();
    a.anim.play('roar'); g.sfx('roar'); g.shake(0.5);
    g.world.fx.ring(a.pos, this.fxc, 2, 14, 0.9);
    for (const h of g.heroes) if (h.active && dist(h.pos, a.pos) < 7) { const ang = angTo(a.pos, h.pos); h.vx += Math.sin(ang) * 10; h.vz += Math.cos(ang) * 10; }
    a.act(null, 1.3, [], { state: 'roar' });
  }
  summon() {
    const a = this.a, g = a.game; this.roar();
    g.banner('手下を呼んだ！', 'warn');
    if (a.kind === 'yasha') { this.run('clones'); return; }
    for (let i = 0; i < 3; i++) { const ang = a.facing + (i - 1) * 1.2; g.spawnEnemy('kemurin', a.pos.x + Math.sin(ang) * 5, a.pos.z + Math.cos(ang) * 5); }
    if (this.phase >= 2) g.spawnEnemy(a.kind === 'raigou' ? 'dossun' : 'hitotsume', -a.pos.x * 0.5, -a.pos.z * 0.5 + 6);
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
    const a = this.a, list = (this.meta.patterns || BOSS_PATTERNS)[this.phase].filter(p => !this.last.includes(p));
    const p = pick(list); this.last.push(p); if (this.last.length > 3) this.last.shift();
    this.patternCd = ((this.phase === 3 ? 2.0 : this.phase === 2 ? 2.6 : 3.3) + rnd()) * (this.a.kind === 'yasha' ? 0.82 : 1);
    this.run(p);
  }
  run(p) {
    const a = this.a, g = a.game, sp = this.speed(), t = a.target || g.heroes.find(h => h.active);
    if (!t) return;
    const circleAt = (x, z, r, delay, mult, extra = {}) => g.telegraph(Object.assign({ owner: a, shape: 'circle', x, z, r, delay, hurts: 0,
      onFire: tl => { g.teleHit(tl, a, mult, { knock: 6 }); g.world.fx.pillar(tl, this.fxc, 8, r * 0.7, 0.5); g.world.fx.burst(new THREE.Vector3(tl.x, 0.3, tl.z), this.fxc, 14, 6, 3, 0.6, true); g.shake(0.3); g.sfx('stomp'); } }, extra));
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
        for (let i = 0; i < n; i++) g.projectile({ owner: a, pos: a.pos.clone().setY(2.2), ang: (i / n) * TAU + wv * 0.3 + a.facing, speed: 7.5, radius: 0.55, range: 24, mult: 0.55, color: 0xb070ff, size: 0.45, style: a.kind === 'raigou' ? 'thunder' : 'wisp' });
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
    const bolt = (x, z, r, delay, mult, layer = 0) => g.telegraph({ owner: a, shape: 'circle', x, z, r, delay, hurts: 0, color: 0xffe04a, layer,
      onFire: tl => { g.teleHit(tl, a, mult, { knock: 5, stun: 0.4 }); g.world.fx.pillar(tl, 0xfff6a0, 14, r * 0.45, 0.35); g.world.fx.burst(new THREE.Vector3(tl.x, 0.4, tl.z), 0xfff06a, 12, 7, 4, 0.5, true); g.world.fx.ring(tl, 0xffe04a, 0.3, r + 0.6, 0.35); g.shake(0.25); g.sfx('stomp'); } });
    const alive = () => g.heroes.filter(h => h.active);
    if (p === 'thunder') { // lightning falls where the heroes stand, three times
      a.anim.play('pray'); g.sfx('roar'); const ev = [];
      for (let k = 0; k < 3; k++) ev.push([0.25 + k * 0.7 * sp, () => { const h = alive()[Math.floor(rnd() * alive().length)] || t; bolt(h.pos.x + h.vx * 0.3, h.pos.z + h.vz * 0.3, 2.6, 1.0 * sp, 1.1, k); }]);
      a.act(null, 0.25 + 2.1 * sp + 0.4, ev);
    }
    if (p === 'thunderAll') { // a bolt on every hero at once
      a.anim.play('roar'); g.banner('落雷！ 足元から逃げて', 'warn');
      a.tele = alive().map((h, i) => bolt(h.pos.x, h.pos.z, 3.0, 1.15 * sp, 1.3, i));
      a.act(null, 1.15 * sp + 0.6, [[1.15 * sp + 0.2, () => a.tele = null]]);
    }
    if (p === 'storm') { // lightning storm over the whole plaza
      a.anim.setLoop('windup'); g.banner(a.kind === 'yasha' ? '紅蓮の嵐' : '雷の嵐', 'warn');
      const n = this.phase === 3 ? 20 : 14, ev = [];
      for (let i = 0; i < n; i++) ev.push([0.2 + i * 0.16, () => {
        const h = rnd() < 0.55 ? alive()[Math.floor(rnd() * alive().length)] : null, ang = rnd() * TAU, r = Math.sqrt(rnd()) * (ARENA_R - 2);
        const x = h ? h.pos.x + rr(-1.2, 1.2) : Math.sin(ang) * r, z = h ? h.pos.z + rr(-1.2, 1.2) : Math.cos(ang) * r;
        if (a.kind === 'yasha') circleAt(x, z, 2.0, 0.95, 0.95, { layer: i % 4, color: 0xff3a2a }); else bolt(x, z, 2.2, 0.95, 0.95, i % 4);
      }]);
      ev.push([0.2 + n * 0.16 + 0.2, () => a.anim.setLoop(null)]);
      a.act(null, 0.2 + n * 0.16 + 0.5, ev);
    }
    if (p === 'drumring') { // three shockwaves rolling out from the drums
      a.anim.play('roar'); const ev = [], w = 0.9 * sp;
      a.tele = [];
      [[0, 5], [5, 9.5], [9.5, 14]].forEach(([r0, r1], i) => a.tele.push(g.telegraph({ owner: a, shape: r0 ? 'donut' : 'circle', x: a.pos.x, z: a.pos.z, r0, r: r1, delay: w + i * 0.55, hurts: 0, layer: i, color: 0xffe04a,
        onFire: tl => { g.teleHit(tl, a, 1.0, { knock: 7 }); g.world.fx.ring(a.pos, 0xfff06a, Math.max(0.5, r0), r1, 0.4); g.shake(0.3); g.sfx('stomp'); } })));
      ev.push([w + 1.4, () => a.tele = null]);
      a.act(null, w + 1.6, ev);
    }
    const iaiAt = (tt, w, mult) => { // one quick-draw slash: a long line, then the boss is suddenly at its far end
      a.faceTo(tt.pos); const f = a.facing, len = 17;
      const ex = clamp(a.pos.x + Math.sin(f) * (len - 2), -ARENA_R + 2, ARENA_R - 2), ez = clamp(a.pos.z + Math.cos(f) * (len - 2), -ARENA_R + 2, ARENA_R - 2);
      return g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: f, len, w: 2.4, delay: w, hurts: 0, color: 0xff2a2a,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('sweep'); g.teleHit(tl, a, mult, { knock: 8 });
          for (let k = 1; k < len; k += 2.5) g.world.fx.burst(new THREE.Vector3(tl.x + Math.sin(f) * k, 1.2, tl.z + Math.cos(f) * k), 0xff5a4a, 3, 3, 2, 0.35);
          a.pos.x = ex; a.pos.z = ez; g.world.fx.slash(a.pos, f + Math.PI, 0xff4a3a, 4, false, 1.4); g.shake(0.35); g.sfx('heavy'); } });
    };
    if (p === 'iai') {
      a.anim.setLoop('windup'); const w = 1.0 * sp;
      a.tele = [iaiAt(t, w, 1.4)];
      a.act(null, w + 0.6, [[w + 0.1, () => a.tele = null]]);
    }
    if (p === 'iaiTriple') {
      g.banner('三連居合い！', 'warn'); const ev = [], step = 0.85 * sp;
      a.anim.setLoop('windup');
      for (let k = 0; k < 3; k++) ev.push([k * (step + 0.25), () => { a.anim.setLoop('windup'); const hs = alive(); a.tele = [iaiAt(hs[k % Math.max(1, hs.length)] || t, step, 1.15)]; }]);
      ev.push([3 * (step + 0.25) + 0.1, () => a.tele = null]);
      a.act(null, 3 * (step + 0.25) + 0.5, ev);
    }
    if (p === 'bladeRain') { // the floating swords rain down around the heroes
      a.anim.play('pray'); g.sfx('roar'); g.banner('刃の雨', 'warn');
      const n = this.phase >= 2 ? 15 : 10, ev = [];
      for (let i = 0; i < n; i++) ev.push([0.2 + i * 0.13, () => { const h = alive()[i % Math.max(1, alive().length)] || t;
        circleAt(clamp(h.pos.x + rr(-2.2, 2.2), -17, 17), clamp(h.pos.z + rr(-2.2, 2.2), -17, 17), 1.6, 0.85, 0.75, { layer: i % 4, color: 0xff3a2a }); }]);
      a.act(null, 0.2 + n * 0.13 + 0.4, ev);
    }
    if (p === 'flameWave') { // crimson fire fans out in waves
      a.faceTo(t.pos); a.anim.setLoop('windup'); const w = 0.7 * sp, waves = this.phase >= 2 ? 3 : 2, ev = [];
      for (let k = 0; k < waves; k++) ev.push([w + k * 0.45, () => { a.anim.setLoop(null); a.anim.play('throw'); a.faceTo(t.pos);
        for (let i = -4; i <= 4; i++) g.projectile({ owner: a, pos: a.pos.clone().setY(1.6), ang: a.facing + i * 0.17 + (k % 2) * 0.085, speed: 11, radius: 0.6, range: 22, mult: 0.6, color: 0xff4a2a, size: 0.5, style: 'flame' });
        g.sfx('enemyShot'); }]);
      a.act(null, w + waves * 0.45 + 0.3, ev);
    }
    if (p === 'combo') { // claw -> ring -> slam on everyone
      this.run('sweep');
      const ev = a.events.map(e => [e.t, e.fn]);
      ev.push([1.9, () => { const ring = 'ring'; this.lastCombo = true; a.lock = 0; this.run(ring); }]);
      a.act(null, 2.0, ev);
    }
    newBossPattern(this, p, t, sp, circleAt); // ガンテツ and ヒサメ (04b_bosses2.js)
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
  { title: 'WAVE 2', sub: 'ヒトツガサとヤブレ灯に注意', spawns: [['kemurin', 4], ['hitotsume', 3, 1.5], ['yabure', 2, 4], ['kemurin', 3, 8]] },
  { title: 'WAVE 3', sub: '大物ドンガラ出現', spawns: [['dossun', 1], ['kemurin', 4, 1.5], ['yabure', 2, 4], ['hitotsume', 3, 6], ['yabure', 2, 10], ['dossun', 1, 12]] },
  { title: 'BOSS', sub: 'クラヤミ大王', spawns: [['kurayami', 1]], boss: true },
];
const TIME_LIMIT = 420;
// how fast the special gauge fills (out of 100): per hit (x the hit's size against the hero's attack), per share of max HP taken or healed, per ghost beaten
const GAUGE = { hit: 0.36, hurt: 26, heal: 17, kill: 0.7, share: 0.17, swap: 3 }; // Dec 28: about 2x slower than before (hit 0.75, hurt 45, heal 30, kill 1, share 0.3, swap 4)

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
    this.addGauge(h, GAUGE.swap, 'swap'); h.invuln = Math.max(h.invuln, 0.3);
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
  // the special-move gauge: every gain goes through here, so its pace is set in one place (GAUGE) and can be measured
  addGauge(h, v, why) { if (!h || !h.isHero || !(v > 0)) return; const before = h.gauge; h.gauge = Math.min(100, h.gauge + v); if (this.gaugeLog) { this.gaugeLog[why] = (this.gaugeLog[why] || 0) + (h.gauge - before); if (before < 100 && h.gauge >= 100) this.gaugeLog.fills = (this.gaugeLog.fills || 0) + 1; } }
  later(delay, evs) { for (const [t, fn] of evs) this.timers.push({ t: delay + t, fn }); }

  clear() {
    for (const a of this.actors) a.dispose();
    for (const p of this.projectiles) Shots.release(p.shape); Shots.clearAll();
    if (this.mission) { this.mission.dispose(); this.mission = null; } this.timeLimit = TIME_LIMIT;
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
    this.bossKind = BOSSES[opts.boss] ? opts.boss : 'kurayami';
    this.waves = WAVES.map(w => w.boss ? Object.assign({}, w, { sub: ENEMIES[this.bossKind].name, spawns: [[this.bossKind, 1]] }) : w);
    const mdef = MISSIONS[opts.mission];
    this.world.setStage(mdef ? 'town' : BOSSES[this.bossKind].stage);
    if (mdef) { this.mission = new Mission(this, opts.mission); this.timeLimit = mdef.time + 8; this.waves = []; }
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
    this.banner(mdef ? 'ミッション「' + mdef.name + '」\n' + mdef.goal : '出動！ ' + STAGES[this.world.stage].name, 'big');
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
    const waves = this.waves || WAVES;
    if (this.waveIdx >= waves.length) { this.finish(true); return; }
    const w = waves[this.waveIdx];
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
      const boss = ENEMIES[kind].boss, ang = base + (i / n) * 1.4 - 0.7, r = boss ? 0 : ARENA_R - 3 - rnd() * 3;
      const x = boss ? 0 : Math.sin(ang) * r, z = boss ? -6 : Math.cos(ang) * r;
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
    if (win) score = (this.mission ? this.mission.score(win) : 100 - Math.max(0, (t - 180) / 4)) - downs * 6 + (this.diffKey === 'hard' ? 10 : 0);
    const rank = !win ? '-' : score >= 85 ? 'S' : score >= 70 ? 'A' : score >= 50 ? 'B' : 'C';
    const mvp = party.reduce((b, p) => (p.dmg + p.heal * 1.2 + p.revives * 300) > (b.dmg + b.heal * 1.2 + b.revives * 300) ? p : b, party[0]);
    let loot = { cloth: this.loot.cloth, fang: this.loot.fang, crystal: 0, horn: 0, gold: 0, bolt: 0, blade: 0 };
    if (this.mission) loot = this.mission.loot(win, rank, this.diffKey === 'hard');
    else if (win) {
      const hard = this.diffKey === 'hard', bm = BOSSES[this.bossKind] || BOSSES.kurayami;
      loot[bm.mat] += (hard ? 4 : 2) + (rank === 'S' ? 2 : rank === 'A' ? 1 : 0) + Math.floor(rnd() * 2);
      if (bm.mat !== 'crystal') loot.crystal += 1 + Math.floor(rnd() * 2);
      loot.horn = (hard ? 1 : 0) + (rnd() < (hard ? 0.6 : 0.45) + (bm.stars - 2) * 0.15 ? 1 : 0);
      loot.gold = rank === 'S' ? (hard ? 2 : 1) : 0;
    } else { loot.cloth = Math.floor(loot.cloth / 2); loot.fang = Math.floor(loot.fang / 2); }
    const xp = Math.round(((win ? 150 : 50) + 30 * Math.max(0, Math.min(this.waveIdx, 4))) * (this.diffKey === 'hard' ? 1.5 : 1) * (1 + ((BOSSES[this.bossKind] || {}).stars - 2 || 0) * 0.25));
    const mxp = this.mission ? Math.round(this.mission.def.xp * (win ? 1 : 0.35) * (this.diffKey === 'hard' ? 1.5 : 1)) : 0;
    this.result = { xp: this.mission ? mxp : xp, loot, win, boss: this.bossKind, mission: this.mission ? this.mission.id : null, time: t, party, downs, rank, mvp: mvp.kind, waveReached: this.waveIdx + 1, bossHp: this.boss ? this.boss.hp / this.boss.maxHp : 1 };
    for (const h of this.heroes) if (h.active) { h.cancelAction(); h.anim.setLoop(win ? 'victory' : null); }
    if (win) Sound.music('win'); else { this.sfx('lose'); Sound.music('calm'); } // the victory music has its own fanfare, so no extra sound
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
    if (this.mission) this.mission.teleHit(tl, a, mult);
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
      if (src.isHero) this.addGauge(src, (amt / src.atk) * GAUGE.hit * (o.gaugeMul || 1) * src.mods.gauge, 'hit');
    }
    if (t.isHero) this.addGauge(t, (amt / t.maxHp) * GAUGE.hurt, 'hurt');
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
    if (src) { src.stats.heal += real; if (src.isHero && src !== t) this.addGauge(src, real / t.maxHp * GAUGE.heal, 'heal'); }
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
    if (src && src.isHero) this.addGauge(src, t.def.gauge * GAUGE.kill, 'kill');
    if (this.loot && this.state === 'play') { if (t.kind === 'dossun') this.loot.fang++; else if (!t.def.boss && t.kind !== 'kage' && rnd() < 0.4 && !(this.mission && this.loot.cloth >= 12)) this.loot.cloth++; }
    for (const h of this.heroes) if (h.active && h !== src) this.addGauge(h, t.def.gauge * GAUGE.share, 'share');
    if (t.def.boss) {
      this.hitstop(0.35); this.shake(1);
      for (const e of this.actors) if (e.team === 1 && e.active) { e.hp = 0; this.kill(e, null); }
      this.banner(t.def.name + 'をたおした！', 'big');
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
    h.downed = false; h.hp = Math.max(1, h.maxHp * frac); h.invuln = 1.5; h.stamina = STAMINA.max; h.tired = false; h.anim.action = null; h.anim.play('victory');
    h.anim.action = null;
    if (src) { src.stats.revives++; }
    this.world.fx.pillar(h.pos, 0xffe8a0, 5, 0.8, 0.7); this.world.fx.rise(h.pos, 0xffe8a0, 12, 0.6, 1);
    this.sfx('revive'); this.floatText(h, '復活！', 'heal');
  }
  // o.style picks the look (05b_shots.js); o.muzzle names the bone it leaves from, for the look only (the hit path is unchanged)
  projectile(o) {
    const style = o.style || 'ball', shape = Shots.make(style, o.radius, o.size, o.color);
    const p = Object.assign({ id: ++this.uid, team: o.owner.team, shape, mesh: shape.root, style, traveled: 0, hit: new Set() }, o);
    p.pos = o.pos.clone();
    const bone = o.muzzle && o.owner.model && o.owner.model.bones && o.owner.model.bones[o.muzzle];
    if (bone) { bone.updateWorldMatrix(true, false); p.voff = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld).sub(p.pos); if (p.voff.lengthSq() > 4) p.voff = null; else p.voffT = 0.14; }
    p.mesh.position.copy(p.pos); if (p.voff) p.mesh.position.add(p.voff);
    Shots.update(shape, 0, p.ang, p.mesh.position.y); this.world.scene.add(p.mesh);
    Shots.launch(this.world.fx, style, p.mesh.position, p.ang, o.color);
    this.projectiles.push(p);
  }
  // a calm green ring showing where to stand (ヒサメ's white world), drawn for `life` seconds
  safeMark(x, z, r0, r1, life, record = true) {
    const m = new THREE.Mesh(new THREE.RingGeometry(Math.max(0.01, r0), r1, 48), new THREE.MeshBasicMaterial({ color: 0x6dffa8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, 0.07, z); m.userData.ownGeo = true;
    this.world.fx.timed(m, life, (mm, f) => { mm.material.opacity = (0.22 + 0.16 * Math.sin(this.time * 9)) * Math.min(1, f * 4); });
    if (record && this.netLog) this.rec('m', Math.round(x * 10), Math.round(z * 10), Math.round(r0 * 10), Math.round(r1 * 10), Math.round(life * 100));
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
      if (p.voff) { p.voffT -= dt; const f = Math.max(0, p.voffT / 0.14); p.mesh.position.addScaledVector(p.voff, f * f); if (f <= 0) p.voff = null; }
      Shots.update(p.shape, dt, p.ang, p.mesh.position.y); Shots.shed(this.world.fx, p.shape, p.mesh.position, p.color);
      let dead = p.traveled > p.range;
      if (this.mission && this.mission.projHit(p)) { Shots.hit(this.world.fx, p.style, p.pos, p.ang, p.color); p.landed = true; dead = true; }
      if (!dead) for (const t of this.actors) {
        if (t.team === p.team || !t.active || p.hit.has(t)) continue;
        if (dist2(t.pos, p.pos) < (t.radius + p.radius) ** 2) {
          p.hit.add(t);
          this.damage(t, p.owner.atk * p.mult, p.owner.alive ? p.owner : null, { knock: p.knock || 1, from: p.pos, stagger: true, breakMul: p.breakMul });
          Shots.hit(this.world.fx, p.style, p.pos, p.ang, p.color); p.landed = true;
          p.onHit && p.onHit(t, p);
          if (!p.pierce) { dead = true; break; }
        }
      }
      if (dead) { if (!p.landed) Shots.fizzle(this.world.fx, p.style, p.pos, p.color); Shots.release(p.shape); this.projectiles.splice(i, 1); }
    }
    Shots.tick(dt);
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
    if (this.mission) this.mission.update(dt);
    else if (this.state === 'play') {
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
  a.input.mx = clamp(+inp.mx || 0, -1, 1); a.input.mz = clamp(+inp.mz || 0, -1, 1); a.input.attack = !!inp.a; a.input.dash = !!inp.d;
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
    pt: this.heroes.map(h => KINDS.indexOf(h.kind)), gv: this.heroes.map(h => ((this.gear && this.gear[h.kind]) || []).join(',')), nm: this.names || null, sg: this.world.stage, bk: this.bossKind, mi: this.mission ? this.mission.id : undefined, ms: this.mission ? this.mission.snap() : undefined, mu: this.boss && this.boss.alive ? 1 : 0, a: [], t: [], p: [], z: [], e: [] };
  for (const a of this.actors) {
    let fl = (a.alive ? 1 : 0) | (a.downed ? 2 : 0) | (a.stun > 0 ? 4 : 0) | (a.taunt > 0 ? 8 : 0) | (a.breakStun > 0 ? 16 : 0) | (a.enraged ? 32 : 0) |
      (a.model.group.visible ? 0 : 64) | (a.flash > 0 ? 128 : 0) | (a.shield > 0 ? 256 : 0);
    const row = [a.id, KINDS.indexOf(a.kind), q10(a.pos.x), q10(a.pos.z), Math.round(a.facing * 100), Math.round(a.hp), a.maxHp, fl,
      a.anim.action ? ANIM_NAMES.indexOf(a.anim.aname) : -1, a.anim.seq || 0, a.anim.loopName ? ANIM_NAMES.indexOf(a.anim.loopName) : -1];
    if (a.isHero) row.push(Math.round(a.gauge), Math.round(a.revive * 100));
    if (a.def.boss) row.push(Math.round((a.breakStun > 0 ? 1 : a.breakVal / a.breakMax) * 100));
    s.a.push(row);
  }
  if (me) s.mc = [q10(Math.max(0, me.cd.skill)), q10(me.skillCd), q10(Math.max(0, me.cd.roll)), q10(Math.max(0, this.swapCds[1] || 0)), Math.round(me.stamina ?? STAMINA.max) * (me.tired ? -1 : 1)];
  for (const t of this.telegraphs) if (!t.done) s.t.push([t.id, SHAPES.indexOf(t.shape), q10(t.x), q10(t.z), Math.round((t.facing || 0) * 100),
    q10(t.r || t.len || 0), q10(t.shape === 'cone' ? t.ang : t.shape === 'donut' ? t.r0 : t.shape === 'line' ? t.w : 0), t.color || 0, q10(t.t), q10(t.delay), t.layer || 0]);
  for (const z of this.zones) s.z.push([z.id, q10(z.x), q10(z.z), q10(z.r), z.color]);
  if (this.state !== 'play' && this.result) s.r = this.result;
  // events from the last ~0.6 s; projectiles and events are trimmed to keep within the presence budget
  const recent = (this.netLog || []).filter(e => this.time - e[1] < 0.6);
  const seenSfx = new Set();
  for (let i = recent.length - 1; i >= 0; i--) { const e = recent[i]; if (e[2] === 's') { if (seenSfx.has(e[3])) continue; seenSfx.add(e[3]); } s.e.unshift([e[0], ...e.slice(2)]); }
  const projs = this.projectiles.slice(-28).map(p => [p.id, q10(p.pos.x), q10(p.pos.y), q10(p.pos.z), p.color, Math.round((p.size || 0.25) * 100), Shots.styleIndex(p.style), Math.round(p.ang * 20), Math.round(p.radius * 100)]);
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
  reset() { this.clear(); this.byId.clear(); this.teleById.clear(); for (const p of this.projById.values()) Shots.release(p.shape); this.projById.clear(); this.zoneById.clear(); this.boss = null; this.result = null; this.lastSeq = 0; this.players = []; this.musicMode = null; }
  apply(s, now) {
    if (s.bk && typeof loadBossBody === 'function' && !s.mi) loadBossBody(s.bk); // the host's boss: read its painted body before it appears
    if (!s || !Array.isArray(s.a)) return;
    this.lastSnapAt = now;
    if (s.g !== this.gid) { this.reset(); this.gid = s.g; this.state = 'play'; this.startClock = s.c; }
    if (s.mi && MISSIONS[s.mi] && (!this.mission || this.mission.id !== s.mi)) { if (this.mission) this.mission.dispose(); this.mission = new Mission(this, s.mi, true); this.timeLimit = MISSIONS[s.mi].time + 8; }
    if (this.mission && s.ms) this.mission.apply(s.ms);
    this.clock = (s.c || 0) / 10; this.waveIdx = s.w | 0;
    // the friend's phone follows the host: battle music from the start, the boss track when the boss is out
    if (s.mu && this.musicMode !== 1) { this.musicMode = 1; Sound.music('boss'); } else if (this.musicMode == null) { this.musicMode = 0; Sound.music('battle', true); }
    // what each hero has equipped, so weapons look the same on both phones
    if (Array.isArray(s.pt) && Array.isArray(s.gv)) { this.gear = {}; s.pt.forEach((ki, i) => { const k = KINDS[ki]; if (k && typeof s.gv[i] === 'string') this.gear[k] = s.gv[i].split(',').filter(id => GEAR[id]).slice(0, 2); }); }
    if (typeof s.sg === 'string' && STAGES[s.sg]) this.world.setStage(s.sg);
    if (Array.isArray(s.nm)) this.names = s.nm.slice(0, 2).map(n => String(n || '').slice(0, 10));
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
    if (me && Array.isArray(s.mc)) { me.cd.skill = s.mc[0] / 10; me.skillCd = Math.max(0.1, s.mc[1] / 10); me.cd.roll = s.mc[2] / 10; this.swapCds[0] = s.mc[3] / 10; if (s.mc[4] !== undefined) { me.stamina = Math.abs(s.mc[4]); me.tired = s.mc[4] < 0 || (s.mc[4] === 0); } }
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
      const [id, x, y, z, color, size, st = 0, aq = 0, rad = 35] = r; pseen.add(id);
      let p = this.projById.get(id);
      if (!p) { const style = Shots.styleAt(st), shape = Shots.make(style, rad / 100, size / 100, color); shape.root.position.set(x / 10, y / 10, z / 10); this.world.scene.add(shape.root);
        p = { mesh: shape.root, shape, style, color, ang: aq / 20 }; this.projById.set(id, p); Shots.update(shape, 0, p.ang, y / 10); Shots.launch(this.world.fx, style, shape.root.position, p.ang, color, false); }
      p.tx = x / 10; p.ty = y / 10; p.tz = z / 10; p.ang = aq / 20;
    }
    for (const [id, p] of this.projById) if (!pseen.has(id)) { Shots.fizzle(this.world.fx, p.style, p.mesh.position, p.color); Shots.release(p.shape); this.projById.delete(id); }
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
      if (s.r.win) Sound.music('win'); else { Sound.play('lose'); Sound.music('calm'); }
      this.ui && this.ui.showResult(s.r, true);
    }
  }
  playEvent(e) {
    const fx = this.world.fx, ui = this.ui, t = e[1];
    if (t === 'd') { const [, , x, y, z, v, k] = e; ui && ui.dmgNumber(x, y, z, typeof v === 'number' ? v : String(v).slice(0, 12), NUM_KINDS.includes(k) ? k : 'normal');
      if (typeof v === 'number') fx.burst(new THREE.Vector3(x, y - 0.4, z), k === 'hurt' ? 0xff5a5a : k === 'heal' ? 0x8dffb5 : k === 'crit' ? 0xffe14a : 0xffffff, 5, 4, 2, 0.35); }
    if (t === 'n') ui && ui.banner(String(e[2]).slice(0, 60), e[3]);
    if (t === 'c') { const a = [...this.byId.values()].find(x => x.netId === e[2]); if (a && ui) ui.cutIn(a); if (a) fx.ring(a.pos, new THREE.Color(a.def.color).getHex(), 0.5, 4, 0.5); }
    if (t === 's' && e[2] !== 'win') Sound.play(String(e[2])); // an older host still sends the win sound; the victory music takes its place
    if (t === 'k') this.shakeV = Math.max(this.shakeV, (e[2] | 0) / 10);
    if (t === 'r') fx.ring({ x: e[2] / 10, z: e[3] / 10 }, e[4], e[5] / 10, e[6] / 10, e[7] / 10, e[8] / 10);
    if (t === 'l') fx.slash({ x: e[2] / 10, z: e[3] / 10 }, e[4] / 100, e[5], e[6] / 10, false, e[7] / 10);
    if (t === 'p') fx.pillar({ x: e[2] / 10, z: e[3] / 10 }, e[4], e[5] / 10, e[6] / 10, e[7] / 10);
    if (t === 'f') Shots.fall(this, { x: e[2] / 10, z: e[3] / 10 }, Shots.styleAt(e[4] ?? 2), false, e[5] ? { life: e[5] / 100, height: e[6] / 10, scale: e[7] / 100 } : {});
    if (t === 'k') Shots.lob(this, { x: e[2] / 10, y: 3.2, z: e[3] / 10 }, { x: e[4] / 10, z: e[5] / 10 }, e[6] / 100, Shots.styleAt(e[7]), e[8] / 100, false);
    if (t === 'm') this.safeMark(e[2] / 10, e[3] / 10, e[4] / 10, e[5] / 10, e[6] / 100, false);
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
      Shots.update(p.shape, dt, p.ang, p.mesh.position.y); Shots.shed(this.world.fx, p.shape, p.mesh.position, p.color);
    }
    Shots.tick(dt);
    if (this.mission) this.mission.update(dt);
    for (const tl of this.teleById.values()) if (!tl.done) { tl.t += dt; if (tl.t < tl.delay) tl.update(0); }
    for (const z of this.zoneById.values()) { z.mesh.material.opacity = 0.18 + 0.08 * Math.sin(this.time * 6); if (rnd() < 0.5) { const a = rnd() * TAU, r = Math.sqrt(rnd()) * z.r; this.world.fx.small.emit(z.x + Math.sin(a) * r, 0.1, z.z + Math.cos(a) * r, 0, 1.6, 0, z.color, 0.8); } }
    this.world.update(dt, this.time);
    if (this.shakeV > 0) this.shakeV = Math.max(0, this.shakeV - dt * 2.5);
  }
}

// ===== missions: short jobs for the troupe, with goals besides beating a boss (ランタン隊's own) =====
// A mission replaces the waves: it spawns its own ghosts, keeps its own goal, and tells enemies and AI allies what matters.
const MISSIONS = {
  toro: { name: '灯籠まもり', title: '神社の大灯籠を守りぬけ', time: 150, rec: 3, color: '#e0a040', goal: '大灯籠を2分30秒守る',
    desc: 'おばけが大灯籠の火を消しにくる。2分30秒のあいだ、灯籠をこわされないように守ろう。灯籠を狙うおばけを先にたおすのがコツ。',
    reward: { cloth: 6, crystal: 2 }, xp: 220 },
  akari: { name: '灯りともし', title: '暗い町に灯りをもどせ', time: 180, rec: 6, color: '#ffb040', goal: '5つの灯籠を全部ともす',
    desc: '町の灯籠が5つ消えた。そばに立つと火がともるが、おばけが近くにいる間はつかない。ヤブレ灯は火を吹き消すので先にたおそう。5つ全部ともれば成功。',
    reward: { cloth: 8, fang: 2, crystal: 2 }, xp: 260 },
  maigo: { name: '迷子送り', title: '迷子の提灯を神社の門へ', time: 200, rec: 9, color: '#ff8a5a', goal: '迷子を門まで送りとどける',
    desc: '迷子の小さな提灯おばけを、神社の門まで送ろう。仲間がそばにいる時だけ歩く。おばけが狙ってくるので守りながら進もう。',
    reward: { cloth: 6, fang: 3, crystal: 3 }, xp: 300 },
};
const MISSION_ORDER = ['toro', 'akari', 'maigo'];

// a stone shrine lantern: base, post, firebox that glows when lit, four-sided roof
function makeToro(scale = 1) {
  const g = new THREE.Group(), stone = new THREE.MeshToonMaterial({ color: 0xa49c8c, gradientMap: typeof toonGradient === 'function' ? toonGradient() : null });
  const add = (geo, m, y, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.rotation.y = ry; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.8, 0.95, 0.35, 6), stone, 0.17);
  add(new THREE.CylinderGeometry(0.26, 0.32, 1.5, 8), stone, 1.1);
  add(new THREE.CylinderGeometry(0.72, 0.62, 0.22, 6), stone, 1.95);
  const fire = new THREE.MeshBasicMaterial({ color: 0x2a2018 }), glow = new THREE.MeshBasicMaterial({ color: 0xffb04a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  add(new THREE.BoxGeometry(0.62, 0.62, 0.62), stone, 2.38);
  for (let k = 0; k < 4; k++) { const w = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.36), fire); w.position.set(Math.sin(k * Math.PI / 2) * 0.315, 2.38, Math.cos(k * Math.PI / 2) * 0.315); w.rotation.y = k * Math.PI / 2; g.add(w); }
  const halo = add(new THREE.SphereGeometry(0.75, 12, 8), glow, 2.38);
  add(new THREE.ConeGeometry(0.95, 0.55, 4), stone, 2.97, Math.PI / 4);
  add(new THREE.SphereGeometry(0.13, 8, 6), stone, 3.32);
  g.scale.setScalar(scale);
  return { g, fire, glow, halo, setLit(on, k = 1) { fire.color.setHex(on ? 0xffd27a : 0x2a2018); glow.opacity = on ? 0.32 * k : 0; } };
}
// the lost little paper lantern ghost that wants to go home
function makeMaigo() {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const paper = new THREE.MeshBasicMaterial({ color: 0xff9a5a }), cap = new THREE.MeshBasicMaterial({ color: 0x2a1a14 }), ink = new THREE.MeshBasicMaterial({ color: 0x1a0e08 });
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), paper); b.scale.set(1, 1.15, 1); b.position.y = 0.9; body.add(b);
  for (const y of [0.42, 1.38]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.1, 12), cap); c.position.y = y; body.add(c); }
  for (let k = 0; k < 3; k++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.42 * Math.cos((k - 1) * 0.55), 0.012, 4, 20), cap); r.rotation.x = Math.PI / 2; r.position.y = 0.9 + (k - 1) * 0.24; body.add(r); }
  for (const x of [-0.13, 0.13]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), ink); e.position.set(x, 1.0, 0.4); body.add(e); }
  const m = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.015, 4, 10, Math.PI), ink); m.position.set(0, 0.86, 0.41); m.rotation.z = Math.PI; body.add(m);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.8, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffa050, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending })); glow.position.y = 0.9; body.add(glow);
  return { g, body };
}

class Mission {
  constructor(game, id, mirror = false) {
    this.g = game; this.id = id; this.def = MISSIONS[id]; this.mirror = mirror; this.t = 0; this.spawnT = 3; this.group = new THREE.Group(); game.world.scene.add(this.group);
    this.done = false; this.msg = 0;
    const w = game.world; this.light0 = [w.hemi.intensity, w.warm.intensity, w.baseSun];
    const hpMul = (game.diff && game.diff.hp) || 1;
    if (id === 'toro') {
      this.toro = makeToro(1.6); this.toro.g.position.set(0, 0, -1); this.toro.setLit(true); this.group.add(this.toro.g);
      this.obj = { pos: new THREE.Vector3(0, 0, -1), radius: 1.3, active: true, team: 0, isObj: true, hp: 9000 * hpMul, maxHp: 9000 * hpMul };
    } else if (id === 'akari') {
      this.lamps = [0, 1, 2, 3, 4].map(i => { const a = i / 5 * TAU + 0.3, r = 11; const t = makeToro(0.75); t.g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r - 1); this.group.add(t.g);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 32), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(t.g.position.x, 0.06, t.g.position.z); ring.scale.setScalar(0.01); this.group.add(ring);
        return { t, ring, pos: t.g.position, radius: 0.8, active: false, team: 0, isObj: true, lit: false, prog: 0, blow: 0 }; });
      this.dim(0); this.guarded = false;
    } else if (id === 'maigo') {
      this.path = [[0, 15.5], [-9, 12], [-14, 4], [-10, -4], [-2, -1], [7, 3], [13, -3], [10, -11], [2, -12], [0, -15.5]].map(([x, z]) => new THREE.Vector3(x, 0, z));
      this.seg = 0; this.kid = makeMaigo(); this.kid.g.position.copy(this.path[0]); this.group.add(this.kid.g);
      this.goalRing = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.7, 40), new THREE.MeshBasicMaterial({ color: 0x8dffb5, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      this.goalRing.rotation.x = -Math.PI / 2; this.goalRing.position.set(0, 0.06, -15.5); this.group.add(this.goalRing);
      this.obj = { pos: this.kid.g.position, radius: 0.6, active: true, team: 0, isObj: true, hp: 5200 * hpMul, maxHp: 5200 * hpMul };
      this.walking = false;
    }
  }
  // darkness for 灯りともし: the town brightens with every lantern lit
  dim(n) { const w = this.g.world, k = 0.3 + 0.7 * n / 5; w.hemi.intensity = this.light0[0] * k; w.warm.intensity = this.light0[1] * (0.5 + 0.5 * k); w.baseSun = this.light0[2] * k; }
  dispose() { this.g.world.scene.remove(this.group); const w = this.g.world; w.hemi.intensity = this.light0[0]; w.warm.intensity = this.light0[1]; w.baseSun = this.light0[2]; w.sun.intensity = this.light0[2]; }
  // ---- who the ghosts go for ----
  pickTarget(e) {
    if (e.home && !e.home.lit && !this.g.heroes.some(h => h.active && dist(h.pos, e.home.pos) < 7)) return { pos: e.home.pos, radius: 2.4, active: true, team: 0, isObj: true, idle: true };
    if (this.id === 'toro' && e.raider && this.obj.active) return this.obj;
    if (this.id === 'maigo' && e.raider && this.obj.active) return this.obj;
    if (this.id === 'akari' && e.kind === 'yabure') { let best = null, bd = 1e9; for (const l of this.lamps) if (l.lit) { const d = dist(l.pos, e.pos); if (d < bd) { bd = d; best = l; } } return best; }
    return null;
  }
  hitObj(o, amt, src) {
    if (this.id === 'akari') { if (!o.lit) return; o.fl = (o.fl || 2) - 1; if (o.fl > 0) { this.g.banner('灯りがゆれている！ ヤブレ灯をたおそう', 'small'); return; } o.lit = false; o.active = false; o.prog = 0; this.g.banner('灯りが吹き消された！', 'warn'); this.g.sfx('down'); return; } // a lit flame takes two puffs to go out
    if (!o.active || this.g.state !== 'play') return;
    o.hp = Math.max(0, o.hp - amt); this.hurtT = 0.15;
    this.g.ui && this.g.ui.dmgNumber(o.pos.x, 2.2, o.pos.z, Math.round(amt), 'hurt');
    if (o.hp <= 0) { o.active = false; this.fail(this.id === 'toro' ? '大灯籠がこわされた…' : '迷子がやられてしまった…'); }
    else if (o.hp < o.maxHp * 0.35 && !this.warned) { this.warned = true; this.g.banner(this.id === 'toro' ? '大灯籠があぶない！' : '迷子があぶない！', 'warn'); }
  }
  objs() { return this.id === 'akari' ? this.lamps.filter(l => l.lit) : this.obj && this.obj.active ? [this.obj] : []; }
  teleHit(tl, a, mult) { if (a.team === 0) return; for (const o of this.objs()) if (tl.contains(o)) this.hitObj(o, a.atk * mult, a); }
  projHit(p) { if (p.team === 0) return false; for (const o of this.objs()) if (dist2(o.pos, p.pos) < (o.radius + p.radius) ** 2) { this.hitObj(o, p.owner.atk * p.mult, p.owner); return true; } return false; }
  // ---- what an AI ally should do instead of fighting, if anything ----
  aiGoal(h, foes) {
    const near = foes.filter(f => dist(f.pos, h.pos) < 4.5).length;
    if (this.id === 'akari') {
      if (near >= 2) return null;
      const unlit = this.lamps.filter(l => !l.lit); if (!unlit.length) return null;
      const order = this.g.heroes.filter(x => x.ai && x.active); const i = order.indexOf(h); if (i < 0) return null;
      if (i === 0 && foes.length > 3) return null; // one ally keeps the ghosts busy when there are many
      const pick = unlit.slice().sort((a, b) => dist(a.pos, h.pos) - dist(b.pos, h.pos))[Math.min(unlit.length - 1, i % 2)];
      return pick.pos;
    }
    if (this.id === 'maigo') { const d = dist(this.obj.pos, h.pos); if (d > 4 || (!near && d > 2.2)) return this.obj.pos; return null; }
    if (this.id === 'toro') { const d = dist(this.obj.pos, h.pos); if ((d > 6 && near === 0) || d > 11) return this.obj.pos; return null; }
    return null;
  }
  // ---- where the arrow at the screen edge points when the goal is out of sight ----
  focus() {
    if (this.id === 'akari') { const p = this.g.player, dark = this.lamps.filter(l => !l.lit); if (!dark.length || !p) return null; return dark.reduce((b, l) => dist(l.pos, p.pos) < dist(b.pos, p.pos) ? l : b).pos; }
    return this.obj && this.obj.active ? this.obj.pos : null;
  }
  // ---- who an AI ally should hit first, if anyone ----
  aiTarget(h, foes) {
    if (this.id === 'akari') { const y = foes.filter(f => f.kind === 'yabure' && f.target && f.target.isObj && !f.target.idle); if (y.length) return y.reduce((b, f) => dist(f.pos, h.pos) < dist(b.pos, h.pos) ? f : b); }
    if (this.id !== 'akari' && this.obj && this.obj.active) { const r = foes.filter(f => f.target === this.obj && dist(f.pos, this.obj.pos) < 6); if (r.length && dist(h.pos, this.obj.pos) < 12) return r.reduce((b, f) => dist(f.pos, h.pos) < dist(b.pos, h.pos) ? f : b); }
    return null;
  }
  // ---- the bar under the timer ----
  bar() {
    if (this.id === 'akari') { const n = this.lamps.filter(l => l.lit).length; return { name: `灯り ${n} / 5`, frac: n / 5 }; }
    if (this.id === 'maigo') return { name: '迷子の提灯', frac: this.obj.hp / this.obj.maxHp, sub: Math.min(1, this.progress()) };
    return { name: '大灯籠', frac: this.obj.hp / this.obj.maxHp };
  }
  progress() { if (this.id !== 'maigo') return 0; let tot = 0, done = 0; for (let i = 0; i < this.path.length - 1; i++) { const l = this.path[i].distanceTo(this.path[i + 1]); tot += l; if (i < this.seg) done += l; else if (i === this.seg) done += this.path[i].distanceTo(this.obj.pos); } return done / tot; }
  // ---- ghosts ----
  spawn(kind, n, raid) {
    const base = rnd() * TAU, focus = this.id === 'maigo' ? this.obj.pos : this.id === 'toro' ? this.obj.pos : { x: 0, z: 0 };
    for (let i = 0; i < n; i++) { const ang = base + (i / n) * 1.2 - 0.6, r = this.id === 'maigo' ? 9 + rnd() * 3 : ARENA_R - 3 - rnd() * 3;
      const x = clamp(focus.x + Math.sin(ang) * r, -17, 17), z = clamp(focus.z + Math.cos(ang) * r, -17, 17);
      const e = this.g.spawnEnemy(kind, x, z); e.raider = raid !== undefined ? raid : rnd() < 0.6; }
  }
  plan() { // a ramp of groups; each mission leans on different ghosts
    const t = this.t, alive = this.g.actors.filter(a => a.team === 1 && a.alive).length, ramp = Math.min(1, t / this.def.time);
    if (alive > 9 + ramp * 4) return 1.5;
    if (this.id === 'toro') { this.spawn('kemurin', 3 + Math.round(ramp * 2)); if (t > 30) this.spawn(rnd() < 0.5 ? 'hitotsume' : 'yabure', 2); if (t > 80 && rnd() < 0.5) this.spawn('dossun', 1, true); return 11 - ramp * 3; }
    if (this.id === 'akari') { // fresh ghosts go back to haunt the dark lanterns; the torn lanterns hunt the lit ones
      const dark = this.lamps.filter(l => !l.lit); if (this.g.actors.filter(a => a.kind === 'yabure' && a.alive).length < 2 + (t > 90 ? 1 : 0)) this.spawn('yabure', 1, false);
      for (let k = 0; k < 1 + Math.round(ramp); k++) { const l = dark.length ? dark[Math.floor(rnd() * dark.length)] : this.lamps[0]; const e = this.g.spawnEnemy(rnd() < 0.3 ? 'hitotsume' : 'kemurin', clamp(l.pos.x * 1.5, -17, 17), clamp(l.pos.z * 1.5, -17, 17)); e.raider = false; e.home = l; }
      return 12 - ramp * 3; }
    this.spawn('kemurin', 3 + Math.round(ramp * 2), true); if (t > 15) this.spawn(rnd() < 0.5 ? 'hitotsume' : 'yabure', 2); if (t > 60 && rnd() < 0.45) this.spawn('dossun', 1, false); return 9 - ramp * 3;
  }
  fail(text) { if (this.done) return; this.done = true; this.g.banner(text, 'warn'); this.g.later(1.0, [[0, () => this.g.finish(false)]]); }
  win(text) { if (this.done) return; this.done = true; this.g.banner(text, 'big'); for (const e of this.g.actors) if (e.team === 1 && e.active) { e.hp = 0; this.g.kill(e, null); } this.g.later(1.2, [[0, () => this.g.finish(true)]]); }
  // ---- every frame (the second phone only runs visuals) ----
  update(dt) {
    this.t += dt; const g = this.g;
    if (!this.mirror && g.state === 'play' && !this.done) {
      if (this.id === 'akari' && !this.guarded) { this.guarded = true; for (const l of this.lamps) for (let k = 0; k < 2; k++) { const e = g.spawnEnemy(k ? 'kemurin' : (rnd() < 0.5 ? 'kemurin' : 'hitotsume'), l.pos.x + rr(-2, 2), l.pos.z + rr(-2, 2)); e.raider = false; e.home = l; } }
      this.spawnT -= dt; if (this.spawnT <= 0) this.spawnT = this.plan();
      if (this.id === 'toro' && this.t >= this.def.time) this.win('大灯籠を守りぬいた！');
      if (this.id !== 'toro' && this.t >= this.def.time) this.fail('時間切れ…');
      if (this.id === 'akari') {
        for (const l of this.lamps) if (!l.lit) {
          const hs = g.heroes.filter(h => h.active && dist(h.pos, l.pos) < 1.9).length, haunted = g.actors.some(e => e.team === 1 && e.active && dist(e.pos, l.pos) < 3.0);
          l.haunted = haunted;
          if (hs && !haunted) { l.prog = Math.min(1, l.prog + dt / 4.2 * (1 + (hs - 1) * 0.3)); if (l.prog >= 1) { l.lit = true; l.active = true; l.fl = 2; g.sfx('heal'); g.world.fx.pillar(l.pos, 0xffd27a, 5, 0.5, 0.6); const n = this.lamps.filter(x => x.lit).length; if (n < 5) g.banner(`灯りがともった！ ${n} / 5`, 'small'); } }
          else l.prog = Math.max(0, l.prog - dt * 0.25);
        }
        if (this.lamps.every(l => l.lit)) this.win('町に灯りがもどった！');
      }
      if (this.id === 'maigo') {
        const near = g.heroes.some(h => h.active && dist(h.pos, this.obj.pos) < 5), scared = g.actors.some(e => e.team === 1 && e.active && dist(e.pos, this.obj.pos) < 3.5);
        this.walking = near && !scared;
        if (this.walking) { const to = this.path[this.seg + 1], d = dist(to, this.obj.pos), st = 1.15 * dt;
          if (d <= st) { this.obj.pos.copy(to); this.seg++; if (this.seg >= this.path.length - 1) this.win('迷子が家に帰れた！'); }
          else { this.obj.pos.x += (to.x - this.obj.pos.x) / d * st; this.obj.pos.z += (to.z - this.obj.pos.z) / d * st; this.face = Math.atan2(to.x - this.obj.pos.x, to.z - this.obj.pos.z); } }
        this.msg -= dt; if (!near && this.msg <= 0) { this.msg = 9; g.banner('迷子がこわがっている。そばに行こう', 'small'); }
      }
    }
    // visuals
    if (this.toro) { const k = this.obj.active ? 0.85 + 0.15 * Math.sin(this.t * 9) : 0; this.toro.setLit(this.obj.active, k); if (this.hurtT > 0) { this.hurtT -= dt; this.toro.g.position.x = Math.sin(this.t * 80) * 0.05; } else this.toro.g.position.x = 0; }
    if (this.lamps) { let n = 0; for (const l of this.lamps) { l.t.setLit(l.lit, 0.85 + 0.15 * Math.sin(this.t * 8 + l.pos.x)); l.ring.scale.setScalar(l.lit ? 0.01 : Math.max(0.01, l.prog)); l.ring.material.opacity = 0.35 + 0.35 * Math.sin(this.t * 6); if (l.lit) n++; }
      if (n !== this.litShown) { this.litShown = n; this.dim(n); } }
    if (this.kid) { const b = this.kid.body; b.position.y = 0.12 * Math.sin(this.t * 4); b.rotation.z = this.walking ? Math.sin(this.t * 8) * 0.12 : Math.sin(this.t * 22) * 0.05;
      if (this.face !== undefined) this.kid.g.rotation.y = angLerp(this.kid.g.rotation.y, this.face, Math.min(1, dt * 6)); this.goalRing.material.opacity = 0.35 + 0.3 * Math.sin(this.t * 4); }
  }
  // ---- sent to the second phone ----
  snap() {
    if (this.id === 'akari') return this.lamps.map(l => l.lit ? 10 : Math.round(l.prog * 9));
    if (this.id === 'maigo') return [Math.round(this.obj.pos.x * 10), Math.round(this.obj.pos.z * 10), Math.round(this.obj.hp / this.obj.maxHp * 1000), this.walking ? 1 : 0, this.seg];
    return [Math.round(this.obj.hp / this.obj.maxHp * 1000)];
  }
  apply(s) {
    if (!Array.isArray(s)) return;
    if (this.id === 'akari') s.forEach((v, i) => { const l = this.lamps[i]; if (!l) return; l.lit = v >= 10; l.prog = Math.min(1, v / 9); });
    else if (this.id === 'maigo') { const nx = s[0] / 10, nz = s[1] / 10; if (Math.hypot(nx - this.obj.pos.x, nz - this.obj.pos.z) > 0.05) this.face = Math.atan2(nx - this.obj.pos.x, nz - this.obj.pos.z); this.obj.pos.set(nx, 0, nz); this.obj.hp = s[2] / 1000 * this.obj.maxHp; this.walking = !!s[3]; this.seg = s[4] | 0; }
    else { this.obj.hp = s[0] / 1000 * this.obj.maxHp; this.obj.active = this.obj.hp > 0; }
  }
  // ---- what the result gives ----
  loot(win, rank, hard) {
    const l = { cloth: this.g.loot.cloth, fang: this.g.loot.fang, crystal: 0, horn: 0, gold: 0, bolt: 0, blade: 0 };
    if (win) { for (const m in this.def.reward) l[m] += this.def.reward[m] * (hard ? 2 : 1); if (rank === 'S') { l.gold += 1; l.horn += hard ? 1 : 0; } }
    else { l.cloth = Math.floor(l.cloth / 2); l.fang = Math.floor(l.fang / 2); }
    return l;
  }
  score(win) { // rank by how well the goal was kept, not by speed
    if (!win) return 0;
    if (this.id === 'akari') return 100 - Math.max(0, (this.t - 90) / 2);
    return 55 + 45 * (this.obj.hp / this.obj.maxHp);
  }
}

export { MirrorGame, Game, HEROES, HERO_ORDER, seedRandom, WAVES, ENEMIES, MODELS, buildModel, BONES, THREE, Animator, ANIMS };
