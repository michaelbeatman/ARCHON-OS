import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui";
import { fetchForYou, type ForYouItem } from "@/lib/api/forYou";
import { ActionBadge, buttonLabel } from "./actionKinds";

const POLL_MS = 15_000;
const MAX_ITEMS = 3;

/** Direkter Weg in die Aufgabe; Karten ohne eigenes Werkzeug öffnen im Kanban. */
const taskUrl = (item: ForYouItem) =>
  `/app/operations?tab=${item.source === "card" ? "kanban" : "foryou"}&task=${encodeURIComponent(item.id)}`;

/** Kachel für das Dashboard: wie viel wartet, und die drei am längsten wartenden Aufgaben. */
export function HumanInteractionTile({ onNavigate }: { onNavigate: (url: string) => void }) {
  const [items, setItems] = useState<ForYouItem[] | null>(null);
  const [topics, setTopics] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchForYou()
        .then((res) => {
          if (!alive) return;
          setItems(res.items ?? []);
          setTopics(res.topics?.open.length ?? 0);
          setFailed(false);
        })
        .catch(() => alive && setFailed(true));
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const count = items?.length ?? 0;
  return (
    <section className="karte @container shrink-0" aria-label="Human Interaction" data-testid="human-interaction-tile">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-base font-bold text-[var(--ds-text-primary)]">Human Interaction</h2>
        {count > 0 && (
          <span
            aria-label={`${count} offen`}
            className="flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--ds-accent)] px-1.5 text-xs font-bold text-[var(--ds-on-accent)]"
          >
            {count}
          </span>
        )}
        <span className="text-xs text-[var(--ds-text-muted)]">
          {failed
            ? "Aufgaben konnten nicht geladen werden."
            : items === null
              ? "Lade deine Aufgaben …"
              : count === 0
                ? "Gerade wartet nichts auf dich."
                : "Das wartet auf dich"}
        </span>
        {count > MAX_ITEMS && (
          <Button variant="ghost" size="xs" className="ml-auto" onClick={() => onNavigate("/app/operations?tab=foryou")}>
            Alle {count} ansehen
          </Button>
        )}
      </div>
      {count > 0 && (
        <ul className="mt-2 divide-y divide-[var(--ds-border)]">
          {items?.slice(0, MAX_ITEMS).map((item) => (
            <li key={item.id} className="flex flex-col gap-2 py-3 last:pb-0 @xl:flex-row @xl:items-center">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {item.actions.map((action) => (
                    <ActionBadge key={action} action={action} />
                  ))}
                  {item.parts.map((part) => (
                    <span key={part.action} className="text-xs text-[var(--ds-text-muted)]">
                      {part.label} {part.done} von {part.total}
                    </span>
                  ))}
                </div>
                <p className="break-words text-sm font-semibold text-[var(--ds-text-primary)]">{item.topic || item.title}</p>
              </div>
              <Button variant="primary" className="shrink-0 self-start @xl:self-center" onClick={() => onNavigate(taskUrl(item))}>
                {buttonLabel(item.actions)}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {topics > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ds-border)] pt-3">
          <p className="text-sm font-semibold text-[var(--ds-text-primary)]">
            {topics === 1 ? "1 Themenvorschlag" : `${topics} Themenvorschläge`} für dein nächstes Video
          </p>
          <Button onClick={() => onNavigate("/app/operations?tab=foryou")}>
            Themen ansehen
            <ArrowRight className="h-4 w-4" />
          </Button>
        </div>
      )}
    </section>
  );
}
