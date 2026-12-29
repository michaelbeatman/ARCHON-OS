/**
 * Zentrale Mobil-Aktionen (Paket 2, Vorbau fuer Jarvis & Senden).
 *
 * Jede Nutzer-Aktion (Vorgang oeffnen, freigeben, ablehnen, beenden,
 * beauftragen, abmelden) liegt hier als eigene Funktion und wird direkt von den
 * Knoepfen in `ui/src/views/mobil/` (und spaeter von Jarvis) aufgerufen.
 */
import { ApiError, apiFetch, type ApprovalRequestItem, type ApprovalRequestsResponse } from "@/lib/api";
import {
  decideForYou,
  fetchForYou,
  fetchForYouGate,
  saveUploadMeta,
  type AttentionItem,
  type ForYouGate,
  type ForYouItem,
  type UploadMeta,
} from "@/lib/api/forYou";
import { approveRequest } from "@/views/approvals/approveRequest";
import { requirePasskeyProof } from "@/views/settings/webauthn";
import { StreamingSha256, sha256HexBytes } from "./sha256";

export const NICHT_ANGEGEBEN = "nicht angegeben";

export class MobilOfflineError extends Error {
  constructor(message = "Keine Verbindung zu Archon.") {
    super(message);
    this.name = "MobilOfflineError";
  }
}

export class ContentChangedError extends Error {
  readonly contentHash?: string;
  constructor(message = "Der Inhalt dieser Freigabe hat sich geändert. Bitte neu prüfen.", contentHash?: string) {
    super(message);
    this.name = "ContentChangedError";
    this.contentHash = contentHash;
  }
}

export interface MobilWaitingItem {
  id: string;
  sourceKind: "for_you" | "approval_request";
  taskId: string | null;
  requestId: string | null;
  title: string;
  shortTitle: string;
  metaLabel: string;
  isVideo: boolean;
  requiresPasskey: boolean;
  who: string;
  avatar?: string;
  why: string;
  exactLabel: string;
  exactText: string;
  exactIsCode: boolean;
  where: string;
  cost: string;
  reversible: string;
  createdAt: string;
  step: number;
  stepsTotal: number;
  contentHash: string;
  forYouItem?: ForYouItem;
  approvalItem?: ApprovalRequestItem;
}

export interface MobilRunningItem {
  id: string;
  kind: "agent" | "task" | "workflow";
  agentId: string;
  name: string;
  task: string;
  state: string;
  pct: number | null;
  canStop: boolean;
  avatar?: string;
  /** Schritte eines Ablaufs mit Stand, falls bekannt. */
  steps?: Array<{ label: string; status: "done" | "active" | "open" }>;
}

export interface MobilFinishedItem {
  id: string;
  title: string;
  time: string;
  name: string;
  avatar?: string;
}

export interface MobilBudgetSummary {
  spentEur: number | null;
  limitEur: number | null;
  label: string;
}

export interface MobilDashboardData {
  waiting: MobilWaitingItem[];
  /** null = nicht lesbar (nicht dasselbe wie leer). */
  attention: AttentionItem[] | null;
  running: MobilRunningItem[];
  budget: MobilBudgetSummary;
  people: Record<string, { name: string; avatar?: string }>;
  finished: MobilFinishedItem[];
  fetchedAt: Date;
}

export interface MobilDecisionReceipt {
  outcome: "approved" | "rejected" | "sent";
  isVideo: boolean;
  title: string;
  detail: string;
  footnote?: string;
}

export interface MobilPasskeyStatus {
  enabled: boolean;
  hasCredentials: boolean;
  count: number;
}

const APPROVALS_API = "/api/operations/approvals";
const PENDING_APPROVAL_STATUSES = new Set(["pending", "first_approved", "escalated", "escalated_blocked"]);

function textOrFallback(val: unknown): string {
  const s = typeof val === "string" ? val.trim() : "";
  return s || NICHT_ANGEGEBEN;
}

