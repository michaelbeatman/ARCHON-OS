/**
 * Vollständiges „Neue autonome Aufgabe“-Modal im Settings-Format (`1280px × 92vh`).
 *
 * 1:1 Wiederherstellung aller 20 Backend-Felder aus `TaskCreateRequest`
 * (`backend/operations_kanban_crud.py`) und dem Legacy-Modal `#ops-new-task-modal`:
 * - Master-Chat-Eingabemodul (SOUL, Trust, Anhänge, Paste, Diktat, Prompt Studio, KI-Optimierer)
 * - Provider / Modell / Preis-Katalog / Reasoning-Grad
 * - Spalte, Priorität, Ziel-Team, aktives Agentenprofil (mit Auto-Sync)
 * - Tool-Profil, Token-/Kosten-Cap, Fälligkeit & Cron-Zeitplan, Abhängigkeit (`depends_on`)
 * - Governance & Autonomie: Dekomposition, HITL-Gate, Autonomes Hiring
 * - Task-Presets (lokal speichern/laden/löschen + System-Playbooks)
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, FolderOpen, HelpCircle, PlusCircle, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch, type AgentProfile } from "@/lib/api";
import {
  COLUMNS,
  TASKS_API,
  type ColumnId,
  type TFn,
} from "@/views/operations/shared";
import { truncate } from "@/views/operations/format";
import {
  EMPTY_NEW_TASK_DRAFT,
  TASK_CRON_OPTIONS,
  TASK_PRIORITIES,
  TASK_TEAMS,
  TASK_TOOL_PRESETS,
  applyPlaybookToDraft,
  applyPresetToDraft,
  buildTaskCreatePayload,
  draftToPreset,
  filterProfilesByTeam,
  loadSavedTaskPresets,
  persistSavedTaskPresets,
  type NewTaskDraft,
  type SavedTaskPreset,
  type SystemPlaybookPreset,
  type ToolPreset,
} from "./newTaskModel";
import { NewTaskPromptBox, type AttachedTaskFile } from "./NewTaskPromptBox";

export interface NewTaskModalProps {
  open: boolean;
  initialColumn: ColumnId;
  initialTitle?: string;
  initialBody?: string;
  initialAssignee?: string;
  profiles: readonly AgentProfile[];
  busy: boolean;
  t: TFn;
  onClose: () => void;
  onCreate: (payload: Record<string, unknown>) => void;
}

interface ExistingTaskRef {
  id: string;
  title: string;
  status?: string;
}

export function NewTaskModal({
  open,
  initialColumn,
  initialTitle,
  initialBody,
  initialAssignee,
  profiles,
  busy,
  t,
  onClose,
  onCreate,
}: NewTaskModalProps) {
  const [draft, setDraft] = useState<NewTaskDraft>(EMPTY_NEW_TASK_DRAFT);
  const [attachment, setAttachment] = useState<AttachedTaskFile | null>(null);
  const [uploading, setUploading] = useState(false);
  const [existingTasks, setExistingTasks] = useState<ExistingTaskRef[]>([]);
  const [presets, setPresets] = useState<SavedTaskPreset[]>([]);
  const [playbooks, setPlaybooks] = useState<SystemPlaybookPreset[]>([]);
  const [selectedPresetKey, setSelectedPresetKey] = useState("");
  const [presetNotice, setPresetNotice] = useState<string | null>(null);

  const patchDraft = useCallback((patch: Partial<NewTaskDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  // Beim Öffnen sauber vorbelegen und Presets, Playbooks sowie bestehende Tasks für `depends_on` laden
  useEffect(() => {
    if (!open) return;
    const column = COLUMNS.find((entry) => entry.id === initialColumn);
    const assignedProfile = initialAssignee
      ? profiles.find((p) => p.id === initialAssignee)
      : undefined;
    setDraft({
      ...EMPTY_NEW_TASK_DRAFT,
      column: column?.writeStatus ?? "todo",
      title: initialTitle ?? "",
      body: initialBody ?? "",
      assignee: initialAssignee ?? "",
      provider_override: assignedProfile?.provider || "omniroute",
      model_override: assignedProfile?.model || "",
    });
    setAttachment(null);
    setSelectedPresetKey("");
    setPresetNotice(null);
    setPresets(loadSavedTaskPresets());

    let alive = true;
    apiFetch<{ playbooks?: SystemPlaybookPreset[] }>("/api/v1/playbooks?active_only=true")
      .then((res) => {
        if (alive && Array.isArray(res?.playbooks)) setPlaybooks(res.playbooks);
      })
      .catch(() => {});

    apiFetch<{ columns?: Record<string, Array<{ id?: string; task_id?: string; title?: string; status?: string }>> }>(
      TASKS_API,
    )
      .then((res) => {
        if (!alive || !res?.columns) return;
        const flat: ExistingTaskRef[] = [];
        for (const [col, items] of Object.entries(res.columns)) {
          if (!Array.isArray(items) || col === "archived") continue;
          for (const item of items) {
            const id = String(item.id || item.task_id || "").trim();
            if (!id) continue;
            flat.push({ id, title: String(item.title || id), status: item.status || col });
          }
        }
        setExistingTasks(flat.slice(0, 120));
      })
      .catch(() => {});

    return () => {
      alive = false;
    };
  }, [open, initialColumn, initialTitle, initialBody, initialAssignee, profiles]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const visibleProfiles = useMemo(
    () => filterProfilesByTeam(profiles, draft.team_id),
    [profiles, draft.team_id],
  );

  const handleAssigneeChange = useCallback(
    (agentId: string) => {
      const prof = profiles.find((p) => p.id === agentId);
      patchDraft({
        assignee: agentId,
        provider_override: prof?.provider || draft.provider_override || "omniroute",
        model_override: prof?.model || "",
      });
    },
    [draft.provider_override, patchDraft, profiles],
  );

  const handleSavePreset = useCallback(() => {
    const suggested = draft.title.trim() || "Mein Task-Preset";
    const name = window.prompt("Name für dieses Task-Preset:", suggested);
    if (!name || !name.trim()) return;
    const cleanName = name.trim();
    const nextPreset = draftToPreset(cleanName, draft);
    const nextList = [...presets.filter((p) => p.name !== cleanName), nextPreset];
    persistSavedTaskPresets(nextList);
    setPresets(nextList);
    setSelectedPresetKey(`user:${cleanName}`);
    setPresetNotice(`Preset „${cleanName}“ gespeichert.`);
  }, [draft, presets]);

  const handleLoadPreset = useCallback(() => {
    if (!selectedPresetKey) return;
    if (selectedPresetKey.startsWith("user:")) {
      const name = selectedPresetKey.slice(5);
      const found = presets.find((p) => p.name === name);
      if (found) {
        setDraft((prev) => applyPresetToDraft(prev, found));
        setPresetNotice(`Preset „${name}“ geladen.`);
      }
      return;
    }
    if (selectedPresetKey.startsWith("pb:")) {
      const pbId = selectedPresetKey.slice(3);
      const pb = playbooks.find((p) => String(p.id) === pbId);
      if (pb) {
        setDraft((prev) => applyPlaybookToDraft(prev, pb));
        setPresetNotice(`Playbook „${pb.title}“ geladen.`);
      }
    }
  }, [playbooks, presets, selectedPresetKey]);

  const handleDeletePreset = useCallback(() => {
    if (!selectedPresetKey.startsWith("user:")) return;
    const name = selectedPresetKey.slice(5);
    const nextList = presets.filter((p) => p.name !== name);
    persistSavedTaskPresets(nextList);
    setPresets(nextList);
    setSelectedPresetKey("");
    setPresetNotice(`Preset „${name}“ gelöscht.`);
  }, [presets, selectedPresetKey]);

  const handleSubmit = useCallback(async () => {
    if (!draft.title.trim() || busy || uploading) return;
    let uploadedPath: string | null = null;
    if (attachment?.file) {
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", attachment.file);
        const res = await fetch("/api/chat/upload", { method: "POST", body: fd });
        if (res.ok) {
          const data = (await res.json()) as { path?: string; filename?: string };
          uploadedPath = data.path || data.filename || attachment.name;
        }
      } catch {
        /* Upload-Fehler blockiert nicht die Task-Erstellung */
      } finally {
        setUploading(false);
      }
    }
    onCreate(buildTaskCreatePayload(draft, uploadedPath));
  }, [attachment, busy, draft, onCreate, uploading]);

  if (!open) return null;

  const fieldCls =
    "w-full px-3 py-2 text-xs rounded-lg border border-[var(--border-default)] bg-[var(--surface-base)] text-[var(--text-primary)] focus:outline-none focus:border-[var(--ds-accent)]";

  return (
    <div
      id="ops-new-task-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={t("ui.tasks.create_title", "Neue autonome Aufgabe")}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        id="ops-new-task-modal-card"
        className="relative flex flex-col overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-primary)] shadow-2xl"
        style={{ width: 1280, maxWidth: "96vw", height: "92vh", maxHeight: "92vh" }}
      >
        {/* Header im Settings-Stil */}
        <header className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--surface-muted)] shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#d42a2b] text-white flex items-center justify-center shadow-xs">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight font-mono">
                {t("ui.tasks.create_title", "Neue autonome Aufgabe")}
              </h2>
              <p className="text-xs text-[var(--text-muted)] font-mono">
                {t("ui.tasks.create_subtitle", "Hermes Kanban & OmniRoute Orchestrierung")}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openContextHelp" } }))
              }
              title="Kontext-Hilfe öffnen"
              className="p-2 rounded-lg hover:bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("view.operations.action_close", "Schließen")}
              className="p-2 rounded-lg hover:bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollbarer Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          <div>
            <label
              htmlFor="ops-task-title"
              className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1.5"
            >
              {t("ui.tasks.field_title", "Titel der Aufgabe *")}
            </label>
            <input
              id="ops-task-title"
              type="text"
              autoFocus
              value={draft.title}
              onChange={(e) => patchDraft({ title: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void handleSubmit();
              }}
              placeholder={t("ui.tasks.field_title_placeholder", "z. B. Konkurrenzanalyse M&A für Q4 erstellen")}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[var(--border-default)] bg-[var(--surface-base)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--ds-accent)]"
            />
          </div>

          <NewTaskPromptBox
            draft={draft}
            onPatch={patchDraft}
            attachment={attachment}
            onAttachmentChange={setAttachment}
            onSubmitShortcut={() => void handleSubmit()}
          />

          {/* 4er-Raster: Spalte, Priorität, Ziel-Team, Agent */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Start-Spalte
              </label>
              <select
                value={draft.column}
                onChange={(e) => patchDraft({ column: e.target.value })}
                className={`${fieldCls} font-mono`}
              >
                {COLUMNS.map((col) => (
                  <option key={col.id} value={col.writeStatus}>
                    {t(col.labelKey, col.labelFallback)}
                  </option>
                ))}
                <option value="archived">Archiviert</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Priorität
              </label>
              <select
                value={draft.priority}
                onChange={(e) => patchDraft({ priority: e.target.value })}
                className={`${fieldCls} font-mono`}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Ziel-Team / Fachabteilung
              </label>
              <select
                value={draft.team_id}
                onChange={(e) => patchDraft({ team_id: e.target.value })}
                className={fieldCls}
              >
                <option value="">(Alle Teams / Kein spezifisches Team)</option>
                {TASK_TEAMS.map((team) => (
                  <option key={team.id} value={team.id}>
                    {team.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Zugewiesener Agent ({visibleProfiles.length})
              </label>
              <select
                value={draft.assignee}
                onChange={(e) => handleAssigneeChange(e.target.value)}
                className={fieldCls}
              >
                <option value="">(Nicht zugewiesen / Auto-Dispatch an Lead)</option>
                {visibleProfiles.map((profile) => {
                  const person = profile.person_name || profile.name || profile.id;
                  const role = profile.name && profile.name !== person ? ` — ${profile.name}` : "";
                  return (
                    <option key={profile.id} value={profile.id}>
                      {truncate(`${person}${role}`, 52)}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* 4er-Raster: Tool-Profil, Budget-Cap, Fälligkeit/Cron, Abhängigkeit */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Tool-Profil (Preset)
              </label>
              <select
                value={draft.tool_preset}
                onChange={(e) => patchDraft({ tool_preset: e.target.value as ToolPreset })}
                className={`${fieldCls} font-mono`}
              >
                {TASK_TOOL_PRESETS.map((tp) => (
                  <option key={tp.id} value={tp.id}>
                    {tp.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Token- / Kosten-Cap
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={draft.token_budget}
                  onChange={(e) => patchDraft({ token_budget: e.target.value })}
                  placeholder="Max Tok"
                  className={`${fieldCls} font-mono w-1/2`}
                />
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={draft.cost_limit_usd}
                  onChange={(e) => patchDraft({ cost_limit_usd: e.target.value })}
                  placeholder="Max $"
                  className={`${fieldCls} font-mono w-1/2`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Fällig &amp; Zeitplan
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  value={draft.due_date}
                  onChange={(e) => patchDraft({ due_date: e.target.value })}
                  className={`${fieldCls} font-mono w-1/2`}
                />
                <select
                  value={draft.cron_schedule}
                  onChange={(e) => patchDraft({ cron_schedule: e.target.value })}
                  className={`${fieldCls} font-mono w-1/2`}
                >
                  {TASK_CRON_OPTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-mono font-bold uppercase text-[var(--text-muted)] mb-1">
                Wartet auf Task (Bedingung)
              </label>
              <select
                value={draft.depends_on}
                onChange={(e) => patchDraft({ depends_on: e.target.value })}
                className={`${fieldCls} font-mono`}
              >
                <option value="">(Keine Abhängigkeit)</option>
                {existingTasks.map((tk) => (
                  <option key={tk.id} value={tk.id}>
                    {truncate(`${tk.id}: ${tk.title}`, 48)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3er-Raster: Governance & Autonomie */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <label className="p-3 rounded-xl border border-indigo-500/20 bg-indigo-500/5 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.decompose}
                onChange={(e) => patchDraft({ decompose: e.target.checked })}
                className="mt-0.5 w-4 h-4 rounded cursor-pointer shrink-0"
              />
              <div className="text-xs">
                <span className="font-bold text-[var(--text-primary)] block">
                  Autonome Ziel-Dekomposition durch Chairman
                </span>
                <span className="text-[var(--text-muted)]">
                  Zerlegt das Ziel selbstständig in Subtasks und weist sie den Fachbereichen zu.
                </span>
              </div>
            </label>

            <label className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/5 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.require_hitl}
                onChange={(e) => patchDraft({ require_hitl: e.target.checked })}
                className="mt-0.5 w-4 h-4 rounded cursor-pointer shrink-0"
              />
              <div className="text-xs">
                <span className="font-bold text-[var(--text-primary)] block">HITL-Freigabe-Gate erzwingen</span>
                <span className="text-[var(--text-muted)]">
                  Aufgabe stoppt vor Ausführung / Abschluss und wartet auf menschliche Freigabe.
                </span>
              </div>
            </label>

            <label className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.allow_autonomous_hiring}
                onChange={(e) => patchDraft({ allow_autonomous_hiring: e.target.checked })}
                className="mt-0.5 w-4 h-4 rounded cursor-pointer shrink-0"
              />
              <div className="text-xs">
                <span className="font-bold text-[var(--text-primary)] block">
                  Autonomes Hiring (CEO-Agent)
                </span>
                <span className="text-[var(--text-muted)]">
                  CEO-Agent darf bei Bedarf temporäre Spezial-Agenten anlegen und das Budget aufteilen.
                </span>
              </div>
            </label>
          </div>
        </div>

        {/* Footer: Task-Presets links, Abbrechen + Erstellen rechts */}
        <footer className="px-6 py-3 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <select
              value={selectedPresetKey}
              onChange={(e) => setSelectedPresetKey(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-base)] text-xs font-mono text-[var(--text-primary)] min-w-[190px] cursor-pointer"
            >
              <option value="">Vorlage / Preset wählen...</option>
              {presets.length > 0 && (
                <optgroup label="Eigene Task-Presets">
                  {presets.map((p) => (
                    <option key={p.name} value={`user:${p.name}`}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {playbooks.length > 0 && (
                <optgroup label="System-Vorlagen (Playbooks)">
                  {playbooks.map((pb) => (
                    <option key={pb.id} value={`pb:${pb.id}`}>
                      {pb.title} ({pb.category || "Workflow"})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            <Button
              variant="secondary"
              size="sm"
              onClick={handleLoadPreset}
              disabled={!selectedPresetKey}
              title="Ausgewähltes Preset laden"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Öffnen
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSavePreset}
              title="Aktuelle Einstellungen als wiederverwendbares Preset speichern"
            >
              <Save className="w-3.5 h-3.5" />
              Speichern
            </Button>
            {selectedPresetKey.startsWith("user:") && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleDeletePreset}
                title="Ausgewähltes Preset löschen"
              >
                <Trash2 className="w-3.5 h-3.5 text-[#d42a2b]" />
              </Button>
            )}
            {presetNotice && <span className="text-xs font-mono text-[var(--text-muted)] ml-1">{presetNotice}</span>}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose} disabled={busy || uploading}>
              {t("view.operations.action_cancel", "Abbrechen")}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleSubmit()}
              disabled={busy || uploading || !draft.title.trim()}
            >
              <Check className="w-3.5 h-3.5" />
              {uploading
                ? "Lade Anhang hoch..."
                : busy
                  ? "Erstelle..."
                  : t("ui.operations_kanban.create_task", "Aufgabe erstellen")}
            </Button>
          </div>
        </footer>
      </div>
    </div>
  );
}
