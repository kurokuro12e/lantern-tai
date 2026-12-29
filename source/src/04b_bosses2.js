// ===== new bosses made from the user's own pictures: 荒縄のガンテツ (red oni) and 氷梅御前ヒサメ (snow woman) =====
// numbers, stories and attacks from the 3D thread's new_bosses.js; their thrown rocks and plum petals use the shot shapes

Object.assign(ENEMIES, {
  hisame: { name: '氷梅御前ヒサメ', hp: 98000, atk: 255, spd: 3.6, radius: 1.5, range: 5.0, windup: 0.95, cd: 1.5, gauge: 0, armor: true, boss: true },
  gantetsu: { name: '荒縄のガンテツ', hp: 76000, atk: 225, spd: 2.9, radius: 2.0, range: 4.8, windup: 1.05, cd: 1.6, gauge: 0, armor: true, boss: true },
  akebo: { name: '暁照大神アケボノ', hp: 195000, atk: 585, spd: 3.8, radius: 2.1, range: 5.2, windup: 0.9, cd: 1.35, gauge: 0, armor: true, boss: true },
});
Object.assign(BOSSES, {
  hisame: { stars: 4, rec: 13, stage: 'peak', title: '吹雪をまとう梅の御前', color: '#7fb4ea', fx: 0xa8dcff, desc: '音もなくすべって近づき、梅の花びらと氷の柱でかこむ。足元の青い印から早めにはなれよう。',
    moves: ['梅吹雪', '氷柱の道', '白い世界', '氷漬け', '袖のひと払い'], mat: 'crystal', mat2: 'cloth',
    patterns: { 1: ['sweep', 'petals', 'icepath', 'charge'], 2: ['sweep', 'petals', 'icepath', 'whiteout', 'iceprison', 'charge', 'slam'], 3: ['petals', 'icepath', 'whiteout', 'iceprison', 'slam', 'charge', 'combo'] } },
  gantetsu: { stars: 3, rec: 5, stage: 'peak', title: '山をゆらす荒縄の鬼', color: '#c8452e', fx: 0xffa24a, desc: '四股をふんで地面をゆらし、岩を投げる。動きは重いが、一発が大きい。',
    moves: ['四股の地ひびき', '岩なげ', '肩からの突進', '岩の雨'], mat: 'horn', mat2: 'crystal',
    patterns: { 1: ['sweep', 'slam', 'shiko', 'charge', 'rocks'], 2: ['sweep', 'slam', 'shiko', 'charge', 'rocks', 'ring', 'rockfall'], 3: ['slam', 'shiko', 'charge', 'rocks', 'rockfall', 'ring', 'combo'] } },
  akebo: { stars: 6, rec: 25, stage: 'keep', title: '夜明けそのもの', color: '#e8a020', fx: 0xffc83a, desc: '夜の町に夜明けを告げる大神。色で見分けよう。金は離れる、赤はジャスト回避、紫は捕まる・引き寄せ、青は緑の安全地帯へ。時間差の攻撃は青→黄色→赤の順に来る。最強の相手。',
    moves: ['太陽の輪', '光の柱', '夜明けの波', '日食', '八方光線', '引力の渦', '追尾の光線', '必殺技「暁の審判」'], mat: 'dawn', mat2: 'gold',
    patterns: { 1: ['spinbeam', 'dawnpillars', 'sunbeams', 'checker'],
      2: ['spinbeam', 'sunbeam', 'reverse', 'dawnwave', 'eclipse', 'gravity', 'checker', 'gather', 'breakorb', 'stampede'],
      3: ['spinbeam', 'sunbeam', 'reverse', 'eclipse', 'gravity', 'capture', 'gather', 'breakorb', 'stampede', 'orbring'] } },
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
  if (p === 'sunring') { // two rings of sunlight, out then in: step close, then step away
    a.anim.setLoop('windup'); g.banner('太陽の輪', 'warn'); const w = 1.5 * sp; a.tele = [];
    g.safeMark && g.safeMark(a.pos.x, a.pos.z, 0, 4.6, w);
    a.tele.push(g.telegraph({ owner: a, shape: 'donut', x: a.pos.x, z: a.pos.z, r0: 4.6, r: 15, delay: w, hurts: 0, color: 0xffc83a,
      onFire: tl => { g.teleHit(tl, a, 1.2, { knock: 8 }); g.world.fx.ring(a.pos, 0xffd76a, 4, 15, 0.6); g.shake(0.45); g.sfx('stomp');
        if (!a.alive || a.stun > 0) return;
        g.banner('今度は外へ！', 'warn'); g.safeMark && g.safeMark(a.pos.x, a.pos.z, 5.2, 9, 1.15);
        const inner = g.telegraph({ owner: a, shape: 'circle', x: a.pos.x, z: a.pos.z, r: 4.8, delay: 1.15, hurts: 0, layer: 1, color: 0xffa020,
          onFire: tl => { g.teleHit(tl, a, 1.2, { knock: 9 }); g.world.fx.ring(a.pos, 0xffc83a, 1, 5, 0.5); g.sfx('stomp'); } });
        if (a.tele) a.tele.push(inner); } }));
    a.act(null, w + 1.8, [[w + 1.4, () => a.tele = null]]);
  }
  if (p === 'dawnpillars') { // pillars of light come down on every hero, twice
    a.anim.play('pray'); g.banner('光の柱', 'warn'); const ev = [], rounds = ai.phase === 3 ? 3 : 2;
    for (let k = 0; k < rounds; k++) ev.push([k * 1.15, () => { for (const h of alive()) circleAt(h.pos.x, h.pos.z, 2.7, 1.05, 1.15, { layer: k % 4, color: [0x0066ff, 0xffcc00, 0xff0044][k] || 0xff0044, alpha: 0.5 }); g.sfx('enemyShot'); }]);
    a.act(null, rounds * 1.15 + 0.8, ev);
  }
  if (p === 'dawnjudge') { // the boss special: first it gathers light, then the whole arena burns; only a just dodge avoids it
    a.anim.setLoop('pray'); g.banner('必殺技を溜めている…！', 'warn'); g.sfx('roar'); const charge = 1.7, w = 2.4 * sp; a.tele = [];
    const ev = [];
    for (let k = 0; k < 6; k++) ev.push([k * charge / 6, () => { // light is pulled into the god
      g.world.fx.ring(a.pos, 0xff2a2a, 9 - k, 2.5, 0.45);
      g.world.fx.burst(a.pos.clone().setY(3.2), 0xff6a4a, 16 + k * 5, 5 + k, 2, 0.7, true);
      g.shake(0.12 + k * 0.05); g.sfx('warn');
    }]);
    ev.push([charge, () => {
      a.anim.setLoop('windup'); g.banner('必殺技「暁の審判」\n赤い光はジャスト回避！', 'warn'); g.sfx('roar');
      a.tele = [g.telegraph({ owner: a, shape: 'circle', x: 0, z: 0, r: 18, delay: w, hurts: 0, color: 0xff2a2a, just: true,
        onFire: tl => { a.anim.setLoop(null); a.anim.play('roar'); g.teleHit(tl, a, 1.4, { knock: 10, just: true });
          g.world.fx.ring(a.pos, 0xffd76a, 2, 18, 0.9); g.world.fx.pillar({ x: a.pos.x, z: a.pos.z }, 0xffe9a8, 16, 4, 1.0);
          g.world.fx.burst(a.pos.clone().setY(3), 0xffe9a8, 70, 18, 4, 1.2, true); g.shake(0.8); g.sfx('stomp'); } })];
    }]);
    a.act(null, charge + w + 1.0, ev.concat([[charge + w + 0.6, () => a.tele = null]]));
  }
  if (p === 'eclipse') { // the sun is covered: everywhere burns except two small pools of shadow
    a.anim.setLoop('windup'); g.banner('日食！ 緑の影の中へ', 'warn'); const w = 2.0 * sp, ev = []; a.tele = [];
    const spots = [[rr(-10, -4), rr(-10, 10)], [rr(4, 10), rr(-10, 10)]];
    for (const [x, z] of spots) g.safeMark && g.safeMark(x, z, 0, 3.4, w);
    a.tele.push(g.telegraph({ owner: a, shape: 'circle', x: 0, z: 0, r: 18, delay: w, hurts: 0, color: 0x3a7aff,
      onFire: tl => { a.anim.setLoop(null); a.anim.play('roar');
        for (const h of alive()) if (!spots.some(([x, z]) => Math.hypot(h.pos.x - x, h.pos.z - z) < 3.4)) g.damage(h, a.atk * 1.25, a, { knock: 6, from: { x: a.pos.x, z: a.pos.z } });
        g.world.fx.ring(a.pos, 0xffa020, 2, 18, 0.8); g.shake(0.6); g.sfx('stomp'); } }));
    a.act(null, w + 0.9, [[w + 0.5, () => a.tele = null]]);
  }
  if (p === 'sunbeams') { // eight rays of light from the god, then they turn: stand between them, then move
    a.anim.setLoop('windup'); g.banner('八方光線', 'warn'); const w = 1.25 * sp, base = rr(0, TAU); a.tele = [];
    for (let round = 0; round < 2; round++) for (let k = 0; k < 8; k++)
      a.tele.push(g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: base + k / 8 * TAU + round * TAU / 16, len: 18, w: 2.2,
        delay: w + round * 1.15, hurts: 0, layer: round, color: [0x0066ff, 0xffcc00][round] || 0xff0044, alpha: 0.5,
        onFire: tl => { g.teleHit(tl, a, 1.05, { knock: 7 }); g.world.fx.slash(a.pos, tl.facing, 0xffd76a, 9, false, 1.2); if (!k) g.sfx('heavy'); } }));
    a.act(null, w + 2.2, [[w + 1.8, () => { a.anim.setLoop(null); a.tele = null; }]]);
  }
  if (p === 'gravity') { // the god pulls everyone in, then the ring around him bursts: fight the pull or roll out
    a.anim.setLoop('windup'); g.banner('紫の引力の渦！ 引き寄せられる', 'warn'); const w = 1.9 * sp, ev = []; a.tele = [];
    for (let i = 0; i < 10; i++) ev.push([i * 0.16, () => { for (const h of alive()) if (h.invuln <= 0) { const ang = angTo(h.pos, a.pos); h.vx += Math.sin(ang) * 2.6; h.vz += Math.cos(ang) * 2.6; } }]);
    a.tele.push(g.telegraph({ owner: a, shape: 'circle', x: a.pos.x, z: a.pos.z, r: 6.5, delay: w, hurts: 0, color: 0xb46aff,
      onFire: tl => { a.anim.setLoop(null); a.anim.play('roar'); g.teleHit(tl, a, 1.3, { knock: 12 });
        g.world.fx.ring(a.pos, 0xffc83a, 1, 7, 0.55); g.shake(0.6); g.sfx('stomp'); } }));
    a.act(null, w + 0.9, ev.concat([[w + 0.5, () => a.tele = null]]));
  }
  if (p === 'iceprison') { // circles of cold under two heroes: caught inside, you freeze solid; mash or an ally's taps crack the ice
    const hs = alive().filter(h => !h.trapped && !h.downed); if (!hs.length) return;
    a.anim.setLoop('windup'); g.banner('氷漬けの印！\n青い輪から出て', 'warn'); const w = 1.25 * sp; a.tele = [];
    hs.slice(0, 2).forEach(h => a.tele.push(g.telegraph({ owner: a, shape: 'circle', x: h.pos.x, z: h.pos.z, r: 2.6, delay: w, hurts: 0, color: 0x66ccff, alpha: 0.55,
      onFire: tl => { g.teleHit(tl, a, 0.55, { knock: 0 });
        for (const v of alive()) if (!v.trapped && !v.downed && v.invuln <= 0 && dist(v.pos, tl) < 2.6) {
          v.trapped = 3.6; v.frozen = true; v.rescue = 0; v.cancelAction(); v.vx = v.vz = 0;
          g.floatText(v, '凍った！連打で割れ', 'hurt'); g.world.fx.pillar({ x: v.pos.x, z: v.pos.z }, 0xa8dcff, 5, 1.3, 0.8);
          g.world.fx.burst(v.pos.clone().setY(1.2), 0xcfeaff, 24, 5, 3, 0.7, true);
        }
        g.sfx('enemyShot'); } })));
    a.act(null, w + 0.8, [[w + 0.4, () => { a.anim.setLoop(null); a.tele = null; }]]);
  }
  if (p === 'capture') { // a cage of light takes one hero: mash to break out, allies mash beside them to rescue
    const hs = alive().filter(h => !h.trapped && !h.downed); if (!hs.length) return;
    const v = hs[Math.floor(rnd() * hs.length)];
    a.anim.play('pray'); g.banner(v.def.name + 'が紫の檻に捕まった！\n連打で救出！', 'warn'); g.sfx('roar');
    v.trapped = 9; v.rescue = 0; v.cancelAction(); v.vx = v.vz = 0;
    g.world.fx.pillar({ x: v.pos.x, z: v.pos.z }, 0xb46aff, 7, 1.6, 0.9);
    g.world.fx.ring(v.pos, 0xb46aff, 0.5, 3.2, 0.8); g.world.fx.burst(v.pos.clone().setY(1.6), 0xb46aff, 36, 7, 4, 0.9, true); g.floatText(v, '捕まった！連打！', 'hurt'); g.shake(0.5);
    a.act(null, 1.2, []);
  }
  if (p === 'checker') { // the ground lights up like a board, then the other colour: keep moving to the dark squares
    a.anim.setLoop('windup'); g.banner('光の盤面！ 暗い所へ', 'warn'); const ev = []; a.tele = [];
    for (let round = 0; round < 2; round++) {
      for (let ix = -2; ix <= 2; ix++) for (let iz = -2; iz <= 2; iz++) {
        if ((ix + iz + round) % 2 !== 0) continue;
        a.tele.push(circleAt(ix * 6.4, iz * 6.4, 3.6, 1.5 * sp + round * 1.5, 1.05, { layer: round, color: [0x0066ff, 0xffcc00][round] || 0xff0044, alpha: 0.5 }));
      }
    }
    a.act(null, 1.5 * sp + 2.4, [[1.5 * sp + 1.9, () => { a.anim.setLoop(null); a.tele = null; }]]);
  }
  if (p === 'sunorb') { // a small sun that hunts one hero: roll through it or lead it away
    a.anim.play('pray'); g.banner('追う太陽！', 'warn'); const ev = [], n = ai.phase === 3 ? 2 : 1;
    for (let k = 0; k < n; k++) ev.push([0.5 + k * 0.8, () => { const h = alive()[k % Math.max(1, alive().length)] || t;
      g.projectile({ owner: a, pos: a.pos.clone().setY(2.4), ang: angTo(a.pos, h.pos), speed: 5.2, radius: 1.1, range: 42, mult: 1.15, color: 0xffc83a, size: 1.1, style: 'flame', homing: h, knock: 9 });
      g.sfx('enemyShot'); }]);
    a.act(null, 0.5 + n * 0.8 + 0.5, ev);
  }
  if (p === 'sunbeam') { // homing beams of sunlight: they bend after you, roll at the last moment to shake them off
    a.anim.play('pray'); g.banner('追尾の光線！\nロールで振り切れ', 'warn'); g.sfx('warn'); const ev = [], n = ai.phase === 3 ? 8 : 6;
    for (let k = 0; k < n; k++) ev.push([0.45 + k * 0.55, () => { const hs = alive(); const h = hs[k % Math.max(1, hs.length)] || t; if (!h) return;
      g.projectile({ owner: a, pos: a.pos.clone().setY(2.6), ang: angTo(a.pos, h.pos) + (k % 2 ? 0.7 : -0.7), speed: 12.5, radius: 0.65, range: 70, mult: 1.8, color: 0xff8a1e, size: 0.85, style: 'flame', homing: h, homingTurn: 2.4, knock: 10 });
      g.sfx('enemyShot'); g.world.fx.burst(a.pos.clone().setY(2.6), 0xffc83a, 14, 5, 2, 0.6, true); }]);
    a.act(null, 0.45 + n * 0.55 + 0.4, ev);
  }
  if (p === 'stampede') { // the beast charges across the arena three times, each time on a different lane
    g.banner('橙の獣の突進！ 横へ避けて', 'warn'); const ev = [], lanes = [t.pos.x, rr(-9, 9), rr(-9, 9)];
    lanes.forEach((x, k) => {
      ev.push([k * 1.5, () => { a.pos.x = clamp(x, -14, 14); a.pos.z = k % 2 ? 15 : -15; a.faceTo({ x: a.pos.x, z: -a.pos.z }); a.anim.setLoop('windup');
        a.tele = [g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: a.facing, len: 32, w: 4.6, delay: 0.85 * sp, hurts: 0, layer: k, color: [0x0066ff, 0xffcc00, 0xff0044][k] || 0xff0044, alpha: 0.5,
          onFire: tl => { g.teleHit(tl, a, 1.35, { knock: 13 }); g.shake(0.55); g.sfx('heavy'); } })]; }]);
      ev.push([k * 1.5 + 0.85 * sp, () => { a.anim.setLoop(null); a.anim.play('charge'); a.dashing = true; a.vx = Math.sin(a.facing) * 34; a.vz = Math.cos(a.facing) * 34; a.tele = null; g.shake(0.35); g.sfx('roar'); }]);
      ev.push([k * 1.5 + 0.85 * sp + 0.95, () => { a.dashing = false; a.vx *= 0.15; a.vz *= 0.15; }]);
    });
    a.act(null, 3 * 1.5 + 0.6, ev);
  }
  if (p === 'orbring') { // eight small suns orbit the god and then fly outward
    a.anim.play('pray'); g.banner('八つの太陽', 'warn'); const ev = [];
    for (let k = 0; k < 8; k++) ev.push([0.4 + k * 0.09, () => g.world.fx.burst(a.pos.clone().add(new THREE.Vector3(Math.sin(k / 8 * TAU) * 4, 2.2, Math.cos(k / 8 * TAU) * 4)), 0xffd76a, 12, 4, 2, 0.7, true)]);
    ev.push([1.5, () => { for (let k = 0; k < 16; k++) g.projectile({ owner: a, pos: a.pos.clone().setY(2.2), ang: k / 16 * TAU, speed: 8.5, radius: 0.65, range: 26, mult: 0.8, color: 0xffc83a, size: 0.65, style: 'flame', knock: 6 }); g.sfx('enemyShot'); }]);
    ev.push([2.2, () => { for (let k = 0; k < 16; k++) g.projectile({ owner: a, pos: a.pos.clone().setY(2.2), ang: (k + 0.5) / 16 * TAU, speed: 8.5, radius: 0.65, range: 26, mult: 0.8, color: 0xffa020, size: 0.65, style: 'flame', knock: 6 }); }]);
    a.act(null, 3.0, ev);
  }
  if (p === 'freeze') { // the god stares: a white warning first, then moving while the light is on burns you. Stop (attacking standing still is fine).
    a.anim.setLoop('windup'); g.banner('白い光が来る！\n止まる準備！', 'warn'); g.sfx('warn');
    g.world.fx.ring(a.pos, 0xffffff, 2, 15, 0.95);
    const warn = 1.0, hold = 2.2;
    a.act(null, warn + hold + 0.4, [
      [warn, () => { if (!a.alive || a.stun > 0) return;
        g.banner('白い光！ 動くな', 'warn'); g.sfx('roar');
        g.freezeT = hold; g.freezeBoss = a;
        for (const h of g.heroes) h.freezeTick = 0.35; // a moment to let go of the stick before it burns
        g.world.fx.pillar({ x: a.pos.x, z: a.pos.z }, 0xffffff, 15, 3.4, 0.8);
        g.world.fx.ring(a.pos, 0xffffff, 15, 2, 0.7); }],
      [warn + hold, () => a.anim.setLoop(null)]]);
  }
  if (p === 'gather') { // one small pool of shadow: everyone must be inside it together
    a.anim.setLoop('windup'); const x = rr(-8, 8), z = rr(-8, 8), w = 2.6 * sp;
    g.banner('緑の影に全員集まれ！', 'warn'); const spot = g.gatherSpot = { x, z };
    g.safeMark && g.safeMark(x, z, 0, 3.6, w);
    a.tele = [g.telegraph({ owner: a, shape: 'circle', x: 0, z: 0, r: 18, delay: w, hurts: 0, color: 0x3a7aff,
      onFire: tl => { a.anim.setLoop(null); a.anim.play('roar'); g.gatherSpot = null;
        for (const h of alive()) if (Math.hypot(h.pos.x - x, h.pos.z - z) > 3.6) g.damage(h, a.atk * 1.2, a, { knock: 6, from: { x: a.pos.x, z: a.pos.z } });
        g.world.fx.ring(a.pos, 0x6aa8ff, 2, 18, 0.8); g.shake(0.5); g.sfx('stomp'); } })];
    spot.tl = a.tele[0]; // when the attack is broken off, the call to gather ends with it (Game.step)
    a.act(null, w + 0.9, [[w + 0.5, () => a.tele = null]]);
  }
  if (p === 'breakorb') { // a second small sun charges up: break it by attacking before it bursts
    a.anim.play('pray'); g.banner('小さい太陽を壊せ！', 'warn'); g.sfx('roar');
    const orb = g.spawnEnemy('dossun', clamp(a.pos.x + rr(-7, 7), -13, 13), clamp(a.pos.z + rr(-7, 7), -13, 13));
    orb.hp = orb.maxHp = Math.round(a.maxHp * 0.035); orb.atk = 0; orb.isOrb = true; orb.ai = null; orb.lock = 99;
    g.breakOrb = orb;
    g.world.fx.pillar({ x: orb.pos.x, z: orb.pos.z }, 0xffc83a, 9, 2.0, 0.9);
    a.act(null, 1.2, []);
    // on the game's own clock: the god moves on after 1.2 s, and an event of that action would never come round
    g.later(6.5, [[0, () => {
      if (!orb.alive || !a.alive || g.state !== 'play') return; // broken in time (Game.step says so), or the fight is over
      if (g.breakOrb === orb) g.breakOrb = null;
      g.banner('太陽が爆発した！', 'warn'); orb.hp = 0; orb.alive = false;
      for (const h of alive()) g.damage(h, a.atk * 1.35, a, { knock: 10, from: orb.pos });
      g.world.fx.ring(orb.pos, 0xffc83a, 1, 15, 0.9); g.shake(0.7); g.sfx('stomp');
    }]]);
  }
  if (p === 'spinbeam') { // four beams turn around the god: run in a circle with them
    a.anim.setLoop('windup'); g.banner('回る光線！ 一緒に回れ', 'warn'); const ev = [], base = rnd() * TAU;
    for (let step = 0; step < 6; step++) ev.push([step * 0.75, () => {
      a.tele = [0, 1, 2, 3].map(k => g.telegraph({ owner: a, shape: 'line', x: a.pos.x, z: a.pos.z, facing: base + k * TAU / 4 + step * 0.42, len: 19, w: 2.0, delay: 0.62, hurts: 0, layer: k, color: 0xffc83a,
        onFire: tl => g.teleHit(tl, a, 0.95, { knock: 7 }) }));
      g.sfx('enemyShot');
    }]);
    a.act(null, 6 * 0.75 + 0.6, ev.concat([[6 * 0.75 + 0.3, () => { a.anim.setLoop(null); a.tele = null; }]]));
  }
  if (p === 'reverse') { // purple light flips everyone's controls for a while
    a.anim.play('pray'); g.banner('紫の光！ 操作が逆になる', 'warn'); g.sfx('roar');
    g.reverseT = 6; g.world.fx.ring(a.pos, 0xb46aff, 1, 18, 1.0); g.shake(0.4);
    a.act(null, 1.4, []);
  }
  if (p === 'dawnwave') { // a wall of dawn sweeps across the arena; the gap is where to stand
    a.anim.setLoop('windup'); g.banner('夜明けの波', 'warn'); const w = 1.4 * sp, gap = rr(-9, 9); a.tele = [];
    for (let x = -15; x <= 15; x += 3.4) { if (Math.abs(x - gap) < 3.6) continue;
      a.tele.push(circleAt(x, a.pos.z > 0 ? -6 : 6, 2.6, w, 1.1, { layer: 2, color: 0xffd76a })); }
    g.safeMark && g.safeMark(gap, a.pos.z > 0 ? -6 : 6, 0, 3.2, w);
    a.act(null, w + 0.8, [[w, () => { a.anim.setLoop(null); a.anim.play('roar'); g.shake(0.4); }], [w + 0.5, () => a.tele = null]]);
  }
}

