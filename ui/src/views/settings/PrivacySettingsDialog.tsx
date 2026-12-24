/**
 * PrivacySettingsDialog — native Datenschutz- & Routing-Einstellungen (P5d).
 *
 * Ersetzt den generierten PrivacySettingsModalView-Dialog. Load:
 * GET /api/llm-providers/privacy-status, Save:
 * POST /api/llm-providers/privacy-routing (der alte Bus-Save postete nur
 * {privacy_updated:true} an /api/settings — die Felder gingen verloren).
 * Verbindungstests laufen über POST /api/llm-providers/test-connection.
 * Der gespeicherte Mistral-Key wird nie angezeigt oder geloggt; das Feld
 * bleibt leer („hinterlegt"), ein neuer Wert wird nur bei Eingabe gesendet.
 */
import { useEffect, useState } from "react";
import { Radio, ShieldCheck } from "lucide-react";
import { Button, Input, Modal } from "@/components/ui";

interface PrivacyConfig {
  zero_egress_strict?: boolean;
  sensitive_local_routing?: boolean;
  hard_block_on_local_offline?: boolean;
  block_crm_erp_prefetch_on_cloud?: boolean;
  fallback_to_eu?: boolean;
  local_llm_url?: string;
  local_llm_model?: string;
  mistral_api_key?: string;
  mistral_model?: string;
  sensitive_categories?: string[];
}

interface TestResult {
  available: boolean;
  latency_ms?: number;
  models?: string[];
  error?: string | null;
}

const DEFAULT_CATEGORIES =
  "finance, finanzen, receipts, buchhaltung, erp, invoices, contracts, verträge, crm, kunden, gdpr, dsgvo, personalakte, hr";

function closeDialog(): void {
  window.dispatchEvent(new CustomEvent("archon:close-dialog"));
}

