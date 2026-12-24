import { LineIcon } from "@/components/ui/LineIcon";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { RefreshCw, ShoppingBag } from "lucide-react";
import {
  ApiError,
  apiFetch,
  type FreeTierConfig,
  type FreeTierSnapshot,
  type WatchdogConfig,
  type WatchdogConfigSaveResponse,
  type WatchdogDispatchResponse,
  type WatchdogFinding,
  type WatchdogRunNowResponse,
  type WatchdogTarget,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, PageHeader, PageShell, Tabs, type TabItem } from "@/components/ui";
import { BasketTab } from "@/views/watchdog/BasketTab";
import { FreeTierTab } from "@/views/watchdog/FreeTierTab";
import { MarketRadarTab } from "@/views/watchdog/MarketRadarTab";
import { RadarTab, type NewTargetDraft } from "@/views/watchdog/RadarTab";
import { SourcesTab } from "@/views/watchdog/SourcesTab";
import { OptionsTab } from "@/views/watchdog/OptionsTab";
import { YouTubeRadarTab } from "@/views/watchdog/YouTubeRadarTab";
import {
  FREE_TIER_BASE,
  WATCHDOG_BASE,
  type TierFilter,
  type WatchdogSubTab,
  copyText,
  formatClock,
} from "@/views/watchdog/shared";

