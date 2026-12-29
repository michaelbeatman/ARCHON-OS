import { BellRing, Clock, Send, ShoppingBag, Sliders } from "lucide-react";
import type { WatchdogConfig } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Button, Card, Input } from "@/components/ui";
import { CheckboxRow, WATCHDOG_INTERVALS } from "@/views/watchdog/shared";

export interface OptionsTabProps {
  config: WatchdogConfig | null;
  saving: boolean;
  keywordDraft: string;
  thresholdDraft: number;
  onKeywordDraftChange: (v: string) => void;
  onThresholdDraftChange: (v: number) => void;
  onSaveAdvanced: () => void;
  onSelectInterval: (minutes: number) => void;
  onToggleChannel: (channel: string, enabled: boolean) => void;
}

export function OptionsTab({
  config,
  saving,
  keywordDraft,
  thresholdDraft,
  onKeywordDraftChange,
  onThresholdDraftChange,
  onSaveAdvanced,
  onSelectInterval,
  onToggleChannel,
}: OptionsTabProps) {
  const { t } = useI18n();

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto archon-scroll pr-0.5">
      <Card className="p-4 shrink-0 space-y-4 w-[356px]">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[var(--radius-md)] bg-[var(--surface-muted)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-primary)]">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider font-mono font-sans! text-[var(--text-primary)]">
                {t("view.watchdog.options_title", "WATCHDOG-OPTIONEN & ALARM")}
              </h3>
              <p className="text-xs text-[var(--text-muted)] font-mono font-sans!">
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
                <span className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)] truncate">
                  {t("view.watchdog.keywords_title", "Prioritäts-Keywords (Sofort-Alarm)")}
                </span>
              </div>
              <span className="text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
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
              className="font-mono font-sans!"
            />
          </div>

          <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-[var(--status-warning)] shrink-0" />
              <span className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)]">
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
                className="w-20 h-8 px-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)] text-xs font-mono font-sans! font-bold text-center text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <span className="text-xs text-[var(--text-muted)]">
                {t("view.watchdog.threshold_unit", "Funde im Paket für zusammenfassenden Post / Dossier")}
              </span>
            </div>
          </div>

          <div className="p-4 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] space-y-2">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-[var(--status-info)] shrink-0" />
              <span className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)]">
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
                      "px-3 py-1.5 rounded-[var(--radius-md)] border font-mono font-sans! text-xs cursor-pointer transition-colors",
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
              <span className="text-xs font-mono font-sans! font-bold text-[var(--text-primary)]">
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
