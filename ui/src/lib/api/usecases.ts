/**
 * Usecase catalog (`/api/usecases`): sources, entries, scouting, rating and
 * the shortlist/archive scopes.
 */


/* -------------------------------------------------------------------------- */
/* Usecase catalog (/api/usecases)                                            */
/* -------------------------------------------------------------------------- */

export type UsecaseRatingOrigin = "auto" | "manuell" | "quelle";


export interface UsecaseSource {
  id: string;
  name: string;
  kind?: string;
  url?: string;
  enabled?: boolean;
  default_rating?: number;
  max_items?: number;
  last_scanned?: string | null;
  entry_count?: number;
  note?: string;
}


export interface UsecaseEntry {
  id: string;
  name?: string;
  quote?: string;
  category?: string;
  job_to_be_done?: string;
  trigger_input?: string;
  tool_chain?: string[];
  output?: string;
  target_niche?: string;
  money_model?: string;
  price?: string;
  source_url?: string;
  source_date?: string;
  source_type?: string;
  source_id?: string;
  evidence_level?: number;
  status?: string;
  effort?: string;
  hitl_risk?: string;
  claim?: boolean;
  /** Server-computed rating 1..5 (`_rating()` in the router). */
  rating?: number;
  rating_origin?: UsecaseRatingOrigin;
  discarded?: boolean;
  /** Translated fields live flat on the entry: `name_de`, `quote_ja`, … */
  [extra: string]: unknown;
}


export type UsecaseScope = "shortlist" | "archive" | "all";


export interface UsecaseQueryParams {
  scope?: UsecaseScope;
  limit?: number;
  offset?: number;
  source?: string;
  category?: string;
  min_rating?: number;
  min_evidence?: number;
  q?: string;
}


export interface UsecaseQueryResponse {
  status?: string;
  total?: number;
  offset?: number;
  limit?: number;
  next_offset?: number | null;
  items?: UsecaseEntry[];
}


export interface UsecaseSourcesResponse {
  status?: string;
  sources?: UsecaseSource[];
  last_scout?: string | null;
}


export interface UsecaseSourceResponse {
  status?: string;
  source?: UsecaseSource;
  removed?: boolean;
}


export interface UsecaseScoutStats {
  source?: string;
  found?: number;
  error?: string;
}


export interface UsecaseScoutResponse {
  stats?: UsecaseScoutStats[];
  new_entries?: number;
  shortlist?: number;
  archive?: number;
}


export interface UsecaseUrlResponse {
  status?: string;
  entry?: UsecaseEntry;
}


export interface UsecaseRateResponse {
  status?: string;
  id?: string;
  rating?: number;
}


export interface UsecaseDiscardResponse {
  status?: string;
  discarded_count?: number;
}


export interface UsecaseEntryDeleteResponse {
  status?: string;
  removed?: boolean;
}
