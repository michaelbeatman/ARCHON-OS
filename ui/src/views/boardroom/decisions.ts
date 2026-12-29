/** Reine Helfer: wer stand wo, was wird daraus, was kostet es. */

export interface Stance {
  agentId: string;
  name: string;
  stance: "for" | "against" | "veto";
  why: string;
}

const YES = new Set(["KONSENS_ERREICHT", "CONSENSUS_REACHED", "ZUSTIMME", "AGREE", "EINVERSTANDEN"]);
const VETO = new Set(["POLICY_VIOLATION", "GUARDRAIL_BLOCKED", "POLICY_VERSTOSS", "REGELVERSTOSS"]);
const MARKERS = /\[?\b(KONSENS_ERREICHT|CONSENSUS_REACHED|DEBATTE_FORTSETZEN|KEIN KONSENS|NICHT EINVERSTANDEN|EINVERSTANDEN)\b\]?[.:!,]?/g;

/** Letzter Wortbeitrag je Name aus dem Protokoll „[Name (Rolle) - Runde N]:“. */
export function lastStatements(transcript: string): Map<string, string> {
  const found = new Map<string, string>();
  const head = /^\[([^\n\]]+?) \(([^\n]*)\) - Runde \d+\]:\s*$/gm;
  const hits = [...transcript.matchAll(head)];
  hits.forEach((hit, index) => {
    const from = (hit.index ?? 0) + hit[0].length;
    const body = transcript.slice(from, hits[index + 1]?.index ?? transcript.length);
    found.set(hit[1]!.trim(), body.split(/\n--- /)[0]!.trim());
  });
  return found;
}

export function firstSentence(text: string, max = 110): string {
  const plain = text.replace(MARKERS, " ").replace(/[#*_`>]+/g, " ").replace(/\s+/g, " ").trim();
  const sentence = /^.+?[.!?](?=\s|$)/.exec(plain)?.[0] ?? plain;
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}

export function stances(evidence: unknown, transcript: string, nameOf: (id: string) => string): Stance[] {
  if (!Array.isArray(evidence)) return [];
  const said = lastStatements(transcript);
  const byAgent = new Map<string, Stance>();
  for (const item of evidence as Array<{ agent_id?: unknown; marker?: unknown }>) {
    const agentId = typeof item?.agent_id === "string" ? item.agent_id : "";
    if (!agentId) continue;
    const marker = String(item.marker ?? "").toUpperCase();
    const name = nameOf(agentId);
    byAgent.set(agentId, { agentId, name, stance: VETO.has(marker) ? "veto" : YES.has(marker) ? "for" : "against", why: firstSentence(said.get(name) ?? "") });
  }
  return [...byAgent.values()];
}

export interface Seat {
  model: string;
}

/** Ein Beitrag je Platz und Runde, dazu die Synthese der Leitung. */
export function debateCostUsd(seats: ReadonlyArray<Seat>, chair: Seat, rounds: number, perCall: (model: string) => number | undefined): number | null {
  let total = 0;
  for (const seat of [chair, ...seats]) {
    const price = perCall(seat.model);
    if (price === undefined) return null;
    total += price * rounds;
  }
  total += (perCall(chair.model) ?? 0) * 2;
  return total;
}

export function costLabel(usd: number | null): string {
  if (usd === null) return "Kosten werden geschätzt …";
  if (usd <= 0) return "Kostet nichts (Gratis- oder lokale Modelle)";
  const eur = usd * 0.92;
  return eur < 0.01 ? "Kostet unter 0,01 €" : `Kostet etwa ${eur.toFixed(2).replace(".", ",")} €`;
}
