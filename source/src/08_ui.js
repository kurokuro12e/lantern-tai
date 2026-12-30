// ===== browser UI: HUD, touch controls, menus =====
const $ = id => document.getElementById(id);
// saves live on this device only. Progress (levels, gear, materials, team) is kept per account,
// so several people can share one phone; each phone in two-player keeps its own.
const ACCT_KEYS = ['mats', 'items', 'equip', 'party', 'xp', 'best', 'boss', 'fcode', 'friends', 'mission', 'claimed', 'lastmate', 'cleared'];
const SAVE_VER = 3;
const XP_CAP = 1200; // most one result can pay: beating the final boss on 鬼 (600 ふつう / 900 むずかしい / 1200 鬼)
const MOVE_SET = ['ctl', 'howto', 'muted']; // settings that go along when the records move to the home-screen app
// merge two saves without losing progress: the higher experience and best rank win, items are combined
function mergeSave(a, b) {
  const o = Object.assign({}, a);
  if (b.xp) { o.xp = Object.assign({}, a.xp || {}); for (const k in b.xp) o.xp[k] = Math.max(o.xp[k] | 0, b.xp[k] | 0); }
  if (Array.isArray(b.items)) o.items = [...new Set([...(a.items || []), ...b.items])].filter(id => GEAR[id]);
  if (b.mats && typeof b.mats === 'object') { o.mats = Object.assign({}, a.mats || {}); for (const k in b.mats) o.mats[k] = Math.max(o.mats[k] | 0, b.mats[k] | 0); }
  if (b.best) { const sc = s => s ? 'CBAS'.indexOf(s[0]) + (s.length - 1) * 4 : -1; o.best = Object.assign({}, a.best || {}); for (const k in b.best) if (sc(b.best[k]) > sc(o.best[k])) o.best[k] = b.best[k]; }
  for (const k of ['equip', 'party', 'boss', 'fcode', 'mission']) if (o[k] === undefined && b[k] !== undefined) o[k] = b[k];
  if (b.cleared && typeof b.cleared === 'object') { const sc = s => s ? 'CBAS'.indexOf(s) : -1; o.cleared = JSON.parse(JSON.stringify(a.cleared || {}));
    for (const k in b.cleared) for (const d of ['normal', 'hard', 'oni']) if (sc(b.cleared[k] && b.cleared[k][d]) > sc(o.cleared[k] && o.cleared[k][d])) { o.cleared[k] = o.cleared[k] || {}; o.cleared[k][d] = b.cleared[k][d]; } }
  if (Array.isArray(b.claimed)) o.claimed = [...new Set([...(a.claimed || []), ...b.claimed])].slice(-50);
  if (Array.isArray(b.friends)) { const have = new Set((a.friends || []).map(f => f.code)); o.friends = [...(a.friends || []), ...b.friends.filter(f => f && !have.has(f.code))]; }
  return o;
}
const store = {
  acct: null, lastError: null, onError: null,
  key(k) { return 'lantern_' + (this.acct && ACCT_KEYS.includes(k) ? 'u' + this.acct + '_' : '') + k; },
  get(k, d) { try { const v = localStorage.getItem(this.key(k)); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  fail(e) { this.lastError = e; if (this.onError) try { this.onError(e); } catch (x) {} return false; },
  set(k, v) {
    try { localStorage.setItem(this.key(k), JSON.stringify(v)); } catch (e) { return this.fail(e); }
    this.lastError = null;
    if (this.acct && ACCT_KEYS.includes(k)) return this.backup();
    return true;
  },
  lastSaved() { try { return +localStorage.getItem('lantern_saved_at') || 0; } catch (e) { return 0; } },
  // a second copy of the whole account in one key, written after every change and checked at start.
  // The copy from a little while ago is kept as a second generation, so a bad write or a mistake can be undone.
  backup() {
    if (!this.acct) return false;
    try {
      const now = Date.now(), bkKey = 'lantern_bk_u' + this.acct, old = localStorage.getItem(bkKey);
      if (old && !this.noRotate) {
        let oldT = 0, prevT = 0;
        try { oldT = JSON.parse(old).t || 0; } catch (e) {}
        try { prevT = (JSON.parse(localStorage.getItem(bkKey + '_2') || 'null') || {}).t || 0; } catch (e) {}
        if (oldT > prevT && now - oldT > 5 * 60 * 1000) localStorage.setItem(bkKey + '_2', old);
      }
      this.noRotate = false;
      const o = { t: now, v: SAVE_VER, name: ((Accounts.list().find(a => a.id === this.acct) || {}).name || '') };
      for (const k of ACCT_KEYS) { const r = localStorage.getItem(this.key(k)); if (r !== null) o[k] = JSON.parse(r); }
      localStorage.setItem(bkKey, JSON.stringify(o));
      localStorage.setItem('lantern_saved_at', String(now));
      this.lastError = null;
      return true;
    } catch (e) { return this.fail(e); }
  },
  del(k) { try { localStorage.removeItem(this.key(k)); } catch (e) {} },
};
const Accounts = {
  list() { const a = store.get('accounts', null); return Array.isArray(a) ? a.filter(x => x && x.id) : []; },
  save(l) { store.set('accounts', l); },
  current() { return this.list().find(a => a.id === store.acct) || null; },
  // the first time: move the old single save into the first account
  read(id) { const keep = store.acct; store.acct = id; const o = {}; for (const k of ACCT_KEYS) { const v = store.get(k, undefined); if (v !== undefined) o[k] = v; } store.acct = keep; return o; },
  write(id, o) { const keep = store.acct; store.acct = id; let ok = true;
    for (const k of ACCT_KEYS) if (o[k] !== undefined) { try { localStorage.setItem(store.key(k), JSON.stringify(o[k])); } catch (e) { ok = store.fail(e); } }
    ok = store.backup() && ok; store.acct = keep; return ok; },
  // the previous generation of a record, if one is kept
  prev(id) { try { const bk = JSON.parse(localStorage.getItem('lantern_bk_u' + id + '_2') || 'null'); return bk && typeof bk === 'object' ? bk : null; } catch (e) { return null; } },
  restorePrev(id) {
    const bk = this.prev(id); if (!bk) return { err: '戻せる前の記録がありません。' };
    const keep = store.acct; store.acct = id;
    try {
      for (const k of ACCT_KEYS) { if (bk[k] !== undefined) localStorage.setItem(store.key(k), JSON.stringify(bk[k])); else localStorage.removeItem(store.key(k)); }
    } catch (e) { store.acct = keep; store.fail(e); return { err: '記録を戻せませんでした。スマホの空き容量を確かめてください。' }; }
    store.noRotate = true; const ok = store.backup(); store.acct = keep;
    return ok ? { id, t: bk.t || 0 } : { err: '記録を戻しましたが、保存を確認できませんでした。' };
  },
  // if the list of records itself is lost, find the records that are still on this phone
  recoverList() {
    const found = new Map();
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i) || '';
        const m = /^lantern_(?:bk_)?u(\d+)(?:_|$)/.exec(key); if (!m) continue;
        const id = +m[1]; if (!id || id > 99 || found.has(id)) continue;
        let name = '';
        try { name = cleanName((JSON.parse(localStorage.getItem('lantern_bk_u' + id) || 'null') || {}).name); } catch (e) {}
        found.set(id, { id, name: name || '復旧した記録' + id, at: Date.now(), recovered: true });
      }
    } catch (e) {}
    return [...found.values()].sort((a, b) => a.id - b.id).slice(0, 8);
  },
  init() {
    let l = this.list();
    if (!l.length) { l = this.recoverList(); if (l.length) this.save(l); }
    if (!l.length) { l = [{ id: 1, name: 'プレイヤー1', at: Date.now() }]; this.save(l); }
    // progress written under the old single-save keys (by the version before accounts, or by an old copy of the page
    // still open or cached) is merged into the first record and the old keys are retired, so nothing is lost
    try {
      const legacy = {}; for (const k of ACCT_KEYS) { const v = localStorage.getItem('lantern_' + k); if (v !== null) legacy[k] = JSON.parse(v); }
      if (Object.keys(legacy).length) {
        const first = l[0].id; this.write(first, mergeSave(this.read(first), legacy));
        for (const k of ACCT_KEYS) { const v = localStorage.getItem('lantern_' + k); if (v !== null) { localStorage.setItem('lantern_old_' + k, v); localStorage.removeItem('lantern_' + k); } }
      }
    } catch (e) {}
    // check every record against its backup copy (and the generation before it, if the newest is unreadable)
    for (const a of l) {
      let bk = null;
      try { bk = JSON.parse(localStorage.getItem('lantern_bk_u' + a.id) || 'null'); } catch (e) {}
      if (!bk) bk = this.prev(a.id);
      if (bk) this.write(a.id, mergeSave(this.read(a.id), bk));
    }
    store.set('savever', SAVE_VER);
    try { navigator.storage && navigator.storage.persist && navigator.storage.persist().catch(() => {}); } catch (e) {}
    const last = store.get('acct', 0);
    store.acct = (l.find(a => a.id === last) || l[0]).id;
    return l;
  },
  // a short check value, so a code that was cut off while copying is refused instead of half-read
  check(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); },
  encode(prefix, obj) { const body = btoa(unescape(encodeURIComponent(JSON.stringify(obj)))); return prefix + body + '.' + this.check(body); },
  decode(text, prefix) {
    const m = new RegExp(prefix + '([A-Za-z0-9+/=]+)(?:\\.([A-Za-z0-9]+))?').exec(String(text || '').replace(/\s/g, ''));
    if (!m) return null;
    if (m[2] && m[2] !== this.check(m[1])) return { err: '記録コードが途中で切れているようです。書き出した文字を、最後までそのまま貼ってください。' };
    try { return { obj: JSON.parse(decodeURIComponent(escape(atob(m[1])))) }; } catch (e) { return { err: '記録コードを読めませんでした。途中が切れていないか確かめてください。' }; }
  },
  // a text code with everything in one record, to keep somewhere safe or move to another phone
  exportCode(id) { const a = this.list().find(x => x.id === id);
    return this.encode('LTN1:', { app: 'lantern', v: SAVE_VER, name: a ? a.name : '', data: this.read(id) }); },
  // keep only known, well-formed parts of a record that came from a code
  clean(src) {
    const o = { data: src && typeof src === 'object' ? src : {} }, d = {};
    if (o.data.xp && typeof o.data.xp === 'object') { d.xp = {}; for (const k of HERO_ORDER) if (+o.data.xp[k] > 0) d.xp[k] = Math.min(1e6, +o.data.xp[k] | 0); }
    if (o.data.mats && typeof o.data.mats === 'object') { d.mats = {}; for (const k of MAT_ORDER) if (+o.data.mats[k] > 0) d.mats[k] = Math.min(9999, +o.data.mats[k] | 0); }
    if (Array.isArray(o.data.items)) d.items = o.data.items.filter(id => GEAR[id]);
    if (o.data.equip && typeof o.data.equip === 'object') { d.equip = {}; for (const k of HERO_ORDER) { const e = o.data.equip[k]; if (e && typeof e === 'object') d.equip[k] = { w: GEAR[e.w] ? e.w : undefined, c: GEAR[e.c] ? e.c : undefined }; } }
    if (Array.isArray(o.data.party)) d.party = o.data.party.filter(k => HEROES[k]).slice(0, 4);
    if (o.data.best && typeof o.data.best === 'object') { d.best = {}; for (const k of HERO_ORDER) if (/^[SABC]\+{0,2}$/.test(o.data.best[k] || '')) d.best[k] = o.data.best[k]; }
    if (o.data.cleared && typeof o.data.cleared === 'object') { d.cleared = {}; for (const k of [...BOSS_ORDER, ...MISSION_ORDER.map(m => 'm:' + m)]) { const c = o.data.cleared[k]; if (c && typeof c === 'object') { d.cleared[k] = {}; for (const df of ['normal', 'hard', 'oni']) if (/^[SABC]$/.test(c[df] || '')) d.cleared[k][df] = c[df]; } } }
    if (BOSSES[o.data.boss]) d.boss = o.data.boss;
    if (MISSIONS[o.data.mission]) d.mission = o.data.mission;
    if (/^[A-Z2-9]{6}$/.test(o.data.fcode || '')) d.fcode = o.data.fcode;
    if (Array.isArray(o.data.claimed)) d.claimed = o.data.claimed.filter(x => typeof x === 'string' && x.length <= 40).slice(-50);
    if (Array.isArray(o.data.friends)) d.friends = o.data.friends.filter(f => f && /^[A-Z2-9]{6}$/.test(f.code)).slice(0, 30).map(f => ({ code: f.code, name: cleanName(f.name) || 'フレンド' }));
    return d;
  },
  // everything on this phone in one code (every record under its own name, friend codes and settings), to move into the
  // home-screen app: an iPhone keeps that app's storage apart from Safari's
  hasProgress(id) { const o = this.read(id), any = v => !!v && Object.values(v).some(x => x > 0); return any(o.xp) || any(o.mats) || !!(o.items && o.items.length) || !!(o.friends && o.friends.length); },
  exportAll() {
    const set = {}; for (const k of MOVE_SET) { const v = store.get(k, undefined); if (v !== undefined) set[k] = v; }
    const l = this.list().filter(a => this.hasProgress(a.id) || a.id === store.acct);
    return this.encode('LTNALL1:', { app: 'lantern', v: SAVE_VER, all: l.map(a => ({ name: a.name, data: this.read(a.id) })), cur: l.findIndex(a => a.id === store.acct), set });
  },
  // adds the records of a move code. Nothing already here is changed, except that a phone with no progress at all
  // gives up its one empty starting record and takes over the settings
  importAll(code) {
    const dec = this.decode(code, 'LTNALL1:');
    if (!dec) return { err: '記録が見つかりませんでした。いつものページで「記録をコピー」を押してから、もう一度ためしてください。' };
    if (dec.err) return dec;
    const o = dec.obj;
    if (!o || o.app !== 'lantern' || !Array.isArray(o.all) || !o.all.length) return { err: 'ランタン隊の記録ではありません。' };
    const old = this.list(), fresh = !old.some(a => this.hasProgress(a.id)), blank = fresh ? old.filter(a => a.name === 'プレイヤー' + a.id) : [];
    const all = o.all.slice(0, 8); if (old.length - blank.length + all.length > 8) return { err: '記録は8つまでです。使わない記録を消してから、もう一度読みこんでください。' };
    const names = old.filter(a => !blank.includes(a)).map(a => a.name);
    const ids = all.map(r => { const src = r && r.data || {}, d = this.clean(src);
      if (!fresh) delete d.fcode; // on a phone with no progress yet, the same person goes on: friends keep finding them
      let name = cleanName(r && r.name) || 'プレイヤー'; if (names.includes(name)) name = name.slice(0, 7) + '(写)';
      const id = this.create(name); this.write(id, d); return id; });
    // check what was written before the empty starting record is let go
    if (!ids.every((id, i) => JSON.stringify(this.read(id).xp || {}) === JSON.stringify(this.clean(all[i] && all[i].data).xp || {}))) return { err: '記録を保存できませんでした。スマホの空き容量を確かめてください。' };
    if (fresh) { for (const a of blank) this.remove(a.id);
      this.use(ids[Number.isInteger(o.cur) && ids[o.cur] !== undefined ? o.cur : 0]);
      if (o.set && typeof o.set === 'object') { if (typeof o.set.muted === 'boolean') store.set('muted', o.set.muted); if (o.set.howto) store.set('howto', 1);
        const c = o.set.ctl, n = (v, a, b) => typeof v === 'number' && v >= a && v <= b;
        if (c && (c.mode === 'float' || c.mode === 'fixed') && n(c.size, 0.7, 1.5) && n(c.x, 60, 260) && n(c.y, 80, 300) && n(c.btn, 0.75, 1.3)) store.set('ctl', { mode: c.mode, size: c.size, x: c.x, y: c.y, btn: c.btn }); } }
    return { ids, fresh };
  },
  importCode(code) {
    if (/LTNALL1:/.test(String(code || ''))) return this.importAll(code);
    const dec = this.decode(code, 'LTN1:');
    if (!dec) return { err: 'コードの形がちがいます。LTN1: で始まる文字をそのまま貼ってください。' };
    if (dec.err) return dec;
    const o = dec.obj;
    if (!o || o.app !== 'lantern' || typeof o.data !== 'object') return { err: 'ランタン隊の記録コードではありません。' };
    const d = this.clean(o.data);
    if (this.list().some(a => this.hasProgress(a.id))) delete d.fcode; // do not take over a friend code that is still in use elsewhere
    if (this.list().length >= 8) return { err: '記録は8つまでです。使わない記録を消してから読みこんでください。' };
    const id = this.create((cleanName(o.name) || 'よみこみ').slice(0, 7) + '(写)'); this.write(id, d); return { id };
  },
  use(id) { if (!this.list().some(a => a.id === id)) return false; store.acct = id; store.set('acct', id); return true; },
  create(name) { const l = this.list(); const id = l.reduce((m, a) => Math.max(m, a.id), 0) + 1; l.push({ id, name: cleanName(name) || 'プレイヤー' + id, at: Date.now() }); this.save(l); return id; },
  rename(id, name) { const l = this.list(), a = l.find(x => x.id === id); if (a && cleanName(name)) { a.name = cleanName(name); this.save(l); } },
  remove(id) { const l = this.list().filter(a => a.id !== id); if (!l.length) return false; this.save(l);
    const keep = store.acct; store.acct = id; for (const k of ACCT_KEYS) store.del(k); store.acct = keep;
    try { localStorage.removeItem('lantern_bk_u' + id); localStorage.removeItem('lantern_bk_u' + id + '_2'); } catch (e) {}
    if (store.acct === id) this.use(l[0].id); return true; },
  summary(id) { const keep = store.acct; store.acct = id; const xp = store.get('xp', {}), mats = store.get('mats', {}), items = store.get('items', []); store.acct = keep;
    const lvs = HERO_ORDER.map(k => levelFromXp(xp[k] || 0).lv); return { top: Math.max(...lvs), total: lvs.reduce((s, v) => s + v, 0), items: items.length, mats: Object.values(mats).reduce((s, v) => s + (v | 0), 0) }; },
};
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const icon = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const MAT_COLOR = { cloth: '#d9d3ea', fang: '#f0dfae', crystal: '#a77cf0', horn: '#c98a5a', gold: '#ffc94a', bolt: '#59d6c0', blade: '#f0603f', dawn: '#ffc83a' };
const matChip = (m, t) => `<span class="mat" style="--mc:${MAT_COLOR[m] || '#cbb99b'}">${MATS[m].name}<b>${t}</b></span>`;
const cleanName = n => String(n || '').replace(/[<>&"'`\\\u0000-\u001f]/g, '').trim().slice(0, 10);

class UI {
  constructor(app) {
    this.app = app;
    this.numPool = []; this.nums = []; this.tags = {};
    this.v3 = new THREE.Vector3();
    this.bannerT = 0; this.cutT = 0; this.hurtT = 0;
    store.onError = () => { this.banner('記録を保存できませんでした。空き容量を確かめて、記録を書き出してください', 'warn'); const m = $('acctMsg'); if (m) m.textContent = '記録を保存できませんでした。スマホの空き容量を確かめてください。'; };
    this.buildCards(); this.bindMenus(); this.bindControls(); this.howIcons();
  }
  // ---------- menus ----------
  buildCards() {
    const best = store.get('best', {});
    $('cards').innerHTML = HERO_ORDER.map(k => { const h = HEROES[k]; const b = best[k]; const [seal, rc] = ROLE_SEAL[h.role];
      return `<button class="card" data-k="${k}" style="--c:${h.color};--rc:${rc}" aria-label="${h.name}（${h.role}）${b ? ' 最高ランク' + b : ''}">${this.thumbImg(k)}<span class="rs">${seal}</span><span class="lv">Lv${levelOf(k).lv}</span><b>${h.name}</b><span class="ord">先頭</span></button>`; }).join('');
    $('cards').querySelectorAll('.card').forEach(c => c.addEventListener('click', () => { Sound.resume(); Sound.play('ui'); this.app.toggleHero(c.dataset.k); }));
    if (this.app.party) this.markCard();
  }
  thumbImg(k) { const src = this.app.pv ? this.app.pv.thumb(k) : ''; return src ? `<img class="th" alt="" src="${src}">` : ''; }
  // ---------- accounts ----------
  markAcct() { const a = Accounts.current(); $('acctName0').textContent = a ? a.name : ''; const f = this.thumbImg(this.app.party && this.app.party[0]) ? this.app.pv.thumb(this.app.party[0]) : ''; if (f) $('acctFace').src = f; else $('acctFace').removeAttribute('src'); }
  openAcct() { this.acctEdit = null; this.acctDel = null; this.acctRestoreArm = false; $('acctMore').open = false; this.renderAcct(); $('acctMsg').textContent = ''; $('acct').classList.remove('hide'); }
  renderAcct() {
    const cur = store.acct;
    $('acctList').innerHTML = Accounts.list().map(a => { const m = Accounts.summary(a.id);
      if (this.acctEdit === a.id) return `<div class="arow on"><input data-n="${a.id}" maxlength="10" value="${a.name}" aria-label="名前"><button class="ghost" data-ok="${a.id}">決定</button><button class="ghost" data-x="1">やめる</button></div>`;
      return `<div class="arow ${a.id === cur ? 'on' : ''}"><button class="apick" data-id="${a.id}"><b>${a.name}</b><small>いちばん高いLv${m.top}・装備${m.items}個・素材${m.mats}個${a.id === cur ? '・前回の記録' : ''}</small>${icon('next')}</button>
        <button class="ghost" data-ren="${a.id}">名前</button><button class="ghost" data-del="${a.id}">${this.acctDel === a.id ? '本当に消す' : '消す'}</button></div>`; }).join('');
    const L = $('acctList');
    L.querySelectorAll('[data-id]').forEach(b => b.addEventListener('click', () => { Sound.resume(); Sound.play('ui'); this.app.useAccount(+b.dataset.id); }));
    L.querySelectorAll('[data-ren]').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); this.acctEdit = +b.dataset.ren; this.acctDel = null; this.renderAcct(); const i = L.querySelector('input'); i && i.focus(); }));
    L.querySelectorAll('[data-ok]').forEach(b => b.addEventListener('click', () => { const v = L.querySelector('input').value; if (!cleanName(v)) { $('acctMsg').textContent = '名前を入れてください。'; return; } Accounts.rename(+b.dataset.ok, v); this.acctEdit = null; this.markAcct(); this.renderAcct(); }));
    L.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', () => { this.acctEdit = null; this.renderAcct(); }));
    L.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); const id = +b.dataset.del;
      if (Accounts.list().length < 2) { $('acctMsg').textContent = '記録が1つだけのときは消せません。'; return; }
      if (this.acctDel !== id) { this.acctDel = id; $('acctMsg').textContent = 'もう一度押すと、この名前の記録がすべて消えます。'; this.renderAcct(); return; }
      Accounts.remove(id); this.acctDel = null; $('acctMsg').textContent = '記録を消しました。'; this.app.loadAccount(); this.renderAcct(); }));
    const saved = store.lastSaved(), prev = Accounts.prev(cur), fmt = t => new Date(t).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    $('acctSaveNote').textContent = (store.lastError ? '記録を保存できていません。空き容量を確かめてください。' : saved ? `最後に保存できたのは ${fmt(saved)} です。` : 'まだ保存の記録がありません。') +
      (prev && prev.t ? ` 前の記録（${fmt(prev.t)}）に戻すこともできます。` : '') +
      ' ブラウザのデータを消したりスマホを失くしたりすると、書き出した記録がない限り戻せません。大事な記録はファイルやメモにも保存してください。';
    const rb = $('acctRestore'); if (rb) { rb.disabled = !prev; rb.textContent = this.acctRestoreArm ? '本当に前の記録に戻す' : '前の記録に戻す'; }
    $('acctSaveAt').textContent = store.lastError ? '保存できていません' : saved ? '最後の保存 ' + fmt(saved) : ''; if (store.lastError) $('acctMore').open = true;
  }
  // ---------- friends ----------
  openFriends() { const F = this.app.friends; $('frOff').classList.toggle('hide', F.available()); $('frOn').classList.toggle('hide', !F.available()); $('frCheck').classList.toggle('hide', !F.available());
    $('frMsg').textContent = ''; $('friends').classList.remove('hide'); if (F.available()) { F.listen(); this.renderFriends(); F.checkAll().then(() => this.renderFriends()); this.renderFriends(); } }
  renderFriends() { const F = this.app.friends; if (!F.available() || $('friends').classList.contains('hide')) return;
    $('frCode').textContent = F.myCode();
    const label = { online: 'ゲームを開いています', playing: 'あそんでいます', offline: 'ゲームを閉じています', checking: 'たしかめ中…' };
    const l = F.list();
    $('frList').innerHTML = l.length ? l.map(f => { const st = F.status[f.code] || 'checking';
      return `<div class="frow"><span class="dot ${st}"></span><div><b>${esc(f.name)}</b><small>${f.code}・${label[st]}</small></div><button class="ghost" data-inv="${f.code}" ${st === 'offline' ? 'disabled' : ''}>招待</button><button class="ghost" data-rm="${f.code}">${this.frDel === f.code ? '本当に消す' : '消す'}</button></div>`; }).join('')
      : '<p class="note" style="margin:6px 0">まだフレンドがいません。相手のコードを入れるか、あなたのコードを送ってください。</p>';
    $('frList').querySelectorAll('[data-inv]').forEach(b => b.addEventListener('click', async () => { Sound.play('ui'); $('frMsg').textContent = '招待を送っています…';
      const err = await F.inviteFriend(b.dataset.inv); $('friends').classList.add('hide');
      if (err) { this.banner(err, 'small'); } else this.banner('招待を送りました。相手の参加を待っています', 'small'); }));
    $('frList').querySelectorAll('[data-rm]').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); const c = b.dataset.rm;
      if (this.frDel !== c) { this.frDel = c; this.renderFriends(); return; } this.frDel = null; F.remove(c); this.renderFriends(); }));
  }
  showInvite(inv) { $('invText').textContent = `${inv.from.name} さんから、いっしょに遊ぼうと招待が届きました（ルーム ${inv.room}）。`; $('invite').classList.remove('hide'); Sound.play('win'); }
  // ---------- control settings ----------
  // the how-to shows each button exactly as it looks in the fight
  howIcons() { document.querySelectorAll('.hk').forEach(e => { const b = e.dataset.b && $(e.dataset.b), v = b && b.querySelector('.ico'); if (v) { e.appendChild(v.cloneNode(true)); const c = getComputedStyle(b); e.style.setProperty('--ab', c.getPropertyValue('--ab')); e.style.setProperty('--ab2', c.getPropertyValue('--ab2')); } else if (e.dataset.i) e.innerHTML = icon(e.dataset.i); }); }
  openCtl() { this.renderCtl(); $('ctlSet').classList.remove('hide');
    // show the controls behind the settings so changes can be seen
    if (this.app.mode !== 'play' && this.app.mode !== 'mirror') { $('ctl').classList.remove('hide'); $('ctl').classList.add('demo'); $('ctlDemo').classList.remove('hide'); } }
  saveCtl() { store.set('ctl', this.cs); this.applyCtl(); this.renderCtl(); }
  renderCtl() { const c = this.cs;
    $('ctlMode').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.m === c.mode));
    $('ctlSize').value = c.size; $('ctlX').value = c.x; $('ctlY').value = c.y; $('ctlBtnSize').value = c.btn;
    $('ctlSizeV').textContent = Math.round(c.size * 100) + '%'; $('ctlBtnSizeV').textContent = Math.round(c.btn * 100) + '%';
    $('ctlPos').classList.toggle('dim', c.mode !== 'fixed');
    $('ctlHelp').textContent = c.mode === 'fixed' ? '固定式: スティックはいつも同じ場所。画面の左側を触ると動かせます。' : '移動式: 画面の左側の触った場所にスティックが出ます。'; }
  // ---------- bosses ----------
  // how strong a boss is, as the level the team should be: compared with the team's average level
  teamLv() { const p = this.app.party.length ? this.app.party : DEFAULT_PARTY; return Math.round(p.reduce((s, k) => s + levelOf(k).lv, 0) / p.length); }
  // hard makes enemies about 1.4x stronger, roughly ten levels' worth, so the recommended level follows
  curDiff() { const on = this.app.online;
    if (this.bossFrom === 'online' && on) { if (on.role === 'guest') return (on.want && on.want.diff) || (on.hostPeer() && on.hostPeer().presence.diff) || 'normal'; return on.diff; }
    return this.app.diff; }
  recInfo(k, diff) { const b = (String(k).startsWith('m:') && MISSIONS[k.slice(2)]) || BOSSES[k] || BOSSES.kurayami, t = this.teamLv();
    const dd = diff || this.curDiff(), rec = Math.min(MAX_LV, b.rec + (dd === 'hard' ? 10 : dd === 'oni' ? 12 : 0)), gap = rec - t;
    return { rec, cls: gap <= 0 ? 'ok' : gap <= 5 ? 'near' : 'far', text: gap <= 0 ? 'ちょうどいい' : gap <= 5 ? '少しきびしい' : 'かなりきびしい' }; }
  oniUnlocked(k) { const c = (store.get('cleared', {}) || {})[k] || {}; return !!c.hard; }
  clearMark(k) { const c = (store.get('cleared', {}) || {})[k] || {};
    const m = (label, r, cls) => `<i class="${r ? 'on ' + cls : ''}">${label} ${r ? '<b>' + r + '</b>' : '―'}</i>`;
    return `<span class="clr">${m('普通', c.normal, '')}${m('難しい', c.hard, 'hard')}${c.hard ? m('鬼', c.oni, 'oni') : ''}</span>`; }
  bossLabel(k, diff) { const r = this.recInfo(k, diff), mi = String(k).startsWith('m:'); return `<span class="bt"><small>${mi ? '任務' : '相手'} <span class="rec ${r.cls}">推奨Lv${r.rec}</span></small><b>${mi ? MISSIONS[k.slice(2)].name : ENEMIES[k].name}</b></span>${icon('next')}`; }
  markBoss() { const A = this.app, k = A.mission ? 'm:' + A.mission : A.boss; if ($('diff')) this.markDiff(A.diff); $('bossBtn').innerHTML = this.bossLabel(k, this.app.diff); $('bossBtn').setAttribute('aria-label', A.mission ? 'ミッション: ' + MISSIONS[A.mission].name : '相手: ' + ENEMIES[k].name); }
  openBoss(from) { this.bossFrom = from || 'select'; const on = this.app.online;
    if (from === 'online' && on.role === 'guest') { const hp = on.hostPeer() && on.hostPeer().presence, w = on.want;
      this.bossPick = w ? (w.mi ? 'm:' + w.mi : w.boss) : hp ? (hp.mi ? 'm:' + hp.mi : hp.boss) : on.boss; }
    else { const src = from === 'online' ? on : this.app; this.bossPick = src.mission ? 'm:' + src.mission : src.boss; }
    this.app.pv.modal = true; this.renderBoss(); $('bossSel').classList.remove('hide');
    for (const k of BOSS_ORDER) if (!TEX_BODIES[k] && TEX_LATER.has(k)) loadBossBody(k).then(ok => ok && this.bossFace(k)); }
  bossFace(k) { if (this.app.pv.thumbs) delete this.app.pv.thumbs[k]; const im = $('bossList').querySelector(`[data-b="${k}"] img`), src = this.app.pv.thumb(k); if (im && src) im.src = src; }
  renderBoss() {
    const k = this.bossPick, mi = k.startsWith('m:') ? k.slice(2) : null;
    const card = (x, name) => { const r = this.recInfo(x); const src = x.startsWith('m:') ? '' : this.app.pv.thumb(x); return `<button class="bcard ${x === k ? 'on' : ''} ${x.startsWith('m:') ? 'mcard' : ''}" data-b="${x}">${src ? `<img class="bf" alt="" src="${src}">` : `<span class="bf">${icon(x.startsWith('m:') ? 'lantern' : 'oni')}</span>`}<i class="rec ${r.cls}">推奨Lv${r.rec}</i><b>${name}</b>${this.clearMark(x)}</button>`; };
    $('bossList').innerHTML = '<div class="bhead">ボス</div>' + BOSS_ORDER.map(x => card(x, ENEMIES[x].name)).join('') +
      '<div class="bhead">ミッション</div>' + MISSION_ORDER.map(x => card('m:' + x, MISSIONS[x].name)).join('');
    $('bossList').querySelectorAll('[data-b]').forEach(c => c.addEventListener('click', () => { Sound.play('ui'); this.bossPick = c.dataset.b; this.renderBoss(); }));
    const r = this.recInfo(k);
    if (mi) {
      const m = MISSIONS[mi], rw = Object.keys(m.reward).map(x => MATS[x].name + '×' + m.reward[x]).join('・');
      $('bossInfo').innerHTML = `<h3>${m.name}</h3><div class="stars"><span class="rec ${r.cls}">推奨Lv${r.rec}</span> <span class="tl">${r.text}（隊の平均Lv${this.teamLv()}）</span></div><p><b>${m.goal}</b></p><p>${m.desc}</p><p class="mv"><span>時間</span>${Math.floor(m.time / 60)}分${m.time % 60 ? (m.time % 60) + '秒' : ''}</p><p class="mv"><span>素材</span>${rw}</p><p class="mv"><span>記録</span>${this.clearMark(k)}</p>`;
      this.app.pv.mount($('bossStage'), (this.app.party[0] || 'akari'), null, true);
      return;
    }
    const b = BOSSES[k], e = ENEMIES[k];
    $('bossInfo').innerHTML = `<h3>${e.name}</h3><p class="tl">${b.title}</p><div class="stars"><span class="rec ${r.cls}">推奨Lv${r.rec}</span> <span class="tl">${r.text}（隊の平均Lv${this.teamLv()}）</span></div><p>${b.desc}</p><p class="mv"><span>技</span>${b.moves.join('・')}</p><p class="mv pl"><span>場所</span>${STAGES[b.stage].name}</p><p class="mv"><span>素材</span>${MATS[b.mat].name}</p><p class="mv"><span>記録</span>${this.clearMark(k)}</p>`;
    this.app.pv.mount($('bossStage'), k, null, true);
    if (!TEX_BODIES[k]) loadBossBody(k).then(ok => { if (ok && this.bossPick === k && $('bossStage').isConnected) { this.app.pv.key = null; this.app.pv.mount($('bossStage'), k, null, true); } }); // its painted body, read on first pick
  }
  closeModalStage() { if (this.resOn) { this.resFigure(); return; } this.app.pv.modal = false; if (this.app.mode === 'select') this.renderInfo(this.app.focus); else if (this.app.online.named) this.renderInfo(this.app.online.hero, 'onInfo'); }
  markCard() {
    const A = this.app, box = $('cards'), order = [...A.party, ...HERO_ORDER.filter(k => !A.party.includes(k))];
    if (box.children.length === order.length && [...box.children].some((c, i) => c.dataset.k !== order[i])) for (const k of order) box.appendChild(box.querySelector(`[data-k="${k}"]`));
    box.querySelectorAll('.card').forEach(c => { const k = c.dataset.k; c.classList.toggle('on', A.party.includes(k)); c.classList.toggle('lead', A.party[0] === k); c.classList.toggle('focus', k === A.focus); });
    this.renderInfo(A.focus); if ($('bossBtn')) this.markBoss(); this.markAcct();
    const n = A.party.length, go = $('goPlay'), inn = A.party.includes(A.focus);
    $('selCount').textContent = n < 4 ? `あと${4 - n}人` : '4人そろった';
    $('actIn').textContent = inn ? '隊から外す' : n < 4 ? '隊に入れる' : HEROES[A.party[3]].name + 'と入れかえる';
    $('actLead').classList.toggle('hide', !inn || A.party[0] === A.focus);
    go.disabled = n < 4; go.textContent = n < 4 ? `あと${4 - n}人` : '出発する';
  }
  renderInfo(k, target = 'heroInfo') {
    const h = HEROES[k]; if (!h) return;
    const [seal, rc] = ROLE_SEAL[h.role], L = levelOf(k), eq = store.get('equip', {})[k] || {};
    const st = heroStats(k, L.lv, [eq.w, eq.c]);
    const bar = (label, v, num) => `<div>${label}<em>${num}</em><i><b style="width:${Math.round(clamp(v, 0.05, 1) * 100)}%"></b></i></div>`;
    $(target).style.setProperty('--rc', rc);
    const el = $(target);
    el.innerHTML = `<div class="poster"><div class="stage"></div>
      <div class="hname"><h3>${h.name}</h3><span class="rseal" role="img" aria-label="${h.role}">${seal}</span></div>
      <div class="hside"><div class="lv"><b><small>Lv</small>${L.lv}</b><span>${h.role}</span></div><i class="meter"><b style="width:${L.need ? Math.round(L.into / L.need * 100) : 100}%"></b></i>
        <div class="stats">${bar('体力', st.hp / 2600, st.hp.toLocaleString())}${bar('攻撃', st.atk / 90, st.atk)}${bar('速さ', (h.spd - 4) / 3, h.spd.toFixed(1))}${bar('間合い', h.rangeAI / 9.5, h.rangeAI >= 5 ? '遠い' : '近い')}</div>
        <div class="tools">${target === 'heroInfo' ? `<button class="ghost" id="equipBtn">${icon('sword')}装備 ${[eq.w, eq.c].filter(id => GEAR[id]).length}/2</button><button class="ghost" id="craftBtn2">${icon('craft')}工房</button>` : ''}</div></div></div>
      <div class="moves"><div><span class="k">技</span><span><b>${h.skill}</b><span class="d">${h.skillDesc}</span></span></div><div><span class="k">奥義</span><span><b>${h.special}</b><span class="d">${h.specialDesc}</span></span></div></div>`;
    // the 3D figure lives in its own frame inside this panel
    if (el.offsetParent !== null) this.app.pv && this.app.pv.mount(el.querySelector('.stage'), k);
  }
  // ---------- craft & equip ----------
  openCraft() { if (!GEAR[this.craftPv]) this.craftPv = Object.keys(GEAR)[0]; this.renderCraft(); $('craft').classList.remove('hide'); }
  renderCraft() {
    const mats = store.get('mats', {}), items = store.get('items', []);
    $('mats').innerHTML = MAT_ORDER.map(m => matChip(m, mats[m] || 0)).join('');
    $('recipes').innerHTML = Object.keys(GEAR).map(id => { const g = GEAR[id], own = items.includes(id);
      const ok = Object.entries(g.cost).every(([m, n]) => (mats[m] || 0) >= n);
      const cost = Object.entries(g.cost).map(([m, n]) => `<span class="${(mats[m] || 0) >= n ? '' : 'no'}">${MATS[m].name} ${mats[m] || 0}/${n}</span>`).join('、');
      return `<div class="rc"><b>${g.name}<span class="s">${g.slot === 'w' ? '武器' : 'お守り'}</span></b><p>${g.text}</p><div class="cost">${cost}</div><button data-id="${id}" ${own || !ok ? 'disabled' : ''}>${own ? '作成ずみ' : '作る'}</button></div>`; }).join('');
    $('recipes').querySelectorAll('button[data-id]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); this.craft(b.dataset.id); }));
    $('recipes').querySelectorAll('.rc').forEach((r, i) => { const id = Object.keys(GEAR)[i]; r.classList.toggle('pv', id === this.craftPv); r.addEventListener('click', () => { Sound.play('ui'); this.craftPv = id; this.renderCraft(); }); });
    this.gearPreview('craftStage', 'craftPv', this.craftPv);
  }
  // show a hero holding the weapon (or wearing the charm) in the modal's frame
  gearPreview(stage, info, id) {
    const g = GEAR[id], k = this.app.focus || this.app.party[0] || 'akari', eq = store.get('equip', {})[k] || {};
    const ids = g ? [g.slot === 'w' ? id : eq.w, g.slot === 'c' ? id : eq.c].filter(Boolean) : [eq.w, eq.c].filter(Boolean);
    this.app.pv.modal = true; this.app.pv.mount($(stage), k, ids, true);
    $(info).innerHTML = g ? `<h3>${g.name}</h3><div class="tl">${g.slot === 'w' ? '武器（手に持つ）' : 'お守り（腰につける）'}</div><p>${g.text}</p><p class="note" style="text-align:left;margin:0">${HEROES[k].name}が持ったときの見た目です。</p>`
      : `<h3>${HEROES[k].name}</h3><p>作りたい装備の札をタップすると、持ったときの姿が見られます。</p>`;
  }
  craft(id) {
    const mats = store.get('mats', {}), items = store.get('items', []), g = GEAR[id];
    if (items.includes(id) || !Object.entries(g.cost).every(([m, n]) => (mats[m] || 0) >= n)) return;
    for (const [m, n] of Object.entries(g.cost)) mats[m] -= n;
    items.push(id); store.set('mats', mats); store.set('items', items);
    // equip it right away on the focused hero if that slot is empty
    const eq = store.get('equip', {}), k = this.app.focus || this.app.party[0];
    if (k && !(eq[k] && eq[k][g.slot]) && !Object.values(eq).some(e => e && e[g.slot] === id)) { eq[k] = eq[k] || {}; eq[k][g.slot] = id; store.set('equip', eq); }
    Sound.play('win'); this.renderCraft();
    this.banner(g.name + ' を作った！', 'small');
  }
  openEquip(k) { this.eqHero = k || this.app.focus || this.app.party[0] || 'akari'; this.renderEquip(); $('equip').classList.remove('hide'); }
  renderEquip() {
    const eq = store.get('equip', {}), items = store.get('items', []), k = this.eqHero;
    const order = [...this.app.party, ...HERO_ORDER.filter(x => !this.app.party.includes(x))];
    $('eqTabs').innerHTML = order.map(h => `<button data-k="${h}" style="--c:${HEROES[h].color}" class="${h === k ? 'on' : ''}">${HEROES[h].name}</button>`).join('');
    $('eqTabs').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); this.eqHero = b.dataset.k; this.renderEquip(); }));
    const owner = id => Object.keys(eq).find(h => eq[h] && (eq[h].w === id || eq[h].c === id));
    const lv = levelOf(k).lv, base = heroStats(k, lv, []), now = heroStats(k, lv, [eq[k]?.w, eq[k]?.c]);
    const diff = (a, b) => b > a ? `${a}→<b>${b}</b>` : String(b);
    const sum = `Lv${lv}・体力 ${diff(base.hp, now.hp)}・攻撃 ${diff(base.atk, now.atk)}${now.crit ? `・会心 ${now.crit}%` : ''}${now.dr ? `・守り ${now.dr}%` : ''}`;
    let html = '';
    for (const slot of ['w', 'c']) {
      const list = items.filter(id => GEAR[id].slot === slot);
      html += `<div class="eqslot">${slot === 'w' ? '武器' : 'お守り'}</div><div class="eqlist">`;
      if (!list.length) html += `<p class="note" style="text-align:left;margin:0">まだありません。工房で作れます。</p>`;
      for (const id of list) { const g = GEAR[id], o = owner(id), on = eq[k] && eq[k][slot] === id;
        html += `<button class="eqi ${on ? 'on' : ''}" data-id="${id}" data-s="${slot}"><b>${g.name}</b><small>${g.text}</small><i>${on ? 'はずす' : o ? HEROES[o].name + 'から移す' : 'つける'}</i></button>`; }
      html += '</div>';
    }
    $('eqBody').innerHTML = html;
    { const ids = [eq[k]?.w, eq[k]?.c].filter(id => GEAR[id]); this.app.pv.modal = true; this.app.pv.mount($('equipStage'), k, ids, true);
      $('equipPv').innerHTML = `<h3>${HEROES[k].name}</h3><div class="tl">${HEROES[k].role}</div><p>${sum}</p><p class="mv"><span>装備</span>${ids.length ? ids.map(id => GEAR[id].name).join('・') : 'なし'}</p>`; }
    $('eqBody').querySelectorAll('.eqi').forEach(b => b.addEventListener('click', () => {
      const eq = store.get('equip', {}), id = b.dataset.id, slot = b.dataset.s;
      for (const h in eq) if (eq[h] && eq[h][slot] === id) delete eq[h][slot];
      if (!(b.classList.contains('on'))) { eq[k] = eq[k] || {}; eq[k][slot] = id; }
      store.set('equip', eq); Sound.play('ui'); this.renderEquip();
    }));
  }
  gearFor() { const eq = store.get('equip', {}); const out = {}; for (const k in eq) out[k] = [eq[k].w, eq[k].c].filter(Boolean); return out; }
  markPlayers(game) { for (const h of game.heroes) { const p = this.pm && this.pm[h.kind]; if (!p) continue; p.el.classList.toggle('me', h === game.player); p.el.classList.toggle('p2', h !== game.player && !!h.isPlayer); } }
  onSwap(h, quiet) {
    this.markPlayers(this.app.game);
    $('bSk').setAttribute('aria-label', '技 ' + h.def.skill);
    this.spReady = null; this.held.attack = false;
    if (!quiet) this.banner(h.def.name + ' に交代！', 'small');
  }
  markDiff(d) { const A = this.app, k = A.mission ? 'm:' + A.mission : A.boss, un = this.oniUnlocked(k);
    if (d === 'oni' && !un) { A.diff = 'hard'; d = 'hard'; }
    $('diff').querySelectorAll('button').forEach(b => { b.classList.toggle('on', b.dataset.d === d);
      if (b.dataset.d === 'oni') { b.disabled = !un; b.textContent = un ? '鬼むずかしい' : '鬼'; } }); }
  show(screen) {
    for (const id of ['title', 'select', 'hud', 'ctl']) $(id).classList.add('hide');
    for (const id of ['pause', 'result']) $(id).classList.add('hide');
    if (this.resOn) { this.resOn = false; this.app.pv.modal = false; }
    if (screen === 'title') $('title').classList.remove('hide');
    if (screen === 'select') $('select').classList.remove('hide');
    if (screen === 'play') { $('hud').classList.remove('hide'); $('ctl').classList.remove('hide'); }
  }
  bindMenus() {
    const A = this.app, tap = (id, fn) => $(id).addEventListener('click', e => { Sound.resume(); Sound.play('ui'); fn(e); });
    tap('goSelect', () => A.toSelect());
    for (const id of ['craftBtn', 'craftBtn3']) tap(id, () => this.openCraft());
    // these two stand on the poster, which is drawn again for every character
    tap('heroInfo', e => { if (e.target.closest('#craftBtn2')) this.openCraft(); else if (e.target.closest('#equipBtn')) this.openEquip(); });
    tap('actIn', () => A.toggleHero(A.focus)); tap('actLead', () => A.setLeader(A.focus));
    tap('craftClose', () => { $('craft').classList.add('hide'); this.closeModalStage(); });
    tap('equipClose', () => { $('equip').classList.add('hide'); this.closeModalStage(); if (A.mode === 'select') this.markCard(); });
    tap('acctBtn', () => this.openAcct());
    tap('friendBtn', () => this.openFriends());
    tap('frClose', () => $('friends').classList.add('hide'));
    tap('frCheck', () => { this.app.friends.checkAll().then(() => this.renderFriends()); this.renderFriends(); });
    tap('frAddBtn', () => { const err = this.app.friends.add($('frAdd').value); $('frMsg').textContent = err || 'フレンドに追加しました。相手のフレンド一覧にもあなたが入ります（相手がゲームを開いているとき）。';
      if (!err) { $('frAdd').value = ''; this.app.friends.checkAll().then(() => this.renderFriends()); } this.renderFriends(); });
    tap('frShare', () => { const url = this.app.friends.shareUrl(), code = this.app.friends.myCode();
      const t = `ランタン隊のフレンドコード: ${code}`;
      if (navigator.share) navigator.share({ title: 'ランタン隊', text: t, url }).catch(() => {});
      else if (navigator.clipboard) navigator.clipboard.writeText(t + ' ' + url).then(() => { $('frMsg').textContent = 'コードとリンクをコピーしました。'; }, () => {}); });
    tap('invJoin', () => { const inv = this.app.friends.invite; $('invite').classList.add('hide'); if (!inv) return;
      const on = this.app.online; if (this.app.mode === 'play' || this.app.mode === 'mirror') this.app.toTitle();
      const go = () => { on.open(); $('onCode').value = inv.room; on.join(inv.room); };
      if (on.named) on.leave().then(go); else go(); });
    tap('invLater', () => $('invite').classList.add('hide'));
    for (const id of ['ctlBtn', 'ctlBtn2']) tap(id, () => this.openCtl());
    tap('ctlClose', () => { $('ctlSet').classList.add('hide'); $('ctlDemo').classList.add('hide'); $('ctl').classList.remove('demo'); if (A.mode !== 'play' && A.mode !== 'mirror') { $('ctl').classList.add('hide'); } });
    tap('ctlReset', () => { this.cs = { mode: 'float', size: 1, x: 90, y: 110, btn: 1 }; store.set('ctl', this.cs); this.applyCtl(); this.renderCtl(); });
    $('ctlMode').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); this.cs.mode = b.dataset.m; this.saveCtl(); }));
    for (const [id, key] of [['ctlSize', 'size'], ['ctlX', 'x'], ['ctlY', 'y'], ['ctlBtnSize', 'btn']]) $(id).addEventListener('input', e => { this.cs[key] = +e.target.value; this.saveCtl(); });
    tap('acctExport', () => { const c = Accounts.exportCode(store.acct); $('acctBk').classList.remove('hide'); $('acctImport').classList.add('hide'); $('acctCopy').classList.remove('hide');
      $('acctCode').value = c; $('acctBkNote').textContent = `「${(Accounts.current() || {}).name}」の記録コードです。メモアプリなどに保存しておくと、消えたときや別のスマホで読みこめます。`; });
    tap('acctCopy', () => { const c = $('acctCode').value; const ok = () => { $('acctBkNote').textContent = 'コピーしました。メモなどに貼って保存してください。'; };
      if (navigator.clipboard) navigator.clipboard.writeText(c).then(ok, () => { $('acctCode').select(); }); else $('acctCode').select(); });
    tap('acctImportOpen', () => { $('acctBk').classList.remove('hide'); $('acctImport').classList.remove('hide'); $('acctCopy').classList.add('hide'); $('acctCode').value = '';
      $('acctBkNote').textContent = '書き出した記録コードを貼って「読みこむ」を押すと、新しい名前の記録として追加されます。'; $('acctCode').focus(); });
    tap('acctImport', () => { const r = Accounts.importCode($('acctCode').value); if (r.err) { $('acctBkNote').textContent = r.err; return; }
      if (r.fresh) A.pwa.moved(); $('acctBk').classList.add('hide'); $('acctMsg').textContent = '記録を読みこみました。'; this.renderAcct(); });
    tap('acctFile', () => { const c = Accounts.exportCode(store.acct), name = ((Accounts.current() || {}).name || 'lantern').replace(/[\\/:*?"<>|]/g, '_');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([c + '\n'], { type: 'text/plain' })); a.download = 'ランタン隊-' + name + '-記録.txt';
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      $('acctMsg').textContent = '記録ファイルを保存しました。消えたときは、このファイルから読みこめます。'; });
    tap('acctFileOpen', () => $('acctFileIn').click());
    $('acctFileIn').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
      f.text().then(t => { const r = Accounts.importCode(t); if (r.err) { $('acctMsg').textContent = r.err; return; }
        if (r.fresh) A.pwa.moved(); $('acctMsg').textContent = '記録ファイルを読みこみました。'; this.renderAcct(); },
        () => { $('acctMsg').textContent = '記録ファイルを読めませんでした。'; }); });
    tap('acctRestore', () => { if (!Accounts.prev(store.acct)) { $('acctMsg').textContent = '戻せる前の記録がありません。'; return; }
      if (!this.acctRestoreArm) { this.acctRestoreArm = true; $('acctMsg').textContent = 'もう一度押すと、いまの記録を前の記録に戻します。'; this.renderAcct(); return; }
      this.acctRestoreArm = false; const r = Accounts.restorePrev(store.acct);
      $('acctMsg').textContent = r.err || '前の記録に戻しました。'; if (!r.err) A.loadAccount(); this.renderAcct(); });
    tap('acctMake', () => { const v = $('acctNew').value; if (!cleanName(v)) { $('acctMsg').textContent = '名前を入れてください（10文字まで）。'; return; }
      if (Accounts.list().length >= 8) { $('acctMsg').textContent = '記録は8つまでです。使わない記録を消してください。'; return; }
      const id = Accounts.create(v); $('acctNew').value = ''; A.useAccount(id); });
    tap('bossBtn', () => this.openBoss('select'));
    tap('bossOk', () => { $('bossSel').classList.add('hide');
      const mi = this.bossPick.startsWith('m:') ? this.bossPick.slice(2) : null;
      if (this.bossFrom === 'online' && A.online.role === 'guest') A.online.propose(mi ? { mi } : { boss: this.bossPick, mi: null });
      else if (this.bossFrom === 'online') { A.online.mission = mi; if (!mi) A.online.boss = this.bossPick; A.online.readyFlag = false; A.online.renderLobby(); A.online.sendLobby(); }
      else { A.mission = mi; store.set('mission', mi || ''); if (!mi) { A.boss = this.bossPick; store.set('boss', A.boss); } this.markBoss(); }
      this.closeModalStage(); });
    tap('howBtn', () => $('howto').classList.remove('hide'));
    tap('howBtn2', () => $('howto').classList.remove('hide'));
    tap('howOk', () => { $('howto').classList.add('hide'); store.set('howto', 1); if (A.pendingStart) { A.pendingStart = false; A.beginPlay(); } });
    tap('backTitle', () => A.toTitle());
    tap('goPlay', () => A.startPlay());
    $('diff').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.play('ui'); A.setDiff(b.dataset.d); }));
    tap('pauseBtn', () => A.pause(true));
    tap('goOnline', () => A.online.open());
    tap('leaveRoom', () => A.online.leave());
    tap('resume', () => A.pause(false));
    tap('retry', () => A.startPlay(true));
    tap('toTitle', () => { if (A.online.active) A.online.leave(); A.toTitle(); });
    tap('again', () => { if (A.online.active && A.online.role === 'guest') A.online.toggleWish('again');
      else if (A.online.active && A.online.role === 'host') A.online.startHostGame(); else A.startPlay(true); });
    tap('change', () => { if (A.online.active && A.online.role === 'guest') A.online.toggleWish('lobby');
      else if (A.online.active && A.online.role === 'host') A.online.backToLobby(); else A.toSelect(); });
    tap('stampBtn', () => { const el = $('stamps'); el.classList.toggle('hide'); });
    $('stamps').innerHTML = STAMPS.map(s => `<button data-stamp="${s[0]}">${s[1]}</button>`).join('');
    $('stamps').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { Sound.resume(); Sound.play('ui');
      A.online.sendStamp(b.dataset.stamp); $('stamps').classList.add('hide'); }));
    for (const id of ['muteBtn', 'muteBtn2']) tap(id, () => A.setMuted(!Sound.muted));
    const fs = $('fsBtn');
    if ((!document.fullscreenEnabled && !document.webkitFullscreenEnabled) || HomeApp.installed()) fs.classList.add('hide');
    fs.addEventListener('click', () => {
      const el = document.documentElement;
      try { const r = (el.requestFullscreen || el.webkitRequestFullscreen).call(el); r && r.catch && r.catch(() => {}); } catch (e) {}
    });
  }
  setMuteLabel(m) { for (const b of document.querySelectorAll('[data-mute]')) { b.innerHTML = icon(m ? 'mute' : 'snd') + (b.dataset.label ? (m ? '音を出す' : '音を消す') : ''); b.setAttribute('aria-label', m ? '音を出す' : '音を消す'); } }

  // ---------- controls ----------
  bindControls() {
    const ctl = $('ctl'), stick = $('stick'), knob = $('knob');
    this.joy = { id: null, x: 0, y: 0, ox: 0, oy: 0 };
    this.held = { attack: false };
    // stick settings: 'float' appears where the thumb lands, 'fixed' stays in one place
    this.cs = Object.assign({ mode: 'float', size: 1, x: 90, y: 110, btn: 1 }, store.get('ctl', {}));
    const home = () => { const sal = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sal')) || 0; return { x: this.cs.x + sal, y: innerHeight - this.cs.y }; };
    const placeIdle = () => { const h = home(); stick.style.left = h.x + 'px'; stick.style.top = h.y + 'px'; };
    this.applyCtl = () => { document.documentElement.style.setProperty('--st', this.cs.size); document.documentElement.style.setProperty('--bs', this.cs.btn); stick.classList.toggle('fixed', this.cs.mode === 'fixed'); placeIdle(); };
    this.applyCtl(); addEventListener('resize', placeIdle);
    const radius = () => 56 * this.cs.size;
    ctl.addEventListener('pointerdown', e => {
      if (e.target.closest('.ab')) return;
      if (this.joy.id !== null) return;
      const fixed = this.cs.mode === 'fixed', h = home();
      if (fixed && e.clientX > innerWidth * 0.55) return; // fixed stick: only the left side of the screen moves
      e.preventDefault();
      this.joy.id = e.pointerId; this.joy.x = this.joy.y = 0;
      if (fixed) { this.joy.ox = h.x; this.joy.oy = h.y; } else { this.joy.ox = e.clientX; this.joy.oy = e.clientY; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; }
      stick.classList.add('on'); knob.style.transform = '';
      try { ctl.setPointerCapture(e.pointerId); } catch (_) {}
      Sound.resume();
      if (fixed) ctl.dispatchEvent(new PointerEvent('pointermove', { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY }));
    });
    ctl.addEventListener('pointermove', e => {
      if (e.pointerId !== this.joy.id) return;
      const R = radius();
      let dx = e.clientX - this.joy.ox, dy = e.clientY - this.joy.oy; const l = Math.hypot(dx, dy);
      if (l > R) {
        if (this.cs.mode === 'fixed') { dx *= R / l; dy *= R / l; }
        else { // let the stick follow the thumb
          this.joy.ox += dx * (1 - R / l); this.joy.oy += dy * (1 - R / l); dx *= R / l; dy *= R / l;
          stick.style.left = this.joy.ox + 'px'; stick.style.top = this.joy.oy + 'px'; }
      }
      this.joy.x = dx / R; this.joy.y = dy / R;
      knob.style.transform = `translate(${dx}px,${dy}px)`;
    });
    const end = e => { if (e.pointerId !== this.joy.id) return; this.joy.id = null; this.joy.x = this.joy.y = 0; knob.style.transform = ''; stick.classList.remove('on'); placeIdle(); };
    ctl.addEventListener('pointerup', end); ctl.addEventListener('pointercancel', end);
    const btn = (id, down, up) => {
      const el = $(id); const ids = new Set();
      el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); ids.add(e.pointerId); el.classList.add('press'); try { el.setPointerCapture(e.pointerId); } catch (_) {} Sound.resume(); down(); });
      const u = e => { if (!ids.has(e.pointerId)) return; ids.delete(e.pointerId); if (!ids.size) { el.classList.remove('press'); up && up(); } };
      el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('lostpointercapture', u);
    };
    const P = () => this.app.game.player;
    btn('bAtk', () => this.held.attack = true, () => this.held.attack = false);
    btn('bSk', () => { if (P()) P().input.skill = true; });
    btn('bSp', () => { if (P()) P().input.special = true; });
    btn('bRoll', () => { if (P()) P().input.roll = true; });
    btn('bSwap', () => this.app.game.swapNext());
    btn('bRev', () => { if (P()) P().input.taps++; });
    btn('bDash', () => this.held.dash = true, () => this.held.dash = false);
    $('party').addEventListener('pointerdown', e => { const el = e.target.closest('.pm'); if (!el || this.app.mode !== 'play') return; e.preventDefault();
      const h = this.app.game.heroes.find(x => x.kind === el.id.slice(3)); if (h) this.app.game.swapTo(h); });
    // keyboard
    this.keys = {};
    addEventListener('keydown', e => {
      if (e.repeat) { this.keys[e.code] = true; return; }
      this.keys[e.code] = true; const p = P(); Sound.resume();
      if (e.code === 'Escape' || e.code === 'KeyP') { if (this.app.mode === 'play') this.app.pause(!this.app.paused); }
      if (!p || this.app.mode !== 'play') return;
      if (e.code === 'KeyK' || e.code === 'KeyX') p.input.skill = true;
      if (e.code === 'KeyL' || e.code === 'KeyC') p.input.special = true;
      if (e.code === 'Space' || e.code === 'ShiftLeft') { p.input.roll = true; e.preventDefault(); }
      if (e.code === 'KeyQ' || e.code === 'Tab') { this.app.game.swapNext(); e.preventDefault(); }
      if (e.code === 'KeyE') p.input.taps++;
    });
    addEventListener('keyup', e => { this.keys[e.code] = false; });
    addEventListener('blur', () => { this.keys = {}; this.held.attack = false; this.held.dash = false; });
    document.addEventListener('gesturestart', e => e.preventDefault());
    document.addEventListener('dblclick', e => e.preventDefault());
  }
  readInput(p) {
    const K = this.keys;
    let x = this.joy.x, y = this.joy.y;
    const kx = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0), ky = (K.KeyS || K.ArrowDown ? 1 : 0) - (K.KeyW || K.ArrowUp ? 1 : 0);
    if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; }
    const l = Math.hypot(x, y); if (l < 0.18) { x = 0; y = 0; }
    // screen space -> world (camera looks toward -z)
    p.input.mx = x; p.input.mz = y;
    p.input.attack = this.held.attack || !!K.KeyJ || !!K.KeyZ;
    p.input.dash = !!this.held.dash || !!K.KeyF || !!K.ShiftRight;
  }

  // ---------- HUD ----------
  setupHUD(game) {
    const nm = game.names, mirror = this.app.mode === 'mirror';
    const owner = h => !nm ? '' : mirror ? (h.slot === 0 ? nm[1] : h.slot === 1 ? nm[0] : '') : (h === game.players[0] ? nm[0] : h === game.players[1] ? nm[1] : '');
    $('party').innerHTML = game.heroes.map(h => `<div class="pm ${h === game.player ? 'me' : h.isPlayer ? 'p2' : ''} ${owner(h) ? 'named' : ''}" id="pm_${h.kind}" style="--c:${h.def.color}"><div class="face">${this.thumbImg(h.kind) || `<b>${h.def.name[0]}</b>`}</div><div><div class="nm"><span>${h.def.name}${owner(h) ? `<em>${esc(cleanName(owner(h)))}</em>` : ''}</span><small>Lv${h.lv || 1}</small><b class="hpv"></b></div><div class="hp"><i class="lag"></i><i class="cur"></i></div><div class="sh"><i></i></div></div></div>`).join('');
    this.pm = {}; game.heroes.forEach(h => { const el = $('pm_' + h.kind); this.pm[h.kind] = { el, hp: el.querySelector('.hp .cur'), lag: el.querySelector('.hp .lag'), g: el.querySelector('.sh i'), v: el.querySelector('.hpv'), lv: -1, lw: -1, lg: -1, low: null, down: null }; });
    $('bSk').setAttribute('aria-label', '技 ' + game.player.def.skill);
    // HUD parts are looked up once here, not every frame (lighter on phones)
    this.el = {}; for (const id of ['bSp','bSk','bRoll','bSwap','bRev','bDash','stamW','skSec','timeTx','waveTx','bossbar','bossPc','bossHp','bossBk','bossSpWrap','bossSp','objArrow','banner','cutin','hurt','nums','bossIntro']) this.el[id] = $(id); this.el.bossName = document.querySelector('#bossbar .bn');
    this.revShown = null; this.revLabel = ''; this.stQ = -1; this.stPos = ''; this.oaPos = ''; this.oaAng = null; this.stTired = null; this.stShown = null; this.stFull = 0; $('stamW').classList.add('hide'); $('objArrow').classList.add('hide'); this.oaShown = false; this.skSec = -1; this.spReady = null; $('bossIntro').classList.add('hide'); this.lastBossName = '';
    $('bossbar').classList.add('hide'); $('bossbar').classList.remove('mission'); $('bossSpWrap').style.display = 'none'; // only アケボノ has this bar: it stayed on in a mission played after that fight
    this.lastBoss = -1; this.lastTime = ''; this.lastWave = ''; this.hudQ = {}; this.bossBkQ = -1; this.bossSpQ = -1; this.bossSpKind = null;
    for (const k in this.tags) { this.tags[k].remove(); } this.tags = {};
    this.nums.forEach(n => { n.op = 0; n.el.style.opacity = 0; this.numPool.push(n); }); this.nums = [];
  }
  updateHUD(game, cam, dt) {
    for (const h of game.heroes) {
      const p = this.pm[h.kind]; if (!p) continue;
      const w = Math.round(h.hp / h.maxHp * 100), gg = Math.round(h.gauge);
      if (w !== p.lw) { p.hp.style.width = w + '%'; p.lag.style.width = w + '%'; p.lw = w; const low = w < 30; if (low !== p.low) { p.hp.classList.toggle('low', low); p.low = low; } }
      if (h === game.player) { const hv = Math.max(0, Math.round(h.hp)); if (hv !== p.lv) { p.v.textContent = hv.toLocaleString() + ' / ' + Math.round(h.maxHp).toLocaleString(); p.lv = hv; } }
      if (gg !== p.lg) { p.g.style.width = gg + '%'; p.lg = gg; }
      if (h.downed !== p.down) { p.el.classList.toggle('down', h.downed); p.down = h.downed; }
      // downed tag with revive progress
      if (h.downed && game.state === 'play') {
        let tg = this.tags[h.kind];
        if (!tg) { tg = this.tags[h.kind] = document.createElement('div'); tg.className = 'tag'; tg.innerHTML = `${h.def.name} たすけて！<i><b></b></i>`; tg._bar = tg.querySelector('b'); tg._rw = -1; this.el.nums.appendChild(tg); }
        const rw = Math.round(h.revive * 100); if (rw !== tg._rw) { tg._rw = rw; tg._bar.style.width = rw + '%'; }
        this.place(tg, h.pos.x, 1.4, h.pos.z, cam);
      } else if (this.tags[h.kind]) { this.tags[h.kind].remove(); delete this.tags[h.kind]; }
    }
    const p = game.player;
    if (p) {
      const sp = this.el.bSp; const ready = p.gauge >= 100;
      if (ready !== this.spReady) { sp.classList.toggle('ready', ready); if (ready && this.spReady === false) this.popBtn(sp); this.spReady = ready; }
      // cooldown/gauge rings: write the style only when the visible step changes (lighter on phones)
      const ring = (id, prop, v) => { const q = Math.round(Math.max(0, Math.min(1, v)) * 200); if (this.hudQ[id] !== q) { this.hudQ[id] = q; this.el[id].style.setProperty(prop, (q / 200).toFixed(3)); } };
      ring('bSp', '--g', p.gauge / 100);
      ring('bSk', '--p', p.cd.skill / p.skillCd);
      ring('bRoll', '--p', p.cd.roll / 1.0);
      ring('bSwap', '--p', game.swapCd / 1.2);
      // one mash button for every rescue: revive a fallen ally, free a caught/frozen ally, or break out yourself
      const revMode = game.state !== 'play' ? '' : p.trapped > 0 ? (p.frozen ? '連打で割る' : '連打で出る') : game.nearTrapped(p) ? '連打で助ける' : game.nearDowned(p) ? '連打で起こす' : '';
      if (!!revMode !== this.revShown) { this.el.bRev.classList.toggle('hide', !revMode); this.revShown = !!revMode; }
      if (revMode && revMode !== this.revLabel) { this.revLabel = revMode; const lb = this.el.bRev.querySelector('small'); if (lb) lb.textContent = revMode; }
      // stamina for running: the ring around the dash button, and a small wheel beside the character while it is not full
      const st = Math.max(0, Math.min(1, (p.stamina ?? STAMINA.max) / STAMINA.max)), sq = Math.round(st * 50), tired = !!p.tired, low = !tired && st < 0.35;
      if (sq !== this.stQ || tired !== this.stTired) { const bd = this.el.bDash, w = this.el.stamW; bd.style.setProperty('--s', (sq / 50).toFixed(2)); w.style.setProperty('--s', (sq / 50).toFixed(2));
        bd.classList.toggle('tired', tired); bd.classList.toggle('low', low); w.classList.toggle('tired', tired); w.classList.toggle('low', low); this.stQ = sq; this.stTired = tired; }
      this.stFull = st >= 1 && !tired ? (this.stFull || 0) + dt : 0;
      const showW = game.state === 'play' && p.active && this.stFull < 0.8;
      if (showW !== this.stShown) { this.el.stamW.classList.toggle('hide', !showW && this.stFull > 1.2); this.el.stamW.classList.toggle('fade', !showW); this.stShown = showW; }
      if (showW) { this.v3.set(p.pos.x, p.heightY * 0.55, p.pos.z).project(cam); const pos = Math.round((this.v3.x * 0.5 + 0.5) * innerWidth + 30) + ',' + Math.round((-this.v3.y * 0.5 + 0.5) * innerHeight);
        if (pos !== this.stPos) { this.stPos = pos; this.el.stamW.style.transform = `translate(${pos.replace(',', 'px,')}px)`; } }
      // the skill: seconds left while it cools, then a pop and a ring the moment it is ready again
      const sec = p.cd.skill > 0 ? Math.ceil(p.cd.skill) : 0;
      if (sec !== this.skSec) { const b = this.el.bSk; this.el.skSec.textContent = sec || ''; b.classList.toggle('cooling', sec > 0); if (!sec && this.skSec > 0) this.popBtn(b); this.skSec = sec; }
    }
    const left = Math.max(0, (game.mission ? game.mission.def.time : TIME_LIMIT) - game.clock), ts = Math.floor(left / 60) + ':' + String(Math.floor(left % 60)).padStart(2, '0');
    if (ts !== this.lastTime) { this.el.timeTx.textContent = ts; this.lastTime = ts; this.el.timeTx.style.color = left < 60 ? '#ff8a7a' : ''; }
    const wv = game.mission ? game.mission.def.name : game.waveIdx < 0 ? 'じゅんび' : ((game.waves || WAVES)[game.waveIdx] || WAVES[WAVES.length - 1]).title;
    const bn = game.boss ? game.boss.def.name : ''; if (!game.mission && bn !== this.lastBossName) { if (bn && game.state === 'play') this.bossIntro(game.boss); this.lastBossName = bn; this.el.bossName.textContent = bn; }
    if (wv !== this.lastWave) { this.el.waveTx.textContent = wv; this.lastWave = wv; }
    const b = game.boss && game.boss.alive ? game.boss : null;
    if (game.mission) { // the mission's own bar: what to keep safe, or how many lanterns are lit
      const mb = game.mission.bar(); if (this.lastBoss < 0) { this.el.bossbar.classList.remove('hide'); this.el.bossbar.classList.add('mission'); }
      if (mb.name !== this.lastBossName) { this.lastBossName = mb.name; this.el.bossName.textContent = mb.name; }
      const bw = (mb.frac * 100).toFixed(1); if (bw !== this.lastBoss) { this.el.bossPc.textContent = ''; this.el.bossHp.style.width = bw + '%'; this.lastBoss = bw; }
      const bk = Math.round((mb.sub || 0) * 200); if (bk !== this.bossBkQ) { this.bossBkQ = bk; this.el.bossBk.style.width = (bk / 2) + '%'; }
    } else if (b) {
      if (this.lastBoss < 0) this.el.bossbar.classList.remove('hide');
      const bw = (b.hp / b.maxHp * 100).toFixed(1); if (bw !== this.lastBoss) { this.el.bossPc.textContent = Math.ceil(b.hp / b.maxHp * 100) + '%'; this.el.bossHp.style.width = bw + '%'; this.lastBoss = bw; }
      const bk = Math.round((b.breakStun > 0 ? 1 : b.breakVal / b.breakMax) * 200); if (bk !== this.bossBkQ) { this.bossBkQ = bk; this.el.bossBk.style.width = (bk / 2) + '%'; }
      const sp = b.spGauge || 0, spQ = Math.round(sp * 2);
      if (b.kind !== this.bossSpKind) { this.bossSpKind = b.kind; this.el.bossSpWrap.style.display = b.kind === 'akebo' ? '' : 'none'; }
      if (spQ !== this.bossSpQ) { this.bossSpQ = spQ; this.el.bossSp.style.width = (spQ / 2) + '%'; this.el.bossSpWrap.classList.toggle('full', sp >= 95); }
    } else if (this.lastBoss !== -1) { this.el.bossbar.classList.add('hide'); this.lastBoss = -1; this.bossBkQ = -1; this.bossSpQ = -1; this.bossSpKind = null; }
    // an arrow at the screen edge toward the mission's goal when it is out of sight
    const fp = game.mission && game.state === 'play' ? game.mission.focus() : null, oa = this.el.objArrow;
    if (fp) {
      this.v3.set(fp.x, 1.5, fp.z).project(cam); let x = this.v3.x, y = this.v3.y; const behind = this.v3.z > 1; if (behind) { x = -x; y = -y; }
      const out = behind || Math.abs(x) > 0.86 || Math.abs(y) > 0.8;
      if (out !== this.oaShown) { oa.classList.toggle('hide', !out); this.oaShown = out; if (out) { this.oaPos = ''; this.oaAng = null; (oa._b || (oa._b = oa.querySelector('b'))).textContent = game.mission.id === 'maigo' ? '迷' : '灯'; } }
      if (out) { const k = Math.min(0.86 / Math.abs(x || 1e-3), 0.78 / Math.abs(y || 1e-3), 1); const sx = (x * k * 0.5 + 0.5) * innerWidth, sy = Math.min(innerHeight * 0.6, (-y * k * 0.5 + 0.5) * innerHeight); // kept above the stick and buttons
        const pos = Math.round(sx) + ',' + Math.round(sy); if (pos !== this.oaPos) { this.oaPos = pos; oa.style.transform = `translate(${pos.replace(',', 'px,')}px)`; }
        const ang = Math.round(Math.atan2(x, y) * 180 / Math.PI); if (ang !== this.oaAng) { this.oaAng = ang; (oa._i || (oa._i = oa.querySelector('i'))).style.setProperty('--a', ang + 'deg'); } }
    } else if (this.oaShown) { oa.classList.add('hide'); this.oaShown = false; }
    // floating numbers
    this.hudB = this.app.portrait ? (this.lastBoss === -1 ? 104 : 148) : 0;
    for (let i = this.nums.length - 1; i >= 0; i--) {
      const n = this.nums[i]; n.t += dt;
      const f = n.t / n.life;
      if (f >= 1) { if (n.op !== 0) { n.op = 0; n.el.style.opacity = 0; } this.nums.splice(i, 1); this.numPool.push(n); continue; }
      this.v3.set(n.x, n.y + f * 1.2, n.z).project(cam);
      if (this.v3.z > 1) { if (n.op !== 0) { n.op = 0; n.el.style.opacity = 0; } continue; }
      const sx = (this.v3.x * 0.5 + 0.5) * innerWidth + n.dx, sy = (-this.v3.y * 0.5 + 0.5) * innerHeight;
      const sc = f < 0.15 ? 0.6 + f / 0.15 * 0.6 : 1.2 - Math.min(0.2, (f - 0.15));
      // whole pixels and small scale steps only: skip the style write when nothing visible moved (lighter on phones)
      const tp = Math.round(sx) + ',' + Math.round(sy) + ',' + Math.round(sc * 50);
      if (tp !== n.tp) { n.tp = tp; n.el.style.transform = `translate(${Math.round(sx)}px,${Math.round(sy)}px) translate(-50%,-50%) scale(${(Math.round(sc * 50) / 50).toFixed(2)})`; }
      // opacity in visible steps only: most of a number's life it is fully opaque, so skip the style write
      const op = sy < this.hudB ? 0 : f > 0.7 ? Math.round((1 - f) / 0.3 * 20) / 20 : 1; // never over the names and bars
      if (op !== n.op) { n.op = op; n.el.style.opacity = op; }
    }
    // banner / cutin / hurt timers
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.el.banner.classList.remove('on'); }
    if (this.cutT > 0) { this.cutT -= dt; if (this.cutT <= 0) this.el.cutin.classList.remove('on'); }
    if (this.hurtT > 0) { this.hurtT -= dt; if (this.hurtT <= 0) this.el.hurt.classList.remove('on'); }
  }
  place(el, x, y, z, cam) {
    this.v3.set(x, y, z).project(cam);
    const px = Math.round((this.v3.x * 0.5 + 0.5) * innerWidth), py = Math.round((-this.v3.y * 0.5 + 0.5) * innerHeight), tp = px + ',' + py;
    if (tp !== el._tp) { el._tp = tp; el.style.transform = `translate(${px}px,${py}px) translate(-50%,-100%)`; }
  }
  dmgNumber(x, y, z, v, kind) {
    if (this.nums.length > 45) { const o = this.nums.shift(); o.op = 0; o.el.style.opacity = 0; this.numPool.push(o); }
    let n = this.numPool.pop();
    if (!n) { const el = document.createElement('div'); (this.el && this.el.nums || $('nums')).appendChild(el); n = { el }; }
    n.el.className = 'num ' + kind; n.el.textContent = v;
    n.op = -1; n.tp = ''; n.x = x; n.y = y; n.z = z; n.t = 0; n.life = kind === 'crit' ? 0.9 : 0.75; n.dx = (Math.random() - 0.5) * 30;
    this.nums.push(n);
  }
  floatText(x, y, z, text, kind) { this.dmgNumber(x, y, z, text, kind || 'buff'); }
  banner(text, kind) {
    const b = $('banner'); b.textContent = text;
    b.className = 'on ' + (kind === 'warn' ? 'warn small' : kind === 'big' ? '' : kind || '') + (this.app.mode === 'title' || this.app.mode === 'select' ? ' menu' : '');
    this.bannerT = kind === 'warn' ? 1.6 : kind === 'small' ? 2.0 : 1.5; // the wave banner is short, so the fight is seen
  }
  cutIn(a) {
    const c = $('cutin'); c.style.setProperty('--c', a.def.color);
    $('cutWho').textContent = a.def.name + (a.isPlayer ? ' の必殺わざ' : ' の必殺');
    $('cutMove').textContent = a.def.special + '！';
    $('cutFace').src = this.thumbImg(a.kind) ? this.app.pv.thumb(a.kind) : '';
    if (a.isPlayer) { const f = $('flash'); f.classList.remove('on'); void f.offsetWidth; f.classList.add('on'); }
    c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); this.cutT = a.isPlayer ? 1.2 : 0.9;
  }
  popBtn(b) { b.classList.remove('rdy'); void b.offsetWidth; b.classList.add('rdy'); clearTimeout(b._rdy); b._rdy = setTimeout(() => b.classList.remove('rdy'), 650); }
  // a boss walks in: ink bands, its name brushed large, its stars
  bossIntro(b) {
    const m = BOSSES[b.kind] || {}, el = $('bossIntro');
    $('biTitle').textContent = m.title || ''; $('biName').textContent = b.def.name; $('biStars').textContent = '★'.repeat(m.stars || 0);
    el.style.setProperty('--bc', m.color || '#c8361e');
    $('banner').classList.remove('on'); this.bannerT = 0; // the wave banner gives way to the entrance
    el.classList.add('hide'); void el.offsetWidth; el.classList.remove('hide');
    clearTimeout(this.biT); this.biT = setTimeout(() => el.classList.add('hide'), 2900);
  }
  hurtFlash() { $('hurt').classList.add('on'); this.hurtT = 0.12; }
  resFigure() { const [k, win] = this.resBest, pv = this.app.pv; pv.modal = true; pv.key = null; pv.mount($('resStage'), k, this.gearFor()[k] || [], true); if (pv.anim) pv.anim.setLoop(win ? 'wave' : null); }
  showStamps(on) { $('stampBtn').classList.toggle('hide', !on); if (!on) $('stamps').classList.add('hide'); }
  renderResultWish() {
    const on = this.app.online, guest = on.active && on.role === 'guest';
    if (guest) {
      $('again').textContent = on.againWish ? 'もう一回したい！' : 'もう一回したい';
      $('change').textContent = on.lobbyWish ? 'ロビーへ行きたい！' : 'ロビーへ行きたい';
      $('resWait').textContent = '希望をホストに伝えられます。次を決めるのはホストです。';
    } else if (on.active && on.role === 'host') {
      const g = on.guestPeer(), p = g && g.presence;
      $('resWait').classList.toggle('hide', !(p && (p.ag || p.lb)));
      if (p && (p.ag || p.lb)) $('resWait').textContent = (cleanName(p.nm) || 'なかま') + 'は「' + (p.ag ? 'もう一回したい' : 'ロビーへ行きたい') + '」と言っています。';
    }
  }
  showResult(r, mirror) {
    if (mirror) r = sanitizeResult(r);
    const on = this.app.online && this.app.online.active, guest = on && this.app.online.role === 'guest';
    $('again').classList.remove('hide'); $('change').classList.remove('hide'); $('resWait').classList.toggle('hide', !on);
    $('leaveRoom').classList.toggle('hide', !on); $('craftBtn3').classList.toggle('hide', on);
    $('again').textContent = 'もう一度';
    $('change').textContent = on && !guest ? 'ロビーへ' : '隊を変える';
    this.renderResultWish();
    // the same result may arrive again after a reconnect: rewards are given once per result id
    const claimed = store.get('claimed', []), already = !!(r.rid && Array.isArray(claimed) && claimed.includes(r.rid));
    $('resClaim').classList.toggle('hide', !already);
    // experience first, so each row can show the level it ended on
    const ups = {};
    if (!already && r.xp > 0 && Array.isArray(r.party)) {
      const xp = store.get('xp', {}), eqAll = store.get('equip', {}), add = Math.min(XP_CAP, r.xp | 0);
      for (const p of r.party) { if (!HEROES[p.kind]) continue; const before = levelFromXp(xp[p.kind] || 0).lv; xp[p.kind] = (xp[p.kind] || 0) + add; const after = levelFromXp(xp[p.kind]).lv, u = ups[p.kind] = { add, lv: after };
        if (after > before) { const e = eqAll[p.kind] || {}, s0 = heroStats(p.kind, before, [e.w, e.c]), s1 = heroStats(p.kind, after, [e.w, e.c]); u.from = before; u.hp = s1.hp - s0.hp; u.atk = s1.atk - s0.atk; } }
      store.set('xp', xp); this.buildCards();
    }
    setTimeout(() => {
      if (this.app.game.state !== 'result') return;
      $('result').classList.toggle('win', !!r.win);
      $('cutin').classList.remove('on'); $('banner').classList.remove('on'); this.cutT = this.bannerT = 0;
      $('resTitle').textContent = r.mission ? (r.win ? 'ミッション成功' : 'ミッション失敗') : r.win ? 'おばけ退治 成功' : (r.time >= TIME_LIMIT ? '時間切れ' : '全滅してしまった');
      const df0 = ['normal', 'hard', 'oni'].includes(r.diff) ? r.diff : guest ? ((this.app.online.hostPeer() && this.app.online.hostPeer().presence.diff) || 'normal') : on ? this.app.online.diff : this.app.diff;
      const who = r.mission ? (MISSIONS[r.mission] || {}).name : (ENEMIES[r.boss] || {}).name;
      $('resWho').innerHTML = who ? `${who}<span class="rdiff ${df0}">${DIFFS[df0].label}</span>` : '';
      $('resRank').textContent = r.win ? r.rank : '残念';
      const mm = Math.floor(r.time / 60) + '分' + String(r.time % 60).padStart(2, '0') + '秒';
      $('resSum').innerHTML = `<div><span>タイム</span>${mm}</div><div><span>ダウン</span>${r.downs}回</div><div><span>${r.mission ? 'ミッション' : '到達'}</span>${r.mission ? MISSIONS[r.mission].name : r.win ? 'ボス撃破' : (wavesFor(r.boss)[Math.min(r.waveReached, WAVES.length) - 1] || WAVES[0]).title}</div>`;
      const mx = Math.max(...r.party.map(p => p.dmg + p.heal)) || 1;
      $('resBars').innerHTML = r.party.map((p, i) => { const u = ups[p.kind], h = HEROES[p.kind], src = h && this.thumbImg(p.kind) ? this.app.pv.thumb(p.kind) : '';
        const sub = [u && u.from ? `体力+${u.hp} 攻撃+${u.atk}` : '', p.heal ? '回復 ' + p.heal.toLocaleString() : ''].filter(Boolean).join('　');
        return `<div class="bar" style="--c:${h ? h.color : p.color};animation-delay:${(1.45 + i * 0.18).toFixed(2)}s">${src ? `<img class="face" alt="" src="${src}">` : '<span class="face"></span>'}<div class="n">${p.name}${u ? (u.from ? `<span class="up">Lv${u.from}→${u.lv}</span>` : `<small>Lv${u.lv}</small>`) : ''}</div><div class="v">${p.dmg.toLocaleString()}</div>
          <div class="t"><i style="width:${((p.dmg + p.heal) / mx * 100).toFixed(1)}%"></i></div><div class="x">${sub}</div></div>`; }).join('');
      // rewards in one place: experience first, then the materials, under one heading
      const lootChips = MAT_ORDER.filter(m => r.loot && r.loot[m]).map((m, i) => matChip(m, '+' + r.loot[m]).replace('style="', `style="animation-delay:${(1.1 + i * 0.12).toFixed(2)}s;`)).join('');
      const xpChip = r.xp > 0 ? `<span class="mat xp" style="--mc:#ffc866">経験値<b>+${Math.min(XP_CAP, r.xp | 0).toLocaleString()}</b></span>` : '';
      $('resLoot').innerHTML = xpChip || lootChips ? `<div class="rloot-h">ごほうび</div>${xpChip}${lootChips}` : '';
      // the best of the four stands in front of the lantern
      const best = HEROES[r.mvp] ? r.mvp : (r.party.find(p => HEROES[p.kind]) || {}).kind;
      $('resMvp').innerHTML = best && r.win ? `<b>MVP</b>${HEROES[best].name}` : best ? 'あきらめずに、もう一度' : '';
      $('result').classList.remove('hide', 'skip');
      // tempo: title and rank pop, then rewards count up, then the party one by one; a tap shows everything at once
      const xpEl = $('resLoot').querySelector('.mat.xp b'), xpFull = Math.min(XP_CAP, r.xp | 0);
      let counted = false;
      const finishCount = () => { if (xpEl && !counted) { counted = true; xpEl.textContent = '+' + xpFull.toLocaleString(); } };
      if (xpEl && xpFull > 0) { const t0 = performance.now() + 1000;
        const tick = now => { if (counted || this.app.game.state !== 'result') return;
          const k = Math.min(1, Math.max(0, (now - t0) / 650));
          xpEl.textContent = '+' + Math.round(xpFull * k).toLocaleString();
          if (k < 1) requestAnimationFrame(tick); else counted = true; };
        requestAnimationFrame(tick); setTimeout(finishCount, 2000); }
      $('result').onclick = e => { if (e.target.closest('button')) return; $('result').classList.add('skip'); finishCount(); };
      if (best) { this.resOn = true; this.resBest = [best, !!r.win]; this.resFigure(); }
      $('hud').classList.add('hide'); $('ctl').classList.add('hide');
    }, r.win ? 2200 : 1400);
    if (!already && r.loot) { const mats = store.get('mats', {}); for (const m in r.loot) mats[m] = (mats[m] || 0) + r.loot[m]; store.set('mats', mats); }
    if (!already && r.rid) store.set('claimed', [...(Array.isArray(claimed) ? claimed : []), r.rid].slice(-50));
    if (r.win) {
      // what was really fought and how hard, as the host's result says: in a room neither has to match what this phone has picked for playing alone
      const df = ['normal', 'hard', 'oni'].includes(r.diff) ? r.diff : guest ? ((this.app.online.hostPeer() && this.app.online.hostPeer().presence.diff) || 'normal') : on ? this.app.online.diff : this.app.diff;
      const best = store.get('best', {}); const order = ['C', 'B', 'A', 'S'];
      const k = on ? this.app.online.hero : this.app.party[0]; const tag = r.rank + (df === 'hard' ? '+' : df === 'oni' ? '++' : '');
      const old = best[k]; const score = s => s ? order.indexOf(s[0]) + (s.length - 1) * 4 : -1;
      if (score(tag) > score(old)) { best[k] = tag; store.set('best', best); this.buildCards(); }
      const ck = r.mission ? 'm:' + r.mission : r.boss || (on ? this.app.online.boss : this.app.boss);
      if (ck && (BOSSES[ck] || r.mission)) { const cleared = store.get('cleared', {}) || {}; cleared[ck] = cleared[ck] || {};
        if (score(r.rank) > score(cleared[ck][df])) { cleared[ck][df] = r.rank; store.set('cleared', cleared); } }
    }
  }
}

