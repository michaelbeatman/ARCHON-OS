import { useState } from "react";
import {
  Brain,
  DatabaseZap,
  FileText,
  RefreshCw,
  Sparkles,
  Trash2,
  Users,
} from "lucide-react";
import { Badge, Button, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ConfirmDialog, GateHint, LibraryBanner } from "./Feedback";
import type { LibraryMemoryController } from "./useLibraryMemory";
import { truncate } from "./shared";

const THRESHOLDS: ReadonlyArray<{ value: number; label: string }> = [
  { value: 0.05, label: "0.05 — sehr aggressiv" },
  { value: 0.1, label: "0.10 — Standard" },
  { value: 0.25, label: "0.25 — moderat" },
  { value: 0.5, label: "0.50 — konservativ" },
];

export function MemoryPanel({ controller }: { controller: LibraryMemoryController }) {
  const [confirmEvict, setConfirmEvict] = useState(false);
  const stats = controller.stats;
  const busy = controller.consolidating || controller.evicting;

  const cards = [
    {
      key: "learnings",
      label: "Learnings",
      value: stats?.learnings_count,
      hint: "Konsolidierte Erkenntnisse",
      icon: Brain,
      tone: "text-[var(--accent-primary)]",
    },
    {
      key: "conversations",
      label: "Konversationen",
      value: stats?.conversations_count,
      hint: "Rohe Chat-Einträge",
      icon: Users,
      tone: "text-[var(--status-info)]",
    },
    {
      key: "vault",
      label: "Vault-Notizen",
      value: stats?.vault_notes_count,
      hint: "Notizen im Obsidian-Vault",
      icon: FileText,
      tone: "text-[var(--status-success)]",
    },
    {
      key: "stale",
      label: "Veraltet",
      value: stats?.stale_count,
      hint: "Unter Relevance 0.1",
      icon: Trash2,
      tone: "text-[var(--status-warning)]",
    },
  ] as const;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
      {/* stats */}
      <section className="shrink-0 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <DatabaseZap className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <h2 className="truncate text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Adaptive Memory
            </h2>
          </div>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => void controller.reloadStats()}
            disabled={controller.statsLoading}
            title="Statistiken neu laden"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", controller.statsLoading && "animate-spin")}
            />
          </Button>
        </div>

        {controller.statsError ? (
          <GateHint error={controller.statsError} />
        ) : (
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((card) => (
              <div
                key={card.key}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono font-sans! text-xs uppercase tracking-wide text-[var(--text-muted)]">
                    {card.label}
                  </span>
                  <card.icon className={cn("h-3.5 w-3.5 shrink-0", card.tone)} />
                </div>
                {controller.statsLoading && !stats ? (
                  <Skeleton className="mt-1.5 h-6 w-16" />
                ) : (
                  <p className="mt-0.5 font-mono font-sans! text-xl font-bold leading-none text-[var(--text-primary)]">
                    {card.value ?? "—"}
                  </p>
                )}
                <p className="mt-1 truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
                  {card.hint}
                </p>
              </div>
            ))}
          </div>
        )}

        {stats?.vault_path && (
          <p className="mt-2 truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
            Vault: {truncate(stats.vault_path, 90)}
          </p>
        )}
      </section>

      {/* maintenance */}
      <div className="grid gap-2 xl:grid-cols-2">
        {/* consolidate */}
        <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--status-info)]" />
            <h3 className="text-xs font-bold text-[var(--text-primary)]">Konsolidieren</h3>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Fasst die letzten Chat-Interaktionen zu einer Tagesnotiz zusammen und legt sie im
            Vault unter <span className="font-mono font-sans!">memories/</span> ab.
          </p>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void controller.consolidate()}
            disabled={busy}
            className="self-start"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {controller.consolidating ? "Konsolidiere…" : "Jetzt konsolidieren"}
          </Button>

          {controller.consolidating && (
            <LibraryBanner tone="info">
              Konsolidiere Chats und exportiere nach Obsidian…
            </LibraryBanner>
          )}
          {controller.consolidateError && <GateHint error={controller.consolidateError} />}
          {controller.consolidateResult && (
            <LibraryBanner
              tone={controller.consolidateResult.status === "success" ? "success" : "warning"}
            >
              <span className="block">{controller.consolidateResult.message}</span>
              {controller.consolidateResult.facts_count !== undefined && (
                <span className="mt-0.5 block font-mono font-sans! text-xs text-[var(--text-muted)]">
                  {controller.consolidateResult.facts_count} Fakten extrahiert
                </span>
              )}
              {controller.consolidateResult.note_file && (
                <span className="mt-0.5 block break-all font-mono font-sans! text-xs text-[var(--text-muted)]">
                  Notiz: {controller.consolidateResult.note_file}
                </span>
              )}
            </LibraryBanner>
          )}
        </section>

        {/* evict */}
        <section className="flex flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
          <div className="flex items-center gap-2">
            <Trash2 className="h-4 w-4 shrink-0 text-[var(--status-danger)]" />
            <h3 className="text-xs font-bold text-[var(--text-primary)]">Veraltete Einträge</h3>
            <Badge tone="danger" className="font-mono font-sans! text-xs">
              destruktiv
            </Badge>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Entfernt Einträge, deren Relevance-Score unter dem Schwellwert liegt — aus
            Konversationen und Learnings.
          </p>

          <div className="flex flex-wrap items-center gap-1">
            {THRESHOLDS.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => controller.setThreshold(option.value)}
                aria-pressed={controller.threshold === option.value}
                disabled={busy}
                className={cn(
                  "cursor-pointer rounded-[var(--radius-full)] border px-2 py-0.5 font-mono font-sans! text-xs transition-colors disabled:cursor-not-allowed",
                  controller.threshold === option.value
                    ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] font-bold text-[var(--accent-primary-fg)]"
                    : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void controller.evict(true)}
              disabled={busy}
              title="Nur zählen, nichts löschen"
            >
              Vorschau (Dry-Run)
            </Button>
            <Button
              variant="danger"
              size="sm"
              onClick={() => setConfirmEvict(true)}
              disabled={busy}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {controller.evicting ? "Bereinige…" : "Endgültig bereinigen"}
            </Button>
          </div>

          {controller.evicting && (
            <LibraryBanner tone="warning">Bereinige verblasste Einträge…</LibraryBanner>
          )}
          {controller.evictError && <GateHint error={controller.evictError} />}
          {controller.evictResult && (
            <LibraryBanner tone={controller.evictResult.dry_run ? "info" : "success"}>
              <span className="block">
                {controller.evictResult.dry_run ? "Vorschau" : "Bereinigt"}:{" "}
                {controller.evictResult.conversations_pruned ?? 0} Konversationen,{" "}
                {controller.evictResult.learnings_pruned ?? 0} Learnings (Schwelle{" "}
                {controller.evictResult.threshold ?? controller.threshold}).
              </span>
            </LibraryBanner>
          )}
        </section>
      </div>

      {!controller.stats && !controller.statsLoading && !controller.statsError && (
        <EmptyState
          icon={<Brain className="h-8 w-8" />}
          title="Keine Memory-Daten"
          description="Die Memory-Bridge liefert aktuell keine Statistiken."
        />
      )}

      <ConfirmDialog
        open={confirmEvict}
        title="Veraltete Einträge endgültig bereinigen"
        description={
          <span>
            Alle Einträge mit einem Relevance-Score unter{" "}
            <strong className="font-mono font-sans! font-semibold text-[var(--text-primary)]">
              {controller.threshold}
            </strong>{" "}
            werden aus <span className="font-mono font-sans!">conversations</span> und{" "}
            <span className="font-mono font-sans!">learnings</span> gelöscht. Es gibt keine
            Wiederherstellung — nutze vorher den Dry-Run.
          </span>
        }
        confirmLabel="Endgültig bereinigen"
        requireAcknowledge
        busy={controller.evicting}
        onConfirm={() => {
          setConfirmEvict(false);
          void controller.evict(false);
        }}
        onCancel={() => setConfirmEvict(false)}
      />
    </div>
  );
}