export function WatchdogView() {
  const { t, lang } = useI18n();
  const [subTab, setSubTab] = useState<WatchdogSubTab>("radar");

  const [config, setConfig] = useState<WatchdogConfig | null>(null);
  const [configLoading, setConfigLoading] = useState<boolean>(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [findingSearch, setFindingSearch] = useState<string>("");
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [sourcesCollapsed, setSourcesCollapsed] = useState<boolean>(false);
  const [addFormOpen, setAddFormOpen] = useState<boolean>(false);
  const [newTarget, setNewTarget] = useState<NewTargetDraft>({
    name: "",
    category: "Markt & Bau",
    type: "search_feed",
    query: "",
  });
  const [keywordDraft, setKeywordDraft] = useState<string>("");
  const [thresholdDraft, setThresholdDraft] = useState<number>(3);
  const [dispatched, setDispatched] = useState<WatchdogDispatchResponse | null>(null);

  const [freeTier, setFreeTier] = useState<FreeTierSnapshot | null>(null);
  const [freeTierLoading, setFreeTierLoading] = useState<boolean>(true);
  const [freeTierError, setFreeTierError] = useState<string | null>(null);
  const [freeTierScanning, setFreeTierScanning] = useState<boolean>(false);
  const [tierFilter, setTierFilter] = useState<TierFilter>("all");
  const [hideShared, setHideShared] = useState<boolean>(true);
  const [only200k, setOnly200k] = useState<boolean>(false);
  const [onlyTools, setOnlyTools] = useState<boolean>(false);
  const [freeTierSearch, setFreeTierSearch] = useState<string>("");
  const [selectedModelKey, setSelectedModelKey] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const applyConfig = useCallback((next: WatchdogConfig) => {
    setConfig(next);
    setKeywordDraft((next.priority_keywords ?? []).join(", "));
    setThresholdDraft(Number(next.basket_threshold ?? 3));
  }, []);

  const fetchConfig = useCallback(
    async (signal?: AbortSignal) => {
      setConfigLoading(true);
      setConfigError(null);
      try {
        const data = await apiFetch<WatchdogConfig>(`${WATCHDOG_BASE}/config`, { signal });
        applyConfig(data ?? {});
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setConfigError(
          err instanceof ApiError ? `HTTP ${err.status}: ${err.message}` : "Watchdog-Konfiguration nicht erreichbar.",
        );
      } finally {
        setConfigLoading(false);
      }
    },
    [applyConfig],
  );

  const fetchFreeTier = useCallback(async (signal?: AbortSignal) => {
    setFreeTierLoading(true);
    setFreeTierError(null);
    try {
      const data = await apiFetch<FreeTierSnapshot>(FREE_TIER_BASE, { signal });
      setFreeTier(data ?? {});
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setFreeTierError(
        err instanceof ApiError ? `HTTP ${err.status}: ${err.message}` : "Free-Tier-Radar nicht erreichbar.",
      );
    } finally {
      setFreeTierLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetchConfig(controller.signal);
    void fetchFreeTier(controller.signal);
    return () => controller.abort();
  }, [fetchConfig, fetchFreeTier]);

  const persistConfig = useCallback(
    async (patch: Partial<WatchdogConfig>) => {
      if (!config) return;
      applyConfig({ ...config, ...patch });
      setSaving(true);
      try {
        const res = await apiFetch<WatchdogConfigSaveResponse>(`${WATCHDOG_BASE}/config`, {
          method: "POST",
          body: patch,
        });
        if (res?.config) applyConfig(res.config);
      } catch (err) {
        setConfigError(
          err instanceof ApiError ? `Speichern fehlgeschlagen: ${err.message}` : "Speichern fehlgeschlagen.",
        );
        await fetchConfig();
      } finally {
        setSaving(false);
      }
    },
    [config, applyConfig, fetchConfig],
  );

  const targets = config?.targets ?? [];
  const findings = config?.recent_findings ?? [];
  const basket = config?.basket ?? [];
  const threshold = Number(config?.basket_threshold ?? 3);

  const filteredSources = useMemo(() => {
    if (categoryFilter === "all") return targets;
    return targets.filter((tgt) => (tgt.category ?? "").toLowerCase() === categoryFilter.toLowerCase());
  }, [targets, categoryFilter]);

  const filteredFindings = useMemo(() => {
    const q = findingSearch.trim().toLowerCase();
    return findings.filter((f) => {
      if (categoryFilter !== "all" && (f.category ?? "").toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return `${f.title ?? ""} ${f.target_name ?? ""} ${f.snippet ?? ""}`.toLowerCase().includes(q);
    });
  }, [findings, categoryFilter, findingSearch]);

  const selectedFinding = useMemo(
    () => findings.find((f) => f.id === selectedFindingId) ?? null,
    [findings, selectedFindingId],
  );

  const basketIds = useMemo(() => new Set(basket.map((b) => b.id)), [basket]);
  const counts = freeTier?.counts ?? {};

  const filteredModels = useMemo(() => {
    const models = freeTier?.models ?? [];
    const q = freeTierSearch.trim().toLowerCase();
    return models.filter((m) => {
      if (tierFilter !== "all" && m.tier !== tierFilter) return false;
      if (tierFilter === "all" && hideShared && m.tier === "shared_pool") return false;
      if (only200k && Number(m.context_length ?? 0) < 200_000) return false;
      if (onlyTools && !m.tools_supported) return false;
      if (q) {
        const hay = `${m.name ?? ""} ${m.model_id ?? ""} ${m.provider_label ?? ""} ${m.description ?? ""} ${m.opencode_ref ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [freeTier, tierFilter, hideShared, only200k, onlyTools, freeTierSearch]);

  useEffect(() => {
    if (filteredModels.length === 0) {
      if (selectedModelKey !== null) setSelectedModelKey(null);
      return;
    }
    if (!selectedModelKey || !filteredModels.some((m) => m.key === selectedModelKey)) {
      setSelectedModelKey(filteredModels[0]?.key ?? null);
    }
  }, [filteredModels, selectedModelKey]);

  const selectedModel = useMemo(
    () => (freeTier?.models ?? []).find((m) => m.key === selectedModelKey) ?? null,
    [freeTier, selectedModelKey],
  );

  const activeSourceCount = targets.filter((tgt) => tgt.active).length;

  const handleRunNow = useCallback(async () => {
    if (subTab === "freetier") {
      if (freeTierScanning) return;
      setFreeTierScanning(true);
      setFreeTierError(null);
      try {
        const data = await apiFetch<FreeTierSnapshot>(`${FREE_TIER_BASE}/scan`, { method: "POST" });
        setFreeTier(data ?? {});
      } catch (err) {
        setFreeTierError(
          err instanceof ApiError ? `Live-Scan fehlgeschlagen: ${err.message}` : "Live-Scan fehlgeschlagen.",
        );
      } finally {
        setFreeTierScanning(false);
      }
      return;
    }
    if (scanning) return;
    setScanning(true);
    setConfigError(null);
    try {
      const data = await apiFetch<WatchdogRunNowResponse>(`${WATCHDOG_BASE}/run_now`, { method: "POST" });
      if (data?.config) applyConfig(data.config);
      else await fetchConfig();
    } catch (err) {
      setConfigError(err instanceof ApiError ? `Scan fehlgeschlagen: ${err.message}` : "Scan fehlgeschlagen.");
    } finally {
      setScanning(false);
    }
  }, [subTab, scanning, freeTierScanning, applyConfig, fetchConfig]);

  const handleToggleTarget = useCallback(
    (targetId?: string) => {
      if (!targetId) return;
      void persistConfig({
        targets: targets.map((tgt) => (tgt.id === targetId ? { ...tgt, active: !tgt.active } : tgt)),
      });
    },
    [targets, persistConfig],
  );

  const handleDeleteTarget = useCallback(
    (targetId?: string) => {
      if (!targetId) return;
      void persistConfig({ targets: targets.filter((tgt) => tgt.id !== targetId) });
    },
    [targets, persistConfig],
  );

  const handleAddTarget = useCallback(() => {
    const name = newTarget.name.trim();
    const query = newTarget.query.trim();
    if (!name || !query) return;
    const created: WatchdogTarget = {
      id: `target-${Date.now().toString(36)}`,
      name,
      category: newTarget.category.trim() || "Markt & Bau",
      type: newTarget.type,
      query_or_url: query,
      active: true,
      last_check: null,
      last_status: "Neu angelegt",
    };
    void persistConfig({ targets: [...targets, created] });
    setNewTarget({ name: "", category: "Markt & Bau", type: "search_feed", query: "" });
    setAddFormOpen(false);
  }, [newTarget, targets, persistConfig]);

  const handleToggleBasket = useCallback(
    (finding: WatchdogFinding) => {
      const exists = basket.some((b) => b.id === finding.id);
      void persistConfig({
        basket: exists ? basket.filter((b) => b.id !== finding.id) : [...basket, finding],
      });
    },
    [basket, persistConfig],
  );

  // Vorher als Inline-Arrow an zwei Kinder gereicht -- dadurch aenderte sich die
  // Prop-Identitaet bei jedem Render und entwertete deren React.memo.
  const handleClearDispatched = useCallback(() => setDispatched(null), []);

  const handleDispatch = useCallback(
    async (actionType: string, payloadFindings: WatchdogFinding[], targetProfile?: string) => {
      if (payloadFindings.length === 0) return;
      setDispatched(null);
      try {
        const res = await apiFetch<WatchdogDispatchResponse>(`${WATCHDOG_BASE}/dispatch_action`, {
          method: "POST",
          body: {
            action_type: actionType,
            findings: payloadFindings,
            ...(targetProfile ? { target_profile: targetProfile } : {}),
          },
        });
        setDispatched(res);
        if (res?.ok && actionType === "bundle_content") {
          await persistConfig({ basket: [] });
        }
      } catch (err) {
        setDispatched({
          ok: false,
          error: err instanceof ApiError ? err.message : "Übergabe fehlgeschlagen.",
        });
      }
    },
    [persistConfig],
  );

  const handleSaveAdvanced = useCallback(() => {
    const keywords = keywordDraft
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const safeThreshold = Math.min(15, Math.max(1, Math.round(thresholdDraft) || 3));
    void persistConfig({ priority_keywords: keywords, basket_threshold: safeThreshold });
  }, [keywordDraft, thresholdDraft, persistConfig]);

  const handleToggleChannel = useCallback(
    (channel: string, enabled: boolean) => {
      void persistConfig({ channels: { ...(config?.channels ?? {}), [channel]: enabled } });
    },
    [config, persistConfig],
  );

  const patchFreeTierConfig = useCallback(async (patch: Partial<FreeTierConfig>) => {
    setFreeTierError(null);
    try {
      const data = await apiFetch<FreeTierSnapshot>(`${FREE_TIER_BASE}/config`, { method: "POST", body: patch });
      setFreeTier(data ?? {});
    } catch (err) {
      setFreeTierError(
        err instanceof ApiError ? `Einstellung nicht gespeichert: ${err.message}` : "Einstellung nicht gespeichert.",
      );
    }
  }, []);

  const handleDismissModel = useCallback(async (key: string) => {
    try {
      const data = await apiFetch<FreeTierSnapshot>(`${FREE_TIER_BASE}/dismiss`, {
        method: "POST",
        body: { key },
      });
      setFreeTier(data ?? {});
      setSelectedModelKey((prev) => (prev === key ? null : prev));
    } catch (err) {
      setFreeTierError(
        err instanceof ApiError ? `Ausblenden fehlgeschlagen: ${err.message}` : "Ausblenden fehlgeschlagen.",
      );
    }
  }, []);

  const handleRestoreDismissed = useCallback(async () => {
    try {
      const data = await apiFetch<FreeTierSnapshot>(`${FREE_TIER_BASE}/restore`, { method: "POST", body: {} });
      setFreeTier(data ?? {});
    } catch (err) {
      setFreeTierError(
        err instanceof ApiError
          ? `Wiederherstellen fehlgeschlagen: ${err.message}`
          : "Wiederherstellen fehlgeschlagen.",
      );
    }
  }, []);

  const handleCopy = useCallback(async (field: string, text: string) => {
    if (await copyText(text)) {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1200);
    }
  }, []);

  const subTabItems = useMemo<TabItem<WatchdogSubTab>[]>(
    () => [
      {
        id: "radar",
        label: t("view.watchdog.tab_radar", "Radar"),
        title: t("view.watchdog.title_tab_radar", "Web-Radar & Funde-Triage"),
        icon: <LineIcon src="/static/img/cadre_icons/watchdog_radar.png" alt="" className="h-10 w-10 object-contain" />,
        badge: findings.length || undefined,
      },
      {
        id: "freetier",
        label: t("view.watchdog.ft_tab_label", "Free-Tier"),
        title: t("view.watchdog.ft_title_tab", "Free-Tier-Radar (Stealth-Promos & 0-$-Modelle)"),
        icon: <LineIcon src="/static/img/cadre_icons/live.png" alt="" className="h-10 w-10 object-contain" />,
        badge:
          (counts.fresh_drop ?? 0) +
            (counts.curated_promo ?? 0) +
            (counts.codename_test ?? 0) +
            (counts.gateway_exclusive ?? 0) || undefined,
      },
      {
        id: "youtube",
        label: t("view.watchdog.tab_youtube", "YouTube"),
        title: t("view.watchdog.title_tab_youtube", "YouTube-Trend-Radar & Kanal-Watchlist"),
        icon: <LineIcon src="/static/img/cadre_icons/endprodukte.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "market",
        label: t("view.watchdog.tab_market", "Markt (M143)"),
        title: t("view.watchdog.title_tab_market", "Read-Only Markt-Radar & Trading-Desk-Feed"),
        icon: <LineIcon src="/static/img/cadre_icons/finance_analytics.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "basket",
        label: t("view.watchdog.tab_basket", "Korb"),
        title: t("view.watchdog.title_tab_basket", "Sammelkorb & Content-Synthese"),
        icon: <LineIcon src="/static/img/cadre_icons/watchdog_basket.png" alt="" className="h-10 w-10 object-contain" />,
        badge: basket.length || undefined,
      },
      {
        id: "sources",
        label: t("view.watchdog.tab_sources", "Quellen"),
        title: t("view.watchdog.title_tab_sources", "Radar-Quellen & RSS-Feeds"),
        icon: <LineIcon src="/static/img/cadre_icons/watchdog_sources.png" alt="" className="h-10 w-10 object-contain" />,
        badge: targets.length || undefined,
      },
      {
        id: "options",
        label: t("view.watchdog.tab_options", "Optionen"),
        title: t("view.watchdog.title_tab_options", "Taktung, Alarm-Keywords & Kanäle"),
        icon: <LineIcon src="/static/img/cadre_icons/watchdog_settings.png" alt="" className="h-10 w-10 object-contain" />,
      },
    ],
    [t, findings.length, counts, basket.length, targets.length],
  );

  const headerEnabled = config?.enabled !== false;
  const headerTitleSuffix =
    subTab === "freetier"
      ? t("view.watchdog.title_suffix_freetier", "Free-Tier-Radar")
      : subTab === "basket"
        ? t("view.watchdog.title_suffix_basket", "Sammelkorb")
        : subTab === "sources"
          ? t("view.watchdog.title_suffix_sources", "Radar-Quellen")
          : subTab === "options"
            ? t("view.watchdog.title_suffix_options", "Optionen")
            : t("view.watchdog.tab_radar", "Radar");

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={t("nav.watchdog", "Internet-Watchdog") + " — " + headerTitleSuffix}
          subtitle={
            subTab === "freetier"
              ? t("view.watchdog.ft_subtitle", "Live-Radar für frische Drops, Codename-Tests & Aktions-Deals (OpenCode Zen, Vercel, Kilo, AIPromoNow, OpenRouter)")
              : t("view.watchdog.subtitle", "Token-freie, autonome Dauerüberwachung für Markt, Bau, KI und Wettbewerbs-Quellen")
          }
          onHelp={() => openContextHelp("watchdog")}
          helpTitle={t("view.watchdog.title_help", "Hilfe zum Internet-Watchdog")}
          badge={
            <span className="flex flex-nowrap items-center gap-1">
              <button
                type="button"
                onClick={() => void persistConfig({ enabled: !headerEnabled })}
                disabled={!config || saving}
                title={t("view.watchdog.title_toggle", "Global an-/ausschalten")}
                className={cn(
                  "inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-xs font-mono font-sans! font-bold transition-colors cursor-pointer disabled:opacity-50",
                  headerEnabled
                    ? "bg-[var(--ds-success-soft)] text-[var(--ds-success)] border-[color-mix(in_srgb,var(--ds-success)_40%,transparent)]"
                    : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)] border-[var(--ds-border)]",
                )}
              >
                <span
                  className={cn(
                    "w-1.5 h-1.5 rounded-full",
                    headerEnabled ? "bg-[var(--ds-success)] animate-pulse" : "bg-[var(--ds-text-muted)]",
                  )}
                />
                {headerEnabled
                  ? t("ui.watchdog_controller.status_active", "Aktiv")
                  : t("ui.watchdog_controller.status_paused", "Pausiert")}
              </button>
              <Badge tone="neutral" className="px-1.5 text-xs">
                {t("ui.watchdog_controller.findings_total", "{count} Funde", { count: findings.length })}
              </Badge>
              <button
                type="button"
                onClick={() => setSubTab("basket")}
                title={t("view.watchdog.title_basket_widget", "Sammelkorb öffnen")}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs font-mono font-sans! font-bold bg-[var(--ds-warning-soft)] text-[var(--ds-warning)] border border-[color-mix(in_srgb,var(--ds-warning)_40%,transparent)] hover:opacity-80 transition cursor-pointer"
              >
                <ShoppingBag className="h-2.5 w-2.5" />
                {t("view.watchdog.basket_label", "Korb:")} {basket.length}/{threshold}
              </button>
            </span>
          }
          actions={
            <div className="flex items-center gap-2.5">
              <span className="hidden font-mono font-sans! text-xs text-[var(--ds-text-muted)] xl:inline">
                {config?.last_run
                  ? t("ui.watchdog_controller.last_scan_at", "Letzter Scan: {time} Uhr", {
                      time: formatClock(config.last_run, lang),
                    })
                  : t("ui.watchdog_controller.last_scan_never", "Letzter Scan: --:--")}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={scanning || freeTierScanning}
                onClick={() => void handleRunNow()}
                title={
                  subTab === "freetier"
                    ? t("view.watchdog.ft_scan_title", "OpenCode Zen, Kilo Gateway & OpenRouter jetzt live abfragen")
                    : t("view.watchdog.title_scan", "Alle aktiven Quellen sofort abfragen")
                }
              >
                <RefreshCw className={cn("w-3.5 h-3.5", (scanning || freeTierScanning) && "animate-spin")} />
                {subTab === "freetier"
                  ? t("view.watchdog.ft_live_scan", "Live-Scan")
                  : t("view.watchdog.scan_btn", "Scan")}
              </Button>
            </div>
          }
          tabs={
            <Tabs
              variant="tiles"
              items={subTabItems}
              value={subTab}
              onChange={setSubTab}
              aria-label={t("nav.watchdog", "Internet-Watchdog")}
              className="pb-2.5"
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3">

      {subTab === "radar" && (
        <RadarTab
          config={config}
          configLoading={configLoading}
          configError={configError}
          targets={targets}
          filteredSources={filteredSources}
          activeSourceCount={activeSourceCount}
          findings={findings}
          filteredFindings={filteredFindings}
          selectedFinding={selectedFinding}
          selectedFindingId={selectedFindingId}
          basket={basket}
          basketIds={basketIds}
          threshold={threshold}
          categoryFilter={categoryFilter}
          findingSearch={findingSearch}
          sourcesCollapsed={sourcesCollapsed}
          addFormOpen={addFormOpen}
          newTarget={newTarget}
          dispatched={dispatched}
          onCategoryFilterChange={setCategoryFilter}
          onFindingSearchChange={setFindingSearch}
          onSelectFinding={setSelectedFindingId}
          onToggleSourcesCollapsed={setSourcesCollapsed}
          onToggleAddForm={setAddFormOpen}
          onNewTargetChange={setNewTarget}
          onAddTarget={handleAddTarget}
          onToggleTarget={handleToggleTarget}
          onDeleteTarget={handleDeleteTarget}
          onToggleBasket={handleToggleBasket}
          onDispatch={handleDispatch}
          onClearDispatched={handleClearDispatched}
          onRunNow={handleRunNow}
          onReloadConfig={fetchConfig}
        />
      )}

      {subTab === "freetier" && (
        <FreeTierTab
          freeTier={freeTier}
          freeTierLoading={freeTierLoading}
          freeTierError={freeTierError}
          freeTierScanning={freeTierScanning}
          tierFilter={tierFilter}
          hideShared={hideShared}
          only200k={only200k}
          onlyTools={onlyTools}
          freeTierSearch={freeTierSearch}
          filteredModels={filteredModels}
          selectedModel={selectedModel}
          selectedModelKey={selectedModelKey}
          copiedField={copiedField}
          onTierFilterChange={setTierFilter}
          onHideSharedChange={setHideShared}
          onOnly200kChange={setOnly200k}
          onOnlyToolsChange={setOnlyTools}
          onSearchChange={setFreeTierSearch}
          onSelectModel={setSelectedModelKey}
          onPatchConfig={patchFreeTierConfig}
          onDismissModel={handleDismissModel}
          onRestoreDismissed={handleRestoreDismissed}
          onRunScan={handleRunNow}
          onReload={fetchFreeTier}
          onCopy={handleCopy}
        />
      )}

      {subTab === "youtube" && <YouTubeRadarTab />}

      {subTab === "market" && <MarketRadarTab />}

      {subTab === "basket" && (
        <BasketTab
          basket={basket}
          threshold={threshold}
          dispatched={dispatched}
          onClearDispatched={handleClearDispatched}
          onGoToRadar={() => setSubTab("radar")}
          onToggleBasket={handleToggleBasket}
          onDispatch={handleDispatch}
        />
      )}

      {subTab === "sources" && (
        <SourcesTab
          targets={targets}
          onOpenAddSource={() => {
            setSubTab("radar");
            setAddFormOpen(true);
          }}
          onToggleTarget={handleToggleTarget}
          onDeleteTarget={handleDeleteTarget}
        />
      )}

      {subTab === "options" && (
        <OptionsTab
          config={config}
          saving={saving}
          keywordDraft={keywordDraft}
          thresholdDraft={thresholdDraft}
          onKeywordDraftChange={setKeywordDraft}
          onThresholdDraftChange={setThresholdDraft}
          onSaveAdvanced={handleSaveAdvanced}
          onSelectInterval={(minutes) => void persistConfig({ interval_minutes: minutes })}
          onToggleChannel={handleToggleChannel}
        />
      )}
      </div>
    </PageShell>
  );
}
