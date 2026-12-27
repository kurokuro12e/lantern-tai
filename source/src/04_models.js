// ===== character designs (all original) — every one reuses the same skeleton =====
const PACK = { t: 'pack', c: 0x6b4a2f, glow: 0xffd77a };
const MODELS = {
  akari: { // attacker
    colors: { body: 0xe8553c, skin: 0xffdcc0, arm: 0xe8553c, fore: 0xffdcc0, leg: 0x2c2440, shin: 0x2c2440, foot: 0x3a2a1c, belt: 0xffc94a, hand: 0xffdcc0 },
    head: [{ t: 'cap', c: 0x2b1b18, cover: 0.55, s: 1.08 }, { t: 'spikes', c: 0x2b1b18, n: 5 }, { t: 'bangs', c: 0x2b1b18 }, { t: 'blush', c: 0xff9a8a }, { t: 'scarf', c: 0xffc94a }],
    body: [PACK],
    eyes: { n: 2, y: -0.05, x: 0.36, size: 0.18, color: 0x8a2a14 },
    props: [{ bone: 'handR', t: 'blade' }],
  },
  iwao: { // tank
    P: { bodyW: 0.3, bodyD: 0.22, shoulderW: 0.3, armR: 0.09, legR: 0.1, handR: 0.11, thigh: 0.28, shin: 0.26, torso: 0.5, headR: 0.34, belly: 1.05, foot: [0.14, 0.09, 0.23] },
    colors: { body: 0x4f6fa8, skin: 0xf1c7a3, arm: 0x4f6fa8, fore: 0x8b8f9c, leg: 0x3c3a48, shin: 0x8b8f9c, foot: 0x2b2a33, belt: 0xe8c15a, hand: 0x8b8f9c },
    head: [{ t: 'helmet', c: 0x8b8f9c, c2: 0xe8c15a }, { t: 'mouth', c: 0x7a3b2e, w: 0.16, h: 0.3 }],
    body: [PACK, { t: 'pads', c: 0x8b8f9c }],
    eyes: { n: 2, y: -0.1, x: 0.34, size: 0.15, color: 0x1d2a44 },
    props: [{ bone: 'handL', t: 'shield' }, { bone: 'handR', t: 'hammer' }],
  },
  mint: { // healer
    P: { bodyW: 0.2, bodyD: 0.16, headR: 0.37, thigh: 0.28, shin: 0.27 },
    colors: { body: 0x3fae6a, skin: 0xffe3cc, arm: 0xe9f7ec, fore: 0xffe3cc, leg: 0xe9f7ec, shin: 0xffe3cc, foot: 0x6b4a2f, hand: 0xffe3cc },
    head: [{ t: 'cap', c: 0xf4d35e, cover: 0.62, s: 1.1 }, { t: 'bangs', c: 0xf4d35e }, { t: 'hood', c: 0x3fae6a }, { t: 'blush', c: 0xffa3b1 }],
    body: [PACK, { t: 'skirt', c: 0x2f8a52, h: 0.28 }],
    eyes: { n: 2, y: -0.06, x: 0.35, size: 0.19, color: 0x1f6b3d, tall: 1.35 },
    props: [{ bone: 'handR', t: 'wand' }],
  },
  sora: { // ranger
    P: { bodyW: 0.2, bodyD: 0.16, thigh: 0.33, shin: 0.31, torso: 0.44, headR: 0.34, shoulderW: 0.21 },
    colors: { body: 0x6a4fc4, skin: 0xf6d1b5, arm: 0x6a4fc4, fore: 0xf6d1b5, leg: 0x232036, shin: 0x232036, foot: 0xe9e2c7, belt: 0xb9a4ff, hand: 0xf6d1b5 },
    head: [{ t: 'cap', c: 0xdfe6f5, cover: 0.55, s: 1.07 }, { t: 'spikes', c: 0xdfe6f5, n: 3 }, { t: 'tophat', c: 0x2a2440 }, { t: 'blush', c: 0xf7a3a3 }],
    body: [PACK, { t: 'cape', c: 0x2a2440 }],
    eyes: { n: 2, y: -0.06, x: 0.34, size: 0.16, color: 0x4b2fa0 },
    props: [{ bone: 'handL', t: 'bow' }],
  },
  hayate: { // swift attacker with twin daggers
    P: { bodyW: 0.19, bodyD: 0.15, thigh: 0.32, shin: 0.3, headR: 0.34, armR: 0.058, legR: 0.07 },
    colors: { body: 0x2f6b6b, skin: 0xf3cfb0, arm: 0x24404a, fore: 0x24404a, leg: 0x1c2b33, shin: 0x1c2b33, foot: 0x111820, belt: 0xd9b44a, hand: 0x24404a },
    head: [{ t: 'cap', c: 0xe9f1f2, cover: 0.55, s: 1.08 }, { t: 'spikes', c: 0xe9f1f2, n: 4 }, { t: 'scarf', c: 0xd63c4a }, { t: 'blush', c: 0xf5a0a0 }],
    body: [PACK],
    eyes: { n: 2, y: -0.05, x: 0.35, size: 0.15, color: 0x1f5f5a, tall: 1.0 },
    props: [{ bone: 'handR', t: 'dagger' }, { bone: 'handL', t: 'dagger' }],
  },
  gou: { // grappler tank with big gauntlets
    P: { bodyW: 0.31, bodyD: 0.23, shoulderW: 0.31, armR: 0.1, legR: 0.1, handR: 0.15, thigh: 0.27, shin: 0.25, torso: 0.5, headR: 0.33, belly: 1.08, foot: [0.14, 0.09, 0.22] },
    colors: { body: 0xc2702e, skin: 0xe0a77c, arm: 0xe0a77c, fore: 0xe0a77c, leg: 0x4a3326, shin: 0x4a3326, foot: 0x2b1d14, belt: 0x2b1d14, hand: 0x6b4a2f },
    head: [{ t: 'cap', c: 0x2b1d14, cover: 0.4, s: 1.05 }, { t: 'spikes', c: 0x2b1d14, n: 3 }, { t: 'mouth', c: 0x7a3b2e, w: 0.2, h: 0.35 }],
    body: [PACK, { t: 'pads', c: 0x6b4a2f }],
    eyes: { n: 2, y: -0.08, x: 0.34, size: 0.14, color: 0x3b2410 },
    props: [{ bone: 'handR', t: 'fist' }, { bone: 'handL', t: 'fist' }],
  },
  lulu: { // bell healer
    P: { bodyW: 0.19, bodyD: 0.16, headR: 0.38, thigh: 0.27, shin: 0.26 },
    colors: { body: 0xe86aa8, skin: 0xffe6d6, arm: 0xffffff, fore: 0xffe6d6, leg: 0xffffff, shin: 0xffe6d6, foot: 0xa8467a, hand: 0xffe6d6 },
    head: [{ t: 'cap', c: 0xb9a4ff, cover: 0.62, s: 1.1 }, { t: 'bangs', c: 0xb9a4ff }, { t: 'ears', c: 0xb9a4ff }, { t: 'blush', c: 0xff8fb8 }],
    body: [PACK, { t: 'skirt', c: 0xc44a8a, h: 0.3, flare: 1.6 }],
    eyes: { n: 2, y: -0.06, x: 0.35, size: 0.19, color: 0x7a2f6b, tall: 1.35 },
    props: [{ bone: 'handR', t: 'bell' }],
  },
  yuki: { // snow mage ranger
    P: { bodyW: 0.2, bodyD: 0.16, thigh: 0.31, shin: 0.3, headR: 0.35 },
    colors: { body: 0x7ac8ff, skin: 0xfbe3d4, arm: 0xe8f6ff, fore: 0xfbe3d4, leg: 0x2c4a6b, shin: 0x2c4a6b, foot: 0xe8f6ff, belt: 0xffffff, hand: 0xfbe3d4 },
    head: [{ t: 'cap', c: 0xf4fbff, cover: 0.6, s: 1.09 }, { t: 'bangs', c: 0xf4fbff }, { t: 'hood', c: 0x4f8fd0 }, { t: 'blush', c: 0xffb0c0 }],
    body: [PACK, { t: 'cape', c: 0x4f8fd0 }],
    eyes: { n: 2, y: -0.06, x: 0.35, size: 0.17, color: 0x2a6fb0 },
    props: [{ bone: 'handR', t: 'wand', c: 0xbfe8ff }],
  },
  // --- ghosts ---
  kemurin: { // small smoke imp (grunt)
    P: { thigh: 0.16, shin: 0.14, torso: 0.3, headR: 0.42, bodyW: 0.22, bodyD: 0.2, upper: 0.17, fore: 0.15, armR: 0.055, legR: 0.07, handR: 0.08, shoulderW: 0.19, tail: 0.45, foot: [0.09, 0.06, 0.12] },
    colors: { body: 0x6c5a8e, skin: 0x8b78b0, arm: 0x6c5a8e, leg: 0x4a3d63, foot: 0x2e2540, tail: 0x8b78b0, hand: 0x8b78b0 },
    head: [{ t: 'horns', c: 0xf0e6ff, w: 0.13, h: 0.45, x: 0.42, y: 0.85, ang: 0.3 }, { t: 'mouth', c: 0x2b1838, w: 0.3, h: 0.5, y: 0.38 }, { t: 'fangs' }],
    eyes: { n: 1, y: 0.1, x: 0, size: 0.3, color: 0xffd34a, white: 0xfff5c8 },
    props: [{ bone: 'handR', t: 'claw', s: 0.8 }, { bone: 'handL', t: 'claw', s: 0.8 }],
  },
  hitotsume: { // floating one-eyed spitter (ranged)
    P: { thigh: 0.18, shin: 0.14, torso: 0.42, headR: 0.36, bodyW: 0.26, bodyD: 0.24, upper: 0.2, fore: 0.18, armR: 0.05, legR: 0.05, handR: 0.07, shoulderW: 0.22, foot: [0.05, 0.05, 0.05] },
    colors: { body: 0x3e9e97, skin: 0x5cc4bb, arm: 0x3e9e97, leg: 0x3e9e97, foot: 0x3e9e97, hand: 0x9ff0e6 },
    head: [{ t: 'cap', c: 0x2b6e69, cover: 0.3, s: 1.04 }, { t: 'mouth', c: 0x173a37, w: 0.35, h: 0.25, y: 0.45 }],
    body: [{ t: 'ghostTail', c: 0x3e9e97 }],
    eyes: { n: 1, y: 0.05, x: 0, size: 0.42, color: 0xd14b8f, white: 0xf7fff9, tall: 1.0 },
    props: [{ bone: 'handR', t: 'flame', c: 0xff6fb5 }],
    style: 'ghost',
  },
  dossun: { // brute (elite)
    P: { thigh: 0.24, shin: 0.22, torso: 0.62, headR: 0.3, bodyW: 0.42, bodyD: 0.34, upper: 0.34, fore: 0.32, armR: 0.13, legR: 0.13, handR: 0.17, shoulderW: 0.42, hipW: 0.16, belly: 1.05, foot: [0.16, 0.1, 0.24] },
    colors: { body: 0x7a3e52, skin: 0x9c5468, arm: 0x7a3e52, fore: 0x9c5468, leg: 0x4b2533, foot: 0x2a1520, hand: 0x9c5468, belt: 0x2a1520 },
    head: [{ t: 'horns', c: 0xe9dcc4, w: 0.2, h: 0.8, x: 0.6, y: 0.55, ang: 0.9 }, { t: 'mouth', c: 0x2a1520, w: 0.36, h: 0.35, y: 0.38 }, { t: 'fangs' }],
    body: [{ t: 'spikesBack', c: 0xe9dcc4 }, { t: 'belly', c: 0xc98a8f }],
    eyes: { n: 2, y: 0.05, x: 0.35, size: 0.14, color: 0xff3d2e, white: 0xffe082 },
    scale: 1.55,
    style: 'heavy',
  },
  kage: { // shadow double the boss conjures in its later phases
    P: { thigh: 0.28, shin: 0.26, torso: 0.62, headR: 0.36, bodyW: 0.36, bodyD: 0.28, upper: 0.38, fore: 0.36, armR: 0.11, legR: 0.12, handR: 0.15, shoulderW: 0.38, hipW: 0.15, tail: 0.7, foot: [0.14, 0.09, 0.24] },
    colors: { body: 0x0e0a18, skin: 0x1a1230, arm: 0x0e0a18, fore: 0x1a1230, leg: 0x0e0a18, foot: 0x08060e, hand: 0x2a1f45, tail: 0x1a1230 },
    head: [{ t: 'horns', c: 0x6a5aa0, w: 0.14, h: 0.9, x: 0.6, y: 0.6, ang: 0.7 }, { t: 'mouth', c: 0xff4a8a, w: 0.4, h: 0.3, y: 0.42 }],
    body: [{ t: 'cape', c: 0x1a1230 }],
    eyes: { n: 2, y: 0.0, x: 0.38, size: 0.17, color: 0xff4a8a, white: 0x2a0a1a },
    props: [{ bone: 'handR', t: 'claw', s: 1.4, c: 0xff4a8a }, { bone: 'handL', t: 'claw', s: 1.4, c: 0xff4a8a }],
    scale: 2.0, outline: 0.014, style: 'heavy',
  },
  kurayami: { // boss: the Shadow King of the night town
    P: { thigh: 0.28, shin: 0.26, torso: 0.62, headR: 0.36, bodyW: 0.36, bodyD: 0.28, upper: 0.38, fore: 0.36, armR: 0.11, legR: 0.12, handR: 0.15, shoulderW: 0.38, hipW: 0.15, tail: 0.7, foot: [0.14, 0.09, 0.24] },
    colors: { body: 0x2a1f45, skin: 0x3b2c63, arm: 0x2a1f45, fore: 0x4a3a7a, leg: 0x1c1530, foot: 0x120d20, hand: 0x5a47a0, tail: 0x3b2c63, belt: 0xd9b44a },
    head: [{ t: 'crown', c: 0xd9b44a }, { t: 'horns', c: 0xcfc6ff, w: 0.14, h: 0.9, x: 0.6, y: 0.6, ang: 0.7 }, { t: 'mouth', c: 0x0b0714, w: 0.4, h: 0.35, y: 0.42 }, { t: 'fangs' }],
    body: [{ t: 'cape', c: 0x5a1e3c }, { t: 'pads', c: 0xd9b44a }],
    eyes: { n: 4, y: 0.0, x: 0.38, size: 0.15, color: 0xffe14a, white: 0xff4a6b },
    props: [{ bone: 'handR', t: 'claw', s: 1.4, c: 0xffe14a }, { bone: 'handL', t: 'claw', s: 1.4, c: 0xffe14a }, { bone: 'head', t: 'flame', s: 0.8 }],
    scale: 3.0, outline: 0.012, style: 'heavy',
  },
};

