/**
 * Abschaltbare Archon-Module (`backend/module_registry.py`).
 *
 * Ein gemeinsamer Stand für Menü, Seiten und Kalender: `GET /api/v1/modules`
 * wird einmal geladen, `setModuleEnabled` schaltet um und meldet es allen.
 */

import { useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "./api/client";

interface ModuleInfo {
  id: string;
  enabled: boolean;
}

/** Schaltbarer Bereich „Wirtschaft & ERP". */
export const ERP_MODULE = "erp_alpha";

/** `null` = noch nicht geladen. */
let states: ReadonlyMap<string, boolean> | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function publish(next: ReadonlyMap<string, boolean>): void {
  states = next;
  listeners.forEach((notify) => notify());
}

function loadModules(): Promise<void> {
  loading ??= apiFetch<{ modules?: ModuleInfo[] }>("/api/v1/modules")
    .then((data) => publish(new Map((data.modules ?? []).map((m) => [m.id, m.enabled]))))
    .catch(() => publish(states ?? new Map()))
    .finally(() => {
      loading = null;
    });
  return loading;
}

window.addEventListener("archon:auth-changed", () => void loadModules());

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Aktueller Stand aller Module, `null` solange er unbekannt ist. */
export function useModuleStates(): ReadonlyMap<string, boolean> | null {
  const current = useSyncExternalStore(subscribe, () => states);
  useEffect(() => {
    if (states === null) void loadModules();
  }, []);
  return current;
}

export function useModuleEnabled(moduleId: string): boolean {
  return useModuleStates()?.get(moduleId) === true;
}

/** Schaltet ein Modul dauerhaft um (nur Admins). Wirft bei Ablehnung. */
export async function setModuleEnabled(moduleId: string, enabled: boolean): Promise<void> {
  await apiFetch(`/api/v1/modules/${encodeURIComponent(moduleId)}/toggle`, {
    method: "POST",
    body: { enable: enabled },
  });
  publish(new Map(states ?? []).set(moduleId, enabled));
}
