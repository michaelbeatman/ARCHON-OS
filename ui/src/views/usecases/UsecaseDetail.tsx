/** Rechte Seite: der gewählte Usecase mit Uwes Fragen und den Knöpfen dazu. */

import { useState } from "react";
import { ArrowRight, ExternalLink, Trash2, Workflow, X } from "lucide-react";
import { Avatar, Button, Fold, Hint, Input, Pane } from "@/components/ui";
import type { UsecaseEntry } from "@/lib/api";
import { cn } from "@/lib/cn";
import { goTo } from "@/lib/navigate";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { clampRating, evidenceText, formatDate, localizedField, riskText, safeExternalUrl } from "./shared";
import { useUwe, type UweState } from "./useUwe";

export interface UsecaseDetailProps {
  entry: UsecaseEntry;
  lang: string;
  busy: boolean;
  uweAvatar?: string;
  onRate: (entry: UsecaseEntry, rating: number) => void;
  onDiscard: (entry: UsecaseEntry) => void;
  onDelete: (entry: UsecaseEntry) => void;
}

export function Stars({ value, onRate }: { value: number; onRate?: (n: number) => void }) {
  return (
    <span className="inline-flex shrink-0 text-[13px] leading-none text-amber-600" title={`Bewertung ${value} von 5`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onRate ? (
          <button key={n} type="button" aria-label={`Mit ${n} bewerten`} aria-pressed={value >= n} onClick={() => onRate(n)} className="cursor-pointer px-px">
            {n <= value ? "★" : "☆"}
          </button>
        ) : (
          <span key={n}>{n <= value ? "★" : "☆"}</span>
        ),
      )}
    </span>
  );
}

export function UsecaseDetail({ entry, lang, busy, uweAvatar, onRate, onDiscard, onDelete }: UsecaseDetailProps) {
  const uwe = useUwe(entry, lang);
  const [own, setOwn] = useState("");
  const title = localizedField(entry, "name", lang) || entry.id;
  const quote = localizedField(entry, "quote", lang);
  const link = safeExternalUrl(entry.source_url);
  const risk = riskText(entry.hitl_risk);
  const facts = [
    ["Aufgabe", entry.job_to_be_done],
    ["Auslöser", entry.trigger_input],
    ["Ergebnis", entry.output],
    ["Werkzeuge", (entry.tool_chain ?? []).join(", ")],
    ["Zielgruppe", entry.target_niche],
    ["Erlösmodell", entry.money_model],
    ["Preis", entry.price],
    ["Aufwand", entry.effort],
    ["Kennung", entry.id],
  ].filter((row): row is [string, string] => Boolean(row[1]) && row[1] !== "—");
  const source = [entry.source_type || entry.source_id, formatDate(entry.source_date)].filter(Boolean).join(", ");

  const submit = () => {
    const text = own.trim();
    if (!text || uwe.busy) return;
    setOwn("");
    uwe.answer(text);
  };
  const openInEditor = async () => {
    const id = await uwe.save();
    if (id) goTo(`/app/operations?tab=workflows&flow=${encodeURIComponent(id)}`);
  };

  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 select-text">
        <div className="space-y-1">
          <h2 className="text-[18px] font-semibold leading-snug">{title}</h2>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--ds-text-muted)]">
            {source}
            {link ? (
              <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:underline">
                Quelle öffnen <ExternalLink className="h-3 w-3" />
              </a>
            ) : null}
            <Stars value={clampRating(entry.rating)} onRate={(n) => onRate(entry, n)} />
            {entry.rating_origin && entry.rating_origin !== "auto" ? <span>{entry.rating_origin === "quelle" ? "aus der Quelle" : "von dir"}</span> : null}
          </p>
        </div>
        {quote ? <p className="text-[13px] leading-relaxed text-[var(--ds-text-secondary)]">{quote}</p> : null}
        <dl className="grid grid-cols-[84px_minmax(0,1fr)] gap-y-2 text-[13px]">
          <dt className="text-[var(--ds-text-muted)]">Beleg</dt>
          <dd>{evidenceText(entry.evidence_level)}</dd>
          {risk ? (
            <>
              <dt className="text-[var(--ds-text-muted)]">Risiko</dt>
              <dd>{risk}</dd>
            </>
          ) : null}
        </dl>
        <Fold label="Alle Angaben">
          <dl className="grid grid-cols-[100px_minmax(0,1fr)] gap-y-1.5 text-[13px]">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-[var(--ds-text-muted)]">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </Fold>
        {uwe.started ? <UweBox uwe={uwe} avatar={uweAvatar} own={own} onOwn={setOwn} onSubmit={submit} /> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button disabled={busy} title="Verwerfen: aus der Liste nehmen" aria-label="Verwerfen" onClick={() => onDiscard(entry)}>
          <X className="h-4 w-4" />
        </Button>
        <Button disabled={busy} title="Endgültig löschen" aria-label="Eintrag löschen" onClick={() => onDelete(entry)}>
          <Trash2 className="h-4 w-4" />
        </Button>
        <span className="ml-auto flex flex-wrap gap-2">
          {uwe.workflow ? (
            <Button disabled={uwe.saving} onClick={() => void openInEditor()}>
              <Workflow className="h-4 w-4" />
              {uwe.saving ? "Speichert …" : "Im Editor öffnen"}
            </Button>
          ) : null}
          {!uwe.started || (uwe.error && !uwe.busy) ? (
            <Button variant="primary" onClick={uwe.start}>
              <ArrowRight className="h-4 w-4" />
              {uwe.started ? "Noch einmal versuchen" : "Mit Uwe entwickeln"}
            </Button>
          ) : (
            <Button variant="primary" disabled={uwe.busy || !own.trim()} onClick={submit}>
              <ArrowRight className="h-4 w-4" />
              Weiter
            </Button>
          )}
        </span>
      </div>
    </Pane>
  );
}

