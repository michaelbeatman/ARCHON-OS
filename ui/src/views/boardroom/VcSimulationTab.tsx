import { useState } from "react";
import { Play, Sparkles } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Fold, Hint, Pane } from "@/components/ui/Flat";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { VC_FACTORS, VC_SLIDES, vcPrompt, vcVerdict, type VcPitch } from "./vc";

const EMPTY: VcPitch = { name: "", oneLiner: "", icp: "", pricing: "", traction: "", ask: "" };
const FIELDS: ReadonlyArray<[keyof VcPitch, string]> = [
  ["icp", "Zielkunde"],
  ["pricing", "Preis"],
  ["traction", "Belege"],
  ["ask", "Kapital"],
];

export function VcSimulationTab({ onLaunchDebate }: { onLaunchDebate: (taskPrompt: string) => void }) {
  const [pitch, setPitch] = useState(EMPTY);
  const [scores, setScores] = useState<Record<string, number>>({});
  const [slides, setSlides] = useState<Record<number, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const rated = VC_FACTORS.filter((f) => scores[f.id]).length;
  const verdict = vcVerdict(scores);
  const present = VC_SLIDES.filter((_, i) => slides[i]).length;
  const described = Boolean(pitch.name.trim() || pitch.oneLiner.trim());
  const set = (key: keyof VcPitch) => (event: { target: { value: string } }) => setPitch((p) => ({ ...p, [key]: event.target.value }));

  const suggest = async () => {
    setBusy(true);
    setNote("");
    try {
      const data = await apiFetch<{ scores: Record<string, number>; model: string }>("/api/views/boardroom/vc-suggest", { method: "POST", body: { ...pitch, factors: VC_FACTORS }, timeoutMs: 90_000 });
      setScores((own) => ({ ...data.scores, ...own }));
      setNote(`Vorschlag von ${data.model}. Offene Punkte wurden ergänzt, deine Werte bleiben.`);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "Vorschlag hat nicht geklappt.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <Pane className="flex min-h-[320px] flex-col overflow-hidden">
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <TaskField label="Vorhaben" htmlFor="vc-name">
            <Input id="vc-name" value={pitch.name} onChange={set("name")} />
          </TaskField>
          <TaskField label="Ein Satz dazu" htmlFor="vc-line">
            <textarea id="vc-line" rows={2} value={pitch.oneLiner} onChange={set("oneLiner")} placeholder="Für wen löst du welches Problem?" className={FIELD_CLASS} />
          </TaskField>
          <div className="grid gap-3 sm:grid-cols-2">
            {FIELDS.map(([key, label]) => (
              <TaskField key={key} label={label} htmlFor={`vc-${key}`}>
                <Input id={`vc-${key}`} value={pitch[key]} onChange={set(key)} />
              </TaskField>
            ))}
          </div>
          <Fold label="Prüfliste für die Präsentation" hint={`${present} von ${VC_SLIDES.length}`}>
            <div className="pt-1">
              {VC_SLIDES.map((slide, i) => (
                <label key={slide} className="flex cursor-pointer items-center gap-2 py-1 text-[13px]">
                  <input type="checkbox" checked={Boolean(slides[i])} onChange={() => setSlides((p) => ({ ...p, [i]: !p[i] }))} />
                  {slide}
                </label>
              ))}
            </div>
          </Fold>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
          <Button variant="ghost" onClick={() => { setPitch(EMPTY); setScores({}); setSlides({}); setNote(""); }}>
            Leeren
          </Button>
          <span className="ml-auto">
            <Button variant="primary" disabled={!described} onClick={() => onLaunchDebate(vcPrompt(pitch, scores, slides))}>
              <Play className="h-4 w-4" /> Mit Investoren beraten
            </Button>
          </span>
        </div>
      </Pane>

      <Pane className="flex min-h-[360px] flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--ds-border)] px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold">{verdict ? `${verdict.total} von 55: ${verdict.label}` : `${rated} von ${VC_FACTORS.length} Punkten bewertet`}</p>
            <p className="text-xs text-[var(--ds-text-muted)]">{verdict ? "1 ist unbewiesen, 5 hart belegt" : "Eine Gesamtnote gibt es erst, wenn alles bewertet ist"}</p>
          </div>
          <Button variant="secondary" disabled={!described || busy || rated === VC_FACTORS.length} onClick={() => void suggest()} title="Ein Gratis- oder lokales Modell bewertet die offenen Punkte">
            <Sparkles className="h-4 w-4" /> {busy ? "Bewertet …" : "Vorschlagen lassen"}
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
          {note ? <Hint>{note}</Hint> : null}
          {VC_FACTORS.map((f) => (
            <div key={f.id} className="flex flex-wrap items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 text-[13px]">{f.label}</span>
              <span className="flex gap-1.5" role="group" aria-label={f.label}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={scores[f.id] === n}
                    onClick={() => setScores((p) => ({ ...p, [f.id]: p[f.id] === n ? 0 : n }))}
                    className={cn("h-7 w-8 cursor-pointer rounded-[var(--ds-radius-md)] text-xs font-semibold", scores[f.id] === n ? "bg-[var(--ds-text-primary)] text-[var(--ds-bg-surface)]" : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)]")}
                  >
                    {n}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </div>
      </Pane>
    </div>
  );
}
