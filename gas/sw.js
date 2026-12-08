/* ============================================================
   도시가스 사용량 · 오프라인(PWA) 서비스 워커
   ------------------------------------------------------------
   · 모든 경로를 상대 경로(./)로만 다뤄서 /gas/, /mynyhouse/gas/,
     루트 / 어디에 올려도 그대로 동작한다. (sw.js 위치가 곧 기준 경로)
   · 앱 셸 5개 파일을 install 때 미리 캐시하고 화면 이동은 캐시 우선
     → 비행기 모드·지하철에서도 첫 화면이 바로 열린다.
   · 파일을 고쳐 다시 올릴 때는 아래 VERSION을 올린다(v2 → v3).
   · v2: 계량기 지침 입력 방식으로 개편(2026-12-02) — 예전 v1 캐시는 activate 때 삭제.
   · v3: 날짜 기록마다 저장한 시각(at)을 남기고 바텀시트에 표시(2026-12-09).
   · 캐시 이름은 hj-gaslog-v2 — 같은 도메인에 올린 다른 앱(작업일지)의
     캐시와 섞이지 않도록 접두사를 완전히 분리했다.
   ============================================================ */

var VERSION = "v3";
var CACHE_NAME = "hj-gaslog-" + VERSION;
var CACHE_PREFIX = "hj-gaslog-";

/* 앱 셸: 이 5개만 있으면 오프라인에서 화면 전체가 뜬다 */
var APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png"
];

/* ---------- install: 앱 셸 미리 담기 ---------- */
self.addEventListener("install", function (event) {
  event.waitUntil((async function () {
    var cache = await caches.open(CACHE_NAME);
    /* 하나가 실패해도 나머지는 담기도록 파일별로 처리 */
    await Promise.all(APP_SHELL.map(async function (url) {
      try {
        var res = await fetch(new Request(url, { cache: "reload", credentials: "same-origin" }));
        if (res && (res.ok || res.type === "opaque")) {
          await cache.put(url, res.clone());
        }
      } catch (err) {
        /* 이 파일은 다음 접속 때 담는다 */
      }
    }));
    await self.skipWaiting();
  })());
});

/* ---------- activate: 예전 버전 캐시만 정리 ---------- */
self.addEventListener("activate", function (event) {
  event.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (key) {
      if (key !== CACHE_NAME && key.indexOf(CACHE_PREFIX) === 0) {
        return caches.delete(key);
      }
      return null;
    }));
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.disable(); } catch (err) {}
    }
    await self.clients.claim();
  })());
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

/* ---------- fetch: 캐시 우선, 없으면 네트워크 ---------- */
self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;  /* 외부 요청은 건드리지 않는다 */

  var isDoc = req.mode === "navigate" || req.destination === "document";

  event.respondWith((async function () {
    var cache = await caches.open(CACHE_NAME);

    /* 1) 캐시에 있으면 바로 (?v=1·#해시가 붙어도 같은 파일로 본다) */
    var hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;

    /* 2) 화면 이동은 index.html 캐시로 */
    if (isDoc) {
      var idx = await cache.match("./index.html", { ignoreSearch: true });
      if (!idx) idx = await cache.match("./", { ignoreSearch: true });
      if (idx) return idx;
    }

    /* 3) 네트워크 */
    try {
      var res = await fetch(req);
      if (res && res.ok && res.type === "basic") {
        cache.put(req, res.clone()).catch(function () {});
      }
      return res;
    } catch (err) {
      /* 4) 오프라인 마지막 보루 */
      var fb = await cache.match("./index.html", { ignoreSearch: true });
      if (!fb) fb = await cache.match("./", { ignoreSearch: true });
      if (isDoc && fb) return fb;

      return new Response("오프라인 상태입니다. 홈 화면의 ‘도시가스’ 아이콘으로 다시 열어 주세요.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
  })());
});
