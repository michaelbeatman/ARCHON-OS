/** Die elf Prüfpunkte und zehn Folien der Investorensicht. */

export const VC_FACTORS = [
  { id: "pain", label: "Wie groß ist der Schmerz?" },
  { id: "timing", label: "Marktgröße und Zeitpunkt" },
  { id: "moat", label: "Schutz vor Nachahmern" },
  { id: "gtm", label: "Weg zum Kunden" },
  { id: "unit_econ", label: "Kosten und Marge je Kunde" },
  { id: "wtp", label: "Zahlungsbereitschaft" },
  { id: "fit", label: "Passt das Team?" },
  { id: "tech", label: "Technische Machbarkeit" },
  { id: "risk", label: "Regeln und Abhängigkeiten" },
  { id: "scale", label: "Wachstum ohne viel Personal" },
  { id: "diff", label: "Abgrenzung zur Konkurrenz" },
] as const;

export const VC_SLIDES = [
  "Zweck in einem Satz",
  "Problem und heutiger Stand",
  "Lösung",
  "Warum jetzt",
  "Marktgröße",
  "Wettbewerb und Vorteil",
  "Produkt",
  "Geschäftsmodell und Preis",
  "Team",
  "Zahlen und Bedarf",
] as const;

export interface VcPitch {
  name: string;
  oneLiner: string;
  icp: string;
  pricing: string;
  traction: string;
  ask: string;
}

export function vcVerdict(scores: Record<string, number>): { total: number; label: string } | null {
  if (VC_FACTORS.some((f) => !scores[f.id])) return null;
  const total = VC_FACTORS.reduce((sum, f) => sum + scores[f.id]!, 0);
  return { total, label: total >= 44 ? "investierbar" : total >= 33 ? "nachschärfen" : "kein Investment" };
}

export function vcPrompt(pitch: VcPitch, scores: Record<string, number>, slides: Record<number, boolean>): string {
  const or = (v: string) => v.trim() || "—";
  const verdict = vcVerdict(scores);
  const weakest = VC_FACTORS.filter((f) => scores[f.id]).sort((a, b) => scores[a.id]! - scores[b.id]!).slice(0, 3);
  const missing = VC_SLIDES.filter((_, i) => !slides[i]);
  return [
    "[M148 KRITISCHE VC- & INVESTOR-SIMULATION]",
    `Vorhaben: ${pitch.name.trim() || "Unbenanntes Vorhaben"}`,
    `One-Liner: ${or(pitch.oneLiner)}`,
    `Zielkunde / ICP: ${or(pitch.icp)}`,
    `Geschäftsmodell & Pricing: ${or(pitch.pricing)}`,
    `Traktion / Belege: ${or(pitch.traction)}`,
    `Kapitalbedarf / Ask: ${or(pitch.ask)}`,
    "",
    verdict ? `11-Faktoren-Scorecard: ${verdict.total} / 55 (${verdict.label})` : "11-Faktoren-Scorecard: noch nicht vollständig bewertet",
    weakest.length ? "Schwächste Punkte:" : "",
    ...weakest.map((f) => `- ${f.label}: ${scores[f.id]}/5`),
    "",
    `Zehn-Folien-Prüfung: ${VC_SLIDES.length - missing.length} / ${VC_SLIDES.length} vorhanden`,
    missing.length ? `Fehlende Folien: ${missing.join(", ")}` : "Alle Folien vorhanden.",
    "",
    "AUFTRAG AN DAS INVESTOR-PANEL:",
    "1. Greife als kritischer Seed-/Series-A-Partner die schwächsten Punkte an (Zahlen, Belege, Gegenbeispiele).",
    "2. Prüfe die Lücken der Präsentation und formuliere die 5 härtesten Fragen.",
    "3. Gib am Ende ein klares Urteil (Invest / Conditional / Pass) mit 3 Meilensteinen für die nächsten 90 Tage.",
  ].join("\n");
}
