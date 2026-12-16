import { useEffect, useState } from "react";
import { DollarSign } from "lucide-react";
import { Field, FieldSelect, SectionLabel } from "@/views/profiles/Fields";
import {
  DOMAINS,
  PROVIDER_OPTIONS,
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
  "h-8 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2 text-[11.5px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none";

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
  models,
  t,
  onChange,
  onCommitModel,
}: ProfileEditorFieldsProps) {
  const [prices, setPrices] = useState<Record<string, ModelPriceInfo>>(() => cachedPrices ?? {});
  const commit = (patch: Partial<ProfileDraft>) => {
    onChange(patch);
    onCommitModel?.(patch);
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
  const modelOptions = (() => {
    const current = draft.model.trim();
    const list = [...models];
    if (current && !list.includes(current)) list.unshift(current);
    return list;
  })();

  const statusLabel = STATUS_OPTIONS.find((option) => option.value === draft.status);

  return (
    <div className="min-h-0 flex-1 space-y-3 overflow-y-auto archon-scroll p-3">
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
        <Field
          label={t("view.agent_profiles.modell_router_llm_provider", "Provider")}
          htmlFor="prof-provider"
        >
          <FieldSelect
            id="prof-provider"
            value={draft.provider}
            onChange={(value) => commit({ provider: value })}
          >
            {PROVIDER_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey, option.labelFallback)}
              </option>
            ))}
            {draft.provider &&
              !PROVIDER_OPTIONS.some((p) => p.value === draft.provider.toLowerCase()) && (
                <option value={draft.provider}>{draft.provider}</option>
              )}
          </FieldSelect>
        </Field>

        <Field
          label={t("view.agent_profiles.field_modell", "Modell")}
          htmlFor="prof-model"
          required
          hint={
            models.length === 0
              ? t("view.agent_profiles.models_unavailable", "Modellkatalog nicht lesbar — Freitext erlaubt.")
              : undefined
          }
        >
          <FieldSelect id="prof-model" value={draft.model} onChange={(value) => commit({ model: value })}>
            {!draft.model && <option value="">—</option>}
            {modelOptions.map((modelId) => (
              <option key={modelId} value={modelId}>
                {modelId}
              </option>
            ))}
          </FieldSelect>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-1.5">
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {(() => {
                const info = prices[draft.model] ?? prices[draft.model.replace(/^~[^/]+\//, "")];
                if (!info) return "Preis: —";
                const inp = info.input_per_1m;
                const out = info.output_per_1m;
                if (inp === 0 && out === 0) return "Kostenlos (Free Tier)";
                if (typeof inp === "number" && typeof out === "number") {
                  return `In: $${inp.toFixed(2)} / Out: $${out.toFixed(2)} je 1M`;
                }
                return "Preis: —";
              })()}
            </span>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent("archon:open-dialog", { detail: { name: "openPriceCatalogForProfileEditor" } }),
                )
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
              title="LLM-Preiskatalog & Modellkosten öffnen"
            >
              <DollarSign className="h-3 w-3" />
              Preiskatalog
            </button>
          </div>
        </Field>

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
      >
        <textarea
          id="prof-description"
          value={draft.description}
          onChange={(event) => onChange({ description: event.target.value })}
          rows={4}
          className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 text-[11px] leading-relaxed text-[var(--text-primary)] select-text focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>
    </div>
  );
}
