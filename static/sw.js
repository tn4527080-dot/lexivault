const CACHE_NAME = "lexivault-shell-v28";
const SHELL_ASSETS = [
  "./",
  "./index.html",
  "./css/themes.css",
  "./css/main.css",
  "./js/motion.js",
  "./js/app.js",
  "./js/scene3d.js",
  "./js/hero_cat.js",
  "./js/tori_brand.js",
  "./js/fsrs.js",
  "./js/fsrs_optimizer.js",
  "./js/storage.js",
  "./js/importer.js",
  "./js/sync.js",
  "./js/keybindings.js",
  "./js/audio.js",
  "./js/bgm.js",
  "./js/game_sfx.js",
  "./js/games.js",
  "./js/icons.js",
  "./js/speech.js",
  "./js/stats.js",
  "./js/selftest.js",
  "./img/logo-app.webp",
  "./img/mascots/mascot-cat-hero.webp",
  "./img/mascots/mascot-cat-hero-sheet.webp",
  "./img/mascots/mascot-cat-yarn.webp",
  "./img/mascots/mascot-cat-yarn-sheet.webp",
  "./img/mascots/mascot-cat-butterfly.webp",
  "./img/mascots/mascot-cat-butterfly-sheet.webp",
  "./img/mascots/mascot-cat-nap.webp",
  "./img/mascots/mascot-cat-nap-sheet.webp",
  "./img/mascots/mascot-cat-scholar.webp",
  "./img/mascots/mascot-cat-scholar-sheet.webp",
  "./img/mascots/mascot-cat-fishbox.webp",
  "./img/mascots/mascot-cat-fishbox-sheet.webp",
  "./img/mascots/mascot-srs.webp",
  "./img/mascots/mascot-decks.webp",
  "./img/mascots/mascot-import.webp",
  "./img/mascots/mascot-stats.webp",
  "./img/mascots/mascot-arcade.webp",
  "./cursor/tid-arrow.svg",
  "./cursor/tid-hand.svg",
  "./cursor/tid-text.svg",
  "./torisfl-icon.svg",
  "./torisfl-icon-192.png",
  "./torisfl-icon-512.png",
  "./torisfl-apple-touch-icon.png",
  "./torisfl-favicon.ico",
  "./icon.svg",
  "./icon-192.png",
  "./icon-512.png",
  "./favicon.ico",
  "./manifest.webmanifest",
];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)).catch(() => {})
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  if (url.searchParams.get("selftest") === "1") return;

  // Network-first so updates show immediately online; falls back to cache offline
  event.respondWith(
    fetch(req)
      .then((resp) => {
        if (resp && resp.status === 200 && resp.type === "basic") {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return resp;
      })
      .catch(async () => {
        const cached = await caches.match(req);
        if (cached) return cached;
        if (req.mode === "navigate") {
          const fallback = await caches.match("./index.html");
          if (fallback) return fallback;
        }
        return new Response("Offline", { status: 503, statusText: "Offline" });
      })
  );
});
