import { useCallback, useEffect, useState } from "react";
import { BookOpen, Play, RefreshCw } from "lucide-react";
import { Badge, Button, Card, EmptyState, Input } from "@/components/ui";
import { apiFetch } from "@/lib/api";

interface PlaybookItem {
  id: string;
  title?: string;
  name?: string;
  category?: string;
  description?: string;
  variables?: string[];
}

export function PlaybooksView() {
  const [items, setItems] = useState<PlaybookItem[]>([]);
  const [selected, setSelected] = useState<PlaybookItem | null>(null);
  const [vars, setVars] = useState<Record<string, string>>({});
  const [runOutput, setRunOutput] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ playbooks?: PlaybookItem[] }>("/api/v1/playbooks");
      const list = Array.isArray(res.playbooks) ? res.playbooks : [];
      setItems(list);
      if (list.length > 0 && !selected) setSelected(list[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Playbooks konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, [selected]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRun = async () => {
    if (!selected) return;
    setRunning(true);
    setError(null);
    setRunOutput(null);
    try {
      const res = await apiFetch<Record<string, unknown>>(
        `/api/v1/playbooks/${encodeURIComponent(selected.id)}/run`,
        { method: "POST", body: { variables: vars } },
      );
      setRunOutput(JSON.stringify(res, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Playbook-Ausführung fehlgeschlagen.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-1.5 text-sm font-bold text-[var(--text-primary)]">
            <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" />
            Playbooks-Studio
          </h1>
          <p className="text-xs text-[var(--text-muted)]">
            Standardisierte operative Abläufe mit Variablen-Editor und direkter Ausführung
          </p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => void load()} disabled={loading}>
          <RefreshCw className="h-3.5 w-3.5" />
          Aktualisieren
        </Button>
      </header>

      {error && <p className="text-xs text-[var(--status-danger)]">{error}</p>}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-[340px_1fr]">
        <Card className="flex min-h-0 flex-col gap-2 overflow-hidden p-3">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-1.5">
            <span className="text-xs font-bold text-[var(--text-primary)]">Katalog</span>
            <Badge tone="neutral">{items.length}</Badge>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {items.map((pb) => (
              <button
                key={pb.id}
                type="button"
                onClick={() => {
                  setSelected(pb);
                  setVars({});
                  setRunOutput(null);
                }}
                className={`w-full rounded-md border p-2.5 text-left transition ${
                  selected?.id === pb.id
                    ? "border-[var(--accent-primary)] bg-[var(--bg-elevated)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)]"
                }`}
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">{pb.title || pb.name || pb.id}</div>
                {pb.category && <div className="mt-0.5 font-mono font-sans! text-xs text-[var(--text-muted)]">{pb.category}</div>}
              </button>
            ))}
          </div>
        </Card>

        <Card className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
          {!selected ? (
            <EmptyState
              icon={<BookOpen className="h-6 w-6" />}
              title="Kein Playbook ausgewählt"
              description="Wähle links ein Playbook aus dem Katalog."
            />
          ) : (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                <div>
                  <h2 className="text-sm font-bold text-[var(--text-primary)]">{selected.title || selected.name || selected.id}</h2>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">{selected.description || "Keine Beschreibung hinterlegt."}</p>
                </div>
                <Button variant="primary" size="sm" onClick={() => void onRun()} disabled={running}>
                  <Play className="h-3.5 w-3.5" />
                  {running ? "Läuft..." : "Ausführen"}
                </Button>
              </div>
              {Array.isArray(selected.variables) && selected.variables.length > 0 && (
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                  {selected.variables.map((v) => (
                    <label key={v} className="flex flex-col gap-1 text-xs font-medium text-[var(--text-secondary)]">
                      <span>{v}</span>
                      <Input
                        value={vars[v] || ""}
                        onChange={(e) => setVars((prev) => ({ ...prev, [v]: e.target.value }))}
                        placeholder={`Wert für ${v}`}
                      />
                    </label>
                  ))}
                </div>
              )}
              {runOutput && (
                <pre className="overflow-x-auto rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 font-mono font-sans! text-xs text-[var(--text-primary)]">
                  {runOutput}
                </pre>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}

export default PlaybooksView;
