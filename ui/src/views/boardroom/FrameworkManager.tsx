/* Framework manager: inspect, edit, add, reset.
 *
 * Data shape is `Dict[category, Dict[frameworkName, promptText]]` — exactly
 * what `GET` returns and `POST` accepts as the whole body.
 *
 * Editing is done on a local copy; "Speichern" posts the entire map, because
 * the endpoint replaces the catalogue wholesale. "Reset" calls
 * `/frameworks/reset`, which deletes `frameworks.json` and restores the
 * defaults — destructive, hence the inline confirmation.
 *
 * Both writes require the admin role. If the catalogue was loaded for English
 * (`?lang=en`), saving would overwrite the German store with English text, so
 * the editor is disabled and says why.
 */

import { useEffect, useState } from "react";
import { Plus, RotateCcw, Save, Trash2 } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { FrameworkMap } from "./contracts";
import { ErrorBanner, NoticeBanner, PanelHeading } from "./BoardroomKit";

export interface FrameworkManagerProps {
  t: (key: string, fallback?: string) => string;
  map: FrameworkMap;
  isLoading: boolean;
  isSaving: boolean;
  error: Parameters<typeof ErrorBanner>[0]["error"];
  notice: string | null;
  onDismissNotice: () => void;
  onSave: (next: FrameworkMap) => void;
  onReset: () => void;
  /** `false` when the catalogue was loaded in a non-German locale. */
  editable: boolean;
}

/** Deep copy so edits never mutate the loaded map in place. */
function cloneMap(map: FrameworkMap): FrameworkMap {
  const out: FrameworkMap = {};
  for (const category of Object.keys(map)) {
    out[category] = { ...(map[category] ?? {}) };
  }
  return out;
}

