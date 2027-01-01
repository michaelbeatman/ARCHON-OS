/**
 * Agent profiles and chat (`/api/agents`, `/api/chat`).
 */


/* ------------------------------------------------------------------ *
 * Agenten-Kader / Hermes-Profile (`/api/hermes/profiles`)
 *
 * Quelle: `archon/routers/hermes_profiles.py` +
 * `archon/core/profiles.py::_project_profiles_for_lang`. Die Antwort ist
 * durchreichig ("viele optionale Legacy-Felder") — deshalb sind fast alle
 * Felder optional und es gibt einen Index-Zugriff fuer Unbekanntes.
 * ------------------------------------------------------------------ */

/** Ein Eintrag aus `GET /api/hermes/profiles` (angereichert um `_en`-Varianten). */
export interface AgentProfile {
  id: string;
  name?: string;
  person_name?: string;
  callsign?: string;
  category?: string;
  description?: string;
  prompt?: string;
  system_prompt?: string;
  skills?: string[];
  tools?: string[];
  avatar?: string;
  avatar_url?: string;
  provider?: string;
  model?: string;
  reasoning_level?: string;
  status?: string;
  is_favorite?: boolean;
  soul_mode?: string;
  daily_token_budget?: number;
  daily_cost_limit_eur?: number;
  monthly_cost_limit_eur?: number;
  negative_scope?: string;
  /** Vom `/api/agents/profiles`-Alias gesetzt, im Standard-Endpoint selten. */
  runtime_status?: string;
  /** Lokalisierte Varianten (vom Backend je nach `lang` gespiegelt). */
  name_en?: string;
  category_en?: string;
  description_en?: string;
  prompt_en?: string;
  system_prompt_en?: string;
  negative_scope_en?: string;
  [key: string]: unknown;
}


export type AgentProfileListResponse = AgentProfile[];


/**
 * Antwort von `POST /api/hermes/profiles`.
 *
 * Drei Ausgaenge, die das UI unterscheiden MUSS:
 * - `success` — Profil gespeichert (`profile` ist der neue Stand)
 * - `pending_owner_approval` — neue Tools = Rechte-Erweiterung, Gate offen
 * - `eval_gate_failed` — serverseitiges Eval-Gate hat nicht bestanden
 */
export interface AgentProfileSaveResponse {
  status?: string;
  profile?: AgentProfile;
  gate_id?: string;
  message?: string;
  eval_id?: string;
  score?: number | null;
  details?: unknown;
}


/** Antwort von `POST /api/hermes/profiles/{id}/status`. */
export interface AgentProfileStatusResponse {
  status?: string;
  profile_id?: string;
  new_status?: string;
  message?: string;
}


/** Antwort von `POST /api/hermes/profiles/{id}/model`. */
export interface AgentProfileModelResponse {
  status?: string;
  provider?: string;
  model?: string;
  result?: unknown;
  message?: string;
}


/** Antwort von `POST /api/hermes/profiles/{id}/favorite`. */
export interface AgentProfileFavoriteResponse {
  status?: string;
  profile_id?: string;
  is_favorite?: boolean | null;
  path?: string;
}


/** Antwort von `POST /api/hermes/profiles/{id}/avatar`. */
export interface AgentProfileAvatarResponse {
  status?: string;
  profile_id?: string;
  avatar_url?: string;
  revision?: number;
}


/**
 * Antwort von `DELETE /api/hermes/profiles/{id}`.
 * `pending_owner_approval` ist hier der Normalfall — Loeschen ist ein
 * Rechte-Entzug und braucht die Owner-Bestaetigung per Telegram.
 */
export interface AgentProfileDeleteResponse {
  status?: string;
  profile_id?: string;
  gate_id?: string;
  message?: string;
  archived_to?: string[];
}


/* ========================================================================== *
 * Chat / Master-Chat API contracts
 *
 * Verified against `archon/routers/chat.py` (router dependency
 * `forbid_viewer_writes`; `require_admin_or_503` on rename + upload).
 * ========================================================================== */

/** Ein Eintrag aus `GET /api/chat/sessions` (`{ sessions: [...] }`). */
export interface ChatSessionSummary {
  id: string;
  title?: string | null;
  display_name?: string | null;
  profile_name?: string | null;
  /** Agent der letzten Antwort; `null`, wenn keine ihren Absender nennt. */
  last_agent_id?: string | null;
  model?: string | null;
  source?: string | null;
  message_count?: number | null;
  estimated_cost_usd?: number | null;
  /** Unix-Sekunden. */
  started_at?: number | null;
  /** Unix-Sekunden. */
  last_activity_at?: number | null;
  started_at_formatted?: string | null;
  last_activity_at_formatted?: string | null;
  /** Serverseitig klassifiziert: quickchat | telegram | master | boardroom | task | agent */
  chat_type?: string | null;
  archived?: boolean;
}


export interface ChatSessionsResponse {
  sessions?: ChatSessionSummary[];
}


/** Eine gespeicherte Nachricht aus `GET /api/chat/sessions/{id}/messages`. */
export interface ChatStoredMessage {
  id?: number | string;
  role?: string | null;
  content?: string | null;
  /** Unix-Sekunden (Root-DB) oder ISO-String (Profil-DB). */
  timestamp?: number | string | null;
  token_count?: number | null;
  compacted?: number | null;
}


export interface ChatMessagesResponse {
  session_id?: string;
  messages?: ChatStoredMessage[];
}


/** `POST /api/chat/upload` — `path` wird in die Nachricht eingebettet. */
export interface ChatUploadResponse {
  status?: string;
  filename?: string;
  original_name?: string | null;
  path?: string;
  size?: number;
}


export interface ChatRenameResponse {
  status?: string;
  session_id?: string;
  title?: string;
}


/**
 * Body von `POST /api/chat/stream` — exakt `ChatStreamRequest`.
 * `message` ist Pflicht; `mode` ist "direct" (Default) oder "mission".
 */
export interface ChatStreamRequestBody {
  agent_id: string;
  message: string;
  session_id?: string | null;
  mode?: "direct" | "mission";
  model?: string | null;
  provider?: string | null;
  reasoning_level?: string | null;
  task_type?: string | null;
  token_budget?: number | null;
  cost_limit_eur?: number | null;
}
