/* M121: strict DAG-spec check + Mermaid export.
 *
 * Talks to the two read-only routes on the operations router:
 *   POST /api/operations/workflows/dag/validate  → { valid, errors[], counts }
 *   POST /api/operations/workflows/dag/mermaid   → { status, mermaid|null, … }
 *
 * The server is the single validator — no schema logic is mirrored here, so a
 * client can never disagree with `/dag/run` about what a valid spec is. The
 * `mermaid` field is `null` for invalid specs by contract; that is rendered as
 * "no diagram", never as an empty box.
 */

import { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api";
import { toWfError, type WfError } from "./errors";

export const DAG_VALIDATE_API = "/api/operations/workflows/dag/validate";
export const DAG_MERMAID_API = "/api/operations/workflows/dag/mermaid";

/** One RFC-6901 pointer diagnosis. `pointer` is `""` for a non-object root. */
export interface DagSpecIssue {
  pointer: string;
  code: string;
  message: string;
}

export interface DagSpecReport {
  status: string;
  valid: boolean;
  errors: DagSpecIssue[];
  node_count: number;
  edge_count: number;
}

export interface DagMermaidReport extends DagSpecReport {
  mermaid: string | null;
}

/** Normalises an unknown array of issues from the wire, dropping junk entries. */
function toIssues(raw: unknown): DagSpecIssue[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const row = item as Record<string, unknown>;
    if (typeof row.pointer !== "string" || typeof row.code !== "string") return [];
    return [{
      pointer: row.pointer,
      code: row.code,
      message: typeof row.message === "string" ? row.message : "",
    }];
  });
}

function toReport(raw: unknown): DagSpecReport {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    status: typeof row.status === "string" ? row.status : "invalid",
    valid: row.valid === true,
    errors: toIssues(row.errors),
    node_count: typeof row.node_count === "number" ? row.node_count : 0,
    edge_count: typeof row.edge_count === "number" ? row.edge_count : 0,
  };
}

export function useDagSpecTools() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<WfError | null>(null);
  const [report, setReport] = useState<DagMermaidReport | null>(null);

  const run = useCallback(async (spec: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<Record<string, unknown>>(DAG_MERMAID_API, {
        method: "POST",
        body: { spec },
      });
      const base = toReport(res);
      const mermaid = res && typeof res.mermaid === "string" ? res.mermaid : null;
      setReport({ ...base, mermaid });
      return { ...base, mermaid };
    } catch (err) {
      setError(toWfError(err, "Spec-Prüfung fehlgeschlagen."));
      setReport(null);
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  const clear = useCallback(() => {
    setReport(null);
    setError(null);
  }, []);

  return { busy, error, report, run, clear, setError };
}
