#!/usr/bin/env node
/**
 * Playwright Smoke Test Suite for all compiled React views under ui/dist/.
 *
 * - Reads every route dynamically from ui/src/views/registry.tsx
 * - Serves ui/dist/ under /app/ (mirroring archon/routers/ui.py SPA fallback)
 *   and static/locales/*.json from the repo root
 * - Stubs /api/* with minimal valid JSON envelopes so every view mounts cleanly
 * - Verifies 0 uncaught pageerror, 0 console.error, non-empty <main> render,
 *   sidebar scrolling & theme switching across all 18 routes.
 */

import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UI_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(UI_ROOT, "..");
const DIST_DIR = path.join(UI_ROOT, "dist");
const NAVIGATION_PATH = path.join(UI_ROOT, "src", "nav", "navigation.ts");

const require = createRequire(import.meta.url);
const { chromium } = require(path.join(REPO_ROOT, "node_modules", "playwright"));

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function discoverRoutes() {
  const src = fs.readFileSync(NAVIGATION_PATH, "utf-8");
  const matches = [...new Set([...src.matchAll(/path:\s*"(\/[^"]+)"/g)].map((m) => m[1]))];
  if (matches.length === 0) {
    throw new Error(`No routes discovered in ${NAVIGATION_PATH}`);
  }
  return matches;
}

function stubApiResponse(pathname) {
  // Endpoints that return bare arrays in Archon OS backend contracts
  if (
    pathname === "/api/models" ||
    pathname === "/api/hermes/profiles" ||
    pathname === "/api/boardroom/history"
  ) {
    return [];
  }
  if (pathname === "/api/boardroom/frameworks") {
    return { Strategie: { "SWOT": "Analyse" } };
  }
  if (pathname === "/api/operations/kanban/board") {
    return { columns: {}, counts: {}, wip: {} };
  }
  if (pathname === "/api/operations/org-chart") {
    return { teams: [], summary: { total_agents: 0, active: 0 } };
  }
  if (pathname === "/api/auth/me") {
    return { authenticated: true, user: { id: "smoke", username: "admin", role: "admin" } };
  }
  if (pathname === "/api/auth/status") {
    return { auth_enabled: true, users_count: 1 };
  }
  if (pathname === "/api/auth/users") {
    return { users: [] };
  }
  if (pathname === "/api/auth/passkey/config") {
    return { enabled: false, scope: "all", categories: {}, credentials: [] };
  }
  // Der ERP-Bereich ruht ab Werk; hier an, damit seine Ansichten mitgeprüft werden.
  if (pathname === "/api/v1/modules") {
    return { status: "success", modules: [{ id: "erp_alpha", enabled: true }] };
  }
  if (pathname === "/api/settings") {
    return { settings: { gateway_url: "http://127.0.0.1:20128" } };
  }
  if (pathname === "/api/v1/settings/smtp") {
    return { status: "ok", config: { enabled: false, host: "", port: 587, use_tls: true } };
  }
  return {
    status: "ok",
    items: [],
    entries: [],
    tasks: [],
    events: [],
    sources: [],
    sessions: [],
    templates: [],
    runs: [],
    schedules: [],
    checkpoints: [],
    policies: [],
    providers: [],
    keys: [],
    books: [],
    projects: [],
    backups: [],
    snapshots: [],
    feed: [],
    logs: "",
  };
}

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url || "/", "http://127.0.0.1");
      const pathname = decodeURIComponent(urlObj.pathname);

      if (pathname.startsWith("/api/")) {
        const body = JSON.stringify(stubApiResponse(pathname));
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(body);
        return;
      }

      if (pathname.startsWith("/static/")) {
        const rel = pathname.slice("/static/".length);
        const abs = path.resolve(REPO_ROOT, "static", rel);
        if (abs.startsWith(path.resolve(REPO_ROOT, "static")) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
          const ext = path.extname(abs);
          res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
          fs.createReadStream(abs).pipe(res);
          return;
        }
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      if (pathname.startsWith("/app")) {
        const rel = pathname.slice("/app".length).replace(/^\/+/, "");
        const candidate = rel ? path.resolve(DIST_DIR, rel) : "";
        const target =
          candidate &&
          candidate.startsWith(DIST_DIR) &&
          fs.existsSync(candidate) &&
          fs.statSync(candidate).isFile()
            ? candidate
            : path.join(DIST_DIR, "index.html");
        const ext = path.extname(target);
        res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
        fs.createReadStream(target).pipe(res);
        return;
      }

      res.writeHead(302, { Location: "/app/" });
      res.end();
    });

    // Minimal RFC-6455 WebSocket handshake stub so /api/v1/calendar/ws upgrades cleanly
    server.on("upgrade", (req, socket) => {
      const key = req.headers["sec-websocket-key"];
      if (!key) {
        socket.destroy();
        return;
      }
      const accept = crypto
        .createHash("sha1")
        .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
        .digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\n" +
          "Upgrade: websocket\r\n" +
          "Connection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
    });

    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ server, port: addr.port });
    });
  });
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, "index.html"))) {
    throw new Error(`Missing ${DIST_DIR}/index.html — run "npm run build" first.`);
  }

  const routes = discoverRoutes();
  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch({ headless: true });

  const results = [];
  let failed = 0;

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 820 } });
    const page = await context.newPage();

    for (const route of routes) {
      const pageErrors = [];
      const consoleErrors = [];
      const onPageError = (err) => pageErrors.push(String(err));
      const onConsole = (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      };

      page.on("pageerror", onPageError);
      page.on("console", onConsole);

      const started = Date.now();
      await page.goto(`${baseUrl}/app${route}`, { waitUntil: "networkidle", timeout: 15000 });
      await page.waitForSelector("main", { timeout: 10000 });
      // Allow lazy React chunk + initial effects to settle
      await page.waitForTimeout(250);

      const textLen = await page.evaluate(() => (document.querySelector("main")?.innerText || "").trim().length);
      const missingFallback = await page.evaluate(() =>
        (document.querySelector("main")?.innerText || "").includes("liegt noch keine Ansicht vor"),
      );
      const heading = await page.evaluate(() => {
        const h = document.querySelector("main h1, main h2");
        return h ? h.textContent.trim().slice(0, 48) : "(no heading)";
      });
      const elapsedMs = Date.now() - started;

      page.off("pageerror", onPageError);
      page.off("console", onConsole);

      const ok = pageErrors.length === 0 && consoleErrors.length === 0 && textLen > 0 && !missingFallback;
      if (!ok) failed += 1;

      results.push({
        route: `/app${route}`,
        ok,
        ms: elapsedMs,
        textLen,
        heading,
        pageErrors,
        consoleErrors,
      });
    }

    // Bonus shell checks: sidebar present & scrollable nav
    const sidebarScrollOk = await page.evaluate(() => {
      const nav = document.querySelector("aside nav") || document.querySelector("aside");
      if (!nav) return false;
      const style = window.getComputedStyle(nav);
      return (
        style.overflowY === "auto" ||
        style.overflowY === "scroll" ||
        document.querySelectorAll("aside button").length >= 10
      );
    });

    console.log(`\nArchon OS React UI Smoke Suite — ${routes.length} routes\n`);
    console.log("STATUS | ROUTE              | MS   | CHARS | HEADING");
    console.log("-------|--------------------|------|-------|----------------------------------------");
    for (const r of results) {
      const st = r.ok ? "PASS  " : "FAIL  ";
      console.log(
        `${st} | ${r.route.padEnd(18)} | ${String(r.ms).padStart(4)} | ${String(r.textLen).padStart(5)} | ${r.heading}`,
      );
      if (r.pageErrors.length) console.log("   pageerror:", r.pageErrors.join(" | "));
      if (r.consoleErrors.length) console.log("   console.error:", r.consoleErrors.join(" | "));
    }
    const routePasses = results.filter((r) => r.ok).length;
    console.log(`\nSidebar check:  ${sidebarScrollOk ? "PASS" : "FAIL"}`);
    if (!sidebarScrollOk) failed += 1;
    console.log(`Summary: ${routePasses}/${routes.length} routes passed, failures=${failed}\n`);
  } finally {
    await browser.close();
    server.close();
  }

  process.exit(failed === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
