// ===== two-phone play: the host runs the battle, the friend's phone mirrors it =====
// Everything travels in room "presence" (about 4 KiB, ~30 updates a second),
// so the friend only needs to be able to open the page.
const KINDS = Object.keys(MODELS);
const ANIM_NAMES = Object.keys(ANIMS);
const SHAPES = ['circle', 'cone', 'donut', 'line'];
const NUM_KINDS = ['normal', 'crit', 'hurt', 'heal', 'ally', 'miss', 'buff'];
const q10 = v => Math.round(v * 10);
// name -> number, looked up once: snapshot() runs ~30 times a second and
// indexOf over these lists for every actor was needless work on phones
const KIND_IDX = {}, ANIM_IDX = {}, SHAPE_IDX = {};
KINDS.forEach((k, i) => KIND_IDX[k] = i); ANIM_NAMES.forEach((k, i) => ANIM_IDX[k] = i); SHAPES.forEach((k, i) => SHAPE_IDX[k] = i);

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
    pt: this.heroes.map(h => KIND_IDX[h.kind]), gv: this.heroes.map(h => ((this.gear && this.gear[h.kind]) || []).join(',')), nm: this.names || null, sg: this.world.stage, bk: this.bossKind, mi: this.mission ? this.mission.id : undefined, ms: this.mission ? this.mission.snap() : undefined, mu: this.boss && this.boss.alive ? 1 : 0, a: [], t: [], p: [], z: [], e: [] };
  for (const a of this.actors) {
    let fl = (a.alive ? 1 : 0) | (a.downed ? 2 : 0) | (a.stun > 0 ? 4 : 0) | (a.taunt > 0 ? 8 : 0) | (a.breakStun > 0 ? 16 : 0) | (a.enraged ? 32 : 0) |
      (a.model.group.visible ? 0 : 64) | (a.flash > 0 ? 128 : 0) | (a.shield > 0 ? 256 : 0) | (a.trapped > 0 ? 512 : 0) | (a.form2 ? 1024 : 0) | (a.frozen ? 2048 : 0);
    const row = [a.id, KIND_IDX[a.kind], q10(a.pos.x), q10(a.pos.z), Math.round(a.facing * 100), Math.round(a.hp), a.maxHp, fl,
      a.anim.action ? ANIM_IDX[a.anim.aname] : -1, a.anim.seq || 0, a.anim.loopName ? ANIM_IDX[a.anim.loopName] : -1];
    if (a.isHero) row.push(Math.round(a.gauge), Math.round(a.revive * 100));
    if (a.def.boss) row.push(Math.round((a.breakStun > 0 ? 1 : a.breakVal / a.breakMax) * 100), Math.round(a.spGauge || 0));
    s.a.push(row);
  }
  if (me) s.mc = [q10(Math.max(0, me.cd.skill)), q10(me.skillCd), q10(Math.max(0, me.cd.roll)), q10(Math.max(0, this.swapCds[1] || 0)), Math.round(me.stamina ?? STAMINA.max) * (me.tired ? -1 : 1)];
  for (const t of this.telegraphs) if (!t.done) s.t.push([t.id, SHAPE_IDX[t.shape], q10(t.x), q10(t.z), Math.round((t.facing || 0) * 100),
    q10(t.r || t.len || 0), q10(t.shape === 'cone' ? t.ang : t.shape === 'donut' ? t.r0 : t.shape === 'line' ? t.w : 0), t.color || 0, q10(t.t), q10(t.delay), t.layer || 0]);
  for (const z of this.zones) s.z.push([z.id, q10(z.x), q10(z.z), q10(z.r), z.color]);
  if (this.state !== 'play' && this.result) s.r = this.result;
  // events from the last ~0.6 s; projectiles and events are trimmed to keep within the presence budget
  // newest first so a repeated sound keeps its newest copy, then flipped back
  // to time order (unshift in a loop was quadratic); same events either way
  const seenSfx = new Set(), log = this.netLog || [];
  for (let i = log.length - 1; i >= 0; i--) { const e = log[i]; if (this.time - e[1] >= 0.6) continue; if (e[2] === 's') { if (seenSfx.has(e[3])) continue; seenSfx.add(e[3]); } s.e.push([e[0], ...e.slice(2)]); }
  s.e.reverse();
  for (let i = Math.max(0, this.projectiles.length - 28); i < this.projectiles.length; i++) { const p = this.projectiles[i];
    s.p.push([p.id, q10(p.pos.x), q10(p.pos.y), q10(p.pos.z), p.color, Math.round((p.size || 0.25) * 100), Shots.styleIndex(p.style), Math.round(p.ang * 20), Math.round(p.radius * 100)]); }
  let txt = JSON.stringify(s);
  while (txt.length > budget && (s.e.length > 4 || s.p.length > 6)) {
    if (s.e.length > 4) s.e.splice(0, Math.ceil(s.e.length / 4)); else s.p.splice(0, Math.ceil(s.p.length / 3));
    txt = JSON.stringify(s);
  }
  return s;
};

