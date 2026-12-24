import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckSquare, Plus, Repeat, Save, Square, Trash2 } from "lucide-react";
import { apiFetch, type KanbanTask } from "@/lib/api";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Select } from "@/components/ui";
import { taskTitle } from "@/views/operations/format";

interface SprintTaskRef {
  task_id: string;
  story_points: number;
  priority_rank: number;
  added_at: string;
}

interface DodItem {
  id: string;
  title: string;
  done: boolean;
  created_at: string;
}

interface SprintRetro {
  went_well: string[];
  to_improve: string[];
  action_items: string[];
  notes: string;
  updated_at: string;
}

interface SprintRecord {
  id: string;
  name: string;
  goal: string;
  status: "planning" | "active" | "completed";
  start_date: string;
  end_date: string;
  capacity_points: number;
  total_points: number;
  task_count: number;
  dod_done: number;
  dod_total: number;
  tasks: SprintTaskRef[];
  dod: DodItem[];
  retro: SprintRetro;
}

export interface ScrumPanelProps {
  tasks: readonly KanbanTask[];
  onOpenTask: (taskId: string) => void;
}

const STATUS_BADGE: Record<SprintRecord["status"], { label: string; tone: "neutral" | "success" | "info" }> = {
  planning: { label: "Planung", tone: "neutral" },
  active: { label: "Aktiv", tone: "success" },
  completed: { label: "Abgeschlossen", tone: "info" },
};

