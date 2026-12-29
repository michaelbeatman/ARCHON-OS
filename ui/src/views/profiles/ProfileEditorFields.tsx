import { useEffect } from "react";
import { ProviderModelPicker } from "@/components/ui";
import { Field, FieldSelect, SectionLabel } from "@/views/profiles/Fields";
import { ProfileModelInfoRow } from "@/views/profiles/ProfileModelInfoRow";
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

const INPUT_CLASS =
  "os-input h-8 w-full rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-page))] px-2 text-xs text-[var(--ds-text-primary)] focus:border-[var(--ds-accent)] focus:outline-none";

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
  const commit = (patch: Partial<ProfileDraft>) => {
    onChange(patch);
    onCommitModel?.(patch);
  };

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
    <div className="@container flex min-h-full flex-col gap-3 mt-2.5 h-[728px] p-1">
      <SectionLabel className="text-[16px]/[1.3333] light:text-white">{t("view.agent_profiles.section_identity", "Identität")}</SectionLabel>
      <div className="grid grid-cols-1 gap-2 @[340px]:grid-cols-2">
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
            className={`${INPUT_CLASS} font-mono text-xs opacity-80 select-all`}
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
          className="mb-1"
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
      <div className="grid grid-cols-1 gap-2 @[340px]:grid-cols-2">
        <div className="col-span-full">
          <ProviderModelPicker
            provider={draft.provider}
            model={draft.model}
            providerId="prof-provider"
            modelId="prof-model"
            compact
            className="[&_select]:mb-1"
            showMeta={false}
            onChange={({ provider, model }) => commit({ provider, model })}
          />
          <ProfileModelInfoRow profileId={profileId} provider={draft.provider} model={draft.model} />
        </div>

        <Field label={t("view.agent_profiles.field_reasoning", "Reasoning-Level")} htmlFor="prof-reasoning">
          <FieldSelect
            id="prof-reasoning"
            className="mb-1"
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
        <p className="text-xs text-[var(--text-muted)]">
          {t("view.agent_profiles.status_hint", "Statuswechsel wird beim Speichern mitgeschrieben.")}
        </p>
      )}

      <SectionLabel>{t("view.agent_profiles.aufgabenprofil_beschreibung", "Aufgabenprofil & Beschreibung")}</SectionLabel>
      <Field
        label={t("view.agent_profiles.beschreibung", "Kurzbeschreibung")}
        htmlFor="prof-description"
        className="flex h-[252px] min-h-36 flex-1 flex-col gap-0.5 space-y-0"
      >
        {/* Die Box nimmt den Restplatz. Das Feld liegt darin und drückt die Spalte nie über den
            Rand; eine Höhe aus dem CSS-Studio gilt trotzdem (höchstens bis zur Unterkante). */}
        <div className="relative min-h-16 flex-1">
          <textarea
            id="prof-description"
            value={draft.description}
            onChange={(event) => onChange({ description: event.target.value })}
            rows={4}
            className="absolute inset-x-0 top-0 max-h-full w-full resize-none border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 text-xs leading-relaxed text-[var(--text-primary)] select-text focus:border-[var(--accent-primary)] focus:outline-none h-[180px] rounded-none shadow-[inset_0_2px_4px_rgba(15,23,42,0.10)]"
          />
        </div>
      </Field>
    </div>
  );
}