export function formatClockDe(raw: string | Date | null | undefined): string {
  if (!raw) return NICHT_ANGEGEBEN;
  if (raw instanceof Date) {
    return `${raw.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
  }
  const num = Number(raw);
  const d =
    Number.isFinite(num) && num > 1_000_000_000
      ? new Date(num < 1e12 ? num * 1000 : num)
      : new Date(String(raw));
  if (Number.isNaN(d.getTime())) return NICHT_ANGEGEBEN;
  return `${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`;
}

function parseJsonRecord(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function mapForYouItem(item: ForYouItem): MobilWaitingItem {
  const isVideo = item.actions.includes("abnehmen");
  const requiresPasskey = Boolean(item.requires_passkey);
  let metaLabel = "Freigeben";
  if (isVideo) {
    metaLabel = "Abnehmen · Video";
  } else if (item.steps_total > 0) {
    metaLabel = `Freigeben · Haltepunkt ${item.step} von ${item.steps_total}`;
  } else if (requiresPasskey) {
    metaLabel = "Freigeben · mit Passkey";
  }
  const exactIsCode = Boolean(item.exact_is_code);
  return {
    id: `fy:${item.id}`,
    sourceKind: "for_you",
    taskId: item.id,
    requestId: item.decision_typ === "permission_gate" ? (item.ref_id || null) : null,
    title: item.topic || item.title || item.id,
    shortTitle: item.topic || item.title || item.id,
    metaLabel,
    isVideo,
    requiresPasskey,
    who: textOrFallback(item.who),
    why: textOrFallback(item.instruction),
    exactLabel: exactIsCode ? "Genau das wird ausgeführt" : "Genauer Inhalt",
    exactText: textOrFallback(item.exact_text),
    exactIsCode,
    where: textOrFallback(item.where),
    cost: textOrFallback(item.cost),
    reversible: textOrFallback(item.reversible),
    createdAt: formatClockDe(item.created_at),
    step: item.step,
    stepsTotal: item.steps_total,
    contentHash: item.content_hash ?? "",
    forYouItem: item,
  };
}

function mapApprovalItem(req: ApprovalRequestItem): MobilWaitingItem {
  const payload = parseJsonRecord(req.payload_json);
  const inner = parseJsonRecord(payload.payload);
  const kind = typeof payload.kind === "string" ? payload.kind : "";
  const command = typeof payload.command === "string" ? payload.command.trim() : "";
  const detail = typeof payload.detail === "string" ? payload.detail.trim() : "";
  const body = typeof payload.body === "string" ? payload.body.trim() : "";
  const requiresPasskey = Boolean(req.requires_passkey);

  let exactText = "";
  let exactIsCode = false;
  if (command) {
    exactText = command;
    exactIsCode = true;
  } else if (Object.keys(inner).length > 0) {
    exactText = JSON.stringify(inner, null, 2);
    exactIsCode = true;
  } else if (body) {
    exactText = body;
  } else if (detail && detail !== req.title) {
    exactText = detail;
  }

  let cost = NICHT_ANGEGEBEN;
  if (typeof req.amount === "number" && req.amount > 0) {
    cost = `${req.amount.toFixed(2).replace(".", ",")} ${req.currency || "EUR"}`;
  } else if (typeof payload.cost === "string" && payload.cost.trim()) {
    cost = payload.cost.trim();
  }

  const whereCandidate =
    (typeof inner.profile_id === "string" && inner.profile_id) ||
    (typeof inner.id === "string" && inner.id) ||
    (typeof payload.where === "string" && payload.where) ||
    (typeof req.domain === "string" && req.domain !== "system" && req.domain ? req.domain : "");

  const revCandidate = typeof payload.reversible === "string" ? payload.reversible : "";

  return {
    id: `apr:${req.id}`,
    sourceKind: "approval_request",
    taskId: req.decision_task_id || (req.id.startsWith("kanban:") ? req.id.slice(7) : null),
    requestId: req.id,
    title: req.title || req.id,
    shortTitle: req.title || req.id,
    metaLabel: requiresPasskey
      ? "Freigeben · mit Passkey"
      : kind
        ? `Freigeben · ${kind.replace(/_/g, " ")}`
        : req.domain
          ? `Freigeben · ${req.domain}`
          : "Freigeben",
    isVideo: false,
    requiresPasskey,
    who: textOrFallback(req.requester_id || req.created_by),
    why: textOrFallback(detail || req.title),
    exactLabel: exactIsCode ? "Genau das wird ausgeführt" : "Genauer Inhalt",
    exactText: textOrFallback(exactText),
    exactIsCode,
    where: textOrFallback(whereCandidate),
    cost,
    reversible: textOrFallback(revCandidate),
    createdAt: formatClockDe(req.created_at),
    step: 0,
    stepsTotal: 0,
    contentHash: req.content_hash ?? "",
    approvalItem: req,
  };
}

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (err instanceof TypeError) return true;
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (err instanceof ApiError && (err.status === 0 || err.status >= 502)) return true;
  return false;
}

function assertOnline(actionLabel: string): void {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new MobilOfflineError(`Keine Verbindung — ${actionLabel} geht erst wieder mit Verbindung.`);
  }
}

async function safeGet<T>(url: string, timeoutMs = 8000): Promise<T | null> {
  try {
    return await apiFetch<T>(url, { timeoutMs });
  } catch {
    return null;
  }
}

export async function loadMobilDashboard(): Promise<MobilDashboardData> {
  assertOnline("Laden");

  let forYouRes: { items?: ForYouItem[]; attention?: AttentionItem[] | null } | null = null;
  let approvalsRes: ApprovalRequestsResponse | null = null;
  let coreFailures = 0;

  const [fyOutcome, aprOutcome, gwRes, profilesRes, kanbanRes, runsRes, statsRes, cfgRes] =
    await Promise.all([
      fetchForYou()
        .then((r) => ({ ok: true as const, data: r }))
        .catch((err) => ({ ok: false as const, err })),
      apiFetch<ApprovalRequestsResponse>(`${APPROVALS_API}/requests?status=open`, { timeoutMs: 12_000 })
        .then((r) => ({ ok: true as const, data: r }))
        .catch((err) => ({ ok: false as const, err })),
      safeGet<{ profiles?: Array<{ id?: string; status?: string }> }>("/api/v1/gateway/list"),
      safeGet<Array<{ id?: string; name?: string; person_name?: string; avatar?: string; runtime_status?: string; status?: string }>>(
        "/api/hermes/profiles",
      ),
      safeGet<{ columns?: Record<string, Array<Record<string, unknown>>> }>("/api/operations/kanban/tasks"),
      safeGet<{ runs?: Array<Record<string, unknown>> }>("/api/v2/workflows/dag/runs?limit=20"),
      safeGet<{ grand_total_cost?: number; trend?: Array<{ date?: string; cost?: number }> }>(
        "/api/guardian/stats?timeframe=24h",
      ),
      safeGet<{ budget_data?: { daily_budget?: number } }>("/api/guardian/config"),
    ]);

  if (fyOutcome.ok) {
    forYouRes = fyOutcome.data;
  } else if (isNetworkFailure(fyOutcome.err)) {
    coreFailures += 1;
  }

  if (aprOutcome.ok) {
    approvalsRes = aprOutcome.data;
  } else if (isNetworkFailure(aprOutcome.err)) {
    coreFailures += 1;
  }

  if (coreFailures >= 2) {
    throw new MobilOfflineError("Archon ist nicht erreichbar.");
  }
  // Eine halbe Liste darf nie wie "nichts wartet" aussehen.
  if (!fyOutcome.ok || !aprOutcome.ok) {
    throw new Error("Die Freigaben konnten nicht vollständig geladen werden.");
  }

  const fyItems = Array.isArray(forYouRes?.items) ? forYouRes.items : [];
  const aprItems = (Array.isArray(approvalsRes?.requests) ? approvalsRes.requests : []).filter((r) =>
    PENDING_APPROVAL_STATUSES.has(String(r.status || "").toLowerCase()),
  );

  // Deduplizierung: For-You-Karten und Gate/Kanban-Eintraege nicht doppelt zeigen.
  const fyTaskIds = new Set(fyItems.map((i) => i.id));
  const fyGateRefs = new Set(
    fyItems.filter((i) => i.decision_typ === "permission_gate" && i.ref_id).map((i) => String(i.ref_id)),
  );
  const waiting: MobilWaitingItem[] = [
    ...fyItems.map(mapForYouItem),
    ...aprItems
      .filter((r) => {
        if (r.decision_task_id && fyTaskIds.has(r.decision_task_id)) return false;
        if (r.id.startsWith("gate-") && fyGateRefs.has(r.id)) return false;
        if (r.id.startsWith("kanban:") && fyTaskIds.has(r.id.slice(7))) return false;
        if (r.id.startsWith("dec:") && fyTaskIds.has(r.id.slice(4))) return false;
        return true;
      })
      .map(mapApprovalItem),
  ];

  // Laufende Aufgaben / Agenten / Workflows zusammentragen
  const profileNames = new Map<string, string>();
  const people: MobilDashboardData["people"] = {};
  if (Array.isArray(profilesRes)) {
    for (const p of profilesRes) {
      if (!p?.id) continue;
      profileNames.set(p.id, String(p.person_name || p.name || p.id));
      people[p.id] = { name: String(p.person_name || p.name || p.id), avatar: p.avatar };
    }
  }
  for (const item of waiting) {
    // Dienste sind keine Personen.
    if (/^workflow[-_]/.test(item.who)) item.who = "Ablauf";
    const person = people[item.who];
    if (!person) continue;
    item.who = person.name;
    item.avatar = person.avatar;
  }

  const running: MobilRunningItem[] = [];
  const seenAgents = new Set<string>();

  const inProgress = Array.isArray(kanbanRes?.columns?.in_progress) ? kanbanRes.columns.in_progress : [];
  for (const t of inProgress) {
    const tid = String(t.id || "");
    const agentId = String(t.assignee || t.assignee_id || "default");
    const name = String(t.assignee_name || profileNames.get(agentId) || agentId);
    seenAgents.add(agentId);
    running.push({
      id: `task:${tid}`,
      kind: "task",
      agentId,
      name,
      task: String(t.title || tid || "Laufende Aufgabe"),
      state: "In Bearbeitung",
      pct: null,
      canStop: true,
      avatar: people[agentId]?.avatar,
    });
  }

  const runs = Array.isArray(runsRes?.runs) ? runsRes.runs : [];
  for (const r of runs) {
    const st = String(r.status || "").toLowerCase();
    if (st !== "running" && st !== "paused") continue;
    const rid = String(r.run_id || "");
    const nodesObj =
      r.nodes && typeof r.nodes === "object" ? (r.nodes as Record<string, Record<string, unknown>>) : {};
    const nodeVals = Object.values(nodesObj);
    const doneNodes = nodeVals.filter((n) => String(n?.status || "").toLowerCase() === "completed").length;
    const pct = nodeVals.length > 0 ? Math.round((doneNodes / nodeVals.length) * 100) : null;
    running.push({
      id: `wf:${rid}`,
      kind: "workflow",
      agentId: String(r.workflow_id || rid),
      name: "Ablauf",
      task: String(r.title || r.workflow_id || rid),
      state: st === "paused" ? "Wartet auf Freigabe" : "Workflow läuft",
      pct,
      canStop: false,
      steps: Object.entries(nodesObj).map(([key, n]) => {
        const status = String(n?.status || "").toLowerCase();
        return {
          label: String(n?.title || n?.name || n?.label || key),
          status: status === "completed" ? "done" : status === "running" || status === "paused" ? "active" : "open",
        };
      }),
    });
  }

  const gwProfiles = Array.isArray(gwRes?.profiles) ? gwRes.profiles : [];
  for (const gw of gwProfiles) {
    const pid = String(gw.id || "");
    if (!pid || gw.status !== "running" || seenAgents.has(pid)) continue;
    running.push({
      id: `gw:${pid}`,
      kind: "agent",
      agentId: pid,
      name: profileNames.get(pid) || pid,
      task: "Gateway aktiv",
      state: pid === "default" ? "Standard-Gateway" : "Aktiv",
      pct: null,
      canStop: pid !== "default",
      avatar: people[pid]?.avatar,
    });
  }

  const today = new Date().toDateString();
  const doneTasks = Array.isArray(kanbanRes?.columns?.done) ? kanbanRes.columns.done : [];
  const finished: MobilFinishedItem[] = doneTasks
    .map((t) => {
      const raw = t.completed_at;
      const num = Number(raw);
      const at = Number.isFinite(num) && num > 0 ? new Date(num < 1e12 ? num * 1000 : num) : new Date(String(raw || ""));
      const agentId = String(t.assignee || t.assignee_id || "");
      return { t, at, agentId };
    })
    .filter((x) => !Number.isNaN(x.at.getTime()) && x.at.toDateString() === today)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, 5)
    .map(({ t, at, agentId }) => ({
      id: String(t.id || ""),
      title: String(t.title || t.id || "Aufgabe"),
      time: formatClockDe(at),
      name: profileNames.get(agentId) || agentId,
      avatar: people[agentId]?.avatar,
    }));

  // Tagesbudget heute
  const todayIso = new Date().toISOString().slice(0, 10);
  const todayTrend = (Array.isArray(statsRes?.trend) ? statsRes.trend : []).find((x) => x.date === todayIso);
  // Ohne Eintrag für heute wurde heute nichts verbraucht.
  const spentUsd = typeof todayTrend?.cost === "number" ? todayTrend.cost : Array.isArray(statsRes?.trend) ? 0 : null;
  const limitUsd = typeof cfgRes?.budget_data?.daily_budget === "number" ? cfgRes.budget_data.daily_budget : null;
  const spentEur = spentUsd !== null ? Math.round(spentUsd * 0.92 * 100) / 100 : null;
  const limitEur = limitUsd !== null ? Math.round(limitUsd * 0.92 * 100) / 100 : null;
  const budgetLabel =
    spentEur !== null && limitEur !== null
      ? `Heute ${spentEur.toFixed(2).replace(".", ",")} € von ${limitEur.toFixed(2).replace(".", ",")} € Tagesbudget`
      : spentEur !== null
        ? `Heute ${spentEur.toFixed(2).replace(".", ",")} € verbraucht`
        : limitEur !== null
          ? `Tagesbudget: ${limitEur.toFixed(2).replace(".", ",")} €`
        : "Tagesbudget nicht angegeben";

  return {
    waiting,
    attention: Array.isArray(forYouRes?.attention) ? forYouRes.attention : null,
    running,
    budget: { spentEur, limitEur, label: budgetLabel },
    people,
    finished,
    fetchedAt: new Date(),
  };
}

export async function loadMobilGateDetail(taskId: string): Promise<ForYouGate> {
  assertOnline("Laden");
  return fetchForYouGate(taskId);
}

/** Aktion 1: Vorgang oeffnen (von Jetzt / Jarvis nutzbar). */
export function openPendingItem(
  item: MobilWaitingItem,
  onOpen: (target: { screen: "freigabe" | "video"; item: MobilWaitingItem }) => void,
): void {
  onOpen({ screen: item.isVideo ? "video" : "freigabe", item });
}

/** Aktion 2: Vorgang freigeben / Video abnehmen (mit Content-Hash & Passkey). */
export async function approveWaitingItem(
  item: MobilWaitingItem,
  options?: { uploadMeta?: UploadMeta | null; gate?: ForYouGate | null },
): Promise<MobilDecisionReceipt> {
  assertOnline("Freigeben");

  if (item.sourceKind === "approval_request" && item.requestId) {
    try {
      const res = await approveRequest(item.requestId, item.contentHash || undefined);
      const msg =
        typeof res?.result?.message === "string" && res.result.message.trim()
          ? res.result.message
          : `Freigabe für „${item.title}“ ausgeführt.`;
      return { outcome: "approved", isVideo: false, title: "Freigegeben", detail: msg };
    } catch (err) {
      if (isNetworkFailure(err)) {
        throw new MobilOfflineError("Keine Verbindung — Freigabe konnte nicht gesendet werden.");
      }
      if (err instanceof Error && err.message.includes("geändert")) {
        throw new ContentChangedError(err.message);
      }
      throw err;
    }
  }

  const taskId = item.taskId || item.id.replace(/^fy:/, "");
  try {
    if (item.isVideo && options?.uploadMeta) {
      await saveUploadMeta(taskId, {
        ...options.uploadMeta,
        title: options.uploadMeta.title.trim() || item.shortTitle || "Kurzvideo",
      });
    }

    let proofToken: string | null = null;
    if (item.requiresPasskey && item.forYouItem?.decision_typ && item.forYouItem?.ref_id) {
      const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
      const uid = String(me.user?.id || me.user?.username || "").trim();
      const query = new URLSearchParams({
        typ: item.forYouItem.decision_typ,
        ref: item.forYouItem.ref_id,
        task_id: taskId,
      });
      const proofMeta = await apiFetch<{ action: string; content_hash?: string }>(
        `/api/decisions/proof-action?${query}`,
      );
      const effectiveHash = item.contentHash || proofMeta.content_hash || "";
      if (item.contentHash && proofMeta.content_hash && item.contentHash !== proofMeta.content_hash) {
        throw new ContentChangedError(
          "Der Inhalt dieser Freigabe hat sich geändert. Bitte neu prüfen.",
          proofMeta.content_hash,
        );
      }
      const proof = await requirePasskeyProof(
        uid,
        "all",
        proofMeta.action,
        item.forYouItem.ref_id,
        true,
        { contentHash: effectiveHash, taskId },
      );
      proofToken = proof.proofToken;
    }

    const res = await decideForYou(taskId, "approve", {
      contentHash: item.contentHash || undefined,
      passkeyProofToken: proofToken,
    });
    const detail =
      res?.ergebnis ||
      (item.isVideo
        ? options?.uploadMeta?.enabled
          ? "Abgenommen. Archon lädt das Video privat zu YouTube hoch."
          : "Das Video liegt fertig in Archon."
        : `„${item.title}“ wurde freigegeben.`);
    return {
      outcome: "approved",
      isVideo: item.isVideo,
      title: item.isVideo ? "Abgenommen" : "Freigegeben",
      detail,
    };
  } catch (err) {
    if (isNetworkFailure(err)) {
      throw new MobilOfflineError("Keine Verbindung — Freigabe konnte nicht gesendet werden.");
    }
    if (err instanceof ApiError && err.status === 409) {
      throw new ContentChangedError("Der Inhalt dieser Freigabe hat sich geändert. Bitte neu prüfen.");
    }
    throw err;
  }
}

/** Aktion 3: Vorgang ablehnen (nie offline vorgemerkt). */
export async function rejectWaitingItem(
  item: MobilWaitingItem,
  reason = "Über Mobil-App abgelehnt",
): Promise<MobilDecisionReceipt> {
  assertOnline("Ablehnen");

  try {
    if (item.sourceKind === "approval_request" && item.requestId) {
      await apiFetch(`${APPROVALS_API}/requests/${encodeURIComponent(item.requestId)}/reject`, {
        method: "POST",
        body: { reason: reason.trim() || "Über Mobil-App abgelehnt" },
      });
    } else {
      const taskId = item.taskId || item.id.replace(/^fy:/, "");
      await decideForYou(taskId, "reject");
    }
    return {
      outcome: "rejected",
      isVideo: item.isVideo,
      title: "Abgelehnt",
      detail: "Es passiert nichts. Der Agent erfährt davon und schlägt etwas anderes vor.",
    };
  } catch (err) {
    if (isNetworkFailure(err)) {
      throw new MobilOfflineError("Keine Verbindung — Ablehnung konnte nicht gesendet werden.");
    }
    throw err;
  }
}

/** Aktion 4: Rueckfrage als Kommentar an den Task senden. */
export async function askQuestionOnItem(item: MobilWaitingItem, text: string): Promise<void> {
  assertOnline("Rückfrage senden");
  const clean = text.trim();
  if (!clean) throw new Error("Bitte eine Nachricht eingeben.");
  if (!item.taskId) {
    throw new Error("Für diesen Vorgang liegt kein verknüpfter Aufgaben-Thread vor.");
  }
  await apiFetch(`/api/operations/kanban/tasks/${encodeURIComponent(item.taskId)}/comments`, {
    method: "POST",
    body: { author: "Owner (Mobil)", body: clean },
  });
}

/** Aktion 5: Laufenden Agenten sofort beenden (kein Fortsetzen). */
export async function stopAgent(target: MobilRunningItem): Promise<void> {
  assertOnline("Beenden");
  await apiFetch("/api/v1/agent/abort", {
    method: "POST",
    body: { agent_id: target.agentId, reason: "Manuell in der Mobil-App beendet" },
  });
  if (target.kind === "agent" && target.agentId && target.agentId !== "default") {
    try {
      await apiFetch("/api/v1/gateway/stop", {
        method: "POST",
        body: { profile_id: target.agentId },
      });
    } catch {
      /* Gateway war ggf. nicht als separates Profil aktiv */
    }
  }
}

/** Aktion 6: Alle laufenden Agenten / Gateways sofort beenden. */
export async function stopAllAgents(running: MobilRunningItem[]): Promise<void> {
  assertOnline("Beenden");
  const uniqueAgents = Array.from(new Set(running.map((r) => r.agentId).filter(Boolean)));
  await Promise.all([
    apiFetch("/api/v1/gateway/stop-all", { method: "POST" }).catch(() => null),
    ...uniqueAgents.map((agentId) =>
      apiFetch("/api/v1/agent/abort", {
        method: "POST",
        body: { agent_id: agentId, reason: "Alle beenden (Mobil-App)" },
      }),
    ),
  ]);
}

/** Aktion 7: Agent beauftragen (Vorbau fuer Jarvis & Senden). */
export async function commissionAgent(params: {
  message: string;
  agentId?: string;
  title?: string;
}): Promise<{ taskId?: string; reply?: string }> {
  assertOnline("Beauftragen");
  const clean = params.message.trim();
  if (!clean) throw new Error("Bitte einen Auftrag eingeben.");
  const res = await apiFetch<{ task_id?: string }>("/api/operations/kanban/tasks", {
    method: "POST",
    body: {
      title: (params.title || clean).slice(0, 140),
      body: clean,
      assignee: params.agentId || "orchestrator",
      column: "todo",
    },
  });
  return { taskId: res?.task_id };
}

/** Aktion 8: Passkey-Status fuer "Mehr" abfragen. */
export async function loadPasskeyStatus(): Promise<MobilPasskeyStatus> {
  const res = await safeGet<{ enabled?: boolean; has_credentials?: boolean; credentials?: unknown[] }>(
    "/api/auth/passkey/config",
  );
  if (!res) return { enabled: false, hasCredentials: false, count: 0 };
  const creds = Array.isArray(res.credentials) ? res.credentials : [];
  return {
    enabled: Boolean(res.enabled),
    hasCredentials: Boolean(res.has_credentials || creds.length > 0),
    count: creds.length,
  };
}

/** Aktion 9: Dieses Handy abmelden. */
export async function logoutDevice(): Promise<void> {
  await apiFetch("/api/auth/logout", { method: "POST" });
}

/* ==========================================================================
 * Paket 4: Bilder, Videos, Links und Prompts senden (Chunked Upload + Diktat)
 * ========================================================================== */

export const MOBIL_CHUNK_SIZE_BYTES = 8 * 1024 * 1024;
export const MOBIL_MAX_UPLOAD_BYTES = 300 * 1024 * 1024;

export type MobilSendKind = "photo" | "video" | "link" | "prompt";
export type MobilTargetType = "eingang" | "agent" | "projekt";

export interface MobilSendTarget {
  key: string;
  type: MobilTargetType;
  id: string;
  label: string;
}

export interface MobilUploadProgress {
  uploadId: string;
  uploadedBytes: number;
  totalBytes: number;
  uploadedChunks: number;
  totalChunks: number;
  percent: number;
}

export interface MobilUploadResult {
  uploadId: string;
  filename: string;
  kind: "photo" | "video";
  size: number;
  sha256: string;
}

interface UploadStatusResponse {
  upload_id: string;
  status: string;
  filename: string;
  kind: "photo" | "video";
  total_size: number;
  chunk_size: number;
  total_chunks: number;
  received_chunks: number[];
  received_bytes: number;
  sha256?: string;
  result?: {
    upload_id: string;
    filename: string;
    kind: "photo" | "video";
    size: number;
    sha256: string;
  };
}

export function formatBytesDe(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace(".", ",")} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(bytes >= 10 * 1024 * 1024 ? 0 : 1).replace(".", ",")} MB`;
}

/** Laedt reale Ziele fuer „Für wen?“ (Eingang, Agenten, Projekte). */
export async function loadSendTargets(): Promise<MobilSendTarget[]> {
  const targets: MobilSendTarget[] = [
    { key: "eingang", type: "eingang", id: "", label: "Eingang" },
  ];
  const [profilesRes, projectsRes] = await Promise.all([
    safeGet<Array<{ id?: string; name?: string; person_name?: string }>>("/api/hermes/profiles"),
    safeGet<{ all?: Array<{ id?: string; title?: string; archived?: boolean }> }>(
      "/api/operations/projects/overview",
    ),
  ]);
  if (Array.isArray(profilesRes)) {
    for (const p of profilesRes) {
      const pid = String(p?.id || "").trim();
      if (!pid || pid === "default") continue;
      const label = String(p.person_name || p.name || pid).trim();
      targets.push({ key: `agent:${pid}`, type: "agent", id: pid, label });
    }
  }
  const projects = Array.isArray(projectsRes?.all) ? projectsRes.all : [];
  for (const pr of projects) {
    if (!pr || pr.archived) continue;
    const id = String(pr.id || "").trim();
    const title = String(pr.title || id).trim();
    if (!id) continue;
    targets.push({
      key: `projekt:${id}`,
      type: "projekt",
      id,
      label: title.toLowerCase().startsWith("projekt ") ? title : `Projekt ${title}`,
    });
  }
  return targets;
}

/** Aktion 10: Datei in 8-MB-Stuecken mit Fortsetzen & SHA-256-Pruefwert hochladen. */
export async function uploadFileChunkedResumable(
  file: File,
  options: {
    target: MobilSendTarget;
    existingUploadId?: string | null;
    signal?: AbortSignal;
    onUploadId?: (uploadId: string) => void;
    onProgress?: (progress: MobilUploadProgress) => void;
  },
): Promise<MobilUploadResult> {
  assertOnline("Hochladen");
  if (file.size <= 0) {
    throw new Error("Die Datei ist leer.");
  }
  if (file.size > MOBIL_MAX_UPLOAD_BYTES) {
    throw new Error("Die Datei ist größer als 300 MB.");
  }

  let status: UploadStatusResponse | null = null;
  if (options.existingUploadId) {
    try {
      status = await apiFetch<UploadStatusResponse>(
        `/api/needs-me/uploads/${encodeURIComponent(options.existingUploadId)}/status`,
        { signal: options.signal },
      );
    } catch (err) {
      if (isNetworkFailure(err)) {
        throw new MobilOfflineError("Keine Verbindung — Upload pausiert.");
      }
      if (!(err instanceof ApiError && (err.status === 404 || err.status === 400))) {
        throw err;
      }
    }
  }

  if (!status) {
    try {
      status = await apiFetch<UploadStatusResponse>("/api/needs-me/uploads/init", {
        method: "POST",
        signal: options.signal,
        body: {
          filename: file.name,
          total_size: file.size,
          chunk_size: MOBIL_CHUNK_SIZE_BYTES,
          target_type: options.target.type,
          target_id: options.target.id,
          content_type: file.type || "",
        },
      });
    } catch (err) {
      if (isNetworkFailure(err)) {
        throw new MobilOfflineError("Keine Verbindung — Hochladen geht erst wieder mit Verbindung.");
      }
      throw err;
    }
  }

  const uploadId = status.upload_id;
  options.onUploadId?.(uploadId);

  if (status.status === "completed" && status.result) {
    options.onProgress?.({
      uploadId,
      uploadedBytes: file.size,
      totalBytes: file.size,
      uploadedChunks: status.total_chunks,
      totalChunks: status.total_chunks,
      percent: 100,
    });
    return {
      uploadId: status.result.upload_id,
      filename: status.result.filename,
      kind: status.result.kind,
      size: status.result.size,
      sha256: status.result.sha256,
    };
  }

  const chunkSize = status.chunk_size || MOBIL_CHUNK_SIZE_BYTES;
  const totalChunks = status.total_chunks;
  const receivedSet = new Set<number>(status.received_chunks || []);
  let uploadedBytes = status.received_bytes || 0;
  let uploadedChunks = receivedSet.size;

  const emitProgress = () => {
    options.onProgress?.({
      uploadId,
      uploadedBytes,
      totalBytes: file.size,
      uploadedChunks,
      totalChunks,
      percent: Math.min(100, Math.round((uploadedBytes / file.size) * 100)),
    });
  };
  emitProgress();

  const fileHasher = new StreamingSha256();
  for (let idx = 0; idx < totalChunks; idx += 1) {
    if (options.signal?.aborted) {
      throw new DOMException("Upload pausiert", "AbortError");
    }
    const start = idx * chunkSize;
    const end = Math.min(file.size, start + chunkSize);
    const sliceBlob = file.slice(start, end);
    const chunkBuf = new Uint8Array(await sliceBlob.arrayBuffer());
    fileHasher.update(chunkBuf);

    if (receivedSet.has(idx)) {
      continue;
    }

    const chunkSha = await sha256HexBytes(chunkBuf);
    try {
      const putRes = await apiFetch<UploadStatusResponse>(
        `/api/needs-me/uploads/${encodeURIComponent(uploadId)}/chunk?index=${idx}`,
        {
          method: "PUT",
          signal: options.signal,
          body: sliceBlob,
          headers: {
            "Content-Type": "application/octet-stream",
            "X-Chunk-Index": String(idx),
            "X-Chunk-Sha256": chunkSha,
          },
        },
      );
      receivedSet.add(idx);
      uploadedChunks = putRes.received_chunks?.length ?? receivedSet.size;
      uploadedBytes = putRes.received_bytes ?? Math.min(file.size, uploadedBytes + chunkBuf.byteLength);
      emitProgress();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err;
      }
      if (isNetworkFailure(err)) {
        throw new MobilOfflineError("Verbindung unterbrochen. Tippe auf Fortsetzen, sobald das Netz zurück ist.");
      }
      throw err;
    }
  }

  const fullSha = fileHasher.digestHex();
  try {
    const done = await apiFetch<{
      upload_id: string;
      filename: string;
      kind: "photo" | "video";
      size: number;
      sha256: string;
    }>(`/api/needs-me/uploads/${encodeURIComponent(uploadId)}/complete`, {
      method: "POST",
      signal: options.signal,
      body: { sha256: fullSha },
    });
    return {
      uploadId: done.upload_id,
      filename: done.filename,
      kind: done.kind,
      size: done.size,
      sha256: done.sha256,
    };
  } catch (err) {
    if (isNetworkFailure(err)) {
      throw new MobilOfflineError("Verbindung beim Abschließen unterbrochen. Tippe auf Fortsetzen.");
    }
    throw err;
  }
}

/** Aktion 11: Unvollstaendigen Upload abbrechen und auf dem Server loeschen. */
export async function abortChunkedUpload(uploadId: string): Promise<void> {
  await apiFetch(`/api/needs-me/uploads/${encodeURIComponent(uploadId)}`, { method: "DELETE" });
}

/** Aktion 12: Material (und nur bei eigenem Prompt einen Auftrag) senden. */
export async function sendMobilMaterial(params: {
  kind: MobilSendKind;
  target: MobilSendTarget;
  uploadId?: string;
  sharedUrl?: string;
  sharedTitle?: string;
  sharedText?: string;
  prompt?: string;
}): Promise<MobilDecisionReceipt> {
  assertOnline("Senden");
  try {
    const res = await apiFetch<{
      stored_as: "material" | "task";
      action_triggered: boolean;
      task_id?: string;
    }>("/api/needs-me/mobil/send", {
      method: "POST",
      body: {
        kind: params.kind,
        upload_id: params.uploadId || "",
        shared_url: params.sharedUrl || "",
        shared_title: params.sharedTitle || "",
        shared_text: params.sharedText || "",
        prompt: params.prompt || "",
        target_type: params.target.type,
        target_id: params.target.id,
      },
    });
    const whereText =
      params.target.type === "eingang"
        ? "Liegt jetzt im Eingang."
        : params.target.type === "agent"
          ? `${params.target.label} hat es bekommen.`
          : `Liegt jetzt bei „${params.target.label}“.`;
    if (res.action_triggered) {
      return {
        outcome: "sent",
        isVideo: false,
        title: "Gesendet",
        detail: whereText,
        footnote: res.task_id
          ? `Dein Auftrag wurde als Aufgabe ${res.task_id} angelegt.`
          : "Dein Auftrag wurde übergeben.",
      };
    }
    return {
      outcome: "sent",
      isVideo: false,
      title: "Abgelegt",
      detail: whereText,
      footnote: "Als Material abgelegt. Ohne eigenen Prompt wurde keine Aktion ausgelöst.",
    };
  } catch (err) {
    if (isNetworkFailure(err)) {
      throw new MobilOfflineError("Keine Verbindung — Senden geht erst wieder mit Verbindung.");
    }
    throw err;
  }
}

/** Aktion 13: Kurze Sprachaufnahme ueber /api/voice/transcribe in Text umwandeln. */
export async function transcribeMobilVoice(audioBlob: Blob, filename = "prompt.webm"): Promise<string> {
  assertOnline("Diktieren");
  const form = new FormData();
  form.append("file", audioBlob, filename);
  form.append("language", "de");
  try {
    const res = await apiFetch<{ text?: string; transcript?: string }>("/api/voice/transcribe", {
      method: "POST",
      body: form,
      timeoutMs: 60_000,
    });
    return String(res?.text || res?.transcript || "").trim();
  } catch (err) {
    if (isNetworkFailure(err)) {
      throw new MobilOfflineError("Keine Verbindung — Diktieren geht erst wieder mit Verbindung.");
    }
    throw err;
  }
}

/* ==========================================================================
 * Paket 5: Jarvis Sprachassistent (/api/jarvis/turn, /status, /config)
 * ========================================================================== */

export type JarvisActionType = "open_pending_item" | "commission_agent" | "stop_agent" | "navigate";

export interface JarvisSuggestedAction {
  action: JarvisActionType;
  label: string;
  note: string;
  params: Record<string, string>;
}

export interface JarvisBudgetState {
  spent_eur: number;
  limit_eur: number;
  remaining_eur: number | null;
  exhausted: boolean;
}

export interface JarvisConfig {
  stt_model: string;
  chat_model: string;
  tts_model: string;
  tts_voice: string;
  tts_enabled: boolean;
  daily_budget_eur: number;
  zdr_enabled: boolean;
}

export interface JarvisModelOption {
  id: string;
  label: string;
  price_hint: string;
}

export interface JarvisStatusResponse {
  status: string;
  enabled: boolean;
  zero_egress_strict: boolean;
  config: JarvisConfig;
  budget: JarvisBudgetState;
  available_models: {
    stt: JarvisModelOption[];
    chat: JarvisModelOption[];
    tts: JarvisModelOption[];
  };
}

export interface JarvisTurnResponse {
  status: string;
  session_id: string;
  transcript: string;
  answer: string;
  suggested_action: JarvisSuggestedAction | null;
  audio_b64: string | null;
  audio_mime: string | null;
  tts_status: string;
  privacy_blocked: boolean;
  budget: JarvisBudgetState;
  models: { stt: string; chat: string; tts: string };
}

export interface JarvisConfigUpdate {
  stt_model?: string;
  chat_model?: string;
  tts_model?: string;
  tts_voice?: string;
  tts_enabled?: boolean;
  daily_budget_eur?: number;
  zdr_enabled?: boolean;
}

/** Aktion 14: Jarvis-Status, Modelle und Tagesbudget laden. */
export async function loadJarvisStatus(): Promise<JarvisStatusResponse | null> {
  return safeGet<JarvisStatusResponse>("/api/jarvis/status");
}

/** Aktion 15: Jarvis-Einstellungen (Modelle, Stimme, Tageslimit) speichern. */
export async function saveJarvisConfig(update: JarvisConfigUpdate): Promise<JarvisStatusResponse> {
  assertOnline("Einstellungen speichern");
  try {
    return await apiFetch<JarvisStatusResponse>("/api/jarvis/config", {
      method: "PUT",
      body: update,
    });
  } catch (err) {
    if (isNetworkFailure(err)) {
      throw new MobilOfflineError("Keine Verbindung — Einstellungen konnten nicht gespeichert werden.");
    }
    throw err;
  }
}

/** Aktion 16: Sprach- oder Textfrage an Jarvis senden (/api/jarvis/turn). */
export async function sendJarvisTurn(params: {
  audioBlob?: Blob | null;
  audioFilename?: string;
  text?: string;
  sessionId?: string;
  ttsEnabled?: boolean;
  language?: string;
}): Promise<JarvisTurnResponse> {
  assertOnline("Jarvis");
  try {
    if (params.audioBlob) {
      const form = new FormData();
      form.append("audio", params.audioBlob, params.audioFilename || "recording.webm");
      if (params.text) form.append("text", params.text);
      form.append("session_id", params.sessionId || "mobil");
      form.append("language", params.language || "de");
      if (typeof params.ttsEnabled === "boolean") {
        form.append("tts_enabled", params.ttsEnabled ? "true" : "false");
      }
      return await apiFetch<JarvisTurnResponse>("/api/jarvis/turn", {
        method: "POST",
        body: form,
        timeoutMs: 75_000,
      });
    }
    return await apiFetch<JarvisTurnResponse>("/api/jarvis/turn", {
      method: "POST",
      body: {
        text: params.text || "",
        session_id: params.sessionId || "mobil",
        language: params.language || "de",
        tts_enabled: params.ttsEnabled,
      },
      timeoutMs: 60_000,
    });
  } catch (err) {
    if (isNetworkFailure(err)) {
      throw new MobilOfflineError("Keine Verbindung — Jarvis braucht Verbindung zu deinem Archon.");
    }
    throw err;
  }
}

/** Aktion 17: Jarvis-Gespraechsverlauf zuruecksetzen. */
export async function resetJarvisSession(sessionId = "mobil"): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  await apiFetch("/api/jarvis/reset", {
    method: "POST",
    body: { session_id: sessionId },
  }).catch(() => null);
}

