import React from "react";
import { AlertTriangle, CheckCircle2, Info, Lock } from "lucide-react";
import { cn } from "@/lib/cn";

export function NoticeBanner({
  tone = "info",
  title,
  children,
  onDismiss,
}: {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  children?: React.ReactNode;
  onDismiss?: () => void;
}) {
  const toneClass: Record<string, string> = {
    info: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]",
    success:
      "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
    warning:
      "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
    danger:
      "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
  };
  const Icon = tone === "success" ? CheckCircle2 : tone === "info" ? Info : AlertTriangle;

  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs leading-relaxed",
        toneClass[tone],
      )}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="break-words text-[var(--text-secondary)]">{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 cursor-pointer rounded-[var(--radius-xs)] px-1 text-[10px] font-mono text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
        >
          schließen
        </button>
      )}
    </div>
  );
}

/**
 * Rendered whenever a panel answers 401/403/503 — the admin gate in
 * `require_admin_or_503` fires 503, a viewer session fires 403.
 */
export function AdminGateHint({ status, message }: { status: number; message: string }) {
  const reason =
    status === 503
      ? "Für diesen Bereich ist eine Admin-Session erforderlich (der Server antwortet ohne Admin-Rechte mit 503)."
      : status === 403
        ? "Diese Session hat nur Viewer-Rechte. Schreibende Aktionen und geschützte Dateien sind gesperrt."
        : "Für diesen Bereich fehlt eine gültige Anmeldung (401).";

  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs">
      <div className="flex items-start gap-2">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-[var(--status-warning)]">
            Zugriff eingeschränkt (HTTP {status})
          </p>
          <p className="text-[var(--text-secondary)]">{reason}</p>
          <p className="break-words font-mono text-[10px] text-[var(--text-muted)]">{message}</p>
        </div>
      </div>
    </div>
  );
}
