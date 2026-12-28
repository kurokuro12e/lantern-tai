// ===== link-only version: the same room interface over WebRTC (PeerJS) =====
// Used only by the self-hosted build, where pages may reach the public PeerJS
// signalling server. The host takes the id "lantern-tai-<code>", the friend connects to it.
const STANDALONE = false;
class PeerRoom {
  constructor(PeerCls) { this.Peer = PeerCls; }
  join(name, role) {
    const Peer = this.Peer;
    return new Promise((resolve, reject) => {
      const id = 'lantern-tai-' + name.replace(/[^a-z0-9-]/g, '');
      const subs = new Set(); let mine = Object.freeze({}), theirs = null, conn = null, closed = false, retry = null;
      const notify = () => { for (const fn of subs) setTimeout(() => { try { fn({}); } catch (e) {} }, 0); };
      const send = () => { if (conn && conn.open) { try { conn.send({ t: 'p', d: mine }); } catch (e) {} } };
      const attach = c => {
        if (conn && conn.open && c !== conn) { try { c.close(); } catch (e) {} return; } // one friend per room
        conn = c;
        c.on('open', () => { send(); notify(); });
        c.on('data', m => { if (m && m.t === 'p' && m.d && typeof m.d === 'object') { theirs = Object.freeze(m.d); notify(); } });
        c.on('close', () => { if (conn === c) { conn = null; theirs = null; notify(); if (role === 'guest' && !closed) schedule(); } });
        c.on('error', () => {});
      };
      const peer = role === 'host' ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
      const connect = () => { if (closed || (conn && conn.open)) return; try { attach(peer.connect(id, { reliable: true, serialization: 'json' })); } catch (e) { schedule(); } };
      const schedule = () => { clearTimeout(retry); retry = setTimeout(connect, 2500); };
      let opened = false;
      peer.on('open', () => {
        opened = true;
        if (role === 'guest') connect();
        resolve({
          name,
          presence(patch) { const m = Object.assign({}, mine); for (const k in patch) { if (patch[k] === null) delete m[k]; else m[k] = patch[k]; } mine = Object.freeze(m); send(); return Promise.resolve(); },
          peers() {
            const out = [{ peer: 'me', isMe: true, sameTab: true, kind: 'viewer', guest: false, by: null, presence: mine, updatedAt: Date.now() }];
            if (conn && conn.open && theirs) out.push({ peer: 'friend', isMe: false, sameTab: false, kind: 'viewer', guest: false, by: null, presence: theirs, updatedAt: Date.now() });
            return out;
          },
          onPeers(fn) { subs.add(fn); return () => subs.delete(fn); },
          connected() { return !peer.disconnected; },
          leave() { closed = true; clearTimeout(retry); try { conn && conn.close(); } catch (e) {} try { peer.destroy(); } catch (e) {} subs.clear(); return Promise.resolve(); },
        });
      });
      if (role === 'host') peer.on('connection', attach);
      peer.on('error', err => {
        const type = err && err.type;
        if (!opened) { try { peer.destroy(); } catch (e) {} reject({ code: type === 'unavailable-id' ? 'code_in_use' : 'network' }); return; }
        if (type === 'peer-unavailable' && role === 'guest') schedule();
      });
      peer.on('disconnected', () => { if (!closed) { try { peer.reconnect(); } catch (e) {} } });
    });
  }
}
// ===== two-phone lobby and connection (browser only) =====
const STAMPS = [['thanks', 'ありがとう'], ['help', 'たすけて'], ['special', '奥義いくよ'], ['come', 'こっち来て']];
class Online {
  constructor(app) {
    this.app = app; this.room = null; this.named = null; this.role = null; this.code = '';
    this.hero = app.party[0] || 'akari'; this.diff = 'normal'; this.boss = app.boss || 'kurayami'; this.mission = app.mission || null; this.ai = []; this.cnt = { s: 0, p: 0, r: 0, w: 0, wt: 0 };
    this.lastSend = 0; this.lastIn = 0; this.lastHostPresence = null; this.hostSeenAt = 0; this.guestSeenAt = 0; this.gid = 0; this.guestKind = null;
    this.readyFlag = false; this.want = null; this.againWish = false; this.lobbyWish = false;
    this.stampN = 0; this.stampId = ''; this.seenStampN = 0; this.netText = ''; this.hostLostAt = 0; this.hostLostShown = false;
    this.ready = (async () => {
      try {
        if (STANDALONE) this.room = window.Peer ? new PeerRoom(window.Peer) : null;
        else this.room = window.claude && window.claude.use ? await window.claude.use('room') : null;
      } catch (e) { this.room = null; }
      return this.room;
    })();
    this.bind();
  }
  get active() { return !!this.named; }
  bind() {
    const tap = (id, fn) => $(id).addEventListener('click', e => { Sound.resume(); Sound.play('ui'); fn(e); });
    tap('onHost', () => this.host());
    tap('onJoin', () => this.join($('onCode').value));
    $('onCode').addEventListener('keydown', e => { if (e.key === 'Enter') this.join($('onCode').value); });
    tap('onGo', () => this.startHostGame());
    tap('onLeave', () => this.leave());
    tap('onClose', () => { $('online').classList.add('hide'); this.app.lobbyFocus = null; });
    tap('onClose2', () => { $('online').classList.add('hide'); this.app.lobbyFocus = null; });
    tap('onShare', () => this.shareLink());
    tap('onBoss', () => this.app.ui.openBoss('online'));
    tap('onReady', () => this.setReady(!this.readyFlag));
    tap('onAdopt', () => this.adoptProposal());
    tap('onUpdate', () => { if (this.app.pwa && this.app.pwa.newer) this.app.pwa.update(); else location.reload(); });
    tap('onLast', async () => { const m = this.lastMate(); if (!m) return; this.msg(m.name + ' を招待しています…');
      const err = await this.app.friends.inviteFriend(m.code); this.msg(err || (m.name + ' に招待を送りました。参加を待っています。')); if (!err && this.named) this.showLobby(); });
    $('onDiff').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui');
      if (this.role === 'guest') this.propose({ diff: b.dataset.d }); else { this.diff = b.dataset.d; this.readyFlag = false; this.renderLobby(); this.sendLobby(); } }));
  }
  open() {
    $('online').classList.remove('hide');
    if (this.named) this.showLobby(); else this.showStart();
    this.ready.then(r => { if (!r && !this.named) this.msg(STANDALONE ? '通信の部品を読みこめませんでした。電波のよい所でページを開き直してください。' : 'このページでは2台プレイの接続が使えません。共有されたページを、Claudeにログインした状態で開いてください。'); });
  }
  msg(t) { $('onMsg').textContent = t || ''; }
  lastMate() { const m = store.get('lastmate', null); return m && /^[A-Z2-9]{6}$/.test(m.code || '') && this.app.friends && this.app.friends.available() ? m : null; }
  showStart() { $('onStart').classList.remove('hide'); $('onLobby').classList.add('hide'); $('online').classList.remove('lobby'); this.app.lobbyFocus = null;
    const m = this.lastMate(), b = $('onLast'); if (b) { b.classList.toggle('hide', !m); if (m) b.textContent = '前回の' + (cleanName(m.name) || 'なかま') + 'を招待'; } }
  showLobby() { $('onStart').classList.add('hide'); $('onLobby').classList.remove('hide'); $('online').classList.add('lobby'); this.preview(); this.renderLobby(); }
  preview() { // show the chosen character in 3D beside the lobby panel
    if (this.app.mode !== 'title') return;
    this.app.lobbyFocus = this.hero; this.app.focusHero(this.hero, true);
  }
  async enter(code, role) {
    const room = await this.ready;
    if (!room) { this.msg('接続できませんでした。ページを開き直してみてください。'); return false; }
    try { this.named = await room.join('lantern-' + code, role); }
    catch (e) {
      const c = String(e && e.code || 'error').replace(/[^a-z_]/g, '');
      this.msg(c === 'code_in_use' ? 'そのコードは使われていました。もう一度「ルームを作る」を押してください。' : c === 'network' ? 'つなぎ役のサーバーに届きませんでした。電波のよい所で、少し待ってためしてください。' : 'ルームに入れませんでした（' + c + '）。少し待ってもう一度ためしてください。');
      return false;
    }
    this.role = role; this.code = code; this.hostSeenAt = this.guestSeenAt = performance.now();
    this.readyFlag = false; this.want = null; this.againWish = false; this.lobbyWish = false; this.seenStampN = 0; this.hostLostAt = 0; this.hostLostShown = false;
    this.unsub = this.named.onPeers(() => this.onPeers());
    this.sendLobby();
    this.showLobby();
    return true;
  }
  async host() {
    this.msg('ルームを作っています…');
    const code = String(1000 + Math.floor(Math.random() * 9000));
    await this.enter(code, 'host');
  }
  async join(raw) {
    const code = String(raw || '').replace(/\D/g, '').slice(0, 4);
    if (code.length !== 4) { this.msg('4けたの数字を入れてください。'); return; }
    this.msg('参加しています…');
    await this.enter(code, 'guest');
  }
  async leave() {
    const n = this.named; this.named = null; this.role = null;
    try { this.unsub && this.unsub(); } catch (e) {}
    try { n && await n.leave(); } catch (e) {}
    if (this.app.mode === 'mirror' || (this.app.mode === 'play' && this.app.game.netLog)) { this.app.game.disableNet && this.app.game.disableNet(); this.app.toTitle(); }
    this.setNetText(''); this.app.ui.showStamps(false);
    this.showStart(); this.msg('');
  }
  // ---------- presence ----------
  buildNo() { return typeof BUILD !== 'undefined' ? BUILD : ''; }
  commonPresence() {
    return { ready: this.readyFlag, build: this.buildNo(), ag: this.againWish, lb: this.lobbyWish,
      stmp: this.stampN ? { n: this.stampN, id: this.stampId } : null,
      fc: this.app.friends && this.app.friends.available() ? this.app.friends.myCode() : '' };
  }
  sendLobby() {
    if (!this.named) return;
    const gear = this.app.ui.gearFor()[this.hero] || [];
    const nm = (Accounts.current() || {}).name || '';
    const p = this.role === 'host'
      ? Object.assign({ r: 'host', st: 'lobby', hero: this.hero, lv: levelOf(this.hero).lv, diff: this.diff, boss: this.boss, mi: this.mission, ai: this.aiPicks(), nm, s: null }, this.commonPresence())
      : Object.assign({ r: 'guest', hero: this.hero, gear, lv: levelOf(this.hero).lv, nm, in: null, want: this.want }, this.commonPresence());
    this.named.presence(p).catch(() => {});
  }
  sendCommon() { if (this.named) this.named.presence(this.commonPresence()).catch(() => {}); }
  setReady(v) { this.readyFlag = !!v; this.sendLobby(); this.renderLobby(); }
  propose(patch) { this.want = Object.assign({}, this.want || { boss: this.boss, mi: this.mission, diff: this.diff }, patch); this.readyFlag = false; this.sendLobby(); this.renderLobby(); }
  proposal() { const g = this.role === 'host' ? this.guestPeer() : null, w = g && g.presence.want;
    if (!w || typeof w !== 'object') return null;
    const boss = BOSSES[w.boss] ? w.boss : this.boss, mi = MISSIONS[w.mi] ? w.mi : null, diff = ['hard', 'oni'].includes(w.diff) ? w.diff : 'normal';
    return (boss === this.boss && mi === this.mission && diff === this.diff) ? null : { boss, mi, diff }; }
  adoptProposal() { const p = this.proposal(); if (!p) return; this.boss = p.boss; this.mission = p.mi; this.diff = p.diff; this.readyFlag = false; this.sendLobby(); this.renderLobby(); }
  sendStamp(id) { if (!this.named || !STAMPS.some(s => s[0] === id)) return; this.stampId = id; this.stampN++; this.sendCommon();
    const label = STAMPS.find(s => s[0] === id)[1]; this.app.ui.banner('あなた：' + label, 'small'); }
  checkStamp(other) {
    const s = other && other.presence && other.presence.stmp;
    if (!s || !(s.n > this.seenStampN)) return;
    this.seenStampN = s.n;
    const found = STAMPS.find(x => x[0] === s.id); if (!found) return;
    const who = cleanName(other.presence.nm) || 'なかま';
    this.app.ui.banner(who + '：' + found[1], 'small'); Sound.play('ui');
  }
  toggleWish(kind) {
    if (kind === 'again') { this.againWish = !this.againWish; if (this.againWish) this.lobbyWish = false; }
    else { this.lobbyWish = !this.lobbyWish; if (this.lobbyWish) this.againWish = false; }
    this.sendCommon(); this.app.ui.renderResultWish();
  }
  rememberMate(other) {
    const fc = other && other.presence && other.presence.fc;
    if (/^[A-Z2-9]{6}$/.test(fc || '') && this.app.friends && fc !== this.app.friends.myCode())
      store.set('lastmate', { code: fc, name: cleanName(other.presence.nm) || 'なかま' });
  }
  setNetText(t) { if (t === this.netText) return; this.netText = t; const el = $('netStat'); if (el) { el.textContent = t; el.classList.toggle('hide', !t); } }
  // the two AI allies the host picks: never the host's or the friend's own character, filled in if left empty
  aiPicks(mate) {
    mate = mate || (this.guestPeer() && this.guestPeer().presence.hero);
    const out = this.ai.filter(k => HEROES[k] && k !== this.hero && k !== mate).slice(0, 2);
    for (const k of [...this.app.party, ...HERO_ORDER]) if (out.length < 2 && !out.includes(k) && k !== this.hero && k !== mate) out.push(k);
    return out;
  }
  others() { return this.named ? this.named.peers().filter(p => !p.sameTab && p.kind === 'viewer') : []; }
  hostPeer() { return this.others().find(p => p.presence && p.presence.r === 'host'); }
  guestPeer() { return this.others().find(p => p.presence && p.presence.r === 'guest'); }
  onPeers() {
    const other = this.role === 'host' ? this.guestPeer() : this.hostPeer();
    this.checkStamp(other); this.rememberMate(other);
    if (!$('online').classList.contains('hide')) this.renderLobby();
    if (this.role === 'host') this.app.ui.renderResultWish();
  }
  inviteUrl() { return location.origin + location.pathname + '?room=' + this.code; }
  shareLink() {
    const url = this.inviteUrl();
    const done = t => { $('onShareMsg').textContent = t; };
    if (navigator.share) navigator.share({ title: 'ランタン隊', text: `ランタン隊でいっしょに遊ぼう（ルームコード ${this.code}）`, url }).then(() => done('送りました'), () => {});
    else if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => done('リンクをコピーしました'), () => done(url));
    else done(url);
  }
  renderLobby() {
    if (!this.named) return;
    $('onCodeShow').textContent = this.code;
    $('onShare').classList.toggle('hide', !(STANDALONE && this.role === 'host'));
    const other = this.role === 'host' ? this.guestPeer() : this.hostPeer();
    // invite QR: the friend just points their camera at this screen
    const qrEl = $('onQr'), showQr = STANDALONE && this.role === 'host' && !other && typeof qrcode !== 'undefined';
    qrEl.classList.toggle('hide', !showQr);
    if (showQr && this.qrFor !== this.code) {
      this.qrFor = this.code;
      try { const qr = qrcode(0, 'M'); qr.addData(this.inviteUrl()); qr.make();
        qrEl.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true }) + '<p>友だちのスマホのカメラで読み取ると、そのまま参加できます。</p>';
      } catch (e) { qrEl.classList.add('hide'); }
    }
    $('onConn').textContent = other ? '● つながっています' : (this.role === 'host' ? '○ なかまの参加を待っています' : '○ ホストを探しています');
    const oh = other && HEROES[other.presence.hero] ? HEROES[other.presence.hero].name : null;
    const mate = other && HEROES[other.presence.hero] ? other.presence.hero : null;
    const memo = (k, who, lv) => { const h = HEROES[k], [seal, rc] = ROLE_SEAL[h.role];
      const src = this.app.pv.thumb(k); return `${src ? `<img class="mf" alt="" style="--c:${h.color}" src="${src}">` : `<span class="rseal" style="--rc:${rc}">${seal}</span>`}<div><small>${who}</small><b>${h.name}</b> Lv${lv}</div>`; };
    const myName = esc((Accounts.current() || {}).name || 'あなた'), otherName = other ? esc(cleanName(other.presence.nm) || (this.role === 'host' ? 'なかま' : 'ホスト')) : '';
    const aiNow = this.role === 'host' ? this.aiPicks(mate) : (other && Array.isArray(other.presence.ai) ? other.presence.ai.filter(k => HEROES[k]).slice(0, 2) : []);
    $('onMembers').innerHTML = `<div class="mem you">${memo(this.hero, myName + (this.readyFlag ? '・準備OK' : ''), levelOf(this.hero).lv)}</div>` +
      `<div class="mem">${mate ? memo(mate, otherName + (other.presence.ready ? '・準備OK' : ''), clamp(other.presence.lv | 0 || 1, 1, MAX_LV)) : other ? `${otherName}: えらび中` : (this.role === 'host' ? 'なかまの参加を待っています…' : 'ホストを探しています…')}</div>` +
      aiNow.map((k, i) => `<button class="mem ai" data-ai="1" ${this.role === 'host' ? '' : 'disabled'}>${memo(k, 'AI' + (i + 1), levelOf(k).lv)}${this.role === 'host' ? '<i>変える</i>' : ''}</button>`).join('');
    $('onMembers').querySelectorAll('[data-ai]').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); this.aiOpen = !this.aiOpen; this.renderLobby(); }));
    const bk = this.role === 'host' ? this.boss : (other && BOSSES[other.presence.boss] ? other.presence.boss : null);
    const shownMi = this.role === 'guest' && this.want ? this.want.mi : this.role === 'guest' && other ? other.presence.mi : this.mission;
    const shownBoss = this.role === 'guest' && this.want ? this.want.boss : bk || this.boss;
    $('onBoss').innerHTML = (this.role === 'guest' ? '提案：' : '') + this.app.ui.bossLabel(shownMi ? 'm:' + shownMi : shownBoss, this.role === 'guest' ? ((this.want && this.want.diff) || (other && other.presence.diff) || 'normal') : this.diff);
    const ai = this.role === 'host' ? this.aiPicks(mate) : (other && Array.isArray(other.presence.ai) ? other.presence.ai.filter(k => HEROES[k]).slice(0, 2) : []);
    $('onAiHead').textContent = 'AIの仲間をえらぶ（2人まで・タップで入れかえ）';
    $('onAiHead').classList.toggle('hide', !(this.aiOpen && this.role === 'host')); $('onAi').classList.toggle('hide', !(this.aiOpen && this.role === 'host'));
    $('onAi').innerHTML = HERO_ORDER.map(k => { const h = HEROES[k], [seal, rc] = ROLE_SEAL[h.role], used = k === this.hero || k === mate, on = ai.includes(k);
      return `<button class="aichip ${on ? 'on' : ''}" data-k="${k}" style="--rc:${rc}" ${used || this.role !== 'host' ? 'disabled' : ''}><span class="rs">${seal}</span>${h.name}${used ? '<small>' + (k === this.hero ? 'あなた' : 'なかま') + '</small>' : ''}</button>`; }).join('');
    if (this.role === 'host') $('onAi').querySelectorAll('.aichip:not([disabled])').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); const k = b.dataset.k;
      let cur = this.aiPicks(mate); if (cur.includes(k)) cur = cur.filter(x => x !== k); else cur = [cur[1], k].filter(Boolean);
      this.ai = cur; this.readyFlag = false; this.renderLobby(); this.sendLobby(); }));
    $('onHeroes').innerHTML = HERO_ORDER.map(k => { const h = HEROES[k], [seal, rc] = ROLE_SEAL[h.role];
      return `<button class="card ${k === this.hero ? 'on focus' : ''}" data-k="${k}" style="--c:${h.color};--rc:${rc}">${this.app.ui.thumbImg(k)}<span class="rs">${seal}</span><span class="lv">Lv${levelOf(k).lv}</span><b>${h.name}</b>${k === mate ? '<span class="ord on">なかま</span>' : ''}</button>`; }).join('');
    $('onHeroes').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); if (this.hero !== b.dataset.k) this.readyFlag = false; this.hero = b.dataset.k; this.preview(); this.renderLobby(); this.sendLobby(); }));
    this.app.ui.renderInfo(this.hero, 'onInfo');
    $('onMate').innerHTML = '';
    $('onMateHead').classList.add('hide');
    $('onHostOnly').classList.remove('hide');
    const shownDiff = this.role === 'guest' ? ((this.want && this.want.diff) || (other && other.presence.diff) || 'normal') : this.diff;
    $('onDiff').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.d === shownDiff);
      if (b.dataset.d === 'oni') { const un = this.app.ui.oniUnlocked(shownMi ? 'm:' + shownMi : shownBoss); b.disabled = !un; b.textContent = un ? '鬼むずかしい' : '鬼（難しいクリアで解放）'; } });
    const prop = this.proposal();
    $('onAdopt').classList.toggle('hide', !prop);
    const myBuild = this.buildNo(), otherBuild = other && other.presence.build;
    const versionDiff = !!(myBuild && otherBuild && myBuild !== otherBuild);
    $('onUpdate').classList.toggle('hide', !versionDiff);
    const readyBtn = $('onReady');
    readyBtn.classList.toggle('on', this.readyFlag);
    readyBtn.textContent = this.readyFlag ? '準備OK！' : '準備OK';
    const go = $('onGo'); go.classList.toggle('hide', this.role !== 'host');
    const bothReady = this.readyFlag && !!(other && other.presence.ready);
    let status = '';
    if (this.role === 'host') {
      if (!other) status = '友だちのスマホでQRコードを読み取るか、招待リンクを開くか、このコードを入れてもらってください。';
      else if (other.presence.hero === this.hero) status = 'なかまと同じキャラです。どちらかが別のキャラをえらんでください。';
      else if (prop) status = `なかまの提案: ${prop.mi ? 'ミッション「' + MISSIONS[prop.mi].name + '」' : '相手は' + ENEMIES[prop.boss].name}・${prop.diff === 'oni' ? '鬼むずかしい' : prop.diff === 'hard' ? 'むずかしい' : 'ふつう'}。「提案を採用する」で変えられます。`;
      else if (!bothReady) status = 'キャラと相手を決めたら、2人とも「準備OK」を押してください。';
      else status = `2人とも準備OK。${this.mission ? 'ミッション「' + MISSIONS[this.mission].name + '」' : '相手は' + ENEMIES[this.boss].name}。残り2人はAIの仲間になります。`;
      go.disabled = !other || other.presence.hero === this.hero || !HEROES[other.presence.hero] || !bothReady;
    } else {
      const hp = other && other.presence;
      status = !other ? 'コードが合っているか確認してください。ホストがルームを作ると表示されます。' : hp.hero === this.hero ? 'ホストと同じキャラです。別のキャラをえらんでください。' :
        this.want ? '提案をホストに送りました。決めるのはホストです。キャラが決まったら「準備OK」を押してください。' :
        `相手や難易度は下から提案できます。キャラが決まったら「準備OK」を押してください（相手: ${bk ? ENEMIES[bk].name : '未定'}・${hp.diff === 'oni' ? '鬼むずかしい' : hp.diff === 'hard' ? 'むずかしい' : 'ふつう'}）`;
    }
    if (versionDiff) status += ' 2台でゲームの版が違います。古いほうを更新すると安定します。';
    $('onStatus').textContent = status;
  }
  // ---------- host: start and run ----------
  startHostGame() {
    const g = this.guestPeer(); if (!g) return;
    const gh = g.presence.hero; if (!HEROES[gh] || gh === this.hero) return;
    const gearIn = Array.isArray(g.presence.gear) ? g.presence.gear.filter(id => GEAR[id]).slice(0, 2) : [];
    const party = [this.hero, gh, ...this.aiPicks(gh)];
    for (const k of HERO_ORDER) if (party.length < 4 && !party.includes(k)) party.push(k);
    const gear = this.app.ui.gearFor(); gear[gh] = gearIn;
    const levels = levelsMap(); levels[gh] = clamp(g.presence.lv | 0 || 1, 1, MAX_LV);
    this.guestKind = gh; this.gid = (this.gid + 1) % 1000000 || 1; this.app.game._remoteLast = null;
    $('online').classList.add('hide'); $('online').classList.remove('lobby'); this.app.lobbyFocus = null;
    const names = [cleanName((Accounts.current() || {}).name) || 'ホスト', cleanName(g.presence.nm) || 'なかま'];
    this.rememberMate(g); this.readyFlag = false; this.againWish = false; this.lobbyWish = false;
    this.app.beginPlay({ party, leader: this.hero, diff: this.diff, gear, guestHero: gh, levels, boss: this.boss, mission: this.mission, names });
    this.app.game.enableNet();
    this.app.ui.showStamps(true); this.setNetText('● つながっています');
    this.guestSeenAt = performance.now();
  }
  hostTick(now) {
    const game = this.app.game; if (!this.named || this.role !== 'host' || !game.netLog) return;
    const gp = this.guestPeer();
    this.checkStamp(gp);
    this.setNetText(gp ? '● つながっています' : '○ なかま待ち（AIが代わりに戦っています）');
    if (gp) {
      this.guestSeenAt = now;
      if (game.state === 'play') {
        // friend came back after a drop: hand their hero back to them
        if (!game.players[1] && gp.presence.hero === this.guestKind) { const h = game.heroes.find(x => x.kind === this.guestKind && x.active && !game.players.includes(x)); if (h) { h.ai = null; h.isPlayer = true; h.slot = 1; h.remote = true; game.players[1] = h; game._remoteLast = null; game.banner('なかまがもどってきた！', 'small'); this.app.ui.markPlayers(game); } }
        const inp = gp.presence.in;
        if (inp && typeof inp === 'object' && !game._remoteLast) game.applyRemoteInput(inp);
        else if (inp && typeof inp === 'object') {
          if (inp.wt && game.players[1] && (inp.w | 0) > ((game._remoteLast && game._remoteLast.w) || 0)) { const h = game.heroes.find(x => x.id === inp.wt); if (h && game.swapTo(h, 1)) { game._remoteLast.w = inp.w | 0; } }
          game.applyRemoteInput(inp);
        }
      }
    } else if (game.players[1] && now - this.guestSeenAt > 4000 && game.state === 'play') {
      const a = game.players[1]; a.isPlayer = false; a.remote = false; a.slot = -1; a.ai = new HeroAI(a); game.players[1] = null;
      game.banner('なかまの接続が切れました。AIが代わりに戦います', 'warn'); this.app.ui.markPlayers(game);
    }
    if (now - this.lastSend > 80) {
      this.lastSend = now;
      const s = game.snapshot(this.gid);
      this.named.presence(Object.assign({ r: 'host', st: game.state === 'play' ? 'play' : 'result', hero: this.hero, diff: this.diff, s }, this.commonPresence())).catch(() => {});
    }
  }
  backToLobby() { // host after a result: the same pair and party stay together
    this.readyFlag = false; this.againWish = false; this.lobbyWish = false;
    this.app.game.disableNet(); this.app.toTitle(); this.setNetText(''); this.app.ui.showStamps(false); this.sendLobby(); this.open();
  }
  // ---------- guest: follow and send input ----------
  guestTick(now) {
    if (!this.named || this.role !== 'guest') return;
    const hp = this.hostPeer();
    this.checkStamp(hp);
    if (hp) {
      if (this.hostLostAt && this.app.mode === 'mirror') this.app.ui.banner('ホストともどってきました！', 'small');
      this.hostLostAt = 0; this.hostLostShown = false;
      this.hostSeenAt = now;
      this.setNetText(this.app.mode === 'mirror' ? '● つながっています' : '');
      const pr = hp.presence;
      if (pr !== this.lastHostPresence) {
        this.lastHostPresence = pr;
        if ((pr.st === 'play' || pr.st === 'result') && pr.s && typeof pr.s === 'object') {
          if (this.app.mode !== 'mirror') this.app.beginMirror(); // a guest who reconnects at the result still receives it (rewards are given once)
          const m = this.app.game;
          const newGame = pr.s.g !== m.gid;
          m.apply(pr.s, now);
          if (newGame) { this.readyFlag = false; this.againWish = false; this.lobbyWish = false; this.rememberMate(hp);
            this.app.ui.setupHUD(m); this.app.ui.show('play'); this.app.ui.showStamps(true); $('result').classList.add('hide'); $('online').classList.add('hide'); }
        } else if (pr.st === 'lobby' && this.app.mode === 'mirror') { this.readyFlag = false; this.againWish = false; this.lobbyWish = false;
          this.app.toTitle(); this.setNetText(''); this.app.ui.showStamps(false); this.sendLobby(); this.open(); }
        else if (!$('online').classList.contains('hide')) this.renderLobby();
      }
    } else if (this.app.mode === 'mirror') {
      // do not throw the guest out at once: wait for the host to come back
      if (!this.hostLostAt) this.hostLostAt = now;
      const left = Math.max(0, Math.ceil((30000 - (now - this.hostLostAt)) / 1000));
      this.setNetText('○ ホストの再接続を待っています（あと' + left + '秒）');
      if (!this.hostLostShown) { this.hostLostShown = true; this.app.ui.banner('ホストとの接続が切れました。再接続を待っています', 'warn'); }
      if (now - this.hostLostAt > 30000) {
        this.hostLostAt = 0; this.app.ui.banner('ホストとつながりませんでした', 'warn');
        this.app.toTitle(); this.setNetText(''); this.app.ui.showStamps(false); this.open();
      }
    }
    if (this.app.mode === 'mirror' && now - this.lastIn > 60) {
      this.lastIn = now;
      const p = this.app.game.player, c = this.cnt;
      if (p) {
        if (p.input.taps) { c.v = (c.v || 0) + Math.min(6, p.input.taps); p.input.taps = 0; }
        if (p.input.skill) { c.s++; p.input.skill = false; } if (p.input.special) { c.p++; p.input.special = false; } if (p.input.roll) { c.r++; p.input.roll = false; }
        this.named.presence(Object.assign({ in: { mx: Math.round(p.input.mx * 100) / 100, mz: Math.round(p.input.mz * 100) / 100, a: p.input.attack ? 1 : 0, d: p.input.dash ? 1 : 0, s: c.s, p: c.p, r: c.r, w: c.w, wt: c.wt, v: c.v || 0 } }, this.commonPresence())).catch(() => {});
      }
    }
  }
  requestSwap(target) { this.cnt.w++; this.cnt.wt = target ? target.netId || 0 : 0; }
}
// a friend's swap request goes to the host
MirrorGame.prototype.swapNext = function () { const o = this.ui && this.ui.app.online; if (o) o.requestSwap(null); return true; };
MirrorGame.prototype.swapTo = function (h) { const o = this.ui && this.ui.app.online; if (o && h && h !== this.player) o.requestSwap(h); return true; };

