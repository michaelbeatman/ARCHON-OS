/**
 * ProfilePersonalakteTab — Personalakte (Dossier/Raw), Scorecard,
 * Operator-Notes (Paket 5a).
 *
 * Der Speichern-Schutz ist der Fix für den Live-Datenverlust (§1.6.1):
 * leere Akte wird lokal blockiert und erreicht das Backend nie.
 * `not_found` ist kein Fehler (Backend liefert Platzhalter-Markdown mit
 * Status 200) und wird als solcher angezeigt.
 */
import { useMemo, useState } from "react";
import { Copy, Save } from "lucide-react";
import { Badge, Button, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MarkdownView } from "@/views/research/MarkdownView";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import { Banner, ErrorBanner } from "@/views/profiles/Feedback";
import { formatCount, type TFn } from "@/views/profiles/shared";
import { usePersonalakte } from "@/views/profiles/usePersonalakte";

function fmtPct(v: number | undefined): string {
  return typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(1).replace(".", ",")} %` : "–";
}
function fmtNum(v: number | undefined): string {
  return typeof v === "number" && Number.isFinite(v) ? formatCount(v) : "–";
}
function fmtMoney(v: number | undefined): string {
  return typeof v === "number" && Number.isFinite(v) ? `${v.toFixed(4).replace(".", ",")} €` : "–";
}

export function ProfilePersonalakteTab({ profileId, t }: { profileId: string | null; t: TFn }) {
  const ctrl = usePersonalakte(profileId);
  const [view, setView] = useState<"dossier" | "raw">("dossier");
  const blocks = useMemo(() => parseMarkdownBlocks(ctrl.draft), [ctrl.draft]);

  if (!profileId) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-[11px] text-[var(--text-muted)]">
        {t("view.agent_profiles.pa_no_profile", "Kein Profil ausgewählt — Personalakte wird nicht geladen.")}
      </div>
    );
  }

  const sc = ctrl.scorecard;
  const kpis: Array<{ label: string; value: string }> = [
    { label: t("view.agent_profiles.sc_success", "Erfolgsquote"), value: fmtPct(sc?.successRate) },
    {
      label: t("view.agent_profiles.sc_tasks", "Tasks"),
      value: sc ? `${fmtNum(sc.completedTasks)} / ${fmtNum(sc.totalTasks)}` : "–",
    },
    { label: t("view.agent_profiles.sc_tokens", "Tokens gesamt"), value: fmtNum(sc?.totalTokens) },
    { label: t("view.agent_profiles.sc_cost", "Ø Kosten"), value: fmtMoney(sc?.avgCost) },
    { label: t("view.agent_profiles.sc_duration", "Ø Dauer (Min.)"), value: fmtNum(sc?.avgDurationMinutes) },
    { label: t("view.agent_profiles.sc_autonomy", "Autonomie"), value: fmtPct(sc?.autonomyRate) },
    { label: t("view.agent_profiles.sc_feedback", "Feedback-Rate"), value: fmtPct(sc?.feedbackRate) },
    { label: t("view.agent_profiles.sc_learnings", "Learnings"), value: fmtNum(sc?.learningsCount) },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto p-3">
      {/* Akte-Kopf */}
      <div className="flex flex-wrap items-center gap-1.5">
        {ctrl.notFound ? (
          <Badge tone="warning">{t("view.agent_profiles.pa_not_found", "Keine Akte vorhanden (Platzhalter)")}</Badge>
        ) : (
          <Badge tone="success">{t("view.agent_profiles.pa_loaded", "Akte geladen")}</Badge>
        )}
        {ctrl.filePath && (
          <span className="min-w-0 truncate font-mono text-[10px] text-[var(--text-muted)]" title={ctrl.filePath}>
            {ctrl.filePath}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1.5" role="group" aria-label={t("view.agent_profiles.pa_view_toggle", "Ansicht")}>
          {(["dossier", "raw"] as const).map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={cn(
                "cursor-pointer rounded-[var(--radius-md)] border px-2.5 py-1 text-[10.5px] font-semibold transition-colors",
                view === v
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]",
              )}
            >
              {v === "dossier" ? t("view.agent_profiles.pa_view_dossier", "Dossier") : t("view.agent_profiles.pa_view_raw", "Raw")}
            </button>
          ))}
        </span>
      </div>

      {ctrl.error && (
        <ErrorBanner
          error={ctrl.error}
          t={t}
          title={t("view.agent_profiles.pa_error", "Personalakte fehlgeschlagen")}
          onDismiss={ctrl.clearError}
        />
      )}
      {ctrl.notice && <Banner tone="success" title={ctrl.notice} onDismiss={ctrl.clearNotice} />}

      {ctrl.loading ? (
        <Skeleton className="h-40 w-full" />
      ) : view === "dossier" ? (
        <div className="min-h-0 flex-1 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
          {ctrl.draft.trim() ? (
            <MarkdownView blocks={blocks} />
          ) : (
            <p className="text-[11px] text-[var(--text-muted)]">{t("view.agent_profiles.pa_empty_hint", "Noch kein Inhalt — im Raw-Modus schreiben.")}</p>
          )}
        </div>
      ) : (
        <textarea
          value={ctrl.draft}
          disabled={ctrl.saving}
          onChange={(e) => ctrl.patchDraft(e.target.value)}
          rows={14}
          spellCheck={false}
          aria-label={t("view.agent_profiles.pa_editor", "Personalakte bearbeiten (Markdown)")}
          className="min-h-0 w-full flex-1 resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-primary)] select-text focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60"
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={ctrl.saving || ctrl.loading || !ctrl.draft.trim()}
          onClick={() => void ctrl.save()}
          title={t("view.agent_profiles.pa_save_hint", "Leere Akte wird blockiert (Schutz vor Datenverlust).")}
        >
          <Save className="h-3.5 w-3.5" />
          {ctrl.saving ? t("ui.agent_profiles.saving", "Speichere…") : t("view.agent_profiles.pa_save", "Personalakte speichern")}
        </Button>
        <Button size="sm" variant="secondary" disabled={ctrl.loading || !ctrl.draft} onClick={() => void ctrl.copyDraft()}>
          <Copy className="h-3.5 w-3.5" />
          {t("ui.common.copy", "Kopieren")}
        </Button>
        <span className="text-[10px] text-[var(--text-muted)]">
          {formatCount(ctrl.draft.length)} {t("view.agent_profiles.pa_chars", "Zeichen")}
        </span>
      </div>

      {/* Scorecard */}
      <section className="space-y-2" aria-label={t("view.agent_profiles.sc_title", "Scorecard")}>
        <h3 className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
          {t("view.agent_profiles.sc_title", "Scorecard")}
        </h3>
        {ctrl.scorecardError && (
          <ErrorBanner error={ctrl.scorecardError} t={t} title={t("view.agent_profiles.sc_error", "Scorecard nicht erreichbar")} />
        )}
        {ctrl.scorecardLoading && !sc ? (
          <Skeleton className="h-20 w-full" />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {kpis.map((kpi) => (
                <div key={kpi.label} className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1.5">
                  <p className="text-[9px] uppercase tracking-wide text-[var(--text-muted)]">{kpi.label}</p>
                  <p className="font-mono text-[12px] font-bold text-[var(--text-primary)]">{kpi.value}</p>
                </div>
              ))}
            </div>
            {!!sc?.projects?.length && (
              <div className="flex flex-wrap gap-1">
                {sc.projects.map((p) => (
                  <Badge key={p} tone="neutral">{p}</Badge>
                ))}
              </div>
            )}
            {!!sc?.recentTasks?.length && (
              <ul className="space-y-1">
                {sc.recentTasks.slice(0, 6).map((task, i) => (
                  <li key={i} className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] bg-[var(--surface-muted)] px-2 py-1 text-[10.5px]">
                    <span className="truncate text-[var(--text-secondary)]">{task.title ?? "—"}</span>
                    {task.status && <Badge tone="neutral">{task.status}</Badge>}
                  </li>
                ))}
              </ul>
            )}
            {!sc && !ctrl.scorecardLoading && !ctrl.scorecardError && (
              <EmptyState
                icon={<Save className="h-5 w-5" />}
                title={t("view.agent_profiles.sc_empty", "Keine Scorecard-Daten")}
                description={t("view.agent_profiles.sc_empty_hint", "Für dieses Profil liegen noch keine Leistungsdaten vor.")}
              />
            )}
          </>
        )}
      </section>

      {/* Operator-Notes */}
      <section className="space-y-1.5" aria-label={t("view.agent_profiles.notes_title", "Operator-Notizen")}>
        <h3 className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
          {t("view.agent_profiles.notes_title", "Operator-Notizen")}
        </h3>
        {ctrl.notesError && (
          <ErrorBanner error={ctrl.notesError} t={t} title={t("view.agent_profiles.notes_error", "Notizen fehlgeschlagen")} />
        )}
        {ctrl.notesNotice && <Banner tone="success" title={ctrl.notesNotice} />}
        <textarea
          value={ctrl.notesDraft}
          disabled={ctrl.notesSaving}
          onChange={(e) => ctrl.patchNotes(e.target.value)}
          rows={3}
          aria-label={t("view.agent_profiles.notes_label", "Operator-Notizen")}
          placeholder={t("view.agent_profiles.notes_ph", "Interne Beobachtungen zu diesem Profil …")}
          className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 text-[11px] leading-relaxed text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60"
        />
        <Button size="sm" variant="secondary" disabled={ctrl.notesSaving} onClick={() => void ctrl.saveNotes()}>
          <Save className="h-3.5 w-3.5" />
          {ctrl.notesSaving ? t("ui.agent_profiles.saving", "Speichere…") : t("view.agent_profiles.notes_save", "Notizen speichern")}
        </Button>
      </section>
    </div>
  );
}
