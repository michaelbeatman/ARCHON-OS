import React, { useMemo } from "react";
import {
  Check,
  CheckCircle2,
  FileCheck,
  ListFilter,
  MousePointerClick,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import type {
  WatchdogConfig,
  WatchdogDispatchResponse,
  WatchdogFinding,
  WatchdogTarget,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { AutoScanSwitch } from "@/views/watchdog/sorting";
import { CATEGORY_FILTERS, FilterChip, TARGET_TYPES } from "@/views/watchdog/shared";

export interface NewTargetDraft {
  name: string;
  category: string;
  type: string;
  query: string;
}

export interface RadarTabProps {
  config: WatchdogConfig | null;
  configLoading: boolean;
  configError: string | null;
  targets: WatchdogTarget[];
  filteredSources: WatchdogTarget[];
  activeSourceCount: number;
  findings: WatchdogFinding[];
  filteredFindings: WatchdogFinding[];
  selectedFinding: WatchdogFinding | null;
  selectedFindingId: string | null;
  basket: WatchdogFinding[];
  basketIds: Set<string | undefined>;
  threshold: number;
  categoryFilter: string;
  findingSearch: string;
  sourcesCollapsed: boolean;
  addFormOpen: boolean;
  newTarget: NewTargetDraft;
  dispatched: WatchdogDispatchResponse | null;
  onCategoryFilterChange: (cat: string) => void;
  onFindingSearchChange: (q: string) => void;
  onSelectFinding: (id: string | null) => void;
  onToggleSourcesCollapsed: (v: boolean) => void;
  onToggleAddForm: (v: boolean) => void;
  onNewTargetChange: (updater: (prev: NewTargetDraft) => NewTargetDraft) => void;
  onAddTarget: () => void;
  onToggleTarget: (id?: string) => void;
  onDeleteTarget: (id?: string) => void;
  onToggleBasket: (finding: WatchdogFinding) => void;
  onDispatch: (actionType: string, findings: WatchdogFinding[], targetProfile?: string) => Promise<void>;
  onClearDispatched: () => void;
  onRunNow: () => Promise<void>;
  scanning: boolean;
  sortControl: React.ReactNode;
  onToggleAutoScan: (enabled: boolean) => void;
  onReloadConfig: () => Promise<void>;
}

/**
 * Eine Quellen-Zeile in der linken Radar-Spalte.
 *
 * Als `React.memo`-Komponente ausgelagert: die Zeilen wurden zuvor bei jedem
 * Parent-Render neu erzeugt, obwohl sich pro Zeile nur `tgt`, `selected`
 * aequivalent nichts und die zwei Handler aendern. Die Handler sind im Parent
 * `useCallback`-stabil, `t` kommt aus einem `useMemo`-Context -- dadurch skippt
 * eine Zeile den Re-Render, solange ihr eigenes Ziel unveraendert bleibt.
 */
interface SourceRowProps {
  tgt: WatchdogTarget;
  onToggle: (id?: string) => void;
  onDelete: (id?: string) => void;
}

const SourceRow = React.memo(function SourceRow({ tgt, onToggle, onDelete }: SourceRowProps) {
  const { t } = useI18n();
  return (
    <div
      className={cn(
        "p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-start justify-between gap-2",
        !tgt.active && "opacity-60",
      )}
    >
      <div className="flex items-start gap-2 min-w-0">
        <button
          type="button"
          onClick={() => onToggle(tgt.id)}
          title={
            tgt.active
              ? t("ui.watchdog_controller.toggle_deactivate", "Deaktivieren")
              : t("ui.watchdog_controller.toggle_activate", "Aktivieren")
          }
          aria-pressed={Boolean(tgt.active)}
          className={cn(
            "w-4 h-4 mt-0.5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer",
            tgt.active
              ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
              : "border-[var(--border-default)] hover:border-[var(--border-strong)]",
          )}
        >
          {tgt.active && <Check className="w-2.5 h-2.5" />}
        </button>
        <div className="min-w-0">
          <div className="text-xs font-bold text-[var(--text-primary)] truncate">{tgt.name}</div>
          <div className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">{tgt.query_or_url}</div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => onDelete(tgt.id)}
        title={t("ui.watchdog_controller.remove_source", "Quelle entfernen")}
        className="shrink-0 p-1 rounded text-[var(--text-muted)] hover:text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)] transition-colors cursor-pointer"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  );
});

/**
 * Eine Fund-Zeile in der Ergebnisliste.
 *
 * `selected`/`inBasket` werden als Boolean hereingereicht statt als Set oder
 * selectedId: so aendert sich die Prop-Identitaet nur fuer die zwei Zeilen,
 * die tatsaechlich betroffen sind, und nicht fuer die gesamte Liste.
 */
interface FindingRowProps {
  finding: WatchdogFinding;
  selected: boolean;
  inBasket: boolean;
  onSelect: (id: string | null) => void;
  onToggleBasket: (finding: WatchdogFinding) => void;
}

const FindingRow = React.memo(function FindingRow({
  finding,
  selected,
  inBasket,
  onSelect,
  onToggleBasket,
}: FindingRowProps) {
  const { t } = useI18n();
  const isPriority = Boolean(finding.is_priority);
  const hasSafeLink =
    Boolean(finding.link) && /^(https?:\/\/|\/)/i.test(String(finding.link).trim());

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelect(finding.id ?? null)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(finding.id ?? null);
        }
      }}
      className={cn(
        "p-2.5 rounded-[var(--radius-md)] border transition-colors cursor-pointer space-y-1.5",
        isPriority
          ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]"
          : selected
            ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
            : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] hover:bg-[var(--surface-muted)]",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {isPriority ? (
            <Badge tone="danger">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--status-danger)] animate-ping" />
              {t("ui.watchdog_controller.badge_instant_alarm", "SOFORT-ALARM")}
            </Badge>
          ) : (
            <Badge tone="neutral">
              {finding.category || t("ui.watchdog_controller.category_radar", "Radar")}
            </Badge>
          )}
          <span className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
            {finding.target_name || t("ui.watchdog_controller.source_fallback", "Quelle")}
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleBasket(finding);
          }}
          className={cn(
            "shrink-0 px-1.5 py-0.5 rounded text-xs font-mono font-sans! border transition-colors cursor-pointer",
            inBasket
              ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)] font-bold"
              : "bg-[var(--surface-muted)] text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)]",
          )}
          title={
            inBasket
              ? t("ui.watchdog_controller.basket_remove", "Aus Sammelkorb entfernen")
              : t("ui.watchdog_controller.basket_add_hint", "In Sammelkorb für Content-Synthese legen")
          }
        >
          {inBasket
            ? t("ui.watchdog_controller.basket_in", "🧺 Im Korb")
            : t("ui.watchdog_controller.basket_add", "+ Korb")}
        </button>
      </div>

      <div className="text-xs font-bold text-[var(--text-primary)] leading-snug">
        {finding.title || t("ui.watchdog_controller.finding_fallback", "Fund")}
      </div>

      {finding.snippet && (
        <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-2">
          {finding.snippet}
        </p>
      )}

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border-subtle)] text-xs font-mono font-sans!">
        <span className="text-[var(--text-muted)] truncate">{finding.detected_at ?? ""}</span>
        {hasSafeLink && (
          <a
            href={finding.link}
            target="_blank"
            rel="noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 inline-flex items-center gap-1 font-semibold text-[var(--text-primary)] hover:underline"
          >
            {t("ui.watchdog_controller.open_link", "Öffnen ↗")}
          </a>
        )}
      </div>
    </div>
  );
});

