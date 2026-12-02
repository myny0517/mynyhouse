/* hj-bible-v1 — 성경 읽기 앱 서비스 워커
   앱 셸과 일용할 성구/주간 자료는 설치 시 캐시하고,
   66권 본문 JSON은 처음 열 때 캐시해 이후 오프라인에서도 읽힙니다. */
const CACHE = 'hj-bible-v1';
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

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map(u => new Request(u, {cache: 'reload'}))).catch(() => {});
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

  const isBook = /\/data\/books\/\d{2}\.json$/.test(url.pathname);
  if(isBook){
    // cache-first: 본문은 자주 바뀌지 않음
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      if(hit) return hit;
      try{
        const res = await fetch(req);
        if(res && res.ok) c.put(req, res.clone());
        return res;
      }catch(err){
        return new Response('{}', {headers:{'Content-Type':'application/json'}});
      }
    })());
    return;
  }

  // stale-while-revalidate for the shell and other data
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    const net = fetch(req).then(res => {
      if(res && res.ok) c.put(req, res.clone());
      return res;
    }).catch(() => null);
    if(hit) return hit;
    const res = await net;
    if(res) return res;
    if(req.mode === 'navigate') return (await c.match('./index.html')) || Response.error();
    return Response.error();
  })());
});
