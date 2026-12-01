import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { KanbanComment, KanbanEvent, KanbanQualityReview, KanbanTask } from "@/lib/api";
import {
  COLUMNS,
  columnForStatus,
  type TFn,
} from "@/views/operations/shared";
import {
  formatRelative,
  truncate,
} from "@/views/operations/format";

export interface DetailSectionProps {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
}

/** Kleiner Abschnitt im Drawer mit optionaler Kopfaktion. */
export function DetailSection({ title, children, action }: DetailSectionProps) {
  return (
    <section className="flex flex-col gap-1">
      <header className="flex items-center justify-between gap-2">
        <h4 className="text-[9.5px] font-bold uppercase tracking-wide text-[var(--text-muted)]">{title}</h4>
        {action}
      </header>
      {children}
    </section>
  );
}

/** Beschreibung — bewusst selektierbar (`select-text`). */
export function DescriptionBlock({ task, t }: { task: KanbanTask; t: TFn }) {
  const body = String(task.body ?? "").trim();
  if (!body) {
    return (
      <p className="text-[11px] italic text-[var(--text-muted)]">
        {t("ui.operations_kanban.no_description", "Keine Beschreibung hinterlegt.")}
      </p>
    );
  }
  return (
    <div className="whitespace-pre-wrap break-words rounded-[var(--radius-sm)] bg-[var(--surface-subtle)] p-2 text-[11px] leading-relaxed text-[var(--text-primary)] select-text">
      {body}
    </div>
  );
}

export interface QualityReviewBlockProps {
  review: KanbanQualityReview | undefined;
  t: TFn;
}

/** 4-Augen-Review-Ergebnis inkl. Kritikpunkten und naechsten Schritten. */
export function QualityReviewBlock({ review, t }: QualityReviewBlockProps) {
  if (!review || !review.status) {
    return (
      <p className="text-[11px] italic text-[var(--text-muted)]">
        {t("ui.operations_kanban.not_rated", "Noch nicht bewertet")}
      </p>
    );
  }
  const approved = review.status === "approved";
  const points = Array.isArray(review.critique_points) ? review.critique_points : [];
  const steps = Array.isArray(review.actionable_next_steps) ? review.actionable_next_steps : [];

  return (
    <div className="flex flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone={approved ? "success" : "warning"} className="text-[9.5px]">
          {approved
            ? t("view.operations.review_approved", "Freigegeben")
            : t("view.operations.review_changes", "Nachbesserung")}
        </Badge>
        {typeof review.score === "number" && (
          <Badge tone="neutral" className="text-[9.5px] font-mono">
            {review.score}/100
          </Badge>
        )}
        <span className="text-[9.5px] text-[var(--text-muted)]">
          {t("ui.operations_kanban.reviewed_by", "Geprüft von")}: {review.reviewer ?? "—"} ·{" "}
          {formatRelative(review.reviewed_at)}
        </span>
      </div>
      {review.summary && <p className="text-[11px] leading-snug text-[var(--text-primary)] select-text">{review.summary}</p>}
      {points.length > 0 && (
        <ul className="ml-3 list-disc text-[10.5px] leading-snug text-[var(--text-secondary)] select-text">
          {points.map((point, index) => (
            <li key={`${index}-${point.slice(0, 12)}`}>{point}</li>
          ))}
        </ul>
      )}
      {steps.length > 0 && (
        <div>
          <p className="text-[9.5px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            {t("view.operations.review_next_steps", "Nächste Schritte")}
          </p>
          <ol className="ml-3 list-decimal text-[10.5px] leading-snug text-[var(--text-secondary)] select-text">
            {steps.map((step, index) => (
              <li key={`${index}-${step.slice(0, 12)}`}>{step}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

export function CommentList({ comments, t }: { comments: readonly KanbanComment[]; t: TFn }) {
  if (comments.length === 0) {
    return (
      <p className="text-[11px] italic text-[var(--text-muted)]">
        {t("ui.operations_kanban.no_comments", "Noch keine Kommentare hinterlegt.")}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-1.5">
      {comments.map((comment, index) => (
        <li
          key={`${comment.created_at ?? index}-${index}`}
          className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-1.5"
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[10px] font-bold text-[var(--text-primary)]">
              {truncate(comment.author ?? "—", 32)}
            </span>
            <span className="shrink-0 text-[9px] text-[var(--text-muted)]">{formatRelative(comment.created_at)}</span>
          </div>
          <p className="mt-0.5 whitespace-pre-wrap break-words text-[10.5px] leading-snug text-[var(--text-secondary)] select-text">
            {comment.body ?? ""}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function EventList({ events, t }: { events: readonly KanbanEvent[]; t: TFn }) {
  if (events.length === 0) {
    return (
      <p className="text-[11px] italic text-[var(--text-muted)]">
        {t("ui.operations_kanban.no_events", "Keine Events aufgezeichnet.")}
      </p>
    );
  }
  return (
    <ol className="flex flex-col gap-1">
      {events.slice(-12).map((event, index) => (
        <li key={`${event.created_at ?? index}-${index}`} className="flex items-baseline gap-1.5 text-[10px]">
          <span className="shrink-0 font-mono text-[9px] text-[var(--text-muted)]">
            {formatRelative(event.created_at)}
          </span>
          <span className="truncate font-semibold text-[var(--text-secondary)]">{event.kind ?? "—"}</span>
        </li>
      ))}
    </ol>
  );
}

const COLUMN_LABEL = (status: string): (typeof COLUMNS)[number] =>
  COLUMNS.find((column) => column.id === columnForStatus(status)) ?? COLUMNS[1]!;

/** Kompakte Statusauswahl fuer den Kopf des Drawers. */
export function StatusPicker({
  current,
  busy,
  t,
  onChange,
}: {
  current: string;
  busy: boolean;
  t: TFn;
  onChange: (status: string) => void;
}) {
  const active = columnForStatus(current);
  return (
    <div className="flex flex-wrap items-center gap-1">
      {COLUMNS.map((column) => {
        const selected = column.id === active;
        return (
          <button
            key={column.id}
            type="button"
            disabled={busy || selected}
            onClick={() => onChange(column.writeStatus)}
            aria-pressed={selected}
            className={cn(
              "rounded-[var(--radius-xs)] border px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer",
              "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
              selected
                ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
              (busy || selected) && "cursor-not-allowed",
            )}
          >
            {t(column.labelKey, column.labelFallback)}
          </button>
        );
      })}
      <span className="ml-1 font-mono text-[9px] text-[var(--text-muted)]">
        {t(COLUMN_LABEL(current).labelKey, COLUMN_LABEL(current).labelFallback)}
      </span>
    </div>
  );
}
