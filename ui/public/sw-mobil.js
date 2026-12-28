/* Archon Mobil — Service Worker (Paket 2).
 * Speichert ausschliesslich die statische App-Huelle (/app/mobil, gebaute
 * JS/CSS-Bundles, Icons und Schriften). Speichert NIE Antworten von /api/,
 * Freigaben, Passkeys oder Videos.
 */

const SHELL_CACHE = "archon-mobil-shell-v1";
const SHELL_URLS = [
  "/app/mobil",
  "/app/site.webmanifest",
  "/app/android-chrome-192x192.png",
  "/app/android-chrome-512x512.png",
  "/app/apple-touch-icon.png",
  "/app/favicon-32x32.png",
  "/app/favicon-16x16.png",
];

function isForbiddenPath(pathname) {
  return (
    pathname.startsWith("/api/") ||
    pathname.includes("/clips/") ||
    pathname.includes("/approvals") ||
    pathname.includes("/decisions") ||
    pathname.includes("/needs-me") ||
    /\.(mp4|mov|webm|mkv|avi|m4v|mp3|wav|ogg|opus)$/i.test(pathname)
  );
}

function isCacheableShellAsset(pathname) {
  if (SHELL_URLS.includes(pathname)) return true;
  if (pathname.startsWith("/app/assets/")) return true;
  if (pathname.startsWith("/static/vendor/fonts/")) return true;
  return false;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.allSettled(
        SHELL_URLS.map((url) =>
          fetch(url, { cache: "no-store", credentials: "same-origin" }).then((res) => {
            if (res.ok) return cache.put(url, res);
            return undefined;
          }),
        ),
      ),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith("archon-mobil-shell-") && k !== SHELL_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.headers.has("range")) return;
  if (req.destination === "video" || req.destination === "audio") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (isForbiddenPath(url.pathname)) return;

  if (req.mode === "navigate" && (url.pathname === "/app/mobil" || url.pathname.startsWith("/app/mobil/"))) {
    event.respondWith(
      fetch(req, { cache: "no-store" })
        .then((res) => {
          if (res.ok && (res.headers.get("content-type") || "").includes("text/html")) {
            const copy = res.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put("/app/mobil", copy)).catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match("/app/mobil").then(
            (cached) =>
              cached ||
              new Response("Archon ist nicht erreichbar.", {
                status: 503,
                headers: { "Content-Type": "text/plain; charset=utf-8" },
              }),
          ),
        ),
    );
    return;
  }

  if (!isCacheableShellAsset(url.pathname)) return;

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res.ok && res.type === "basic") {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    }),
  );
});
