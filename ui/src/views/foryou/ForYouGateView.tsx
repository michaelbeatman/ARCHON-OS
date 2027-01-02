import { useCallback, useEffect, useState } from "react";
import { ArrowRight, RotateCcw } from "lucide-react";
import { Button, Chip, Hint, Input, Pane } from "@/components/ui";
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
import { Facts } from "./CardPane";
import { errorText } from "./errorText";
import { FinalVideo } from "./FinalVideo";
import { MaterialWorkspace } from "./MaterialWorkspace";
import { OrderFields } from "./OrderFields";
import { UploadFields } from "./UploadFields";
import { isVideo } from "./waiting";

type Confirm = "reject" | "skip" | null;

/** Auswahl des ersten Satzes; davon hängt der Text der ersten Szene ab. */
function HookChoice({ hooks, value, onChange }: { hooks: string[]; value: number | null; onChange: (i: number) => void }) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-[13.5px] font-semibold">Wähle den Einstieg</legend>
      {hooks.map((hook, idx) => (
        <label
          key={idx}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-[10px] border-[1.5px] px-3 py-2.5 text-[13.5px] leading-relaxed transition-colors hover:bg-[var(--ds-bg-subtle)]",
            value === idx ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
          )}
        >
          <input type="radio" name="for-you-hook" checked={value === idx} onChange={() => onChange(idx)} className="mt-1 h-4 w-4 shrink-0 accent-[var(--ds-text-primary)]" />
          <span className="min-w-0 break-words">{hook}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function ForYouGateView({
  taskId,
  onDone,
}: {
  taskId: string;
  onDone: (notice: string) => void;
}) {
  const [gate, setGate] = useState<ForYouGate | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [hook, setHook] = useState<number | null>(null);
  const [wish, setWish] = useState("");
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [upload, setUpload] = useState<UploadMeta | null>(null);
  const [orderDirty, setOrderDirty] = useState(false);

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
  const blocked = orderDirty || (needsHook && hook === null) || (isMaterial && !item?.ready) || (upload !== null && upload.enabled && !upload.title.trim());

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
          : gate.order_form
            ? "Freigegeben. Das Ergebnis findest du unter Workflows › Läufe."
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

  const change = async () => {
    if (!item || !wish.trim()) return;
    setError("");
    setBusy("Wunsch wird übergeben …");
    try {
      await decideForYou(taskId, "reject", { contentHash: item.content_hash, changeRequest: wish.trim() });
      onDone("Dein Wunsch ist übergeben. Die neue Fassung erscheint hier, sobald sie fertig ist.");
    } catch (e) {
      setError(errorText(e));
      setBusy("");
    }
  };

  if (!gate || !item) {
    return (
      <Pane className="h-full min-h-[280px] p-5" data-testid="for-you-gate">
        {error ? <Hint tone="bad">{error}</Hint> : <p className="text-sm text-[var(--ds-text-muted)]">Lade die Aufgabe …</p>}
      </Pane>
    );
  }

  const facts = (gate.gate_context.facts ?? []).filter((f) => (gate.order_form ? ["Programm", "Ordner"].includes(f.label) : item.step <= 1) || f.label === "Dein Änderungswunsch" || f.label === "Preisvergleich");
  const isFinal = item.actions.includes("abnehmen");
  const missing = !blocked
    ? ""
    : orderDirty
      ? "Speichere zuerst deine Änderungen."
    : needsHook
      ? "Wähle zuerst einen Einstieg."
      : !isMaterial
        ? "Das Video braucht einen Titel."
        : `Noch offen: ${item.parts
            .filter((p) => p.done < p.total)
            .map((p) => `${p.total - p.done} × ${p.label}`)
            .join(", ")}.`;

  return (
    <Pane className="flex h-full min-h-[480px] flex-col overflow-hidden" data-testid="for-you-gate">
      <div className="@container min-h-0 flex-1 space-y-5 overflow-y-auto p-5">
        <header>
          <Chip>
            {isVideo(item) ? "Video" : gate.order_form ? "Auftrag aus dem Chat" : "Ablauf"}
            {item.steps_total ? ` · Schritt ${item.step} von ${item.steps_total}` : ""}
          </Chip>
          <h2 className="mt-2 text-lg font-semibold break-words">{item.topic || item.title}</h2>
          <p className="text-[13.5px] text-[var(--ds-text-muted)]">{item.instruction}</p>
        </header>

        <Facts entries={facts.map((f) => [f.label, <span key={f.label} className="whitespace-pre-wrap">{f.value}</span>] as const)} />
        {!gate.order_form && item.exact_text && !facts.some((f) => f.value === item.exact_text) ? (
          <pre className="rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 font-sans text-[13px] leading-relaxed whitespace-pre-wrap break-words">{item.exact_text}</pre>
        ) : null}
        {gate.order_form ? <OrderFields key={item.content_hash} taskId={taskId} form={gate.order_form} onDirty={setOrderDirty} onSaved={setGate} /> : null}
        {needsHook ? <HookChoice hooks={gate.hooks} value={hook} onChange={setHook} /> : null}

        {isMaterial ? (
          <MaterialWorkspace gate={gate} onChanged={load} onMessage={setError} />
        ) : (
          <>
            {isFinal ? <FinalVideo gate={gate} onChanged={load} onMessage={setError} onBusy={setBusy} /> : null}
            {upload ? <UploadFields value={upload} onChange={setUpload} /> : null}
            <WorkflowScriptReview gateContext={gate.gate_context} hideHooks={needsHook} hidePackage={upload !== null} />
          </>
        )}
      </div>

      {/* Meldungen stehen in der Fußleiste, damit sie auch bei gescrolltem Inhalt sichtbar sind. */}
      <div className="shrink-0 space-y-2 border-t border-[var(--ds-border)] px-4 py-3">
        {error ? <Hint tone="bad">{error}</Hint> : null}
        {confirm ? (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="min-w-0 flex-1 basis-60 font-medium">
              {confirm === "reject"
                ? "Ablehnen beendet den ganzen Lauf. Wirklich ablehnen?"
                : "Ohne vollständige Stimme und Clips weitermachen? Das Fehlende musst du später selbst einfügen."}
            </span>
            <Button onClick={() => setConfirm(null)}>Abbrechen</Button>
            <Button variant={confirm === "reject" ? "danger" : "primary"} onClick={() => void (confirm === "reject" ? finish("reject") : finish("approve", true))}>
              {confirm === "reject" ? "Ja, Lauf beenden" : "Ja, ohne weitermachen"}
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" disabled={Boolean(busy)} onClick={() => setConfirm("reject")}>
              Ablehnen
            </Button>
            {gate.can_change ? (
              <>
                <span className="min-w-44 flex-1 basis-44">
                  <Input
                    value={wish}
                    maxLength={1000}
                    onChange={(e) => setWish(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void change();
                    }}
                    placeholder="Änderungswunsch eintippen"
                    aria-label="Änderungswunsch"
                  />
                </span>
                <Button disabled={!wish.trim() || Boolean(busy)} onClick={() => void change()}>
                  <RotateCcw className="h-4 w-4" />
                  Ändern lassen
                </Button>
              </>
            ) : null}
            {isMaterial && !item.ready ? (
              <Button disabled={Boolean(busy)} onClick={() => setConfirm("skip")}>
                Bewusst überspringen
              </Button>
            ) : null}
            <Button variant="primary" disabled={blocked || Boolean(busy)} title={missing || undefined} onClick={() => void finish("approve")}>
              {busy || (isMaterial ? "Fertig, weiter" : isFinal ? (upload?.enabled ? "Abnehmen und privat hochladen" : "Abnehmen") : gate.order_form ? "Freigeben und starten" : "Freigeben und weiter")}
              <ArrowRight className="h-4 w-4" />
            </Button>
            {missing ? <span className="w-full text-right text-xs text-[var(--ds-text-muted)]">{missing}</span> : null}
          </div>
        )}
      </div>
    </Pane>
  );
}
