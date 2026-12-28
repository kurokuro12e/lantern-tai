// ===== home-screen app: how to add it, moving the records into it, and staying up to date =====
// Only the self-hosted build can be added to a home screen; everything here stays off in the one-file page.
const BUILD = '', BUILD_AT = 0; // filled in by build.mjs
class HomeApp {
  constructor(app) {
    this.app = app; this.on = STANDALONE; this.newer = null; this.lastCheck = 0; this.hiddenAt = 0;
    if (!this.on) return;
    this.bind(); this.worker();
    $('appBtn').classList.toggle('hide', HomeApp.installed()); $('appBtn').parentNode.classList.toggle('six', !HomeApp.installed() && !$('fsBtn').classList.contains('hide'));
    // an app opened from the home screen can stay in memory for days, so it looks for an update whenever it comes back
    document.addEventListener('visibilitychange', () => { if (document.hidden) { this.hiddenAt = Date.now(); return; }
      this.fit(); this.check(Date.now() - this.hiddenAt > 20000); });
    for (const ev of ['orientationchange', 'pageshow']) addEventListener(ev, () => this.fit());
    if (window.visualViewport) window.visualViewport.addEventListener('resize', () => this.fit(true));
    this.w = innerWidth; this.h = innerHeight; addEventListener('resize', () => { this.w = innerWidth; this.h = innerHeight; });
  }
  static installed() {
    if (!STANDALONE) return false; if (navigator.standalone === true) return true;
    const mm = q => !!(window.matchMedia && window.matchMedia(q).matches);
    return mm('(display-mode: standalone)') || (mm('(display-mode: fullscreen)') && !document.fullscreenElement);
  }
  // iPhone and iPad (an iPad calls itself a Mac)
  static ios() { const n = navigator; return /iPhone|iPad|iPod/.test(n.userAgent || '') || (/Macintosh/.test(n.userAgent || '') && n.maxTouchPoints > 1); }
  // some iPhones report the old size for a moment after a turn or a return: look again and tell the game if it changed
  fit(once) { const go = () => { if (innerWidth !== this.w || innerHeight !== this.h) dispatchEvent(new Event('resize')); }; go(); if (!once) for (const t of [120, 500, 1200]) setTimeout(go, t); }

  // ---------- adding it to the home screen ----------
  bind() {
    const tap = (id, fn) => $(id).addEventListener('click', e => { Sound.resume(); Sound.play('ui'); fn(e); });
    tap('appBtn', () => this.openGet());
    tap('agClose', () => $('appGet').classList.add('hide'));
    tap('agCopy', () => this.copy());
    tap('agInst', () => { const b = window.__bip; if (!b) return; window.__bip = null; b.prompt(); b.userChoice.then(c => { if (c && c.outcome === 'accepted') $('appGet').classList.add('hide'); this.other(); }, () => this.other()); });
    addEventListener('lantern-bip', () => this.other());
    tap('mvPaste', () => this.paste());
    tap('mvRead', () => this.take($('mvCode').value));
    tap('mvSkip', () => { store.set('moved', 'skip'); $('move').classList.add('hide'); this.app.ui.openAcct(); });
    tap('updBtn', () => this.update());
  }
  openGet() {
    const ios = HomeApp.ios(); $('agIos').classList.toggle('hide', !ios); $('agOther').classList.toggle('hide', ios);
    $('agCode').classList.add('hide'); if (!ios) this.other(); $('appGet').classList.remove('hide');
  }
  other() { const can = !!window.__bip; $('agInstRow').classList.toggle('hide', !can);
    $('agOtherTx').textContent = can ? '下の「追加する」を押します。' : 'ブラウザのメニュー（︙）から「ホーム画面に追加」または「アプリをインストール」を選びます。'; }
  copy() {
    const say = t => { $('agMsg').textContent = t; };
    if (!Accounts.list().some(a => Accounts.hasProgress(a.id))) { say('この画面には、まだレベルや装備の記録がありません。いつも遊んでいる画面で開いて、そこで押してください。はじめて遊ぶときは、2へ進んでください。'); return; }
    const c = Accounts.exportAll(), n = Accounts.list().filter(a => Accounts.hasProgress(a.id)).length;
    const hand = () => { const t = $('agCode'); t.value = c; t.classList.remove('hide'); t.focus(); t.setSelectionRange(0, c.length); say('自動でコピーできませんでした。下の文字を長押しして、全部選んでコピーしてください。'); };
    if (!navigator.clipboard || !navigator.clipboard.writeText) { hand(); return; }
    navigator.clipboard.writeText(c).then(() => say(`${n > 1 ? n + '人分の' : ''}記録をコピーしました。アプリに貼りつけるまで、ほかのものをコピーしないでください。`), hand);
  }

