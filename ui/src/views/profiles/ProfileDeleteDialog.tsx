import { useState } from "react";
import type { AgentProfile } from "@/lib/api";
import { ConfirmDialog, ProtectedNotice } from "@/views/profiles/Feedback";
import {
  PROTECTED_PROFILE_IDS,
  displayName,
  isProtectedProfile,
  type TFn,
} from "@/views/profiles/shared";

export interface ProfileDeleteDialogProps {
  profile: AgentProfile | null;
  open: boolean;
  busy: boolean;
  t: TFn;
  onConfirm: (profileId: string) => void;
  onCancel: () => void;
}

/**
 * Zweistufige Loeschbestaetigung.
 *
 * Warum zwei Stufen: der Endpoint ist ein Rechte-Entzug. Selbst mit
 * bestaetigtem Willen antwortet der Server beim ersten Aufruf mit
 * `pending_owner_approval` — das Archivieren passiert erst nach der
 * Telegram-Freigabe. Der Dialog erklaert das VOR dem Klick, damit niemand
 * einen Fehler vermutet, wenn das Profil danach noch in der Liste steht.
 *
 * Geschuetzte System-Profile werden hier gesperrt, obwohl der Server sie
 * ebenfalls mit 400 abweist — besser vor dem Dialog als danach.
 */
export function ProfileDeleteDialog({
  profile,
  open,
  busy,
  t,
  onConfirm,
  onCancel,
}: ProfileDeleteDialogProps) {
  // Zweite Stufe ist nur fuer genau dieses Profil gueltig. Der Schluessel
  // setzt sie zurueck, sobald der Dialog zu ist oder ein anderes Profil
  // gewaehlt wird — kein setState waehrend des Renderns.
  const stageKey = open && profile ? profile.id : null;
  const [stagedFor, setStagedFor] = useState<string | null>(null);
  const secondStage = stageKey !== null && stagedFor === stageKey;

  if (!profile || !open) return null;

  const protectedProfile = isProtectedProfile(profile.id);
  const label = displayName(profile);

  if (protectedProfile) {
    return (
      <ConfirmDialog
        open={open}
        title={t("ui.agent_profiles.protected_title", "Geschütztes System-Profil")}
        description={t(
          "view.agent_profiles.delete_protected_body",
          "Dieses Profil gehört zum Grundgerüst und kann nicht gelöscht werden. Schütze stattdessen den Status: setze es auf „Inaktiv“.",
        )}
        warning={`Geschützt: ${PROTECTED_PROFILE_IDS.join(", ")}`}
        confirmLabel={t("ui.agent_profiles.save", "Speichern")}
        cancelLabel={t("view.agent_profiles.abbrechen", "Abbrechen")}
        onConfirm={onCancel}
        onCancel={onCancel}
      />
    );
  }

  return (
    <>
      <ConfirmDialog
        open={open && !secondStage}
        title={t("view.agent_profiles.delete_title", "Profil löschen")}
        description={t(
          "view.agent_profiles.delete_body",
          "„{name}“ wird aus dem Kader entfernt und als Archiv kopiert.",
          { name: label },
        )}
        warning={t(
          "view.agent_profiles.delete_gate_warning",
          "Achtung: Löschen ist ein Rechte-Entzug. Der Server legt ein Owner-Gate an — ohne Bestätigung per Telegram wird nichts entfernt.",
        )}
        confirmLabel={t("view.agent_profiles.delete_continue", "Weiter")}
        cancelLabel={t("view.agent_profiles.abbrechen", "Abbrechen")}
        onConfirm={() => setStagedFor(stageKey)}
        onCancel={onCancel}
      />

      <ConfirmDialog
        open={open && secondStage}
        title={t("view.agent_profiles.delete_title", "Profil löschen")}
        description={t(
          "view.agent_profiles.delete_final_body",
          "Letzte Bestätigung: „{name}“ ({id}) wird archiviert und aus der Profilliste entfernt.",
          { name: label, id: profile.id },
        )}
        warning={t(
          "view.agent_profiles.delete_final_warning",
          "Danach wird ein Owner-Gate erzeugt. Erst nach der Freigabe im Telegram-Chat verschwindet das Profil.",
        )}
        confirmLabel={t("ui.agent_profiles.delete", "Löschen")}
        cancelLabel={t("view.agent_profiles.abbrechen", "Abbrechen")}
        danger
        busy={busy}
        requireAcknowledge
        acknowledgeLabel={t(
          "view.agent_profiles.delete_ack",
          "Ich verstehe, dass die Löschung erst nach der Owner-Freigabe wirksam wird.",
        )}
        onConfirm={() => onConfirm(profile.id)}
        onCancel={() => {
          setStagedFor(null);
          onCancel();
        }}
      />
    </>
  );
}

/** Kompakter Schutz-Hinweis fuer den Editor (ohne Dialog). */
export function DeleteProtectedHint({ profileId, t }: { profileId: string; t: TFn }) {
  return <ProtectedNotice profileId={profileId} t={t} />;
}
