/* Decision history: searchable list + full protocol reader.
 *
 * The list is a *bare array* from `GET /api/boardroom/history` (max 100,
 * newest first). Opening an entry calls `GET /api/boardroom/history/{id}` and
 * renders `synthesis` / `transcript` with the shared markdown renderer.
 *
 * Deleting is a tombstone: the backend keeps the entry with `redacted: true`
 * and strips the sensitive fields, so the row stays visible and is labelled as
 * redacted rather than disappearing.
 */

import { useState } from "react";
import { ChevronLeft, FileText, RefreshCw, Search, Trash2 } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { decisionTone, isRedacted, type BoardroomHistoryItem } from "./contracts";
import { CopyButton, ErrorBanner, MarkdownBody, NoticeBanner, PanelHeading } from "./BoardroomKit";

export interface HistoryPanelProps {
  t: (key: string, fallback?: string) => string;
  items: ReadonlyArray<BoardroomHistoryItem>;
  filtered: ReadonlyArray<BoardroomHistoryItem>;
  query: string;
  onQueryChange: (value: string) => void;
  isLoading: boolean;
  error: Parameters<typeof ErrorBanner>[0]["error"];
  notice: string | null;
  onDismissNotice: () => void;
  onReload: () => void;
  onOpen: (itemId: string) => void;
  onDelete: (itemId: string) => void;
  selected: BoardroomHistoryItem | null;
  onBack: () => void;
  isDetailLoading: boolean;
}

function statusLabel(item: BoardroomHistoryItem): string {
  const status = (item.decision_status ?? item.consensus_verdict ?? item.status ?? "").toString();
  if (!status) return "—";
  if (status.toLowerCase() === "no_consensus") return "NO CONSENSUS";
  if (status.toLowerCase() === "approved") return "APPROVED";
  if (status.toLowerCase() === "cancelled") return "CANCELLED";
  return status.toUpperCase();
}

