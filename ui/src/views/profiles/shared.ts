import type { AgentProfile } from "@/lib/api";

/** Translator signature of `useI18n().t`. */
export type TFn = (key: string, fallback?: string, params?: Record<string, string | number>) => string;

/* ------------------------------------------------------------------ *
 * Endpoints — nur konsumiert, nie geaendert.
 * ------------------------------------------------------------------ */

export const PROFILES_API = "/api/hermes/profiles";
export const MODELS_API = "/api/models";
export const SOUL_MODE_API = "/api/v1/hermes/soul-mode";
export const SKILLS_API = "/api/hermes/skills";
export const MARKETPLACE_ASSIGN_API = "/api/marketplace/skills/assign";
export const GATEWAY_LIST_API = "/api/v1/gateway/list";

export function soulApi(profileId: string): string {
  return `/api/v1/hermes/soul/${encodeURIComponent(profileId)}`;
}
export function personalakteApi(profileId: string): string {
  return `/api/v1/hr/personalakte/${encodeURIComponent(profileId)}`;
}
export function scorecardApi(profileId: string): string {
  return `/api/operations/agents/${encodeURIComponent(profileId)}/scorecard`;
}
export function operatorNotesApi(profileId: string): string {
  return `/api/operations/agents/${encodeURIComponent(profileId)}/operator-notes`;
}
export function activityApi(profileId: string): string {
  return `/api/v1/agent/${encodeURIComponent(profileId)}/activity`;
}
export function skillDetailApi(skillId: string): string {
  return `${SKILLS_API}/${encodeURIComponent(skillId)}`;
}

/**
 * Tool-Katalog = `ALL_HERMES_TOOLS` aus `archon/core/profiles.py` (SSOT,
 * kein eigener Endpunkt). `computer_use` ist bekannt, aber als
 * unavailable markiert (`UNAVAILABLE_TOOLS`) — im UI entsprechend sperren.
 */
export const TOOL_CATALOG: ReadonlyArray<{ id: string; unavailable?: boolean }> = [
  "web_search", "browser", "terminal", "filesystem", "execute_code", "vision_analyze",
  "video_analyze", "image_generate", "video_generate", "bfl_flux3", "x_search", "text_to_speech",
  "speech_to_text", "skills", "task_planning", "memory", "context_engine", "session_search",
  "clarify", "delegate_task", "cronjob", "home_assistant", "spotify", "discord",
  "discord_admin", "yuanbao", "computer_use", "a2a",
].map((id) => (id === "computer_use" ? { id, unavailable: true } : { id }));

/** Profilliste ist ~110 KB — grosszuegig, aber nicht unendlich. */
export const LIST_TIMEOUT_MS = 30_000;
export const MODELS_TIMEOUT_MS = 20_000;
export const ACTION_TIMEOUT_MS = 30_000;
/** Avatar-Upload traegt ein Base64-Bild im JSON-Body (bis 20 MB Cap). */
export const AVATAR_TIMEOUT_MS = 120_000;

/* ------------------------------------------------------------------ *
 * Geschuetzte System-Profile
 *
 * Spiegel von `archon/services/profiles_service.py::PROTECTED_PROFILES`.
 * Der Server antwortet bei Loeschversuch mit 400 — das UI sperrt vorher,
 * damit der Nutzer nicht erst nach dem Dialog erfaehrt, dass es nicht geht.
 * ------------------------------------------------------------------ */

export const PROTECTED_PROFILE_IDS = ["default", "hermes_default", "founder"] as const;

/** Inaktive Profile sind bis zum Aktivieren gesperrt; `default` nie (wie der Server). */
export function isLockedProfile(profile: { id: string; status?: unknown } | null | undefined): boolean {
  return Boolean(profile) && profile!.id !== "default" && normalizeStatus(profile!.status) === "inactive";
}

export function isProtectedProfile(profileId: string): boolean {
  return (PROTECTED_PROFILE_IDS as ReadonlyArray<string>).includes(profileId);
}

