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
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.15, 32), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x000000, transparent: true, opacity: 0.6, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.005; this.scene.add(disc);
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
    this.kind = null; this.model = null; this.anim = null; this.t = 0; this.w = 0; this.h = 0;
  }
  // put the canvas into a stage element and show character k (heroes with their equipped gear)
  // a modal's stage takes priority over the one on the screen behind it
  mount(el, k, ids, force) {
    if (!el) return;
    if (this.modal && !force) return;
    if (this.cv.parentNode !== el) el.appendChild(this.cv);
    const key = k + '|' + (ids || []).join(',');
    if (key !== this.key) { this.key = key; this.show(k, ids); }
  }
  show(k, ids) {
    if (this.model) { this.scene.remove(this.model.group); if (!this.model.mesh.geometry.userData.shared) this.model.mesh.geometry.dispose(); }
    const def = HEROES[k] ? heroModelDef(k, ids) : MODELS[k]; if (!def) return;
    this.kind = k; this.model = buildModel(def); this.anim = new Animator(this.model, def.style);
    if (HEROES[k]) { this.anim.setLoop('wave'); this.anim.play('victory'); } else { this.anim.setLoop('windup'); this.anim.play('roar'); }
    this.scene.add(this.model.group);
    const H = this.model.height || 1.6;
    this.look = new THREE.Vector3(0, H * 0.5, 0);
  }
  thumb(k) {
    this.thumbs = this.thumbs || {};
    if (this.thumbs[k] !== undefined) return this.thumbs[k];
    if (/jsdom/.test(navigator.userAgent || '')) return (this.thumbs[k] = '');
    try {
      const def = MODELS[k], m = buildModel(def), anim = new Animator(m, def.style); anim.t = 0.3; anim.update(0.016, 0);
      const keepModel = this.model; if (keepModel) keepModel.group.visible = false;
      this.scene.add(m.group); m.group.rotation.y = 0.45;
      const H = m.height || 1.6, cam = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
      cam.position.set(0.25, H * 0.78, H * 1.25); cam.lookAt(0, H * 0.7, 0);
      this.r.setPixelRatio(1); this.r.setSize(208, 208, false); this.r.render(this.scene, cam);
      this.thumbs[k] = this.cv.toDataURL('image/png');
      this.scene.remove(m.group); if (!m.mesh.geometry.userData.shared) m.mesh.geometry.dispose(); if (keepModel) keepModel.group.visible = true;
      this.w = this.h = 0; this.r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    } catch (e) { this.thumbs[k] = ''; }
    return this.thumbs[k];
  }
  visible() { const p = this.cv.parentNode; return !!(p && p.offsetParent !== null && p.clientWidth > 0); }
  frame(dt) {
    if (!this.model || !this.visible()) return;
    const p = this.cv.parentNode, w = p.clientWidth, h = p.clientHeight;
    if (w !== this.w || h !== this.h) { this.w = w; this.h = h; this.r.setSize(w, h, false); this.cam.aspect = w / Math.max(1, h); this.cam.updateProjectionMatrix(); }
    this.t += dt;
    this.anim.update(dt, 0);
    if (!HEROES[this.kind] && this.anim.loopName && this.t % 6 > 3.5) this.anim.setLoop(null); else if (!HEROES[this.kind] && !this.anim.loopName && this.t % 6 < 0.1) { this.anim.setLoop('windup'); }
    for (const k of ['handR', 'handL', 'head', 'hips']) for (const c of this.model.bones[k].children) if (c.userData.spin) c.rotation.y += dt * 3;
    this.model.group.rotation.y = HEROES[this.kind] ? Math.sin(this.t * 0.55) * 0.5 : this.t * 0.8; // heroes sway and keep their face to you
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
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 1.5, powerPreference: 'high-performance', stencil: false });
    // lighter by default on phones: a lower pixel ratio, then adjusted to how fast this device really draws
    // phones: pixel ratio 1.0 is plenty in portrait and much lighter
    this.prMax = Math.min(dpr, 1.15); this.pr = this.prMax; this.renderer.setPixelRatio(this.pr);
    this.slowWin = 0; this.fastWin = 0; this.menuSkip = 0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
    this.pv = new Preview();
    this.ui = new UI(this);
    this.game = this.local = new Game({ ui: this.ui });
    this.camPos = new THREE.Vector3(0, 12, 18); this.camLook = new THREE.Vector3();
    // battle camera: height (up) and distance behind the player (back). Lower 'up' for a flatter view.
    // lookZ: how far toward the camera the view centres, so the player sits above the buttons in portrait.
    // (13:10 Dec 27: portrait up 14 back 13.8 lookZ 0.3, landscape up 9.6 back 10.6 lookZ 0.1, boss +3/+2.5; before that portrait up 16 back 13)
    this.CAM = { portrait: { up: 10.5, back: 10.2, lookZ: 1.7 }, landscape: { up: 7.4, back: 8.0, lookZ: 0.5 }, boss: { up: 5.2, back: 4.4 }, lookY: 1.0 };
    Accounts.init();
    this.mode = 'title'; this.paused = false; this.party = store.get('party', DEFAULT_PARTY.slice()).filter(k => HEROES[k]).slice(0, 4); this.focus = this.party[0] || 'akari'; this.diff = 'normal';
    this.boss = BOSSES[store.get('boss', '')] ? store.get('boss', '') : 'kurayami'; this.mission = MISSIONS[store.get('mission', '')] ? store.get('mission', '') : null;
    this.menuT = 0; this.frameTimes = []; this.lowQ = 0;
    this.online = new Online(this);
    this.friends = new Friends(this);
    this.pwa = new HomeApp(this);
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
    this.ui.markAcct(); this.ui.markBoss();
    this.toTitle();
    const invited = STANDALONE && /[?&]room=\d{4}/.test(location.search);
    if (!invited) { if (this.pwa.wantsMove()) this.pwa.openMove(); else this.ui.openAcct(); }
    // listen for friends' invites while the game is open; a friend link (?friend=CODE) adds that friend
    if (this.friends.available()) {
      this.friends.listen();
      const fm = /[?&]friend=([A-Z2-9]{6})/i.exec(location.search), nm = /[?&]n=([^&]*)/.exec(location.search);
      if (fm) { let n = ''; try { n = decodeURIComponent(nm ? nm[1] : ''); } catch (e) {} const err = this.friends.add(fm[1], n); if (!err) this.ui.banner((cleanName(n) || 'フレンド') + ' をフレンドに追加しました', 'small'); }
    }
    if (STANDALONE) {
      $('onHow').textContent = '1台が「ルームを作る」を押して、出てきた招待リンクを友だちに送ります。友だちはそのリンクを開くだけで参加できます。コードを入れて参加することもできます。';
      const m = /[?&]room=(\d{4})/.exec(location.search);
      if (m) { this.online.open(); $('onCode').value = m[1]; this.online.join(m[1]); }
    }
    if (window.claude?.hot) window.claude.hot.snapshot(() => ({ party: this.party, diff: this.diff, muted: Sound.muted }));
  }
  // switch to another saved record: team, levels, gear and materials all follow the account
  useAccount(id) { if (!Accounts.use(id)) return; this.loadAccount(); $('acct').classList.add('hide'); this.ui.banner((Accounts.current() || {}).name + ' の記録で遊びます', 'small'); }
  loadAccount() {
    this.party = store.get('party', DEFAULT_PARTY.slice()).filter(k => HEROES[k]).slice(0, 4); if (!this.party.length) this.party = DEFAULT_PARTY.slice();
    this.focus = this.party[0]; this.boss = BOSSES[store.get('boss', '')] ? store.get('boss', '') : 'kurayami'; this.mission = MISSIONS[store.get('mission', '')] ? store.get('mission', '') : null;
    this.ui.buildCards(); this.ui.markAcct(); this.ui.markBoss();
    if (this.online.named) { this.online.renderLobby(); this.online.sendLobby(); }
    if (this.friends && this.friends.available()) this.friends.listen(); // each record has its own friend code
  }
  // once the smoothed bodies arrive, rebuild what is on screen in the menus
  refreshModels() {
    this.pv.thumbs = {}; this.pv.key = null;
    if (this.mode === 'title' || this.mode === 'select') { this.menuScene(); if (this.mode === 'select') this.focusHero(this.focus, true); }
    this.ui.buildCards();
    if (this.mode === 'select') this.ui.renderInfo(this.focus); else if (this.online.named) this.ui.renderInfo(this.online.hero, 'onInfo');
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
    const g = this.game; g.clear(); g.state = 'menu'; g.boss = null; if (!this.titleBg) this.titleBg = nextTitle(store.get('titlebg', null)); g.world.setStage('title_' + this.titleBg);
    g.gear = this.ui.gearFor();
    // the troupe you play with stands in the scene; menuCam puts them in their places for the way the phone is held
    const TD = g.world.title.def, front = (this.party && this.party.length ? this.party : DEFAULT_PARTY).filter(k => HEROES[k]).slice(0, 4), spots = titleSpots(TD, front.length, true);
    front.forEach((k, i) => { const a = new Actor(g, k, 0, spots[i][0], spots[i][2]); a.isPlayer = false; a.menuFront = true; a.ringMesh.visible = false; g.actors.push(a); g.heroes.push(a); });
    g.world.title.was = null;
    g.player = null;
  }
  toTitle() {
    if (this.game !== this.local) { this.mirror && this.mirror.reset(); this.game = this.local; }
    this.mode = 'title'; this.paused = false; Sound.pauseMusic(false); Sound.music('calm');
    this.titleBg = nextTitle(this.titleBg || store.get('titlebg', null)); store.set('titlebg', this.titleBg); // another scene every time the title opens
    this.menuScene(); this.ui.show('title'); this.pwa.check();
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
  setDiff(d) { this.diff = d; this.ui.markDiff(d); this.ui.markBoss(); if (!$('bossSel').classList.contains('hide')) this.ui.renderBoss(); }
  startPlay(fromModal) {
    Sound.resume();
    $('pause').classList.add('hide'); $('result').classList.add('hide');
    if (!store.get('howto', 0)) { this.pendingStart = true; $('howto').classList.remove('hide'); return; }
    this.beginPlay();
  }
  beginPlay(net) {
    if (!(net ? net.mission : this.mission)) loadBossBody(net ? net.boss : this.boss); // usually read already, when the boss was picked
    if (this.game !== this.local) { this.mirror && this.mirror.reset(); this.game = this.local; }
    this.mode = 'play'; this.paused = false;
    $('pause').classList.add('hide'); $('result').classList.add('hide');
    if (this.party.length < 4) for (const k of HERO_ORDER) if (this.party.length < 4 && !this.party.includes(k)) this.party.push(k);
    if (net) { this.game.start({ party: net.party, leader: net.leader }, net.diff, { gear: net.gear, guestHero: net.guestHero, levels: net.levels, boss: net.boss, mission: net.mission }); this.game.names = net.names || null; }
    else { this.game.disableNet(); this.game.names = null; this.game.start({ party: this.party, leader: this.party[0] }, this.diff, { gear: this.ui.gearFor(), levels: levelsMap(), boss: this.boss, mission: this.mission }); }
    this.ui.show('play'); this.ui.setupHUD(this.game);
    this.camPos.set(this.game.player.pos.x, 30, this.game.player.pos.z + 26);
    Sound.pauseMusic(false); Sound.music('battle', true);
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
    this.paused = p; $('pause').classList.toggle('hide', !p); Sound.pauseMusic(p);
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
    // menus barely move, so they are drawn at half rate to save battery and heat
    // the result covers the battlefield: that is drawn rarely, and the figure in front at half rate
    const res = !!this.ui.resOn, menu = this.mode === 'select' || this.mode === 'title' || res;
    this.menuSkip = menu ? (this.menuSkip + 1) % 2 : 0; if (res) this.resSkip = ((this.resSkip | 0) + 1) % 12;
    this.pvAcc = (this.pvAcc || 0) + dt;
    if (this.menuSkip === 0) { if (!res || this.resSkip < 2) this.renderer.render(g.world.scene, this.camera); if (menu) { this.pv.frame(this.pvAcc); this.pvAcc = 0; } }
  }
  followCam(dt) {
    if (this.camera.view && this.camera.view.enabled) this.camera.clearViewOffset();
    const g = this.game, p = g.player || g.heroes[0]; if (!p) return;
    const portrait = this.portrait, C = this.CAM[portrait ? 'portrait' : 'landscape'];
    let back = C.back, up = C.up;
    if (g.boss && g.boss.alive) { back += this.CAM.boss.back; up += this.CAM.boss.up; }
    const tx = p.pos.x, tz = p.pos.z + (portrait ? 1.5 : 0.5), lz = C.lookZ ?? (portrait ? 0.3 : 0.1);
    const k = 1 - Math.exp(-dt * 5);
    this.camPos.x = lerp(this.camPos.x, tx, k); this.camPos.y = lerp(this.camPos.y, up, k); this.camPos.z = lerp(this.camPos.z, tz + back, k);
    this.camLook.x = lerp(this.camLook.x, tx, k); this.camLook.y = this.CAM.lookY; this.camLook.z = lerp(this.camLook.z, tz - (portrait ? 1.5 : 0.5) + lz - (portrait && g.boss && g.boss.alive ? (innerHeight < 620 ? 2.0 : 1.1) : 0), k); // a boss stands clear of the bars at the top
    const s = g.shakeV * 0.6;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * s, this.camPos.y + (Math.random() - 0.5) * s, this.camPos.z + (Math.random() - 0.5) * s);
    this.camera.lookAt(this.camLook);
  }
  menuCam(dt) {
    const t = this.menuT;
    // reuse the same two vectors every frame instead of making new ones (lighter on phones)
    const target = this._menuTarget || (this._menuTarget = new THREE.Vector3()), pos = this._menuPos || (this._menuPos = new THREE.Vector3());
    if (this.mode === 'select' || this.lobbyShown()) {
      // the chosen character is shown in its own framed preview; the title scene stays behind as a backdrop
      for (const o of this.game.actors) o.model.group.visible = o.team !== 0;
      target.set(0, 1.6, -4);
      const a = Math.sin(t * 0.12) * 0.3;
      pos.set(Math.sin(a) * 8, this.portrait ? 4.5 : 3.2, 6 + Math.cos(a) * 6);
    } else {
      for (const o of this.game.actors) o.model.group.visible = true;
      // title: each scene has its own camera; the troupe greets now and then and stands between the logo and the buttons
      const TT = this.game.world.title, [p0, l0] = TT ? TT.def.cam[this.portrait ? 'p' : 'l'] : [[0, 3, 13], [0, 1.4, 4]], sw = Math.sin(t * 0.15) * (TT ? TT.def.sway : 0);
      const ox = this.portrait ? 0 : Math.min(0, Math.tan(0.419) * this.camera.aspect * 7 - 3.3 - p0[0]); // on squarer screens the camera moves toward the troupe
      if (TT) this.titleLayout(TT);
      pos.set(p0[0] + ox + sw, p0[1] + Math.sin(t * 0.11) * 0.08, p0[2]); target.set(l0[0] + ox + sw * 0.25, l0[1], l0[2]);
      if (this.mode === 'title') { this.greetT = (this.greetT || 0) - dt; if (this.greetT <= 0) { this.greetT = 2.4 + Math.random() * 1.6; const fr = this.game.heroes.filter(h => h.menuFront); const h = fr[Math.floor(Math.random() * fr.length)]; if (h && !h.anim.action) h.anim.play('victory'); } }
    }
    if ((this.mode !== 'title' || this.lobbyShown()) && this.camera.view && this.camera.view.enabled) this.camera.clearViewOffset();
    const k = this.camCut ? 1 : 1 - Math.exp(-dt * 3); this.camCut = false;
    this.camPos.lerp(pos, k); this.camLook.lerp(target, k);
    this.camera.position.copy(this.camPos); this.camera.lookAt(this.camLook);
  }
  lobbyShown() { return !!this.lobbyFocus && !$('online').classList.contains('hide'); }
  // places for the troupe, and on short screens (where the buttons start higher) the picture slides up so the troupe stays above them
  titleLayout(TT) {
    if (TT.was !== this.portrait) { TT.was = this.portrait; TT.layout(this.portrait); const hs = this.game.heroes, S = titleSpots(TT.def, hs.length, this.portrait); hs.forEach((h, i) => { const [x, , z] = S[i]; h.pos.x = x; h.pos.z = z; h.facing = this.portrait ? -x * 0.1 : 0.22 - x * 0.05; }); this.camCut = true; }
    if (!this.portrait) { if (this.camera.view && this.camera.view.enabled) this.camera.clearViewOffset(); return; }
    const w = innerWidth, h = innerHeight, c = this._tlCache;
    // measuring the button forces the browser to lay the page out again, so do it only
    // when the screen size changes (and once in a while, in case the fonts arrive late)
    let dy;
    if (c && c.w === w && c.h === h && ++c.n < 120) dy = c.dy;
    else { const b = $('goSelect').getBoundingClientRect(); if (!b.height) return;
      dy = Math.round(clamp(h * 0.725 - b.top, 0, h * 0.2)); this._tlCache = { w, h, dy, n: 0 }; }
    const v = this.camera.view;
    if (dy < 3) { if (v && v.enabled) this.camera.clearViewOffset(); } else if (!v || !v.enabled || v.offsetY !== dy || v.fullWidth !== w || v.fullHeight !== h) this.camera.setViewOffset(w, h, 0, dy, w, h);
  }
  adaptQuality(dt) {
    if (this.mode === 'result') { this.frameTimes = []; return; } // adapt on title/select too, not only in battle
    this.frameTimes.push(dt);
    if (this.frameTimes.length < 60) return;
    const sorted = this.frameTimes.slice().sort((a, b) => a - b), med = sorted[sorted.length >> 1]; this.frameTimes = [];
    // step down quickly when frames are slow, step back up slowly when there is room
    if (med > 1 / 45) { this.fastWin = 0; if (++this.slowWin >= 1 && this.pr > 0.8) { this.pr = Math.max(0.8, +(this.pr - 0.2).toFixed(2)); this.slowWin = 0; this.applyQuality(); } }
    else if (med < 1 / 57) { this.slowWin = 0; if (++this.fastWin >= 4 && this.pr < this.prMax) { this.pr = Math.min(this.prMax, +(this.pr + 0.1).toFixed(2)); this.fastWin = 0; this.applyQuality(); } }
  }
  applyQuality() {
    this.renderer.setPixelRatio(this.pr); this.onResize();
    // at the lowest setting the outlines on characters are dropped as well
    store.set('lowdev', false); // never lock the painted bodies away: a slow moment must not revert the characters
    const lite = this.pr <= 0.75; if (lite !== this.lite) { this.lite = lite; for (const a of this.game.actors) if (a.model.outline) a.model.outline.visible = !lite; }
  }
}

