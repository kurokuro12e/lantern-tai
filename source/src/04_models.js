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
