/**
 * ExtensionSurfaceView — Gesandboxte Vollbild-Ansicht für ARCX UI-Surfaces (`/ext/<id>`).
 *
 * Lädt ausschließlich freigegebene `iframe_sandbox`-Surfaces unter strikten
 * DSGVO-/Zero-Egress- und Sandbox-Regeln (kein fremdes JS im Archon-DOM).
 */
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Puzzle, RefreshCw, ShieldAlert, SlidersHorizontal } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, PageHeader, PageShell } from "@/components/ui";
import type { ArcxSurfaceItem } from "./arcxTypes";

export interface ExtensionSurfaceViewProps {
  extensionId: string;
  onOpenPlugins?: () => void;
}

export function ExtensionSurfaceView({ extensionId, onOpenPlugins }: ExtensionSurfaceViewProps) {
  const [surface, setSurface] = useState<ArcxSurfaceItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ surfaces?: ArcxSurfaceItem[] }>("/api/arcx/surfaces");
      const found = (res.surfaces ?? []).find((s) => s.id === extensionId) ?? null;
      setSurface(found);
      if (!found) setError(`ARCX-Ansicht „${extensionId}“ nicht gefunden.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "ARCX-Ansicht konnte nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, [extensionId]);

  useEffect(() => {
    void load();
    const onUpdated = () => void load();
    window.addEventListener("archon:aex-updated", onUpdated);
    return () => window.removeEventListener("archon:aex-updated", onUpdated);
  }, [load]);

  const title = surface?.label || surface?.name || extensionId;
  const subtitle = surface?.subtitle || "ARCX v1.1 Sandboxed UI-Surface";
  const canEmbed = Boolean(surface && surface.active && surface.iframe_url && surface.network !== "none");

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={
            <span className="flex items-center gap-2">
              <span className="text-lg">{surface?.icon || "🧩"}</span>
              <span>{title}</span>
            </span>
          }
          subtitle={subtitle}
          badge={
            <div className="flex items-center gap-1.5">
              <Badge tone="info" className="font-mono font-sans! text-xs">
                ARCX Surface
              </Badge>
              {surface && (
                <Badge tone={surface.network === "none" ? "warning" : "neutral"} className="font-mono font-sans! text-xs">
                  Netz: {surface.network}
                </Badge>
              )}
            </div>
          }
          actions={
            <div className="flex items-center gap-1.5">
              {surface?.iframe_url && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => window.open(surface.iframe_url, "_blank", "noopener,noreferrer")}
                  title="In neuem Browser-Tab öffnen"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Extern öffnen
                </Button>
              )}
              <Button variant="secondary" size="xs" onClick={() => setReloadKey((k) => k + 1)} disabled={!canEmbed}>
                <RefreshCw className="h-3.5 w-3.5" />
                Neu laden
              </Button>
              {onOpenPlugins && (
                <Button variant="primary" size="xs" onClick={onOpenPlugins}>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Plugin-Settings
                </Button>
              )}
            </div>
          }
        />
      }
    >
      <div className="flex h-full min-h-0 flex-1 flex-col bg-[var(--ds-bg-page)]">
        {loading ? (
          <div className="flex flex-1 items-center justify-center text-xs text-[var(--ds-text-muted)]">
            Lade ARCX UI-Surface …
          </div>
        ) : error || !surface ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <Puzzle className="h-8 w-8 text-[var(--ds-text-muted)]" />
            <p className="text-sm font-semibold text-[var(--ds-text-primary)]">{error || "Ansicht nicht verfügbar"}</p>
            {onOpenPlugins && (
              <Button variant="primary" size="sm" onClick={onOpenPlugins}>
                Zu Plugins &amp; ARCX Studio
              </Button>
            )}
          </div>
        ) : !surface.active ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <ShieldAlert className="h-8 w-8 text-[var(--ds-warning)]" />
            <p className="text-sm font-semibold text-[var(--ds-text-primary)]">
              UI-Surface für „{title}“ ist aktuell deaktiviert.
            </p>
            <p className="max-w-md text-xs text-[var(--ds-text-muted)]">
              Aktiviere die Extension und den Menüpunkt unter Plugins &rarr; {title} &rarr; Menüpunkt &amp; Ansicht.
            </p>
            {onOpenPlugins && (
              <Button variant="primary" size="sm" onClick={onOpenPlugins}>
                In Plugins aktivieren
              </Button>
            )}
          </div>
        ) : surface.network === "none" || !surface.iframe_url ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
            <ShieldAlert className="h-8 w-8 text-[var(--ds-warning)]" />
            <p className="text-sm font-semibold text-[var(--ds-text-primary)]">
              Zero-Egress / URL-Schutz aktiv
            </p>
            <p className="max-w-md text-xs text-[var(--ds-text-muted)]">
              {!surface.iframe_url
                ? "Es ist noch keine Ansichts-URL (iframe_url) konfiguriert."
                : "Die Netzwerk-Policy steht auf „none“ (Offline). Setze sie in den Plugin-Settings auf „local“ (z. B. 127.0.0.1) oder „allowlist“, um die lokale Oberfläche einzubetten."}
            </p>
            {onOpenPlugins && (
              <Button variant="primary" size="sm" onClick={onOpenPlugins}>
                In Plugin-Settings anpassen
              </Button>
            )}
          </div>
        ) : (
          <iframe
            key={`${surface.id}:${reloadKey}:${surface.iframe_url}`}
            src={surface.iframe_url}
            title={title}
            sandbox="allow-scripts allow-forms allow-downloads allow-popups"
            referrerPolicy="no-referrer"
            className="h-full w-full flex-1 border-0 bg-white"
          />
        )}
      </div>
    </PageShell>
  );
}
