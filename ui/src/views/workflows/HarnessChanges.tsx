/** Änderungen eines Agenten-Programms ansehen und in den echten Ordner übernehmen. */

import { useState } from "react";
import { CircleCheck, FileDiff } from "lucide-react";
import { Button, Hint } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { longWhen, toMillis } from "@/lib/messageTime";
import { harnessApplyApi, harnessChangesApi, type HarnessChangesResponse } from "./contracts";
import { toWfError } from "./errors";

function DiffText({ text }: { text: string }) {
  return (
    <pre className="mt-1.5 max-h-72 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 font-mono text-[12px] leading-relaxed select-text">
      {text.split("\n").map((line, index) => (
        <span
          key={index}
          className={cn("block min-h-[1em]", line.startsWith("+") && "text-emerald-700 dark:text-emerald-300", line.startsWith("-") && "text-red-700 dark:text-red-300")}
        >
          {line}
        </span>
      ))}
    </pre>
  );
}

export function HarnessChanges({ runId, nodeId, onApplied }: { runId: string; nodeId: string; onApplied?: () => void }) {
  const [data, setData] = useState<HarnessChangesResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async () => setData(await apiFetch<HarnessChangesResponse>(harnessChangesApi(runId, nodeId)));
  const act = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (err) {
      setError(toWfError(err, fallback).message);
    } finally {
      setBusy(false);
    }
  };
  const show = () => void act(load, "Die Änderungen konnten nicht geladen werden.");
  const take = () =>
    void act(async () => {
      await apiFetch(harnessApplyApi(runId, nodeId), { method: "POST", body: { token: data?.token } });
      await load();
      onApplied?.();
    }, "Die Änderungen konnten nicht übernommen werden.");

  if (!data) {
    return (
      <div className="space-y-2 pb-3">
        <Button size="sm" variant="secondary" disabled={busy} onClick={show}>
          <FileDiff className="h-4 w-4" />
          {busy ? "Lade …" : "Änderungen ansehen"}
        </Button>
        {error ? <Hint tone="bad">{error}</Hint> : null}
      </div>
    );
  }
  const conflict = data.files.some((f) => f.conflict);
  return (
    <div className="space-y-3 pb-3">
      <p className="text-xs break-all text-[var(--ds-text-muted)]">Ordner: {data.folder}</p>
      {data.applied_at ? (
        <Hint tone="ok" icon={<CircleCheck />}>
          Übernommen {longWhen(toMillis(data.applied_at))}.
        </Hint>
      ) : null}
      {data.files.length === 0 ? <p className="text-[13px] text-[var(--ds-text-muted)]">Es wurde keine Datei geändert.</p> : null}
      <ul className="space-y-2.5">
        {data.files.map((file) => (
          <li key={file.path} className="text-[13px]">
            <span className="flex gap-2">
              <span className="min-w-0 flex-1 break-all">{file.path}</span>
              <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{file.conflict ? "inzwischen anders" : file.change}</span>
            </span>
            {file.diff ? <DiffText text={file.diff} /> : null}
            {file.cut ? <span className="text-xs text-[var(--ds-text-muted)]">Anzeige gekürzt. Alles steht in der Patch-Datei im Ergebnisordner.</span> : null}
          </li>
        ))}
      </ul>
      {conflict ? <Hint tone="warn">Im Ordner hat sich seit dem Lauf etwas geändert. Damit nichts verloren geht, lässt sich das Ergebnis nicht übernehmen. Starte den Auftrag neu.</Hint> : null}
      {error ? <Hint tone="bad">{error}</Hint> : null}
      {!data.applied_at && !conflict && data.files.length ? (
        <Button size="sm" variant="primary" disabled={busy} title="Die alten Fassungen werden vorher gesichert" onClick={take}>
          {busy ? "Übernehme …" : "Übernehmen"}
        </Button>
      ) : null}
    </div>
  );
}
