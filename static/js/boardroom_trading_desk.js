/**
 * Archon OS — AI Boardroom Trading Desk controller (6 seats, paper-only).
 * Lazy-loaded via archon_lazy_loader.js when the user opens the Trading Desk tab.
 *
 * Paper-only: there is no live market-data source. Ticker/timeframe/mode/note and
 * the optional attachment come from the user; every number in the ticket is
 * model-generated. No order execution. Not investment advice.
 *
 * Stream: POST /api/boardroom/stream (SSE over fetch + ReadableStream; EventSource
 * cannot POST a body). Stop => AbortController + POST /api/boardroom/cancel.
 */
(function () {
  "use strict";

  const DESK_PRESET = "trading_desk";
  const MAX_ROUNDS = 2;
  const TICKER_RE = /^[A-Za-z0-9./:_\-]{1,24}$/;
  const TIMEFRAMES = ["5m", "15m", "1h", "4h", "1d"];
  const MODES = ["paper_analysis", "scenario_stress_test"];
  const BUDGET_REASONING = { free: "minimal", cheap: "low", balanced: "standard", premium: "high" };
  const ATTACHMENT_MAX_CHARS = 20000;

  let _ctrl = null;          // AbortController of the running stream
  let _activeRun = false;
  let _history = [];         // desk history entries, newest first
  let _attachment = null;    // { name, chars, text, truncated }
  let _ticket = null;        // current/last ticket
  let _lastFeed = [];        // [{kind:'round', n} | {kind:'agent', ...} | {kind:'synthesis', text}]
  let _lastSynthesis = "";
  let _lastDesk = null;      // start.desk of the current/last run

  function _esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function _t(key, fallback, params) {
    const i18n = window.archonI18n;
    let text;
    try {
      text = i18n ? i18n.t(key, fallback) : fallback;
    } catch (err) {
      text = fallback;
    }
    if (text == null || text === "") text = fallback;
    if (params) {
      Object.keys(params).forEach(function (name) {
        text = String(text).split("{" + name + "}").join(String(params[name]));
      });
    }
    return text;
  }

  function _el(id) {
    return document.getElementById(id);
  }

  function _num(value) {
    if (typeof value !== "number" || !isFinite(value)) return "—";
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 10000) / 10000);
  }

  function _notify(title, msg, kind) {
    if (typeof window.showNotification === "function") {
      window.showNotification(title, msg, kind || "info");
    }
  }

  function _icons() {
    if (window.lucide && typeof window.lucide.createIcons === "function") {
      try { window.lucide.createIcons(); } catch (err) { /* purely cosmetic */ }
    }
  }

  function _rosterStrip() {
    const strip = _el("desk-roster-strip");
    if (!strip) return;
    const roster = _lastDesk && Array.isArray(_lastDesk.roster) ? _lastDesk.roster : [];
    if (roster.length === 0) {
      strip.innerHTML = "";
      return;
    }
    strip.innerHTML = roster.map(function (seat) {
      const veto = seat.has_veto
        ? ' title="' + _esc(_t("ui.boardroom.desk_veto_right", "Vetorecht")) + '"'
        : "";
      return (
        '<span class="text-[9px] font-mono px-1.5 py-0.5 rounded border ' +
        (seat.has_veto
          ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/30"
          : "bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--border)]") +
        '"' + veto + ">" + _esc(seat.label || seat.seat || "") + "</span>"
      );
    }).join("");
  }

  function _feedShell() {
    return (
      '<div id="desk-feed-body" class="space-y-2"></div>' +
      '<div id="desk-feed-end"></div>'
    );
  }

  function _feedEmpty() {
    return (
      '<div class="h-full flex flex-col items-center justify-center text-center p-6 text-[var(--muted-foreground)]">' +
      '<div class="w-12 h-12 rounded-full bg-[var(--background)] border border-[var(--border)] flex items-center justify-center mb-3">' +
      '<i data-lucide="candlestick-chart" class="w-6 h-6 text-amber-500"></i></div>' +
      '<p class="text-xs font-bold text-[var(--foreground)]">' +
      _esc(_t("ui.boardroom.desk_feed_empty_title", "Noch keine Trading-Desk-Session")) + "</p>" +
      '<p class="text-[11px] mt-1 max-w-md">' +
      _esc(_t("ui.boardroom.desk_feed_empty_hint", "Ticker, Zeitrahmen und Frage links eingeben und die Session starten.")) +
      "</p></div>"
    );
  }

  function _feedItemHtml(item) {
    if (item.kind === "round") {
      const hint = item.n <= 1
        ? _t("ui.boardroom.desk_round_parallel_hint", "Alle Sitze antworten parallel auf die Eingangsfrage.")
        : _t("ui.boardroom.desk_round_sequential_hint", "Sequenzielle Runde.");
      return (
        '<div class="flex items-center gap-2 my-1.5">' +
        '<span class="h-px flex-1 bg-[var(--border)]"></span>' +
        '<span class="text-[10px] font-mono font-bold uppercase text-amber-600 dark:text-amber-400">' +
        _esc(_t("ui.boardroom.desk_round_label", "Runde {n}", { n: item.n })) + "</span>" +
        '<span class="text-[9px] font-mono text-[var(--muted-foreground)]">' + _esc(hint) + "</span>" +
        '<span class="h-px flex-1 bg-[var(--border)]"></span></div>'
      );
    }
    if (item.kind === "synthesis") {
      return (
        '<div class="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5">' +
        '<h4 class="text-[10px] font-mono font-bold uppercase text-amber-600 dark:text-amber-400 mb-1">' +
        _esc(_t("ui.boardroom.desk_synthesis_title", "Synthese des Desk Lead")) + "</h4>" +
        '<p class="text-[11px] whitespace-pre-wrap leading-relaxed text-[var(--foreground)]">' +
        _esc(item.text || "") + "</p></div>"
      );
    }
    const model = item.model ? ' · <span class="opacity-70">' + _esc(item.model) + "</span>" : "";
    return (
      '<div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)]">' +
      '<div class="flex items-center justify-between gap-2 mb-1">' +
      '<span class="text-[11px] font-bold font-mono text-[var(--foreground)] truncate">' +
      _esc(item.label || item.role || "") + "</span>" +
      '<span class="text-[9px] font-mono text-[var(--muted-foreground)] shrink-0">' +
      (item.round ? "R" + _esc(item.round) : "") + model + "</span></div>" +
      '<p class="text-[11px] whitespace-pre-wrap leading-relaxed text-[var(--muted-foreground)]">' +
      _esc(item.content || item.error || "") + "</p></div>"
    );
  }

  function _renderFeed() {
    const feed = _el("desk-feed");
    if (!feed) return;
    if (_lastFeed.length === 0) {
      feed.innerHTML = _feedEmpty();
      _icons();
      return;
    }
    feed.innerHTML = _feedShell();
    const body = _el("desk-feed-body");
    if (!body) return;
    body.innerHTML = _lastFeed.map(_feedItemHtml).join("");
    _icons();
    _scrollFeed();
  }

  function _appendFeed(item) {
    _lastFeed.push(item);
    let body = _el("desk-feed-body");
    if (!body) {
      _renderFeed();
      if (item.kind !== "round") _scrollFeed();
      return;
    }
    const tpl = document.createElement("div");
    tpl.innerHTML = _feedItemHtml(item);
    while (tpl.firstChild) body.appendChild(tpl.firstChild);
    _icons();
    if (item.kind !== "round") _scrollFeed();
  }

  function _scrollFeed() {
    const feed = _el("desk-feed");
    if (feed) feed.scrollTop = feed.scrollHeight;
  }

  function _resetFeed() {
    _lastFeed = [];
    _lastSynthesis = "";
    _renderFeed();
  }

  function _seatFor(desk, agentId) {
    const roster = desk && Array.isArray(desk.roster) ? desk.roster : [];
    const wanted = String(agentId || "").trim().toLowerCase();
    for (let i = 0; i < roster.length; i += 1) {
      if (String(roster[i].agent_id || "").trim().toLowerCase() === wanted) return roster[i];
    }
    return null;
  }

  // ---------------------------------------------------------------- ticket
  function _decisionStyle(decision) {
    if (decision === "GO_PAPER") return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40";
    if (decision === "WATCHLIST") return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40";
    return "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40";
  }

  function _decisionLabel(decision) {
    if (decision === "GO_PAPER") return _t("ui.boardroom.desk_decision_go", "GO (Paper)");
    if (decision === "WATCHLIST") return _t("ui.boardroom.desk_decision_watchlist", "Watchlist");
    return _t("ui.boardroom.desk_decision_no_trade", "No Trade");
  }

  function _biasLabel(bias) {
    if (bias === "long") return _t("ui.boardroom.desk_bias_long", "Long");
    if (bias === "short") return _t("ui.boardroom.desk_bias_short", "Short");
    return _t("ui.boardroom.desk_bias_none", "Kein Bias");
  }

  function _row(label, valueHtml) {
    return (
      '<div class="flex items-start justify-between gap-3 py-1 border-b border-[var(--border)] last:border-0">' +
      '<span class="text-[10px] font-mono uppercase text-[var(--muted-foreground)]">' + _esc(label) + "</span>" +
      '<span class="text-[11px] font-mono font-bold text-[var(--foreground)] text-right">' + valueHtml + "</span></div>"
    );
  }

  function _estimateTag() {
    return '<span class="text-[8.5px] font-normal text-[var(--muted-foreground)]"> (' +
      _esc(_t("ui.boardroom.desk_estimate_hint", "modellgenerierte Schätzung")) + ")</span>";
  }

  function _ticketEmptyHtml() {
    return (
      '<div class="h-full flex flex-col items-center justify-center text-center p-4 text-[var(--muted-foreground)]">' +
      '<p class="text-xs font-bold text-[var(--foreground)]">' +
      _esc(_t("ui.boardroom.desk_ticket_none_title", "Kein Ticket in diesem Lauf")) + "</p>" +
      '<p class="text-[11px] mt-1 max-w-md">' +
      _esc(_t("ui.boardroom.desk_ticket_none_hint", "Der Lauf endete ohne strukturiertes Ticket. Die Debatte im Feed bleibt vollständig lesbar.")) +
      "</p></div>"
    );
  }

  function _renderTicket(ticket, synthesis) {
    const box = _el("desk-ticket");
    const badge = _el("desk-ticket-decision");
    if (!box) return;
    _ticket = ticket && typeof ticket === "object" ? ticket : null;

    if (!_ticket || _ticket.status !== "ok") {
      if (badge) badge.classList.add("hidden");
      if (!_ticket) {
        box.innerHTML = _ticketEmptyHtml();
        return;
      }
      // status === "unparsed": never placeholder numbers, never an example value.
      box.innerHTML =
        '<div class="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 space-y-2">' +
        '<h4 class="text-[11px] font-mono font-bold uppercase text-amber-600 dark:text-amber-400">' +
        _esc(_t("ui.boardroom.desk_ticket_unparsed_title", "Kein strukturiertes Ticket extrahierbar")) + "</h4>" +
        '<p class="text-[11px] leading-relaxed text-[var(--foreground)]">' +
        _esc(_t("ui.boardroom.desk_ticket_unparsed_body", "Das Modell hat keinen gültigen JSON-Block geliefert. Es werden bewusst keine Zahlen geschätzt oder ersetzt — lies die Synthese des Desk Lead.")) +
        "</p>" + _synthesisBlock(synthesis) + "</div>";
      return;
    }

    const veto = _ticket.skeptic_veto === true;
    const decision = veto ? "NO_TRADE" : (_ticket.decision || "NO_TRADE");
    if (badge) {
      badge.className = "text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border " + _decisionStyle(decision);
      badge.textContent = _decisionLabel(decision);
      badge.classList.remove("hidden");
    }

    let html = "";
    if (veto) {
      html +=
        '<div class="p-2.5 rounded-xl border-2 border-rose-500 bg-rose-500/15">' +
        '<h4 class="text-[11px] font-mono font-black uppercase text-rose-500">⚠ ' +
        _esc(_t("ui.boardroom.desk_veto_title", "SKEPTIKER-VETO")) + "</h4>" +
        '<p class="text-[11px] leading-relaxed text-rose-600 dark:text-rose-300 mt-1">' +
        _esc(_t("ui.boardroom.desk_veto_body", "Das Vetorecht des Skeptikers ist aktiv. Die Entscheidung ist unabhängig vom Modelltext auf NO_TRADE gesetzt.")) +
        "</p></div>";
    }
    html += '<div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)]">';
    html += _row("Decision", _esc(_decisionLabel(decision)));
    html += _row("Bias", _esc(_biasLabel(_ticket.bias)));
    const ez = Array.isArray(_ticket.entry_zone) && _ticket.entry_zone.length === 2
      ? _num(_ticket.entry_zone[0]) + " – " + _num(_ticket.entry_zone[1]) : "—";
    html += _row(_t("ui.boardroom.desk_entry", "Entry-Zone"), _esc(ez) + _estimateTag());
    html += _row(_t("ui.boardroom.desk_invalidation", "Invalidation / Stop"), _esc(_num(_ticket.invalidation)) + _estimateTag());
    const targets = Array.isArray(_ticket.targets) && _ticket.targets.length
      ? _ticket.targets.map(_num).join(" · ") : "—";
    html += _row(_t("ui.boardroom.desk_targets", "Ziele"), _esc(targets) + _estimateTag());
    html += _row(_t("ui.boardroom.desk_rr", "R:R (berechnet)"), _esc(_num(_ticket.rr_computed)) +
      (_ticket.rr_model != null ? '<span class="block text-[9px] font-normal text-[var(--muted-foreground)]">' +
        _esc(_t("ui.boardroom.desk_rr_model", "Modell: {value}", { value: _num(_ticket.rr_model) })) + "</span>" : ""));
    if (_ticket.rr_consistent === false) {
      html += '<p class="text-[9.5px] font-mono text-rose-500 py-1">' +
        _esc(_t("ui.boardroom.desk_rr_inconsistent", "Modell-R:R weicht vom berechneten Wert ab")) + "</p>";
    }
    html += _row(_t("ui.boardroom.desk_confidence", "Confidence"), _esc(_num(_ticket.confidence)) + _estimateTag());
    html += _row(_t("ui.boardroom.desk_risk", "Risk-Score"), _esc(_num(_ticket.risk_score)) + _estimateTag());
    html += "</div>";

    const obj = Array.isArray(_ticket.skeptic_objections) ? _ticket.skeptic_objections : [];
    html += '<div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)]">';
    html += '<h4 class="text-[10px] font-mono font-bold uppercase text-[var(--foreground)] mb-1">' +
      _esc(_t("ui.boardroom.desk_objections", "Einwände des Skeptikers")) + "</h4>";
    if (obj.length === 0) {
      html += '<p class="text-[11px] text-[var(--muted-foreground)]">' +
        _esc(_t("ui.boardroom.desk_objections_none", "Keine Einwände übermittelt.")) + "</p>";
    } else {
      html += '<ul class="list-disc pl-4 space-y-1 text-[11px] text-[var(--foreground)]">' +
        obj.map(function (o) { return "<li>" + _esc(typeof o === "string" ? o : JSON.stringify(o)) + "</li>"; }).join("") +
        "</ul>";
    }
    html += "</div>";
    html += _synthesisBlock(synthesis);
    html += '<p class="text-[10px] leading-relaxed text-[var(--muted-foreground)] italic">' +
      _esc(_t("ui.boardroom.desk_provenance", "Alle Werte sind modellgenerierte Schätzungen aus deinen Eingaben — keine Marktdaten.")) + "</p>";
    html += '<p class="text-[10px] leading-relaxed text-amber-600 dark:text-amber-400 font-bold">' +
      _esc(_t("ui.boardroom.desk_execution_none", "Keine Orderausführung — reine Paper-Analyse, keine Anlageberatung.")) + "</p>";
    box.innerHTML = html;
    _icons();
  }

  function _synthesisBlock(text) {
    const body = String(text || _lastSynthesis || "").trim();
    if (!body) return "";
    return (
      '<div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] mt-2">' +
      '<h4 class="text-[10px] font-mono font-bold uppercase text-[var(--foreground)] mb-1">' +
      _esc(_t("ui.boardroom.desk_synthesis_title", "Synthese des Desk Lead")) + "</h4>" +
      '<p class="text-[11px] whitespace-pre-wrap leading-relaxed text-[var(--foreground)] max-h-64 overflow-y-auto custom-scrollbar">' +
      _esc(body) + "</p></div>"
    );
  }

  // ---------------------------------------------------------------- notice
  function _applyNotice(desk) {
    const box = _el("desk-notice");
    if (!box) return;
    const parts = ['<p data-i18n="ui.boardroom.desk_notice_title" class="font-mono font-bold uppercase mb-0.5">' +
      _esc(_t("ui.boardroom.desk_notice_title", "Hinweis zur Datenquelle")) + "</p>"];
    // Backend-provided strings win over the catalog when a run is active.
    if (desk && desk.disclaimer) {
      parts.push('<p class="font-bold text-rose-600 dark:text-rose-400">' + _esc(desk.disclaimer) + "</p>");
    }
    parts.push('<p data-i18n="ui.boardroom.desk_notice_data">' +
      _esc(_t("ui.boardroom.desk_notice_data", "Es ist keine Live-Marktdatenquelle angebunden. Ticker, Zeitrahmen, Modus, Notiz und Anhang sind deine Eingaben; jeder Kurs, jedes Level, jedes Verhältnis und jede Wahrscheinlichkeit im Ergebnis ist eine modellgenerierte Schätzung, keine Marktdaten.")) + "</p>");
    if (desk && desk.data_source) {
      parts.push('<p class="font-mono text-[9.5px] opacity-80">' +
        _esc(_t("ui.boardroom.desk_data_source_line", "Datenquelle: {value}", { value: desk.data_source })) + "</p>");
    }
    parts.push('<p data-i18n="ui.boardroom.desk_notice_paper" class="font-bold mt-1">' +
      _esc(_t("ui.boardroom.desk_notice_paper", "Nur Paper-Analyse: es wird keine Order ausgeführt. Keine Anlageberatung.")) + "</p>");
    box.innerHTML = parts.join("");
  }

  // ---------------------------------------------------------------- history
  async function _loadHistory() {
    const listEl = _el("desk-history-list");
    if (!listEl) return;
    listEl.innerHTML = '<p class="text-[11px] text-[var(--muted-foreground)]">' +
      _esc(_t("ui.boardroom.warroom_history_loading", "Lade Historie...")) + "</p>";
    try {
      const res = await fetch("/api/boardroom/history");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const rows = Array.isArray(data) ? data : [];
      _history = rows.filter(function (row) {
        return row && row.desk_preset === DESK_PRESET;
      });
      _renderHistory();
    } catch (err) {
      listEl.innerHTML = '<p class="text-[11px] text-rose-500 font-mono">Historie nicht ladbar: ' +
        _esc(err.message || err) + "</p>";
    }
  }

  function _renderHistory() {
    const listEl = _el("desk-history-list");
    if (!listEl) return;
    if (_history.length === 0) {
      listEl.innerHTML =
        '<p class="text-[11px] font-bold text-[var(--foreground)]">' +
        _esc(_t("ui.boardroom.desk_history_empty", "Noch keine archivierte Desk-Session")) + "</p>" +
        '<p class="text-[10.5px] text-[var(--muted-foreground)] mt-1">' +
        _esc(_t("ui.boardroom.desk_history_empty_hint", "Abgeschlossene Desk-Läufe erscheinen hier und lassen sich erneut öffnen.")) + "</p>";
      return;
    }
    listEl.innerHTML = "";
    _history.forEach(function (row) {
      const desk = row.desk && typeof row.desk === "object" ? row.desk : {};
      const ticket = row.desk_ticket && typeof row.desk_ticket === "object" ? row.desk_ticket : null;
      const redacted = row.redacted === true;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "w-full text-left p-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-amber-500/40 transition cursor-pointer flex items-center justify-between gap-2";
      let right = "";
      if (redacted) {
        right = '<span class="text-[9px] font-mono px-1.5 py-0.5 rounded border border-rose-500/30 text-rose-500 shrink-0">' +
          _esc(_t("ui.boardroom.desk_history_redacted", "Redigierter Eintrag (Tombstone)")) + "</span>";
      } else if (ticket && ticket.decision) {
        right = '<span class="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ' +
          _decisionStyle(ticket.skeptic_veto ? "NO_TRADE" : ticket.decision) + '">' +
          _esc(_decisionLabel(ticket.skeptic_veto ? "NO_TRADE" : ticket.decision)) + "</span>";
      } else {
        right = '<span class="text-[9px] font-mono text-[var(--muted-foreground)] shrink-0">' +
          _esc(_t("ui.boardroom.desk_history_no_ticket", "ohne Ticket")) + "</span>";
      }
      btn.innerHTML =
        '<div class="min-w-0">' +
        '<div class="text-[11px] font-bold text-[var(--foreground)] truncate">' +
        _esc((desk.ticker || "—") + " · " + (desk.timeframe || "—") + " · " + (desk.mode || "—")) + "</div>" +
        '<div class="text-[9.5px] font-mono text-[var(--muted-foreground)] truncate">' +
        _esc(row.date_display || row.timestamp || row.id || "") + "</div></div>" + right;
      btn.addEventListener("click", function () { _openHistoryEntry(row); });
      listEl.appendChild(btn);
    });
  }

  function _openHistoryEntry(row) {
    const desk = row.desk && typeof row.desk === "object" ? row.desk : {};
    _lastDesk = null; // history has no roster; seats fall back to the stored role label
    _applyNotice(desk);
    _rosterStrip();
    _lastFeed = [];
    _lastSynthesis = String(row.synthesis || "");
    const transcript = String(row.transcript || "").trim();
    if (transcript) {
      transcript.split(/\r?\n\s*\r?\n/).forEach(function (chunk) {
        const m = chunk.match(/^###?\s*([^\n:]+):\s*([\s\S]*)$/);
        if (m) {
          _lastFeed.push({ kind: "agent", label: m[1].trim(), content: m[2].trim(), round: null, model: "" });
        } else if (chunk.trim()) {
          _lastFeed.push({ kind: "synthesis", text: chunk.trim() });
        }
      });
    }
    if (!transcript && _lastSynthesis) _lastFeed.push({ kind: "synthesis", text: _lastSynthesis });
    _renderFeed();
    if (row.redacted === true) {
      const box = _el("desk-ticket");
      if (box) {
        box.innerHTML =
          '<div class="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 space-y-1">' +
          '<h4 class="text-[11px] font-mono font-bold uppercase text-rose-500">' +
          _esc(_t("ui.boardroom.desk_history_redacted", "Redigierter Eintrag (Tombstone)")) + "</h4>" +
          '<p class="text-[11px] text-[var(--foreground)]">' +
          _esc(_t("ui.boardroom.desk_history_redacted_hint", "Ticket, Aufgabe und Transkript wurden entfernt; der Eintrag bleibt im Audit-Trail.")) + "</p></div>";
      }
      const badge = _el("desk-ticket-decision");
      if (badge) badge.classList.add("hidden");
      _ticket = null;
      return;
    }
    _renderTicket(row.desk_ticket && typeof row.desk_ticket === "object" ? row.desk_ticket : null, _lastSynthesis);
  }

  // ---------------------------------------------------------------- attachment
  function _readAttachment(file) {
    const statusEl = _el("desk-attachment-status");
    if (!file) {
      _attachment = null;
      if (statusEl) statusEl.textContent = "";
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      _attachment = null;
      if (statusEl) statusEl.textContent = "Datei zu groß (max. 2 MB).";
      return;
    }
    const reader = new FileReader();
    reader.onload = function () {
      let text = String(reader.result || "");
      const chars = text.length;
      let truncated = false;
      if (text.length > ATTACHMENT_MAX_CHARS) {
        text = text.slice(0, ATTACHMENT_MAX_CHARS);
        truncated = true;
      }
      _attachment = { name: file.name, chars: chars, text: text, truncated: truncated };
      if (statusEl) {
        statusEl.textContent =
          _t("ui.boardroom.desk_attachment_header", "Angehängte Datei: {name}", { name: file.name }) + " · " +
          _t("ui.boardroom.desk_attachment_chars", "{n} Zeichen", { n: chars }) +
          (truncated ? " · " + _t("ui.boardroom.desk_attachment_truncated", "serverseitig gekürzt") : "");
      }
    };
    reader.onerror = function () {
      _attachment = null;
      if (statusEl) statusEl.textContent = "Datei nicht lesbar.";
    };
    reader.readAsText(file);
  }

  // ---------------------------------------------------------------- run
  function _setRunning(running) {
    _activeRun = running;
    const runBtn = _el("desk-run-btn");
    const stopBtn = _el("desk-stop-btn");
    if (runBtn) runBtn.disabled = running;
    if (stopBtn) stopBtn.disabled = !running;
  }

  function _composeTask(note) {
    if (!_attachment) return note;
    return note + "\n\n---\nAnhang: " + _attachment.name + "\n" + _attachment.text;
  }

  function _dispatchFrame(frame) {
    const type = String(frame.type || "");
    if (type === "start") {
      if (frame.desk && typeof frame.desk === "object") {
        _lastDesk = frame.desk;
        _applyNotice(frame.desk);
        // Roster labels come from the backend only; nothing is hardcoded here.
        _rosterStrip();
      }
      return;
    }
    if (type === "round_start") {
      _appendFeed({ kind: "round", n: Number(frame.round) || 1 });
      return;
    }
    if (type === "agent_response") {
      const seat = _seatFor(_lastDesk, frame.agent_id);
      _appendFeed({
        kind: "agent",
        label: (seat && seat.label) || frame.role || frame.agent_name || "",
        content: String(frame.content || ""),
        round: frame.round != null ? frame.round : null,
        model: frame.model ? String(frame.model) : "",
      });
      return;
    }
    if (type === "final_synthesis") {
      _lastSynthesis = String(frame.content || "");
      _appendFeed({ kind: "synthesis", text: _lastSynthesis });
      return;
    }
    if (type === "done") {
      if (frame.synthesis) _lastSynthesis = String(frame.synthesis);
      _renderTicket(frame.desk_ticket && typeof frame.desk_ticket === "object" ? frame.desk_ticket : null, _lastSynthesis);
      return;
    }
    if (type === "cancelled") {
      _appendFeed({ kind: "synthesis", text: "⏹ " + String(frame.content || frame.cancel_reason || "cancelled") });
      return;
    }
    if (type === "error") {
      _appendFeed({ kind: "agent", label: "Error", content: String(frame.content || ""), round: null, model: "" });
      return;
    }
    if (type === "no_consensus" || type === "consensus_reached") {
      _appendFeed({
        kind: "agent",
        label: String(type === "consensus_reached" ? "Konsens" : "Kein Konsens"),
        content: String(frame.content || frame.reason || ""),
        round: null,
        model: "",
      });
    }
  }

  function _handleLine(line) {
    if (!line || line.slice(0, 5) !== "data:") return;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let frame;
    try {
      frame = JSON.parse(payload);
    } catch (err) {
      return;
    }
    if (frame && typeof frame === "object") _dispatchFrame(frame);
  }

  async function runBoardroomTradingDesk() {
    if (_activeRun) return;
    const noteEl = _el("desk-note");
    const tickerEl = _el("desk-ticker");
    const frameEl = _el("desk-timeframe");
    const modeEl = _el("desk-mode");
    const budgetEl = _el("desk-budget");

    const note = (noteEl ? noteEl.value : "").trim();
    const ticker = (tickerEl ? tickerEl.value : "").trim();
    const timeframe = frameEl && TIMEFRAMES.indexOf(frameEl.value) !== -1 ? frameEl.value : "15m";
    const mode = modeEl && MODES.indexOf(modeEl.value) !== -1 ? modeEl.value : "paper_analysis";
    const budget = budgetEl && BUDGET_REASONING[budgetEl.value] ? budgetEl.value : "cheap";

    if (!ticker) {
      _notify("Trading Desk", _t("ui.boardroom.desk_ticker_required", "Bitte gib einen Ticker an."), "warning");
      return;
    }
    if (!TICKER_RE.test(ticker)) {
      _notify("Trading Desk", _t("ui.boardroom.desk_ticker_invalid", "Erlaubt sind 1–24 Zeichen aus Buchstaben, Ziffern und . / : _ -"), "warning");
      return;
    }
    if (!note) {
      _notify("Trading Desk", _t("ui.boardroom.desk_question_label", "Frage / Kontext") + ": Pflicht", "warning");
      return;
    }

    // Never send slots / use_moa / chairman_id; rounds are always <= 2.
    const payload = {
      task: _composeTask(note),
      rounds: MAX_ROUNDS,
      reasoning_level: BUDGET_REASONING[budget],
      desk: { ticker: ticker, timeframe: timeframe, mode: mode, note: note },
    };

    _ctrl = new AbortController();
    _setRunning(true);
    _lastDesk = null;
    _lastSynthesis = "";
    _ticket = null;
    _resetFeed();
    _applyNotice(null);
    _rosterStrip();
    _renderTicket(null, "");
    _appendFeed({ kind: "round", n: 1 });

    try {
      const res = await fetch("/api/boardroom/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        body: JSON.stringify(payload),
        signal: _ctrl.signal,
      });
      if (!res.ok) {
        let detail = "HTTP " + res.status;
        try {
          const j = await res.json();
          if (j && j.detail) detail = typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail);
        } catch (err) { /* body was not JSON */ }
        throw new Error(detail);
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        let nl = buffer.indexOf("\n");
        while (nl !== -1) {
          _handleLine(buffer.slice(0, nl).replace(/\r$/, ""));
          buffer = buffer.slice(nl + 1);
          nl = buffer.indexOf("\n");
        }
      }
      if (buffer) _handleLine(buffer.replace(/\r$/, ""));
    } catch (err) {
      if (err && err.name === "AbortError") {
        _appendFeed({ kind: "synthesis", text: "⏹ " + "Session abgebrochen." });
      } else {
        _appendFeed({ kind: "agent", label: "Error", content: String((err && err.message) || err), round: null, model: "" });
      }
    } finally {
      _setRunning(false);
      _ctrl = null;
      _loadHistory();
    }
  }

  async function stopBoardroomTradingDesk() {
    if (_ctrl) {
      try { _ctrl.abort(); } catch (err) { /* already aborted */ }
    }
    try {
      await fetch("/api/boardroom/cancel", { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "desk_client_stop" }) });
    } catch (err) {
      /* the abort already stopped the reader; cancel is best effort */
    }
  }

  function _restoreInputs() {
    try {
      const saved = JSON.parse(window.localStorage.getItem("archonDeskTradingDesk.inputs") || "null");
      if (!saved || typeof saved !== "object") return;
      const set = function (id, v) { const el = _el(id); if (el && v != null) el.value = v; };
      set("desk-ticker", saved.ticker);
      set("desk-timeframe", TIMEFRAMES.indexOf(saved.timeframe) !== -1 ? saved.timeframe : null);
      set("desk-mode", MODES.indexOf(saved.mode) !== -1 ? saved.mode : null);
      set("desk-budget", BUDGET_REASONING[saved.budget] ? saved.budget : null);
      set("desk-note", saved.note);
    } catch (err) { /* corrupt storage: keep the defaults */ }
  }

  function _persistInputs() {
    try {
      const get = function (id) { const el = _el(id); return el ? el.value : ""; };
      window.localStorage.setItem("archonDeskTradingDesk.inputs", JSON.stringify({
        ticker: get("desk-ticker"), timeframe: get("desk-timeframe"),
        mode: get("desk-mode"), budget: get("desk-budget"), note: get("desk-note"),
      }));
    } catch (err) { /* storage full/disabled: non-fatal */ }
  }

  let _wired = false;
  async function initBoardroomTradingDesk() {
    _applyNotice(_lastDesk);
    if (!_wired) {
      _wired = true;
      _restoreInputs();
      const tickerEl = _el("desk-ticker");
      if (tickerEl) {
        tickerEl.addEventListener("input", function () {
          const ok = !tickerEl.value || TICKER_RE.test(tickerEl.value.trim());
          tickerEl.classList.toggle("border-rose-500", !ok);
        });
      }
      const fileEl = _el("desk-attachment");
      if (fileEl) {
        fileEl.addEventListener("change", function () {
          _readAttachment(fileEl.files && fileEl.files[0] ? fileEl.files[0] : null);
        });
      }
      ["desk-ticker", "desk-timeframe", "desk-mode", "desk-budget", "desk-note"].forEach(function (id) {
        const el = _el(id);
        if (el) el.addEventListener("change", _persistInputs);
        if (el && el.tagName === "TEXTAREA") el.addEventListener("input", _persistInputs);
      });
      window.addEventListener("archon:language-changed", function () {
        _applyNotice(_lastDesk);
        _rosterStrip();
        if (_lastFeed.length) _renderFeed();
        if (_ticket) _renderTicket(_ticket, _lastSynthesis);
        _renderHistory();
      });
    }
    _setRunning(_activeRun);
    if (_lastFeed.length === 0) _renderFeed();
    await _loadHistory();
  }

  window.initBoardroomTradingDesk = initBoardroomTradingDesk;
  window.runBoardroomTradingDesk = runBoardroomTradingDesk;
  window.stopBoardroomTradingDesk = stopBoardroomTradingDesk;
})();
