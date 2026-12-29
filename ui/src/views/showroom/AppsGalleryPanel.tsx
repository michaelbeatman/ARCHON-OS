import { useMemo, useState } from "react";
import { AppWindow, ExternalLink, Expand, RefreshCw, Search, ShieldCheck } from "lucide-react";
import { Button, EmptyState, IconTile, Input, ListRow, Modal, Pane, Skeleton } from "@/components/ui";
import type { ShowroomAppEntry } from "@/lib/api";
import { readableName } from "@/lib/readableName";
import { GateHint } from "./Feedback";
import type { ShowroomController } from "./useShowroom";

/**
 * Apps kommen als vollständige HTML-Dokumente und laufen nur in einem abgeschirmten
 * iframe. Ohne `allow-same-origin` erreicht das Dokument weder den Speicher noch die
 * Cookies von Archon.
 */
const APP_SANDBOX = "allow-scripts allow-forms allow-popups";

export function previewUrl(appId: string): string {
  return `/api/views/showroom/preview/app/${encodeURIComponent(appId)}`;
}

function AppFrame({ app, className }: { app: ShowroomAppEntry; className: string }) {
  return (
    <iframe title={app.name ?? app.id} src={previewUrl(app.id)} sandbox={APP_SANDBOX} referrerPolicy="no-referrer" loading="lazy" className={`w-full border-0 bg-white ${className}`} />
  );
}

export function AppsGalleryPanel({ controller }: { controller: ShowroomController }) {
  const [query, setQuery] = useState("");
  const [large, setLarge] = useState(false);
  const [run, setRun] = useState(0);
  const apps = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return controller.apps.filter((app) => `${app.name ?? ""} ${app.id} ${app.folder ?? ""}`.toLowerCase().includes(needle));
  }, [controller.apps, query]);
  const active = controller.activeApp;

  return (
    <div className="grid h-full min-h-0 gap-5 md:grid-cols-[320px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]">
      <div className="flex min-h-0 flex-col gap-2">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Apps suchen" aria-label="Apps suchen" leadingIcon={<Search className="h-4 w-4" />} />
        <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-1">
          {controller.appsError ? <GateHint error={controller.appsError} /> : null}
          {controller.appsLoading && !controller.apps.length ? <Skeleton className="h-24 w-full" /> : null}
          {!controller.appsLoading && !controller.appsError && !apps.length ? (
            <EmptyState title={query ? "Keine App gefunden" : "Noch keine Apps"} description={query ? undefined : "Kleine Web-Apps, die deine Agenten bauen, erscheinen hier."} />
          ) : null}
          {apps.map((app) => (
            <ListRow
              key={app.id}
              selected={active?.id === app.id}
              onClick={() => controller.setActiveApp(app)}
              title={app.name ?? readableName(app.id)}
              sub={app.date}
              lead={<IconTile><AppWindow /></IconTile>}
            />
          ))}
        </div>
      </div>

      {!active ? (
        <Pane className="flex h-full items-center justify-center">
          <EmptyState icon={<AppWindow className="h-6 w-6" />} title="Keine App ausgewählt" description="Wähle links eine App, sie startet dann hier." />
        </Pane>
      ) : (
        <Pane className="flex h-full min-h-[420px] flex-col overflow-hidden">
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--ds-border)] px-4 py-3">
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-[15px] font-semibold" title={active.folder ?? active.id}>{active.name ?? readableName(active.id)}</h2>
              <p className="flex items-center gap-1 text-xs text-[var(--ds-text-muted)]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Läuft abgeschirmt, ohne Zugriff auf deine Daten
              </p>
            </div>
            <Button onClick={() => setRun((n) => n + 1)}>
              <RefreshCw className="h-4 w-4" />
              Neu laden
            </Button>
            <Button size="icon" title="In neuem Tab öffnen" aria-label="In neuem Tab öffnen" onClick={() => window.open(previewUrl(active.id), "_blank", "noopener,noreferrer")}>
              <ExternalLink className="h-4 w-4 shrink-0" />
            </Button>
            <Button variant="primary" onClick={() => setLarge(true)}>
              <Expand className="h-4 w-4" />
              Groß öffnen
            </Button>
          </div>
          {!large ? <AppFrame key={`${active.id}-${run}`} app={active} className="min-h-0 flex-1" /> : null}
          <Modal open={large} onClose={() => setLarge(false)} title={active.name ?? readableName(active.id)} size="2xl">
            <AppFrame key={`${active.id}-${run}`} app={active} className="h-[74vh]" />
          </Modal>
        </Pane>
      )}
    </div>
  );
}
