import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui";
import { errorHint, payloadTooLargeMessage, type ProfileError } from "@/views/profiles/errors";
import type { TFn } from "@/views/profiles/shared";

export type FeedbackTone = "success" | "danger" | "info" | "warning";

export interface BannerProps {
  tone: FeedbackTone;
  title: string;
  /** Monospace, damit API-Text kopierbar bleibt (`select-text`). */
  message?: string | null;
  hint?: string | null;
  onDismiss?: () => void;
  className?: string;
  children?: React.ReactNode;
}

const TONES: Record<FeedbackTone, { box: string; icon: React.ReactNode }> = {
  success: {
    box: "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
    icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  },
  danger: {
    box: "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
    icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
  },
  warning: {
    box: "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
    icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
  },
  info: {
    box: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]",
    icon: <Info className="w-4 h-4 shrink-0" />,
  },
};

export function Banner({ tone, title, message, hint, onDismiss, className, children }: BannerProps) {
  const style = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 select-text",
        style.box,
        className,
      )}
    >
      {style.icon}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[11.5px] font-semibold leading-tight">{title}</p>
        {message && <p className="text-[11px] font-mono leading-snug break-words opacity-90">{message}</p>}
        {hint && <p className="text-[10.5px] leading-snug opacity-80">{hint}</p>}
        {children}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 -mt-0.5 -mr-1 px-1.5 py-0.5 rounded-[var(--radius-xs)] text-[10px] font-semibold opacity-70 hover:opacity-100 cursor-pointer"
          aria-label={title}
        >
          ✕
        </button>
      )}
    </div>
  );
}

/**
 * Einheitliche Fehleranzeige. Die Eskalationsstufe haengt an der Fehlerart:
 * 503/403/413 sind erwartbare Betriebszustaende (warning/info), alles andere
 * ist ein echter Fehler (danger).
 */
export function ErrorBanner({
  error,
  t,
  title,
  onDismiss,
  className,
}: {
  error: ProfileError | null;
  t: TFn;
  title?: string;
  onDismiss?: () => void;
  className?: string;
}) {
  if (!error || error.kind === "abort") return null;

  const tone: FeedbackTone =
    error.kind === "session" || error.kind === "too_large" || error.kind === "protected"
      ? "warning"
      : error.kind === "forbidden"
        ? "info"
        : "danger";

  const heading =
    title ??
    (error.status
      ? t("ui.agent_profiles.err_with_status", "Fehler (HTTP {status})", { status: error.status })
      : t("ui.agent_profiles.label_error", "Fehler"));

  const message = error.kind === "too_large" ? payloadTooLargeMessage(error.maxBytes) : error.message;

  return (
    <Banner
      tone={tone}
      title={heading}
      message={message}
      hint={errorHint(error.kind, t)}
      onDismiss={onDismiss}
      className={className}
    />
  );
}

/* ------------------------------------------------------------------ *
 * Permission-Gate
 *
 * Anlegen mit neuen Tools und Loeschen sind Rechte-Eingriffe: der Server
 * antwortet dann NICHT mit einem Fehler, sondern mit HTTP 200 und
 * `status: "pending_owner_approval"` plus `gate_id`. Das ist kein Absturz —
 * es ist der Normalfall und muss als klarer Handlungsauftrag erscheinen.
 * ------------------------------------------------------------------ */

export interface GateNotice {
  gateId?: string;
  message?: string;
  /** `tools` = Rechte-Erweiterung beim Speichern, `delete` = Profil-Loeschung. */
  kind: "tools" | "delete";
}

