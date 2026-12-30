/**
 * Entscheidungs-Panel im Aufgabenfenster: Typ, Status, Kurzfassung und der
 * Bericht-Reader ueber die Projekt-Bruecke (Legacy `#ops-detail-decision-section`).
 * Die Freigabe/Ablehnung selbst laeuft ueber den Fuss des Fensters.
 */

import { useState } from "react";
import { FileText } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { KANBAN_API } from "@/views/operations/shared";
import {
  decisionMeta,
  decisionStatusLabel,
  decisionSummary,
  isDecisionOpen,
  resolveReportPath,
} from "@/views/operations/TaskDetailModel";

export interface TaskDetailDecisionProps {
  taskId: string;
  decision: Record<string, unknown>;
}

export function TaskDetailDecision({ taskId, decision }: TaskDetailDecisionProps) {
  const [readerOpen, setReaderOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [content, setContent] = useState<string | null>(null);
  const [isHtml, setIsHtml] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = isDecisionOpen(decision);
  const status = decisionStatusLabel(decision.status);
  const meta = decisionMeta(decision);
  const reportPath = resolveReportPath(decision.dossier);

  const toggleReader = async () => {
    if (readerOpen) {
      setReaderOpen(false);
      return;
    }
    setReaderOpen(true);
    if (!reportPath) {
      setContent(null);
      setError("Kein Bericht hinterlegt.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const fd = await apiFetch<{ content?: string }>(
        `${KANBAN_API}/projects/${encodeURIComponent(taskId)}/file?path=${encodeURIComponent(reportPath.rel)}`,
        { timeoutMs: 12_000 },
      );
      setContent(String(fd?.content ?? ""));
      setIsHtml(reportPath.isHtml);
    } catch (err) {
      setContent(null);
      setError(err instanceof Error ? err.message : "Bericht nicht lesbar.");
    } finally {
      setLoading(false);
    }
  };

  const metaParts = [
    `Typ: ${meta.typeLabel}`,
    meta.refId ? `Ref: ${meta.refId}` : "",
    meta.decidedBy ? `Entschieden von: ${meta.decidedBy}` : "",
    meta.decidedAt,
  ].filter(Boolean);

  return (
    <section className="rounded-[12px] border border-[var(--ds-border)] px-4 py-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold">Entscheidung</h3>
        <Badge tone={open ? "warning" : status === "freigegeben" ? "success" : "neutral"} className="text-xs">
          {status}
        </Badge>
      </div>
      <p className="mb-2 text-xs text-[var(--ds-text-muted)]">{metaParts.join(" · ")}</p>
      <p className="mb-2.5 max-h-40 overflow-y-auto text-[13px] leading-relaxed whitespace-pre-wrap break-words">
        {decisionSummary(decision)}
      </p>
      <Button size="sm" onClick={() => void toggleReader()} aria-expanded={readerOpen}>
        <FileText className="h-3.5 w-3.5" />
        {readerOpen ? "Bericht schließen" : "Bericht lesen"}
      </Button>
      {readerOpen ? (
        <div className="mt-2.5">
          {loading ? (
            <p className="text-xs text-[var(--ds-text-muted)]">Lädt …</p>
          ) : error ? (
            <p className="text-xs text-[var(--ds-danger)]">{error}</p>
          ) : isHtml ? (
            <iframe
              sandbox=""
              title="Zwischenbericht"
              srcDoc={content ?? ""}
              className="h-80 w-full rounded-[10px] border border-[var(--ds-border)] bg-white"
            />
          ) : (
            <pre className="max-h-80 overflow-auto rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">
              {content || "(leer)"}
            </pre>
          )}
        </div>
      ) : null}
    </section>
  );
}
