/** Uwes Antworten lesen: Frage, anklickbare Antworten und der fertige Ablauf. */

export interface UweQuestion {
  text: string;
  options: string[];
}

export const UWE_MARKER = "WORKFLOW_JSON:";

export function extractWorkflow(text: string): Record<string, unknown> | null {
  const idx = text.lastIndexOf(UWE_MARKER);
  if (idx < 0) return null;
  const raw = text.slice(idx + UWE_MARKER.length);
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** Zeilen mit Aufzählungszeichen werden zu Antworten zum Anklicken. */
export function parseQuestion(answer: string): UweQuestion {
  const marker = answer.indexOf(UWE_MARKER);
  const lines = (marker < 0 ? answer : answer.slice(0, marker)).split("\n");
  const options: string[] = [];
  const text: string[] = [];
  for (const line of lines) {
    const option = /^\s*(?:[-•*]|\d[.)])\s+(.+)$/.exec(line);
    if (option?.[1]) options.push(option[1].replace(/\*\*/g, "").trim());
    else text.push(line.replace(/^\s*FRAGE:\s*/i, "").replace(/\*\*/g, ""));
  }
  return { text: text.join("\n").replace(/```(?:json)?/g, "").trim(), options: options.slice(0, 5) };
}
