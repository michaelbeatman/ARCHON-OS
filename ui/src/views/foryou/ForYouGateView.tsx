import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check } from "lucide-react";
import { Button } from "@/components/ui";
import {
  decideForYou,
  exportVoice,
  fetchForYouGate,
  prepareRecording,
  saveUploadMeta,
  type ForYouGate,
  type UploadMeta,
} from "@/lib/api/forYou";
import { decisionProof } from "@/lib/api/decisionProof";
import { cn } from "@/lib/cn";
import { WorkflowScriptReview } from "@/views/operations/WorkflowScriptReview";
import { ActionBadge } from "./actionKinds";
import { errorText } from "./errorText";
import { FinalVideo } from "./FinalVideo";
import { MaterialWorkspace } from "./MaterialWorkspace";
import { UploadFields } from "./UploadFields";

type Confirm = "reject" | "skip" | null;

/** Auswahl des ersten Satzes; davon hängt der Text der ersten Szene ab. */
function HookChoice({ hooks, value, onChange }: { hooks: string[]; value: number | null; onChange: (i: number) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm font-bold text-[var(--ds-text-primary)]">Mit welchem Satz soll das Video beginnen?</legend>
      {hooks.map((hook, idx) => (
        <label
          key={idx}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm leading-relaxed text-[var(--ds-text-primary)] transition",
            value === idx
              ? "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]"
              : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] hover:bg-[var(--ds-bg-subtle)]",
          )}
        >
          <input
            type="radio"
            name="for-you-hook"
            checked={value === idx}
            onChange={() => onChange(idx)}
            className="mt-1 h-4 w-4 shrink-0 accent-violet-600"
          />
          <span className="min-w-0 break-words">{hook}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function ForYouGateView({
  taskId,
  onBack,
  onDone,
}: {
  taskId: string;
  onBack: () => void;
  onDone: (notice: string) => void;
}) {
  const [gate, setGate] = useState<ForYouGate | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [hook, setHook] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [upload, setUpload] = useState<UploadMeta | null>(null);

  const load = useCallback(async () => {
    try {
      let next = await fetchForYouGate(taskId);
      // Läufe ohne vorbereitete Aufnahme: ein Take je Szene anlegen.
      if (next.item.actions.includes("aufnehmen") && next.scenes.length > 0 && next.hook_index === null) {
        await prepareRecording(taskId, 0);
        next = await fetchForYouGate(taskId);
      }
      setGate(next);
      setHook((prev) => prev ?? next.hook_index);
      // Schon getippte Änderungen bleiben beim Nachladen stehen.
      setUpload((prev) => prev ?? next.upload);
    } catch (e) {
      setError(errorText(e));
    }
  }, [taskId]);

  useEffect(() => {
    void load();
  }, [load]);

  const item = gate?.item;
  const isMaterial = Boolean(item && item.parts.length > 0);
  const needsHook = Boolean(item?.actions.includes("entscheiden") && gate && gate.hooks.length > 1);
  const blocked = (needsHook && hook === null) || (isMaterial && !item?.ready) || (upload !== null && upload.enabled && !upload.title.trim());

  const finish = async (decision: "approve" | "reject", skip = false) => {
    if (!gate || !item) return;
    setError("");
    setConfirm(null);
    try {
      if (decision === "approve") {
        if (needsHook && hook !== null && gate.scenes.length > 0) {
          setBusy("Aufnahme wird vorbereitet …");
          await prepareRecording(taskId, hook);
        }
        if (isMaterial && !skip) {
          setBusy("Stimme wird zusammengerechnet …");
          await exportVoice(gate.session_id);
        }
        if (upload) await saveUploadMeta(taskId, { ...upload, title: upload.title.trim() || item.topic || "Kurzvideo" });
      }
      setBusy("Wird übernommen …");
      const passkeyProofToken =
        decision === "approve" && item.requires_passkey && item.decision_typ && item.ref_id
          ? await decisionProof(item.decision_typ, item.ref_id, taskId, item.content_hash)
          : null;
      await decideForYou(taskId, decision, { contentHash: item.content_hash, passkeyProofToken });
      onDone(
        decision === "reject"
          ? "Der Lauf ist beendet."
          : item.step === item.steps_total
            ? upload?.enabled
              ? "Abgenommen. Archon lädt das Video jetzt privat auf YouTube hoch, den Stand siehst du hier."
              : "Abgenommen. Dieser Lauf ist fertig."
            : "Erledigt. Der Ablauf arbeitet weiter, der nächste Punkt erscheint hier von selbst.",
      );
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };

  // In der Fußleiste, damit die Meldung auch bei gescrollter Seite sichtbar ist.
  const errorBox = error && (
    <p role="alert" className="rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-sm text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
      {error}
    </p>
  );

  return (
    <div className="@container mx-auto w-full max-w-4xl space-y-4 p-3 pb-4" data-testid="for-you-gate">
      <Button variant="ghost" size="sm" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" />
        Zurück zur Übersicht
      </Button>

      {!gate && errorBox}
      {!gate && !error && <p className="p-4 text-sm text-[var(--ds-text-muted)]">Lade die Aufgabe …</p>}

      {gate && item && (
        <>
          <header className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {item.actions.map((action) => (
                <ActionBadge key={action} action={action} />
              ))}
              <span className="text-xs text-[var(--ds-text-muted)]">
                Haltepunkt {item.step} von {item.steps_total}
              </span>
            </div>
            <h2 className="break-words text-xl font-bold text-[var(--ds-text-primary)]">{item.topic || item.title}</h2>
            <p className="text-sm leading-relaxed text-[var(--ds-text-secondary)]">{item.instruction}</p>
          </header>

          {item.step === 1 && (gate.gate_context.facts?.length ?? 0) > 0 && (
            <dl className="grid gap-x-6 gap-y-2 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4 text-sm sm:grid-cols-[max-content_1fr]">
              {gate.gate_context.facts?.map((fact) => (
                <div key={fact.label} className="contents">
                  <dt className="text-[var(--ds-text-muted)]">{fact.label}</dt>
                  <dd className="min-w-0 break-words font-semibold text-[var(--ds-text-primary)]">{fact.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {needsHook && <HookChoice hooks={gate.hooks} value={hook} onChange={setHook} />}

          {isMaterial ? (
            <MaterialWorkspace gate={gate} onChanged={load} onMessage={setError} />
          ) : (
            <>
              {item.actions.includes("abnehmen") && (
                <FinalVideo gate={gate} onChanged={load} onMessage={setError} onBusy={setBusy} />
              )}
              {upload && <UploadFields value={upload} onChange={setUpload} />}
              <WorkflowScriptReview gateContext={gate.gate_context} hideHooks={needsHook} hidePackage={upload !== null} />
            </>
          )}
        </>
      )}

      {gate && item && (
        <div className="sticky bottom-0 space-y-2 border-t border-[var(--ds-border)] bg-[var(--ds-bg-page)] py-3">
          {errorBox}
          {confirm ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ds-text-primary)]">
              <span className="min-w-0 flex-1 basis-60 font-medium">
                {confirm === "reject"
                  ? "Ablehnen beendet den ganzen Lauf. Wirklich ablehnen?"
                  : "Ohne vollständige Stimme und Clips weitermachen? Das Fehlende musst du später selbst einfügen."}
              </span>
              <Button
                variant={confirm === "reject" ? "danger" : "primary"}
                size="md"
                onClick={() => void (confirm === "reject" ? finish("reject") : finish("approve", true))}
              >
                {confirm === "reject" ? "Ja, Lauf beenden" : "Ja, ohne weitermachen"}
              </Button>
              <Button size="md" onClick={() => setConfirm(null)}>
                Abbrechen
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="success" size="md" disabled={blocked || Boolean(busy)} onClick={() => void finish("approve")}>
                <Check className="h-4 w-4" />
                {busy ||
                  (isMaterial
                    ? "Fertig, weiter"
                    : item.actions.includes("entscheiden")
                      ? "Mit diesem Einstieg weiter"
                      : item.actions.includes("abnehmen")
                        ? upload?.enabled
                          ? "Abnehmen und privat hochladen"
                          : "Abnehmen"
                        : "Freigeben")}
              </Button>
              {isMaterial && !item.ready && (
                <Button size="md" disabled={Boolean(busy)} onClick={() => setConfirm("skip")}>
                  Bewusst überspringen
                </Button>
              )}
              <Button variant="ghost" size="md" disabled={Boolean(busy)} onClick={() => setConfirm("reject")}>
                Ablehnen
              </Button>
              {blocked && (
                <span className="text-xs text-[var(--ds-text-muted)]">
                  {needsHook
                    ? "Wähle zuerst einen Einstieg."
                    : !isMaterial
                      ? "Das Video braucht einen Titel."
                      : `Noch offen: ${item.parts
                        .filter((p) => p.done < p.total)
                        .map((p) => `${p.total - p.done} × ${p.label}`)
                        .join(", ")}.`}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
