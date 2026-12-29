import { useEffect } from "react";
import { ProviderModelPicker } from "@/components/ui";
import { FIELD_CLASS, TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import { ProfileModelInfoRow } from "@/views/profiles/ProfileModelInfoRow";
import {
  DOMAINS,
  REASONING_LEVELS,
  REASONING_TEXT,
  STATUS_OPTIONS,
  normalizeReasoning,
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
  t: TFn;
  onChange: (patch: Partial<ProfileDraft>) => void;
}

/**
 * Formular der Übersicht, ohne eigenen Zustand: links die Person, rechts das Modell.
 *
 * Tools und Skills werden hier nicht geändert: jede neue Tool-ID im Payload löst
 * serverseitig ein Owner-Gate aus. Dafür gibt es den Reiter Fähigkeiten.
 */
export function ProfileEditorFields({ profileId, draft, t, onChange }: ProfileEditorFieldsProps) {
  useEffect(() => {
    const onModelSelected = (ev: Event) => {
      const model = (ev as CustomEvent<{ model?: string }>).detail?.model;
      if (model) onChange({ model });
    };
    window.addEventListener("archon:model-selected", onModelSelected);
    return () => window.removeEventListener("archon:model-selected", onModelSelected);
  }, [onChange]);

  const domains = DOMAINS.map((domain) => ({ id: domain.value, label: t(domain.labelKey, domain.labelFallback) }));
  // Bestandskategorien ausserhalb der Taxonomie nicht verschlucken.
  if (draft.category && !DOMAINS.some((d) => d.value === draft.category)) {
    domains.push({ id: draft.category, label: draft.category });
  }

  return (
    <div className="@container h-full">
      <div className="grid gap-x-5 gap-y-4 @3xl:h-full @3xl:grid-cols-2 @3xl:grid-rows-[minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col gap-4">
          <div className="grid gap-4 @[340px]:grid-cols-2">
            <TaskField label="Name" htmlFor="prof-person">
              <input
                id="prof-person"
                value={draft.person_name}
                onChange={(event) => onChange({ person_name: event.target.value })}
                className={FIELD_CLASS}
                required
              />
            </TaskField>
            <TaskField label="Rufname" htmlFor="prof-callsign">
              <input
                id="prof-callsign"
                value={draft.callsign}
                onChange={(event) => onChange({ callsign: event.target.value })}
                placeholder="Optional"
                className={FIELD_CLASS}
              />
            </TaskField>
            <TaskField label="Stelle" htmlFor="prof-name">
              <input
                id="prof-name"
                value={draft.name}
                onChange={(event) => onChange({ name: event.target.value })}
                className={FIELD_CLASS}
                required
              />
            </TaskField>
            <TaskField label="Hermes-ID" htmlFor="prof-hermes-id">
              <input
                id="prof-hermes-id"
                value={profileId ?? ""}
                readOnly
                className={`${FIELD_CLASS} text-[var(--ds-text-muted)]! select-all`}
                title="Eindeutiger Profilname bei Hermes, nicht änderbar"
              />
            </TaskField>
          </div>
          <TaskSelect id="prof-category" label="Bereich" value={draft.category} options={domains} onChange={(category) => onChange({ category })} />
          <TaskField label={t("view.agent_profiles.beschreibung", "Kurzbeschreibung")} htmlFor="prof-description" className="flex min-h-[180px] flex-1 flex-col">
            <textarea
              id="prof-description"
              value={draft.description}
              onChange={(event) => onChange({ description: event.target.value })}
              className={`${FIELD_CLASS} h-auto! max-h-[320px] min-h-[140px] flex-1 resize-y py-2.5! leading-relaxed`}
            />
          </TaskField>
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <ProviderModelPicker
            provider={draft.provider}
            model={draft.model}
            providerId="prof-provider"
            modelId="prof-model"
            className="gap-4!"
            showMeta={false}
            onChange={({ provider, model }) => onChange({ provider, model })}
          />
          <div className="grid gap-4 @[340px]:grid-cols-2">
            <TaskSelect
              id="prof-reasoning"
              label="Denkstufe"
              value={normalizeReasoning(draft.reasoning_level)}
              options={REASONING_LEVELS.map((level) => ({ id: level, label: REASONING_TEXT[level] }))}
              onChange={(reasoning_level) => onChange({ reasoning_level })}
            />
            <TaskSelect
              id="prof-status"
              label="Status"
              value={draft.status}
              options={STATUS_OPTIONS.map((option) => ({ id: option.value, label: t(option.labelKey, option.labelFallback) }))}
              onChange={(value) => onChange({ status: normalizeStatus(value) })}
            />
          </div>
          <ProfileModelInfoRow profileId={profileId} provider={draft.provider} model={draft.model} />
        </div>
      </div>
    </div>
  );
}