export function GateBanner({
  gate,
  t,
  onDismiss,
}: {
  gate: GateNotice;
  t: TFn;
  onDismiss?: () => void;
}) {
  const defaultMessage =
    gate.kind === "delete"
      ? t(
          "ui.agent_profiles.gate_delete_message",
          "Das Löschen ist ein Rechte-Entzug und wartet auf deine Bestätigung.",
        )
      : t(
          "ui.agent_profiles.gate_tools_message",
          "Neue Tools sind eine Rechte-Erweiterung und warten auf deine Bestätigung.",
        );

  return (
    <Banner
      tone="info"
      title={t("ui.agent_profiles.gate_title", "Owner-Bestätigung erforderlich")}
      message={gate.message || defaultMessage}
      hint={t(
        "ui.agent_profiles.gate_reply_hint",
        "Antworte im Telegram-Chat: 'Erlauben {gate}' oder 'Verbieten {gate}'.",
        { gate: gate.gateId || "—" },
      )}
      onDismiss={onDismiss}
    >
      {gate.gateId && (
        <p className="mt-1 inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] bg-[var(--surface-card)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--text-secondary)] border border-[var(--border-subtle)]">
          <Lock className="w-2.5 h-2.5" />
          gate_id: {gate.gateId}
        </p>
      )}
    </Banner>
  );
}

/** Kompakter Hinweis fuer geschuetzte System-Profile (statt Loeschbutton). */
export function ProtectedNotice({ profileId, t }: { profileId: string; t: TFn }) {
  return (
    <div className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-muted)] px-3 py-2">
      <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--status-info)]" />
      <div className="min-w-0">
        <p className="text-[11.5px] font-semibold text-[var(--text-primary)]">
          {t("ui.agent_profiles.protected_title", "Geschütztes System-Profil")}
        </p>
        <p className="text-[10.5px] leading-snug text-[var(--text-muted)] select-text">
          {t(
            "ui.agent_profiles.protected_body",
            "„{id}“ gehört zum Grundgerüst des Systems und kann nicht gelöscht werden.",
            { id: profileId },
          )}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Bestaetigungsdialog
 * ------------------------------------------------------------------ */

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  /** Zusaetzlicher Warntext (z. B. Gate-Hinweis). */
  warning?: string;
  confirmLabel: string;
  cancelLabel: string;
  busy?: boolean;
  danger?: boolean;
  /** Erzwingt eine bewusste Checkbox-Bestaetigung vor dem Ausfuehren. */
  requireAcknowledge?: boolean;
  acknowledgeLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  warning,
  confirmLabel,
  cancelLabel,
  busy = false,
  danger = false,
  requireAcknowledge = false,
  acknowledgeLabel,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const [acknowledged, setAcknowledged] = useState(false);

  // Kontrollierter Reset: beim Schliessen (und beim erneuten Oeffnen) muss
  // die Bestaetigung wieder weg sein, sonst waere der zweite Klick gratis.
  useEffect(() => {
    if (!open) setAcknowledged(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const blocked = busy || (requireAcknowledge && !acknowledged);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--surface-canvas)]/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] shadow-[var(--shadow-lg)] p-4 space-y-3"
      >
        <div className="flex items-start gap-2">
          <ShieldAlert
            className={cn(
              "w-5 h-5 shrink-0 mt-0.5",
              danger ? "text-[var(--status-danger)]" : "text-[var(--status-warning)]",
            )}
          />
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--text-primary)]">{title}</h2>
            <p className="mt-1 text-[11.5px] leading-snug text-[var(--text-secondary)] select-text">
              {description}
            </p>
            {warning && (
              <p className="mt-2 rounded-[var(--radius-sm)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-1.5 text-[10.5px] leading-snug text-[var(--status-warning)] select-text">
                {warning}
              </p>
            )}
          </div>
        </div>

        {requireAcknowledge && (
          <label className="flex items-start gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-0.5 w-3.5 h-3.5 accent-[var(--accent-primary)] cursor-pointer"
            />
            <span className="text-[11px] leading-snug text-[var(--text-secondary)]">
              {acknowledgeLabel ?? "Ich habe verstanden, dass dieser Schritt nicht rückgängig gemacht werden kann."}
            </span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button size="sm" variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            size="sm"
            variant={danger ? "danger" : "primary"}
            onClick={onConfirm}
            disabled={blocked}
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
