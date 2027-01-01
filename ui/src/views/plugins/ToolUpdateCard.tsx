import { useEffect, useState } from "react";
import { ArrowUpCircle, ExternalLink, RotateCcw } from "lucide-react";
import { Button, ConfirmDialog, Hint, MarkdownView } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { REBUILD_FAILED, rebuildFailed, rebuilding, type ToolDetail, type ToolUpdates, type ToolVersion } from "./toolUpdates";

/** Version eines Bausteins. Beim Öffnen fragt Archon die neueste ab, geholt wird sie nur auf Klick. */
export function ToolUpdateCard({ tool, updates }: { tool: ToolVersion; updates: ToolUpdates }) {
  const [detail, setDetail] = useState<ToolDetail | null>(null);
  const [failed, setFailed] = useState("");
  const [asking, setAsking] = useState<"update" | "back" | null>(null);
  const { view, reload } = updates;

  useEffect(() => {
    let current = true;
    setDetail(null);
    apiFetch<ToolDetail>(`/api/aex/${encodeURIComponent(tool.id)}/update`, { timeoutMs: 60_000 })
      .then((res) => {
        if (!current) return;
        setDetail(res);
        // Damit Liste und Knopf oben das gefundene Update auch zeigen.
        void reload();
      })
      .catch((e: unknown) => current && setFailed(e instanceof Error ? e.message : "Abfrage fehlgeschlagen."));
    return () => {
      current = false;
    };
  }, [tool.id, tool.installed, reload]);

  const run = async (action: () => Promise<void>) => {
    setAsking(null);
    setFailed("");
    try {
      await action();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Das hat nicht geklappt.");
    }
  };

  const shown = detail ?? tool;
  const building = rebuilding(view).includes(tool.id);
  const busy = building || tool.job?.state === "running";
  const image = tool.kind === "image";
  const noHost = image && !view.host_updater;
  const notes = detail?.notes ?? [];
  const status = detail?.blocked
    ? "Strenger Datenschutz ist an, Archon fragt keine Updates ab."
    : detail?.error
      ? detail.error
      : !detail && !failed
        ? "Fragt die neueste Version ab …"
        : shown.update
          ? `Version ${shown.latest} ist da.`
          : shown.latest && shown.installed
            ? "Das ist die neueste."
            : "";

  return (
    <section className="space-y-3 rounded-[12px] border border-[var(--ds-border)] p-3" data-testid="tool-update-card">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 text-[13px]">
          <p className="font-semibold">{tool.installed ? `Version ${tool.installed}` : "Nicht im Docker-Image"}</p>
          <p className="text-[var(--ds-text-muted)]">
            {status}
            {!tool.loaded && !image ? " Archon holt das Programm beim ersten Lauf." : ""}
            {!tool.installed ? " Dafür ARCHON_WITH_SLIM_TOOLS=1 in die .env schreiben und Archon neu bauen." : ""}
          </p>
        </div>
        {tool.previous ? (
          <Button variant="ghost" onClick={() => setAsking("back")} disabled={busy || noHost}>
            <RotateCcw className="h-4 w-4" />
            Zurück zu {tool.previous}
          </Button>
        ) : null}
        {shown.update ? (
          <Button variant="primary" onClick={() => setAsking("update")} disabled={busy || noHost}>
            <ArrowUpCircle className="h-4 w-4" />
            Aktualisieren
          </Button>
        ) : null}
      </div>

      {building ? <Hint tone="warn">Das Docker-Image wird neu gebaut. Das kann lange dauern, Archon läuft solange weiter.</Hint> : null}
      {tool.job && !building ? <Hint tone={tool.job.state === "error" ? "bad" : tool.job.state === "done" ? "ok" : "warn"}>{tool.job.text}</Hint> : null}
      {rebuildFailed(view, tool.id) ? <Hint tone="bad">{REBUILD_FAILED}</Hint> : null}
      {failed ? <Hint tone="bad">{failed}</Hint> : null}
      {noHost && (shown.update || tool.previous) ? (
        <Hint tone="warn">Dieses Programm steckt im Docker-Image. Zum Neubauen auf dem Rechner scripts/start_host_updater.ps1 starten.</Hint>
      ) : null}

      {shown.update ? (
        <div className="space-y-2 text-[13px]">
          {notes.length ? (
            <div className="max-h-56 space-y-3 overflow-y-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3">
              {notes.map((n) => (
                <div key={n.version}>
                  <p className="font-semibold">{n.version}</p>
                  <MarkdownView text={n.text || "Keine Hinweise."} />
                </div>
              ))}
            </div>
          ) : null}
          <a href={tool.notes_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium hover:underline">
            <ExternalLink className="h-3.5 w-3.5" />
            {notes.length ? "Alle Versionshinweise" : "Versionshinweise auf GitHub"}
          </a>
        </div>
      ) : null}

      <ConfirmDialog
        open={asking === "update"}
        onClose={() => setAsking(null)}
        onConfirm={() => void run(() => updates.install([{ ...tool, latest: shown.latest }]))}
        title={`Auf Version ${shown.latest} aktualisieren?`}
        description={
          image
            ? "Archon baut das Docker-Image neu und startet danach kurz neu. Schlägt der Bau fehl, läuft die jetzige Version weiter. Diese Version hat noch niemand für Archon geprüft."
            : "Archon holt die Version, startet sie zur Probe und tauscht erst dann. Diese Version hat noch niemand für Archon geprüft. Du kannst zur jetzigen zurück."
        }
        confirmLabel="Aktualisieren"
      />
      <ConfirmDialog
        open={asking === "back"}
        onClose={() => setAsking(null)}
        onConfirm={() => void run(() => updates.rollback(tool))}
        title={`Zurück zu Version ${tool.previous}?`}
        description={image ? "Archon baut das Docker-Image mit der alten Version und startet danach kurz neu." : "Die neuere Version wird entfernt. Du kannst sie später wieder holen."}
        confirmLabel="Zurück"
      />
    </section>
  );
}
