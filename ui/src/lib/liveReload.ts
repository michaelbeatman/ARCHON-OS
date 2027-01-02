/** Bereiche, deren Änderung der Server meldet. */
export type LiveArea = "approvals" | "kanban" | "workflows";

const AREAS_BY_EVENT: Record<string, LiveArea[]> = {
  kanban_updated: ["kanban"],
  workflow_node_state: ["workflows"],
  workflow_run_state: ["workflows"],
  approvals_changed: ["approvals"],
  hitl_required: ["approvals"],
};

/** Welche Bereiche ein Ereignis vom Server betrifft; alles andere bleibt ohne Folge. */
export function areasOf(raw: string): LiveArea[] {
  try {
    const event = JSON.parse(raw) as { type?: string; data?: { areas?: LiveArea[] } };
    if (event.type === "data_changed") return Array.isArray(event.data?.areas) ? event.data.areas : [];
    return AREAS_BY_EVENT[event.type ?? ""] ?? [];
  } catch {
    return [];
  }
}

export interface Reloader {
  request: () => void;
  /** Millisekunden seit dem letzten Laden. */
  idleFor: () => number;
  stop: () => void;
}

/**
 * Bündelt Ladewünsche: der erste sofort, weitere frühestens nach `gapMs`, nie zwei gleichzeitig.
 * Braucht der Server lange, wird der Abstand von selbst größer (doppelte Ladezeit).
 */
export function createReloader(run: () => unknown, gapMs: number): Reloader {
  let next = 0;
  let last = Date.now();
  let busy = false;
  let wanted = false;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const start = async () => {
    timer = null;
    wanted = false;
    busy = true;
    const began = Date.now();
    try {
      await run();
    } catch {
      /* Fehler zeigt die Ansicht selbst an. */
    }
    last = Date.now();
    next = last + Math.max(gapMs, 2 * (last - began));
    busy = false;
    if (wanted) request();
  };
  const request = () => {
    if (stopped || timer) return;
    if (busy) {
      wanted = true;
      return;
    }
    const wait = next - Date.now();
    if (wait <= 0) void start();
    else timer = setTimeout(() => void start(), wait);
  };
  return {
    request,
    idleFor: () => Date.now() - last,
    stop: () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