/* ------------------------------------------------------------------ *
 * Domaenen-Taxonomie — exakt die 8 Kategorien aus `agent_profiles.json`.
 * `legacy` markiert die 5b-Sammeldomane, die in den Formularen des
 * Alt-UI existiert, aber (Stand heute) kein Profil traegt.
 * ------------------------------------------------------------------ */

export interface DomainDef {
  /** Vollstaendiger Kategoriewert, wie er im Profil steht. */
  value: string;
  labelKey: string;
  labelFallback: string;
  /** Kurzform fuer Filter-Pills. */
  shortFallback: string;
}

export const DOMAINS: ReadonlyArray<DomainDef> = [
  {
    value: "1. Strategie, Führung & Lebensplanung",
    labelKey: "view.agent_profiles.1_strategie_fuehrung_lebensplanung",
    labelFallback: "1. Strategie, Führung & Lebensplanung",
    shortFallback: "Strategie",
  },
  {
    value: "2. Commerce, Procurement & E-Commerce",
    labelKey: "view.agent_profiles.2_handel_beschaffung_e_commerce",
    labelFallback: "2. Handel, Beschaffung & E-Commerce",
    shortFallback: "Commerce",
  },
  {
    value: "3. Legal, Tax & Compliance",
    labelKey: "view.agent_profiles.3_recht_steuern_compliance",
    labelFallback: "3. Recht, Steuern & Compliance",
    shortFallback: "Legal",
  },
  {
    value: "4. Real Estate & Property Development",
    labelKey: "view.agent_profiles.4_immobilien_objektentwicklung",
    labelFallback: "4. Immobilien & Objektentwicklung",
    shortFallback: "Immobilien",
  },
  {
    value: "5. Creative, Media & Content",
    labelKey: "view.agent_profiles.5_kreation_medien_content",
    labelFallback: "5. Kreation, Medien & Content",
    shortFallback: "Creative",
  },
  {
    value: "6. Sales, CRM & Growth",
    labelKey: "view.agent_profiles.6_vertrieb_crm_growth",
    labelFallback: "6. Vertrieb, CRM & Growth",
    shortFallback: "Sales",
  },
  {
    value: "7. Tech, Software & Data",
    labelKey: "view.agent_profiles.7_tech_software_data",
    labelFallback: "7. Tech, Software & Data",
    shortFallback: "Tech",
  },
  {
    value: "8. Medicine, Chemistry, Science & Engineering",
    labelKey: "view.agent_profiles.8_medizin_chemie_wissenschaft_ingenieurwes",
    labelFallback: "8. Medizin, Chemie, Wissenschaft & Ingenieurwesen",
    shortFallback: "Science",
  },
];

/** Kurzlabel einer Kategorie — auch fuer Werte, die nicht in `DOMAINS` stehen. */
export function domainShortLabel(category: string): string {
  const hit = DOMAINS.find((d) => d.value === category);
  if (hit) return hit.shortFallback;
  // "3. Legal, Tax & Compliance" -> "Legal"
  const stripped = category.replace(/^\d+[a-z]?\.\s*/, "");
  const head = stripped.split(/[,&]/)[0]?.trim();
  return head && head.length > 0 ? head : category;
}

/* ------------------------------------------------------------------ *
 * Status / Reasoning / Provider
 * ------------------------------------------------------------------ */

export type ProfileStatus = "active" | "standby" | "inactive";

export const STATUS_OPTIONS: ReadonlyArray<{
  value: ProfileStatus;
  labelKey: string;
  labelFallback: string;
}> = [
  { value: "active", labelKey: "view.agent_profiles.state_ready", labelFallback: "Bereit" },
  { value: "standby", labelKey: "view.agent_profiles.state_standby", labelFallback: "Bereit, wartet im Hintergrund" },
  { value: "inactive", labelKey: "view.agent_profiles.state_paused", labelFallback: "Pausiert" },
];

export function normalizeStatus(value: unknown): ProfileStatus {
  const raw = typeof value === "string" ? value.toLowerCase().trim() : "";
  if (raw === "active" || raw === "standby" || raw === "inactive") return raw;
  // Der Router normalisiert Unbekanntes ebenfalls auf "active".
  return "active";
}

/**
 * Reasoning-Stufen. Muss exakt der Serverliste aus
 * `profiles_service.save_profile` entsprechen, sonst faellt der Wert
 * stillschweigend auf "high" zurueck.
 */
