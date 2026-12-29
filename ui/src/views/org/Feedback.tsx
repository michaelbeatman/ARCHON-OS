/**
 * Hinweise der Operations-Übersicht.
 *
 * DS-3: Rendering über den zentralen Banner; hier bleiben die
 * org-spezifische Fehlerklassifikation (401/403/503 bewusst als
 * Warnung/Hinweis) als Fach-Wrapper.
 */

import { Banner as DsBanner, type BannerTone as DsBannerTone } from "@/components/ui";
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