export function FrameworkManager({
  t,
  map,
  isLoading,
  isSaving,
  error,
  notice,
  onDismissNotice,
  onSave,
  onReset,
  editable,
}: FrameworkManagerProps) {
  const [draft, setDraft] = useState<FrameworkMap>(() => cloneMap(map));
  const [openCategory, setOpenCategory] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [dirty, setDirty] = useState(false);

  // Re-seed the editable copy whenever a reload delivers a new catalogue.
  // Derived from the map identity, so an in-flight edit is never clobbered by
  // an unrelated re-render.
  useEffect(() => {
    setDraft(cloneMap(map));
    setDirty(false);
  }, [map]);

  const categories = Object.keys(draft);

  const editPrompt = (category: string, name: string, value: string) => {
    setDraft((prev) => ({
      ...prev,
      [category]: { ...(prev[category] ?? {}), [name]: value },
    }));
    setDirty(true);
  };

  const renameFramework = (category: string, name: string, nextName: string) => {
    if (!nextName.trim() || nextName === name) return;
    setDraft((prev) => {
      const group = { ...(prev[category] ?? {}) };
      const prompt = group[name] ?? "";
      delete group[name];
      group[nextName] = prompt;
      return { ...prev, [category]: group };
    });
    setDirty(true);
  };

  const removeFramework = (category: string, name: string) => {
    setDraft((prev) => {
      const group = { ...(prev[category] ?? {}) };
      delete group[name];
      return { ...prev, [category]: group };
    });
    setDirty(true);
  };

  const addFramework = (category: string) => {
    setDraft((prev) => {
      const group = { ...(prev[category] ?? {}) };
      let candidate = "Neues Framework";
      let index = 2;
      while (candidate in group) {
        candidate = `Neues Framework ${index}`;
        index += 1;
      }
      group[candidate] = "";
      return { ...prev, [category]: group };
    });
    setOpenCategory(category);
    setDirty(true);
  };

  const addCategory = () => {
    const name = newCategory.trim();
    if (!name || name in draft) return;
    setDraft((prev) => ({ ...prev, [name]: {} }));
    setOpenCategory(name);
    setNewCategory("");
    setDirty(true);
  };

  const discard = () => {
    setDraft(cloneMap(map));
    setDirty(false);
  };

  if (isLoading && categories.length === 0) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <PanelHeading
        title={t("ui.boardroom.frameworks", "Decision Frameworks")}
        badge={<Badge tone="accent">{categories.length} Kategorien</Badge>}
        actions={
          <>
            <Button
              size="xs"
              variant="primary"
              disabled={!editable || !dirty || isSaving}
              onClick={() => onSave(draft)}
            >
              <Save className="w-3 h-3" />
              <span>{t("view.boardroom.save", "Speichern")}</span>
            </Button>
            {dirty && (
              <Button size="xs" variant="ghost" onClick={discard} disabled={isSaving}>
                {t("view.boardroom.discard", "Verwerfen")}
              </Button>
            )}
            {confirmReset ? (
              <>
                <Button
                  size="xs"
                  variant="danger"
                  disabled={isSaving}
                  onClick={() => {
                    setConfirmReset(false);
                    onReset();
                  }}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t("view.boardroom.confirm_reset", "Defaults wiederherstellen")}</span>
                </Button>
                <Button size="xs" variant="ghost" onClick={() => setConfirmReset(false)}>
                  {t("view.boardroom.cancel", "Abbrechen")}
                </Button>
              </>
            ) : (
              <Button
                size="xs"
                variant="secondary"
                disabled={!editable || isSaving}
                onClick={() => setConfirmReset(true)}
                title={t("view.boardroom.reset_hint", "Löscht frameworks.json und stellt die Server-Defaults wieder her.")}
              >
                <RotateCcw className="w-3 h-3" />
                <span>{t("ui.boardroom.reset", "Reset")}</span>
              </Button>
            )}
          </>
        }
      />

      {!editable && (
        <NoticeBanner
          text={t(
            "view.boardroom.readonly_locale",
            "Nur-Lesen: Der Katalog wurde in einer nicht-deutschen Sprache geladen. Speichern würde den deutschen Katalog überschreiben.",
          )}
          tone="warning"
        />
      )}

      <ErrorBanner error={error} />
      <NoticeBanner text={notice} tone="success" onDismiss={onDismissNotice} />

      <div className="flex items-center gap-1.5">
        <Input
          value={newCategory}
          onChange={(event) => setNewCategory(event.target.value)}
          placeholder={t("view.boardroom.new_category", "Neue Kategorie")}
          className="flex-1"
          disabled={!editable}
        />
        <Button size="xs" variant="secondary" onClick={addCategory} disabled={!editable || !newCategory.trim()}>
          <Plus className="w-3 h-3" />
          <span>{t("view.boardroom.add_category", "Kategorie")}</span>
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
        {categories.length === 0 ? (
          <EmptyState
            title={t("view.boardroom.no_frameworks", "Kein Katalog geladen")}
            description={t("view.boardroom.no_frameworks_hint", "Server-Katalog neu laden oder ein Framework anlegen.")}
          />
        ) : (
          categories.map((category) => {
            const open = openCategory === category;
            const names = Object.keys(draft[category] ?? {});
            return (
              <div
                key={category}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)]"
              >
                <button
                  type="button"
                  onClick={() => setOpenCategory(open ? null : category)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left cursor-pointer"
                >
                  <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                    {category}
                  </span>
                  <Badge tone="neutral">{names.length}</Badge>
                </button>

                {open && (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] p-2.5">
                    {names.map((name) => (
                      <div key={name} className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <Input
                            value={name}
                            disabled={!editable}
                            onChange={(event) => renameFramework(category, name, event.target.value)}
                            className="flex-1 font-mono font-sans!"
                            aria-label="Framework-Name"
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={!editable}
                            onClick={() => removeFramework(category, name)}
                            aria-label="Framework entfernen"
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                        <textarea
                          value={draft[category]?.[name] ?? ""}
                          disabled={!editable}
                          onChange={(event) => editPrompt(category, name, event.target.value)}
                          rows={3}
                          placeholder={t("ui.boardroom.framework_placeholder", "Methodik-Beschreibung & Leitlinien...")}
                          className={cn(
                            "w-full resize-y rounded-[var(--radius-sm)] border px-2 py-1.5 font-mono font-sans! text-xs leading-relaxed",
                            "border-[var(--border-default)] bg-[var(--surface-canvas)] text-[var(--text-secondary)]",
                            "focus:border-[var(--accent-primary)] focus:outline-none",
                          )}
                        />
                      </div>
                    ))}
                    <Button size="xs" variant="ghost" onClick={() => addFramework(category)} disabled={!editable}>
                      <Plus className="w-3 h-3" />
                      <span>{t("view.boardroom.add_framework", "Framework hinzufügen")}</span>
                    </Button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
