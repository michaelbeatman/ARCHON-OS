import { useState } from "react";
import { ArrowUpCircle, RefreshCw } from "lucide-react";
import { Button, Hint, Modal } from "@/components/ui";
import { cn } from "@/lib/cn";
import { REBUILD_FAILED, rebuildFailed, rebuilding, updatable, type ToolUpdates, type ToolVersion } from "./toolUpdates";

/** Updates für alle Bausteine auf einmal: abfragen, ansehen, holen. */
export function ToolUpdatesDialog({ open, onClose, updates, nameOf }: { open: boolean; onClose: () => void; updates: ToolUpdates; nameOf: (id: string) => string }) {
  const [failed, setFailed] = useState("");
  const [starting, setStarting] = useState(false);
  const { view, checking, checked } = updates;
  const building = rebuilding(view);
  const ready = updatable(view);
  const images = ready.filter((t) => t.kind === "image");
  const rows = view.items.filter((t) => t.update || t.job || t.error || building.includes(t.id) || rebuildFailed(view, t.id));
  const waitingForHost = !view.host_updater && view.items.some((t) => t.update && t.kind === "image");

  const attempt = async (action: () => Promise<void>) => {
    setFailed("");
    try {
      await action();
    } catch (e) {
      setFailed(e instanceof Error ? e.message : "Das hat nicht geklappt.");
    }
  };

  const line = (t: ToolVersion) => {
    if (building.includes(t.id)) return "Docker-Image wird neu gebaut …";
    if (rebuildFailed(view, t.id)) return REBUILD_FAILED;
    if (t.job && t.job.state !== "done") return t.job.text;
    if (t.update) return `${t.installed} → ${t.latest}`;
    return t.error ?? t.job?.text ?? "";
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Updates für Bausteine"
      footer={
        <>
          <Button onClick={() => void attempt(updates.checkAll)} disabled={checking || view.blocked}>
            <RefreshCw className={cn("h-4 w-4", checking && "animate-spin")} />
            {checking ? "Fragt ab …" : "Nach Updates suchen"}
          </Button>
          <Button
            variant="primary"
            disabled={!ready.length || starting}
            onClick={async () => {
              setStarting(true);
              await attempt(() => updates.install(ready));
              setStarting(false);
            }}
          >
            <ArrowUpCircle className="h-4 w-4" />
            {ready.length > 1 ? `Alle ${ready.length} aktualisieren` : ready.length ? `${nameOf(ready[0]!.id)} aktualisieren` : "Alle aktualisieren"}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-[13px]">
        {view.blocked ? <Hint tone="warn">Strenger Datenschutz ist an. Archon fragt keine Updates ab und lädt nichts.</Hint> : null}
        {failed ? <Hint tone="bad">{failed}</Hint> : null}
        {rows.length ? (
          <ul className="divide-y divide-[var(--ds-border)]">
            {rows.map((t) => (
              <li key={t.id} className="flex items-start gap-3 py-2">
                <span className="min-w-0 flex-1 font-semibold">{nameOf(t.id)}</span>
                <span className={cn("max-w-[60%] text-right break-words", t.job?.state === "error" || rebuildFailed(view, t.id) ? "text-red-600" : "text-[var(--ds-text-muted)]")}>{line(t)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[var(--ds-text-muted)]">{checked ? "Alles ist aktuell." : "Archon fragt erst nach, wenn du auf „Nach Updates suchen“ klickst."}</p>
        )}
        {ready.length ? (
          <p className="text-[var(--ds-text-muted)]">
            Die neuen Versionen hat noch niemand für Archon geprüft. Die Versionshinweise stehen beim einzelnen Baustein, dort geht es auch zurück zur alten Version.
            {images.length ? ` Für ${images.map((t) => nameOf(t.id)).join(", ")} wird das Docker-Image neu gebaut, danach startet Archon kurz neu.` : ""}
          </p>
        ) : null}
        {waitingForHost ? <Hint tone="warn">Programme im Docker-Image brauchen den Host-Updater: auf dem Rechner scripts/start_host_updater.ps1 starten.</Hint> : null}
      </div>
    </Modal>
  );
}
