// ===== actors: heroes, ghosts, boss =====
let ACTOR_ID = 0;
// running: about 2.6 s of dash from full, back to full in about 3.5 s after a short rest; once empty, you walk until a third is back
const BUF_KEYS = ['roll', 'skill', 'special']; // buttons remembered for a moment (input buffer), walked every frame
const STAMINA = { max: 100, drain: 38, regen: 30, delay: 0.45, ready: 33 }; // Dec 28: drain 32 → 38 (about 3.1 s → 2.6 s of running)
class Actor {
  constructor(game, kind, team, x, z) {
    this.id = ++ACTOR_ID; this.game = game; this.kind = kind; this.team = team;
    this.stamina = STAMINA.max; this.tired = false; this.restT = 0;
    const isHero = team === 0;
    this.def = isHero ? HEROES[kind] : ENEMIES[kind];
    const mdef = isHero ? heroModelDef(kind, game.gear && game.gear[kind]) : MODELS[kind];
    this.model = buildModel(mdef); this.spinProps = spinPropsOf(this.model);
    this.anim = new Animator(this.model, mdef.style);
    this.pos = new THREE.Vector3(x, 0, z); this.vx = 0; this.vz = 0; this.facing = isHero ? Math.PI : 0;
    const diff = game.diff, dHalf = kind === 'akebo' ? 0.5 : 1, dMul = v => 1 + ((v || 1) - 1) * dHalf;
    this.mods = gearMods(isHero && game.gear ? game.gear[kind] : null);
    this.lv = isHero ? clamp((game.levels && game.levels[kind]) | 0 || 1, 1, MAX_LV) : 1;
    this.maxHp = isHero ? Math.round(this.def.hp * this.mods.hp * levelHp(this.lv)) : Math.round(this.def.hp * dMul(diff.hp));
    this.hp = this.maxHp;
    this.atk = isHero ? this.def.atk * this.mods.atk * levelAtk(this.lv) : this.def.atk * dMul(diff.atk);
    this.skillCd = isHero ? this.def.skillCd * this.mods.cd : 0;
    this.spd = this.def.spd * (isHero ? 1 : dMul(diff.spd)); // own copy: the final boss's second form walks 1.4x faster (a.spd *= 1.4); harder difficulties walk faster too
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
    if (this.invuln > 0) this.invuln -= dt; if (this.justT > 0) this.justT -= dt;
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
    if (inp.taps > 0) { const n = Math.min(4, inp.taps); inp.taps = 0; if (this.isHero) for (let i = 0; i < n; i++) { if (this.trapped > 0) g.rescueTap(this, this); else { const t = g.nearTrapped(this); if (t) g.rescueTap(this, t); else g.reviveTap(this); } } }
    if (this.trapped > 0) { inp.mx = inp.mz = 0; inp.attack = false; buf.roll = buf.skill = buf.special = 0; }
    // reversed controls: turned round for this step only and put back below. One reading of the stick can last several steps
    // (a slow phone takes two per picture), and turning it round each time made the hero stand still
    const flip = g.reverseT > 0 && this.isHero && !this.ai; if (flip) { inp.mx = -inp.mx; inp.mz = -inp.mz; }
    for (const k of BUF_KEYS) { if (inp[k]) buf[k] = 0.3; else if (buf[k] > 0) buf[k] -= dt; inp[k] = false; }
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
    // the input length is worked out once here and reused for the dash check and
    // for normalising diagonal movement below (it used to be computed 3 times)
    let mx = inp.mx, mz = inp.mz; const ml = Math.hypot(mx, mz);
    const wantRun = this.isHero && inp.dash && this.lock <= 0 && ml > 0.3;
    const dashing = wantRun && !this.tired && this.stamina > 0;
    if (this.isHero) {
      if (dashing) { this.stamina = Math.max(0, this.stamina - STAMINA.drain * dt); this.restT = STAMINA.delay; if (this.stamina <= 0) { this.tired = true; if (this.isPlayer) g.floatText(this, 'へとへと', 'miss'); } }
      else { if (this.restT > 0) this.restT -= dt; else this.stamina = Math.min(STAMINA.max, this.stamina + STAMINA.regen * (this.tired ? 0.8 : 1) * dt); if (this.tired && this.stamina >= STAMINA.ready) this.tired = false; }
    }
    const spd = this.spd * (this.slowMul || 1) * (dashing ? 1.6 : 1);
    if (dashing && (this.dashFx = (this.dashFx || 0) - dt) <= 0) { this.dashFx = 0.12; g.world.fx.burst(new THREE.Vector3(this.pos.x, 0.15, this.pos.z), 0xd8d0c0, 2, 1.2, 0.5, 0.35); } // dashing already means ml > 0.3
    if (ml > 1) { mx /= ml; mz /= ml; }
    const mm = this.lock > 0 ? this.moveMul : 1;
    if (this.lock <= 0 || this.moveMul > 0) {
      const tx = mx * spd * mm, tz = mz * spd * mm;
      const acc = Math.min(1, dt * 14);
      this.vx = lerp(this.vx, tx, acc); this.vz = lerp(this.vz, tz, acc);
      if (ml > 0.15 && (this.lock <= 0 || this.state === 'special')) this.facing = angLerp(this.facing, Math.atan2(mx, mz), Math.min(1, dt * 16));
    } else if (!this.dashing) { this.vx *= Math.max(0, 1 - dt * 12); this.vz *= Math.max(0, 1 - dt * 12); }
    if (flip) { inp.mx = -inp.mx; inp.mz = -inp.mz; }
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
    if (this.form2) { // the beast breathes, sways and stamps: it should feel alive and heavy
      const t = this.game.time, sp = Math.hypot(this.vx, this.vz);
      grp.position.y = Math.abs(Math.sin(t * (2.2 + sp * 0.9))) * (0.08 + sp * 0.05);
      grp.rotation.x = Math.sin(t * 2.2) * 0.045 - (this.lock > 0 ? 0.1 : 0);
      grp.rotation.z = Math.sin(t * (1.6 + sp * 0.7)) * (0.05 + sp * 0.02);
      const br = 1.6 * (1 + Math.sin(t * 1.8) * 0.018);
      if (grp.scale.x > 1.2) grp.scale.set(br, br * (1 + Math.sin(t * 1.8) * 0.012), br);
      if ((this.beastFx = (this.beastFx || 0) - 0.016) <= 0) { this.beastFx = 1.1;
        this.game.world.fx.ring(this.pos, 0xffa020, 2.6, 4.6, 0.7);
        this.game.world.fx.rise(this.pos, 0xffc83a, 5, 1.6, 1.1);
        
      }
    }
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
    for (const c of this.spinProps) c.rotation.y += 0.1;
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
    a.facing = ang; a.cd.roll = 1.0; a.invuln = 0.4; a.justT = 0.24; // the just-dodge window: roll right as the blow lands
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
        // count the nearby foes, then pick the k-th one, without building a list each strike
        let foeN = 0; for (const f of a.game.actors) if (f.team !== a.team && f.active && dist(f.pos, a.pos) < 14) foeN++;
        let t = null;
        if (foeN) { let want = k % foeN; for (const f of a.game.actors) if (f.team !== a.team && f.active && dist(f.pos, a.pos) < 14 && want-- === 0) { t = f; break; } }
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
      ev.push([0.36, () => { a.dashing = false; a.vx *= 0.2; a.vz *= 0.2; for (const e of a.game.actors) if (e.team !== a.team && e.active && dist(e.pos, a.pos) < 10 && e.ai) e.ai.forceTarget(a, 5); a.game.floatText(a, 'ひきつけ！', 'buff'); }]);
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
        for (const e of a.game.actors) if (e.team !== a.team && e.active && dist(e.pos, a.pos) < 13) {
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
  constructor(a) { this.a = a; this.t = 0; this.wander = rnd() * TAU; this.dodgeT = 0; this.decide = 0; this.skill = 0.72; this.goal = null; this.mode = 'fight'; this.foes = []; }
  forceTarget() {}
  think(dt) {
    const a = this.a, g = a.game, inp = a.input;
    this.t += dt; this.decide -= dt;
    inp.attack = false;
    // 0) white light: stand still no matter what — dodging it would burn the ally
    if (g.freezeT > 0) { inp.mx = inp.mz = 0; inp.roll = false; return; }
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
      if (a.cd.roll <= 0 && danger.just && danger.remaining < 0.3) inp.roll = true; // only a just dodge avoids this
      else if (a.cd.roll <= 0 && (danger.remaining === undefined || danger.remaining < 0.45) && rnd() < 0.08) inp.roll = true;
      return;
    }
    const foes = this.foes; foes.length = 0; // reuse the list: no new array for every ally every frame
    let boss = null;
    for (const o of g.actors) if (o.team !== 0 && o.active) { foes.push(o); if (!boss && o.def.boss) boss = o; }
    if (g.gatherSpot && dist(g.gatherSpot, a.pos) > 2.4) { this.moveTo(g.gatherSpot, 0.9); return; }
    if (g.breakOrb && g.breakOrb.alive) { const o = g.breakOrb;
      if (dist(o.pos, a.pos) > (a.def.rangeAI || 2.2)) this.moveTo(o.pos, 0.9);
      else { a.faceTo(o.pos); inp.attack = true; }
      return; }
    // 1.5) rescue a trapped ally: run to them and mash
    const trapped = g.heroes.find(h => h.trapped > 0 && h !== a);
    if (trapped && !a.trapped) {
      if (dist(trapped.pos, a.pos) > 2.6) this.moveTo(trapped.pos, 0.9);
      else { inp.mx = inp.mz = 0; if ((this.mashT = (this.mashT || 0) - dt) <= 0) { this.mashT = 0.22; g.rescueTap(a, trapped); } }
      return;
    }
    // 2) revive downed allies (counted in place: no new arrays every frame, lighter on phones)
    let downedN = 0, downedFirst = null, downedNear = null, downedNearD = 1e9;
    for (const h of g.heroes) if (h.downed && h !== a) { downedN++; if (!downedFirst) downedFirst = h; const dd = dist(h.pos, a.pos); if (dd < downedNearD) { downedNearD = dd; downedNear = h; } }
    const role = a.def.ai;
    if (downedN && (role === 'healer' || downedN >= 2 || !foes.some(f => dist(f.pos, downedFirst.pos) < 3) || this.reviving)) {
      const d = downedNear;
      if (a.kind === 'mint' && a.gauge >= 100 && downedN >= 1) { inp.special = true; }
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
    let hurt = 0; for (const h of g.heroes) if (h.active && h.hp < h.maxHp * 0.6 && dist(h.pos, a.pos) < 9) hurt++;
    const lowest = g.lowestAlly(a, 30);
    if (a.gauge >= 100) {
      if (a.kind === 'mint' && (downedN || (lowest && lowest.hp < lowest.maxHp * 0.45) || hurt >= 2)) inp.special = true;
      if (a.kind === 'lulu' && (this.nearCount(foes, 12) >= 3 || (boss && d < 11) || hurt >= 2)) inp.special = true;
      if (role === 'melee' && (boss ? d < 2.8 : this.nearCount(foes, a.kind === 'hayate' ? 12 : 4) >= 3)) inp.special = true;
      if (role === 'tank' && (this.nearCount(foes, 8) >= 3 || (boss && d < 6))) inp.special = true;
      if (role === 'ranged' && (boss || foes.length >= 3) && d < 14) inp.special = true;
    }
    if (a.cd.skill <= 0) {
      if (a.kind === 'akari' && d > 3 && d < 7.5) inp.skill = true;
      if (a.kind === 'hayate' && d < 9) inp.skill = true;
      if (a.kind === 'gou' && d > 1.5 && d < 7) inp.skill = true;
      if (a.kind === 'lulu' && (hurt >= 1 || (boss && d < 12) || g.heroes.some(h => h.active && h.hp < h.maxHp * 0.7))) inp.skill = true;
      if (a.kind === 'yuki' && d < 13) inp.skill = true;
      if (a.kind === 'iwao' && a.taunt <= 0 && (this.nearCount(foes, 10) >= 2 || (boss && d < 8))) inp.skill = true;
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
  nearCount(foes, r) { let n = 0; for (const f of foes) if (dist(f.pos, this.a.pos) < r) n++; return n; }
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
    a.faceTo(t.pos); a.cd.atk = d.cd * (0.85 + rnd() * 0.3) * (this.a.game.diff.pace || 1);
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
    this.meta = BOSSES[a.kind] || BOSSES.kurayami; this.fxc = this.meta.fx; this.name = a.def.name; this.spGauge = 0; }
  think(dt) {
    const a = this.a, g = a.game, inp = a.input;
    this.t += dt; this.patternCd -= dt; if (this.tauntT > 0) this.tauntT -= dt;
    if (a.kind === 'akebo' && a.alive) { this.spGauge = Math.min(100, this.spGauge + dt * (this.phase === 3 ? 3.6 : 2.4)); a.spGauge = this.spGauge; }
    a.breakT -= dt; if (a.breakT <= 0 && a.breakVal > 0) a.breakVal = Math.max(0, a.breakVal - a.breakMax * 0.03 * dt);
    if (a.lock <= 0) {
      if (this.phase === 1 && a.hp < a.maxHp * 0.66) { this.phase = 2; a.enraged = true; g.banner(this.name + 'が本気を出した！\n新しい技に注意', 'boss'); this.roar(); this.patternCd = 1.2; return; }
      if (this.phase === 2 && a.hp < a.maxHp * 0.33) { this.phase = 3;
        if (a.kind === 'akebo' && !a.form2) { // second form: the dawn god shows its true shape and will not fall yet
          a.hp = Math.round(a.maxHp * 0.35); a.atk *= 1.5; a.radius *= 1.55; a.spd *= 1.4; akeboForm2(a);
          g.banner('暁照大神アケボノ\n真の姿を現した！', 'boss'); g.rec('2');
          g.world.fx.ring(a.pos, 0xffc83a, 2, 16, 1.0); g.world.fx.pillar({ x: a.pos.x, z: a.pos.z }, 0xffd76a, 14, 3.2, 0.9);
          g.world.fx.burst(a.pos.clone().setY(3), 0xffe9a8, 60, 16, 4, 1.1, true); g.shake(0.7);
        } else g.banner(a.kind === 'yasha' ? 'シュキマルが覚醒した！\n刃が速くなる' : this.name + 'が暴走した！', 'boss');
        this.roar(); this.patternCd = 1.0; return; }
      for (let i = 0; i < this.summons.length; i++) if (a.hp < a.maxHp * this.summons[i]) { this.summons.splice(i, 1); this.summon(); return; }
    }
    if (!a.target || !a.target.active || this.retarget <= 0) { a.target = (this.tauntT > 0 && this.taunter?.active) ? this.taunter : this.pickTarget(); this.retarget = 2.5; }
    this.retarget -= dt;
    inp.mx = inp.mz = 0;
    if (a.lock > 0 || !a.target) return;
    const t = a.target, d = dist(t.pos, a.pos);
    if (a.kind === 'akebo' && this.spGauge >= 100 && a.lock <= 0) { this.spGauge = 0; a.spGauge = 0; this.run('dawnjudge'); return; }
    if (this.patternCd <= 0) { this.pattern(); return; }
    if (d < 5.5 && a.cd.atk <= 0) { this.claw(t); return; }
    if (d > 4.5) { const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z; inp.mx = dx / d; inp.mz = dz / d; }
    a.facing = angLerp(a.facing, angTo(a.pos, t.pos), Math.min(1, dt * 3));
  }
  speed() { return (this.phase === 3 ? 0.72 : this.phase === 2 ? 0.85 : 1) * (this.a.kind === 'yasha' ? 0.9 : 1) * (this.a.form2 ? 0.62 : 1) * (this.a.kind === 'akebo' ? 1 - (1 - (this.a.game.diff.pace || 1)) / 2 : this.a.game.diff.pace || 1); }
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
    if (a.kind === 'akebo') { // the dawn god calls strong servants that hunt the party
      const kinds = this.phase >= 3 ? ['kage', 'dossun', 'kage', 'hitotsume'] : ['kage', 'dossun', 'hitotsume'];
      kinds.forEach((k, i) => { const ang = a.facing + (i - (kinds.length - 1) / 2) * 1.1;
        const e = g.spawnEnemy(k, clamp(a.pos.x + Math.sin(ang) * 6, -15, 15), clamp(a.pos.z + Math.cos(ang) * 6, -15, 15));
        e.hp = e.maxHp = Math.round(e.maxHp * 3.2); e.atk *= 2.1; e.cd.atk = 0.4;
        g.world.fx.pillar({ x: e.pos.x, z: e.pos.z }, 0xffa020, 7, 1.6, 0.8);
      });
      return;
    }
    for (let i = 0; i < 3; i++) { const ang = a.facing + (i - 1) * 1.2; g.spawnEnemy('kemurin', a.pos.x + Math.sin(ang) * 5, a.pos.z + Math.cos(ang) * 5); }
    if (this.phase >= 2) g.spawnEnemy(a.kind === 'raigou' ? 'dossun' : 'hitotsume', -a.pos.x * 0.5, -a.pos.z * 0.5 + 6);
  }
  // each boss's everyday attack is its own: shadow claws, a ground slam, a drum shockwave, petal fans, a quick-draw line
  claw(t) {
    const a = this.a, g = a.game, w = 0.85 * this.speed(), kind = a.kind;
    a.faceTo(t.pos); a.cd.atk = (kind === 'akebo' ? 0.85 : 1.7) * this.speed();
    a.anim.setLoop('windup');
    const done = () => { a.anim.setLoop(null); };
    if (kind === 'gantetsu') { // both fists into the ground in front
      const c = a.forward(3.2);
      a.tele = [g.telegraph({ owner: a, shape: 'circle', x: c.x, z: c.z, r: 4.2, delay: w, hurts: 0, color: 0xffa24a,
        onFire: tl => { done(); a.anim.play('slam'); g.teleHit(tl, a, 1.0, { knock: 9 }); g.world.fx.ring(c, 0xffa24a, 0.5, 4.4, 0.45); g.world.fx.burst(c.clone().setY(0.3), 0xa08070, 20, 6, 3, 0.7); g.shake(0.45); g.sfx('stomp'); } })];
    } else if (kind === 'raigou') { // one drum beat: a shockwave ring, safe right beside him
      a.tele = [g.telegraph({ owner: a, shape: 'donut', x: a.pos.x, z: a.pos.z, r0: 2.2, r: 7.5, delay: w, hurts: 0, color: 0xffe04a,
        onFire: tl => { done(); a.anim.play('roar'); g.teleHit(tl, a, 0.85, { knock: 7, stun: 0.25 }); g.world.fx.ring(a.pos, 0xfff06a, 2, 7.5, 0.45); g.shake(0.35); g.sfx('stomp'); } })];
    } else if (kind === 'hisame') { // a fan of plum petals that chills whoever it catches
      a.tele = [g.telegraph({ owner: a, shape: 'cone', x: a.pos.x, z: a.pos.z, facing: a.facing, r: 7.5, ang: 1.1, delay: w, hurts: 0, color: 0xa8dcff,
        onFire: tl => { done(); a.anim.play('sweep'); g.teleHit(tl, a, 0.8, { knock: 3, slow: 1.6 });
          for (let i = -2; i <= 2; i++) g.projectile({ owner: a, pos: a.forward(0.8).setY(1.4), ang: a.facing + i * 0.22, speed: 9, radius: 0.4, range: 8, mult: 0, color: 0xffc8dd, size: 0.4, style: 'petal' });
          g.sfx('enemyShot'); } })];
    } else if (kind === 'yasha') { // a short quick-draw: a thin line, then he is at its end
      const f = a.facing, len = 9, ex = clamp(a.pos.x + Math.sin(f) * (len - 2), -ARENA_R + 2, ARENA_R - 2), ez = clamp(a.pos.z + Math.cos(f) * (len - 2), -ARENA_R + 2, ARENA_R - 2);
      a.tele = [g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: f, len, w: 2.0, delay: w * 0.8, hurts: 0, color: 0xff2a2a,
        onFire: tl => { done(); a.anim.play('sweep'); g.teleHit(tl, a, 0.95, { knock: 6 }); a.pos.x = ex; a.pos.z = ez; g.world.fx.slash(a.pos, f + Math.PI, 0xff4a3a, 4, false, 1.4); g.sfx('heavy'); } })];
    } else if (kind === 'akebo') { // a ring of sunlight spreads out: roll over it
      a.tele = [g.telegraph({ owner: a, shape: 'donut', x: a.pos.x, z: a.pos.z, r0: 3.2, r: 7.5, delay: w, hurts: 0, color: 0xffc83a,
        onFire: tl => { done(); a.anim.play('sweep'); g.teleHit(tl, a, 0.95, { knock: 10 }); g.world.fx.ring(a.pos, 0xffd76a, 3, 8, 0.6); g.shake(0.4); g.sfx('heavy'); } })];
    } else { // kurayami: three shadow claws in a fan
      a.tele = [-0.45, 0, 0.45].map((off, i) => g.telegraph({ owner: a, shape: 'cone', x: a.pos.x, z: a.pos.z, facing: a.facing + off, r: 6.5, ang: 0.55, delay: w, hurts: 0, color: 0x9a6aff, layer: i,
        onFire: tl => { if (!i) { done(); a.anim.play('sweep'); g.sfx('heavy'); } g.teleHit(tl, a, 0.75, { knock: 5 }); g.world.fx.slash(a.pos, a.facing + off, 0x9a6aff, 6, false, 1.2); } }));
    }
    a.act(null, w + 0.5, [[w, () => a.tele = null]], { state: 'attack' });
  }
  pattern() {
    const a = this.a, list = (this.meta.patterns || BOSS_PATTERNS)[this.phase].filter(p => !this.last.includes(p));
    const p = pick(list); this.last.push(p); if (this.last.length > 3) this.last.shift();
    this.patternCd = ((this.phase === 3 ? 2.0 : this.phase === 2 ? 2.6 : 3.3) + rnd()) * (this.a.kind === 'yasha' ? 0.82 : this.a.kind === 'akebo' ? (this.a.form2 ? 0.12 : 0.3) : 1) * (a.kind === 'akebo' ? 1 - (1 - (a.game.diff.pace || 1)) / 2 : a.game.diff.pace || 1);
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
        onFire: tl => { a.anim.setLoop(null); a.anim.play('sweep'); g.teleHit(tl, a, 1.3, { knock: 9 }); g.world.fx.slash(a.pos, a.facing, this.fxc, 8, false, 1.5); g.shake(0.4); g.sfx('heavy'); } })];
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
      for (let k = 0; k < waves; k++) ev.push([w + k * 0.45, () => { a.anim.setLoop(null); a.anim.play('throw'); a.faceTo(t.pos); const hit = new Set(); // one wave burns a hero once: up close all nine flames used to land together and could fell a hero from full health
        for (let i = -4; i <= 4; i++) g.projectile({ owner: a, pos: a.pos.clone().setY(1.6), ang: a.facing + i * 0.17 + (k % 2) * 0.085, speed: 11, radius: 0.6, range: 22, mult: 1.0, hit, color: 0xff4a2a, size: 0.5, style: 'flame' });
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
