/* Provender (repo: store-run) service worker: lets the app open offline (e.g. in a store with no signal).
   Same-origin GETs go network-first, so a deploy shows up on the next open; the cache is
   only the fallback. Firebase and font requests are cross-origin and are left alone. */
var CACHE = "storerun-shell-v4";
var SHELL = [
  "./",
  "index.html",
  "js/list-engine.js",
  "js/aisle-suggest.js",
  "js/recipe-tools.js",
  "js/sync.js",
  "js/firebase-config.js",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/logo.svg",
  "icons/favicon.svg",
  "data/sample-week.json",
  "data/library/recipes.json",
  "data/library/staples.json",
  "data/library/routing.json"
];

self.addEventListener("install", function(ev){
  ev.waitUntil(
    caches.open(CACHE).then(function(c){
      /* addAll is all-or-nothing; add one by one so a missing file can't block install */
      return Promise.all(SHELL.map(function(u){ return c.add(u).catch(function(){}); }));
    }).then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function(ev){
  ev.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function(ev){
  var req = ev.request;
  if(req.method !== "GET") return;
  var url = new URL(req.url);
  if(url.origin !== self.location.origin) return;
  ev.respondWith(
    /* no-cache: check with the server every time. Otherwise the browser can pair a new page
       with scripts it saved before an update, and screens fail to load. */
    fetch(req, { cache: "no-cache" }).then(function(res){
      if(res && res.ok){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copy); });
      }
      return res;
    }).catch(function(){
      return caches.match(req, { ignoreSearch: req.mode === "navigate" }).then(function(hit){
        return hit || caches.match("index.html");
      });
    })
  );
});
