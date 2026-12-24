import { useMemo, useState } from "react";
import { Trash2, Workflow, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { UsecaseEntry } from "@/lib/api";
import {
  clampRating,
  evidenceTone,
  formatIsoDate,
  localizedField,
  ratingTone,
  safeExternalUrl,
  stars,
  type TFn,
} from "@/views/usecases/shared";

export interface UsecaseCardProps {
  entry: UsecaseEntry;
  lang: string;
  t: TFn;
  /** True while a rating/discard/delete request for this card is in flight. */
  busy?: boolean;
  onRate: (entry: UsecaseEntry, rating: number) => void;
  onDiscard: (entry: UsecaseEntry) => void;
  onDelete: (entry: UsecaseEntry) => void;
  onBuildWorkflow?: (entry: UsecaseEntry) => void;
}

export function UsecaseCard({ entry, lang, t, busy = false, onRate, onDiscard, onDelete, onBuildWorkflow }: UsecaseCardProps) {
  const [hoverStar, setHoverStar] = useState<number | null>(null);

  const title = localizedField(entry, "name", lang) || entry.id;
  const quote = localizedField(entry, "quote", lang);
  const preview = quote || title;
  const tools = entry.tool_chain ?? [];
  const rating = clampRating(entry.rating);
  const activeStar = hoverStar ?? rating;
  const ratingOrigin = String(entry.rating_origin ?? "auto");
  const sourceHref = useMemo(() => safeExternalUrl(entry.source_url), [entry.source_url]);
  const sourceLabel = entry.source_type || entry.source_id || "—";
  const evidence = Number(entry.evidence_level ?? 0);

  return (
    <article
      className={cn(
        "select-text bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-[var(--radius-lg)]",
        "p-3 flex flex-col gap-2 min-w-0 shadow-[var(--shadow-xs)] transition-colors",
        "hover:border-[var(--border-strong)]",
        busy && "opacity-60 pointer-events-none",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">
          {sourceLabel}
        </span>
        <div
          className="flex items-center gap-1 shrink-0"
          title={`${t("view.usecase_catalog.card_rating_title", "Rating")}: ${stars(rating)} (${ratingOrigin})`}
        >
          <div className="flex items-center gap-0.5">
            {[1, 2, 3, 4, 5].map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => onRate(entry, value)}
                onMouseEnter={() => setHoverStar(value)}
                onMouseLeave={() => setHoverStar(null)}
                aria-label={`${t("view.usecase_catalog.card_rating_title", "Rating")} ${value}`}
                aria-pressed={rating >= value}
                className="cursor-pointer leading-none text-xs transition-colors"
              >
                <span
                  className={
                    value <= activeStar
                      ? "text-[var(--status-warning)]"
                      : "text-[var(--border-strong)]"
                  }
                >
                  {value <= activeStar ? "★" : "☆"}
                </span>
              </button>
            ))}
          </div>
          {ratingOrigin !== "auto" && (
            <Badge tone={ratingTone(rating)} className="text-xs px-1">
              {ratingOrigin}
            </Badge>
          )}
        </div>
      </div>

      <h3 className="text-sm font-semibold leading-snug text-[var(--text-primary)]">{title}</h3>

      <p className="text-xs leading-relaxed text-[var(--text-secondary)] line-clamp-5">{preview}</p>

      {tools.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tools.map((tool) => (
            <span
              key={tool}
              className="text-xs font-mono font-sans! px-1.5 py-0.5 rounded-[var(--radius-xs)] bg-[var(--surface-muted)] text-[var(--text-secondary)] border border-[var(--border-subtle)]"
            >
              {tool}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral">{entry.category || "—"}</Badge>
        <Badge tone={evidenceTone(evidence)}>B{evidence}</Badge>
        {entry.hitl_risk && <Badge tone="warning">HITL {entry.hitl_risk}</Badge>}
        {entry.source_date && (
          <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{formatIsoDate(entry.source_date)}</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 mt-auto pt-2 border-t border-[var(--border-subtle)]">
        <span className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">{entry.id}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="xs"
            variant="ghost"
            onClick={() => void onDiscard(entry)}
            title={t("view.usecase_catalog.card_discard", "Verwerfen")}
            aria-label={t("view.usecase_catalog.card_discard", "Verwerfen")}
            className="px-1.5 text-[var(--text-muted)] hover:text-[var(--status-warning)]"
          >
            <X className="w-3 h-3" />
          </Button>
          {onBuildWorkflow && (
            <Button
              size="xs"
              variant="secondary"
              onClick={() => onBuildWorkflow(entry)}
              data-testid={`uc-build-btn-${entry.id}`}
              title={t("view.usecase_catalog.card_build", "Workflow mit Uwe entwickeln")}
            >
              <Workflow className="w-3 h-3" />
              {t("view.usecase_catalog.card_build", "Workflow entwickeln")}
            </Button>
          )}
          <Button
            size="xs"
            variant="ghost"
            onClick={() => void onDelete(entry)}
            title="Eintrag löschen"
            aria-label="Eintrag löschen"
            className="px-1.5 text-[var(--text-muted)] hover:text-[var(--status-danger)]"
          >
            <Trash2 className="w-3 h-3" />
          </Button>
          {sourceHref ? (
            <a
              href={sourceHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-medium text-[var(--status-info)] hover:underline"
            >
              {t("view.usecase_catalog.card_source", "Quelle ↗")}
            </a>
          ) : (
            <span
              className="text-xs text-[var(--text-muted)] cursor-not-allowed"
              title="Keine sichere http(s)-Quelle"
            >
              {t("view.usecase_catalog.card_source", "Quelle ↗")}
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
