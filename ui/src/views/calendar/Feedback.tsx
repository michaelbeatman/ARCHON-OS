/**
 * Benachrichtigungs- und Fehlerbausteine des Kalenders.
 *
 * Bewusst eigenstaendig statt aus `views/profiles/Feedback` importiert —
 * der Kalender braucht zusaetzlich die 503-Sonderbehandlung (Adminpflicht)
 * und den Loeschbestaetigungs-Schritt.
 */

import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { errorHint, errorTitle, errorTone, type CalendarError } from "./errors";

export type BannerTone = "info" | "success" | "warning" | "danger";

const TONE_CLASS: Record<BannerTone, string> = {
  info: "bg-[var(--status-info-bg)] border-[var(--status-info-border)] text-[var(--status-info)]",
  success: "bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success)]",
  warning: "bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning)]",
  danger: "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]",
};

const TONE_ICON: Record<BannerTone, ReactNode> = {
  info: <Info className="w-4 h-4 shrink-0" />,
  success: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 shrink-0" />,
  danger: <XCircle className="w-4 h-4 shrink-0" />,
};

export interface BannerProps {
  tone?: BannerTone;
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

export function Banner({ tone = "info", title, children, onDismiss, className }: BannerProps) {
  const { t } = useI18n();
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2.5 px-3 py-2.5 rounded-[var(--radius-md)] border text-xs",
        TONE_CLASS[tone],
        className,
      )}
    >
      <span className="mt-0.5">{TONE_ICON[tone]}</span>
      <div className="flex-1 min-w-0 space-y-0.5">
        {title && <div className="font-semibold">{title}</div>}
        {children && <div className="text-[var(--text-secondary)] break-words">{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t("common.close", "Schließen")}
          className="shrink-0 px-1 rounded-[var(--radius-xs)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          ✕
        </button>
      )}
    </div>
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
 * Zweite Stufe der Loeschbestaetigung.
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
    <div className="rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2.5 space-y-2">
      <div className="flex items-start gap-2 text-xs text-[var(--status-danger)]">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="font-semibold break-words">
            {t("view.calendar.confirm_delete_title", "Wirklich löschen?")}
          </div>
          <div className="text-[11px] text-[var(--text-secondary)] break-words">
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
