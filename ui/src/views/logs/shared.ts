import type { AuditLogEntry } from "@/lib/api";

export type LogStreamSubTab = "containers" | "profiles" | "audit" | "events" | "comm";
export type LogLevel = "ALL" | "ERROR" | "WARN";
export type CommChannel = "all" | "boardroom" | "projects";

export interface ContainerDescriptor {
  id: string;
  name: string;
  desc: string;
  port: string;
}

export const AVAILABLE_CONTAINERS: ReadonlyArray<ContainerDescriptor> = [
  { id: "all", name: "Alle Container", desc: "Kombinierter Multi-Stream", port: "Multi" },
  { id: "hermes", name: "hermes", desc: "Hermes Agent Runtime & Telegram", port: "8644" },
  { id: "ARCHON-OS", name: "ARCHON-OS", desc: "Archon FastAPI & OS Engine", port: "8501" },
  { id: "Pocketbase-Media", name: "Pocketbase-Media", desc: "Media Files & Attachments", port: "8092" },
  { id: "n8n", name: "n8n", desc: "Workflow & Node Automation", port: "5678" },
  { id: "omniroute", name: "omniroute", desc: "Multi-LLM Gateway Router", port: "20128" },
  { id: "docker-socket-proxy", name: "docker-socket-proxy", desc: "Sicherheits-Docker Socket Bridge", port: "2375" },
  { id: "openmontage", name: "openmontage", desc: "Media & Pipeline Processor", port: "4750" },
];

export const AUDIT_CATEGORIES: ReadonlyArray<{ id: string; i18nKey: string; fallback: string }> = [
  { id: "all", i18nKey: "view.log_stream.audit_cat_all", fallback: "Alle" },
  { id: "llm_dispatch", i18nKey: "view.log_stream.audit_cat_llm_dispatch", fallback: "LLM-Dispatches" },
  { id: "config", i18nKey: "view.log_stream.audit_cat_config", fallback: "Konfiguration" },
  { id: "api_keys", i18nKey: "view.log_stream.audit_cat_api_keys", fallback: "API-Keys" },
  { id: "agents", i18nKey: "view.log_stream.audit_cat_agents", fallback: "Agenten" },
  { id: "finance", i18nKey: "view.log_stream.audit_cat_finance", fallback: "Finanzen" },
  { id: "email", i18nKey: "view.log_stream.audit_cat_email", fallback: "E-Mail" },
  { id: "kanban", i18nKey: "view.log_stream.audit_cat_kanban", fallback: "Kanban" },
];

export const POLL_INTERVAL_MS = 2500;
export const ERROR_RE = /ERROR|FAIL|CRITICAL|EXCEPTION|TRACEBACK/i;
export const WARN_RE = /WARN|WARNING|CONFLICT/i;

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatAuditPayloadPretty(entry: AuditLogEntry): string {
  try {
    if (entry.payload_parsed && typeof entry.payload_parsed === "object") {
      return JSON.stringify(entry.payload_parsed, null, 2);
    }
    if (typeof entry.payload_json === "string") {
      return JSON.stringify(JSON.parse(entry.payload_json), null, 2);
    }
    if (typeof entry.payload === "string") {
      return JSON.stringify(JSON.parse(entry.payload), null, 2);
    }
    if (entry.payload && typeof entry.payload === "object") {
      return JSON.stringify(entry.payload, null, 2);
    }
  } catch {
    if (typeof entry.payload_json === "string") return entry.payload_json;
    if (typeof entry.payload === "string") return entry.payload;
  }
  return "{}";
}

export function isSelectionInside(container: HTMLElement | null): boolean {
  if (!container) return false;
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return false;
  const node = sel.anchorNode;
  return Boolean(node && (container === node || container.contains(node)));
}
