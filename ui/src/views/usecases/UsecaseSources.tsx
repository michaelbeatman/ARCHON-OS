/** Reiter „Quellen“: an und aus, neue registrieren, einzelne Adresse als Usecase aufnehmen. */

import { useState } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import { Button, ConfirmDialog, Hint, Input, Pane, Select, Switch } from "@/components/ui";
import { ApiError, apiFetch, type UsecaseSource } from "@/lib/api";
import { FIELD_CLASS, TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import { formatDateTime, safeExternalUrl, SOURCE_KINDS, USECASE_API } from "./shared";

export interface UsecaseSourcesProps {
  sources: UsecaseSource[];
  lastScout: string | null;
  onChanged: () => void;
  onNotify: (message: string) => void;
}

const reason = (err: unknown) => (err instanceof ApiError ? `${err.status}: ${err.message}` : err instanceof Error ? err.message : "unbekannt");

export function UsecaseSources({ sources, lastScout, onChanged, onNotify }: UsecaseSourcesProps) {
  const [busy, setBusy] = useState("");
  const [problem, setProblem] = useState("");
  const [removing, setRemoving] = useState<UsecaseSource | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState("manual");
  const [single, setSingle] = useState("");

  const run = async (key: string, failed: string, task: () => Promise<unknown>) => {
    setBusy(key);
    setProblem("");
    try {
      await task();
      onChanged();
      return true;
    } catch (err) {
      setProblem(`${failed} (${reason(err)})`);
      return false;
    } finally {
      setBusy("");
    }
  };
  const path = (s: UsecaseSource) => `${USECASE_API}/sources/${encodeURIComponent(s.id)}`;
  const patch = (s: UsecaseSource, body: { enabled: boolean; default_rating?: number }) =>
    void run(s.id, `„${s.name}“ wurde nicht geändert.`, () => apiFetch(path(s), { method: "PATCH", body }));

  return (
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="min-h-0 space-y-2 lg:overflow-y-auto lg:pr-1">
        {problem ? <Hint tone="bad">{problem}</Hint> : null}
        {sources.map((s) => {
          const link = safeExternalUrl(s.url);
          return (
            <Pane key={s.id} className="flex flex-wrap items-center gap-3 px-3.5 py-2.5">
              <Switch checked={s.enabled === true} disabled={busy !== ""} aria-label={`${s.name} ein- oder ausschalten`} onCheckedChange={(enabled) => patch(s, { enabled })} />
              <div className="min-w-[200px] flex-1">
                <p className="truncate text-[13px] font-semibold">{s.name}</p>
                <p className="text-xs text-[var(--ds-text-muted)]">
                  {[SOURCE_KINDS.find((k) => k.id === s.kind)?.label ?? s.kind, `${s.entry_count ?? 0} Einträge`, s.last_scanned ? `zuletzt ${formatDateTime(s.last_scanned)}` : ""].filter(Boolean).join(", ")}
                </p>
                {s.note ? <p className="text-xs text-[var(--ds-text-muted)]">{s.note}</p> : null}
              </div>
              <label className="flex items-center gap-1.5 text-xs text-[var(--ds-text-muted)]">
                Bewertung
                <Select value={String(s.default_rating ?? 0)} disabled={busy !== ""} onChange={(e) => patch(s, { enabled: s.enabled === true, default_rating: Number(e.target.value) })}>
                  <option value="0">automatisch</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {"★".repeat(n)}
                    </option>
                  ))}
                </Select>
              </label>
              {link ? (
                <a href={link} target="_blank" rel="noopener noreferrer" aria-label={`${s.name} öffnen`} className="text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]">
                  <ExternalLink className="h-4 w-4" />
                </a>
              ) : null}
              <Button variant="ghost" disabled={busy !== ""} aria-label={`${s.name} entfernen`} onClick={() => setRemoving(s)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </Pane>
          );
        })}
        {sources.length ? null : <p className="text-[13px] text-[var(--ds-text-muted)]">Noch keine Quelle registriert.</p>}
        {lastScout ? <p className="pt-1 text-xs text-[var(--ds-text-muted)]">Zuletzt gesucht: {formatDateTime(lastScout)}</p> : null}
      </div>
      <div className="min-h-0 space-y-4 lg:overflow-y-auto">
        <Pane className="p-4">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run("add", "Die Quelle wurde nicht registriert.", () => apiFetch(`${USECASE_API}/sources`, { method: "POST", body: { name: name.trim(), url: url.trim(), kind } })).then((ok) => {
                if (!ok) return;
                setName("");
                setUrl("");
                setKind("manual");
              });
            }}
          >
            <h2 className="text-[14px] font-semibold">Quelle hinzufügen</h2>
            <TaskField label="Name" htmlFor="uc-name">
              <Input id="uc-name" value={name} onChange={(e) => setName(e.target.value)} className={FIELD_CLASS} />
            </TaskField>
            <TaskField label="Adresse" htmlFor="uc-url">
              <Input id="uc-url" value={url} placeholder="https://…" onChange={(e) => setUrl(e.target.value)} className={FIELD_CLASS} />
            </TaskField>
            <TaskSelect id="uc-kind" label="Art" value={kind} options={SOURCE_KINDS} hint={kind === "manual" ? "Wird beim Suchen übersprungen." : undefined} onChange={setKind} />
            <Button type="submit" variant="primary" disabled={busy !== "" || !name.trim() || !url.trim()}>
              Registrieren
            </Button>
          </form>
        </Pane>
        <Pane className="p-4">
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void run("url", "Die Adresse wurde nicht aufgenommen.", () => apiFetch(`${USECASE_API}/url`, { method: "POST", body: { url: single.trim() } })).then((ok) => {
                if (!ok) return;
                setSingle("");
                onNotify("Als Usecase aufgenommen und übersetzt.");
              });
            }}
          >
            <h2 className="text-[14px] font-semibold">Einzelne Seite als Usecase</h2>
            <TaskField label="Adresse" htmlFor="uc-single">
              <Input id="uc-single" value={single} placeholder="https://…" onChange={(e) => setSingle(e.target.value)} className={FIELD_CLASS} />
            </TaskField>
            <Button type="submit" disabled={busy !== "" || !single.trim()}>
              {busy === "url" ? "Liest …" : "Als Usecase aufnehmen"}
            </Button>
          </form>
        </Pane>
      </div>
      <ConfirmDialog
        open={removing !== null}
        tone="danger"
        title="Quelle entfernen?"
        description={removing ? `„${removing.name}“ wird nicht mehr durchsucht. Schon gefundene Usecases bleiben.` : ""}
        confirmLabel="Entfernen"
        loading={busy !== ""}
        onClose={() => setRemoving(null)}
        onConfirm={async () => {
          if (removing && (await run(removing.id, `„${removing.name}“ wurde nicht entfernt.`, () => apiFetch(path(removing), { method: "DELETE" })))) setRemoving(null);
        }}
      />
    </div>
  );
}
