/**
 * ProfilePbDPanel — Programming by Demonstration im BotScreen-Tab (Paket 5c).
 *
 * Start/Event/Status/Stop-and-Synthesize gegen die echten Recorder-Endpunkte.
 * Das Synthese-Ergebnis ist eine DEMO (`executable:false, demo_only:true`) —
 * es gibt bewusst keinen „Ausführen"-Button.
 */
import { useState } from "react";
import { Circle, Square } from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import { Banner, ErrorBanner } from "@/views/profiles/Feedback";
import type { TFn } from "@/views/profiles/shared";
import { usePbD } from "@/views/profiles/usePbD";

export function ProfilePbDPanel({ profileId, t }: { profileId: string | null; t: TFn }) {
  const pbd = usePbD();
  const [title, setTitle] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [commentary, setCommentary] = useState("");
  const [slug, setSlug] = useState("");

  const startDisabled = pbd.busy || pbd.isRecording || !title.trim();

  return (
    <section className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3" aria-label="PbD">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold text-[var(--text-primary)]">
          {t("view.agent_profiles.pbd_title", "PbD — Programming by Demonstration")}
        </span>
        {pbd.isRecording ? (
          <Badge tone="danger">
            <Circle className="mr-1 h-2 w-2 fill-current" />
            {t("view.agent_profiles.pbd_recording", "Aufnahme läuft")}
          </Badge>
        ) : (
          <Badge tone="neutral">{t("view.agent_profiles.pbd_idle", "Bereit")}</Badge>
        )}
        {pbd.session?.sessionId && <span className="font-mono text-[9.5px] text-[var(--text-muted)]">{pbd.session.sessionId}</span>}
        {typeof pbd.session?.stepsCount === "number" && (
          <Badge tone="neutral">
            {pbd.session.stepsCount} {t("view.agent_profiles.pbd_steps", "Schritte")}
          </Badge>
        )}
        <Button size="xs" variant="ghost" className="ml-auto" disabled={pbd.loading} onClick={() => void pbd.loadStatus()}>
          {t("ui.common.refresh_title", "Aktualisieren")}
        </Button>
      </div>

      {pbd.error && (
        <ErrorBanner error={pbd.error} t={t} title={t("view.agent_profiles.pbd_error", "PbD-Aktion fehlgeschlagen")} onDismiss={pbd.clearError} />
      )}
      {pbd.notice && <Banner tone="success" title={pbd.notice} onDismiss={pbd.clearNotice} />}

      {!pbd.isRecording ? (
        <div className="flex flex-wrap items-end gap-1.5">
          <label className="min-w-[180px] flex-1">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              {t("view.agent_profiles.pbd_session_title", "Titel")}
            </span>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("view.agent_profiles.pbd_title_ph", "z. B. Rechnung im Portal suchen")} disabled={pbd.busy} />
          </label>
          <label className="min-w-[160px] flex-1">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
              {t("view.agent_profiles.pbd_target_url", "Ziel-URL (optional)")}
            </span>
            <Input value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://…" disabled={pbd.busy} />
          </label>
          <Button
            size="sm"
            variant="primary"
            disabled={startDisabled}
            onClick={() => void pbd.start(title, targetUrl, profileId ?? "default")}
          >
            <Circle className="h-3 w-3 fill-current" />
            {t("view.agent_profiles.pbd_start", "Aufnahme starten")}
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex flex-wrap items-end gap-1.5">
            <label className="min-w-[200px] flex-1">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                {t("view.agent_profiles.pbd_comment", "Kommentar zum Schritt")}
              </span>
              <Input
                value={commentary}
                onChange={(e) => setCommentary(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && commentary.trim()) {
                    void pbd.recordEvent(commentary).then((ok) => {
                      if (ok) setCommentary("");
                    });
                  }
                }}
                placeholder={t("view.agent_profiles.pbd_comment_ph", "Was wurde gerade getan?")}
                disabled={pbd.busy}
              />
            </label>
            <Button
              size="sm"
              variant="secondary"
              disabled={pbd.busy || !commentary.trim()}
              onClick={() =>
                void pbd.recordEvent(commentary).then((ok) => {
                  if (ok) setCommentary("");
                })
              }
            >
              {t("view.agent_profiles.pbd_add_event", "Schritt aufzeichnen")}
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-1.5">
            <label className="min-w-[180px] flex-1">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                {t("view.agent_profiles.pbd_slug", "Skill-Slug (optional)")}
              </span>
              <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="z. B. rechnung-suchen" disabled={pbd.busy} />
            </label>
            <Button
              size="sm"
              variant="danger"
              disabled={pbd.busy}
              onClick={() => void pbd.stopAndSynthesize(slug.trim() || undefined)}
            >
              <Square className="h-3 w-3" />
              {t("view.agent_profiles.pbd_stop", "Stoppen & synthetisieren")}
            </Button>
          </div>
        </div>
      )}

      {pbd.result && (
        <div className="space-y-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2" role="status">
          <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--text-primary)]">
            {t("view.agent_profiles.pbd_result_title", "Demo-Skill synthetisiert")}
            <Badge tone="warning">{t("view.agent_profiles.pbd_demo_badge", "Demo — nicht ausführbar")}</Badge>
          </p>
          {pbd.result.skillPath && <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">SKILL.md: {pbd.result.skillPath}</p>}
          {pbd.result.scriptPath && <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">Script: {pbd.result.scriptPath}</p>}
          {pbd.result.tracePath && <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">Trace: {pbd.result.tracePath}</p>}
          {typeof pbd.result.stepsCount === "number" && (
            <p className="text-[10.5px] text-[var(--text-muted)]">
              {pbd.result.stepsCount} {t("view.agent_profiles.pbd_steps", "Schritte")} · executable: {String(pbd.result.executable)}
            </p>
          )}
          <button
            type="button"
            onClick={pbd.clearResult}
            className="cursor-pointer text-[10px] font-semibold text-[var(--text-muted)] underline hover:text-[var(--text-primary)]"
          >
            {t("ui.common.close", "Schließen")}
          </button>
        </div>
      )}
    </section>
  );
}
