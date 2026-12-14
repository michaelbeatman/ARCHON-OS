/**
 * Banner & Bestätigungsbausteine der Operations-Übersicht.
 *
 * DS-3: Rendering über den zentralen Banner; hier bleiben die
 * org-spezifische Fehlerklassifikation (401/403/503 bewusst als
 * Warnung/Hinweis) und die zweistufige Reset-Bestätigung als Fach-Wrapper.
 */

import { Banner as DsBanner, Button, Card, CardContent, type BannerTone as DsBannerTone } from "@/components/ui";
import { errorHint, errorTitle, errorTone, type OrgError } from "./errors";
import type { TFn } from "./shared";

export type BannerTone = DsBannerTone;

export interface BannerProps {
  tone?: BannerTone;
  title?: string;
  description?: string;
  onDismiss?: () => void;
  /** Kompatibilität: central Banner nutzt festes Aria-Label „Hinweis schließen“. */
  dismissLabel?: string;
  className?: string;
}

/** Schlanke Statuszeile; Inhalt ist reiner Text (kein HTML). */
export function Banner({ tone = "info", title, description, onDismiss, className }: BannerProps) {
  return (
    <DsBanner tone={tone} title={title} description={description} onDismiss={onDismiss} className={className} />
  );
}

export interface ErrorBannerProps {
  error: OrgError | null | undefined;
  t: TFn;
  onDismiss?: () => void;
  className?: string;
}

/** Zeigt eine normalisierte `OrgError`-Instanz; Aborts werden verschluckt. */
export function ErrorBanner({ error, t, onDismiss, className }: ErrorBannerProps) {
  if (!error || error.kind === "abort") return null;
  const tone = errorTone(error);
  const hint = errorHint(error, t);
  return (
    <Banner
      tone={tone}
      title={errorTitle(error, t)}
      description={[error.message, hint].filter(Boolean).join(" — ") || undefined}
      onDismiss={onDismiss}
      className={className}
    />
  );
}

export interface GateBannerProps {
  t: TFn;
  className?: string;
}

/**
 * Erklärt, warum die Schreib-Buttons deaktiviert sind. Wird nur gerendert,
 * wenn ein 401/403/503 aufgetreten ist oder eine Schreibaktion scheiterte.
 */
export function GateBanner({ t, className }: GateBannerProps) {
  return (
    <Banner
      tone="info"
      title={t("ui.org.gate_title", "Lesezugriff aktiv")}
      description={t(
        "ui.org.gate_hint",
        "Speichern von Hierarchie, Budgets und Concurrency erfordert Admin-Rechte. Alle Daten bleiben sichtbar.",
      )}
      className={className}
    />
  );
}

export interface ConfirmResetProps {
  t: TFn;
  busy?: boolean;
  step: "idle" | "armed";
  onArm: () => void;
  onCancel: () => void;
  onConfirm: () => void;
  disabled?: boolean;
}

/**
 * Zwei-Stufen-Bestätigung für den Reset auf die 6 Standard-Teams.
 *
 * Stufe 1 armiert (`onArm`), Stufe 2 führt `onConfirm` aus. `DELETE
 * /api/operations/org-hierarchy` löscht `config/org_hierarchy.json` — ein
 * einzelner Klick wäre dafür zu billig.
 */
export function ConfirmReset({
  t,
  busy = false,
  step,
  onArm,
  onCancel,
  onConfirm,
  disabled = false,
}: ConfirmResetProps) {
  return (
    <Card className="border-[color-mix(in_srgb,var(--ds-warning)_40%,transparent)] bg-[var(--ds-warning-soft)]">
      <CardContent className="p-3 flex flex-col gap-2">
        <p className="text-xs font-semibold text-[var(--ds-warning)]">
          {step === "idle"
            ? t(
                "ui.org.reset_step1_title",
                "Reset auf die 6 Standard-Teams — Stufe 1 von 2",
              )
            : t(
                "ui.org.reset_step2_title",
                "Wirklich zurücksetzen? Stufe 2 von 2 — nicht rückgängig zu machen",
              )}
        </p>
        <p className="text-[11px] leading-snug text-[var(--ds-text-secondary)]">
          {step === "idle"
            ? t(
                "ui.org.reset_step1_hint",
                "Der Reset verwirft die gespeicherte Hierarchie (config/org_hierarchy.json) und baut das Standard-Organigramm neu auf.",
              )
            : t(
                "ui.org.reset_step2_hint",
                "Bitte bestätigen: alle manuell gezogenen Verbindungen und Positionen gehen verloren.",
              )}
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          {step === "idle" ? (
            <Button variant="secondary" size="sm" onClick={onArm} disabled={disabled || busy}>
              {t("ui.org.reset_arm", "Reset vorbereiten")}
            </Button>
          ) : (
            <Button variant="danger" size="sm" onClick={onConfirm} disabled={disabled || busy}>
              {busy
                ? t("ui.org.reset_running", "Setze zurück…")
                : t("ui.org.reset_confirm", "Ja, zurücksetzen")}
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {t("common.cancel", "Abbrechen")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
