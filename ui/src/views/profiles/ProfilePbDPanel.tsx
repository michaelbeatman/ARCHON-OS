import { useEffect, useState } from "react";
import { GraduationCap, Plus } from "lucide-react";
import { Button, Chip, Hint, Input, TextLink } from "@/components/ui";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { ErrorBanner } from "@/views/profiles/Feedback";
import type { TFn } from "@/views/profiles/shared";
import { usePbD } from "@/views/profiles/usePbD";

/** „Vormachen“: Schritte aufzeichnen und als Skill speichern. */
export function ProfilePbDPanel({ profileId, t }: { profileId: string; t: TFn }) {
  const pbd = usePbD();
  const [title, setTitle] = useState("");
  const [targetUrl, setTargetUrl] = useState("");
  const [step, setStep] = useState("");
  const [slug, setSlug] = useState("");
  // Der Server zählt die Schritte nur. Den Wortlaut kennt deshalb nur diese Ansicht.
  const [steps, setSteps] = useState<string[]>([]);
  const counted = pbd.session?.stepsCount ?? 0;

  useEffect(() => {
    if (!pbd.isRecording) setSteps([]);
  }, [pbd.isRecording]);

  const add = () => {
    const text = step.trim();
    if (!text) return;
    void pbd.recordEvent(text).then((ok) => {
      if (!ok) return;
      setSteps((list) => [...list, text]);
      setStep("");
    });
  };

  return (
    <section className="space-y-3" aria-label="Vormachen">
      <div className="flex items-center gap-2">
        <h2 className="text-[14px] font-semibold">Vormachen</h2>
        {pbd.isRecording ? <Chip tone="bad" className="ml-auto">● Aufnahme läuft</Chip> : null}
      </div>
      {pbd.error ? <ErrorBanner error={pbd.error} t={t} title="Die Aufnahme ging nicht" onDismiss={pbd.clearError} /> : null}
      {!pbd.isRecording ? (
        <>
          <TaskField label="Was soll der Agent lernen?" htmlFor="pbd-title">
            <input
              id="pbd-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Zum Beispiel: Rechnung im Portal suchen"
              disabled={pbd.busy}
              className={FIELD_CLASS}
            />
          </TaskField>
          <TaskField label="Auf welcher Seite?" htmlFor="pbd-url">
            <input id="pbd-url" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} placeholder="https://… (optional)" disabled={pbd.busy} className={FIELD_CLASS} />
          </TaskField>
          <Button variant="primary" disabled={pbd.busy || !title.trim()} onClick={() => void pbd.start(title, targetUrl, profileId)}>
            <GraduationCap className="h-4 w-4" />
            Aufnahme starten
          </Button>
        </>
      ) : (
        <>
          {title ? <p className="text-[13.5px] font-medium">{title}</p> : null}
          <ol className="space-y-1.5">
            {steps.map((text, index) => (
              <li key={index} className="flex gap-2.5 rounded-[8px] bg-[var(--ds-bg-subtle)] px-3 py-2 text-[13.5px]">
                <span className="font-semibold">{counted - steps.length + index + 1}</span>
                <span className="min-w-0">{text}</span>
              </li>
            ))}
          </ol>
          {counted > steps.length ? (
            <p className="text-xs text-[var(--ds-text-muted)]">{counted} Schritte aufgezeichnet.</p>
          ) : null}
          <div className="flex gap-2">
            <div className="min-w-0 flex-1">
              <Input
                value={step}
                onChange={(e) => setStep(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") add();
                }}
                placeholder="Schritt oder Kommentar ergänzen"
                aria-label="Schritt oder Kommentar"
                disabled={pbd.busy}
              />
            </div>
            <Button size="icon" disabled={pbd.busy || !step.trim()} onClick={add} title="Hinzufügen" aria-label="Hinzufügen">
              <Plus className="h-4 w-4 shrink-0" />
            </Button>
          </div>
          <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="Name des Skills, zum Beispiel rechnung-suchen (optional)" aria-label="Name des Skills" disabled={pbd.busy} />
          <Button variant="primary" disabled={pbd.busy} onClick={() => void pbd.stopAndSynthesize(slug.trim() || undefined)}>
            <GraduationCap className="h-4 w-4" />
            Beenden und als Skill speichern
          </Button>
        </>
      )}
      {pbd.result ? (
        <Hint tone={pbd.result.executable ? "ok" : "neutral"}>
          <p className="font-semibold">
            {pbd.result.skillName ?? "Der Skill"} ist gespeichert{pbd.result.stepsCount ? `, ${pbd.result.stepsCount} Schritte` : ""}.
          </p>
          {!pbd.result.executable ? <p>Er ist eine Mitschrift. Selbst ausführen kann der Agent ihn erst, wenn die Bildschirmsteuerung angeschlossen ist.</p> : null}
          {[pbd.result.skillPath, pbd.result.scriptPath, pbd.result.tracePath].filter(Boolean).map((path) => (
            <p key={path} className="text-xs break-all opacity-80">{path}</p>
          ))}
          <TextLink onClick={pbd.clearResult}>{t("ui.common.close", "Schließen")}</TextLink>
        </Hint>
      ) : null}
    </section>
  );
}
