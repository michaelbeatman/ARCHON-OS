import { BellRing, Check, Clock, Plus, Radar, Send, ShoppingBag, Sliders, Trash2 } from "lucide-react";
import type { WatchdogConfig, WatchdogTarget } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui";
import { CheckboxRow, WATCHDOG_INTERVALS } from "@/views/watchdog/shared";

export interface SourcesTabProps {
  config: WatchdogConfig | null;
  targets: WatchdogTarget[];
  saving: boolean;
  keywordDraft: string;
  thresholdDraft: number;
  onKeywordDraftChange: (v: string) => void;
  onThresholdDraftChange: (v: number) => void;
  onOpenAddSource: () => void;
  onToggleTarget: (id?: string) => void;
  onDeleteTarget: (id?: string) => void;
  onSaveAdvanced: () => void;
  onSelectInterval: (minutes: number) => void;
  onToggleChannel: (channel: string, enabled: boolean) => void;
}

export function SourcesTab({
  config,
  targets,
  saving,
  keywordDraft,
  thresholdDraft,
  onKeywordDraftChange,
  onThresholdDraftChange,
  onOpenAddSource,
  onToggleTarget,
  onDeleteTarget,
  onSaveAdvanced,
  onSelectInterval,
  onToggleChannel,
}: SourcesTabProps) {
  const { t } = useI18n();

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto archon-scroll pr-0.5">
      <Card className="px-3 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[var(--radius-md)] bg-[var(--status-info-bg)] border border-[var(--status-info-border)] flex items-center justify-center text-[var(--status-info)] shrink-0">
            <Radar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold uppercase tracking-wider font-mono text-[var(--text-primary)]">
              {t("view.watchdog.sources_title", "RADAR-QUELLEN & FEEDS")}
            </h3>
            <p className="text-xs text-[var(--text-muted)] font-mono truncate">
              {t(
                "view.watchdog.sources_sub",
                "Konfiguration aller Google News Queries, RSS-Feeds und Webseiten-Diffs",
              )}
            </p>
          </div>
        </div>
        <Button size="sm" variant="primary" onClick={onOpenAddSource}>
          <Plus className="w-4 h-4" />
          {t("view.watchdog.new_source", "Neue Quelle")}
        </Button>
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
          <div className="space-y-2">
            {targets.map((tgt) => (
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
                    <div className="text-[11px] font-mono text-[var(--text-muted)] truncate mt-0.5">
                      {tgt.query_or_url}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="hidden md:inline text-[10px] font-mono text-[var(--text-muted)]">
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

      <Card className="p-4 shrink-0 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[var(--surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)]">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider font-mono text-[var(--text-primary)]">
                {t("view.watchdog.options_title", "WATCHDOG-OPTIONEN & ALARM")}
              </h3>
              <p className="text-xs text-[var(--text-muted)] font-mono">
                {t("view.watchdog.options_sub", "Taktung, Prioritäts-Keywords & Benachrichtigungen")}
              </p>
            </div>
          </div>
          <Button size="sm" variant="primary" disabled={saving} onClick={onSaveAdvanced}>
            {t("view.watchdog.options_save", "Einstellungen Speichern")}
          </Button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <BellRing className="w-4 h-4 text-[var(--status-danger)] shrink-0" />
                <span className="text-xs font-mono font-bold text-[var(--text-primary)] truncate">
                  {t("view.watchdog.keywords_title", "Prioritäts-Keywords (Sofort-Alarm)")}
                </span>
              </div>
              <span className="text-[9.5px] font-mono text-[var(--text-muted)] shrink-0">
                {t("view.watchdog.keywords_badge", "Kommagetrennt")}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {t(
                "view.watchdog.keywords_hint",
                "Sobald ein Fund eines dieser Suchworte enthält, wird sofort eine gesonderte Telegram-Warnung geschickt.",
              )}
            </p>
            <Input
              value={keywordDraft}
              onChange={(e) => onKeywordDraftChange(e.target.value)}
              placeholder={t("view.watchdog.ph_keywords", "z.B. KfW 458, Förderstopp, BauGB § 246e, Groq")}
              className="font-mono"
            />
          </div>

          <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
              <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                {t("view.watchdog.threshold_title", "Sammelkorb-Schwelle für Content-Synthese")}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              {t(
                "view.watchdog.threshold_hint",
                "Wie viele Funde sollen gesammelt werden, bevor ein Bündel-Paket an den LinkedIn Ghostwriter geht?",
              )}
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min={1}
                max={15}
                value={thresholdDraft}
                onChange={(e) => onThresholdDraftChange(Number(e.target.value) || 1)}
                aria-label={t("view.watchdog.threshold_title", "Sammelkorb-Schwelle")}
                className="w-20 h-8 px-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)] text-xs font-mono font-bold text-center text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="text-xs text-[var(--text-muted)]">
                {t("view.watchdog.threshold_unit", "Funde im Paket für zusammenfassenden Post / Dossier")}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--status-info)] shrink-0" />
              <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                {t("view.watchdog.interval_title", "Abfrage-Rhythmus (Watchdog Intervall)")}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {WATCHDOG_INTERVALS.map((opt) => {
                const active = Number(config?.interval_minutes ?? 30) === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onSelectInterval(opt.value)}
                    aria-pressed={active}
                    className={cn(
                      "px-3 py-1.5 rounded-[var(--radius-md)] border font-mono text-xs cursor-pointer transition-colors",
                      active
                        ? "bg-[var(--surface-subtle)] text-[var(--text-primary)] border-[var(--border-strong)] font-bold"
                        : "border-[var(--border-subtle)] text-[var(--text-muted)] hover:bg-[var(--surface-muted)]",
                    )}
                  >
                    {t(opt.i18nKey, opt.fallback)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2">
            <div className="flex items-center gap-2">
              <Send className="w-4 h-4 text-[var(--status-info)] shrink-0" />
              <span className="text-xs font-mono font-bold text-[var(--text-primary)]">
                {t("view.watchdog.notifications_title", "Standard-Benachrichtigungen")}
              </span>
            </div>
            <div className="pt-1">
              <CheckboxRow
                checked={config?.channels?.telegram === true}
                onChange={(next) => onToggleChannel("telegram", next)}
                label={t("view.watchdog.notif_telegram", "Telegram Status-Meldungen bei neuen Funden")}
              />
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