// ===== friends (link-only version): a fixed code per record, invites sent straight to a friend's open game =====
// Each open game listens on "lantern-tai-fr-<code>". A friend is "online" when that id answers.
// Nothing is stored on a server: the list lives in the record on this phone.
const FR_ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
class Friends {
  constructor(app) { this.app = app; this.peer = null; this.status = {}; this.code = null; this.invite = null; }
  available() { return STANDALONE && typeof window !== 'undefined' && !!window.Peer; }
  myCode() { let c = store.get('fcode', ''); if (!/^[A-Z2-9]{6}$/.test(c)) { c = ''; for (let i = 0; i < 6; i++) c += FR_ALPHA[Math.floor(Math.random() * FR_ALPHA.length)]; store.set('fcode', c); } return c; }
  list() { const l = store.get('friends', []); return Array.isArray(l) ? l.filter(f => f && /^[A-Z2-9]{6}$/.test(f.code)) : []; }
  myName() { return cleanName((Accounts.current() || {}).name) || 'プレイヤー'; }
  add(code, name, quiet) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z2-9]{6}$/.test(code)) return '6文字のフレンドコードを入れてください。';
    if (code === this.myCode()) return 'それはあなた自身のコードです。';
    const l = this.list(); const f = l.find(x => x.code === code);
    if (f) { if (name && cleanName(name)) { f.name = cleanName(name); store.set('friends', l); } return quiet ? '' : 'もうフレンドです。'; }
    if (l.length >= 30) return 'フレンドは30人までです。';
    l.push({ code, name: cleanName(name) || 'フレンド' + code.slice(0, 2) }); store.set('friends', l);
    if (!quiet) this.say(code, { t: 'hello' }); // let them add you back
    return '';
  }
  remove(code) { store.set('friends', this.list().filter(f => f.code !== code)); delete this.status[code]; }
  shareUrl() { return location.origin + location.pathname + '?friend=' + this.myCode() + '&n=' + encodeURIComponent(this.myName()); }
  // listen for pings, hellos and invites while the game is open
  listen() {
    if (!this.available()) return;
    const code = this.myCode(); if (this.peer && this.code === code) return;
    this.stop(); this.code = code;
    try { // the friend feature must never stop the game from starting
      const p = this.peer = new window.Peer('lantern-tai-fr-' + code, { debug: 0 });
      p.on('connection', c => { c.on('data', m => this.onMsg(c, m)); c.on('error', () => {}); });
      p.on('error', e => { if (e && e.type === 'unavailable-id') this.busy = true; });
      p.on('disconnected', () => { if (this.peer === p) { try { p.reconnect(); } catch (e) {} } });
    } catch (e) { this.peer = null; }
  }
  stop() { if (this.peer) { try { this.peer.destroy(); } catch (e) {} } this.peer = null; this.code = null; this.busy = false; }
  onMsg(c, m) {
    if (!m || typeof m !== 'object') return;
    const from = m.from && /^[A-Z2-9]{6}$/.test(m.from.code) ? { code: m.from.code, name: cleanName(m.from.name) || 'フレンド' } : null;
    if (m.t === 'ping') { try { c.send({ t: 'pong', name: this.myName(), playing: this.app.mode === 'play' || this.app.mode === 'mirror' }); } catch (e) {} return; }
    if (!from) return;
    if (m.t === 'hello') { const known = this.list().some(f => f.code === from.code); this.add(from.code, from.name, true); if (!known) this.app.ui.banner(from.name + ' とフレンドになりました', 'small'); this.app.ui.renderFriends && this.app.ui.renderFriends(); }
    if (m.t === 'invite' && /^\d{4}$/.test(String(m.room))) {
      if (!this.list().some(f => f.code === from.code)) return; // only friends can invite
      this.invite = { from, room: String(m.room) }; this.app.ui.showInvite(this.invite);
    }
  }
  // open a short connection to a friend's game and send one message; resolves with their answer or null
  say(code, msg, timeout = 6000) {
    return new Promise(res => {
      if (!this.available()) { res(null); return; }
      let done = false, temp = null; const fin = v => { if (done) return; done = true; clearTimeout(tm); try { c && c.close(); } catch (e) {} if (temp) setTimeout(() => { try { temp.destroy(); } catch (e) {} }, 300); res(v); };
      const tm = setTimeout(() => fin(null), timeout);
      let c = null;
      const go = peer => { try { c = peer.connect('lantern-tai-fr-' + code, { reliable: true, serialization: 'json' }); } catch (e) { fin(null); return; }
        c.on('open', () => { try { c.send(Object.assign({ from: { code: this.myCode(), name: this.myName() } }, msg)); } catch (e) {} if (msg.t !== 'ping') setTimeout(() => fin(true), 400); });
        c.on('data', m => { if (m && m.t === 'pong') fin(m); });
        c.on('error', () => fin(null));
        peer.on('error', e => { if (e && (e.type === 'peer-unavailable')) fin(null); }); };
      try {
        if (this.peer && this.peer.open !== false && !this.busy) go(this.peer);
        else { temp = new window.Peer({ debug: 0 }); temp.on('open', () => go(temp)); temp.on('error', () => fin(null)); }
      } catch (e) { fin(null); }
    });
  }
  async check(code) { this.status[code] = 'checking'; const r = await this.say(code, { t: 'ping' }, 5000); this.status[code] = r ? (r.playing ? 'playing' : 'online') : 'offline';
    if (r && r.name) this.add(code, r.name, true); return this.status[code]; }
  checkAll() { return Promise.all(this.list().map(f => this.check(f.code))); }
  // make a room, then send its code to the friend's open game
  async inviteFriend(code) {
    const on = this.app.online;
    if (!on.named) { on.open(); await on.host(); }
    if (!on.named || on.role !== 'host') return 'ルームを作れませんでした。';
    const ok = await this.say(code, { t: 'invite', room: on.code });
    return ok ? '' : 'とどきませんでした。相手がランタン隊を開いているか確かめてください。';
  }
}
