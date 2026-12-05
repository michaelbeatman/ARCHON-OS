/**
 * KanbanBoard — datengetriebene Kanban-Spalten mit Auswahl und Bulk-Aktionen.
 *
 * Warum: Die generierte Operations-Ansicht enthält nur Capture-Gerüste ohne
 * Karten und ohne Auswahl-Checkboxen. Dadurch waren `executeBulkMove`,
 * `executeBulkTag` und Zuweisungen nicht ausführbar (keine `task_ids`).
 *
 * Quelle: GET /api/operations/kanban/tasks  -> { columns: {status: Task[]}, counts }
 * Aktionen: POST /api/operations/kanban/bulk
 *   { action: 'move',   task_ids, payload: { status } }
 *   { action: 'tag',    task_ids, payload: { tag, tag_mode } }
 *   { action: 'assign', task_ids, payload: { assignee } }
 * (Payload-Formen aus static/js/operations_kanban.js übernommen.)
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { ensureHost } from "@/views/clearPlaceholder";

interface Task {
  id: string;
  title?: string;
  status?: string;
  assignee?: string;
  assignee_name?: string;
  priority?: string;
  tags?: string[] | string;
}

const STATUS_ORDER: { key: string; label: string; color: string }[] = [
  { key: "triage", label: "Triage", color: "#94a3b8" },
  { key: "todo", label: "To-Do", color: "#F3E8DE" },
  { key: "ready", label: "Bereit", color: "#DDE7D8" },
  { key: "in_progress", label: "In Arbeit", color: "#EED65B" },
  { key: "review", label: "Review", color: "#7CA982" },
  { key: "blocked", label: "Blockiert", color: "#B45046" },
  { key: "done", label: "Fertig", color: "#4A6D88" },
];

const toast = (msg: string) => {
  const id = "archon-kanban-toast";
  document.getElementById(id)?.remove();
  const box = document.createElement("div");
  box.id = id;
  box.textContent = msg;
  box.style.cssText =
    "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;background:#18181b;" +
    "color:#fff;font:600 13px/1.4 -apple-system,Segoe UI,Roboto,sans-serif;padding:10px 18px;" +
    "border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.25)";
  document.body.appendChild(box);
  window.setTimeout(() => box.remove(), 2400);
};

export function KanbanBoard({ viewId }: { viewId: string }) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [columns, setColumns] = useState<Record<string, Task[]> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("todo");
  const [profiles, setProfiles] = useState<{ id: string; name?: string }[]>([]);
  const [assignee, setAssignee] = useState("");
  const [tag, setTag] = useState("");

  useEffect(() => {
    // Kanban-Container kommt auch in Automation/Master-Chat vor (Unter-Tabs).
    let alive = true;
    const find = () => {
      const el = document.getElementById("ops-kanban-columns-container");
      if (el && alive) {
        // Eigener Geschwister-Host: das Capture-Gerüst ("Kanban-Board konnte
        // nicht geladen werden") bleibt unsichtbar und React räumt den Host
        // nicht weg (Portal-Ziele gehören nie React).
        setContainer(ensureHost(el));
        return true;
      }
      return false;
    };
    if (find()) return () => { alive = false; };
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [viewId]);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/operations/kanban/tasks", { headers: { Accept: "application/json" } });
      if (!res.ok) {
        setError(res.status === 401 ? "Login erforderlich" : `Fehler ${res.status}`);
        return;
      }
      const data = await res.json();
      setColumns((data.columns || {}) as Record<string, Task[]>);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Netzwerkfehler");
    }
  }, []);

  useEffect(() => {
    if (!container) return;
    load();
    // Profile für die Zuweisung (gleiche Quelle wie die Profilliste)
    fetch("/api/hermes/profiles", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => {
        const list = Array.isArray(d) ? d : d.profiles || d.items || [];
        setProfiles(list.map((x: { id: string; name?: string }) => ({ id: x.id, name: x.name })));
      })
      .catch(() => setProfiles([]));
  }, [container, load]);

  // Zähler in der vorhandenen Bulk-Leiste mitführen
  useEffect(() => {
    const counter = document.getElementById("ops-kanban-bulk-count");
    if (counter) counter.textContent = `${selected.size} ausgewählt`;
    const bar = document.getElementById("ops-kanban-bulk-toolbar");
    if (bar) (bar as HTMLElement).style.display = selected.size ? "" : "none";
  }, [selected]);

  const allTasks = useMemo(() => Object.values(columns || {}).flat(), [columns]);

  const bulk = async (body: Record<string, unknown>, label: string) => {
    if (!selected.size) {
      toast("Keine Aufgabe ausgewählt");
      return;
    }
    try {
      const res = await fetch("/api/operations/kanban/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task_ids: [...selected], ...body }),
      });
      const data = await res.json().catch(() => ({}));
      toast(res.ok ? `${label}: ${data.updated ?? selected.size} aktualisiert` : `${label} fehlgeschlagen (${res.status})`);
      if (res.ok) {
        setSelected(new Set());
        // Eingaben zurücksetzen, damit die nächste Aktion nicht den alten Wert erbt
        setAssignee("");
        setTag("");
        load();
      }
    } catch {
      toast(`${label}: Netzwerkfehler`);
    }
  };

  if (!container) return null;

  if (error) {
    return createPortal(
      <div className="p-6 text-center text-xs font-mono text-[var(--muted-foreground)]">{error}</div>,
      container,
    );
  }
  if (!columns) {
    return createPortal(
      <div className="p-6 text-center text-xs font-mono text-[var(--muted-foreground)]">Lade Kanban-Aufgaben…</div>,
      container,
    );
  }

  return createPortal(
    <div data-archon-kanban="1" style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
        <span style={{ fontFamily: "ui-monospace, monospace", color: "var(--muted-foreground)" }}>
          {allTasks.length} Aufgaben · {selected.size} ausgewählt
        </span>
        <select
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid var(--border)", fontSize: 12 }}
        >
          {STATUS_ORDER.map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => bulk({ action: "move", payload: { status: target } }, "Verschieben")}
          style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "#18181b", color: "#fff", fontSize: 12, cursor: "pointer" }}
        >
          Verschieben
        </button>
        <input
          value={tag}
          onChange={(e) => setTag(e.target.value)}
          placeholder="Tag"
          style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid var(--border)", fontSize: 12, width: 110 }}
        />
        <button
          type="button"
          onClick={() => bulk({ action: "tag", payload: { tag, tag_mode: "add" } }, "Tag")}
          style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid var(--border)", fontSize: 12, cursor: "pointer" }}
        >
          Tag setzen
        </button>
        <select
          value={assignee}
          onChange={(e) => setAssignee(e.target.value)}
          style={{ padding: "4px 8px", borderRadius: 6, border: "1px solid var(--border)", fontSize: 12, maxWidth: 200 }}
        >
          <option value="">Profil…</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>{p.name || p.id}</option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            if (!assignee) { toast("Kein Profil gewählt"); return; }
            bulk({ action: "assign", payload: { assignee } }, "Zuweisen");
          }}
          style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid var(--border)", fontSize: 12, cursor: "pointer" }}
        >
          Zuweisen
        </button>
        <button
          type="button"
          onClick={() => { setSelected(new Set(allTasks.map((t) => t.id))); }}
          style={{ padding: "4px 10px", borderRadius: 6, border: "1px solid var(--border)", fontSize: 12, cursor: "pointer" }}
        >
          Alle wählen
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: `repeat(${STATUS_ORDER.length}, minmax(0, 1fr))`, gap: 8, flex: 1, minHeight: 0 }}>
        {STATUS_ORDER.map((col) => {
          const items = columns[col.key] || [];
          return (
            <div key={col.key} style={{ background: "var(--secondary)", borderRadius: 10, padding: 8, minWidth: 0, display: "flex", flexDirection: "column", gap: 6, overflow: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: ".05em" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 999, background: col.color }} />
                  {col.label}
                </span>
                <span style={{ fontFamily: "ui-monospace, monospace", color: "var(--muted-foreground)" }}>{items.length}</span>
              </div>
              {items.map((t) => (
                <div
                  key={t.id}
                  style={{
                    display: "block",
                    background: "var(--card)",
                    border: selected.has(t.id) ? "2px solid #18181b" : "1px solid var(--border)",
                    borderRadius: 8,
                    padding: 8,
                    fontSize: 11,
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                    <input
                      type="checkbox"
                      checked={selected.has(t.id)}
                      onChange={() =>
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (next.has(t.id)) next.delete(t.id);
                          else next.add(t.id);
                          return next;
                        })
                      }
                      style={{ marginTop: 2 }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: "var(--foreground)", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {t.title || t.id}
                      </div>
                      <div style={{ color: "var(--muted-foreground)", fontFamily: "ui-monospace, monospace", fontSize: 10 }}>
                        {t.assignee_name || t.assignee || "—"}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>,
    container,
  );
}
