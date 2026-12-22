import { apiFetch } from "@/lib/api/client";

export interface ExtractedWorkflowTemplate {
  id?: string;
  title: string;
  category: string;
  description: string;
  inputs: Array<Record<string, unknown>>;
  nodes: Array<Record<string, unknown>>;
  edges?: Array<Record<string, unknown>>;
}

function normalizeInputs(raw: unknown): Array<Record<string, unknown>> {
  if (Array.isArray(raw)) {
    return raw.filter((x): x is Record<string, unknown> => Boolean(x && typeof x === "object"));
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw as Record<string, unknown>).map(([key, val]) => {
      if (val && typeof val === "object") {
        return { key, ...(val as Record<string, unknown>) };
      }
      return { key, label: key, default: val ?? "" };
    });
  }
  return [];
}

function tryParseTemplateObject(rawJson: string): ExtractedWorkflowTemplate | null {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    const title = typeof obj.title === "string" ? obj.title.trim() : "";
    const nodes = Array.isArray(obj.nodes)
      ? obj.nodes.filter((n): n is Record<string, unknown> => Boolean(n && typeof n === "object"))
      : [];
    if (!title || nodes.length === 0) return null;
    const hasValidNode = nodes.some((n) => typeof n.id === "string" && (typeof n.prompt === "string" || typeof n.type === "string"));
    if (!hasValidNode) return null;
    return {
      id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : undefined,
      title,
      category: typeof obj.category === "string" && obj.category.trim() ? obj.category.trim() : "Eigene Workflows",
      description: typeof obj.description === "string" ? obj.description.trim() : "",
      inputs: normalizeInputs(obj.inputs),
      nodes,
      edges: Array.isArray(obj.edges) ? (obj.edges as Array<Record<string, unknown>>) : undefined,
    };
  } catch {
    return null;
  }
}

export function extractWorkflowTemplateFromText(text: unknown): ExtractedWorkflowTemplate | null {
  const raw = String(text ?? "").trim();
  if (!raw || !raw.includes('"nodes"')) return null;

  // 1) Fenced JSON-Blöcke prüfen (bevorzugt)
  const fenceRegex = /```(?:json)?\s*(\{[\s\S]*?\})\s*```/gi;
  let match: RegExpExecArray | null;
  while ((match = fenceRegex.exec(raw)) !== null) {
    const inner = match[1];
    if (!inner) continue;
    const tpl = tryParseTemplateObject(inner);
    if (tpl) return tpl;
  }

  // 2) Fallback: äußerster {...}-Block
  const first = raw.indexOf("{");
  const last = raw.lastIndexOf("}");
  if (first >= 0 && last > first) {
    return tryParseTemplateObject(raw.slice(first, last + 1));
  }
  return null;
}

export async function saveExtractedWorkflowTemplate(
  tpl: ExtractedWorkflowTemplate,
): Promise<{ status: string; template?: { id?: string; title?: string } }> {
  return apiFetch("/api/v2/workflows/templates", {
    method: "POST",
    body: JSON.stringify(tpl),
  });
}
