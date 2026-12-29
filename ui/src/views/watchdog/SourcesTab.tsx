import { Check, Plus, Radar, Trash2 } from "lucide-react";
import type { WatchdogTarget } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { by, useSorted, type SortOption } from "@/views/watchdog/sorting";

const SOURCE_SORTS: ReadonlyArray<SortOption<WatchdogTarget>> = [
  { id: "own", label: "Eigene Reihenfolge" },
  { id: "active", label: "Aktive zuerst", compare: by((s) => (s.active ? 0 : 1)) },
  { id: "checked", label: "Zuletzt geprüft", compare: by((s) => s.last_check, "ab") },
  { id: "name", label: "Name A–Z", compare: by((s) => s.name) },
  { id: "category", label: "Kategorie A–Z", compare: by((s) => s.category) },
  { id: "type", label: "Art der Quelle", compare: by((s) => s.type) },
];

export interface SourcesTabProps {
  targets: WatchdogTarget[];
  onOpenAddSource: () => void;
  onToggleTarget: (id?: string) => void;
  onDeleteTarget: (id?: string) => void;
}

export function SourcesTab({
  targets,
  onOpenAddSource,
  onToggleTarget,
  onDeleteTarget,
}: SourcesTabProps) {
  const { t } = useI18n();
  const { sorted, control: sortControl } = useSorted("sources", targets, SOURCE_SORTS);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto archon-scroll pr-0.5">
      <Card className="px-3 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-3 -mt-2 w-[356px]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[var(--radius-md)] bg-[var(--status-info-bg)] border border-[var(--status-info-border)] flex items-center justify-center text-[var(--status-info)] shrink-0">
            <Radar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold uppercase tracking-wider font-mono font-sans! text-[var(--text-primary)]">
              {t("view.watchdog.sources_title", "RADAR-QUELLEN & FEEDS")}
            </h3>
            <p className="text-xs text-[var(--text-muted)] font-mono font-sans! truncate">
              {t(
                "view.watchdog.sources_sub",
                "Konfiguration aller Google News Queries, RSS-Feeds und Webseiten-Diffs",
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {sortControl}
          <Button size="sm" variant="primary" onClick={onOpenAddSource}>
            <Plus className="w-4 h-4" />
            {t("view.watchdog.new_source", "Neue Quelle")}
          </Button>
        </div>
      </Card>

      <Card className="p-3 shrink-0">
        {targets.length === 0 ? (
          <EmptyState
            icon={<Radar className="w-4 h-4" />}
            title="Keine Überwachungsquellen konfiguriert"
            description={t(
              "ui.watchdog_controller.sources_none_configured",
              'Keine Überwachungsquellen konfiguriert. Klicke auf "Neue Quelle".',
            )}
          />
        ) : (
          <div className="space-y-2 w-[996px]">
            {sorted.map((tgt) => (
              <div
                key={tgt.id ?? tgt.name}
                className={cn(
                  "p-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex items-center justify-between gap-3",
                  !tgt.active && "opacity-60",
                )}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onToggleTarget(tgt.id)}
                    aria-pressed={Boolean(tgt.active)}
                    title={
                      tgt.active
                        ? t("ui.watchdog_controller.toggle_deactivate", "Deaktivieren")
                        : t("ui.watchdog_controller.toggle_activate", "Aktivieren")
                    }
                    className={cn(
                      "w-5 h-5 rounded border flex items-center justify-center shrink-0 transition-colors cursor-pointer",
                      tgt.active
                        ? "bg-[var(--accent-primary)] border-[var(--accent-primary)] text-[var(--accent-primary-fg)]"
                        : "border-[var(--border-default)] hover:border-[var(--border-strong)]",
                    )}
                  >
                    {tgt.active && <Check className="w-3 h-3" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                        {tgt.name}
                      </span>
                      <Badge tone="neutral">
                        {tgt.category ?? t("ui.watchdog_controller.category_general", "Allgemein")}
                      </Badge>
                      <Badge tone="info">{tgt.type ?? "search_feed"}</Badge>
                    </div>
                    <div className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate mt-0.5">
                      {tgt.query_or_url}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden md:inline text-xs font-mono font-sans! text-[var(--text-muted)]">
                    {tgt.last_status || t("ui.watchdog_controller.status_ready", "Bereit")}
                  </span>
                  <Button
                    size="xs"
                    variant="ghost"
                    className="text-[var(--status-danger)]"
                    onClick={() => onDeleteTarget(tgt.id)}
                    title={t("ui.watchdog_controller.remove_source", "Quelle entfernen")}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t("ui.watchdog_controller.delete", "Löschen")}</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
