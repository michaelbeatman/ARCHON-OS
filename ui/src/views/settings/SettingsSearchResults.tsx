/* Suchergebnisse-Tab (P1f, 13.12.2026) — native Ablösung der generierten
 * Capture-Tab + settings_search.js-Rendering. Scoring/Quellen:
 * settingsSearchIndex.ts. Texte werden per React-Split hervorgehoben
 * (kein innerHTML), Sprung-Highlighting übernimmt das Modal.
 */

import type { ReactNode } from "react";
import { useI18n } from "@/lib/i18n";
import { TAB_META, type SearchMatch } from "./settingsSearchIndex";

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Hebt Suchwörter mit <mark> hervor (split-basiert, ohne HTML-Injektion). */
function highlighted(text: string, query: string): ReactNode {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const re = new RegExp(`(${words.map(escapeRegExp).join("|")})`, "gi");
  const parts = text.split(re);
  return parts.map((part, i) =>
    words.some((w) => part.toLowerCase() === w) ? (
      <mark key={i} className="rounded bg-[var(--ds-bg-subtle)] px-0.5 font-semibold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

export function SettingsSearchResultsTab({
  query,
  matches,
  onJump,
  onClear,
}: {
  query: string;
  matches: SearchMatch[];
  onJump: (tab: string, elementId: string) => void;
  onClear: () => void;
}) {
  const { t } = useI18n();
  const count = matches.length;
  return (
    <div id="settings-tab-search-results" className="space-y-3 pr-1">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-bold text-[var(--ds-text-primary)]">
          {t("settings.search.results_for", "Ergebnisse für „{query}“", { query })}
        </h4>
        <span
          className={`rounded-full px-2.5 py-0.5 font-mono font-sans! text-xs font-bold ${
            count > 0
              ? "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]"
              : "border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)]"
          }`}
        >
          {t("settings.search.count", "{count} Treffer", { count })}
        </span>
      </div>
      {count === 0 ? (
        <div className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--background)] p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--ds-bg-subtle)] text-xl text-[var(--ds-text-muted)]">🔍</div>
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-[var(--foreground)]">
              {t("settings.search.none_title", "Keine passenden Einstellungen gefunden")}
            </h4>
            <p className="mx-auto max-w-md text-xs text-[var(--ds-text-muted)]">
              {t(
                "settings.search.none_hint",
                "Für „{query}“ konnte kein Eintrag zugeordnet werden. Versuche Begriffe wie Sprache, Auth, Model, API oder Docker.",
                { query },
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClear}
            className="cursor-pointer rounded-xl bg-[var(--secondary)] px-4 py-2 font-mono font-sans! text-xs font-bold transition hover:bg-[var(--secondary)]/80"
          >
            {t("settings.search.reset", "Suche zurücksetzen")}
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          {matches.map(({ entry }) => {
            const meta = TAB_META[entry.tab] ?? { name: entry.tab.toUpperCase(), color: "text-[var(--ds-text-muted)]" };
            return (
              <div
                key={`${entry.tab}:${entry.elementId}:${entry.title}`}
                role="button"
                tabIndex={0}
                onClick={() => onJump(entry.tab, entry.elementId)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onJump(entry.tab, entry.elementId);
                }}
                className="group cursor-pointer space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-2xs transition-all hover:border-[var(--ds-border)] hover:bg-[var(--secondary)]/40"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`flex items-center gap-1 rounded bg-[var(--secondary)] px-2 py-0.5 font-mono font-sans! text-xs font-bold ${meta.color}`}>
                      {meta.name}
                    </span>
                    <span className="text-xs font-mono font-sans! text-[var(--ds-text-muted)]">› {highlighted(entry.section, query)}</span>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-mono font-sans! font-bold text-[var(--ds-text-secondary)] transition group-hover:translate-x-0.5 dark:text-[var(--ds-text-secondary)]">
                    <span>{t("settings.search.open", "Öffnen")}</span>
                    <span>→</span>
                  </span>
                </div>
                <div>
                  <h4 className="text-sm font-bold text-[var(--foreground)] group-hover:text-[var(--ds-text-secondary)] dark:group-hover:text-[var(--ds-text-secondary)]">
                    {highlighted(entry.title, query)}
                  </h4>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--ds-text-muted)]">
                    {highlighted(entry.description, query)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default SettingsSearchResultsTab;
