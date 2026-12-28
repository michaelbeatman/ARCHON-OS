/* Archon Mobil — Service Worker (Paket 2 + Paket 4 Share Target).
 * Speichert ausschliesslich die statische App-Huelle (/app/mobil, gebaute
 * JS/CSS-Bundles, Icons und Schriften). Speichert NIE Antworten von /api/,
 * Freigaben, Passkeys oder Videos im Cache-Storage.
 *
 * Geteilte Inhalte aus Android (POST /app/mobil/share-target) werden lokal
 * in einen einzelnen IndexedDB-Uebergabe-Slot gelegt und beim Oeffnen von
 * /app/mobil?tab=senden&shared=1 einmalig abgeholt und geleert.
 */

const SHELL_CACHE = "archon-mobil-shell-v3";
const SHARE_DB_NAME = "archon-mobil-share";
const SHARE_STORE_NAME = "pending";
const SHARE_SLOT_KEY = "latest";
const SHARE_TARGET_PATH = "/app/mobil/share-target";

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

function openShareDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE_NAME)) {
        db.createObjectStore(SHARE_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function storeSharedPayload(payload) {
  const db = await openShareDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE_NAME, "readwrite");
      tx.objectStore(SHARE_STORE_NAME).put(payload, SHARE_SLOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function handleShareTarget(request) {
  try {
    const formData = await request.formData();
    const title = String(formData.get("title") || "").trim();
    const text = String(formData.get("text") || "").trim();
    const url = String(formData.get("url") || "").trim();
    const files = formData
      .getAll("media")
      .filter((entry) => entry && typeof entry === "object" && typeof entry.arrayBuffer === "function");
    await storeSharedPayload({
      title,
      text,
      url,
      files,
      receivedAt: Date.now(),
    });
  } catch {
    /* Auch bei leerer/fehlerhafter Teilung sauber zur Senden-Seite weiterleiten */
  }
  return Response.redirect("/app/mobil?tab=senden&shared=1", 303);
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
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.method === "POST" && url.pathname === SHARE_TARGET_PATH) {
    event.respondWith(handleShareTarget(req));
    return;
  }

  if (req.method !== "GET") return;
  if (req.headers.has("range")) return;
  if (req.destination === "video" || req.destination === "audio") return;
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

const ALLOWED_PUSH_ACTIONS = new Set(["view", "reject"]);

function sanitizePushActions(rawActions) {
  if (!Array.isArray(rawActions)) {
    return [{ action: "view", title: "Ansehen" }];
  }
  const safe = [];
  for (const entry of rawActions) {
    if (!entry || typeof entry !== "object") continue;
    const action = String(entry.action || "").trim().toLowerCase();
    if (!ALLOWED_PUSH_ACTIONS.has(action)) continue;
    const title = action === "reject" ? "Ablehnen" : "Ansehen";
    if (!safe.some((a) => a.action === action)) {
      safe.push({ action, title });
    }
  }
  if (!safe.some((a) => a.action === "view")) {
    safe.unshift({ action: "view", title: "Ansehen" });
  }
  return safe;
}

function safeMobilTargetUrl(rawUrl, taskId, action) {
  let target = "/app/mobil";
  const safeTask = String(taskId || "").replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 80);
  if (safeTask) {
    target = "/app/mobil?task=" + encodeURIComponent(safeTask);
  } else if (typeof rawUrl === "string" && rawUrl.startsWith("/app/mobil")) {
    target = rawUrl;
  }
  if (action === "reject" && safeTask) {
    target += "&action=reject";
  }
  return target;
}

self.addEventListener("push", (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json() || {};
    } catch {
      data = {};
    }
  }
  const title = typeof data.title === "string" && data.title.trim() ? data.title.trim() : "Archon";
  const body = typeof data.body === "string" && data.body.trim() ? data.body.trim() : "Neue Meldung in Archon";
  const taskId = typeof data.task_id === "string" ? data.task_id : "";
  const kind = typeof data.kind === "string" ? data.kind : "info";
  const actions = sanitizePushActions(data.actions);
  const url = safeMobilTargetUrl(data.url, taskId, "");

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/app/android-chrome-192x192.png",
      badge: "/app/favicon-32x32.png",
      tag: taskId ? "archon-task-" + taskId : "archon-" + kind,
      renotify: true,
      data: { url, task_id: taskId, kind },
      actions,
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action === "reject" ? "reject" : "view";
  const targetUrl = safeMobilTargetUrl(data.url, data.task_id, action);

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (typeof client.url === "string" && client.url.includes("/app/mobil") && "focus" in client) {
          if ("navigate" in client) {
            return client.navigate(targetUrl).then((navigated) => (navigated || client).focus());
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