export const REASONING_LEVELS = ["off", "minimal", "low", "medium", "high", "max"] as const;
export type ReasoningLevel = (typeof REASONING_LEVELS)[number];

export const REASONING_TEXT: Record<ReasoningLevel, string> = {
  off: "Aus",
  minimal: "Minimal",
  low: "Niedrig",
  medium: "Mittel",
  high: "Hoch",
  max: "Maximal",
};

export function normalizeReasoning(value: unknown): ReasoningLevel {
  const raw = typeof value === "string" ? value.toLowerCase().trim() : "";
  return (REASONING_LEVELS as ReadonlyArray<string>).includes(raw) ? (raw as ReasoningLevel) : "high";
}

export interface ProviderOption {
  value: string;
  labelKey: string;
  labelFallback: string;
}

export const PROVIDER_OPTIONS: ReadonlyArray<ProviderOption> = [
  { value: "omniroute", labelKey: "view.agent_profiles.omniroute", labelFallback: "OmniRoute" },
  { value: "openrouter", labelKey: "view.agent_profiles.openrouter", labelFallback: "OpenRouter" },
  { value: "google", labelKey: "view.agent_profiles.google_ai_gemini", labelFallback: "Google AI (Gemini)" },
  { value: "groq", labelKey: "view.agent_profiles.groq", labelFallback: "Groq" },
  { value: "openai", labelKey: "view.agent_profiles.openai", labelFallback: "OpenAI" },
];

/** Freie Provider-Werte bleiben erlaubt — das Profil darf alles tragen. */
export function providerLabel(provider: string): string {
  const hit = PROVIDER_OPTIONS.find((p) => p.value === provider.toLowerCase());
  return hit ? hit.labelFallback : provider;
}

/* ------------------------------------------------------------------ *
 * Avatar-Aufloesung
 *
 * Port von `getProfileAvatarUrl()` + `withAvatarRevision()` aus
 * `static/js/agent_profiles.js`: echtes Avatar-Bild bevorzugt, sonst ein
 * deterministisch aus der ID gehashter Fallback-Avatar. Erst wenn auch das
 * fehlschlaegt, zeigt die Karte Initialen (`ProfileAvatar`).
 * ------------------------------------------------------------------ */

const AVATAR_COUNT = 174;

/**
 * Cache-stabile URLs (Paket 5a, Spec §3.4): `?v=`-Anhänge werden immer
 * abgeworfen — eine Politik für alle Avatare, kein Flackern über Reloads.
 * (Die frühere `?v=…rev4`-Politik der nativen Schicht ist abgelöst.)
 */
function withAvatarRevision(url: string): string {
  if (url.startsWith("data:") || url.startsWith("blob:")) return url;
  return url.split("?")[0] ?? url;
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash);
}

/** Liefert eine Bild-URL oder `null`, wenn nichts Brauchbares existiert. */
export function profileAvatarUrl(profile: AgentProfile): string | null {
  const isSystemDefault = profile.id === "default" || profile.id === "hermes_default";

  if (isSystemDefault) {
    const own = profile.avatar ?? "";
    if (own && !own.includes("avatar_001.jpg") && !own.includes("dicebear.com")) {
      return withAvatarRevision(own);
    }
    return withAvatarRevision("/static/avatars/hermes_default_avatar.png");
  }

  const candidates = [profile.avatar, profile.avatar_url];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim() && !candidate.includes("dicebear.com")) {
      return withAvatarRevision(candidate.trim());
    }
  }

  const seed = profile.id || profile.name || "agent";
  const index = (hashString(seed) % AVATAR_COUNT) + 1;
  return withAvatarRevision(`/static/avatars/avatar_${String(index).padStart(3, "0")}.jpg`);
}

/** Initialen fuer den letzten Fallback (Bild nicht ladbar). */
export function profileInitials(profile: AgentProfile): string {
  const source = (profile.person_name || profile.name || profile.id || "?").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) {
    const only = parts[0] ?? "?";
    return only.slice(0, 2).toUpperCase();
  }
  const first = parts[0] ?? "";
  const last = parts[parts.length - 1] ?? "";
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