export function PrivacySettingsDialog() {
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState("Status bereit");
  const [sensitiveRouting, setSensitiveRouting] = useState(true);
  const [zeroEgressStrict, setZeroEgressStrict] = useState(false);
  const [hardBlockOffline, setHardBlockOffline] = useState(true);
  const [blockPrefetch, setBlockPrefetch] = useState(true);
  const [fallbackEu, setFallbackEu] = useState(false);
  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);
  const [localUrl, setLocalUrl] = useState("http://127.0.0.1:11434/v1");
  const [localModel, setLocalModel] = useState("llama3.2");
  const [mistralKey, setMistralKey] = useState("");
  const [mistralKeyStored, setMistralKeyStored] = useState(false);
  const [mistralModel, setMistralModel] = useState("mistral-large-latest");
  const [localTest, setLocalTest] = useState<TestResult | null>(null);
  const [mistralTest, setMistralTest] = useState<TestResult | null>(null);
  const [testingLocal, setTestingLocal] = useState(false);
  const [testingMistral, setTestingMistral] = useState(false);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/llm-providers/privacy-status", { credentials: "same-origin" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json().catch(() => ({}))) as { config?: PrivacyConfig };
        if (!alive) return;
        const cfg = data.config || {};
        setSensitiveRouting(cfg.sensitive_local_routing !== false);
        setZeroEgressStrict(Boolean(cfg.zero_egress_strict));
        setHardBlockOffline(cfg.hard_block_on_local_offline !== false);
        setBlockPrefetch(cfg.block_crm_erp_prefetch_on_cloud !== false);
        setFallbackEu(Boolean(cfg.fallback_to_eu));
        if (Array.isArray(cfg.sensitive_categories) && cfg.sensitive_categories.length) {
          setCategories(cfg.sensitive_categories.join(", "));
        }
        setLocalUrl(cfg.local_llm_url || "http://127.0.0.1:11434/v1");
        setLocalModel(cfg.local_llm_model || "llama3.2");
        setMistralKeyStored(Boolean(cfg.mistral_api_key));
        setMistralModel(cfg.mistral_model || "mistral-large-latest");
        setStatus("Konfiguration geladen");
      } catch (e) {
        if (alive) setStatus(`Status konnte nicht geladen werden: ${e instanceof Error ? e.message : "Fehler"}`);
      } finally {
        if (alive) setLoaded(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  async function runTest(kind: "local" | "mistral"): Promise<void> {
    const setBusy = kind === "local" ? setTestingLocal : setTestingMistral;
    const setResult = kind === "local" ? setLocalTest : setMistralTest;
    setBusy(true);
    setResult(null);
    try {
      const body =
        kind === "local"
          ? { provider: "local", url: localUrl.trim() || "http://127.0.0.1:11434/v1", model: localModel.trim() || undefined }
          : {
              provider: "mistral",
              url: "https://api.mistral.ai/v1",
              api_key: mistralKey.trim() || undefined,
              model: mistralModel.trim() || undefined,
            };
      const res = await fetch("/api/llm-providers/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      const data = (await res.json().catch(() => ({}))) as { result?: TestResult; message?: string };
      if (!res.ok) throw new Error(data.message || `HTTP ${res.status}`);
      setResult(data.result || { available: false, error: "Keine Antwort vom Server" });
    } catch (e) {
      setResult({ available: false, error: e instanceof Error ? e.message : "Fehler" });
    } finally {
      setBusy(false);
    }
  }

  async function save(): Promise<void> {
    setSaving(true);
    setStatus("Speichere Datenschutz- und Routing-Regeln …");
    try {
      const payload: Record<string, unknown> = {
        zero_egress_strict: zeroEgressStrict,
        sensitive_local_routing: sensitiveRouting,
        hard_block_on_local_offline: hardBlockOffline,
        block_crm_erp_prefetch_on_cloud: blockPrefetch,
        local_llm_url: localUrl.trim() || "http://127.0.0.1:11434/v1",
        local_llm_model: localModel.trim() || "llama3.2",
        mistral_model: mistralModel.trim() || "mistral-large-latest",
        fallback_to_eu: fallbackEu,
      };
      const cats = categories.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
      if (cats.length) payload.sensitive_categories = cats;
      // Nur senden, wenn der Nutzer einen neuen Key eingetippt hat — der
      // gespeicherte Key wird nie zurück an den Client geleakt/geloggt.
      if (mistralKey.trim()) payload.mistral_api_key = mistralKey.trim();
      const res = await fetch("/api/llm-providers/privacy-routing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as { status?: string; message?: string; detail?: string };
      if (!res.ok || data.status === "error") {
        throw new Error(data.message || data.detail || `HTTP ${res.status}`);
      }
      if (mistralKey.trim()) {
        setMistralKeyStored(true);
        setMistralKey("");
      }
      setStatus("Datenschutz-Einstellungen gespeichert");
      window.dispatchEvent(new CustomEvent("archon:privacy-updated"));
      closeDialog();
    } catch (e) {
      setStatus(`Fehler beim Speichern: ${e instanceof Error ? e.message : "Fehler"}`);
    } finally {
      setSaving(false);
    }
  }

  const toggle = (
    checked: boolean,
    onChange: (v: boolean) => void,
    accent: string,
  ) => (
    <label className="relative inline-flex items-center cursor-pointer shrink-0">
      <input
        type="checkbox"
        className="sr-only peer"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <div
        className={`w-9 h-5 bg-zinc-600 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-[var(--ds-bg-surface)] after:border-[var(--ds-border)] after:border after:rounded-full after:h-4 after:w-4 after:transition-all ${accent}`}
      />
    </label>
  );

  const testBox = (result: TestResult | null, busyText: string) => {
    if (busyText) {
      return <div className="p-2 rounded-lg text-xs font-mono font-sans! bg-[var(--ds-bg-subtle)] text-[var(--muted-foreground)]">{busyText}</div>;
    }
    if (!result) return null;
    return (
      <div
        className={`p-2 rounded-lg text-xs font-mono font-sans! ${
          result.available
            ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)] border border-[var(--ds-border)]"
            : "bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)] dark:text-[var(--ds-danger)] border border-[var(--ds-border)]"
        }`}
        role="status"
      >
        {result.available
          ? `✓ Erreichbar (${result.latency_ms ?? "?"}ms)${result.models?.length ? ` | Modelle: ${result.models.join(", ")}` : ""}`
          : `✗ Nicht erreichbar: ${result.error || "Verbindung verweigert"}`}
      </div>
    );
  };

  return (
    <Modal
      open
      onClose={closeDialog}
      size="lg"
      title={
        <span className="inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[var(--ds-success)]" aria-hidden />
          Datenschutz &amp; Lokales LLM (OmniRoute)
        </span>
      }
      subtitle="Sensibles On-Premise Routing &amp; EU-DSGVO-Konformität"
      footer={
        <>
          <span className="mr-auto text-xs font-mono font-sans! text-[var(--muted-foreground)]" role="status">
            {status}
          </span>
          <Button variant="secondary" onClick={closeDialog}>
            Abbrechen
          </Button>
          <Button variant="success" onClick={() => void save()} disabled={saving || !loaded}>
            {saving ? "Speichere …" : "Speichern & Anwenden"}
          </Button>
        </>
      }
    >
      <div id="privacy-settings-modal" className="space-y-4 text-xs font-mono font-sans!">
        <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex items-center justify-between gap-3 shadow-2xs">
          <div>
            <div className="font-bold text-[var(--foreground)] text-xs flex items-center gap-2">
              Sensibles Routing aktivieren
              <span className="px-1.5 py-0.2 rounded bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)] text-xs font-bold">
                Zero Egress
              </span>
            </div>
            <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
              Finanz-, Vertrags- und CRM-Daten verlassen das lokale System nicht, wenn ein lokales LLM bereitsteht.
            </p>
          </div>
          {toggle(sensitiveRouting, setSensitiveRouting, "peer-checked:bg-emerald-600")}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3 rounded-xl border border-[var(--ds-border)] bg-[var(--background)] flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[var(--foreground)] text-xs">Hard-Block bei Offline-Lokalmodell</div>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                Erzwingt harten Stopp für Finanzen, Verträge &amp; CRM statt Cloud-Fallback.
              </p>
            </div>
            {toggle(hardBlockOffline, setHardBlockOffline, "peer-checked:bg-rose-600")}
          </div>
          <div className="p-3 rounded-xl border border-[var(--ds-border)] bg-[var(--background)] flex items-center justify-between gap-2">
            <div>
              <div className="font-bold text-[var(--foreground)] text-xs">Strict Zero-Egress (Gesamtsystem)</div>
              <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
                Blockiert ausnahmslos alle Cloud-Modelle &amp; externe LLM-Endpunkte.
              </p>
            </div>
            {toggle(zeroEgressStrict, setZeroEgressStrict, "peer-checked:bg-amber-600")}
          </div>
        </div>

        <div className="p-3.5 rounded-xl border border-[var(--border)] bg-[var(--background)] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-xs text-[var(--foreground)]">Geschützte Kategorien (Hard-Block)</span>
            <label className="flex items-center gap-1.5 cursor-pointer text-xs">
              <input
                type="checkbox"
                checked={blockPrefetch}
                onChange={(e) => setBlockPrefetch(e.target.checked)}
                className="rounded text-[var(--ds-success)]"
              />
              CRM/ERP-Prefetch in Cloud sperren
            </label>
          </div>
          <Input
            value={categories}
            onChange={(e) => setCategories(e.target.value)}
            aria-label="Geschützte Kategorien"
            className="bg-[var(--card)]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted-foreground)]">
            <span>
              Worker-Docker-Netz:{" "}
              <code className="text-[var(--ds-success)] dark:text-[var(--ds-success)]">archon-worker-zero-egress_net (Internal=true)</code>
            </span>
            <span>
              SHA-256 Dispatch-Kette:{" "}
              <strong className="text-[var(--ds-success)] dark:text-[var(--ds-success)]">Pflicht-Aktiv</strong>
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-3">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
              <span className="font-bold text-[var(--foreground)] uppercase text-xs">Lokales LLM (Ollama / LM Studio)</span>
            </div>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => void runTest("local")}
              disabled={testingLocal}
              aria-label="Lokale LLM-Verbindung testen"
            >
              <Radio className="w-3.5 h-3.5" aria-hidden />
              Verbindung testen
            </Button>
          </div>
          {testBox(localTest, testingLocal ? "Verbinde mit lokalem Endpunkt …" : "")}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase text-[var(--muted-foreground)] mb-1 font-bold" htmlFor="privacy-local-url">
                Endpunkt-URL:
              </label>
              <Input
                id="privacy-local-url"
                value={localUrl}
                onChange={(e) => setLocalUrl(e.target.value)}
                placeholder="http://127.0.0.1:11434/v1"
                className="bg-[var(--background)]"
              />
            </div>
            <div>
              <label className="block text-xs uppercase text-[var(--muted-foreground)] mb-1 font-bold" htmlFor="privacy-local-model">
                Lokales Modell:
              </label>
              <Input
                id="privacy-local-model"
                value={localModel}
                onChange={(e) => setLocalModel(e.target.value)}
                placeholder="llama3.2"
                className="bg-[var(--background)]"
              />
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--card)] space-y-3">
          <div className="flex flex-wrap items-center justify-between border-b border-[var(--border)] pb-2 gap-2">
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span className="font-bold text-[var(--foreground)] uppercase text-xs">Mistral AI (EU / Paris, DSGVO-konform)</span>
              <span className="px-1.5 py-0.2 rounded bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)] text-xs font-bold border border-[var(--ds-border)]">
                EU-DSGVO
              </span>
            </div>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => void runTest("mistral")}
              disabled={testingMistral}
              aria-label="Mistral-Verbindung testen"
            >
              <Radio className="w-3.5 h-3.5" aria-hidden />
              Mistral testen
            </Button>
          </div>
          {testBox(mistralTest, testingMistral ? "Prüfe Mistral AI API …" : "")}
          <div>
            <label className="block text-xs uppercase text-[var(--muted-foreground)] mb-1 font-bold" htmlFor="privacy-mistral-key">
              Mistral API-Key:
            </label>
            <Input
              id="privacy-mistral-key"
              type="password"
              autoComplete="off"
              value={mistralKey}
              onChange={(e) => setMistralKey(e.target.value)}
              placeholder={mistralKeyStored ? "•••••••• hinterlegt — leer lassen = unverändert" : "mis_..."}
              className="bg-[var(--background)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs uppercase text-[var(--muted-foreground)] mb-1 font-bold" htmlFor="privacy-mistral-model">
                EU-Modell:
              </label>
              <Input
                id="privacy-mistral-model"
                value={mistralModel}
                onChange={(e) => setMistralModel(e.target.value)}
                placeholder="mistral-large-latest"
                className="bg-[var(--background)]"
              />
            </div>
            <div className="flex items-end pb-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={fallbackEu}
                  onChange={(e) => setFallbackEu(e.target.checked)}
                  className="rounded border-[var(--border)] text-[var(--ds-success)] focus:ring-0"
                />
                <span className="text-xs text-[var(--foreground)]">Fallback auf Mistral, falls Lokal offline</span>
              </label>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