// stand-ins when the painted body cannot be loaded (both are loaded only when the boss is chosen)
MODELS.gantetsu = Object.assign({}, MODELS.raigou, { id: 'gantetsu', scale: (MODELS.raigou.scale || 1) * 0.88 });
MODELS.hisame = Object.assign({}, MODELS.raigou, { id: 'hisame', style: 'ghost' });
// the dawn god: a towering white-and-gold figure (procedural stand-in until a picture is drawn)
MODELS.akebo = Object.assign({}, MODELS.kurayami, { id: 'akebo', scale: 3.5,
  colors: { body: 0xf6ead2, skin: 0xfff6e0, arm: 0xf6ead2, fore: 0xe8c878, leg: 0xf0dfae, foot: 0xd9b44a, hand: 0xe8c878, belt: 0xc83a1e },
  props: [{ bone: 'handR', t: 'flame', c: 0xffc83a, s: 2.2 }, { bone: 'handL', t: 'flame', c: 0xffa020, s: 2.2 }, { bone: 'head', t: 'crest', c: 0xffc83a }] });

// second form: the god drops to all fours and becomes a beast, a sun disc on its back
function akeboForm2(a) {
  if (!a || a.form2) return; a.form2 = true;
  const g = a.model.group;
  while (g.children.length) g.remove(g.children[0]);
  g.scale.setScalar(1.75); a.heightY = 3.4;
  const mat = c => new THREE.MeshLambertMaterial({ color: c, emissive: 0x332200 });
  const add = (geo, c, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const m = new THREE.Mesh(geo, mat(c)); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.scale.set(sx, sy, sz); g.add(m); return m;
  };
  add(new THREE.SphereGeometry(1.55, 24, 18), 0xf2e3ba, 0, 1.75, -0.3, 0, 0, 0, 1.05, 0.82, 1.55); // long body
  add(new THREE.SphereGeometry(1.05, 22, 16), 0xf7ecd2, 0, 1.55, 1.95, 0, 0, 0, 1, 0.9, 1.05); // head low at the front
  add(new THREE.SphereGeometry(0.52, 16, 12), 0xe8c878, 0, 1.25, 2.85, 0, 0, 0, 1.15, 0.75, 1); // muzzle
  for (const sx of [-1, 1]) {
    add(new THREE.SphereGeometry(0.17, 12, 10), 0xff2a2a, sx * 0.42, 1.85, 2.78); // red eyes
    add(new THREE.ConeGeometry(0.2, 1.7, 10), 0xd9b44a, sx * 0.72, 2.75, 1.75, -0.55, 0, sx * -0.45); // horns
    add(new THREE.ConeGeometry(0.34, 1.15, 10), 0xe8a020, sx * 1.05, 2.25, 1.55, 0.3, 0, sx * -0.9); // ears
    for (const zz of [1.25, -1.55]) { // four legs
      add(new THREE.CylinderGeometry(0.34, 0.42, 1.75, 12), 0xe9d5a4, sx * 0.95, 0.88, zz);
      add(new THREE.SphereGeometry(0.46, 14, 10), 0xf7ecd2, sx * 0.95, 0.22, zz + 0.18, 0, 0, 0, 1, 0.55, 1.25); // paw
      for (let k = -1; k <= 1; k++) add(new THREE.ConeGeometry(0.11, 0.55, 8), 0xc83a1e, sx * 0.95 + k * 0.26, 0.14, zz + 0.72, Math.PI / 2.3);
    }
  }
  for (let k = 0; k < 7; k++) add(new THREE.ConeGeometry(0.24, 1.0, 8), 0xe8a020, 0, 2.85 - Math.abs(k - 3) * 0.07, 1.2 - k * 0.55, -0.5); // mane spikes
  add(new THREE.TorusGeometry(1.45, 0.15, 10, 36), 0xffc83a, 0, 3.15, -1.15);
  add(new THREE.SphereGeometry(0.8, 18, 14), 0xffd76a, 0, 3.15, -1.15); // sun on its back
  add(new THREE.ConeGeometry(0.34, 2.8, 10), 0xe8c878, 0, 2.0, -3.15, -2.15); // tail
  add(new THREE.SphereGeometry(0.42, 14, 10), 0xffa020, 0, 2.75, -4.15);
  loadAkeboBeast(); swapAkeboBeast(a);
}

// the Blender-made beast body replaces the primitive stand-in when it has loaded
let akeboBeastScene = null;
function loadAkeboBeast() {
  if (akeboBeastScene || typeof glbBuf === 'undefined' || typeof getTexLoader === 'undefined') return;
  akeboBeastScene = 'loading';
  (async () => { try {
    const gltf = await (await getTexLoader()).parseAsync(await glbBuf('akebo-beast'), '');
    akeboBeastScene = gltf.scene;
    if (window.__app && window.__app.game && window.__app.game.boss && window.__app.game.boss.form2) swapAkeboBeast(window.__app.game.boss);
  } catch (e) { akeboBeastScene = null; } })();
}
function swapAkeboBeast(a) {
  if (!a || !akeboBeastScene || akeboBeastScene === 'loading') return;
  const g = a.model.group;
  while (g.children.length) g.remove(g.children[0]);
  g.scale.setScalar(2.05); g.add(akeboBeastScene.clone(true));
}
