/**
 * Archon OS — AI Boardroom War-Room & Pre-Mortem Stresstest Controller (M137)
 * Lazy-loaded via archon_lazy_loader.js when the user opens the War-Room tab.
 */
(function () {
  "use strict";

  function _esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function _riskBadgeStyle(level) {
    const up = String(level || "UNKNOWN").toUpperCase();
    if (up === "CRITICAL" || up === "HIGH") {
      return "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/40";
    }
    if (up === "MEDIUM") {
      return "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40";
    }
    return "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/40";
  }

  function _renderWarRoomResult(data) {
    const panel = document.getElementById("warroom-result-panel");
    const badge = document.getElementById("warroom-risk-badge");
    if (!panel) return;

    const risk = String(data.overall_risk_level || "UNKNOWN").toUpperCase();
    if (badge) {
      badge.className = "text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border " + _riskBadgeStyle(risk);
      badge.textContent = "RISIKO: " + risk + (data.blocked ? " · BLOCKIERT" : "");
      badge.classList.remove("hidden");
    }

    const evals = Array.isArray(data.adversary_evaluations) ? data.adversary_evaluations : [];
    const mitigations = Array.isArray(data.mitigation_plan) ? data.mitigation_plan : [];
    const hitl = data.hitl_enforcement || null;

    let html = "";
    html += '<div class="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-1.5">';
    html += '  <div class="flex items-center justify-between gap-2">';
    html += '    <span class="text-xs font-bold text-[var(--foreground)]">' + _esc(data.topic || "War-Room Simulation") + "</span>";
    html += '    <span class="text-[10px] font-mono px-1.5 py-0.5 rounded border ' + _riskBadgeStyle(risk) + '">' + _esc(risk) + "</span>";
    html += "  </div>";
    html += '  <p class="text-[11px] font-mono ' + (data.blocked ? "text-rose-500 font-bold" : "text-emerald-600 dark:text-emerald-400") + '">' + _esc(data.recommendation || "") + "</p>";
    if (hitl) {
      html += '  <p class="text-[10px] font-mono text-[var(--muted-foreground)]">HITL-Gate: Decision=' + _esc(String(Boolean(hitl.decision_created))) + ", Task-Block=" + _esc(String(Boolean(hitl.task_blocked))) + "</p>";
    }
    html += "</div>";

    if (evals.length > 0) {
      html += '<div class="grid grid-cols-1 md:grid-cols-3 gap-2.5">';
      evals.forEach(function (ev) {
        const evRisk = String(ev.risk_level || ev.severity || "MEDIUM").toUpperCase();
        const roleName = ev.adversary || ev.role || ev.persona || "Gegner";
        const body = ev.critique || ev.findings || ev.analysis || ev.response || "";
        html += '<div class="p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-col gap-1.5">';
        html += '  <div class="flex items-center justify-between gap-1">';
        html += '    <span class="text-[11px] font-bold font-mono text-[var(--foreground)] truncate">' + _esc(roleName) + "</span>";
        html += '    <span class="text-[9px] font-mono px-1.5 py-0.5 rounded border ' + _riskBadgeStyle(evRisk) + '">' + _esc(evRisk) + "</span>";
        html += "  </div>";
        html += '  <p class="text-[11px] text-[var(--muted-foreground)] whitespace-pre-wrap leading-relaxed">' + _esc(body) + "</p>";
        html += "</div>";
      });
      html += "</div>";
    }

    if (mitigations.length > 0) {
      html += '<div class="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-1.5">';
      html += '  <h4 class="text-[11px] font-mono font-bold uppercase text-amber-600 dark:text-amber-400">Empfohlene Gegenmaßnahmen</h4>';
      html += '  <ul class="list-disc pl-4 space-y-1 text-[11px] text-[var(--foreground)]">';
      mitigations.forEach(function (m) {
        html += "<li>" + _esc(typeof m === "string" ? m : JSON.stringify(m)) + "</li>";
      });
      html += "  </ul>";
      html += "</div>";
    }

    panel.innerHTML = html;
    if (window.lucide) window.lucide.createIcons();
  }

  async function initBoardroomWarRoom() {
    const listEl = document.getElementById("warroom-history-list");
    if (!listEl) return;
    listEl.innerHTML = '<p class="text-[11px] text-[var(--muted-foreground)]">Lade Historie...</p>';

    try {
      const res = await fetch("/api/simulation/war-room/history?limit=15");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json();
      const rows = Array.isArray(data.history) ? data.history : [];
      if (rows.length === 0) {
        listEl.innerHTML = '<p class="text-[11px] text-[var(--muted-foreground)]">Noch keine War-Room-Läufe gespeichert.</p>';
        return;
      }

      listEl.innerHTML = "";
      rows.forEach(function (row) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "w-full text-left p-2 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-rose-500/40 transition cursor-pointer flex items-center justify-between gap-2";
        const risk = String(row.overall_risk_level || row.risk_level || "MEDIUM").toUpperCase();
        btn.innerHTML =
          '<div class="min-w-0">' +
          '  <div class="text-[11px] font-bold text-[var(--foreground)] truncate">' + _esc(row.topic || "Simulation #" + row.id) + "</div>" +
          '  <div class="text-[9.5px] font-mono text-[var(--muted-foreground)]">' + _esc(row.created_at || "") + "</div>" +
          "</div>" +
          '<span class="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border shrink-0 ' + _riskBadgeStyle(risk) + '">' + _esc(risk) + "</span>";
        btn.addEventListener("click", function () {
          const sim = row.simulation_json && typeof row.simulation_json === "object" ? row.simulation_json : {};
          _renderWarRoomResult({
            topic: row.topic,
            overall_risk_level: risk,
            blocked: risk === "HIGH" || risk === "CRITICAL",
            recommendation: row.mitigation_plan || "",
            adversary_evaluations: sim.adversary_evaluations || [],
            mitigation_plan: row.mitigation_plan ? [row.mitigation_plan] : [],
          });
        });
        listEl.appendChild(btn);
      });
    } catch (err) {
      listEl.innerHTML = '<p class="text-[11px] text-rose-500 font-mono">Historie nicht ladbar: ' + _esc(err.message || err) + "</p>";
    }
  }

  async function runBoardroomWarRoom() {
    const topicEl = document.getElementById("warroom-topic");
    const proposalEl = document.getElementById("warroom-proposal");
    const taskIdEl = document.getElementById("warroom-task-id");
    const btn = document.getElementById("warroom-run-btn");
    const panel = document.getElementById("warroom-result-panel");

    const topic = (topicEl ? topicEl.value : "").trim();
    const proposal = (proposalEl ? proposalEl.value : "").trim();
    const taskId = (taskIdEl ? taskIdEl.value : "").trim();

    if (!topic || !proposal) {
      if (typeof window.showNotification === "function") {
        window.showNotification("War-Room", "Bitte Thema und Entwurf ausfüllen.", "warning");
      }
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.classList.add("opacity-60");
    }
    if (panel) {
      panel.innerHTML =
        '<div class="h-full flex flex-col items-center justify-center p-6 text-center">' +
        '  <p class="text-xs font-mono font-bold text-rose-500 animate-pulse">War-Room Stresstest läuft (3 gegnerische Rollen prüfen)...</p>' +
        "</div>";
    }

    try {
      const payload = { topic: topic, proposal: proposal };
      if (taskId) payload.task_id = taskId;

      const res = await fetch("/api/simulation/war-room", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "HTTP " + res.status);
      }
      _renderWarRoomResult(data);
      initBoardroomWarRoom();
    } catch (err) {
      if (panel) {
        panel.innerHTML = '<div class="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-mono text-rose-500">Fehler: ' + _esc(err.message || err) + "</div>";
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.classList.remove("opacity-60");
      }
    }
  }

  window.initBoardroomWarRoom = initBoardroomWarRoom;
  window.runBoardroomWarRoom = runBoardroomWarRoom;
})();
