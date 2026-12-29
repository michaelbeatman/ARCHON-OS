import {
  Copy,
  History,
  ListFilter,
  MousePointerClick,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import type { FreeTierConfig, FreeTierModel, FreeTierSnapshot } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { FreeTierModelDetail } from "@/views/watchdog/FreeTierModelDetail";
import { AutoScanSwitch } from "@/views/watchdog/sorting";
import {
  CheckboxRow,
  FREE_TIER_INTERVALS,
  FilterChip,
  SOURCE_DEFS,
  SectionHeading,
  TIER_FILTERS,
  type TierFilter,
  formatAgeBadge,
  formatClock,
  formatContextLabel,
  leadingCount,
  tierBadgeLabel,
  tierBadgeTone,
} from "@/views/watchdog/shared";

export interface FreeTierTabProps {
  freeTier: FreeTierSnapshot | null;
  freeTierLoading: boolean;
  freeTierError: string | null;
  freeTierScanning: boolean;
  tierFilter: TierFilter;
  hideShared: boolean;
  only200k: boolean;
  onlyTools: boolean;
  freeTierSearch: string;
  filteredModels: FreeTierModel[];
  selectedModel: FreeTierModel | null;
  selectedModelKey: string | null;
  copiedField: string | null;
  sortControl: ReactNode;
  onTierFilterChange: (next: TierFilter) => void;
  onHideSharedChange: (next: boolean) => void;
  onOnly200kChange: (next: boolean) => void;
  onOnlyToolsChange: (next: boolean) => void;
  onSearchChange: (q: string) => void;
  onSelectModel: (key: string) => void;
  onPatchConfig: (patch: Partial<FreeTierConfig>) => Promise<void>;
  onDismissModel: (key: string) => Promise<void>;
  onRestoreDismissed: () => Promise<void>;
  onRunScan: () => Promise<void>;
  onReload: () => Promise<void>;
  onCopy: (field: string, text: string) => Promise<void>;
}

export function FreeTierTab(props: FreeTierTabProps) {
  const { t, lang } = useI18n();
  const {
    freeTier,
    freeTierLoading,
    freeTierError,
    freeTierScanning,
    tierFilter,
    hideShared,
    only200k,
    onlyTools,
    freeTierSearch,
    filteredModels,
    selectedModel,
    selectedModelKey,
    copiedField,
  } = props;

  const counts = freeTier?.counts ?? {};
  const freeTierConfig: FreeTierConfig = freeTier?.config ?? {};

  return (
    <div className="flex-1 min-h-0 flex gap-3 overflow-hidden select-text">
      <Card className="shrink-0 flex flex-col overflow-hidden -mt-2 w-[260px] 2xl:w-[356px]">
        <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2.5 space-y-3">
          <div className="space-y-1.5">
            <SectionHeading
              icon={<Zap className="w-3.5 h-3.5 text-[var(--status-success)]" />}
              title={t("view.watchdog.ft_live_gateways", "Live-Gateways")}
              trailing={
                <span className="text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
                  {freeTier?.last_scan ? formatClock(freeTier.last_scan, lang) : t("view.watchdog.ft_never", "Noch nie")}
                </span>
              }
            />
            <div className="space-y-1.5">
              {SOURCE_DEFS.map((src) => {
                const status = freeTier?.source_status?.[src.key];
                const enabled = freeTierConfig.sources?.[src.key] !== false;
                const dotClass = !enabled
                  ? "bg-[var(--text-muted)]"
                  : !status
                    ? "bg-[var(--status-warning)]"
                    : status.ok
                      ? "bg-[var(--status-success)]"
                      : "bg-[var(--status-danger)]";
                const meta = !enabled
                  ? "Aus"
                  : !status
                    ? "Bereit"
                    : status.ok
                      ? `${status.count ?? 0} Mod. · ${status.latency_ms ?? 0}ms`
                      : "Fehler";
                return (
                  <div
                    key={src.key}
                    className="p-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={cn("w-2 h-2 rounded-full shrink-0", dotClass)} />
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)] truncate">
                          {src.label}
                        </div>
                        <div
                          className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate"
                          title={status?.message ?? ""}
                        >
                          {meta}
                        </div>
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={(e) => void props.onPatchConfig({ sources: { [src.key]: e.target.checked } })}
                      aria-label={src.label}
                      className="accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <SectionHeading title={t("view.watchdog.ft_category_age", "Kategorie & Alter")} />
            <div className="flex flex-wrap gap-1">
              {TIER_FILTERS.map((tier) => (
                <FilterChip
                  key={tier.id}
                  active={tierFilter === tier.id}
                  onClick={() => props.onTierFilterChange(tier.id)}
                >
                  {t(tier.i18nKey, tier.fallback)}
                </FilterChip>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <SectionHeading title={t("view.watchdog.ft_coding_filters", "Coding-Filter")} />
            <CheckboxRow
              checked={hideShared}
              onChange={props.onHideSharedChange}
              label={t("view.watchdog.ft_hide_shared", "Shared-Pool ausblenden")}
            />
            <CheckboxRow
              checked={only200k}
              onChange={props.onOnly200kChange}
              label={t("view.watchdog.ft_only_200k", "Nur >= 200k Kontext")}
            />
            <CheckboxRow
              checked={onlyTools}
              onChange={props.onOnlyToolsChange}
              label={t("view.watchdog.ft_only_tools", "Nur mit Tool-Calling")}
            />
          </div>

          <div className="p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-sans! font-bold uppercase text-[var(--text-primary)]">
                {t("view.watchdog.ft_auto_radar", "Auto-Radar")}
              </span>
              <Select
                aria-label={t("view.watchdog.ft_auto_radar", "Auto-Radar")}
                value={String(freeTierConfig.interval_minutes ?? 60)}
                onChange={(e) => void props.onPatchConfig({ interval_minutes: Number(e.target.value) })}
                className="h-7 text-xs font-mono font-sans!"
              >
                {FREE_TIER_INTERVALS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {t(opt.i18nKey, opt.fallback)}
                  </option>
                ))}
              </Select>
            </div>
            <AutoScanSwitch
              checked={freeTierConfig.enabled !== false && freeTierConfig.auto_scan_with_watchdog !== false}
              disabled={!freeTier}
              hint="Fragt alle eingeschalteten Quellen im gewählten Takt ab."
              onChange={(next) => void props.onPatchConfig({ enabled: next, auto_scan_with_watchdog: next })}
            />
            <CheckboxRow
              checked={freeTierConfig.notify_on_new !== false}
              onChange={(next) => void props.onPatchConfig({ notify_on_new: next })}
              label={t("view.watchdog.ft_notify_drops", "Alarm bei neuen Drops (CEO-Inbox)")}
            />
            <CheckboxRow
              checked={freeTierConfig.notify_exclude_shared_pool !== false}
              onChange={(next) => void props.onPatchConfig({ notify_exclude_shared_pool: next })}
              label={t("view.watchdog.ft_excl_shared", "Shared-Pool nicht melden")}
            />
          </div>

          <div className="space-y-1.5">
            <SectionHeading title={t("view.watchdog.ft_ext_trackers", "Externe Promo-Tracker")} />
            <div className="space-y-1">
              {(freeTier?.tracker_links ?? []).map((link) => (
                <a
                  key={link.id ?? link.url}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={link.note ?? ""}
                  className="flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] hover:bg-[var(--surface-muted)] transition-colors no-underline group"
                >
                  <span className="text-xs font-mono font-sans! font-semibold text-[var(--text-primary)] truncate">
                    {link.name}
                  </span>
                  <span className="text-xs font-mono font-sans! px-1.5 rounded bg-[var(--surface-muted)] text-[var(--text-muted)] shrink-0 group-hover:text-[var(--status-info)]">
                    {link.kind ?? "Link"} ↗
                  </span>
                </a>
              ))}
            </div>
          </div>

          {(counts.dismissed ?? 0) > 0 && (
            <Button
              size="sm"
              variant="secondary"
              className="w-full justify-center"
              onClick={() => void props.onRestoreDismissed()}
            >
              <RotateCcw className="w-3 h-3" />
              {t("view.watchdog.ft_restore_dismissed", "Ausgeblendete ({count}) wiederherstellen", {
                count: counts.dismissed ?? 0,
              }).replace("(0)", `(${counts.dismissed ?? 0})`)}
            </Button>
          )}
        </div>
      </Card>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-3 overflow-hidden">
        <Card className="px-2.5 py-2 shrink-0 flex flex-wrap items-center justify-between gap-2 -mt-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge tone="danger">
              {leadingCount(t("view.watchdog.ft_kpi_fresh", "0 Frisch (≤14T)"), counts.fresh_drop ?? 0)}
            </Badge>
            <Badge tone="success">
              {leadingCount(t("view.watchdog.ft_kpi_promo", "0 Aktions-Deals"), counts.curated_promo ?? 0)}
            </Badge>
            <Badge tone="warning">
              {leadingCount(t("view.watchdog.ft_kpi_codename", "0 Codename"), counts.codename_test ?? 0)}
            </Badge>
            <Badge tone="info">
              {leadingCount(t("view.watchdog.ft_kpi_exclusive", "0 Gateway-Exklusiv"), counts.gateway_exclusive ?? 0)}
            </Badge>
            <Badge tone="neutral">
              {leadingCount(t("view.watchdog.ft_kpi_shared", "0 Shared Pool"), counts.shared_pool ?? 0)}
            </Badge>
            {(counts.new_since_last ?? 0) > 0 && (
              <Badge tone="success">
                {leadingCount(t("view.watchdog.ft_kpi_new", "0 Neu"), counts.new_since_last ?? 0)}
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2 flex-1 min-w-[200px] justify-end">
            <div className="flex-1 max-w-xs min-w-[140px]">
              <Input
                value={freeTierSearch}
                onChange={(e) => props.onSearchChange(e.target.value)}
                placeholder={t("view.watchdog.ft_search_placeholder", "Modell, Provider, Hy4, Seaglass...")}
                leadingIcon={<Search className="w-3.5 h-3.5" />}
                className="font-mono font-sans!"
              />
            </div>
            <Button
              size="sm"
              variant="primary"
              disabled={freeTierScanning}
              title={t("view.watchdog.ft_scan_title", "OpenCode Zen, Kilo Gateway & OpenRouter jetzt live abfragen")}
              onClick={() => void props.onRunScan()}
              className="shrink-0"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", freeTierScanning && "animate-spin")} />
              {t("view.watchdog.ft_live_scan", "Live-Scan")}
            </Button>
          </div>
        </Card>

        {freeTierError && (
          <Card className="px-3 py-2 shrink-0 flex items-center justify-between gap-3">
            <span className="text-xs font-mono font-sans! text-[var(--status-danger)] truncate">{freeTierError}</span>
            <Button size="xs" variant="ghost" onClick={() => void props.onReload()}>
              Erneut laden
            </Button>
          </Card>
        )}

        <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
          <Card className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />
                <span className="text-xs font-bold font-mono font-sans! uppercase tracking-wider text-[var(--text-primary)] truncate">
                  {t("view.watchdog.ft_models_heading", "Aktive 0-$-Modelle, Codenamen & Aktions-Deals")}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                {props.sortControl}
                <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                  {filteredModels.length} / {counts.total ?? 0}
                </span>
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2.5 space-y-2">
              {freeTierLoading && !freeTier && (
                <div className="space-y-2">
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-24 w-full" />
                </div>
              )}

              {!freeTierLoading && freeTier?.never_scanned && filteredModels.length === 0 && (
                <EmptyState
                  icon={<Radar className="w-4 h-4 text-[var(--status-success)]" />}
                  title="Free-Tier-Radar bereit für den ersten Live-Scan"
                  description="Fragt OpenCode Zen, Kilo Gateway und OpenRouter direkt per API ab und trennt echte Stealth-/Launch-Promos sauber von gedrosselten Shared-Pools."
                  action={
                    <Button size="xs" variant="primary" onClick={() => void props.onRunScan()}>
                      Ersten Live-Scan jetzt starten
                    </Button>
                  }
                />
              )}

              {!freeTierLoading && !freeTier?.never_scanned && filteredModels.length === 0 && (
                <EmptyState
                  icon={<ListFilter className="w-4 h-4" />}
                  title="Keine Modelle für die aktuellen Filter"
                  description='Tipp: Deaktiviere „Shared-Pool ausblenden" oder setze den Tier-Filter auf „Alle".'
                />
              )}

              {filteredModels.map((model) => {
                const isSelected = model.key === selectedModelKey;
                const isPromo = model.tier === "curated_promo";
                const ageLabel = formatAgeBadge(model.days_since_release);
                return (
                  <div
                    key={model.key}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      if (window.getSelection()?.toString().trim()) return;
                      props.onSelectModel(model.key);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        props.onSelectModel(model.key);
                      }
                    }}
                    className={cn(
                      "group p-2.5 rounded-[var(--radius-md)] border transition-colors cursor-pointer space-y-1.5 select-text relative",
                      isSelected
                        ? "border-[var(--status-info)] bg-[var(--status-info-bg)]"
                        : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:bg-[var(--surface-muted)]",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge tone={tierBadgeTone(model.tier)}>{tierBadgeLabel(model.tier)}</Badge>
                          {model.is_new && <Badge tone="success">NEU</Badge>}
                          {model.is_codename && model.tier !== "codename_test" && (
                            <Badge tone="warning">Codename</Badge>
                          )}
                          {model.expires_at && <Badge tone="danger">bis {model.expires_at}</Badge>}
                          <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                            {model.provider_label ?? model.provider}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-[var(--text-primary)] mt-1 truncate">
                          {model.name ?? model.model_id}
                        </div>
                        {!isPromo && (
                          <div className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                            {model.model_id}
                          </div>
                        )}
                      </div>
                      <div className="flex items-start gap-1.5 shrink-0">
                        <div className="text-right space-y-1">
                          {Number(model.context_length ?? 0) > 0 ? (
                            <div className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)] px-1.5 py-0.5 rounded bg-[var(--surface-muted)] border border-[var(--border-subtle)]">
                              {formatContextLabel(model.context_length)}
                            </div>
                          ) : isPromo ? (
                            <div className="text-xs font-mono font-sans! font-bold px-1.5 py-0.5 rounded bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)]">
                              Aktion
                            </div>
                          ) : null}
                          {ageLabel ? (
                            <div
                              className="text-xs font-mono font-sans! text-[var(--text-muted)]"
                              title={`Release / Start: ${model.release_date ?? ""}`}
                            >
                              {ageLabel}
                            </div>
                          ) : model.release_date ? (
                            <div className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                              {model.release_date}
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void props.onDismissModel(model.key);
                          }}
                          title="Vorschlag dauerhaft aus Liste löschen"
                          aria-label="Ausblenden"
                          className="w-6 h-6 rounded-[var(--radius-sm)] border border-transparent text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] hover:border-[var(--status-danger-border)] flex items-center justify-center transition-colors cursor-pointer shrink-0 opacity-65 group-hover:opacity-100"
                        >
                          <Trash2 className="w-3.5 h-3.5 pointer-events-none" />
                        </button>
                      </div>
                    </div>

                    {model.description && (
                      <p className="text-xs text-[var(--text-muted)] line-clamp-2">{model.description}</p>
                    )}

                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1 flex-wrap">
                        {model.tools_supported && <Badge tone="success">Tools</Badge>}
                        {model.reasoning_supported && <Badge tone="info">Reasoning</Badge>}
                        {model.vision_supported && <Badge tone="warning">Vision</Badge>}
                        {model.open_weights && <Badge tone="neutral">Open-Weights</Badge>}
                      </div>
                      <span className="text-xs font-mono font-sans! text-[var(--status-info)] truncate max-w-[180px]">
                        {isPromo ? "Details & Link →" : model.opencode_ref ?? ""}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>

          <div className="w-[360px] shrink-0 hidden lg:flex flex-col gap-3 overflow-hidden">
            <Card className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center gap-2 shrink-0">
                <Copy className="w-3.5 h-3.5 text-[var(--status-info)]" />
                <span className="text-xs font-bold font-mono font-sans! uppercase tracking-wider text-[var(--text-primary)] truncate">
                  {t("view.watchdog.ft_details_heading", "Modell-Details & OpenCode-Config")}
                </span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-3 space-y-3 text-xs">
                {!selectedModel ? (
                  <EmptyState
                    icon={<MousePointerClick className="w-4 h-4" />}
                    title="Kein Modell ausgewählt"
                    description={t(
                      "view.watchdog.ft_details_empty",
                      "Wähle links ein Modell aus, um Kontext-Limits, Rate-Limit-Einschätzung und OpenCode-/OmniRoute-Snippets mit 1 Klick zu kopieren.",
                    )}
                  />
                ) : (
                  <FreeTierModelDetail
                    model={selectedModel}
                    copiedField={copiedField}
                    onCopy={props.onCopy}
                    t={t}
                  />
                )}
              </div>
            </Card>

            <Card className="h-[155px] shrink-0 flex flex-col overflow-hidden">
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <History className="w-3.5 h-3.5 text-[var(--status-warning)] shrink-0" />
                  <span className="text-xs font-bold font-mono font-sans! uppercase tracking-wider text-[var(--text-primary)] truncate">
                    {t("view.watchdog.ft_expired_heading", "Ausgelaufene Promos")}
                  </span>
                </div>
                <span className="text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
                  {(freeTier?.removed_recently ?? []).length}
                </span>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2 space-y-1">
                {(freeTier?.removed_recently ?? []).length === 0 ? (
                  <p className="py-4 text-center text-xs font-mono font-sans! text-[var(--text-muted)]">
                    {t("view.watchdog.ft_expired_empty", "Noch keine ausgelaufenen Promos protokolliert.")}
                  </p>
                ) : (
                  (freeTier?.removed_recently ?? []).map((item) => (
                    <div
                      key={item.key ?? item.model_id}
                      className="px-2 py-1 rounded-[var(--radius-sm)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)] truncate">
                          {item.model_id ?? item.name}
                        </div>
                        <div className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                          {item.provider_label ?? item.provider}
                        </div>
                      </div>
                      <span className="text-xs font-mono font-sans! text-[var(--status-warning)] shrink-0">Beendet</span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
