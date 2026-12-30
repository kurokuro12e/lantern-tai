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
  // projHit is asked for every enemy projectile every frame, so walk the
  // targets in place instead of building a list each time (lighter on phones;
  // which lantern or objective gets hit, and how often, is unchanged)
  teleHit(tl, a, mult) { if (a.team === 0) return;
    if (this.id === 'akari') { for (const o of this.lamps) if (o.lit && tl.contains(o)) this.hitObj(o, a.atk * mult, a); }
    else if (this.obj && this.obj.active && tl.contains(this.obj)) this.hitObj(this.obj, a.atk * mult, a); }
  projHit(p) { if (p.team === 0) return false;
    if (this.id === 'akari') { for (const o of this.lamps) if (o.lit && dist2(o.pos, p.pos) < (o.radius + p.radius) ** 2) { this.hitObj(o, p.owner.atk * p.mult, p.owner); return true; } return false; }
    const o = this.obj; if (o && o.active && dist2(o.pos, p.pos) < (o.radius + p.radius) ** 2) { this.hitObj(o, p.owner.atk * p.mult, p.owner); return true; } return false; }
  // ---- what an AI ally should do instead of fighting, if anything ----
  aiGoal(h, foes) {
    // counted and picked in place: this runs for every ally every frame, so no new arrays (lighter on phones)
    let near = 0; for (const f of foes) if (dist(f.pos, h.pos) < 4.5) near++;
    if (this.id === 'akari') {
      if (near >= 2) return null;
      let i = -1, aiCount = 0;
      for (const x of this.g.heroes) { if (x === h) { if (x.ai && x.active) i = aiCount; break; } if (x.ai && x.active) aiCount++; }
      if (i < 0) return null;
      if (i === 0 && foes.length > 3) return null; // one ally keeps the ghosts busy when there are many
      // nearest unlit lantern, and the second nearest for every other ally (same picks as sorting them)
      let best = null, bestD = 1e9, second = null, secondD = 1e9;
      for (const l of this.lamps) { if (l.lit) continue; const d = dist(l.pos, h.pos);
        if (d < bestD) { second = best; secondD = bestD; best = l; bestD = d; }
        else if (d < secondD) { second = l; secondD = d; } }
      if (!best) return null;
      return (i % 2 && second ? second : best).pos;
    }
    if (this.id === 'maigo') { const d = dist(this.obj.pos, h.pos); if (d > 4 || (!near && d > 2.2)) return this.obj.pos; return null; }
    if (this.id === 'toro') { const d = dist(this.obj.pos, h.pos); if ((d > 6 && near === 0) || d > 11) return this.obj.pos; return null; }
    return null;
  }
  // ---- where the arrow at the screen edge points when the goal is out of sight ----
  focus() {
    if (this.id === 'akari') { const p = this.g.player; if (!p) return null;
      let best = null, bestD = 1e9; // nearest dark lantern, found in place (called every frame)
      for (const l of this.lamps) { if (l.lit) continue; const d = dist(l.pos, p.pos); if (d < bestD) { best = l; bestD = d; } }
      return best ? best.pos : null; }
    return this.obj && this.obj.active ? this.obj.pos : null;
  }
  // ---- who an AI ally should hit first, if anyone ----
  aiTarget(h, foes) {
    // nearest matching foe, found in place: no new arrays for every ally every frame
    if (this.id === 'akari') { let best = null, bestD = 1e9;
      for (const f of foes) if (f.kind === 'yabure' && f.target && f.target.isObj && !f.target.idle) { const d = dist(f.pos, h.pos); if (d < bestD) { best = f; bestD = d; } }
      if (best) return best; }
    if (this.id !== 'akari' && this.obj && this.obj.active && dist(h.pos, this.obj.pos) < 12) { let best = null, bestD = 1e9;
      for (const f of foes) if (f.target === this.obj && dist(f.pos, this.obj.pos) < 6) { const d = dist(f.pos, h.pos); if (d < bestD) { best = f; bestD = d; } }
      if (best) return best; }
    return null;
  }
  // ---- the bar under the timer ----
  bar() {
    if (this.id === 'akari') { let n = 0; for (const l of this.lamps) if (l.lit) n++; return { name: `灯り ${n} / 5`, frac: n / 5 }; } // counted in place: the HUD asks every frame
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
          // counted in place, no new arrays every frame (lighter on phones)
          let hs = 0; for (const h of g.heroes) if (h.active && dist(h.pos, l.pos) < 1.9) hs++;
          let haunted = false; for (const e of g.actors) if (e.team === 1 && e.active && dist(e.pos, l.pos) < 3.0) { haunted = true; break; }
          l.haunted = haunted;
          if (hs && !haunted) { l.prog = Math.min(1, l.prog + dt / 4.2 * (1 + (hs - 1) * 0.3)); if (l.prog >= 1) { l.lit = true; l.active = true; l.fl = 2; g.sfx('heal'); g.world.fx.pillar(l.pos, 0xffd27a, 5, 0.5, 0.6); let n = 0; for (const x of this.lamps) if (x.lit) n++; if (n < 5) g.banner(`灯りがともった！ ${n} / 5`, 'small'); } }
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
  loot(win, rank, tier) { // tier: 0 ふつう, 1 むずかしい, 2 鬼 (鬼 pays more than むずかしい)
    const l = { cloth: this.g.loot.cloth, fang: this.g.loot.fang, crystal: 0, horn: 0, gold: 0, bolt: 0, blade: 0 };
    if (win) { for (const m in this.def.reward) l[m] += this.def.reward[m] * (tier + 1); if (rank === 'S') { l.gold += tier === 2 ? 2 : 1; l.horn += tier; } }
    else { l.cloth = Math.floor(l.cloth / 2); l.fang = Math.floor(l.fang / 2); }
    return l;
  }
  score(win) { // rank by how well the goal was kept, not by speed
    if (!win) return 0;
    if (this.id === 'akari') return 100 - Math.max(0, (this.t - 90) / 2);
    return 55 + 45 * (this.obj.hp / this.obj.maxHp);
  }
}
