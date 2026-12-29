import type { AexItem, AexManifestData, AexSafetySpec } from "./arcxTypes";

/** Pflicht-Zugänge, die noch fehlen. */
export function missingAccess(item: AexItem): boolean {
  return (item.credential_status ?? []).some((c) => c.required && !c.configured);
}

/** Fehlende Zugänge zuerst, danach nach Name. */
export function sortPlugins(items: ReadonlyArray<AexItem>): AexItem[] {
  const rank = (i: AexItem) => (i.manifest.enabled !== false && missingAccess(i) ? 0 : 1);
  return [...items].sort((a, b) => rank(a) - rank(b) || a.manifest.name.localeCompare(b.manifest.name));
}

const EFFECT: Record<AexSafetySpec["side_effects"], string> = {
  read_only: "Liest nur",
  write_reversible: "Schreibt, lässt sich zurücknehmen",
  write_irreversible: "Ändert Dinge unwiderruflich",
  physical_actuation: "Bewegt echte Geräte",
};

export type SafetyKind = "effect" | "ask" | "key" | "model" | "net" | "box";

/** Die Sicherheitsangaben des Manifests in Worten. */
export function safetyLines(mf: AexManifestData): Array<{ kind: SafetyKind; text: string }> {
  const s = mf.safety;
  const network = mf.adapter.network ?? "none";
  const lines: Array<{ kind: SafetyKind; text: string }> = [{ kind: "effect", text: EFFECT[s?.side_effects ?? "read_only"] }];
  if (s?.require_hitl) lines.push({ kind: "ask", text: "Fragt dich vorher" });
  if (s?.require_passkey) lines.push({ kind: "key", text: "Verlangt deinen Passkey" });
  if (s?.simulate_first) lines.push({ kind: "model", text: "Probiert zuerst in der Simulation" });
  lines.push({
    kind: "net",
    text: network === "none" ? "Kein Netzzugriff" : network === "local" ? "Nur dieser Rechner und sein Netz" : "Nur freigegebene Adressen",
  });
  lines.push({ kind: "box", text: mf.trust_tier === "host_verified" ? "Läuft direkt auf dem Rechner" : "Läuft abgeschottet" });
  return lines;
}

/** Überschriften mit `## ` trennen die Anleitung; gezeigt werden Einrichtung und Aktionen. */
export function guideExcerpt(markdown: string): string {
  const parts = markdown.split(/^(?=## )/m);
  const wanted = parts.filter((p) => /^## +(Einrichten|Einrichtung|Aktionen|Setup|Usage|Nutzung)/i.test(p));
  if (wanted.length) return wanted.join("\n").trim();
  const body = markdown.replace(/^# .*\n+/, "").trim();
  if (body.length <= 900) return body;
  const cut = body.lastIndexOf("\n\n", 900);
  return body.slice(0, cut > 200 ? cut : 900).trim();
}

/** Was die Anleitung selbst als „geht nicht“ nennt; ohne solchen Satz bleibt es leer. */
export function limitsFrom(markdown: string): string {
  const text = markdown.replace(/\n(?![\n#|\-*\d])/g, " ");
  const sentences = text.split(/(?<=[.!])\s+|\n+/);
  return sentences
    .filter((s) => /\b(kann|können|unterstützt)\b.*\b(nicht|keine[ns]?)\b/i.test(s) && !/^[#|\-*]/.test(s.trim()))
    .map((s) => s.replace(/[*`]/g, "").trim())
    .slice(0, 2)
    .join(" ");
}

/** Namen der Felder oder ihre Beschreibung, für „Geht raus“ und „Kommt zurück“. */
export function portText(ports: AexManifestData["inputs"]): string {
  const list = Object.entries(ports ?? {})
    .filter(([key]) => key !== "action")
    .map(([key, port]) => (port.description || key).split(/[.,:(]/)[0]!.trim());
  return list.slice(0, 4).join(", ") + (list.length > 4 ? " und mehr" : "");
}
