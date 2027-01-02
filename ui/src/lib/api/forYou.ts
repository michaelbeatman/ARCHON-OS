/** Ansicht „Freigaben“ (`/api/needs-me/for-you`, `backend/for_you.py`). */
import { apiFetch } from "./client";
import type { ApprovalRequestItem } from "./approvals";
import type { WorkflowGateContext } from "./kanban";

export type ForYouAction = "entscheiden" | "freigeben" | "aufnehmen" | "clips" | "abnehmen";

export interface ForYouPart {
  action: ForYouAction;
  label: string;
  done: number;
  total: number;
}

export interface ForYouItem {
  id: string;
  source: "workflow" | "card" | "changes";
  title: string;
  topic: string;
  run_id: string;
  node_id: string;
  actions: ForYouAction[];
  instruction: string;
  step: number;
  steps_total: number;
  parts: ForYouPart[];
  ready: boolean;
  warnings: number;
  created_at?: string;
  decision_typ?: string;
  ref_id?: string;
  who?: string;
  exact_text?: string;
  exact_is_code?: boolean;
  where?: string;
  cost?: string;
  reversible?: string;
  requires_passkey?: boolean;
  content_hash?: string;
}

export interface ForYouScene {
  nr: number;
  zeit: string;
  text: string;
  untertitel: string;
  flow_prompt: string;
  recorded: boolean;
  clip: { file: string; bytes: number; mtime: number } | null;
}

export interface ForYouGate {
  item: ForYouItem;
  /** Vor diesem Haltepunkt arbeitet ein Agent, der eine neue Fassung liefern kann. */
  can_change?: boolean;
  /** Bedingungen eines Auftrags an Claude Code, OpenCode oder Codex, vor der Freigabe änderbar. */
  order_form?: OrderForm | null;
  gate_context: WorkflowGateContext;
  hooks: string[];
  hook_index: number | null;
  scenes: ForYouScene[];
  session_id: string;
  clips_folder: string;
  /** Fertig geschnittenes Video, nur in der Endabnahme. */
  video: { file: string; bytes: number; mtime: number } | null;
  /** Angaben für YouTube, nur wenn es ein Video gibt. */
  upload: UploadMeta | null;
}

export interface OrderForm {
  prompt: string;
  model: string;
  max_cost_eur: number;
  minutes: number;
  cost_limit: number;
  minutes_limit: number;
}

export interface UploadMeta {
  title: string;
  description: string;
  hashtags: string;
  enabled: boolean;
}

export interface VideoUpload {
  run_id: string;
  title: string;
  status: "uploading" | "done" | "failed" | "unclear";
  message: string;
  url: string;
}

export interface TopicSuggestion {
  id: string;
  topic: string;
  audience: string;
  why: string;
  trend: string;
  chance: "hoch" | "mittel" | "niedrig";
  /** Gemessene Zahlen in fertigen Sätzen. */
  evidence: string[];
  links: { title: string; url: string }[];
  /** Passende Notizen aus der eigenen Wissensbibliothek. */
  notes: { path: string; name: string; excerpt: string }[];
}

export interface TopicOverview {
  day: string;
  is_today: boolean;
  status: "idle" | "running" | "done" | "failed";
  message: string;
  warnings: string[];
  open: TopicSuggestion[];
  parked: TopicSuggestion[];
}

const BASE = "/api/needs-me/for-you";
const DECIDE_TIMEOUT_MS = 60_000;
const RENDER_TIMEOUT_MS = 300_000;
const CUT_TIMEOUT_MS = 900_000;

const gateUrl = (taskId: string) => `${BASE}/${encodeURIComponent(taskId)}`;

/** Haengende oder zu pruefende Aufgabe ohne Freigabe-Knopf (dieselbe Liste nennt auch Jarvis). */
export interface AttentionItem {
  /** Fehlgeschlagener Auftrag: lässt sich hier wegräumen. */
  dismissable?: boolean;
  id: string;
  /** Karte im Kanban, zu der der Eintrag gehört. */
  task_id?: string;
  kind: string;
  title: string;
  status: string;
  reason: string;
  detail: string;
  agent: string;
  created_at: string;
}

/** Getroffene Entscheidung für den Bereich „Erledigt“. */
export interface DecidedItem {
  id: string;
  title: string;
  typ: string;
  outcome: "freigegeben" | "abgelehnt" | "geaendert";
  wish: string;
  by: string;
  at: string;
}

