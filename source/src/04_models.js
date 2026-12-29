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
  yasha: { name: '朱鬼丸シュキマル', hp: 118000, atk: 280, spd: 4.4, radius: 1.5, range: 4.5, windup: 0.8, cd: 1.3, gauge: 0, armor: true, boss: true },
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
const BOSS_ORDER = ['kurayami', 'gantetsu', 'raigou', 'hisame', 'yasha', 'akebo']; // by strength (★2 ★3 ★3 ★4 ★5 ★6); every boss stays open to choose

// ===== materials & equipment (crafted from what you collect) =====
const MATS = {
  cloth: { name: 'おばけ布', desc: '雑魚おばけが落とす' },
  fang: { name: 'ドンガラの牙', desc: 'ドンガラが落とす' },
  crystal: { name: 'ヤミの結晶', desc: 'クラヤミ大王が落とす' },
  horn: { name: '大王の角', desc: 'ボスがまれに落とす' },
  gold: { name: '金のランタン片', desc: 'Sランクでもらえる' },
  bolt: { name: '雷の宝玉', desc: 'ライゴウが落とす' },
  blade: { name: '朱鬼の刃金', desc: 'シュキマルが落とす' },
  dawn: { name: '暁の宝珠', desc: '暁照大神アケボノが落とす' },
};
const MAT_ORDER = ['cloth', 'fang', 'crystal', 'horn', 'gold', 'bolt', 'blade', 'dawn']; // append only: the order travels over the network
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
