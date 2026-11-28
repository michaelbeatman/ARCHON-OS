/**
 * Direkter Archon FastAPI Client fuer Next.js 16 (ohne PocketBase-Abhaengigkeit).
 * Routet ueber den Same-Origin-Proxy `/api/archon/*` direkt an Archon OS (Port 8501).
 */

export interface WorkflowTemplate {
  id: string;
  title: string;
  description?: string;
  category?: string;
  nodes: Array<{ id: string; title?: string; type?: string; agent_id?: string; depends_on?: string[] }>;
}

export interface WorkflowRunSummary {
  run_id: string;
  workflow_id: string;
  status: string;
  created_at: number;
  updated_at: number;
}

export interface WorkflowRunDetail extends WorkflowRunSummary {
  nodes: Record<
    string,
    {
      status: string;
      fingerprint: string;
      output: Record<string, unknown>;
      updated_at: number;
    }
  >;
}

export interface DbConsolidationPlan {
  consolidated_active: boolean;
  target_dir: string;
  legacy_files_found: number;
  legacy_files_with_tables: number;
  target_domains: string[];
  domains: Record<
    string,
    {
      target_path: string;
      source_files: string[];
      total_rows: number;
      collisions_resolved: Array<Record<string, string>>;
      table_mappings: Array<{
        source_file: string;
        source_table: string;
        target_table: string;
        row_count: number;
      }>;
    }
  >;
}

const ZERO_TRACE_ID = /^0{32}$/;
const ZERO_SPAN_ID = /^0{16}$/;

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * D16 / R-B6: W3C-Root-Kontext im Browser erzeugen.
 * 128-Bit trace_id + 64-Bit span_id via crypto.getRandomValues, lowercase Hex,
 * niemals die Null-ID. Format: 00-<32hex>-<16hex>-01 (sampled).
 */
export function createTraceparent(): string {
  let traceId = randomHex(16);
  while (ZERO_TRACE_ID.test(traceId)) traceId = randomHex(16);
  let spanId = randomHex(8);
  while (ZERO_SPAN_ID.test(spanId)) spanId = randomHex(8);
  return `00-${traceId}-${spanId}-01`;
}

let activeTracestate: string | null = null;

/**
 * D16/HIGH: aktiver Browser-Kontext aus SSE-Frames. Der Browser darf nicht
 * bei jeder UI-Aktion einen neuen Root würfeln — er forkt die trace_id des
 * auslösenden SSE-Events in eine neue span_id (Kind = client/fork).
 */
const TRACEPARENT_RE = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;
let activeTraceparent: string | null = null;

export function setArchonTraceparent(value: string | null | undefined): void {
  const match = typeof value === 'string' ? TRACEPARENT_RE.exec(value.trim()) : null;
  if (!match || /^0{32}$/.test(match[1]) || /^0{16}$/.test(match[2])) return;
  activeTraceparent = `00-${match[1].toLowerCase()}-${match[2].toLowerCase()}-${match[3].toLowerCase()}`;
}

export function getArchonTraceparent(): string | null {
  return activeTraceparent;
}

/** Kind-Span des aktiven Browser-Kontexts (gleiche trace_id, neue span_id). */
export function forkActiveTraceparent(): string | null {
  if (!activeTraceparent) return null;
  const match = TRACEPARENT_RE.exec(activeTraceparent);
  if (!match) return null;
  let spanId = randomHex(8);
  while (ZERO_SPAN_ID.test(spanId)) spanId = randomHex(8);
  return `00-${match[1]}-${spanId}-${match[3]}`;
}

/** Tracestate aus einer Antwort uebernehmen, damit Folge-Requests sie fortfuehren. */
export function setArchonTracestate(value: string | null | undefined): void {
  const raw = (value || '').trim();
  activeTracestate = raw || null;
}

export function getArchonTracestate(): string | null {
  return activeTracestate;
}

