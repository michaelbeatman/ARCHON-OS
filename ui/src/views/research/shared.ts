import type { I18nParams } from "@/lib/i18n";
import type { BadgeTone } from "@/components/ui";

export const RESEARCH_API = "/api/v1/research";

/**
 * `POST /run` drives a full multi-engine mission (optionally with a reflection
 * loop and full-text scraping), so the default 20 s abort would kill it. The
 * router has no server-side cap, the client just has to wait it out.
 */
export const RUN_TIMEOUT_MS = 300_000;

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

/* -------------------------------------------------------------------------- */
/* Sub-tabs (mirrors `switchResearchSubTab` in static/js/research_lab.js)     */
/* -------------------------------------------------------------------------- */

export type ResearchSubTab = "labor" | "dossiers" | "quellen";

export interface SubTabDef {
  id: ResearchSubTab;
  labelKey: string;
  labelFallback: string;
  titleKey: string;
  titleFallback: string;
  subtitleKey: string;
  subtitleFallback: string;
}

export const SUB_TABS: ReadonlyArray<SubTabDef> = [
  {
    id: "labor",
    labelKey: "view.research.tab_labor",
    labelFallback: "Labor",
    titleKey: "ui.research_lab.header_labor_title",
    titleFallback: "Research Lab · Labor",
    subtitleKey: "ui.research_lab.header_labor_subtitle",
    subtitleFallback:
      "Evidenzbasierte Multi-Engine Recherche, Quellen-Triangulation & Dossier-Generierung",
  },
  {
    id: "dossiers",
    labelKey: "view.research.tab_dossiers",
    labelFallback: "Dossiers",
    titleKey: "ui.research_lab.header_dossiers_title",
    titleFallback: "Research Lab · Dossier-Archiv",
    subtitleKey: "ui.research_lab.header_dossiers_subtitle",
    subtitleFallback: "Gespeicherte Forschungsberichte, Evidenz-Inspektion & Obsidian-Sync",
  },
  {
    id: "quellen",
    labelKey: "view.research.tab_sources",
    labelFallback: "Quellen",
    titleKey: "ui.research_lab.header_quellen_title",
    titleFallback: "Research Lab · Quellen & Engines",
    subtitleKey: "ui.research_lab.header_quellen_subtitle",
    subtitleFallback:
      "Multi-Engine Quellen (DuckDuckGo, Wikipedia, ArXiv, Perplexity, SearXNG, Tavily)",
  },
];

/* -------------------------------------------------------------------------- */
/* Research profiles                                                          */
/* -------------------------------------------------------------------------- */

export interface ProfileDef {
  id: string;
  labelKey: string;
  labelFallback: string;
  descKey: string;
  descFallback: string;
  /** Preset for the "Quellen/Engine" spinner, copied from the legacy view. */
  depth: number;
}

export const PROFILES: ReadonlyArray<ProfileDef> = [
  {
    id: "deep",
    labelKey: "view.research.prof_deep",
    labelFallback: "Deep Research",
    descKey: "view.research.prof_deep_desc",
    descFallback: "Triangulation (≥3 Quellen)",
    depth: 4,
  },
  {
    id: "quick",
    labelKey: "view.research.prof_quick",
    labelFallback: "Quick Scan",
    descKey: "view.research.prof_quick_desc",
    descFallback: "Schnellüberblick (1 Runde)",
    depth: 2,
  },
  {
    id: "academic",
    labelKey: "view.research.prof_academic",
    labelFallback: "Wissenschaft",
    descKey: "view.research.prof_academic_desc",
    descFallback: "ArXiv Papers & Studien",
    depth: 3,
  },
  {
    id: "market",
    labelKey: "view.research.prof_market",
    labelFallback: "Markt & Tools",
    descKey: "view.research.prof_market_desc",
    descFallback: "Wettbewerb & Benchmark",
    depth: 3,
  },
];

export const DEFAULT_PROFILE = "deep";

/* -------------------------------------------------------------------------- */
/* Roles & models                                                             */
/* -------------------------------------------------------------------------- */

/**
 * Pinned role options from the legacy `<select>`. They are prefixed in front of
 * the live `/api/roles` cadre and stay selectable even when that call fails.
 */
