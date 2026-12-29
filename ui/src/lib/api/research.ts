/**
 * Research pipeline (`/api/research`): provider registry, sources, dossiers,
 * quality gate and run envelopes.
 */


/* -------------------------------------------------------------------------- */
/* Research Lab                                                               */
/* -------------------------------------------------------------------------- */

/**
 * `GET /api/v1/research/providers` — one row per engine in
 * `research_engine.PROVIDERS_CONFIG` plus its live configuration status.
 */
export interface ResearchProvider {
  id: string;
  name: string;
  /** Emoji string from PROVIDERS_CONFIG (e.g. "🦆"), not an image URL. */
  icon?: string;
  /** web | encyclopedia | academic | meta | agent_api | llm_search */
  type?: string;
  requires_key?: boolean;
  description?: string;
  default_enabled?: boolean;
  /** tavily is only configured once a key exists. */
  is_configured?: boolean;
  /** tavily only. */
  api_key_set?: boolean;
  /** searxng only. */
  endpoint_url?: string;
}


export interface ResearchProvidersResponse {
  status?: string;
  providers?: ResearchProvider[];
}


/** `GET /api/v1/research/sources` — curated pool + trust tier registry. */
export interface ResearchSource {
  id: string;
  name: string;
  category: string;
  domain: string;
  trust_tier: string;
  source_type: string;
  query_or_url?: string;
  homepage?: string;
  description?: string;
  active?: boolean;
  license?: string;
  rights?: string;
  rights_status?: string;
  /** 1..5, from TRUST_TIERS[tier].level. */
  tier_level?: number;
  tier_name?: string;
  tier_weight?: number;
  tier_color?: string;
}


export interface ResearchTrustTier {
  level: number;
  name: string;
  weight: number;
  badge_color: string;
  description?: string;
}


export interface ResearchSourcesResponse {
  status?: string;
  sources?: ResearchSource[];
  trust_tiers?: Record<string, ResearchTrustTier>;
}


/** One dossier row of `GET /api/v1/research/history`. */
export interface ResearchDossierEntry {
  filename: string;
  title: string;
  size_bytes: number;
  /** Pre-formatted `"%Y-%m-%d %H:%M"` — shown verbatim, never re-parsed. */
  modified: string;
}


export interface ResearchHistoryResponse {
  /** `degraded` whenever at least one dossier could not be read. */
  status?: string;
  dossiers?: ResearchDossierEntry[];
  skipped?: Array<{ file: string; reason: string }>;
}


/**
 * `POST /api/v1/research/run` body. The router model sets
 * `extra="forbid"` — sending an unknown key is a hard 422, so this type is
 * deliberately closed and every key is required.
 */
export interface ResearchRunRequest {
  query: string;
  run_id?: string;
  profile: string;
  engines: string[];
  /** 1..10 */
  depth: number;
  adversarial: boolean;
  export_obsidian: boolean;
  model: string;
  agent_role: string;
  reflect: boolean;
}


export interface ResearchQualityGate {
  score?: number;
  recommendation?: string;
  verdict?: string;
  reasons?: string[];
}


/** `POST /api/v1/research/run` — `success` | `unverified` | `no_evidence`. */
export interface ResearchRunResponse {
  status?: string;
  query?: string;
  profile?: string;
  model?: string;
  agent_role?: string;
  duration_seconds?: number;
  triangulation_verdict?: string;
  triangulation_score?: number;
  unique_domains?: number;
  total_sources?: number;
  blocked_snippets?: number;
  quality_gate?: ResearchQualityGate;
  filename?: string;
  local_path?: string;
  obsidian_saved?: boolean;
  obsidian_path?: string;
  dossier_markdown?: string;
  /** Empty in the reflect variant (`research_engine_v2`). */
  sources?: Array<Record<string, unknown>>;
  mode?: string;
  scraped_sources?: number;
}


/** `GET /api/v1/research/dossier/{filename}` — filename is basenamed server-side. */
export interface ResearchDossierResponse {
  status?: string;
  filename?: string;
  content?: string;
}


/** `GET /api/roles` — only the identity fields the lab needs. */
export interface ResearchRoleEntry {
  id?: string;
  name?: string;
  person_name?: string;
  [key: string]: unknown;
}