export interface ForYouOverview {
  items: ForYouItem[];
  attention?: AttentionItem[] | null;
  /** Offene Freigaben, die nicht schon in `items` stehen. */
  approvals?: ApprovalRequestItem[];
  decided?: DecidedItem[];
  uploads?: VideoUpload[];
  topics?: TopicOverview;
}

export const fetchForYou = () => apiFetch<ForYouOverview>(BASE, { timeoutMs: 15_000 });

export const fetchForYouGate = (taskId: string) => apiFetch<ForYouGate>(gateUrl(taskId), { timeoutMs: 20_000 });

/** Legt die Aufnahme an: ein Take je Szene, Szene 1 mit dem gewählten Einstieg. */
export const prepareRecording = (taskId: string, hookIndex: number) =>
  apiFetch<{ session_id: string }>(`${gateUrl(taskId)}/session`, { method: "POST", body: { hook_index: hookIndex } });

export function uploadClip(taskId: string, scene: number, file: File) {
  const form = new FormData();
  form.append("file", file);
  return apiFetch(`${gateUrl(taskId)}/clips/${scene}`, { method: "POST", body: form });
}

export const clipUrl = (taskId: string, clip: { file: string; mtime: number }) =>
  `${gateUrl(taskId)}/clips/${encodeURIComponent(clip.file)}?v=${clip.mtime}`;

/** Rechnet die Stimme zusammen und legt sie neben die Clips. */
export const exportVoice = (sessionId: string) =>
  apiFetch(`/api/voice/studio/sessions/${encodeURIComponent(sessionId)}/render`, {
    method: "POST",
    body: { export_to_inbox: true },
    timeoutMs: RENDER_TIMEOUT_MS,
  });

/** Schneidet das Video neu, nachdem Stimme oder Clips geändert wurden. */
export const recutVideo = (taskId: string) =>
  apiFetch<{ message: string }>(`${gateUrl(taskId)}/cut`, { method: "POST", timeoutMs: CUT_TIMEOUT_MS });

/** Merkt sich die Angaben für YouTube; hochgeladen wird erst nach der Abnahme. */
export const saveUploadMeta = (taskId: string, meta: UploadMeta) =>
  apiFetch(`${gateUrl(taskId)}/upload`, { method: "PUT", body: meta });

/** Ändert den wartenden Auftrag. Gestartet wird erst mit der Freigabe. */
export const saveOrder = (taskId: string, order: Pick<OrderForm, "prompt" | "model" | "max_cost_eur" | "minutes">) =>
  apiFetch<ForYouGate>(`${gateUrl(taskId)}/order`, { method: "PUT", body: order });

export const retryUpload = (runId: string) =>
  apiFetch(`/api/needs-me/uploads/${encodeURIComponent(runId)}/retry`, { method: "POST", timeoutMs: CUT_TIMEOUT_MS });

/** Sucht jetzt neue Themen; die Liste erscheint nach etwa einer Minute. */
export const refreshTopics = () => apiFetch("/api/needs-me/topics/refresh", { method: "POST" });

export const decideTopic = (id: string, action: "start" | "park" | "discard") =>
  apiFetch<{ run_id: string }>(`/api/needs-me/topics/${encodeURIComponent(id)}`, {
    method: "POST",
    body: { action },
    timeoutMs: DECIDE_TIMEOUT_MS,
  });

export const decideForYou = (
  taskId: string,
  decision: "approve" | "reject",
  opts?: { contentHash?: string; passkeyProofToken?: string | null; changeRequest?: string },
) =>
  apiFetch<{ status?: string; ergebnis?: string }>("/api/decisions/decide", {
    method: "POST",
    body: {
      task_id: taskId,
      decision,
      ...(opts?.changeRequest ? { change_request: opts.changeRequest } : {}),
      ...(opts?.contentHash ? { content_hash: opts.contentHash } : {}),
      ...(opts?.passkeyProofToken ? { passkey_proof_token: opts.passkeyProofToken } : {}),
    },
    headers: {
      ...(opts?.contentHash ? { "x-content-hash": opts.contentHash } : {}),
      ...(opts?.passkeyProofToken ? { "x-passkey-proof": opts.passkeyProofToken } : {}),
    },
    timeoutMs: DECIDE_TIMEOUT_MS,
  });

export const dismissForYou = (id: string) => apiFetch(`/api/needs-me/for-you/${encodeURIComponent(id)}/dismiss`, { method: "POST" });

/** Legt einen fehlgeschlagenen Auftrag neu an, er wartet dann wieder auf die Freigabe. */
export const retryForYou = (id: string) => apiFetch(`/api/needs-me/for-you/${encodeURIComponent(id)}/retry`, { method: "POST" });
