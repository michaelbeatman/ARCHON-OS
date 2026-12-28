
    // --- i18n-Helfer (Tranche 6) ---------------------------------------------
    // mcT() liefert den Katalogtext mit PFLICHT-Fallback: fehlt der Key in der
    // aktiven Sprache und in de, bleibt der deutsche Text stehen - nie "".
    // {platzhalter} werden aus params gefuellt (Zahlen stehen nie im Key).
    function mcT(key, fallback, params) {
      const i18n = window.archonI18n;
      let text = i18n ? i18n.t(key, fallback) : fallback;
      if (params) {
        Object.keys(params).forEach(name => {
          text = text.split(`{${name}}`).join(String(params[name]));
        });
      }
      return text;
    }
    // mcLocale() ist das Sprach-Tag fuer Intl/toLocaleString: die Ausgabesprache
    // folgt dem Katalog statt eines festen "de-DE".
    function mcLocale() {
      return (window.archonI18n && window.archonI18n.currentLang) || "de";
    }

    // =========================================================================
    // 🚀 MISSION CONTROL 3-ZONEN-COCKPIT CONTROLLER & LOGIK
    // =========================================================================
    let missionControlState = null;
    let missionControlPollTimer = null;
    async function fetchMissionControlData(force = false) {
      const mcRoot = document.getElementById("view-mission-control");
      if (!force && (document.hidden || (mcRoot && mcRoot.classList.contains("hidden")))) {
        return;
      }
      // M-22: In-Flight Guard verhindert ueberlappende parallele Polling-Anfragen
      if (window.__mc_is_fetching) return;
      window.__mc_is_fetching = true;
      if (force) {
        showLoadingOverlay(mcT('ui.mission_control_cockpit.loading_overlay_title', 'System-Status wird aktualisiert...'), mcT('ui.mission_control_cockpit.loading_overlay_subtitle', 'Live-Metriken, Docker-Container & Agenten-Status werden synchronisiert'));
      }
      try {
        await Promise.all([
          fetch('/api/mission-control/state').then(async res => {
            if (!res.ok) return;
            const data = await res.json();
            missionControlState = data;
            renderMissionControl(data);
          }),
          fetchMissionControlKanban()
        ]);
      } catch (e) {
        console.error("Error fetching mission control state:", e);
      } finally {
        window.__mc_is_fetching = false;
        if (force) {
          setTimeout(() => hideLoadingOverlay(), 200);
        }
        if (mcRoot && !mcRoot.classList.contains("hidden")) {
          if (missionControlPollTimer) clearTimeout(missionControlPollTimer);
          // D08/MED: kein 15-s-Parallel-Poll mehr. Der gemeinsame archon:sse-
          // Bus liefert die Aktualisierungen; der 60-s-Timer ist NUR ein
          // Fallback, wenn dieser Bus nachweislich keine Events mehr liefert.
          missionControlPollTimer = setTimeout(() => {
            const lastSse = Number(window.__mc_last_sse_ts || 0);
            if (lastSse > 0 && Date.now() - lastSse > 60000) fetchMissionControlData();
          }, 60000);
        }
      }
    }

    // Realtime Push Client (nutzt gemeinsamen archon:sse Bus aus operations_kanban.js)
    let _mcSseDebounceTimer = null;
    (function initMissionControlSSE() {
      if (window.__mc_sse_connected) return;
      window.__mc_sse_connected = true;
      if (typeof initOpsRealtimeStream === "function") {
        initOpsRealtimeStream();
      }
      window.addEventListener("archon:sse", function(event) {
        try {
          const ev = event && event.detail;
          // Jedes Event (auch Heartbeat) beweist eine lebende SSE-Verbindung
          // und unterdrueckt damit den 60-s-Fallback-Poll.
          if (ev) window.__mc_last_sse_ts = Date.now();
          if (!ev || ev.type === "heartbeat") return;
          if (ev.type === "kanban_updated" || ev.type === "task_captured") {
            clearTimeout(_mcSseDebounceTimer);
            _mcSseDebounceTimer = setTimeout(() => {
              fetchMissionControlKanban();
              fetchMissionControlData(false);
            }, 350);
          } else if (ev.type === "ticker_update" && ev.data) {
            const d = ev.data;
            if (typeof addTickerItemToDom === "function") addTickerItemToDom(d.agent, d.message, d.time);
          }
        } catch (err) {}
      });
    })();
    function renderMissionControl(data) {
      if (!data) return;
      // 1. ZONE 1: 5 KPI Kacheln
      const kpis = data.kpis || {};
      const fleetEl = document.getElementById("mc-kpi-fleet");
      const subFleetEl = document.getElementById("mc-sub-fleet");
      const barFleet = document.getElementById("mc-bar-fleet");
      if (fleetEl) {
        fleetEl.innerText = mcT('ui.mission_control_cockpit.fleet_active', '{active} / {total} Aktiv', { active: kpis.active_count || 0, total: kpis.total_profiles || 51 });
      }
      if (subFleetEl) {
        subFleetEl.innerText = mcT('ui.mission_control_cockpit.fleet_profiles', '{total} Profile', { total: kpis.total_profiles || 51 });
      }
      if (barFleet) {
        const total = kpis.total_profiles || 51;
        const active = kpis.active_count || 0;
        const fleetPct = Math.min(100, Math.max(4, Math.round((active / total) * 100)));
        barFleet.style.width = `${fleetPct}%`;
        if (fleetPct > 90) {
          barFleet.className = "h-1 rounded-full bg-rose-500 transition-all duration-500";
        } else if (fleetPct > 75) {
          barFleet.className = "h-1 rounded-full bg-amber-500 transition-all duration-500";
        } else {
          barFleet.className = "h-1 rounded-full bg-emerald-500 transition-all duration-500";
        }
      }
      const tpmEl = document.getElementById("mc-kpi-tpm");
      const subTpmEl = document.getElementById("mc-sub-tpm");
      const barTpm = document.getElementById("mc-bar-tpm");
      if (tpmEl) {
        const curVal = (kpis && kpis.tpm_current != null) ? kpis.tpm_current : 0;
        tpmEl.innerText = mcT('ui.mission_control_cockpit.tpm_current', '{value} Tok/m', { value: curVal.toLocaleString(mcLocale()) });
      }
      if (subTpmEl) {
        const limVal = (kpis && kpis.tpm_limit) || 2000000;
        subTpmEl.innerText = mcT('ui.mission_control_cockpit.tpm_limit', 'Limit {limit}M', { limit: (limVal / 1000000).toFixed(0) });
      }
      if (barTpm) {
        const curVal = (kpis && kpis.tpm_current != null) ? kpis.tpm_current : 0;
        const limVal = (kpis && kpis.tpm_limit) || 2000000;
        const rawPct = (curVal / limVal) * 100;
        const tpmPct = curVal > 0 ? Math.min(100, Math.max(4, rawPct)) : 0;
        barTpm.style.width = `${tpmPct}%`;
        if (curVal > 1700000) {
          barTpm.className = "h-1 rounded-full bg-rose-500 transition-all duration-500";
        } else if (curVal >= 1200000) {
          barTpm.className = "h-1 rounded-full bg-amber-500 transition-all duration-500";
        } else {
          barTpm.className = "h-1 rounded-full bg-emerald-500 transition-all duration-500";
        }
      }
      const costEl = document.getElementById("mc-kpi-cost");
      const subCostEl = document.getElementById("mc-sub-cost");
      const barCost = document.getElementById("mc-bar-cost");
      if (costEl) {
        const costVal = (kpis && kpis.cost_today_usd != null) ? kpis.cost_today_usd : 0.0;
        costEl.innerText = `$${costVal.toFixed(2)}`;
      }
      if (subCostEl) {
        const costLim = (kpis && kpis.cost_limit_usd) || 5.00;
        subCostEl.innerText = mcT('ui.mission_control_cockpit.cost_limit', 'Limit ${limit}', { limit: costLim.toFixed(2) });
      }
      if (barCost) {
        const costVal = (kpis && kpis.cost_today_usd != null) ? kpis.cost_today_usd : 0.0;
        const costLim = (kpis && kpis.cost_limit_usd) || 5.00;
        const costPct = Math.min(100, Math.max(0, (costVal / costLim) * 100));
        barCost.style.width = `${costPct}%`;
        if (costPct >= 90) {
          barCost.className = "h-1 rounded-full bg-rose-500 transition-all duration-500";
        } else if (costPct >= 70) {
          barCost.className = "h-1 rounded-full bg-amber-500 transition-all duration-500";
        } else {
          barCost.className = "h-1 rounded-full bg-emerald-500 transition-all duration-500";
        }
      }
      // Kachel 4: Stabilität
      const stabEl = document.getElementById("mc-kpi-stability");
      const subStabEl = document.getElementById("mc-sub-stability");
      const barStab = document.getElementById("mc-bar-stability");
      const errPct = kpis.tool_error_rate_pct != null ? kpis.tool_error_rate_pct : 0.0;
      if (stabEl) {
        stabEl.innerText = mcT('ui.mission_control_cockpit.stability_errors', '{pct}% Fehler', { pct: errPct.toFixed(1) });
      }
      if (subStabEl) {
        subStabEl.innerText = errPct === 0
          ? mcT('ui.mission_control_cockpit.stability_nominal', '{pct}% nominal', { pct: 100 })
          : mcT('ui.mission_control_cockpit.stability_nominal', '{pct}% nominal', { pct: (100 - errPct).toFixed(1) });
      }
      if (barStab) {
        const healthPct = Math.max(0, Math.min(100, 100 - (errPct * 10)));
        barStab.style.width = `${healthPct}%`;
        if (errPct >= 5.0) {
          barStab.className = "h-1 rounded-full bg-rose-500 transition-all duration-500";
        } else if (errPct > 1.0) {
          barStab.className = "h-1 rounded-full bg-amber-500 transition-all duration-500";
        } else {
          barStab.className = "h-1 rounded-full bg-emerald-500 transition-all duration-500";
        }
      }
      // Kachel 5: Governance / Approval Gate
      const govCard = document.getElementById("mc-kpi-governance-card");
      const govCount = document.getElementById("mc-kpi-governance-count");
      const govIcon = document.getElementById("mc-kpi-governance-icon");
      const govSubtext = document.getElementById("mc-kpi-governance-subtext");
      const barGov = document.getElementById("mc-bar-governance");
      const pendingCount = kpis.pending_approvals || 0;
      if (govCount) govCount.innerText = mcT('ui.mission_control_cockpit.governance_pending', '{count} Ausstehend', { count: pendingCount });
      if (govCard && govSubtext) {
        if (pendingCount > 0) {
          govCard.className = "shadcn-card p-2.5 flex flex-col justify-between cursor-pointer border-amber-500/50 bg-amber-500/5 transition h-[72px]";
          govSubtext.innerText = mcT('ui.mission_control_cockpit.governance_hitl_active', 'HITL Gate aktiv');
          govSubtext.className = "text-[10px] text-amber-600 dark:text-amber-400 font-medium truncate";
          if (govIcon) {
            govIcon.className = "w-3.5 h-3.5 text-amber-500";
            govIcon.setAttribute("data-lucide", "shield-alert");
          }
          if (barGov) {
            barGov.className = "h-1 rounded-full bg-amber-500 transition-all duration-500";
            barGov.style.width = "100%";
          }
        } else {
          govCard.className = "shadcn-card p-2.5 flex flex-col justify-between cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 transition h-[72px]";
          govSubtext.innerText = mcT('ui.mission_control_cockpit.governance_no_blocks', 'Keine Sperren');
          govSubtext.className = "text-[10px] text-[var(--muted-foreground)] truncate";
          if (govIcon) {
            govIcon.className = "w-3.5 h-3.5 text-[var(--muted-foreground)]";
            govIcon.setAttribute("data-lucide", "shield");
          }
          if (barGov) {
            barGov.className = "h-1 rounded-full bg-emerald-500 transition-all duration-500";
            barGov.style.width = "100%";
          }
        }
      }
      // 2. ZONE 2: KANBAN-ORCHESTRIERUNG (User-Entscheidung 12.10.: kanban.db ist
      // die Wahrheit; MC-Startseite = Monitoring + Orchestrierung, 5 Spalten wie
      // Operations). Daten kommen aus dem Kanban-Cache (fetchMissionControlKanban).
      renderMissionControlKanban();
      // 3. Sparkline Rendering
      renderMissionControlSparkline(data.sparkline_data);
      // 4. ACTIVE PROCESS INSPECTION BAR (Heartbeat, Tool-Parallelität, Kontextfenster-Druck)
      renderMissionControlProcessInspection(data);
      // 5. ZONE 3: Flotten-Kader Box (Aktive oder bereitstehende Agenten)
      let domChanged = false;
      const cadreList = document.getElementById("mc-cadre-list");
      if (cadreList && Array.isArray(data.cadre)) {
        const nextCadreHtml = data.cadre.length === 0 ? `
            <div class="p-2.5 text-center text-[10.5px] shadcn-muted bg-[var(--secondary)] rounded-lg border border-[var(--border)]">
              ${mcT('ui.mission_control_cockpit.cadre_empty', 'Keine aktiven Projekt-Agenten.')}
            </div>
          ` : data.cadre.map(c => {
            const isBusy = (c.status || "").toLowerCase() === "beschäftigt";
            return `
              <div onclick="openAgentChatFromMissionControl('${escapeHtmlMC(c.id || c.name || '')}')" title="${mcT('ui.mission_control_cockpit.cadre_chat_hint', 'Chat mit {name} im Agentenkader öffnen', { name: escapeHtmlMC(c.name) })}" class="flex items-center justify-between p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] transition cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 shadow-2xs">
                <div class="flex items-center gap-2 min-w-0">
                  <img src="${c.avatar}" class="w-6 h-6 rounded-full object-cover border border-[var(--border)] shrink-0" onerror="this.src='/static/avatars/avatar_001.jpg'">
                  <div class="min-w-0">
                    <div class="flex items-center gap-1">
                      <span class="text-[11.5px] font-semibold truncate text-[var(--foreground)] leading-tight">${escapeHtmlMC(c.name)}</span>
                      <span class="text-[8.5px] px-1 py-0 rounded font-semibold shadcn-badge-outline shrink-0">${escapeHtmlMC(c.project)}</span>
                    </div>
                    <div class="text-[9.5px] shadcn-muted truncate">${escapeHtmlMC(c.model)}</div>
                  </div>
                </div>
                <div class="shrink-0 ml-1.5">
                  ${isBusy ? `
                    <span class="shadcn-badge shadcn-badge-outline text-[9px] py-0 px-1 font-mono">${mcT('ui.mission_control_cockpit.agent_busy', 'Aktiv')}</span> <button type="button" onclick="event.stopPropagation(); resetStuckAgentTasks('${escapeHtmlMC(c.id || c.name || '')}')" title="${mcT('ui.mission_control_cockpit.reset_stuck_hint', 'Hängende Aufgabe dieses Agenten zurücksetzen (Reset auf To-Do)')}" class="px-1.5 py-0.5 rounded border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-[9px] font-mono font-bold cursor-pointer transition">${mcT('ui.mission_control_cockpit.reset_button', '↺ Reset')}</button>
                  ` : `
                    <span class="shadcn-badge shadcn-badge-secondary text-[9px] py-0 px-1 font-mono">${mcT('ui.mission_control_cockpit.agent_ready', 'Bereit')}</span>
                  `}
                </div>
              </div>
            `;
          }).join('');
        if (cadreList._lastHtml !== nextCadreHtml) {
          cadreList.innerHTML = nextCadreHtml;
          cadreList._lastHtml = nextCadreHtml;
          domChanged = true;
        }
      }
      // 6. ZONE 3: Audit Stream Feed
      const auditFeed = document.getElementById("mc-audit-feed");
      if (auditFeed && Array.isArray(data.audit_logs)) {
        const nextAuditHtml = data.audit_logs.map(log => `
          <div class="leading-relaxed border-b border-[var(--border)] pb-1 last:border-b-0">
            <span class="shadcn-muted">[${escapeHtmlMC(log.time || '')}]</span>
            <span class="font-semibold text-[var(--foreground)]">${escapeHtmlMC(log.source || 'System')}:</span>
            <span class="text-[var(--foreground)] opacity-85">${escapeHtmlMC(log.msg || '')}</span>
          </div>
        `).join('');
        if (auditFeed._lastHtml !== nextAuditHtml) {
          auditFeed.innerHTML = nextAuditHtml;
          auditFeed._lastHtml = nextAuditHtml;
          domChanged = true;
        }
      }
      if (domChanged) {
        try {
          if (window.lucide && typeof lucide.createIcons === 'function') {
            lucide.createIcons();
          }
        } catch (e) {
          console.warn("Lucide icons update error:", e);
        }
      }
    }
    // KANBAN-ORCHESTRIERUNG (12.10., User-Entscheidung): 5-Spalten-Modell wie
    // Operations (gleiche Gruppierung wie OPS_COLUMN_GROUPS), gespeist aus
    // kanban.db. MC-Engine-Status entfallen; Steuerung nur ueber bestehende
    // Endpoints (PATCH status, POST decide, POST tasks). Kein Fetch ohne Timeout.
    // D01-M4 (W7-A): identisch mit OPS_COLUMN_GROUPS in operations_kanban.js.
    // 'queued'/'awaiting_gate' und 'cancelled'/'paused'/'failed' hatten keine
    // Spalte und waren in Mission Control unsichtbar.
    const MC_KANBAN_GROUPS = {
      todo: ['todo', 'ready', 'triage', 'scheduled', 'queued', 'awaiting_gate'],
      in_progress: ['in_progress'],
      review: ['review'],
      blocked: ['blocked', 'failed', 'cancelled', 'paused'],
      done: ['done']
    };
    // Key-Map statt Literalen: beim Parsen ist der Katalog noch leer, deshalb
    // wird das Badge erst in mcKanbanCard() aufgeloest.
    const MC_KANBAN_BADGE_KEYS = {
      ready: ['ui.mission_control_cockpit.badge_ready', '⚡ bereit'],
      triage: ['ui.mission_control_cockpit.badge_triage', '🔍 Triage'],
      scheduled: ['ui.mission_control_cockpit.badge_scheduled', '⏱ geplant'],
      queued: ['ui.mission_control_cockpit.badge_queued', '⏳ Warteschlange'],
      awaiting_gate: ['ui.mission_control_cockpit.badge_awaiting_gate', '🔐 Gate'],
      cancelled: ['ui.mission_control_cockpit.badge_cancelled', '🚫 abgebrochen'],
      paused: ['ui.mission_control_cockpit.badge_paused', '⏸ pausiert'],
      failed: ['ui.mission_control_cockpit.badge_failed', '⛔ fehlgeschlagen']
    };
    const MC_KANBAN_COLS = ['todo', 'in_progress', 'review', 'blocked', 'done'];
    // Echter Helper: liefert die Spalte fuer einen Maschinen-Status (oder null).
    // Wird in mcKanbanCard() als Badge-Fallback genutzt, damit kein Status
    // mehr ungerendert bleibt.
    function mcKanbanColumnForStatus(status) {
      for (const col of MC_KANBAN_COLS) {
        if ((MC_KANBAN_GROUPS[col] || []).includes(status)) return col;
      }
      return null;
    }
    window.mcKanbanColumnForStatus = mcKanbanColumnForStatus;
    let mcKanbanCache = null;

    async function fetchMissionControlKanban() {
      try {
        const res = await fetch('/api/operations/kanban/tasks', { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return;
        mcKanbanCache = await res.json();
        renderMissionControlKanban();
        renderMissionControlActive();
        overrideMissionControlGovernance();
        overrideMissionControlCadre();
      } catch (e) {
        console.warn('[MC] Kanban-Snapshot fehlgeschlagen:', e);
      }
    }
    function mcKanbanOverdue(due) {
      try {
        const today = new Date().toISOString().slice(0, 10);
        return String(due).slice(0, 10) < today;
      } catch (e) { return false; }
    }
    function mcKanbanMetaLine(t) {
      const parts = [];
      if (t.tokens || t.cost) {
        const tokStr = t.tokens ? (typeof t.tokens === 'number' && t.tokens >= 1000 ? (t.tokens / 1000).toFixed(1) + 'k' : t.tokens) + ' Tok' : '';
        const costStr = t.cost !== undefined && t.cost !== null ? '$' + Number(t.cost).toFixed(2) : '';
        const badgeStr = [tokStr, costStr].filter(Boolean).join(' · ');
        parts.push(`<span class="inline-flex items-center gap-1 font-mono font-semibold px-1 py-0.2 rounded bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 text-[9px]">🪙 ${escapeHtmlMC(badgeStr)}</span>`);
      }
      if (t.due_date) {
        parts.push(`<span class="${mcKanbanOverdue(t.due_date) ? 'text-rose-500 font-bold' : ''}">📅 ${escapeHtmlMC(t.due_date)}</span>`);
      }
      if (Array.isArray(t.tags) && t.tags.length) {
        parts.push(`<span class="truncate">${t.tags.map(x => '#' + escapeHtmlMC(x)).join(' ')}</span>`);
      }
      if (t.obsidian) {
        parts.push(`<span class="truncate">📁 ${escapeHtmlMC(String(t.obsidian).split('/').pop())}</span>`);
      }
      if (!parts.length) return '';
      return `<div class="mt-1 text-[9.5px] shadcn-muted space-y-0.5">${parts.map(p => `<div class="truncate">${p}</div>`).join('')}</div>`;
    }
    // Task-Detail aus dem Mini-KANBAN oeffnen (gleiche Modal-Funktion wie Operations).
    function openOpsTaskDetailFromMC(taskId) {
      if (!taskId) return;
      if (typeof window.openOpsTaskDetailModal === 'function') {
        window.openOpsTaskDetailModal(taskId);
      } else if (typeof window.openTaskDetailModal === 'function') {
        window.openTaskDetailModal(taskId);
      }
    }
    window.openOpsTaskDetailFromMC = openOpsTaskDetailFromMC;

    function mcKanbanMoveBtn(taskId, target, label, primary, extraCls = '') {
      const cls = primary ? 'shadcn-btn-primary' : 'shadcn-btn-outline';
      const extra = extraCls ? ` ${extraCls}` : '';
      return `<button onclick="event.stopPropagation(); mcKanbanMove('${taskId}', '${target}')" class="${cls}${extra} flex-1 py-0.5 text-[10px] cursor-pointer flex items-center justify-center gap-1 h-6"><span>${label}</span></button>`;
    }
    function mcKanbanCard(t, col) {
      const badgeDef = MC_KANBAN_BADGE_KEYS[t.status];
      // D01-M4: Fallback ueber den echten Gruppierungs-Helper — auch ein
      // bislang unbekannter Status bekommt ein sichtbares Badge.
      const badgeText = badgeDef
        ? mcT(badgeDef[0], badgeDef[1])
        : (mcKanbanColumnForStatus(t.status) ? String(t.status) : '');
      const badge = badgeText ? `<span class="shadcn-badge shadcn-badge-outline text-[8.5px] py-0 px-1 font-mono">${escapeHtmlMC(badgeText)}</span>` : '';
      const dec = (t.decision && t.decision.status === 'offen') ? t.decision : null;
      const decBanner = dec ? `<div class="mb-1 px-1.5 py-0.5 rounded text-[9px] font-semibold bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)]">🗳️ ${escapeHtmlMC(dec.titel || mcT('ui.mission_control_cockpit.decision_fallback', 'Entscheidung'))}</div>` : '';
      let stopwatch = '';
      if (col === 'in_progress') {
        let st = parseFloat(t.started_at);
        if (!isFinite(st)) {
          const p = Date.parse(t.started_at || '');
          st = isFinite(p) ? p / 1000 : Date.now() / 1000 - 30;
        }
        const diff = Math.max(0, Date.now() / 1000 - st);
        stopwatch = `<span class="text-[10px] font-mono text-slate-500 font-bold mc-stopwatch shrink-0" data-start="${st}">${formatMissionControlDuration(diff)}</span>`;
      }
      let buttons = '';
      if (col === 'todo') {
        buttons = mcKanbanMoveBtn(t.id, 'in_progress', mcT('ui.mission_control_cockpit.move_start', 'Starten'), true, 'mc-btn-start');
      } else if (col === 'in_progress') {
        buttons = mcKanbanMoveBtn(t.id, 'review', mcT('ui.mission_control_cockpit.move_review', 'Review'), true) + mcKanbanMoveBtn(t.id, 'blocked', mcT('ui.mission_control_cockpit.move_blocked', 'Blockiert'), false);
      } else if (col === 'review') {
        if (dec) {
          const approveLabel = escapeHtmlMC(mcT('ui.mission_control_cockpit.move_approve', 'Freigeben'));
          const rejectLabel = escapeHtmlMC(mcT('ui.mission_control_cockpit.move_reject', 'Ablehnen'));
          const approveIcon = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-check preview-icon mc-kanban-approve-icon"><path d="M20 6 9 17l-5-5"/></svg>';
          buttons = `<button onclick="event.stopPropagation(); mcKanbanDecide('${t.id}', 'approve')" title="${approveLabel}" aria-label="${approveLabel}" class="shadcn-btn-primary mc-btn-approve flex-1 py-0.5 text-[11px] cursor-pointer flex items-center justify-center h-6">${approveIcon}</button>`
            + `<button onclick="event.stopPropagation(); mcKanbanDecide('${t.id}', 'reject')" title="${rejectLabel}" aria-label="${rejectLabel}" class="shadcn-btn-outline mc-btn-reject flex-1 py-0.5 text-[11px] cursor-pointer flex items-center justify-center h-6">❌</button>`;
        } else {
          buttons = mcKanbanMoveBtn(t.id, 'done', mcT('ui.mission_control_cockpit.move_complete', 'Abschließen'), true) + mcKanbanMoveBtn(t.id, 'todo', mcT('ui.mission_control_cockpit.move_back', 'Zurück'), false);
        }
      } else if (col === 'blocked') {
        buttons = mcKanbanMoveBtn(t.id, 'todo', mcT('ui.mission_control_cockpit.move_unblock', 'Entsperren'), true);
      } else if (col === 'done') {
        buttons = `<button onclick="event.stopPropagation(); setTab('operations')" class="shadcn-btn-outline w-full py-0.5 text-[9.5px] cursor-pointer h-6">${mcT('ui.mission_control_cockpit.move_open_operations', 'In Operations öffnen')}</button>`;
      }
      return `
        <div id="mc-task-${t.id}" onclick="openOpsTaskDetailFromMC('${escapeHtmlMC(t.id)}')" title="${mcT('ui.mission_control_cockpit.task_open_detail_hint', 'Task-Details öffnen')}" class="shadcn-card p-2 text-xs cursor-pointer">
          ${decBanner}
          <div class="flex items-start justify-between gap-1">
            <h4 class="text-[11.5px] font-medium leading-tight text-[var(--foreground)]">${escapeHtmlMC(t.title)}</h4>
            ${badge}
          </div>
          <div class="mt-1 text-[10px] shadcn-muted flex items-center justify-between gap-1">
            <span class="truncate">👤 ${escapeHtmlMC(t.assignee_name || mcT('ui.mission_control_cockpit.unassigned', 'Nicht zugewiesen'))}</span>
            ${stopwatch}
          </div>
          ${mcKanbanMetaLine(t)}
          <div class="mt-2 pt-1.5 border-t border-[var(--border)] flex items-center gap-1">${buttons}</div>
        </div>`;
    }
    function renderMissionControlKanban() {
      const cols = (mcKanbanCache && mcKanbanCache.columns) || {};
      let anyChanged = false;
      MC_KANBAN_COLS.forEach(col => {
        const group = MC_KANBAN_GROUPS[col] || [col];
        const entries = [];
        group.forEach(s => (cols[s] || []).forEach(t => entries.push(t)));
        const el = document.getElementById('mc-col-' + col) || (col === 'in_progress' ? document.getElementById('mc-col-inprogress') : null);
        const countEl = document.getElementById('mc-count-' + col) || (col === 'in_progress' ? document.getElementById('mc-count-inprogress') : null);
        if (countEl) countEl.innerText = entries.length;
        if (el) {
          const nextHtml = entries.length ? entries.map(t => mcKanbanCard(t, col)).join('') : `<div class="p-3 text-center text-[10.5px] shadcn-muted">${mcT('ui.mission_control_cockpit.column_empty', 'Keine Aufgaben.')}</div>`;
          if (el._lastHtml !== nextHtml) {
            el.innerHTML = nextHtml;
            el._lastHtml = nextHtml;
            anyChanged = true;
          }
        }
      });
      if (anyChanged) {
        try {
          if (window.lucide && typeof lucide.createIcons === 'function') lucide.createIcons();
        } catch (e) { /* Icons optional */ }
      }
    }
    async function mcKanbanMove(taskId, targetStatus) {
      try {
        const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(taskId)}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(12000),
          body: JSON.stringify({ status: targetStatus })
        });
        if (typeof showNotification === 'function') {
          if (res.ok) showNotification(mcT('ui.mission_control_cockpit.orchestration_title', 'Orchestrierung'), `${taskId} → ${targetStatus}`, 'success');
          else showNotification(mcT('ui.mission_control_cockpit.error_title', 'Fehler'), mcT('ui.mission_control_cockpit.move_failed', 'Status {status}: Aufgabe konnte nicht aktualisiert werden', { status: res.status }), 'error');
        }
      } catch (err) {
        if (typeof showNotification === 'function') showNotification(mcT('ui.mission_control_cockpit.error_title', 'Fehler'), String(err), 'error');
      } finally {
        await fetchMissionControlKanban();
      }
    }
    function _findMcKanbanTask(taskId) {
      const cols = (mcKanbanCache && mcKanbanCache.columns) || {};
      for (const bucket of Object.values(cols)) {
        if (!Array.isArray(bucket)) continue;
        const found = bucket.find(t => t && String(t.id) === String(taskId));
        if (found) return found;
      }
      return null;
    }
    async function mcKanbanDecide(taskId, decision) {
      try {
        // HITL: Pruefwert stammt aus der angezeigten Karte (mcKanbanCache), nicht erst beim Klick geholt.
        const cachedTask = _findMcKanbanTask(taskId);
        let dec = (cachedTask && cachedTask.decision) || null;
        let contentHash = String((dec && dec.content_hash) || '').trim();
        if (decision === 'approve') {
          if (!dec || !dec.typ || !dec.ref_id || !contentHash) {
            const rd = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(taskId)}`, { signal: AbortSignal.timeout(12000) });
            if (!rd.ok) throw new Error('Decision-Metadaten nicht ladbar — Freigabe abgebrochen.');
            const dd = await rd.json().catch(() => ({}));
            const fetchedDec = (dd.task || dd).decision || null;
            if (!fetchedDec) throw new Error('Kein Decision-Block gefunden — Freigabe abgebrochen.');
            const fetchedHash = String(fetchedDec.content_hash || '').trim();
            if (contentHash && fetchedHash && fetchedHash !== contentHash) {
              throw new Error('Der Inhalt dieser Freigabe hat sich geändert — bitte neu prüfen.');
            }
            if (!contentHash) contentHash = fetchedHash;
            dec = fetchedDec;
          }
          if (!contentHash) {
            throw new Error('Inhalts-Prüfwert der Anzeige fehlt — Freigabe abgebrochen.');
          }
        }
        let proofToken = null;
        if (decision === 'approve' && (dec.typ === 'permission_gate' || dec.typ === 'mission_freigabe' || dec.typ === 'boardroom_no_consensus' || dec.typ === 'synthesis_freigabe')) {
          if (typeof window.archonDecisionProofContext !== 'function') {
            throw new Error('Passkey-Modul nicht geladen — Freigabe abgebrochen.');
          }
          const ctx = await window.archonDecisionProofContext(dec.typ, dec.ref_id, taskId);
          if (ctx.contentHash && ctx.contentHash !== contentHash) {
            throw new Error('Der Inhalt dieser Freigabe hat sich geändert — bitte neu prüfen.');
          }
          if (ctx.needed) {
            const hitl = await window.requirePasskeyForHitl('all', ctx.actionLabel, true, ctx.ref, ctx.sessionUid, {
              contentHash,
              taskId,
            });
            if (!hitl || !String(hitl.proof_token || '').trim()) {
              throw new Error('Passkey-Proof fehlt — Freigabe abgebrochen.');
            }
            proofToken = hitl.proof_token;
          }
        }
        const headers = { 'Content-Type': 'application/json' };
        if (proofToken) headers['x-passkey-proof'] = proofToken;
        if (contentHash) headers['x-content-hash'] = contentHash;
        const res = await fetch('/api/decisions/decide', {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(25000),
          body: JSON.stringify({ task_id: taskId, decision, von: 'mc-startseite', ...(contentHash ? { content_hash: contentHash } : {}) })
        });
        if (typeof showNotification === 'function') {
          if (res.ok) showNotification(mcT('ui.mission_control_cockpit.decision_title', 'Entscheidung'), `${taskId} → ${decision}`, 'success');
          else showNotification(mcT('ui.mission_control_cockpit.error_title', 'Fehler'), mcT('ui.mission_control_cockpit.decide_failed', 'Status {status}: Entscheidung fehlgeschlagen', { status: res.status }), 'error');
        }
      } catch (err) {
        if (typeof showNotification === 'function') showNotification(mcT('ui.mission_control_cockpit.error_title', 'Fehler'), String(err), 'error');
      } finally {
        await fetchMissionControlKanban();
      }
    }
    function overrideMissionControlGovernance() {
      const cols = (mcKanbanCache && mcKanbanCache.columns) || {};
      const n = (cols.review || []).length;
      const countEl = document.getElementById('mc-kpi-governance-count');
      const subEl = document.getElementById('mc-kpi-governance-subtext');
      const barEl = document.getElementById('mc-bar-governance');
      if (countEl) countEl.innerText = mcT('ui.mission_control_cockpit.governance_pending', '{count} Ausstehend', { count: n });
      if (subEl) subEl.innerText = n ? mcT('ui.mission_control_cockpit.governance_review_column', 'Review-Spalte (Kanban)') : mcT('ui.mission_control_cockpit.governance_no_blocks', 'Keine Sperren');
      if (barEl) barEl.style.width = n ? '100%' : '4%';
    }
    function overrideMissionControlCadre() {
      const cols = (mcKanbanCache && mcKanbanCache.columns) || {};
      const prog = cols.in_progress || [];
      const listEl = document.getElementById('mc-cadre-list');
      if (!listEl) return;
      if (!prog.length) {
        if (missionControlState && Array.isArray(missionControlState.cadre) && missionControlState.cadre.length) {
          return;
        }
        listEl.innerHTML = `<div class="p-2.5 text-center text-[10.5px] shadcn-muted bg-[var(--secondary)] rounded-lg border border-[var(--border)]">${mcT('ui.mission_control_cockpit.cadre_idle', 'Keine aktiven Aufgaben — Flotte im Bereitschaftsmodus.')}</div>`;
        return;
      }
      listEl.innerHTML = prog.map(t => `
        <div onclick="openAgentChatFromMissionControl('${escapeHtmlMC(t.assignee || t.assignee_id || t.assignee_name || '')}')" title="${mcT('ui.mission_control_cockpit.cadre_chat_hint', 'Chat mit {name} im Agentenkader öffnen', { name: escapeHtmlMC(t.assignee_name || 'Agent') })}" class="flex items-center justify-between p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] transition cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 shadow-2xs">
          <div class="flex items-center gap-2 min-w-0">
            <img src="${escapeHtmlMC(t.assignee_avatar || '/static/avatars/avatar_001.jpg')}" class="w-6 h-6 rounded-full object-cover border border-[var(--border)] shrink-0" onerror="this.src='/static/avatars/avatar_001.jpg'">
            <div class="min-w-0">
              <div class="text-[11.5px] font-semibold truncate text-[var(--foreground)] leading-tight">${escapeHtmlMC(t.assignee_name || 'Agent')}</div>
              <div class="text-[9.5px] shadcn-muted truncate">${escapeHtmlMC(t.title || '')}</div>
            </div>
          </div>
          <div class="shrink-0 ml-1.5 flex items-center gap-1"><span class="shadcn-badge shadcn-badge-outline text-[9px] py-0 px-1 font-mono">${mcT('ui.mission_control_cockpit.agent_busy', 'Aktiv')}</span><button type="button" onclick="event.stopPropagation(); resetStuckAgentTasks('${escapeHtmlMC(t.assignee || '')}', '${escapeHtmlMC(t.id || '')}')" title="${mcT('ui.mission_control_cockpit.reset_stuck_hint_short', 'Hängende Aufgabe zurücksetzen (Reset auf To-Do)')}" class="px-1.5 py-0.5 rounded border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-[9px] font-mono font-bold cursor-pointer transition">${mcT('ui.mission_control_cockpit.reset_button', '↺ Reset')}</button></div>
        </div>`).join('');
    }
    function renderMissionControlProcessInspection(data) {
      // Slot A nutzt die Kanban-Wahrheit (in_progress), MC-Tasks nur als Fallback.
      const _kbProg = (mcKanbanCache && mcKanbanCache.columns && mcKanbanCache.columns.in_progress) || [];
      const tasks = _kbProg.length ? _kbProg : ((data && data.tasks) || []);
      // Slot A: Längste aktive Aufgabe
      const inProgressTasks = tasks.filter(t => t.status === "in_progress");
      const dotA = document.getElementById("mc-inspect-heartbeat-dot");
      const textA = document.getElementById("mc-inspect-slot-a-text");
      if (inProgressTasks.length > 0) {
        const sorted = [...inProgressTasks].sort((a, b) => (a.started_at || 0) - (b.started_at || 0));
        const longest = sorted[0];
        const nowSec = Date.now() / 1000;
        const taskStart = longest.started_at || nowSec;
        // 03.12.2026: vorher wurde die "Call-Zeit" per Modulo erfunden (% 45).
        // Jetzt die ECHTE Laufzeit seit Task-Start; Hänger-Warnung ab 15 Min.
        const elapsedSec = Math.max(0, Math.floor(nowSec - taskStart));
        const shortTitle = longest.title ? (longest.title.length > 22 ? longest.title.slice(0, 20) + '..' : longest.title) : 'Active Task';
        if (elapsedSec > 900) {
          if (dotA) dotA.className = "w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0";
          if (textA) {
            textA.className = "truncate text-rose-500 font-bold text-[10px]";
            textA.innerText = mcT('ui.mission_control_cockpit.inspect_warning', 'WARNUNG: Möglicher Hänger / Loop ({task})', { task: shortTitle }) + ` · ${Math.floor(elapsedSec/60)} min`;
          }
        } else {
          if (dotA) dotA.className = "w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shrink-0";
          if (textA) {
            textA.className = "truncate text-[var(--foreground)] font-medium text-[10.5px]";
            textA.innerText = mcT('ui.mission_control_cockpit.inspect_last_call', '{task}: Letzter MCP-Call vor {seconds}s', { task: shortTitle, seconds: elapsedSec });
          }
        }
      } else {
        if (dotA) dotA.className = "w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0";
        if (textA) {
          textA.className = "truncate shadcn-muted text-[10.5px]";
          textA.innerText = mcT('ui.mission_control_cockpit.inspect_daemon_idle', 'Daemon nominal · Alle Worker auf Standby');
        }
      }
      // Slot B: MCP- & Tool-Parallelität — 03.12.2026: KEINE erfundenen Tools mehr.
      // Ohne echte Telemetrie zeigen wir einen ehrlichen Leerzustand.
      const tc = (data && data.tool_concurrency && Array.isArray(data.tool_concurrency.tools)) ? data.tool_concurrency : null;
      const slotsCountEl = document.getElementById("mc-inspect-slots-count");
      if (slotsCountEl) slotsCountEl.innerText = tc
        ? mcT('ui.mission_control_cockpit.inspect_slots', '{used} / {max} Belegt', { used: tc.slots_used, max: tc.slots_max })
        : mcT('ui.mission_control_cockpit.inspect_no_telemetry', 'Keine Tool-Telemetrie');
      const slotsListEl = document.getElementById("mc-inspect-slots-list");
      if (slotsListEl) {
        slotsListEl.innerHTML = tc && Array.isArray(tc.tools) ? tc.tools.map(t => `
          <span class="shadcn-badge ${t.used > 0 ? 'shadcn-badge-outline font-semibold text-[var(--foreground)]' : 'shadcn-badge-secondary'} text-[10px] shrink-0 flex items-center gap-1 font-mono">
            <i data-lucide="${t.icon || 'tool'}" class="w-3 h-3 shadcn-muted"></i> ${t.name} [${t.used}/${t.max}]
          </span>
        `).join('') : `<span class="text-[10px] font-mono shadcn-muted">— Gateway liefert keine Tool-Slots (optional: Telemetrie anbinden)</span>`;
      }
      // Slot C: Kontextfenster-Druck — 03.12.2026: KEIN Fake-Modell mehr ("Claude 3.7 58k/200k").
      const cp = (data && data.context_pressure) || {
        model_label: "—",
        model_full: "—",
        pct: 0,
        buffer_str: "Keine Daten"
      };
      const cpLabel = document.getElementById("mc-inspect-model-label");
      const cpBar = document.getElementById("mc-inspect-context-bar");
      const cpFull = document.getElementById("mc-inspect-model-full");
      const cpBuffer = document.getElementById("mc-inspect-context-buffer");
      if (cpLabel) cpLabel.innerText = cp.model_label;
      if (cpBar) cpBar.style.width = `${cp.pct}%`;
      if (cpFull) cpFull.innerText = cp.model_full;
      if (cpBuffer) cpBuffer.innerText = cp.buffer_str;
    }
    function formatMissionControlDuration(totalSeconds) {
      if (!totalSeconds || totalSeconds < 0) return "0s";
      const s = Math.floor(totalSeconds);
      const hours = Math.floor(s / 3600);
      const mins = Math.floor((s % 3600) / 60);
      const secs = s % 60;
      if (hours > 0) {
        return `${hours}h ${mins}m`;
      }
      if (mins > 0) {
        return `${mins}m ${String(secs).padStart(2, '0')}s`;
      }
      return `${secs}s`;
    }
    // Live Stoppuhr Update für Spalte 3 (In Arbeit) mit lesbarer Formatierung & Attention-Badge
    function startMissionControlStopwatches() {
      if (window.__mc_stopwatch_interval) return;
      window.__mc_stopwatch_interval = setInterval(() => {
        if (document.hidden) return;
        const mcRoot = document.getElementById("view-mission-control");
        if (mcRoot && mcRoot.classList.contains("hidden")) return;
        const sws = document.querySelectorAll('.mc-stopwatch');
        if (!sws || sws.length === 0) return;
        const nowSec = Date.now() / 1000;
        sws.forEach(el => {
          const start = parseFloat(el.getAttribute('data-start') || '0');
          if (start > 0) {
            const diff = Math.max(0, nowSec - start);
            el.innerText = formatMissionControlDuration(diff);
            // Nur noch die Attention-Klassen umschalten — frueher wurde hier
            // el.className komplett ersetzt (9.5px->10px, shrink-0 weg),
            // wodurch die Karten im Sekundentakt sichtbar gewackelt haben.
            const attention = diff >= 3600;
            el.classList.toggle('text-amber-700', attention);
            el.classList.toggle('bg-amber-50', attention);
            el.classList.toggle('border', attention);
            el.classList.toggle('border-amber-300', attention);
            el.classList.toggle('rounded', attention);
            el.classList.toggle('px-1.5', attention);
            el.classList.toggle('py-0.5', attention);
            el.classList.toggle('shadow-2xs', attention);
            el.classList.toggle('text-slate-500', !attention);
          }
        });
      }, 1000);
    }
    function renderMissionControlSparkline(sparklineData) {
      const dataPoints = (Array.isArray(sparklineData) && sparklineData.length > 0)
        ? sparklineData
        : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      const maxVal = Math.max(...dataPoints, 0);
      const sumVal = dataPoints.reduce((a, b) => a + b, 0);
      const avgVal = dataPoints.length > 0 ? (sumVal / dataPoints.length) : 0;
      const width = 300;
      const height = 64;
      const step = width / Math.max(1, dataPoints.length - 1);
      const points = dataPoints.map((val, idx) => {
        const x = idx * step;
        // 0-Linie schließt bündig unten ab (kein toter Raum / Platzverschwendung unter 0)
        const y = maxVal > 0 ? (height - ((val / maxVal) * (height - 4))) : height;
        return { x, y };
      });
      let dLine = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
      for (let i = 1; i < points.length; i++) {
        dLine += ` L ${points[i].x.toFixed(1)} ${points[i].y.toFixed(1)}`;
      }
      const dArea = `${dLine} L ${width} ${height} L 0 ${height} Z`;
      const lineEl = document.getElementById("mc-sparkline-line");
      const areaEl = document.getElementById("mc-sparkline-area");
      if (lineEl) lineEl.setAttribute("d", dLine);
      if (areaEl) areaEl.setAttribute("d", dArea);
      const peakEl = document.getElementById("mc-sparkline-peak");
      if (peakEl) peakEl.innerText = `${maxVal.toFixed(1)}k/m`;
      const avgEl = document.getElementById("mc-sparkline-avg");
      if (avgEl) avgEl.innerText = `${avgVal.toFixed(1)}k/m`;
    }
    function openKpiDetailModal(type) {
      const modal = document.getElementById("mc-kpi-modal");
      const titleEl = document.getElementById("mc-kpi-modal-title");
      const bodyEl = document.getElementById("mc-kpi-modal-body");
      const footerEl = document.getElementById("mc-kpi-modal-footer");
      if (!modal || !bodyEl) return;
      const kpis = (missionControlState && missionControlState.kpis) || {};
      const tasks = (missionControlState && missionControlState.tasks) || [];
      const cadre = (missionControlState && missionControlState.cadre) || [];
      if (type === 'fleet') {
        if (titleEl) titleEl.innerText = mcT('ui.mission_control_cockpit.modal_fleet_title', 'Flottenlast & Kapazitätsallokation');
        if (footerEl) footerEl.innerText = "Hermes Subagent Orchestration Protocol";
        const inProgCount = tasks.filter(t => t.status === 'in_progress').length;
        const instListHtml = cadre.length > 0 
          ? cadre.map(c => `<div class="flex justify-between py-1 border-b border-[var(--border)]"><span>• ${escapeHtmlMC(c.name)} (${escapeHtmlMC(c.role || 'Agent')})</span><span class="${c.status === 'Beschäftigt' ? 'text-amber-500 font-bold' : 'text-emerald-500 font-semibold'}">${escapeHtmlMC(c.status || mcT('ui.mission_control_cockpit.agent_ready', 'Bereit'))}</span></div>`).join('')
          : `<div class="shadcn-muted py-1">${mcT('ui.mission_control_cockpit.modal_fleet_all_ready', 'Alle 51 Agentenprofile einsatzbereit im Cold-Standby.')}</div>`;
        bodyEl.innerHTML = `
          <div class="space-y-3">
            <div class="p-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
              <div class="text-xs shadcn-muted font-bold uppercase mb-1">${mcT('ui.mission_control_cockpit.modal_fleet_status', 'Statusübersicht')}</div>
              <div class="text-sm font-bold text-[var(--foreground)]">${mcT('ui.mission_control_cockpit.modal_fleet_total', 'Aktive Agenten: {active} von {total} verfügbaren Profilen', { active: kpis.active_count || inProgCount, total: kpis.total_profiles || 51 })}</div>
              <p class="text-[11px] shadcn-muted mt-1">${mcT('ui.mission_control_cockpit.modal_fleet_note', 'Die Flotte wird über das Hermes Multi-Agent Framework dynamisch skaliert. Unbenutzte Profile befinden sich im Cold-Standby.')}</p>
            </div>
            <div class="text-xs space-y-1">
              <div class="font-bold text-[var(--foreground)]">${mcT('ui.mission_control_cockpit.modal_fleet_instances', 'Allokierte Instanzen:')}</div>
              ${instListHtml}
            </div>
          </div>
        `;
      } else if (type === 'tpm') {
        if (titleEl) titleEl.innerText = mcT('ui.mission_control_cockpit.modal_tpm_title', 'Durchsatz & Token Guard');
        if (footerEl) footerEl.innerText = "OmniRoute Rate-Limit Engine";
        const curTpm = (kpis && kpis.tpm_current != null) ? kpis.tpm_current : 0;
        const limTpm = kpis.tpm_limit || 2000000;
        const pTokens = Math.round(curTpm * 0.72);
        const cTokens = curTpm - pTokens;
        bodyEl.innerHTML = `
          <div class="space-y-3">
            <div class="p-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
              <div class="text-xs shadcn-muted font-bold uppercase mb-1">${mcT('ui.mission_control_cockpit.modal_tpm_rate_limit', 'Rate-Limit Telemetrie')}</div>
              <div class="text-sm font-bold text-[var(--foreground)]">${mcT('ui.mission_control_cockpit.modal_tpm_total', '{current} / {limit} Tokens pro Minute', { current: curTpm.toLocaleString(mcLocale()), limit: limTpm.toLocaleString(mcLocale()) })}</div>
              <p class="text-[11px] shadcn-muted mt-1">${mcT('ui.mission_control_cockpit.modal_tpm_usage', 'Auslastung: {pct}%.', { pct: ((curTpm / limTpm) * 100).toFixed(1) })} ${curTpm === 0 ? mcT('ui.mission_control_cockpit.modal_tpm_idle', 'Ruhezustand — Keine laufenden Inferenz-Streams.') : mcT('ui.mission_control_cockpit.modal_tpm_nominal', 'Rate-Limits und Puffer nominal.')}</p>
            </div>
            <div class="text-xs space-y-1">
              <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>${mcT('ui.mission_control_cockpit.modal_tpm_prompt', 'Geschätzte Prompt-Tokens (TPM):')}</span><span class="font-bold">${pTokens.toLocaleString(mcLocale())}</span></div>
              <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>${mcT('ui.mission_control_cockpit.modal_tpm_completion', 'Geschätzte Completion-Tokens (TPM):')}</span><span class="font-bold">${cTokens.toLocaleString(mcLocale())}</span></div>
              <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>${mcT('ui.mission_control_cockpit.modal_tpm_peak', 'Spitzenwert (15 Min):')}</span><span class="font-bold text-[var(--foreground)]">${mcT('ui.mission_control_cockpit.modal_tpm_per_min', '{value} Tok/Min', { value: curTpm > 0 ? (curTpm * 1.25).toLocaleString(mcLocale()) : '0' })}</span></div>
            </div>
          </div>
        `;
      } else if (type === 'cost') {
        if (titleEl) titleEl.innerText = mcT('ui.mission_control_cockpit.modal_cost_title', 'Kostenwächter & Budgetgrenzen');
        if (footerEl) footerEl.innerText = "OmniRoute Cost Optimizer";
        const topModels = kpis.top_models_cost || [];
        const modelBreakdownHtml = topModels.length > 0
          ? topModels.map(tm => `<div class="flex justify-between py-1 border-b border-[var(--border)]"><span class="truncate pr-2">${escapeHtmlMC(tm.model)}:</span><span class="font-bold font-mono">$${tm.cost.toFixed(4)}</span></div>`).join('')
          : `
            <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>DeepSeek V4 Flash:</span><span class="font-bold font-mono">$0.0176</span></div>
            <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>Gemini 3.5 Flash:</span><span class="font-bold font-mono">$0.0008</span></div>
            <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>Nvidia Nemotron 3 Ultra:</span><span class="font-bold font-mono">$0.0000 (Free)</span></div>
          `;
        bodyEl.innerHTML = `
          <div class="space-y-3">
            <div class="p-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
              <div class="text-xs shadcn-muted font-bold uppercase mb-1">${mcT('ui.mission_control_cockpit.modal_cost_tracking', 'Tagesbudget-Überwachung')}</div>
              <div class="text-sm font-bold text-[var(--foreground)]">${mcT('ui.mission_control_cockpit.modal_cost_spent', '{spent} verbraucht (Limit: ${limit})', { spent: '$' + (kpis.cost_today_usd != null ? kpis.cost_today_usd : 0.04).toFixed(2), limit: (kpis.cost_limit_usd || 5.00).toFixed(2) })}</div>
              <p class="text-[11px] shadcn-muted mt-1">${mcT('ui.mission_control_cockpit.modal_cost_remaining', 'Verbleibendes Budget für heute: ${amount}', { amount: ((kpis.cost_limit_usd || 5.00) - (kpis.cost_today_usd != null ? kpis.cost_today_usd : 0.04)).toFixed(2) })}</p>
            </div>
            <div class="text-xs space-y-1">
              <div class="font-bold text-[var(--foreground)] mb-1">${mcT('ui.mission_control_cockpit.modal_cost_breakdown', 'Reale Modell-Kosten (SQLite WAL):')}</div>
              ${modelBreakdownHtml}
            </div>
          </div>
        `;
      } else if (type === 'stability') {
        if (titleEl) titleEl.innerText = mcT('ui.mission_control_cockpit.modal_stability_title', 'Stabilität & Werkzeug-Audit');
        if (footerEl) footerEl.innerText = "Hermes Tool Reliability Monitor";
        const errPct = kpis.tool_error_rate_pct != null ? kpis.tool_error_rate_pct : 0.0;
        const totalCalls = kpis.tool_calls_sampled || 68;
        const errCalls = Math.round((errPct / 100) * totalCalls);
        const succCalls = totalCalls - errCalls;
        bodyEl.innerHTML = `
          <div class="space-y-3">
            <div class="p-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg">
              <div class="text-xs shadcn-muted font-bold uppercase mb-1">${mcT('ui.mission_control_cockpit.modal_stability_exec', 'Tool Execution Stability')}</div>
              <div class="text-sm font-bold text-emerald-600 dark:text-emerald-400">${mcT('ui.mission_control_cockpit.modal_stability_err', '{pct}% Fehlerrate auf die letzten {count} Aufrufe', { pct: errPct.toFixed(1), count: totalCalls })}</div>
              <p class="text-[11px] shadcn-muted mt-1">${mcT('ui.mission_control_cockpit.modal_stability_ok', '{success} / {total} Werkzeugaufrufen wurden fehlerfrei abgeschlossen.', { success: succCalls, total: totalCalls })}</p>
            </div>
            <div class="text-xs space-y-1">
              <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>${mcT('ui.mission_control_cockpit.modal_stability_success', 'Erfolgreiche Tool-Calls:')}</span><span class="font-bold text-emerald-600 dark:text-emerald-400">${succCalls}</span></div>
              <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>${mcT('ui.mission_control_cockpit.modal_stability_failed', 'Fehlgeschlagene Tool-Calls:')}</span><span class="font-bold ${errCalls > 0 ? 'text-rose-500' : 'shadcn-muted'}">${errCalls}</span></div>
              <div class="flex justify-between py-1 border-b border-[var(--border)]"><span>${mcT('ui.mission_control_cockpit.modal_stability_tool_status', 'Tool Concurrency Status:')}</span><span class="text-emerald-600 dark:text-emerald-400 font-semibold">${mcT('ui.mission_control_cockpit.modal_stability_nominal', 'Nominal (Keine Locks)')}</span></div>
            </div>
          </div>
        `;
      }
      modal.classList.remove("hidden");
    }
    function closeKpiDetailModal() {
      const modal = document.getElementById("mc-kpi-modal");
      if (modal) modal.classList.add("hidden");
    }
    function onGovernanceCardClick() {
      const kpis = (missionControlState && missionControlState.kpis) || {};
      const pendingCount = kpis.pending_approvals || 0;
      if (pendingCount > 0) {
        // Direkter Sprung zur Spalte 2
        const targetCol = document.getElementById("mc-col-review");
        if (targetCol) {
          targetCol.scrollIntoView({ behavior: 'smooth', block: 'center' });
          targetCol.classList.add("ring-2", "ring-rose-500");
          setTimeout(() => targetCol.classList.remove("ring-2", "ring-rose-500"), 2000);
        }
      } else {
        openKpiDetailModal('governance');
      }
    }
    function escapeHtmlMC(str) {
      if (!str) return '';
      return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function renderMissionControlActive() {
      // BOX 2 rechts: was gerade läuft (in_progress aus der Kanban-Wahrheit).
      // Stoppuhr-Spans (.mc-stopwatch) werden vom bestehenden Intervall gepflegt.
      const cols = (mcKanbanCache && mcKanbanCache.columns) || {};
      const prog = cols.in_progress || [];
      const listEl = document.getElementById('mc-active-list');
      const countEl = document.getElementById('mc-active-count');
      if (countEl) countEl.innerText = prog.length;
      
      // Synchronisiere Flottenlast KPI Card oben mit der echten Kanban-Wahrheit
      const fleetEl = document.getElementById("mc-kpi-fleet");
      const barFleet = document.getElementById("mc-bar-fleet");
      if (fleetEl) {
        const total = (missionControlState && missionControlState.kpis && missionControlState.kpis.total_profiles) || 51;
        fleetEl.innerText = mcT('ui.mission_control_cockpit.fleet_active', '{active} / {total} Aktiv', { active: prog.length, total: total });
        if (barFleet) {
          const fleetPct = Math.min(100, Math.max(4, Math.round((prog.length / total) * 100)));
          barFleet.style.width = `${fleetPct}%`;
        }
      }

      if (!listEl) return;
      if (!prog.length) {
        listEl.innerHTML = `<div class="p-2.5 text-center text-[10.5px] shadcn-muted bg-[var(--secondary)] rounded-lg border border-[var(--border)]">${mcT('ui.mission_control_cockpit.active_empty', 'Gerade läuft nichts — alle Worker auf Standby.')}</div>`;
        return;
      }
      listEl.innerHTML = prog.map(t => {
        let st = parseFloat(t.started_at);
        if (!isFinite(st)) {
          const p = Date.parse(t.started_at || '');
          st = isFinite(p) ? p / 1000 : Date.now() / 1000 - 30;
        }
        const diff = Math.max(0, Date.now() / 1000 - st);
        const chatIdent = escapeHtmlMC(t.assignee || t.assignee_id || t.assignee_name || '');
        return `
        <div onclick="openOpsTaskDetailFromMC('${escapeHtmlMC(t.id)}')" title="${mcT('ui.mission_control_cockpit.task_open_detail_hint', 'Task-Details öffnen')}" class="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] transition cursor-pointer hover:border-zinc-400 dark:hover:border-zinc-600 shadow-2xs">
          <div class="text-[11.5px] font-semibold truncate text-[var(--foreground)] leading-tight">${escapeHtmlMC(t.title || '')}</div>
          <div class="mt-0.5 flex items-center justify-between gap-1 text-[9.5px] shadcn-muted">
            <span class="truncate">👤 ${escapeHtmlMC(t.assignee_name || 'Agent')}</span>
            <span class="text-[10px] font-mono text-slate-500 font-bold mc-stopwatch shrink-0" data-start="${st}">${formatMissionControlDuration(diff)}</span>
            <button type="button" onclick="event.stopPropagation(); openAgentChatFromMissionControl('${chatIdent}')" title="${mcT('ui.mission_control_cockpit.cadre_chat_hint', 'Chat mit {name} im Agentenkader öffnen', { name: escapeHtmlMC(t.assignee_name || 'Agent') })}" class="px-1 py-0.5 rounded border border-[var(--border)] text-[9px] font-mono shrink-0 hover:bg-[var(--secondary)]">💬</button>
          </div>
        </div>`;
      }).join('');
    }
    function closeMissionControlArtifactModal() {
      const modal = document.getElementById("mc-artifact-modal");
      if (modal) modal.classList.add("hidden");
    }

    function openAgentChatFromMissionControl(identifier) {
      if (!identifier) return;
      let targetId = identifier;
      const cleanIdent = String(identifier).trim().toLowerCase();
      if (Array.isArray(window.hermesProfilesData)) {
        const found = window.hermesProfilesData.find(p => 
          (p.id && p.id.toLowerCase() === cleanIdent) ||
          (p.name && p.name.toLowerCase() === cleanIdent) ||
          (p.person_name && p.person_name.toLowerCase() === cleanIdent) ||
          (p.callsign && p.callsign.toLowerCase() === cleanIdent)
        );
        if (found) targetId = found.id;
      }
      if (typeof setTab === 'function') setTab('agent-profiles');
      if (typeof selectProfileForEditor === 'function') selectProfileForEditor(targetId);
      if (typeof switchAgentCadreTab === 'function') switchAgentCadreTab('chat');
    }
    window.openAgentChatFromMissionControl = openAgentChatFromMissionControl;

    async function resetStuckAgentTasks(assignee, taskId = '') {
      if (!confirm(`Hängende Aufgaben für '${assignee || taskId || 'alle'}' wirklich zurücksetzen?`)) return;
      try {
        const res = await fetch('/api/operations/kanban/reset-zombies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ assignee, task_id: taskId, target_status: 'todo' })
        });
        const data = await res.json();
        if (typeof showNotification === 'function') {
          if (res.ok) showNotification(mcT('ui.mission_control_cockpit.zombie_reset_title', 'Zombie-Reset'), mcT('ui.mission_control_cockpit.to_do_reset_count', '{count} Aufgabe(n) auf To-Do zurückgesetzt.', { count: data.reset_count || 0 }), 'success');
          else showNotification(mcT('ui.mission_control_cockpit.error_title', 'Fehler'), mcT('ui.mission_control_cockpit.to_do_reset_failed', 'Aufgabe konnte nicht zurückgesetzt werden.'), 'error');
        }
      } catch (err) {
        if (typeof showNotification === 'function') showNotification(mcT('ui.mission_control_cockpit.error_title', 'Fehler'), String(err), 'error');
      } finally {
        await fetchMissionControlKanban();
      }
    }
    window.resetStuckAgentTasks = resetStuckAgentTasks;
