import { menuTitle } from "@/nav/navigation";
import { BarChart3, Database, Gift, Radar, Settings2, ShoppingBasket, Tv } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import {
  ApiError,
  apiFetch,
  type FreeTierConfig,
  type FreeTierModel,
  type FreeTierSnapshot,
  type WatchdogConfig,
  type WatchdogConfigSaveResponse,
  type WatchdogDispatchResponse,
  type WatchdogFinding,
  type WatchdogRunNowResponse,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { PageHeader, SyncHeaderButton, PageShell, Tabs, type TabItem } from "@/components/ui";
import { BasketTab } from "@/views/watchdog/BasketTab";
import { FreeTierTab } from "@/views/watchdog/FreeTierTab";
import { MarketRadarTab } from "@/views/watchdog/MarketRadarTab";
import { RadarTab } from "@/views/watchdog/RadarTab";
import { SourcesTab } from "@/views/watchdog/SourcesTab";
import { OptionsTab } from "@/views/watchdog/OptionsTab";
import { YouTubeRadarTab } from "@/views/watchdog/YouTubeRadarTab";
import { by, useSorted, type SortOption } from "@/views/watchdog/sorting";
import {
  FREE_TIER_BASE,
  WATCHDOG_BASE,
  type TierFilter,
  type WatchdogSubTab,
  copyText,
  formatClock,
} from "@/views/watchdog/shared";

const MODEL_SORTS: ReadonlyArray<SortOption<FreeTierModel>> = [
  { id: "recommended", label: "Empfohlen" },
  { id: "date", label: "Neueste zuerst", compare: by((m) => m.days_since_release) },
  { id: "found", label: "Zuletzt entdeckt", compare: by((m) => m.first_seen_at, "ab") },
  { id: "expires", label: "Läuft bald ab", compare: by((m) => m.expires_at) },
  { id: "context", label: "Größter Kontext", compare: by((m) => m.context_length || null, "ab") },
  { id: "provider", label: "Anbieter A–Z", compare: by((m) => m.provider_label ?? m.provider) },
  { id: "name", label: "Name A–Z", compare: by((m) => m.name ?? m.model_id) },
];

export function WatchdogView() {
  const { t, lang } = useI18n();
  const [subTab, setSubTab] = useState<WatchdogSubTab>("radar");

  const [config, setConfig] = useState<WatchdogConfig | null>(null);
  const [configLoading, setConfigLoading] = useState<boolean>(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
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
  const dismissed = (config?.dismissed_findings as string[] | undefined) ?? [];
  const findings = (config?.recent_findings ?? []).filter((f) => !dismissed.includes(f.id ?? ""));
  const basket = config?.basket ?? [];
  const threshold = Number(config?.basket_threshold ?? 3);

  const basketIds = useMemo(() => new Set(basket.map((b) => b.id)), [basket]);
  const counts = freeTier?.counts ?? {};

  const matchingModels = useMemo(() => {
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
  const { sorted: filteredModels, control: modelSort } = useSorted("freetier", matchingModels, MODEL_SORTS);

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

  const handleDismissFindings = useCallback(
    (ids: string[]) => {
      const before = (config?.dismissed_findings as string[] | undefined) ?? [];
      void persistConfig({ dismissed_findings: [...before, ...ids] });
    },
    [config, persistConfig],
  );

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
        icon: <Radar className="h-6 w-6" />,
      },
      {
        id: "freetier",
        label: t("view.watchdog.ft_tab_label", "Free-Tier"),
        title: t("view.watchdog.ft_title_tab", "Free-Tier-Radar (Stealth-Promos & 0-$-Modelle)"),
        icon: <Gift className="h-6 w-6" />,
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
        icon: <Tv className="h-6 w-6" />,
      },
      {
        id: "market",
        label: "Markt",
        title: t("view.watchdog.title_tab_market", "Read-Only Markt-Radar & Trading-Desk-Feed"),
        icon: <BarChart3 className="h-6 w-6" />,
      },
      {
        id: "basket",
        label: t("view.watchdog.tab_basket", "Korb"),
        title: t("view.watchdog.title_tab_basket", "Sammelkorb & Content-Synthese"),
        icon: <ShoppingBasket className="h-6 w-6" />,
        badge: basket.length || undefined,
      },
      {
        id: "sources",
        label: t("view.watchdog.tab_sources", "Quellen"),
        title: t("view.watchdog.title_tab_sources", "Radar-Quellen & RSS-Feeds"),
        icon: <Database className="h-6 w-6" />,
      },
      {
        id: "options",
        label: t("view.watchdog.tab_options", "Optionen"),
        title: t("view.watchdog.title_tab_options", "Taktung, Alarm-Keywords & Kanäle"),
        icon: <Settings2 className="h-6 w-6" />,
      },
    ],
    [t, counts, basket.length],
  );

  const lastRun = formatClock(config?.last_run, lang);
  const failed = targets.filter((tgt) => tgt.active && /fehler|nicht erreichbar/i.test(tgt.last_status ?? "")).length;
  const subtitle =
    subTab === "freetier"
      ? "Neue Gratis-Modelle und Aktionen"
      : subTab === "sources"
        ? `${targets.length} Quellen, ${failed ? `${failed} nicht erreichbar` : "alle erreichbar"}`
        : `${findings.length} Funde${lastRun ? `, zuletzt geprüft um ${lastRun} Uhr` : ", noch nicht geprüft"}`;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={menuTitle("/internet-watchdog")}
          subtitle={subtitle}
          onHelp={() => openContextHelp("watchdog")}
          helpTitle={t("view.watchdog.title_help", "Hilfe zum Internet-Watchdog")}
          actions={
            <SyncHeaderButton
              onClick={() => {
                void fetchConfig();
                void fetchFreeTier();
              }}
              disabled={configLoading || freeTierLoading}
              spinning={configLoading || freeTierLoading}
            />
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
      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto bg-[var(--ds-bg-surface)]">
      {subTab === "radar" && (
        <RadarTab
          findings={findings}
          keywords={[...(config?.priority_keywords ?? []), ...targets.flatMap((tgt) => tgt.keywords ?? [])]}
          loading={configLoading}
          error={configError}
          basketIds={basketIds}
          interval={Number(config?.interval_minutes ?? 30)}
          autoScan={config?.enabled !== false}
          scanning={scanning}
          dispatched={dispatched}
          onToggleAutoScan={(enabled) => void persistConfig({ enabled })}
          onRunNow={() => void handleRunNow()}
          onReload={() => void fetchConfig()}
          onToggleBasket={handleToggleBasket}
          onDismiss={handleDismissFindings}
          onDispatch={handleDispatch}
          onClearDispatched={handleClearDispatched}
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
          sortControl={modelSort}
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
        <SourcesTab targets={targets} saving={saving} onSaveTargets={(next) => void persistConfig({ targets: next })} />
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
