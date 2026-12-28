// ランタン隊 service worker. Built by build.mjs, which fills in the two lines below.
// Before changing this file, read AGENTS.md (chapter 6): what an installed app keeps and how it notices an update.
// - The page itself always comes from the network when there is one, so an update is never held back;
//   the saved copy is used only without a connection (or when the network does not answer in time).
// - Heavy files (3D bodies, three.js, Tone.js, PeerJS, fonts) are kept after the first read. Their addresses carry
//   a content hash or a version number, so a changed file always has a new address and is read again.
// The player's save is in localStorage; nothing here touches it.
const BUILD = '2921be82ac';
const ASSETS = ["models/akebo-beast.glb?v=3fc16f420a","models/donbee.glb?v=23713fbdf0","models/fox.glb?v=8235caacba","models/hisame.glb?v=aa1a54d867","models/kappa.glb?v=bda6f03d40","models/lantern.glb?v=eb41b0b10a","models/oni.glb?v=7f5a78e581","models/tengu.glb?v=73886f12eb","https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js","https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js","https://cdn.jsdelivr.net/npm/tone@14.7.77/build/Tone.js"]; // every hashed model address and pinned library address of this build
const PAGE = 'lantern-page', FILES = 'lantern-files'; // the origin is shared with other pages, so only these two names are ever used
const HOME = new URL('./', self.location).href, WAIT = 4000;
const known = new Set(ASSETS.map(a => new URL(a, HOME).href));

const kind = url => {
  const u = new URL(url);
  if (known.has(u.href)) return 'file';
  if (u.host === 'fonts.gstatic.com') return 'file';
  if (u.host === 'fonts.googleapis.com') return 'css';
  return null;
};
// read a file so that its status can be seen (never store an unreadable or failed answer)
const read = url => fetch(url, url.startsWith(self.location.origin) ? {} : { mode: 'cors', credentials: 'omit' });
const good = r => r && r.ok && r.status === 200 && r.type !== 'opaque';

async function keep(url) {
  const c = await caches.open(FILES); if (await c.match(url)) return;
  const r = await read(url); if (good(r)) await c.put(url, r);
}
async function file(req) {
  const c = await caches.open(FILES), hit = await c.match(req.url); if (hit) return hit;
  let r; try { r = await read(req.url); } catch (e) { return fetch(req); }
  if (good(r)) { const copy = r.clone(); c.put(req.url, copy).catch(() => {}); }
  return r;
}
async function css(req, ev) {
  const c = await caches.open(FILES), hit = await c.match(req.url);
  const fresh = read(req.url).then(r => { if (good(r)) { const copy = r.clone(); c.put(req.url, copy).catch(() => {}); } return r; });
  if (hit) { ev.waitUntil(fresh.catch(() => {})); return hit; }
  return fresh;
}
async function page(ev) {
  const c = await caches.open(PAGE);
  let saved = null;
  const net = fetch(HOME, { cache: 'no-cache' }).then(r => { if (!good(r)) throw new Error('page ' + r.status); saved = c.put(HOME, r.clone()).catch(() => {}); return r; });
  ev.waitUntil(net.then(() => saved).catch(() => {}));
  const late = new Promise(res => setTimeout(res, WAIT));
  const first = await Promise.race([net.catch(() => null), late]);
  if (first) return first;
  return (await c.match(HOME)) || net.catch(() => fetch(ev.request));
}

self.addEventListener('install', ev => {
  self.skipWaiting();
  ev.waitUntil((async () => {
    const c = await caches.open(PAGE);
    try { const r = await fetch(HOME, { cache: 'no-cache' }); if (good(r)) await c.put(HOME, r); } catch (e) {}
  })());
});
self.addEventListener('activate', ev => ev.waitUntil((async () => {
  // drop files of earlier builds; fonts stay
  const c = await caches.open(FILES);
  for (const r of await c.keys()) if (!kind(r.url)) await c.delete(r);
  await self.clients.claim();
})()));
self.addEventListener('fetch', ev => {
  const q = ev.request; if (q.method !== 'GET') return;
  if (q.mode === 'navigate') { const u = new URL(q.url); if (u.origin + u.pathname === HOME || u.origin + u.pathname === HOME + 'index.html') ev.respondWith(page(ev)); return; }
  const k = kind(q.url);
  if (k === 'file') ev.respondWith(file(q)); else if (k === 'css') ev.respondWith(css(q, ev));
});
// files the page had already read before this worker was in charge (the very first visit)
self.addEventListener('message', ev => {
  const l = ev.data && ev.data.keep; if (!Array.isArray(l)) return;
  ev.waitUntil((async () => { for (const u of l.slice(0, 200)) { try { if (kind(u)) await keep(new URL(u).href); } catch (e) {} } })());
});
