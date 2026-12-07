(function () {
  "use strict";
  const VIEW_URL = "/static/views/view_usecase_catalog.html?v=2026112905";
  const API = "/api/usecases";
  const TPL_URL = "/api/v2/workflows/templates";
  const AGENT_ID = "usecase_workflow_architect";
  const state = { sources: [], items: [], offset: 0, nextOffset: null, total: 0, mounted: false, bound: false, busy: false };
  const wf = { entry: null, sessionId: "", busy: false };

  function lang() {
    return String((window.archonI18n && window.archonI18n.currentLang) || localStorage.getItem("archon_language") || "en").slice(0, 2).toLowerCase();
  }
  function loc(e, field) { return e[field + "_" + lang()] || e[field + "_en"] || e[field + "_de"] || e[field] || ""; }

  // ucT() liest den Katalog ueber die echte Engine; fehlt Key UND Uebersetzung,
  // bleibt der deutsche Pflicht-Fallback stehen (nie ein leerer String).
  // Zahlen/IDs stehen nie im Key, sondern in {platzhaltern}.
  function ucT(key, fallback, params) {
    const i18n = window.archonI18n;
    let text = i18n ? i18n.t(key, fallback) : fallback;
    if (!text) text = fallback;
    if (params) {
      Object.keys(params).forEach(function (name) {
        text = text.split("{" + name + "}").join(String(params[name]));
      });
    }
    return text;
  }
  function esc(v) { return String(v == null ? "" : v).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;"); }
  function container() { return document.getElementById("ops-view-usecase"); }
  function val(id) { return document.getElementById(id)?.value || ""; }
  function showStatus(text, ok) {
    const el = document.getElementById("uc-status-message");
    if (!el) return;
    if (!text) { el.classList.add("hidden"); el.textContent = ""; return; }
    el.textContent = text;
    el.classList.toggle("text-[var(--destructive)]", !ok);
    el.classList.toggle("text-[var(--foreground)]", !!ok);
    el.classList.remove("hidden");
  }

  async function mount() {
    const host = container();
    if (!host) return;
    if (host.dataset && host.dataset.ucDomReady === "1") return;
    if (!host.dataset && state.mounted) return;
    const res = await fetch(VIEW_URL, { cache: "no-store" });
    if (!res.ok) throw new Error("View HTTP " + res.status);
    host.innerHTML = await res.text();
    if (host.dataset) host.dataset.ucDomReady = "1";
    state.mounted = true;
    state.bound = false;
  }

  async function loadSources() {
    const res = await fetch(API + "/sources", { cache: "no-store" });
    if (!res.ok) throw new Error("Quellen HTTP " + res.status);
    const data = await res.json();
    state.sources = data.sources || [];
    const sel = document.getElementById("uc-source");
    if (sel) {
      const current = sel.value;
      sel.innerHTML = '<option value="">' + esc(ucT("view.usecase_catalog.opt_all_sources", "Alle Quellen")) + '</option>' + state.sources.map(function (s) {
        return '<option value="' + esc(s.id) + '">' + esc(s.name) + "</option>";
      }).join("");
      sel.value = current;
    }
  }

  function params(reset) {
    const p = new URLSearchParams();
    p.set("scope", val("uc-scope") || "shortlist");
    if (reset) state.offset = 0;
    p.set("offset", String(state.offset));
    p.set("limit", "48");
    if (val("uc-source")) p.set("source", val("uc-source"));
    if (val("uc-rating")) p.set("min_rating", val("uc-rating"));
    if (val("uc-search")) p.set("q", val("uc-search"));
    if (val("uc-evidence")) p.set("min_evidence", val("uc-evidence"));
    return p;
  }

  async function load(reset) {
    if (state.busy) return;
    state.busy = true;
    const p = params(reset);
    showStatus(ucT("view.usecase_catalog.loading", "Katalog wird geladen…"), true);
    try {
      const res = await fetch(API + "/query?" + p.toString(), { cache: "no-store" });
      if (!res.ok) throw new Error("Query HTTP " + res.status);
      const data = await res.json();
      state.items = reset ? (data.items || []) : state.items.concat(data.items || []);
      state.nextOffset = data.next_offset;
      state.total = data.total || 0;
      state.offset = data.next_offset || state.offset;
      render();
      showStatus("", true);
    } catch (err) {
      showStatus(ucT("view.usecase_catalog.load_failed", "Katalog konnte nicht geladen werden: {error}", { error: err.message || String(err) }), false);
    } finally { state.busy = false; }
  }

  function stars(n) { return "★".repeat(Math.max(0, Math.min(5, Number(n) || 0))) + "☆".repeat(5 - Math.max(0, Math.min(5, Number(n) || 0))); }

  function card(e) {
    const tools = (e.tool_chain || []).map(function (t) {
      return '<span class="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-[var(--secondary)] text-[var(--muted-foreground)]">' + esc(t) + "</span>";
    }).join("");
    const preview = loc(e, "quote") || loc(e, "name");
    return '<article class="bg-[var(--card)] border border-[var(--border)] rounded-lg p-3 flex flex-col gap-2 min-w-0">' +
      '<div class="flex items-start justify-between gap-2">' +
        '<span class="text-[10px] font-mono uppercase text-[var(--muted-foreground)]">' + esc(e.source_type || e.source_id) + "</span>" +
        '<span class="flex items-center gap-0.5" title="' + esc(ucT("view.usecase_catalog.card_rating_title", "Rating")) + ": " + esc(e.rating_origin || "auto") + '">' +
          Array.from({ length: 5 }, function (_, i) {
            const on = i < Number(e.rating || 0);
            return '<button type="button" class="uc-star text-[11px] hover:text-amber-500 cursor-pointer ' +
              (on ? "text-amber-500" : "text-[var(--muted-foreground)]") + '" data-id="' + esc(e.id) +
              '" data-rating="' + (i + 1) + '">' + (on ? "★" : "☆") + "</button>";
          }).join("") +
          (e.rating_origin && e.rating_origin !== "auto"
            ? '<span class="text-[9px] text-[var(--muted-foreground)]">' + esc(e.rating_origin) + "</span>" : "") +
        "</span>" +
      "</div>" +
      '<h3 class="text-sm font-semibold leading-snug text-[var(--foreground)]">' + esc(loc(e, "name")) + "</h3>" +
      '<p class="text-[11px] leading-relaxed text-[var(--muted-foreground)]" style="display:-webkit-box;-webkit-line-clamp:5;-webkit-box-orient:vertical;overflow:hidden;">' + esc(preview) + "</p>" +
      '<div class="flex flex-wrap gap-1">' + tools + "</div>" +
      '<div class="flex items-center justify-between gap-2 mt-auto pt-2 border-t border-[var(--border)]">' +
        '<span class="text-[10px] font-mono text-[var(--muted-foreground)]">' + esc(e.category) + " · B" + esc(e.evidence_level) + "</span>" +
        '<div class="flex items-center gap-1.5">' +
          '<button type="button" class="uc-discard-btn text-[11px] px-2 py-1 rounded-md border border-[var(--border)] cursor-pointer" data-id="' + esc(e.id) + '" title="' + esc(ucT("view.usecase_catalog.card_discard", "Verwerfen")) + '">✕</button>' +
          '<button type="button" class="uc-build-btn text-[11px] px-2 py-1 rounded-md border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] cursor-pointer" data-id="' + esc(e.id) + '">' + esc(ucT("view.usecase_catalog.card_build", "Workflow entwickeln")) + "</button>" +
          '<a href="' + esc(e.source_url) + '" target="_blank" rel="noopener noreferrer" class="text-[11px] text-sky-500 hover:underline cursor-pointer">' + esc(ucT("view.usecase_catalog.card_source", "Quelle ↗")) + "</a>" +
        "</div></div></article>";
  }

  function render() {
    const grid = document.getElementById("uc-grid");
    const count = document.getElementById("uc-count");
    const more = document.getElementById("uc-more");
    if (!grid) return;
    if (count) count.textContent = ucT("view.usecase_catalog.count_entries", "{shown} / {total} Einträge", { shown: state.items.length, total: state.total });
    grid.innerHTML = state.items.length ? state.items.map(card).join("") :
      '<div class="col-span-full text-xs text-[var(--muted-foreground)] border border-[var(--border)] rounded-lg p-4">' + esc(ucT("view.usecase_catalog.empty", "Keine Einträge. Scout ausführen oder Filter ändern.")) + '</div>';
    if (more) more.classList.toggle("hidden", !state.nextOffset);
  }

  function logLine(text, cls) {
    const log = document.getElementById("uc-wf-log");
    if (!log) return;
    const div = document.createElement("div");
    div.className = cls || "text-[var(--foreground)]";
    div.textContent = text;
    log.appendChild(div);
    log.scrollTop = log.scrollHeight;
  }

  function extractTemplate(text) {
    const abort = text.lastIndexOf("WORKFLOW_ABORT:");
    if (abort >= 0) return { abort: text.slice(abort + 15).trim().split("\n")[0] };
    const idx = text.lastIndexOf("WORKFLOW_JSON:");
    if (idx < 0) return null;
    const raw = text.slice(idx + 14).trim();
    try { return { template: JSON.parse(raw) }; } catch (_) {}
    const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
    if (start >= 0 && end > start) { try { return { template: JSON.parse(raw.slice(start, end + 1)) }; } catch (_) {} }
    return null;
  }

  async function sendWorkflow(message, starter) {
    if (wf.busy || !message.trim()) return;
    wf.busy = true;
    const sendBtn = document.getElementById("uc-wf-send");
    if (sendBtn) sendBtn.disabled = true;
    logLine((starter ? ucT("view.usecase_catalog.role_system", "System") : ucT("view.usecase_catalog.role_you", "Du")) + ": " + message, "text-[var(--muted-foreground)]");
    try {
      const res = await fetch("/api/chat/stream", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agent_id: AGENT_ID, message: message, session_id: wf.sessionId, mode: "direct" })
      });
      if (!res.ok) throw new Error("Chat HTTP " + res.status);
      const reader = res.body.getReader(), decoder = new TextDecoder();
      let buffer = "", answer = "";
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        const parts = buffer.split("\n\n");
        buffer = parts.pop() || "";
        for (const part of parts) {
          const line = part.split("\n").find(function (l) { return l.startsWith("data:"); });
          if (!line) continue;
          let ev; try { ev = JSON.parse(line.slice(5).trim()); } catch (_) { continue; }
          if (ev.type === "chunk" && ev.content) { answer += ev.content; logLine(ev.content); }
          if (ev.type === "blocked") throw new Error(ucT("view.usecase_catalog.wf_blocked", "Eingabe blockiert: {reason}", { reason: ev.reason || ucT("view.usecase_catalog.wf_unknown", "unbekannt") }));
        }
      }
      const found = extractTemplate(answer);
      if (found && found.abort) { logLine(ucT("view.usecase_catalog.wf_abort", "ABBRUCH: {reason}", { reason: found.abort }), "text-[var(--destructive)]"); }
      else if (found && found.template) {
        const t = found.template;
        const save = await fetch(TPL_URL, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: String(t.title || ucT("view.usecase_catalog.wf_template_title", "Workflow: {name}", { name: loc(wf.entry, "name") })).slice(0, 300),
            description: String(t.description || "").slice(0, 5000),
            category: String(t.category || ucT("view.usecase_catalog.wf_template_category", "Aus Usecases")).slice(0, 200),
            inputs: Array.isArray(t.inputs) ? t.inputs : [],
            nodes: Array.isArray(t.nodes) ? t.nodes : [],
            edges: Array.isArray(t.edges) ? t.edges : []
          })
        });
        if (!save.ok) throw new Error("Template-Speicher HTTP " + save.status);
        const saved = await save.json();
        const id = saved.template && saved.template.id;
        if (!id) throw new Error(ucT("view.usecase_catalog.err_no_template_id", "Keine template_id in der Antwort."));
        localStorage.setItem("archon_wf_last_active_id", id);
        document.getElementById("uc-workflow-modal").classList.add("hidden");
        showStatus(ucT("view.usecase_catalog.wf_saved", "Workflow-Template {id} gespeichert. Start über den Workflow-Button.", { id: id }), true);
        if (typeof window.openWorkflowTemplatesStudio === "function") window.openWorkflowTemplatesStudio();
      }
    } catch (err) {
      const el = document.getElementById("uc-wf-error");
      if (el) { el.textContent = ucT("view.usecase_catalog.wf_failed", "Grill-Dialog fehlgeschlagen: {error}", { error: err.message || String(err) }); el.classList.remove("hidden"); }
      logLine(ucT("view.usecase_catalog.error", "Fehler: {error}", { error: err.message || String(err) }), "text-[var(--destructive)]");
    } finally {
      wf.busy = false;
      if (sendBtn) sendBtn.disabled = false;
      const input = document.getElementById("uc-wf-input"); if (input) input.value = "";
    }
  }

  function openWorkflow(entry) {
    wf.entry = entry; wf.sessionId = "uc_" + entry.id + "_" + Date.now(); wf.busy = false;
    const modal = document.getElementById("uc-workflow-modal"), log = document.getElementById("uc-wf-log");
    if (!modal || !log) return;
    log.innerHTML = "";
    document.getElementById("uc-wf-subtitle").textContent = loc(entry, "name");
    modal.classList.remove("hidden");
    const starter = [
      "Erzeuge einen Archon-Workflow aus diesem Usecase. Starte ihn NICHT.",
      "Name: " + loc(entry, "name"), "Einleitung: " + loc(entry, "quote"),
      "Quelle: " + entry.source_url + " (" + (entry.source_type || entry.source_id) + ", " + entry.source_date + ")",
      "Belegstärke: B" + entry.evidence_level, "Tools: " + (entry.tool_chain || []).join(", "),
      "Prüfe Machbarkeit und Inventar, grill mich dann mit so vielen Fragen wie nötig."
    ].join("\n");
    sendWorkflow(starter, true);
  }

  function renderSources() {
    const list = document.getElementById("uc-src-list");
    if (!list) return;
    list.innerHTML = state.sources.map(function (s) {
      return '<div class="flex items-center justify-between gap-2 text-[11px] border border-[var(--border)] rounded-md p-2">' +
        '<div class="min-w-0"><span class="font-semibold">' + esc(s.name) + '</span><span class="text-[var(--muted-foreground)]"> · ' + esc(s.kind) + " · " + esc(ucT("view.usecase_catalog.source_hits", "{count} Treffer", { count: s.entry_count || 0 })) + "</span></div>" +
        '<div class="flex gap-1.5 shrink-0">' +
          '<select class="uc-src-rating cursor-pointer text-[10px]" data-id="' + esc(s.id) + '" title="' + esc(ucT("view.usecase_catalog.source_rating_title", "Vorab-Rating für neue Einträge")) + '">' +
            [0,1,2,3,4,5].map(function (n) { return '<option value="' + n + '"' + (Number(s.default_rating || 0) === n ? " selected" : "") + '>' + (n === 0 ? "auto" : "★".repeat(n)) + "</option>"; }).join("") +
          "</select>" +
          '<button type="button" class="uc-src-toggle cursor-pointer" data-id="' + esc(s.id) + '" data-enabled="' + !!s.enabled + '">' + esc(ucT("view.usecase_catalog." + (s.enabled ? "source_on" : "source_off"), s.enabled ? "an" : "aus")) + "</button>" +
          '<button type="button" class="uc-src-remove cursor-pointer text-[var(--muted-foreground)]" data-id="' + esc(s.id) + '">✕</button>' +
        "</div></div>";
    }).join("") || '<div class="text-[11px] text-[var(--muted-foreground)]">' + esc(ucT("view.usecase_catalog.sources_empty", "Keine Quellen registriert.")) + '</div>';
  }

  function bind() {
    if (state.bound) return;
    state.bound = true;
    ["uc-search", "uc-scope", "uc-source", "uc-category", "uc-rating", "uc-evidence"].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener("input", function () { load(true); });
    });
    document.getElementById("uc-reset")?.addEventListener("click", function () {
      ["uc-search", "uc-source", "uc-category"].forEach(function (id) { const el = document.getElementById(id); if (el) el.value = ""; });
      const scope = document.getElementById("uc-scope"); if (scope) scope.value = "shortlist";
      ["uc-rating", "uc-evidence"].forEach(function (id) { const el = document.getElementById(id); if (el) el.value = "0"; });
      load(true);
    });
    document.getElementById("uc-more")?.addEventListener("click", function () { load(false); });
    document.getElementById("uc-grid")?.addEventListener("click", async function (ev) {
      const build = ev.target.closest(".uc-build-btn");
      if (build) { const e = state.items.find(function (x) { return x.id === build.dataset.id; }); if (e) openWorkflow(e); return; }
      const star = ev.target.closest(".uc-star");
      if (star) {
        const res = await fetch(API + "/rating", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: star.dataset.id, rating: Number(star.dataset.rating) })
        });
        if (res.ok) { await load(true); }
        else { showStatus(ucT("view.usecase_catalog.err_rating", "Rating konnte nicht gesetzt werden: HTTP {status}", { status: res.status }), false); }
        return;
      }
      const disc = ev.target.closest(".uc-discard-btn");
      if (!disc) return;
      const res = await fetch(API + "/discard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: disc.dataset.id }) });
      if (res.ok) { state.items = state.items.filter(function (x) { return x.id !== disc.dataset.id; }); state.total = Math.max(0, state.total - 1); render(); }
    });
    document.getElementById("uc-scout-btn")?.addEventListener("click", async function () {
      showStatus(ucT("view.usecase_catalog.scout_running", "Scout läuft über die registrierten Quellen…"), true);
      try {
        const res = await fetch(API + "/scout", { method: "POST" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        await loadSources(); await load(true);
        showStatus(ucT("view.usecase_catalog.scout_done", "Scout fertig: {new} neu · Shortlist {shortlist} · Archiv {archive}", { new: data.new_entries, shortlist: data.shortlist, archive: data.archive }), true);
      } catch (err) { showStatus(ucT("view.usecase_catalog.scout_failed", "Scout fehlgeschlagen: {error}", { error: err.message || String(err) }) + (String(err.message).includes("503") ? ucT("view.usecase_catalog.session_expired", " — Sitzung abgelaufen? Bitte neu anmelden.") : ""), false); }
    });
    document.getElementById("uc-sources-btn")?.addEventListener("click", function () {
      renderSources(); document.getElementById("uc-sources-modal").classList.remove("hidden");
    });
    document.getElementById("uc-src-close")?.addEventListener("click", function () { document.getElementById("uc-sources-modal").classList.add("hidden"); });
    document.getElementById("uc-wf-close")?.addEventListener("click", function () { document.getElementById("uc-workflow-modal").classList.add("hidden"); });
    document.getElementById("uc-wf-send")?.addEventListener("click", function () { sendWorkflow(val("uc-wf-input"), false); });
    document.getElementById("uc-wf-input")?.addEventListener("keydown", function (ev) { if (ev.key === "Enter") { ev.preventDefault(); sendWorkflow(this.value, false); } });
    document.getElementById("uc-src-list")?.addEventListener("change", async function (ev) {
      const sel = ev.target.closest(".uc-src-rating");
      if (!sel) return;
      const res = await fetch(API + "/sources/" + encodeURIComponent(sel.dataset.id), {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ default_rating: Number(sel.value) })
      });
      if (res.ok) { await loadSources(); renderSources(); await load(true); }
      else { showStatus(ucT("view.usecase_catalog.err_source_rating", "Vorab-Rating konnte nicht gesetzt werden: HTTP {status}", { status: res.status }), false); }
    });
    document.getElementById("uc-src-list")?.addEventListener("click", async function (ev) {
      const err = document.getElementById("uc-src-error");
      const toggle = ev.target.closest(".uc-src-toggle"), remove = ev.target.closest(".uc-src-remove");
      if (!toggle && !remove) return;
      const id = (toggle || remove).dataset.id;
      const res = toggle
        ? await fetch(API + "/sources/" + encodeURIComponent(id), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled: toggle.dataset.enabled !== "true" }) })
        : await fetch(API + "/sources/" + encodeURIComponent(id), { method: "DELETE" });
      if (!res.ok) { if (err) { err.textContent = "HTTP " + res.status; err.classList.remove("hidden"); } return; }
      await loadSources(); renderSources(); load(true);
    });
    document.getElementById("uc-src-add")?.addEventListener("click", async function () {
      const name = val("uc-src-name"), url = val("uc-src-url"), kind = val("uc-src-kind") || "manual";
      const err = document.getElementById("uc-src-error");
      if (!name || !url) return;
      try {
        const res = await fetch(API + "/sources", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name, url: url, kind: kind }) });
        if (!res.ok) { const d = await res.json().catch(function () { return {}; }); throw new Error(d.detail || ("HTTP " + res.status)); }
        document.getElementById("uc-src-name").value = ""; document.getElementById("uc-src-url").value = "";
        await loadSources(); renderSources(); load(true);
      } catch (e) { if (err) { err.textContent = e.message; err.classList.remove("hidden"); } }
    });
    document.getElementById("uc-url-add")?.addEventListener("click", async function () {
      const url = val("uc-url-input"), err = document.getElementById("uc-src-error");
      if (!url) return;
      try {
        const res = await fetch(API + "/url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: url }) });
        if (!res.ok) { const d = await res.json().catch(function () { return {}; }); throw new Error(d.detail || ("HTTP " + res.status)); }
        document.getElementById("uc-url-input").value = "";
        await load(true);
        showStatus(ucT("view.usecase_catalog.url_added", "URL als Usecase aufgenommen und in 11 Sprachen übersetzt."), true);
      } catch (e) { if (err) { err.textContent = e.message; err.classList.remove("hidden"); } }
    });
  }

  window.closeUsecaseWorkflowModal = function () { document.getElementById("uc-workflow-modal").classList.add("hidden"); };
  window.initUsecaseCatalogView = async function () {
    if (!container()) return;
    try { await mount(); bind(); await loadSources(); await load(true); }
    catch (err) { showStatus(ucT("view.usecase_catalog.view_failed", "Ansicht konnte nicht geladen werden: {error}", { error: err.message || String(err) }), false); }
  };
  window.loadUsecaseCatalogData = function () { return window.initUsecaseCatalogView(); };
  document.addEventListener("DOMContentLoaded", function () {
    if (localStorage.getItem("archon_ops_tab") === "usecase") setTimeout(window.initUsecaseCatalogView, 50);
  });
})();
