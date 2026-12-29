/** Fußzeile links im Dialog „Neue Aufgabe“: Vorlage laden, speichern, löschen. */

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Trash2 } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import {
  applyPlaybookToDraft,
  applyPresetToDraft,
  draftToPreset,
  loadSavedTaskPresets,
  persistSavedTaskPresets,
  type NewTaskDraft,
  type SavedTaskPreset,
  type SystemPlaybookPreset,
} from "./newTaskModel";

export interface NewTaskTemplatesProps {
  draft: NewTaskDraft;
  onApply: (next: NewTaskDraft) => void;
}

const LINK_CLASS =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 py-2 text-[14px] text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]";
const ITEM_CLASS =
  "min-w-0 flex-1 cursor-pointer truncate rounded-[8px] px-2.5 py-2 text-left text-[13px] text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)]";
const GROUP_CLASS = "px-2.5 pt-2 pb-1 text-xs font-semibold text-[var(--ds-text-muted)]";

export function NewTaskTemplates({ draft, onApply }: NewTaskTemplatesProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [presets, setPresets] = useState<SavedTaskPreset[]>(loadSavedTaskPresets);
  const [playbooks, setPlaybooks] = useState<SystemPlaybookPreset[]>([]);
  const [saveName, setSaveName] = useState<string | null>(null);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let alive = true;
    apiFetch<{ playbooks?: SystemPlaybookPreset[] }>("/api/v1/playbooks?active_only=true")
      .then((res) => {
        if (alive && Array.isArray(res?.playbooks)) setPlaybooks(res.playbooks);
      })
      .catch(() => {
        /* Eigene Vorlagen funktionieren auch ohne die mitgelieferten. */
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const store = (next: SavedTaskPreset[], message: string) => {
    persistSavedTaskPresets(next);
    setPresets(next);
    setNotice(message);
  };

  const apply = (next: NewTaskDraft, name: string) => {
    onApply(next);
    setMenuOpen(false);
    setNotice(`„${name}“ geladen`);
  };

  const save = () => {
    const name = (saveName ?? "").trim();
    if (!name) return;
    store([...presets.filter((p) => p.name !== name), draftToPreset(name, draft)], `„${name}“ gespeichert`);
    setSaveName(null);
  };

  if (saveName !== null) {
    return (
      <div className="flex items-center gap-2" data-popup-open="true">
        <Input
          autoFocus
          value={saveName}
          onChange={(e) => setSaveName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") save();
            if (e.key === "Escape") setSaveName(null);
          }}
          placeholder="Name der Vorlage"
          aria-label="Name der Vorlage"
          className="w-[220px]"
        />
        <Button onClick={save} disabled={!saveName.trim()}>
          Speichern
        </Button>
        <button type="button" onClick={() => setSaveName(null)} className={LINK_CLASS}>
          Zurück
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      <div ref={wrapRef} className="relative" data-popup-open={menuOpen ? "true" : undefined}>
        <button type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((prev) => !prev)} className={LINK_CLASS}>
          Vorlage laden
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
        {menuOpen && (
          <div className="custom-scrollbar absolute bottom-full left-0 z-10 mb-1 max-h-[320px] w-[300px] overflow-y-auto rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-1.5 shadow-[var(--ds-shadow-lg)]">
            {presets.length > 0 && <p className={GROUP_CLASS}>Eigene Vorlagen</p>}
            {presets.map((preset) => (
              <div key={preset.name} className="flex items-center gap-1">
                <button type="button" className={ITEM_CLASS} onClick={() => apply(applyPresetToDraft(draft, preset), preset.name)}>
                  {preset.name}
                </button>
                <button
                  type="button"
                  aria-label={`Vorlage ${preset.name} löschen`}
                  title="Vorlage löschen"
                  onClick={() => store(presets.filter((p) => p.name !== preset.name), `„${preset.name}“ gelöscht`)}
                  className="cursor-pointer rounded-[8px] p-2 text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {playbooks.length > 0 && <p className={GROUP_CLASS}>Mitgelieferte Vorlagen</p>}
            {playbooks.map((playbook) => (
              <div key={playbook.id} className="flex">
                <button type="button" className={ITEM_CLASS} onClick={() => apply(applyPlaybookToDraft(draft, playbook), playbook.title)}>
                  {playbook.title}
                </button>
              </div>
            ))}
            {presets.length + playbooks.length === 0 && (
              <p className="px-2.5 py-2 text-[13px] text-[var(--ds-text-muted)]">Noch keine Vorlagen gespeichert.</p>
            )}
          </div>
        )}
      </div>
      <button type="button" onClick={() => setSaveName(draft.title.trim())} className={LINK_CLASS}>
        Als Vorlage speichern
      </button>
      {notice && (
        <span role="status" className="text-xs text-[var(--ds-text-muted)]">
          {notice}
        </span>
      )}
    </div>
  );
}
