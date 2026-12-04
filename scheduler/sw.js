/* ============================================================
   내 스케줄러(우렁총각) 서비스 워커
   ------------------------------------------------------------
   · 모든 경로를 상대 경로(./)로만 다뤄서 /scheduler/,
     /mynyhouse/scheduler/ 어디에 올려도 그대로 동작한다.
   · 화면 문서(index.html)는 "네트워크 우선" — 온라인일 때는 항상
     새로 올린 최신본이 뜨고, 오프라인일 때만 캐시로 연다.
     (자주 패치하는 앱이라 캐시 우선으로 두면 옛 화면이 남는다)
   · 아이콘·매니페스트는 캐시 우선 후 조용히 갱신.
   · 같은 도메인의 다른 앱(가스·아처·성경)과 캐시가 섞이지 않도록
     hj-sched- 접두사를 쓴다.
   ============================================================ */

var VERSION = "v1";
var CACHE_NAME = "hj-sched-" + VERSION;
var CACHE_PREFIX = "hj-sched-";

var APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./icon-192.png",
  "./icon-512.png",
  "./icon-180.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil((async function () {
    var cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async function (url) {
      try {
        var res = await fetch(new Request(url, { cache: "reload", credentials: "same-origin" }));
        if (res && (res.ok || res.type === "opaque")) {
          await cache.put(url, res.clone());
        }
      } catch (err) { /* 다음 접속 때 담는다 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", function (event) {
  event.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (key) {
      if (key !== CACHE_NAME && key.indexOf(CACHE_PREFIX) === 0) return caches.delete(key);
      return null;
    }));
    await self.clients.claim();
  })());
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;   /* 외부(네이버 지도 등)는 그대로 */

  var isDoc = req.mode === "navigate" || req.destination === "document";

  event.respondWith((async function () {
    var cache = await caches.open(CACHE_NAME);

    /* 1) 화면 문서: 네트워크 우선 */
    if (isDoc) {
      try {
        var fresh = await fetch(req);
        if (fresh && fresh.ok) {
          cache.put("./index.html", fresh.clone()).catch(function () {});
          return fresh;
        }
        return fresh;
      } catch (err) {
        var idx = await cache.match("./index.html", { ignoreSearch: true });
        if (!idx) idx = await cache.match("./", { ignoreSearch: true });
        if (idx) return idx;
        return new Response("오프라인 상태입니다. 홈 화면의 ‘스케줄러’ 아이콘으로 다시 열어 주세요.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8" }
        });
      }
    }

    /* 2) 그 밖의 같은 사이트 파일: 캐시 우선 + 뒤에서 갱신 */
    var hit = await cache.match(req, { ignoreSearch: true });
    if (hit) {
      fetch(req).then(function (res) {
        if (res && res.ok && res.type === "basic") cache.put(req, res.clone()).catch(function () {});
      }).catch(function () {});
      return hit;
    }

    try {
      var res = await fetch(req);
      if (res && res.ok && res.type === "basic") cache.put(req, res.clone()).catch(function () {});
      return res;
    } catch (err) {
      return new Response("", { status: 504 });
    }
  })());
});
