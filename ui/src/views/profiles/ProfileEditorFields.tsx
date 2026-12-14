import { ChipList, Field, FieldSelect, SectionLabel } from "@/views/profiles/Fields";
import {
  DOMAINS,
  PROVIDER_OPTIONS,
  REASONING_LEVELS,
  STATUS_OPTIONS,
  formatCount,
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
  draft: ProfileDraft;
  models: ReadonlyArray<string>;
  tools: ReadonlyArray<string>;
  skills: ReadonlyArray<string>;
  t: TFn;
  onChange: (patch: Partial<ProfileDraft>) => void;
  /** Sofort-Save für Provider/Modell/Reasoning (Live-Verhalten, Spec §3.6). */
  onCommitModel?: (patch: Partial<ProfileDraft>) => void;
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
  draft,
  models,
  tools,
  skills,
  t,
  onChange,
  onCommitModel,
}: ProfileEditorFieldsProps) {
  const commit = (patch: Partial<ProfileDraft>) => {
    onChange(patch);
    onCommitModel?.(patch);
  };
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

      <SectionLabel>{t("ui.agent_profiles.chip_tools", "Werkzeuge & Skills")}</SectionLabel>
      <Field label={`${t("view.agent_profiles.field_tools", "Tools")} (${tools.length})`}>
        <ChipList items={tools} emptyLabel={t("ui.agent_profiles.tools_none", "Keine Tools zugeteilt.")} />
      </Field>
      <Field label={`${t("view.agent_profiles.field_skills", "Skills")} (${skills.length})`}>
        <ChipList
          items={skills}
          emptyLabel={t("ui.agent_profiles.skills_none", "Keine Fach-Skills zugeteilt.")}
          tone="accent"
        />
      </Field>

      <SectionLabel>{t("view.agent_profiles.section_prompt", "System-Prompt")}</SectionLabel>
      <Field
        label={t("view.agent_profiles.system_prompt", "System-Prompt")}
        htmlFor="prof-prompt"
        hint={t("view.agent_profiles.prompt_hint", "{count} Zeichen · editierbar und kopierbar", {
          count: formatCount(draft.prompt.length),
        })}
      >
        <textarea
          id="prof-prompt"
          value={draft.prompt}
          onChange={(event) => onChange({ prompt: event.target.value })}
          rows={10}
          spellCheck={false}
          className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 font-mono text-[10.5px] leading-relaxed text-[var(--text-primary)] select-text focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>

      {/* Beschreibung bearbeiten war im Alt-UI nur ueber die Karte sichtbar. */}
      <Field
        label={t("view.agent_profiles.beschreibung", "Kurzbeschreibung")}
        htmlFor="prof-description"
      >
        <textarea
          id="prof-description"
          value={draft.description}
          onChange={(event) => onChange({ description: event.target.value })}
          rows={3}
          className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-2 text-[11px] leading-relaxed text-[var(--text-primary)] select-text focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </Field>
    </div>
  );
}