/* ==========================================================================
 * Paket 3: Web Push Meldungen & Geraeteverwaltung (/api/mobil/push/*)
 * ========================================================================== */

export interface MobilPushCategories {
  approvals: boolean;
  videos: boolean;
  budget: boolean;
  agent_blocked: boolean;
}

export interface MobilPushDevice {
  device_id: string;
  device_label: string;
  endpoint_host: string;
  created_at: string;
  last_seen_at: string;
  is_current: boolean;
  has_session: boolean;
}

export interface MobilPushStatusResponse {
  status: string;
  enabled: boolean;
  user_enabled: boolean;
  public_key: string;
  zero_egress_strict: boolean;
  zero_egress_reason: string;
  quiet_hours_active: boolean;
  categories: MobilPushCategories;
  devices: MobilPushDevice[];
  auth_required: boolean;
}

export interface MobilPushTestResponse {
  status: string;
  sent: number;
  failed: number;
  pruned: number;
  skipped_expired: number;
  blocked_zero_egress: boolean;
  reason?: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    output[i] = rawData.charCodeAt(i);
  }
  return output;
}

function guessDeviceLabel(): string {
  if (typeof navigator === "undefined") return "Handy";
  const ua = navigator.userAgent || "";
  if (/Android/i.test(ua)) return "Android-Handy";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua)) return "iPad";
  return "Browser-Gerät";
}