/**
 * D16-M1: X-Trace-Id aus der Antwort uebernehmen. Der Header wird serverseitig
 * ueber CORS exponiert; ohne diese Uebernahme bricht die Korrelation bei
 * direkten Cross-Origin-Calls ab.
 */
let activeTraceId: string | null = null;

export function setArchonTraceId(value: string | null | undefined): void {
  const raw = (value || '').trim();
  activeTraceId = /^[0-9a-f]{32}$/i.test(raw) ? raw.toLowerCase() : null;
}

export function getArchonTraceId(): string | null {
  return activeTraceId;
}

/** P5: Marker + Typen der kausalen Fehlerkette (API ↔ Chat-UI). */
export const TRACE_ERROR_CHAIN_MARKER = 'TRACE_ERROR_CHAIN';

export interface TraceChainCorrelation {
  verification: 'verified' | 'best_effort' | 'missing' | string;
  source: string;
  correlation_id: string;
  detail: string;
}

export interface TraceChainNode {
  span_id: string;
  parent_span_id: string;
  name: string;
  span_type: string;
  status: string;
  status_message: string;
  hop: string;
  correlation: TraceChainCorrelation;
  is_error: boolean;
  orphan_reason?: string;
}

export interface TraceErrorChain {
  trace_id: string;
  chains: TraceChainNode[][];
  error_count: number;
  complete: boolean;
  notes: string[];
}

/** Accepts either the full API payload or the SSE `trace_error_chain` data. */
type TraceChainPayload = Partial<TraceErrorChain> & { chain?: TraceChainNode[] };

const safeMarkerValue = (value: unknown): string =>
  String(value ?? '')
    .split('|').join(' ')
    .split(']').join(' ')
    .split(String.fromCharCode(10)).join(' ')
    .split(String.fromCharCode(13)).join(' ')
    .trim();

/**
 * P5: rendert die Kette als Chat-System-Marker. `best_effort` wird explizit
 * gekennzeichnet; eine fehlende Korrelation wird nie zu einer erfundenen ID.
 */
export function formatTraceChainForChat(payload: TraceChainPayload): string {
  const chains = payload.chains?.length ? payload.chains : (payload.chain ? [payload.chain] : []);
  const traceId = safeMarkerValue(payload.trace_id);
  const complete = payload.complete === true;
  const meta = `[${TRACE_ERROR_CHAIN_MARKER} | trace_id=${traceId || 'unbekannt'} | chains=${chains.length} | complete=${complete ? 'ja' : 'nein'}]`;
  const lines: string[] = [meta];
  for (const chain of chains) {
    chain.forEach((node, index) => {
      const corr = node.correlation || {
        verification: 'missing', source: 'none', correlation_id: '', detail: '',
      };
      const kind = corr.verification === 'verified'
        ? 'verifiziert'
        : corr.verification === 'best_effort'
          ? 'best-effort'
          : 'keine Korrelation';
      const parent = node.parent_span_id || '—';
      const hop = safeMarkerValue(node.hop || node.span_type || 'archon');
      const label = `${'↳ '.repeat(Math.min(index + 1, 6))}${hop}: ${safeMarkerValue(node.name)}`;
      const status = safeMarkerValue(node.status || (node.is_error ? 'ERROR' : 'OK'));
      const external = corr.correlation_id
        ? ` (${safeMarkerValue(corr.source)}=${safeMarkerValue(corr.correlation_id)})`
        : '';
      lines.push(`${label} · span=${safeMarkerValue(node.span_id)} ← parent=${safeMarkerValue(parent)} · ${status} · Korrelation: ${kind}${external}`);
      if (corr.detail) lines.push(`  ${safeMarkerValue(corr.detail)}`);
      if (node.status_message) lines.push(`  Fehler: ${safeMarkerValue(node.status_message)}`);
    });
  }
  for (const note of payload.notes || []) lines.push(`  Hinweis: ${safeMarkerValue(note)}`);
  if (!chains.length) lines.push('  Kein lokaler Trace-Baum gefunden — keine Kette erfunden.');
  return lines.join('\n');
}

