import { Play, ShoppingBag, Sparkles, Trash2 } from "lucide-react";
import type { WatchdogDispatchResponse, WatchdogFinding } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { FINDING_SORTS, useSorted, type SortOption } from "@/views/watchdog/sorting";

const BASKET_SORTS: ReadonlyArray<SortOption<WatchdogFinding>> = [
  { id: "basket", label: "Reihenfolge im Korb" },
  ...FINDING_SORTS,
];

export interface BasketTabProps {
  basket: WatchdogFinding[];
  threshold: number;
  dispatched: WatchdogDispatchResponse | null;
  onClearDispatched: () => void;
  onGoToRadar: () => void;
  onToggleBasket: (finding: WatchdogFinding) => void;
  onDispatch: (actionType: string, findings: WatchdogFinding[], targetProfile?: string) => Promise<void>;
}

export function BasketTab({
  basket,
  threshold,
  dispatched,
  onClearDispatched,
  onGoToRadar,
  onToggleBasket,
  onDispatch,
}: BasketTabProps) {
  const { t } = useI18n();
  const { sorted, control: sortControl } = useSorted("basket", basket, BASKET_SORTS);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      <Card className="-mt-2 w-[356px] px-3 py-2.5 shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-[var(--radius-md)] bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] flex items-center justify-center text-[var(--status-warning)] shrink-0">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold uppercase tracking-wider font-mono font-sans! text-[var(--text-primary)]">
              {t("view.watchdog.basket_title", "CONTENT-SAMMELKORB (SYNTHESE)")}
            </h3>
            <p className="text-xs text-[var(--text-muted)] font-mono font-sans! truncate">
              {t(
                "view.watchdog.basket_sub",
                "Bündelung von Einzelfunden für zusammenhängende Dossiers & LinkedIn-Posts",
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sortControl}
          <Badge tone={basket.length >= threshold ? "warning" : "neutral"}>
            {basket.length} / {threshold}
          </Badge>
          <Button
            size="sm"
            variant="primary"
            disabled={basket.length === 0}
            onClick={() => void onDispatch("bundle_content", basket, "storyteller_ghostwriter")}
          >
            <Sparkles className="w-4 h-4" />
            {t("view.watchdog.basket_action", "Bündel-Synthese starten")}
          </Button>
        </div>
      </Card>

      <Card className="flex-1 min-h-0 p-3 overflow-y-auto archon-scroll">
        {basket.length === 0 ? (
          <EmptyState
            className="w-[996px]"
            icon={<ShoppingBag className="w-4 h-4" />}
            title="Der Sammelkorb ist leer"
            description={t(
              "ui.watchdog_controller.basket_empty",
              'Der Sammelkorb ist leer. Markiere Funde im Radar mit "+ Korb", um sie für eine Bündel-Synthese vorzumerken.',
            )}
            action={
              <Button size="xs" variant="secondary" onClick={onGoToRadar}>
                Zum Radar
              </Button>
            }
          />
        ) : (
          <div className="space-y-3">
            {sorted.map((finding, idx) => (
              <div
                key={finding.id ?? idx}
                className="p-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 select-text"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge tone="warning">
                      {t("ui.watchdog_controller.basket_position", "Pos. {index}", { index: basket.indexOf(finding) + 1 })}
                    </Badge>
                    <Badge tone="neutral">{finding.category ?? "Radar"}</Badge>
                    <span className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                      {finding.target_name ?? t("ui.watchdog_controller.source_fallback", "Quelle")}
                    </span>
                    <span className="hidden sm:inline text-xs font-mono font-sans! text-[var(--text-muted)] ml-auto">
                      {finding.detected_at ?? ""}
                    </span>
                  </div>
                  <h4 className="text-xs sm:text-sm font-bold text-[var(--text-primary)] leading-snug">
                    {finding.title ?? t("ui.watchdog_controller.finding_fallback", "Fund")}
                  </h4>
                  {finding.snippet && (
                    <p className="text-xs text-[var(--text-muted)] line-clamp-2 leading-relaxed">
                      {finding.snippet}
                    </p>
                  )}
                  {finding.link && (
                    <a
                      href={finding.link}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-mono font-sans! font-semibold text-[var(--text-primary)] hover:underline"
                    >
                      {t("ui.watchdog_controller.open_source", "Originalquelle öffnen ↗")}
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <Button
                    size="xs"
                    variant="secondary"
                    onClick={() => void onDispatch("custom", [finding])}
                    title="Als Einzel-Aufgabe an den Executive Architect übergeben"
                  >
                    <Play className="w-3 h-3" />
                    DAG starten
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    className="text-[var(--status-danger)]"
                    onClick={() => onToggleBasket(finding)}
                  >
                    <Trash2 className="w-3 h-3" />
                    {t("ui.watchdog_controller.remove", "Entfernen")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {dispatched && (
        <Card className="px-3 py-2 shrink-0 flex items-center justify-between gap-3">
          <span className="text-xs font-mono font-sans! text-[var(--text-primary)] truncate">
            {dispatched.ok
              ? `${dispatched.title ?? "Synthese erstellt"} — Task ${dispatched.task_id ?? "?"}`
              : dispatched.error ?? "Übergabe fehlgeschlagen."}
          </span>
          <Button size="xs" variant="ghost" onClick={onClearDispatched}>
            OK
          </Button>
        </Card>
      )}
    </div>
  );
}
