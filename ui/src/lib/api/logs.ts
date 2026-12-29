/**
 * Telemetry & logs: container logs/metrics, the audit log trail and the
 * inter-agent comm feed.
 */

import type { AuditIntegrity } from "./approvals";


/* Shared domain types for Log-Stream & Operations API */

export interface ContainerLogsResponse {
  logs?: string;
}


export interface ContainerMetricsResponse {
  cpu?: number;
  memory_mb?: number;
}


export interface AuditLogEntry {
  id: number | string;
  timestamp?: string;
  category?: string;
  agent_id?: string;
  action?: string;
  event_type?: string;
  payload?: unknown;
  payload_json?: string;
  payload_parsed?: Record<string, unknown>;
  provider?: string;
  model?: string;
  target_host?: string;
  target_endpoint?: string;
  prev_hash?: string;
  hash?: string;
  current_hash?: string;
}


export interface AuditLogResponse {
  entries?: AuditLogEntry[];
}

/**
 * Audit-chain verification envelope.
 *
 * The approvals surface fills `integrity` (HMAC chain check); the telemetry audit
 * log fills `verification` (record-by-record check). Both shapes are optional so
 * either caller narrows on the member it actually reads.
 */
export interface AuditVerifyResponse {
  status?: string;
  verification?: {
    valid?: boolean;
    total_records?: number;
    corrupted_id?: number | string;
    reason?: string;
  };
  integrity?: AuditIntegrity;
}


export interface CommFeedItem {
  id?: string | number;
  type?: string;
  channel?: string;
  author_id?: string;
  author_name?: string;
  author_avatar?: string;
  target_id?: string;
  task_id?: string | number;
  timestamp?: string;
  message?: string;
  kind?: string;
  task_title?: string;
}


export interface CommFeedResponse {
  feed?: CommFeedItem[];
}
