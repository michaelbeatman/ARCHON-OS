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
import { OctagonX, Play, RefreshCw, Search, Square } from "lucide-react";
import { Avatar, Button, Chip, ConfirmDialog, Hint, Input, Modal, PillFilter, Select, Switch } from "@/components/ui";
import { apiFetch, type HermesProfileSummary } from "@/lib/api";
import { cn } from "@/lib/cn";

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
  const [people, setPeople] = useState<HermesProfileSummary[]>([]);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"running" | "auto" | "all">("all");
  const [confirmStop, setConfirmStop] = useState(false);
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
    void apiFetch<HermesProfileSummary[]>("/api/hermes/profiles")
      .then((list) => setPeople(Array.isArray(list) ? list : []))
      .catch(() => setPeople([]));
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

  async function saveIdleTimeout(minutes: number): Promise<void> {
    setIdleTimeout(minutes);
    const v = Math.trunc(minutes);
    if (!Number.isFinite(v) || v < 1) {
      setError("Ungültige Minutenangabe (mindestens 1).");
      return;
    }
    await post("/api/v1/gateway/config", { idle_timeout_minutes: v }, "__config__");
  }

  const runningCount = profiles.filter((p) => p.status === "running").length;
  const isAuto = (p: GatewayProfile) => Boolean(p.autostart) || p.id === "default";
  const person = (id: string) => people.find((p) => p.id === id);
  const nameOf = (id: string) => person(id)?.person_name || person(id)?.name || id;
  const needle = query.trim().toLowerCase();
  const visible = profiles
    .filter((p) => filter === "all" || (filter === "running" ? p.status === "running" : isAuto(p)))
    .filter((p) => `${p.id} ${nameOf(p.id)}`.toLowerCase().includes(needle))
    .sort((a, b) => Number(b.status === "running") - Number(a.status === "running") || Number(isAuto(b)) - Number(isAuto(a)) || nameOf(a.id).localeCompare(nameOf(b.id)));
  const minutes = [...new Set([15, 30, 60, 120, 240, idleTimeout])].sort((a, b) => a - b);
  const columns = "grid grid-cols-[minmax(0,1fr)_80px_80px_110px] items-center gap-3";

  return (
    <Modal
      open
      onClose={closeDialog}
      size="lg"
      title="Agenten-Gateway"
      subtitle={loading && !profiles.length ? "Lädt …" : `${runningCount} von ${profiles.length} Agenten ${runningCount === 1 ? "läuft" : "laufen"}`}
      footer={
        <>
          <span className="mr-auto text-xs text-[var(--ds-text-muted)]">Agenten mit Autostart bleiben immer an.</span>
          <Button variant="secondary" disabled={runningCount <= 1 || busyId !== null} onClick={() => setConfirmStop(true)}>
            <OctagonX className="h-4 w-4" aria-hidden />
            Alle anderen stoppen
          </Button>
        </>
      }
    >
      <div id="gateway-manager-modal" className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-[220px]">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Agent suchen" aria-label="Agent suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
          </span>
          <PillFilter<"running" | "auto" | "all">
            items={[
              { id: "running", label: "Läuft", count: runningCount },
              { id: "auto", label: "Autostart", count: profiles.filter(isAuto).length },
              { id: "all", label: "Alle", count: profiles.length },
            ]}
            value={filter}
            onChange={setFilter}
            aria-label="Anzeigen"
          />
          <label className="ml-auto flex items-center gap-2 text-[13px]">
            Stoppt nach
            <Select
              value={String(idleTimeout)}
              disabled={busyId === "__config__"}
              onChange={(e) => void saveIdleTimeout(Number(e.target.value))}
              aria-label="Automatisch stoppen nach"
            >
              {minutes.map((m) => (
                <option key={m} value={m}>
                  {m} Minuten
                </option>
              ))}
            </Select>
          </label>
          <Button variant="ghost" size="icon" onClick={() => void load()} title="Aktualisieren" aria-label="Aktualisieren">
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} aria-hidden />
          </Button>
        </div>

        {error ? <Hint tone="bad">{error}</Hint> : null}

        <div className={cn(columns, "border-b border-[var(--ds-border)] px-2 pb-1 text-xs text-[var(--ds-text-muted)]")}>
          <span>Agent</span>
          <span>Zustand</span>
          <span>Autostart</span>
          <span />
        </div>
        <div aria-live="polite">
          {!visible.length ? <p className="py-6 text-center text-[13px] text-[var(--ds-text-muted)]">{loading ? "Lädt …" : "Niemand gefunden."}</p> : null}
          {visible.map((p) => {
            const isDefault = p.id === "default";
            const isRunning = p.status === "running";
            const busy = busyId === p.id;
            return (
              <div key={p.id} className={cn(columns, "border-b border-[var(--ds-border)] px-2 py-2 last:border-b-0")}>
                <span className="flex min-w-0 items-center gap-3" title={p.id}>
                  <Avatar src={person(p.id)?.avatar} name={nameOf(p.id)} size={32} />
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold">{nameOf(p.id)}</span>
                    <span className="block truncate text-xs text-[var(--ds-text-muted)]">{isDefault ? "Standard, läuft immer mit" : person(p.id)?.name || p.id}</span>
                  </span>
                </span>
                <span className="text-[13px]">{isRunning ? <Chip tone="ok">Läuft</Chip> : "Aus"}</span>
                <Switch
                  checked={isAuto(p)}
                  disabled={isDefault || busy}
                  onCheckedChange={(on) => void post("/api/v1/gateway/autostart", { profile_id: p.id, autostart: on }, p.id)}
                  aria-label={`Autostart für ${nameOf(p.id)}`}
                  className="[&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]"
                />
                {isDefault ? (
                  <span />
                ) : (
                  <Button variant="secondary" size="sm" disabled={busy} onClick={() => void post(`/api/v1/gateway/${isRunning ? "stop" : "start"}`, { profile_id: p.id }, p.id)}>
                    {isRunning ? <Square className="h-3 w-3" aria-hidden /> : <Play className="h-3 w-3" aria-hidden />}
                    {isRunning ? "Stoppen" : "Starten"}
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      <ConfirmDialog
        open={confirmStop}
        onClose={() => setConfirmStop(false)}
        onConfirm={() => {
          setConfirmStop(false);
          void post("/api/v1/gateway/stop-all", undefined, "__stopall__");
        }}
        title="Alle anderen stoppen?"
        description="Alle laufenden Agenten außer Default werden angehalten."
        confirmLabel="Stoppen"
        tone="danger"
      />
    </Modal>
  );
}
