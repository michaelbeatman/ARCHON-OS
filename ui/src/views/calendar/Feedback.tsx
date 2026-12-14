/**
 * Benachrichtigungs- und Fehlerbausteine des Kalenders.
 *
 * DS-3: Rendering läuft über den zentralen Banner; hier bleiben nur die
 * kalenderspezifische Fehlerklassifikation (503-Adminpflicht) und die
 * Inline-Löschbestätigung (Stufe 2) als Fach-Wrapper.
 */

import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Banner as DsBanner, Button, type BannerTone as DsBannerTone } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { errorHint, errorTitle, errorTone, type CalendarError } from "./errors";

export type BannerTone = DsBannerTone;

export interface BannerProps {
  tone?: BannerTone;
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

export function Banner({ tone = "info", title, children, onDismiss, className }: BannerProps) {
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss} className={className}>
      {children}
    </DsBanner>
  );
}

export interface ErrorBannerProps {
  error: CalendarError;
  onDismiss?: () => void;
}

/**
 * Fehleranzeige mit Rollen-Tonalitaet: 503 (Adminpflicht) erscheint als
 * Hinweis, 403 als Info — beides sind keine Defekte, sondern Rechte.
 */
export function ErrorBanner({ error, onDismiss }: ErrorBannerProps) {
  const { t } = useI18n();
  const hint = errorHint(error, t);
  return (
    <Banner tone={errorTone(error)} title={errorTitle(error, t)} onDismiss={onDismiss}>
      <div>{error.message}</div>
      {hint && <div className="mt-1 text-[11px] opacity-90">{hint}</div>}
    </Banner>
  );
}

export interface ConfirmDeleteProps {
  /** Was geloescht wird, z. B. der Termintitel. */
  subject: string;
  /** Erklaerung, bei Serienterminen z. B. "Es wird nur dieses Vorkommen entfernt." */
  detail?: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Zweite Stufe der Loeschbestaetigung (Inline-Block, kein Modal).
 *
 * Stufe 1 ist der Loeschen-Knopf (oeffnet diesen Block), Stufe 2 die
 * bewusste Bestaetigung hier — dadurch ist ein Loeschen nie ein einzelner
 * Fehlklick, auch nicht per Tastatur.
 */
export function ConfirmDelete({
  subject,
  detail,
  confirmLabel,
  cancelLabel,
  busy,
  onConfirm,
  onCancel,
}: ConfirmDeleteProps) {
  const { t } = useI18n();
  return (
    <div className="rounded-[var(--ds-radius-md)] border border-[color-mix(in_srgb,var(--ds-danger)_40%,transparent)] bg-[var(--ds-danger-soft)] p-2.5 space-y-2">
      <div className="flex items-start gap-2 text-xs text-[var(--ds-danger)]">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="font-semibold break-words">
            {t("view.calendar.confirm_delete_title", "Wirklich löschen?")}
          </div>
          <div className="text-[11px] text-[var(--ds-text-secondary)] break-words">
            «{subject}»{detail ? ` · ${detail}` : ""}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="danger" size="xs" onClick={onConfirm} disabled={busy}>
          {busy ? t("common.loading", "Lädt...") : confirmLabel}
        </Button>
        <Button variant="ghost" size="xs" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
      </div>
    </div>
  );
}