  // ---------- the first start of the app: bring the records over ----------
  wantsMove() { return this.on && HomeApp.installed() && HomeApp.ios() && !store.get('moved', null) && !Accounts.list().some(a => Accounts.hasProgress(a.id)); }
  openMove() { $('mvHand').classList.add('hide'); $('move').classList.remove('hide'); }
  paste() {
    const hand = t => { $('mvMsg').textContent = t; $('mvHand').classList.remove('hide'); };
    if (!navigator.clipboard || !navigator.clipboard.readText) { hand('下のわくを長押しして「ペースト」を選び、「読みこむ」を押してください。'); return; }
    navigator.clipboard.readText().then(t => this.take(t), () => hand('貼りつけできませんでした。もう一度押すか、下のわくを長押しして「ペースト」を選び、「読みこむ」を押してください。'));
  }
  take(text) {
    const r = /LTN(ALL)?1:/.test(text || '') ? Accounts.importCode(text) : { err: 'コピーした記録が見つかりませんでした。いつものページで「アプリ化」の「記録をコピー」を押してから、もう一度押してください。' }; if (r.err) { $('mvMsg').textContent = r.err; $('mvHand').classList.remove('hide'); return; }
    this.moved(); $('move').classList.add('hide'); this.app.ui.openAcct(); $('acctMsg').textContent = '記録を引き継ぎました。名前をタップすると、続きから遊べます。';
  }
  moved() { store.set('moved', 1); const ui = this.app.ui; ui.cs = Object.assign({}, ui.cs, store.get('ctl', {})); ui.applyCtl(); this.app.setMuted(!!store.get('muted', false)); this.app.loadAccount(); }

  // ---------- updates and kept files ----------
  worker() {
    const sw = navigator.serviceWorker; if (!sw || !/^https?:$/.test(location.protocol)) return;
    sw.register('sw.js', { updateViaCache: 'none' }).then(r => { this.reg = r; }, () => {});
  }
  // the first visit reads its files before the worker is in charge: name them, so the second visit finds them kept
  keepFiles() {
    const sw = navigator.serviceWorker; if (!this.on || !sw || !sw.ready || !window.performance || !performance.getEntriesByType) return;
    sw.ready.then(r => { const send = () => { const l = performance.getEntriesByType('resource').map(e => e.name); r.active && r.active.postMessage({ keep: [...new Set(l)] }); }; send(); setTimeout(send, 15000); }, () => {});
  }
  idle() {
    if (this.app.mode !== 'title' || this.app.online.named) return false;
    for (const m of document.querySelectorAll('.modal:not(.hide)')) if (m.id !== 'acct' || this.app.ui.acctEdit || $('acctNew').value || !$('acctBk').classList.contains('hide') || $('acctMore').open) return false;
    return true;
  }
  // is there a newer version on the server? With auto, a page resting on the title screen simply opens it
  check(auto) {
    if (!this.on || !BUILD || this.checking) return; if (!auto && Date.now() - this.lastCheck < 60000) { this.mark(); return; }
    this.checking = true; this.lastCheck = Date.now();
    fetch('version.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(o => {
      if (o && typeof o.v === 'string' && o.v !== BUILD && o.t > BUILD_AT) { this.newer = o.v; let tried = null; try { tried = sessionStorage.getItem('lantern_upd'); } catch (e) {}
        if (auto && this.idle() && tried !== o.v) { this.update(); return; } }
      this.mark();
    }).catch(() => {}).then(() => { this.checking = false; });
  }
  mark() { $('updBtn').classList.toggle('hide', !this.newer); }
  // open the page again without a room code in the address, so an old room is not entered a second time
  update() { try { sessionStorage.setItem('lantern_upd', this.newer || ''); } catch (e) {} this.reg && this.reg.update().catch(() => {}); if (location.search || location.hash) location.replace(location.pathname); else location.reload(); }
}
