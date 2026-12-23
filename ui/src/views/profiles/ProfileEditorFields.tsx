import { useEffect, useState } from "react";
import { CheckCircle2, DollarSign, PlugZap, AlertTriangle } from "lucide-react";
import { Badge, ProviderModelPicker } from "@/components/ui";
import { Field, FieldSelect, SectionLabel } from "@/views/profiles/Fields";
import {
  DOMAINS,
  REASONING_LEVELS,
  STATUS_OPTIONS,
  normalizeStatus,
  type ProfileStatus,
  type TFn,
} from "@/views/profiles/shared";

/** Formularzustand des Editors (eine Quelle fuer Draft und Reset). */
export interface ProfileDraft {
  name: string;
  person_name: string;
  callsign: string;
  avatar: string;
  category: string;
  model: string;
  provider: string;
  reasoning_level: string;
  status: ProfileStatus;
  description: string;
  prompt: string;
}

export interface ProfileEditorFieldsProps {
  profileId?: string;
  draft: ProfileDraft;
  models: ReadonlyArray<string>;
  t: TFn;
  onChange: (patch: Partial<ProfileDraft>) => void;
  /** Sofort-Save für Provider/Modell/Reasoning (Live-Verhalten, Spec §3.6). */
  onCommitModel?: (patch: Partial<ProfileDraft>) => void;
}

interface ModelPriceInfo {
  input_per_1m?: number;
  output_per_1m?: number;
  context_length?: number;
}

let cachedPrices: Record<string, ModelPriceInfo> | null = null;
let pricesPromise: Promise<Record<string, ModelPriceInfo>> | null = null;

function loadModelPrices(): Promise<Record<string, ModelPriceInfo>> {
  if (cachedPrices) return Promise.resolve(cachedPrices);
  if (!pricesPromise) {
    pricesPromise = fetch("/api/llm-providers/prices", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d: { prices?: Record<string, ModelPriceInfo> }) => {
        cachedPrices = d?.prices ?? {};
        return cachedPrices;
      })
      .catch(() => ({}));
  }
  return pricesPromise;
}

const INPUT_CLASS =
  "os-input h-8 w-full rounded-[var(--ds-input-radius,var(--ds-radius-md))] border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-page))] px-2 text-[11.5px] text-[var(--ds-text-primary)] focus:border-[var(--ds-accent)] focus:outline-none";

/**
 * Reines Formular des Profil-Editors — ohne eigenen State.
 *
 * Tools und Skills werden hier nur ANGEZEIGT, nicht editiert: jede neue
 * Tool-ID im Payload loest serverseitig ein Owner-Gate aus
 * (`profiles_service.save_profile`), das der Editor nicht stillschweigend
 * erzeugen soll. Zum Erweitern gibt es den separaten Gate-Weg.
 */
