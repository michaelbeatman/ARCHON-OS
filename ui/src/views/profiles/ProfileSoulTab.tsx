/**
 * ProfileSoulTab — SOUL-Datei lesen/schreiben + Modus-Pills (Paket 5a).
 *
 * Fail-closed wie das Backend (Spec §3.1/§3.2): Save-Fehler werden je Code
 * angezeigt (422 Negative-Scope / 500 Pin-Refresh), niemals als Erfolg.
 * Der Modus-Wechsel läuft über `useSoul`: erst ohne Pin, bei 403
 * `SOUL_PIN_REFRESH_REQUIRED` öffnet der native Bestätigungsdialog
 * (`ConfirmDialog`) — kein `window.confirm`.
 */
import { Copy, Flame, Save, Zap } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatCount, type TFn } from "@/views/profiles/shared";
import { Banner, ConfirmDialog, ErrorBanner } from "@/views/profiles/Feedback";
import type { SoulController, SoulMode } from "@/views/profiles/useSoul";

const MODE_LABELS: Record<SoulMode, { label: string; icon: typeof Zap }> = {
  compact: { label: "Standard", icon: Zap },
  pro: { label: "Pro", icon: Zap },
  full: { label: "Full", icon: Flame },
};

export function SoulModePills({ soul, t }: { soul: SoulController; t: TFn }) {
  const modes: SoulMode[] = ["compact", "pro", "full"];
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
        {t("view.agent_profiles.soul_mode_per_profile", "SOUL-Modus (pro Profil)")}
      </span>
      {modes.map((m) => {
        const active = soul.mode === m;
        const Meta = MODE_LABELS[m];
        return (
          <button
            key={m}
            type="button"
            disabled={soul.saving || soul.loading || active}
            aria-pressed={active}
            onClick={() => void soul.switchMode(m, false)}
            className={cn(
              "inline-flex items-center gap-1 rounded-[var(--radius-md)] border px-2 py-1 text-[10.5px] font-semibold transition-colors",
              active
                ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                : "border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]",
              (soul.saving || soul.loading || active) && "cursor-not-allowed opacity-60",
            )}
          >
            <Meta.icon className="h-3 w-3" aria-hidden />
            {Meta.label}
          </button>
        );
      })}
      {soul.pinStatus && (
        <span className="text-[10px] font-mono text-[var(--text-muted)]" role="status">
          {soul.pinStatus}
        </span>
      )}

      <ConfirmDialog
        open={soul.pinPending !== null}
        title={t("view.agent_profiles.soul_pin_title", "PIN-Refresh erforderlich")}
        description={t(
          "view.agent_profiles.soul_pin_desc",
          "Dieser Moduswechsel erfordert einen Refresh des EU-AI-Act-SOUL-Pins (Guardrail-Review). Ohne Bestätigung bleibt der aktuelle Modus unverändert.",
        )}
        warning={t(
          "view.agent_profiles.soul_pin_warn",
          "Der Pin wird serverseitig neu berechnet und im Audit-Log protokolliert.",
        )}
        confirmLabel={t("view.agent_profiles.soul_pin_confirm", "Mit PIN-Refresh fortfahren")}
        cancelLabel={t("ui.common.cancel", "Abbrechen")}
        busy={soul.saving}
        onConfirm={() => void soul.confirmPin()}
        onCancel={soul.cancelPin}
      />
    </div>
  );
}

export function ProfileSoulTab({ profileId, soul, t }: { profileId: string | null; soul: SoulController; t: TFn }) {
  if (!profileId) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-[11px] text-[var(--text-muted)]">
        {t("view.agent_profiles.soul_no_profile", "Kein Profil ausgewählt — SOUL-Datei wird nicht geladen.")}
      </div>
    );
  }

  const meta = soul.meta;
  const saveDisabled = soul.saving || soul.loading || !soul.draft.trim();

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 p-3">
      <div className="flex flex-wrap items-center gap-1.5 pl-14">
        <Badge tone="accent">{t("view.agent_profiles.soul_mode_label", "Modus")}: {MODE_LABELS[soul.mode].label}</Badge>
        {meta && (
          <>
            <Badge tone="neutral">
              {formatCount(meta.chars)} {t("view.agent_profiles.soul_chars", "Zeichen")}
            </Badge>
            <Badge tone="neutral">Full {formatCount(meta.fullChars)}</Badge>
            <Badge tone="neutral">Pro {formatCount(meta.proChars)}</Badge>
            <Badge tone="neutral">Compact {formatCount(meta.compactChars)}</Badge>
          </>
        )}
      </div>
      {meta?.filePath && (
        <p className="truncate font-mono text-[10px] text-[var(--text-muted)]" title={meta.filePath}>
          {meta.filePath}
        </p>
      )}

      <SoulModePills soul={soul} t={t} />

      {soul.error && (
        <ErrorBanner
          error={soul.error}
          t={t}
          title={t("view.agent_profiles.soul_error", "SOUL-Aktion fehlgeschlagen")}
          onDismiss={soul.clearError}
        />
      )}
      {soul.notice && <Banner tone="success" title={soul.notice} onDismiss={soul.clearNotice} />}

      <textarea
        value={soul.draft}
        disabled={soul.loading || soul.saving}
        onChange={(e) => soul.patchDraft(e.target.value)}
        rows={16}
        spellCheck={false}
        aria-label={t("view.agent_profiles.soul_editor", "SOUL-Datei bearbeiten")}
        placeholder={soul.loading ? "…" : ""}
        className={cn(
          "min-h-0 w-full flex-1 resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)]",
          "p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-primary)] select-text",
          "focus:border-[var(--accent-primary)] focus:outline-none disabled:opacity-60",
        )}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="primary" disabled={saveDisabled} onClick={() => void soul.save()}>
          <Save className="h-3.5 w-3.5" />
          {soul.saving ? t("ui.agent_profiles.saving", "Speichere…") : t("view.agent_profiles.soul_save", "SOUL speichern")}
        </Button>
        <Button size="sm" variant="secondary" disabled={soul.loading || !soul.draft} onClick={() => void soul.copyDraft()}>
          <Copy className="h-3.5 w-3.5" />
          {t("ui.common.copy", "Kopieren")}
        </Button>
        <span className="text-[10px] text-[var(--text-muted)]">
          {t(
            "view.agent_profiles.soul_save_hint",
            "Save ist fail-closed: Negative-Scope-Zeile muss enthalten sein, danach wird der EU-AI-Act-Pin refreshed (mit Rollback bei Fehler).",
          )}
        </span>
      </div>
    </div>
  );
}
