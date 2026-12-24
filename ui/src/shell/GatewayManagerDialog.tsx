/**
 * GatewayManagerDialog — nativer Hermes-Gateway-Manager (P5d).
 *
 * Ersetzt den generierten GatewayManagerModalView-Dialog. Alle Aktionen
 * laufen direkt gegen /api/v1/gateway/{list,start,stop,autostart,config,
 * stop-all}. Nach jeder Änderung wird die Liste neu geladen, das
 * Agenten-Widget per DOM-IDs (wie bisheriger Bus-Port) sowie per
 * `archon:gateway-updated`-Event aktualisiert.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Cpu, OctagonX, Play, RefreshCw, Square } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";

interface GatewayProfile {
  id: string;
  status: string;
  autostart?: boolean;
  last_used?: string | null;
}

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

/** Widget in der (noch generierten) Agentenansicht synchron halten. */
function updateWidgetDom(profiles: GatewayProfile[]): void {
  const running = profiles.filter((p) => p.status === "running").length;
  const badge = document.getElementById("gateway-widget-status-badge");
  if (badge) badge.textContent = `${running} Aktiv`;
  const stateEl = document.getElementById("gateway-widget-profile-state");
  const nameEl = document.getElementById("gateway-widget-current-profile");
  const toggleBtn = document.getElementById("btn-gateway-toggle-active") as HTMLButtonElement | null;
  if (nameEl) {
    const activePid = nameEl.textContent?.trim() || "";
    const obj = profiles.find((p) => p.id === activePid);
    const isRunning = obj?.status === "running";
    if (stateEl) {
      stateEl.innerHTML = isRunning
        ? '<span style="color:#10b981;font-weight:700">● Läuft</span>'
        : '<span style="color:#94a3b8">○ Gestoppt</span>';
    }
    if (toggleBtn) {
      if (activePid === "default") {
        toggleBtn.disabled = true;
        toggleBtn.textContent = "Master Aktiv";
      } else {
        toggleBtn.disabled = false;
        toggleBtn.textContent = isRunning ? "Stoppen" : "Starten";
      }
    }
  }
}

