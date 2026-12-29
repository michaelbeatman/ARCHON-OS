import { useState } from "react";
import { Button, ConfirmDialog, Skeleton } from "@/components/ui";
import { Hint, Pane } from "@/components/ui/Flat";
import { TaskSelect } from "@/views/operations/NewTaskParts";
import { GateHint } from "./Feedback";
import type { LibraryMemoryController } from "./useLibraryMemory";

const THRESHOLDS = [
  { id: "0.05", label: "0,05 · sehr aggressiv" },
  { id: "0.1", label: "0,10 · Standard" },
  { id: "0.25", label: "0,25 · moderat" },
  { id: "0.5", label: "0,50 · vorsichtig" },
];

export function MemoryTab({ controller }: { controller: LibraryMemoryController }) {
  const [confirm, setConfirm] = useState(false);
  const stats = controller.stats;
  const busy = controller.consolidating || controller.evicting;
  const result = controller.evictResult;
  /* Löschen geht erst, wenn die Vorschau für genau diese Schwelle vorliegt. */
  const [previewed, setPreviewed] = useState<number | null>(null);
  const ready = Boolean(result?.dry_run) && previewed === controller.threshold;
  const cards: ReadonlyArray<[string, number | undefined, string]> = [
    ["Erkenntnisse", stats?.learnings_count, "zusammengefasst"],
    ["Gespräche", stats?.conversations_count, "einzelne Chat-Einträge"],
    ["Notizen im Vault", stats?.vault_notes_count, "in Obsidian"],
    ["Veraltet", stats?.stale_count, "Relevanz unter 0,1"],
  ];

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
      {controller.statsError ? (
        <GateHint error={controller.statsError} />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {cards.map(([label, value, hint]) => (
            <Pane key={label} className="p-4">
              <p className="text-[13px] text-[var(--ds-text-muted)]">{label}</p>
              {controller.statsLoading && !stats ? <Skeleton className="my-1 h-7 w-16" /> : <p className="text-2xl font-semibold">{value?.toLocaleString("de-DE") ?? "–"}</p>}
              <p className="text-xs text-[var(--ds-text-muted)]">{hint}</p>
            </Pane>
          ))}
        </div>
      )}
      {stats?.vault_path ? <p className="truncate text-xs text-[var(--ds-text-muted)]">Vault: {stats.vault_path}</p> : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane className="space-y-3 p-4">
          <p className="text-[14px] font-semibold">Zusammenfassen</p>
          <p className="text-[13px] text-[var(--ds-text-muted)]">Macht aus den letzten Chats eine Tagesnotiz und legt sie im Vault unter memories/ ab.</p>
          <Button variant="primary" disabled={busy} onClick={() => void controller.consolidate()}>
            {controller.consolidating ? "Fasst zusammen …" : "Jetzt zusammenfassen"}
          </Button>
          {controller.consolidateError ? <GateHint error={controller.consolidateError} /> : null}
          {controller.consolidateResult ? (
            <Hint tone={controller.consolidateResult.status === "success" ? "ok" : "warn"}>
              {controller.consolidateResult.message}
              {controller.consolidateResult.facts_count !== undefined ? ` ${controller.consolidateResult.facts_count} Fakten.` : ""}
              {controller.consolidateResult.note_file ? ` Notiz: ${controller.consolidateResult.note_file}` : ""}
            </Hint>
          ) : null}
        </Pane>

        <Pane className="space-y-3 p-4">
          <p className="text-[14px] font-semibold">Veraltetes bereinigen</p>
          <p className="text-[13px] text-[var(--ds-text-muted)]">Löscht Gespräche und Erkenntnisse unter der Schwelle. Das lässt sich nicht rückgängig machen, deshalb zuerst die Vorschau.</p>
          <TaskSelect
            id="memory-threshold"
            label="Schwelle"
            value={String(controller.threshold)}
            options={THRESHOLDS}
            onChange={(value) => controller.setThreshold(Number(value))}
          />
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" disabled={busy} onClick={() => { setPreviewed(controller.threshold); void controller.evict(true); }}>
              Vorschau
            </Button>
            <Button variant="danger" disabled={busy || !ready} title={ready ? undefined : "Erst die Vorschau ansehen"} onClick={() => setConfirm(true)}>
              {controller.evicting ? "Arbeitet …" : "Endgültig bereinigen"}
            </Button>
          </div>
          {controller.evictError ? <GateHint error={controller.evictError} /> : null}
          {result ? (
            <Hint tone={result.dry_run ? "neutral" : "ok"}>
              {result.dry_run ? "Würde löschen" : "Gelöscht"}: {result.conversations_pruned ?? 0} Gespräche, {result.learnings_pruned ?? 0} Erkenntnisse.
            </Hint>
          ) : null}
        </Pane>
      </div>

      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Endgültig bereinigen?"
        description={`Alle Einträge mit einer Relevanz unter ${controller.threshold} werden gelöscht. Es gibt keine Wiederherstellung.`}
        confirmLabel="Endgültig bereinigen"
        tone="danger"
        onConfirm={() => {
          setConfirm(false);
          setPreviewed(null);
          void controller.evict(false);
        }}
      />
    </div>
  );
}