export function ProfileEditorFields({
  profileId,
  draft,
  models: _models,
  t,
  onChange,
  onCommitModel,
}: ProfileEditorFieldsProps) {
  const [prices, setPrices] = useState<Record<string, ModelPriceInfo>>(() => cachedPrices ?? {});
  const [providerStatus, setProviderStatus] = useState<
    Record<string, { configured: boolean; is_local: boolean; source: string; default_base_url: string }>
  >({});
  const [testState, setTestState] = useState<{ status: "idle" | "testing" | "ok" | "error"; detail?: string }>({
    status: "idle",
  });
  const commit = (patch: Partial<ProfileDraft>) => {
    onChange(patch);
    onCommitModel?.(patch);
  };

  useEffect(() => {
    if (!profileId) return;
    let alive = true;
    fetch(`/api/llm-providers/profile-status/${encodeURIComponent(profileId)}`, {
      headers: { Accept: "application/json" },
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d?.providers) setProviderStatus(d.providers);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [profileId]);

  const handleTestProvider = async () => {
    const provKey = (draft.provider || "omniroute").trim().toLowerCase();
    const meta = providerStatus[provKey];
    setTestState({ status: "testing" });
    try {
      const res = await fetch("/api/llm-providers/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          provider: meta?.is_local ? "local" : provKey,
          url: meta?.default_base_url || "",
          model: draft.model || "",
        }),
      });
      const data = await res.json();
      const ok = Boolean(data?.result?.available ?? (res.ok && data?.status === "ok"));
      const ms = data?.result?.latency_ms;
      setTestState({
        status: ok ? "ok" : "error",
        detail: ok ? (ms ? `OK (${ms} ms)` : "Erreichbar") : String(data?.result?.error || data?.message || "Nicht erreichbar"),
      });
    } catch {
      setTestState({ status: "error", detail: "Netzwerkfehler" });
    }
  };

  useEffect(() => {
    let alive = true;
    void loadModelPrices().then((p) => {
      if (alive) setPrices(p);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const onModelSelected = (ev: Event) => {
      const model = (ev as CustomEvent<{ model?: string }>).detail?.model;
      if (model) commit({ model });
    };
    window.addEventListener("archon:model-selected", onModelSelected);
    return () => window.removeEventListener("archon:model-selected", onModelSelected);
  });

  const statusLabel = STATUS_OPTIONS.find((option) => option.value === draft.status);

  return (
    <div className="flex min-h-full flex-col gap-3 p-3">
      <SectionLabel>{t("view.agent_profiles.section_identity", "Identität")}</SectionLabel>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <Field
          label={t("view.agent_profiles.persoenlicher_name", "Persönlicher Name")}
          htmlFor="prof-person"
          required
        >
          <input
            id="prof-person"
            value={draft.person_name}
            onChange={(event) => onChange({ person_name: event.target.value })}
            className={INPUT_CLASS}
          />
        </Field>
        <Field
          label={t("view.agent_profiles.stellenbeschreibung_rolle", "Stellenbeschreibung / Rolle")}
          htmlFor="prof-name"
          required
        >
          <input
            id="prof-name"
            value={draft.name}
            onChange={(event) => onChange({ name: event.target.value })}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label={t("view.agent_profiles.callsign", "Callsign")} htmlFor="prof-callsign">
          <input
            id="prof-callsign"
            value={draft.callsign}
            onChange={(event) => onChange({ callsign: event.target.value })}
            placeholder={t("view.agent_profiles.callsign_ph", "Optionales Rufzeichen")}
            className={INPUT_CLASS}
          />
        </Field>
        <Field label="Hermes-ID (Profilname)" htmlFor="prof-hermes-id">
          <input
            id="prof-hermes-id"
            value={profileId ?? ""}
            readOnly
            className={`${INPUT_CLASS} font-mono text-[11px] opacity-80 select-all`}
            title="Eindeutige Profil-ID unter Hermes Agent"
          />
        </Field>
      </div>

      <Field
        label={t("view.agent_profiles.domaenen_kategorie", "Domänen-Kategorie")}
        htmlFor="prof-category"
      >
        <FieldSelect
          id="prof-category"
          value={draft.category}
          onChange={(value) => onChange({ category: value })}
        >
          {DOMAINS.map((domain) => (
            <option key={domain.value} value={domain.value}>
              {t(domain.labelKey, domain.labelFallback)}
            </option>
          ))}
          {/* Bestandskategorien ausserhalb der Taxonomie nicht verschlucken. */}
          {draft.category && !DOMAINS.some((d) => d.value === draft.category) && (
            <option value={draft.category}>{draft.category}</option>
          )}
        </FieldSelect>
      </Field>

      <SectionLabel>{t("view.agent_profiles.section_model", "Modell & Reasoning")}</SectionLabel>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <ProviderModelPicker
            provider={draft.provider}
            model={draft.model}
            providerId="prof-provider"
            modelId="prof-model"
            onChange={({ provider, model }) => commit({ provider, model })}
          />
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(() => {
                const provKey = (draft.provider || "omniroute").trim().toLowerCase();
                const ps = providerStatus[provKey];
                if (!ps) return null;
                return (
                  <Badge
                    tone={ps.configured ? (ps.is_local ? "info" : "success") : "warning"}
                    data-testid="profiles.m146.provider-status"
                  >
                    {ps.configured ? (
                      <CheckCircle2 className="h-3 w-3" />
                    ) : (
                      <AlertTriangle className="h-3 w-3" />
                    )}
                    {ps.is_local ? "Lokal" : ps.configured ? "Key aktiv" : "Key fehlt"}
                  </Badge>
                );
              })()}
              <span className="font-mono text-[10px] text-[var(--ds-text-muted)]">
                {(() => {
                  const info = prices[draft.model] ?? prices[draft.model.replace(/^~[^/]+\//, "")];
                  if (!info) return "Preis: —";
                  const inp = info.input_per_1m;
                  const out = info.output_per_1m;
                  const ctx = info.context_length ? ` · ${Math.round(info.context_length / 1000)}k ctx` : "";
                  if (inp === 0 && out === 0) return `Kostenlos (Free Tier)${ctx}`;
                  if (typeof inp === "number" && typeof out === "number") {
                    return `In: $${inp.toFixed(2)} / Out: $${out.toFixed(2)} je 1M${ctx}`;
                  }
                  return `Preis: —${ctx}`;
                })()}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleTestProvider()}
                disabled={testState.status === "testing"}
                data-testid="profiles.m146.test-connection"
                className="os-btn inline-flex cursor-pointer items-center gap-1 rounded-[var(--ds-btn-radius,var(--ds-radius-sm))] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ds-text-primary)] hover:border-[var(--ds-accent)] hover:text-[var(--ds-accent)] disabled:opacity-50"
                title="Live-Verbindung zum gewählten Provider prüfen (M146)"
              >
                <PlugZap className="h-3 w-3" />
                {testState.status === "testing" ? "Teste…" : testState.detail ?? "Testen"}
              </button>
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("archon:open-dialog", { detail: { name: "openPriceCatalogForProfileEditor" } }),
                  )
                }
                className="os-btn inline-flex cursor-pointer items-center gap-1 rounded-[var(--ds-btn-radius,var(--ds-radius-sm))] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--ds-text-primary)] hover:border-[var(--ds-accent)] hover:text-[var(--ds-accent)]"
                title="LLM-Preiskatalog & Modellkosten öffnen"
              >
                <DollarSign className="h-3 w-3" />
                Preiskatalog
              </button>
            </div>
          </div>
        </div>

        <Field label={t("view.agent_profiles.field_reasoning", "Reasoning-Level")} htmlFor="prof-reasoning">
          <FieldSelect
            id="prof-reasoning"
            value={draft.reasoning_level}
            onChange={(value) => commit({ reasoning_level: value })}
          >
            {REASONING_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </FieldSelect>
        </Field>

        <Field label={t("view.agent_profiles.status", "Status")} htmlFor="prof-status">
          <FieldSelect
            id="prof-status"
            value={draft.status}
            onChange={(value) => onChange({ status: normalizeStatus(value) })}
          >
            {STATUS_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey, option.labelFallback)}
              </option>
            ))}
          </FieldSelect>
        </Field>
      </div>
      {statusLabel && (
        <p className="text-[9.5px] text-[var(--text-muted)]">
          {t("view.agent_profiles.status_hint", "Statuswechsel wird beim Speichern mitgeschrieben.")}
        </p>
      )}

      <SectionLabel>{t("view.agent_profiles.aufgabenprofil_beschreibung", "Aufgabenprofil & Beschreibung")}</SectionLabel>
      <Field
        label={t("view.agent_profiles.beschreibung", "Kurzbeschreibung")}
        htmlFor="prof-description"
        className="flex flex-1 flex-col gap-0.5 space-y-0"
      >
        <textarea
          id="prof-description"
          value={draft.description}
          onChange={(event) => onChange({ description: event.target.value })}
          rows={4}
          className="min-h-24 w-full flex-1 resize-none rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 text-[11px] leading-relaxed text-[var(--text-primary)] select-text focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>
    </div>
  );
}