/* ------------------------------------------------------------------ *
 * Anzeige-Helfer
 * ------------------------------------------------------------------ */

export function displayName(profile: AgentProfile): string {
  const person = (profile.person_name ?? "").trim();
  const role = (profile.name ?? "").trim();
  if (person && role) return `${person} — ${role}`;
  return person || role || profile.id;
}

/** Nur der Name der Person, sonst die Stelle. */
export function personLabel(profile: AgentProfile): string {
  return (profile.person_name ?? "").trim() || roleName(profile);
}

/** Kurzer Rollenname (ohne Personenpraefix) fuer kompakte Karten. */
export function roleName(profile: AgentProfile): string {
  return (profile.name ?? "").trim() || profile.id;
}

export function profilePrompt(profile: AgentProfile): string {
  return (profile.system_prompt ?? profile.prompt ?? "").trim();
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("de-DE").format(value);
}

/* ------------------------------------------------------------------ *
 * Filterung
 * ------------------------------------------------------------------ */

export type StatusFilter = "all" | "work" | ProfileStatus;

export interface ProfileFilterState {
  query: string;
  domain: string | "all";
  status: StatusFilter;
  favoritesOnly: boolean;
}

export const EMPTY_FILTER: ProfileFilterState = {
  query: "",
  domain: "all",
  status: "all",
  favoritesOnly: false,
};

/**
 * Eine Query trifft, wenn sie in Personenname, Rollenname, ID, Beschreibung
 * oder Kategorie vorkommt — dieselben Felder wie im Alt-UI (`renderHermesProfilesList`).
 */
export function matchesQuery(profile: AgentProfile, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    profile.person_name,
    profile.name,
    profile.id,
    profile.description,
    profile.category,
    profile.callsign,
  ]
    .filter((v): v is string => typeof v === "string")
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

export function filterProfiles(
  profiles: ReadonlyArray<AgentProfile>,
  filter: ProfileFilterState,
): AgentProfile[] {
  return profiles.filter((profile) => {
    if (!matchesQuery(profile, filter.query)) return false;
    if (filter.domain !== "all" && (profile.category ?? "") !== filter.domain) return false;
    if (filter.status === "active" && normalizeStatus(profile.status) === "inactive") return false;
    if (filter.status !== "all" && filter.status !== "work" && filter.status !== "active" && normalizeStatus(profile.status) !== filter.status) return false;
    if (filter.favoritesOnly && !profile.is_favorite) return false;
    return true;
  });
}

/**
 * Sortierung: Favoriten zuerst, dann Personenname. Reine
 * Anzeigereihenfolge — die Serverliste bleibt unveraendert.
 */
export function sortProfiles(profiles: ReadonlyArray<AgentProfile>): AgentProfile[] {
  return [...profiles].sort((a, b) => {
    const favDelta = Number(Boolean(b.is_favorite)) - Number(Boolean(a.is_favorite));
    if (favDelta !== 0) return favDelta;
    const an = (a.person_name || a.name || a.id).toLowerCase();
    const bn = (b.person_name || b.name || b.id).toLowerCase();
    return an.localeCompare(bn, "de");
  });
}

export interface CountsByStatus {
  total: number;
  active: number;
  standby: number;
  inactive: number;
  favorites: number;
}

export function countProfiles(profiles: ReadonlyArray<AgentProfile>): CountsByStatus {
  const counts: CountsByStatus = { total: profiles.length, active: 0, standby: 0, inactive: 0, favorites: 0 };
  for (const profile of profiles) {
    counts[normalizeStatus(profile.status)] += 1;
    if (profile.is_favorite) counts.favorites += 1;
  }
  return counts;
}

/** Alle im Bestand tatsaechlich vorkommenden Kategorien, sortiert. */
export function availableDomains(profiles: ReadonlyArray<AgentProfile>): string[] {
  const seen = new Set<string>();
  for (const profile of profiles) {
    const cat = (profile.category ?? "").trim();
    if (cat) seen.add(cat);
  }
  return [...seen].sort((a, b) => a.localeCompare(b, "de"));
}