export function GatewayManagerDialog() {
  const [profiles, setProfiles] = useState<GatewayProfile[]>([]);
  const [idleTimeout, setIdleTimeout] = useState(30);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/gateway/list", { credentials: "same-origin" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json().catch(() => ({}))) as {
        profiles?: GatewayProfile[];
        idle_timeout_minutes?: number;
      };
      if (!aliveRef.current) return;
      const list = Array.isArray(data.profiles) ? data.profiles : [];
      setProfiles(list);
      if (typeof data.idle_timeout_minutes === "number") setIdleTimeout(data.idle_timeout_minutes);
      updateWidgetDom(list);
      window.dispatchEvent(new CustomEvent("archon:gateway-updated", { detail: { profiles: list } }));
    } catch (e) {
      if (aliveRef.current) setError(`Gateway-Profile konnten nicht geladen werden: ${e instanceof Error ? e.message : "Fehler"}`);
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function post(path: string, body?: Record<string, unknown>, busyKey?: string): Promise<boolean> {
    if (busyKey) setBusyId(busyKey);
    setError(null);
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { detail?: string; message?: string };
        throw new Error(data.detail || data.message || `HTTP ${res.status}`);
      }
      await load();
      return true;
    } catch (e) {
      setError(`Fehler: ${e instanceof Error ? e.message : "Fehler"}`);
      return false;
    } finally {
      if (busyKey) setBusyId(null);
    }
  }

  async function saveIdleTimeout(): Promise<void> {
    const v = Math.trunc(Number(idleTimeout));
    if (!Number.isFinite(v) || v < 1) {
      setError("Ungültige Minutenangabe (mindestens 1).");
      return;
    }
    await post("/api/v1/gateway/config", { idle_timeout_minutes: v }, "__config__");
  }

  const runningCount = profiles.filter((p) => p.status === "running").length;

  return (
    <Modal
      open
      onClose={closeDialog}
      size="lg"
      title={
        <span className="inline-flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[var(--ds-accent)]" aria-hidden />
          Gateway Manager
        </span>
      }
      subtitle={loading ? "Lade Profile …" : `${runningCount} aktiv · ${profiles.length} Profile total`}
      footer={
        <>
          <Button
            variant="danger"
            size="sm"
            disabled={runningCount <= 1 || busyId !== null}
            onClick={() => void post("/api/v1/gateway/stop-all", undefined, "__stopall__")}
          >
            <OctagonX className="w-3.5 h-3.5" aria-hidden />
            Alle stoppen (außer Default)
          </Button>
          <span className="ml-auto text-xs text-[var(--ds-text-muted)] font-mono font-sans!">Archon OS v2.0 · Hermes Control</span>
        </>
      }
    >
      <div id="gateway-manager-modal" className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="text-[var(--text-secondary)] font-medium">Auto-Stop nach Inaktivität:</span>
          <Input
            type="number"
            min={1}
            max={480}
            value={idleTimeout}
            onChange={(e) => setIdleTimeout(Number(e.target.value))}
            className="w-16 text-center font-mono font-sans!"
            aria-label="Auto-Stop nach Inaktivität in Minuten"
          />
          <span className="text-[var(--ds-text-muted)]">Minuten</span>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => void saveIdleTimeout()}
            disabled={busyId === "__config__"}
          >
            Speichern
          </Button>
          <span className="ml-auto text-xs text-[var(--ds-text-muted)] italic">Autostart-Profile bleiben immer aktiv</span>
          <Button variant="ghost" size="icon" onClick={() => void load()} title="Aktualisieren" aria-label="Aktualisieren">
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
          </Button>
        </div>

        {error && (
          <div role="alert" className="rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs font-mono font-sans! text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-[1fr_auto_auto_auto] gap-3 px-3 py-1.5 text-xs font-bold text-[var(--ds-text-muted)] uppercase tracking-wider border-b border-[var(--ds-border)] font-mono font-sans!">
          <span>Profil</span>
          <span className="w-20 text-center">Status</span>
          <span className="w-20 text-center">Autostart</span>
          <span className="w-24 text-center">Aktion</span>
        </div>

        <div className="space-y-1" aria-live="polite">
          {loading && profiles.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--ds-text-muted)] font-mono font-sans!">Lade Profile …</div>
          ) : profiles.length === 0 && !error ? (
            <div className="py-8 text-center text-xs text-[var(--ds-text-muted)] font-mono font-sans!">Keine Profile gefunden.</div>
          ) : (
            profiles.map((p) => {
              const id = p.id || "";
              const isDefault = id === "default";
              const isRunning = p.status === "running";
              const auto = Boolean(p.autostart) || isDefault;
              const busy = busyId === id;
              return (
                <div
                  key={id}
                  className={`grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 px-3 py-2 rounded-xl transition ${
                    isRunning
                      ? "bg-[var(--ds-bg-subtle)] dark:bg-[var(--ds-bg-subtle)] border border-[var(--ds-border)] dark:border-[var(--ds-border)]"
                      : "bg-[var(--ds-bg-subtle)] border border-transparent hover:border-[var(--ds-border)]"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${isRunning ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.5)] animate-pulse" : "bg-[var(--ds-bg-subtle)] dark:bg-slate-600"}`}
                    />
                    <span className={`text-xs truncate font-mono font-sans! ${isRunning ? "text-[var(--ds-text-primary)] font-bold" : "text-[var(--text-secondary)] font-semibold"}`}>
                      {id}
                      {isDefault && (
                        <span className="ml-1.5 text-xs font-bold text-[var(--ds-accent)] dark:text-[var(--ds-accent)] bg-[var(--ds-bg-subtle)] dark:bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 rounded border border-[var(--ds-border)] dark:border-[color-mix(in_srgb,var(--ds-accent)_35%,transparent)]">
                          MASTER
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="w-20 text-center">
                    <span
                      className={`inline-block text-xs font-bold font-mono font-sans! px-2 py-0.5 rounded-full ${
                        isRunning ? "bg-[var(--ds-bg-subtle)] dark:bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]" : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] "
                      }`}
                    >
                      {isRunning ? "Running" : "Stopped"}
                    </span>
                  </div>
                  <div className="w-20 flex justify-center">
                    <button
                      type="button"
                      disabled={isDefault || busy}
                      aria-label={`Autostart für ${id} ${auto ? "deaktivieren" : "aktivieren"}`}
                      aria-pressed={auto}
                      onClick={() => void post("/api/v1/gateway/autostart", { profile_id: id, autostart: !p.autostart }, id)}
                      className={`relative w-8 h-4 rounded-full transition-colors ${auto ? "bg-[var(--ds-text-primary)]" : "bg-[var(--ds-bg-subtle)] dark:bg-slate-600"} ${isDefault || busy ? "opacity-50 cursor-default" : "cursor-pointer"}`}
                    >
                      <span className={`absolute top-0.5 ${auto ? "translate-x-4" : "translate-x-0.5"} left-0.5 w-3 h-3 bg-[var(--ds-bg-surface)] rounded-full transition-transform`} />
                    </button>
                  </div>
                  <div className="w-24 flex justify-center">
                    {isDefault ? (
                      <span className="text-xs text-[var(--ds-text-muted)] font-mono font-sans! italic">immer aktiv</span>
                    ) : isRunning ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={busy}
                        onClick={() => void post("/api/v1/gateway/stop", { profile_id: id }, id)}
                        className="!text-[var(--ds-danger)] dark:!text-[var(--ds-danger)] hover:!bg-[var(--ds-bg-subtle)]"
                      >
                        <Square className="w-3 h-3" aria-hidden />
                        Stop
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="xs"
                        disabled={busy}
                        onClick={() => void post("/api/v1/gateway/start", { profile_id: id }, id)}
                        className="!text-[var(--ds-success)] dark:!text-[var(--ds-success)] hover:!bg-[var(--ds-bg-subtle)]"
                      >
                        <Play className="w-3 h-3" aria-hidden />
                        Start
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
}
