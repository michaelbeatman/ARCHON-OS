import { useMemo, useState } from "react";
import { AlertTriangle, CheckSquare, Play, RotateCcw, Square, TrendingUp } from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui";

const ELEVEN_FACTORS = [
  { id: "pain", label: "1. Problem-Schmerz (Must-Have vs. Nice-to-Have)" },
  { id: "timing", label: "2. Marktgröße & Why-Now-Timing" },
  { id: "moat", label: "3. Burggraben / Defensibility" },
  { id: "gtm", label: "4. Distribution & Kundenakquise (GTM)" },
  { id: "unit_econ", label: "5. Unit Economics (LTV / CAC / Marge)" },
  { id: "wtp", label: "6. Zahlungsbereitschaft & Pricing-Macht" },
  { id: "fit", label: "7. Founder-Market-Fit & Execution-Track-Record" },
  { id: "tech", label: "8. Technische Machbarkeit & Liefergeschwindigkeit" },
  { id: "risk", label: "9. Regulatorik, Compliance & Plattform-Abhängigkeit" },
  { id: "scale", label: "10. Skalierbarkeit ohne linearen Personalaufbau" },
  { id: "diff", label: "11. Differenzierung gegenüber Incumbents & Open-Source" },
] as const;

const SEQUOIA_SLIDES = [
  "1. Company Purpose (1 Satz)",
  "2. Problem (Schmerz & Status quo)",
  "3. Solution (Wertversprechen)",
  "4. Why Now (Markt-/Tech-Kipppunkt)",
  "5. Market Potential (TAM / SAM / SOM)",
  "6. Competition & Advantage",
  "7. Product (Demo / Architektur)",
  "8. Business Model & Pricing",
  "9. Team & Key Roles",
  "10. Financials & Ask (Runway / Meilensteine)",
] as const;

export interface VcSimulationTabProps {
  onLaunchDebate: (taskPrompt: string) => void;
}

