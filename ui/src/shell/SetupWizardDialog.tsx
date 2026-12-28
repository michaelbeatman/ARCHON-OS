/**
 * Setup-Wizard (Ersteinrichtung) — nativer React-Port von
 * static/js/onboarding_wizard.js (M145-Paket 6b-Nachzug, V4).
 *
 * Gleiche 5 Schritte, gleiche Backend-Endpunkte und Payloads wie das
 * Legacy-Original: GET /api/onboarding/status (Hydratisierung),
 * POST /api/onboarding/test-provider, POST /api/onboarding/test-integration,
 * POST /api/onboarding/skip, POST /api/onboarding/complete.
 * API-Keys werden nie vom Server zurückgespielt (nur "gespeichert"-Platzhalter).
 *
 * Öffnen: Button im SystemSettingsModal oder Event
 * `archon:open-dialog {name: "openArchonSetupWizard"}` (DialogHost).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Badge, Button, FormField, Input, Modal, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { SetupCompanionServicesCard } from "./SetupCompanionServicesCard";
import { MobileAccessCard } from "@/views/settings/MobileAccessCard";

const WIZARD_STRINGS = {
  "de": {
    "err_company_required": "Bitte geben Sie einen Firmen- bzw. Organisationsnamen ein.",
    "err_operator_required": "Bitte tragen Sie einen verantwortlichen Bediener ein und bestätigen Sie Art. 4 EU AI Act (schaltet HIGH_RISK-Agenten frei).",
    "err_domain_required": "Bitte lassen Sie mindestens eine Spezialisten-Domäne aktiviert.",
    "art4_section": "EU AI Act Art. 4 — Verantwortlicher Bediener (Pflicht für HIGH_RISK-Agenten)",
    "art4_desc": "Hochrisiko-Profile (z. B. CEO, Finanzen, Recht, HR) dürfen laut EU AI Act Art. 4 erst genutzt werden, wenn mindestens ein aktiver Bediener mit KI-Kompetenznachweis registriert ist.",
    "art4_ready_badge": "✓ Art.-4-Register aktiv ({count})",
    "art4_required_badge": "Pflicht für Erststart",
    "art4_operator_name": "Name des verantwortlichen Bedieners *",
    "art4_operator_name_placeholder": "z. B. Max Mustermann",
    "art4_operator_role": "Rolle / Funktion",
    "art4_operator_role_placeholder": "Geschäftsführung / Operator",
    "art4_confirm": "Ich bestätige meine KI-Kompetenz gemäß EU AI Act Art. 4 & HITL-Freigabeprotokoll (schaltet alle Risiko-Stufen inkl. HIGH_RISK frei).",
    "completed_toast": "Archon OS Einrichtung abgeschlossen!",
    "brand_invalid_file": "Bitte wählen Sie ein PNG-, JPG-, WEBP- oder GIF-Bild unter 240 KB aus.",
    "brand_preset_standard": "Archon OS Standard",
    "brand_preset_compact": "Kompakt-Emblem",
    "brand_preset_badge": "Classic Badge",
    "apikey_keep_placeholder": "•••••••• (gespeichert — leer lassen zum Behalten)",
    "step1_title": "Unternehmens- & Mandanten-Stammdaten",
    "step1_desc": "Basis für Briefbögen, Angebote, Rechnungen, Verträge und Boardroom-Dossiers. Wird ausschließlich lokal gespeichert.",
    "brand_section": "CI-Brand & Ecken-Logo (Sidebar oben links)",
    "brand_desc": "Wählen Sie das Logo für die Ecke oben links aus oder laden Sie Ihr eigenes Firmenlogo hoch.",
    "brand_custom_url": "Logo-Pfad / URL",
    "brand_custom_url_placeholder": "/static/archon_os_logo.png",
    "brand_upload_btn": "Eigenes Logo hochladen...",
    "brand_reset_btn": "Archon Standard",
    "brand_corner_preview": "Vorschau Sidebar-Ecke",
    "company_name": "Firmenname / Organisation *",
    "company_name_placeholder": "z. B. Muster Holding GmbH",
    "legal_form": "Rechtsform",
    "legal_form_placeholder": "z. B. GmbH, UG, AG, e.K., Einzelunternehmen",
    "address": "Geschäftsadresse",
    "address_placeholder": "Straße, PLZ, Ort, Land",
    "tax_id": "Steuernummer",
    "tax_id_placeholder": "Optionale Steuernummer",
    "vat_id": "USt-IdNr.",
    "vat_id_placeholder": "z. B. DE123456789",
    "iban": "IBAN",
    "iban_placeholder": "Optionale IBAN (z. B. DE89...)",
    "bic": "BIC / SWIFT",
    "bic_placeholder": "Optionaler BIC (8 oder 11 Zeichen)",
    "currency": "Basiswährung",
    "language": "System- & Direktiven-Sprache",
    "lang_en": "English (International)",
    "lang_de": "Deutsch (DACH)",
    "step2_title": "KI-Provider & Zero-Egress Datenschutz-Routing",
    "step2_desc": "Verbinden Sie Cloud-APIs, lokale Modelle (Ollama / LM Studio) oder OmniRoute. API-Keys werden gehärtet (chmod 0600) abgelegt.",
    "zero_egress_title": "Zero-Egress Datenschutz-Routing erzwingen (DSGVO / Lokal)",
    "zero_egress_desc": "Sensible Finanz-, Vertrags-, Personal- und CRM-Daten verbleiben strikt auf lokalen LLMs (Ollama / LM Studio) und verlassen Ihr System nie.",
    "local_badge": "Lokal / Self-Hosted",
    "cloud_badge": "HTTPS Cloud",
    "models_unit": "Modelle",
    "configured_badge": "Hinterlegt",
    "apikey_placeholder": "API-Key eingeben...",
    "base_url_label": "Endpunkt-URL",
    "testing_btn": "Prüfe...",
    "test_btn": "Verbindung testen",
    "step3_title": "Kommunikationskanäle & Obsidian Second Brain",
    "step3_desc": "Optionale Anbindungen für E-Mail-Postfach, Telegram-Steuerung und Ihren lokalen Obsidian-Wissensspeicher.",
    "vault_section": "Obsidian Second Brain Vault",
    "vault_path": "Pfad zum Obsidian-Vault",
    "vault_placeholder": "./obsidian_vault",
    "email_section": "E-Mail-Anbindung (IMAP & SMTP)",
    "imap_host": "IMAP-Server",
    "imap_port": "IMAP-Port",
    "smtp_host": "SMTP-Server",
    "smtp_port": "SMTP-Port",
    "email_user": "E-Mail-Benutzer / Adresse",
    "email_pass": "E-Mail-App-Passwort",
    "telegram_section": "Telegram Executive Bridge",
    "tg_token": "Telegram Bot-Token (@BotFather)",
    "tg_chat_id": "Autorisierte Chat-ID",
    "tg_verify": "Telegram-Bot beim Abschließen live via getMe prüfen",
    "step_int_title": "n8n Agent Harness & Externe Zugangsdaten (Credential Vault)",
    "step_int_desc": "Verbinden Sie Ihre deterministische n8n-Workflow-Engine, das ARCHON CRM (PocketBase) sowie externe API-Schlüssel (gehärtet mit chmod 0600 in .env gespeichert).",
    "n8n_section": "n8n Workflow-Engine & Deterministischer Agent Harness",
    "n8n_url": "n8n Instanz-URL",
    "n8n_webhook_path": "Ausführungs-Webhook-Pfad",
    "n8n_api_key": "n8n REST API-Key (X-N8N-API-KEY)",
    "n8n_webhook_secret": "n8n Webhook Secret-Token",
    "ext_vault_section": "Externe Zugangsdaten (CRM, LinkedIn, Scraper & GitHub)",
    "pb_url": "ARCHON CRM / PocketBase URL",
    "firecrawl_key": "Firecrawl API-Key (Web-Scraper & Competitor-Radar)",
    "linkedin_token": "LinkedIn Access-Token (Social-Media-Publishing)",
    "github_token": "GitHub Personal Access Token (Repos & PR-Automation)",
    "brave_key": "Brave Search API-Key (Research Scout)",
    "dms_section": "Lebenszeichen für den Serverbetrieb (Dead-Man-Switch)",
    "dms_desc": "Archon meldet sich alle zwei Minuten bei einem Dienst auf einem anderen Rechner, z. B. Healthchecks.io oder Uptime Kuma. Bleibt die Meldung aus, schlägt dieser Dienst Alarm. Auf einem Laptop kann es aus bleiben. Später änderbar unter Einstellungen > Container, dort steht auch der Alertmanager.",
    "dms_enable": "Lebenszeichen senden",
    "dms_url": "Adresse des Empfängers",
    "step4_title": "Spezialisten-Domänen aktivieren (70 Spezialisten)",
    "step4_desc": "Wählen Sie die aktiven Fachbereiche für Mission Control und den AI Boardroom. Die kompakten SOUL-Direktiven werden automatisch synchronisiert.",
    "select_all": "Alle auswählen (8)",
    "select_core": "Nur Kern-Domänen",
    "specialists_count": "{count} Spezialisten",
    "no_domains_hint": "Keine Domänen vom Server geladen — die aktive Auswahl wird beim Abschließen übernommen.",
    "title": "Willkommen bei Archon Agentic OS",
    "skipping_btn": "Wird übersprungen...",
    "skip_btn": "Einrichtung überspringen",
    "back_btn": "Zurück",
    "next_btn": "Weiter",
    "saving_btn": "Speichere Konfiguration...",
    "finish_btn": "Einrichtung abschließen",
    "existing_banner_title": "Bestehende Archon-OS-Daten erkannt",
    "step1": "1. Unternehmen & Mandant",
    "step2": "2. KI-Provider & Zero-Egress",
    "step3": "3. Kanäle & Vault",
    "step4int": "4. n8n & Externe Zugänge",
    "step5": "5. Spezialisten-Domänen",
    "badge": "Ersteinrichtung"
  },
  "en": {
    "badge": "First-Run Setup",
    "title": "Welcome to Archon Agentic OS",
    "subtitle": "Configure your tenant, AI engines, communication channels, and specialist cadre in 5 quick steps.",
    "step1": "1. Company & Tenant",
    "step2": "2. AI Providers & Zero-Egress",
    "step3": "3. Channels & Vault",
    "step4int": "4. n8n & External Access",
    "step5": "5. Specialist Domains",
    "step1_title": "Company & Primary Tenant Profile",
    "step1_desc": "Used for corporate letterheads, invoices, contracts, and executive syntheses. Stored locally on your instance.",
    "brand_section": "CI Brand & Corner Logo (Top-Left Sidebar)",
    "brand_desc": "Choose which logo appears in the top-left corner of your workspace or upload a custom company mark.",
    "brand_corner_preview": "Top-Left Corner Preview",
    "brand_upload_btn": "Upload Custom Logo...",
    "brand_reset_btn": "Archon Standard",
    "brand_custom_url": "Logo Path / URL",
    "brand_custom_url_placeholder": "/static/archon_os_logo.png",
    "brand_preset_standard": "Archon OS Standard",
    "brand_preset_compact": "Compact Emblem",
    "brand_preset_badge": "Classic Badge",
    "brand_invalid_file": "Please select a PNG, JPG, WEBP, or GIF image under 240 KB.",
    "company_name": "Company / Organization Name *",
    "company_name_placeholder": "e.g. Horizon Ventures LLC",
    "legal_form": "Legal Form",
    "legal_form_placeholder": "e.g. LLC, Inc., Ltd., GmbH",
    "address": "Business Address",
    "address_placeholder": "Street, Postal Code, City, Country",
    "tax_id": "Tax ID / EIN",
    "tax_id_placeholder": "Optional tax number",
    "vat_id": "VAT / Sales Tax ID",
    "vat_id_placeholder": "e.g. EU123456789",
    "iban": "IBAN / Account",
    "iban_placeholder": "Optional IBAN (e.g. DE89...)",
    "bic": "BIC / SWIFT",
    "bic_placeholder": "Optional BIC (8 or 11 chars)",
    "currency": "Base Currency",
    "language": "Workspace & Guardrail Language",
    "lang_en": "English (Global)",
    "lang_de": "Deutsch (DACH)",
    "err_company_required": "Please enter a Company / Organization Name to continue.",
    "err_operator_required": "Please enter a responsible operator name and confirm EU AI Act Art. 4 (unlocks HIGH_RISK agents).",
    "art4_section": "EU AI Act Art. 4 — Responsible Operator (Required for HIGH_RISK Agents)",
    "art4_desc": "High-risk profiles (e.g. CEO, Finance, Legal, HR) require at least one registered operator with Art. 4 AI literacy attestation before activation.",
    "art4_ready_badge": "✓ Art. 4 Register Active ({count})",
    "art4_required_badge": "Required for First Run",
    "art4_operator_name": "Responsible Operator Name *",
    "art4_operator_name_placeholder": "e.g. Alex Morgan",
    "art4_operator_role": "Role / Function",
    "art4_operator_role_placeholder": "Managing Director / Operator",
    "art4_confirm": "I confirm AI literacy per EU AI Act Art. 4 & HITL approval protocol (unlocks all tiers incl. HIGH_RISK).",
    "existing_banner_title": "Existing Archon OS Data Detected",
    "existing_banner_desc": "Skipping keeps all existing databases, settings, and API keys untouched. You can reopen this assistant anytime in Settings.",
    "step2_title": "AI Providers & Zero-Egress Privacy Routing",
    "step2_desc": "Connect cloud APIs, local engines (Ollama / LM Studio), or OmniRoute. Secret keys are saved with strict 0600 permissions.",
    "zero_egress_title": "Enforce Zero-Egress Privacy Routing (GDPR / Strict Local)",
    "zero_egress_desc": "Sensitive finance, legal, HR, and CRM payloads stay strictly on local LLMs (Ollama / LM Studio) and never leave your machine.",
    "configured_badge": "Configured",
    "local_badge": "Local / Self-Hosted",
    "cloud_badge": "HTTPS Cloud",
    "apikey_placeholder": "Enter API key...",
    "apikey_keep_placeholder": "•••••••• (saved — leave blank to keep)",
    "base_url_label": "Endpoint URL",
    "test_btn": "Test Connection",
    "testing_btn": "Probing...",
    "models_unit": "models",
    "step3_title": "Communication Channels & Second Brain Vault",
    "step3_desc": "Optional integrations for email inbox/dispatch, Telegram mobile command, and Obsidian Markdown sync.",
    "vault_section": "Obsidian Second Brain Vault",
    "vault_path": "Vault Directory Path",
    "vault_placeholder": "./obsidian_vault",
    "email_section": "Email Integration (IMAP & SMTP)",
    "imap_host": "IMAP Host",
    "imap_port": "IMAP Port",
    "smtp_host": "SMTP Host",
    "smtp_port": "SMTP Port",
    "email_user": "Email Username / Address",
    "email_pass": "Email App Password",
    "telegram_section": "Telegram Executive Bridge",
    "tg_token": "Telegram Bot Token (@BotFather)",
    "tg_chat_id": "Authorized Chat ID",
    "tg_verify": "Verify Telegram Bot via getMe upon completion",
    "step_int_title": "n8n Automation Harness & External Credentials Vault",
    "step_int_desc": "Connect your deterministic n8n workflow engine, ARCHON CRM PocketBase bridge, and external API credentials (stored encrypted/0600 in .env).",
    "n8n_section": "n8n Workflow Engine & Agent Harness",
    "n8n_url": "n8n Instance URL",
    "n8n_webhook_path": "Execution Webhook Path",
    "n8n_api_key": "n8n REST API Key (X-N8N-API-KEY)",
    "n8n_webhook_secret": "n8n Webhook Secret Token",
    "ext_vault_section": "External Services & Social/Scraper Credentials",
    "pb_url": "ARCHON CRM / PocketBase URL",
    "firecrawl_key": "Firecrawl API Key (Web Scraper & Competitor Radar)",
    "linkedin_token": "LinkedIn Access Token (Social Publishing)",
    "github_token": "GitHub Personal Access Token (Code & PRs)",
    "brave_key": "Brave Search API Key (Research Scout)",
    "dms_section": "Heartbeat for Server Operation (Dead Man's Switch)",
    "dms_desc": "Archon reports every two minutes to a service on another machine, e.g. Healthchecks.io or Uptime Kuma. If the report stops, that service raises the alarm. You can leave this off on a laptop. Change it later under Settings > Container, where you also find the Alertmanager.",
    "dms_enable": "Send heartbeat",
    "dms_url": "Receiver address",
    "step4_title": "Activate Specialist Domains (70 Specialists)",
    "step4_desc": "Select which specialist departments should be active in Mission Control and the AI Boardroom. Compact SOUL directives will be synchronized automatically.",
    "select_all": "Select All (8)",
    "select_core": "Core Business Only",
    "selected_summary": "{domains} of {totalDomains} domains active · {specialists} of {totalSpecialists} specialists ready",
    "specialists_count": "{count} Specialists",
    "err_domain_required": "Please keep at least one specialist domain enabled.",
    "no_domains_hint": "No domains loaded from server — the active selection will be applied on completion.",
    "skip_btn": "Skip Setup",
    "skipping_btn": "Skipping...",
    "back_btn": "Back",
    "next_btn": "Continue",
    "finish_btn": "Complete Setup",
    "saving_btn": "Saving Configuration...",
    "completed_toast": "Archon OS setup completed!"
  }
} as const;

interface ProviderEntry {
  id: string;
  name: string;
  env_key?: string | null;
  url_env_key?: string;
  is_local: boolean;
  requires_key?: boolean;
  configured: boolean;
  default_base_url?: string;
}

interface SpecialistDomain {
  id: string;
  category_de?: string;
  category_en?: string;
  description_de?: string;
  description_en?: string;
  specialist_count?: number;
}

interface ProbeResult {
  ok: boolean;
  latency_ms?: number;
  models_detected?: number;
  detail?: string;
}

interface WizardForm {
  company_name: string;
  legal_form: string;
  address: string;
  tax_id: string;
  vat_id: string;
  iban: string;
  bic: string;
  currency: string;
  language: string;
  logo_url: string;
  zero_egress: boolean;
  providerKeys: Record<string, string>;
  providerUrls: Record<string, string>;
  obsidian_vault_path: string;
  imap_host: string;
  imap_port: number;
  smtp_host: string;
  smtp_port: number;
  email_user: string;
  email_password: string;
  bot_token: string;
  chat_id: string;
  verify_telegram: boolean;
  n8n_url: string;
  n8n_webhook_path: string;
  n8n_api_key: string;
  n8n_webhook_secret: string;
  pocketbase_url: string;
  firecrawl_api_key: string;
  linkedin_access_token: string;
  github_token: string;
  brave_api_key: string;
  dead_man_switch_enabled: boolean;
  heartbeat_webhook_url: string;
  active_domains: string[];
  operator_name: string;
  operator_role: string;
  art4_confirmed: boolean;
}

const DEFAULT_FORM: WizardForm = {
  company_name: "",
  legal_form: "",
  address: "",
  tax_id: "",
  vat_id: "",
  iban: "",
  bic: "",
  currency: "EUR",
  language: "en",
  logo_url: "/static/archon_os_logo.png",
  zero_egress: false,
  providerKeys: {},
  providerUrls: {},
  obsidian_vault_path: "./obsidian_vault",
  imap_host: "",
  imap_port: 993,
  smtp_host: "",
  smtp_port: 587,
  email_user: "",
  email_password: "",
  bot_token: "",
  chat_id: "",
  verify_telegram: false,
  n8n_url: "http://localhost:5678",
  n8n_webhook_path: "/webhook/archon-execution",
  n8n_api_key: "",
  n8n_webhook_secret: "",
  pocketbase_url: "http://127.0.0.1:8090",
  firecrawl_api_key: "",
  linkedin_access_token: "",
  github_token: "",
  brave_api_key: "",
  dead_man_switch_enabled: false,
  heartbeat_webhook_url: "",
  active_domains: [],
  operator_name: "",
  operator_role: "Geschäftsführung / Operator",
  art4_confirmed: true,
};

const FALLBACK_PROVIDERS: ProviderEntry[] = [
  { id: "openrouter", name: "OpenRouter", env_key: "OPENROUTER_API_KEY", is_local: false, requires_key: true, configured: false, default_base_url: "https://openrouter.ai/api/v1" },
  { id: "openai", name: "OpenAI", env_key: "OPENAI_API_KEY", is_local: false, requires_key: true, configured: false, default_base_url: "https://api.openai.com/v1" },
  { id: "anthropic", name: "Anthropic", env_key: "ANTHROPIC_API_KEY", is_local: false, requires_key: true, configured: false, default_base_url: "https://api.anthropic.com/v1" },
  { id: "gemini", name: "Google Gemini", env_key: "GEMINI_API_KEY", is_local: false, requires_key: true, configured: false, default_base_url: "https://generativelanguage.googleapis.com/v1beta" },
  { id: "groq", name: "Groq", env_key: "GROQ_API_KEY", is_local: false, requires_key: true, configured: false, default_base_url: "https://api.groq.com/openai/v1" },
  { id: "ollama", name: "Ollama (Local)", env_key: null, url_env_key: "OLLAMA_BASE_URL", is_local: true, requires_key: false, configured: false, default_base_url: "http://localhost:11434" },
  { id: "lm_studio", name: "LM Studio (Local)", env_key: null, url_env_key: "LM_STUDIO_URL", is_local: true, requires_key: false, configured: false, default_base_url: "http://localhost:1234/v1" },
  { id: "omniroute", name: "OmniRoute Hub", env_key: "OMNIROUTE_API_KEY", url_env_key: "OMNIROUTE_URL", is_local: true, requires_key: false, configured: false, default_base_url: "http://localhost:20128/v1" },
];

const CORE_DOMAINS = ["strategy_leadership", "legal_tax_compliance", "sales_crm_growth", "tech_software_data"];
const CURRENCIES = ["EUR", "USD", "GBP", "CHF"];
const STEP_KEYS = ["step1", "step2", "step3", "step4int", "step5"] as const;

function asRecord(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}
function asNumber(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}
function errText(data: Record<string, unknown>, status: number): string {
  const d = data.detail;
  if (typeof d === "string" && d) return d;
  if (d && typeof d === "object") {
    const m = (d as Record<string, unknown>).message;
    if (typeof m === "string" && m) return m;
  }
  return `HTTP ${status}`;
}
function formatAddressForInput(addr: unknown): string {
  if (!addr) return "";
  if (typeof addr === "string") return addr;
  if (typeof addr === "object") {
    const a = addr as Record<string, unknown>;
    const city = [a.postal_code, a.city].map((x) => asString(x)).filter(Boolean).join(" ").trim();
    return [asString(a.street), city, asString(a.country)].filter(Boolean).join(", ");
  }
  return String(addr);
}
function storedCornerLogo(): string {
  try {
    const raw = window.localStorage.getItem("archon_theme_custom");
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (typeof parsed.logoUrl === "string") return parsed.logoUrl;
    }
  } catch {
    /* ignore */
  }
  return "";
}
function previewCornerLogo(url: string) {
  const clean = url.trim() || "/static/archon_os_logo.png";
  const img = document.getElementById("sidebar-logo-img") as HTMLImageElement | null;
  if (img) img.src = clean;
}
function persistCornerLogo(url: string) {
  const clean = url.trim() || "/static/archon_os_logo.png";
  previewCornerLogo(clean);
  try {
    const raw = window.localStorage.getItem("archon_theme_custom");
    const base: Record<string, unknown> = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    base.logoUrl = clean;
    window.localStorage.setItem("archon_theme_custom", JSON.stringify(base));
  } catch {
    /* optional */
  }
}
function showCompletionToast(message: string) {
  const toast = document.createElement("div");
  toast.style.cssText =
    "position:fixed;bottom:22px;right:22px;z-index:99995;background:#10b981;color:#fff;padding:11px 18px;border-radius:10px;font-family:Outfit,sans-serif;font-size:13px;font-weight:700;box-shadow:0 12px 30px rgba(0,0,0,.25)";
  toast.textContent = message;
  document.body.appendChild(toast);
  window.setTimeout(() => toast.remove(), 3600);
}