// ---------- friend side: a puppet world that follows the host ----------
class MirrorGame extends Game {
  constructor(opts) { super(opts); this.byId = new Map(); this.teleById = new Map(); this.projById = new Map(); this.zoneById = new Map(); this.lastSeq = 0; this.gid = null; this.swapCds = [0, 0]; this.lastSnapAt = 0; this._seen = new Set(); } // one scratch set, cleared per use: apply() runs ~30 times a second
  reset() { this.clear(); this.byId.clear(); this.teleById.clear(); for (const p of this.projById.values()) Shots.release(p.shape); this.projById.clear(); this.zoneById.clear(); this.boss = null; this.result = null; this.lastSeq = 0; this.players = []; this.musicMode = null; }
  apply(s, now) {
    if (s.bk && typeof loadBossBody === 'function' && !s.mi) loadBossBody(s.bk); // the host's boss: read its painted body before it appears
    if (!s || !Array.isArray(s.a)) return;
    this.lastSnapAt = now;
    if (s.g !== this.gid) { this.reset(); this.gid = s.g; this.state = 'play'; this.startClock = s.c; }
    if (s.mi && MISSIONS[s.mi] && (!this.mission || this.mission.id !== s.mi)) { if (this.mission) this.mission.dispose(); this.mission = new Mission(this, s.mi, true); this.timeLimit = MISSIONS[s.mi].time + 8; }
    if (this.mission && s.ms) this.mission.apply(s.ms);
    this.clock = (s.c || 0) / 10; this.waveIdx = s.w | 0; this.waves = wavesFor(s.bk);
    // the friend's phone follows the host: battle music from the start, the boss track when the boss is out
    if (s.mu && this.musicMode !== 1) { this.musicMode = 1; Sound.music(s.bk === 'akebo' ? 'final' : 'boss'); } else if (this.musicMode == null) { this.musicMode = 0; Sound.music('battle', true); }
    // what each hero has equipped, so weapons look the same on both phones
    if (Array.isArray(s.pt) && Array.isArray(s.gv)) { this.gear = {}; s.pt.forEach((ki, i) => { const k = KINDS[ki]; if (k && typeof s.gv[i] === 'string') this.gear[k] = s.gv[i].split(',').filter(id => GEAR[id]).slice(0, 2); }); }
    if (typeof s.sg === 'string' && STAGES[s.sg]) this.world.setStage(s.sg);
    if (Array.isArray(s.nm)) this.names = s.nm.slice(0, 2).map(n => String(n || '').slice(0, 10));
    // actors
    const seen = this._seen; seen.clear();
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
      a.model.group.visible = !(fl & 64); if (fl & 128) a.flash = 0.08; a.shield = fl & 256 ? 1 : 0; a.trapped = fl & 512 ? 1 : 0; a.frozen = !!(fl & 2048);
      if (fl & 1024 && !a.form2) akeboForm2(a); // also for a friend who came back after the change, or whose phone missed the event
      if (a.isHero) { a.gauge = gauge || 0; a.revive = (rev || 0) / 100; }
      if (a.def.boss) { a.breakVal = (row[11] || 0) / 100; a.spGauge = row[12] || 0; }
      if (sq !== a.lastSeq) { a.lastSeq = sq; if (an >= 0) a.anim.play(ANIM_NAMES[an]); }
      const ln = lp >= 0 ? ANIM_NAMES[lp] : null; if (ln !== (a.anim.loopName || null)) a.anim.setLoop(ln);
      if (!a.alive && a.removeT < 0) a.removeT = 99;
      a.isPlayer = id === s.me || id === s.hp; a.slot = id === s.me ? 0 : id === s.hp ? 1 : -1;
      if (id === s.me && prevHp > hp && this.ui && this.state === 'play') { this.ui.hurtFlash(); this.shakeV = Math.max(this.shakeV, 0.25); }
    }
    for (const [id, a] of this.byId) if (!seen.has(id)) { a.dispose(); this.byId.delete(id); this.actors.splice(this.actors.indexOf(a), 1); const hi = this.heroes.indexOf(a); if (hi >= 0) this.heroes.splice(hi, 1); if (this.boss === a) this.boss = null; }
    // keep the party in the host's order for the HUD
    if (Array.isArray(s.pt) && this.heroes.some((h, i) => KIND_IDX[h.kind] !== s.pt[i]))
      this.heroes.sort((p, q) => s.pt.indexOf(KIND_IDX[p.kind]) - s.pt.indexOf(KIND_IDX[q.kind]));
    const me = this.byId.get(s.me);
    const changed = me && this.players[0] !== me;
    this.players[0] = me || null;
    if (me && Array.isArray(s.mc)) { me.cd.skill = s.mc[0] / 10; me.skillCd = Math.max(0.1, s.mc[1] / 10); me.cd.roll = s.mc[2] / 10; this.swapCds[0] = s.mc[3] / 10; if (s.mc[4] !== undefined) { me.stamina = Math.abs(s.mc[4]); me.tired = s.mc[4] < 0 || (s.mc[4] === 0); } }
    if (changed && this.ui && this.ui.pm) this.ui.onSwap(me, true);
    // telegraphs
    const tseen = this._seen; tseen.clear();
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
    const pseen = this._seen; pseen.clear();
    for (const r of s.p || []) {
      const [id, x, y, z, color, size, st = 0, aq = 0, rad = 35] = r; pseen.add(id);
      let p = this.projById.get(id);
      if (!p) { const style = Shots.styleAt(st), shape = Shots.make(style, rad / 100, size / 100, color); shape.root.position.set(x / 10, y / 10, z / 10); this.world.scene.add(shape.root);
        p = { mesh: shape.root, shape, style, color, ang: aq / 20 }; this.projById.set(id, p); Shots.update(shape, 0, p.ang, y / 10); Shots.launch(this.world.fx, style, shape.root.position, p.ang, color, false); }
      p.tx = x / 10; p.ty = y / 10; p.tz = z / 10; p.ang = aq / 20;
    }
    for (const [id, p] of this.projById) if (!pseen.has(id)) { Shots.fizzle(this.world.fx, p.style, p.mesh.position, p.color); Shots.release(p.shape); this.projById.delete(id); }
    // zones
    const zseen = this._seen; zseen.clear();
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
    // 'k' is two things: a shake (one number) and a thrown rock (seven). Read as a shake, a rock shook the friend's screen for seconds
    if (t === 'k' && e.length < 5) this.shakeV = Math.max(this.shakeV, (e[2] | 0) / 10);
    if (t === 'r') fx.ring({ x: e[2] / 10, z: e[3] / 10 }, e[4], e[5] / 10, e[6] / 10, e[7] / 10, e[8] / 10);
    if (t === 'l') fx.slash({ x: e[2] / 10, z: e[3] / 10 }, e[4] / 100, e[5], e[6] / 10, false, e[7] / 10);
    if (t === 'p') fx.pillar({ x: e[2] / 10, z: e[3] / 10 }, e[4], e[5] / 10, e[6] / 10, e[7] / 10);
    if (t === 'f') Shots.fall(this, { x: e[2] / 10, z: e[3] / 10 }, Shots.styleAt(e[4] ?? 2), false, e[5] ? { life: e[5] / 100, height: e[6] / 10, scale: e[7] / 100 } : {});
    if (t === 'k' && e.length >= 5) Shots.lob(this, { x: e[2] / 10, y: 3.2, z: e[3] / 10 }, { x: e[4] / 10, z: e[5] / 10 }, e[6] / 100, Shots.styleAt(e[7]), e[8] / 100, false);
    if (t === 'm') this.safeMark(e[2] / 10, e[3] / 10, e[4] / 10, e[5] / 10, e[6] / 100, false);
    if (t === 'v') this.spawnDrop(MAT_ORDER[e[2]] || 'cloth', { x: e[3] / 10, z: e[4] / 10 });
    if (t === '2' && this.boss) akeboForm2(this.boss);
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
