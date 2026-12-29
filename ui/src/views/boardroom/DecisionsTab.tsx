import { useState } from "react";
import { Check, Copy, Download, Gavel, ListPlus, RotateCcw, Search, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, Input, Skeleton } from "@/components/ui";
import { Avatar, Chip, Fold, IconTile, ListRow, Pane } from "@/components/ui/Flat";
import { openDialog } from "@/lib/navigate";
import { isRedacted, type BoardroomHistoryItem, type ParticipantOption } from "./contracts";
import { ErrorBanner, MarkdownBody, NoticeBanner } from "./BoardroomKit";
import { personOf } from "./Conversation";
import { stances } from "./decisions";
import { downloadTranscript } from "./VerdictCard";
import type { UseBoardroomHistory } from "./useBoardroomHistory";

const STANCE = { for: ["ok", "dafür"], against: ["warn", "dagegen"], veto: ["bad", "Veto"] } as const;

function outcome(item: BoardroomHistoryItem): string {
  const status = String(item.decision_status ?? "").toLowerCase();
  if (status === "approved") return "beschlossen";
  if (status === "no_consensus") return "keine Einigung";
  if (status === "cancelled") return "abgebrochen";
  return "offen";
}

function Detail({ item, participants, onAgain, onDelete }: { item: BoardroomHistoryItem; participants: ReadonlyArray<ParticipantOption>; onAgain: (task: string) => void; onDelete: () => void }) {
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const synthesis = String(item.synthesis ?? "").trim();
  const transcript = String(item.transcript ?? "").trim();
  const task = String(item.task ?? "");
  const consensus = item.consensus as { evidence?: unknown } | undefined;
  const rows = stances(consensus?.evidence, transcript, (id) => personOf(participants, id)?.name ?? id);
  const text = synthesis || transcript;

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <div>
          <h2 className="text-lg font-semibold">{task || "Gelöschter Eintrag"}</h2>
          <p className="text-xs text-[var(--ds-text-muted)]">
            {[item.date_display, typeof item.rounds === "number" ? `${item.rounds} Runden` : "", item.framework, item.chairman ? `Vorsitz ${item.chairman}` : "", item.use_moa ? "MoA" : ""].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="rounded-[var(--ds-radius-lg)] bg-[var(--ds-bg-subtle)] p-4">
          <p className="mb-1 text-[13px] font-semibold">{outcome(item) === "beschlossen" ? "Beschluss" : `Ergebnis: ${outcome(item)}`}</p>
          {synthesis ? <MarkdownBody text={synthesis} /> : <p className="text-[13px] text-[var(--ds-text-muted)]">{String(item.cancel_reason || "Ohne Zusammenfassung.")}</p>}
        </div>
        {rows.length ? (
          <div className="space-y-2">
            <p className="text-[13px] font-semibold">Wer stand wo?</p>
            {rows.map((row) => (
              <div key={row.agentId} className="flex flex-wrap items-center gap-3">
                <Avatar src={personOf(participants, row.agentId)?.avatar} name={row.name} size={28} />
                <span className="w-44 truncate text-[13px] font-semibold">{row.name}</span>
                <Chip tone={STANCE[row.stance][0]}>{STANCE[row.stance][1]}</Chip>
                <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--ds-text-muted)]" title={row.why}>
                  {row.why}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        {transcript ? (
          <Fold label="Ganzes Gespräch">
            <div className="pt-2">
              <MarkdownBody text={transcript} />
            </div>
          </Fold>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="secondary" disabled={!text} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Kopiert" : "Kopieren"}
        </Button>
        <Button variant="secondary" disabled={!text} onClick={() => downloadTranscript(task || "beschluss", [synthesis, transcript].filter(Boolean).join("\n\n"))}>
          <Download className="h-4 w-4" /> Herunterladen
        </Button>
        <Button variant="secondary" disabled={!task} onClick={() => onAgain(task)}>
          <RotateCcw className="h-4 w-4" /> Neu beraten
        </Button>
        <Button variant="ghost" size="icon" title="Eintrag löschen" aria-label="Eintrag löschen" onClick={() => setConfirm(true)}>
          <Trash2 className="h-4 w-4 shrink-0" />
        </Button>
        <span className="ml-auto">
          <Button variant="primary" disabled={!synthesis} onClick={() => openDialog("openNewTaskModal", { args: [task.slice(0, 120), `Aus dem Beschluss im Boardroom:\n\n${synthesis}`] })}>
            <ListPlus className="h-4 w-4" /> Aufgaben daraus
          </Button>
        </span>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Eintrag löschen?"
        description="Der Inhalt wird entfernt. Datum und Ergebnis bleiben für das Protokoll stehen."
        confirmLabel="Löschen"
        tone="danger"
        onConfirm={() => {
          setConfirm(false);
          onDelete();
        }}
      />
    </Pane>
  );
}

export function DecisionsTab({ history, participants, onAgain }: { history: UseBoardroomHistory; participants: ReadonlyArray<ParticipantOption>; onAgain: (task: string) => void }) {
  const selected = history.selected;
  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="flex min-h-[240px] flex-col gap-2">
        <Input value={history.query} onChange={(event) => history.setQuery(event.target.value)} placeholder="Beschluss suchen" aria-label="Beschluss suchen" leadingIcon={<Search className="h-4 w-4" />} />
        <ErrorBanner error={history.error} />
        <NoticeBanner text={history.notice} tone="success" onDismiss={history.dismissNotice} />
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
          {history.isLoading && history.items.length === 0 ? <Skeleton className="h-16 w-full" /> : null}
          {!history.isLoading && history.filtered.length === 0 ? <p className="p-2 text-[13px] text-[var(--ds-text-muted)]">{history.query ? "Keine Treffer." : "Noch keine abgeschlossene Debatte."}</p> : null}
          {history.filtered.map((item) => (
            <ListRow
              key={item.id}
              bordered
              selected={selected?.id === item.id}
              lead={<IconTile><Gavel className="h-4 w-4" /></IconTile>}
              title={isRedacted(item) ? "Gelöschter Eintrag" : item.task || item.id}
              sub={[item.date_display, typeof item.slots_count === "number" ? `${item.slots_count} Teilnehmer` : "", outcome(item)].filter(Boolean).join(", ")}
              disabled={isRedacted(item)}
              onClick={() => void history.openItem(item.id)}
            />
          ))}
        </div>
      </div>
      {history.isDetailLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : selected && !isRedacted(selected) ? (
        <Detail key={selected.id} item={selected} participants={participants} onAgain={onAgain} onDelete={() => void history.removeItem(selected.id)} />
      ) : (
        <Pane>
          <EmptyState icon={<Gavel className="h-8 w-8" />} title="Kein Beschluss ausgewählt" description="Wähle links eine Debatte." />
        </Pane>
      )}
    </div>
  );
}
