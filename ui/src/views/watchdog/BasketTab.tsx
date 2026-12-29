import { Play, Sparkles, Trash2 } from "lucide-react";
import type { WatchdogDispatchResponse, WatchdogFinding } from "@/lib/api";
import { Button, EmptyState } from "@/components/ui";
import { Hint, TextLink } from "@/components/ui/Flat";
import { FINDING_SORTS, useSorted, type SortOption } from "@/views/watchdog/sorting";

const BASKET_SORTS: ReadonlyArray<SortOption<WatchdogFinding>> = [{ id: "basket", label: "Reihenfolge im Korb" }, ...FINDING_SORTS];

export interface BasketTabProps {
  basket: WatchdogFinding[];
  threshold: number;
  dispatched: WatchdogDispatchResponse | null;
  onClearDispatched: () => void;
  onGoToRadar: () => void;
  onToggleBasket: (finding: WatchdogFinding) => void;
  onDispatch: (actionType: string, findings: WatchdogFinding[], targetProfile?: string) => Promise<void>;
}

export function BasketTab({ basket, threshold, dispatched, onClearDispatched, onGoToRadar, onToggleBasket, onDispatch }: BasketTabProps) {
  const { sorted, control } = useSorted("basket", basket, BASKET_SORTS);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <p className="text-sm text-[var(--ds-text-secondary)]">
          {basket.length} von {threshold} Funden für ein gemeinsames Paket
        </p>
        <div className="ml-auto flex items-center gap-3">
          {control}
          <Button variant="primary" disabled={basket.length === 0} onClick={() => void onDispatch("bundle_content", basket, "storyteller_ghostwriter")}>
            <Sparkles className="h-4 w-4" /> Zusammen ausarbeiten
          </Button>
        </div>
      </div>
      {dispatched ? (
        <Hint tone={dispatched.ok ? "ok" : "bad"}>
          {dispatched.ok ? `Aufgabe angelegt: ${dispatched.title ?? ""}` : (dispatched.error ?? "Übergabe fehlgeschlagen.")} <TextLink onClick={onClearDispatched}>OK</TextLink>
        </Hint>
      ) : null}
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
        {basket.length === 0 ? (
          <EmptyState title="Der Korb ist leer" description="Im Radar legt „In den Korb“ einen Fund hier ab." action={<Button onClick={onGoToRadar}>Zum Radar</Button>} />
        ) : null}
        {sorted.map((finding, index) => (
          <div key={finding.id ?? index} className="flex flex-wrap items-center gap-3 rounded-[10px] border-[1.5px] border-[var(--ds-border)] px-3 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold">{finding.title ?? "Fund"}</p>
              <p className="truncate text-[11.5px] text-[var(--ds-text-muted)]">
                {[finding.target_name, finding.category, finding.detected_at].filter(Boolean).join(" · ")}
                {finding.link ? (
                  <>
                    {" · "}
                    <a href={finding.link} target="_blank" rel="noreferrer" className="hover:underline">
                      Original öffnen ↗
                    </a>
                  </>
                ) : null}
              </p>
            </div>
            <Button onClick={() => void onDispatch("custom", [finding])} title="Als einzelne Aufgabe übergeben">
              <Play className="h-4 w-4" /> Als Aufgabe
            </Button>
            <Button variant="ghost" onClick={() => onToggleBasket(finding)}>
              <Trash2 className="h-4 w-4" /> Entfernen
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
