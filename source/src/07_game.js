// ===== game core (simulation; runs without a DOM too) =====
// spd: how fast enemies walk; pace: how fast their warnings and next attacks come (smaller = sooner)
// oni (Dec 30): hp/atk x2 was beaten at Lv14-15 with no downs, so oni is now pain + speed + pace, not a hp sponge
const DIFFS = { normal: { hp: 1, atk: 1, spd: 1, pace: 1, label: 'ふつう' }, hard: { hp: 1.45, atk: 1.4, spd: 1.08, pace: 0.92, label: 'むずかしい' }, oni: { hp: 2.4, atk: 2.6, spd: 1.18, pace: 0.8, label: '鬼むずかしい' } };
const WAVES = [
  { title: 'WAVE 1', sub: 'ボンボリの群れ', spawns: [['kemurin', 4], ['kemurin', 4, 5]] },
  { title: 'WAVE 2', sub: 'ヒトツガサとヤブレ灯に注意', spawns: [['kemurin', 4], ['hitotsume', 3, 1.5], ['yabure', 2, 4], ['kemurin', 3, 8]] },
  { title: 'WAVE 3', sub: '大物ドンガラ出現', spawns: [['dossun', 1], ['kemurin', 4, 1.5], ['yabure', 2, 4], ['hitotsume', 3, 6], ['yabure', 2, 10], ['dossun', 1, 12]] },
  { title: 'BOSS', sub: 'クラヤミ大王', spawns: [['kurayami', 1]], boss: true },
];
const wavesFor = boss => boss === 'akebo' ? WAVES.filter(w => w.boss) : WAVES; // the final boss: straight into the boss fight, no waves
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
  // dropped materials are visible in the field, each with its own shape and colour
  spawnDrop(kind, pos, n = 1) {
    if (!MATS[kind]) return;
    for (let i = 0; i < Math.min(n, 8); i++) {
      const p = { x: pos.x + (rnd() - 0.5) * 1.6, z: pos.z + (rnd() - 0.5) * 1.6 };
      this.world.fx.drop(kind, p, () => { let best = null, bd = 1e9;
        for (const h of this.heroes) if (h.active) { const d = dist(h.pos, p); if (d < bd) { bd = d; best = h; } }
        return best ? best.pos : null; });
      this.rec('v', MAT_ORDER.indexOf(kind), Math.round(p.x * 10), Math.round(p.z * 10));
    }
  }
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
    this.reverseT = 0; this.freezeT = 0; this.freezeBoss = null; this.gatherSpot = null; this.breakOrb = null; // a boss's lasting tricks must not follow you into the next fight
  }
  start(cfg, diffKey = 'normal', opts = {}) {
    this.clear();
    if (typeof cfg === 'string') cfg = { leader: cfg, party: DEFAULT_PARTY.includes(cfg) ? DEFAULT_PARTY : [cfg, ...DEFAULT_PARTY.slice(1)] };
    const party = cfg.party.slice(0, 4), heroKind = cfg.leader || party[0];
    this.levels = opts.levels || {}; this.gear = opts.gear || {}; this.loot = { cloth: 0, fang: 0 }; this.swapCds = [0, 0]; this.players = [];
    this.diff = DIFFS[diffKey] || DIFFS.normal; this.diffKey = diffKey;
    this.bossKind = BOSSES[opts.boss] ? opts.boss : 'kurayami';
    this.waves = wavesFor(this.bossKind).map(w => w.boss ? Object.assign({}, w, { sub: ENEMIES[this.bossKind].name, spawns: [[this.bossKind, 1]] }) : w);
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
    if (w.boss) { Sound.music(this.bossKind === 'akebo' ? 'final' : 'boss'); }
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
    const downs = party.reduce((s, p) => s + p.downs, 0), oni = this.diffKey === 'oni', hard = oni || this.diffKey === 'hard';
    const tier = oni ? 2 : hard ? 1 : 0, xpMul = oni ? 2 : hard ? 1.5 : 1; // 鬼 pays more than むずかしい: xp x2 (vs x1.5) and more materials below
    let score = 0;
    if (win) score = (this.mission ? this.mission.score(win) : 100 - Math.max(0, (t - 180) / 4)) - downs * 6 + tier * 10;
    const rank = !win ? '-' : score >= 85 ? 'S' : score >= 70 ? 'A' : score >= 50 ? 'B' : 'C';
    const mvp = party.reduce((b, p) => (p.dmg + p.heal * 1.2 + p.revives * 300) > (b.dmg + b.heal * 1.2 + b.revives * 300) ? p : b, party[0]);
    let loot = { cloth: this.loot.cloth, fang: this.loot.fang, crystal: 0, horn: 0, gold: 0, bolt: 0, blade: 0, dawn: 0 };
    if (this.mission) loot = this.mission.loot(win, rank, tier);
    else if (win) {
      const bm = BOSSES[this.bossKind] || BOSSES.kurayami;
      loot[bm.mat] += (oni ? 6 : hard ? 4 : 2) + (rank === 'S' ? 2 : rank === 'A' ? 1 : 0) + Math.floor(rnd() * 2);
      if (bm.mat !== 'crystal') loot.crystal += (oni ? 2 : 1) + Math.floor(rnd() * 2);
      loot.horn = tier + (rnd() < (oni ? 0.75 : hard ? 0.6 : 0.45) + (bm.stars - 2) * 0.15 ? 1 : 0);
      loot.gold = rank === 'S' ? 1 + tier : 0;
    } else { loot.cloth = Math.floor(loot.cloth / 2); loot.fang = Math.floor(loot.fang / 2); }
    if (win) { // the prize materials burst out where the boss fell (or around the party, for a mission)
      const at = this.boss && !this.mission ? this.boss.pos : (this.player ? this.player.pos : { x: 0, z: 0 });
      for (const k of MAT_ORDER) { const n = loot[k] | 0; if (n > 0 && (this.mission || (k !== 'cloth' && k !== 'fang'))) this.spawnDrop(k, at, Math.min(n, 4)); }
      this.sfx('heal');
    }
    // the final boss has no waves before him, so a win counts double the base: 600 xp on ふつう (900 むずかしい, 1200 鬼)
    const xpBase = win && this.bossKind === 'akebo' ? 300 : (win ? 150 : 50) + 30 * Math.max(0, Math.min(this.waveIdx, 4));
    const xp = Math.round(xpBase * xpMul * (1 + ((BOSSES[this.bossKind] || {}).stars - 2 || 0) * 0.25));
    const mxp = this.mission ? Math.round(this.mission.def.xp * (win ? 1 : 0.35) * xpMul) : 0;
    this.result = { rid: Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e9).toString(36), xp: this.mission ? mxp : xp, loot, win, boss: this.bossKind, diff: this.diffKey, mission: this.mission ? this.mission.id : null, time: t, party, downs, rank, mvp: mvp.kind, waveReached: this.waveIdx + 1, bossHp: this.boss ? this.boss.hp / this.boss.maxHp : 1 };
    for (const h of this.heroes) if (h.active) { h.cancelAction(); h.anim.setLoop(win ? 'victory' : null); }
    if (win) Sound.music('win'); else { this.sfx('lose'); Sound.music('calm'); } // the victory music has its own fanfare, so no extra sound
    this.ui && this.ui.showResult(this.result);
  }

  // ---------- combat ----------
  // melee/aoe walk this.actors in place instead of building a foes list with
  // filter() on every swing (lighter on phones; who gets hit is unchanged)
  melee(a, range, arc, mult, o = {}) {
    let n = 0;
    for (const t of this.actors) {
      if (t.team === a.team || !t.active) continue;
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
    const oo = Object.assign({ from: c }, o); // one options object for every target, not one per hit
    for (const t of this.actors) {
      if (t.team === a.team || !t.active) continue;
      if (dist(c, t.pos) - t.radius > r) continue;
      this.damage(t, a.atk * mult, a, oo); n++;
    }
    return n;
  }
  teleHit(tl, a, mult, o = {}) {
    for (const h of this.actors) {
      if (h.team === a.team || !h.active) continue;
      if (!tl.contains(h)) continue;
      if (o.just) { // only a just dodge (rolling right as it lands) avoids this
        if (h.justT > 0) { this.floatText(h, 'ジャスト回避！', 'buff'); this.addGauge(h, 12, 'just'); continue; }
        const keep = h.invuln; h.invuln = 0;
        this.damage(h, a.atk * mult, a, Object.assign({ from: { x: tl.x, z: tl.z } }, o));
        h.invuln = Math.max(h.invuln, keep);
      } else this.damage(h, a.atk * mult, a, Object.assign({ from: { x: tl.x, z: tl.z } }, o));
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
      t.trapped = 0; t.frozen = false; t.rescue = 0; // the ice or cage goes too: allies can revive at once, and nobody burns right after getting up
      t.anim.setLoop(null); t.anim.play('down'); this.sfx('down');
      this.banner(t.isPlayer && this.heroes.some(h => h.active) ? t.def.name + ' がやられた！\n交代して仲間で助けに行こう' : t.def.name + ' がやられた！ そばで蘇生ボタンを連打', 'warn');
      if (this.heroes.every(h => !h.active)) this.later(1.2, [[0, () => this.finish(false)]]);
      return;
    }
    t.alive = false; t.hp = 0; t.removeT = 1.6; t.cancelAction(); t.stun = 0; t.anim.setLoop(null); t.anim.play('down');
    this.world.fx.burst(new THREE.Vector3(t.pos.x, 1, t.pos.z), 0xb48cff, t.def.boss ? 60 : 18, t.def.boss ? 10 : 4, 3, 0.9, true);
    this.world.fx.rise(t.pos, 0xe0d0ff, 10, 0.8, 1.2);
    if (src && src.isHero) this.addGauge(src, t.def.gauge * GAUGE.kill, 'kill');
    if (this.loot && this.state === 'play') { if (t.kind === 'dossun') { this.loot.fang++; this.spawnDrop('fang', t.pos); }
      else if (!t.def.boss && t.kind !== 'kage' && rnd() < 0.4 && !(this.mission && this.loot.cloth >= 12)) { this.loot.cloth++; this.spawnDrop('cloth', t.pos); } }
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
  nearTrapped(a, range = 3.6) {
    if (!a || !a.active) return null;
    let best = null, bd = range;
    for (const h of this.heroes) if (h.trapped > 0 && h !== a) { const d = dist(h.pos, a.pos); if (d < bd) { bd = d; best = h; } }
    return best;
  }
  rescueTap(a, v) {
    if (!v || v.trapped <= 0 || this.state !== 'play') return false;
    if (a !== v && dist(a.pos, v.pos) > 3.6) return false;
    v.rescue = (v.rescue || 0) + 0.14; this.sfx('tap');
    this.world.fx.rise(v.pos, 0xffd76a, 3, 0.5, 0.6);
    if (v.rescue >= 1) { v.trapped = 0; v.rescue = 0; const wasFrozen = v.frozen; v.frozen = false; v.invuln = Math.max(v.invuln, 1.2);
      this.banner(wasFrozen ? v.def.name + 'の氷が割れた！' : v.def.name + 'を救出した！', 'big'); this.world.fx.burst(v.pos.clone().setY(1.4), 0xffe9a8, 30, 9, 3, 0.8, true); this.sfx('heal'); }
    return true;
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
    if (this.reverseT > 0) this.reverseT -= dt;
    if (this.gatherSpot && this.gatherSpot.tl && this.gatherSpot.tl.done) this.gatherSpot = null; // the attack landed or was broken off: allies stop gathering
    if (this.breakOrb && !this.breakOrb.alive) { this.breakOrb = null; if (this.state === 'play' && this.boss && this.boss.alive) this.banner('太陽を壊した！', 'big'); }
    // white light: moving burns
    if (this.state === 'play' && this.freezeT > 0) {
      this.freezeT -= dt;
      for (const h of this.heroes) if (h.active && Math.hypot(h.input.mx, h.input.mz) > 0.35 && (h.freezeTick = (h.freezeTick || 0) - dt) <= 0) {
        h.freezeTick = 0.55; const keep = h.invuln; h.invuln = 0;
        this.damage(h, this.freezeBoss ? this.freezeBoss.atk * 0.35 : 160, this.freezeBoss, { from: h.pos }); h.invuln = Math.max(h.invuln, keep);
        this.floatText(h, '動いた！', 'hurt');
      }
    }
    // light cage: mash to escape before it burns
    if (this.state === 'play') for (const h of this.heroes) if (h.trapped > 0) {
      h.trapped -= dt; h.vx = h.vz = 0;
      if ((h.cageFx = (h.cageFx || 0) - dt) <= 0) { h.cageFx = 0.3; const col = h.frozen ? 0xa8dcff : (h.trapped < 3 ? 0xff3040 : 0xb46aff);
        this.world.fx.pillar({ x: h.pos.x, z: h.pos.z }, col, 6.5, 1.5, 0.35);
        this.world.fx.ring(h.pos, col, 1.5, 1.9, 0.35);
        this.world.fx.rise(h.pos, col, 4, 0.9, 0.7);
        this.floatText(h, (h.frozen ? '氷 ' : '救出 ') + Math.round((h.rescue || 0) * 100) + '% あと' + Math.ceil(h.trapped) + '秒', h.trapped < 3 && !h.frozen ? 'hurt' : 'buff'); }
      if (h.trapped <= 0 && h.rescue < 1 && h.frozen) { h.rescue = 0; h.frozen = false; this.floatText(h, '氷がとけた', 'buff'); }
      else if (h.trapped <= 0 && h.rescue < 1) { h.rescue = 0; this.banner(h.def.name + 'は光に焼かれた！', 'warn');
        const keep = h.invuln; h.invuln = 0; this.damage(h, this.boss ? this.boss.atk * 1.5 : 300, this.boss, { knock: 8, from: this.boss ? this.boss.pos : h.pos }); h.invuln = Math.max(h.invuln, keep); }
    }
    // revive gauge: filled by tapping the revive button next to a fallen ally, it drains when nobody taps
    if (this.state === 'play') for (const h of this.heroes) if (h.downed) {
      if (h.reviveT > 0) h.reviveT -= dt; else h.revive = Math.max(0, h.revive - dt * 0.15);
    }
    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.homing && p.homing.active) { const want = Math.atan2(p.homing.pos.x - p.pos.x, p.homing.pos.z - p.pos.z); p.ang = angLerp(p.ang, want, Math.min(1, dt * (p.homingTurn || 8))); }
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