/**
 * Zentraler Fetch-Wrapper: injiziert traceparent (+ tracestate, falls vorhanden),
 * ohne bereits gesetzte Header zu ueberschreiben. Ein vom Aufrufer mitgegebener
 * traceparent gewinnt immer (existierender Kontext darf nicht gekappt werden).
 */
export function withTraceHeaders(init?: RequestInit): RequestInit {
  const headers = new Headers(init?.headers);
  if (!headers.has('traceparent')) {
    // Fortsetzung vor Root: existiert ein SSE-Kontext, wird er geforkt.
    const forked = forkActiveTraceparent();
    if (forked) headers.set('traceparent', forked);
    else headers.set('traceparent', createTraceparent());
  }
  const tracestate = getArchonTracestate();
  if (tracestate && !headers.has('tracestate')) headers.set('tracestate', tracestate);
  return { ...init, headers };
}

/** D08/S-8.5: lifecycle-gebundene Requests koennen ein AbortSignal durchreichen. */
function withSignal(init: RequestInit | undefined, signal?: AbortSignal): RequestInit | undefined {
  if (!signal) return init;
  return { ...(init || {}), signal };
}

/** Antwort-Header des Proxy übernehmen (X-Trace-Id ist per CORS exponiert). */
export function adoptArchonTraceResponse(res: Response): void {
  setArchonTraceparent(res.headers.get('traceparent'));
  setArchonTracestate(res.headers.get('tracestate'));
  setArchonTraceId(res.headers.get('X-Trace-Id'));
}

/**
 * F5c/D16: einmalige Installation eines globalen Fetch-Wrappers.
 * Die produktive SPA lädt dieses Modul bislang NICHT (siehe Handoff
 * static/js/auth_gate.js) — die Funktion ist die vorgezogene, testbare
 * Client-Seite für die Verdrahtung im ausgelieferten static/js-Pfad.
 */
let installedArchonTraceFetch = false;

export function installArchonTraceFetch(): void {
  if (installedArchonTraceFetch || typeof window === 'undefined') return;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string'
      ? input
      : input instanceof URL ? input.href : input.url;
    const isApi = url.startsWith('/api/');
    const res = await originalFetch(input, isApi ? withTraceHeaders(init) : init);
    if (isApi) adoptArchonTraceResponse(res);
    return res;
  };
  installedArchonTraceFetch = true;
}

/**
 * D16/R-B6: zentraler Fetch-Wrapper fuer ALLE Browser-Requests (auch die,
 * die nicht ueber `archonFetch` laufen). Injiziert traceparent/tracestate,
 * ohne vom Aufrufer gesetzte Header zu ueberschreiben.
 */
export async function tracedFetch(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, withTraceHeaders(init));
  // Der Proxy gibt den fortgefuehrten Kontext zurueck -> naechster Hop erbt ihn.
  // Explizite Header-Lese: der Kontrakt verlangt alle drei exponierten Header
  // direkt an dieser Stelle (parallel zum globalen Fetch-Wrapper).
  setArchonTraceparent(res.headers.get('traceparent'));
  setArchonTracestate(res.headers.get('tracestate'));
  setArchonTraceId(res.headers.get('X-Trace-Id'));
  return res;
}

export async function archonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const cleanPath = path.replace(/^\/+/, '');
  const headers = new Headers(init?.headers);
  if (!headers.has('content-type')) headers.set('content-type', 'application/json');
  const res = await tracedFetch(`/api/archon/${cleanPath}`, {
    ...init,
    credentials: init?.credentials || 'same-origin',
    headers,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || data.error || data.message || `HTTP ${res.status}`);
  }
  return data as T;
}

