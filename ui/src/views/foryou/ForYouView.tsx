import { useState } from "react";
import { ArrowRight, Check, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui";
import type { ForYouItem, ForYouPart } from "@/lib/api/forYou";
import { cn } from "@/lib/cn";
import { ActionBadge, ActionTiles, buttonLabel } from "./actionKinds";
import { ForYouGateView } from "./ForYouGateView";
import { useForYou } from "./ForYouContext";
import { TopicList } from "./TopicList";
import { UploadList } from "./UploadList";

/** „Stimme 2 von 5 · es fehlen 3" mit Balken. */
export function PartProgress({ part }: { part: ForYouPart }) {
  const missing = Math.max(0, part.total - part.done);
  const complete = part.total > 0 && missing === 0;
  return (
    <div className="min-w-0 flex-1 basis-40 space-y-1">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ds-text-primary)]">
          {part.label} {part.done} von {part.total}
        </span>
        <span className={complete ? "inline-flex items-center gap-1 text-[var(--ds-success)] dark:text-[var(--ds-success)]" : "text-[var(--ds-text-muted)]"}>
          {complete ? (
            <>
              <Check className="h-3.5 w-3.5" /> fertig
            </>
          ) : (
            `${missing === 1 ? "es fehlt" : "es fehlen"} ${missing}`
          )}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-[var(--ds-bg-subtle)]">
        <div
          className={cn("h-full rounded-full", complete ? "bg-emerald-600" : "bg-[var(--ds-text-secondary)]")}
          style={{ width: `${part.total ? Math.min(100, (part.done / part.total) * 100) : 0}%` }}
        />
      </div>
    </div>
  );
}

function ForYouCard({ item, onOpen }: { item: ForYouItem; onOpen: () => void }) {
  return (
    <li className="flex gap-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 @sm:p-4 shadow-[var(--ds-shadow-xs)]">
      <ActionTiles actions={item.actions} />
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {item.actions.map((action) => (
            <ActionBadge key={action} action={action} />
          ))}
          {item.steps_total > 0 && (
            <span className="text-xs text-[var(--ds-text-muted)]">
              Haltepunkt {item.step} von {item.steps_total}
            </span>
          )}
        </div>
        <div>
          <h3 className="break-words text-base font-bold text-[var(--ds-text-primary)]">{item.topic || item.title}</h3>
          <p className="mt-0.5 break-words text-sm leading-relaxed text-[var(--ds-text-secondary)]">{item.instruction}</p>
        </div>
        {item.parts.length > 0 && (
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {item.parts.map((part) => (
              <PartProgress key={part.action} part={part} />
            ))}
          </div>
        )}
        <Button variant="primary" size="md" className="h-auto min-h-9 py-1.5 text-left" onClick={onOpen}>
          {buttonLabel(item.actions)}
          <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </li>
  );
}

export function ForYouView() {
  const { items, uploads, topics, error, openId, open, close, reload } = useForYou();
  const [notice, setNotice] = useState("");

  if (openId) {
    return (
      <ForYouGateView
        key={openId}
        taskId={openId}
        onBack={close}
        onDone={(text) => {
          setNotice(text);
          close();
          void reload();
        }}
      />
    );
  }

  return (
    <div className="@container mx-auto w-full max-w-3xl space-y-4 p-3 pb-16" data-testid="for-you">
      {notice && (
        <p
          role="status"
          className="flex items-start gap-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-sm text-[var(--ds-success)] dark:text-[var(--ds-success)]"
        >
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          {notice}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-sm text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
          Die Aufgaben konnten nicht geladen werden: {error}
        </p>
      )}
      <UploadList title="YouTube-Upload" uploads={uploads.filter((u) => u.status !== "done")} onChanged={reload} />
      {items === null && !error && <p className="p-4 text-sm text-[var(--ds-text-muted)]">Lade deine Aufgaben …</p>}
      {items?.length === 0 && (
        <div className="rounded-2xl border border-dashed border-[var(--ds-border)] p-8 text-center">
          <p className="text-base font-bold text-[var(--ds-text-primary)]">Gerade wartet nichts auf dich.</p>
          <p className="mt-1 text-sm text-[var(--ds-text-secondary)]">
            Sobald ein Ablauf deine Entscheidung, Aufnahme oder Abnahme braucht, erscheint er hier von selbst.
          </p>
        </div>
      )}
      {items && items.length > 0 && (
        <ul className="space-y-3">
          {items.map((item) => (
            <ForYouCard
              key={item.id}
              item={item}
              onOpen={() => {
                setNotice("");
                open(item);
              }}
            />
          ))}
        </ul>
      )}
      {topics && (
        <TopicList
          topics={topics}
          onNotice={setNotice}
          onChanged={reload}
        />
      )}
      <UploadList title="Zuletzt hochgeladen" uploads={uploads.filter((u) => u.status === "done")} onChanged={reload} />
    </div>
  );
}
