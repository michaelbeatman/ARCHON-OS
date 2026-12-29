/** Übergabe zwischen Agenten: steht im Chat als signiertes JSON hinter einer festen Kopfzeile. */
export interface Handover {
  task: string;
  from: string;
  to: string;
  doneWhen: string;
  raw: string;
}

const PREFIX = /^\s*STRUKTURIERTE ÜBERGABE[^\n]*\n/;

export function parseHandover(content: string): Handover | null {
  const head = content.match(PREFIX);
  if (!head) return null;
  try {
    const data = JSON.parse(content.slice(head[0].length)) as Record<string, unknown>;
    const text = (key: string) => (typeof data[key] === "string" ? (data[key] as string).trim() : "");
    const chain = Array.isArray(data.delegation_chain) ? data.delegation_chain.map(String) : [];
    return {
      task: text("auftrag") || text("titel") || text("title"),
      from: text("delegator") || chain[0] || "",
      to: text("ziel_agent") || text("assignee"),
      doneWhen: text("acceptance_criteria"),
      raw: JSON.stringify(data, null, 2),
    };
  } catch {
    return null;
  }
}