export const archonApi = {
  // Executive Cockpit & Operations (ohne PocketBase)
  getSystemHealth: () =>
    archonFetch<{
      status: string;
      services: Record<string, { status: string; latency_ms?: number }>;
    }>('api/system/health'),
  listKanbanTasks: (statusFilter?: string) =>
    archonFetch<{ tasks?: Array<Record<string, unknown>>; items?: Array<Record<string, unknown>> }>(
      `api/operations/kanban/tasks${statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : ''}`
    ),
  moveKanbanTask: (taskId: string, status: string) =>
    archonFetch<Record<string, unknown>>(`api/operations/kanban/tasks/${encodeURIComponent(taskId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  decideHitl: (decisionId: string, decision: 'approve' | 'reject', note = '') => {
    // D16/HIGH: /api/decisions/decide liest traceparent aus dem Body
    // (_consume_sse_trace). Header UND Body muessen dieselbe Kind-Kante tragen.
    const traceparent = forkActiveTraceparent() || createTraceparent();
    const tracestate = getArchonTracestate();
    const body: Record<string, unknown> = {
      task_id: decisionId,
      decision,
      note,
      traceparent,
      ...(tracestate ? { tracestate } : {}),
    };
    return archonFetch<Record<string, unknown>>('api/decisions/decide', {
      method: 'POST',
      headers: {
        traceparent,
        ...(tracestate ? { tracestate } : {}),
      },
      body: JSON.stringify(body),
    });
  },
  listCrmContacts: (limit = 25) =>
    archonFetch<{ contacts?: Array<Record<string, unknown>>; items?: Array<Record<string, unknown>> }>(
      `api/crm/contacts?limit=${limit}`
    ),

  // Workflow & DAG Engine
  listWorkflowTemplates: (signal?: AbortSignal) =>
    archonFetch<{ status: string; templates: WorkflowTemplate[] }>(
      'api/v2/workflows/templates', withSignal(undefined, signal)
    ),
  runWorkflowTemplate: (tplId: string, inputs: Record<string, string> = {}) =>
    archonFetch<{ status: string; run_id: string }>(`api/v2/workflows/templates/${encodeURIComponent(tplId)}/run`, {
      method: 'POST',
      body: JSON.stringify({ inputs }),
    }),
  saveWorkflowTemplate: (template: Record<string, unknown>) =>
    archonFetch<{ status: string; id?: string; template?: WorkflowTemplate }>('api/v2/workflows/templates', {
      method: 'POST',
      body: JSON.stringify(template),
    }),
  listDagRuns: (signal?: AbortSignal) =>
    archonFetch<{ status: string; runs: WorkflowRunSummary[] }>(
      'api/v2/workflows/dag/runs', withSignal(undefined, signal)
    ),
  getDagRun: (runId: string, signal?: AbortSignal) =>
    archonFetch<{ status: string; run: WorkflowRunDetail }>(
      `api/v2/workflows/dag/runs/${encodeURIComponent(runId)}`, withSignal(undefined, signal)
    ),
  resumeDagRun: (runId: string, gateApprovals: Record<string, boolean>) =>
    archonFetch<{ status: string; run_id: string }>(`api/v2/workflows/dag/runs/${encodeURIComponent(runId)}/resume`, {
      method: 'POST',
      body: JSON.stringify({ gate_approvals: gateApprovals }),
    }),

  // P5: kausale Fehlerkette (nur lesend; keine Kanban-/Entscheidungs-Seitenwirkung)
  getMissionControlTraceChain: (taskId: string, signal?: AbortSignal) =>
    archonFetch<TraceErrorChain>(
      `api/mission-control/tasks/${encodeURIComponent(taskId)}/trace-chain`,
      withSignal(undefined, signal)
    ),

  // DB Consolidation (28 -> 3)
  getDbConsolidationPlan: (signal?: AbortSignal) =>
    archonFetch<DbConsolidationPlan>(
      'api/v2/system/db-consolidation/plan', withSignal(undefined, signal)
    ),
  runDbConsolidation: (opts: { dry_run: boolean; activate?: boolean; create_backup?: boolean }) =>
    archonFetch<Record<string, unknown>>('api/v2/system/db-consolidation/run', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),
};