/** Aktion 18: Web-Push-Status, VAPID-Key und Geraeteliste laden. */
export async function loadPushStatus(): Promise<MobilPushStatusResponse | null> {
  return safeGet<MobilPushStatusResponse>("/api/mobil/push/status");
}

/** Aktion 19: Dieses Geraet fuer Web Push registrieren. */
export async function subscribePushDevice(
  publicKey: string,
  deviceLabel?: string,
): Promise<MobilPushDevice> {
  assertOnline("Meldungen aktivieren");
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) {
    throw new Error("Dieser Browser unterstützt keine Push-Meldungen.");
  }
  if (!publicKey.trim()) {
    throw new Error("Kein öffentlicher Push-Schlüssel verfügbar.");
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error("Meldungen wurden im Browser nicht erlaubt.");
  }
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey.trim()),
    });
  }
  const json = subscription.toJSON();
  const endpoint = String(json.endpoint || "");
  const p256dh = String(json.keys?.p256dh || "");
  const auth = String(json.keys?.auth || "");
  const res = await apiFetch<{ device: MobilPushDevice }>("/api/mobil/push/subscribe", {
    method: "POST",
    body: {
      endpoint,
      keys: { p256dh, auth },
      device_label: (deviceLabel || "").trim() || guessDeviceLabel(),
    },
  });
  return res.device;
}

