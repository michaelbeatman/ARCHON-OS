import { useMemo, useState } from "react";
import { AppWindow, ExternalLink, RefreshCw, ShieldCheck, X } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ShowroomAppEntry } from "@/lib/api";
import { GateHint, ShowroomBanner } from "./Feedback";
import type { ShowroomController } from "./useShowroom";
import { type TFn, truncate } from "./shared";

/**
 * Micro-app gallery.
 *
 * Apps are served by FastAPI as full HTML documents, so they may only ever run
 * inside a sandboxed iframe. The sandbox attribute is deliberately *stricter*
 * than the backend wrapper (`allow-scripts allow-forms`): no
 * `allow-same-origin`, therefore the document is treated as a unique opaque
 * origin and cannot reach parent storage or Archon cookies.
 */
const APP_SANDBOX = "allow-scripts allow-forms allow-popups";

export function previewUrl(appId: string): string {
  return `/api/views/showroom/preview/app/${encodeURIComponent(appId)}`;
}

export function AppsGalleryPanel({
  controller,
  t,
}: {
  controller: ShowroomController;
  t: TFn;
}) {
  const [query, setQuery] = useState("");

  const apps = controller.apps;

  const filtered = useMemo(() => {
    if (!query.trim()) return apps;
    const needle = query.toLowerCase();
    return apps.filter((app) =>
      `${app.name ?? ""} ${app.id} ${app.folder ?? ""}`.toLowerCase().includes(needle),
    );
  }, [apps, query]);

  const active = controller.activeApp;

  return (
    <div className="grid gap-2 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      {/* list */}
      <div className="flex min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-2.5">
        <div className="flex shrink-0 items-center justify-between gap-1">
          <div className="flex items-center gap-1.5">
            <AppWindow className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <h2 className="font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)] mt-2 h-6 w-[88px] text-[18px]/[24px] light:text-[var(--ds-label)]">
              {t("view.showroom.tab_apps", "Micro-Apps")}
            </h2>
            <Badge tone="neutral" className="font-mono font-sans! text-xs">
              {filtered.length}
            </Badge>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void controller.loadApps()}
            disabled={controller.appsLoading}
            title="Apps neu laden"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", controller.appsLoading && "animate-spin")} />
          </Button>
        </div>

        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Apps filtern…"
          aria-label="Apps filtern"
          className="h-7 shrink-0 text-xs"
        />

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5">
          {controller.appsError ? (
            <GateHint error={controller.appsError} />
          ) : controller.appsLoading && apps.length === 0 ? (
            <div className="space-y-1.5">
              {[0, 1, 2, 3].map((row) => (
                <Skeleton key={row} className="h-10 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-1.5 py-3 text-center font-mono font-sans! text-xs leading-relaxed text-[var(--text-muted)]">
              Keine Micro-Apps gefunden (Ordner builds/apps ist leer).
            </p>
          ) : (
            filtered.map((app) => (
              <AppRow
                key={app.id}
                app={app}
                active={active?.id === app.id}
                onSelect={() => controller.setActiveApp(app)}
              />
            ))
          )}
        </div>
      </div>

      {/* preview */}
      <div className="flex min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
          <div className="min-w-0">
            <p className="truncate font-mono font-sans! text-xs font-bold text-[var(--text-primary)]">
              {active ? (active.name ?? active.id) : "Keine App gewählt"}
            </p>
            <p className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
              {active
                ? `${active.id} · ${active.date ?? "—"}${active.folder ? ` · ${active.folder}` : ""}`
                : "Isolierte Vorschau in einer Sandbox-iframe"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <span
              className="inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--status-success)]"
              title="iframe sandbox ohne allow-same-origin"
            >
              <ShieldCheck className="h-3 w-3" />
              sandboxed
            </span>
            {active && (
              <>
                <a
                  href={previewUrl(active.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-7 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2 font-mono font-sans! text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                >
                  <ExternalLink className="h-3 w-3" />
                  In neuem Tab öffnen
                </a>
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => controller.setActiveApp(null)}
                  title="Vorschau schließen"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>
        </div>

        {active && (
          <ShowroomBanner tone="info">
            Die App läuft isoliert ohne Zugriff auf Cookies oder Storage des Dashboards.
          </ShowroomBanner>
        )}

        <div className="min-h-0 flex-1 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)]">
          {!active ? (
            <EmptyState
              icon={<AppWindow className="h-8 w-8" />}
              title="Keine App ausgewählt"
              description="Wähle links eine Micro-App, um sie in der Sandbox-Vorschau zu starten."
            />
          ) : (
            <iframe
              key={active.id}
              title={t("view.showroom.iframe_title", "Micro-App Vorschau")}
              src={previewUrl(active.id)}
              sandbox={APP_SANDBOX}
              referrerPolicy="no-referrer"
              loading="lazy"
              className="h-full min-h-[520px] w-full border-0 bg-[var(--surface-canvas)]"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function AppRow({
  app,
  active,
  onSelect,
}: {
  app: ShowroomAppEntry;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      title={app.url ?? app.id}
      className={cn(
        "flex w-full cursor-pointer items-center gap-1.5 rounded-[var(--radius-xs)] px-1.5 py-1 text-left transition-colors",
        active
          ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-primary)]"
          : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]",
      )}
    >
      <AppWindow className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0">
        <span className="block truncate font-mono font-sans! text-xs">
          {truncate(app.name ?? app.id, 34)}
        </span>
        <span className="block truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
          {app.date ?? "—"}
        </span>
      </span>
    </button>
  );
}
