/**
 * Banner & Bestätigungsbausteine der Operations-Übersicht.
 *
 * `ErrorBanner` übersetzt die normalisierte `OrgError` in Titel/Hinweis/Farbe.
 * Berechtigungsfälle (401, 403, **503** aus `require_admin_or_503`) erscheinen
 * bewusst als Warnung bzw. Hinweis — nicht als roter Systemfehler.
 */

import React from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert, XCircle } from "lucide-react";
import { Button, Card, CardContent } from "@/components/ui";
import { cn } from "@/lib/cn";
import { errorHint, errorTitle, errorTone, type OrgError } from "./errors";
import type { TFn } from "./shared";

export type BannerTone = "info" | "success" | "warning" | "danger";

const TONE_CLASS: Record<BannerTone, string> = {
  info: "bg-[var(--status-info-bg)] border-[var(--status-info-border)] text-[var(--status-info)]",
  success:
    "bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success)]",
  warning:
    "bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning)]",
  danger:
    "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]",
};

const TONE_ICON: Record<BannerTone, React.ReactNode> = {
  info: <Info className="w-4 h-4 shrink-0" />,
  success: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 shrink-0" />,
  danger: <XCircle className="w-4 h-4 shrink-0" />,
};

export interface BannerProps {
  tone?: BannerTone;
  title?: string;
  description?: string;
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}

/** Schlanke Statuszeile; Inhalt ist reiner Text (kein HTML). */
export function Banner({
  tone = "info",
  title,
  description,
  onDismiss,
  dismissLabel,
  className,
}: BannerProps) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs",
        TONE_CLASS[tone],
        className,
      )}
    >
      {TONE_ICON[tone]}
      <div className="flex-1 min-w-0">
        {title && <p className="font-semibold leading-snug break-words">{title}</p>}
        {description && (
          <p className="mt-0.5 leading-snug break-words opacity-90">{description}</p>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          title={dismissLabel}
          aria-label={dismissLabel}
          className="shrink-0 rounded-[var(--radius-xs)] px-1 leading-none opacity-70 hover:opacity-100 cursor-pointer"
        >
          ✕
        </button>
      )}
    </div>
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
      dismissLabel={t("common.close", "Schließen")}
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
    <div
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs",
        TONE_CLASS.info,
        className,
      )}
    >
      <ShieldAlert className="w-4 h-4 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-semibold leading-snug">
          {t("ui.org.gate_title", "Lesezugriff aktiv")}
        </p>
        <p className="mt-0.5 leading-snug opacity-90">
          {t(
            "ui.org.gate_hint",
            "Speichern von Hierarchie, Budgets und Concurrency erfordert Admin-Rechte. Alle Daten bleiben sichtbar.",
          )}
        </p>
      </div>
    </div>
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
    <Card className="border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]">
      <CardContent className="p-3 flex flex-col gap-2">
        <p className="text-xs font-semibold text-[var(--status-warning)]">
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
        <p className="text-[11px] leading-snug text-[var(--text-secondary)]">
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
