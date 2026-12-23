
    // --- i18n-Helfer (Tranche t5) -------------------------------------------
    // chatT() liefert den Katalogtext mit PFLICHT-Fallback: fehlt der Key in der
    // aktiven Sprache und in de, bleibt der deutsche Text stehen - nie "".
    // {platzhalter} werden aus params gefuellt (Zahlen stehen nie im Key).
    function chatT(key, fallback, params) {
      const i18n = window.archonI18n;
      let text = i18n ? i18n.t(key, fallback) : fallback;
      if (params) {
        Object.keys(params).forEach(name => {
          text = text.split(`{${name}}`).join(String(params[name]));
        });
      }
      return text;
    }
    // chatLocale() ist das Sprach-Tag fuer Intl/toLocaleDateString: die
    // Datumsausgabe folgt dem Katalog statt eines festen "de-DE".
    function chatLocale() {
      return (window.archonI18n && window.archonI18n.currentLang) || "de";
    }

    // ==========================================
    // NATIVE MASTER CHAT & MISSIONS-MODUS ENGINE
    // ==========================================
    let masterChatProfiles = [];
    let masterChatSessions = [];
    let currentMasterChatProfileId = "default";
    let currentMasterChatSessionId = "";
    let currentMasterChatMode = "direct"; // 'direct' | 'mission'
    let currentMasterChatProvider = "openrouter";
    let currentMasterChatModel = "meta-llama/llama-3.3-70b-instruct";
    let currentMasterChatAttachments = [];
    window.currentMasterChatAttachments = currentMasterChatAttachments;
    let isMasterChatDictating = false;
    let masterChatDictationRecognition = null;
    let isMasterChatGenerating = false;
    let masterChatInitialized = false;
    let masterChatModelPrices = {};
    let currentMasterChatAgentId = "default"; // Backward compatibility
    let currentMasterChatTab = "agents"; // 'agents' | 'group'
    // Tab-Klassifizierung & Filterlogik
    function isSessionGroupType(sess) {
      if (!sess) return false;
      if (sess.chat_type) return sess.chat_type === "group";
      const s = (sess.source || "").toLowerCase();
      const id = (sess.id || "").toLowerCase();
      const p = (sess.profile_name || "").toLowerCase();
      return s === "paperclip" || s === "boardroom" || s === "multi-agent" || s === "group" || s === "team" || id.startsWith("paperclip:") || id.startsWith("group:") || p === "boardroom" || p === "multi-agent" || p === "team";
    }
    function setMasterChatTab(tab) {
      currentMasterChatTab = tab;
      const tabAgents = document.getElementById("master-chat-tab-agents");
      const tabGroup = document.getElementById("master-chat-tab-group");
      if (tab === "agents") {
        if (tabAgents) {
          tabAgents.className = "flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)]";
        }
        if (tabGroup) {
          tabGroup.className = "flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition flex items-center justify-center gap-1.5 cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] border border-transparent";
        }
      } else {
        if (tabAgents) {
          tabAgents.className = "flex-1 py-1.5 px-2 rounded-md text-xs font-medium transition flex items-center justify-center gap-1.5 cursor-pointer text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:bg-[var(--secondary)] border border-transparent";
        }
        if (tabGroup) {
          tabGroup.className = "flex-1 py-1.5 px-2 rounded-md text-xs font-semibold transition flex items-center justify-center gap-1.5 cursor-pointer bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)]";
        }
      }
      const searchInput = document.getElementById("master-chat-session-search");
      filterMasterChatSessions(searchInput ? searchInput.value : "");
      // Wenn die aktive Session nicht zum gewählten Tab gehört, automatisch wechseln
      const visibleSessions = getMasterChatSessionsForCurrentTab();
      const currentBelongsToTab = visibleSessions.some(s => s && s.id === currentMasterChatSessionId);
      if (!currentBelongsToTab) {
        if (visibleSessions.length > 0) {
          selectMasterChatSession(visibleSessions[0].id);
        } else {
          currentMasterChatSessionId = null;
          renderMasterChatEmptyWelcome();
        }
      }
    }
    function updateMasterChatTabBadges() {
      let agentsCount = 0;
      let groupCount = 0;
      masterChatSessions.forEach(s => {
        if (isSessionGroupType(s)) {
          groupCount++;
        } else {
          agentsCount++;
        }
      });
      const badgeAgents = document.getElementById("master-chat-agents-count");
      const badgeGroup = document.getElementById("master-chat-group-count");
      if (badgeAgents) badgeAgents.textContent = agentsCount;
      if (badgeGroup) badgeGroup.textContent = groupCount;
    }
    function getMasterChatSessionsForCurrentTab(baseList = null) {
      const sourceList = baseList !== null ? baseList : masterChatSessions;
      return sourceList.filter(s => {
        const isGroup = isSessionGroupType(s);
        return currentMasterChatTab === "group" ? isGroup : !isGroup;
      });
    }
    // =========================================================================
    // GEMEINSAMER ARCHON-SSE-BUS — EINZIGE EventSource-Verbindung der static App
    // =========================================================================
    // Vorher hatten chat_engine.js und operations_kanban.js je eine eigene
    // EventSource('/api/v1/events/stream') -> zwei Verbindungen, doppelte Events.
    // Der Bus besitzt jetzt die einzige Verbindung und verteilt geparste Events
    // ueber das window-CustomEvent 'archon:sse'. Consumer lauschen nur zu.
    (function initArchonSSEBus() {
      if (window.archonSSEBus) return;
      var EVENTS_URL = "/api/v1/events/stream";
      var source = null;
      var reconnectTimer = null;

      function ensure() {
        if (source || typeof EventSource === "undefined") return;
        try {
          source = new EventSource(EVENTS_URL);
          source.onmessage = function (e) {
            if (!e.data || e.data.charAt(0) === ":") return;
            var msg = null;
            try { msg = JSON.parse(e.data); } catch (_) { return; }
            if (!msg || !msg.type) return;
            window.dispatchEvent(new CustomEvent("archon:sse", { detail: msg }));
          };
          source.onerror = function () {
            if (source) { source.close(); source = null; }
            if (reconnectTimer) clearTimeout(reconnectTimer);
            reconnectTimer = setTimeout(ensure, 5000);
          };
        } catch (err) {
          source = null;
          console.warn("[Archon SSE] Bus-Initialisierung fehlgeschlagen:", err);
        }
      }

      window.archonSSEBus = { ensure: ensure, url: EVENTS_URL };
    })();

    // ===== P5: kausale Fehlerkette im Chat sichtbar machen ==================
    // Best-Effort-Kennzeichnung ist Pflicht: externe Dienste liefern oft nur
    // eine eigene ID (executionId/completionId) oder gar keine Korrelation.
    // Es wird NIE eine Korrelation erfunden.
    function traceChainSafe(value) {
      return String(value == null ? "" : value)
        .split("|").join(" ").split("]").join(" ")
        .split(String.fromCharCode(10)).join(" ")
        .split(String.fromCharCode(13)).join(" ").trim();
    }
    function traceCorrelationState(data, chains) {
      const d = data || {};
      const explicit = String(d.correlation_state || "").trim().toLowerCase();
      if (explicit === "verified" || explicit === "best_effort" || explicit === "missing") return explicit;
      const states = [];
      chains.forEach(function (chain) {
        (chain || []).forEach(function (node) {
          const corr = node && node.correlation;
          if (!corr) return;
          states.push(String(corr.verification || "missing"));
        });
      });
      if (states.indexOf("verified") >= 0 && d.complete === true) return "verified";
      if (states.indexOf("best_effort") >= 0 || states.indexOf("verified") >= 0) return "best_effort";
      return "missing";
    }
    const TRACE_CORRELATION_LABELS = {
      verified: "Korrelation verifiziert",
      best_effort: "Best-Effort-Korrelation",
      missing: "Keine Korrelation"
    };
    function traceCorrelationLabel(state) {
      return TRACE_CORRELATION_LABELS[state] || TRACE_CORRELATION_LABELS.missing;
    }
    function formatTraceChainMarker(data) {
      const d = data || {};
      const chains = (Array.isArray(d.chains) && d.chains.length) ? d.chains
        : (Array.isArray(d.chain) ? [d.chain] : []);
      const state = traceCorrelationState(d, chains);
      const meta = "[TRACE_ERROR_CHAIN | trace_id=" + (traceChainSafe(d.trace_id) || "unbekannt")
        + " | chains=" + chains.length
        + " | complete=" + (d.complete === true ? "ja" : "nein")
        + " | tree_complete=" + (d.tree_complete === true ? "ja" : "nein")
        + " | correlation=" + state + "]";
      const lines = [meta];
      chains.forEach(function (chain) {
        (chain || []).forEach(function (node, idx) {
          const corr = node.correlation || {};
          const status = String(corr.verification || "missing");
          const kind = status === "verified" ? "verifiziert"
            : status === "best_effort" ? "best-effort" : "keine Korrelation";
          const arrow = new Array(Math.min(idx + 1, 6) + 1).join("↳ ");
          lines.push(arrow + traceChainSafe(node.hop || node.span_type || "archon") + ": "
            + traceChainSafe(node.name) + " · span=" + traceChainSafe(node.span_id)
            + " ← parent=" + traceChainSafe(node.parent_span_id || "—")
            + " · " + traceChainSafe(node.status || "ERROR") + " · Korrelation: " + kind
            + (corr.correlation_id ? " (" + traceChainSafe(corr.source) + "=" + traceChainSafe(corr.correlation_id) + ")" : ""));
          if (corr.detail) lines.push("  " + traceChainSafe(corr.detail));
          if (node.status_message) lines.push("  Fehler: " + traceChainSafe(node.status_message));
        });
      });
      (d.notes || []).forEach(function (note) { lines.push("  Hinweis: " + traceChainSafe(note)); });
      if (!chains.length) lines.push("  Kein lokaler Trace-Baum gefunden — keine Kette erfunden.");
      return lines.join(String.fromCharCode(10));
    }
    window.formatArchonTraceChain = formatTraceChainMarker;
    window.showArchonTraceErrorChain = function (data) {
      try {
        return appendMasterChatMessageBubble(
          "system", formatTraceChainMarker(data), Date.now() / 1000, "trace-chain"
        );
      } catch (e) {
        console.warn("[TraceChain] Fehlerkarte nicht darstellbar:", e);
        return null;
      }
    };
    window.archonTraceErrorChain = {
      format: formatTraceChainMarker,
      show: window.showArchonTraceErrorChain
    };

    // 1. Initialisierung
    let masterChatInitPromise = null;
    let masterChatSSEBound = false;
    function initMasterChatLiveStream() {
      if (!masterChatSSEBound) {
        masterChatSSEBound = true;
        window.addEventListener("archon:sse", function(ev) {
          try {
            const msg = ev && ev.detail;
            if (msg && msg.type === "chat_message_received" && msg.data) {
              if (msg.data.session_id && msg.data.session_id === currentMasterChatSessionId) {
                selectMasterChatSession(currentMasterChatSessionId);
              }
            }
            // M67 (additiv): kompakter Host-State als System-Karte im Chat.
            if (msg && msg.type === "host_state" && typeof msg.marker === "string" && msg.marker) {
              appendMasterChatMessageBubble("system", msg.marker, Date.now() / 1000, "m67");
            }
            // P5: Fehlerkette aus dem Mission-Control-Move als System-Karte.
            if (msg && msg.type === "trace_error_chain" && msg.data) {
              if (typeof window.showArchonTraceErrorChain === "function") {
                window.showArchonTraceErrorChain(msg.data);
              }
            }
          } catch(err) {}
        });
      }
      // Nur noch den gemeinsamen Bus initialisieren; KEINE zweite EventSource.
      if (typeof initOpsRealtimeStream === "function") {
        initOpsRealtimeStream();
      } else if (window.archonSSEBus) {
        window.archonSSEBus.ensure();
      }
    }