function sanitizeResult(r) {
  const n = v => Math.max(0, Math.min(1e7, Math.round(+v || 0)));
  const party = (Array.isArray(r.party) ? r.party : []).filter(p => p && HEROES[p.kind]).slice(0, 4)
    .map(p => ({ kind: p.kind, name: HEROES[p.kind].name, color: HEROES[p.kind].color, dmg: n(p.dmg), heal: n(p.heal), downs: n(p.downs), revives: n(p.revives) }));
  const loot = {}; for (const m of MAT_ORDER) loot[m] = Math.min(20, n(r.loot && r.loot[m]));
  return { rid: typeof r.rid === 'string' && /^[A-Za-z0-9-]{1,40}$/.test(r.rid) ? r.rid : '', xp: Math.min(XP_CAP, n(r.xp)), win: !!r.win, time: n(r.time), party, downs: n(r.downs), rank: ['S', 'A', 'B', 'C', '-'].includes(r.rank) ? r.rank : '-', mvp: HEROES[r.mvp] ? r.mvp : '', waveReached: Math.min(5, n(r.waveReached)), loot, mission: MISSIONS[r.mission] ? r.mission : null, boss: BOSS_ORDER.includes(r.boss) ? r.boss : null, diff: ['normal', 'hard', 'oni'].includes(r.diff) ? r.diff : null };
}

// the numbers a hero really fights with: base stats grown by level, then by gear
function heroStats(k, lv, ids) { const h = HEROES[k], m = gearMods((ids || []).filter(Boolean));
  return { hp: Math.round(h.hp * m.hp * levelHp(lv)), atk: Math.round(h.atk * m.atk * levelAtk(lv)), crit: Math.round(m.crit * 100), dr: Math.round(m.dr * 100) }; }
function levelOf(kind) { const xp = store.get('xp', {}); return levelFromXp(xp[kind] || 0); }
function levelsMap() { const m = {}; for (const k of HERO_ORDER) m[k] = levelOf(k).lv; return m; }
