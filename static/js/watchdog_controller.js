/**
 * static/js/watchdog_controller.js
 * Controller für den Internet-Watchdog (Kognition: Säule 4).
 * Beinhaltet:
 * 1. Quellen- und Funde-Verwaltung
 * 2. Sammelkorb (Basket) für Multi-Fund-Bündelung & Content-Synthese
 * 3. Quick-Actions: LinkedIn-Post, Robert-Dossier, Freies Prompting
 * 4. Priority-Keywords für Sofort-Pings auf Telegram
 */

(function() {
  // --- i18n-Helfer (Tranche 7) ---------------------------------------------
  // wdT() liefert den Katalogtext mit PFLICHT-Fallback: fehlt der Key in der
  // aktiven Sprache und in de, bleibt der deutsche Text stehen - nie "".
  // {platzhalter} werden aus params gefuellt (Zahlen stehen nie im Key).
  function wdT(key, fallback, params) {
    const i18n = window.archonI18n;
    let text = i18n ? i18n.t(key, fallback) : fallback;
    if (params) {
      Object.keys(params).forEach(name => {
        text = text.split(`{${name}}`).join(String(params[name]));
      });
    }
    return text;
  }

  // Aktive Sprache fuer Intl-Formatierung; "de" ist der Referenz-Fallback.
  function wdLocale() {
    return (window.archonI18n && window.archonI18n.currentLang) || 'de';
  }

  let watchdogConfig = null;
  let activeCategory = 'all';
  let searchQuery = '';
  let selectedFindingId = null;
  let currentWatchdogTab = 'radar';

  // Free-Tier-Radar State
  let freeTierData = null;
  let freeTierTierFilter = 'all';
  let freeTierSearch = '';
  let freeTierSelectedKey = null;
  let freeTierScanning = false;

  const WATCHDOG_HEADER_META = {
    radar: {
      titleKey: 'ui.watchdog_controller.header_radar_title',
      title: "Internet-Watchdog — Radar",
      subtitleKey: 'ui.watchdog_controller.header_radar_subtitle',
      subtitle: "Token-freie, autonome Dauerüberwachung für Markt, Bau, KI und Wettbewerbs-Quellen",
      icon: "/static/img/cadre_icons/watchdog_radar.png"
    },
    freetier: {
      titleKey: 'ui.watchdog_controller.header_freetier_title',
      title: "Internet-Watchdog — Free-Tier-Radar",
      subtitleKey: 'ui.watchdog_controller.header_freetier_subtitle',
      subtitle: "Live-Radar für frische Drops, Codename-Tests & Aktions-Deals (OpenCode Zen, Vercel, Kilo, AIPromoNow, OpenRouter)",
      icon: "/static/img/cadre_icons/live.png"
    },
    basket: {
      titleKey: 'ui.watchdog_controller.header_basket_title',
      title: "Internet-Watchdog — Sammelkorb",
      subtitleKey: 'ui.watchdog_controller.header_basket_subtitle',
      subtitle: "Multi-Fund-Bündelung & Content-Synthese für Dossiers und LinkedIn-Posts",
      icon: "/static/img/cadre_icons/watchdog_basket.png"
    },
    sources: {
      titleKey: 'ui.watchdog_controller.header_sources_title',
      title: "Internet-Watchdog — Quellen & Feeds",
      subtitleKey: 'ui.watchdog_controller.header_sources_subtitle',
      subtitle: "Konfiguration aller Google News Queries, RSS-Feeds und Webseiten-Diffs",
      icon: "/static/img/cadre_icons/watchdog_sources.png"
    },
    settings: {
      titleKey: 'ui.watchdog_controller.header_settings_title',
      title: "Internet-Watchdog — Optionen & Alarm",
      subtitleKey: 'ui.watchdog_controller.header_settings_subtitle',
      subtitle: "Taktung, Prioritäts-Keywords & Benachrichtigungen konfigurieren",
      icon: "/static/img/cadre_icons/watchdog_settings.png"
    }
  };

  async function fetchWatchdogConfig() {
    try {
      const res = await fetch('/api/v1/watchdog/config');
      if (res.ok) {
        watchdogConfig = await res.json();
        renderWatchdogView();
      }
    } catch (e) {
      console.error('[Watchdog] Fehler beim Laden:', e);
    }
  }

  function renderWatchdogView() {
    if (!watchdogConfig) return;

    // 1. Zähler & Badges
    const sourcesCount = (watchdogConfig.targets || []).length;
    const activeSourcesCount = (watchdogConfig.targets || []).filter(t => t.active).length;
    const findingsCount = (watchdogConfig.recent_findings || []).length;
    const basket = watchdogConfig.basket || [];
    const threshold = parseInt(watchdogConfig.basket_threshold || 3, 10);

    const sourcesBadge = document.getElementById('wd-sources-count-badge');
    if (sourcesBadge) sourcesBadge.textContent = sourcesCount;

    const sourcesActiveRatio = document.getElementById('wd-sources-active-ratio');
    if (sourcesActiveRatio) sourcesActiveRatio.textContent = wdT('ui.watchdog_controller.sources_active_ratio', '{active}/{total} aktiv', { active: activeSourcesCount, total: sourcesCount });

    const totalFindingsBadge = document.getElementById('wd-findings-total-badge');
    if (totalFindingsBadge) totalFindingsBadge.textContent = wdT('ui.watchdog_controller.findings_total', '{count} Funde', { count: findingsCount });

    const findingsCounterLabel = document.getElementById('wd-findings-counter-label');
    if (findingsCounterLabel) findingsCounterLabel.textContent = wdT('ui.watchdog_controller.findings_counter', '{count} Treffer', { count: findingsCount });

    const lastScanTime = document.getElementById('wd-last-scan-time-badge');
    if (lastScanTime) {
      lastScanTime.textContent = watchdogConfig.last_run 
        ? wdT('ui.watchdog_controller.last_scan_at', 'Letzter Scan: {time} Uhr', { time: new Date(watchdogConfig.last_run).toLocaleTimeString(wdLocale()) }) 
        : wdT('ui.watchdog_controller.last_scan_never', 'Letzter Scan: Noch keiner');
    }

    const footerInterval = document.getElementById('wd-sources-footer-interval');
    if (footerInterval) {
      footerInterval.textContent = wdT('ui.watchdog_controller.interval_minutes', '{count} Min.', { count: watchdogConfig.interval_minutes || 30 });
    }

    // 2. Sammelkorb Widget
    const basketCountEl = document.getElementById('wd-basket-count');
    const basketMaxEl = document.getElementById('wd-basket-max');
    const dispatchBasketBtn = document.getElementById('btn-wd-dispatch-basket');
    if (basketCountEl) basketCountEl.textContent = basket.length;
    if (basketMaxEl) basketMaxEl.textContent = threshold;
    if (dispatchBasketBtn) {
      dispatchBasketBtn.disabled = basket.length === 0;
      if (basket.length >= threshold) {
        dispatchBasketBtn.className = "px-2 py-0.5 rounded bg-amber-600 hover:bg-amber-500 text-white font-mono text-[10.5px] font-bold transition cursor-pointer shadow-xs animate-pulse";
      } else {
        dispatchBasketBtn.className = "px-2 py-0.5 rounded bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-[10.5px] font-bold transition cursor-pointer shadow-2xs disabled:opacity-40";
      }
    }

    // 3. Status Pill
    const statusPill = document.getElementById('wd-status-pill');
    const statusText = document.getElementById('wd-status-pill-text');
    if (statusPill && statusText) {
      if (watchdogConfig.enabled) {
        statusPill.className = "h-7 px-2 rounded-lg border text-[10.5px] font-mono font-bold flex items-center gap-1 transition cursor-pointer bg-emerald-500/10 border-emerald-500/25 text-emerald-600 dark:text-emerald-400";
        statusText.textContent = wdT('ui.watchdog_controller.status_active', 'Aktiv');
      } else {
        statusPill.className = "h-7 px-2 rounded-lg border text-[10.5px] font-mono font-bold flex items-center gap-1 transition cursor-pointer bg-zinc-500/10 border-zinc-500/25 text-zinc-400";
        statusText.textContent = wdT('ui.watchdog_controller.status_paused', 'Pausiert');
      }
    }

    // 4. Render Quellen & Funde
    renderWatchdogSources();
    renderWatchdogFindings();
    renderWatchdogSettingsModal();
    renderWatchdogBasketFull();
    renderWatchdogSourcesFull();

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function renderWatchdogSources() {
    const list = document.getElementById('wd-sources-list');
    if (!list || !watchdogConfig) return;

    const targets = watchdogConfig.targets || [];
    const filtered = activeCategory === 'all' 
      ? targets 
      : targets.filter(t => (t.category || '').toLowerCase() === activeCategory.toLowerCase());

    if (filtered.length === 0) {
      list.innerHTML = '<div class="text-center py-6 text-xs font-mono text-[var(--muted-foreground)]">' + wdT('ui.watchdog_controller.sources_empty', 'Keine Quellen in dieser Kategorie.') + '</div>';
      return;
    }

    list.innerHTML = filtered.map(t => `
      <div class="p-2 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]/30 flex items-center justify-between gap-2 transition ${t.active ? '' : 'opacity-60'}">
        <div class="flex items-center gap-2 min-w-0 flex-1">
          <button 
            type="button" 
            onclick="toggleWatchdogTarget('${escapeHtml(String(t.id || ''))}')"
            class="w-4 h-4 rounded flex items-center justify-center border transition shrink-0 cursor-pointer ${t.active ? 'bg-zinc-900 border-zinc-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-900' : 'border-[var(--border)] hover:border-[var(--foreground)]'}"
            title="${t.active ? wdT('ui.watchdog_controller.toggle_deactivate', 'Deaktivieren') : wdT('ui.watchdog_controller.toggle_activate', 'Aktivieren')}"
          >
            ${t.active ? '<span class="text-[9px] font-bold">✓</span>' : ''}
          </button>
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 truncate">
              <span class="font-bold text-xs text-[var(--foreground)] truncate">${escapeHtml(t.name)}</span>
            </div>
            <div class="text-[10px] font-mono text-[var(--muted-foreground)] truncate mt-0.5">
              ${escapeHtml(t.query_or_url)}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-1 shrink-0">
          <button 
            type="button" 
            onclick="deleteWatchdogTarget('${escapeHtml(String(t.id || ''))}')" 
            class="w-5 h-5 rounded hover:bg-rose-500/15 text-[var(--muted-foreground)] hover:text-rose-500 flex items-center justify-center transition cursor-pointer text-xs"
            title="${wdT('ui.watchdog_controller.remove_source', 'Quelle entfernen')}"
          >
            ✕
          </button>
        </div>
      </div>
    `).join('');
  }

  function renderWatchdogFindings() {
    const container = document.getElementById('wd-findings-stream-container');
    if (!container || !watchdogConfig) return;

    let findings = watchdogConfig.recent_findings || [];
    const basket = watchdogConfig.basket || [];
    const basketIds = new Set(basket.map(b => b.id));

    if (activeCategory !== 'all') {
      findings = findings.filter(f => (f.category || '').toLowerCase() === activeCategory.toLowerCase());
    }
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      findings = findings.filter(f => 
        (f.title || '').toLowerCase().includes(q) || 
        (f.target_name || '').toLowerCase().includes(q) ||
        (f.snippet || '').toLowerCase().includes(q)
      );
    }

    if (findings.length === 0) {
      container.innerHTML = `
        <div class="py-16 text-center text-xs font-mono text-[var(--muted-foreground)] space-y-2">
          <i data-lucide="radio" class="w-8 h-8 mx-auto opacity-40"></i>
          <p>${wdT("ui.watchdog_controller.findings_empty", "Noch keine Funde in dieser Auswahl. Klicke auf \"Prüfen\", um den Scan zu starten.")}</p>
        </div>
      `;
      return;
    }

    container.innerHTML = findings.map(f => {
      const isSelected = f.id === selectedFindingId;
      const inBasket = basketIds.has(f.id);
      const isPrio = !!f.is_priority;

      return `
        <div 
          onclick="selectWatchdogFinding('${escapeHtml(String(f.id || ''))}')"
          class="p-3 rounded-xl border transition cursor-pointer flex flex-col gap-1.5 ${
            isPrio 
              ? 'border-rose-500/40 bg-rose-500/5' 
              : isSelected 
                ? 'border-[var(--foreground)] bg-[var(--secondary)]/50 shadow-xs' 
                : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]/30'
          }"
        >
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 min-w-0">
              ${isPrio ? `
                <span class="text-[9.5px] px-1.5 py-0.5 rounded font-mono font-bold bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30 flex items-center gap-1 shrink-0">
                  <span class="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping"></span>
                  ${wdT('ui.watchdog_controller.badge_instant_alarm', 'SOFORT-ALARM')}
                </span>
              ` : `
                <span class="text-[9.5px] px-1.5 py-0.5 rounded font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">
                  ${escapeHtml(f.category || wdT('ui.watchdog_controller.category_radar', 'Radar'))}
                </span>
              `}
              <span class="text-[11px] font-mono text-[var(--muted-foreground)] truncate">
                ${escapeHtml(f.target_name || wdT('ui.watchdog_controller.source_fallback', 'Quelle'))}
              </span>
            </div>

            <!-- Schnell-Korb Toggle Checkbox -->
            <button 
              type="button" 
              onclick="event.stopPropagation(); toggleFindingInBasket('${escapeHtml(String(f.id || ''))}')"
              class="px-2 py-0.5 rounded font-mono text-[10px] flex items-center gap-1 transition cursor-pointer ${
                inBasket 
                  ? 'bg-amber-500/20 text-amber-600 dark:text-amber-400 border border-amber-500/40 font-bold' 
                  : 'bg-[var(--secondary)] text-[var(--muted-foreground)] hover:text-[var(--foreground)] border border-[var(--border)]'
              }"
              title="${inBasket ? wdT('ui.watchdog_controller.basket_remove', 'Aus Sammelkorb entfernen') : wdT('ui.watchdog_controller.basket_add_hint', 'In Sammelkorb für Content-Synthese legen')}"
            >
              <span>${inBasket ? wdT('ui.watchdog_controller.basket_in', '🧺 Im Korb') : wdT('ui.watchdog_controller.basket_add', '+ Korb')}</span>
            </button>
          </div>

          <div class="text-xs font-bold text-[var(--foreground)] leading-snug">
            ${escapeHtml(f.title || wdT('ui.watchdog_controller.finding_fallback', 'Fund'))}
          </div>

          ${f.snippet ? `
            <div class="text-[11.5px] text-[var(--muted-foreground)] line-clamp-2 leading-relaxed">
              ${escapeHtml(f.snippet)}
            </div>
          ` : ''}

          <div class="flex items-center justify-between pt-1 border-t border-[var(--border)]/60 text-[10.5px] font-mono">
            <span class="text-[var(--muted-foreground)]">${escapeHtml(f.detected_at || '')}</span>
            ${f.link && /^(https?:\/\/|\/)/i.test(String(f.link).trim()) ? `
              <a 
                href="${escapeHtml(f.link)}" 
                target="_blank" 
                rel="noreferrer" 
                onclick="event.stopPropagation()"
                class="hover:underline flex items-center gap-1 text-[var(--foreground)] font-semibold"
              >
                <span>${wdT('ui.watchdog_controller.open_link', 'Öffnen ↗')}</span>
              </a>
            ` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  function renderWatchdogSettingsModal() {
    if (!watchdogConfig) return;

    // Keywords
    const kwInput = document.getElementById('wd-cfg-priority-keywords');
    if (kwInput) {
      kwInput.value = (watchdogConfig.priority_keywords || []).join(', ');
    }

    // Threshold
    const threshInput = document.getElementById('wd-cfg-basket-threshold');
    if (threshInput) {
      threshInput.value = watchdogConfig.basket_threshold || 3;
    }

    // Intervall Buttons
    const cur = watchdogConfig.interval_minutes || 30;
    document.querySelectorAll('.wd-interval-btn').forEach(btn => {
      const val = parseInt(btn.getAttribute('data-interval') || '30', 10);
      if (val === cur) {
        btn.className = "wd-interval-btn px-2.5 py-1 rounded-lg border border-[var(--border)] font-mono text-xs cursor-pointer bg-[var(--secondary)] text-[var(--foreground)] font-bold shadow-xs";
      } else {
        btn.className = "wd-interval-btn px-2.5 py-1 rounded-lg border border-[var(--border)] font-mono text-xs hover:bg-[var(--secondary)] cursor-pointer text-[var(--muted-foreground)]";
      }
    });

    // Telegram Checkbox
    const tg = document.getElementById('wd-modal-chan-telegram');
    if (tg) tg.checked = Boolean(watchdogConfig.channels?.telegram ?? true);
  }

  async function saveWatchdogConfig(updated) {
    watchdogConfig = updated;
    renderWatchdogView();
    try {
      await fetch('/api/v1/watchdog/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated)
      });
    } catch (e) {
      console.error('[Watchdog] Fehler beim Speichern:', e);
    }
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Globale Aktionen ---

  function switchWatchdogSubTab(tab) {
    if (!tab) tab = "radar";
    currentWatchdogTab = tab;
    const tabs = ["radar", "freetier", "basket", "sources", "settings"];

    const meta = WATCHDOG_HEADER_META[tab] || WATCHDOG_HEADER_META.radar;
    const titleEl = document.getElementById("watchdog-main-title");
    const subtitleEl = document.getElementById("watchdog-main-subtitle");
    const headerImgEl = document.getElementById("watchdog-main-header-img");
    if (titleEl) titleEl.textContent = wdT(meta.titleKey, meta.title);
    if (subtitleEl) subtitleEl.textContent = wdT(meta.subtitleKey, meta.subtitle);
    if (headerImgEl) headerImgEl.src = meta.icon;

    tabs.forEach(t => {
      const btn = document.getElementById(`watchdog-subtab-btn-${t}`);
      const view = document.getElementById(`watchdog-subtab-${t}`);
      const iconWrap = btn ? btn.querySelector(".tile-icon-wrap") : null;
      const label = btn ? btn.querySelector(".watchdog-tab-label") : null;

      if (t === tab) {
        if (btn) {
          btn.className = "watchdog-header-tile active-cadre-tab flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150";
        }
        if (iconWrap) iconWrap.classList.add("active-tile");
        if (label) {
          label.className = "watchdog-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-red-600 font-bold leading-none";
        }
        if (view) view.classList.remove("hidden");
      } else {
        if (btn) {
          btn.className = "watchdog-header-tile flex flex-col items-center justify-between min-w-[56px] sm:min-w-[62px] h-[72px] py-1 px-0.5 bg-transparent border-0 shadow-none opacity-80 hover:opacity-100 cursor-pointer select-none transition-transform hover:scale-105 duration-150";
        }
        if (iconWrap) iconWrap.classList.remove("active-tile");
        if (label) {
          label.className = "watchdog-tab-label text-[10px] font-mono tracking-tight text-center whitespace-nowrap text-[var(--muted-foreground)] font-medium leading-none";
        }
        if (view) view.classList.add("hidden");
      }
    });

    if (tab === "basket") {
      renderWatchdogBasketFull();
    } else if (tab === "freetier") {
      if (!freeTierData) {
        fetchFreeTierSnapshot();
      } else {
        renderFreeTierRadar();
      }
    } else if (tab === "sources") {
      renderWatchdogSourcesFull();
    } else if (tab === "settings") {
      renderWatchdogSettingsModal();
    } else if (tab === "radar") {
      renderWatchdogFindings();
      renderWatchdogSources();
    }

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function renderWatchdogBasketFull() {
    const grid = document.getElementById('wd-basket-full-grid');
    if (!grid || !watchdogConfig) return;

    const basket = watchdogConfig.basket || [];
    if (basket.length === 0) {
      grid.innerHTML = `
        <div class="py-16 text-center text-xs font-mono text-[var(--muted-foreground)] space-y-2">
          <i data-lucide="shopping-bag" class="w-8 h-8 mx-auto opacity-40"></i>
          <p>${wdT("ui.watchdog_controller.basket_empty", "Der Sammelkorb ist leer. Markiere Funde im Radar mit \"+ Korb\", um sie für eine Bündel-Synthese vorzumerken.")}</p>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    grid.innerHTML = basket.map((f, idx) => `
      <div class="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]/20 transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div class="min-w-0 flex-1 space-y-1">
          <div class="flex items-center gap-2">
            <span class="text-[9.5px] px-2 py-0.5 rounded font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30 shrink-0">
              ${wdT('ui.watchdog_controller.basket_position', 'Pos. {index}', { index: idx + 1 })}
            </span>
            <span class="text-[9.5px] px-2 py-0.5 rounded font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">
              ${escapeHtml(f.category || wdT('ui.watchdog_controller.category_radar', 'Radar'))}
            </span>
            <span class="text-xs font-mono text-[var(--muted-foreground)] truncate">
              ${escapeHtml(f.target_name || wdT('ui.watchdog_controller.source_fallback', 'Quelle'))}
            </span>
            <span class="text-[10px] font-mono text-[var(--muted-foreground)] ml-auto shrink-0 hidden sm:inline">
              ${escapeHtml(f.detected_at || '')}
            </span>
          </div>

          <h4 class="text-xs sm:text-sm font-bold text-[var(--foreground)] leading-snug">
            ${escapeHtml(f.title || wdT('ui.watchdog_controller.finding_fallback', 'Fund'))}
          </h4>

          ${f.snippet ? `
            <p class="text-xs text-[var(--muted-foreground)] line-clamp-2 leading-relaxed">
              ${escapeHtml(f.snippet)}
            </p>
          ` : ''}

          ${f.link ? `
            <div class="pt-1">
              <a href="${escapeHtml(f.link)}" target="_blank" rel="noreferrer" class="text-[11px] font-mono text-[var(--foreground)] hover:underline inline-flex items-center gap-1 font-semibold">
                ${wdT('ui.watchdog_controller.open_source', 'Originalquelle öffnen ↗')}
              </a>
            </div>
          ` : ''}
        </div>

        <div class="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <button 
            type="button" 
            onclick="window.startWorkflowDagFromSignal && window.startWorkflowDagFromSignal('${escapeHtml(f.title || '')}', '${escapeHtml((f.snippet || '').slice(0, 220))}', '${escapeHtml(f.link || '')}')" 
            class="px-2.5 py-1.5 rounded-lg border border-indigo-500/30 hover:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-xs font-bold transition cursor-pointer flex items-center gap-1"
            title="Als Workflow-DAG starten"
          >
            <i data-lucide="play" class="w-3.5 h-3.5"></i>
            <span>DAG starten</span>
          </button>
          <button 
            type="button" 
            onclick="toggleFindingInBasket('${f.id}'); renderWatchdogBasketFull();" 
            class="px-2.5 py-1.5 rounded-lg border border-rose-500/30 hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 font-mono text-xs font-bold transition cursor-pointer flex items-center gap-1"
            title="${wdT('ui.watchdog_controller.basket_remove', 'Aus Sammelkorb entfernen')}"
          >
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            <span>${wdT('ui.watchdog_controller.remove', 'Entfernen')}</span>
          </button>
        </div>
      </div>
    `).join('');

    if (window.lucide) window.lucide.createIcons();
  }

  function renderWatchdogSourcesFull() {
    const list = document.getElementById('wd-sources-full-list');
    if (!list || !watchdogConfig) return;

    const targets = watchdogConfig.targets || [];
    if (targets.length === 0) {
      list.innerHTML = `
        <div class="py-16 text-center text-xs font-mono text-[var(--muted-foreground)] space-y-2">
          <i data-lucide="radio" class="w-8 h-8 mx-auto opacity-40"></i>
          <p>${wdT("ui.watchdog_controller.sources_none_configured", "Keine Überwachungsquellen konfiguriert. Klicke auf \"Neue Quelle\", um einen Feed oder Suchbegriff hinzuzufügen.")}</p>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    list.innerHTML = targets.map(t => `
      <div class="p-3 rounded-xl border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]/20 transition flex items-center justify-between gap-3 ${t.active ? '' : 'opacity-60'}">
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <button 
            type="button" 
            onclick="toggleWatchdogTarget('${t.id}'); renderWatchdogSourcesFull();" 
            class="w-5 h-5 rounded flex items-center justify-center border transition shrink-0 cursor-pointer ${t.active ? 'bg-zinc-900 border-zinc-900 text-white dark:bg-zinc-100 dark:border-zinc-100 dark:text-zinc-900' : 'border-[var(--border)] hover:border-[var(--foreground)]'}"
            title="${t.active ? wdT('ui.watchdog_controller.toggle_deactivate', 'Deaktivieren') : wdT('ui.watchdog_controller.toggle_activate', 'Aktivieren')}"
          >
            ${t.active ? '<span class="text-[10px] font-bold">✓</span>' : ''}
          </button>
          
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="font-bold text-xs sm:text-sm text-[var(--foreground)] truncate">${escapeHtml(t.name)}</span>
              <span class="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] shrink-0">
                ${escapeHtml(t.category || wdT('ui.watchdog_controller.category_general', 'Allgemein'))}
              </span>
              <span class="px-1.5 py-0.5 rounded text-[9.5px] font-mono uppercase bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/25 shrink-0 hidden sm:inline">
                ${escapeHtml(t.type || 'search_feed')}
              </span>
            </div>
            <div class="text-[11px] font-mono text-[var(--muted-foreground)] truncate mt-0.5">
              ${escapeHtml(t.query_or_url)}
            </div>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <span class="text-[10px] font-mono text-[var(--muted-foreground)] hidden md:inline">
            ${t.last_status ? escapeHtml(t.last_status) : wdT('ui.watchdog_controller.status_ready', 'Bereit')}
          </span>
          <button 
            type="button" 
            onclick="deleteWatchdogTarget('${t.id}'); renderWatchdogSourcesFull();" 
            class="px-2 py-1 rounded-lg border border-rose-500/30 hover:bg-rose-500/10 text-rose-600 dark:text-rose-400 font-mono text-xs font-semibold transition cursor-pointer flex items-center gap-1"
            title="${wdT('ui.watchdog_controller.remove_source', 'Quelle entfernen')}"
          >
            <i data-lucide="trash-2" class="w-3.5 h-3.5"></i>
            <span class="hidden sm:inline">${wdT('ui.watchdog_controller.delete', 'Löschen')}</span>
          </button>
        </div>
      </div>
    `).join('');

    if (window.lucide) window.lucide.createIcons();
  }

  window.switchWatchdogSubTab = switchWatchdogSubTab;
  window.renderWatchdogBasketFull = renderWatchdogBasketFull;
  window.renderWatchdogSourcesFull = renderWatchdogSourcesFull;

  window.initWatchdogView = function() {
    fetchWatchdogConfig();
    fetchFreeTierSnapshot();
  };

  window.selectWatchdogFinding = function(findingId) {
    selectedFindingId = findingId;
    renderWatchdogFindings();

    const finding = (watchdogConfig?.recent_findings || []).find(f => f.id === findingId);
    const preview = document.getElementById('wd-finding-preview-body');
    if (!preview || !finding) return;

    const basket = watchdogConfig.basket || [];
    const inBasket = basket.some(b => b.id === finding.id);

    preview.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[9.5px] px-2 py-0.5 rounded-full font-mono font-bold bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)]">
            ${escapeHtml(finding.category || wdT('ui.watchdog_controller.category_radar', 'Radar'))}
          </span>
          <span class="text-[11px] font-mono text-[var(--muted-foreground)]">
            ${escapeHtml(finding.detected_at || '')}
          </span>
        </div>

        <h3 class="text-sm font-bold text-[var(--foreground)] leading-snug">
          ${escapeHtml(finding.title || '')}
        </h3>

        <div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30 space-y-1">
          <div class="text-[10px] font-mono text-[var(--muted-foreground)] uppercase">${wdT('ui.watchdog_controller.preview_source', 'Überwachungs-Quelle')}</div>
          <div class="text-xs font-semibold text-[var(--foreground)]">${escapeHtml(finding.target_name || '')}</div>
        </div>

        ${finding.snippet ? `
          <div class="space-y-1">
            <div class="text-[10px] font-mono text-[var(--muted-foreground)] uppercase">${wdT('ui.watchdog_controller.preview_snippet', 'Inhalts-Auszug')}</div>
            <p class="text-xs text-[var(--foreground)] leading-relaxed bg-[var(--card)] p-2.5 rounded-xl border border-[var(--border)]">
              ${escapeHtml(finding.snippet)}
            </p>
          </div>
        ` : ''}

        <!-- AKTIONEN & PROMPTING FÜR DIESEN EINZELFUND -->
        <div class="space-y-2 pt-2 border-t border-[var(--border)]">
          <div class="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--foreground)]">${wdT('ui.watchdog_controller.actions_title', 'Aktionen & Content-Generierung')}</div>
          
          <!-- 1. LinkedIn Post generieren -->
          <button 
            type="button" 
            onclick="triggerSingleFindingAction('${finding.id}', 'linkedin_post')"
            class="w-full py-2 px-3 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-xs font-bold flex items-center justify-center gap-2 transition shadow-xs cursor-pointer"
          >
            <i data-lucide="share-2" class="w-3.5 h-3.5"></i>
            <span>${wdT('ui.watchdog_controller.action_linkedin', '📱 Als LinkedIn-Post generieren')}</span>
          </button>

          <!-- 2. Strategie-Dossier für Robert -->
          <button 
            type="button" 
            onclick="triggerSingleFindingAction('${finding.id}', 'robert_dossier')"
            class="w-full py-1.5 px-3 rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer shadow-2xs"
          >
            <i data-lucide="file-check" class="w-3.5 h-3.5"></i>
            <span>${wdT('ui.watchdog_controller.action_dossier', '📊 Strategische Analyse für Robert')}</span>
          </button>

          <!-- 3. In Sammelkorb legen / entfernen -->
          <button 
            type="button" 
            onclick="toggleFindingInBasket('${finding.id}')"
            class="w-full py-1.5 px-3 rounded-xl border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-xs font-medium flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <i data-lucide="shopping-bag" class="w-3.5 h-3.5 text-amber-500"></i>
            <span>${inBasket ? wdT('ui.watchdog_controller.basket_remove', 'Aus Sammelkorb entfernen') : wdT('ui.watchdog_controller.basket_add_bundle', 'In Sammelkorb für Bündel-Post')}</span>
          </button>

          ${finding.link ? `
            <a 
              href="${escapeHtml(finding.link)}" 
              target="_blank" 
              rel="noreferrer" 
              class="w-full py-1 px-3 text-center text-[11px] font-mono text-[var(--muted-foreground)] hover:text-[var(--foreground)] hover:underline block pt-1"
            >
              ${wdT('ui.watchdog_controller.open_article', 'Originalartikel im Browser aufrufen ↗')}
            </a>
          ` : ''}
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
  };

  window.toggleFindingInBasket = function(findingId) {
    if (!watchdogConfig) return;
    const basket = [...(watchdogConfig.basket || [])];
    const idx = basket.findIndex(b => b.id === findingId);

    if (idx >= 0) {
      basket.splice(idx, 1);
    } else {
      const finding = (watchdogConfig.recent_findings || []).find(f => f.id === findingId);
      if (finding) basket.push(finding);
    }

    saveWatchdogConfig({ ...watchdogConfig, basket });
  };

  window.dispatchWatchdogBasket = async function() {
    if (!watchdogConfig) return;
    const basket = watchdogConfig.basket || [];
    if (basket.length === 0) return;

    const btn = document.getElementById('btn-wd-dispatch-basket');
    if (btn) {
      btn.disabled = true;
      btn.textContent = wdT('ui.watchdog_controller.dispatch_busy', 'Übergebe...');
    }

    try {
      const res = await fetch('/api/v1/watchdog/dispatch_action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action_type: 'bundle_content',
          findings: basket,
          target_profile: 'storyteller_ghostwriter'
        })
      });

      if (res.ok) {
        const data = await res.json();
        alert(wdT('ui.watchdog_controller.dispatch_success', 'Bündel aus {count} Funden erfolgreich an Storyteller & Ghostwriter übergeben!\nTask-ID: {taskId}', { count: basket.length, taskId: data.task_id }));
        // Leere den Korb nach erfolgreichem Versand
        saveWatchdogConfig({ ...watchdogConfig, basket: [] });
      } else {
        alert(wdT('ui.watchdog_controller.dispatch_error', 'Fehler bei der Übergabe: {message}', { message: `HTTP ${res.status}` }));
      }
    } catch (e) {
      alert(wdT('ui.watchdog_controller.dispatch_error', 'Fehler bei der Übergabe: {message}', { message: e }));
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = wdT('ui.watchdog_controller.dispatch_start', 'Synthese starten');
      }
    }
  };

  window.triggerSingleFindingAction = async function(findingId, actionType) {
    const finding = (watchdogConfig?.recent_findings || []).find(f => f.id === findingId);
    if (!finding) return;

    try {
      const res = await fetch('/api/v1/watchdog/dispatch_action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action_type: actionType,
          findings: [finding]
        })
      });

      if (res.ok) {
        const data = await res.json();
        const roleLabel = actionType === 'linkedin_post' ? 'Storyteller & Ghostwriter' : 'Robert (CEO)';
        alert(wdT('ui.watchdog_controller.task_success', 'Aufgabe erfolgreich an {role} übergeben!\nTask-ID: {taskId}\nTitel: {title}', { role: roleLabel, taskId: data.task_id, title: data.title }));
      }
    } catch (e) {
      alert(wdT('ui.watchdog_controller.task_error', 'Fehler bei der Aufgaben-Erstellung: {message}', { message: e }));
    }
  };

  window.toggleWatchdogSourcesCollapse = function() {
    const col = document.getElementById('watchdog-sources-col');
    const expHead = document.getElementById('watchdog-sources-expanded-header');
    const colHead = document.getElementById('watchdog-sources-collapsed-header');
    const body = document.getElementById('watchdog-sources-body');
    const footer = document.getElementById('watchdog-sources-footer');

    if (!col) return;
    const isCollapsed = col.classList.contains('w-[56px]');

    if (isCollapsed) {
      col.classList.remove('w-[56px]', 'min-w-[56px]', 'max-w-[56px]');
      col.classList.add('w-[240px]', 'min-w-[240px]', 'max-w-[240px]');
      if (expHead) expHead.classList.remove('hidden');
      if (colHead) colHead.classList.add('hidden');
      if (body) body.classList.remove('hidden');
      if (footer) footer.classList.remove('hidden');
    } else {
      col.classList.remove('w-[240px]', 'min-w-[240px]', 'max-w-[240px]');
      col.classList.add('w-[56px]', 'min-w-[56px]', 'max-w-[56px]');
      if (expHead) expHead.classList.add('hidden');
      if (colHead) colHead.classList.remove('hidden');
      if (body) body.classList.add('hidden');
      if (footer) footer.classList.add('hidden');
    }
    if (window.lucide) window.lucide.createIcons();
  };

  window.filterWatchdogByCategory = function(cat) {
    activeCategory = cat;
    const label = document.getElementById('wd-cat-active-label');
    if (label) label.textContent = cat === 'all' ? wdT('ui.watchdog_controller.filter_all', 'Alle') : cat;

    document.querySelectorAll('.wd-cat-btn').forEach(btn => {
      const match = (btn.getAttribute('onclick') || '').includes(`'${cat}'`);
      if (match) {
        btn.className = "wd-cat-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-bold cursor-pointer transition";
      } else {
        btn.className = "wd-cat-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition";
      }
    });

    renderWatchdogSources();
    renderWatchdogFindings();
  };

  window.filterWatchdogFindingsList = function(q) {
    searchQuery = q.trim();
    renderWatchdogFindings();
  };

  window.toggleWatchdogAddForm = function(force) {
    const form = document.getElementById('wd-inline-add-form');
    if (!form) return;
    if (typeof force === 'boolean') {
      if (force) form.classList.remove('hidden');
      else form.classList.add('hidden');
    } else {
      form.classList.toggle('hidden');
    }
  };

  window.submitWatchdogNewTarget = function() {
    if (!watchdogConfig) return;
    const nameInput = document.getElementById('wd-input-name');
    const catInput = document.getElementById('wd-input-category');
    const typeSelect = document.getElementById('wd-input-type');
    const queryInput = document.getElementById('wd-input-query');

    const name = nameInput ? nameInput.value.trim() : '';
    const query = queryInput ? queryInput.value.trim() : '';
    if (!name || !query) {
      alert(wdT('ui.watchdog_controller.add_target_validation', 'Bitte Name und Suchbegriff/URL eingeben.'));
      return;
    }

    const newTarget = {
      id: `target-${Date.now().toString(36)}`,
      name: name,
      category: catInput ? catInput.value.trim() || 'Markt & Bau' : 'Markt & Bau',
      type: typeSelect ? typeSelect.value : 'search_feed',
      query_or_url: query,
      active: true,
      last_check: null,
      last_status: 'Neu angelegt'
    };

    const updated = {
      ...watchdogConfig,
      targets: [...(watchdogConfig.targets || []), newTarget]
    };

    saveWatchdogConfig(updated);
    if (nameInput) nameInput.value = '';
    if (queryInput) queryInput.value = '';
    window.toggleWatchdogAddForm(false);
  };

  window.toggleWatchdogGlobalEnabled = function() {
    if (!watchdogConfig) return;
    saveWatchdogConfig({ ...watchdogConfig, enabled: !watchdogConfig.enabled });
  };

  window.toggleWatchdogTarget = function(targetId) {
    if (!watchdogConfig) return;
    const targets = (watchdogConfig.targets || []).map(t => 
      t.id === targetId ? { ...t, active: !t.active } : t
    );
    saveWatchdogConfig({ ...watchdogConfig, targets });
  };

  window.deleteWatchdogTarget = function(targetId) {
    if (!watchdogConfig) return;
    const targets = (watchdogConfig.targets || []).filter(t => t.id !== targetId);
    saveWatchdogConfig({ ...watchdogConfig, targets });
  };

  window.setWatchdogInterval = function(mins) {
    if (!watchdogConfig) return;
    saveWatchdogConfig({ ...watchdogConfig, interval_minutes: mins });
  };

  window.toggleWatchdogChannel = function(chan, enabled) {
    if (!watchdogConfig) return;
    const channels = { ...(watchdogConfig.channels || {}), [chan]: enabled };
    saveWatchdogConfig({ ...watchdogConfig, channels });
  };

  window.triggerWatchdogRunNow = async function() {
    if (currentWatchdogTab === 'freetier') {
      await window.triggerFreeTierScanNow();
      return;
    }
    const icon = document.getElementById('wd-scan-spin-icon');
    const label = document.getElementById('wd-scan-btn-label');
    if (icon) icon.classList.add('animate-spin');
    if (label) label.textContent = wdT('ui.watchdog_controller.scan_running', 'Scannt...');

    try {
      const res = await fetch('/api/v1/watchdog/run_now', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        if (data.config) {
          watchdogConfig = data.config;
          renderWatchdogView();
        }
      }
    } catch (e) {
      console.error('[Watchdog] Scan-Fehler:', e);
    } finally {
      setTimeout(() => {
        if (icon) icon.classList.remove('animate-spin');
        if (label) label.textContent = wdT('ui.watchdog_controller.scan_button', 'Prüfen');
      }, 1500);
    }
  };

  // Optionen Modal
  window.openWatchdogSettingsModal = function() {
    const modal = document.getElementById('watchdog-settings-modal');
    if (modal) {
      modal.classList.remove('hidden');
      renderWatchdogSettingsModal();
      if (window.lucide) window.lucide.createIcons();
    }
  };

  window.closeWatchdogSettingsModal = function() {
    const modal = document.getElementById('watchdog-settings-modal');
    if (modal) modal.classList.add('hidden');
  };

  window.saveAndCloseWatchdogSettingsModal = function() {
    if (!watchdogConfig) return;
    const kwInput = document.getElementById('wd-cfg-priority-keywords');
    const threshInput = document.getElementById('wd-cfg-basket-threshold');

    const rawKws = kwInput ? kwInput.value : '';
    const kws = rawKws.split(',').map(s => s.strip ? s.strip() : s.trim()).filter(Boolean);
    const thresh = threshInput ? Math.max(1, parseInt(threshInput.value || '3', 10)) : 3;

    saveWatchdogConfig({
      ...watchdogConfig,
      priority_keywords: kws,
      basket_threshold: thresh
    });
    window.closeWatchdogSettingsModal();
  };

  // Sprachwechsel: sichtbare Reste neu lokalisieren (Engine uebersetzt nur
  // data-i18n*-Anker, dieser Controller rendert eigene Template-Strings).
  window.addEventListener('archon:language-changed', () => {
    if (!watchdogConfig) return;
    renderWatchdogView();
    switchWatchdogSubTab(currentWatchdogTab);
  });

  // =========================================================================
  // FREE-TIER-RADAR CONTROLLER (OpenCode Zen, Kilo Gateway, OpenRouter)
  // =========================================================================

  function formatContextLabel(ctx) {
    const n = parseInt(ctx || 0, 10);
    if (!n || n <= 0) return '—';
    if (n >= 1000000) {
      const m = n / 1048576;
      return `${m >= 0.95 && m <= 1.05 ? '1M' : (n / 1000000).toFixed(1) + 'M'} ctx`;
    }
    return `${Math.round(n / 1000)}k ctx`;
  }

  function tierBadgeMeta(tier) {
    if (tier === 'fresh_drop') {
      return {
        label: 'FRISCHER DROP',
        cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30'
      };
    }
    if (tier === 'curated_promo') {
      return {
        label: 'AKTIONS-DEAL',
        cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
      };
    }
    if (tier === 'codename_test') {
      return {
        label: 'CODENAME-TEST',
        cls: 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30'
      };
    }
    if (tier === 'gateway_exclusive') {
      return {
        label: 'GATEWAY EXKLUSIV',
        cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-400 border-sky-500/30'
      };
    }
    return {
      label: 'SHARED POOL · LIMITIERT',
      cls: 'bg-[var(--secondary)] text-[var(--muted-foreground)] border-[var(--border)]'
    };
  }

  function formatAgeBadge(days) {
    if (days === null || days === undefined) return '';
    const d = parseInt(days, 10);
    if (Number.isNaN(d)) return '';
    if (d === 0) return 'heute';
    if (d === 1) return 'vor 1 T.';
    return `vor ${d} T.`;
  }

  async function fetchFreeTierSnapshot() {
    try {
      const res = await fetch('/api/v1/watchdog/free-tier');
      if (res.ok) {
        freeTierData = await res.json();
        updateFreeTierTabBadge();
        if (currentWatchdogTab === 'freetier') {
          renderFreeTierRadar();
        }
      }
    } catch (e) {
      console.error('[FreeTierRadar] Laden fehlgeschlagen:', e);
    }
  }

  function updateFreeTierTabBadge() {
    const badge = document.getElementById('wd-freetier-tab-badge');
    if (!badge || !freeTierData) return;
    const c = freeTierData.counts || {};
    const highValue = (c.fresh_drop || 0) + (c.curated_promo || 0) + (c.codename_test || 0) + (c.gateway_exclusive || 0);
    if (highValue > 0) {
      badge.textContent = String(highValue);
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  function getFilteredFreeTierModels() {
    if (!freeTierData || !Array.isArray(freeTierData.models)) return [];
    const hideShared = document.getElementById('wd-ft-hide-shared')?.checked ?? true;
    const only200k = document.getElementById('wd-ft-only-200k')?.checked ?? false;
    const onlyTools = document.getElementById('wd-ft-only-tools')?.checked ?? false;
    const q = (freeTierSearch || '').toLowerCase();

    return freeTierData.models.filter(m => {
      if (freeTierTierFilter !== 'all' && m.tier !== freeTierTierFilter) return false;
      if (freeTierTierFilter === 'all' && hideShared && m.tier === 'shared_pool') return false;
      if (only200k && (parseInt(m.context_length || 0, 10) < 200000)) return false;
      if (onlyTools && !m.tools_supported) return false;
      if (q) {
        const hay = `${m.name || ''} ${m.model_id || ''} ${m.provider_label || ''} ${m.description || ''} ${m.opencode_ref || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderFreeTierRadar() {
    updateFreeTierTabBadge();
    if (!freeTierData) return;

    const counts = freeTierData.counts || {};
    const cfg = freeTierData.config || {};

    // 1. KPIs & Last Scan
    const setTxt = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setTxt('wd-ft-kpi-fresh', `${counts.fresh_drop || 0} Frisch (≤14T)`);
    setTxt('wd-ft-kpi-promo', `${counts.curated_promo || 0} Aktions-Deals`);
    setTxt('wd-ft-kpi-codename', `${counts.codename_test || 0} Codename`);
    setTxt('wd-ft-kpi-exclusive', `${counts.gateway_exclusive || 0} Gateway-Exklusiv`);
    setTxt('wd-ft-kpi-shared', `${counts.shared_pool || 0} Shared Pool`);

    const newPill = document.getElementById('wd-ft-kpi-new');
    if (newPill) {
      if ((counts.new_since_last || 0) > 0) {
        newPill.textContent = `${counts.new_since_last} Neu`;
        newPill.classList.remove('hidden');
      } else {
        newPill.classList.add('hidden');
      }
    }

    setTxt(
      'wd-ft-last-scan',
      freeTierData.last_scan
        ? new Date(freeTierData.last_scan).toLocaleTimeString(wdLocale(), { hour: '2-digit', minute: '2-digit' }) + ' Uhr'
        : 'Noch nie'
    );

    // 2. Auto-Radar Settings Controls sync
    const intervalSel = document.getElementById('wd-ft-interval-select');
    if (intervalSel && cfg.interval_minutes) {
      intervalSel.value = String(cfg.interval_minutes);
    }
    const notifyCb = document.getElementById('wd-ft-cfg-notify');
    if (notifyCb) notifyCb.checked = cfg.notify_on_new !== false;
    const exclSharedCb = document.getElementById('wd-ft-cfg-excl-shared');
    if (exclSharedCb) exclSharedCb.checked = cfg.notify_exclude_shared_pool !== false;

    // 3. Provider Status List
    const srcContainer = document.getElementById('wd-ft-sources-status');
    if (srcContainer) {
      const srcDefs = [
        { key: 'opencode_zen', label: 'OpenCode Zen' },
        { key: 'vercel_gateway', label: 'Vercel AI Gateway' },
        { key: 'kilo_gateway', label: 'Kilo Gateway' },
        { key: 'aipromonow', label: 'AIPromoNow (Deals)' },
        { key: 'openrouter', label: 'OpenRouter' }
      ];
      const statusMap = freeTierData.source_status || {};
      const srcCfg = cfg.sources || {};
      srcContainer.innerHTML = srcDefs.map(s => {
        const st = statusMap[s.key] || null;
        const enabled = srcCfg[s.key] !== false;
        const dotCls = !enabled
          ? 'bg-zinc-400'
          : (!st ? 'bg-amber-400' : (st.ok ? 'bg-emerald-500' : 'bg-rose-500'));
        const metaTxt = !enabled
          ? 'Aus'
          : (!st ? 'Bereit' : (st.ok ? `${st.count || 0} Mod. · ${st.latency_ms || 0}ms` : 'Fehler'));
        return `
          <div class="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/25 flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 min-w-0">
              <span class="w-2 h-2 rounded-full ${dotCls} shrink-0"></span>
              <div class="min-w-0">
                <div class="font-mono font-bold text-[10.5px] text-[var(--foreground)] truncate">${escapeHtml(s.label)}</div>
                <div class="font-mono text-[9.5px] text-[var(--muted-foreground)] truncate" title="${escapeHtml(st?.message || '')}">${escapeHtml(metaTxt)}</div>
              </div>
            </div>
            <input type="checkbox" ${enabled ? 'checked' : ''} onchange="toggleFreeTierSource('${s.key}', this.checked)" class="rounded border-[var(--border)] accent-emerald-600 cursor-pointer shrink-0" title="Quelle ein-/ausschalten">
          </div>
        `;
      }).join('');
    }

    // 4. External Tracker Links
    const trackerBox = document.getElementById('wd-ft-tracker-links');
    if (trackerBox) {
      const links = freeTierData.tracker_links || [];
      trackerBox.innerHTML = links.map(l => `
        <a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer"
           class="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--secondary)]/60 transition group"
           title="${escapeHtml(l.note || '')}">
          <span class="font-mono text-[10px] font-semibold text-[var(--foreground)] truncate">${escapeHtml(l.name)}</span>
          <span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] shrink-0 group-hover:text-sky-500">${escapeHtml(l.kind || 'Link')} ↗</span>
        </a>
      `).join('');
    }

    // 5. Filtered Models List
    const listEl = document.getElementById('wd-ft-models-list');
    const filtered = getFilteredFreeTierModels();
    setTxt('wd-ft-visible-count', `${filtered.length} von ${counts.total || 0} angezeigt`);

    if (listEl) {
      if (freeTierData.never_scanned && filtered.length === 0) {
        listEl.innerHTML = `
          <div class="py-16 text-center space-y-3 font-mono">
            <i data-lucide="radar" class="w-8 h-8 mx-auto text-emerald-500 opacity-70"></i>
            <p class="text-xs text-[var(--foreground)] font-bold">Free-Tier-Radar bereit für den ersten Live-Scan</p>
            <p class="text-[11px] text-[var(--muted-foreground)] max-w-md mx-auto">
              Fragt OpenCode Zen, Kilo Gateway und OpenRouter direkt per API ab und trennt echte Stealth-/Launch-Promos sauber von gedrosselten Shared-Pools.
            </p>
            <button type="button" onclick="triggerFreeTierScanNow()" class="px-4 py-2 rounded-xl bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 text-xs font-bold cursor-pointer shadow-xs">
              Ersten Live-Scan jetzt starten
            </button>
          </div>
        `;
      } else if (filtered.length === 0) {
        listEl.innerHTML = `
          <div class="py-12 text-center text-xs font-mono text-[var(--muted-foreground)] space-y-1.5">
            <p>Keine Modelle für die aktuellen Filter gefunden.</p>
            <p class="text-[10.5px]">Tipp: Deaktiviere „Shared-Pool ausblenden“ oder setze den Qualitäts-Filter auf „Alle“.</p>
          </div>
        `;
      } else {
        listEl.innerHTML = filtered.map((m, idx) => {
          const badge = tierBadgeMeta(m.tier);
          const ageLbl = formatAgeBadge(m.days_since_release);
          const isPromo = m.tier === 'curated_promo';
          const isSel = m.key === freeTierSelectedKey;
          const borderCls = isSel
            ? 'border-sky-500 bg-sky-500/5 ring-1 ring-sky-500/30'
            : 'border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)]/30';
          return `
            <div onclick="selectFreeTierModelByIndex(${idx})" data-ft-idx="${idx}"
                 class="p-3 rounded-xl border ${borderCls} transition cursor-pointer space-y-1.5 select-text group relative">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5 flex-wrap">
                    <span class="text-[9.5px] px-1.5 py-0.5 rounded font-mono font-bold border ${badge.cls}">${badge.label}</span>
                    ${m.is_new ? '<span class="text-[9.5px] px-1.5 py-0.5 rounded font-mono font-bold bg-emerald-500 text-white">NEU</span>' : ''}
                    ${(m.is_codename && m.tier !== 'codename_test') ? '<span class="text-[9.5px] px-1.5 py-0.5 rounded font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">Codename</span>' : ''}
                    ${m.expires_at ? `<span class="text-[9.5px] px-1.5 py-0.5 rounded font-mono font-bold bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/25">bis ${escapeHtml(m.expires_at)}</span>` : ''}
                    <span class="text-[10px] font-mono text-[var(--muted-foreground)]">${escapeHtml(m.provider_label || m.provider)}</span>
                  </div>
                  <div class="text-xs font-bold text-[var(--foreground)] mt-1 truncate">${escapeHtml(m.name || m.model_id)}</div>
                  ${!isPromo ? `<div class="text-[10.5px] font-mono text-[var(--muted-foreground)] truncate">${escapeHtml(m.model_id)}</div>` : ''}
                </div>
                <div class="flex items-start gap-1.5 shrink-0">
                  <div class="text-right space-y-1">
                    ${m.context_length > 0 ? `<div class="text-[10.5px] font-mono font-bold text-[var(--foreground)] px-2 py-0.5 rounded bg-[var(--secondary)] border border-[var(--border)]">${formatContextLabel(m.context_length)}</div>` : (isPromo ? '<div class="text-[10px] font-mono font-bold text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25">Aktion</div>' : '')}
                    ${ageLbl ? `<div class="text-[9.5px] font-mono text-[var(--muted-foreground)]" title="Release / Start: ${escapeHtml(m.release_date || '')}">${escapeHtml(ageLbl)}</div>` : (m.release_date ? `<div class="text-[9.5px] font-mono text-[var(--muted-foreground)]">${escapeHtml(m.release_date)}</div>` : '')}
                  </div>
                  <button type="button"
                          onclick="event.stopPropagation(); dismissFreeTierItemByIndex(${idx})"
                          title="Vorschlag dauerhaft aus Liste löschen"
                          class="w-6 h-6 rounded-lg border border-transparent hover:border-rose-500/30 hover:bg-rose-500/10 text-[var(--muted-foreground)] hover:text-rose-500 flex items-center justify-center transition cursor-pointer shrink-0 opacity-65 group-hover:opacity-100">
                    <i data-lucide="trash-2" class="w-3.5 h-3.5 pointer-events-none"></i>
                  </button>
                </div>
              </div>
              ${m.description ? `<p class="text-[11px] text-[var(--muted-foreground)] line-clamp-2">${escapeHtml(m.description)}</p>` : ''}
              <div class="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
                <div class="flex items-center gap-1 flex-wrap">
                  ${m.tools_supported ? '<span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">Tools</span>' : ''}
                  ${m.reasoning_supported ? '<span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20">Reasoning</span>' : ''}
                  ${m.vision_supported ? '<span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">Vision</span>' : ''}
                  ${m.open_weights ? '<span class="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[var(--secondary)] text-[var(--muted-foreground)] border border-[var(--border)]">Open-Weights</span>' : ''}
                </div>
                <span class="text-[9.5px] font-mono text-sky-600 dark:text-sky-400 truncate max-w-[180px]">${escapeHtml(isPromo ? 'Details & Link →' : (m.opencode_ref || ''))}</span>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    // 6. Ausgelaufene Promos & Ausgeblendete
    const dismissedBar = document.getElementById('wd-ft-dismissed-bar');
    const dismissedLbl = document.getElementById('wd-ft-dismissed-label');
    const dismissedCount = counts.dismissed || 0;
    if (dismissedBar) {
      if (dismissedCount > 0) {
        dismissedBar.classList.remove('hidden');
        if (dismissedLbl) dismissedLbl.textContent = `Ausgeblendete (${dismissedCount}) wiederherstellen`;
      } else {
        dismissedBar.classList.add('hidden');
      }
    }

    const remList = document.getElementById('wd-ft-removed-list');
    const removed = freeTierData.removed_recently || [];
    setTxt('wd-ft-removed-count', String(removed.length));
    if (remList) {
      if (removed.length === 0) {
        remList.innerHTML = '<div class="text-[10px] font-mono text-[var(--muted-foreground)] py-4 text-center">Noch keine ausgelaufenen Promos protokolliert.</div>';
      } else {
        remList.innerHTML = removed.map(r => `
          <div class="px-2 py-1 rounded-lg bg-[var(--secondary)]/30 border border-[var(--border)] flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="font-mono font-bold text-[10px] text-[var(--foreground)] truncate">${escapeHtml(r.model_id || r.name)}</div>
              <div class="font-mono text-[9px] text-[var(--muted-foreground)]">${escapeHtml(r.provider_label || r.provider)}</div>
            </div>
            <span class="text-[9px] font-mono text-amber-600 dark:text-amber-400 shrink-0">Beendet</span>
          </div>
        `).join('');
      }
    }

    // 7. Auto-select first visible model if none selected
    if (filtered.length > 0 && !filtered.some(m => m.key === freeTierSelectedKey)) {
      freeTierSelectedKey = filtered[0].key;
    }
    renderFreeTierDetail();

    if (window.lucide) window.lucide.createIcons();
  }

  function renderFreeTierDetail() {
    const box = document.getElementById('wd-ft-detail-body');
    if (!box) return;
    const model = (freeTierData?.models || []).find(m => m.key === freeTierSelectedKey);
    if (!model) {
      box.innerHTML = `
        <div class="py-12 text-center text-xs font-mono text-[var(--muted-foreground)] space-y-2">
          <i data-lucide="mouse-pointer-click" class="w-6 h-6 mx-auto opacity-40"></i>
          <p>Wähle links ein Modell aus, um Details und OpenCode-/OmniRoute-Snippets zu kopieren.</p>
        </div>
      `;
      return;
    }

    const badge = tierBadgeMeta(model.tier);
    const isPromo = model.tier === 'curated_promo';
    const ageLbl = formatAgeBadge(model.days_since_release);
    const snippetObj = {
      provider: model.provider_label,
      base_url: model.base_url,
      model: model.model_id,
      opencode_ref: model.opencode_ref
    };
    const snippetJson = JSON.stringify(snippetObj, null, 2);

    box.innerHTML = `
      <div class="space-y-3">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="text-[9.5px] px-2 py-0.5 rounded font-mono font-bold border ${badge.cls}">${badge.label}</span>
            ${model.is_codename ? '<span class="text-[9.5px] px-1.5 py-0.5 rounded font-mono font-bold bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">Codename</span>' : ''}
          </div>
          <span class="text-[10px] font-mono text-[var(--muted-foreground)]">${escapeHtml(model.provider_label || '')}</span>
        </div>

        <div>
          <h4 class="text-sm font-bold text-[var(--foreground)] leading-snug">${escapeHtml(model.name || model.model_id)}</h4>
          <div class="text-[11px] font-mono text-[var(--muted-foreground)] break-all mt-0.5">${escapeHtml(model.model_id)}</div>
        </div>

        ${model.description ? `<p class="text-xs text-[var(--foreground)]/90 leading-relaxed">${escapeHtml(model.description)}</p>` : ''}

        <div class="grid grid-cols-2 gap-2 text-[10.5px] font-mono">
          <div class="p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30">
            <div class="text-[9.5px] text-[var(--muted-foreground)] uppercase">${isPromo ? 'Ablaufdatum' : 'Kontext'}</div>
            <div class="font-bold text-[var(--foreground)]">${isPromo ? escapeHtml(model.expires_at || 'Befristet') : formatContextLabel(model.context_length)}</div>
          </div>
          <div class="p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30">
            <div class="text-[9.5px] text-[var(--muted-foreground)] uppercase">${isPromo ? 'Kontext' : 'Max Output'}</div>
            <div class="font-bold text-[var(--foreground)]">${isPromo ? formatContextLabel(model.context_length) : (model.max_output ? Math.round(model.max_output / 1000) + 'k Tok.' : '—')}</div>
          </div>
          <div class="p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30">
            <div class="text-[9.5px] text-[var(--muted-foreground)] uppercase">Release / Start</div>
            <div class="font-bold text-[var(--foreground)]">${escapeHtml(model.release_date || 'unbekannt')}${ageLbl ? ` (${escapeHtml(ageLbl)})` : ''}</div>
          </div>
          <div class="p-2 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/30">
            <div class="text-[9.5px] text-[var(--muted-foreground)] uppercase">Im Radar seit</div>
            <div class="font-bold text-[var(--foreground)]">${model.days_tracked || 0} Tag(en)</div>
          </div>
        </div>

        <div class="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--secondary)]/25 space-y-1">
          <div class="text-[10px] font-mono font-bold uppercase text-[var(--muted-foreground)]">Konditionen &amp; Datenschutz</div>
          <div class="text-[11px] text-[var(--foreground)]">${escapeHtml(model.rate_limit_hint || '')}</div>
          <div class="text-[10.5px] text-amber-600 dark:text-amber-400">${escapeHtml(model.privacy_note || '')}</div>
        </div>

        ${isPromo ? `
          <div class="flex flex-wrap gap-2">
            ${model.base_url ? `
              <a href="${escapeHtml(model.base_url)}" target="_blank" rel="noopener noreferrer"
                 class="px-3 py-2 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-[11px] font-bold transition inline-flex items-center gap-1.5">
                Zur Aktion / Claim-Seite ↗
              </a>
            ` : ''}
            ${model.source_url && model.source_url !== model.base_url ? `
              <a href="${escapeHtml(model.source_url)}" target="_blank" rel="noopener noreferrer"
                 class="px-3 py-2 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-[11px] font-semibold transition inline-flex items-center gap-1.5">
                AIPromoNow-Details ↗
              </a>
            ` : ''}
          </div>
        ` : `
          <div class="space-y-1.5">
            <div class="text-[10px] font-mono font-bold uppercase text-[var(--muted-foreground)]">1-Klick Kopieren</div>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" onclick="copyFreeTierSelected('opencode_ref', this)" class="px-2.5 py-1.5 rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90 font-mono text-[10.5px] font-bold cursor-pointer transition">
                OpenCode-Ref kopieren
              </button>
              <button type="button" onclick="copyFreeTierSelected('model_id', this)" class="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-[10.5px] font-semibold cursor-pointer transition">
                Modell-ID
              </button>
              <button type="button" onclick="copyFreeTierSelected('snippet', this)" class="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--secondary)] text-[var(--foreground)] font-mono text-[10.5px] font-semibold cursor-pointer transition">
                JSON-Snippet
              </button>
            </div>
            <pre class="p-2 rounded-xl border border-[var(--border)] bg-[var(--background)] text-[10px] font-mono text-[var(--foreground)] overflow-x-auto select-all">${escapeHtml(snippetJson)}</pre>
          </div>
          ${model.source_url ? `
            <a href="${escapeHtml(model.source_url)}" target="_blank" rel="noopener noreferrer"
               class="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-sky-600 dark:text-sky-400 hover:underline">
              Provider-Seite öffnen ↗
            </a>
          ` : ''}
        `}
      </div>
    `;
  }

  window.selectFreeTierModelByIndex = function(idx) {
    if (window.getSelection && window.getSelection().toString().trim().length > 0) {
      return;
    }
    const filtered = getFilteredFreeTierModels();
    const model = filtered[idx];
    if (!model) return;
    freeTierSelectedKey = model.key;
    renderFreeTierRadar();
  };

  window.dismissFreeTierItemByIndex = async function(idx) {
    const filtered = getFilteredFreeTierModels();
    const model = filtered[idx];
    if (!model || !model.key) return;
    try {
      const res = await fetch('/api/v1/watchdog/free-tier/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: model.key })
      });
      if (res.ok) {
        freeTierData = await res.json();
        if (freeTierSelectedKey === model.key) {
          freeTierSelectedKey = null;
        }
        renderFreeTierRadar();
      }
    } catch (e) {
      console.error('[FreeTierRadar] Ausblenden fehlgeschlagen:', e);
    }
  };

  window.restoreFreeTierDismissed = async function() {
    try {
      const res = await fetch('/api/v1/watchdog/free-tier/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      if (res.ok) {
        freeTierData = await res.json();
        renderFreeTierRadar();
      }
    } catch (e) {
      console.error('[FreeTierRadar] Wiederherstellen fehlgeschlagen:', e);
    }
  };

  window.setFreeTierFilter = function(tier) {
    freeTierTierFilter = tier || 'all';
    document.querySelectorAll('.wd-ft-tier-btn').forEach(btn => {
      const match = btn.getAttribute('data-ft-tier') === freeTierTierFilter;
      if (match) {
        btn.className = 'wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground)] font-bold cursor-pointer transition';
      } else {
        btn.className = 'wd-ft-tier-btn px-2 py-0.5 rounded text-[10px] font-mono border border-[var(--border)] hover:bg-[var(--secondary)] text-[var(--muted-foreground)] cursor-pointer transition';
      }
    });
    renderFreeTierRadar();
  };

  window.toggleFreeTierQuickFilter = function() {
    renderFreeTierRadar();
  };

  window.filterFreeTierSearch = function(val) {
    freeTierSearch = (val || '').trim();
    renderFreeTierRadar();
  };

  window.triggerFreeTierScanNow = async function() {
    if (freeTierScanning) return;
    freeTierScanning = true;
    const icon = document.getElementById('wd-ft-scan-icon');
    const label = document.getElementById('wd-ft-scan-label');
    const topIcon = document.getElementById('wd-scan-spin-icon');
    if (icon) icon.classList.add('animate-spin');
    if (topIcon) topIcon.classList.add('animate-spin');
    if (label) label.textContent = 'Scannt...';

    try {
      const res = await fetch('/api/v1/watchdog/free-tier/scan', { method: 'POST' });
      if (res.ok) {
        freeTierData = await res.json();
        renderFreeTierRadar();
      }
    } catch (e) {
      console.error('[FreeTierRadar] Live-Scan Fehler:', e);
    } finally {
      freeTierScanning = false;
      setTimeout(() => {
        if (icon) icon.classList.remove('animate-spin');
        if (topIcon) topIcon.classList.remove('animate-spin');
        if (label) label.textContent = 'Live-Scan';
      }, 600);
    }
  };

  async function saveFreeTierConfigPayload(payload) {
    try {
      const res = await fetch('/api/v1/watchdog/free-tier/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        freeTierData = await res.json();
        renderFreeTierRadar();
      }
    } catch (e) {
      console.error('[FreeTierRadar] Config-Speichern fehlgeschlagen:', e);
    }
  }

  window.toggleFreeTierSource = function(srcKey, enabled) {
    const currentSources = { ...(freeTierData?.config?.sources || {}), [srcKey]: !!enabled };
    saveFreeTierConfigPayload({ sources: currentSources });
  };

  window.saveFreeTierSettingsFromUI = function() {
    const intervalVal = parseInt(document.getElementById('wd-ft-interval-select')?.value || '60', 10);
    const notifyVal = document.getElementById('wd-ft-cfg-notify')?.checked ?? true;
    const exclSharedVal = document.getElementById('wd-ft-cfg-excl-shared')?.checked ?? true;
    saveFreeTierConfigPayload({
      interval_minutes: intervalVal,
      notify_on_new: notifyVal,
      notify_exclude_shared_pool: exclSharedVal
    });
  };

  window.copyFreeTierSelected = async function(kind, btnEl) {
    const model = (freeTierData?.models || []).find(m => m.key === freeTierSelectedKey);
    if (!model) return;
    let text = model.model_id;
    if (kind === 'opencode_ref') {
      text = model.opencode_ref || model.model_id;
    } else if (kind === 'snippet') {
      text = JSON.stringify({
        provider: model.provider_label,
        base_url: model.base_url,
        model: model.model_id,
        opencode_ref: model.opencode_ref
      }, null, 2);
    }
    try {
      await navigator.clipboard.writeText(text);
      if (btnEl) {
        const orig = btnEl.textContent;
        btnEl.textContent = 'Kopiert!';
        setTimeout(() => { btnEl.textContent = orig; }, 1200);
      }
    } catch (e) {
      console.error('[FreeTierRadar] Clipboard-Fehler:', e);
    }
  };

  window.openWatchdogModal = function() {
    if (typeof window.setTab === 'function') {
      window.setTab('watchdog');
    }
  };

})();