export function RadarTab(props: RadarTabProps) {
  const { t } = useI18n();
  const {
    config,
    configLoading,
    configError,
    targets,
    filteredSources,
    activeSourceCount,
    findings,
    filteredFindings,
    selectedFinding,
    selectedFindingId,
    basket,
    basketIds,
    threshold,
    categoryFilter,
    findingSearch,
    sourcesCollapsed,
    addFormOpen,
    newTarget,
    dispatched,
  } = props;

  // Die Ziel-Typ-Optionen werden bei jedem Render neu uebersetzt. `t` ist
  // useCallback-stabil, also reicht ein Memo auf [t] -- die JSX-Liste wird
  // nicht mehr bei jedem Tastendruck im Suchfeld neu aufgebaut.
  const targetTypeOptions = useMemo(
    () =>
      TARGET_TYPES.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {t(opt.i18nKey, opt.fallback)}
        </option>
      )),
    [t],
  );

  return (
    <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
      <Card
        className={cn(
          "-mt-2 shrink-0 flex flex-col overflow-hidden transition-all",
          sourcesCollapsed ? "w-14" : "w-60 2xl:w-[356px]",
        )}
      >
        {sourcesCollapsed ? (
          <div className="flex flex-col items-center gap-2 p-1.5 border-b border-[var(--border-subtle)]">
            <Button
              size="icon"
              variant="secondary"
              onClick={() => props.onToggleSourcesCollapsed(false)}
              title={t("view.watchdog.title_expand", "Spalte ausklappen")}
            >
              <Play className="w-3.5 h-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              onClick={() => void props.onRunNow()}
              title={t("view.watchdog.title_check_now", "Jetzt prüfen")}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </Button>
          </div>
        ) : (
          <div className="p-2 border-b border-[var(--border-subtle)] flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <Radar className="w-3.5 h-3.5 text-[var(--status-info)] shrink-0" />
              <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)] truncate">
                {t("view.watchdog.feeds_title", "Radar-Feeds")}
              </span>
              <Badge tone="neutral">{targets.length}</Badge>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <Button
                size="icon"
                variant="secondary"
                onClick={() => props.onToggleAddForm(!addFormOpen)}
                title={t("view.watchdog.title_add_source", "Neue Quelle hinzufügen")}
              >
                <Plus className="w-3 h-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => props.onToggleSourcesCollapsed(true)}
                title={t("view.watchdog.title_collapse", "Spalte ein-/ausklappen")}
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          </div>
        )}

        {!sourcesCollapsed && (
          <>
            <div className="p-2 space-y-2 border-b border-[var(--border-subtle)]">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-sans! font-semibold uppercase text-[var(--text-muted)]">
                  {t("view.watchdog.categories", "Kategorien")}
                </span>
                <span className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)]">
                  {categoryFilter}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {CATEGORY_FILTERS.map((cat) => (
                  <FilterChip
                    key={cat.id}
                    active={categoryFilter === cat.id}
                    onClick={() => props.onCategoryFilterChange(cat.id)}
                  >
                    {t(cat.i18nKey, cat.fallback)}
                  </FilterChip>
                ))}
              </div>
            </div>

            {addFormOpen && (
              <div className="p-2 space-y-1.5 border-b border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
                <div className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)]">
                  {t("view.watchdog.new_source_title", "Neue Quelle anlegen")}
                </div>
                <Input
                  value={newTarget.name}
                  onChange={(e) => props.onNewTargetChange((p) => ({ ...p, name: e.target.value }))}
                  placeholder={t("view.watchdog.ph_name", "Name (z.B. KfW News)")}
                />
                <Input
                  value={newTarget.category}
                  onChange={(e) => props.onNewTargetChange((p) => ({ ...p, category: e.target.value }))}
                  placeholder={t("view.watchdog.ph_category", "Kategorie (z.B. Markt & Bau)")}
                />
                <Select
                  aria-label={t("view.watchdog.new_source_title", "Neue Quelle anlegen")}
                  value={newTarget.type}
                  onChange={(e) => props.onNewTargetChange((p) => ({ ...p, type: e.target.value }))}
                  className="w-full"
                >
                  {targetTypeOptions}
                </Select>
                <Input
                  value={newTarget.query}
                  onChange={(e) => props.onNewTargetChange((p) => ({ ...p, query: e.target.value }))}
                  placeholder={t("view.watchdog.ph_query", "Suchquery oder URL")}
                  className="font-mono font-sans!"
                />
                <div className="flex justify-end gap-1.5 pt-0.5">
                  <Button size="xs" variant="ghost" onClick={() => props.onToggleAddForm(false)}>
                    {t("view.watchdog.cancel", "Abbrechen")}
                  </Button>
                  <Button
                    size="xs"
                    variant="primary"
                    disabled={!newTarget.name.trim() || !newTarget.query.trim()}
                    onClick={props.onAddTarget}
                  >
                    {t("view.watchdog.save", "Speichern")}
                  </Button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between px-2 py-1.5 border-b border-[var(--border-subtle)]">
              <span className="text-xs font-mono font-sans! font-semibold uppercase text-[var(--text-muted)]">
                {t("view.watchdog.active_feeds", "Aktive Feeds")}
              </span>
              <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                {t("ui.watchdog_controller.sources_active_ratio", "{active}/{total} aktiv", {
                  active: activeSourceCount,
                  total: targets.length,
                })}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2 space-y-1.5">
              {configLoading && targets.length === 0 && (
                <div className="space-y-1.5">
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                  <Skeleton className="h-10 w-full" />
                </div>
              )}
              {!configLoading && filteredSources.length === 0 && (
                <p className="py-6 text-center text-xs font-mono font-sans! text-[var(--text-muted)]">
                  {t("ui.watchdog_controller.sources_empty", "Keine Quellen in dieser Kategorie.")}
                </p>
              )}
              {filteredSources.map((tgt) => (
                <SourceRow
                  key={tgt.id ?? tgt.name}
                  tgt={tgt}
                  onToggle={props.onToggleTarget}
                  onDelete={props.onDeleteTarget}
                />
              ))}
            </div>

            <div className="p-2 border-t border-[var(--border-subtle)]">
              <div className="px-1.5 py-1 rounded-[var(--radius-sm)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono font-sans!">
                <span className="text-[var(--text-muted)]">
                  {t("view.watchdog.scan_interval", "Scan-Taktung")}
                </span>
                <span className="font-bold text-[var(--text-primary)]">
                  {t("ui.watchdog_controller.interval_minutes", "{count} Min.", {
                    count: Number(config?.interval_minutes ?? 30),
                  })}
                </span>
              </div>
            </div>
          </>
        )}
      </Card>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col gap-3 overflow-hidden">
        <Card className="px-2.5 py-2 shrink-0 flex flex-wrap items-center justify-between gap-2 -mt-2">
          <div className="flex-1 min-w-[180px] max-w-md">
            <Input
              value={findingSearch}
              onChange={(e) => props.onFindingSearchChange(e.target.value)}
              placeholder={t("view.watchdog.ph_search", "Funde nach Titel, Quelle oder Text durchsuchen...")}
              leadingIcon={<Search className="w-3.5 h-3.5" />}
              className="font-mono font-sans!"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <AutoScanSwitch
              checked={config?.enabled !== false}
              disabled={!config}
              hint="Fragt alle aktiven Quellen im eingestellten Takt ab."
              onChange={props.onToggleAutoScan}
            />
            <Badge tone="neutral">
              {t("ui.watchdog_controller.findings_counter", "{count} Treffer", {
                count: filteredFindings.length,
              })}
            </Badge>
            <Button
              size="sm"
              variant={basket.length >= threshold && basket.length > 0 ? "primary" : "secondary"}
              disabled={basket.length === 0}
              title={t(
                "view.watchdog.title_dispatch",
                "Gesammelte Funde als Bündel-Auftrag an Ghostwriter übergeben",
              )}
              onClick={() => void props.onDispatch("bundle_content", basket, "storyteller_ghostwriter")}
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t("view.watchdog.act_synthesis", "Synthese starten")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={props.scanning}
              title={t("view.watchdog.title_scan", "Alle aktiven Quellen sofort abfragen")}
              onClick={() => void props.onRunNow()}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", props.scanning && "animate-spin")} />
              {t("view.watchdog.scan_btn", "Scan")}
            </Button>
          </div>
        </Card>

        <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
          <Card className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <span className="flex items-center gap-2 text-xs font-bold font-mono font-sans! uppercase tracking-wider text-[var(--text-primary)]">
                <ListFilter className="w-3.5 h-3.5 text-[var(--status-info)]" />
                {t("view.watchdog.findings_list", "Trefferliste")}
              </span>
              {props.sortControl}
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2.5 space-y-2 select-text">
              {configError && findings.length === 0 && (
                <EmptyState
                  icon={<ShieldAlert className="w-4 h-4 text-[var(--status-danger)]" />}
                  title="Watchdog nicht erreichbar"
                  description={configError}
                  action={
                    <Button size="xs" onClick={() => void props.onReloadConfig()}>
                      Erneut laden
                    </Button>
                  }
                />
              )}
              {configLoading && findings.length === 0 && !configError && (
                <div className="space-y-2">
                  <Skeleton className="h-20 w-full" />
                  <Skeleton className="h-20 w-full" />
                </div>
              )}
              {!configLoading && !configError && filteredFindings.length === 0 && (
                <EmptyState
                  icon={<Radar className="w-4 h-4" />}
                  title={t(
                    "ui.watchdog_controller.findings_empty",
                    'Noch keine Funde in dieser Auswahl. Klicke auf "Prüfen", um den Scan zu starten.',
                  )}
                />
              )}
              {filteredFindings.map((finding, idx) => (
                <FindingRow
                  key={finding.id ?? idx}
                  finding={finding}
                  selected={finding.id === selectedFindingId}
                  inBasket={basketIds.has(finding.id)}
                  onSelect={props.onSelectFinding}
                  onToggleBasket={props.onToggleBasket}
                />
              ))}
            </div>
          </Card>

          <Card className="shrink-0 hidden lg:flex flex-col overflow-hidden w-[360px] 2xl:w-[484px]">
            <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center gap-2 shrink-0">
              <FileCheck className="w-3.5 h-3.5 text-[var(--status-warning)]" />
              <span className="text-xs font-bold font-mono font-sans! uppercase tracking-wider text-[var(--text-primary)] truncate">
                {t("view.watchdog.detail_title", "Fund-Details & Aktionen")}
              </span>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-3 space-y-3 text-xs select-text">
              {!selectedFinding ? (
                <EmptyState
                  icon={<MousePointerClick className="w-4 h-4" />}
                  title={t("view.watchdog.detail_empty", "Wähle links einen Fund aus")}
                  description="Voransicht, Prompting & Aktions-Trigger erscheinen hier."
                />
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="neutral">
                      {selectedFinding.category || t("ui.watchdog_controller.category_radar", "Radar")}
                    </Badge>
                    <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
                      {selectedFinding.detected_at ?? ""}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[var(--text-primary)] leading-snug">
                    {selectedFinding.title ?? ""}
                  </h3>
                  <div className="p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-0.5">
                    <div className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                      {t("ui.watchdog_controller.preview_source", "Überwachungs-Quelle")}
                    </div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">
                      {selectedFinding.target_name ?? ""}
                    </div>
                  </div>
                  {selectedFinding.snippet && (
                    <div className="space-y-1">
                      <div className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)]">
                        {t("ui.watchdog_controller.preview_snippet", "Inhalts-Auszug")}
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed p-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)]">
                        {selectedFinding.snippet}
                      </p>
                    </div>
                  )}
                  <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
                    <div className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)]">
                      {t("ui.watchdog_controller.actions_title", "Aktionen & Content-Generierung")}
                    </div>
                    <Button
                      size="sm"
                      variant="primary"
                      className="w-full justify-center"
                      onClick={() => void props.onDispatch("linkedin_post", [selectedFinding])}
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      {t("ui.watchdog_controller.action_linkedin", "📱 Als LinkedIn-Post generieren")}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full justify-center"
                      onClick={() => void props.onDispatch("robert_dossier", [selectedFinding])}
                    >
                      <FileCheck className="w-3.5 h-3.5" />
                      {t("ui.watchdog_controller.action_dossier", "📊 Strategische Analyse für Robert")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="w-full justify-center"
                      onClick={() => props.onToggleBasket(selectedFinding)}
                    >
                      <ShoppingBag className="w-3.5 h-3.5 text-[var(--status-warning)]" />
                      {basketIds.has(selectedFinding.id)
                        ? t("ui.watchdog_controller.basket_remove", "Aus Sammelkorb entfernen")
                        : t("ui.watchdog_controller.basket_add_bundle", "In Sammelkorb für Bündel-Post")}
                    </Button>
                    {selectedFinding.link && (
                      <a
                        href={selectedFinding.link}
                        target="_blank"
                        rel="noreferrer"
                        className="block pt-1 text-center text-xs font-mono font-sans! text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:underline"
                      >
                        {t("ui.watchdog_controller.open_article", "Originalartikel im Browser aufrufen ↗")}
                      </a>
                    )}
                  </div>
                </>
              )}
            </div>
          </Card>
        </div>

        {dispatched && (
          <Card className="px-3 py-2 shrink-0 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {dispatched.ok ? (
                <CheckCircle2 className="w-4 h-4 text-[var(--status-success)] shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-[var(--status-danger)] shrink-0" />
              )}
              <span className="text-xs font-mono font-sans! text-[var(--text-primary)] truncate">
                {dispatched.ok
                  ? `${dispatched.title ?? "Aufgabe erstellt"} — Task ${dispatched.task_id ?? "?"} (${dispatched.assignee ?? "?"})`
                  : dispatched.error ?? "Übergabe fehlgeschlagen."}
              </span>
            </div>
            <Button size="xs" variant="ghost" onClick={props.onClearDispatched}>
              OK
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
