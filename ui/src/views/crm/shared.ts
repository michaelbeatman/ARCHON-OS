/* CRM-Shared (P3, 14.12.2026) — Typen/Helfer für AddressesView +
 * ContactDrawer. Alle Feld-/Statuslisten spiegeln static/js/crm_studio.js
 * und backend/crm_service.py (list_contacts/get_contact_detail/save_contact).
 */

export type Rec = Record<string, unknown>;

export const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
export const sStr = (r: Rec, k: string): string =>
  typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]);
export const sNum = (r: Rec, k: string): number => {
  const n = typeof r[k] === "number" ? (r[k] as number) : parseFloat(sStr(r, k));
  return Number.isFinite(n) ? n : 0;
};
export const sBool = (r: Rec, k: string): boolean => r[k] === true || r[k] === 1;

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const ini = parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
  return ini || "??";
}

export function dateShort(v: unknown): string {
  const s = typeof v === "string" ? v : v == null ? "" : String(v);
  return s ? s.slice(0, 10) : "—";
}

/** Status-Pill-Farben wie getStatusPill (crm_studio.js). */
export function statusPillClass(status: string): string {
  const s = (status || "Vernetzt").trim();
  if (s === "In Dialog") return "border-amber-300/50 bg-amber-50 text-amber-700 dark:border-amber-300/50 dark:bg-amber-950/60 dark:text-amber-300";
  if (s === "Regelmäßiger Kontakt")
    return "border-emerald-300/50 bg-emerald-50 text-emerald-700 dark:border-emerald-300/50 dark:bg-emerald-950/60 dark:text-emerald-300";
  if (s === "Erstnachricht") return "border-blue-300/50 bg-blue-50 text-blue-700 dark:border-blue-300/50 dark:bg-blue-950/60 dark:text-blue-300";
  if (s === "Interview" || s === "Interview vereinbart")
    return "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] dark:border-[var(--ds-border)] dark:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-accent)]";
  if (s === "Irrelevant" || s === "Kein_Interesse" || s === "Gesperrt_1Jahr")
    return "border-rose-300/40 bg-rose-50 text-rose-700 dark:border-rose-300/40 dark:bg-rose-950/60 dark:text-rose-300";
  return "border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300";
}

export function ratingStars(rating: number): string {
  const r = Math.max(0, Math.min(5, Math.floor(rating) || 0));
  return "★".repeat(r) + "☆".repeat(5 - r);
}

/** Tags aus Detail/Liste: tags_list bevorzugt, sonst tags-JSON/String (populateDrawerForm). */
export function parseTags(c: Rec): string[] {
  if (Array.isArray(c.tags_list) && c.tags_list.length > 0) return (c.tags_list as unknown[]).map(String);
  const raw = c.tags;
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === "string" && raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed.map(String) : [raw];
    } catch {
      return [raw];
    }
  }
  return [];
}

export interface ContactPerson {
  name: string;
  role: string;
  email: string;
  phone: string;
}

/** Ansprechpartner aus ansprechpartner_json (Backend-Spalte) defensiv parsen. */
export function parsePersons(c: Rec): ContactPerson[] {
  const raw = c.ansprechpartner_json ?? c.ansprechpartner ?? c.contact_persons;
  let arr: unknown[] = [];
  if (Array.isArray(raw)) arr = raw;
  else if (typeof raw === "string" && raw.trim()) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return [];
    }
  }
  return arr.map((x) => {
    const r = asRec(x);
    return {
      name: sStr(r, "name"),
      role: sStr(r, "role") || sStr(r, "funktion"),
      email: sStr(r, "email"),
      phone: sStr(r, "phone") || sStr(r, "telefon"),
    };
  });
}

export const STATUS_OPTIONS = [
  { value: "Vernetzt", label: "🟡 Vernetzt" },
  { value: "Erstnachricht", label: "Erstnachricht" },
  { value: "Im Dialog", label: "Im Dialog" },
  { value: "Regelmäßiger Kontakt", label: "Regelmäßiger Kontakt" },
  { value: "Interview", label: "Interview vereinbart" },
  { value: "Parkposition", label: "Parkposition" },
  { value: "Kunde", label: "Kunde (Debitor)" },
  { value: "Lieferant", label: "Lieferant (Kreditor)" },
  { value: "Kein_Interesse", label: "Kein Interesse" },
  { value: "Irrelevant", label: "Irrelevant" },
  { value: "Gesperrt_1Jahr", label: "Gesperrt (1 Jahr)" },
];

