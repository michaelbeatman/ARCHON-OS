/**
 * AvatarPickerDialog — native Hülle der Avatar-Bibliothek (Paket 6a).
 *
 * Die eigentliche Galerie-Logik (`AvatarLibraryContent`) lebt weiterhin in
 * DialogHost und portalt in die Host-Container `#avatar-color-filters` und
 * `#avatar-library-grid` dieser Komponente. Auswahl meldet
 * `archon:avatar-picked {url}` (Editoren hören darauf) UND schreibt wie
 * bisher in die Legacy-DOM-Felder `#prof-edit-avatar*`, falls vorhanden.
 * „Zufällig wählen" würfelt aus dem Metadaten-Pool (174 Built-ins).
 */
import { useCallback } from "react";
import { Dices, X } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

export function AvatarPickerDialog() {
  const { t } = useI18n();

  const dice = useCallback(async () => {
    try {
      const res = await fetch("/static/avatars/avatars_metadata.json");
      const rows = (await res.json().catch(() => [])) as Array<{ filename?: string }>;
      const pool = rows.map((r) => r.filename).filter((f): f is string => Boolean(f));
      const pick = pool[Math.floor(Math.random() * pool.length)];
      if (!pick) return;
      const url = `/static/avatars/${pick}`;
      window.dispatchEvent(new CustomEvent("archon:avatar-picked", { detail: { url } }));
      closeDialog();
    } catch {
      /* Pool nicht ladbar — Dialog bleibt offen */
    }
  }, []);

  return (
    <Modal
      open
      onClose={closeDialog}
      size="2xl"
      title={t("view.agent_profiles.avatar_bibliothek_174_portraets", "Avatar-Bibliothek (174 Porträts)")}
      subtitle={t("view.agent_profiles.klicke_auf_ein_portraet_um_es_fuer_das_akt", "Klicke auf ein Porträt, um es für das aktuelle Profil zu übernehmen:")}
      footer={
        <>
          <span className="mr-auto font-mono font-sans! text-xs text-[var(--text-muted)]">
            {t("view.agent_profiles.avatar_library_count", "174 Porträts verfügbar – farblich sortiert")}
          </span>
          <Button variant="secondary" size="sm" onClick={() => void dice()}>
            <Dices className="h-3.5 w-3.5" />
            {t("view.agent_profiles.zufaellig_waehlen", "🎲 Zufällig wählen")}
          </Button>
          <Button variant="secondary" size="sm" onClick={closeDialog}>
            {t("view.agent_profiles.schliessen", "Schließen")}
          </Button>
        </>
      }
    >
      <div className="flex h-full min-h-0 flex-col gap-3">
        <div id="avatar-color-filters" className="flex shrink-0 items-center gap-2 overflow-x-auto pb-1 text-xs font-mono font-sans!" />
        <div
          id="avatar-library-grid"
          className="grid min-h-0 flex-1 grid-cols-2 content-start gap-4 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--background)] p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"
        />
      </div>
    </Modal>
  );
}

export function CloseAvatarPickerButton() {
  return (
    <button
      type="button"
      onClick={closeDialog}
      className="cursor-pointer rounded-lg p-1.5 text-[var(--text-muted)] transition hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
      aria-label="Close"
    >
      <X className="h-4 w-4" />
    </button>
  );
}
