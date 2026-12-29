/** Ein Ereignis von Hand auslösen, zum Beispiel um einen Zeitplan zu prüfen. */

import { useState } from "react";
import { Send } from "lucide-react";
import { Button, Fold, Hint, Input, Modal } from "@/components/ui";
import { FIELD_CLASS, TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import type { EventEmitPayload } from "./contracts-schedule";
import type { WfError } from "./errors";
import { parseObject, sourceName } from "./scheduleText";

const AREA = `${FIELD_CLASS} h-auto! resize-y py-2.5! leading-relaxed`;

export function EventEmitDialog({ sources, busy, error, onClose, onSubmit }: { sources: string[]; busy: boolean; error: WfError | null; onClose: () => void; onSubmit: (payload: EventEmitPayload) => void }) {
  const [form, setForm] = useState({ source: "manual", title: "", summary: "", type: "manual_trigger", correlation: "", payload: "{}" });
  const set = (next: Partial<typeof form>) => setForm((old) => ({ ...old, ...next }));
  const payload = parseObject(form.payload);
  const send = () =>
    payload &&
    onSubmit({
      source: form.source,
      event_type: form.type.trim(),
      payload,
      title: form.title.trim() || "Von Hand ausgelöst",
      ...(form.summary.trim() ? { summary: form.summary.trim() } : {}),
      ...(form.correlation.trim() ? { correlation_id: form.correlation.trim() } : {}),
    });
  return (
    <Modal
      open
      onClose={onClose}
      size="md"
      title="Ereignis auslösen"
      subtitle="Passende Zeitpläne starten sofort"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" disabled={!payload || !form.type.trim() || busy} onClick={send}>
            <Send className="h-4 w-4" />
            {busy ? "Sende …" : "Auslösen"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? <Hint tone="bad">{error.message}</Hint> : null}
        <TaskSelect id="wf-evt-source" label="Als wer?" value={form.source} options={[...new Set([...sources, "manual"])].map((id) => ({ id, label: sourceName(id) }))} onChange={(source) => set({ source })} />
        <TaskField label="Titel" htmlFor="wf-evt-title">
          <Input id="wf-evt-title" value={form.title} placeholder="Von Hand ausgelöst" onChange={(e) => set({ title: e.target.value })} />
        </TaskField>
        <TaskField label="Text" htmlFor="wf-evt-summary" hint="Hier suchen die Zeitpläne nach ihrem Stichwort">
          <textarea id="wf-evt-summary" rows={3} value={form.summary} onChange={(e) => set({ summary: e.target.value })} className={AREA} />
        </TaskField>
        <Fold label="Technische Angaben">
          <div className="space-y-4">
            <TaskField label="Art" htmlFor="wf-evt-type">
              <Input id="wf-evt-type" value={form.type} onChange={(e) => set({ type: e.target.value })} />
            </TaskField>
            <TaskField label="Eigene Kennung" htmlFor="wf-evt-corr" hint="Dieselbe Kennung wird je Quelle nur einmal verarbeitet">
              <Input id="wf-evt-corr" value={form.correlation} onChange={(e) => set({ correlation: e.target.value })} />
            </TaskField>
            <TaskField label="Daten als JSON" htmlFor="wf-evt-payload" hint={payload ? undefined : "Das ist kein gültiges JSON-Objekt."}>
              <textarea id="wf-evt-payload" rows={4} spellCheck={false} value={form.payload} onChange={(e) => set({ payload: e.target.value })} className={`${AREA} font-mono text-[12px]!`} />
            </TaskField>
          </div>
        </Fold>
      </div>
    </Modal>
  );
}