function UweBox({ uwe, avatar, own, onOwn, onSubmit }: { uwe: UweState; avatar?: string; own: string; onOwn: (v: string) => void; onSubmit: () => void }) {
  const ready = Boolean(uwe.workflow);
  return (
    <section className="space-y-2.5 rounded-[12px] bg-[var(--ds-bg-subtle)] p-3.5">
      <div className="flex items-center gap-3">
        <Avatar src={avatar} name="Uwe" size={36} />
        <div className="min-w-0 flex-1">
          <h3 className="text-[13px] font-semibold">{ready ? "Uwe ist fertig" : "Uwe fragt nach"}</h3>
          <p className="text-xs text-[var(--ds-text-muted)]">{ready ? "Sieh dir den Ablauf im Editor an. Gestartet wird dort." : "Danach baut er den Ablauf"}</p>
        </div>
        {!ready && uwe.asked > 0 && uwe.asked <= 3 ? <span className="rounded-[7px] bg-[var(--ds-bg-surface)] px-2 py-0.5 text-[11.5px]">{uwe.asked} von 3</span> : null}
      </div>
      {uwe.error ? <Hint tone="bad">{uwe.error}</Hint> : null}
      {uwe.busy && !uwe.question.text ? <p className="text-[13px] text-[var(--ds-text-muted)]">Uwe denkt nach …</p> : null}
      {uwe.question.text ? <p className="whitespace-pre-wrap text-[13px]">{uwe.question.text}</p> : null}
      {!uwe.busy && !uwe.error
        ? uwe.question.options.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => uwe.answer(option)}
              className={cn("block w-full cursor-pointer rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-left text-[13px] hover:border-[var(--ds-text-primary)]")}
            >
              {option}
            </button>
          ))
        : null}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        <Input value={own} onChange={(e) => onOwn(e.target.value)} disabled={uwe.busy} placeholder={ready ? "Noch etwas ändern?" : "Eigene Antwort eintippen"} aria-label="Antwort an Uwe" className={FIELD_CLASS} />
      </form>
    </section>
  );
}
