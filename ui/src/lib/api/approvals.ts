/**
 * Approvals (`/api/operations/approvals`): policy rows, 4-Augen requests,
 * delegation, and the HMAC-sealed policy audit chain.
 */


/* -------------------------------------------------------------------------- */
/* Approval policies (/api/operations/approvals)                              */
/* -------------------------------------------------------------------------- */

/** Row of `approval_policies` — GET /approvals/policies. */
export interface ApprovalPolicy {
  id?: number;
  domain?: string;
  policy_key?: string;
  policy_value?: string;
  label?: string | null;
  description?: string | null;
  updated_at?: string;
  updated_by?: string;
}


export interface ApprovalPoliciesResponse {
  status?: string;
  policies?: ApprovalPolicy[];
}


/**
 * Result of POST /approvals/policies. Finance thresholds that a single admin may
 * not move return `status: "pending_four_eyes"` plus a `proposal_id` instead of
 * writing the value directly.
 */
export interface ApprovalPolicyUpdateResult {
  policy_key?: string;
  old_value?: string;
  new_value?: string;
  status?: string;
  proposal_id?: string;
  message?: string;
  audit_hash?: string;
  updated_at?: string;
}


export interface ApprovalPolicyUpdateResponse {
  status?: string;
  result?: ApprovalPolicyUpdateResult;
}


export type ApprovalRequestStatus =
  | "pending"
  | "first_approved"
  | "escalated"
  | "approved"
  | "auto_approved"
  | "rejected"
  | string;


/** Row of `approval_requests` — GET /approvals/requests. */
export interface ApprovalRequestItem {
  id: string;
  domain?: string;
  reference_id?: string | null;
  title?: string;
  amount?: number;
  currency?: string;
  status?: ApprovalRequestStatus;
  requires_four_eyes?: number;
  first_approver?: string | null;
  first_approved_at?: string | null;
  second_approver?: string | null;
  second_approved_at?: string | null;
  rejected_by?: string | null;
  rejected_reason?: string | null;
  escalated_at?: string | null;
  expires_at?: string | null;
  created_at?: string;
  requester_id?: string | null;
  created_by?: string | null;
  payload_json?: string | null;
  content_hash?: string;
  requires_passkey?: boolean;
  decision_task_id?: string;
}


export interface ApprovalRequestsResponse {
  status?: string;
  requests?: ApprovalRequestItem[];
}


export interface ApprovalActionResult {
  request_id?: string;
  status?: string;
  [extra: string]: unknown;
}


export interface ApprovalActionResponse {
  status?: string;
  result?: ApprovalActionResult;
}


/** Row of `delegation_settings` — GET /approvals/delegation. */
export interface DelegationSettings {
  user_id?: string;
  is_active?: number | boolean;
  substitute_id?: string;
  substitute_name?: string;
  updated_at?: string;
}


export interface DelegationResponse {
  status?: string;
  actor?: string;
  delegation?: DelegationSettings;
}


export interface DelegationSetResponse {
  status?: string;
  result?: DelegationSettings;
}


/** Row of `approval_policy_audit_chain` — GET /approvals/audit-chain. */
export interface AuditChainEntry {
  id: number;
  prev_hash?: string;
  current_hash?: string;
  timestamp?: string;
  user_id?: string;
  action?: string;
  domain?: string | null;
  policy_key?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  signature_valid?: number;
}


export interface AuditChainResponse {
  status?: string;
  chain?: AuditChainEntry[];
}


/** GET /approvals/audit-verify — mirrored from `_verify_audit_integrity_raw()`. */
export interface AuditIntegrity {
  valid?: boolean;
  count?: number;
  hmac_active?: boolean;
  hmac_blocks?: number;
  latest_hash?: string;
  broken_at_id?: number;
  downgraded_ids?: number[];
  message?: string;
}