export interface RoleOption {
  value: string;
  labelKey: string;
  labelFallback: string;
}

export const PINNED_ROLES: ReadonlyArray<RoleOption> = [
  {
    value: "Lead Research Analyst",
    labelKey: "view.research.opt_agent_lead",
    labelFallback: "Lead Research Analyst",
  },
  {
    value: "Hermes Orchestrator (Root)",
    labelKey: "view.research.opt_agent_hermes",
    labelFallback: "Hermes Orchestrator (Root)",
  },
  {
    value: "Red Team / Critical Challenger",
    labelKey: "view.research.opt_agent_redteam",
    labelFallback: "Red Team Challenger",
  },
  {
    value: "Academic & Science Scout",
    labelKey: "view.research.opt_agent_academic",
    labelFallback: "Academic & Science Scout",
  },
  {
    value: "Market Intelligence Officer",
    labelKey: "view.research.opt_agent_market",
    labelFallback: "Market Intelligence Officer",
  },
];

export const DEFAULT_ROLE = "Lead Research Analyst";

/**
 * `GET /api/models` returns bare model ids; the router default is
 * `omniroute/free-forever`. `auto/*` aliases are kept because the legacy view
 * listed them even when the backend did not.
 */
export const DEFAULT_MODEL = "omniroute/free-forever";

export interface ModelOption {
  value: string;
  labelKey: string;
  labelFallback: string;
}

export const PINNED_MODELS: ReadonlyArray<ModelOption> = [
  {
    value: "auto/best-reasoning",
    labelKey: "view.research.opt_model_reasoning",
    labelFallback: "auto/best-reasoning (Deep Reasoning)",
  },
  {
    value: "auto/best-fast",
    labelKey: "view.research.opt_model_fast",
    labelFallback: "auto/best-fast (Schnell)",
  },
  {
    value: "auto/best-free",
    labelKey: "view.research.opt_model_free",
    labelFallback: "auto/best-free (Kostenlos)",
  },
  {
    value: "auto/best-coding",
    labelKey: "view.research.opt_model_coding",
    labelFallback: "auto/best-coding (Optimaler Coder)",
  },
];

/* -------------------------------------------------------------------------- */
/* Engines                                                                    */
/* -------------------------------------------------------------------------- */

/**
 * Engine ids selected by default when `/providers` is unreachable — identical
 * to the router's own `default_factory` so a degraded load cannot block a run.
 */
export const FALLBACK_ENGINE_IDS: ReadonlyArray<string> = [
  "duckduckgo",
  "grokipedia",
  "wikipedia",
  "arxiv",
];

export const ENGINE_TYPE_TONES: Record<string, BadgeTone> = {
  web: "info",
  encyclopedia: "neutral",
  academic: "accent",
  meta: "warning",
  agent_api: "success",
  llm_search: "info",
};

/* -------------------------------------------------------------------------- */
/* Sources                                                                    */
/* -------------------------------------------------------------------------- */

export interface SourceCategoryDef {
  id: string;
  labelKey: string;
  labelFallback: string;
}

export const SOURCE_CATEGORIES: ReadonlyArray<SourceCategoryDef> = [
  { id: "all", labelKey: "view.research.sources_filter_all", labelFallback: "Alle" },
  {
    id: "Investitionen & Geopolitik",
    labelKey: "view.research.sources_filter_inv",
    labelFallback: "Investitionen & Geopolitik",
  },
  {
    id: "Wirtschaft & Finanzen",
    labelKey: "view.research.sources_filter_finance",
    labelFallback: "Wirtschaft & Finanzen",
  },
  {
    id: "Technologie & KI",
    labelKey: "view.research.sources_filter_tech",
    labelFallback: "Technologie & KI",
  },
  {
    id: "Politik & Wissenschaft",
    labelKey: "view.research.sources_filter_politics",
    labelFallback: "Politik & Wissenschaft",
  },
];

/** Behavioural contract of the form; ranges mirror the Pydantic bounds. */
export const DEPTH_MIN = 1;
export const DEPTH_MAX = 10;
export const DEFAULT_DEPTH = 3;
