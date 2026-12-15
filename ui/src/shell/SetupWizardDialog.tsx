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
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/cn";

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
  active_domains: string[];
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
  active_domains: [],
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
const STEP_FALLBACKS = [
  "1. Unternehmen & Mandant",
  "2. KI-Provider & Zero-Egress",
  "3. Kanäle & Vault",
  "4. n8n & Externe Zugänge",
  "5. Spezialisten-Domänen",
];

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
  const { t } = useI18n();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<WizardForm>(DEFAULT_FORM);
  const [statusData, setStatusData] = useState<Record<string, unknown>>({});
  const [errorMsg, setErrorMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [probeResults, setProbeResults] = useState<Record<string, ProbeResult>>({});
  const [probing, setProbing] = useState<Record<string, boolean>>({});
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
          active_domains: activeAdv,
        }));
      } catch {
        /* offline mit lokalen Defaults rendern (wie Legacy) */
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
  const existingDetected = Boolean(statusData.existing_data_detected);

  const validateStep = useCallback(
    (idx: number): boolean => {
      if (idx === 0 && !form.company_name.trim()) {
        setErrorMsg(t("setup_wizard.err_company_required", "Bitte geben Sie einen Firmen- bzw. Organisationsnamen ein."));
        return false;
      }
      if (idx === 4 && form.active_domains.length === 0) {
        setErrorMsg(t("setup_wizard.err_domain_required", "Bitte lassen Sie mindestens eine Spezialisten-Domäne aktiviert."));
        return false;
      }
      setErrorMsg("");
      return true;
    },
    [form.company_name, form.active_domains.length, t],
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
      applyUiLanguage(f.language);
      persistCornerLogo(f.logo_url || "/static/archon_os_logo.png");
      setBusy(false);
      close();
      showCompletionToast(t("setup_wizard.completed_toast", "Archon OS Einrichtung abgeschlossen!"));
    } catch (err) {
      setBusy(false);
      setErrorMsg(err instanceof Error ? err.message : "Network error saving configuration.");
    }
  };

  const onLogoFile = (file: File | undefined) => {
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif"];
    if (!allowed.includes(file.type) || file.size > 240 * 1024) {
      setErrorMsg(t("setup_wizard.brand_invalid_file", "Bitte wählen Sie ein PNG-, JPG-, WEBP- oder GIF-Bild unter 240 KB aus."));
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
    { id: "standard", label: t("setup_wizard.brand_preset_standard", "Archon OS Standard"), url: "/static/archon_os_logo.png" },
    { id: "compact", label: t("setup_wizard.brand_preset_compact", "Kompakt-Emblem"), url: "/static/img/logo.png" },
    { id: "classic", label: t("setup_wizard.brand_preset_badge", "Classic Badge"), url: "/static/logo.png" },
  ];

  const keepPh = t("setup_wizard.apikey_keep_placeholder", "•••••••• (gespeichert — leer lassen zum Behalten)");
  const isLast = step === 4;

  const renderStep1 = () => (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-[var(--text-primary)]">{t("setup_wizard.step1_title", "Unternehmens- & Mandanten-Stammdaten")}</h3>
        <p className="mt-1 text-[12px] leading-snug text-[var(--text-muted)]">
          {t("setup_wizard.step1_desc", "Basis für Briefbögen, Angebote, Rechnungen, Verträge und Boardroom-Dossiers. Wird ausschließlich lokal gespeichert.")}
        </p>
      </div>
      <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
        <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
          {t("setup_wizard.brand_section", "CI-Brand & Ecken-Logo (Sidebar oben links)")}
        </div>
        <p className="text-[11.5px] text-[var(--text-muted)]">
          {t("setup_wizard.brand_desc", "Wählen Sie das Logo für die Ecke oben links aus oder laden Sie Ihr eigenes Firmenlogo hoch.")}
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
              <span className="text-[11px] font-bold text-[var(--text-primary)]">{preset.label}</span>
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <FormField label={t("setup_wizard.brand_custom_url", "Logo-Pfad / URL")}>
            <Input
              className="font-mono"
              value={form.logo_url}
              placeholder={t("setup_wizard.brand_custom_url_placeholder", "/static/archon_os_logo.png")}
              onChange={(e) => patch({ logo_url: e.target.value })}
              onBlur={(e) => previewCornerLogo(e.target.value)}
              aria-label={t("setup_wizard.brand_custom_url", "Logo-Pfad / URL")}
            />
          </FormField>
          <div className="flex flex-wrap items-end gap-2 pb-0.5">
            <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
              {t("setup_wizard.brand_upload_btn", "Eigenes Logo hochladen...")}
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
              {t("setup_wizard.brand_reset_btn", "Archon Standard")}
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5">
          <img src={form.logo_url || "/static/archon_os_logo.png"} alt="Corner Brand Preview" className="h-10 w-auto object-contain" />
          <div className="min-w-0 text-[11.5px] text-[var(--text-muted)]">
            <strong className="block text-[var(--text-primary)]">
              {t("setup_wizard.brand_corner_preview", "Vorschau Sidebar-Ecke")}
            </strong>
            <span className="break-all font-mono text-[10.5px]">
              {form.logo_url.startsWith("data:") ? "Custom Uploaded Image (Base64)" : form.logo_url}
            </span>
          </div>
        </div>
      </section>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <FormField label={t("setup_wizard.company_name", "Firmenname / Organisation *")}>
          <Input
            value={form.company_name}
            placeholder={t("setup_wizard.company_name_placeholder", "z. B. Muster Holding GmbH")}
            onChange={(e) => patch({ company_name: e.target.value })}
          />
        </FormField>
        <FormField label={t("setup_wizard.legal_form", "Rechtsform")}>
          <Input
            value={form.legal_form}
            placeholder={t("setup_wizard.legal_form_placeholder", "z. B. GmbH, UG, AG, e.K., Einzelunternehmen")}
            onChange={(e) => patch({ legal_form: e.target.value })}
          />
        </FormField>
        <div className="sm:col-span-2">
          <FormField label={t("setup_wizard.address", "Geschäftsadresse")}>
            <Input
              value={form.address}
              placeholder={t("setup_wizard.address_placeholder", "Straße, PLZ, Ort, Land")}
              onChange={(e) => patch({ address: e.target.value })}
            />
          </FormField>
        </div>
        <FormField label={t("setup_wizard.tax_id", "Steuernummer")}>
          <Input className="font-mono"  value={form.tax_id} placeholder={t("setup_wizard.tax_id_placeholder", "Optionale Steuernummer")} onChange={(e) => patch({ tax_id: e.target.value })} />
        </FormField>
        <FormField label={t("setup_wizard.vat_id", "USt-IdNr.")}>
          <Input className="font-mono"  value={form.vat_id} placeholder={t("setup_wizard.vat_id_placeholder", "z. B. DE123456789")} onChange={(e) => patch({ vat_id: e.target.value })} />
        </FormField>
        <FormField label={t("setup_wizard.iban", "IBAN")}>
          <Input className="font-mono"  value={form.iban} placeholder={t("setup_wizard.iban_placeholder", "Optionale IBAN (z. B. DE89...)")} onChange={(e) => patch({ iban: e.target.value })} />
        </FormField>
        <FormField label={t("setup_wizard.bic", "BIC / SWIFT")}>
          <Input className="font-mono"  value={form.bic} placeholder={t("setup_wizard.bic_placeholder", "Optionaler BIC (8 oder 11 Zeichen)")} onChange={(e) => patch({ bic: e.target.value })} />
        </FormField>
        <FormField label={t("setup_wizard.currency", "Basiswährung")}>
          <Select value={form.currency} onChange={(e) => patch({ currency: e.target.value })} className="font-mono" aria-label={t("setup_wizard.currency", "Basiswährung")}>
            {CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </FormField>
        <FormField label={t("setup_wizard.language", "System- & Direktiven-Sprache")}>
          <Select value={form.language} onChange={(e) => applyLanguageField(e.target.value)} aria-label={t("setup_wizard.language", "System- & Direktiven-Sprache")}>
            <option value="en">{t("setup_wizard.lang_en", "English (International)")}</option>
            <option value="de">{t("setup_wizard.lang_de", "Deutsch (DACH)")}</option>
          </Select>
        </FormField>
      </div>
    </div>
  );

  const renderStep2 = () => (
    <div className="space-y-3">
      <div>
        <h3 className="text-base font-bold text-[var(--text-primary)]">{t("setup_wizard.step2_title", "KI-Provider & Zero-Egress Datenschutz-Routing")}</h3>
        <p className="mt-1 text-[12px] leading-snug text-[var(--text-muted)]">
          {t("setup_wizard.step2_desc", "Verbinden Sie Cloud-APIs, lokale Modelle (Ollama / LM Studio) oder OmniRoute. API-Keys werden gehärtet (chmod 0600) abgelegt.")}
        </p>
      </div>
      <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
        <input
          type="checkbox"
          checked={form.zero_egress}
          onChange={(e) => patch({ zero_egress: e.target.checked })}
          className="mt-0.5 accent-[var(--ds-accent)]"
        />
        <span>
          <span className="block text-[13px] font-bold text-[var(--text-primary)]">
            {t("setup_wizard.zero_egress_title", "Zero-Egress Datenschutz-Routing erzwingen (DSGVO / Lokal)")}
          </span>
          <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--text-muted)]">
            {t("setup_wizard.zero_egress_desc", "Sensible Finanz-, Vertrags-, Personal- und CRM-Daten verbleiben strikt auf lokalen LLMs (Ollama / LM Studio) und verlassen Ihr System nie.")}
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
                  <strong className="text-[13px] text-[var(--text-primary)]">{p.name}</strong>
                  <Badge tone="neutral" className="text-[9px]">
                    {p.is_local ? t("setup_wizard.local_badge", "Lokal / Self-Hosted") : t("setup_wizard.cloud_badge", "HTTPS Cloud")}
                  </Badge>
                  {p.env_key ? <span className="font-mono text-[11px] text-[var(--text-muted)]">{p.env_key}</span> : null}
                </div>
                {probe ? (
                  probe.ok ? (
                    <Badge tone="success" className="text-[9.5px]">
                      ✓ {probe.latency_ms ?? 0} ms · {probe.models_detected ?? 0} {t("setup_wizard.models_unit", "Modelle")}
                    </Badge>
                  ) : (
                    <Badge tone="danger" className="text-[9.5px]" title={probe.detail || ""}>
                      ✗ {probe.detail || ""}
                    </Badge>
                  )
                ) : p.configured ? (
                  <Badge tone="success" className="text-[9.5px]">
                    ✓ {t("setup_wizard.configured_badge", "Hinterlegt")}
                  </Badge>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {p.env_key ? (
                  <Input
                    type="password"
                    autoComplete="off"
                    className="min-w-[220px] flex-1 font-mono"
                    value={form.providerKeys[p.id] || ""}
                    placeholder={p.configured ? keepPh : t("setup_wizard.apikey_placeholder", "API-Key eingeben...")}
                    onChange={(e) => patchProviderKey(p.id, e.target.value)}
                    aria-label={`${p.name} API-Key`}
                  />
                ) : null}
                {p.is_local ? (
                  <Input
                    className="min-w-[220px] flex-1 font-mono"
                    value={form.providerUrls[p.id] ?? p.default_base_url ?? ""}
                    placeholder={p.default_base_url || ""}
                    onChange={(e) => patchProviderUrl(p.id, e.target.value)}
                    aria-label={`${t("setup_wizard.base_url_label", "Endpunkt-URL")} (${p.name})`}
                  />
                ) : null}
                <Button variant="secondary" size="sm" disabled={isProbing} onClick={() => void testProvider(p.id)}>
                  {isProbing ? t("setup_wizard.testing_btn", "Prüfe...") : t("setup_wizard.test_btn", "Verbindung testen")}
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
          <h3 className="text-base font-bold text-[var(--text-primary)]">{t("setup_wizard.step3_title", "Kommunikationskanäle & Obsidian Second Brain")}</h3>
          <p className="mt-1 text-[12px] leading-snug text-[var(--text-muted)]">
            {t("setup_wizard.step3_desc", "Optionale Anbindungen für E-Mail-Postfach, Telegram-Steuerung und Ihren lokalen Obsidian-Wissensspeicher.")}
          </p>
        </div>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {t("setup_wizard.vault_section", "Obsidian Second Brain Vault")}
          </div>
          <FormField label={t("setup_wizard.vault_path", "Pfad zum Obsidian-Vault")}>
            <Input className="font-mono"  value={form.obsidian_vault_path} placeholder={t("setup_wizard.vault_placeholder", "./obsidian_vault")} onChange={(e) => patch({ obsidian_vault_path: e.target.value })} />
          </FormField>
        </section>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {t("setup_wizard.email_section", "E-Mail-Anbindung (IMAP & SMTP)")}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={t("setup_wizard.imap_host", "IMAP-Server")}>
              <Input className="font-mono"  value={form.imap_host} placeholder="imap.example.com" onChange={(e) => patch({ imap_host: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.imap_port", "IMAP-Port")}>
              <Input className="font-mono"  type="number" min={1} max={65535} value={form.imap_port} onChange={(e) => patch({ imap_port: Number(e.target.value) || 993 })} />
            </FormField>
            <FormField label={t("setup_wizard.smtp_host", "SMTP-Server")}>
              <Input className="font-mono"  value={form.smtp_host} placeholder="smtp.example.com" onChange={(e) => patch({ smtp_host: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.smtp_port", "SMTP-Port")}>
              <Input className="font-mono"  type="number" min={1} max={65535} value={form.smtp_port} onChange={(e) => patch({ smtp_port: Number(e.target.value) || 587 })} />
            </FormField>
            <FormField label={t("setup_wizard.email_user", "E-Mail-Benutzer / Adresse")}>
              <Input className="font-mono"  value={form.email_user} placeholder="ops@example.com" onChange={(e) => patch({ email_user: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.email_pass", "E-Mail-App-Passwort")}>
              <Input className="font-mono"  type="password" autoComplete="off" value={form.email_password} placeholder={emailPassPh} onChange={(e) => patch({ email_password: e.target.value })} />
            </FormField>
          </div>
        </section>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {t("setup_wizard.telegram_section", "Telegram Executive Bridge")}
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={t("setup_wizard.tg_token", "Telegram Bot-Token (@BotFather)")}>
              <Input className="font-mono"  type="password" autoComplete="off" value={form.bot_token} placeholder={tgPh} onChange={(e) => patch({ bot_token: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.tg_chat_id", "Autorisierte Chat-ID")}>
              <Input className="font-mono"  value={form.chat_id} placeholder="e.g. 123456789" onChange={(e) => patch({ chat_id: e.target.value })} />
            </FormField>
            <label className="flex cursor-pointer items-center gap-2 sm:col-span-2">
              <input type="checkbox" checked={form.verify_telegram} onChange={(e) => patch({ verify_telegram: e.target.checked })} className="accent-[var(--ds-accent)]" />
              <span className="text-[12px] text-[var(--text-primary)]">{t("setup_wizard.tg_verify", "Telegram-Bot beim Abschließen live via getMe prüfen")}</span>
            </label>
          </div>
        </section>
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
          <h3 className="text-base font-bold text-[var(--text-primary)]">{t("setup_wizard.step_int_title", "n8n Agent Harness & Externe Zugangsdaten (Credential Vault)")}</h3>
          <p className="mt-1 text-[12px] leading-snug text-[var(--text-muted)]">
            {t("setup_wizard.step_int_desc", "Verbinden Sie Ihre deterministische n8n-Workflow-Engine, das ARCHON CRM (PocketBase) sowie externe API-Schlüssel (gehärtet mit chmod 0600 in .env gespeichert).")}
          </p>
        </div>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
              {t("setup_wizard.n8n_section", "n8n Workflow-Engine & Deterministischer Agent Harness")}
            </div>
            <div className="flex items-center gap-2">
              {n8nProbe ? (
                <Badge tone={n8nProbe.ok ? "success" : "danger"} className="text-[9.5px]">
                  {n8nProbe.detail || ""}
                </Badge>
              ) : null}
              <Button variant="secondary" size="sm" disabled={Boolean(probing.int_n8n)} onClick={() => void testIntegration("n8n")}>
                {probing.int_n8n ? t("setup_wizard.testing_btn", "Prüfe...") : t("setup_wizard.test_btn", "Verbindung testen")}
              </Button>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={t("setup_wizard.n8n_url", "n8n Instanz-URL")}>
              <Input className="font-mono"  value={form.n8n_url} placeholder="http://localhost:5678" onChange={(e) => patch({ n8n_url: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.n8n_webhook_path", "Ausführungs-Webhook-Pfad")}>
              <Input className="font-mono"  value={form.n8n_webhook_path} placeholder="/webhook/archon-execution" onChange={(e) => patch({ n8n_webhook_path: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.n8n_api_key", "n8n REST API-Key (X-N8N-API-KEY)")}>
              <Input className="font-mono"  type="password" autoComplete="off" value={form.n8n_api_key} placeholder={n8nKeyPh} onChange={(e) => patch({ n8n_api_key: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.n8n_webhook_secret", "n8n Webhook Secret-Token")}>
              <Input className="font-mono"  type="password" autoComplete="off" value={form.n8n_webhook_secret} placeholder={n8nSecPh} onChange={(e) => patch({ n8n_webhook_secret: e.target.value })} />
            </FormField>
          </div>
        </section>
        <section className="space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-primary)]">
              {t("setup_wizard.ext_vault_section", "Externe Zugangsdaten (CRM, LinkedIn, Scraper & GitHub)")}
            </div>
            <div className="flex items-center gap-2">
              {pbProbe ? (
                <Badge tone={pbProbe.ok ? "success" : "danger"} className="text-[9.5px]">
                  {pbProbe.detail || ""}
                </Badge>
              ) : null}
              <Button variant="secondary" size="sm" disabled={Boolean(probing.int_pocketbase)} onClick={() => void testIntegration("pocketbase")}>
                {probing.int_pocketbase ? t("setup_wizard.testing_btn", "Prüfe...") : "CRM Test"}
              </Button>
            </div>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2">
            <FormField label={t("setup_wizard.pb_url", "ARCHON CRM / PocketBase URL")}>
              <Input className="font-mono"  value={form.pocketbase_url} placeholder="http://127.0.0.1:8090" onChange={(e) => patch({ pocketbase_url: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.firecrawl_key", "Firecrawl API-Key (Web-Scraper & Competitor-Radar)")}>
              <Input className="font-mono"  type="password" autoComplete="off" value={form.firecrawl_api_key} placeholder={fcPh} onChange={(e) => patch({ firecrawl_api_key: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.linkedin_token", "LinkedIn Access-Token (Social-Media-Publishing)")}>
              <Input className="font-mono"  type="password" autoComplete="off" value={form.linkedin_access_token} placeholder={liPh} onChange={(e) => patch({ linkedin_access_token: e.target.value })} />
            </FormField>
            <FormField label={t("setup_wizard.github_token", "GitHub Personal Access Token (Repos & PR-Automation)")}>
              <Input className="font-mono"  type="password" autoComplete="off" value={form.github_token} placeholder={ghPh} onChange={(e) => patch({ github_token: e.target.value })} />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label={t("setup_wizard.brave_key", "Brave Search API-Key (Research Scout)")}>
                <Input className="font-mono"  type="password" autoComplete="off" value={form.brave_api_key} placeholder={brPh} onChange={(e) => patch({ brave_api_key: e.target.value })} />
              </FormField>
            </div>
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
    const summary = t(
      "setup_wizard.selected_summary",
      "{domains} von {totalDomains} Domänen aktiv · {specialists} von {totalSpecialists} Spezialisten bereit",
      {
        domains: activeSet.size,
        totalDomains: domains.length || 8,
        specialists: activeSpec,
        totalSpecialists: totalSpec || 70,
      },
    );
    return (
      <div className="space-y-3">
        <div>
          <h3 className="text-base font-bold text-[var(--text-primary)]">{t("setup_wizard.step4_title", "Spezialisten-Domänen aktivieren (70 Spezialisten)")}</h3>
          <p className="mt-1 text-[12px] leading-snug text-[var(--text-muted)]">
            {t("setup_wizard.step4_desc", "Wählen Sie die aktiven Fachbereiche für Mission Control und den AI Boardroom. Die kompakten SOUL-Direktiven werden automatisch synchronisiert.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[12px] font-bold text-sky-600 dark:text-sky-400">{summary}</span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                patch({ active_domains: domains.map((d) => d.id) });
                setErrorMsg("");
              }}
            >
              {t("setup_wizard.select_all", "Alle auswählen (8)")}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                patch({ active_domains: [...CORE_DOMAINS] });
                setErrorMsg("");
              }}
            >
              {t("setup_wizard.select_core", "Nur Kern-Domänen")}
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
                    <Badge tone="neutral" className="shrink-0 text-[9px]">
                      {t("setup_wizard.specialists_count", "{count} Spezialisten", { count: d.specialist_count || 0 })}
                    </Badge>
                  </span>
                  <span className="mt-1 block text-[11.5px] leading-snug text-[var(--text-muted)]">{desc}</span>
                </span>
              </label>
            );
          })}
        </div>
        {domains.length === 0 && (
          <p className="text-[12px] text-[var(--text-muted)]">
            {t("setup_wizard.no_domains_hint", "Keine Domänen vom Server geladen — die aktive Auswahl wird beim Abschließen übernommen.")}
          </p>
        )}
      </div>
    );
  };

  return (
    <Modal
      open
      onClose={close}
      size="xl"
      title={
        <span className="inline-flex items-center gap-2">
          <img src="/static/archon_os_logo.png" alt="" className="h-5 w-auto" />
          {t("setup_wizard.title", "Willkommen bei Archon Agentic OS")}
        </span>
      }
      subtitle={t(
        "setup_wizard.subtitle",
        "Richten Sie Mandantenprofil, KI-Provider, Kommunikationskanäle und Spezialisten-Domänen in 5 kurzen Schritten ein.",
      )}
      footer={
        <>
          <Button variant="ghost" size="sm" className="mr-auto" disabled={busy} onClick={() => void handleSkip()}>
            {busy ? t("setup_wizard.skipping_btn", "Wird übersprungen...") : t("setup_wizard.skip_btn", "Einrichtung überspringen")}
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
              {t("setup_wizard.back_btn", "Zurück")}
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
              {t("setup_wizard.next_btn", "Weiter")}
            </Button>
          ) : (
            <Button variant="primary" size="sm" disabled={busy} onClick={() => void handleComplete()}>
              {busy ? t("setup_wizard.saving_btn", "Speichere Konfiguration...") : t("setup_wizard.finish_btn", "Einrichtung abschließen")}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Einrichtungsschritte">
          {STEP_KEYS.map((key, idx) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={idx === step}
              onClick={() => gotoStep(idx)}
              className={cn(
                "cursor-pointer rounded-full border px-2.5 py-1 text-[11px] font-semibold transition",
                idx === step
                  ? "border-[var(--ds-accent)] bg-[var(--ds-accent)] text-white"
                  : idx < step
                    ? "border-[var(--ds-success)] bg-[var(--ds-success-soft)] text-[var(--ds-success)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              {t(`setup_wizard.${key}`, STEP_FALLBACKS[idx])}
            </button>
          ))}
        </div>

        {existingDetected && (
          <div className="rounded-[var(--radius-lg)] border border-sky-500/30 bg-sky-500/10 p-3 text-[12px] text-[var(--text-secondary)]">
            <strong className="mb-0.5 block text-sky-700 dark:text-sky-300">
              {t("setup_wizard.existing_banner_title", "Bestehende Archon-OS-Daten erkannt")}
            </strong>
            <span>
              {t(
                "setup_wizard.existing_banner_desc",
                "Beim Überspringen bleiben alle vorhandenen Datenbanken, Einstellungen und API-Keys vollständig erhalten. Sie können diesen Assistenten jederzeit unter Einstellungen erneut öffnen.",
              )}
            </span>
          </div>
        )}

        {step === 0 && renderStep1()}
        {step === 1 && renderStep2()}
        {step === 2 && renderStep3()}
        {step === 3 && renderStepIntegrations()}
        {step === 4 && renderStep4()}

        {errorMsg && (
          <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--ds-danger)]/40 bg-[var(--ds-danger-soft)] px-3 py-2 text-[12px] font-semibold text-[var(--ds-danger)]">
            {errorMsg}
          </div>
        )}
      </div>
    </Modal>
  );
}