// gameplay definitions
const HEROES = {
  akari: { name: 'アカリ', role: 'アタッカー', color: '#e8553c', hp: 950, atk: 62, spd: 6.4, radius: 0.45,
    desc: '近距離の連続斬り。とっしんで一気に間合いを詰める。', skill: 'ほむら突き', special: 'ぐれんつむじ', skillCd: 5, rangeAI: 2.0, ai: 'melee' },
  iwao: { name: 'イワオ', role: 'タンク', color: '#4f6fa8', hp: 1900, atk: 44, spd: 5.4, radius: 0.55,
    desc: '敵を引きつけて仲間を守る。かまえ中は受けるダメージが大きく減る。', skill: 'どっしりかまえ', special: 'だいちゆらし', skillCd: 12, rangeAI: 2.2, ai: 'tank' },
  mint: { name: 'ミント', role: 'ヒーラー', color: '#3fae6a', hp: 1050, atk: 38, spd: 6.0, radius: 0.45,
    desc: '光の玉で攻撃し、回復の輪で仲間を立て直す。倒れた仲間の救助が得意。', skill: 'みどりのわ', special: 'ひだまりのいのり', skillCd: 13, rangeAI: 7.5, ai: 'healer' },
  sora: { name: 'ソラ', role: 'レンジャー', color: '#6a4fc4', hp: 880, atk: 46, spd: 6.2, radius: 0.45,
    desc: '遠くから素早く射つ。つらぬき矢は一直線の敵をまとめて射ぬく。', skill: 'つらぬき矢', special: 'ほしふりの雨', skillCd: 6, rangeAI: 9.5, ai: 'ranged' },
  hayate: { name: 'ハヤテ', role: 'アタッカー', color: '#2f9c9a', hp: 880, atk: 56, spd: 7.0, radius: 0.43,
    desc: '目にも止まらぬ二刀流。影ぬいで敵の背後へ回りこむ。', skill: '影ぬい', special: 'せんぷうらんぶ', skillCd: 6, rangeAI: 1.9, ai: 'melee' },
  gou: { name: 'ゴウ', role: 'タンク', color: '#c2702e', hp: 2000, atk: 48, spd: 5.2, radius: 0.58,
    desc: '大きなこぶしで殴りこむ。ぶちかましで敵をはね飛ばして引きつける。', skill: 'ぶちかまし', special: 'いわくだき', skillCd: 10, rangeAI: 2.2, ai: 'tank' },
  lulu: { name: 'ルル', role: 'ヒーラー', color: '#e86aa8', hp: 1000, atk: 36, spd: 6.0, radius: 0.45,
    desc: '鈴の音で攻撃と回復。まもりの鈴で仲間全員にバリアを張る。', skill: 'まもりの鈴', special: 'ねむりの音色', skillCd: 12, rangeAI: 5.0, ai: 'healer' },
  yuki: { name: 'ユキ', role: 'レンジャー', color: '#4f9fe0', hp: 900, atk: 44, spd: 6.0, radius: 0.45,
    desc: '雪玉で敵をまとめて凍えさせる。こおりの床で足止めが得意。', skill: 'こおりの床', special: 'ふぶき', skillCd: 9, rangeAI: 8.5, ai: 'ranged' },
};
const HERO_ORDER = ['akari', 'iwao', 'mint', 'sora', 'hayate', 'gou', 'lulu', 'yuki'];
const DEFAULT_PARTY = ['akari', 'iwao', 'mint', 'sora'];
const ENEMIES = {
  kemurin: { name: 'モヤッチ', hp: 680, atk: 70, spd: 3.8, radius: 0.5, range: 1.6, windup: 0.6, cd: 1.8, gauge: 5 },
  hitotsume: { name: 'ヒトツメ', hp: 760, atk: 80, spd: 3.0, radius: 0.5, range: 9, windup: 0.8, cd: 2.6, gauge: 6, ranged: true },
  dossun: { name: 'ドンガラ', hp: 4300, atk: 150, spd: 2.8, radius: 1.0, range: 3.0, windup: 1.1, cd: 3.0, gauge: 20, armor: true },
  kage: { name: 'カゲ大王', hp: 2600, atk: 150, spd: 4.5, radius: 1.2, range: 3, windup: 1.0, cd: 2, gauge: 10, armor: true },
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
