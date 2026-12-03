/* hj-bible-v5 — 성경 읽기 앱 서비스 워커
   · index.html·./·data/*.json: Network-First.
     온라인일 때는 항상 서버의 최신본을 먼저 받고(HTTP 캐시 무시), 네트워크가
     실패했을 때만 캐시로 대신한다. 아이폰 사파리가 옛 index.html을 계속 물고
     있어서 새 본문(각주)이 안 뜨던 문제를 없앤다.
   · 아이콘 등 나머지 정적 자원: Cache-First + 뒤에서 갱신.
   · CACHE 이름이 바뀌면 이전 버전 캐시는 모두 삭제한다. */
const CACHE = 'hj-bible-v12';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './data/index.json',
  './data/weekly.json',
  './data/daily/2026-11.json',
  './data/daily/2026-12.json',
  './data/daily/2027-01.json',
  './data/daily/2027-02.json',
  './data/daily/2027-03.json',
  './data/daily/2027-04.json',
  './data/daily/2027-05.json',
  './data/daily/2027-06.json',
  './data/daily/2027-07.json',
  './data/daily/2027-08.json',
  './data/daily/2027-09.json',
  './data/daily/2027-10.json',
  './data/daily/2027-11.json',
  './data/daily/2027-12.json'
];

// 항상 최신본이어야 하는 자원인가? (HTML, 앱 셸, 본문·주간·일용할성구 JSON)
function freshFirst(req){
  const url = new URL(req.url);
  if(req.mode === 'navigate' || req.destination === 'document') return true;
  return /\.(html|json|webmanifest)$/.test(url.pathname) || url.pathname.endsWith('/');
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' }))).catch(() => {});
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);
  if(url.origin !== location.origin) return;

  if(freshFirst(req)){
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try{
        const res = await fetch(req, { cache: 'no-store' });
        if(res && res.ok) c.put(req, res.clone()).catch(() => {});
        return res;
      }catch(_){
        const hit = await c.match(req, { ignoreSearch: true });
        if(hit) return hit;
        if(req.mode === 'navigate'){
          return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
        }
        return Response.error();
      }
    })());
    return;
  }

  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if(hit){
      fetch(req).then(res => { if(res && res.ok) c.put(req, res.clone()).catch(() => {}); }).catch(() => {});
      return hit;
    }
    try{
      const res = await fetch(req);
      if(res && res.ok) c.put(req, res.clone()).catch(() => {});
      return res;
    }catch(_){
      return Response.error();
    }
  })());
});
