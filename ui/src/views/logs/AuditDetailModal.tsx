import { useState } from "react";
import { Check, Copy, ShieldCheck, X } from "lucide-react";
import type { AuditLogEntry } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Button, Card } from "@/components/ui";
import { formatAuditPayloadPretty } from "./shared";

interface AuditDetailModalProps {
  entry: AuditLogEntry;
  onClose: () => void;
}

export function AuditDetailModal({ entry, onClose }: AuditDetailModalProps) {
  const { t } = useI18n();
  const [copiedField, setCopiedField] = useState<"hash" | "payload" | null>(null);

  const copyValue = (field: "hash" | "payload", value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedField(field);
      window.setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 1200);
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <Card
        className="w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden shadow-[var(--shadow-lg)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-[var(--radius-sm)] bg-[var(--status-success-bg)] text-[var(--status-success)] flex items-center justify-center">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-mono font-bold text-[var(--text-primary)]">Audit Block #{entry.id}</h3>
              <p className="text-[11px] font-mono text-[var(--text-muted)]">
                {t("view.log_stream.audit_modal_proof", "Kryptografischer Revisionsnachweis (GoBD / ISO 27001)")}
              </p>
            </div>
          </div>
          <Button size="icon" variant="ghost" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto archon-scroll p-5 space-y-4 text-xs font-mono select-text">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-[var(--radius-md)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)]">
            <div>
              <span className="text-[10px] uppercase text-[var(--text-muted)] block">
                {t("view.log_stream.audit_modal_category", "Kategorie")}
              </span>
              <span className="font-bold text-[var(--text-primary)]">
                {(entry.category || "system").toUpperCase()}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-[var(--text-muted)] block">
                {t("view.log_stream.audit_modal_action", "Aktion")}
              </span>
              <span className="font-bold text-[var(--text-primary)] break-all">
                {entry.action || entry.event_type || "--"}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-[var(--text-muted)] block">
                {t("view.log_stream.audit_modal_initiator", "Initiator")}
              </span>
              <span className="font-bold text-[var(--status-info)]">{entry.agent_id || "--"}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-[var(--text-muted)] block">
                {t("view.log_stream.audit_modal_timestamp", "Zeitstempel")}
              </span>
              <span className="text-[var(--text-secondary)]">
                {entry.timestamp ? entry.timestamp.replace("T", " ").slice(0, 19) : "--"}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] font-bold uppercase text-[var(--text-muted)]">
              {t("view.log_stream.audit_modal_prev_hash", "Vorheriger Block-Hash")}
            </div>
            <div className="p-2.5 rounded-[var(--radius-md)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)] break-all">
              {entry.prev_hash || "GENESIS_HASH"}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase text-[var(--status-success)]">
                Signierter Block-Hash (SHA-256)
              </span>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => copyValue("hash", entry.hash || entry.current_hash || "")}
              >
                {copiedField === "hash" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                Kopieren
              </Button>
            </div>
            <div className="p-2.5 rounded-[var(--radius-md)] bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[11px] text-[var(--status-success)] font-bold break-all">
              {entry.hash || entry.current_hash || "--"}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase text-[var(--text-muted)]">
                {t("view.log_stream.audit_modal_payload", "Payload JSON")}
              </span>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => copyValue("payload", formatAuditPayloadPretty(entry))}
              >
                {copiedField === "payload" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                JSON kopieren
              </Button>
            </div>
            <pre className="p-3 rounded-[var(--radius-md)] bg-[var(--surface-canvas)] border border-[var(--border-subtle)] text-[11.5px] leading-relaxed text-[var(--text-primary)] overflow-x-auto max-h-56 whitespace-pre-wrap break-all archon-scroll">
              {formatAuditPayloadPretty(entry)}
            </pre>
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
          <span className="text-[11px] font-mono text-[var(--status-success)]">
            Revisionssicher &amp; unveränderbar
          </span>
          <Button size="sm" variant="secondary" onClick={onClose}>
            {t("view.log_stream.action_close", "Schließen")}
          </Button>
        </div>
      </Card>
    </div>
  );
}
