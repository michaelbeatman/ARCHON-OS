import { Copy } from "lucide-react";
import { Button, Hint, Tabs } from "@/components/ui";
import { formatCount, type TFn } from "@/views/profiles/shared";
import { ConfirmDialog, ErrorBanner } from "@/views/profiles/Feedback";
import type { SoulController, SoulMode } from "@/views/profiles/useSoul";

/**
 * Reiter „SOUL“: verwendete Stufe wählen und den Text bearbeiten. Gespeichert wird über die Fußleiste.
 *
 * Die Stufe wirkt sofort. Verlangt der Server eine neue Prüfsumme (403
 * SOUL_PIN_REFRESH_REQUIRED), fragt der Dialog vorher nach.
 */
export function ProfileSoulTab({ profileId, soul, t }: { profileId: string | null; soul: SoulController; t: TFn }) {
  if (!profileId) return null;
  const meta = soul.meta;
  const size = (chars: number | undefined) => (chars ? ` ${formatCount(chars)}` : "");

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-[14px] font-semibold">Verwendete Stufe</h2>
        <Tabs<SoulMode>
          aria-label="Verwendete Stufe"
          items={[
            { id: "compact", label: "Standard", title: `Kurzfassung,${size(meta?.compactChars)} Zeichen` },
            { id: "pro", label: "Pro", title: `Ausführlich,${size(meta?.proChars)} Zeichen` },
            { id: "full", label: "Full", title: `Vollständig,${size(meta?.fullChars)} Zeichen` },
          ]}
          value={soul.mode}
          onChange={(next) => {
            if (next !== soul.mode && !soul.saving && !soul.loading) void soul.switchMode(next, false);
          }}
        />
        {meta ? (
          <span className="text-xs text-[var(--ds-text-muted)]">
            Standard{size(meta.compactChars)} · Pro{size(meta.proChars)} · Full{size(meta.fullChars)} Zeichen
          </span>
        ) : null}
        <span className="ml-auto">
          <Button disabled={soul.loading || !soul.draft} onClick={() => void soul.copyDraft()}>
            <Copy className="h-4 w-4" />
            {soul.notice === "Kopiert." ? "Kopiert" : t("ui.common.copy", "Kopieren")}
          </Button>
        </span>
      </div>

      {soul.error ? <ErrorBanner error={soul.error} t={t} title="Die SOUL wurde nicht geändert" onDismiss={soul.clearError} /> : null}
      {soul.pinStatus ? <Hint tone="warn">{soul.pinStatus}</Hint> : null}

      <textarea
        value={soul.draft}
        disabled={soul.loading || soul.saving}
        onChange={(e) => soul.patchDraft(e.target.value)}
        spellCheck={false}
        aria-label={t("view.agent_profiles.soul_editor", "SOUL bearbeiten")}
        placeholder={soul.loading ? "…" : ""}
        className="min-h-0 w-full flex-1 resize-none rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4 font-mono text-[12.5px] leading-relaxed outline-none select-text focus:border-[var(--ds-text-primary)] disabled:opacity-60"
      />
      <p className="truncate text-xs text-[var(--ds-text-muted)]" title={meta?.filePath}>
        Die Zeile „Grenzen“ ist Pflicht. Fehlt sie, speichert Archon nicht und lässt die Datei, wie sie war.
      </p>

      <ConfirmDialog
        open={soul.pinPending !== null}
        title="Stufe wirklich wechseln?"
        description="Mit der Stufe ändert sich die geprüfte Fassung der SOUL. Archon berechnet dafür die Prüfsumme nach der EU-KI-Verordnung neu. Ohne Bestätigung bleibt alles, wie es ist."
        warning="Der Wechsel wird im Prüfprotokoll festgehalten."
        confirmLabel="Stufe wechseln"
        cancelLabel={t("ui.common.cancel", "Abbrechen")}
        busy={soul.saving}
        onConfirm={() => void soul.confirmPin()}
        onCancel={soul.cancelPin}
      />
    </div>
  );
}
