// ===== framed 3D preview of one character (own small renderer, so it never hides behind panels) =====
class Preview {
  constructor() {
    this.cv = document.createElement('canvas'); this.cv.className = 'pvcv';
    this.r = new THREE.WebGLRenderer({ canvas: this.cv, antialias: true, alpha: true });
    this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.HemisphereLight(0xc8ccff, 0x4a3a30, 1.6));
    const key = new THREE.DirectionalLight(0xfff0dc, 1.7); key.position.set(-3, 5, 5); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffb36b, 0.9); rim.position.set(4, 3, -4); this.scene.add(rim);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.85, 32), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.005; this.scene.add(disc);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.kind = null; this.model = null; this.anim = null; this.t = 0; this.w = 0; this.h = 0;
  }
  // put the canvas into a stage element and show hero k
  mount(el, k) {
    if (!el) return;
    if (this.cv.parentNode !== el) el.appendChild(this.cv);
    if (k !== this.kind) this.show(k);
  }
  show(k) {
    if (this.model) { this.scene.remove(this.model.group); this.model.mesh.geometry.dispose(); }
    const def = MODELS[k]; if (!def) return;
    this.kind = k; this.model = buildModel(def); this.anim = new Animator(this.model, def.style);
    this.anim.setLoop('wave'); this.anim.play('victory');
    this.scene.add(this.model.group);
    const H = this.model.height || 1.6;
    this.look = new THREE.Vector3(0, H * 0.5, 0);
  }
  visible() { const p = this.cv.parentNode; return !!(p && p.offsetParent !== null && p.clientWidth > 0); }
  frame(dt) {
    if (!this.model || !this.visible()) return;
    const p = this.cv.parentNode, w = p.clientWidth, h = p.clientHeight;
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.r.setSize(w, h, false); this.cam.aspect = w / Math.max(1, h); this.cam.updateProjectionMatrix(); }
    this.t += dt;
    this.anim.update(dt, 0);
    this.model.group.rotation.y = this.t * 0.8;
    // fit the whole figure: its height vertically, its width (arms, props) horizontally
    const H = this.model.height || 1.6, tn = Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2));
    const d = Math.max((H * 1.3 / 2) / tn, (H * 1.0 / 2) / (tn * this.cam.aspect));
    this.cam.position.set(0, this.look.y + H * 0.12, d); this.cam.lookAt(this.look);
    this.r.render(this.scene, this.cam);
  }
}

// ===== app: renderer, camera, loop =====
class App {
  constructor() {
    const canvas = $('gl');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 1.5, powerPreference: 'high-performance' });
    this.pr = Math.min(dpr, 1.75); this.renderer.setPixelRatio(this.pr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    this.pv = new Preview();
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
    this.lobbyFocus = null; $('online').classList.remove('lobby');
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
    if (this.mode === 'select' || this.mode === 'title') this.pv.frame(dt);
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
    if (this.mode === 'select' || (this.lobbyFocus && !$('online').classList.contains('hide'))) {
      // the chosen character is shown in its own framed preview; the town stays behind as a backdrop
      for (const o of this.game.actors) o.model.group.visible = o.team !== 0;
      target = new THREE.Vector3(0, 1.6, -4);
      const a = Math.sin(t * 0.12) * 0.3;
      pos = new THREE.Vector3(Math.sin(a) * 8, this.portrait ? 4.5 : 3.2, 6 + Math.cos(a) * 6);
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
