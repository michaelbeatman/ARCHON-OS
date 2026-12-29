import { useMemo, useState } from "react";
import { Copy } from "lucide-react";
import { Button, Chip, Hint, MarkdownView, Pane, Skeleton, Tabs } from "@/components/ui";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import { ErrorBanner } from "@/views/profiles/Feedback";
import { scorecardKpis } from "@/views/profiles/scorecard";
import type { TFn } from "@/views/profiles/shared";
import type { PersonalakteController } from "@/views/profiles/usePersonalakte";
import { STATUS_BADGES } from "@/views/operations/shared";

/** Reiter „Personalakte“: links Beurteilung und Anweisungen in einem Feld, rechts die Leistung. */
export function ProfilePersonalakteTab({ profileId, akte, t }: { profileId: string | null; akte: PersonalakteController; t: TFn }) {
  const [view, setView] = useState<"dossier" | "raw">("dossier");
  const [copied, setCopied] = useState(false);
  const blocks = useMemo(() => parseMarkdownBlocks(akte.draft), [akte.draft]);
  const sc = akte.scorecard;

  if (!profileId) return null;

  const copy = async () => {
    if (!(await akte.copyDraft())) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.75fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <section className="flex min-h-[320px] flex-col gap-2.5" aria-label="Beurteilung und Anweisungen">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[14px] font-semibold">Beurteilung und Anweisungen</h2>
          {akte.notFound ? <Chip tone="warn">Noch keine Akte</Chip> : null}
          <span className="ml-auto flex items-center gap-2">
            <Tabs
              aria-label={t("view.agent_profiles.pa_view_toggle", "Ansicht")}
              items={[
                { id: "dossier", label: "Dossier", title: "Lesen" },
                { id: "raw", label: "Raw", title: "Bearbeiten" },
              ]}
              value={view}
              onChange={setView}
            />
            <Button onClick={() => void copy()} disabled={!akte.draft}>
              <Copy className="h-4 w-4" />
              {copied ? "Kopiert" : t("ui.common.copy", "Kopieren")}
            </Button>
          </span>
        </div>
        {akte.error ? <ErrorBanner error={akte.error} t={t} title="Die Personalakte ging nicht" onDismiss={akte.clearError} /> : null}
        {akte.loading ? (
          <Skeleton className="h-40 w-full" />
        ) : view === "dossier" ? (
          <Pane className="min-h-0 flex-1 overflow-y-auto p-4 text-[13.5px] leading-relaxed select-text">
            {akte.draft.trim() ? <MarkdownView blocks={blocks} /> : "Noch kein Inhalt. Unter „Raw“ kannst du schreiben."}
          </Pane>
        ) : (
          <textarea
            value={akte.draft}
            disabled={akte.saving}
            onChange={(e) => akte.patchDraft(e.target.value)}
            spellCheck={false}
            aria-label="Personalakte bearbeiten"
            className="min-h-0 w-full flex-1 resize-none rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4 font-mono text-[12.5px] leading-relaxed outline-none focus:border-[var(--ds-text-primary)] disabled:opacity-60"
          />
        )}
        {akte.filePath ? (
          <p className="truncate text-xs text-[var(--ds-text-muted)]" title={akte.filePath}>
            Liegt in Obsidian unter {akte.filePath.replace(/\\/g, "/").split("/").slice(-3).join("/")}
          </p>
        ) : null}
      </section>

      <section className="min-h-0 space-y-4 lg:overflow-y-auto lg:pr-1" aria-label="Leistung">
        <h2 className="text-[14px] font-semibold">Leistung</h2>
        {akte.scorecardError ? <Hint tone="bad">Die Leistungswerte sind nicht erreichbar: {akte.scorecardError.message}</Hint> : null}
        {akte.scorecardLoading && !sc ? (
          <Skeleton className="h-28 w-full" />
        ) : (
          <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
            {scorecardKpis(sc, t).map((kpi) => (
              <Pane key={kpi.id} title={kpi.hint} className="px-3 py-2.5">
                <p className="truncate text-xs text-[var(--ds-text-muted)]">{kpi.label}</p>
                <p className={kpi.value ? "text-[15px] font-semibold" : "text-[13px] text-[var(--ds-text-muted)]"}>{kpi.value ?? "noch keine"}</p>
              </Pane>
            ))}
          </div>
        )}
        {sc?.recentTasks?.length ? (
          <div>
            <h3 className="pb-1 text-[13px] font-semibold">Letzte Aufgaben</h3>
            {sc.recentTasks.slice(0, 6).map((task, i) => (
              <div key={i} className="flex items-center gap-3 border-b border-[var(--ds-border)] py-2 text-[13.5px] last:border-b-0">
                <span className="min-w-0 flex-1 truncate">{task.title ?? "Ohne Titel"}</span>
                {task.status ? (
                  <Chip tone={task.status === "done" ? "ok" : task.status === "failed" ? "bad" : "neutral"}>
                    {STATUS_BADGES[task.status]?.fallback ?? task.status}
                  </Chip>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
        {sc?.projects?.length ? (
          <div>
            <h3 className="pb-1.5 text-[13px] font-semibold">Projekte</h3>
            <div className="flex flex-wrap gap-1.5">
              {sc.projects.map((project) => (
                <Chip key={project}>{project}</Chip>
              ))}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
