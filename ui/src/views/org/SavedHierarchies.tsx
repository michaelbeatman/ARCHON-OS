import { useState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Modal } from "@/components/ui";
import { shortWhen, toMillis } from "@/lib/messageTime";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import type { SavedHierarchy } from "./orgLayout";

/** Eigene Hierarchien: unter einem Namen sichern, laden oder löschen. */
export function SavedHierarchies({
  saved,
  onClose,
  onStore,
  onLoad,
  onRemove,
}: {
  saved: SavedHierarchy[];
  onClose: () => void;
  onStore: (name: string) => void;
  onLoad: (entry: SavedHierarchy) => void;
  onRemove: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const clean = name.trim();
  const exists = saved.some((s) => s.name === clean);
  const store = () => {
    if (!clean) return;
    onStore(clean);
    setName("");
  };
  return (
    <Modal open onClose={onClose} title="Eigene Hierarchien" subtitle="Gesichert werden Plätze und Verbindungen, so wie du sie gerade siehst.">
      <div className="space-y-4">
        <TaskField label="Aktuelle Anordnung sichern als" htmlFor="hierarchy-name">
          <div className="flex gap-2">
            <input
              id="hierarchy-name"
              autoFocus
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && store()}
              placeholder="Zum Beispiel: Meine Hierarchie"
              className={FIELD_CLASS}
            />
            <Button variant="primary" disabled={!clean} onClick={store}>
              {exists ? "Ersetzen" : "Sichern"}
            </Button>
          </div>
        </TaskField>
        {saved.length ? (
          <ul className="divide-y divide-[var(--ds-border)] rounded-[10px] border border-[var(--ds-border)]">
            {saved.map((entry) => (
              <li key={entry.name} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate font-medium">{entry.name}</span>
                <span className="text-xs text-[var(--ds-text-muted)]">{shortWhen(toMillis(entry.saved_at))}</span>
                <Button size="sm" variant="secondary" onClick={() => onLoad(entry)}>
                  Laden
                </Button>
                <Button size="sm" variant="ghost" aria-label={`${entry.name} löschen`} onClick={() => onRemove(entry.name)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-[var(--ds-text-muted)]">Noch nichts gesichert.</p>
        )}
      </div>
    </Modal>
  );
}