/** Aktion 20: Push-Einstellungen (An/Aus, Kategorien) speichern. */
export async function savePushPreferences(update: {
  enabled?: boolean;
  categories?: Partial<MobilPushCategories>;
}): Promise<{ enabled: boolean; categories: MobilPushCategories }> {
  assertOnline("Meldungen speichern");
  return apiFetch<{ enabled: boolean; categories: MobilPushCategories }>("/api/mobil/push/preferences", {
    method: "PUT",
    body: update,
  });
}

/** Aktion 21: Testmeldung an ein oder alle eigenen Geraete senden. */
export async function sendPushTest(deviceId?: string): Promise<MobilPushTestResponse> {
  assertOnline("Testmeldung senden");
  return apiFetch<MobilPushTestResponse>("/api/mobil/push/test", {
    method: "POST",
    body: deviceId ? { device_id: deviceId } : {},
  });
}

/** Aktion 22: Geraet abmelden (loescht Push-Abo und beendet dessen Session). */
export async function deletePushDevice(
  deviceId: string,
): Promise<{ deleted: boolean; session_revoked: boolean; is_current: boolean }> {
  assertOnline("Gerät abmelden");
  return apiFetch<{ deleted: boolean; session_revoked: boolean; is_current: boolean }>(
    `/api/mobil/push/devices/${encodeURIComponent(deviceId)}`,
    { method: "DELETE" },
  );
}