export function VcSimulationTab({ onLaunchDebate }: VcSimulationTabProps) {
  const [startupName, setStartupName] = useState("");
  const [oneLiner, setOneLiner] = useState("");
  const [icp, setIcp] = useState("");
  const [modelPricing, setModelPricing] = useState("");
  const [traction, setTraction] = useState("");
  const [ask, setAsk] = useState("");

  const [scores, setScores] = useState<Record<string, number>>(() =>
    Object.fromEntries(ELEVEN_FACTORS.map((f) => [f.id, 3])),
  );
  const [checkedSlides, setCheckedSlides] = useState<Record<number, boolean>>({});

  const totalScore = useMemo(
    () => ELEVEN_FACTORS.reduce((acc, f) => acc + (scores[f.id] ?? 3), 0),
    [scores],
  );

  const verdict = useMemo(() => {
    if (totalScore >= 44) return { label: "Investierbar (Term-Sheet-Kandidat)", tone: "success" as const };
    if (totalScore >= 33) return { label: "Nachschärfen (Due-Diligence-Lücken)", tone: "warning" as const };
    return { label: "Kein Investment (Hohes Risiko)", tone: "danger" as const };
  }, [totalScore]);

  const redFlags = useMemo(() => {
    return [...ELEVEN_FACTORS]
      .sort((a, b) => (scores[a.id] ?? 3) - (scores[b.id] ?? 3))
      .slice(0, 3)
      .map((f) => `${f.label}: ${scores[f.id] ?? 3}/5`);
  }, [scores]);

  const completedSlides = useMemo(
    () => SEQUOIA_SLIDES.filter((_, idx) => checkedSlides[idx]).length,
    [checkedSlides],
  );

  const missingSlides = useMemo(
    () => SEQUOIA_SLIDES.filter((_, idx) => !checkedSlides[idx]),
    [checkedSlides],
  );

  const handleReset = () => {
    setScores(Object.fromEntries(ELEVEN_FACTORS.map((f) => [f.id, 3])));
    setCheckedSlides({});
  };

  const handleStartInvestorDebate = () => {
    const prompt = [
      `[M148 KRITISCHE VC- & INVESTOR-SIMULATION]`,
      `Vorhaben: ${startupName.trim() || "Unbenanntes Vorhaben"}`,
      `One-Liner: ${oneLiner.trim() || "—"}`,
      `Zielkunde / ICP: ${icp.trim() || "—"}`,
      `Geschäftsmodell & Pricing: ${modelPricing.trim() || "—"}`,
      `Traktion / Belege: ${traction.trim() || "—"}`,
      `Kapitalbedarf / Ask: ${ask.trim() || "—"}`,
      ``,
      `11-Faktoren-Scorecard: ${totalScore} / 55 (${verdict.label})`,
      `Top-3-Schwachstellen (Red Flags):`,
      ...redFlags.map((r) => `- ${r}`),
      ``,
      `Sequoia-10-Slide-Check: ${completedSlides} / 10 vorhanden`,
      missingSlides.length > 0 ? `Fehlende Slides: ${missingSlides.join(", ")}` : "Alle 10 Slides vorhanden.",
      ``,
      `AUFTRAG AN DAS INVESTOR-PANEL:`,
      `1. Greife als kritischer Seed-/Series-A-Partner die 3 Red Flags gnadenlos an (Zahlen, Belege, Gegenbeispiele).`,
      `2. Prüfe die Sequoia-Deck-Lücken und formuliere die 5 härtesten Partner-Meeting-Fragen.`,
      `3. Gib am Ende ein klares Urteil (Invest / Conditional / Pass) inkl. 3 konkreten Beweis-Meilensteinen für die nächsten 90 Tage.`,
    ].join("\n");
    onLaunchDebate(prompt);
  };

  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[410px_1fr]">
      {/* Linke Spalte: Pitch-Steckbrief & Sequoia 10-Slide-Check */}
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <Card className="flex flex-col gap-2.5 p-3.5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
            <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              <TrendingUp className="h-4 w-4 text-[var(--ds-accent)]" />
              VC- & Investor-Simulation (M148)
            </span>
            <Badge tone={verdict.tone}>{totalScore} / 55</Badge>
          </div>
          <p className="text-xs leading-snug text-[var(--text-muted)]">
            Bewertet Produkt- oder Geschäftsmodelle nach der 11-Faktoren-/55-Punkte-Scorecard, prüft die 10-Slide-Sequoia-Struktur und startet bei Bedarf eine kritische Investor-Debatte.
          </p>

          <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
            <span>Vorhaben / Produktname</span>
            <Input
              value={startupName}
              onChange={(e) => setStartupName(e.target.value)}
              placeholder="z. B. Archon OS Enterprise Packs"
              className="h-8 text-xs"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
            <span>One-Liner (Wertversprechen in 1 Satz)</span>
            <Input
              value={oneLiner}
              onChange={(e) => setOneLiner(e.target.value)}
              placeholder="Für wen lösen wir welches Problem wie?"
              className="h-8 text-xs"
            />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
              <span>Zielkunde / ICP</span>
              <Input value={icp} onChange={(e) => setIcp(e.target.value)} placeholder="z. B. DACH KMU / Dev-Teams" className="h-8 text-xs" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
              <span>Geschäftsmodell / Preis</span>
              <Input value={modelPricing} onChange={(e) => setModelPricing(e.target.value)} placeholder="z. B. 49 €/Seat/Monat" className="h-8 text-xs" />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
              <span>Traktion / Belege</span>
              <Input value={traction} onChange={(e) => setTraction(e.target.value)} placeholder="Piloten, LOIs, MRR…" className="h-8 text-xs" />
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
              <span>Kapitalbedarf / Ziel</span>
              <Input value={ask} onChange={(e) => setAsk(e.target.value)} placeholder="z. B. Bootstrapped / 250k €" className="h-8 text-xs" />
            </label>
          </div>

          <div className="mt-1 flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              className="flex-1"
              onClick={handleStartInvestorDebate}
              disabled={!startupName.trim() && !oneLiner.trim()}
            >
              <Play className="h-3.5 w-3.5" />
              Kritische Investor-Debatte starten
            </Button>
            <Button variant="ghost" size="sm" onClick={handleReset} title="Scorecard zurücksetzen">
              <RotateCcw className="h-3.5 w-3.5" />
            </Button>
          </div>
        </Card>

        {/* Sequoia 10-Slide Struktur-Review */}
        <Card className="flex flex-col gap-2 p-3.5">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              Sequoia 10-Slide-Review
            </span>
            <Badge tone={completedSlides >= 8 ? "success" : completedSlides >= 5 ? "warning" : "neutral"}>
              {completedSlides} / 10
            </Badge>
          </div>
          <div className="flex flex-col gap-1">
            {SEQUOIA_SLIDES.map((slide, idx) => {
              const checked = Boolean(checkedSlides[idx]);
              return (
                <button
                  key={slide}
                  type="button"
                  onClick={() => setCheckedSlides((prev) => ({ ...prev, [idx]: !prev[idx] }))}
                  className="flex items-center gap-2 rounded px-1.5 py-1 text-left text-xs hover:bg-[var(--surface-muted)] cursor-pointer"
                >
                  {checked ? (
                    <CheckSquare className="h-3.5 w-3.5 shrink-0 text-[var(--ds-success)]" />
                  ) : (
                    <Square className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  )}
                  <span className={checked ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"}>
                    {slide}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Rechte Spalte: 11-Faktoren / 55-Punkte Scorecard & Red-Flag-Analyse */}
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
        <Card className="flex flex-col gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">11-Faktoren-Ideen-Scorecard (max. 55 Punkte)</h3>
              <p className="text-xs text-[var(--text-muted)]">
                1 = unbewiesen / kritisch · 3 = plausibel · 5 = hart belegt & verteidigbar
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge tone={verdict.tone}>{verdict.label}</Badge>
              <span className="font-mono font-sans! text-base font-bold text-[var(--text-primary)]">{totalScore}/55</span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2">
            {ELEVEN_FACTORS.map((f) => {
              const val = scores[f.id] ?? 3;
              return (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-base)] px-3 py-2"
                >
                  <span className="text-xs font-medium text-[var(--text-primary)]">{f.label}</span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setScores((prev) => ({ ...prev, [f.id]: n }))}
                        className={`h-6 w-7 rounded text-xs font-mono font-sans! font-semibold transition cursor-pointer ${
                          val === n
                            ? "bg-[var(--ds-accent)] text-white"
                            : "border border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--ds-accent)]"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Red Flags Summary */}
          <div className="rounded-[var(--radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-xs">
            <div className="mb-1.5 flex items-center gap-1.5 font-bold text-[var(--ds-warning)]">
              <AlertTriangle className="h-4 w-4 text-[var(--ds-warning)]" />
              Automatisch erkannte Top-3-Angriffspunkte (Red Flags)
            </div>
            <ul className="list-disc space-y-0.5 pl-4 text-[var(--ds-warning)]">
              {redFlags.map((flag) => (
                <li key={flag}>{flag}</li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}
