    // --- i18n-Helfer (Tranche 2) ---------------------------------------------
    // kanT() liefert den Katalogtext mit PFLICHT-Fallback: fehlt der Key in der
    // aktiven Sprache und in de, bleibt der deutsche Text stehen - nie "".
    // {platzhalter} werden aus params gefuellt (Zahlen stehen nie im Key).
    function kanT(key, fallback, params) {
      const i18n = window.archonI18n;
      let text = i18n ? i18n.t(key, fallback) : fallback;
      if (params) {
        Object.keys(params).forEach(name => {
          text = text.split(`{${name}}`).join(String(params[name]));
        });
      }
      return text;
    }
    // kanLocale() ist das Sprach-Tag fuer Intl/toLocaleString: die Ausgabesprache
    // folgt dem Katalog statt eines festen "de-DE".
    function kanLocale() {
      return (window.archonI18n && window.archonI18n.currentLang) || "de";
    }




    // =========================================================================
    // OPERATIONS CONTROL CENTER (KANBAN, ORG-CHART & INTER-AGENT COMM)
    // =========================================================================
    let currentOpsTab = 'cockpit';
    let opsOrgViewMode = 'flow'; // 'flow' (Ablaufdiagramm) oder 'grid' (Kompakte Karten)
    let opsKanbanData = null;
    let opsOrgData = null;
    let opsCommData = null;
    let currentOpsDetailTaskId = null;
    let activeCommFilter = null;

    // Mehrfachauswahl & 10-Minuten-Undo State (t-c2b384)
    let selectedOpsTaskIds = new Set();
    let lastSelectedTaskId = null;
    let opsBulkUndoToken = null;
    let opsBulkUndoTimerInterval = null;
    let opsBulkUndoExpiresAt = 0;

    // Interaktive Ablaufdiagramm / Organigramm Zustandsverwaltung
    let currentHierarchyData = { nodes: [], links: [], canvas_width: 2200, canvas_height: 1400 };
    let flowDraggingNode = null;
    let flowDragOffset = { x: 0, y: 0 };
    let flowConnectingSource = null;

    function opsEscapeHtml(str) {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    }

    function setOperationsTab(subtab) {
      if (!subtab) subtab = 'projects';
      if (subtab === 'cockpit') subtab = 'projects';
      if (subtab === 'n8n') subtab = 'automation';
      if (subtab === 'master-chat' || subtab === 'masterchat') subtab = 'chat';
      currentOpsTab = subtab;
      window.currentOpsTab = subtab;
      try { localStorage.setItem("archon_ops_tab", subtab); } catch (e) {}

      const mountEl = document.getElementById('view-operations-mount');
      if (mountEl && (subtab === 'kanban' || subtab === 'org' || subtab === 'comm')) {
        if (window._opsViewMountPromise) {
          window._opsViewMountPromise.then(() => {
            if (!document.getElementById('view-operations-mount')) setOperationsTab(subtab);
          });
          return;
        }
        if (window._opsViewMountInFlight) return;
        window._opsViewMountInFlight = true;
        window._opsViewMountPromise = fetch('/static/views/operations_view.html?v=' + Date.now())
          .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
          .then(html => {
            const el = document.getElementById('view-operations-mount');
            if (el) el.outerHTML = html;
            if (typeof lucide !== 'undefined') lucide.createIcons();
            if (!document.getElementById('view-operations-mount')) setOperationsTab(subtab);
          })
          .catch(err => console.warn('[OpsMount] Laden fehlgeschlagen:', err))
          .finally(() => { window._opsViewMountInFlight = false; window._opsViewMountPromise = null; });
        return;
      }
      const chatMountEl = document.getElementById('view-master-chat-mount');
      if (chatMountEl && subtab === 'chat') {
        if (window._masterChatMountInFlight) return;
        window._masterChatMountInFlight = true;
        fetch('/static/views/master_chat_view.html?v=' + Date.now())
          .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
          .then(html => {
            const el = document.getElementById('view-master-chat-mount');
            if (el) el.outerHTML = html;
            if (typeof lucide !== 'undefined') lucide.createIcons();
            if (!document.getElementById('view-master-chat-mount')) setOperationsTab('chat');
          })
          .catch(err => console.warn('[ChatMount] Laden fehlgeschlagen:', err))
          .finally(() => { window._masterChatMountInFlight = false; });
        return;
      }

      const tabs = ['projects', 'chat', 'kanban', 'org', 'workflows', 'automation', 'calendar', 'comm', 'usecase'];
      const headerMeta = {
        projects: {
          title: 'Operations',
          subtitle: kanT('ui.operations_kanban.cockpit_teaser_projects', '• Alle Projekte, Master Chat, Kanban & Workflows'),
          img: '/static/img/cadre_icons/overview.png'
        },
        chat: {
          title: 'Master Console',
          subtitle: kanT('ui.operations_kanban.cockpit_teaser_chat', '• Zentraler Dialog & Direktinteraktion mit Agenten'),
          img: '/static/img/cadre_icons/chat.png'
        },
        kanban: {
          title: 'KANBAN',
          subtitle: kanT('ui.operations_kanban.tab_kanban_subtitle', '• Aufgaben-Management, Sprints, WIP-Limits & Zuweisung'),
          img: '/static/img/cadre_icons/kanban.png?v=3'
        },
        org: {
          title: kanT('ui.operations_kanban.tab_org_title', 'Organisation'),
          subtitle: kanT('ui.operations_kanban.tab_org_subtitle', '• Ablaufdiagramm, Hierarchien & Kader-Struktur'),
          img: '/static/img/cadre_icons/organisation.png?v=3'
        },
        workflows: {
          title: 'Workflows',
          subtitle: '• Visueller Multi-Agent Prozessablaufplan & DAG-Vorlagen',
          img: '/static/img/cadre_icons/overview.png'
        },
        usecase: {
          title: 'Usecase-Katalog',
          subtitle: '• Hermes-Belege, deutsch übersetzt, mit Workflow-Starter',
          img: '/static/img/cadre_icons/overview.png'
        },
        automation: {
          title: 'n8n-Automation',
          subtitle: kanT('ui.operations_kanban.tab_automation_subtitle', '• Workflow-Engine, Webhook-Pipelines & Prozess-Ketten'),
          img: '/static/img/cadre_icons/n8n.png?v=202610171046'
        },
        calendar: {
          title: 'Kalender',
          subtitle: '• Termine, Fokusblöcke, Deadlines, Cron-Jobs & Google/Outlook/CalDAV-Sync',
          img: '/static/img/cadre_icons/calendar.png?v=2026112045'
        },
        comm: {
          title: kanT('ui.operations_kanban.tab_comm_title', 'Kommunikation'),
          subtitle: kanT('ui.operations_kanban.tab_comm_subtitle', '• Funkverkehr, Delegationen & Agenten-Nachrichten'),
          img: '/static/img/cadre_icons/chat.png'
        }
      };

      const meta = headerMeta[subtab] || headerMeta.projects;
      const titleEl = document.getElementById('ops-main-title') || document.getElementById('mc-main-title');
      const subtitleEl = document.getElementById('ops-main-subtitle') || document.getElementById('mc-main-subtitle');
      if (titleEl) titleEl.textContent = meta.title;
      if (subtitleEl) subtitleEl.textContent = String(meta.subtitle || '').replace(/^•\s*/, '');

      tabs.forEach(t => {
        const btn = document.getElementById(`ops-subtab-${t}`);
        let view = null;
        if (t === 'projects') {
          view = document.getElementById('ops-view-projects');
        } else if (t === 'chat') {
          view = document.getElementById('ops-view-chat');
          const vmc = document.getElementById('view-master-chat');
          if (vmc) {
            if (subtab === 'chat') {
              vmc.classList.remove('hidden');
              vmc.style.display = 'flex';
            } else {
              vmc.classList.add('hidden');
              vmc.style.display = 'none';
            }
          }
        } else {
          view = document.getElementById(`ops-view-${t}`);
        }

        const label = btn ? btn.querySelector('.ops-tab-label') : null;
        const iconWrap = btn ? btn.querySelector('.tile-icon-wrap') : null;

        if (t === subtab) {
          if (btn) {
            btn.className = "ops-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150";
          }
          if (iconWrap) iconWrap.classList.add('active-tile');
          if (label) {
            label.className = "ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none";
          }
          if (view) {
            view.classList.remove('hidden');
            view.style.display = 'flex';
          }
        } else {
          if (btn) {
            btn.className = "ops-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150";
          }
          if (iconWrap) iconWrap.classList.remove('active-tile');
          if (label) {
            label.className = "ops-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--foreground)] font-medium leading-none";
          }
          if (view) {
            view.classList.add('hidden');
            view.style.display = 'none';
          }
        }
      });

      if (subtab === 'usecase') {
        if (typeof window.initUsecaseCatalogView === 'function') window.initUsecaseCatalogView();
      }
      if (subtab === 'projects') {
        if (typeof loadOperationsProjects === 'function') loadOperationsProjects();
      } else if (subtab === 'chat') {
        const vmc = document.getElementById('view-master-chat');
        if (vmc) {
          vmc.classList.remove('hidden');
          vmc.style.display = 'flex';
        }
        if (typeof initMasterChat === 'function') initMasterChat();
      } else if (subtab === 'calendar') {
        if (typeof window.renderEmbeddedOperationsCalendar === 'function') window.renderEmbeddedOperationsCalendar();
      } else if (subtab === 'automation') {
        const iframe = document.getElementById('automation-n8n-iframe');
        const extLink = document.getElementById("n8n-external-link");
        const loader = document.getElementById("n8n-loading-overlay");
        if (extLink) extLink.href = "/n8n-proxy/";
        if (iframe && (!iframe.src || iframe.src === 'about:blank' || iframe.src.indexOf('/n8n-proxy') === -1)) {
          if (loader) loader.classList.remove('hidden');
          iframe.src = '/n8n-proxy/';
        } else if (loader && iframe && iframe.src && iframe.src.indexOf('/n8n-proxy') !== -1) {
          loader.classList.add('hidden');
        }
      } else if (subtab === 'kanban') {
        const colContainer = document.getElementById('ops-kanban-columns-container');
        if (opsKanbanData && typeof renderOperationsKanban === 'function' && colContainer && colContainer.children.length === 0) {
          renderOperationsKanban(opsKanbanData);
        } else if (!opsKanbanData && colContainer && colContainer.children.length === 0) {
          colContainer.innerHTML = '<div class="w-full flex items-center justify-center py-12 text-xs font-mono text-[var(--muted-foreground)]">Lade Kanban-Board…</div>';
        }
        if (typeof loadOperationsData === 'function') {
          loadOperationsData(false);
        }
      }

      if (subtab === 'org') {
        if (typeof loadOrgHierarchyData === 'function') {
          loadOrgHierarchyData();
        } else if (opsOrgViewMode === 'flow' && typeof renderOpsOrgFlowchart === 'function') {
          renderOpsOrgFlowchart();
        } else if (opsOrgData && typeof renderOperationsOrgChart === 'function') {
          renderOperationsOrgChart(opsOrgData);
        }
      } else if (subtab === 'comm') {
        if (typeof renderOperationsCommFeed === 'function' && opsCommData) {
          renderOperationsCommFeed(opsCommData, activeCommFilter);
        }
        if (typeof loadOperationsData === 'function') {
          loadOperationsData(false);
        }
      }
      if (window.lucide) lucide.createIcons();
    }

    let _opsLoadInFlightPromise = null;
    async function loadOperationsData(showOverlay = true) {
      if (_opsLoadInFlightPromise) {
        return _opsLoadInFlightPromise;
      }
      if (showOverlay) {
        showLoadingOverlay(kanT('ui.operations_kanban.loading_title', "Operations Center wird geladen..."), kanT('ui.operations_kanban.loading_subtitle', "Kanban-Board, Organigramm & Kommunikationskanäle werden synchronisiert"));
      }
      _opsLoadInFlightPromise = (async () => {
        try {
          const kanbanPromise = fetch('/api/operations/kanban/tasks').then(async (tasksRes) => {
            if (!tasksRes.ok) throw new Error('HTTP ' + tasksRes.status);
            opsKanbanData = await tasksRes.json();
            renderOperationsKanban(opsKanbanData);
            loadOpsKanbanStats();
          }).catch(err => {
            console.error('[Kanban] Laden der Tasks fehlgeschlagen:', err);
            const colContainer = document.getElementById('ops-kanban-columns-container');
            if (!opsKanbanData && colContainer) {
              colContainer.innerHTML = '<div class="w-full flex flex-col items-center justify-center gap-2 py-12 text-xs font-mono text-rose-500"><span>Kanban-Board konnte nicht geladen werden.</span><button type="button" onclick="loadOperationsData(false)" class="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] cursor-pointer hover:bg-[var(--secondary)]">Erneut laden</button></div>';
            }
          });

          const orgPromise = fetch('/api/operations/org-chart').then(async (orgRes) => {
            if (orgRes.ok) {
              opsOrgData = await orgRes.json();
              renderOperationsOrgChart(opsOrgData);
              populateAssigneeDropdowns(opsOrgData);
              if (opsKanbanData) renderOperationsKanban(opsKanbanData);
            }
          }).catch(err => console.warn('[Ops] org-chart Fehler:', err));

          const commPromise = fetch('/api/operations/comm-feed').then(async (commRes) => {
            if (commRes.ok) {
              opsCommData = await commRes.json();
              renderOperationsCommFeed(opsCommData, activeCommFilter);
            }
          }).catch(err => console.warn('[Ops] comm-feed Fehler:', err));

          const hierPromise = fetch('/api/operations/org-hierarchy').then(async (hierRes) => {
            if (hierRes.ok) {
              const resp = await hierRes.json();
              currentHierarchyData = resp.data || { nodes: [], links: [] };
              if (opsOrgViewMode === 'flow') {
                renderOpsOrgFlowchart();
              }
            }
          }).catch(err => console.warn('[Ops] org-hierarchy Fehler:', err));

          await Promise.allSettled([kanbanPromise, orgPromise, commPromise, hierPromise]);
        } catch (err) {
          console.error("Fehler beim Laden der Operations-Daten:", err);
        } finally {
          _opsLoadInFlightPromise = null;
          if (showOverlay) {
            hideLoadingOverlay();
          }
          initOpsRealtimeStream();
        }
      })();
      return _opsLoadInFlightPromise;
    }

    // =========================================================================
    // REAL-TIME SSE STREAMING (Pillar 1 & 2 / Live Push statt Polling)
    // =========================================================================
    // Die EINZIGE EventSource liegt im gemeinsamen Bus (chat_engine.js,
    // window.archonSSEBus). Diese Datei lauscht nur ueber 'archon:sse'.
    // F-16: jedes kanban_updated/task_status/mission_created rief sofort
    // loadOperationsData(false) aus (4 parallele Fetches, keine Bremse, keine
    // In-Flight-Sperre) — ueberlappende Antworten ueberschrieben das Board.
    // Jetzt: Buendeln per Debounce, hoechstens ein Lauf gleichzeitig; ein
    // waehrend des Laufs eingetroffenes Event wird genau einmal nachgeholt.
    // D01-M5 (W7-A): zentrale Event-Typ-Liste. Muss mit ARCHON_KANBAN_SSE_EVENTS
    // in frontend/src/components/ExecutiveCockpit.tsx identisch sein (Test wacht).
    // task_cancelled und task_status sind echte broadcast_events und muessen
    // konsumiert werden, sonst bleibt das Board nach Abbruch/Statuswechsel stale.
    const ARCHON_KANBAN_SSE_EVENTS = Object.freeze([
      'kanban_updated', 'task_status', 'task_cancelled', 'mission_created',
      'ticker_update', 'workflow_node_state', 'event_bus', 'delegation_failed',
      'tool_runtime', 'gate_reached', 'synthesis_ready', 'workflow_completed',
      'workflow_failed', 'asset_ready', 'dag_node_completed'
    ]);
    window.ARCHON_KANBAN_SSE_EVENTS = ARCHON_KANBAN_SSE_EVENTS;
    // Teilmenge, die tatsaechlich einen Board-Reload ausloest (wie vorher).
    const ARCHON_KANBAN_BOARD_RELOAD_EVENTS = Object.freeze([
      'kanban_updated', 'task_status', 'task_cancelled', 'mission_created'
    ]);
    let _opsReloadTimer = null;
    let _opsReloadInFlight = false;
    let _opsReloadPending = false;

    function scheduleOpsKanbanReload() {
      if (_opsReloadTimer) return;              // laufende Sammelphase: mitbuendeln
      _opsReloadTimer = setTimeout(function () {
        _opsReloadTimer = null;
        _runOpsKanbanReload();
      }, 400);
    }

    async function _runOpsKanbanReload() {
      if (_opsReloadInFlight) {                 // nie zwei Laeufe parallel
        _opsReloadPending = true;
        return;
      }
      _opsReloadInFlight = true;
      try {
        await loadOperationsData(false);
      } catch (e) {
        console.error('[Archon SSE] Board-Reload fehlgeschlagen:', e);
      } finally {
        _opsReloadInFlight = false;
        if (_opsReloadPending) {
          _opsReloadPending = false;
          scheduleOpsKanbanReload();
        }
      }
    }
    let _opsSseBridgeBound = false;

    // Initialisiert den gemeinsamen Bus (nur eine Verbindung) und registriert
    // genau einmal den Board-Listener auf 'archon:sse'.
    function initOpsRealtimeStream() {
      if (window.archonSSEBus && typeof window.archonSSEBus.ensure === "function") {
        window.archonSSEBus.ensure();
      }
      // F-061: Comm-Listener fuer den Funkverkehr am selben Bus registrieren.
      initCommRealtimeStream();
      if (_opsSseBridgeBound) return;
      _opsSseBridgeBound = true;
      window.addEventListener('archon:sse', function (event) {
        try {
          const msg = event && event.detail;
          if (!msg || !msg.type) return;
          const evType = msg.type || '';
          const evData = msg.data || {};

          if (ARCHON_KANBAN_BOARD_RELOAD_EVENTS.includes(evType)) {
            console.log('[Archon SSE] Board-Aenderung empfangen:', evType, evData);
            scheduleOpsKanbanReload();   // F-16: gebuendelt statt pro Event ein Voll-Reload
                                          // D01-M5: auch task_cancelled (Abbruch) refresht das Board
          } else if (evType === 'task_chunk') {
            const outEl = document.getElementById(`ops-task-stream-${evData.task_id}`);
            if (outEl && evData.chunk) {
              outEl.textContent += evData.chunk;
              outEl.scrollTop = outEl.scrollHeight;
            }
          }
        } catch (e) {
          console.error('[Archon SSE] Event-Verarbeitung fehlgeschlagen:', e);
        }
      });
    }

    // =========================================================================
    // BOARD-TOOLBAR: Suche, Filter, Sortierung, WIP, Stats, Archiv (10.10.2026)
    // =========================================================================
    const opsKanbanFilters = { q: '', assignee: '', prio: '', sort: 'default' };
    let opsKanbanWip = {};

    function onOpsKanbanFilterChange() {
      const q = document.getElementById('ops-kanban-search');
      const fa = document.getElementById('ops-kanban-filter-assignee');
      const fp = document.getElementById('ops-kanban-filter-prio');
      const so = document.getElementById('ops-kanban-sort');
      if (q) opsKanbanFilters.q = q.value.trim();
      if (fa) opsKanbanFilters.assignee = fa.value;
      if (fp) opsKanbanFilters.prio = fp.value;
      if (so) opsKanbanFilters.sort = so.value;
      if (typeof opsKanbanData !== 'undefined' && opsKanbanData) renderOperationsKanban(opsKanbanData);
    }

    function opsKanbanMatches(t) {
      const f = opsKanbanFilters;
      if (f.assignee && (t.assignee || '') !== f.assignee) return false;
      if (f.prio !== '' && String(t.priority || 0) !== f.prio) return false;
      if (f.q) {
        const hay = ((t.title || '') + ' ' + (t.body || '') + ' ' + t.id).toLowerCase();
        if (hay.indexOf(f.q.toLowerCase()) === -1) return false;
      }
      return true;
    }

    function populateOpsKanbanAssigneeFilter(data) {
      const sel = document.getElementById('ops-kanban-filter-assignee');
      if (!sel) return;
      const current = sel.value;
      const names = new Set();
      Object.values(data.columns || {}).forEach(arr => arr.forEach(t => { if (t.assignee) names.add(t.assignee); }));
      sel.innerHTML = ['<option value="">' + kanT('ui.operations_kanban.all_agents', 'Alle Agenten') + '</option>']
        .concat([...names].sort().map(n => `<option value="${opsEscapeHtml(n)}">${opsEscapeHtml(n)}</option>`)).join('');
      sel.value = (current && names.has(current)) ? current : '';
      opsKanbanFilters.assignee = sel.value;
    }

    function saveOpsKanbanWip() {
      const colEl = document.getElementById('ops-kanban-wip-col');
      const nEl = document.getElementById('ops-kanban-wip-n');
      if (!colEl || !nEl) return;
      const limits = Object.assign({}, opsKanbanWip);
      const n = parseInt(nEl.value, 10);
      const col = colEl.value;
      if (!n || n <= 0) delete limits[col]; else limits[col] = n;
      fetch('/api/operations/kanban/meta', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'wip', limits })
      }).then(r => r.json()).then(() => {
        nEl.value = '';
        loadOperationsData(false);
      }).catch(e => console.error('[Kanban] WIP speichern fehlgeschlagen:', e));
    }

    async function loadOpsKanbanStats() {
      try {
        const res = await fetch('/api/operations/kanban/stats');
        if (!res.ok) return;
        const s = await res.json();
        const el = document.getElementById('ops-kanban-stats');
        if (el) {
          const cyc = (s.avg_cycle_hours == null) ? '–'
            : (s.avg_cycle_hours < 1 ? Math.round(s.avg_cycle_hours * 60) + 'm' : s.avg_cycle_hours + 'h');
          el.innerHTML = `<span title="${kanT('ui.operations_kanban.avg_cycle_time', 'Ø Durchlaufzeit (Start → Ende)')}">⏱ ${cyc}</span>`
            + `<span title="${kanT('ui.operations_kanban.done_last_7d', 'Erledigt in den letzten 7 Tagen')}">✓ 7T: ${s.done_7d}</span>`
            + `<span title="${kanT('ui.operations_kanban.node_blocked_title', 'Aktuell blockiert')}">⛔ ${s.blocked}</span>`;
        }
        const btnSpan = document.querySelector('#ops-kanban-archive-btn span');
        if (btnSpan) btnSpan.textContent = `Archiv (${s.archived_total})`;
      } catch (e) {
        console.warn('[Kanban] Stats nicht ladbar:', e);
      }
    }

    async function toggleOpsKanbanArchive(force) {
      const panel = document.getElementById('ops-kanban-archive');
      const cont = document.getElementById('ops-kanban-columns-container');
      if (!panel || !cont) return;
      const open = (typeof force === 'boolean') ? force : panel.classList.contains('hidden');
      if (open) {
        panel.classList.remove('hidden');
        cont.classList.add('hidden');
        const list = document.getElementById('ops-kanban-archive-list');
        if (list) list.innerHTML = '<div class="text-xs text-muted-custom font-mono">' + kanT('ui.operations_kanban.archive_loading', 'Lade Archiv…') + '</div>';
        try {
          const res = await fetch('/api/operations/kanban/tasks?archived=true');
          const data = await res.json();
          const tasks = data.tasks || [];
          if (list) {
            list.innerHTML = tasks.length ? tasks.map(t => {
              const done = (typeof t.completed_at === 'number') ? new Date(t.completed_at * 1000)
                : (t.completed_at ? new Date(String(t.completed_at).replace(' ', 'T')) : null);
              return `
              <div onclick="openTaskDetailModal('${String(t.id).replace(/[^a-zA-Z0-9_\-]/g, "")}')" class="p-2.5 rounded-lg border border-[var(--border)] bg-[var(--background)] hover:border-indigo-400 hover:bg-[var(--secondary)]/40 transition cursor-pointer flex items-center justify-between gap-2 text-xs">
                <div class="min-w-0">
                  <span class="font-mono font-bold text-muted-custom">${opsEscapeHtml(String(t.id))}</span>
                  <span class="font-semibold text-primary-custom ml-2">${opsEscapeHtml((t.title || '').slice(0, 90))}</span>
                </div>
                <div class="flex items-center gap-2.5 shrink-0 text-[10px] font-mono text-muted-custom">
                  ${t.due_date ? `<span title="${kanT('ui.operations_kanban.due_label', 'Fällig')}">📅 ${opsEscapeHtml(t.due_date)}</span>` : ''}
                  ${(t.tags || []).slice(0, 2).map(tg => `<span>#${opsEscapeHtml(tg)}</span>`).join('')}
                  <span>${done && !isNaN(done) ? done.toLocaleDateString(kanLocale()) : ''}</span>
                  <span title="${kanT('ui.operations_kanban.assigned_to', 'Zugewiesen an')}">👤 ${opsEscapeHtml(t.assignee_name || '-')}</span>
                  <button type="button" onclick="event.stopPropagation(); cloneArchivedKanbanTask('${t.id}');" class="px-2 py-0.5 rounded bg-[var(--secondary)] hover:bg-[#d42a2b] hover:text-white border border-[var(--border)] text-[var(--foreground)] font-semibold transition cursor-pointer" title="Kopie in To-Do anlegen (Original bleibt unverändert im Archiv)">Als Kopie wiederherstellen</button>
                </div>
              </div>`;
            }).join('') : '<div class="text-xs text-muted-custom font-mono">Archiv leer</div>';
          }
        } catch (e) {
          if (list) list.innerHTML = '<div class="text-xs text-red-500 font-mono">' + kanT('ui.operations_kanban.archive_unavailable', 'Archiv nicht ladbar') + '</div>';
        }
        if (window.lucide) lucide.createIcons();
      } else {
        panel.classList.add('hidden');
        cont.classList.remove('hidden');
      }
    }

    function populateOpsDetailMeta(taskId) {
      const dueEl = document.getElementById('ops-detail-due');
      const tagsEl = document.getElementById('ops-detail-tags');
      if (!dueEl || !tagsEl) return;
      let found = null;
      if (typeof opsKanbanData !== 'undefined' && opsKanbanData && opsKanbanData.columns) {
        for (const arr of Object.values(opsKanbanData.columns)) {
          found = arr.find(t => t.id === taskId);
          if (found) break;
        }
      }
      dueEl.value = (found && found.due_date) ? found.due_date : '';
      tagsEl.value = (found && found.tags && found.tags.length) ? found.tags.join(', ') : '';
      const soulEl = document.getElementById('ops-detail-soul-mode');
      if (soulEl) soulEl.value = (found && found.soul_mode) ? found.soul_mode : 'compact';
      const reasEl = document.getElementById('ops-detail-reasoning');
      if (reasEl) reasEl.value = (found && found.reasoning_effort) ? found.reasoning_effort : '';
      const toolEl = document.getElementById('ops-detail-tool-preset');
      if (toolEl) toolEl.value = (found && found.tool_preset) ? found.tool_preset : 'standard';
      const tokEl = document.getElementById('ops-detail-token-budget');
      if (tokEl) tokEl.value = (found && found.token_budget) ? String(found.token_budget) : '';
      const hitlEl = document.getElementById('ops-detail-require-hitl');
      if (hitlEl) hitlEl.checked = !!(found && found.require_hitl);
    }

    function saveOpsDetailMeta() {
      const dueEl = document.getElementById('ops-detail-due');
      const tagsEl = document.getElementById('ops-detail-tags');
      if (typeof currentOpsDetailTaskId === 'undefined' || !currentOpsDetailTaskId) return;
      const tagList = ((tagsEl && tagsEl.value) || '').split(',').map(s => s.trim()).filter(Boolean);
      const hasDue = !!(dueEl && dueEl.value);
      const soulVal = document.getElementById('ops-detail-soul-mode')?.value || '';
      const reasVal = document.getElementById('ops-detail-reasoning')?.value || '';
      const toolVal = document.getElementById('ops-detail-tool-preset')?.value || '';
      const tokVal = document.getElementById('ops-detail-token-budget')?.value || '';
      const hitlVal = !!document.getElementById('ops-detail-require-hitl')?.checked;
      fetch('/api/operations/kanban/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'task',
          task_id: currentOpsDetailTaskId,
          due: hasDue ? dueEl.value : null,
          clear_due: !hasDue,
          tags: tagList,
          soul_mode: soulVal,
          reasoning_effort: reasVal,
          tool_preset: toolVal === 'standard' ? '' : toolVal,
          token_budget: tokVal,
          require_hitl: hitlVal
        })
      }).then(async r => {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const data = await r.json();
        if (!(data && data.status === 'ok')) throw new Error('Schreiben nicht bestätigt');
        if (typeof showNotification === 'function') showNotification('Task', 'Metadaten & Aufwand gespeichert.', 'success');
        loadOperationsData(false);
      }).catch(e => {
        console.error('[Kanban] Fälligkeit/Tags speichern fehlgeschlagen:', e);
        if (typeof showNotification === 'function') {
          showNotification('Task', 'Metadaten & Aufwand nicht gespeichert: ' + e.message, 'error');
        }
      });
    }

    // =========================================================================
    // ORGANIGRAMM & ABLAUFDIAGRAMM (FLOWCHART BUILDER)
    // =========================================================================

    function setOpsOrgViewMode(mode) {
      opsOrgViewMode = mode;
      const btnFlow = document.getElementById('ops-org-mode-flow');
      const btnGrid = document.getElementById('ops-org-mode-grid');
      const containerFlow = document.getElementById('ops-org-flow-container');
      const containerGrid = document.getElementById('ops-org-grid-container');
      
      if (mode === 'flow') {
        if (btnFlow) btnFlow.className = "px-3 py-1 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer bg-[var(--card)] text-primary-custom shadow-xs border border-[var(--border)]";
        if (btnGrid) btnGrid.className = "px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 cursor-pointer text-muted-custom hover:text-primary-custom";
        if (containerFlow) containerFlow.classList.remove('hidden');
        if (containerGrid) containerGrid.classList.add('hidden');
        renderOpsOrgFlowchart();
      } else {
        if (btnGrid) btnGrid.className = "px-3 py-1 rounded-lg font-bold transition flex items-center gap-1.5 cursor-pointer bg-[var(--card)] text-primary-custom shadow-xs border border-[var(--border)]";
        if (btnFlow) btnFlow.className = "px-3 py-1 rounded-lg font-medium transition flex items-center gap-1.5 cursor-pointer text-muted-custom hover:text-primary-custom";
        if (containerFlow) containerFlow.classList.add('hidden');
        if (containerGrid) containerGrid.classList.remove('hidden');
        if (opsOrgData) renderOperationsOrgChart(opsOrgData);
      }
      if (window.lucide) lucide.createIcons();
    }

    async function loadOrgHierarchyData() {
      try {
        const res = await fetch('/api/operations/org-hierarchy');
        if (res.ok) {
          const resp = await res.json();
          currentHierarchyData = resp.data || { nodes: [], links: [] };
          if (opsOrgViewMode === 'flow') {
            renderOpsOrgFlowchart();
          }
        }
      } catch (err) {
        console.error("Fehler beim Laden der Organigramm-Hierarchie:", err);
      }
    }

    async function saveCurrentOrgHierarchy() {
      try {
        const res = await fetch('/api/operations/org-hierarchy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentHierarchyData)
        });
        if (res.ok) {
          if (typeof showArchonToast === 'function') {
            showArchonToast(kanT('ui.operations_kanban.hierarchy_saved', 'Organigramm & Hierarchie erfolgreich gespeichert.'), 'success');
          }
        } else {
          alert(kanT('ui.operations_kanban.hierarchy_save_error', 'Fehler beim Speichern der Hierarchie.'));
        }
      } catch (err) {
        console.error("Save error:", err);
      }
    }

    async function resetOrgHierarchyToDefault() {
      const confirmed = confirm(kanT('ui.operations_kanban.org_reset_confirm', "Möchtest du das Organigramm wirklich auf die 6 Standard-Teams zurücksetzen?"));
      if (!confirmed) return;
      try {
        const res = await fetch('/api/operations/org-hierarchy', { method: 'DELETE' });
        if (res.ok) {
          const resp = await res.json();
          currentHierarchyData = resp.data || { nodes: [], links: [] };
          renderOpsOrgFlowchart();
          if (typeof showArchonToast === 'function') {
            showArchonToast(kanT('ui.operations_kanban.org_reset_done', 'Organigramm auf 6 Standard-Teams zurückgesetzt.'), 'info');
          }
        }
      } catch (err) {
        console.error("Reset error:", err);
      }
    }

    let lastOrgHierarchyBackup = null;

    function getOrgPresets() {
      try {
        const raw = localStorage.getItem('archon_org_hierarchy_presets_v1');
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    }

    function refreshOrgPresetDropdown(selectedName) {
      const sel = document.getElementById('ops-org-preset-select');
      if (!sel) return;
      const firstOpt = sel.options[0] ? sel.options[0].outerHTML : '<option value="">Konfiguration wählen...</option>';
      const list = getOrgPresets();
      sel.innerHTML = firstOpt + list.map(p => `<option value="${opsEscapeHtml(p.name)}">${opsEscapeHtml(p.name)}</option>`).join('');
      if (selectedName) sel.value = selectedName;
    }

    function saveOrgHierarchyPreset() {
      const name = prompt('Name für diese Hierarchie-Konfiguration:', 'Meine Hierarchie');
      if (!name || !name.trim()) return;
      const cleanName = name.trim();
      const snapshot = JSON.parse(JSON.stringify(currentHierarchyData || { nodes: [], links: [] }));
      const list = getOrgPresets().filter(p => p.name !== cleanName);
      list.unshift({ name: cleanName, saved_at: new Date().toISOString(), data: snapshot });
      localStorage.setItem('archon_org_hierarchy_presets_v1', JSON.stringify(list));
      refreshOrgPresetDropdown(cleanName);
      if (typeof showArchonToast === 'function') showArchonToast(`Hierarchie '${cleanName}' als Preset gespeichert.`, 'success');
    }
    window.saveOrgHierarchyPreset = saveOrgHierarchyPreset;

    function loadOrgHierarchyPreset() {
      const sel = document.getElementById('ops-org-preset-select');
      const name = sel?.value;
      if (!name) return;
      const found = getOrgPresets().find(p => p.name === name);
      if (!found || !found.data) return;
      lastOrgHierarchyBackup = JSON.parse(JSON.stringify(currentHierarchyData || { nodes: [], links: [] }));
      const undoBtn = document.getElementById('btn-org-undo-layout');
      if (undoBtn) undoBtn.classList.remove('hidden');
      currentHierarchyData = JSON.parse(JSON.stringify(found.data));
      renderOpsOrgFlowchart();
      saveCurrentOrgHierarchy();
      if (typeof showArchonToast === 'function') showArchonToast(`Hierarchie '${name}' geladen.`, 'success');
    }
    window.loadOrgHierarchyPreset = loadOrgHierarchyPreset;

    function undoLastOrgLayout() {
      if (!lastOrgHierarchyBackup) return;
      currentHierarchyData = JSON.parse(JSON.stringify(lastOrgHierarchyBackup));
      lastOrgHierarchyBackup = null;
      const undoBtn = document.getElementById('btn-org-undo-layout');
      if (undoBtn) undoBtn.classList.add('hidden');
      renderOpsOrgFlowchart();
      saveCurrentOrgHierarchy();
      if (typeof showArchonToast === 'function') showArchonToast('Vorherige Hierarchie wiederhergestellt.', 'info');
    }
    window.undoLastOrgLayout = undoLastOrgLayout;

    function autoAlignOrgHierarchy() {
      const nodes = currentHierarchyData.nodes || [];
      if (nodes.length === 0) return;
      // Backup sichern, damit nichts verloren geht
      lastOrgHierarchyBackup = JSON.parse(JSON.stringify(currentHierarchyData));
      const undoBtn = document.getElementById('btn-org-undo-layout');
      if (undoBtn) undoBtn.classList.remove('hidden');

      // Bestehende Knoten nur sauber auf das 20px-Raster einrasten (keine Struktur zerstören!)
      nodes.forEach(n => {
        if (typeof n.x === 'number') n.x = Math.max(0, Math.round(n.x / 20) * 20);
        if (typeof n.y === 'number') n.y = Math.max(0, Math.round(n.y / 20) * 20);
      });

      renderOpsOrgFlowchart();
      saveCurrentOrgHierarchy();
      if (typeof showArchonToast === 'function') {
        showArchonToast(kanT('ui.operations_kanban.tiles_aligned', 'Kacheln sauber am 20px-Raster ausgerichtet.'), 'success');
      }
    }

    function renderOpsOrgFlowchart() {
      refreshOrgPresetDropdown();
      const nodesContainer = document.getElementById('ops-org-flow-nodes');
      const linksGroup = document.getElementById('ops-flow-links-group');
      if (!nodesContainer || !linksGroup) return;

      const nodes = currentHierarchyData.nodes || [];

      // Dynamische Canvas-Größe basierend auf Knoten-Positionen (mindestens 3200x4000)
      let maxNodeX = 2800;
      let maxNodeY = 3600;
      nodes.forEach(n => {
        if (n.x && n.x > maxNodeX - 400) maxNodeX = n.x + 400;
        if (n.y && n.y > maxNodeY - 400) maxNodeY = n.y + 400;
      });
      const reqWidth = Math.max(3200, currentHierarchyData.canvas_width || 3200, maxNodeX);
      const reqHeight = Math.max(4000, currentHierarchyData.canvas_height || 4000, maxNodeY);

      const flowSvg = document.getElementById('ops-org-flow-svg');
      if (flowSvg) {
        flowSvg.style.minWidth = reqWidth + 'px';
        flowSvg.style.width = reqWidth + 'px';
        flowSvg.style.minHeight = reqHeight + 'px';
        flowSvg.style.height = reqHeight + 'px';
      }
      nodesContainer.style.minWidth = reqWidth + 'px';
      nodesContainer.style.width = reqWidth + 'px';
      nodesContainer.style.minHeight = reqHeight + 'px';
      nodesContainer.style.height = reqHeight + 'px';

      nodesContainer.innerHTML = nodes.map(n => {
        const teamColors = {
          team_strategy: 'border-red-500/30 text-red-600 dark:text-red-400 bg-red-500/10',
          team_tech: 'border-sky-500/30 text-sky-600 dark:text-sky-400 bg-sky-500/10',
          team_legal: 'border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/10',
          team_realestate: 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-500/10',
          team_growth: 'border-orange-500/30 text-orange-600 dark:text-orange-400 bg-orange-500/10',
          team_operations: 'border-zinc-500/30 text-zinc-700 dark:text-zinc-300 bg-zinc-500/10'
        }[n.team_id || 'team_strategy'] || 'border-red-500/30 text-red-600 dark:text-red-400 bg-red-500/10';

        const tierBadge = n.tier === 1 ? '👑 Apex' : (n.tier === 2 ? '★ Lead' : 'Specialist');

        const safeNodeId = opsEscapeHtml(n.id).replace(/'/g, '&#39;');
        const safeTeamId = opsEscapeHtml(n.team_id || '').replace(/'/g, '&#39;');
        const safeAvatar = opsEscapeHtml(n.avatar || '/static/avatars/avatar_001.jpg');

        return `
          <div id="flow-node-${safeNodeId}"
               data-node-id="${safeNodeId}"
               class="ops-flow-node absolute w-44 rounded-2xl border-2 border-[var(--border)] bg-[var(--card)] shadow-md hover:shadow-xl hover:border-[#d42a2b] transition-all select-none group cursor-pointer"
               style="left: ${Number(n.x) || 0}px; top: ${Number(n.y) || 0}px;"
               onmousedown="startDragFlowNode(event, '${safeNodeId}')"
               onclick="handleFlowNodeCardClick(event, '${safeNodeId}')">
            
            <!-- TOP CONNECTION PORT (Vorgesetzter / Reporting To) -->
            <div class="ops-flow-port ops-flow-port-top absolute -top-3.5 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--card)] border-2 border-slate-400 dark:border-slate-500 hover:scale-125 hover:border-[#d42a2b] hover:bg-[#d42a2b] transition-all flex items-center justify-center cursor-pointer shadow-sm z-30"
                 data-node-id="${safeNodeId}"
                 data-port="top"
                 title="${kanT('ui.operations_kanban.node_superior_hint', '▲ Vorgesetzter (Hierarchie-Eingang von oben)')}"
                 onmouseup="onEndConnectPort(event, '${safeNodeId}', 'top')">
              <span class="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-400 pointer-events-none group-hover:bg-[#d42a2b]"></span>
            </div>

            <!-- Card Header -->
            <div class="px-2.5 py-1.5 border-b border-[var(--border)] flex items-center justify-between text-[9px] font-mono">
              <span class="px-1.5 py-0.2 rounded font-bold ${teamColors}">${tierBadge}</span>
              <span class="text-muted-custom font-semibold">${Number(n.active_tasks) || 0} Tasks</span>
            </div>

            <!-- Card Content -->
            <div class="p-2.5 flex flex-col items-center text-center space-y-1.5">
              <div class="relative cursor-pointer" onclick="event.stopPropagation(); openOrgNodeDetailModal('${safeNodeId}')" title="${kanT('ui.operations_kanban.node_click_props', 'Klicke für Eigenschaften &amp; Ergebnisse')}">
                <img src="${safeAvatar}" class="w-11 h-11 rounded-full object-cover border-2 border-[var(--border)] group-hover:border-[#d42a2b] transition-colors shadow-xs pointer-events-none" />
                <span class="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 border-2 border-[var(--card)] pointer-events-none"></span>
              </div>
              <div class="w-full leading-tight px-1">
                <div class="text-[11px] font-bold text-primary-custom truncate hover:text-[#d42a2b] transition-colors cursor-pointer" onclick="event.stopPropagation(); openOrgNodeDetailModal('${safeNodeId}')" title="${opsEscapeHtml(n.person_name || n.name || n.id)}">${opsEscapeHtml(n.person_name || n.name || n.id)}</div>
                <div class="text-[9px] text-muted-custom truncate font-mono mt-0.5" title="${opsEscapeHtml((n.person_name && n.name && n.person_name !== n.name) ? n.name : (n.role || 'Spezialist'))}">${opsEscapeHtml((n.person_name && n.name && n.person_name !== n.name) ? n.name : (n.role || 'Spezialist'))}</div>
              </div>
              <div class="w-full pt-1 flex items-center justify-center gap-1.5">
                <button type="button" onclick="event.stopPropagation(); openOrgNodeDetailModal('${safeNodeId}')" class="px-2 py-0.8 rounded text-[9.5px] bg-[var(--secondary)] hover:bg-[var(--card)] border border-[var(--border)] text-[var(--foreground)] font-medium transition cursor-pointer shadow-2xs flex items-center gap-1" title="${kanT('ui.operations_kanban.node_view_props', 'Eigenschaften, Profil &amp; Ergebnisse ansehen')}">
                  <i data-lucide="eye" class="w-3 h-3 text-[#d42a2b]"></i>
                  <span>${kanT('ui.operations_kanban.open', 'Öffnen')}</span>
                </button>
                <button type="button" onclick="event.stopPropagation(); openNewTaskModal('todo', '${safeNodeId}', '${safeTeamId}')" class="px-2 py-0.8 rounded text-[9.5px] bg-[#d42a2b] hover:bg-[#b82223] text-white font-medium transition cursor-pointer shadow-2xs flex items-center gap-1" title="${kanT('ui.operations_kanban.node_assign_new_task', 'Neue Aufgabe zuweisen')}">
                  <i data-lucide="plus" class="w-3 h-3"></i>
                  <span>${kanT('ui.operations_kanban.task', 'Aufgabe')}</span>
                </button>
              </div>
            </div>

            <!-- BOTTOM CONNECTION PORT (Zuständigkeit nach unten / Subordinates) -->
            <div class="ops-flow-port ops-flow-port-bottom absolute -bottom-3.5 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--card)] border-2 border-slate-400 dark:border-slate-500 hover:scale-125 hover:border-[#d42a2b] hover:bg-[#d42a2b] transition-all flex items-center justify-center cursor-pointer shadow-sm z-30"
                 data-node-id="${n.id}"
                 data-port="bottom"
                 title="${kanT('ui.operations_kanban.node_report_hint', '▼ Zuständigkeit nach unten (Hier klicken oder Linie ziehen)')}"
                 onmousedown="event.stopPropagation(); onStartConnectPort(event, '${n.id}', 'bottom')">
              <span class="w-2 h-2 rounded-full bg-slate-500 dark:bg-slate-400 pointer-events-none group-hover:bg-[#d42a2b]"></span>
            </div>
          </div>
        `;
      }).join('');

      renderOpsFlowLinks();
      if (window.lucide) lucide.createIcons();
    }

    function renderOpsFlowLinks() {
      const linksGroup = document.getElementById('ops-flow-links-group');
      if (!linksGroup) return;

      const nodesMap = {};
      (currentHierarchyData.nodes || []).forEach(n => nodesMap[n.id] = n);

      const links = currentHierarchyData.links || [];
      linksGroup.innerHTML = links.map((link, idx) => {
        const fromNode = nodesMap[link.from];
        const toNode = nodesMap[link.to];
        if (!fromNode || !toNode) return '';

        const x1 = fromNode.x + 88;
        const y1 = fromNode.y + 130;
        const x2 = toNode.x + 88;
        const y2 = toNode.y - 2;

        const dy = Math.max(30, Math.abs(y2 - y1) * 0.5);
        const pathData = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;

        return `
          <g class="flow-link-group cursor-pointer group" onclick="deleteOrgLink(${idx})">
            <path d="${pathData}" fill="none" stroke="transparent" stroke-width="16" />
            <path d="${pathData}" fill="none" stroke="#71717a" stroke-width="2" marker-end="url(#flow-arrow-down)" class="group-hover:stroke-[#d42a2b] transition-colors" />
          </g>
        `;
      }).join('');
    }

    function deleteOrgLink(linkIndex) {
      const links = currentHierarchyData.links || [];
      if (linkIndex >= 0 && linkIndex < links.length) {
        const link = links[linkIndex];
        const confirmed = confirm(kanT('ui.operations_kanban.unlink_confirm', "Hierarchie-Verbindung von '{from}' zu '{to}' wirklich trennen?", { from: link.from, to: link.to }));
        if (confirmed) {
          links.splice(linkIndex, 1);
          renderOpsFlowLinks();
          saveCurrentOrgHierarchy();
          if (typeof showArchonToast === 'function') {
            showArchonToast('Verbindung getrennt.', 'info');
          }
        }
      }
    }

    // Node Dragging mit 20px-Raster (Snap to Grid) & Click Detection
    let hasDraggedFlowNode = false;
    let dragStartPos = { x: 0, y: 0 };

    function startDragFlowNode(e, nodeId) {
      if (e.target.closest('.ops-flow-port') || e.target.closest('button')) return;
      const node = (currentHierarchyData.nodes || []).find(n => n.id === nodeId);
      if (!node) return;

      hasDraggedFlowNode = false;
      dragStartPos = { x: e.clientX, y: e.clientY };
      flowDraggingNode = node;
      flowDragOffset.x = e.clientX - node.x;
      flowDragOffset.y = e.clientY - node.y;

      window.addEventListener('mousemove', onMoveDragFlowNode);
      window.addEventListener('mouseup', onEndDragFlowNode);
    }

    function onMoveDragFlowNode(e) {
      if (!flowDraggingNode) return;
      const dx = Math.abs(e.clientX - dragStartPos.x);
      const dy = Math.abs(e.clientY - dragStartPos.y);
      if (dx > 4 || dy > 4) {
        hasDraggedFlowNode = true;
      }

      // Rastern: Snap auf 20px-Raster
      const GRID_SNAP = 20;
      const rawX = e.clientX - flowDragOffset.x;
      const rawY = e.clientY - flowDragOffset.y;
      flowDraggingNode.x = Math.max(20, Math.min(3100, Math.round(rawX / GRID_SNAP) * GRID_SNAP));
      flowDraggingNode.y = Math.max(20, Math.min(3900, Math.round(rawY / GRID_SNAP) * GRID_SNAP));

      const el = document.getElementById(`flow-node-${flowDraggingNode.id}`);
      if (el) {
        el.style.left = `${flowDraggingNode.x}px`;
        el.style.top = `${flowDraggingNode.y}px`;
      }
      renderOpsFlowLinks();
    }

    function onEndDragFlowNode() {
      if (flowDraggingNode && hasDraggedFlowNode) {
        saveCurrentOrgHierarchy();
      }
      flowDraggingNode = null;
      window.removeEventListener('mousemove', onMoveDragFlowNode);
      window.removeEventListener('mouseup', onEndDragFlowNode);
    }

    function handleFlowNodeCardClick(e, nodeId) {
      if (hasDraggedFlowNode) return;
      if (e.target.closest('.ops-flow-port') || e.target.closest('button')) return;
      openOrgNodeDetailModal(nodeId);
    }

    // Port Connection Dragging
    function onStartConnectPort(e, nodeId, portType) {
      e.preventDefault();
      e.stopPropagation();
      flowConnectingSource = nodeId;

      const tempLine = document.getElementById('ops-flow-temp-line');
      const container = document.getElementById('ops-org-flow-container');
      const node = (currentHierarchyData.nodes || []).find(n => n.id === nodeId);
      if (!node || !tempLine || !container) return;

      const startX = node.x + 88;
      const startY = node.y + 130;

      tempLine.classList.remove('hidden');

      function onMoveConnectLine(moveEvent) {
        const rect = container.getBoundingClientRect();
        const scrollLeft = container.scrollLeft;
        const scrollTop = container.scrollTop;
        const mouseX = moveEvent.clientX - rect.left + scrollLeft;
        const mouseY = moveEvent.clientY - rect.top + scrollTop;

        const dy = Math.max(30, Math.abs(mouseY - startY) * 0.5);
        tempLine.setAttribute('d', `M ${startX} ${startY} C ${startX} ${startY + dy}, ${mouseX} ${mouseY - dy}, ${mouseX} ${mouseY}`);
      }

      function onUpConnectLine(upEvent) {
        tempLine.classList.add('hidden');
        window.removeEventListener('mousemove', onMoveConnectLine);
        window.removeEventListener('mouseup', onUpConnectLine);

        const targetPort = upEvent.target.closest('.ops-flow-port-top') || upEvent.target.closest('.ops-flow-node');
        if (targetPort) {
          const targetNodeId = targetPort.getAttribute('data-node-id');
          if (targetNodeId && targetNodeId !== flowConnectingSource) {
            createHierarchyLink(flowConnectingSource, targetNodeId);
          }
        }
        flowConnectingSource = null;
      }

      window.addEventListener('mousemove', onMoveConnectLine);
      window.addEventListener('mouseup', onUpConnectLine);
    }

    function onEndConnectPort(e, targetNodeId, portType) {
      if (flowConnectingSource && flowConnectingSource !== targetNodeId) {
        createHierarchyLink(flowConnectingSource, targetNodeId);
        flowConnectingSource = null;
      }
    }

    function createHierarchyLink(fromId, toId) {
      if (!fromId || !toId) return;
      if (fromId === toId) {
        if (typeof showArchonToast === 'function') {
          showArchonToast(kanT('ui.operations_kanban.self_superior_error', 'Ein Agent kann nicht sein eigener Vorgesetzter sein.'), 'warning');
        }
        return;
      }
      currentHierarchyData.links = currentHierarchyData.links || [];
      // Vorherigen Vorgesetzten und eventuelle Schleifen entfernen
      currentHierarchyData.links = currentHierarchyData.links.filter(l => l.to !== toId && l.from !== l.to);
      currentHierarchyData.links.push({ from: fromId, to: toId });
      renderOpsFlowLinks();
      saveCurrentOrgHierarchy();
      if (typeof showArchonToast === 'function') {
        const fromNode = (currentHierarchyData.nodes || []).find(n => n.id === fromId);
        const toNode = (currentHierarchyData.nodes || []).find(n => n.id === toId);
        const fromName = fromNode ? (fromNode.person_name || fromNode.name) : fromId;
        const toName = toNode ? (toNode.person_name || toNode.name) : toId;
        showArchonToast(kanT('ui.operations_kanban.hierarchy_updated', 'Hierarchie aktualisiert: {child} berichtet an {parent}', { child: toName, parent: fromName }), 'success');
      }
    }

    let currentOrgDetailNodeId = null;

    function openOrgNodeDetailModal(nodeId) {
      currentOrgDetailNodeId = nodeId;
      const node = (currentHierarchyData.nodes || []).find(n => n.id === nodeId);
      if (!node) return;

      const modal = document.getElementById('ops-node-detail-modal');
      if (!modal) return;

      const profile = (hermesProfilesData || []).find(p => p.id === nodeId) || {};

      const teamNames = {
        team_strategy: kanT('ui.operations_kanban.team_strategy', '1. Geschäftsführung, Strategie & M&A'),
        team_tech: kanT('ui.operations_kanban.team_tech', '2. Software, Cloud & System-Architektur'),
        team_legal: kanT('ui.operations_kanban.team_legal', '3. Recht, Verträge & Governance'),
        team_realestate: kanT('ui.operations_kanban.team_realestate', '4. Immobilien, Finanzierung & Projektentwicklung'),
        team_growth: kanT('ui.operations_kanban.team_growth', '5. Sales, Marketing & Growth'),
        team_operations: kanT('ui.operations_kanban.team_operations', '6. Operations, Personal & Backoffice')
      };
      const teamName = teamNames[node.team_id] || profile.category || kanT('ui.operations_kanban.department_fallback', 'Fachbereich');

      const personName = (node.person_name || profile.person_name || '').trim();
      const roleName = (node.name || profile.name || node.role || nodeId).trim();
      const currentProvider = profile.provider || node.provider || 'omniroute';
      const currentModel = profile.model || node.model || 'auto/best-free';

      // Header Elements
      const avatarEl = document.getElementById('ond-avatar');
      if (avatarEl) avatarEl.src = node.avatar || profile.avatar || '/static/avatars/avatar_001.jpg';
      
      const nameEl = document.getElementById('ond-name');
      if (nameEl) nameEl.innerText = personName || roleName;

      const roleEl = document.getElementById('ond-role');
      if (roleEl) roleEl.innerText = (personName && personName !== roleName) ? roleName : (node.role || profile.name || 'Spezialist');

      const teamBadgeEl = document.getElementById('ond-team-badge');
      if (teamBadgeEl) teamBadgeEl.innerText = teamName;
      
      const tierBadgeEl = document.getElementById('ond-tier-badge');
      if (tierBadgeEl) {
        tierBadgeEl.innerText = node.tier === 1 ? '👑 Tier 1 - Apex' : (node.tier === 2 ? kanT('ui.operations_kanban.tier_2_lead', '★ Tier 2 - Team Lead') : 'Tier 3 - Specialist');
      }

      // Formular-Felder mit aktuellen Werten befüllen
      const editPersonNameEl = document.getElementById('ond-edit-person-name');
      if (editPersonNameEl) editPersonNameEl.value = personName;

      const editNameEl = document.getElementById('ond-edit-name');
      if (editNameEl) editNameEl.value = roleName;

      const editProviderEl = document.getElementById('ond-edit-provider');
      if (editProviderEl) editProviderEl.value = currentProvider;

      if (typeof window.onOndEditProviderChange === 'function') {
        window.onOndEditProviderChange(currentProvider, currentModel);
      }

      const editModelEl = document.getElementById('ond-edit-model');
      if (editModelEl) editModelEl.value = currentModel;

      const editReasoningEl = document.getElementById('ond-edit-reasoning');
      if (editReasoningEl) {
        editReasoningEl.value = node.reasoning_level || profile?.reasoning_level || 'high';
      }

      const editTeamEl = document.getElementById('ond-edit-team');
      if (editTeamEl) editTeamEl.value = node.team_id || 'team_strategy';

      const editTierEl = document.getElementById('ond-edit-tier');
      if (editTierEl) editTierEl.value = String(node.tier || 3);

      // Vorgesetzten-Dropdown befüllen (Selbstreferenzen strikt ausgeschlossen)
      const links = currentHierarchyData.links || [];
      const parentLink = links.find(l => l.to === nodeId && l.from !== nodeId);
      const currentParentId = parentLink ? parentLink.from : '';

      const editParentEl = document.getElementById('ond-edit-parent');
      if (editParentEl) {
        let parentOpts = `<option value="">${kanT('ui.operations_kanban.no_superior_option', '-- Kein Vorgesetzter (Apex / Oberste Führungsebene) --')}</option>`;
        const sortedNodes = [...(currentHierarchyData.nodes || [])].sort((a, b) => {
          const nameA = (a.person_name || a.name || a.id).toLowerCase();
          const nameB = (b.person_name || b.name || b.id).toLowerCase();
          return nameA.localeCompare(nameB);
        });

        sortedNodes.forEach(other => {
          if (other.id === nodeId) return; // Keine Selbstreferenz zulassen!
          const otherProf = (hermesProfilesData || []).find(p => p.id === other.id);
          const pName = other.person_name || otherProf?.person_name || '';
          const rName = other.name || otherProf?.name || other.id;
          const label = pName ? `${pName} (${rName})` : rName;
          const isSelected = other.id === currentParentId ? 'selected' : '';
          parentOpts += `<option value="${other.id}" ${isSelected}>${opsEscapeHtml(label)}</option>`;
        });
        editParentEl.innerHTML = parentOpts;
      }

      // Quick Stats
      const modelEl = document.getElementById('ond-model');
      if (modelEl) modelEl.innerText = currentModel;

      const providerEl = document.getElementById('ond-provider');
      if (providerEl) providerEl.innerText = currentProvider;

      const tasksCountEl = document.getElementById('ond-tasks-count');
      if (tasksCountEl) tasksCountEl.innerText = `${node.active_tasks || 0} aktiv`;

      // System Prompt & Kompetenzen
      const descEl = document.getElementById('ond-description');
      if (descEl) {
        descEl.innerText = profile.description || profile.system_prompt || kanT('ui.operations_kanban.no_system_profile', 'Kein detailliertes System-Profil hinterlegt.');
      }

      // Hierarchy: Vorgesetzter & Unterstellte Displays (ohne Selbstreferenzen)
      const parentLinks = links.filter(l => l.to === nodeId && l.from !== nodeId);
      const childLinks = links.filter(l => l.from === nodeId && l.to !== nodeId);

      const parentListEl = document.getElementById('ond-parent-list');
      if (parentListEl) {
        if (parentLinks.length === 0) {
          parentListEl.innerHTML = `<span class="text-xs text-muted-custom italic">${kanT('ui.operations_kanban.apex_level', 'Oberste Führungsebene (Kein Vorgesetzter)')}</span>`;
        } else {
          parentListEl.innerHTML = parentLinks.map(l => {
            const pNode = (currentHierarchyData.nodes || []).find(n => n.id === l.from);
            const pProf = (hermesProfilesData || []).find(p => p.id === l.from);
            const pHuman = pNode?.person_name || pProf?.person_name || '';
            const pTitle = pHuman ? `${pHuman} (${pNode?.name || l.from})` : (pNode?.name || l.from);
            const pAvatar = pNode?.avatar || pProf?.avatar || '/static/avatars/avatar_001.jpg';
            return `
              <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:border-[#d42a2b] transition cursor-pointer shadow-2xs" onclick="openOrgNodeDetailModal('${l.from}')" title="${kanT('ui.operations_kanban.jump_to_superior', 'Zu Vorgesetztem springen')}">
                <img src="${pAvatar}" class="w-5 h-5 rounded-full object-cover" />
                <span class="text-xs font-semibold text-primary-custom">${opsEscapeHtml(pTitle)}</span>
              </div>
            `;
          }).join(' ');
        }
      }

      const childListEl = document.getElementById('ond-child-list');
      if (childListEl) {
        if (childLinks.length === 0) {
          childListEl.innerHTML = `<span class="text-xs text-muted-custom italic">${kanT('ui.operations_kanban.no_subordinates', 'Keine direkt unterstellten Agenten')}</span>`;
        } else {
          childListEl.innerHTML = childLinks.map(l => {
            const cNode = (currentHierarchyData.nodes || []).find(n => n.id === l.to);
            const cProf = (hermesProfilesData || []).find(p => p.id === l.to);
            const cHuman = cNode?.person_name || cProf?.person_name || '';
            const cTitle = cHuman ? `${cHuman} (${cNode?.name || l.to})` : (cNode?.name || l.to);
            const cAvatar = cNode?.avatar || cProf?.avatar || '/static/avatars/avatar_001.jpg';
            return `
              <div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:border-[#d42a2b] transition cursor-pointer shadow-2xs" onclick="openOrgNodeDetailModal('${l.to}')" title="${kanT('ui.operations_kanban.jump_to_agent', 'Zu Agent springen')}">
                <img src="${cAvatar}" class="w-5 h-5 rounded-full object-cover" />
                <span class="text-xs font-semibold text-primary-custom">${opsEscapeHtml(cTitle)}</span>
              </div>
            `;
          }).join(' ');
        }
      }

      // Aufgaben & Arbeitsergebnisse aus kanban.db
      const allTasks = [];
      if (opsKanbanData && opsKanbanData.columns) {
        Object.values(opsKanbanData.columns).forEach(col => {
          col.forEach(t => {
            if (t.assignee === nodeId) {
              allTasks.push(t);
            }
          });
        });
      }

      const tasksContainer = document.getElementById('ond-tasks-container');
      if (tasksContainer) {
        if (allTasks.length === 0) {
          tasksContainer.innerHTML = `
            <div class="p-4 text-center border border-dashed border-[var(--border)] rounded-xl bg-[var(--background)]">
              <p class="text-xs text-muted-custom font-mono">${kanT('ui.operations_kanban.agent_no_tasks', 'Diesem Agenten sind momentan keine Aufgaben zugewiesen.')}</p>
              <button type="button" onclick="closeOrgNodeDetailModal(); openNewTaskModal('todo', '${nodeId}', '${node.team_id || ''}')" class="mt-2.5 px-3 py-1.5 rounded-lg bg-[#d42a2b] hover:bg-[#b82223] text-white text-xs font-mono font-medium transition cursor-pointer inline-flex items-center gap-1.5 shadow-2xs">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
                <span>${kanT('ui.operations_kanban.assign_task', 'Aufgabe zuweisen')}</span>
              </button>
            </div>
          `;
        } else {
          tasksContainer.innerHTML = allTasks.map(t => {
            const statusColors = {
              triage: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
              todo: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300',
              ready: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-300',
              in_progress: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300',
              review: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300',
              done: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
            }[t.status] || 'bg-slate-100 text-slate-700';

            const hasResult = t.result && t.result.trim().length > 0;

            return `
              <div class="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-2 shadow-2xs">
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2 min-w-0">
                    <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold ${statusColors}">${(t.status || 'todo').toUpperCase()}</span>
                    <span class="text-xs font-bold text-primary-custom truncate">${opsEscapeHtml(t.title)}</span>
                  </div>
                  <button type="button" onclick="closeOrgNodeDetailModal(); openTaskDetailModal('${t.id}')" class="text-xs text-muted-custom hover:text-[#d42a2b] font-mono font-medium transition cursor-pointer shrink-0">
                    Details &rarr;
                  </button>
                </div>
                ${t.body ? `<p class="text-xs text-muted-custom line-clamp-2 leading-relaxed font-sans">${opsEscapeHtml(t.body)}</p>` : ''}
                
                ${hasResult ? `
                  <div class="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs">
                    <div class="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400 mb-1 font-mono">
                      <i data-lucide="check-circle" class="w-3.5 h-3.5"></i>
                      <span>Arbeitsergebnis / Deliverable:</span>
                    </div>
                    <div data-archon-linkify class="text-[11.5px] leading-relaxed text-primary-custom font-sans whitespace-pre-wrap">${opsEscapeHtml(t.result)}</div>
                  </div>
                ` : ''}
              </div>
            `;
          }).join('');
        }
      }

      // Actions
      const assignBtn = document.getElementById('ond-action-assign');
      if (assignBtn) {
        assignBtn.onclick = () => {
          closeOrgNodeDetailModal();
          openNewTaskModal('todo', nodeId, node.team_id || '');
        };
      }

      const chatBtn = document.getElementById('ond-action-chat');
      if (chatBtn) {
        chatBtn.onclick = () => {
          const targetAgentId = nodeId || (profile && profile.id) || (node && node.id);
          closeOrgNodeDetailModal();
          setTab('master-chat');
          if (typeof switchMasterChatAgent === 'function') {
            switchMasterChatAgent(targetAgentId);
          }
        };
      }

      const kaderBtn = document.getElementById('ond-action-kader');
      if (kaderBtn) {
        kaderBtn.onclick = () => {
          closeOrgNodeDetailModal();
          setTab('agent-profiles');
          if (typeof selectProfileForEditor === 'function') {
            selectProfileForEditor(nodeId);
          }
        };
      }

      modal.classList.remove('hidden');

      if (window.lucide) lucide.createIcons();
    }

    async function saveOrgNodeDetailChanges() {
      if (!currentOrgDetailNodeId) return;
      const saveBtn = document.getElementById('ond-action-save');
      const origHtml = saveBtn ? saveBtn.innerHTML : kanT('ui.operations_kanban.save', 'Speichern');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerHTML = `<svg class="animate-spin -ml-1 mr-1.5 h-3.5 w-3.5 text-white inline" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle><path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg> Speichere...`;
      }

      try {
        const personName = (document.getElementById('ond-edit-person-name')?.value || '').trim();
        const roleName = (document.getElementById('ond-edit-name')?.value || '').trim();
        const provider = document.getElementById('ond-edit-provider')?.value || 'omniroute';
        const model = (document.getElementById('ond-edit-model')?.value || 'auto/best-free').trim();
        const reasoningLevel = document.getElementById('ond-edit-reasoning')?.value || 'high';
        const teamId = document.getElementById('ond-edit-team')?.value || 'team_strategy';
        const tier = parseInt(document.getElementById('ond-edit-tier')?.value, 10) || 3;
        let parentId = (document.getElementById('ond-edit-parent')?.value || '').trim();

        // Selbstreferenz strikt verhindern!
        if (parentId === currentOrgDetailNodeId) {
          parentId = '';
        }

        // 1. Lokalen Node in currentHierarchyData aktualisieren
        const node = (currentHierarchyData.nodes || []).find(n => n.id === currentOrgDetailNodeId);
        if (node) {
          node.person_name = personName;
          node.name = roleName || personName || node.id;
          node.role = roleName || node.role;
          node.provider = provider;
          node.model = model;
          node.reasoning_level = reasoningLevel;
          node.team_id = teamId;
          node.tier = tier;
        }

        // 2. Links aktualisieren: Alte Vorgesetzten-Verbindung für diesen Knoten entfernen
        currentHierarchyData.links = (currentHierarchyData.links || []).filter(l => 
          l.to !== currentOrgDetailNodeId && l.from !== l.to
        );

        // Neue Verbindung hinzufügen, falls Vorgesetzter gewählt
        if (parentId && parentId !== currentOrgDetailNodeId) {
          currentHierarchyData.links.push({
            from: parentId,
            to: currentOrgDetailNodeId
          });
        }

        // 3. Hierarchie im Backend speichern
        const hierRes = await fetch('/api/operations/org-hierarchy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(currentHierarchyData)
        });

        if (!hierRes.ok) {
          console.warn('[Operations] Hierarchy save response not ok:', hierRes.status);
        }

        // 4. Profil im Profil-SSOT (/api/hermes/profiles) spiegeln
        const prof = (hermesProfilesData || []).find(p => p.id === currentOrgDetailNodeId);
        if (prof) {
          prof.person_name = personName;
          prof.name = roleName || prof.name;
          prof.provider = provider;
          prof.model = model;
          prof.reasoning_level = reasoningLevel;

          const payload = {
            id: currentOrgDetailNodeId,
            old_id: currentOrgDetailNodeId,
            person_name: personName || prof.person_name || roleName,
            name: roleName || prof.name || personName,
            category: prof.category || "1. Strategie, Führung & Lebensplanung",
            description: prof.description || "",
            avatar: prof.avatar || node?.avatar || "/static/avatars/avatar_001.jpg",
            prompt: prof.prompt || prof.system_prompt || "",
            system_prompt: prof.prompt || prof.system_prompt || "",
            provider: provider,
            model: model,
            reasoning_level: reasoningLevel,
            skills: prof.skills || [],
            tools: prof.tools || (typeof DEFAULT_HERMES_TOOLS !== 'undefined' ? DEFAULT_HERMES_TOOLS : [])
          };

          try {
            await fetch('/api/hermes/profiles', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
          } catch(e) {
            console.warn('[Operations] Error mirroring profile to hermes API:', e);
          }
        }

        // 5. Flowchart & globale Views (Agentenkader + Master Chat) synchronisieren
        renderOpsOrgFlowchart();
        if (typeof window.renderHermesProfilesList === 'function') {
          window.renderHermesProfilesList();
        }
        if (typeof window.currentSelectedProfileId !== 'undefined' && window.currentSelectedProfileId === currentOrgDetailNodeId && typeof window.selectProfileForEditor === 'function') {
          window.selectProfileForEditor(currentOrgDetailNodeId);
        }
        if (typeof window.loadMasterChatProfiles === 'function') {
          window.loadMasterChatProfiles();
        }
        if (typeof showArchonToast === 'function') {
          showArchonToast(kanT('ui.operations_kanban.agent_props_saved', 'Agenten-Eigenschaften & Hierarchie erfolgreich gespeichert!'), 'success');
        }
        closeOrgNodeDetailModal();
      } catch (err) {
        console.error('Fehler beim Speichern der Agenten-Eigenschaften:', err);
        if (typeof showArchonToast === 'function') {
          showArchonToast(kanT('ui.operations_kanban.save_error_prefix', 'Fehler beim Speichern: ') + (err.message || err), 'error');
        }
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerHTML = origHtml;
          if (window.lucide) lucide.createIcons();
        }
      }
    }

    function closeOrgNodeDetailModal() {
      const modal = document.getElementById('ops-node-detail-modal');
      if (modal) modal.classList.add('hidden');
    }

    // =========================================================================
    // TASK MODAL TEAM & PROMPT STUDIO INTEGRATION
    // =========================================================================

    function onOpsTaskTeamChange(teamId) {
      const select = document.getElementById('ops-task-assignee');
      if (!select || !opsOrgData) return;
      select.innerHTML = '<option value="">' + kanT('ui.operations_kanban.auto_dispatch_lead', '(Nicht zugewiesen / Auto-Dispatch an Lead)') + '</option>';

      if (!teamId) {
        populateAssigneeDropdowns(opsOrgData);
        return;
      }

      const team = (opsOrgData.teams || []).find(t => t.id === teamId);
      if (!team) return;

      const grp = document.createElement('optgroup');
      grp.label = team.name;
      if (team.lead) {
        const opt = document.createElement('option');
        opt.value = team.lead.id;
        opt.textContent = `★ ${team.lead.name} (Department Lead)`;
        opt.selected = true;
        grp.appendChild(opt);
        if (typeof onOpsTaskAssigneeChanged === 'function') {
          onOpsTaskAssigneeChanged(team.lead.id);
        }
      }
      (team.members || []).forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = `${m.name} (${m.role || m.category})`;
        grp.appendChild(opt);
      });
      select.appendChild(grp);
    }

    function populateAssigneeDropdowns(orgData) {
      const select = document.getElementById('ops-task-assignee');
      if (!select) return;
      const currentVal = select.value;
      select.innerHTML = '<option value="">' + kanT('ui.operations_kanban.auto_dispatch_lead', '(Nicht zugewiesen / Auto-Dispatch an Lead)') + '</option>';
      
      const grpBoard = document.createElement('optgroup');
      grpBoard.label = kanT('ui.operations_kanban.apex_management', 'Unternehmensführung & Apex');
      if (orgData.tier1_executive?.chairman) {
        const opt = document.createElement('option');
        opt.value = orgData.tier1_executive.chairman.id;
        opt.textContent = `${orgData.tier1_executive.chairman.name} (Chairman)`;
        grpBoard.appendChild(opt);
      }
      if (orgData.tier1_executive?.orchestrator) {
        const opt = document.createElement('option');
        opt.value = orgData.tier1_executive.orchestrator.id;
        opt.textContent = `${orgData.tier1_executive.orchestrator.name} (CTO / Orchestrator)`;
        grpBoard.appendChild(opt);
      }
      select.appendChild(grpBoard);

      (orgData.teams || []).forEach(team => {
        const grp = document.createElement('optgroup');
        grp.label = team.name;
        if (team.lead) {
          const opt = document.createElement('option');
          opt.value = team.lead.id;
          opt.textContent = `★ ${team.lead.name} (Lead)`;
          grp.appendChild(opt);
        }
        (team.members || []).forEach(m => {
          const opt = document.createElement('option');
          opt.value = m.id;
          opt.textContent = `${m.name} (${m.role || m.category})`;
          grp.appendChild(opt);
        });
        select.appendChild(grp);
      });
      if (currentVal) select.value = currentVal;
    }

    // Spalten-Design (User-Vorgabe 10.10.2026): „Posteo-Regenbogen"-Naturpalette.
    // headerColor/headerTextColor = exakte Hex-Werte, inline gestylt.
    const OPS_COLUMNS_CONFIG = [
      { id: 'todo', label: 'To-Do', icon: 'circle', color: 'slate', border: 'border-slate-400/30', bg: 'bg-slate-500/10', text: 'text-slate-400',
        headerColor: '#F3E8DE', headerTextColor: '#6b5d4f' },
      { id: 'in_progress', label: 'In Bearbeitung', icon: 'play-circle', color: 'amber', border: 'border-amber-500/30', bg: 'bg-amber-500/10', text: 'text-amber-500',
        headerColor: '#EED65B', headerTextColor: '#6b5c10' },
      { id: 'review', label: 'Review & QA', icon: 'eye', color: 'purple', border: 'border-purple-500/30', bg: 'bg-purple-500/10', text: 'text-purple-500',
        headerColor: '#7CA982', headerTextColor: '#2f4a33' },
      { id: 'blocked', label: 'Blockiert / Eskalation', icon: 'alert-octagon', color: 'rose', border: 'border-rose-500/30', bg: 'bg-rose-500/10', text: 'text-rose-500',
        headerColor: '#C15C53', headerTextColor: '#ffffff' },
      { id: 'done', label: 'Abgeschlossen', icon: 'check-check', color: 'emerald', border: 'border-emerald-500/30', bg: 'bg-emerald-500/10', text: 'text-emerald-500',
        headerColor: '#4A6D88', headerTextColor: '#ffffff' }
    ];

    // Katalogkeys der Spaltenlabels: die Konfiguration oben wird beim Parsen
    // ausgewertet, die Kataloge sind da noch nicht geladen - deshalb erst hier.
    const OPS_COLUMN_LABEL_KEYS = {
      in_progress: 'ui.operations_kanban.in_progress',
      blocked: 'ui.operations_kanban.column_blocked',
      done: 'ui.operations_kanban.column_done'
    };
    // 10.10.2026 (User-Entscheidung): 5-Spalten-Modell. Maschinen-Status der
    // Engine werden in der To-Do-Spalte gruppiert — reine UI-Sache, kein Engine-Eingriff.
    const OPS_COLUMN_GROUPS = {
      // Audit 23.11.2026: 'queued'/'awaiting_gate' gehörten in keine Spalte
      // und machten Tasks unsichtbar. Jetzt vollständig abgedeckt.
      todo: ['todo', 'ready', 'triage', 'scheduled', 'queued', 'awaiting_gate'],
      in_progress: ['in_progress'],
      review: ['review'],
      blocked: ['blocked', 'failed', 'cancelled', 'paused'],
      done: ['done']
    };
    const OPS_STATUS_BADGES = {
      ready:     { text: kanT('ui.operations_kanban.ready_lightning', '⚡ bereit'),  cls: 'bg-cyan-500/10 text-cyan-600 border-cyan-500/30' },
      triage:    { text: '🔍 Triage',  cls: 'bg-slate-500/10 text-slate-500 border-slate-500/30' },
      scheduled: { text: '⏱ geplant', cls: 'bg-amber-500/10 text-amber-600 border-amber-500/30' },
      queued:    { text: '⏳ Warteschlange', cls: 'bg-slate-500/10 text-slate-500 border-slate-500/30' },
      awaiting_gate: { text: '🔐 Gate', cls: 'bg-violet-500/10 text-violet-600 border-violet-500/30' },
      cancelled: { text: '🚫 abgebrochen', cls: 'bg-rose-500/10 text-rose-600 border-rose-500/30' },
      paused:    { text: '⏸ pausiert', cls: 'bg-amber-500/10 text-amber-600 border-amber-500/30' }
    };

    // Einstellbare Farbpalette (User-Wunsch 10.10.2026, Design-Tab der Einstellungen)
    let opsKanbanPalette = null;
    async function fetchOpsKanbanPalette() {
      try {
        const res = await fetch('/api/operations/kanban/palette');
        const data = await res.json();
        if (data && data.columns) opsKanbanPalette = data.columns;
      } catch (e) {
        console.warn('[Kanban] Farbpalette konnte nicht geladen werden:', e);
      }
    }
    window.fetchOpsKanbanPalette = fetchOpsKanbanPalette;
    fetchOpsKanbanPalette();

    function opsHexToRgba(hex, alpha) {
      // Header-Farbe (Palette oder Posteo-Default) -> 10 %-Tönung für den Spaltenkörper.
      const h = String(hex || '').replace('#', '');
      const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
      const n = parseInt(full.slice(0, 6), 16);
      if (!isFinite(n)) return `rgba(128,128,128,${alpha})`;
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
    }
    // Autonomie-Freigabe: gibt eine blockierte Aufgabe frei und startet sie.
    async function approveKanbanTask(taskId) {
      try {
        if (typeof window.requirePasskeyForHitl === 'function') {
          const pk = await window.requirePasskeyForHitl('project_start', `Kanban-Freigabe ${taskId}`);
          if (!pk || !pk.verified) return;
        }
        const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(taskId)}/approve`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (typeof showNotification === 'function') showNotification('Freigabe', data.detail || 'Freigabe fehlgeschlagen', 'error');
          return;
        }
        if (typeof showNotification === 'function') showNotification('Freigabe', data.message || kanT('ui.operations_kanban.released_started', 'Freigegeben und gestartet.'), 'success');
        await loadOperationsData(false);
      } catch (e) {
        if (typeof showNotification === 'function') showNotification('Freigabe', kanT('ui.operations_kanban.release_network_error', 'Netzwerkfehler bei der Freigabe'), 'error');
      }
    }

    // Direkt-Start fuer To-Do / Ready Karten im Operations-Kanban (analog zum Dashboard)
    async function startKanbanTask(taskId) {
      try {
        const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(taskId)}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'in_progress' }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (typeof showNotification === 'function') showNotification('Kanban', data.detail || 'Start fehlgeschlagen', 'error');
          return;
        }
        if (typeof showNotification === 'function') showNotification('Kanban', 'Aufgabe gestartet.', 'success');
        await loadOperationsData(false);
      } catch (e) {
        if (typeof showNotification === 'function') showNotification('Kanban', 'Netzwerkfehler beim Starten', 'error');
      }
    }

    const KANBAN_FALLBACK_ASSIGNEES = [
      ['executive_decision_architect', 'CEO Robert'],
      ['senior_fullstack_engineer', 'Senior Fullstack Engineer'],
      ['system_architect_orchestrator', 'System Architect'],
      ['devops_cloud_sec_specialist', 'DevOps & Cloud Sec'],
      ['qa_test_engineer', 'QA & Test Engineer'],
      ['legal_counsel', 'Legal Counsel'],
      ['finance_lead', 'Finance Lead'],
      ['knowledge_librarian', 'Knowledge Librarian'],
      ['lead_enrichment_analyst', 'Lead Analyst'],
      ['bi_controller', 'BI Controller'],
      ['database_performance_tuner', 'DB Tuner'],
    ];

    function buildKanbanAssigneeOptions(selectedAssignee) {
      const sel = selectedAssignee || '';
      const defaultLabel = !sel ? '🤖 Auto (Orchestrator)' : 'Hermes Root (default)';
      const options = [['default', defaultLabel]];
      const seen = new Set(['default']);
      if (Array.isArray(window.hermesProfilesData) && window.hermesProfilesData.length > 0) {
        window.hermesProfilesData.forEach(p => {
          if (!p || !p.id || seen.has(p.id)) return;
          seen.add(p.id);
          const label = p.person_name ? `${p.person_name} (${p.name || p.id})` : (p.name || p.id);
          options.push([p.id, label]);
        });
      } else {
        KANBAN_FALLBACK_ASSIGNEES.forEach(([id, label]) => {
          if (!seen.has(id)) {
            seen.add(id);
            options.push([id, label]);
          }
        });
      }
      if (sel && !seen.has(sel)) {
        options.push([sel, sel]);
      }
      return options.map(([val, label]) => {
        const isSel = (val === 'default' && (!sel || sel === 'default')) || val === sel;
        return `<option value="${opsEscapeHtml(val)}" ${isSel ? 'selected' : ''}>${opsEscapeHtml(label)}</option>`;
      }).join('');
    }

    // Schnell-Zuweisung eines Profils direkt auf der Kanban-Karte & Detail-Modal
    async function quickAssignKanbanTask(taskId, assigneeId) {
      if (!assigneeId) return;
      try {
        const res = await fetch('/api/operations/kanban/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'assign', task_ids: [taskId], payload: { assignee: assigneeId } }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (typeof showNotification === 'function') showNotification('Zuweisung', data.detail || 'Profil-Zuweisung fehlgeschlagen', 'error');
          return;
        }
        if (typeof currentOpsDetailTaskId !== 'undefined' && currentOpsDetailTaskId === taskId) {
          currentOpsDetailTaskAssignee = assigneeId;
          const prof = Array.isArray(window.hermesProfilesData) ? window.hermesProfilesData.find(p => p.id === assigneeId) : null;
          const displayName = (prof && (prof.person_name || prof.name)) || assigneeId;
          const nameEl = document.getElementById('ops-detail-assignee-name');
          if (nameEl) nameEl.textContent = displayName;
          const selEl = document.getElementById('ops-detail-assignee-select');
          if (selEl) selEl.value = assigneeId;
          const avatarEl = document.getElementById('ops-detail-assignee-avatar');
          if (avatarEl && prof && prof.avatar) avatarEl.src = prof.avatar;
        }
        if (typeof showNotification === 'function') showNotification('Zuweisung', `Profil '${assigneeId}' zugewiesen.`, 'success');
        await loadOperationsData(false);
      } catch (e) {
        if (typeof showNotification === 'function') showNotification('Zuweisung', 'Netzwerkfehler bei Profil-Zuweisung', 'error');
      }
    }

    function renderOperationsKanban(data) {
      const container = document.getElementById('ops-kanban-columns-container');
      const badge = document.getElementById('ops-kanban-badge');
      if (!container) return;
      if (badge) badge.textContent = data.total_tasks || 0;
      opsKanbanWip = data.wip || {};
      populateOpsKanbanAssigneeFilter(data);

      const cols = data.columns || {};
      container.innerHTML = OPS_COLUMNS_CONFIG.map(col => {
        const group = OPS_COLUMN_GROUPS[col.id] || [col.id];
        const entries = [];
        group.forEach((s, si) => (cols[s] || []).forEach(t => {
          if (opsKanbanMatches(t)) entries.push({ t, si });
        }));
        const sortMode = opsKanbanFilters.sort;
        if (sortMode === 'prio') entries.sort((a, b) => ((b.t.priority || 0) - (a.t.priority || 0)) || (a.si - b.si));
        else if (sortMode === 'newest') entries.sort((a, b) => String(b.t.created_at || '').localeCompare(String(a.t.created_at || '')));
        else if (sortMode === 'title') entries.sort((a, b) => String(a.t.title || '').localeCompare(String(b.t.title || ''), 'de'));
        else entries.sort((a, b) => a.si - b.si);
        const tasks = entries.map(o => o.t);
        const wipLimit = (opsKanbanWip || {})[col.id] || 0;
        const wipOver = wipLimit > 0 && tasks.length > wipLimit;
        const countText = wipLimit > 0 ? `${tasks.length}/${wipLimit}` : String(tasks.length);
        const taskCards = tasks.map((t, idx) => {
          const priorityLabels = ['P3', 'P2', 'P1', 'P0'];
          const priorityColors = [
            'bg-slate-500/10 text-slate-400 border-slate-500/20',
            'bg-blue-500/10 text-blue-500 border-blue-500/20',
            'bg-amber-500/10 text-amber-500 border-amber-500/20',
            'bg-rose-500/10 text-rose-500 border-rose-500/20 font-bold'
          ];
          const prioIdx = Math.min(Math.max(t.priority || 0, 0), 3);
          const prioClass = priorityColors[prioIdx];
          const prioText = priorityLabels[prioIdx];

                    let avatar = t.assignee_avatar || '/static/avatars/avatar_001.jpg';
          let assigneeName = t.assignee_name || t.assignee || t.agent_name || 'Auto-Dispatch';
          if (typeof opsOrgData !== 'undefined' && opsOrgData && opsOrgData.nodes) {
            const node = opsOrgData.nodes.find(n => n.id === t.agent_id || n.id === t.agent_name || n.person_name === t.agent_name);
            if (node && node.avatar) avatar = node.avatar;
            if (node && node.person_name) assigneeName = node.person_name;
          }
          const modelBadge = t.model_override ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-mono bg-slate-500/10 text-slate-400 border border-slate-500/20 truncate max-w-[110px]">${t.model_override.split('/').pop()}</span>` : '';
          const badgeInfo = OPS_STATUS_BADGES[t.status];
          const statusBadge = badgeInfo ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold border ${badgeInfo.cls}">${badgeInfo.text}</span>` : '';
          const todayStr = new Date().toISOString().slice(0, 10);
          const isOverdue = !!(t.due_date && t.due_date < todayStr && t.status !== 'done');
          const dueBadge = t.due_date
            ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold border ${isOverdue ? 'bg-red-500/15 text-red-500 border-red-500/40' : 'bg-amber-500/10 text-amber-600 border-amber-500/30'}" title="${kanT('ui.operations_kanban.due_until', 'Fällig bis')} ${t.due_date}${isOverdue ? kanT('ui.operations_kanban.overdue', ' — ÜBERFÄLLIG') : ''}">📅 ${t.due_date.slice(5)}</span>`
            : '';
          const countParts = [];
          if (t.comment_count > 0) countParts.push(`💬${t.comment_count}`);
          if (t.subtask_count > 0) countParts.push(`↳${t.subtask_count}`);
          if (t.parent_count > 0) countParts.push(`⛓${t.parent_count}`);
          // User-Wunsch 11.10.: Ergebnis-Fortschritt direkt auf der Card sichtbar
          if (t.result && String(t.result).trim().length > 0) countParts.push(`📄`);
          const countBadge = countParts.length
            ? `<span class="px-1 py-0.5 rounded text-[9px] font-bold border bg-slate-500/10 text-slate-500 border-slate-500/30" title="${kanT('ui.operations_kanban.card_meta_title', 'Kommentare / Subtasks / Abhängigkeiten')}">${countParts.join(' ')}</span>`
            : '';
          const tagPills = ((t.tags || []).slice(0, 3).map(tg =>
              `<span class="px-1 py-0.5 rounded text-[9px] font-bold border bg-indigo-500/10 text-indigo-500 border-indigo-500/30 shrink-0">#${opsEscapeHtml(tg)}</span>`).join(''))
            + ((t.tags || []).length > 3 ? `<span class="text-[9px] text-muted-custom shrink-0">+${t.tags.length - 3}</span>` : '');

          const decOpen = !!(t.decision && ((t.decision.status || 'offen') === 'offen'));
          const decTypName = { delegation_review: kanT('ui.operations_kanban.check_delegation', 'Delegation prüfen'), synthesis_freigabe: 'Synthese freigeben',
                               mission_freigabe: 'Mission freigeben', permission_gate: 'Rechte freigeben' };
          const decTyp = decOpen ? (decTypName[t.decision.typ] || 'Entscheidung') : '';
          const projektName = t.obsidian ? String(t.obsidian).split('/').filter(Boolean).pop() : '';
          const soulMode = t.soul_mode || '';
          const soulIcon = soulMode === 'full' ? 'flame' : (soulMode === 'pro' ? 'target' : (soulMode === 'compact' ? 'zap' : ''));
          const soulColor = soulMode === 'full' ? 'text-amber-600 border-amber-500/30 bg-amber-500/10' : (soulMode === 'pro' ? 'text-sky-600 border-sky-500/30 bg-sky-500/10' : 'text-emerald-600 border-emerald-500/30 bg-emerald-500/10');
          const soulBadge = soulIcon
            ? `<span class="inline-flex items-center justify-center px-1 py-0.5 rounded border ${soulColor} shrink-0" title="SOUL: ${opsEscapeHtml(soulMode)}"><i data-lucide="${soulIcon}" class="w-2.5 h-2.5"></i></span>`
            : '';
          const reas = t.reasoning_effort || '';
          const reasMap = { off: '0', minimal: 'Min', low: 'L', medium: 'M', high: 'H', max: 'Max' };
          const reasBadge = reas
            ? `<span class="inline-flex items-center gap-0.5 px-1 py-0.5 rounded border border-purple-500/30 bg-purple-500/10 text-purple-600 dark:text-purple-400 text-[8.5px] font-mono font-bold shrink-0" title="Reasoning: ${opsEscapeHtml(reas)}"><i data-lucide="brain" class="w-2.5 h-2.5"></i>${reasMap[reas] || reas}</span>`
            : '';
          const hitlBadge = t.require_hitl
            ? `<span class="inline-flex items-center justify-center px-1 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-amber-600 shrink-0" title="HITL-Freigabe-Gate aktiv"><i data-lucide="shield-alert" class="w-2.5 h-2.5"></i></span>`
            : '';
          const tokenBadge = (t.tokens || t.cost)
            ? `<span class="px-1.5 py-0.2 rounded text-[9px] font-mono font-bold border bg-indigo-500/10 text-indigo-500 border-indigo-500/30" title="Token & Kosten">🪙 ${t.tokens ? (typeof t.tokens === 'number' && t.tokens >= 1000 ? (t.tokens / 1000).toFixed(1) + 'k' : t.tokens) + ' Tok' : ''}${t.tokens && t.cost !== undefined ? ' · ' : ''}${t.cost !== undefined && t.cost !== null ? '$' + Number(t.cost).toFixed(2) : ''}</span>`
            : `${soulBadge}${reasBadge}${hitlBadge}`;
          let qrBadge = '';
          if (t.quality_review) {
            const isAppr = t.quality_review.status === 'approved';
            qrBadge = `<span class="px-1.5 py-0.2 rounded text-[9px] font-bold border ${isAppr ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30' : 'bg-amber-500/15 text-amber-600 border-amber-500/40'} shrink-0" title="4-Augen-Review: ${isAppr ? 'Freigegeben' : 'Nachbesserung'} (${t.quality_review.score || 80}%)">${isAppr ? '✓ 4-Augen' : '⚠ 4-Augen'}</span>`;
          }
          const isSelected = selectedOpsTaskIds && selectedOpsTaskIds.has(t.id);
          
          // Nummerierung (Laufende Nummer / ID)
          const numDisplay = t.task_num ? `#${t.task_num}` : `#${t.id}`;
          const numBadge = `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30 shrink-0" title="${kanT('ui.operations_kanban.task_number_title', 'Aufgabe {num} ({id})', { num: numDisplay, id: t.id })}">${numDisplay}</span>`;

          // Erstellungsdatum & Uhrzeit
          let cardDateStr = '';
          let cardDateFull = '';
          if (t.created_at) {
            try {
              let d;
              const raw = t.created_at;
              if (typeof raw === 'number' || (!isNaN(raw) && !isNaN(parseFloat(raw)) && String(raw).trim().length <= 11 && !String(raw).includes('-'))) {
                d = new Date(parseFloat(raw) * 1000);
              } else {
                d = new Date(raw);
              }
              if (!isNaN(d.getTime())) {
                const day = String(d.getDate()).padStart(2, '0');
                const month = String(d.getMonth() + 1).padStart(2, '0');
                const hours = String(d.getHours()).padStart(2, '0');
                const mins = String(d.getMinutes()).padStart(2, '0');
                cardDateStr = `${day}.${month}. ${hours}:${mins}`;
                cardDateFull = `${day}.${month}.${d.getFullYear()} ${hours}:${mins} Uhr`;
              }
            } catch (e) {}
          }
          const dateBadge = cardDateStr
            ? `<span class="px-1.5 py-0.5 rounded text-[9px] font-mono text-muted-custom bg-[var(--secondary)]/70 border border-[var(--border)] shrink-0" title="${kanT('ui.operations_kanban.created_at', 'Erstellt am')} ${cardDateFull}">🕒 ${cardDateStr}</span>`
            : '';

          const checkboxHtml = `
            <button type="button" 
                    onclick="event.stopPropagation(); toggleOpsTaskSelection('${t.id}');" 
                    class="kanban-card-checkbox w-4 h-4 rounded border ${isSelected ? 'bg-indigo-600 border-indigo-600 text-white shadow-2xs' : 'border-[var(--border)] bg-[var(--background)] hover:border-indigo-400 opacity-70 group-hover:opacity-100'} flex items-center justify-center transition-all cursor-pointer shrink-0" 
                    style="border-radius: 4px;"
                    title="${kanT('ui.operations_kanban.mark_task_hint', 'Aufgabe markieren (Strg+Klick)')}">
              ${isSelected ? '<svg class="w-2.5 h-2.5 stroke-current stroke-3 fill-none" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>' : ''}
            </button>
          `;
          return `
              <div draggable="true" 
                   data-task-id="${t.id}"
                   ondragstart="onKanbanDragStart(event, '${t.id}')"
                   onclick="handleOpsKanbanCardClick(event, '${t.id}')"
                   class="group rounded-xl border ${isSelected ? 'ring-2 ring-indigo-500 border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/30' : (decOpen ? 'border-[#e8c37a]' : 'border-[var(--border)]')} bg-[var(--card)] hover:border-indigo-500/40 hover:shadow-md transition-all duration-150 cursor-pointer overflow-hidden relative select-none">
                ${decOpen ? `<div class="flex items-center justify-between gap-1 px-3 py-1.5 bg-[#fdf3e2] border-b border-[#e8c37a]">
                  <span class="text-[9.5px] font-bold uppercase tracking-wider text-[#8a5d10] truncate">⏳ Offene Entscheidung · ${opsEscapeHtml(decTyp)}</span>
                  <span class="px-1.5 py-0.2 rounded border ${prioClass} text-[9px] shrink-0">${prioText}</span>
                </div>` : ''}
                <div class="p-3 space-y-2">
                  <div class="flex items-start justify-between gap-2">
                    <h4 class="text-xs font-semibold text-primary-custom leading-snug line-clamp-2 flex-1 min-w-0">${opsEscapeHtml(t.title)}</h4>
                    ${checkboxHtml}
                  </div>
                  <div class="flex items-center justify-between flex-wrap gap-1 text-[10px] font-mono">
                    <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
                      ${numBadge}
                      <span class="text-[9.5px] font-mono text-muted-custom opacity-75 shrink-0 select-all" title="System-ID">${opsEscapeHtml(t.id)}</span>
                    </div>
                    <div class="flex items-center gap-1 shrink-0">
                      ${dateBadge}
                      ${countBadge}
                      ${decOpen ? '' : `<span class="px-1.5 py-0.2 rounded border ${prioClass}">${prioText}</span>`}
                    </div>
                  </div>
                  ${(statusBadge || qrBadge || dueBadge || modelBadge || tokenBadge) ? `
                  <div class="flex items-center gap-1 min-w-0 flex-wrap text-[10px] font-mono">
                    ${statusBadge}${qrBadge}${dueBadge}${modelBadge}${tokenBadge}
                  </div>` : ''}
                ${t.body ? `<p class="text-[11px] text-muted-custom line-clamp-2 leading-tight">${opsEscapeHtml(t.body)}</p>` : ''}
                ${projektName ? `<div class="inline-block max-w-full truncate px-1.5 py-0.5 rounded text-[9px] font-mono text-muted-custom bg-[var(--secondary)] border border-[var(--border)]" title="${opsEscapeHtml(t.obsidian)}">📁 ${opsEscapeHtml(projektName)}</div>` : ''}
                ${(t.block_kind === 'approval' || (t.block_kind && String(t.block_kind).endsWith('_hitl'))) ? `<button type="button" onclick="event.stopPropagation(); approveKanbanTask('${t.id}')"
                  class="w-full mt-1 px-2 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-white text-[10px] font-bold transition cursor-pointer"
                  title="${kanT('ui.operations_kanban.autonomy_release_start', 'Autonomie-Freigabe erteilen und Aufgabe starten')}">🔓 Freigeben &amp; starten</button>` : ''}
                ${(['todo', 'ready', 'triage', 'scheduled', 'blocked'].includes(String(t.status || '').toLowerCase()) && t.block_kind !== 'approval') ? `<div class="mt-1 flex items-center gap-1.5">
                  ${String(t.status || '').toLowerCase() !== 'blocked' ? `<button type="button" onclick="event.stopPropagation(); startKanbanTask('${t.id}')"
                    class="flex-1 px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-[10px] font-bold transition cursor-pointer"
                    title="Aufgabe direkt aus dem Kanban starten">▶ Starten</button>` : ''}
                  <select onclick="event.stopPropagation()" onchange="event.stopPropagation(); quickAssignKanbanTask('${t.id}', this.value)"
                    class="flex-1 px-1.5 py-1 rounded-lg border ${!t.assignee ? 'border-amber-500/60' : 'border-[var(--border)]'} bg-[var(--secondary)] text-[10px] text-[var(--foreground)] cursor-pointer"
                    title="Profil zuweisen oder ändern (leer = Orchestrator übernimmt automatisch)">
                    ${buildKanbanAssigneeOptions(t.assignee)}
                  </select>
                </div>` : ''}
                <div class="pt-1 flex items-center justify-between border-t border-[var(--border)]/50 text-[10px]">
                  <div class="flex items-center gap-1.5 min-w-0">
                    <img src="${avatar}" class="w-7 h-7 rounded-full object-cover shrink-0 border border-[var(--border)]" style="width:28px;height:28px;min-width:28px;max-width:28px;min-height:28px;max-height:28px;" />
                    <span class="truncate text-muted-custom font-medium">${opsEscapeHtml(assigneeName)}</span>
                  </div>
                  ${tagPills}
                  <i data-lucide="chevron-right" class="w-3.5 h-3.5 text-muted-custom/40 group-hover:text-indigo-500 transition-colors"></i>
                </div>
              </div>
            </div>
          `;
        }).join('');

        const colHeaderColor = ((opsKanbanPalette && opsKanbanPalette[col.id] && opsKanbanPalette[col.id].header) || col.headerColor);
        const colTextColor = ((opsKanbanPalette && opsKanbanPalette[col.id] && opsKanbanPalette[col.id].text) || col.headerTextColor);
        const colBg10 = opsHexToRgba(colHeaderColor, 0.10);

        return `
          <div class="flex-1 min-w-[180px] max-w-[340px] flex flex-col h-full rounded-xl sm:rounded-2xl border overflow-hidden shadow-2xs ops-col-${col.id} os-kanban-col" style="background-color: var(--kanban-${col.id}-bg, ${colBg10}) !important; border: var(--kanban-col-border-width, 1px) solid var(--kanban-${col.id}-border, ${colHeaderColor}) !important;">
            <!-- Header (User-Design 10.10.2026): Palette aus Einstellungen, sonst Posteo-Default) -->
            <div class="px-2.5 py-1.5 min-h-[40px] flex items-center justify-between border-b shrink-0" style="background-color: var(--kanban-${col.id}-header, ${colHeaderColor}) !important; color: var(--kanban-${col.id}-text, ${colTextColor}) !important; border-color: var(--kanban-${col.id}-border, ${colHeaderColor}) !important;">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="w-2 h-2 rounded-full ${col.bg} border ${col.border} shrink-0"></span>
                <span class="text-[11px] font-bold font-mono uppercase tracking-tight truncate" style="color: var(--kanban-${col.id}-text, ${colTextColor}) !important;">${kanT(OPS_COLUMN_LABEL_KEYS[col.id], col.label)}</span>
                <span class="px-1.5 py-0.2 rounded-full text-[9.5px] font-mono font-bold bg-[var(--card)] text-muted-custom border border-[var(--border)] shrink-0" ${wipOver ? 'style="color:#C15C53;border-color:#C15C53;" title="' + kanT('ui.operations_kanban.wip_limit_exceeded', 'WIP-Limit überschritten!') + '"' : (wipLimit > 0 ? `title="WIP-Limit: ${wipLimit}"` : '')}>${countText}</span>
              </div>
              <button onclick="openNewTaskModal('${col.id}')" class="p-1 rounded-lg hover:bg-[var(--card)] text-muted-custom hover:text-indigo-500 transition cursor-pointer shrink-0" title="${kanT('ui.operations_kanban.add_task_here', 'Aufgabe hier hinzufügen')}">
                <i data-lucide="plus" class="w-3.5 h-3.5"></i>
              </button>
            </div>
            <!-- Drop-Zone / Tasks List -->
            <div ondragover="onKanbanDragOver(event)" 
                 ondrop="onKanbanDrop(event, '${col.id}')" 
                 class="flex-1 p-2 overflow-y-auto space-y-2 min-h-[150px] transition-colors bg-transparent"
                 style="background-color: transparent !important;">
              ${tasks.length > 0 ? taskCards : `
                <div class="h-32 border-2 border-dashed border-[var(--border)]/60 rounded-xl flex flex-col items-center justify-center text-center p-3 text-muted-custom/60 pointer-events-none">
                  <i data-lucide="${col.icon}" class="w-5 h-5 mb-1 opacity-40"></i>
                  <span class="text-[11px] font-mono">${kanT('ui.operations_kanban.no_tasks', 'Keine Aufgaben')}</span>
                </div>
              `}
            </div>
          </div>
        `;
      }).join('');
      if (window.lucide) lucide.createIcons();
    }

    function onKanbanDragStart(e, taskId) {
      e.dataTransfer.setData('text/plain', taskId);
      e.dataTransfer.effectAllowed = 'move';
    }

    function onKanbanDragOver(e) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
    }

    async function onKanbanDrop(e, targetColumn) {
      e.preventDefault();
      const taskId = e.dataTransfer.getData('text/plain');
      if (!taskId) return;
      try {
        const res = await fetch(`/api/operations/kanban/tasks/${taskId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: targetColumn })
        });
        if (res.ok) {
          if (typeof showArchonToast === 'function') {
            showArchonToast(kanT('ui.operations_kanban.task_moved', "Task {id} nach '{column}' verschoben.", { id: taskId, column: targetColumn }), 'success');
          }
          await loadOperationsData();
        } else {
          const err = await res.json();
          alert(`${kanT('ui.operations_kanban.move_error_prefix', 'Fehler beim Verschieben:')} ${err.detail || 'Unbekannt'}`);
        }
      } catch (err) {
        console.error("Kanban Drop Error:", err);
      }
    }

    function renderOperationsOrgChart(orgData) {
      const container = document.getElementById('ops-org-chart-container');
      if (!container) return;

      const chairman = orgData.tier1_executive?.chairman;
      const orchestrator = orgData.tier1_executive?.orchestrator;

      const chairmanCard = chairman ? `
        <div class="w-84 p-4 rounded-2xl border-2 border-indigo-500/30 bg-[var(--card)] shadow-md flex items-center gap-3.5 relative overflow-hidden group">
          <div class="absolute -right-2 -top-2 w-16 h-16 bg-indigo-500/10 rounded-full blur-xl pointer-events-none"></div>
          <div class="relative shrink-0">
            <img src="${chairman.avatar}" class="w-13 h-13 rounded-2xl object-cover border border-indigo-500/30 shadow-xs" onerror="this.onerror=null; this.src='/static/avatars/avatar_001.jpg';" />
            <span class="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[var(--card)]"></span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-1">
              <span class="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-indigo-500/10 text-indigo-500 border border-indigo-500/20">TIER 1 · CHAIRMAN</span>
              <span class="text-[10px] font-mono text-muted-custom">${chairman.active_tasks || 0} Tasks</span>
            </div>
            <h3 class="text-sm font-bold text-primary-custom truncate mt-1">${opsEscapeHtml(chairman.name)}</h3>
            <p class="text-[11px] text-muted-custom truncate">${opsEscapeHtml(chairman.role)}</p>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-[9px] font-mono text-muted-custom truncate">${chairman.model ? chairman.model.split('/').pop() : 'OmniRoute'}</span>
              <button onclick="openNewTaskModal('todo', '${chairman.id}')" class="px-2 py-0.8 rounded text-[10px] bg-indigo-600 hover:bg-indigo-700 text-white font-medium transition cursor-pointer">
                Delegieren
              </button>
            </div>
          </div>
        </div>
      ` : '';

      const orchestratorCard = orchestrator ? `
        <div class="w-84 p-4 rounded-2xl border-2 border-blue-500/30 bg-[var(--card)] shadow-md flex items-center gap-3.5 relative overflow-hidden group">
          <div class="absolute -right-2 -top-2 w-16 h-16 bg-blue-500/10 rounded-full blur-xl pointer-events-none"></div>
          <div class="relative shrink-0">
            <img src="${orchestrator.avatar}" class="w-13 h-13 rounded-2xl object-cover border border-blue-500/30 shadow-xs" onerror="this.onerror=null; this.src='/static/avatars/avatar_001.jpg';" />
            <span class="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-[var(--card)]"></span>
          </div>
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-1">
              <span class="px-2 py-0.5 rounded text-[9px] font-mono font-bold bg-blue-500/10 text-blue-500 border border-blue-500/20">${kanT('ui.operations_kanban.tier1_cto', 'TIER 1 · CTO & DISPATCHER')}</span>
              <span class="text-[10px] font-mono text-muted-custom">${orchestrator.active_tasks || 0} Tasks</span>
            </div>
            <h3 class="text-sm font-bold text-primary-custom truncate mt-1">${opsEscapeHtml(orchestrator.name)}</h3>
            <p class="text-[11px] text-muted-custom truncate">${opsEscapeHtml(orchestrator.role)}</p>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-[9px] font-mono text-muted-custom truncate">${orchestrator.model ? orchestrator.model.split('/').pop() : 'OmniRoute'}</span>
              <button onclick="openNewTaskModal('todo', '${orchestrator.id}')" class="px-2 py-0.8 rounded text-[10px] bg-blue-600 hover:bg-blue-700 text-white font-medium transition cursor-pointer">
                Delegieren
              </button>
            </div>
          </div>
        </div>
      ` : '';

      const teamsHtml = (orgData.teams || []).map(team => {
        const lead = team.lead;
        const colorClasses = {
          indigo: 'border-indigo-500/30 bg-indigo-500/5 text-indigo-500',
          blue: 'border-blue-500/30 bg-blue-500/5 text-blue-500',
          amber: 'border-amber-500/30 bg-amber-500/5 text-amber-500',
          emerald: 'border-emerald-500/30 bg-emerald-500/5 text-emerald-500',
          purple: 'border-purple-500/30 bg-purple-500/5 text-purple-500',
          rose: 'border-rose-500/30 bg-rose-500/5 text-rose-500'
        }[team.color || 'indigo'] || 'border-indigo-500/30 bg-indigo-500/5 text-indigo-500';

        const membersList = (team.members || []).map(m => `
          <div class="p-2 rounded-xl border border-[var(--border)] bg-[var(--background)] hover:border-indigo-500/30 transition flex items-center justify-between gap-2 text-xs">
            <div class="flex items-center gap-2 min-w-0">
              <img src="${m.avatar}" class="w-6 h-6 rounded-full object-cover shrink-0 border border-[var(--border)]" onerror="this.onerror=null; this.src='/static/avatars/avatar_001.jpg';" />
              <div class="min-w-0 leading-tight">
                <div class="font-semibold text-primary-custom truncate text-[11px]">${opsEscapeHtml(m.name)}</div>
                <div class="text-[9.5px] text-muted-custom truncate">${opsEscapeHtml(m.role || m.category)}</div>
              </div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="px-1.5 py-0.2 rounded text-[9px] font-mono bg-slate-500/10 text-muted-custom">${m.active_tasks || 0}</span>
              <button onclick="openNewTaskModal('todo', '${m.id}', '${team.id}')" class="p-1 rounded hover:bg-[var(--secondary)] text-muted-custom hover:text-indigo-500 transition cursor-pointer" title="${kanT('ui.operations_kanban.assign_task_to', 'Aufgabe an {name} zuweisen', { name: opsEscapeHtml(m.name) })}">
                <i data-lucide="plus" class="w-3 h-3"></i>
              </button>
            </div>
          </div>
        `).join('');

        return `
          <div class="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xs flex flex-col space-y-3.5">
            <!-- Team Header -->
            <div class="flex items-center justify-between border-b border-[var(--border)] pb-2.5">
              <div>
                <span class="px-2 py-0.5 rounded text-[9.5px] font-mono font-bold border uppercase tracking-wider ${colorClasses}">
                  ${team.name}
                </span>
                <span class="text-[10px] font-mono text-muted-custom ml-2">${team.member_count} ${kanT('ui.operations_kanban.agents', 'Agenten')}</span>
              </div>
            </div>

            <!-- Team Lead Card -->
            ${lead ? `
              <div class="p-3 rounded-xl border-2 border-dashed ${colorClasses} flex items-center justify-between gap-2.5">
                <div class="flex items-center gap-2.5 min-w-0">
                  <div class="relative shrink-0">
                    <img src="${lead.avatar}" class="w-9 h-9 rounded-xl object-cover border border-[var(--border)]" onerror="this.onerror=null; this.src='/static/avatars/avatar_001.jpg';" />
                    <span class="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-white dark:border-black"></span>
                  </div>
                  <div class="min-w-0 leading-tight">
                    <div class="text-[9px] font-mono uppercase font-bold text-muted-custom">Department Lead</div>
                    <div class="text-xs font-bold text-primary-custom truncate">${opsEscapeHtml(lead.name)}</div>
                    <div class="text-[10px] text-muted-custom truncate">${opsEscapeHtml(lead.role)}</div>
                  </div>
                </div>
                <button onclick="openNewTaskModal('todo', '${lead.id}', '${team.id}')" class="px-2 py-1 rounded-lg bg-[var(--secondary)] hover:bg-indigo-600 hover:text-white text-muted-custom text-[10px] font-mono transition cursor-pointer shrink-0">
                  Zuweisen
                </button>
              </div>
            ` : ''}

            <!-- Specialists Grid -->
            <div class="space-y-1.5 flex-1 overflow-y-auto max-h-48 pr-1">
              ${membersList}
            </div>
          </div>
        `;
      }).join('');

      container.innerHTML = `
        <!-- TIER 1: BOARDROOM APEX -->
        <div class="flex flex-col items-center justify-center space-y-4">
          <div class="text-center">
            <span class="text-[10px] font-mono uppercase tracking-widest text-muted-custom font-bold">Organisationsstruktur & Hierarchie</span>
            <h2 class="text-base font-bold text-primary-custom font-mono">${kanT('ui.operations_kanban.tier1_board', 'Tier 1: Executive Board & Architektur-Apex')}</h2>
          </div>
          <div class="flex flex-wrap items-center justify-center gap-6">
            ${chairmanCard}
            ${orchestratorCard}
          </div>
          <div class="w-0.5 h-8 bg-indigo-500/30"></div>
        </div>

        <!-- TIER 2 & 3: 6 DEPARTMENTS & SPECIALISTS -->
        <div class="space-y-3">
          <div class="flex items-center justify-between border-b border-[var(--border)] pb-2">
            <h3 class="text-xs font-bold uppercase tracking-wider text-muted-custom font-mono">${kanT('ui.operations_kanban.tier23_departments', 'Tier 2 & 3: Fachabteilungen & Spezialisten')}</h3>
            <span class="text-[10px] font-mono text-muted-custom">${orgData.total_agents || 0} ${kanT('ui.operations_kanban.cadre_registered', 'Agenten im Kader registriert')}</span>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            ${teamsHtml}
          </div>
        </div>
      `;
      if (window.lucide) lucide.createIcons();
    }

    function renderOperationsCommFeed(commData, filterAgentId) {
      const messagesContainer = document.getElementById('ops-comm-messages');
      const channelsContainer = document.getElementById('ops-comm-channels');
      const feedBadge = document.getElementById('ops-comm-badge');
      if (!messagesContainer || !channelsContainer) return;

      const rawItems = commData.feed || [];
      if (feedBadge) feedBadge.title = `${rawItems.length} Events`;

      const items = filterAgentId ? rawItems.filter(i => i.author_id === filterAgentId || i.target_id === filterAgentId) : rawItems;

      // Populate sender dropdown if empty
      const senderSelect = document.getElementById('ops-comm-sender');
      if (senderSelect && senderSelect.options.length <= 2 && typeof opsOrgData !== 'undefined' && opsOrgData && opsOrgData.teams) {
        const curVal = senderSelect.value;
        const seen = new Set(['commander', 'system_dispatcher']);
        opsOrgData.teams.forEach(t => {
          (t.agents || []).forEach(a => {
            if (!seen.has(a.id)) {
              seen.add(a.id);
              const opt = document.createElement('option');
              opt.value = a.id;
              opt.textContent = `🤖 ${a.name || a.id}`;
              senderSelect.appendChild(opt);
            }
          });
        });
        if (curVal) senderSelect.value = curVal;
      }

      const agentsSet = new Map();
      rawItems.forEach(i => {
        if (i.author_id && !agentsSet.has(i.author_id)) {
          agentsSet.set(i.author_id, { id: i.author_id, name: i.author_name, avatar: i.author_avatar });
        }
      });

      channelsContainer.innerHTML = `
        <button onclick="filterOperationsComm(null)" class="w-full px-3 py-2 rounded-xl text-left text-xs font-mono transition cursor-pointer flex items-center justify-between ${!filterAgentId ? 'bg-indigo-600 text-white font-bold' : 'hover:bg-[var(--secondary)] text-muted-custom hover:text-primary-custom'}">
          <div class="flex items-center gap-2">
            <i data-lucide="radio" class="w-3.5 h-3.5"></i>
            <span>${kanT('ui.operations_kanban.all_channels', 'Alle Funkkanäle')}</span>
          </div>
          <span class="text-[10px] opacity-80">${rawItems.length}</span>
        </button>
        <div class="pt-2 pb-1 px-1">
          <span class="text-[9.5px] font-mono uppercase font-bold text-muted-custom/70">Aktive Funk-Teilnehmer</span>
        </div>
        ${Array.from(agentsSet.values()).map(a => `
          <button onclick="filterOperationsComm('${a.id}')" class="w-full px-2.5 py-1.5 rounded-lg text-left text-xs transition cursor-pointer flex items-center justify-between ${filterAgentId === a.id ? 'bg-indigo-600 text-white font-bold' : 'hover:bg-[var(--secondary)] text-muted-custom hover:text-primary-custom'}">
            <div class="flex items-center gap-2 min-w-0">
              <img src="${a.avatar || '/static/avatars/avatar_001.jpg'}" class="w-5 h-5 rounded-full object-cover shrink-0 border border-white/20" />
              <span class="truncate text-[11px]">${opsEscapeHtml(a.name)}</span>
            </div>
            <i data-lucide="chevron-right" class="w-3 h-3 opacity-60"></i>
          </button>
        `).join('')}
      `;

      if (items.length === 0) {
        messagesContainer.innerHTML = `
          <div class="h-64 flex flex-col items-center justify-center text-center p-6 text-muted-custom">
            <i data-lucide="message-square-off" class="w-8 h-8 mb-2 opacity-40"></i>
            <span class="text-xs font-mono">${kanT('ui.operations_kanban.no_internal_messages', 'Keine internen Nachrichten für diesen Filter gefunden.')}</span>
          </div>
        `;
      } else {
        messagesContainer.innerHTML = items.map(item => {
          const isEvent = item.type === 'event_handoff';
          const avatar = opsEscapeHtml(item.author_avatar || '/static/avatars/avatar_001.jpg');
          const safeTaskId = item.task_id ? opsEscapeHtml(String(item.task_id)) : '';
          const timeStr = item.timestamp ? opsEscapeHtml(new Date(item.timestamp).toLocaleTimeString(kanLocale(), { hour: '2-digit', minute: '2-digit', second: '2-digit' })) : '';
          const taskBadge = safeTaskId ? `
            <button onclick="openTaskDetailModal('${safeTaskId}')" class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-indigo-500/10 text-indigo-500 border border-indigo-500/20 hover:bg-indigo-500/20 transition cursor-pointer">
              Task: ${safeTaskId}
            </button>
          ` : '';

          if (isEvent) {
            return `
              <div class="p-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 space-y-1.5">
                <div class="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <div class="flex items-center gap-1.5">
                    <span class="px-1.5 py-0.2 rounded font-bold bg-indigo-500/20 text-indigo-400">DISPATCHER EVENT</span>
                    <span class="text-muted-custom">${timeStr}</span>
                  </div>
                  ${taskBadge}
                </div>
                <p class="text-xs text-primary-custom font-sans leading-relaxed">${opsEscapeHtml(item.message)}</p>
              </div>
            `;
          }

          return `
            <div class="p-3.5 rounded-2xl border border-[var(--border)] bg-[var(--card)] space-y-2 shadow-2xs">
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-2 min-w-0">
                  <img src="${avatar}" class="w-6 h-6 rounded-full object-cover shrink-0 border border-[var(--border)]" />
                  <span class="text-xs font-bold text-primary-custom truncate">${opsEscapeHtml(item.author_name)}</span>
                  <span class="text-[10px] font-mono text-muted-custom">${timeStr}</span>
                </div>
                ${taskBadge}
              </div>
              <p class="text-xs text-primary-custom font-sans leading-relaxed pl-8">${opsEscapeHtml(item.message)}</p>
            </div>
          `;
        }).join('');
      }
      if (window.lucide) lucide.createIcons();
    }

    function filterOperationsComm(filterId) {
      activeCommFilter = filterId;
      const titleEl = document.getElementById('ops-comm-active-title');
      if (titleEl) {
        titleEl.textContent = filterId ? `📡 Funkverkehr gefiltert: ${filterId}` : kanT('ui.operations_kanban.radio_total', '📡 Gesamt-Funkverkehr aller Agenten');
      }
      if (opsCommData) {
        renderOperationsCommFeed(opsCommData, activeCommFilter);
      }
    }

    async function sendOperationsBroadcast() {
      const input = document.getElementById('ops-comm-input');
      const senderSel = document.getElementById('ops-comm-sender');
      if (!input) return;
      const msg = input.value.trim();
      if (!msg) return;
      const author = senderSel ? senderSel.value : 'commander';
      try {
        const res = await fetch('/api/operations/comm-feed/broadcast', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ author: author, message: msg })
        });
        if (res.ok) {
          input.value = '';
          const commRes = await fetch('/api/operations/comm-feed');
          if (commRes.ok) {
            opsCommData = await commRes.json();
            renderOperationsCommFeed(opsCommData, activeCommFilter);
          }
        }
      } catch (err) {
        console.error("Fehler beim Senden des Funkspruchs:", err);
      }
    }
    window.sendOperationsBroadcast = sendOperationsBroadcast;

    async function populateOpsTaskModelDropdown(preferredModel) {
      const select = document.getElementById('ops-task-model');
      if (!select) return;
      const currentVal = preferredModel || select.value || '';
      try {
        let models = [];
        if (typeof window.loadLlmModelsForProvider === 'function') {
          models = await window.loadLlmModelsForProvider('openrouter');
        } else {
          const res = await fetch('/api/llm-providers/models?provider=openrouter');
          if (res.ok) {
            const d = await res.json();
            models = d.models || [];
          }
        }
        select.innerHTML = '<option value="">' + kanT('ui.operations_kanban.omniroute_default', 'OmniRoute Default (Auto)') + '</option>';
        if (Array.isArray(models) && models.length > 0) {
          models.forEach(m => {
            const opt = document.createElement('option');
            opt.value = m;
            opt.textContent = m;
            if (m === currentVal) opt.selected = true;
            select.appendChild(opt);
          });
        }
      } catch (err) {
        console.warn('[OpsTask] Modelle konnten nicht dynamisch geladen werden:', err);
      }
    }
    window.populateOpsTaskModelDropdown = populateOpsTaskModelDropdown;

    function onOpsTaskAssigneeChanged(assigneeId) {
      if (!assigneeId) return;
      let agentModel = '';
      if (Array.isArray(window.hermesProfilesData)) {
        const prof = window.hermesProfilesData.find(p => p.id === assigneeId);
        if (prof && prof.model) agentModel = prof.model;
      }
      if (!agentModel && typeof opsOrgData !== 'undefined' && opsOrgData && opsOrgData.teams) {
        for (const t of opsOrgData.teams) {
          if (t.lead && t.lead.id === assigneeId && t.lead.model) {
            agentModel = t.lead.model;
            break;
          }
          const m = (t.members || []).find(mem => mem.id === assigneeId);
          if (m && m.model) {
            agentModel = m.model;
            break;
          }
        }
      }
      if (agentModel) {
        const modelSelect = document.getElementById('ops-task-model');
        if (modelSelect) {
          let found = false;
          for (let i = 0; i < modelSelect.options.length; i++) {
            if (modelSelect.options[i].value === agentModel) {
              modelSelect.selectedIndex = i;
              found = true;
              break;
            }
          }
          if (!found) {
            const opt = document.createElement('option');
            opt.value = agentModel;
            opt.textContent = kanT('ui.operations_kanban.model_agent_default', '{model} (Agenten-Standard)', { model: agentModel });
            opt.selected = true;
            modelSelect.appendChild(opt);
          }
        }
      }
    }
    window.onOpsTaskAssigneeChanged = onOpsTaskAssigneeChanged;

    let opsTaskTrusted = false;
    function toggleOpsTaskTrust() {
      opsTaskTrusted = !opsTaskTrusted;
      const btn = document.getElementById('ops-task-trust-btn');
      const dot = document.getElementById('ops-task-trust-dot');
      if (btn) {
        btn.className = opsTaskTrusted
          ? 'px-2 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer select-none shadow-2xs'
          : 'px-2 py-1 rounded-lg border border-zinc-500/20 bg-zinc-500/10 text-zinc-500 dark:text-zinc-300 font-mono text-[11px] font-bold flex items-center gap-1.5 transition cursor-pointer select-none hover:border-zinc-400 shadow-2xs';
      }
      if (dot) dot.className = opsTaskTrusted ? 'w-1.5 h-1.5 rounded-full bg-emerald-500' : 'w-1.5 h-1.5 rounded-full bg-zinc-400';
    }
    window.toggleOpsTaskTrust = toggleOpsTaskTrust;

    function setOpsTaskSoulMode(mode) {
      const m = ['compact', 'pro', 'full'].includes(mode) ? mode : 'compact';
      const hidden = document.getElementById('ops-task-soul-mode');
      if (hidden) hidden.value = m;
      const styles = {
        compact: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 cursor-pointer whitespace-nowrap',
        pro: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-sky-500/15 text-sky-600 dark:text-sky-400 border border-sky-500/30 cursor-pointer whitespace-nowrap',
        full: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-bold transition-all bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 cursor-pointer whitespace-nowrap',
        inactive: 'inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition-all cursor-pointer whitespace-nowrap'
      };
      ['compact', 'pro', 'full'].forEach(k => {
        const b = document.getElementById(`ops-task-soul-btn-${k}`);
        if (b) b.className = (k === m) ? styles[k] : styles.inactive;
      });
    }
    window.setOpsTaskSoulMode = setOpsTaskSoulMode;

    function populateOpsTaskDependsDropdown() {
      const sel = document.getElementById('ops-task-depends-on');
      if (!sel) return;
      const firstOpt = sel.options[0] ? sel.options[0].outerHTML : '<option value="">(Keine Abhängigkeit)</option>';
      const items = [];
      if (typeof opsKanbanData !== 'undefined' && opsKanbanData && opsKanbanData.columns) {
        Object.values(opsKanbanData.columns).forEach(arr => {
          (arr || []).forEach(t => {
            if (t && t.id && t.status !== 'archived') items.push(t);
          });
        });
      }
      sel.innerHTML = firstOpt + items.map(t => `<option value="${opsEscapeHtml(t.id)}">[${opsEscapeHtml(t.id)}] ${opsEscapeHtml((t.title || '').slice(0, 50))}</option>`).join('');
    }

    function getOpsTaskPresets() {
      try {
        const raw = localStorage.getItem('archon_task_presets_v1');
        const arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr : [];
      } catch (e) {
        return [];
      }
    }

    let cachedSystemPlaybooks = null;
    async function fetchSystemPlaybooksForPresets() {
      if (Array.isArray(cachedSystemPlaybooks)) return cachedSystemPlaybooks;
      try {
        const res = await fetch('/api/v1/playbooks?active_only=true');
        if (res.ok) {
          const data = await res.json();
          cachedSystemPlaybooks = Array.isArray(data.playbooks) ? data.playbooks : [];
          return cachedSystemPlaybooks;
        }
      } catch (e) {}
      cachedSystemPlaybooks = [];
      return [];
    }

    async function refreshOpsTaskPresetDropdown(selectedName) {
      const sel = document.getElementById('ops-task-preset-select');
      if (!sel) return;
      const firstOpt = sel.options[0] ? sel.options[0].outerHTML : '<option value="">Preset wählen...</option>';
      const presets = getOpsTaskPresets();
      const playbooks = await fetchSystemPlaybooksForPresets();

      let html = firstOpt;
      if (presets.length) {
        html += `<optgroup label="Eigene Task-Presets">` +
          presets.map(p => `<option value="user:${opsEscapeHtml(p.name)}">${opsEscapeHtml(p.name)}</option>`).join('') +
          `</optgroup>`;
      }
      if (playbooks.length) {
        html += `<optgroup label="System-Vorlagen (Playbooks)">` +
          playbooks.map(pb => `<option value="pb:${opsEscapeHtml(pb.id)}">${opsEscapeHtml(pb.title)} (${opsEscapeHtml(pb.category || 'Workflow')})</option>`).join('') +
          `</optgroup>`;
      }
      sel.innerHTML = html;
      if (selectedName) {
        sel.value = selectedName.startsWith('user:') || selectedName.startsWith('pb:') ? selectedName : `user:${selectedName}`;
      }
    }

    function saveOpsTaskPreset() {
      const titleVal = document.getElementById('ops-task-title')?.value.trim() || '';
      const name = prompt('Name für dieses Task-Preset:', titleVal || 'Mein Task-Preset');
      if (!name || !name.trim()) return;
      const cleanName = name.trim();
      const preset = {
        name: cleanName,
        title: titleVal,
        body: document.getElementById('ops-task-body')?.value || '',
        column: document.getElementById('ops-task-column')?.value || 'todo',
        priority: document.getElementById('ops-task-priority')?.value || '0',
        team_id: document.getElementById('ops-task-team')?.value || '',
        assignee: document.getElementById('ops-task-assignee')?.value || '',
        provider: document.getElementById('ops-task-provider')?.value || 'omniroute',
        model: document.getElementById('ops-task-model')?.value || '',
        reasoning: document.getElementById('ops-task-reasoning')?.value || '',
        soul_mode: document.getElementById('ops-task-soul-mode')?.value || 'compact',
        tool_preset: document.getElementById('ops-task-tool-preset')?.value || 'standard',
        token_budget: document.getElementById('ops-task-token-budget')?.value || '',
        cost_limit_usd: document.getElementById('ops-task-cost-limit')?.value || '',
        due_date: document.getElementById('ops-task-due')?.value || '',
        cron_schedule: document.getElementById('ops-task-cron')?.value || '',
        depends_on: document.getElementById('ops-task-depends-on')?.value || '',
        decompose: !!document.getElementById('ops-task-decompose')?.checked,
        require_hitl: !!document.getElementById('ops-task-require-hitl')?.checked,
        trusted_input: !!opsTaskTrusted
      };
      const list = getOpsTaskPresets().filter(p => p.name !== cleanName);
      list.unshift(preset);
      localStorage.setItem('archon_task_presets_v1', JSON.stringify(list));
      refreshOpsTaskPresetDropdown(cleanName);
      if (typeof showNotification === 'function') showNotification('Preset', `Preset '${cleanName}' gespeichert.`, 'success');
    }
    window.saveOpsTaskPreset = saveOpsTaskPreset;

    async function loadOpsTaskPreset() {
      const sel = document.getElementById('ops-task-preset-select');
      const rawVal = sel?.value;
      if (!rawVal) return;

      if (rawVal.startsWith('pb:')) {
        const pbId = rawVal.slice(3);
        const playbooks = await fetchSystemPlaybooksForPresets();
        const pb = playbooks.find(p => String(p.id) === pbId);
        if (!pb) return;
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = v; };
        setVal('ops-task-title', pb.title || '');
        const varsHint = Array.isArray(pb.variables) && pb.variables.length
          ? `Variablen: ${pb.variables.map(v => '{{' + v + '}}').join(', ')}\n\n`
          : '';
        const stepsText = Array.isArray(pb.steps) && pb.steps.length
          ? pb.steps.map((st, i) => `### Schritt ${st.order || (i + 1)}: ${st.title || ''} (Agent: ${st.agent_id || 'auto'})\n${st.prompt_template || ''}`).join('\n\n')
          : (pb.description || '');
        setVal('ops-task-body', varsHint + stepsText);
        if (Array.isArray(pb.steps) && pb.steps[0]?.agent_id) {
          setVal('ops-task-assignee', pb.steps[0].agent_id);
        }
        const decEl = document.getElementById('ops-task-decompose');
        if (decEl) decEl.checked = Array.isArray(pb.steps) && pb.steps.length > 1;
        if (typeof showNotification === 'function') showNotification('Vorlage', `Playbook '${pb.title}' in Aufgabe geladen.`, 'success');
        return;
      }

      const name = rawVal.startsWith('user:') ? rawVal.slice(5) : rawVal;
      const preset = getOpsTaskPresets().find(p => p.name === name);
      if (!preset) return;
      const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = v; };
      setVal('ops-task-title', preset.title || '');
      setVal('ops-task-body', preset.body || '');
      setVal('ops-task-column', preset.column || 'todo');
      setVal('ops-task-priority', preset.priority || '0');
      setVal('ops-task-team', preset.team_id || '');
      if (preset.team_id) onOpsTaskTeamChange(preset.team_id);
      setVal('ops-task-assignee', preset.assignee || '');
      setVal('ops-task-provider', preset.provider || 'omniroute');
      setVal('ops-task-model', preset.model || '');
      setVal('ops-task-reasoning', preset.reasoning || '');
      setOpsTaskSoulMode(preset.soul_mode || 'compact');
      setVal('ops-task-tool-preset', preset.tool_preset || 'standard');
      setVal('ops-task-token-budget', preset.token_budget || '');
      setVal('ops-task-cost-limit', preset.cost_limit_usd || '');
      setVal('ops-task-due', preset.due_date || '');
      setVal('ops-task-cron', preset.cron_schedule || '');
      setVal('ops-task-depends-on', preset.depends_on || '');
      const decEl = document.getElementById('ops-task-decompose');
      if (decEl) decEl.checked = !!preset.decompose;
      const hitlEl = document.getElementById('ops-task-require-hitl');
      if (hitlEl) hitlEl.checked = !!preset.require_hitl;
      if (!!preset.trusted_input !== !!opsTaskTrusted) toggleOpsTaskTrust();
      onOpsTaskModelChange(preset.model || '');
      if (typeof showNotification === 'function') showNotification('Preset', `Preset '${name}' geladen.`, 'success');
    }
    window.loadOpsTaskPreset = loadOpsTaskPreset;

    function deleteOpsTaskPreset() {
      const sel = document.getElementById('ops-task-preset-select');
      const rawVal = sel?.value;
      if (!rawVal) return;
      if (rawVal.startsWith('pb:')) {
        if (typeof showNotification === 'function') showNotification('Vorlage', 'System-Playbooks können nicht gelöscht werden.', 'info');
        return;
      }
      const name = rawVal.startsWith('user:') ? rawVal.slice(5) : rawVal;
      const list = getOpsTaskPresets().filter(p => p.name !== name);
      localStorage.setItem('archon_task_presets_v1', JSON.stringify(list));
      refreshOpsTaskPresetDropdown('');
      if (typeof showNotification === 'function') showNotification('Preset', `Preset '${name}' gelöscht.`, 'info');
    }
    window.deleteOpsTaskPreset = deleteOpsTaskPreset;

    function onOpsTaskProviderChange(provider) {
      populateOpsTaskModelDropdown();
    }
    window.onOpsTaskProviderChange = onOpsTaskProviderChange;

    function onOpsTaskModelChange(modelId) {
      const badge = document.getElementById('ops-task-model-cost');
      if (!badge) return;
      const models = Array.isArray(window.masterChatModelsList) ? window.masterChatModelsList : [];
      const found = models.find(m => m.id === modelId || m.name === modelId);
      if (found && (found.input_cost !== undefined || found.output_cost !== undefined)) {
        badge.textContent = `≈ Input: $${Number(found.input_cost || 0).toFixed(2)} | Output: $${Number(found.output_cost || 0).toFixed(2)} /1M`;
      } else {
        badge.textContent = '≈ Input: $0.00 | Output: $0.00 /1M';
      }
    }
    window.onOpsTaskModelChange = onOpsTaskModelChange;

    function ensureAutonomousHiringOptionInModal() {
      if (document.getElementById('ops-task-autonomous-hiring')) return;
      const decomposeEl = document.getElementById('ops-task-decompose');
      if (!decomposeEl) return;
      const cardRow = decomposeEl.closest('.grid');
      if (!cardRow) return;
      cardRow.classList.remove('md:grid-cols-2');
      cardRow.classList.add('md:grid-cols-3');
      const hiringCard = document.createElement('div');
      hiringCard.className = 'p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 flex items-start gap-3';
      hiringCard.innerHTML = `
        <input type="checkbox" id="ops-task-autonomous-hiring" class="mt-0.5 w-4 h-4 rounded text-emerald-600 focus:ring-emerald-500 border-slate-300 cursor-pointer shrink-0" />
        <div class="text-xs">
          <label for="ops-task-autonomous-hiring" class="font-bold text-[var(--foreground)] cursor-pointer">
            ${kanT('ui.tasks.autonomous_hiring_label', 'Autonomes CEO-Hiring & Budget-Split')}
          </label>
          <p class="text-[var(--muted-foreground)] text-[11px] mt-0.5">
            ${kanT('ui.tasks.autonomous_hiring_hint', 'CEO-Agent stellt bei Bedarf temporäre Spezial-Agenten ein und teilt das Token-Budget nach Aufgabenkomplexität auf.')}
          </p>
        </div>
      `;
      cardRow.appendChild(hiringCard);
    }

    function openNewTaskModal(defaultColumn, defaultAssignee, defaultTeam) {
      const modal = document.getElementById('ops-new-task-modal');
      if (!modal) return;
      ensureAutonomousHiringOptionInModal();
      setOpsTaskSoulMode('compact');
      populateOpsTaskDependsDropdown();
      refreshOpsTaskPresetDropdown('');
      if (defaultColumn) {
        const colSelect = document.getElementById('ops-task-column');
        if (colSelect) colSelect.value = defaultColumn;
      }
      if (defaultTeam) {
        const teamSelect = document.getElementById('ops-task-team');
        if (teamSelect) {
          teamSelect.value = defaultTeam;
          onOpsTaskTeamChange(defaultTeam);
        }
      }
      if (defaultAssignee) {
        const assignSelect = document.getElementById('ops-task-assignee');
        if (assignSelect) assignSelect.value = defaultAssignee;
      }
      populateOpsTaskModelDropdown().then(() => {
        const effectiveAssignee = defaultAssignee || document.getElementById('ops-task-assignee')?.value;
        if (effectiveAssignee) onOpsTaskAssigneeChanged(effectiveAssignee);
      });
      modal.classList.remove('hidden');

      if (window.lucide) lucide.createIcons();
      setTimeout(() => document.getElementById('ops-task-title')?.focus(), 50);
    }

    let currentOpsTaskAttachment = null;
    let isOpsTaskDictating = false;
    let opsTaskDictationRecognition = null;

    function setOpsTaskAttachmentFile(file) {
      if (!file) return;
      currentOpsTaskAttachment = {
        file: file,
        name: file.name || "datei",
        size: (file.size / 1024).toFixed(1) + " KB",
        type: file.type || "application/octet-stream"
      };
      const bar = document.getElementById("ops-task-attachment-bar");
      const nameEl = document.getElementById("ops-task-attachment-name");
      const sizeEl = document.getElementById("ops-task-attachment-size");
      if (bar && nameEl) {
        nameEl.innerText = currentOpsTaskAttachment.name;
        if (sizeEl) sizeEl.innerText = `(${currentOpsTaskAttachment.size})`;
        bar.classList.remove("hidden");
        if (window.lucide && typeof lucide.createIcons === "function") lucide.createIcons();
      }
    }

    function handleOpsTaskFileSelected(event) {
      const file = event.target.files && event.target.files[0];
      if (!file) return;
      setOpsTaskAttachmentFile(file);
    }

    function handleOpsTaskInputPaste(event) {
      const items = (event.clipboardData || window.clipboardData)?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            event.preventDefault();
            const ts = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
            const file = new File([blob], `screenshot_${ts}.png`, { type: blob.type || "image/png" });
            setOpsTaskAttachmentFile(file);
            return;
          }
        }
      }
    }

    function removeOpsTaskAttachment() {
      currentOpsTaskAttachment = null;
      const bar = document.getElementById("ops-task-attachment-bar");
      if (bar) bar.classList.add("hidden");
      const input = document.getElementById("ops-task-file-input");
      if (input) input.value = "";
    }

    function toggleOpsTaskDictation() {
      const btn = document.getElementById("ops-task-mic-btn");
      const label = document.getElementById("ops-task-mic-label");
      const textarea = document.getElementById("ops-task-body");
      if (!("webkitSpeechRecognition" in window) && !("SpeechRecognition" in window)) {
        alert(kanT('ui.operations_kanban.speech_unsupported', "Spracherkennung wird in diesem Browser leider nicht unterstützt. Bitte Chrome oder Edge nutzen."));
        return;
      }
      if (isOpsTaskDictating) {
        if (opsTaskDictationRecognition) {
          opsTaskDictationRecognition.stop();
        }
        isOpsTaskDictating = false;
        if (btn) {
          btn.className = "px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono transition cursor-pointer flex items-center gap-1.5 shadow-2xs";
          btn.title = kanT('ui.operations_kanban.dictation_start', "Spracheingabe / Diktat starten (Mikrofon)");
        }
        if (label) label.textContent = "Diktat";
        return;
      }
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      opsTaskDictationRecognition = new SpeechRec();
      opsTaskDictationRecognition.continuous = true;
      opsTaskDictationRecognition.interimResults = true;
      opsTaskDictationRecognition.lang = "de-DE";
      let baseText = textarea && textarea.value ? textarea.value.trim() + " " : "";
      opsTaskDictationRecognition.onresult = (event) => {
        let interimTranscript = "";
        let finalTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }
        if (textarea) {
          textarea.value = baseText + finalTranscript + interimTranscript;
        }
      };
      opsTaskDictationRecognition.onerror = (event) => {
        console.error("[OpsTask Speech] Fehler:", event.error);
        isOpsTaskDictating = false;
        if (btn) {
          btn.className = "px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono transition cursor-pointer flex items-center gap-1.5 shadow-2xs";
        }
        if (label) label.textContent = "Diktat";
      };
      opsTaskDictationRecognition.onend = () => {
        isOpsTaskDictating = false;
        if (btn) {
          btn.className = "px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] text-xs font-mono transition cursor-pointer flex items-center gap-1.5 shadow-2xs";
        }
        if (label) label.textContent = "Diktat";
      };
      opsTaskDictationRecognition.start();
      isOpsTaskDictating = true;
      if (btn) {
        btn.className = "px-2.5 py-1 rounded-lg border border-red-500 text-red-500 bg-red-500/10 animate-pulse transition shrink-0 cursor-pointer shadow-2xs flex items-center gap-1.5 font-bold";
        btn.title = kanT('ui.operations_kanban.dictation_running', "Diktat läuft... Klicken zum Stoppen");
      }
      if (label) label.textContent = kanT('ui.operations_kanban.listening', "Hört zu...");
    }

    function closeNewTaskModal() {
      if (isOpsTaskDictating && opsTaskDictationRecognition) {
        try { opsTaskDictationRecognition.stop(); } catch(e){}
        isOpsTaskDictating = false;
      }
      removeOpsTaskAttachment();
      const modal = document.getElementById('ops-new-task-modal');
      if (modal) modal.classList.add('hidden');
    }

    async function submitNewTask(e) {
      if (e) e.preventDefault();
      const title = document.getElementById('ops-task-title')?.value.trim();
      if (!title) return;

      let body = document.getElementById('ops-task-body')?.value.trim() || '';
      const column = document.getElementById('ops-task-column')?.value || 'todo';
      const priority = parseInt(document.getElementById('ops-task-priority')?.value || '0', 10);
      const teamId = document.getElementById('ops-task-team')?.value || null;
      const assignee = document.getElementById('ops-task-assignee')?.value || null;
      const model = document.getElementById('ops-task-model')?.value || null;
      const decompose = document.getElementById('ops-task-decompose')?.checked || false;

      const btn = document.getElementById('ops-task-submit-btn');
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span class="animate-spin inline-block mr-1.5">⏳</span> Erstelle...`;
      }

      // Falls Anhang vorhanden, via /api/chat/upload hochladen und Pfad einbetten
      if (currentOpsTaskAttachment && currentOpsTaskAttachment.file) {
        try {
          const formData = new FormData();
          formData.append("file", currentOpsTaskAttachment.file);
          const uploadRes = await fetch("/api/chat/upload", {
            method: "POST",
            body: formData
          });
          if (uploadRes.ok) {
            const uploadData = await uploadRes.json();
            body = (body ? body + "\n\n" : "") + kanT('ui.operations_kanban.file_attached', '[Datei angehängt: {name}]', { name: uploadData.path || uploadData.filename });
          }
        } catch (uploadErr) {
          console.warn("[OpsTask Upload] Upload-Fehler:", uploadErr);
        }
      }

      try {
        const res = await fetch('/api/operations/kanban/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title,
            body,
            column,
            priority,
            team_id: teamId,
            assignee,
            provider_override: document.getElementById('ops-task-provider')?.value || null,
            model_override: model,
            reasoning_effort: document.getElementById('ops-task-reasoning')?.value || null,
            soul_mode: document.getElementById('ops-task-soul-mode')?.value || 'compact',
            tool_preset: document.getElementById('ops-task-tool-preset')?.value || 'standard',
            token_budget: document.getElementById('ops-task-token-budget')?.value ? parseInt(document.getElementById('ops-task-token-budget').value, 10) : null,
            cost_limit_usd: document.getElementById('ops-task-cost-limit')?.value ? parseFloat(document.getElementById('ops-task-cost-limit').value) : null,
            due_date: document.getElementById('ops-task-due')?.value || null,
            cron_schedule: document.getElementById('ops-task-cron')?.value || null,
            depends_on: document.getElementById('ops-task-depends-on')?.value || null,
            require_hitl: !!document.getElementById('ops-task-require-hitl')?.checked,
            allow_autonomous_hiring: !!document.getElementById('ops-task-autonomous-hiring')?.checked,
            trusted_input: !!opsTaskTrusted,
            decompose
          })
        });
        const data = await res.json();
        if (res.ok && data.status === 'success') {
          closeNewTaskModal();
          removeOpsTaskAttachment();
          document.getElementById('ops-new-task-form')?.reset();
          if (typeof showArchonToast === 'function') {
            showArchonToast(kanT('ui.operations_kanban.task_created', "Aufgabe '{title}' angelegt ({id}).", { title: title, id: data.task_id }), 'success');
          }
          await loadOperationsData();
        } else {
          alert(`${kanT('ui.operations_kanban.create_task_error', 'Fehler beim Erstellen der Aufgabe:')} ${data.detail || data.message || 'Unbekannt'}`);
        }
      } catch (err) {
        console.error("Task creation error:", err);
        alert(`Verbindungsfehler: ${err.message}`);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = `<i data-lucide="check" class="w-3.5 h-3.5"></i><span>${kanT('ui.operations_kanban.create_task', 'Aufgabe erstellen')}</span>`;
          if (window.lucide) lucide.createIcons();
        }
      }
    }

    async function cloneArchivedKanbanTask(taskId) {
      if (!taskId) return;
      try {
        const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(taskId)}`);
        if (!res.ok) throw new Error('Task konnte nicht geladen werden');
        const data = await res.json();
        const t = data.task || {};
        const createRes = await fetch('/api/operations/kanban/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            title: `${t.title || taskId} (Kopie)`,
            body: t.body || '',
            column: 'todo',
            priority: t.priority || 0,
            assignee: t.assignee || null,
            model_override: t.model_override || null,
            provider_override: t.provider_override || null,
            soul_mode: t.soul_mode || null,
            reasoning_effort: t.reasoning_effort || null,
            tool_preset: t.tool_preset || null,
            token_budget: t.token_budget || null,
            cost_limit_usd: t.cost_limit_usd || null,
            require_hitl: !!t.require_hitl,
            due_date: t.due_date || null,
            cron_schedule: t.cron_schedule || null
          })
        });
        const created = await createRes.json();
        if (!createRes.ok || created.status !== 'success') {
          throw new Error(created.detail || 'Kopie konnte nicht erstellt werden');
        }
        if (typeof showNotification === 'function') {
          showNotification('Archiv', `Kopie '${created.task_id}' in To-Do angelegt (Original bleibt unverändert).`, 'success');
        }
        if (typeof loadOperationsData === 'function') await loadOperationsData(false);
        closeTaskDetailModal();
        if (typeof toggleOpsKanbanArchive === 'function') toggleOpsKanbanArchive(false);
      } catch (e) {
        if (typeof showNotification === 'function') showNotification('Archiv', e.message || 'Fehler beim Kopieren', 'error');
      }
    }
    window.cloneArchivedKanbanTask = cloneArchivedKanbanTask;

    async function openTaskDetailModal(taskId) {
      currentOpsDetailTaskId = taskId;
      const modal = document.getElementById('ops-detail-modal');
      if (!modal) return;
      modal.classList.remove('hidden');

      const parentModal = document.getElementById('project-detail-modal');
      const cardEl = document.getElementById('ops-detail-card');
      const backBtn = document.getElementById('btn-ops-detail-back-parent');
      const hasVisibleParent = !!(parentModal && !parentModal.classList.contains('hidden'));
      if (cardEl) {
        cardEl.classList.toggle('translate-x-6', hasVisibleParent);
        cardEl.classList.toggle('translate-y-5', hasVisibleParent);
      }
      if (backBtn) {
        backBtn.classList.toggle('hidden', !hasVisibleParent);
      }

      const badgeId = document.getElementById('ops-detail-badge-id');
      const titleEl = document.getElementById('ops-detail-title');
      const statusSelect = document.getElementById('ops-detail-status-select');
      const bodyEl = document.getElementById('ops-detail-body');
      const nameEl = document.getElementById('ops-detail-assignee-name');
      const avatarEl = document.getElementById('ops-detail-assignee-avatar');
      const modelTag = document.getElementById('ops-detail-model-tag');
      const commentsList = document.getElementById('ops-detail-comments-list');
      const eventsList = document.getElementById('ops-detail-events-list');
      const subtasksSection = document.getElementById('ops-detail-subtasks-section');
      const subtasksList = document.getElementById('ops-detail-subtasks-list');
      const subtasksCount = document.getElementById('ops-detail-subtasks-count');

      if (badgeId) badgeId.textContent = taskId;
      const dateEl = document.getElementById('ops-detail-badge-date');
      if (dateEl) dateEl.classList.add('hidden');
      if (titleEl) titleEl.textContent = kanT('ui.operations_kanban.loading_details', 'Lade Details...');

      try {
        const res = await fetch(`/api/operations/kanban/tasks/${taskId}`);
        if (!res.ok) throw new Error(kanT('ui.operations_kanban.task_load_failed', 'Task konnte nicht geladen werden'));
        const data = await res.json();
        // N-15: Stale-Response-Guard — bricht ab, wenn zwischenzeitlich ein anderer Task gewaehlt wurde
        if (currentOpsDetailTaskId !== taskId) return;
        const task = data.task;
        currentOpsDetailTaskAssignee = task.assignee || 'default';

        if (badgeId) {
          const tNumLabel = task.task_num ? `#${task.task_num} · ${task.id}` : task.id;
          badgeId.textContent = task.project_id ? `Parenttask: #${task.project_id} | ${tNumLabel}` : tNumLabel;
        }
        if (dateEl && task.created_at) {
          try {
            const raw = task.created_at;
            const d = (typeof raw === 'number' || (!isNaN(raw) && !isNaN(parseFloat(raw)) && String(raw).trim().length <= 11 && !String(raw).includes('-'))) ? new Date(parseFloat(raw) * 1000) : new Date(raw);
            if (!isNaN(d.getTime())) {
              const day = String(d.getDate()).padStart(2, '0');
              const month = String(d.getMonth() + 1).padStart(2, '0');
              const year = d.getFullYear();
              const hours = String(d.getHours()).padStart(2, '0');
              const mins = String(d.getMinutes()).padStart(2, '0');
              dateEl.textContent = `🕒 ${day}.${month}.${year} ${hours}:${mins} Uhr`;
              dateEl.classList.remove('hidden');
            }
          } catch (e) {}
        }
        if (titleEl) titleEl.textContent = task.title;
        if (statusSelect) statusSelect.value = (task.status || 'todo').toLowerCase();
        if (bodyEl) bodyEl.textContent = task.body || kanT('ui.operations_kanban.no_description', 'Keine Beschreibung hinterlegt.');

        // Human-Feedback-Status laden & Felder leeren
        const fbStatusEl = document.getElementById('ops-detail-feedback-status');
        const fbCommentEl = document.getElementById('ops-feedback-comment-input');
        const fbCorrEl = document.getElementById('ops-feedback-correction-input');
        if (fbCommentEl) fbCommentEl.value = '';
        if (fbCorrEl) fbCorrEl.value = '';
        if (fbStatusEl) {
          fbStatusEl.textContent = kanT('ui.operations_kanban.loading_feedback', 'Lade Feedback...');
          fetch(`/api/operations/feedback/task/${encodeURIComponent(taskId)}`)
            .then(r => r.json())
            .then(d => {
              if (currentOpsDetailTaskId !== taskId) return;
              if (d && d.feedbacks && d.feedbacks.length > 0) {
                const latest = d.feedbacks[0];
                fbStatusEl.innerHTML = latest.score > 0
                  ? '<span class="text-emerald-500 font-bold">👍 Positiv bewertet</span>'
                  : `<span class="text-rose-500 font-bold">👎 Mangelhaft gemeldet (${latest.auto_eval_case_id || 'Testfall'})</span>`;
              } else {
                fbStatusEl.textContent = kanT('ui.operations_kanban.not_rated', 'Noch nicht bewertet');
              }
            })
            .catch(() => { if (fbStatusEl) fbStatusEl.textContent = kanT('ui.operations_kanban.not_rated', 'Noch nicht bewertet'); });
        }
        // ERGEBNIS direkt im Dialog anzeigen (User-Wunsch 11.10.2026):
        // vorher nur body + wer/wann - das Ergebnis war nur per Suche zu finden.
        const resultSection = document.getElementById('ops-detail-result-section');
        const resultText = document.getElementById('ops-detail-result-text');
        const resultVal = (task.result || '').trim();
        const resultLabel = document.getElementById('ops-detail-result-label');
        const resultPath = document.getElementById('ops-detail-result-path');
        if (resultPath) { resultPath.classList.add('hidden'); resultPath.textContent = ''; }
        // PROJEKT-BRUECKE (Option A, 11.10.2026): toten workspace_path (scratch,
        // nie angelegt) nicht mehr zeigen - stattdessen Sidecar 'obsidian' mit
        // Dateiliste + Direkt-Leser der Projektdateien ueber die API.
        const projSection = document.getElementById('ops-detail-project-section');
        const projLabel = document.getElementById('ops-detail-project-label');
        const projFilesEl = document.getElementById('ops-detail-project-files');
        const projViewer = document.getElementById('ops-detail-project-viewer');
        const projBtn = document.getElementById('ops-detail-project-open');
        if (projSection && projLabel && projBtn) {
          if (task.obsidian) {
            projSection.classList.remove('hidden');
            projLabel.textContent = kanT('ui.operations_kanban.project_prefix', '📁 Projekt: ') + task.obsidian;
            projFilesEl.classList.add('hidden'); projViewer.classList.add('hidden');
            projFilesEl.innerHTML = ''; projViewer.classList.add('hidden');
            const afpJ = async (u) => {
              const r = await fetch(u, { signal: AbortSignal.timeout(9000) });
              if (!r.ok) { let d = ''; try { d = (await r.json()).detail || ''; } catch (e) {}
                throw new Error('HTTP ' + r.status + (d ? ' – ' + d : '')); }
              return r.json();
            };
            const projListBtn = document.getElementById('ops-detail-project-list');
            const zeigeHauptdok = async () => {
              projBtn.disabled = true; projBtn.textContent = kanT('ui.operations_kanban.loading', 'Lädt…');
              try {
                const d = await afpJ(`/api/operations/kanban/projects/${encodeURIComponent(task.id)}`);
                const ziel = (d.files || []).find(f => f.path.startsWith('03_Endprodukte/'))
                          || (d.files || []).find(f => f.path === 'PROJEKT.md')
                          || (d.files || [])[0];
                if (!ziel) throw new Error(kanT('ui.operations_kanban.no_file_in_project', 'Keine Datei im Projekt.'));
                const fd = await afpJ(`/api/operations/kanban/projects/${encodeURIComponent(task.id)}/file?path=${encodeURIComponent(ziel.path)}`);
                projViewer.classList.remove('hidden');
                projViewer.textContent = `── ${d.relative}/${ziel.path} ──\n\n${fd.content}`;
              } catch (e) {
                projViewer.classList.remove('hidden');
                projViewer.textContent = kanT('ui.operations_kanban.load_error_prefix', 'Fehler beim Laden: ') + e;
              } finally { projBtn.disabled = false; projBtn.textContent = kanT('ui.operations_kanban.open_main_doc', '📁 Hauptdokument öffnen'); }
            };
            projBtn.onclick = zeigeHauptdok;
            if (projListBtn) projListBtn.onclick = async () => {
              projListBtn.disabled = true; projListBtn.textContent = kanT('ui.operations_kanban.loading', 'Lädt…');
              try {
                const d = await afpJ(`/api/operations/kanban/projects/${encodeURIComponent(task.id)}`);
                projFilesEl.classList.remove('hidden');
                projFilesEl.innerHTML = (d.files || []).map(f => `
                  <button type="button" class="block w-full text-left px-1.5 py-0.5 rounded hover:bg-[var(--card)] transition cursor-pointer"
                    data-fpath="${opsEscapeHtml(f.path)}">
                    <span class="text-muted-custom">${opsEscapeHtml(f.dir ? f.dir + '/' : '')}</span><span class="text-primary-custom font-semibold">${opsEscapeHtml(f.name)}</span>
                    <span class="text-muted-custom"> · ${f.size}B</span>
                  </button>`).join('') || '<span class="text-muted-custom">Leerer Ordner.</span>';
                projFilesEl.querySelectorAll('button[data-fpath]').forEach(b => {
                  b.onclick = async () => {
                    try {
                      const fd = await afpJ(`/api/operations/kanban/projects/${encodeURIComponent(task.id)}/file?path=${encodeURIComponent(b.dataset.fpath)}`);
                      projViewer.classList.remove('hidden');
                      projViewer.textContent = `── ${fd.path} ──\n\n${fd.content}`;
                    } catch (e) { projViewer.classList.remove('hidden'); projViewer.textContent = kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + e; }
                  };
                });
              } catch (e) {
                projFilesEl.classList.remove('hidden');
                projFilesEl.innerHTML = '<span class="text-rose-500">' + kanT('ui.operations_kanban.error_prefix', 'Fehler:') + ' ' + opsEscapeHtml(String(e)) + '</span>';
              } finally { projListBtn.disabled = false; projListBtn.textContent = kanT('ui.operations_kanban.all_files', 'Alle Dateien'); }
            };

            const projAppBtn = document.getElementById('ops-detail-project-app');
            if (projAppBtn) {
              projAppBtn.onclick = () => {
                const vaultName = 'obsidian_vault';
                const relPath = task.obsidian || '';
                const cleanRel = relPath.endsWith('.md') ? relPath : (relPath + '/PROJEKT.md');
                const obsUri = `obsidian://open?vault=${encodeURIComponent(vaultName)}&file=${encodeURIComponent(cleanRel)}`;
                window.location.href = obsUri;
              };
            }
          } else { projSection.classList.add('hidden'); }
        }
        // 2b (12.10.2026): Entscheidungs-Panel — Typ, Status, Kurzfassung, Bericht-Reader
        // und Freigeben/Ablehnen ueber den ZENTRALEN Entscheidungs-Endpoint (derselbe
        // Schreibpfad wie Telegram, damit auch die Folgeaktion wirklich laeuft).
        const decSection = document.getElementById('ops-detail-decision-section');
        if (decSection) {
          const dec = task.decision || null;
          if (!dec) {
            decSection.classList.add('hidden');
          } else {
            decSection.classList.remove('hidden');
            const _dj = async (u) => {
              const r = await fetch(u, { signal: AbortSignal.timeout(12000) });
              if (!r.ok) { let d = ''; try { d = (await r.json()).detail || ''; } catch (e) {} throw new Error('HTTP ' + r.status + (d ? ' – ' + d : '')); }
              return r.json();
            };
            const decStatusEl = document.getElementById('ops-detail-decision-status');
            const decMetaEl = document.getElementById('ops-detail-decision-meta');
            const decKurzEl = document.getElementById('ops-detail-decision-kurz');
            const decReader = document.getElementById('ops-detail-decision-reader');
            const decReadBtn = document.getElementById('ops-detail-decision-read');
            const decOkBtn = document.getElementById('ops-detail-decision-approve');
            const decNoBtn = document.getElementById('ops-detail-decision-reject');
            const decTypName = { delegation_review: kanT('ui.operations_kanban.check_delegation', 'Delegation prüfen'), synthesis_freigabe: 'Synthese freigeben',
                                 mission_freigabe: 'Mission freigeben', permission_gate: 'Rechte freigeben' };
            const decOffen = (dec.status || 'offen') === 'offen';
            if (decStatusEl) {
              const st = dec.status || 'offen';
              decStatusEl.textContent = st === 'offen' ? '⏳ offen' : (st === 'freigegeben' ? '✅ freigegeben' : '⛔ ' + st);
            }
            if (decMetaEl) {
              const teile = ['Typ: ' + (decTypName[dec.typ] || dec.typ || '?')];
              if (dec.ref_id) teile.push('Ref: ' + dec.ref_id);
              if (dec.entschieden_von) teile.push(kanT('ui.operations_kanban.decided_by', 'Entschieden von: ') + dec.entschieden_von);
              if (dec.entschieden_am) teile.push(String(dec.entschieden_am).replace('T', ' ').slice(0, 16));
              decMetaEl.textContent = teile.join('  ·  ');
            }
            if (decKurzEl) decKurzEl.textContent = dec.kurzfassung || kanT('ui.operations_kanban.no_summary', '(keine Kurzfassung hinterlegt)');
            if (decReader) { decReader.classList.add('hidden'); decReader.innerHTML = ''; }
            [decOkBtn, decNoBtn].forEach(b => { if (b) { b.disabled = !decOffen; b.style.opacity = decOffen ? '1' : '.45'; } });
            const displayedContentHash = String((dec && dec.content_hash) || '').trim();
            window._opsDetailDecisionByTask = window._opsDetailDecisionByTask || {};
            window._opsDetailDecisionByTask[task.id] = dec;
            const entscheiden = async (decision) => {
              if (!decOffen) return;
              if (!confirm(decision === 'approve' ? kanT('ui.operations_kanban.confirm_approve', 'Diese Entscheidung wirklich FREIGEBEN?') : kanT('ui.operations_kanban.confirm_reject', 'Diese Entscheidung wirklich ABLEHNEN?'))) return;
              try {
                // HITL: Pruefwert kommt aus der Anzeige (task.decision.content_hash).
                // Bei approve muss contentHash immer mitgeschickt werden; bei
                // Proof-Typen zusaetzlich Passkey.
                let proofToken = null;
                let contentHash = displayedContentHash;
                if (decision === 'approve') {
                  if (!contentHash) throw new Error('Inhalts-Prüfwert fehlt in der Anzeige — bitte neu laden.');
                  if (dec.typ === 'permission_gate' || dec.typ === 'mission_freigabe' || dec.typ === 'boardroom_no_consensus' || dec.typ === 'synthesis_freigabe') {
                    if (typeof window.archonDecisionProofContext !== 'function') {
                      throw new Error('Passkey-Modul nicht geladen — Freigabe abgebrochen.');
                    }
                    const ctx = await window.archonDecisionProofContext(dec.typ, dec.ref_id, task.id);
                    if (ctx.contentHash && ctx.contentHash !== contentHash) {
                      throw new Error('Der Inhalt dieser Freigabe hat sich geändert — bitte neu prüfen.');
                    }
                    if (ctx.needed) {
                      const hitl = await window.requirePasskeyForHitl('all', ctx.actionLabel, true, ctx.ref, ctx.sessionUid, {
                        contentHash,
                        taskId: task.id,
                      });
                      if (!hitl || !String(hitl.proof_token || '').trim()) {
                        throw new Error('Passkey-Proof fehlt — Freigabe abgebrochen.');
                      }
                      proofToken = hitl.proof_token;
                    }
                  }
                }
                const headers = { 'Content-Type': 'application/json' };
                if (proofToken) headers['x-passkey-proof'] = proofToken;
                if (contentHash) headers['x-content-hash'] = contentHash;
                const r = await fetch('/api/decisions/decide', {
                  method: 'POST', headers,
                  body: JSON.stringify({ task_id: task.id, decision, von: 'kanban', ...(contentHash ? { content_hash: contentHash } : {}) }),
                  signal: AbortSignal.timeout(40000)
                });
                const d = await r.json().catch(() => ({}));
                if (r.ok) {
                  if (typeof showArchonToast === 'function') showArchonToast(`Entscheidung ${decision === 'approve' ? 'freigegeben' : 'abgelehnt'}.`, 'success');
                  if (typeof loadOperationsData === 'function') await loadOperationsData();
                  await openTaskDetailModal(task.id);
                } else if (typeof showArchonToast === 'function') {
                  showArchonToast(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + (d.detail || r.status), 'error');
                }
              } catch (e) {
                if (typeof showArchonToast === 'function') showArchonToast(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + e, 'error');
              }
            };
            if (decOkBtn) decOkBtn.onclick = () => entscheiden('approve');
            if (decNoBtn) decNoBtn.onclick = () => entscheiden('reject');
            if (decReadBtn && decReader) decReadBtn.onclick = async () => {
              if (!decReader.classList.contains('hidden')) { decReader.classList.add('hidden'); return; }
              decReader.classList.remove('hidden');
              decReader.className = 'mt-2.5 p-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-xs font-mono text-muted-custom';
              decReader.textContent = kanT('ui.operations_kanban.loading', 'Lädt…');
              const datei = (dec.dossier || '').split('/').pop();
              if (!datei) { decReader.textContent = kanT('ui.operations_kanban.no_report', 'Kein Bericht hinterlegt.'); return; }
              try {
                let subfolder = (dec.dossier || '').includes('03_Endprodukte') ? '03_Endprodukte' : '01_Zwischenberichte';
                let dateiToFetch = datei;
                if (/\.pdf$/i.test(datei)) {
                  dateiToFetch = datei.replace(/\.pdf$/i, '.html');
                }
                const rel = subfolder + '/' + dateiToFetch;
                const fd = await _dj(`/api/operations/kanban/projects/${encodeURIComponent(task.id)}/file?path=${encodeURIComponent(rel)}`);
                if (/\.html?$/i.test(datei)) {
                  // .html-Dossier RENDERN statt Rohtext auswerfen
                  decReader.className = 'mt-2.5 h-80 w-full overflow-hidden rounded-lg border border-[var(--border)] bg-white';
                  decReader.innerHTML = '';
                  const fr = document.createElement('iframe');
                  fr.setAttribute('sandbox', '');
                  fr.setAttribute('title', 'Zwischenbericht');
                  fr.className = 'w-full h-full border-0 bg-white';
                  fr.srcdoc = fd.content || '';
                  decReader.appendChild(fr);
                } else {
                  decReader.className = 'mt-2.5 max-h-80 overflow-auto p-3 rounded-lg border border-[var(--border)] bg-[var(--background)] text-[11.5px] leading-relaxed whitespace-pre-wrap font-mono text-primary-custom';
                  decReader.textContent = fd.content || '(leer)';
                }
              } catch (e) {
                decReader.className = 'mt-2.5 p-3 rounded-lg border border-rose-500/40 bg-rose-500/5 text-xs font-mono text-rose-600';
                decReader.textContent = kanT('ui.operations_kanban.report_unreadable', 'Bericht nicht lesbar: ') + e;
              }
            };
          }
        }
        if (resultSection && resultText) {
          const zeige = (txt, quelle) => {
            resultText.textContent = txt;
            if (resultLabel) resultLabel.textContent = quelle;
            resultSection.classList.remove('hidden');
          };
          const verstecke = () => { resultSection.classList.add('hidden'); resultText.textContent = ''; };
          if (resultVal) {
            zeige(resultVal, '📄 Ergebnis / Deliverable');
          } else {
            // Befund 11.10.: die Engine befuellt tasks.result UND session_id NIE -
            // das Ergebnis steht in der zugehoerigen mc-Chat-Session. Bruecke:
            // 1) direkte session_id, sonst 2) Session suchen ueber
            // Titel-Prefix + Agenten-Suffix in der Session-ID.
            verstecke();
            const lade = (sid) =>
              fetch(`/api/chat/sessions/${encodeURIComponent(sid)}/messages`, { signal: AbortSignal.timeout(8000) })
                .then(r => (r.ok ? r.json() : null));
            const zeigeAntw = (d) => {
              if (!d) return;
              const msgs = (d.messages) || [];
              const antw = [...msgs].reverse().find(m => m.role === 'assistant' && m.content && String(m.content).trim());
              if (antw) zeige(String(antw.content).trim(), kanT('ui.operations_kanban.result_from_chat', '📄 Ergebnis (aus zugehöriger Chat-Session)'));
            };
            const sucheSession = () =>
              fetch('/api/chat/sessions?limit=65', { signal: AbortSignal.timeout(8000) })
                .then(r => (r.ok ? r.json() : null))
                .then(d => {
                  const ss = Array.isArray(d) ? d : ((d && (d.sessions || d.items)) || []);
                  const hit = ss.find(s => {
                    const id = s.id || '', t = s.title || '';
                    if (task.assignee && !id.endsWith('_' + task.assignee)) return false;
                    return !!(t && task.title && (task.title.startsWith(t) || t.startsWith(task.title.slice(0, 30))));
                  });
                  return hit ? lade(hit.id) : null;
                });
            (task.session_id ? lade(task.session_id) : sucheSession())
              .then(zeigeAntw)
              .catch(() => {});
          }
        }
        if (nameEl) nameEl.textContent = task.assignee_name || task.assignee || kanT('ui.operations_kanban.unassigned', 'Nicht zugewiesen');
        const selEl = document.getElementById('ops-detail-assignee-select');
        if (selEl) {
          selEl.innerHTML = buildKanbanAssigneeOptions(task.assignee);
          selEl.value = task.assignee || 'default';
        }
        const qgEl = document.getElementById('ops-detail-quality-gate');
        if (qgEl) {
          const stLow = String(task.status || '').toLowerCase();
          const showQg = ['review', 'done'].includes(stLow) || (stLow === 'in_progress' && !!(task.result && String(task.result).trim())) || !!task.quality_review;
          qgEl.classList.toggle('hidden', !showQg);
        }
        if (avatarEl) avatarEl.src = task.assignee_avatar || '/static/avatars/avatar_001.jpg';
        if (modelTag) modelTag.textContent = task.model_override ? task.model_override.split('/').pop() : 'OmniRoute Auto';
        populateOpsDetailMeta(taskId);

        // 4-Augen Qualitäts-Gate Darstellung
        const qrBox = document.getElementById('ops-quality-review-result-box');
        const qrBadgeEl = document.getElementById('ops-qr-badge');
        const qrScoreEl = document.getElementById('ops-qr-score');
        const qrReviewerEl = document.getElementById('ops-qr-reviewer');
        const qrSummaryEl = document.getElementById('ops-qr-summary');
        const qrCritiqueSec = document.getElementById('ops-qr-critique-section');
        const qrCritiqueList = document.getElementById('ops-qr-critique-list');
        const qrStepsSec = document.getElementById('ops-qr-steps-section');
        const qrStepsList = document.getElementById('ops-qr-steps-list');

        const qRev = task.quality_review || null;
        if (qrBox) {
          if (!qRev) {
            qrBox.classList.add('hidden');
          } else {
            qrBox.classList.remove('hidden');
            const isAppr = qRev.status === 'approved';
            if (qrBadgeEl) {
              qrBadgeEl.textContent = isAppr ? '✓ Freigegeben' : '⚠ Nachbesserung';
              qrBadgeEl.className = isAppr
                ? 'px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                : 'px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/40';
            }
            if (qrScoreEl) {
              qrScoreEl.textContent = `Score: ${qRev.score || 80}%`;
              qrScoreEl.className = `px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${isAppr ? 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20' : 'bg-amber-500/10 text-amber-600 border-amber-500/20'}`;
            }
            if (qrReviewerEl) {
              const revTime = qRev.reviewed_at ? new Date(qRev.reviewed_at).toLocaleTimeString(kanLocale()) : '';
              qrReviewerEl.textContent = `${kanT('ui.operations_kanban.reviewed_by', 'Geprüft von')} ${qRev.reviewer || 'QM'} ${revTime ? '· ' + revTime : ''}`;
            }
            if (qrSummaryEl) qrSummaryEl.textContent = qRev.summary || '';

            const critiques = qRev.critique_points || [];
            if (qrCritiqueSec && qrCritiqueList) {
              if (critiques.length > 0) {
                qrCritiqueSec.classList.remove('hidden');
                qrCritiqueList.innerHTML = critiques.map(c => `<li>${opsEscapeHtml(c)}</li>`).join('');
              } else {
                qrCritiqueSec.classList.add('hidden');
              }
            }

            const steps = qRev.actionable_next_steps || [];
            if (qrStepsSec && qrStepsList) {
              if (steps.length > 0) {
                qrStepsSec.classList.remove('hidden');
                qrStepsList.innerHTML = steps.map(s => `<li>${opsEscapeHtml(s)}</li>`).join('');
              } else {
                qrStepsSec.classList.add('hidden');
              }
            }
          }
        }

        const subtasks = data.subtasks || [];
        if (subtasks.length > 0) {
          if (subtasksSection) subtasksSection.classList.remove('hidden');
          if (subtasksCount) subtasksCount.textContent = subtasks.length;
          if (subtasksList) {
            subtasksList.innerHTML = subtasks.map(st => `
              <div class="flex items-center justify-between p-2 rounded-lg bg-[var(--card)] border border-[var(--border)] text-xs">
                <span class="font-medium text-primary-custom">${opsEscapeHtml(st.title)}</span>
                <span class="font-mono text-[10px] text-muted-custom">${st.child_id}</span>
              </div>
            `).join('');
          }
        } else {
          if (subtasksSection) subtasksSection.classList.add('hidden');
        }

        const events = data.events || [];
        if (eventsList) {
          if (events.length > 0) {
            eventsList.innerHTML = events.map(ev => `
              <div class="flex items-center justify-between p-1.5 border-b border-[var(--border)]/50 last:border-0">
                <span class="text-indigo-400 font-bold uppercase">${opsEscapeHtml(ev.kind)}</span>
                <span class="text-muted-custom text-[10px]">${ev.created_at ? new Date(ev.created_at).toLocaleTimeString(kanLocale()) : ''}</span>
              </div>
            `).join('');
          } else {
            eventsList.innerHTML = '<span class="text-muted-custom">' + kanT('ui.operations_kanban.no_events', 'Keine Events aufgezeichnet.') + '</span>';
          }
        }

        const comments = data.comments || [];
        if (commentsList) {
          if (comments.length > 0) {
            commentsList.innerHTML = comments.map(c => `
              <div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] text-xs space-y-1">
                <div class="flex items-center justify-between text-[10px] text-muted-custom font-mono">
                  <span class="font-bold text-primary-custom">${opsEscapeHtml(c.author)}</span>
                  <span>${c.created_at ? new Date(c.created_at).toLocaleTimeString(kanLocale()) : ''}</span>
                </div>
                <p class="text-primary-custom leading-relaxed">${opsEscapeHtml(c.body)}</p>
              </div>
            `).join('');
          } else {
            commentsList.innerHTML = '<p class="text-xs text-muted-custom italic p-2">' + kanT('ui.operations_kanban.no_comments', 'Noch keine Kommentare hinterlegt.') + '</p>';
          }
        }
      } catch (err) {
        console.error("Detail load error:", err);
      }
      // Archivierte Tasks im Detail-Modal schreibgeschützt sperren (Original bleibt unverändert)
      const isArchivedTask = String(document.getElementById('ops-detail-status-select')?.value || '').toLowerCase() === 'archived';
      const archBanner = document.getElementById('ops-detail-archived-banner');
      if (archBanner) archBanner.classList.toggle('hidden', !isArchivedTask);
      const quickBar = document.getElementById('ops-detail-quick-actions');
      if (quickBar) quickBar.classList.toggle('hidden', isArchivedTask);
      ['ops-detail-status-select', 'ops-detail-assignee-select', 'ops-detail-due', 'ops-detail-tags',
       'ops-detail-soul-mode', 'ops-detail-reasoning', 'ops-detail-tool-preset', 'ops-detail-token-budget',
       'ops-detail-require-hitl', 'ops-detail-meta-save-btn'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = isArchivedTask;
      });
      if (window.lucide) lucide.createIcons();
    }

    function closeTaskDetailModal() {
      const modal = document.getElementById('ops-detail-modal');
      if (modal) modal.classList.add('hidden');
      const cardEl = document.getElementById('ops-detail-card');
      if (cardEl) cardEl.classList.remove('translate-x-6', 'translate-y-5');
      const backBtn = document.getElementById('btn-ops-detail-back-parent');
      if (backBtn) backBtn.classList.add('hidden');
      currentOpsDetailTaskId = null;
    }

    window.startCurrentDetailTask = async function() {
      if (!currentOpsDetailTaskId) return;
      const btn = document.getElementById('btn-ops-detail-start');
      if (btn) btn.disabled = true;
      try {
        await startKanbanTask(currentOpsDetailTaskId);
        await openTaskDetailModal(currentOpsDetailTaskId);
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    window.assignCurrentDetailTask = async function(assigneeId) {
      if (!currentOpsDetailTaskId || !assigneeId) return;
      await quickAssignKanbanTask(currentOpsDetailTaskId, assigneeId);
      await openTaskDetailModal(currentOpsDetailTaskId);
    };

    window.triggerTaskQualityReview = async function() {
      if (!currentOpsDetailTaskId) return;
      const btn = document.getElementById('btn-ops-trigger-review');
      const origHtml = btn ? btn.innerHTML : '';
      if (btn) {
        btn.disabled = true;
        btn.innerHTML = `<span class="animate-pulse">${kanT('ui.operations_kanban.checking_quality', 'Prüfe Qualität...')}</span>`;
      }
      try {
        const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(currentOpsDetailTaskId)}/quality-review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({})
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.detail || kanT('ui.operations_kanban.quality_review_error', 'Fehler beim Quality Review'));
        await openTaskDetailModal(currentOpsDetailTaskId);
        await loadOperationsKanban();
      } catch (err) {
        alert(kanT('ui.operations_kanban.quality_review_failed', 'Qualitäts-Review fehlgeschlagen: ') + err.message);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = origHtml;
          if (window.lucide) lucide.createIcons();
        }
      }
    };

    window.humanOverrideQualityReview = async function(verdict) {
      if (!currentOpsDetailTaskId) return;
      // Backend akzeptiert nur 'approved' | 'changes_requested' — "Ablehnen" ist
      // fachlich eine Nachbesserungsforderung (score 45), kein 'rejected'.
      const approved = verdict !== 'changes_requested';
      const effectiveVerdict = approved ? 'approved' : 'changes_requested';
      try {
        const res = await fetch(`/api/operations/kanban/tasks/${encodeURIComponent(currentOpsDetailTaskId)}/quality-review`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            force_verdict: effectiveVerdict,
            comment: approved
              ? kanT('ui.operations_kanban.manually_released', 'Manuell freigegeben durch Operator')
              : kanT('ui.task_detail.request_changes', 'Nachbesserung')
          })
        });
        const d = await res.json();
        if (!res.ok) throw new Error(d.detail || kanT('ui.operations_kanban.release_error', 'Fehler beim Freigeben'));
        await openTaskDetailModal(currentOpsDetailTaskId);
        await loadOperationsKanban();
      } catch (err) {
        alert(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + err.message);
      }
    };

    async function updateCurrentTaskStatus(newStatus) {
      if (!currentOpsDetailTaskId) return;
      try {
        // 2b/2c (12.10.2026): Entscheidungs-Tasks NICHT direkt verschieben — sonst
        // aendert sich nur der Status, die Folgeaktion (Synthese-Finalisierung,
        // Gate-Ausfuehrung, Missions-Start) laeuft aber NICHT. Darum ueber den
        // zentralen Entscheidungs-Endpoint: derselbe Schreibpfad wie Telegram.
        let dec = (window._opsDetailDecisionByTask && window._opsDetailDecisionByTask[currentOpsDetailTaskId]) || null;
        if (!dec && typeof opsKanbanData === 'object' && opsKanbanData && opsKanbanData.columns) {
          for (const bucket of Object.values(opsKanbanData.columns)) {
            if (!Array.isArray(bucket)) continue;
            const found = bucket.find(t => t && String(t.id) === String(currentOpsDetailTaskId));
            if (found && found.decision) { dec = found.decision; break; }
          }
        }
        let contentHash = String((dec && dec.content_hash) || '').trim();
        if (!dec || !dec.ref_id) {
          try {
            const rd = await fetch(`/api/operations/kanban/tasks/${currentOpsDetailTaskId}`, { signal: AbortSignal.timeout(10000) });
            if (rd.ok) {
              const dd = await rd.json();
              const fetchedDec = (dd.task || dd).decision || null;
              const fetchedHash = String((fetchedDec && fetchedDec.content_hash) || '').trim();
              if (contentHash && fetchedHash && fetchedHash !== contentHash) {
                throw new Error('Der Inhalt dieser Freigabe hat sich geändert — bitte neu prüfen.');
              }
              if (!contentHash) contentHash = fetchedHash;
              dec = fetchedDec;
            }
          } catch (e) { if (e && e.message && e.message.includes('geändert')) throw e; }
        }
        if (dec && (dec.status || 'offen') === 'offen') {
          const aufloesend = { todo: 'approve', in_progress: 'approve', done: 'approve', archived: 'reject' };
          const dec2 = aufloesend[String(newStatus).toLowerCase()];
          if (dec2) {
            let proofToken = null;
            if (dec2 === 'approve') {
              if (!contentHash) throw new Error('Inhalts-Prüfwert fehlt in der Anzeige — Freigabe abgebrochen.');
              if (dec.typ === 'permission_gate' || dec.typ === 'mission_freigabe' || dec.typ === 'boardroom_no_consensus' || dec.typ === 'synthesis_freigabe') {
                if (typeof window.archonDecisionProofContext !== 'function') {
                  throw new Error('Passkey-Modul nicht geladen — Freigabe abgebrochen.');
                }
                const ctx = await window.archonDecisionProofContext(dec.typ, dec.ref_id, currentOpsDetailTaskId);
                if (ctx.contentHash && ctx.contentHash !== contentHash) {
                  throw new Error('Der Inhalt dieser Freigabe hat sich geändert — bitte neu prüfen.');
                }
                if (ctx.needed) {
                  const hitl = await window.requirePasskeyForHitl('all', ctx.actionLabel, true, ctx.ref, ctx.sessionUid, {
                    contentHash,
                    taskId: currentOpsDetailTaskId,
                  });
                  if (!hitl || !String(hitl.proof_token || '').trim()) {
                    throw new Error('Passkey-Proof fehlt — Freigabe abgebrochen.');
                  }
                  proofToken = hitl.proof_token;
                }
              }
            }
            const headers2 = { 'Content-Type': 'application/json' };
            if (proofToken) headers2['x-passkey-proof'] = proofToken;
            if (contentHash) headers2['x-content-hash'] = contentHash;
            const r2 = await fetch('/api/decisions/decide', {
              method: 'POST',
              headers: headers2,
              body: JSON.stringify({ task_id: currentOpsDetailTaskId, decision: dec2, von: 'kanban', ...(contentHash ? { content_hash: contentHash } : {}) }),
              signal: AbortSignal.timeout(40000)
            });
            const d2 = await r2.json().catch(() => ({}));
            if (r2.ok) {
              if (typeof showArchonToast === 'function') {
                showArchonToast(`Entscheidung ${dec2 === 'approve' ? 'freigegeben' : 'abgelehnt'} — Kanban: ${d2.kanban_status || newStatus}`, 'success');
              }
              await loadOperationsData();
              await openTaskDetailModal(currentOpsDetailTaskId);
            } else if (typeof showArchonToast === 'function') {
              showArchonToast(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + (d2.detail || r2.status), 'error');
            }
            return;
          }
        }
        const res = await fetch(`/api/operations/kanban/tasks/${currentOpsDetailTaskId}/status`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: newStatus })
        });
        if (res.ok) {
          if (typeof showArchonToast === 'function') {
            showArchonToast(kanT('ui.operations_kanban.status_updated', "Status auf '{status}' aktualisiert.", { status: newStatus }), 'success');
          }
          await loadOperationsData();
        }
      } catch (err) {
        console.error("Status update error:", err);
      }
    }

    async function submitTaskDetailComment() {
      if (!currentOpsDetailTaskId) return;
      const input = document.getElementById('ops-detail-new-comment-input');
      const body = input ? input.value.trim() : '';
      if (!body) return;

      try {
        const res = await fetch(`/api/operations/kanban/tasks/${currentOpsDetailTaskId}/comments`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            author: 'Master Architect',
            body: body
          })
        });
        if (res.ok) {
          if (input) input.value = '';
          await openTaskDetailModal(currentOpsDetailTaskId);
          await loadOperationsData();
        }
      } catch (err) {
        console.error("Comment submit error:", err);
      }
    }
    window.archiveKanbanTask = async function(e, taskId) {
      e.stopPropagation();
      if (!confirm(kanT('ui.operations_kanban.confirm_archive_task', 'Task {id} wirklich ins Archiv verschieben?', { id: taskId }))) return;
      try {
        const res = await fetch('/api/operations/kanban/tasks/' + taskId + '/status', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'archived' })
        });
        if (res.ok) {
          if (typeof showArchonToast === 'function') showArchonToast('Task ' + taskId + ' archiviert.', 'success');
          loadOperationsData(false);
        }
      } catch (err) {
        console.error("Archive error:", err);
      }
    };

    window.opsQuickAction = async function(action) {
      if (!currentOpsDetailTaskId) return;
      const tid = currentOpsDetailTaskId;
      if (action === 'retry') {
        try {
          await fetch(`/api/operations/kanban/tasks/${tid}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ author: 'Archon Orchestrator', body: kanT('ui.operations_kanban.task_retried', 'Task wurde manuell neu gestartet (Retry).') })
          });
        } catch (_) {}
        await updateCurrentTaskStatus('todo');
        await openTaskDetailModal(tid);
        if (typeof showArchonToast === 'function') showArchonToast(kanT('ui.operations_kanban.task_reset_todo', 'Task {id} auf To-Do zurückgesetzt.', { id: tid }), 'success');
      } else if (action === 'request_changes') {
        const reason = prompt(kanT('ui.operations_kanban.rework_prompt', 'Welche Nachbesserungen oder Korrekturen werden benötigt?'));
        if (!reason || !reason.trim()) return;
        try {
          await fetch(`/api/operations/kanban/tasks/${tid}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ author: 'Archon Orchestrator', body: `[NACHBESSERUNG ANGEFORDERT]: ${reason.trim()}` })
          });
        } catch (_) {}
        await updateCurrentTaskStatus('todo');
        await openTaskDetailModal(tid);
        if (typeof showArchonToast === 'function') showArchonToast(kanT('ui.operations_kanban.rework_requested', 'Nachbesserung angefordert — Task {id} auf To-Do gesetzt.', { id: tid }), 'info');
      } else if (action === 'archive') {
        if (!confirm(kanT('ui.operations_kanban.confirm_archive_task', 'Task {id} wirklich ins Archiv verschieben?', { id: tid }))) return;
        await updateCurrentTaskStatus('archived');
        closeTaskDetailModal();
        if (typeof showArchonToast === 'function') showArchonToast(kanT('ui.operations_kanban.task_archived', 'Task {id} archiviert.', { id: tid }), 'success');
      }
    };




    function onOndEditProviderChange(provider, currentModel = '') {
      const presetEl = document.getElementById('ond-edit-model-preset');
      if (!presetEl) return;
      const p = (provider || 'openrouter').toLowerCase();
      let list = [];
      if (typeof PROVIDER_MODELS_CATALOG !== 'undefined' && PROVIDER_MODELS_CATALOG[p]) {
        list = PROVIDER_MODELS_CATALOG[p].map(m => typeof m === 'string' ? { id: m, label: m } : m);
      } else {
        list = [
          { id: 'deepseek/deepseek-v4-flash-0731', label: 'DeepSeek V4 Flash' },
          { id: 'deepseek/deepseek-chat', label: 'DeepSeek V3' },
          { id: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet' },
          { id: 'google/gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
          { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
          { id: 'openai/gpt-4o', label: 'GPT-4o' },
          { id: 'openai/o3-mini', label: 'o3-mini' }
        ];
      }
      presetEl.innerHTML = '<option value="">' + kanT('ui.operations_kanban.choose_model', 'Modell wählen...') + '</option>';
      list.forEach(item => {
        const opt = document.createElement('option');
        opt.value = item.id;
        opt.textContent = (typeof window.formatModelOptionWithPrice === 'function')
          ? window.formatModelOptionWithPrice(item.id, item.label || item.id)
          : (item.label || item.id);
        if (currentModel && item.id === currentModel) opt.selected = true;
        presetEl.appendChild(opt);
      });
    }
    window.onOndEditProviderChange = onOndEditProviderChange;

    window.submitOpsTaskFeedback = async function(score) {
      if (!currentOpsDetailTaskId) return;
      const comment = document.getElementById('ops-feedback-comment-input')?.value || '';
      const correction = document.getElementById('ops-feedback-correction-input')?.value || '';
      const statusEl = document.getElementById('ops-detail-feedback-status');
      if (statusEl) statusEl.textContent = 'Speichere Feedback...';
      try {
        const res = await fetch('/api/operations/feedback', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task_id: currentOpsDetailTaskId,
            agent_id: typeof currentOpsDetailTaskAssignee !== 'undefined' ? currentOpsDetailTaskAssignee : 'default',
            score: score,
            comment: comment,
            corrected_text: correction,
            source: 'kanban_modal'
          })
        });
        const d = await res.json();
        if (res.ok && d.status === 'success') {
          if (typeof showArchonToast === 'function') {
            showArchonToast(score > 0 ? kanT('ui.operations_kanban.feedback_positive', 'Feedback erfasst: Positiv') : kanT('ui.operations_kanban.feedback_gold', 'Feedback erfasst: Neuer Gold-Standard Testfall generiert'), 'success');
          }
          if (statusEl) {
            statusEl.innerHTML = score > 0 
              ? '<span class="text-emerald-500 font-bold">✅ Positiv erfasst</span>' 
              : `<span class="text-rose-500 font-bold">⚠️ Als Testfall hinterlegt (${d.auto_eval_case_id || 'Gold-Case'})</span>`;
          }
        } else {
          if (statusEl) statusEl.textContent = kanT('ui.operations_kanban.save_error', 'Fehler beim Speichern');
        }
      } catch (err) {
        if (statusEl) statusEl.textContent = kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + err;
      }
    };



    // =========================================================================
    // KANBAN BULK ACTIONS & 10-MINUTEN UNDO (t-c2b384)
    // =========================================================================

    window.handleOpsKanbanCardClick = function(event, taskId) {
      const isCheckbox = event.target.closest('.kanban-card-checkbox');
      if (event.ctrlKey || event.metaKey || isCheckbox) {
        event.preventDefault();
        event.stopPropagation();
        toggleOpsTaskSelection(taskId);
        return;
      }
      if (event.shiftKey && lastSelectedTaskId) {
        event.preventDefault();
        event.stopPropagation();
        selectOpsTaskRange(lastSelectedTaskId, taskId);
        return;
      }
      // Wenn nichts selektiert oder normaler Klick: Detail-Modal öffnen
      openTaskDetailModal(taskId);
    };

    window.toggleOpsTaskSelection = function(taskId) {
      if (!selectedOpsTaskIds) selectedOpsTaskIds = new Set();
      if (selectedOpsTaskIds.has(taskId)) {
        selectedOpsTaskIds.delete(taskId);
      } else {
        selectedOpsTaskIds.add(taskId);
        lastSelectedTaskId = taskId;
      }
      updateOpsKanbanBulkToolbar();
      updateSelectedCardVisuals();
    };

    window.selectOpsTaskRange = function(startId, endId) {
      const cards = Array.from(document.querySelectorAll('#ops-kanban-columns-container [data-task-id]'));
      const cardIds = cards.map(c => c.getAttribute('data-task-id')).filter(Boolean);
      const startIdx = cardIds.indexOf(startId);
      const endIdx = cardIds.indexOf(endId);
      if (startIdx === -1 || endIdx === -1) {
        toggleOpsTaskSelection(endId);
        return;
      }
      const min = Math.min(startIdx, endIdx);
      const max = Math.max(startIdx, endIdx);
      for (let i = min; i <= max; i++) {
        selectedOpsTaskIds.add(cardIds[i]);
      }
      lastSelectedTaskId = endId;
      updateOpsKanbanBulkToolbar();
      updateSelectedCardVisuals();
    };

    window.clearOpsKanbanSelection = function() {
      selectedOpsTaskIds.clear();
      lastSelectedTaskId = null;
      closeAllBulkMenus();
      updateOpsKanbanBulkToolbar();
      updateSelectedCardVisuals();
    };

    function updateSelectedCardVisuals() {
      const cards = document.querySelectorAll('#ops-kanban-columns-container [data-task-id]');
      cards.forEach(card => {
        const tid = card.getAttribute('data-task-id');
        const isSel = selectedOpsTaskIds.has(tid);
        const cb = card.querySelector('.kanban-card-checkbox');
        if (isSel) {
          card.classList.add('ring-2', 'ring-indigo-500', 'border-indigo-500', 'bg-indigo-50/40');
          card.classList.remove('border-[var(--border)]');
          if (cb) {
            cb.className = "kanban-card-checkbox w-4 h-4 rounded-full border bg-indigo-600 border-indigo-600 text-white shadow-2xs flex items-center justify-center transition-all cursor-pointer mr-1 shrink-0";
            cb.innerHTML = '<svg class="w-2.5 h-2.5 stroke-current stroke-3 fill-none" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"></polyline></svg>';
          }
        } else {
          card.classList.remove('ring-2', 'ring-indigo-500', 'border-indigo-500', 'bg-indigo-50/40');
          card.classList.add('border-[var(--border)]');
          if (cb) {
            cb.className = "kanban-card-checkbox w-4 h-4 rounded-full border border-[var(--border)] bg-[var(--background)] hover:border-indigo-400 opacity-60 group-hover:opacity-100 flex items-center justify-center transition-all cursor-pointer mr-1 shrink-0";
            cb.innerHTML = '';
          }
        }
      });
    }

    window.updateOpsKanbanBulkToolbar = function() {
      const bar = document.getElementById('ops-kanban-bulk-toolbar');
      const countEl = document.getElementById('ops-kanban-bulk-count');
      if (!bar) return;

      const count = selectedOpsTaskIds.size;
      if (count > 0) {
        bar.classList.remove('hidden');
        if (countEl) countEl.innerText = `${count} ${count === 1 ? kanT('ui.operations_kanban.task', 'Aufgabe') : kanT('ui.operations_kanban.tasks', 'Aufgaben')} markiert`;
        populateBulkAssignMenu();
        if (window.lucide) lucide.createIcons();
      } else {
        bar.classList.add('hidden');
        closeAllBulkMenus();
      }
    };

    function closeAllBulkMenus() {
      document.getElementById('ops-bulk-move-menu')?.classList.add('hidden');
      document.getElementById('ops-bulk-assign-menu')?.classList.add('hidden');
      document.getElementById('ops-bulk-tag-menu')?.classList.add('hidden');
    }

    window.toggleOpsBulkMoveMenu = function(force) {
      const menu = document.getElementById('ops-bulk-move-menu');
      if (!menu) return;
      const isHidden = menu.classList.contains('hidden');
      closeAllBulkMenus();
      if (typeof force === 'boolean' ? force : isHidden) {
        menu.classList.remove('hidden');
      }
    };

    window.toggleOpsBulkAssignMenu = function(force) {
      const menu = document.getElementById('ops-bulk-assign-menu');
      if (!menu) return;
      const isHidden = menu.classList.contains('hidden');
      closeAllBulkMenus();
      if (typeof force === 'boolean' ? force : isHidden) {
        menu.classList.remove('hidden');
        populateBulkAssignMenu();
      }
    };

    window.toggleOpsBulkTagMenu = function(force) {
      const menu = document.getElementById('ops-bulk-tag-menu');
      if (!menu) return;
      const isHidden = menu.classList.contains('hidden');
      closeAllBulkMenus();
      if (typeof force === 'boolean' ? force : isHidden) {
        menu.classList.remove('hidden');
        document.getElementById('ops-bulk-tag-input')?.focus();
      }
    };

    function populateBulkAssignMenu() {
      const menu = document.getElementById('ops-bulk-assign-menu');
      if (!menu) return;
      let profiles = (typeof opsOrgData !== 'undefined' && opsOrgData && opsOrgData.nodes) ? opsOrgData.nodes : [];
      if (!profiles || profiles.length === 0) {
        // Fallback bekannte Agenten
        profiles = [
          { id: 'default', person_name: 'Default (Hermes)', avatar: '/static/avatars/avatar_001.jpg' },
          { id: 'robert', person_name: 'Robert (CEO)', avatar: '/static/avatars/avatar_002.jpg' },
          { id: 'katharina', person_name: 'Katharina Völk (QM)', avatar: '/static/avatars/avatar_003.jpg' },
          { id: 'founder', person_name: 'Alex Rivera (Founder)', avatar: '/static/avatars/avatar_004.jpg' }
        ];
      }

      menu.innerHTML = `
        <div class="px-2 py-1 text-[10px] font-bold text-[var(--muted-foreground)] uppercase tracking-wider">${kanT('ui.operations_kanban.assign_agent', 'Agent zuweisen')}</div>
        <button type="button" onclick="executeBulkAssign('')" class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
          <span class="w-5 h-5 rounded-full bg-[var(--secondary)] border border-[var(--border)] flex items-center justify-center text-[10px]">✕</span>
          <span class="truncate">${kanT('ui.operations_kanban.unassigned', 'Nicht zugewiesen')}</span>
        </button>
        ${profiles.map(p => `
          <button type="button" onclick="executeBulkAssign('${opsEscapeHtml(p.id)}')" class="w-full text-left px-2 py-1.5 rounded-lg hover:bg-[var(--secondary)] flex items-center gap-2 cursor-pointer">
            <img src="${p.avatar || '/static/avatars/avatar_001.jpg'}" class="w-5 h-5 rounded-full object-cover shrink-0 border border-[var(--border)]">
            <span class="truncate font-semibold">${opsEscapeHtml(p.person_name || p.name || p.id)}</span>
          </button>
        `).join('')}
      `;
    }

    // 1. Bulk Move
    window.executeBulkMove = async function(targetStatus) {
      const taskIds = Array.from(selectedOpsTaskIds);
      if (taskIds.length === 0) return;
      closeAllBulkMenus();

      try {
        const res = await fetch('/api/operations/kanban/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task_ids: taskIds,
            action: 'move',
            payload: { status: targetStatus }
          })
        });
        const data = await res.json();
        if (data.status === 'success') {
          clearOpsKanbanSelection();
          loadOperationsData();
          startOpsUndoTimer(data.undo_token, data.expires_in_seconds, kanT('ui.operations_kanban.tasks_moved', '{count} Aufgaben verschoben', { count: data.affected_count }));
        } else {
          alert(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + (data.detail || kanT('ui.operations_kanban.move_failed', 'Konnte nicht verschoben werden')));
        }
      } catch (err) {
        console.error('Bulk move error:', err);
      }
    };

    // 2. Bulk Assign
    window.executeBulkAssign = async function(assigneeId) {
      const taskIds = Array.from(selectedOpsTaskIds);
      if (taskIds.length === 0) return;
      closeAllBulkMenus();

      try {
        const res = await fetch('/api/operations/kanban/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task_ids: taskIds,
            action: 'assign',
            payload: { assignee: assigneeId }
          })
        });
        const data = await res.json();
        if (data.status === 'success') {
          clearOpsKanbanSelection();
          loadOperationsData();
          startOpsUndoTimer(data.undo_token, data.expires_in_seconds, kanT('ui.operations_kanban.tasks_assigned', '{count} Aufgaben zugewiesen', { count: data.affected_count }));
        } else {
          alert(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + (data.detail || 'Zuweisung fehlgeschlagen'));
        }
      } catch (err) {
        console.error('Bulk assign error:', err);
      }
    };

    // 3. Bulk Tag
    window.executeBulkTag = async function(mode) {
      const taskIds = Array.from(selectedOpsTaskIds);
      if (taskIds.length === 0) return;
      const tagInput = document.getElementById('ops-bulk-tag-input');
      const tag = tagInput ? tagInput.value.trim() : '';
      if (!tag) {
        alert(kanT('ui.operations_kanban.tag_name_required', 'Bitte gib einen Tag-Namen ein.'));
        return;
      }
      closeAllBulkMenus();

      try {
        const res = await fetch('/api/operations/kanban/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task_ids: taskIds,
            action: 'tag',
            payload: { tag: tag, tag_mode: mode }
          })
        });
        const data = await res.json();
        if (data.status === 'success') {
          if (tagInput) tagInput.value = '';
          clearOpsKanbanSelection();
          loadOperationsData();
          startOpsUndoTimer(data.undo_token, data.expires_in_seconds, kanT('ui.operations_kanban.tasks_tagged', '{count} Aufgaben getaggt (#{tag})', { count: data.affected_count, tag: tag }));
        } else {
          alert(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + (data.detail || 'Taggen fehlgeschlagen'));
        }
      } catch (err) {
        console.error('Bulk tag error:', err);
      }
    };

    // 4. Bulk Delete / Archive
    window.executeBulkDelete = async function() {
      const taskIds = Array.from(selectedOpsTaskIds);
      if (taskIds.length === 0) return;
      if (!confirm(kanT('ui.operations_kanban.confirm_bulk_archive', '{count} ausgewählte Aufgaben archivieren? (Kann 10 Minuten lang rückgängig gemacht werden)', { count: taskIds.length }))) return;
      closeAllBulkMenus();

      try {
        const res = await fetch('/api/operations/kanban/bulk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task_ids: taskIds,
            action: 'delete'
          })
        });
        const data = await res.json();
        if (data.status === 'success') {
          clearOpsKanbanSelection();
          loadOperationsData();
          startOpsUndoTimer(data.undo_token, data.expires_in_seconds, kanT('ui.operations_kanban.tasks_archived', '{count} Aufgaben archiviert', { count: data.affected_count }));
        } else {
          alert(kanT('ui.operations_kanban.error_prefix', 'Fehler: ') + (data.detail || 'Archivieren fehlgeschlagen'));
        }
      } catch (err) {
        console.error('Bulk delete error:', err);
      }
    };

    // 10-Minuten Undo Timer & Trigger
    window.startOpsUndoTimer = function(token, ttlSeconds, actionLabel) {
      opsBulkUndoToken = token;
      opsBulkUndoExpiresAt = Date.now() + (ttlSeconds || 600) * 1000;

      if (opsBulkUndoTimerInterval) {
        clearInterval(opsBulkUndoTimerInterval);
      }

      const toast = document.getElementById('ops-kanban-undo-toast');
      const msgEl = document.getElementById('ops-kanban-undo-msg');
      const timerEl = document.getElementById('ops-kanban-undo-timer');
      if (!toast) return;

      if (msgEl) msgEl.innerText = actionLabel || kanT('ui.operations_kanban.action_done', 'Aktion ausgeführt');
      toast.classList.remove('hidden');

      function updateCountdown() {
        const remainingMs = opsBulkUndoExpiresAt - Date.now();
        if (remainingMs <= 0) {
          clearInterval(opsBulkUndoTimerInterval);
          dismissOpsUndoToast();
          return;
        }
        const totalSec = Math.floor(remainingMs / 1000);
        const mins = Math.floor(totalSec / 60);
        const secs = totalSec % 60;
        if (timerEl) {
          timerEl.innerText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        }
      }

      updateCountdown();
      opsBulkUndoTimerInterval = setInterval(updateCountdown, 1000);
      if (window.lucide) lucide.createIcons();
    };

    window.triggerOpsBulkUndo = async function() {
      if (!opsBulkUndoToken) return;
      try {
        const res = await fetch('/api/operations/kanban/bulk/undo', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ undo_token: opsBulkUndoToken })
        });
        const data = await res.json();
        if (data.status === 'success') {
          dismissOpsUndoToast();
          if (typeof showNotification === 'function') {
            showNotification(kanT('ui.operations_kanban.undo', 'Rückgängig'), data.message || kanT('ui.operations_kanban.action_undone', 'Aktion rückgängig gemacht.'), 'success');
          } else {
            alert(data.message || kanT('ui.operations_kanban.action_undone', 'Aktion rückgängig gemacht.'));
          }
          loadOperationsData();
        } else {
          alert('Undo fehlgeschlagen: ' + (data.detail || data.message));
        }
      } catch (err) {
        console.error('Undo error:', err);
      }
    };

    window.dismissOpsUndoToast = function() {
      const toast = document.getElementById('ops-kanban-undo-toast');
      if (toast) toast.classList.add('hidden');
      if (opsBulkUndoTimerInterval) {
        clearInterval(opsBulkUndoTimerInterval);
        opsBulkUndoTimerInterval = null;
      }
      opsBulkUndoToken = null;
    };

    // ESC-Key Event-Listener
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && selectedOpsTaskIds && selectedOpsTaskIds.size > 0) {
        clearOpsKanbanSelection();
      }
    });


    // =========================================================================
    // VARIANTE A: KOMMUNIKATION MODE TOGGLE & BOT SCREEN CONTROLLER
    // =========================================================================

    let currentCommViewMode = "chat"; // "chat" | "screen"
    let _commSseBound = false;

    function setCommViewMode(mode) {
      currentCommViewMode = mode;
      const chatView = document.getElementById("ops-comm-chat-view");
      const screenView = document.getElementById("ops-comm-screen-view");
      const btnChat = document.getElementById("btn-comm-mode-chat");
      const btnScreen = document.getElementById("btn-comm-mode-screen");
      const titleEl = document.getElementById("ops-comm-active-title");

      if (mode === "screen") {
        if (chatView) chatView.classList.add("hidden");
        if (screenView) screenView.classList.remove("hidden");
        if (btnChat) btnChat.className = "px-3 py-1 rounded-lg font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition flex items-center gap-1.5 cursor-pointer";
        if (btnScreen) btnScreen.className = "px-3 py-1 rounded-lg font-bold bg-[var(--card)] text-[var(--foreground)] shadow-xs transition flex items-center gap-1.5 cursor-pointer relative";
        if (titleEl) titleEl.innerText = "🖥 Hermes Bot Screen (Headless Xfce & Virtual Desktop)";
        refreshBotScreen();
      } else {
        if (chatView) chatView.classList.remove("hidden");
        if (screenView) screenView.classList.add("hidden");
        if (btnChat) btnChat.className = "px-3 py-1 rounded-lg font-bold bg-[var(--card)] text-[var(--foreground)] shadow-xs transition flex items-center gap-1.5 cursor-pointer";
        if (btnScreen) btnScreen.className = "px-3 py-1 rounded-lg font-medium text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition flex items-center gap-1.5 cursor-pointer relative";
        if (titleEl) titleEl.innerText = kanT('ui.operations_kanban.radio_total', "📡 Gesamt-Funkverkehr aller Agenten");
      }
      if (window.lucide) lucide.createIcons();
    }

    async function refreshBotScreen() {
      try {
        const res = await fetch("/api/operations/bot-screen/status");
        if (!res.ok) return;
        const state = await res.json();
        const banner = document.getElementById("bot-takeover-alert-banner");
        const reasonEl = document.getElementById("bot-takeover-reason");
        const badge = document.getElementById("comm-takeover-badge");
        const urlBar = document.getElementById("bot-screen-url-bar");

        if (urlBar && state.current_url) urlBar.innerText = state.current_url;
        if (state.takeover_requested) {
          if (banner) banner.classList.remove("hidden");
          if (badge) badge.classList.remove("hidden");
          if (reasonEl) reasonEl.innerText = state.takeover_reason || kanT('ui.operations_kanban.captcha_block', "Captcha oder 2FA-Schranke erfordert Eingriff");
        } else {
          if (banner) banner.classList.add("hidden");
          if (badge) badge.classList.add("hidden");
        }
      } catch (e) {
        console.warn("Bot screen refresh error:", e);
      }
    }

    async function resumeBotTakeover() {
      try {
        const res = await fetch("/api/operations/bot-screen/takeover/resume", { method: "POST" });
        if (res.ok) {
          const banner = document.getElementById("bot-takeover-alert-banner");
          const badge = document.getElementById("comm-takeover-badge");
          if (banner) banner.classList.add("hidden");
          if (badge) badge.classList.add("hidden");
          alert(kanT('ui.operations_kanban.takeover_released', "Human Takeover erfolgreich freigegeben! Der Agent setzt seine Arbeit autonom fort."));
        }
      } catch (e) {
        alert(kanT('ui.operations_kanban.takeover_error', "Fehler beim Freigeben des Agenten."));
      }
    }

    // C21: `solveSimulatedCaptcha()` entfernt — toter Code, der eine Erfolgs-
    // verifikation simulierte, ohne dass eine echte Pruefung stattfand.

    async function handleBotScreenClick(e) {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = Math.round(e.clientX - rect.left);
      const y = Math.round(e.clientY - rect.top);
      // C21: die Antwort nicht mehr verwerfen — der User muss sehen, dass
      // ohne Computer-Use-Runtime NICHTS ausgefuehrt wurde.
      const banner = document.getElementById("bot-takeover-alert-banner");
      const reasonEl = document.getElementById("bot-takeover-reason");
      const show = (msg) => {
        if (reasonEl) reasonEl.innerText = msg;
        if (banner) banner.classList.remove("hidden");
      };
      try {
        const res = await fetch("/api/operations/bot-screen/interact", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "click", x, y })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          show(data.detail || "Interaktion abgelehnt.");
        } else if (data.simulation) {
          show(data.reason || "Simulation — keine echte Interaktion ausgefuehrt.");
        }
      } catch (err) {
        show("Bot-Screen nicht erreichbar — Interaktion nicht ausgefuehrt.");
      }
    }

    // =========================================================================
    // REALTIME FUNKVERKEHR — gemeinsamer archon:sse-Bus (F-061)
    // =========================================================================
    // Frueher: zweite EventSource('/api/operations/comm-feed/stream') mit
    // eigenem SQLite-Poll pro Client. Jetzt: der zentrale Server-Bridge-Poller
    // broadcastet 'comm_message' auf den einen archon:sse-Bus; wir lauschen nur.
    function initCommRealtimeStream() {
      if (window.archonSSEBus && typeof window.archonSSEBus.ensure === "function") {
        window.archonSSEBus.ensure();
      }
      if (_commSseBound) return;
      _commSseBound = true;
      window.addEventListener("archon:sse", function (event) {
        try {
          const msg = event && event.detail;
          if (!msg || msg.type !== "comm_message") return;
          const data = msg.data || {};
          if (data.type === "new_message") {
            appendRealtimeCommMessage(data);
            if (data.takeover_requested) {
              const badge = document.getElementById("comm-takeover-badge");
              if (badge) badge.classList.remove("hidden");
            }
          }
        } catch (err) {
          console.warn("[Comm-Feed SSE] Event-Verarbeitung fehlgeschlagen:", err);
        }
      });
    }

    function appendRealtimeCommMessage(item) {
      const messagesContainer = document.getElementById('ops-comm-messages');
      if (!messagesContainer) return;

      const card = document.createElement("div");
      card.className = "p-3 rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-xs font-sans text-xs flex items-start gap-3 animate-in fade-in duration-150";
      const rawAvatar = String(item.author_avatar || '/static/avatars/avatar_001.jpg');
      const safeAvatar = (rawAvatar.startsWith('/') || rawAvatar.startsWith('http://') || rawAvatar.startsWith('https://'))
        ? escapeHtml(rawAvatar) : '/static/avatars/avatar_001.jpg';
      card.innerHTML = `
        <img src="${safeAvatar}" class="w-7 h-7 rounded-full object-cover shrink-0 border border-[var(--border)] mt-0.5" />
        <div class="flex-1 min-w-0">
          <div class="flex items-center justify-between pb-1 border-b border-[var(--border)] mb-1.5">
            <span class="font-bold text-[var(--foreground)] font-mono">${escapeHtml(item.author_name || item.author_id)}</span>
            <span class="text-[10px] text-[var(--muted-foreground)] font-mono">${escapeHtml(item.timestamp || 'jetzt')}</span>
          </div>
          <div class="text-[11.5px] leading-relaxed text-[var(--foreground)] whitespace-pre-wrap select-text">${escapeHtml(item.message || '')}</div>
          ${item.takeover_requested ? `
            <div class="mt-2 pt-2 border-t border-rose-500/20 flex items-center justify-between">
              <span class="text-rose-500 font-bold text-[10.5px]">🚨 Eingriff erforderlich</span>
              <button onclick="setCommViewMode('screen')" class="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-mono font-bold text-[10px] cursor-pointer">
                ${kanT('ui.operations_kanban.switch_bot_screen', '🖥 Zum Bot Screen wechseln')}
              </button>
            </div>
          ` : ''}
        </div>
      `;
      messagesContainer.appendChild(card);
      // Audit v3 2.3: SSE-Feed kumuliert sonst unbegrenzt im DOM
      const MAX_COMM_CARDS = 200;
      while (messagesContainer.children.length > MAX_COMM_CARDS) {
        messagesContainer.removeChild(messagesContainer.firstElementChild);
      }
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }


    // =========================================================================
    // MULTI-AGENTEN GRUPPENCHAT KANAL-STEUERUNG (#all-stream, #boardroom, #projekte)
    // =========================================================================
    let currentCommChannel = "all"; // "all" | "boardroom" | "projects"

    function switchCommChannel(channel) {
      currentCommChannel = channel;
      const btnAll = document.getElementById("comm-channel-btn-all");
      const btnBoardroom = document.getElementById("comm-channel-btn-boardroom");
      const btnProjects = document.getElementById("comm-channel-btn-projects");
      const titleEl = document.getElementById("ops-comm-active-title");
      const descEl = document.getElementById("ops-comm-active-desc");

      const btns = { all: btnAll, boardroom: btnBoardroom, projects: btnProjects };
      Object.keys(btns).forEach(k => {
        const b = btns[k];
        if (!b) return;
        if (k === channel) {
          b.className = "w-full px-2.5 py-2 rounded-xl text-left text-xs font-mono transition cursor-pointer flex items-center justify-between bg-indigo-600 text-white font-bold shadow-xs";
        } else {
          b.className = "w-full px-2.5 py-2 rounded-xl text-left text-xs font-mono transition cursor-pointer flex items-center justify-between hover:bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)]";
        }
      });

      if (channel === "boardroom") {
        if (titleEl) titleEl.innerText = "🏛 #boardroom — Live-Debatten & Meta-Reasoning";
        if (descEl) descEl.innerText = kanT('ui.operations_kanban.decision_transcripts', "· Transkripte der Decision Engine");
      } else if (channel === "projects") {
        if (titleEl) titleEl.innerText = kanT('ui.operations_kanban.channel_projects', "📁 #projekte-tasks — Projektbezogene Übergaben");
        if (descEl) descEl.innerText = "· Tasks nach eindeutigen IDs";
      } else {
        if (titleEl) titleEl.innerText = kanT('ui.operations_kanban.channel_all', "📡 #all-stream — Gesamt-Funkverkehr aller Agenten");
        if (descEl) descEl.innerText = kanT('ui.operations_kanban.streaming_active', "· Echtzeit-Streaming aktiv");
      }

      // Re-filter feed based on channel
      if (typeof opsCommData !== "undefined" && opsCommData) {
        renderOperationsCommFeedFiltered(opsCommData);
      }
      if (window.lucide) lucide.createIcons();
    }

    // Echte Schema-Felder statt Substring-Heuristik: task_events.kind ist
    // 'boardroom_turn' (siehe core_dispatcher.py) und der payload-Zielkanal
    // wird als target_id='boardroom' ausgeliefert (operations_org.py).
    function isBoardroomCommItem(i) {
      if (!i) return false;
      return i.kind === 'boardroom_turn' || i.channel === 'boardroom' || i.target_id === 'boardroom';
    }

    function renderOperationsCommFeedFiltered(commData) {
      if (!commData || !commData.feed) return;
      let items = commData.feed;

      if (currentCommChannel === "boardroom") {
        items = items.filter(isBoardroomCommItem);
      } else if (currentCommChannel === "projects") {
        items = items.filter(i => i.task_id && !isBoardroomCommItem(i) && i.task_id !== "system_broadcast");
      }

      if (activeCommFilter) {
        items = items.filter(i => i.author_id === activeCommFilter || i.target_id === activeCommFilter);
      }

      const messagesContainer = document.getElementById('ops-comm-messages');
      if (!messagesContainer) return;

      if (items.length === 0) {
        messagesContainer.innerHTML = `
          <div class="h-64 flex flex-col items-center justify-center text-center p-6 text-[var(--muted-foreground)] font-mono">
            <i data-lucide="message-square-off" class="w-8 h-8 mb-2 opacity-40"></i>
            <span class="text-xs">${kanT('ui.operations_kanban.no_channel_messages', 'Keine Nachrichten für den Kanal #{channel} gefunden.', { channel: currentCommChannel })}</span>
          </div>
        `;
        if (window.lucide) lucide.createIcons();
        return;
      }

      messagesContainer.innerHTML = items.map(item => {
        const isBoardroom = isBoardroomCommItem(item);
        return `
          <div class="p-3 rounded-xl bg-[var(--card)] border border-[var(--border)] shadow-xs font-sans text-xs flex items-start gap-3">
            <img src="${opsEscapeHtml(item.author_avatar || '/static/avatars/avatar_001.jpg')}" class="w-7 h-7 rounded-full object-cover shrink-0 border border-[var(--border)] mt-0.5" />
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between pb-1 border-b border-[var(--border)] mb-1.5 font-mono">
                <div class="flex items-center gap-1.5 truncate">
                  <span class="font-bold text-[var(--foreground)]">${opsEscapeHtml(item.author_name || item.author_id || '')}</span>
                  ${isBoardroom ? '<span class="text-[9px] px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-500 font-bold uppercase">Boardroom</span>' : ''}
                  ${item.task_id ? `<span class="text-[9px] px-1.5 py-0.2 rounded bg-zinc-200 dark:bg-zinc-800 text-[var(--muted-foreground)] font-mono truncate">#${opsEscapeHtml(item.task_id)}</span>` : ''}
                </div>
                <span class="text-[10px] text-[var(--muted-foreground)] shrink-0">${opsEscapeHtml(item.timestamp || 'jetzt')}</span>
              </div>
              <div class="text-[11.5px] leading-relaxed text-[var(--foreground)] whitespace-pre-wrap select-text">${opsEscapeHtml(item.message || '')}</div>
            </div>
          </div>
        `;
      }).join('');
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
      if (window.lucide) lucide.createIcons();
    }

    // Expose functions globally for index.html and onclick handlers
    window.openTaskDetailModal = openTaskDetailModal; // 19.11.2026: fuer Projekt-Detail-Modal (Subtask-Direktklick)
    window.openOpsTaskDetailModal = openTaskDetailModal;
    window.setOperationsTab = setOperationsTab;
    window._opsKanbanSetTab = setOperationsTab;
    window.loadOperationsData = loadOperationsData;
    window.renderOperationsKanban = renderOperationsKanban;
    window.loadOrgHierarchyData = loadOrgHierarchyData;
    window.renderOpsOrgFlowchart = renderOpsOrgFlowchart;
    window.renderOperationsOrgChart = renderOperationsOrgChart;
    window.setOpsOrgViewMode = setOpsOrgViewMode;

