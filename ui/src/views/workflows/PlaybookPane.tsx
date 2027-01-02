/** Playbooks: feste Abläufe mit wenigen Angaben, laufen Schritt für Schritt. */

import { useCallback, useEffect, useState } from "react";
import { Play } from "lucide-react";
import { Button, Chip, Fold, Hint, Input, Pane, type Tone } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import { TaskField } from "@/views/operations/NewTaskParts";
import { toWfError } from "./errors";

const PLAYBOOKS_API = "/api/v1/playbooks";
const POLL_MS = 4000;

interface PlaybookStep {
  order?: number;
  title?: string;
  agent_id?: string;
  status?: string;
  output?: string;
}

export interface Playbook {
  id: string;
  title?: string;
  name?: string;
  category?: string;
  description?: string;
  variables?: string[];
  steps?: PlaybookStep[];
}

interface PlaybookRun {
  run_id: string;
  status?: string;
  steps?: PlaybookStep[];
}

export function usePlaybooks(active: boolean) {
  const [items, setItems] = useState<Playbook[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setItems((await apiFetch<{ playbooks?: Playbook[] }>(PLAYBOOKS_API)).playbooks ?? []);
    } catch (err) {
      setError(toWfError(err, "Playbooks konnten nicht geladen werden.").message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    if (active) void load();
  }, [active, load]);
  return { items, loading, error };
}

const STEP: Record<string, { tone: Tone; label: string }> = {
  queued: { tone: "neutral", label: "wartet" },
  running: { tone: "warn", label: "läuft" },
  completed: { tone: "ok", label: "fertig" },
  failed: { tone: "bad", label: "Fehler" },
};

const readable = (name: string) => {
  const text = name.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export function PlaybookPane({ playbook }: { playbook: Playbook }) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [run, setRun] = useState<PlaybookRun | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const active = run?.status === "queued" || run?.status === "running";
  const runId = run?.run_id;

  useEffect(() => {
    if (!active || !runId) return;
    return startVisiblePolling(() => {
      apiFetch<{ run?: PlaybookRun }>(`${PLAYBOOKS_API}/runs/${encodeURIComponent(runId)}`)
        .then((res) => res.run && setRun(res.run))
        .catch(() => setError("Der Stand konnte gerade nicht gelesen werden."));
    }, POLL_MS);
  }, [active, runId]);

  const start = async () => {
    setStarting(true);
    setError("");
    try {
      const res = await apiFetch<{ run?: PlaybookRun }>(`${PLAYBOOKS_API}/${encodeURIComponent(playbook.id)}/run`, { method: "POST", body: { variables: values } });
      setRun(res.run ?? null);
    } catch (err) {
      setError(toWfError(err, "Das Playbook konnte nicht gestartet werden.").message);
    } finally {
      setStarting(false);
    }
  };

  const steps = run?.steps ?? playbook.steps ?? [];
  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <h2 className="text-[17px] leading-snug font-semibold">{playbook.title || playbook.name || playbook.id}</h2>
        {playbook.description ? <p className="text-[13.5px] leading-relaxed text-[var(--ds-text-secondary)]">{playbook.description}</p> : null}
        {(playbook.variables ?? []).map((name) => (
          <TaskField key={name} label={readable(name)} htmlFor={`pb-${name}`}>
            <Input id={`pb-${name}`} value={values[name] ?? ""} disabled={active} onChange={(e) => setValues({ ...values, [name]: e.target.value })} />
          </TaskField>
        ))}
        {error ? <Hint tone="bad">{error}</Hint> : null}
        <ol className="divide-y divide-[var(--ds-border)]">
          {steps.map((step, index) => {
            const state = run ? STEP[step.status ?? "queued"] : undefined;
            return (
              <li key={index} className="py-2.5 text-[13px]">
                <div className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    {index + 1}. {step.title}
                  </span>
                  {state ? <Chip tone={state.tone}>{state.label}</Chip> : null}
                </div>
                {step.output ? (
                  <Fold label={step.status === "failed" ? "Meldung" : "Ergebnis"}>
                    <p className="max-h-72 overflow-y-auto text-[13px] leading-relaxed whitespace-pre-wrap select-text">{step.output}</p>
                  </Fold>
                ) : null}
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-[var(--ds-text-muted)]">Hält bei höchstens 1,00 € an.</p>
      </div>
      <div className="flex shrink-0 justify-end border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="primary" disabled={starting || active} onClick={() => void start()}>
          <Play className="h-4 w-4" />
          {starting ? "Starte …" : active ? "Läuft …" : "Starten"}
        </Button>
      </div>
    </Pane>
  );
}