function HistoryRow({
  item,
  onOpen,
  onDelete,
  t,
}: {
  item: BoardroomHistoryItem;
  onOpen: () => void;
  onDelete: () => void;
  t: HistoryPanelProps["t"];
}) {
  const [confirm, setConfirm] = useState(false);
  const redacted = isRedacted(item);
  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border p-2.5 transition",
        redacted
          ? "border-[var(--border-subtle)] bg-[var(--surface-muted)] opacity-70"
          : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className="w-full text-left cursor-pointer"
        disabled={redacted}
      >
        <div className="flex items-start justify-between gap-2">
          <p
            className={cn(
              "min-w-0 text-[11.5px] font-medium leading-snug",
              redacted
                ? "italic text-[var(--text-muted)]"
                : "text-[var(--text-primary)] line-clamp-2",
            )}
          >
            {redacted ? t("view.boardroom.redacted_entry", "Redigierter Eintrag (Tombstone)") : item.task || item.id}
          </p>
          <Badge tone={decisionTone(item.decision_status)}>{statusLabel(item)}</Badge>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] font-mono text-[var(--text-muted)]">
          {item.date_display && <span>{item.date_display}</span>}
          {item.framework && <span className="truncate">· {item.framework}</span>}
          {typeof item.rounds === "number" && <span>· {item.rounds} Runden</span>}
          {typeof item.slots_count === "number" && <span>· {item.slots_count} Slots</span>}
          {item.requires_human_gate === true && <span>· HITL</span>}
        </div>
      </button>

      {!redacted && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <Button size="xs" variant="ghost" onClick={onOpen}>
            <FileText className="w-3 h-3" />
            <span>{t("ui.boardroom.view_transcript", "Vollständiges Transkript ansehen")}</span>
          </Button>
          {confirm ? (
            <>
              <Button size="xs" variant="danger" onClick={onDelete}>
                <Trash2 className="w-3 h-3" />
                <span>{t("view.boardroom.confirm_yes", "Wirklich redigieren")}</span>
              </Button>
              <Button size="xs" variant="ghost" onClick={() => setConfirm(false)}>
                {t("view.boardroom.cancel", "Abbrechen")}
              </Button>
            </>
          ) : (
            <Button size="xs" variant="ghost" onClick={() => setConfirm(true)}>
              <Trash2 className="w-3 h-3" />
              <span>{t("view.boardroom.delete", "Redigieren")}</span>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function ProtocolReader({
  item,
  onBack,
  t,
}: {
  item: BoardroomHistoryItem;
  onBack: () => void;
  t: HistoryPanelProps["t"];
}) {
  const synthesis = typeof item.synthesis === "string" ? item.synthesis.trim() : "";
  const transcript = typeof item.transcript === "string" ? item.transcript.trim() : "";
  const task = typeof item.task === "string" ? item.task : "";

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2">
        <Button size="xs" variant="ghost" onClick={onBack}>
          <ChevronLeft className="w-3 h-3" />
          <span>{t("view.boardroom.back_to_list", "Zurück zur Historie")}</span>
        </Button>
        <div className="flex-1" />
        <CopyButton
          text={synthesis || transcript}
          label={t("ui.boardroom.copy", "Kopieren")}
          copiedLabel={t("view.boardroom.copied", "Kopiert")}
        />
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 space-y-2">
        <PanelHeading
          title={t("ui.boardroom.detail_task", "Aufgabenstellung & Kontext")}
          badge={<Badge tone={decisionTone(item.decision_status)}>{statusLabel(item)}</Badge>}
        />
        <p className="text-[11.5px] leading-relaxed text-[var(--text-primary)] select-text">
          {task || t("view.boardroom.redacted_entry", "Redigierter Eintrag (Tombstone)")}
        </p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-mono text-[var(--text-muted)]">
          {item.date_display && <span>{item.date_display}</span>}
          {item.framework && <span>Framework: {item.framework}</span>}
          {item.chairman && <span>Chair: {item.chairman}</span>}
          {typeof item.rounds === "number" && <span>{item.rounds} Runden</span>}
          {item.use_moa === true && <span>MoA</span>}
          {item.cancel_reason && <span className="text-[var(--status-warning)]">Abbruch: {item.cancel_reason}</span>}
        </div>
        {Array.isArray(item.slots) && item.slots.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {item.slots.map((slot, index) => (
              <Badge key={`${slot.name ?? "slot"}-${index}`} tone="neutral">
                {slot.name || slot.role || `Slot ${index + 1}`}
              </Badge>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 space-y-2">
        <PanelHeading title={t("ui.boardroom.detail_synthesis", "Finale Synthese & Konsens-Ergebnis")} />
        {synthesis ? (
          <MarkdownBody text={synthesis} />
        ) : (
          <p className="text-[11px] italic text-[var(--text-muted)]">
            {t("view.boardroom.no_synthesis", "Der Lauf enthielt keine Synthese.")}
          </p>
        )}
      </div>

      {transcript && (
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 space-y-2">
          <PanelHeading title={t("ui.boardroom.arena_title", "LIVE-DEBATTEN-ARENA / TRANSKRIPT")} />
          <div className="max-h-[28rem] overflow-y-auto pr-1">
            <MarkdownBody text={transcript} />
          </div>
        </div>
      )}
    </div>
  );
}

export function HistoryPanel(props: HistoryPanelProps) {
  const {
    t,
    items,
    filtered,
    query,
    onQueryChange,
    isLoading,
    error,
    notice,
    onDismissNotice,
    onReload,
    onOpen,
    onDelete,
    selected,
    onBack,
    isDetailLoading,
  } = props;

  if (selected) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {isDetailLoading && (
          <div className="mb-2 flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
            <Skeleton className="h-3 w-24" />
          </div>
        )}
        <ProtocolReader item={selected} onBack={onBack} t={t} />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <PanelHeading
        title={t("ui.boardroom.history_title", "ABGESCHLOSSENE DEBATTEN & FRAGESTELLUNGEN")}
        badge={<Badge tone="accent">{filtered.length}</Badge>}
        actions={
          <Button size="xs" variant="secondary" onClick={onReload} title={t("ui.boardroom.refresh_history", "Historie aktualisieren")}>
            <RefreshCw className="w-3 h-3" />
            <span>{t("ui.boardroom.refresh", "Aktualisieren")}</span>
          </Button>
        }
      />

      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 w-3 h-3 -translate-y-1/2 text-[var(--text-muted)]" />
        <Input
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t("ui.boardroom.search_placeholder", "In Debatten suchen...")}
          className="w-full pl-7"
          aria-label={t("ui.boardroom.search_placeholder", "In Debatten suchen...")}
        />
      </div>

      <ErrorBanner error={error} />
      <NoticeBanner text={notice} tone="success" onDismiss={onDismissNotice} />

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
        {isLoading && items.length === 0 ? (
          <>
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </>
        ) : filtered.length === 0 ? (
          <EmptyState
            title={query ? t("view.boardroom.no_results", "Keine Treffer") : t("ui.boardroom.empty_title", "Noch keine Boardroom-Debatte aktiv")}
            description={query ? t("view.boardroom.no_results_hint", "Suchbegriff anpassen oder Historie aktualisieren.") : t("ui.boardroom.empty_hint", "Wähle im Tab „Debatte“ die Methodik & Agenten, formuliere die Aufgabe und klicke auf „Starten“.")}
          />
        ) : (
          filtered.map((item) => (
            <HistoryRow
              key={item.id}
              item={item}
              onOpen={() => onOpen(item.id)}
              onDelete={() => onDelete(item.id)}
              t={t}
            />
          ))
        )}
      </div>
    </div>
  );
}