export function SetupWizardDialog() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<WizardForm>(DEFAULT_FORM);
  const [wizardProfiles, setWizardProfiles] = useState<Array<{ id: string; name: string; person_name?: string; status?: string; is_favorite?: boolean }>>([]);
  const [activeProfileIds, setActiveProfileIds] = useState<Set<string>>(() => new Set(["default"]));
  const [profileQuery, setProfileQuery] = useState("");
  const [statusData, setStatusData] = useState<Record<string, unknown>>({});
  const [literacyCount, setLiteracyCount] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [probeResults, setProbeResults] = useState<Record<string, ProbeResult>>({});
  const [probing, setProbing] = useState<Record<string, boolean>>({});
  const [wizardLang, setWizardLang] = useState<"de" | "en">(() => {
    try {
      const stored = window.localStorage.getItem("archon_lang") || window.localStorage.getItem("archon_language");
      if (stored) return stored.toLowerCase().startsWith("de") ? "de" : "en";
    } catch {
      /* ignore */
    }
    return typeof navigator !== "undefined" && navigator.language.toLowerCase().startsWith("de") ? "de" : "en";
  });
  const wt = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      const dict = WIZARD_STRINGS[wizardLang] as Record<string, string>;
      let text = dict[key] ?? (WIZARD_STRINGS.de as Record<string, string>)[key] ?? key;
      if (params) {
        for (const [pk, pv] of Object.entries(params)) text = text.replaceAll(`{${pk}}`, String(pv));
      }
      return text;
    },
    [wizardLang],
  );
  const fileRef = useRef<HTMLInputElement | null>(null);

  const patch = useCallback((p: Partial<WizardForm>) => {
    setForm((prev) => ({ ...prev, ...p }));
  }, []);
  const patchProviderKey = useCallback((id: string, value: string) => {
    setForm((prev) => ({ ...prev, providerKeys: { ...prev.providerKeys, [id]: value } }));
  }, []);
  const patchProviderUrl = useCallback((id: string, value: string) => {
    setForm((prev) => ({ ...prev, providerUrls: { ...prev.providerUrls, [id]: value } }));
  }, []);

  const close = useCallback(() => {
    window.dispatchEvent(new CustomEvent("archon:close-dialog"));
  }, []);

  // Status laden + hydratisieren (Port von hydrateStateFromServer).
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/onboarding/status", { headers: { Accept: "application/json" } });
        if (!res.ok || !alive) return;
        const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        if (!alive) return;
        setStatusData(data);
        try {
          const litRes = await fetch("/api/v1/governance/ai-act/literacy-register", { headers: { Accept: "application/json" } });
          if (litRes.ok && alive) {
            const litData = (await litRes.json().catch(() => ({}))) as Record<string, unknown>;
            const entries = Array.isArray(litData.entries) ? litData.entries : [];
            setLiteracyCount(entries.length);
          }
        } catch {
          /* optional */
        }
        const cp = asRecord(data.company_profile);
        const ch = asRecord(data.channels);
        const intg = asRecord(data.integrations);
        const catalog = Array.isArray(data.providers_catalog) ? (data.providers_catalog as ProviderEntry[]) : [];
        const domains = Array.isArray(data.specialist_domains) ? (data.specialist_domains as SpecialistDomain[]) : [];
        const providerUrls: Record<string, string> = {};
        catalog.forEach((p) => {
          if (p.url_env_key) providerUrls[p.id] = p.default_base_url || "";
        });
        const activeAdv =
          Array.isArray(data.active_domains) && (data.active_domains as unknown[]).length > 0
            ? (data.active_domains as string[]).map(String)
            : domains.map((d) => d.id);
        setForm((prev) => ({
          ...prev,
          company_name: asString(cp.company_name) || asString(cp.name),
          legal_form: asString(cp.legal_form),
          address: formatAddressForInput(cp.address),
          tax_id: asString(cp.tax_id),
          vat_id: asString(cp.vat_id),
          iban: asString(cp.iban),
          bic: asString(cp.bic),
          currency: asString(cp.currency, "EUR") || "EUR",
          language:
            asString(cp.language) || asString(data.language) || window.localStorage.getItem("archon_lang") || "en",
          logo_url: asString(cp.logo_url) || storedCornerLogo() || "/static/archon_os_logo.png",
          zero_egress: Boolean(data.zero_egress),
          providerUrls,
          obsidian_vault_path: asString(ch.obsidian_vault_path, "./obsidian_vault") || "./obsidian_vault",
          imap_host: asString(ch.imap_host),
          imap_port: asNumber(ch.imap_port, 993),
          smtp_host: asString(ch.smtp_host),
          smtp_port: asNumber(ch.smtp_port, 587),
          email_user: asString(ch.email_user),
          chat_id: asString(ch.telegram_chat_id),
          n8n_url: asString(intg.n8n_url, "http://localhost:5678") || "http://localhost:5678",
          n8n_webhook_path: asString(intg.n8n_webhook_path, "/webhook/archon-execution") || "/webhook/archon-execution",
          pocketbase_url: asString(intg.pocketbase_url, "http://127.0.0.1:8090") || "http://127.0.0.1:8090",
          dead_man_switch_enabled: Boolean(asRecord(data.heartbeat).enabled),
          active_domains: activeAdv,
        }));
      } catch {
        /* offline mit lokalen Defaults rendern (wie Legacy) */
      }
      try {
        const pRes = await fetch("/api/hermes/profiles/lean", { headers: { Accept: "application/json" } });
        if (pRes.ok && alive) {
          const plist = (await pRes.json()) as Array<{ id: string; name?: string; person_name?: string; status?: string; is_favorite?: boolean }>;
          if (Array.isArray(plist)) {
            setWizardProfiles(plist.map((p) => ({
              id: String(p.id),
              name: String(p.name || p.id),
              person_name: p.person_name ? String(p.person_name) : undefined,
              status: p.status ? String(p.status) : "active",
              is_favorite: Boolean(p.is_favorite),
            })));
            const active = new Set<string>(["default"]);
            for (const p of plist) {
              if (String(p.status || "active").toLowerCase() === "active") active.add(String(p.id));
            }
            setActiveProfileIds(active);
          }
        }
      } catch {
        /* optional */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const providers: ProviderEntry[] =
    Array.isArray(statusData.providers_catalog) && (statusData.providers_catalog as unknown[]).length > 0
      ? (statusData.providers_catalog as ProviderEntry[])
      : FALLBACK_PROVIDERS;
  const domains: SpecialistDomain[] = Array.isArray(statusData.specialist_domains)
    ? (statusData.specialist_domains as SpecialistDomain[])
    : [];
  const channels = asRecord(statusData.channels);
  const integrations = asRecord(statusData.integrations);
  const heartbeat = asRecord(statusData.heartbeat);
  const existingDetected = Boolean(statusData.existing_data_detected);

  const validateStep = useCallback(
    (idx: number): boolean => {
      if (idx === 0 && !form.company_name.trim()) {
        setErrorMsg(wt("err_company_required"));
        return false;
      }
      if (idx === 0 && literacyCount === 0 && (!form.operator_name.trim() || !form.art4_confirmed)) {
        setErrorMsg(wt("err_operator_required"));
        return false;
      }
      if (idx === 4 && form.active_domains.length === 0) {
        setErrorMsg(wt("err_domain_required"));
        return false;
      }
      setErrorMsg("");
      return true;
    },
    [form.company_name, form.operator_name, form.art4_confirmed, form.active_domains.length, literacyCount, wt],
  );

  const gotoStep = (target: number) => {
    if (target > 0 && step === 0 && !validateStep(0)) return;
    setErrorMsg("");
    setStep(Math.max(0, Math.min(4, target)));
  };

  const testProvider = async (providerId: string) => {
    setProbing((prev) => ({ ...prev, [providerId]: true }));
    setErrorMsg("");
    try {
      const res = await fetch("/api/onboarding/test-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: providerId,
          api_key: form.providerKeys[providerId] || "",
          base_url: form.providerUrls[providerId] || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      setProbeResults((prev) => ({
        ...prev,
        [providerId]: res.ok
          ? (data as unknown as ProbeResult)
          : { ok: false, latency_ms: 0, models_detected: 0, detail: errText(data, res.status) },
      }));
    } catch (err) {
      setProbeResults((prev) => ({
        ...prev,
        [providerId]: { ok: false, latency_ms: 0, models_detected: 0, detail: err instanceof Error ? err.message : "Network error" },
      }));
    } finally {
      setProbing((prev) => ({ ...prev, [providerId]: false }));
    }
  };

  const testIntegration = async (service: string) => {
    const mapKey = `int_${service}`;
    setProbing((prev) => ({ ...prev, [mapKey]: true }));
    setErrorMsg("");
    try {
      const res = await fetch("/api/onboarding/test-integration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service,
          base_url: (service === "n8n" ? form.n8n_url : form.pocketbase_url) || null,
          api_key: (service === "n8n" ? form.n8n_api_key : "") || "",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      setProbeResults((prev) => ({
        ...prev,
        [mapKey]: res.ok ? (data as unknown as ProbeResult) : { ok: false, latency_ms: 0, detail: errText(data, res.status) },
      }));
    } catch (err) {
      setProbeResults((prev) => ({
        ...prev,
        [mapKey]: { ok: false, latency_ms: 0, detail: err instanceof Error ? err.message : "Network error" },
      }));
    } finally {
      setProbing((prev) => ({ ...prev, [mapKey]: false }));
    }
  };

  const handleSkip = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await fetch("/api/onboarding/skip", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as Record<string, unknown>;
        setErrorMsg(errText(d, res.status));
        setBusy(false);
        return;
      }
      setBusy(false);
      close();
    } catch (err) {
      setBusy(false);
      setErrorMsg(err instanceof Error ? err.message : "Failed to skip setup.");
    }
  };

  const applyUiLanguage = (lang: string) => {
    const normalized = lang === "de" ? "de" : "en";
    try {
      window.localStorage.setItem("archon_lang", normalized);
      window.localStorage.setItem("archon_language", normalized);
      const w = window as unknown as Record<string, unknown>;
      const archonI18n = w.archonI18n as { setLanguage?: (l: string) => void } | undefined;
      archonI18n?.setLanguage?.(normalized);
    } catch {
      /* ignore storage errors */
    }
  };

  const handleComplete = async () => {
    if (!validateStep(0)) {
      setStep(0);
      return;
    }
    if (!validateStep(4)) return;
    setBusy(true);
    setErrorMsg("");
    const f = form;
    const payload = {
      company_profile: {
        company_name: f.company_name,
        legal_form: f.legal_form,
        address: f.address,
        tax_id: f.tax_id,
        vat_id: f.vat_id,
        iban: f.iban,
        bic: f.bic,
        currency: f.currency,
        language: f.language,
        logo_url: f.logo_url || "/static/archon_os_logo.png",
      },
      zero_egress: Boolean(f.zero_egress),
      providers: {
        api_keys: { ...f.providerKeys },
        base_urls: { ...f.providerUrls },
        zero_egress: Boolean(f.zero_egress),
      },
      channels: {
        obsidian_vault_path: f.obsidian_vault_path || "./obsidian_vault",
        imap_host: f.imap_host,
        imap_port: Number(f.imap_port || 993),
        smtp_host: f.smtp_host,
        smtp_port: Number(f.smtp_port || 587),
        email_user: f.email_user,
        email_password: f.email_password || null,
        bot_token: f.bot_token || null,
        chat_id: f.chat_id,
        verify_telegram: Boolean(f.verify_telegram),
      },
      integrations: {
        n8n_url: f.n8n_url || "http://localhost:5678",
        n8n_webhook_path: f.n8n_webhook_path || "/webhook/archon-execution",
        n8n_api_key: f.n8n_api_key || null,
        n8n_webhook_secret: f.n8n_webhook_secret || null,
        pocketbase_url: f.pocketbase_url || "http://127.0.0.1:8090",
        firecrawl_api_key: f.firecrawl_api_key || null,
        linkedin_access_token: f.linkedin_access_token || null,
        github_token: f.github_token || null,
        brave_api_key: f.brave_api_key || null,
        dead_man_switch_enabled: Boolean(f.dead_man_switch_enabled),
        heartbeat_webhook_url: f.heartbeat_webhook_url || null,
      },
      active_domains: [...f.active_domains],
      sync_souls: true,
    };
    try {
      const res = await fetch("/api/onboarding/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setErrorMsg(errText(data, res.status));
        setBusy(false);
        return;
      }
      if (form.operator_name.trim() && form.art4_confirmed) {
        await fetch("/api/v1/governance/ai-act/literacy-register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            person_name: form.operator_name.trim(),
            role: form.operator_role.trim() || "Operator",
            training_module: "Art. 4 EU AI Act KI-Kompetenz & HITL-Freigabeprotokoll (Setup-Wizard)",
            scope_tiers: ["HIGH_RISK", "SPECIFIC_TRANSPARENCY", "MINIMAL_RISK"],
          }),
        }).catch(() => {});
      }
      if (wizardProfiles.length > 0) {
        await fetch("/api/hermes/profiles/batch-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active_ids: Array.from(activeProfileIds) }),
        }).catch(() => {});
      }
      applyUiLanguage(f.language);
      persistCornerLogo(f.logo_url || "/static/archon_os_logo.png");
      setBusy(false);
      close();
      showCompletionToast(wt("completed_toast"));
    } catch (err) {
      setBusy(false);
      setErrorMsg(err instanceof Error ? err.message : "Network error saving configuration.");
    }
  };

  const switchWizardLang = (l: "de" | "en") => {
    setWizardLang(l);
    patch({ language: l });
    applyUiLanguage(l);
  };

  const onLogoFile = (file: File | undefined) => {
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    if (!allowed.includes(file.type) || file.size > 240 * 1024) {
      setErrorMsg(wt("brand_invalid_file"));
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const url = String(ev.target?.result || "");
      if (url) {
        patch({ logo_url: url });
        previewCornerLogo(url);
        setErrorMsg("");
      }
    };
    reader.readAsDataURL(file);
  };

  const applyLanguageField = (lang: string) => {
    patch({ language: lang });
    applyUiLanguage(lang);
  };

  const toggleDomain = (id: string, checked: boolean) => {
    patch({ active_domains: checked ? [...form.active_domains, id] : form.active_domains.filter((d) => d !== id) });
    setErrorMsg("");
  };

  const brandPresets = [
    { id: "standard", label: wt("brand_preset_standard"), url: "/static/archon_os_logo.png" },
    { id: "compact", label: wt("brand_preset_compact"), url: "/static/img/logo.png" },
    { id: "classic", label: wt("brand_preset_badge"), url: "/static/logo.png" },
  ];

  const keepPh = wt("apikey_keep_placeholder");
  const isLast = step === 4;

  const renderStep1 = () => (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-[var(--text-primary)]">{wt("step1_title")}</h3>
        <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
          {wt("step1_desc")}
        </p>
      </div>
      <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
        <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
          {wt("brand_section")}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          {wt("brand_desc")}
        </p>
        <div className="flex flex-wrap gap-2">
          {brandPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                patch({ logo_url: preset.url });
                previewCornerLogo(preset.url);
                setErrorMsg("");
              }}
              className={cn(
                "flex w-32 cursor-pointer flex-col items-center gap-1.5 rounded-[var(--radius-lg)] border bg-[var(--surface-card)] p-2.5 transition",
                form.logo_url === preset.url
                  ? "border-[var(--ds-accent)] ring-2 ring-[var(--ds-accent)]/30"
                  : "border-[var(--border-subtle)] hover:border-[var(--border-default)]",
              )}
            >
              <img src={preset.url} alt={preset.label} className="h-10 w-auto object-contain" />
              <span className="text-xs font-bold text-[var(--text-primary)]">{preset.label}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <FormField label={wt("brand_custom_url")}>
            <Input
              className="font-mono font-sans!"
              value={form.logo_url}
              placeholder={wt("brand_custom_url_placeholder")}
              onChange={(e) => patch({ logo_url: e.target.value })}
              onBlur={(e) => previewCornerLogo(e.target.value)}
              aria-label={wt("brand_custom_url")}
            />
          </FormField>
          <div className="flex flex-wrap items-end gap-2 pb-0.5">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              {wt("brand_upload_btn")}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              aria-hidden
              onChange={(e) => {
                onLogoFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                patch({ logo_url: "/static/archon_os_logo.png" });
                previewCornerLogo("/static/archon_os_logo.png");
                setErrorMsg("");
              }}
            >
              {wt("brand_reset_btn")}
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
          <img src={form.logo_url || "/static/archon_os_logo.png"} alt="Corner Brand Preview" className="h-10 w-auto object-contain" />
          <div className="min-w-0 text-xs text-[var(--text-muted)]">
            <strong className="block text-[var(--text-primary)]">
              {wt("brand_corner_preview")}
            </strong>
            <span className="break-all font-mono font-sans! text-xs">
              {form.logo_url.startsWith("data:") ? "Custom Uploaded Image (Base64)" : form.logo_url}
            </span>
          </div>
        </div>
      </section>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <FormField label={wt("company_name")}>
          <Input
            value={form.company_name}
            placeholder={wt("company_name_placeholder")}
            onChange={(e) => patch({ company_name: e.target.value })}
          />
        </FormField>
        <FormField label={wt("legal_form")}>
          <Input
            value={form.legal_form}
            placeholder={wt("legal_form_placeholder")}
            onChange={(e) => patch({ legal_form: e.target.value })}
          />
        </FormField>
        <div className="sm:col-span-2">
          <FormField label={wt("address")}>
            <Input
              value={form.address}
              placeholder={wt("address_placeholder")}
              onChange={(e) => patch({ address: e.target.value })}
            />
          </FormField>
        </div>
        <FormField label={wt("tax_id")}>
          <Input className="font-mono font-sans!"  value={form.tax_id} placeholder={wt("tax_id_placeholder")} onChange={(e) => patch({ tax_id: e.target.value })} />
        </FormField>
        <FormField label={wt("vat_id")}>
          <Input className="font-mono font-sans!"  value={form.vat_id} placeholder={wt("vat_id_placeholder")} onChange={(e) => patch({ vat_id: e.target.value })} />
        </FormField>
        <FormField label={wt("iban")}>
          <Input className="font-mono font-sans!"  value={form.iban} placeholder={wt("iban_placeholder")} onChange={(e) => patch({ iban: e.target.value })} />
        </FormField>
        <FormField label={wt("bic")}>
          <Input className="font-mono font-sans!"  value={form.bic} placeholder={wt("bic_placeholder")} onChange={(e) => patch({ bic: e.target.value })} />
        </FormField>
        <FormField label={wt("currency")}>
          <Select value={form.currency} onChange={(e) => patch({ currency: e.target.value })} className="font-mono font-sans!" aria-label={wt("currency")}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label={wt("language")}>
          <Select value={form.language} onChange={(e) => applyLanguageField(e.target.value)} aria-label={wt("language")}>
            <option value="en">{wt("lang_en")}</option>
            <option value="de">{wt("lang_de")}</option>
          </Select>
        </FormField>
      </div>
      <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[12.5px] font-bold text-[var(--text-primary)]">{wt("art4_section")}</div>
          {literacyCount > 0 ? (
            <Badge tone="success" className="text-xs">{wt("art4_ready_badge", { count: literacyCount })}</Badge>
          ) : (
            <Badge tone="warning" className="text-xs">{wt("art4_required_badge")}</Badge>
          )}
        </div>
        <p className="text-xs leading-snug text-[var(--text-muted)]">{wt("art4_desc")}</p>
        <div className="grid gap-2.5 sm:grid-cols-2">
          <FormField label={wt("art4_operator_name")}>
            <Input
              value={form.operator_name}
              placeholder={wt("art4_operator_name_placeholder")}
              onChange={(e) => patch({ operator_name: e.target.value })}
            />
          </FormField>
          <FormField label={wt("art4_operator_role")}>
            <Input
              value={form.operator_role}
              placeholder={wt("art4_operator_role_placeholder")}
              onChange={(e) => patch({ operator_role: e.target.value })}
            />
          </FormField>
        </div>
        <label className="flex cursor-pointer items-start gap-2 text-xs text-[var(--text-secondary)]">
          <input
            type="checkbox"
            checked={form.art4_confirmed}
            onChange={(e) => patch({ art4_confirmed: e.target.checked })}
            className="mt-0.5 accent-[var(--ds-accent)]"
          />
          <span>{wt("art4_confirm")}</span>
        </label>
      </section>
    </div>
  );

  const renderStep2 = () => (
    <div className="space-y-3">
      <div>
        <h3 className="text-base font-bold text-[var(--text-primary)]">{wt("step2_title")}</h3>
        <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
          {wt("step2_desc")}
        </p>
      </div>
      <SetupCompanionServicesCard lang={wizardLang} />
      <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
        <input
          type="checkbox"
          checked={form.zero_egress}
          onChange={(e) => patch({ zero_egress: e.target.checked })}
          className="mt-0.5 accent-[var(--ds-accent)]"
        />
        <span>
          <span className="block text-sm font-bold text-[var(--text-primary)]">
            {wt("zero_egress_title")}
          </span>
          <span className="mt-0.5 block text-xs leading-snug text-[var(--text-muted)]">
            {wt("zero_egress_desc")}
          </span>
        </span>
      </label>
      <div className="space-y-2">
        {providers.map((p) => {
          const probe = probeResults[p.id];
          const isProbing = Boolean(probing[p.id]);
          return (
            <div key={p.id} className="space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-[var(--text-primary)]">{p.name}</strong>
                  <Badge tone="neutral" className="text-xs">
                    {p.is_local ? wt("local_badge") : wt("cloud_badge")}
                  </Badge>
                  {p.env_key ? <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">{p.env_key}</span> : null}
                </div>
                {probe ? (
                  probe.ok ? (
                    <Badge tone="success" className="text-xs">
                      ✓ {probe.latency_ms ?? 0} ms · {probe.models_detected ?? 0} {wt("models_unit")}
                    </Badge>
                  ) : (
                    <Badge tone="danger" className="text-xs" title={probe.detail || ""}>
                      ✗ {probe.detail || ""}
                    </Badge>
                  )
                ) : p.configured ? (
                  <Badge tone="success" className="text-xs">
                    ✓ {wt("configured_badge")}
                  </Badge>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {p.env_key ? (
                  <Input
                    type="password"
                    autoComplete="off"
                    className="min-w-[220px] flex-1 font-mono font-sans!"
                    value={form.providerKeys[p.id] || ""}
                    placeholder={p.configured ? keepPh : wt("apikey_placeholder")}
                    onChange={(e) => patchProviderKey(p.id, e.target.value)}
                    aria-label={`${p.name} API-Key`}
                  />
                ) : null}
                {p.is_local ? (
                  <Input
                    className="min-w-[220px] flex-1 font-mono font-sans!"
                    value={form.providerUrls[p.id] ?? p.default_base_url ?? ""}
                    placeholder={p.default_base_url || ""}
                    onChange={(e) => patchProviderUrl(p.id, e.target.value)}
                    aria-label={`${wt("base_url_label")} (${p.name})`}
                  />
                ) : null}
                <Button variant="secondary" size="sm" disabled={isProbing} onClick={() => void testProvider(p.id)}>
                  {isProbing ? wt("testing_btn") : wt("test_btn")}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );

  const renderStep3 = () => {
    const emailPassPh = channels.email_password_configured ? keepPh : "••••••••";
    const tgPh = channels.telegram_bot_configured ? keepPh : "123456789:ABCdef...";
    return (
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">{wt("step3_title")}</h3>
          <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
            {wt("step3_desc")}
          </p>
        </div>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {wt("vault_section")}
          </div>
          <FormField label={wt("vault_path")}>
            <Input className="font-mono font-sans!"  value={form.obsidian_vault_path} placeholder={wt("vault_placeholder")} onChange={(e) => patch({ obsidian_vault_path: e.target.value })} />
          </FormField>
        </section>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {wt("email_section")}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={wt("imap_host")}>
              <Input className="font-mono font-sans!"  value={form.imap_host} placeholder="imap.example.com" onChange={(e) => patch({ imap_host: e.target.value })} />
            </FormField>
            <FormField label={wt("imap_port")}>
              <Input className="font-mono font-sans!"  type="number" min={1} max={65535} value={form.imap_port} onChange={(e) => patch({ imap_port: Number(e.target.value) || 993 })} />
            </FormField>
            <FormField label={wt("smtp_host")}>
              <Input className="font-mono font-sans!"  value={form.smtp_host} placeholder="smtp.example.com" onChange={(e) => patch({ smtp_host: e.target.value })} />
            </FormField>
            <FormField label={wt("smtp_port")}>
              <Input className="font-mono font-sans!"  type="number" min={1} max={65535} value={form.smtp_port} onChange={(e) => patch({ smtp_port: Number(e.target.value) || 587 })} />
            </FormField>
            <FormField label={wt("email_user")}>
              <Input className="font-mono font-sans!"  value={form.email_user} placeholder="ops@example.com" onChange={(e) => patch({ email_user: e.target.value })} />
            </FormField>
            <FormField label={wt("email_pass")}>
              <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.email_password} placeholder={emailPassPh} onChange={(e) => patch({ email_password: e.target.value })} />
            </FormField>
          </div>
        </section>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {wt("telegram_section")}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={wt("tg_token")}>
              <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.bot_token} placeholder={tgPh} onChange={(e) => patch({ bot_token: e.target.value })} />
            </FormField>
            <FormField label={wt("tg_chat_id")}>
              <Input className="font-mono font-sans!"  value={form.chat_id} placeholder="e.g. 123456789" onChange={(e) => patch({ chat_id: e.target.value })} />
            </FormField>
            <label className="flex cursor-pointer items-center gap-2 sm:col-span-2">
              <input type="checkbox" checked={form.verify_telegram} onChange={(e) => patch({ verify_telegram: e.target.checked })} className="accent-[var(--ds-accent)]" />
              <span className="text-xs text-[var(--text-primary)]">{wt("tg_verify")}</span>
            </label>
          </div>
        </section>
        <MobileAccessCard compact />
      </div>
    );
  };

  const renderStepIntegrations = () => {
    const n8nKeyPh = integrations.n8n_api_key_configured ? keepPh : "n8n_api_...";
    const n8nSecPh = integrations.n8n_webhook_secret_configured ? keepPh : "whsec_...";
    const fcPh = integrations.firecrawl_configured ? keepPh : "fc-...";
    const liPh = integrations.linkedin_configured ? keepPh : "AQV...";
    const ghPh = integrations.github_configured ? keepPh : "ghp_...";
    const brPh = integrations.brave_configured ? keepPh : "BSA...";
    const n8nProbe = probeResults.int_n8n;
    const pbProbe = probeResults.int_pocketbase;
    return (
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">{wt("step_int_title")}</h3>
          <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
            {wt("step_int_desc")}
          </p>
        </div>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              {wt("n8n_section")}
            </div>
            <div className="flex items-center gap-2">
              {n8nProbe ? (
                <Badge tone={n8nProbe.ok ? "success" : "danger"} className="text-xs">
                  {n8nProbe.detail || ""}
                </Badge>
              ) : null}
              <Button variant="secondary" size="sm" disabled={Boolean(probing.int_n8n)} onClick={() => void testIntegration("n8n")}>
                {probing.int_n8n ? wt("testing_btn") : wt("test_btn")}
              </Button>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={wt("n8n_url")}>
              <Input className="font-mono font-sans!"  value={form.n8n_url} placeholder="http://localhost:5678" onChange={(e) => patch({ n8n_url: e.target.value })} />
            </FormField>
            <FormField label={wt("n8n_webhook_path")}>
              <Input className="font-mono font-sans!"  value={form.n8n_webhook_path} placeholder="/webhook/archon-execution" onChange={(e) => patch({ n8n_webhook_path: e.target.value })} />
            </FormField>
            <FormField label={wt("n8n_api_key")}>
              <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.n8n_api_key} placeholder={n8nKeyPh} onChange={(e) => patch({ n8n_api_key: e.target.value })} />
            </FormField>
            <FormField label={wt("n8n_webhook_secret")}>
              <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.n8n_webhook_secret} placeholder={n8nSecPh} onChange={(e) => patch({ n8n_webhook_secret: e.target.value })} />
            </FormField>
          </div>
        </section>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
              {wt("ext_vault_section")}
            </div>
            <div className="flex items-center gap-2">
              {pbProbe ? (
                <Badge tone={pbProbe.ok ? "success" : "danger"} className="text-xs">
                  {pbProbe.detail || ""}
                </Badge>
              ) : null}
              <Button variant="secondary" size="sm" disabled={Boolean(probing.int_pocketbase)} onClick={() => void testIntegration("pocketbase")}>
                {probing.int_pocketbase ? wt("testing_btn") : "CRM Test"}
              </Button>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={wt("pb_url")}>
              <Input className="font-mono font-sans!"  value={form.pocketbase_url} placeholder="http://127.0.0.1:8090" onChange={(e) => patch({ pocketbase_url: e.target.value })} />
            </FormField>
            <FormField label={wt("firecrawl_key")}>
              <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.firecrawl_api_key} placeholder={fcPh} onChange={(e) => patch({ firecrawl_api_key: e.target.value })} />
            </FormField>
            <FormField label={wt("linkedin_token")}>
              <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.linkedin_access_token} placeholder={liPh} onChange={(e) => patch({ linkedin_access_token: e.target.value })} />
            </FormField>
            <FormField label={wt("github_token")}>
              <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.github_token} placeholder={ghPh} onChange={(e) => patch({ github_token: e.target.value })} />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label={wt("brave_key")}>
                <Input className="font-mono font-sans!"  type="password" autoComplete="off" value={form.brave_api_key} placeholder={brPh} onChange={(e) => patch({ brave_api_key: e.target.value })} />
              </FormField>
            </div>
          </div>
        </section>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {wt("dms_section")}
          </div>
          <p className="text-xs leading-snug text-[var(--text-muted)]">{wt("dms_desc")}</p>
          <div className="grid gap-2.5">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={form.dead_man_switch_enabled} onChange={(e) => patch({ dead_man_switch_enabled: e.target.checked })} className="accent-[var(--ds-accent)]" />
              <span className="text-xs text-[var(--text-primary)]">{wt("dms_enable")}</span>
            </label>
            <FormField label={wt("dms_url")}>
              <Input className="font-mono font-sans!" disabled={!form.dead_man_switch_enabled} value={form.heartbeat_webhook_url} placeholder={asString(heartbeat.url_hint) || "https://hc-ping.com/…"} onChange={(e) => patch({ heartbeat_webhook_url: e.target.value })} />
            </FormField>
          </div>
        </section>
      </div>
    );
  };

  const renderStep4 = () => {
    const activeSet = new Set(form.active_domains);
    let activeSpec = 0;
    let totalSpec = 0;
    domains.forEach((d) => {
      const cnt = Number(d.specialist_count || 0);
      totalSpec += cnt;
      if (activeSet.has(d.id)) activeSpec += cnt;
    });
    const summary = wt("selected_summary", {
      domains: activeSet.size,
      totalDomains: domains.length || 8,
      specialists: activeSpec,
      totalSpecialists: totalSpec || 70,
    });
    return (
      <div className="space-y-3">
        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">{wt("step4_title")}</h3>
          <p className="mt-1 text-xs leading-snug text-[var(--text-muted)]">
            {wt("step4_desc")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono font-sans! text-xs font-bold text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]">{summary}</span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                patch({ active_domains: domains.map((d) => d.id) });
                setErrorMsg("");
              }}
            >
              {wt("select_all")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                patch({ active_domains: [...CORE_DOMAINS] });
                setErrorMsg("");
              }}
            >
              {wt("select_core")}
            </Button>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {domains.map((d) => {
            const checked = activeSet.has(d.id);
            const de = form.language === "de";
            const title = (de ? d.category_de : d.category_en) || d.category_de || d.category_en || d.id;
            const desc = (de ? d.description_de : d.description_en) || d.description_de || d.description_en || "";
            return (
              <label
                key={d.id}
                className={cn(
                  "flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-lg)] border p-3 transition",
                  checked
                    ? "border-[var(--ds-accent)] bg-[var(--surface-subtle)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-default)]",
                )}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => toggleDomain(d.id, e.target.checked)}
                  className="mt-0.5 accent-[var(--ds-accent)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <strong className="text-[12.5px] text-[var(--text-primary)]">{title}</strong>
                    <Badge tone="neutral" className="shrink-0 text-xs">
                      {wt("specialists_count", { count: d.specialist_count || 0 })}
                    </Badge>
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-[var(--text-muted)]">{desc}</span>
                </span>
              </label>
            );
          })}
        </div>
        {domains.length === 0 && (
          <p className="text-xs text-[var(--text-muted)]">
            {wt("no_domains_hint")}
          </p>
        )}

        {wizardProfiles.length > 0 && (
          <div className="mt-3 space-y-2 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  Agenten-Profile aktivieren ({activeProfileIds.size} von {wizardProfiles.length} aktiv)
                </h4>
                <p className="text-xs text-[var(--text-muted)]">
                  Inaktive Profile (Zzz) bleiben erhalten, werden aber beim Cold-Cache-Scan übersprungen.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const next = new Set<string>(["default"]);
                    wizardProfiles.forEach((p) => { if (p.is_favorite) next.add(p.id); });
                    setActiveProfileIds(next);
                  }}
                >
                  Nur Favoriten
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveProfileIds(new Set(wizardProfiles.map((p) => p.id)))}
                >
                  Alle aktiv
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setActiveProfileIds(new Set(["default"]))}
                >
                  Nur Default
                </Button>
              </div>
            </div>
            <Input
              value={profileQuery}
              onChange={(e) => setProfileQuery(e.target.value)}
              placeholder="Profil suchen…"
              className="text-xs"
            />
            <div className="grid max-h-48 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
              {wizardProfiles
                .filter((p) => {
                  const q = profileQuery.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    p.id.toLowerCase().includes(q) ||
                    p.name.toLowerCase().includes(q) ||
                    (p.person_name || "").toLowerCase().includes(q)
                  );
                })
                .map((p) => {
                  const isDefault = p.id === "default";
                  const checked = isDefault || activeProfileIds.has(p.id);
                  return (
                    <label
                      key={p.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-2.5 py-1.5 text-xs transition",
                        checked
                          ? "border-[var(--ds-accent)] bg-[var(--surface-subtle)]"
                          : "border-[var(--border-subtle)] bg-[var(--surface-canvas)] opacity-75",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isDefault}
                        onChange={(e) => {
                          setActiveProfileIds((prev) => {
                            const next = new Set(prev);
                            if (e.target.checked) next.add(p.id);
                            else next.delete(p.id);
                            next.add("default");
                            return next;
                          });
                        }}
                        className="accent-[var(--ds-accent)]"
                      />
                      <span className="min-w-0 flex-1 truncate">
                        <strong className="text-[var(--text-primary)]">{p.person_name || p.name}</strong>
                        <span className="ml-1 text-xs text-[var(--text-muted)]">({p.name})</span>
                      </span>
                      {!checked && (
                        <span className="shrink-0 font-mono font-sans! text-xs font-bold text-[var(--text-muted)]">Zzz</span>
                      )}
                    </label>
                  );
                })}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <Modal
      open
      onClose={close}
      size="3xl"
      title={wt("title")}
      subtitle={wt(STEP_KEYS[step] ?? "step1")}
      footer={
        <>
          <Button variant="ghost" size="sm" className="mr-auto" disabled={busy} onClick={() => void handleSkip()}>
            {busy ? wt("skipping_btn") : wt("skip_btn")}
          </Button>
          {step > 0 && (
            <Button
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => {
                setErrorMsg("");
                setStep((s) => Math.max(0, s - 1));
              }}
            >
              {wt("back_btn")}
            </Button>
          )}
          {!isLast ? (
            <Button
              variant="primary"
              size="sm"
              disabled={busy}
              onClick={() => {
                if (!validateStep(step)) return;
                setStep((s) => Math.min(4, s + 1));
              }}
            >
              {wt("next_btn")}
            </Button>
          ) : (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleComplete()}>
              {busy ? wt("saving_btn") : wt("finish_btn")}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-0.5 font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {wt("badge")}
            </span>
            <div className="inline-flex overflow-hidden rounded-full border border-[var(--border-subtle)]" role="group" aria-label="Wizard language">
              {(["en", "de"] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  onClick={() => switchWizardLang(l)}
                  aria-pressed={wizardLang === l}
                  className={cn(
                    "cursor-pointer px-2.5 py-1 text-xs font-bold uppercase transition",
                    wizardLang === l
                      ? "bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)]"
                      : "bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
          <img src="/static/archon_os_logo.png" alt="Archon OS" className="mx-auto mt-2 h-12 w-auto object-contain" />
          <p className="mx-auto mt-2 max-w-xl text-center text-xs leading-snug text-[var(--text-muted)]">
            {wt("subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Einrichtungsschritte">
          {STEP_KEYS.map((key, idx) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={idx === step}
              onClick={() => gotoStep(idx)}
              className={cn(
                "cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition",
                idx === step
                  ? "border-[var(--ds-accent)] bg-[var(--ds-accent)] text-white"
                  : idx < step
                    ? "border-[var(--ds-success)] bg-[var(--ds-success-soft)] text-[var(--ds-success)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              {wt(key)}
            </button>
          ))}
        </div>

        {existingDetected && (
          <div className="rounded-[var(--radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-xs text-[var(--text-secondary)]">
            <strong className="mb-0.5 block text-[var(--ds-text-secondary)] dark:text-[var(--ds-text-secondary)]">
              {wt("existing_banner_title")}
            </strong>
            <span>
              {wt("existing_banner_desc")}
            </span>
          </div>
        )}

        {step === 0 && renderStep1()}
        {step === 1 && renderStep2()}
        {step === 2 && renderStep3()}
        {step === 3 && renderStepIntegrations()}
        {step === 4 && renderStep4()}

        {errorMsg && (
          <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--ds-danger)]/40 bg-[var(--ds-danger-soft)] px-3 py-2 text-xs font-semibold text-[var(--ds-danger)]">
            {errorMsg}
          </div>
        )}
      </div>
    </Modal>
  );
}