export const ROLE_ASSIGN_OPTIONS = [
  { value: "", label: "(Automatisch erkennen)" },
  { value: "Executive Search", label: "Executive Search" },
  { value: "Recruiter / Headhunter", label: "Recruiter / Headhunter" },
  { value: "GF / Inhaber / CEO", label: "GF / Inhaber / CEO" },
  { value: "Entscheider / Führung", label: "Entscheider / Führung" },
  { value: "Private Equity / Investor", label: "Private Equity / Investor" },
  { value: "Finance / CFO", label: "Finance / CFO" },
  { value: "HR / Personal", label: "HR / Personal" },
  { value: "Consulting / Beratung", label: "Consulting / Beratung" },
  { value: "Quality / GMP", label: "Quality / GMP" },
  { value: "Healthcare / Pharma", label: "Healthcare / Pharma" },
  { value: "Interim / Freelance", label: "Interim / Freelance" },
  { value: "Sonstige", label: "Sonstige" },
];

export const ZAHLUNGSART_OPTIONS = [
  { value: "Rechnung", label: "Rechnung (Standard)" },
  { value: "SEPA-Basislastschrift", label: "SEPA-Basislastschrift" },
  { value: "SEPA-Firmenlastschrift", label: "SEPA-Firmenlastschrift B2B" },
  { value: "Vorkasse", label: "Vorkasse" },
  { value: "Nachnahme", label: "Nachnahme" },
  { value: "Kreditkarte", label: "Kreditkarte" },
];

export const PREISGRUPPE_OPTIONS = [
  { value: "Standard", label: "Standard (Endkunde / Einzelpreise)" },
  { value: "Grosskunde A", label: "Großkunde A (-10%)" },
  { value: "B2B Fachhandel", label: "B2B Fachhandel (-20%)" },
  { value: "Konzernpartner", label: "Konzernpartner / Rahmenvertrag" },
];

export const STEUERGEBIET_OPTIONS = [
  { value: "Inland (19%)", label: "Inland (Regelsteuersatz 19% / 7%)" },
  { value: "EU steuerfrei mit USt-Id", label: "Steuerfreie innergem. Lieferung (§ 4 Nr. 1b UStG)" },
  { value: "Drittland steuerfrei", label: "Drittland (Ausfuhrlieferung steuerfrei)" },
];

export const LEGAL_BASIS_OPTIONS = [
  { value: "art6_1_f", label: "Art. 6 Abs. 1 lit. f: Berechtigtes Interesse (B2B-Erstkontakt & Direktmarketing)" },
  { value: "art6_1_b", label: "Art. 6 Abs. 1 lit. b: Vertragserfüllung & Vorvertragliche Maßnahmen" },
  { value: "art6_1_a", label: "Art. 6 Abs. 1 lit. a: Ausdrückliche Einwilligung (Opt-In)" },
  { value: "art6_1_c", label: "Art. 6 Abs. 1 lit. c: Rechtliche Verpflichtung (z. B. HGB / AO)" },
];

export const LEGAL_BASIS_DESCRIPTIONS: Record<string, string> = {
  art6_1_f: "Art. 6 Abs. 1 lit. f DSGVO (Berechtigtes Interesse im B2B-Umfeld)",
  art6_1_b: "Art. 6 Abs. 1 lit. b DSGVO (Vertragserfüllung / Vorvertragliche Maßnahmen)",
  art6_1_a: "Art. 6 Abs. 1 lit. a DSGVO (Ausdrückliche Einwilligung / Opt-In)",
  art6_1_c: "Art. 6 Abs. 1 lit. c DSGVO (Rechtliche Verpflichtung gem. HGB/AO)",
};

export const RETENTION_OPTIONS = [
  { value: "commercial_10y", label: "8 Jahre Aufbewahrung (§ 147 Abs. 3 AO / § 257 Abs. 4 HGB – BEG IV Buchungsbelege & Rechnungen)" },
  { value: "general_3y", label: "3 Jahre regelmäßige Verjährungsfrist (§ 195 BGB – Geschäftskorrespondenz)" },
  { value: "applicant_6m", label: "6 Monate nach Zweckfortfall (Bewerberdaten gem. AGG)" },
  { value: "immediate", label: "Sofortige Löschung nach Zweckfortfall" },
];

/** Classic-Dokumentenpositionen (Fallback, wenn der Artikelstamm leer ist). */
export interface DocItemOption {
  key: string;
  title: string;
  price: number;
  unit: string;
  label: string;
}

export const DOC_ITEMS_FALLBACK: DocItemOption[] = [
  { key: "fallback-180", title: "Senior AI Architecture Consulting", price: 180, unit: "Std.", label: "Senior AI Architecture Consulting (180,00 € / Std.)" },
  { key: "fallback-4500", title: "Archon OS Enterprise Subscription", price: 4500, unit: "Pauschal", label: "Archon OS Enterprise Subscription (4.500,00 € / Pauschal)" },
  { key: "fallback-950", title: "Dedizierter Agenten-Cluster & Setup", price: 950, unit: "Setup", label: "Dedizierter Agenten-Cluster & Setup (950,00 € / Setup)" },
];
