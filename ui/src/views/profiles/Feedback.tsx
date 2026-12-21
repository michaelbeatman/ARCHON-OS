import { useEffect, useState } from "react";
import { Lock, ShieldAlert } from "lucide-react";
import { Banner as DsBanner, Button, Modal, type BannerTone } from "@/components/ui";
import { cn } from "@/lib/cn";
import { errorHint, payloadTooLargeMessage, type ProfileError } from "@/views/profiles/errors";
import type { TFn } from "@/views/profiles/shared";

export type FeedbackTone = BannerTone;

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

/** DS-3: dünner Wrapper über dem zentralen Banner. */
export function Banner({ tone, title, message, hint, onDismiss, className, children }: BannerProps) {
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss} className={className}>
      {message && <p className="mt-0.5 font-mono text-[11px] leading-snug break-words opacity-90">{message}</p>}
      {hint && <p className="text-[10.5px] leading-snug opacity-80">{hint}</p>}
      {children}
    </DsBanner>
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

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("archon:approvals-changed"));
  }, [gate.gateId]);

  return (
    <Banner
      tone="info"
      title={t("ui.agent_profiles.gate_title", "Owner-Bestätigung erforderlich")}
      message={gate.message || defaultMessage}
      hint={t(
        "ui.agent_profiles.gate_reply_hint",
        "Bestätige direkt im Freigabe-Overlay oben rechts oder unter Autonomie & Freigaben.",
      )}
      onDismiss={onDismiss}
    >
      {gate.gateId && (
        <p className="mt-1 inline-flex items-center gap-1.5 rounded-[var(--ds-radius-sm)] bg-[var(--ds-bg-surface)] px-1.5 py-0.5 text-[10px] font-mono font-semibold text-[var(--ds-text-secondary)] border border-[var(--ds-border)]">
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
    <DsBanner
      tone="info"
      title={t("ui.agent_profiles.protected_title", "Geschütztes System-Profil")}
      description={t(
        "ui.agent_profiles.protected_body",
        "„{id}“ gehört zum Grundgerüst des Systems und kann nicht gelöscht werden.",
        { id: profileId },
      )}
    />
  );
}

/* ------------------------------------------------------------------ *
 * Bestaetigungsdialog (Fach-Wrapper auf dem zentralen Modal, DS-3)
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

  const blocked = busy || (requireAcknowledge && !acknowledged);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onCancel();
      }}
      size="sm"
      title={
        <span className="inline-flex items-start gap-2">
          <ShieldAlert
            className={cn(
              "mt-0.5 h-5 w-5 shrink-0",
              danger ? "text-[var(--ds-danger)]" : "text-[var(--ds-warning)]",
            )}
          />
          {title}
        </span>
      }
      footer={
        <>
          <Button size="sm" variant="secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button size="sm" variant={danger ? "danger" : "primary"} onClick={onConfirm} disabled={blocked}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-[11.5px] leading-snug text-[var(--ds-text-secondary)] select-text">{description}</p>
        {warning && (
          <p className="rounded-[var(--ds-radius-sm)] border border-[color-mix(in_srgb,var(--ds-warning)_40%,transparent)] bg-[var(--ds-warning-soft)] px-2 py-1.5 text-[10.5px] leading-snug text-[var(--ds-warning)] select-text">
            {warning}
          </p>
        )}
        {requireAcknowledge && (
          <label className="flex items-start gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[var(--ds-accent)] cursor-pointer"
            />
            <span className="text-[11px] leading-snug text-[var(--ds-text-secondary)]">
              {acknowledgeLabel ?? "Ich habe verstanden, dass dieser Schritt nicht rückgängig gemacht werden kann."}
            </span>
          </label>
        )}
      </div>
    </Modal>
  );
}
