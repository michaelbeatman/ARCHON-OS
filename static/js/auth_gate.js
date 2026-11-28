/**
 * static/js/auth_gate.js
 * Blockierendes Login-Gate für den Multi-User-Modus.
 *
 * Aktiv nur, wenn settings.auth.enabled = true. Im Einzelplatz-Modus
 * (auth disabled) ist dieses Skript wirkungslos: keine Overlay, kein Eingriff
 * in fetch-Aufrufe.
 */
(function () {
  const OVERLAY_ID = 'archon-auth-gate';

  // F5e/D16: Boundary fürtraceparent/tracestate/X-Trace-Id der produktiven SPA.
  // Der Inline-Wrapper in index.html lädt vor diesem Skript und ruft die
  // Helfer erst zum Request-Zeitpunkt ab (daher kein Ladereihenfolge-Konflikt).
  const TRACE_PARENT_RE = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/i;
  const TRACE_ID_RE = /^[0-9a-f]{32}$/i;
  const traceState = { traceparent: '', tracestate: '', traceId: '' };

  function randomHex(bytes) {
    const parts = [];
    const webCrypto = (typeof window !== 'undefined' && window.crypto)
      || (typeof crypto !== 'undefined' ? crypto : null);
    if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
      const buf = new Uint8Array(bytes);
      webCrypto.getRandomValues(buf);
      for (const value of buf) parts.push(value.toString(16).padStart(2, '0'));
    } else {
      for (let i = 0; i < bytes; i++) parts.push(Math.floor(Math.random() * 256).toString(16).padStart(2, '0'));
    }
    return parts.join('');
  }

  function traceIdFrom(tp) {
    return TRACE_PARENT_RE.test(tp || '') ? String(tp).slice(3, 35) : '';
  }

  function forkTraceparent() {
    const tid = traceIdFrom(traceState.traceparent)
      || (TRACE_ID_RE.test(traceState.traceId) ? String(traceState.traceId).toLowerCase() : '');
    return tid ? '00-' + tid + '-' + randomHex(8) + '-01' : '';
  }

  function normalizeHeaders(value) {
    const out = {};
    if (!value) return out;
    if (typeof Headers !== 'undefined' && value instanceof Headers) {
      value.forEach((v, k) => { out[k] = v; });
      return out;
    }
    if (Array.isArray(value)) {
      for (const pair of value) out[pair[0]] = pair[1];
      return out;
    }
    for (const key of Object.keys(value)) out[key] = value[key];
    return out;
  }

  function hasHeader(headers, name) {
    const lower = String(name).toLowerCase();
    return Object.keys(headers).some(k => k.toLowerCase() === lower);
  }

  function boundaryHeaders(existing) {
    const out = normalizeHeaders(existing);
    if (!hasHeader(out, 'traceparent')) {
      out.traceparent = forkTraceparent() || ('00-' + randomHex(16) + '-' + randomHex(8) + '-01');
    }
    if (traceState.tracestate && !hasHeader(out, 'tracestate')) {
      out.tracestate = traceState.tracestate;
    }
    return out;
  }

  function observeTraceResponse(res) {
    if (!res || !res.headers || typeof res.headers.get !== 'function') return;
    const tp = String(res.headers.get('traceparent') || '');
    if (TRACE_PARENT_RE.test(tp)) {
      traceState.traceparent = tp;
      traceState.traceId = traceIdFrom(tp);
    }
    const tid = String(res.headers.get('X-Trace-Id') || '').trim();
    if (TRACE_ID_RE.test(tid)) traceState.traceId = tid.toLowerCase();
    const ts = String(res.headers.get('tracestate') || '').trim();
    if (ts) traceState.tracestate = ts.slice(0, 256);
  }

  window.archonTraceBoundary = {
    headers: boundaryHeaders,
    observe: observeTraceResponse,
    state: traceState
  };

  async function status() {
    try {
      const r = await fetch('/api/auth/status');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      if (!d || typeof d.auth_enabled !== 'boolean') {
        throw new Error('INVALID_AUTH_STATUS');
      }
      return { auth_enabled: d.auth_enabled, verification_error: null };
    } catch (e) {
      // Fail-closed: ein Netzwerk-/Parse-/HTTP-Fehler darf NIE daraus
      // schliessen, dass Auth deaktiviert sei (Gate würde sich selbst abschalten).
      return { auth_enabled: null, verification_error: String((e && e.message) || e) };
    }
  }

  function buildOverlay() {
    const el = document.createElement('div');
    el.id = OVERLAY_ID;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.style.cssText = 'position:fixed;inset:0;z-index:20000000;display:none;align-items:center;justify-content:center;background:rgba(2,6,23,.94);backdrop-filter:blur(6px);font-family:Outfit,sans-serif';
    el.innerHTML = `
      <form id="archon-auth-form" style="width:340px;max-width:92vw;background:#0f172a;border:1px solid #1e293b;border-radius:16px;padding:22px;display:flex;flex-direction:column;gap:12px;box-shadow:0 20px 60px rgba(0,0,0,.5)">
        <div style="font-size:13px;font-weight:800;letter-spacing:.14em;text-transform:uppercase;color:#e2e8f0">Archon OS</div>
        <div style="font-size:12px;color:#94a3b8;margin-bottom:4px">Bitte anmelden — Multi-User-Modus ist aktiv.</div>
        <input id="archon-auth-user" placeholder="Benutzername" autocomplete="username" required
          style="background:#020617;border:1px solid #1e293b;border-radius:10px;padding:10px 12px;color:#e2e8f0;font-family:JetBrains Mono,monospace;font-size:12px;outline:none">
        <input id="archon-auth-pass" type="password" placeholder="Passwort" autocomplete="current-password" required
          style="background:#020617;border:1px solid #1e293b;border-radius:10px;padding:10px 12px;color:#e2e8f0;font-family:JetBrains Mono,monospace;font-size:12px;outline:none">
        <div id="archon-auth-error" style="display:none;color:#f87171;font-size:11px;font-family:JetBrains Mono,monospace"></div>
        <button type="submit" style="background:#0284c7;color:#fff;border:0;border-radius:10px;padding:10px;font-weight:800;font-size:12px;cursor:pointer">Anmelden</button>
      </form>`;
    document.body.appendChild(el);
    el.querySelector('#archon-auth-form').addEventListener('submit', onSubmit);
    return el;
  }

  function show(message) {
    let el = document.getElementById(OVERLAY_ID) || buildOverlay();
    el.style.display = 'flex';
    if (message) {
      const err = el.querySelector('#archon-auth-error');
      err.textContent = message;
      err.style.display = 'block';
    }
  }

  function hide() {
    const el = document.getElementById(OVERLAY_ID);
    if (el) el.style.display = 'none';
  }

  async function onSubmit(ev) {
    ev.preventDefault();
    const user = document.getElementById('archon-auth-user').value.trim();
    const pass = document.getElementById('archon-auth-pass').value;
    const err = document.getElementById('archon-auth-error');
    err.style.display = 'none';
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: user, password: pass })
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        err.textContent = data.detail || 'Anmeldung fehlgeschlagen.';
        err.style.display = 'block';
        return;
      }
      window.location.reload();
    } catch (e) {
      err.textContent = 'Netzwerkfehler beim Anmelden.';
      err.style.display = 'block';
    }
  }

  async function check() {
    const s = await status();
    if (s.verification_error) {
      show('Auth-Modus konnte nicht verifiziert werden: ' + s.verification_error);
      return;
    }
    if (!s.auth_enabled) return;
    try {
      const r = await fetch('/api/auth/me');
      const d = await r.json();
      if (d && d.user && d.user.role && d.user.role !== 'anonymous') return;
    } catch (e) { /* Gate zeigen */ }
    show();
  }

  // 401 aus normalen API-Aufrufen -> Gate einblenden
  const originalFetch = window.fetch.bind(window);
  window.fetch = async function (...args) {
    const res = await originalFetch(...args);
    try {
      const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
      if (res.status === 401 && url.indexOf('/api/') !== -1 && url.indexOf('/api/auth/') === -1) {
        show('Sitzung abgelaufen — bitte erneut anmelden.');
      }
    } catch (e) { /* ignorieren */ }
    return res;
  };

  window.archonAuthGate = { check: check, show: show, hide: hide };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', check);
  } else {
    check();
  }
})();