async function initMasterChat() {
        initMasterChatLiveStream();
      if (masterChatInitPromise) return masterChatInitPromise;
      masterChatInitPromise = (async () => {
        await loadMasterChatProfiles();
        await loadMasterChatSessions();
          await loadMasterChatPrices();
        masterChatInitialized = true;
      })();
      return masterChatInitPromise;
    }
    // 2. Profile aus /api/agents/profiles laden und Dropdown befüllen (51 Profile)
        async function loadMasterChatPrices() {
      try {
        const res = await fetch("/api/llm-providers/prices");
        if (res.ok) {
          const data = await res.json();
          masterChatModelPrices = data.prices || {};
          window.masterChatModelPrices = masterChatModelPrices;
        }
      } catch(e) {
        console.warn("Could not load prices", e);
      }
    }
    async function loadMasterChatProfiles() {
      try {
        const res = await fetch("/api/agents/profiles");
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        masterChatProfiles = Array.isArray(data) ? data.filter(p => p.id === "default" || p.status !== "inactive") : [];
      } catch (err) {
        console.warn("[MasterChat] Fehler beim Laden der Profile:", err);
        masterChatProfiles = [];
      }
      const selectEl = document.getElementById("master-chat-profile-select");
      if (!selectEl) return;
      selectEl.innerHTML = "";
      if (masterChatProfiles.length === 0) {
        selectEl.innerHTML = `<option value="default">Hermes Orchestrator (Root)</option>`;
        return;
      }
      // Profile nach Kategorien gruppieren
      const categories = {};
      masterChatProfiles.forEach(p => {
        const cat = p.category || "Allgemein";
        if (!categories[cat]) categories[cat] = [];
        categories[cat].push(p);
      });
      Object.keys(categories).forEach(catName => {
        const optgroup = document.createElement("optgroup");
        optgroup.label = catName;
        categories[catName].forEach(p => {
          const opt = document.createElement("option");
          opt.value = p.id;
          const dispName = p.person_name ? `${p.person_name} (${p.name})` : p.name;
          opt.textContent = dispName;
          if (p.id === currentMasterChatProfileId) opt.selected = true;
          optgroup.appendChild(opt);
        });
        selectEl.appendChild(optgroup);
      });
      // Standardprofil aktivieren
      if (!currentMasterChatProfileId || !masterChatProfiles.some(p => p.id === currentMasterChatProfileId)) {
        currentMasterChatProfileId = masterChatProfiles[0].id;
        selectEl.value = currentMasterChatProfileId;
      }
      currentMasterChatAgentId = currentMasterChatProfileId;
      await onMasterChatProfileChanged(currentMasterChatProfileId);
    }
    // 3. UI für gewähltes Profil & Modell aktualisieren
    async function onMasterChatProfileChanged(profileId, targetSessionId = null) {
      if (profileId === "__group__") return;
      currentMasterChatProfileId = profileId;
      currentMasterChatAgentId = profileId;
      const selectEl = document.getElementById("master-chat-profile-select");
      if (selectEl) {
        const groupOpt = selectEl.querySelector('option[value="__group__"]');
        if (groupOpt) groupOpt.remove();
        selectEl.value = profileId;
      }
      
      const prof = (masterChatProfiles || []).find(p => p.id === profileId);
      const prov = (prof && prof.provider) || (prof && prof.model && prof.model.includes("gemini") ? "google" : "openrouter");
      const mod = (prof && prof.model && prof.model !== "free-forever") ? prof.model : null;
      currentMasterChatProvider = prov;
      const provSelect = document.getElementById("master-chat-provider-select");
      if (provSelect) provSelect.value = prov;
      await onMasterChatProviderChanged(prov, mod);
      updateMasterChatProfileUI();
      if (currentMasterChatTab !== "agents") {
        setMasterChatTab("agents");
      }

      // Falls explizit eine Session angegeben wurde
      if (targetSessionId) {
        selectMasterChatSession(targetSessionId, true);
        return;
      }

      // Profilbezogene Sessions filtern & nach Aktualität (neueste zuerst) sortieren
      const profLower = (profileId || '').toLowerCase();
      const profObj = (masterChatProfiles || []).find(p => p.id === profileId);
      const nameLower = (profObj && profObj.name || '').toLowerCase();
      const personLower = (profObj && profObj.person_name || '').toLowerCase();

      const profileSessions = (masterChatSessions || []).filter(s => {
        if (!s) return false;
        const sProf = (s.profile_name || '').toLowerCase();
        if (sProf && (sProf === profLower || (nameLower && sProf === nameLower) || (personLower && sProf === personLower))) return true;
        if (profileId === "telegram_bot" && (s.source || "").toLowerCase() === "telegram") return true;
        const sId = (s.id || '').toLowerCase();
        if (sId.startsWith('mc_') && (sId.endsWith(`_${profLower}`) || sId.includes(`_${profLower}_`))) return true;
        return false;
      });

      profileSessions.sort((a, b) => {
        const tA = Number(a.last_activity_at || a.started_at || 0);
        const tB = Number(b.last_activity_at || b.started_at || 0);
        return tB - tA;
      });

      if (profileSessions.length > 0) {
        selectMasterChatSession(profileSessions[0].id, true);
      } else {
        createNewMasterChatSession();
      }
    }
    async function onMasterChatProviderChanged(prov, preferredModel) {
      currentMasterChatProvider = prov || "openrouter";
      const modelSelect = document.getElementById("master-chat-model-select");
      if (!modelSelect) return;
      modelSelect.disabled = true;
      modelSelect.innerHTML = `<option value="">${chatT('ui.chat_engine.loading', 'Lade...')}</option>`;
      const models = await loadLlmModelsForProvider(currentMasterChatProvider);
      modelSelect.disabled = false;
      populateModelDropdown(modelSelect, models, preferredModel);
      currentMasterChatModel = modelSelect.value;
      updateMasterChatProfileUI();
    }
    function onMasterChatModelChanged(model) {
      currentMasterChatModel = model;
      updateMasterChatProfileUI();
    }
    function updateMasterChatProfileUI() {
      if (currentMasterChatProfileId === "__group__") return;
      const prof = masterChatProfiles.find(p => p.id === currentMasterChatProfileId) || masterChatProfiles[0];
      if (!prof) return;
      const avatarEl = document.getElementById("master-chat-selected-avatar");
      if (avatarEl) {
        avatarEl.src = (typeof getProfileAvatarUrl === "function") ? getProfileAvatarUrl(prof) : (prof.avatar || "/static/avatars/hermes_default_avatar.png");
      }
      const costEl = document.getElementById("master-chat-model-cost");
      if (costEl && currentMasterChatModel) {
        let info = null;
        if (typeof findModelPriceInfo === "function") {
          info = findModelPriceInfo(currentMasterChatModel);
        } else if (masterChatModelPrices && masterChatModelPrices[currentMasterChatModel]) {
          info = { p: masterChatModelPrices[currentMasterChatModel], approx: false };
        }
        if (info && info.p) {
          const pre = info.approx ? "≈ " : "";
          const fmtPrice = typeof formatPricePer1M === "function" ? formatPricePer1M : (v => (v || 0).toFixed(2));
          const inP = fmtPrice(info.p.prompt_1m);
          const outP = fmtPrice(info.p.completion_1m);
          costEl.innerHTML = `${pre}${chatT('ui.chat_engine.cost_input', 'Input:')} <span class="text-emerald-400">$${inP}</span> | ${chatT('ui.chat_engine.cost_output', 'Output:')} <span class="text-amber-400">$${outP}</span> /1M`;
          costEl.classList.remove("hidden");
          costEl.title = info.approx
            ? chatT('ui.chat_engine.cost_title_approx', 'Preis des passenden Modells ({model}) — Input: ${in} / Output: ${out} pro 1M Tokens', { model: info.matched, in: inP, out: outP })
            : chatT('ui.chat_engine.cost_title_live', 'Input: ${in} / Output: ${out} pro 1 Million Tokens (live von OpenRouter)', { in: inP, out: outP });
        } else {
          costEl.classList.add("hidden");
        }
      }

      const catEl = document.getElementById("master-chat-profile-category");
      if (catEl) {
        catEl.textContent = prof.category || chatT('ui.chat_engine.category_fallback', 'Agenten-Kader');
      }
      const descEl = document.getElementById("master-chat-profile-desc");
      if (descEl) {
        descEl.textContent = prof.description || (prof.role ? chatT('ui.chat_engine.role_prefix', 'Rolle: {role}', { role: prof.role }) : chatT('ui.chat_engine.special_agent', 'Hermes Spezial-Agent'));
      }
      const provSelect = document.getElementById("master-chat-provider-select");
      if (provSelect && currentMasterChatProvider) {
        provSelect.value = currentMasterChatProvider;
      }
      const modelSelect = document.getElementById("master-chat-model-select");
      if (modelSelect && currentMasterChatModel) {
        modelSelect.value = currentMasterChatModel;
      }
      // Switch visual synchronisieren
      syncMasterChatSwitchUI(currentMasterChatMode);
    }
    // 3b. Sprung zum Profil im Agenten-Kader bei Avatar-Klick
    async function jumpToAgentProfile(profileId) {
      const targetId = profileId || currentMasterChatProfileId;
      if (!targetId || targetId === "__group__") return;
      // In Tab "Agenten-Kader" wechseln
      setTab('agent-profiles');
      // Sicherstellen, dass Profile geladen sind
      if (typeof hermesProfilesData === "undefined" || !Array.isArray(hermesProfilesData) || hermesProfilesData.length === 0) {
        if (typeof loadHermesProfilesView === "function") {
          await loadHermesProfilesView(true);
        }
      }
      // Zielprofil auflösen (unterstützt id, person_name, name)
      let foundProfile = null;
      if (Array.isArray(hermesProfilesData)) {
        foundProfile = hermesProfilesData.find(p => p.id === targetId);
        if (!foundProfile) {
          const tLower = targetId.toLowerCase();
          foundProfile = hermesProfilesData.find(p => 
            (p.id && p.id.toLowerCase() === tLower) ||
            (p.person_name && p.person_name.toLowerCase() === tLower) ||
            (p.name && p.name.toLowerCase() === tLower) ||
            (p.id && p.id.toLowerCase().includes(tLower))
          );
        }
      }
      const finalId = foundProfile ? foundProfile.id : targetId;
      // Filter zurücksetzen, damit das Profil sicher in der Liste sichtbar ist
      if (typeof setProfileTabFilter === "function") {
        setProfileTabFilter('all');
      }
      activeProfileCategoryFilter = "all";
      const catDropdown = document.getElementById("profile-category-dropdown");
      if (catDropdown) catDropdown.value = "all";
      const searchInput = document.getElementById("profile-search-input");
      if (searchInput) searchInput.value = "";
      const clearBtn = document.getElementById("profile-search-input-clear");
      if (clearBtn) clearBtn.classList.add("hidden");
      // Liste neu rendern und Zielprofil im Editor auswählen
      if (typeof renderHermesProfilesList === "function") {
        renderHermesProfilesList();
      }
      if (typeof selectProfileForEditor === "function") {
        selectProfileForEditor(finalId);
      }
      // Zur Profil-Karte scrollen und mit Akzentfarbe hervorheben
      setTimeout(() => {
        const card = document.querySelector(`[data-profile-id="${finalId}"]`);
        if (card) {
          card.scrollIntoView({ behavior: "smooth", block: "center" });
          card.classList.add("ring-4", "ring-[#EF233C]/40");
          setTimeout(() => card.classList.remove("ring-4", "ring-[#EF233C]/40"), 2000);
        }
      }, 180);
    }
    // 4. Dual-Mode Umschaltung: Direkt vs. Mission Toggle Switch
    function toggleMasterChatModeSwitch() {
      const nextMode = currentMasterChatMode === "mission" ? "direct" : "mission";
      setMasterChatMode(nextMode);
    }
    function syncMasterChatSwitchUI(mode) {
      const switchTrack = document.getElementById("master-chat-mode-switch");
      const switchKnob = document.getElementById("master-chat-switch-pill");
      const labelDirect = document.getElementById("master-chat-label-direct");
      const labelMission = document.getElementById("master-chat-label-mission");
      const inputEl = document.getElementById("master-chat-input");
      if (mode === "mission") {
        if (switchTrack) {
          switchTrack.className = "bg-zinc-900 dark:bg-zinc-100 rounded-full p-0.5 transition-colors duration-200 ease-in-out relative flex items-center";
          switchTrack.style.width = "34px";
          switchTrack.style.height = "17px";
        }
        if (switchKnob) {
          switchKnob.style.width = "13px";
          switchKnob.style.height = "13px";
          switchKnob.style.transform = "translateX(17px)";
          switchKnob.className = "bg-white dark:bg-zinc-900 rounded-full shadow-sm transform transition-transform duration-200 ease-in-out";
        }
        if (labelDirect) labelDirect.className = "text-[11px] font-mono font-medium transition-colors text-[var(--muted-foreground)]";
        if (labelMission) labelMission.className = "text-[11px] font-mono font-bold transition-colors text-[var(--foreground)]";
        if (inputEl) inputEl.placeholder = chatT('ui.chat_engine.placeholder_mission', 'Missions-Auftrag formulieren (wird als Task in Operations angelegt und im Approval Gate gestoppt)...');
      } else {
        if (switchTrack) {
          switchTrack.className = "bg-zinc-900 dark:bg-zinc-100 rounded-full p-0.5 transition-colors duration-200 ease-in-out relative flex items-center";
          switchTrack.style.width = "34px";
          switchTrack.style.height = "17px";
        }
        if (switchKnob) {
          switchKnob.style.width = "13px";
          switchKnob.style.height = "13px";
          switchKnob.style.transform = "translateX(0px)";
          switchKnob.className = "bg-white dark:bg-zinc-900 rounded-full shadow-sm transform transition-transform duration-200 ease-in-out";
        }
        if (labelDirect) labelDirect.className = "text-[11px] font-mono font-bold transition-colors text-[var(--foreground)]";
        if (labelMission) labelMission.className = "text-[11px] font-mono font-medium transition-colors text-[var(--muted-foreground)]";
        if (inputEl) inputEl.placeholder = chatT('ui.chat_engine.placeholder_direct', 'Nachricht an den Agenten eingeben (Enter zum Senden, Shift+Enter für Zeilenumbruch)...');
      }
    }
    function setMasterChatMode(mode) {
      currentMasterChatMode = mode;
      syncMasterChatSwitchUI(mode);
    }
    // 5. Saubere Datumsformatierung für Sessions (verhindert 'Januar 1970')
    function formatMasterChatSessionDate(sess) {
      if (!sess) return "";
      if (sess.last_activity_at_formatted) return sess.last_activity_at_formatted;
      if (sess.started_at_formatted) return sess.started_at_formatted;
      const raw = sess.last_activity_at || sess.started_at;
      if (!raw) return "";
      let ms = raw;
      if (typeof raw === "number" || (!isNaN(raw) && !String(raw).includes("-") && !String(raw).includes("T"))) {
        const num = parseFloat(raw);
        // Unix-Timestamp in Sekunden -> Millisekunden
        ms = num < 1e11 ? num * 1000 : num;
      }
      const d = new Date(ms);
      if (isNaN(d.getTime())) return String(raw).slice(0, 16);
      return d.toLocaleDateString(chatLocale(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    }
    async function promptRenameSession(sessionId, defaultTitle = "") {
      if (!sessionId) return;
      const current = defaultTitle || "";
      const newTitle = prompt(chatT('ui.chat_engine.rename_prompt', 'Neuen Namen für diese Chat-Sitzung eingeben:'), current);
      if (!newTitle || !newTitle.trim() || newTitle.trim() === current.trim()) return;
      try {
        const res = await fetch(`/api/chat/sessions/${encodeURIComponent(sessionId)}/rename`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: newTitle.trim() })
        });
        if (res.ok) {
          const finalTitle = newTitle.trim();
          if (typeof loadMasterChatSessions === "function") {
            await loadMasterChatSessions();
            await loadMasterChatPrices();
          }
          if (typeof loadAgentTabChatSessions === "function") {
            await loadAgentTabChatSessions();
          } else if (typeof updateAgentChatSessionsDropdown === "function") {
            await updateAgentChatSessionsDropdown();
          }
          // Auch das lokale Select-Element im Agentenkader direkt aktualisieren
          const agentSelect = document.getElementById("agent-chat-session-select");
          if (agentSelect && agentSelect.value === sessionId) {
            const opt = agentSelect.options[agentSelect.selectedIndex];
            if (opt) {
              const msgsPart = opt.text.includes("(") ? ` (${opt.text.split("(").slice(1).join("(")}` : "";
              opt.text = `${finalTitle}${msgsPart}`;
            }
          }
        } else {
          const err = await res.json().catch(() => ({}));
          alert(chatT('ui.chat_engine.rename_failed', 'Fehler beim Umbenennen: {message}', { message: err.detail || chatT('ui.chat_engine.server_error', 'Serverfehler') }));
        }
      } catch (e) {
        console.error("Fehler beim Umbenennen der Session:", e);
        alert(chatT('ui.chat_engine.rename_failed_generic', 'Konnte Sitzung nicht umbenennen.'));
      }
    }
    // 6. Sessions laden und Sidebar rendern
    async function loadMasterChatSessions() {
      const listContainer = document.getElementById("master-chat-sessions-list");
      if (!listContainer) return;
      try {
        const res = await fetch("/api/chat/sessions");
        if (res.ok) {
          const data = await res.json();
          masterChatSessions = Array.isArray(data.sessions) ? data.sessions : [];
        }
      } catch (e) {
        console.warn("[MasterChat] Konnte Sessions nicht laden:", e);
      }
      updateMasterChatTabBadges();
      renderMasterChatSessionsSidebar();
      // Falls keine Session aktiv ist, entweder die neueste der aktuellen Tab-Kategorie wählen oder Begrüßung zeigen
      const visible = getMasterChatSessionsForCurrentTab();
      if (!currentMasterChatSessionId && visible.length > 0) {
        selectMasterChatSession(visible[0].id);
      } else if (currentMasterChatSessionId) {
        const messagesContainer = document.getElementById("master-chat-messages");
        if (messagesContainer && (!messagesContainer.children.length || messagesContainer.innerHTML.includes(chatT('ui.chat_engine.loading_history_ellipsis', 'Lade Nachrichtenverlauf...')))) {
          selectMasterChatSession(currentMasterChatSessionId);
        }
      } else {
        createNewMasterChatSession();
      }
    }
    function renderMasterChatSessionsSidebar(filteredList = null) {
      const listContainer = document.getElementById("master-chat-sessions-list");
      if (!listContainer) return;
      updateMasterChatTabBadges();
      const tabSessions = getMasterChatSessionsForCurrentTab(filteredList);
      listContainer.innerHTML = "";
      if (tabSessions.length === 0) {
        const emptyMsg = currentMasterChatTab === "group"
          ? chatT('ui.chat_engine.empty_group', 'Keine Gruppen- oder Multi-Agenten-Sessions vorhanden.')
          : chatT('ui.chat_engine.empty_direct', 'Keine Agenten-Dialoge gefunden.');
        listContainer.innerHTML = `<div class="text-xs text-slate-400 p-4 text-center italic">${emptyMsg}</div>`;
        return;
      }
      tabSessions.forEach(sess => {
        const isSelected = sess.id === currentMasterChatSessionId;
        const isGroup = isSessionGroupType(sess);
        const item = document.createElement("div");
        item.onclick = () => selectMasterChatSession(sess.id);
        item.className = `group p-2.5 rounded-lg cursor-pointer transition border text-left flex flex-col gap-1.5 ${
          isSelected 
            ? "bg-[var(--secondary)] border-zinc-400 dark:border-zinc-500 text-[var(--foreground)] font-semibold shadow-xs" 
            : "bg-[var(--card)] border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--secondary)] hover:border-zinc-300 dark:hover:border-zinc-700"
        }`;
        const title = sess.title || (isGroup ? chatT('ui.chat_engine.group_task', 'Gruppen-Task') : chatT('ui.chat_engine.new_chat', 'Neuer Chat'));
        const dateStr = formatMasterChatSessionDate(sess);
        const msgCount = chatT('ui.chat_engine.msg_count', '{count} Nachr.', { count: sess.message_count || 0 });
        const modelStr = sess.model || sess.profile_name || (isGroup ? "Operations / Team" : "auto/best-coding");
        const costStr = sess.estimated_cost_usd ? `$${parseFloat(sess.estimated_cost_usd).toFixed(3)}` : (sess.total_tokens ? chatT('ui.chat_engine.tok_count', '{count} Tok.', { count: sess.total_tokens }) : "");
        const badgeTypeHtml = isGroup
          ? `<span class="px-1.5 py-0.2 rounded text-[9px] font-mono font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] shrink-0">${chatT('ui.chat_engine.badge_group', 'Gruppe')}</span>`
          : `<span class="px-1.5 py-0.2 rounded text-[9px] font-mono font-medium border border-[var(--border)] bg-[var(--background)] text-[var(--foreground)] shrink-0">1:1</span>`;
        const isTg = (sess.source || '').toLowerCase() === 'telegram' || sess.profile_name === 'telegram_bot' || sess.id === '20260828_131801_1284dd5a';
        const idBadge = isTg ? '#telegram' : `#${escapeHtml((sess.id || '').slice(0, 8))}`;
        item.innerHTML = `
          <!-- Zeile 1: Überschrift & Typ-Badge -->
          <div class="flex items-center justify-between gap-1.5">
            <span class="text-xs truncate ${isSelected ? 'text-[var(--foreground)] font-bold' : 'text-[var(--foreground)] font-medium'}" title="${escapeHtml(title)}">${escapeHtml(title)}</span>
            <div class="flex items-center gap-1 shrink-0">
              <button type="button" onclick="event.stopPropagation(); promptRenameSession('${escapeHtml(String(sess.id || ''))}', '${escapeHtml(title).replace(/'/g, "\\'")}')" class="opacity-0 group-hover:opacity-100 hover:text-[var(--foreground)] text-[var(--muted-foreground)] p-0.5 rounded cursor-pointer transition" title="${chatT('ui.chat_engine.rename_session', 'Session umbenennen')}">
                <i data-lucide="pencil" class="w-3 h-3"></i>
              </button>
              ${badgeTypeHtml}
            </div>
          </div>
          <!-- Zeile 2: Sprachmodell, Nachrichtenanzahl & Kontext/Kosten -->
          <div class="flex items-center gap-1.5 text-[10px] font-mono text-[var(--muted-foreground)]">
            <span class="px-1.5 py-0.2 rounded bg-[var(--background)] text-[var(--foreground)] font-medium border border-[var(--border)] truncate max-w-[120px]" title="${escapeHtml(modelStr)}">${escapeHtml(modelStr)}</span>
            <span>·</span>
            <span class="shrink-0">${msgCount}</span>
            ${costStr ? `<span>·</span><span class="font-medium shrink-0 text-[var(--foreground)]">${costStr}</span>` : ""}
          </div>
          <!-- Zeile 3: Datum & Uhrzeit -->
          <div class="flex items-center justify-between text-[10px] font-mono text-[var(--muted-foreground)] pt-1 border-t border-[var(--border)]">
            <span class="flex items-center gap-1 text-[var(--foreground)] font-medium">
              <i data-lucide="calendar" class="w-3 h-3 text-black dark:text-white"></i>
              ${dateStr}
            </span>
            <span class="text-[9px] text-[var(--muted-foreground)] font-mono">${idBadge}</span>
          </div>
        `;
        listContainer.appendChild(item);
      });
      if (window.lucide && typeof lucide.createIcons === "function") lucide.createIcons();
    }
    function filterMasterChatSessions(query) {
      const q = (query || "").toLowerCase().trim();
      if (!q) {
        renderMasterChatSessionsSidebar();
        return;
      }
      const filtered = masterChatSessions.filter(s => 
        (s.title && s.title.toLowerCase().includes(q)) || 
        (s.profile_name && s.profile_name.toLowerCase().includes(q)) ||
        (s.model && s.model.toLowerCase().includes(q)) ||
        (s.id && s.id.toLowerCase().includes(q))
      );
      renderMasterChatSessionsSidebar(filtered);
    }
    function createNewMasterChatSession() {
      const nowStr = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
      currentMasterChatSessionId = `mc_${nowStr}_${currentMasterChatProfileId || 'default'}`;
      
      const messagesContainer = document.getElementById("master-chat-messages");
      if (messagesContainer) {
        messagesContainer.innerHTML = "";
        renderMasterChatEmptyWelcome();
      }
      removeMasterChatAttachment();
      renderMasterChatSessionsSidebar();
      const inputEl = document.getElementById("master-chat-input");
      if (inputEl) {
        inputEl.value = "";
        inputEl.focus();
      }
    }
    function updateMasterChatGroupUI(targetSess) {
      currentMasterChatProfileId = "__group__";
      currentMasterChatAgentId = "__group__";
      const selectEl = document.getElementById("master-chat-profile-select");
      if (selectEl) {
        let groupOpt = selectEl.querySelector('option[value="__group__"]');
        if (!groupOpt) {
          groupOpt = document.createElement("option");
          groupOpt.value = "__group__";
          selectEl.insertBefore(groupOpt, selectEl.firstChild);
        }
        const sessionTitle = (targetSess && targetSess.title) ? targetSess.title : chatT('ui.chat_engine.group_session', 'Gruppen-Session');
        groupOpt.textContent = `👥 ${sessionTitle}`;
        selectEl.value = "__group__";
      }
      const avatarEl = document.getElementById("master-chat-selected-avatar");
      if (avatarEl) {
        avatarEl.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%234f46e5' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'/%3E%3Ccircle cx='9' cy='7' r='4'/%3E%3Cpath d='M22 21v-2a4 4 0 0 0-3-3.87'/%3E%3Cpath d='M16 3.13a4 4 0 0 1 0 7.75'/%3E%3C/svg%3E";
      }
      const catEl = document.getElementById("master-chat-profile-category");
      if (catEl) {
        catEl.textContent = chatT('ui.chat_engine.group_category', '👥 Gruppe / Multi-Agent');
      }
      const descEl = document.getElementById("master-chat-profile-desc");
      if (descEl) {
        descEl.textContent = (targetSess && targetSess.title)
          ? chatT('ui.chat_engine.mission_prefix', 'Mission: {title}', { title: targetSess.title })
          : chatT('ui.chat_engine.group_desc', 'Kollaborative Multi-Agenten-Session (Operations / Boardroom)');
      }
    }
    async function selectMasterChatSession(sessionId, skipProfileSync = false) {
      currentMasterChatSessionId = sessionId;
      try { scheduleMasterChatContextMeter(); } catch (e) { /* Meter optional */ }
      // Ermittle Profil der Session und synchronisiere Profil-Dropdown & Header falls abweichend
      if (!skipProfileSync) {
        const targetSess = masterChatSessions.find(s => s && s.id === sessionId);
        if (targetSess) {
          const isGroup = isSessionGroupType(targetSess);
          if (isGroup) {
            updateMasterChatGroupUI(targetSess);
          } else {
            let detectedProfId = targetSess.profile_name || "";
            if (!detectedProfId && sessionId.startsWith("mc_")) {
              const parts = sessionId.split("_");
              detectedProfId = parts.slice(3).join("_") || parts[2] || "";
            }
            if ((targetSess.source || "").toLowerCase() === "telegram" || detectedProfId === "telegram_bot") {
              detectedProfId = "telegram_bot";
            }
            if (!detectedProfId || !masterChatProfiles.some(p => p.id === detectedProfId)) {
              detectedProfId = "default";
            }
            currentMasterChatProfileId = detectedProfId;
            currentMasterChatAgentId = detectedProfId;
            const selectEl = document.getElementById("master-chat-profile-select");
            if (selectEl) {
              const groupOpt = selectEl.querySelector('option[value="__group__"]');
              if (groupOpt) groupOpt.remove();
              selectEl.value = detectedProfId;
            }
            updateMasterChatProfileUI();
          }
        }
      }
      renderMasterChatSessionsSidebar();
      const messagesContainer = document.getElementById("master-chat-messages");
      if (!messagesContainer) return;
      messagesContainer.innerHTML = `<div class="text-center text-xs text-slate-400 py-12 italic">${chatT('ui.chat_engine.loading_history_ellipsis', 'Lade Nachrichtenverlauf...')}</div>`;
      try {
        console.log("[DEBUG MasterChat] Fetching messages for:", sessionId);
        const res = await fetch(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`);
        console.log("[DEBUG MasterChat] Fetch response status:", res.status);
        if (res.ok) {
          const data = await res.json();
          const msgs = data.messages || [];
          console.log("[DEBUG MasterChat] Parsed msgs count:", msgs.length);
          messagesContainer.innerHTML = "";
          if (msgs.length === 0) {
            renderMasterChatEmptyWelcome();
          } else {
            msgs.forEach((m, idx) => {
              try {
                appendMasterChatMessageBubble(m.role, m.content, m.timestamp, m.id, true);
              } catch (bErr) {
                console.error("[DEBUG MasterChat] Error rendering bubble at idx " + idx + ":", bErr, m);
              }
            });
            if (window.lucide && typeof lucide.createIcons === "function") {
              lucide.createIcons();
            }
            messagesContainer.scrollTop = messagesContainer.scrollHeight;
          }
          return;
        }
      } catch (e) {
        console.warn("[MasterChat] Fehler beim Laden des Verlaufs:", e);
      }
      renderMasterChatEmptyWelcome();
    }
    function renderMasterChatEmptyWelcome() {
      const messagesContainer = document.getElementById("master-chat-messages");
      if (!messagesContainer) return;
      const targetSess = masterChatSessions.find(s => s && s.id === currentMasterChatSessionId);
      const isGroup = isSessionGroupType(targetSess) || currentMasterChatProfileId === "__group__";
      if (isGroup) {
        const title = (targetSess && targetSess.title) ? targetSess.title : chatT('ui.chat_engine.group_session', 'Gruppen-Session');
        messagesContainer.innerHTML = `
          <div class="max-w-md mx-auto text-center py-12 space-y-4 bg-[var(--card)] border border-[var(--border)] rounded-xl p-8 mt-6 shadow-xs">
            <div class="w-16 h-16 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-indigo-500 flex items-center justify-center mx-auto text-2xl font-bold p-3">
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="w-10 h-10"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            </div>
            <div class="space-y-1">
              <h3 class="text-base font-bold text-[var(--foreground)]">${escapeHtml(title)}</h3>
              <p class="text-xs text-[var(--muted-foreground)] font-mono">${chatT('ui.chat_engine.group_coordination', 'Multi-Agenten / Operations Koordination')}</p>
            </div>
            <p class="text-xs text-[var(--muted-foreground)] leading-relaxed max-w-sm mx-auto">
              ${chatT('ui.chat_engine.group_assigned', 'Dieser Chat ist einer kollaborativen Multi-Agenten Mission zugeordnet.')}
            </p>
          </div>
        `;
        return;
      }
      const prof = masterChatProfiles.find(p => p.id === currentMasterChatProfileId) || {
        name: "Hermes Agent",
        person_name: "Default",
        role: chatT('ui.chat_engine.default_role', 'Zentraler Orchestrator'),
        description: chatT('ui.chat_engine.default_desc', 'Direkter Dialog und Operations-Missionssteuerung.')
      };
      const name = prof.person_name || prof.name;
      const initials = (name || "HA").substring(0, 2).toUpperCase();
      const avatarUrl = (typeof getProfileAvatarUrl === "function") ? getProfileAvatarUrl(prof) : (prof.avatar || "/static/avatars/hermes_default_avatar.png");
      messagesContainer.innerHTML = `
        <div class="max-w-md mx-auto text-center py-12 space-y-4 bg-[var(--card)] border border-[var(--border)] rounded-xl p-8 mt-6 shadow-xs">
          <div class="w-16 h-16 rounded-xl bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] flex items-center justify-center mx-auto text-xl font-bold font-mono overflow-hidden">
            <img src="${avatarUrl}" class="w-full h-full object-cover" onerror="this.outerHTML='${initials}'">
          </div>
          <div class="space-y-1">
            <h3 class="text-base font-bold text-[var(--foreground)]">${escapeHtml(name)}</h3>
            <p class="text-xs text-[var(--muted-foreground)] font-mono">${escapeHtml(prof.role || chatT('ui.chat_engine.role_specialist', 'Spezialist'))}</p>
          </div>
          <p class="text-xs text-[var(--muted-foreground)] leading-relaxed max-w-sm mx-auto">
            ${escapeHtml(prof.description || chatT('ui.chat_engine.ready_hint', 'Bereit für Instruktionen im Direkt-Dialog oder strukturierte Aufträge im Missions-Modus.'))}
          </p>
          <div class="pt-2 flex items-center justify-center gap-2 text-[10.5px] font-mono text-[var(--muted-foreground)]">
            <!-- Removed redundant badges -->
          </div>
        </div>
      `;
    }
    // --- D11-10: A2A-Envelope-Renderer im ausgelieferten Chat ----------------
    // Der Delegationspfad (archon/core/delegation.py) schreibt in die
    // Delegator-Session nur `**A2A-Handoff:** `<id>`` als Freitext. Der
    // Renderer erkennt diese Referenz ODER ein vollständiges JSON-Envelope
    // (payload_hash/message_id) und zeigt die signierten Felder als Karte.
    // Die vollen Deliverables lädt hydrateA2AHandoffEnvelope() aus der
    // Handoff-SSOT nach (GET /api/handoff/{id} -> get_handoff()).
    function parseA2AHandoffEnvelope(raw) {
      const text = String(raw == null ? "" : raw);
      if (!text) return { id: "", envelope: null };
      const candidates = [text];
      const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
      if (fenced) candidates.push(fenced[1]);
      let envelope = null;
      for (const candidate of candidates) {
        const snippet = String(candidate || "").trim();
        if (!snippet.startsWith("{")) continue;
        try {
          const parsed = JSON.parse(snippet);
          if (parsed && typeof parsed === "object" &&
              (parsed.payload_hash || parsed.message_id || parsed.envelope)) {
            envelope = parsed;
            break;
          }
        } catch (e) { /* kein JSON-Envelope, Markdown-Referenz wird geprüft */ }
      }
      const nested = envelope && envelope.envelope && typeof envelope.envelope === "object"
        ? envelope.envelope : envelope;
      const reference = text.match(/\*\*A2A-Handoff:\*\*\s*`?([A-Za-z0-9_.:-]+)`?/i);
      const id = String((envelope && envelope.handoff_id) || (nested && nested.handoff_id) ||
                        (reference ? reference[1] : "") || "");
      return { id: id, envelope: nested };
    }

    function renderA2AHandoffEnvelope(safeContent) {
      const parsed = parseA2AHandoffEnvelope(safeContent);
      const env = parsed.envelope || {};
      const handoffId = parsed.id;
      if (!handoffId && !env.message_id && !env.payload_hash) return "";
      const field = (v) => escapeHtml(v == null || v === "" ? "—" : String(v));
      const hash = String(env.payload_hash || "");
      const signed = hash.indexOf("hmac-sha256:") === 0;
      const hmacLabel = !hash ? "nicht geladen" : (signed ? "HMAC verifizierbar" : "Hash ohne HMAC-Präfix");
      const hmacClass = signed ? "text-emerald-600 dark:text-emerald-400"
                               : "text-amber-600 dark:text-amber-400";
      const confRaw = env.confidence;
      const confidence = (confRaw === undefined || confRaw === null || confRaw === "")
        ? "—"
        : (Number.isFinite(Number(confRaw)) ? Number(confRaw).toFixed(2) : String(confRaw));
      const attachments = Array.isArray(env.attachments) ? env.attachments : [];
      const attachmentsHtml = attachments.length
        ? `<div class="flex flex-wrap gap-1">${attachments.map(a =>
            `<span class="px-1.5 py-0.5 rounded bg-[var(--secondary)] font-mono text-[9px]" title="${field(a)}">${field(a)}</span>`
          ).join("")}</div>`
        : "";
      const acceptArg = escapeHtml(JSON.stringify(handoffId)).replace(/'/g, "&#39;");
      return `
        <div class="mt-3 p-3 rounded-lg bg-[var(--card)] text-xs text-[var(--foreground)] space-y-2"
             data-a2a-handoff-id="${field(handoffId)}"
             data-a2a-to-agent="${field(env.to_agent)}"
             data-a2a-hydrated="${hash ? "1" : "0"}">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 font-mono font-bold text-[10.5px] uppercase tracking-wider">
              <i data-lucide="arrow-left-right" class="w-3.5 h-3.5"></i>
              <span>${chatT("ui.chat_engine.a2a_handoff_title", "A2A-Übergabe")}</span>
              <span class="font-normal normal-case tracking-normal text-[var(--muted-foreground)]">${field(handoffId)}</span>
            </div>
            <span data-a2a-field="hmac" class="font-mono text-[9.5px] ${hmacClass}">${hmacLabel}</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 font-mono text-[9.5px] text-[var(--muted-foreground)]">
            <div>message_id: <span class="text-[var(--foreground)]" data-a2a-field="message_id">${field(env.message_id)}</span></div>
            <div>reply_to: <span class="text-[var(--foreground)]" data-a2a-field="reply_to">${field(env.reply_to)}</span></div>
            <div>correlation_id: <span class="text-[var(--foreground)]" data-a2a-field="correlation_id">${field(env.correlation_id)}</span></div>
            <div>confidence: <span class="text-[var(--foreground)]" data-a2a-field="confidence">${field(confidence)}</span></div>
            <div class="sm:col-span-2">payload_hash: <span class="text-[var(--foreground)] break-all" data-a2a-field="payload_hash">${field(hash)}</span></div>
          </div>
          <div data-a2a-field="attachments">${attachmentsHtml}</div>
          <details class="text-left">
            <summary class="cursor-pointer font-mono text-[9.5px] text-[var(--muted-foreground)] hover:underline select-none">${chatT("ui.chat_engine.a2a_result_hint", "Vollständiges Ergebnis anzeigen")}</summary>
            <pre class="mt-1 p-2 rounded bg-[var(--secondary)] whitespace-pre-wrap break-words font-mono text-[9.5px]" data-a2a-field="result">${field(env.deliverables && env.deliverables.result ? env.deliverables.result : "")}</pre>
          </details>
          <div class="flex items-center justify-between gap-2 pt-1">
            <span data-a2a-field="status" class="font-mono text-[9px] text-[var(--muted-foreground)]">${chatT("ui.chat_engine.a2a_pending", "Annahme ausstehend")}</span>
            <button type="button" onclick="acceptA2AHandoff(this, ${acceptArg})"
                    class="px-2 py-1 rounded-md bg-[var(--secondary)] text-[10px] font-semibold cursor-pointer hover:bg-[var(--muted)] transition disabled:opacity-50">
              ${chatT("ui.chat_engine.a2a_accept", "Übergabe annehmen")}
            </button>
          </div>
        </div>`;
    }

    window.hydrateA2AHandoffEnvelope = async function(card, handoffId) {
      if (!card || !handoffId || card.getAttribute("data-a2a-hydrated") === "1") return;
      const set = (key, value) => {
        const el = card.querySelector('[data-a2a-field="' + key + '"]');
        if (el) el.textContent = value == null || value === "" ? "—" : String(value);
      };
      try {
        const res = await fetch("/api/handoff/" + encodeURIComponent(handoffId), {
          signal: AbortSignal.timeout(8000)
        });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const data = await res.json();
        const env = data.envelope || data;
        set("message_id", env.message_id || data.message_id);
        set("reply_to", env.reply_to || data.reply_to);
        set("correlation_id", env.correlation_id || data.correlation_id);
        set("confidence", env.confidence != null ? Number(env.confidence).toFixed(2) : data.confidence);
        const hash = String(data.payload_hash || env.payload_hash || "");
        set("payload_hash", hash);
        const hmacEl = card.querySelector('[data-a2a-field="hmac"]');
        if (hmacEl) {
          const signed = hash.indexOf("hmac-sha256:") === 0;
          hmacEl.textContent = signed ? "HMAC verifizierbar" : (hash ? "Hash ohne HMAC-Präfix" : "Hash fehlt");
          hmacEl.className = "font-mono text-[9.5px] " +
            (signed ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400");
        }
        const result = (data.deliverables && data.deliverables.result) || "";
        set("result", result);
        const statusEl = card.querySelector('[data-a2a-field="status"]');
        if (statusEl) statusEl.textContent = String(data.status || "pending_acceptance");
        if (data.to_agent) card.setAttribute("data-a2a-to-agent", String(data.to_agent));
        const attachments = Array.isArray(data.attachments) ? data.attachments : [];
        const attEl = card.querySelector('[data-a2a-field="attachments"]');
        if (attEl && attachments.length) {
          attEl.innerHTML = attachments.map(a =>
            `<span class="px-1.5 py-0.5 rounded bg-[var(--secondary)] font-mono text-[9px]" title="${escapeHtml(String(a))}">${escapeHtml(String(a))}</span>`
          ).join("");
        }
        card.setAttribute("data-a2a-hydrated", "1");
      } catch (e) {
        set("hmac", "Details nicht ladbar");
        console.warn("[A2A] Envelope-Details nicht ladbar:", e);
      }
    };

    window.acceptA2AHandoff = async function(btn, handoffId) {
      if (!handoffId) return;
      const card = btn && btn.closest ? btn.closest("[data-a2a-handoff-id]") : null;
      const receivingAgent = card ? (card.getAttribute("data-a2a-to-agent") || "") : "";
      const statusEl = card ? card.querySelector('[data-a2a-field="status"]') : null;
      if (!receivingAgent) {
        if (statusEl) statusEl.textContent = "Empfänger nicht geladen — Annahme nicht möglich";
        console.warn("[A2A] Kein verifizierter Empfänger für", handoffId);
        return;
      }
      if (btn) btn.disabled = true;
      if (statusEl) statusEl.textContent = "Annahme läuft…";
      try {
        const res = await fetch("/api/handoff/" + encodeURIComponent(handoffId) + "/accept", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ receiving_agent: receivingAgent }),
          signal: AbortSignal.timeout(8000)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.detail || ("HTTP " + res.status));
        if (statusEl) statusEl.textContent = "Angenommen: " + String(data.status || "accepted");
      } catch (e) {
        if (statusEl) statusEl.textContent = "Annahme fehlgeschlagen: " + String(e);
        console.warn("[A2A] Annahme fehlgeschlagen:", e);
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    // 7. Nachrichten rendern (Monochrome Theme-Aware Chat Bubble)
    function appendMasterChatMessageBubble(role, content, timestamp, msgId, skipBatchIcons = false) {
      try { scheduleMasterChatContextMeter(); } catch (e) { /* Meter optional */ }
      const messagesContainer = document.getElementById("master-chat-messages");
      if (!messagesContainer) return null;
      let safeContent = content == null ? "" : String(content);
      const isUser = role === "user";
      // Formatiere Datum & Uhrzeit (z. B. 13.09.2026, 19:55)
      let dateFormatted = "";
      if (timestamp) {
        if (typeof timestamp === "number" || (!isNaN(timestamp) && !String(timestamp).includes(":") && !String(timestamp).includes("-"))) {
          const num = parseFloat(timestamp);
          const ms = num < 1e11 ? num * 1000 : num;
          const d = new Date(ms);
          if (!isNaN(d.getTime())) {
            dateFormatted = d.toLocaleDateString(chatLocale(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
          }
        } else if (typeof timestamp === "string") {
          dateFormatted = timestamp.length <= 8 ? `${new Date().toLocaleDateString(chatLocale(), { day: "2-digit", month: "2-digit", year: "numeric" })}, ${timestamp}` : timestamp;
        }
      }
      if (!dateFormatted) {
        dateFormatted = new Date().toLocaleDateString(chatLocale(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
      }
      const displayMsgId = msgId ? `#msg-${msgId}` : `#msg-${Math.floor(1000 + Math.random() * 9000)}`;
      const bubbleWrap = document.createElement("div");
      if (isUser) {
        bubbleWrap.className = "flex justify-end";
        bubbleWrap.innerHTML = `
          <div class="max-w-2xl bg-[var(--secondary)] border border-[var(--border)] text-[var(--foreground)] rounded-xl rounded-tr-xs px-4 py-3 text-xs shadow-xs leading-relaxed space-y-2 min-w-[200px] select-text">
            <div class="font-bold text-[var(--foreground)] text-[10px] uppercase tracking-wider font-mono">${chatT('ui.chat_engine.you_label', 'Du')}</div>
            <div class="whitespace-pre-wrap font-sans text-[var(--foreground)] leading-relaxed select-text">${escapeHtml(safeContent)}</div>
            <div class="pt-1.5 border-t border-[var(--border)] flex items-center justify-between gap-3 text-[9.5px] font-mono text-[var(--muted-foreground)] select-none">
              <div class="flex items-center gap-2">
                <button type="button" class="resend-user-btn opacity-60 hover:opacity-100 transition flex items-center gap-1 cursor-pointer text-[9px]" title="${chatT('ui.chat_engine.resend_hint', 'Nachricht erneut senden')}" onclick="retryUserChatMessage(this)" data-msg="${escapeHtml(safeContent).replace(/"/g, '&quot;')}">
                  <i data-lucide="rotate-cw" class="w-2.5 h-2.5"></i>
                  <span>${chatT('ui.chat_engine.resend', 'Erneut senden')}</span>
                </button>
                <button type="button" class="edit-user-btn opacity-60 hover:opacity-100 transition flex items-center gap-1 cursor-pointer text-[9px]" title="${chatT('ui.chat_engine.edit_hint', 'Nachricht bearbeiten &amp; neu senden')}" onclick="editUserChatMessage(this)" data-msg="${escapeHtml(safeContent).replace(/"/g, '&quot;')}">
                  <i data-lucide="pencil" class="w-2.5 h-2.5"></i>
                  <span>${chatT('ui.chat_engine.edit', 'Bearbeiten')}</span>
                </button>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <i data-lucide="clock" class="w-3 h-3 text-black dark:text-white"></i>
                <span>${dateFormatted}</span>
                <span class="font-mono font-medium text-[var(--muted-foreground)] ml-1">${displayMsgId}</span>
              </div>
            </div>
          </div>
        `;
      } else if (role === "system") {
        const markerMatch = safeContent.match(/^\[COMPACTION_MARKER\s*\|\s*([^\]]+)\]\s*\n?([\s\S]*)$/);
        // M67 (additiv): eigene Karte für Host-State-Marker. Die M99-Compaction-
        // Karte im else-if darunter bleibt unverändert.
        const hostStateMatch = safeContent.match(/^\[HOST_STATE_MARKER\s*\|\s*([^\]]+)\]\s*\n?([\s\S]*)$/);
        const traceChainMatch = safeContent.startsWith("[TRACE_ERROR_CHAIN |")
          && safeContent.indexOf("]") > 0
          ? {
              meta: safeContent.slice("[TRACE_ERROR_CHAIN |".length, safeContent.indexOf("]")),
              body: safeContent.slice(safeContent.indexOf("]") + 1).trim()
            }
          : null;
        if (traceChainMatch) {
          const tcMeta = {};
          traceChainMatch.meta.split("|").forEach(function (pair) {
            const idx = pair.indexOf("=");
            if (idx > 0) tcMeta[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
          });
          const corrState = traceCorrelationState(
            { correlation_state: tcMeta.correlation_state, complete: String(tcMeta.complete || "nein").trim().toLowerCase() === "ja" },
            [[{ correlation: { verification: tcMeta.correlation || "missing" } }]]
          );
          const badgeClass = corrState === "verified" ? "bg-emerald-500/15"
            : corrState === "best_effort" ? "bg-amber-500/15" : "bg-rose-500/15";
          bubbleWrap.className = "flex justify-center my-2";
          bubbleWrap.innerHTML = `
            <div class="w-full max-w-2xl bg-rose-500/10 border border-rose-500/30 rounded-xl px-4 py-2.5 text-xs text-[var(--foreground)] space-y-1 shadow-2xs" data-trace-error-chain="true">
              <div class="flex flex-wrap items-center gap-1.5 font-mono font-bold text-[11px] text-rose-700 dark:text-rose-300">
                <i data-lucide="git-branch" class="w-3.5 h-3.5"></i>
                <span>Kausale Fehlerkette</span>
                <span class="px-2 py-0.5 rounded-full ${badgeClass} text-[10px]" data-trace-correlation="${corrState}">${escapeHtml(traceCorrelationLabel(corrState))}</span>
              </div>
              <div class="text-[10px] font-mono text-[var(--muted-foreground)]">trace_id: ${escapeHtml(traceChainSafe(tcMeta.trace_id))}</div>
              <details class="text-left">
                <summary class="cursor-pointer text-[10.5px] font-mono text-rose-700 dark:text-rose-300 hover:underline select-none">Kette anzeigen</summary>
                <div class="mt-1.5 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] whitespace-pre-wrap font-mono text-[10.5px] text-[var(--foreground)]">${escapeHtml(traceChainMatch.body)}</div>
              </details>
              <div class="pt-1 border-t border-rose-500/20 flex items-center justify-between text-[9px] font-mono text-[var(--muted-foreground)]">
                <span>${dateFormatted}</span>
                <span>${displayMsgId}</span>
              </div>
            </div>
          `;
        } else if (hostStateMatch) {
          const hsMeta = {};
          hostStateMatch[1].split("|").forEach(pair => {
            const idx = pair.indexOf("=");
            if (idx > 0) hsMeta[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
          });
          const hsParts = [];
          if (hsMeta.v) hsParts.push(`v${escapeHtml(hsMeta.v)}`);
          if (hsMeta.job) hsParts.push(escapeHtml(hsMeta.job));
          if (hsMeta.status) hsParts.push(escapeHtml(hsMeta.status));
          if (hsMeta.steps) hsParts.push(`${escapeHtml(hsMeta.steps)} Schritte`);
          if (hsMeta.results) hsParts.push(`${escapeHtml(hsMeta.results)} Ergebnisse`);
          bubbleWrap.className = "flex justify-center my-2";
          bubbleWrap.innerHTML = `
            <div class="w-full max-w-2xl bg-indigo-500/10 border border-indigo-500/30 rounded-xl px-4 py-2.5 text-xs text-[var(--foreground)] space-y-1 shadow-2xs" data-host-state-marker="true">
              <div class="flex flex-wrap items-center gap-1.5 font-mono font-bold text-[11px] text-indigo-700 dark:text-indigo-300">
                <i data-lucide="server" class="w-3.5 h-3.5"></i>
                <span>Host-Zustand</span>
                <span class="px-2 py-0.5 rounded-full bg-indigo-500/15 text-[10px]">${hsParts.join(" · ")}</span>
              </div>
              <details class="text-left">
                <summary class="cursor-pointer text-[10.5px] font-mono text-indigo-700 dark:text-indigo-300 hover:underline select-none">Details anzeigen</summary>
                <div class="mt-1 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] whitespace-pre-wrap font-mono text-[10.5px]">${escapeHtml(hostStateMatch[2].trim())}</div>
              </details>
              <div class="pt-1 border-t border-indigo-500/20 flex items-center justify-between text-[9px] font-mono text-[var(--muted-foreground)]">
                <span>${dateFormatted}</span>
                <span>${displayMsgId}</span>
              </div>
            </div>
          `;
        } else if (markerMatch || safeContent.includes("[HIERARCHICAL_MEMORY_STATE")) {
          const meta = {};
          if (markerMatch) {
            markerMatch[1].split("|").forEach(pair => {
              const idx = pair.indexOf("=");
              if (idx > 0) meta[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim();
            });
          }
          const beforeTok = Number(meta.before || 0);
          const afterTok = Number(meta.after || 0);
          const savedTok = meta.saved !== undefined ? Number(meta.saved) : Math.max(0, beforeTok - afterTok);
          const savedPct = meta.saved_pct !== undefined ? Number(meta.saved_pct) : null;
          const compactedMsgs = meta.compacted_messages ? Number(meta.compacted_messages) : null;
          const maxCtx = meta.max_context_tokens ? Number(meta.max_context_tokens) : null;
          const modelTag = meta.model && meta.model !== "auto" ? meta.model : "";
          const summaryBody = markerMatch ? markerMatch[2].trim() : safeContent;
          const loc = chatLocale();
          const tokenBadge = (beforeTok > 0 && afterTok > 0)
            ? `${beforeTok.toLocaleString(loc)} → ${afterTok.toLocaleString(loc)} Tokens (${savedTok.toLocaleString(loc)} / ${savedPct !== null ? savedPct.toFixed(1).replace(".", ",") : "0"}% gespart)`
            : "Verlauf verdichtet";
          const metaParts = [];
          if (compactedMsgs !== null) metaParts.push(`${compactedMsgs} Nachrichten verdichtet`);
          if (maxCtx) metaParts.push(`Fenster: ${fmtCtxK(maxCtx)}`);
          if (modelTag) metaParts.push(modelTag);
          bubbleWrap.className = "flex justify-center my-2";
          bubbleWrap.innerHTML = `
            <div class="w-full max-w-2xl bg-sky-500/10 border border-sky-500/30 rounded-xl px-4 py-2.5 text-xs text-[var(--foreground)] space-y-1.5 shadow-2xs" data-compaction-marker="true">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-1.5 font-mono font-bold text-[11px] text-sky-700 dark:text-sky-300">
                  <i data-lucide="minimize-2" class="w-3.5 h-3.5"></i>
                  <span>Kontext kompaktiert</span>
                </div>
                <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10.5px] font-mono font-bold">${escapeHtml(tokenBadge)}</span>
              </div>
              ${metaParts.length ? `<div class="text-[10px] font-mono text-[var(--muted-foreground)]">${escapeHtml(metaParts.join(" · "))}</div>` : ""}
              <details class="text-left">
                <summary class="cursor-pointer text-[10.5px] font-mono text-sky-700 dark:text-sky-300 hover:underline select-none">Verdichteten Memory-State anzeigen</summary>
                <div class="mt-1.5 p-2 rounded-lg bg-[var(--background)] border border-[var(--border)] whitespace-pre-wrap font-mono text-[10.5px] text-[var(--foreground)]">${escapeHtml(summaryBody)}</div>
              </details>
              <div class="pt-1 border-t border-sky-500/20 flex items-center justify-between text-[9px] font-mono text-[var(--muted-foreground)]">
                <span>${dateFormatted}</span>
                <span>${displayMsgId}</span>
              </div>
            </div>
          `;
        } else {
          bubbleWrap.className = "flex justify-center";
          bubbleWrap.innerHTML = `
            <div class="max-w-xl bg-[var(--secondary)] border border-[var(--border)] rounded-lg px-4 py-2 text-xs text-[var(--foreground)] space-y-0.5 shadow-xs text-center leading-relaxed font-sans">
              <div class="font-bold text-[9px] uppercase tracking-wider font-mono text-[var(--muted-foreground)]">${chatT('ui.chat_engine.system_event', 'System-Ereignis')}</div>
              <div class="whitespace-pre-wrap font-mono">${escapeHtml(safeContent)}</div>
              <div class="pt-1 border-t border-[var(--border)] flex items-center justify-between text-[9px] font-mono text-[var(--muted-foreground)]">
                <span>${dateFormatted}</span>
                <span>${displayMsgId}</span>
              </div>
            </div>
          `;
        }
      } else {
        bubbleWrap.className = "flex justify-start";
        const isGroup = currentMasterChatProfileId === "__group__";
        const prof = masterChatProfiles.find(p => p.id === currentMasterChatProfileId);
        let name = prof ? (prof.person_name || prof.name) : "Hermes";
        if (isGroup) {
          name = chatT('ui.chat_engine.speaker_group', 'Gruppe');
        } else if (currentMasterChatProfileId === "telegram_bot" || (prof && prof.id === "telegram_bot")) {
          name = "Telegram Bot";
        }
        const initials = name.substring(0, 2).toUpperCase();
        let avatarUrl = (typeof getProfileAvatarUrl === "function" && prof) ? getProfileAvatarUrl(prof) : (prof && prof.avatar ? prof.avatar : "/static/avatars/hermes_default_avatar.png");
        if (isGroup) {
          avatarUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%234f46e5' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2'/%3E%3Ccircle cx='9' cy='7' r='4'/%3E%3Cpath d='M22 21v-2a4 4 0 0 0-3-3.87'/%3E%3Cpath d='M16 3.13a4 4 0 0 1 0 7.75'/%3E%3C/svg%3E";
        }
        
        let routingTagHtml = "";
        // Much more robust regex ignoring surrounding newlines and markdown asterisks
        const updatedRoutingRegex = /[\r\n\s]*\*?-\s*Routed to:\s*`?([^|`]+?)`?\s*\|\s*Tier:\s*`?([^|`]+?)`?\s*\|\s*Est\. Cost:\s*`?([^|`\n*]+?)`?\*?[\r\n\s]*$/i;
        const match = safeContent.match(updatedRoutingRegex);
        if (match) {
            safeContent = safeContent.replace(updatedRoutingRegex, '');
            const m1 = escapeHtml(match[1].trim());
            const m2 = escapeHtml(match[2].trim());
            const m3 = escapeHtml(match[3].trim());
            // Move into the footer below the clock
            routingTagHtml = `<div class="flex items-center gap-1.5 border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 rounded-md w-fit">
              <i data-lucide="cpu" class="w-3 h-3 text-indigo-400"></i>
              <span class="truncate max-w-[200px]" title="${m1}">${m1}</span>
              <span class="text-emerald-500 font-bold ml-1">${m2}</span>
              <span class="text-amber-500 font-bold ml-1">${m3}</span>
            </div>`;
        }
        const formattedContent = (window.archonLinkifyHtml
          ? window.archonLinkifyHtml(typeof formatMarkdownText === "function" ? formatMarkdownText(safeContent) : escapeHtml(safeContent))
          : (typeof formatMarkdownText === "function" ? formatMarkdownText(safeContent) : escapeHtml(safeContent)));

        // D11-10: A2A-Envelope-Karte aus der Nachricht (Markdown-Referenz
        // oder strukturiertes JSON). Kein Envelope => leerer String.
        const a2aEnvelopeHtml = renderA2AHandoffEnvelope(safeContent);

        // Prüfen, ob HITL Freigabe erforderlich ist
        const hasApprovalGate = safeContent.includes("Freigabe erforderlich") || safeContent.includes("Missions-Modus");
        const actionCardHtml = hasApprovalGate ? `
          <div class="mt-3 p-3 bg-[var(--secondary)] border border-[var(--border)] rounded-lg flex items-center justify-between gap-3 text-[var(--foreground)] shadow-xs">
            <div class="text-xs font-sans font-medium flex items-center gap-1.5">
              <i data-lucide="shield-alert" class="w-4 h-4 text-black dark:text-white"></i>
              <span>${chatT('ui.chat_engine.approval_waiting', 'Diese Mission wartet im Approval Gate auf Freigabe.')}</span>
            </div>
            <button onclick="setTab('mission-control')" class="shadcn-btn-primary px-3 py-1 text-xs font-semibold rounded-md flex items-center gap-1.5 cursor-pointer shadow-xs transition shrink-0 os-btn-primary">
              <i data-lucide="shield" class="w-3.5 h-3.5"></i>
              <span>${chatT('ui.chat_engine.goto_approval', 'Zur Freigabe')}</span>
            </button>
          </div>
        ` : '';
        const safeTargetId = escapeHtml(String(prof ? prof.id : currentMasterChatProfileId || '')).replace(/'/g, '&#39;');
        const safeInitials = escapeHtml(String(initials || '')).replace(/'/g, '&#39;');
        const safeAvatarUrl = escapeHtml(String(avatarUrl || ''));
        const clickHandler = isGroup ? '' : `onclick="jumpToAgentProfile('${safeTargetId}')"`;
        bubbleWrap.innerHTML = `
          <div class="flex gap-3 max-w-3xl">
            <div ${clickHandler} class="w-12 h-12 rounded-xl border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] flex items-center justify-center font-mono text-sm font-bold shrink-0 shadow-xs mt-0.5 overflow-hidden cursor-pointer hover:border-zinc-950 dark:hover:border-zinc-50 transition duration-150 group" title="${isGroup ? chatT('ui.chat_engine.group_session', 'Gruppen-Session') : chatT('ui.chat_engine.avatar_title', 'Profil &amp; Einstellungen im Agenten-Kader öffnen')}">
              <img src="${safeAvatarUrl}" class="w-full h-full object-cover group-hover:opacity-90 transition" onerror="this.outerHTML='${safeInitials}'">
            </div>
            <div class="bg-[var(--card)] border border-[var(--border)] rounded-xl rounded-tl-xs px-4 py-3 text-xs text-[var(--foreground)] space-y-2 shadow-xs leading-relaxed min-w-[260px]">
              <div class="flex items-center justify-between gap-2 mb-1 pb-1 border-b border-[var(--border)]">
                <span class="font-bold text-[var(--foreground)] text-xs font-mono">${escapeHtml(name)}</span>
                <div class="flex items-center gap-1.5">
                  <button type="button" class="retry-assistant-btn text-[var(--muted-foreground)] hover:text-sky-500 transition p-1 rounded cursor-pointer" title="${chatT('ui.chat_engine.regenerate_hint', 'Antwort neu generieren')}" onclick="regenerateLastAssistantResponse()">
                    <i data-lucide="rotate-ccw" class="w-3.5 h-3.5 text-black dark:text-white"></i>
                  </button>
                                    <button type="button" class="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition p-1 rounded cursor-pointer" title="${chatT('ui.chat_engine.quote_hint', 'Zitieren / Antworten')}" onclick="replyToAgentMessage(this)" data-text="${escapeHtml(safeContent).replace(/\"/g, '&quot;')}">
                    <i data-lucide="reply" class="w-3.5 h-3.5 text-black dark:text-white"></i>
                  </button>
                  <button type="button" class="copy-bubble-btn text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition p-1 rounded cursor-pointer" title="${chatT('ui.chat_engine.copy_hint', 'In Zwischenablage kopieren')}" onclick="copyAgentMessageText(this)" data-text="${escapeHtml(safeContent).replace(/"/g, '&quot;')}">
                    <i data-lucide="copy" class="w-3.5 h-3.5 text-black dark:text-white"></i>
                  </button>
                  <button class="text-[var(--muted-foreground)] hover:text-[var(--foreground)] transition p-1 rounded cursor-pointer" title="${chatT('ui.chat_engine.speak_hint', 'Vorlesen (Text-to-Speech)')}" onclick="speakText(this.getAttribute('data-text'))" data-text="${escapeHtml(safeContent).replace(/"/g, '&quot;')}">
                    <i data-lucide="volume-2" class="w-3.5 h-3.5 text-black dark:text-white"></i>
                  </button>
                </div>
              </div>
              <div class="chat-assistant-body chat-markdown font-sans leading-relaxed text-[var(--foreground)]">${formattedContent}</div>
              ${a2aEnvelopeHtml}
              ${actionCardHtml}
              <div class="pt-2 mt-2 border-t border-[var(--border)] flex flex-col gap-1.5 text-[9.5px] font-mono text-[var(--muted-foreground)]">
                <div class="flex items-center justify-between">
                  <span class="flex items-center gap-1"><i data-lucide="clock" class="w-3 h-3 text-black dark:text-white"></i>${dateFormatted}</span>
                  <span class="font-mono font-medium text-[var(--muted-foreground)]">${displayMsgId}</span>
                </div>
                ${routingTagHtml}
              </div>
            </div>
          </div>
        `;
      }
      messagesContainer.appendChild(bubbleWrap);
      // D11-10: volle Deliverables/HMAC-Status asynchron aus der Handoff-SSOT
      // nachladen. Ohne Envelope-Karte passiert nichts.
      const a2aCard = bubbleWrap.querySelector("[data-a2a-handoff-id]");
      if (a2aCard && a2aCard.getAttribute("data-a2a-handoff-id")) {
        window.hydrateA2AHandoffEnvelope(a2aCard, a2aCard.getAttribute("data-a2a-handoff-id"));
      }
      if (!skipBatchIcons) {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
        if (window.lucide && typeof lucide.createIcons === "function") {
          lucide.createIcons();
        }
      }
      return bubbleWrap;
    }
    // 8. Text-to-Speech (TTS) Wiedergabe
    function speakText(text) {
      if (!text || !('speechSynthesis' in window)) {
        alert(chatT('ui.chat_engine.tts_unsupported', 'Text-to-Speech wird von deinem Browser nicht unterstützt.'));
        return;
      }
      if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
        return;
      }
      const cleanText = text
        .replace(/<[^>]*>/g, '')
        .replace(/`{1,3}[^`]*`{1,3}/g, '')
        .replace(/[*_#\-~]/g, ' ')
        .trim();
      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = chatLocale();
      utterance.rate = 1.05;
      window.speechSynthesis.speak(utterance);
    }
    // 9. Quick Chat Mikrofon / Spracheingabe (Continuous Speech Recognition)
    function toggleMasterChatDictation() {
      const btn = document.getElementById("master-chat-mic-btn");
      const textarea = document.getElementById("master-chat-input");
      if (!("webkitSpeechRecognition" in window) && !("SpeechRecognition" in window)) {
        alert(chatT('ui.chat_engine.asr_unsupported', 'Spracherkennung wird in diesem Browser leider nicht unterstützt. Bitte Chrome oder Edge nutzen.'));
        return;
      }
      if (isMasterChatDictating) {
        if (masterChatDictationRecognition) {
          masterChatDictationRecognition.stop();
        }
        isMasterChatDictating = false;
        if (btn) {
          btn.className = "p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition shrink-0 cursor-pointer shadow-2xs";
          btn.style.backgroundColor = "#FFFFFF";
          btn.title = chatT('ui.chat_engine.dictation_start', 'Spracheingabe / Diktat starten (Mikrofon)');
        }
        return;
      }
      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      masterChatDictationRecognition = new SpeechRec();
      masterChatDictationRecognition.continuous = true;
      masterChatDictationRecognition.interimResults = true;
      masterChatDictationRecognition.lang = "de-DE";
      let baseText = textarea.value ? textarea.value.trim() + " " : "";
      masterChatDictationRecognition.onresult = (event) => {
        let interimTranscript = "";
        let finalTranscript = "";
        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            finalTranscript += event.results[i][0].transcript;
          } else {
            interimTranscript += event.results[i][0].transcript;
          }
        }
        textarea.value = baseText + finalTranscript + interimTranscript;
        autoResizeMasterChatInput(textarea);
      };
      masterChatDictationRecognition.onerror = (event) => {
        console.error("[MasterChat Speech] Fehler:", event.error);
        isMasterChatDictating = false;
        if (btn) {
          btn.className = "p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition shrink-0 cursor-pointer shadow-2xs";
          btn.style.backgroundColor = "#FFFFFF";
        }
      };
      masterChatDictationRecognition.onend = () => {
        isMasterChatDictating = false;
        if (btn) {
          btn.className = "p-2.5 rounded-xl border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition shrink-0 cursor-pointer shadow-2xs";
          btn.style.backgroundColor = "#FFFFFF";
        }
      };
      masterChatDictationRecognition.start();
      isMasterChatDictating = true;
      if (btn) {
        btn.className = "p-2.5 rounded-xl border border-red-400 text-red-500 bg-red-50 animate-pulse transition shrink-0 cursor-pointer shadow-2xs";
        btn.title = chatT('ui.chat_engine.dictation_running', 'Diktat läuft... Klicken zum Stoppen');
      }
    }
    // 10. Quick Chat Datei-Anhang Handling & Screen Capture
    function addMasterChatAttachmentFiles(files) {
      if (!files || !files.length) return;
      const fileList = Array.from(files);
      const remaining = 5 - currentMasterChatAttachments.length;
      if (remaining <= 0) {
        alert(chatT('ui.chat_engine.attachments_max', 'Maximal 5 Anhänge gleichzeitig erlaubt.'));
        return;
      }
      const toAdd = fileList.slice(0, remaining);
      if (fileList.length > remaining) {
        alert(chatT('ui.chat_engine.attachments_added_limited', 'Nur {count} weitere Datei(en) hinzugefügt (Limit: 5).', { count: remaining }));
      }
      toAdd.forEach(file => {
        currentMasterChatAttachments.push({
          file: file,
          name: file.name || chatT('ui.chat_engine.file_fallback', 'datei'),
          size: (file.size / 1024).toFixed(1) + " KB",
          type: file.type || "application/octet-stream"
        });
      });
      renderMasterChatAttachments();
    }
    function renderMasterChatAttachments() {
      const bar = document.getElementById("master-chat-attachment-bar");
      if (!bar) return;
      if (!currentMasterChatAttachments.length) {
        bar.classList.add("hidden");
        bar.innerHTML = "";
        return;
      }
      bar.classList.remove("hidden");
      bar.innerHTML = `
        <div class="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
          <span class="text-[10px] font-mono text-[var(--muted-foreground)] uppercase font-bold shrink-0">${chatT('ui.chat_engine.attachments_label', 'Anhänge ({count}/5):', { count: currentMasterChatAttachments.length })}</span>
          ${currentMasterChatAttachments.map((att, idx) => `
            <div class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--card)] border border-[var(--border)] text-[10.5px] font-mono text-[var(--foreground)] shadow-2xs">
              <i data-lucide="file" class="w-3 h-3 text-emerald-500 shrink-0"></i>
              <span class="truncate max-w-[130px] font-medium" title="${escapeHtml(att.name)}">${escapeHtml(att.name)}</span>
              <span class="text-[9px] text-[var(--muted-foreground)] font-normal">${att.size}</span>
              <button type="button" onclick="removeMasterChatAttachment(${idx})" class="text-[var(--muted-foreground)] hover:text-red-500 transition p-0.5 cursor-pointer" title="${chatT('ui.chat_engine.remove', 'Entfernen')}">
                <i data-lucide="x" class="w-3 h-3"></i>
              </button>
            </div>
          `).join('')}
        </div>
        <button type="button" onclick="removeMasterChatAttachment()" class="text-[10px] font-mono text-[var(--muted-foreground)] hover:text-red-500 transition px-1.5 py-0.5 rounded cursor-pointer shrink-0" title="${chatT('ui.chat_engine.remove_all_hint', 'Alle Anhänge entfernen')}">
          ${chatT('ui.chat_engine.remove_all', 'Alle löschen')}
        </button>
      `;
      if (window.lucide && typeof lucide.createIcons === "function") lucide.createIcons();
    }
    function handleMasterChatFileSelected(event) {
      const files = event.target.files;
      if (!files || !files.length) return;
      addMasterChatAttachmentFiles(files);
    }
    function handleMasterChatInputPaste(event) {
      const items = (event.clipboardData || window.clipboardData)?.items;
      if (!items) return;
      const foundFiles = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file') {
          const blob = item.getAsFile();
          if (blob) {
            const ts = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
            const isImg = item.type.startsWith('image/');
            const ext = isImg ? "png" : "bin";
            const file = new File([blob], `pasted_${ts}_${i}.${ext}`, { type: blob.type || (isImg ? "image/png" : "application/octet-stream") });
            foundFiles.push(file);
          }
        }
      }
      if (foundFiles.length > 0) {
        event.preventDefault();
        addMasterChatAttachmentFiles(foundFiles);
      }
    }
    async function captureScreenForMasterChat() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        alert(chatT('ui.chat_engine.screen_capture_unsupported', 'Bildschirm-Aufnahme wird von diesem Browser nicht unterstützt oder erfordert HTTPS / localhost.'));
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: { cursor: "always" },
          audio: false
        });
        const track = stream.getVideoTracks()[0];
        const video = document.createElement("video");
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 1920;
        canvas.height = video.videoHeight || 1080;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        track.stop();
        stream.getTracks().forEach(t => t.stop());
        canvas.toBlob((blob) => {
          if (!blob) return;
          const ts = new Date().toISOString().replace(/[-:T.]/g, "").slice(0, 14);
          const file = new File([blob], `screen_capture_${ts}.png`, { type: "image/png" });
          addMasterChatAttachmentFiles([file]);
        }, "image/png");
      } catch (err) {
        if (err.name !== "NotAllowedError") {
          console.warn("[ScreenCapture] Fehler:", err);
        }
      }
    }
    function removeMasterChatAttachment(idx) {
      if (typeof idx === "number") {
        currentMasterChatAttachments.splice(idx, 1);
      } else {
        currentMasterChatAttachments.length = 0;
      }
      const fileInput = document.getElementById("master-chat-file-input");
      if (fileInput) fileInput.value = "";
      renderMasterChatAttachments();
    }





    window.replyToAgentMessage = function(btn) {
      const text = btn.getAttribute('data-text');
      if (!text) return;
      let unescapedText = text.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      if (unescapedText.length > 800) unescapedText = unescapedText.substring(0, 800) + '...';
      const inputEl = document.getElementById("master-chat-input");
      if (inputEl) {
        const lines = unescapedText.split('\n').map(line => '> ' + line).join('\n');
        inputEl.value = lines + '\n\n' + inputEl.value;
        inputEl.focus();
      }
    };

    function onMasterChatReasoningChange(val) {
      if (currentMasterChatProfileId && Array.isArray(masterChatProfiles)) {
        const prof = masterChatProfiles.find(p => p.id === currentMasterChatProfileId);
        if (prof) prof.reasoning_level = val;
      }
    }
    window.onMasterChatReasoningChange = onMasterChatReasoningChange;
    window.onMasterChatProviderChanged = onMasterChatProviderChanged;
    window.onMasterChatModelChanged = onMasterChatModelChanged;

    window.openPriceCatalogForMasterChat = function() {
      const modelSelect = document.getElementById("master-chat-model-select");
      if (typeof window.openPriceCatalogModal === "function") {
        window.openPriceCatalogModal(modelSelect, "");
      }
    };

    window.refreshMasterChatPrices = function(btn) {
      if (typeof window.refreshAgentTabPrices === "function") {
        return window.refreshAgentTabPrices(btn);
      }
    };

    // ===== Kontext-Meter & Compaction (M73, Teil 1+2) =====
    let ctxMeterTimer = null;
    function scheduleMasterChatContextMeter() {
      if (ctxMeterTimer) clearTimeout(ctxMeterTimer);
      ctxMeterTimer = setTimeout(updateMasterChatContextMeter, 800);
    }
    function fmtCtxK(n) {
      n = Number(n) || 0;
      return n >= 1000 ? (n / 1000).toFixed(1).replace(".", ",") + "k" : String(n);
    }
    function ctxBarClass(pct) {
      return "block h-full transition-all " + (pct >= 85 ? "bg-red-500" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500");
    }
    async function updateMasterChatContextMeter() {
      const bar = document.getElementById("master-chat-context-bar");
      const label = document.getElementById("master-chat-context-label");
      if (!bar || !label) return;
      const sid = currentMasterChatSessionId;
      if (!sid) { bar.style.width = "0%"; bar.className = ctxBarClass(0); label.textContent = "—"; return; }
      try {
        const selectedModel = (document.getElementById("master-chat-model-select")?.value || "").trim();
        const modelQs = selectedModel ? `&model=${encodeURIComponent(selectedModel)}` : "";
        const res = await fetch(`/api/chat/context-status?session_id=${encodeURIComponent(sid)}${modelQs}`);
        if (!res.ok) throw new Error("HTTP " + res.status);
        const d = await res.json();
        const pct = Math.max(0, Math.min(100, d.fill_pct || 0));
        bar.style.width = pct + "%";
        bar.className = ctxBarClass(pct);
        label.textContent = fmtCtxK(d.used_tokens) + "/" + fmtCtxK(d.max_context_tokens);
        const modelInfo = d.model ? ` · Modell: ${d.model}` : "";
        label.title = `Kontextfenster: ${d.used_tokens} von ${d.max_context_tokens} Tokens (${d.fill_pct}%) · ${d.message_count} Nachrichten${modelInfo}`;
        fillMasterChatContextPanel(d);
      } catch (e) {
        label.textContent = "—";
      }
    }
    function fillMasterChatContextPanel(d) {
      const bar = document.getElementById("ctx-panel-bar");
      if (bar) {
        const pct = Math.max(0, Math.min(100, d.fill_pct || 0));
        bar.style.width = pct + "%";
        bar.className = "h-full transition-all " + (pct >= 85 ? "bg-red-500" : pct >= 60 ? "bg-amber-500" : "bg-emerald-500");
      }
      const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
      set("ctx-panel-used", d.used_tokens.toLocaleString(chatLocale()));
      set("ctx-panel-max", d.max_context_tokens.toLocaleString(chatLocale()));
      set("ctx-panel-count", String(d.message_count ?? "—"));
      set("ctx-panel-compacted", d.compacted_parts > 0 ? d.compacted_parts + " Teile" : "nein");
    }
    window.toggleMasterChatContextPanel = function() {
      const panel = document.getElementById("master-chat-context-panel");
      if (!panel) return;
      panel.classList.toggle("hidden");
      if (!panel.classList.contains("hidden")) updateMasterChatContextMeter();
    };
    window.compactMasterChatSession = async function() {
      const sid = currentMasterChatSessionId;
      const btn = document.getElementById("ctx-panel-compact-btn");
      const resEl = document.getElementById("ctx-panel-result");
      if (!sid || !btn) return;
      btn.disabled = true;
      const oldLabel = btn.textContent;
      btn.textContent = "Komprimiere...";
      if (resEl) { resEl.classList.remove("hidden"); resEl.textContent = "Arbeite..."; }
      try {
        const selectedModel = (document.getElementById("master-chat-model-select")?.value || "").trim();
        const res = await fetch("/api/chat/compact-session", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ session_id: sid, model: selectedModel || null }),
        });
        const d = await res.json();
        if (d.compacted) {
          if (resEl) resEl.textContent = `Fertig: ${(d.original_tokens || 0).toLocaleString(chatLocale())} -> ${(d.compacted_tokens || 0).toLocaleString(chatLocale())} Tokens (${d.saved_pct}% gespart)`;
          await selectMasterChatSession(sid, true);
        } else {
          if (resEl) resEl.textContent = d.reason || "Nichts zu komprimieren.";
        }
        setTimeout(updateMasterChatContextMeter, 300);
      } catch (e) {
        if (resEl) resEl.textContent = "Fehler: " + e;
      } finally {
        btn.disabled = false;
        btn.textContent = oldLabel;
      }
    };