export function ScrumPanel({ tasks, onOpenTask }: ScrumPanelProps) {
  const [sprints, setSprints] = useState<SprintRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Neuer Sprint
  const [creating, setCreating] = useState<boolean>(false);
  const [newName, setNewName] = useState<string>("");
  const [newGoal, setNewGoal] = useState<string>("");
  const [newStart, setNewStart] = useState<string>("");
  const [newEnd, setNewEnd] = useState<string>("");
  const [newCap, setNewCap] = useState<string>("20");

  // Backlog-Zuweisung
  const [pickTaskId, setPickTaskId] = useState<string>("");
  const [pickPoints, setPickPoints] = useState<string>("3");

  // DoD-Eingabe
  const [newDodTitle, setNewDodTitle] = useState<string>("");

  // Retro-Draft
  const [retroWell, setRetroWell] = useState<string>("");
  const [retroImprove, setRetroImprove] = useState<string>("");
  const [retroActions, setRetroActions] = useState<string>("");
  const [retroNotes, setRetroNotes] = useState<string>("");

  const taskMap = useMemo(() => {
    const m = new Map<string, KanbanTask>();
    for (const t of tasks) m.set(String(t.id), t);
    return m;
  }, [tasks]);

  const loadSprints = useCallback(async (preferredId?: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ sprints?: SprintRecord[] }>("/api/scrum/sprints");
      const list = Array.isArray(data?.sprints) ? data.sprints : [];
      setSprints(list);
      setSelectedId((prev) => {
        const target = preferredId || prev;
        if (target && list.some((s) => s.id === target)) return target;
        return list[0]?.id ?? "";
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sprints konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSprints();
  }, [loadSprints]);

  const activeSprint = useMemo(
    () => sprints.find((s) => s.id === selectedId) ?? sprints[0] ?? null,
    [sprints, selectedId],
  );

  useEffect(() => {
    if (!activeSprint) return;
    setRetroWell(activeSprint.retro.went_well.join("\n"));
    setRetroImprove(activeSprint.retro.to_improve.join("\n"));
    setRetroActions(activeSprint.retro.action_items.join("\n"));
    setRetroNotes(activeSprint.retro.notes || "");
  }, [activeSprint?.id, activeSprint?.retro.updated_at]);

  const assignedIds = useMemo(
    () => new Set((activeSprint?.tasks ?? []).map((t) => t.task_id)),
    [activeSprint],
  );

  const backlogCandidates = useMemo(
    () => tasks.filter((t) => !assignedIds.has(String(t.id))),
    [tasks, assignedIds],
  );

  const replaceSprint = useCallback((updated: SprintRecord) => {
    setSprints((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
  }, []);

  const handleCreateSprint = async () => {
    if (!newName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ sprint: SprintRecord }>("/api/scrum/sprints", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          goal: newGoal.trim(),
          status: sprints.some((s) => s.status === "active") ? "planning" : "active",
          start_date: newStart.trim(),
          end_date: newEnd.trim(),
          capacity_points: Number(newCap) || 20,
        }),
      });
      setNewName("");
      setNewGoal("");
      setNewStart("");
      setNewEnd("");
      setCreating(false);
      setNotice(`Sprint „${res.sprint.name}“ angelegt.`);
      await loadSprints(res.sprint.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sprint konnte nicht erstellt werden.");
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (status: SprintRecord["status"]) => {
    if (!activeSprint) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ sprint: SprintRecord }>(`/api/scrum/sprints/${encodeURIComponent(activeSprint.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      replaceSprint(res.sprint);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status-Update fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSprint = async () => {
    if (!activeSprint) return;
    setBusy(true);
    try {
      await apiFetch(`/api/scrum/sprints/${encodeURIComponent(activeSprint.id)}`, { method: "DELETE" });
      setNotice(`Sprint „${activeSprint.name}“ entfernt.`);
      await loadSprints();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sprint konnte nicht gelöscht werden.");
    } finally {
      setBusy(false);
    }
  };

  const handleAssignTask = async () => {
    if (!activeSprint || !pickTaskId) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ sprint: SprintRecord }>(
        `/api/scrum/sprints/${encodeURIComponent(activeSprint.id)}/tasks`,
        {
          method: "POST",
          body: JSON.stringify({
            task_id: pickTaskId,
            story_points: Math.max(0, Number(pickPoints) || 1),
            priority_rank: (activeSprint.tasks.length + 1) * 10,
          }),
        },
      );
      replaceSprint(res.sprint);
      setPickTaskId("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Task-Zuweisung fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveTask = async (taskId: string) => {
    if (!activeSprint) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ sprint: SprintRecord }>(
        `/api/scrum/sprints/${encodeURIComponent(activeSprint.id)}/tasks/${encodeURIComponent(taskId)}`,
        { method: "DELETE" },
      );
      replaceSprint(res.sprint);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Entfernen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleAddDod = async () => {
    if (!activeSprint || !newDodTitle.trim()) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ sprint: SprintRecord }>(
        `/api/scrum/sprints/${encodeURIComponent(activeSprint.id)}/dod`,
        {
          method: "POST",
          body: JSON.stringify({ title: newDodTitle.trim() }),
        },
      );
      replaceSprint(res.sprint);
      setNewDodTitle("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "DoD-Eintrag konnte nicht angelegt werden.");
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDod = async (item: DodItem) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ sprint: SprintRecord }>(
        `/api/scrum/dod/${encodeURIComponent(item.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ done: !item.done }),
        },
      );
      replaceSprint(res.sprint);
    } catch (e) {
      setError(e instanceof Error ? e.message : "DoD-Status konnte nicht geändert werden.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDod = async (itemId: string) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ sprint: SprintRecord }>(
        `/api/scrum/dod/${encodeURIComponent(itemId)}`,
        { method: "DELETE" },
      );
      replaceSprint(res.sprint);
    } catch (e) {
      setError(e instanceof Error ? e.message : "DoD-Eintrag konnte nicht gelöscht werden.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveRetro = async () => {
    if (!activeSprint) return;
    setBusy(true);
    try {
      const splitLines = (s: string) =>
        s
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);
      const res = await apiFetch<{ sprint: SprintRecord }>(
        `/api/scrum/sprints/${encodeURIComponent(activeSprint.id)}/retro`,
        {
          method: "PUT",
          body: JSON.stringify({
            went_well: splitLines(retroWell),
            to_improve: splitLines(retroImprove),
            action_items: splitLines(retroActions),
            notes: retroNotes.trim(),
          }),
        },
      );
      replaceSprint(res.sprint);
      setNotice("Sprint-Retrospektive gespeichert.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Retrospektive konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  };

  const capPct = activeSprint
    ? Math.min(100, Math.round((activeSprint.total_points / Math.max(1, activeSprint.capacity_points)) * 100))
    : 0;

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div className="rounded-[var(--radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-danger)]">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-xs text-[var(--ds-success)]">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs font-semibold underline cursor-pointer">
            OK
          </button>
        </div>
      )}

      {/* Sprint-Kopfzeile */}
      <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-elevated)] p-2.5">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <Repeat className="w-4 h-4 text-[var(--ds-accent)]" />
          <span>SCRUM Sprints (M125)</span>
        </div>

        <Select
          value={activeSprint?.id ?? ""}
          onChange={(e) => setSelectedId(e.target.value)}
          className="h-8 w-64 text-xs"
          aria-label="Sprint wählen"
        >
          {sprints.length === 0 && <option value="">Noch kein Sprint angelegt</option>}
          {sprints.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} ({STATUS_BADGE[s.status]?.label ?? s.status})
            </option>
          ))}
        </Select>

        {activeSprint && (
          <>
            <Badge tone={STATUS_BADGE[activeSprint.status]?.tone ?? "neutral"}>
              {STATUS_BADGE[activeSprint.status]?.label ?? activeSprint.status}
            </Badge>
            <Select
              value={activeSprint.status}
              onChange={(e) => void handleStatusChange(e.target.value as SprintRecord["status"])}
              className="h-8 w-36 text-xs"
              aria-label="Sprint-Status ändern"
              disabled={busy}
            >
              <option value="planning">Planung</option>
              <option value="active">Aktiv</option>
              <option value="completed">Abgeschlossen</option>
            </Select>
          </>
        )}

        <div className="ml-auto flex items-center gap-1.5">
          <Button variant="primary" size="xs" onClick={() => setCreating((v) => !v)}>
            <Plus className="w-3.5 h-3.5" />
            Neuer Sprint
          </Button>
          {activeSprint && (
            <Button variant="ghost" size="xs" onClick={() => void handleDeleteSprint()} disabled={busy} title="Sprint löschen">
              <Trash2 className="w-3.5 h-3.5 text-[var(--ds-danger)]" />
            </Button>
          )}
        </div>
      </div>

      {creating && (
        <Card>
          <CardHeader>
            <CardTitle>Neuen Sprint anlegen</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Sprint-Name (z. B. Sprint 14)"
              className="h-8 text-xs"
            />
            <Input
              value={newGoal}
              onChange={(e) => setNewGoal(e.target.value)}
              placeholder="Sprint-Ziel"
              className="h-8 text-xs sm:col-span-2"
            />
            <div className="flex gap-1.5">
              <Input
                type="date"
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                className="h-8 text-xs"
                aria-label="Startdatum"
              />
              <Input
                type="date"
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                className="h-8 text-xs"
                aria-label="Enddatum"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <Input
                type="number"
                min={1}
                max={500}
                value={newCap}
                onChange={(e) => setNewCap(e.target.value)}
                placeholder="Kapazität (SP)"
                className="h-8 w-24 text-xs"
              />
              <Button variant="primary" size="xs" onClick={() => void handleCreateSprint()} disabled={busy || !newName.trim()}>
                Anlegen
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {!loading && !activeSprint && !creating && (
        <Card>
          <CardContent className="py-8 text-center text-xs text-[var(--text-muted)]">
            Noch kein SCRUM-Sprint vorhanden. Klicke oben auf <strong>+ Neuer Sprint</strong>, um Sprint-Ziele, Backlog-Punkte, Definition of Done und Retrospektiven neben dem Kanban-Board zu verwalten.
          </CardContent>
        </Card>
      )}

      {activeSprint && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Spalte 1 & 2: Sprint-Ziel & Priorisiertes Sprint-Backlog */}
          <Card className="lg:col-span-2">
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>{activeSprint.name}</CardTitle>
                <p className="mt-0.5 text-xs text-[var(--text-muted)]">
                  {activeSprint.goal || "Kein Sprint-Ziel hinterlegt."}
                  {(activeSprint.start_date || activeSprint.end_date) && (
                    <span className="ml-2 font-mono font-sans! text-xs">
                      ({activeSprint.start_date || "?"} → {activeSprint.end_date || "?"})
                    </span>
                  )}
                </p>
              </div>
              <div className="text-right text-xs">
                <div className="font-mono font-sans! font-semibold text-[var(--text-primary)]">
                  {activeSprint.total_points} / {activeSprint.capacity_points} SP ({capPct}%)
                </div>
                <div className="mt-1 h-1.5 w-32 overflow-hidden rounded-full bg-[var(--surface-muted)]">
                  <div
                    className="h-full rounded-full bg-[var(--ds-accent)] transition-all"
                    style={{ width: `${capPct}%` }}
                  />
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {/* Task aus Kanban-Backlog in Sprint ziehen */}
              <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2">
                <Select
                  value={pickTaskId}
                  onChange={(e) => setPickTaskId(e.target.value)}
                  className="h-8 flex-1 min-w-[14rem] text-xs"
                  aria-label="Kanban-Task in Sprint aufnehmen"
                >
                  <option value="">Kanban-Aufgabe aus Backlog wählen…</option>
                  {backlogCandidates.map((t) => (
                    <option key={String(t.id)} value={String(t.id)}>
                      {taskTitle(t)} [{t.status || "todo"}]
                    </option>
                  ))}
                </Select>
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={pickPoints}
                  onChange={(e) => setPickPoints(e.target.value)}
                  className="h-8 w-20 text-xs"
                  aria-label="Story Points"
                  title="Story Points"
                />
                <Button variant="primary" size="xs" onClick={() => void handleAssignTask()} disabled={busy || !pickTaskId}>
                  <Plus className="w-3.5 h-3.5" />
                  In Sprint
                </Button>
              </div>

              {/* Zugewiesene Sprint-Tasks */}
              {activeSprint.tasks.length === 0 ? (
                <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                  Noch keine Kanban-Tasks diesem Sprint zugewiesen.
                </p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {activeSprint.tasks.map((ref, idx) => {
                    const kt = taskMap.get(ref.task_id);
                    return (
                      <div
                        key={ref.task_id}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-base)] px-2.5 py-2 text-xs"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenTask(ref.task_id)}
                          className="flex flex-1 items-center gap-2 text-left hover:underline cursor-pointer"
                        >
                          <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">#{idx + 1}</span>
                          <span className="font-medium text-[var(--text-primary)]">
                            {kt ? taskTitle(kt) : ref.task_id}
                          </span>
                          {kt?.status && <Badge tone="neutral">{String(kt.status)}</Badge>}
                        </button>
                        <Badge tone="info">{ref.story_points} SP</Badge>
                        <button
                          type="button"
                          onClick={() => void handleRemoveTask(ref.task_id)}
                          className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--ds-danger)] cursor-pointer"
                          title="Aus Sprint entfernen"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Spalte 3: Definition of Done (DoD) */}
          <Card>
            <CardHeader>
              <CardTitle>
                Definition of Done ({activeSprint.dod_done}/{activeSprint.dod_total})
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <div className="flex flex-col gap-1.5">
                {activeSprint.dod.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] px-2 py-1.5 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => void handleToggleDod(item)}
                      className="flex flex-1 items-center gap-2 text-left cursor-pointer"
                    >
                      {item.done ? (
                        <CheckSquare className="w-4 h-4 shrink-0 text-[var(--ds-success)]" />
                      ) : (
                        <Square className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                      )}
                      <span className={item.done ? "line-through text-[var(--text-muted)]" : "text-[var(--text-primary)]"}>
                        {item.title}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDod(item.id)}
                      className="text-[var(--text-muted)] hover:text-[var(--ds-danger)] cursor-pointer"
                      title="Kriterium entfernen"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-1 flex items-center gap-1.5">
                <Input
                  value={newDodTitle}
                  onChange={(e) => setNewDodTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleAddDod();
                  }}
                  placeholder="Neues DoD-Kriterium…"
                  className="h-8 flex-1 text-xs"
                />
                <Button variant="secondary" size="xs" onClick={() => void handleAddDod()} disabled={busy || !newDodTitle.trim()}>
                  <Plus className="w-3.5 h-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Retrospektive über volle Breite */}
          <Card className="lg:col-span-3">
            <CardHeader className="flex flex-row items-center justify-between">
              <CardTitle>Sprint-Retrospektive</CardTitle>
              <Button variant="primary" size="xs" onClick={() => void handleSaveRetro()} disabled={busy}>
                <Save className="w-3.5 h-3.5" />
                Retrospektive speichern
              </Button>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-[var(--ds-success)]">Lief gut (1 Punkt pro Zeile)</span>
                <textarea
                  value={retroWell}
                  onChange={(e) => setRetroWell(e.target.value)}
                  rows={4}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-base)] p-2 text-xs text-[var(--text-primary)]"
                  placeholder="Was hat im Sprint funktioniert?"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-[var(--ds-warning)]">Verbessern (1 Punkt pro Zeile)</span>
                <textarea
                  value={retroImprove}
                  onChange={(e) => setRetroImprove(e.target.value)}
                  rows={4}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-base)] p-2 text-xs text-[var(--text-primary)]"
                  placeholder="Wo hat es gehakt?"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs">
                <span className="font-semibold text-[var(--ds-text-secondary)]">Action Items (1 Punkt pro Zeile)</span>
                <textarea
                  value={retroActions}
                  onChange={(e) => setRetroActions(e.target.value)}
                  rows={4}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-base)] p-2 text-xs text-[var(--text-primary)]"
                  placeholder="Konkrete Maßnahmen für den nächsten Sprint"
                />
              </label>
              <label className="flex flex-col gap-1 text-xs md:col-span-3">
                <span className="font-semibold text-[var(--text-secondary)]">Notizen</span>
                <Input
                  value={retroNotes}
                  onChange={(e) => setRetroNotes(e.target.value)}
                  placeholder="Kurzes Fazit zur Retrospektive…"
                  className="h-8 text-xs"
                />
              </label>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
