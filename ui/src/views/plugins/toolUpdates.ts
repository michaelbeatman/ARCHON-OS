import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import { requirePasskeyProof } from "@/views/settings/webauthn";

/** Version eines schlanken Bausteins. `image`: steckt im Docker-Image und wird dort neu gebaut. */
export interface ToolVersion {
  id: string;
  kind: "load" | "image";
  installed: string;
  /** Liegt schon hier. Sonst holt Archon das Programm beim ersten Lauf. */
  loaded: boolean;
  /** Leer, solange niemand gefragt hat. */
  latest: string;
  update: boolean;
  /** Dahin geht „Zurück“. Leer, wenn es keine ältere gibt. */
  previous: string;
  notes_url: string;
  error?: string;
  job: { state: "running" | "done" | "error"; text: string } | null;
}

export interface ToolDetail extends ToolVersion {
  notes?: Array<{ version: string; text: string }>;
  blocked?: boolean;
}

interface Overview {
  items: ToolVersion[];
  blocked: boolean;
  host_updater: boolean;
  host_job: { status?: string; action?: string; tools?: string[] };
}

const EMPTY: Overview = { items: [], blocked: false, host_updater: false, host_job: {} };
const POLL_MS = 3000;

/** Bausteine, die der Host-Updater gerade baut. */
export function rebuilding(view: Overview): string[] {
  return view.host_job.status === "running" && view.host_job.action === "rebuild-tools" ? (view.host_job.tools ?? []) : [];
}

/** Der letzte Neubau mit diesem Baustein ist gescheitert. Der Host-Updater hat alles zurückgenommen. */
export function rebuildFailed(view: Overview, id: string): boolean {
  const job = view.host_job;
  return job.status === "error" && job.action === "rebuild-tools" && (job.tools ?? []).includes(id);
}

export const REBUILD_FAILED = "Der Neubau ist fehlgeschlagen. Die bisherige Version läuft weiter.";

/** Was „Alle aktualisieren“ anfasst: ohne Host-Updater bleiben die Programme im Image außen vor. */
export function updatable(view: Overview): ToolVersion[] {
  return view.items.filter((t) => t.update && t.job?.state !== "running" && (t.kind === "load" || view.host_updater));
}

async function proofFor(image: boolean): Promise<string | undefined> {
  if (!image) return undefined;
  const proof = await requirePasskeyProof("default", "system", "arcx_tools_rebuild", "archon-os", true);
  return proof.proofToken ?? undefined;
}

/** Versionen aller schlanken Bausteine. Solange etwas läuft, fragt die Ansicht den eigenen Server nach dem Stand. */
export function useToolUpdates() {
  const [view, setView] = useState<Overview>(EMPTY);
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    try {
      const next = await apiFetch<Overview>("/api/aex/updates", { timeoutMs: 10_000 });
      if (!alive.current) return;
      setView(next);
      setWaiting(next.host_job.status === "running" || next.items.some((t) => t.job?.state === "running"));
    } catch {
      // Während Archon mit dem neuen Image startet, antwortet der Server kurz nicht. Die Abfrage läuft weiter.
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!waiting) return;
    return startVisiblePolling(() => void reload(), POLL_MS);
  }, [waiting, reload]);

  const checkAll = useCallback(async () => {
    setChecking(true);
    try {
      const res = await apiFetch<{ items: ToolVersion[] }>("/api/aex/updates/check", { method: "POST" });
      setView((prev) => ({ ...prev, items: res.items }));
      setChecked(true);
    } finally {
      setChecking(false);
    }
  }, []);

  const install = useCallback(
    async (tools: ToolVersion[]) => {
      const versions = Object.fromEntries(tools.map((t) => [t.id, t.latest]));
      const passkey_proof_token = await proofFor(tools.some((t) => t.kind === "image"));
      await apiFetch("/api/aex/updates/install", { method: "POST", body: { versions, passkey_proof_token } });
      setWaiting(true);
      await reload();
    },
    [reload],
  );

  const rollback = useCallback(
    async (tool: ToolVersion) => {
      const passkey_proof_token = await proofFor(tool.kind === "image");
      await apiFetch(`/api/aex/${encodeURIComponent(tool.id)}/update/rollback`, { method: "POST", body: { passkey_proof_token } });
      if (tool.kind === "image") setWaiting(true);
      await reload();
    },
    [reload],
  );

  return { view, checking, checked, checkAll, install, rollback, reload };
}

export type ToolUpdates = ReturnType<typeof useToolUpdates>;
