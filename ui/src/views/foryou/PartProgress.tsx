import { Check } from "lucide-react";
import { Meter } from "@/components/ui";
import type { ForYouPart } from "@/lib/api/forYou";

/** „Stimme 2 von 5 · es fehlen 3" mit Balken. */
export function PartProgress({ part }: { part: ForYouPart }) {
  const missing = Math.max(0, part.total - part.done);
  const complete = part.total > 0 && missing === 0;
  return (
    <div className="min-w-0 flex-1 basis-40 space-y-1.5">
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold">
          {part.label} {part.done} von {part.total}
        </span>
        <span className="inline-flex items-center gap-1 text-[var(--ds-text-muted)]">
          {complete ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--ds-success)]" /> fertig
            </>
          ) : (
            `${missing === 1 ? "es fehlt" : "es fehlen"} ${missing}`
          )}
        </span>
      </div>
      <Meter percent={part.total ? (part.done / part.total) * 100 : 0} tone={complete ? "ok" : undefined} />
    </div>
  );
}