// ---------- smoothed bodies (made in Blender, stored as .glb) ----------
// Loaded after the game starts; until then, and on slower phones, the procedural bodies are used.
// a .glb by name: embedded in the one-file page, or fetched next to it
const glbBuf = async k => {
  if (window.__GLB && window.__GLB[k]) { const b = atob(window.__GLB[k]), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; }
  const r = await fetch('models/' + k + '.glb' + (GLB_VER[k] ? '?v=' + GLB_VER[k] : '')); if (!r.ok) throw new Error('missing ' + k); return r.arrayBuffer();
};
let texLoader = null; const texPending = {};
async function getTexLoader() {
  if (texLoader) return texLoader;
  const { GLTFLoader, MeshoptDecoder } = GLTF_VENDOR; await MeshoptDecoder.ready;
  texLoader = new GLTFLoader(); texLoader.setMeshoptDecoder(MeshoptDecoder); return texLoader;
}
// a boss's painted body, read the first time that boss is chosen (also on slow phones: it is one model)
function loadBossBody(kind) {
  if (!TEX_LATER.has(kind)) return Promise.resolve(false);
  if (TEX_BODIES[kind]) return Promise.resolve(true);
  const file = TEX_KINDS[kind]; if (!GLB_KINDS.includes(file) || typeof bodyFromGLTF === 'undefined') return Promise.resolve(false);
  return texPending[kind] || (texPending[kind] = (async () => {
    try { const body = bodyFromGLTF({ THREE }, await (await getTexLoader()).parseAsync(await glbBuf(file), ''));
      if (!body.map || !body.map.image) return false; TEX_BODIES[kind] = body; if (window.__bodies) window.__bodies.push(kind); return true;
    } catch (e) { delete texPending[kind]; return false; }
  })());
}
async function loadBodies(app) {
  // a phone that had to drop to the lowest picture quality last time keeps the lighter procedural bodies
  if (!GLB_KINDS.length) return 0; // painted bodies always load (one by one below, to stay light)
  const { GLTFLoader, MeshoptDecoder } = GLTF_VENDOR;
  try { await MeshoptDecoder.ready; } catch (e) { return 0; }
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const getBuf = glbBuf;
  let n = 0;
  // painted characters made from the user's pictures: keep their uv and texture (general for every textured file)
  for (const [kind, file] of Object.entries(TEX_KINDS).filter(([kind, file]) => MODELS[kind] && GLB_KINDS.includes(file) && !TEX_LATER.has(kind))) {
    try {
      const body = bodyFromGLTF({ THREE }, await loader.parseAsync(await getBuf(file), ''));
      if (!body.map || !body.map.image) continue; // the picture could not be opened here: keep the procedural body
      TEX_BODIES[kind] = body; n++;
      if (app) app.refreshModels(); // show each painted body as soon as it is ready
    } catch (e) { /* keep the procedural body */ }
  }
  await Promise.all(GLB_KINDS.filter(k => MODELS[k]).map(async k => {
    try {
      const gltf = await loader.parseAsync(await getBuf(k), '');
      gltf.scene.updateMatrixWorld(true);
      let sm = null; gltf.scene.traverse(o => { if (o.isSkinnedMesh && !sm) sm = o; }); if (!sm) return;
      const g = sm.geometry, pos = g.attributes.position, nor = g.attributes.normal, col = g.attributes.color, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, cnt = pos.count;
      // bake the quantization transform into model-space positions, and map the file's joints to the game's bones by name
      // at rest, (bone world matrix x inverse bind matrix) is the same for every joint: it is the transform that turns the
      // stored (quantized) positions back into model space, whether the file keeps it on the node or in the bind matrices
      const sk = sm.skeleton, M = new THREE.Matrix4().multiplyMatrices(sk.bones[0].matrixWorld, sk.boneInverses[0]).multiply(sm.bindMatrix);
      const rootInv = new THREE.Matrix4().copy(gltf.scene.matrixWorld).invert(); M.premultiply(rootInv);
      const nm = new THREE.Matrix3().getNormalMatrix(M), v = new THREE.Vector3();
      const P = new Float32Array(cnt * 3), N = new Float32Array(cnt * 3), C = new Float32Array(cnt * 3), J = new Uint16Array(cnt * 4), W = new Float32Array(cnt * 4);
      const map = sm.skeleton.bones.map(b => Math.max(0, BI[b.name] ?? 0));
      for (let i = 0; i < cnt; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(M); P.set([v.x, v.y, v.z], i * 3);
        v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); N.set([v.x, v.y, v.z], i * 3);
        if (col) C.set([col.getX(i), col.getY(i), col.getZ(i)], i * 3); else C.fill(1, i * 3, i * 3 + 3);
        let ws = 0; for (let k2 = 0; k2 < 4; k2++) { J[i * 4 + k2] = map[si.getComponent(i, k2)] || 0; W[i * 4 + k2] = sw.getComponent(i, k2); ws += W[i * 4 + k2]; }
        if (ws > 0) for (let k2 = 0; k2 < 4; k2++) W[i * 4 + k2] /= ws;
      }
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', new THREE.BufferAttribute(P, 3)); ng.setAttribute('normal', new THREE.BufferAttribute(N, 3)); ng.setAttribute('color', new THREE.BufferAttribute(C, 3));
      ng.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(J, 4)); ng.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
      if (g.index) ng.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1));
      ng.computeBoundingSphere(); ng.userData.shared = true;
      GLB_BODIES[k] = ng; n++;
    } catch (e) { /* keep the procedural body */ }
  }));
  if (n && app) app.refreshModels();
  window.__bodies = Object.keys(TEX_BODIES); // for the test harness (boss bodies are added when read)
  return n;
}

// ---------- boot ----------
try {
  const app = window.__app = new App(); window.__accounts = Accounts; window.__sound = Sound; window.__kit = HeroKit;
  const h = window.claude?.hot;
  let booted = false; const go = d => { if (booted) return; booted = true; app.restore(d || {}); };
  if (h && h.ready) { h.ready(go); setTimeout(() => go(h.data ?? {}), 2500); } else go(h?.data ?? {});
  setTimeout(() => loadBodies(app).then(() => app.pwa.keepFiles()), 50);
} catch (err) {
  const b = document.getElementById('boot');
  b.classList.remove('hide');
  b.innerHTML = 'ゲームを起動できませんでした<small>この端末のブラウザでは3D表示が使えないようです（' + String(err && err.message || err).replace(/[<>&]/g, '') + '）</small>';
  console.error(err);
}
