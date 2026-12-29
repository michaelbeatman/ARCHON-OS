import { useState } from "react";
import { Pencil, RotateCcw } from "lucide-react";
import { Button, Chip, Hint, Pane, Skeleton } from "@/components/ui";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { ConfirmDialog } from "@/views/profiles/Feedback";
import type { SkillDef, SkillsCatalogController } from "@/views/profiles/useSkillsCatalog";

function SkillEditor({ skill, onSave, onCancel }: { skill: SkillDef; onSave: (draft: SkillDef) => Promise<boolean>; onCancel: () => void }) {
  const [draft, setDraft] = useState(skill);
  const [tags, setTags] = useState((skill.tags ?? []).join(", "));
  const [busy, setBusy] = useState(false);
  const patch = (values: Partial<SkillDef>) => setDraft((current) => ({ ...current, ...values }));
  const save = async () => {
    setBusy(true);
    const ok = await onSave({ ...draft, tags: tags.split(",").map((tag) => tag.trim()).filter(Boolean) });
    setBusy(false);
    if (ok) onCancel();
  };
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <TaskField label="Name" htmlFor="skill-name">
          <input id="skill-name" value={draft.name ?? ""} onChange={(e) => patch({ name: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
        <TaskField label="Kategorie" htmlFor="skill-category">
          <input id="skill-category" value={draft.category ?? ""} onChange={(e) => patch({ category: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
      </div>
      <TaskField label="Schlagworte" htmlFor="skill-tags">
        <input id="skill-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="mit Komma getrennt" className={FIELD_CLASS} />
      </TaskField>
      <TaskField label="Wofür ist der Skill?" htmlFor="skill-description">
        <textarea
          id="skill-description"
          value={draft.description ?? ""}
          onChange={(e) => patch({ description: e.target.value })}
          className={`${FIELD_CLASS} h-auto! min-h-[70px] py-2!`}
        />
      </TaskField>
      <TaskField label="Anleitung" htmlFor="skill-content">
        <textarea
          id="skill-content"
          value={draft.content ?? ""}
          onChange={(e) => patch({ content: e.target.value })}
          className={`${FIELD_CLASS} h-auto! min-h-[260px] py-2! font-mono text-[12.5px]!`}
        />
      </TaskField>
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => void save()} disabled={busy || !draft.name?.trim() || !draft.content?.trim()}>
          Skill speichern
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
      <p className="text-xs text-[var(--ds-text-muted)]">Die Änderung gilt für alle Agenten mit diesem Skill. Das Original bleibt gesichert.</p>
    </div>
  );
}

/** Rechte Seite im Reiter „Fähigkeiten“: Beschreibung, Bearbeiten, Original zurückholen. */
export function SkillDetail({ catalog, assigned }: { catalog: SkillsCatalogController; assigned: boolean }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const skill = catalog.detail;

  if (catalog.detailLoading && !skill) return <Skeleton className="h-32 w-full" />;
  if (catalog.detailNotWired) {
    return <Hint tone="warn">Zu diesem Skill gibt es noch keine Anleitung (SKILL.md). Er lässt sich deshalb nicht zuweisen.</Hint>;
  }
  if (!skill) {
    return (
      <Pane className="p-4 text-[13px] text-[var(--ds-text-muted)]">
        {catalog.detailError?.message ?? "Wähle links einen Skill, um ihn zu lesen oder zu bearbeiten."}
      </Pane>
    );
  }

  return (
    <Pane className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="min-w-0 truncate text-[15px] font-semibold">{skill.name || skill.id}</h2>
        {editing !== skill.id ? (
          <span className="ml-auto flex gap-1.5">
            <Button onClick={() => setEditing(skill.id)}>
              <Pencil className="h-4 w-4" />
              Bearbeiten
            </Button>
            <Button
              variant="ghost"
              disabled={!skill.hasOriginalBackup}
              title={skill.hasOriginalBackup ? "Holt die erste Fassung zurück" : "Dieser Skill wurde noch nicht geändert"}
              onClick={() => setAsking(true)}
            >
              <RotateCcw className="h-4 w-4" />
              Original
            </Button>
          </span>
        ) : null}
      </div>
      {catalog.detailError ? <Hint tone="bad">{catalog.detailError.message}</Hint> : null}
      {editing === skill.id ? (
        <SkillEditor key={skill.id} skill={skill} onSave={(draft) => catalog.write(skill.id, draft)} onCancel={() => setEditing(null)} />
      ) : (
        <>
          {skill.description ? <p className="text-[13.5px] leading-relaxed select-text">{skill.description}</p> : null}
          <div className="flex flex-wrap gap-1.5">
            {skill.category ? <Chip>{skill.category}</Chip> : null}
            {skill.tags?.map((tag) => <Chip key={tag}>{tag}</Chip>)}
            {assigned ? <Chip tone="ok">Zugewiesen</Chip> : null}
          </div>
          {skill.content ? (
            <details>
              <summary className="cursor-pointer text-[13px] text-[var(--ds-text-muted)]">Anleitung lesen</summary>
              <pre className="mt-2 max-h-72 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap select-text">
                {skill.content}
              </pre>
              {skill.filePath ? <p className="pt-1 text-xs break-all text-[var(--ds-text-muted)]">{skill.filePath}</p> : null}
            </details>
          ) : null}
        </>
      )}
      <ConfirmDialog
        open={asking}
        title="Original zurückholen?"
        description="Deine Änderungen an diesem Skill gehen verloren. Das gilt für alle Agenten, die ihn nutzen."
        confirmLabel="Original zurückholen"
        cancelLabel="Abbrechen"
        busy={busy}
        onConfirm={() => {
          setBusy(true);
          void catalog.write(skill.id, null).then(() => {
            setBusy(false);
            setAsking(false);
          });
        }}
        onCancel={() => setAsking(false)}
      />
    </Pane>
  );
}
