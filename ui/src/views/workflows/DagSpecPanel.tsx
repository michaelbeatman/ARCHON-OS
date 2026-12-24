/* M121: result panel for the strict DAG-spec check.
 *
 * Shows either the diagnostics (exact JSON pointer per row) or the generated
 * Mermaid source as copyable text. The Mermaid block is plain `<pre>` text —
 * no diagram renderer, no HTML injection: the string is displayed, not parsed.
 */

import { useState } from "react";
import { Check, Copy, TriangleAlert } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { Banner, StatusPill } from "./WorkflowsKit";
import type { DagSpecIssue, DagMermaidReport } from "./useDagSpecTools";

/** `""` is the root document — print it as `/` so the row is never blank. */
function pointerLabel(pointer: string): string {
  return pointer === "" ? "/" : pointer;
}

function IssueList({ issues }: { issues: DagSpecIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <ul className="space-y-1">
      {issues.map((issue, idx) => (
        <li
          key={`${issue.pointer}-${issue.code}-${idx}`}
          className="rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-1.5"
        >
          <div className="flex flex-wrap items-center gap-2">
            <code className="font-mono font-sans! text-xs font-semibold text-[var(--text-primary)]">
              {pointerLabel(issue.pointer)}
            </code>
            <Badge tone="danger">{issue.code}</Badge>
          </div>
          <p className="mt-0.5 text-xs leading-snug text-[var(--text-secondary)]">{issue.message}</p>
        </li>
      ))}
    </ul>
  );
}

export function DagSpecPanel({ report }: { report: DagMermaidReport }) {
  const [copied, setCopied] = useState(false);
  const mermaid = report.mermaid;

  const copy = async () => {
    if (!mermaid) return;
    try {
      await navigator.clipboard.writeText(mermaid);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-sans! text-[var(--text-muted)]">
        <StatusPill status={report.valid ? "completed" : "failed"} />
        <span>
          {report.node_count} Knoten · {report.edge_count} Kanten
        </span>
        {report.valid ? (
          <Badge tone="success">Spec gültig</Badge>
        ) : (
          <Badge tone="danger">
            {report.errors.length} {report.errors.length === 1 ? "Fehler" : "Fehler"}
          </Badge>
        )}
      </div>

      {!report.valid && (
        <Banner
          tone="danger"
          title="Spec abgelehnt"
          message="Jede Zeile nennt den exakten JSON-Pointer (RFC 6901). Der Endpunkt ist fail-closed: unbekannte Felder, falsche Typen, Zyklen und fehlende Kantenziele werden nicht korrigiert."
        />
      )}
      <IssueList issues={report.errors} />

      {report.valid && mermaid && (
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Mermaid (flowchart TD)
            </span>
            <Button variant="secondary" size="xs" onClick={() => void copy()}>
              {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              {copied ? "Kopiert" : "Kopieren"}
            </Button>
          </div>
          <pre className="max-h-72 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)] p-2.5 font-mono font-sans! text-xs leading-snug text-[var(--text-primary)]">
            {mermaid}
          </pre>
        </div>
      )}

      {report.valid && !mermaid && (
        <Banner
          tone="warning"
          title="Kein Diagramm geliefert"
          message="Der Server meldet die Spec als gültig, hat aber keinen Mermaid-Quelltext zurückgegeben."
        />
      )}

      {!report.valid && (
        <p className="flex items-start gap-2 text-xs leading-snug text-[var(--text-muted)]">
          <TriangleAlert className="mt-0.5 w-3.5 h-3.5 shrink-0" />
          Ein Diagramm wird für abgelehnte Specs bewusst nicht erzeugt — ein halbes Bild wäre irreführender als
          keines.
        </p>
      )}
    </div>
  );
}
