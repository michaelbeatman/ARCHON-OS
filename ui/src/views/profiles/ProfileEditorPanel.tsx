import { useCallback, useEffect, useImperativeHandle, useMemo, useState, type RefObject } from "react";
import { UserRound } from "lucide-react";
import { Button, EmptyState, Hint } from "@/components/ui";
import type { AgentProfile } from "@/lib/api";
import { ProfileEditorFields, type ProfileDraft } from "@/views/profiles/ProfileEditorFields";
import type { SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import {
  DOMAINS,
  isLockedProfile,
  normalizeReasoning,
  normalizeStatus,
  profilePrompt,
  type TFn,
} from "@/views/profiles/shared";

/** Aktionen des Editors für die Leiste am unteren Rand (`ProfileActionBar`). */
export interface ProfileEditorHandle {
  save: () => Promise<boolean>;
  reset: () => void;
}

/** Zustand des Entwurfs, nach dem die Leiste ihre Knöpfe freigibt. */
export interface EditorState {
  dirty: boolean;
  invalid: boolean;
}

export interface ProfileEditorPanelProps {
  profile: AgentProfile | null;
  busy: boolean;
  t: TFn;
  /** Handle für Speichern/Verwerfen aus der Leiste am unteren Rand. */
  handleRef?: RefObject<ProfileEditorHandle | null>;
  onSave: (payload: SaveProfilePayload) => Promise<boolean>;
  onStateChange: (state: EditorState) => void;
  /** Optionaler Avatar-Draft aus dem Header-Overlay (wird mit Speichern persistiert). */
  avatarDraft?: string | null;
  /** Optionaler Avatar-Fehler aus dem Header-Overlay. */
  externalAvatarError?: string | null;
  onActivate: (profileId: string) => void;
}

export function draftFrom(profile: AgentProfile): ProfileDraft {
  return {
    name: profile.name ?? "",
    person_name: profile.person_name ?? "",
    callsign: profile.callsign ?? "",
    avatar: profile.avatar ?? profile.avatar_url ?? "",
    category: profile.category ?? DOMAINS[0]?.value ?? "",
    model: profile.model ?? "",
    provider: profile.provider ?? "omniroute",
    reasoning_level: normalizeReasoning(profile.reasoning_level),
    status: normalizeStatus(profile.status),
    description: profile.description ?? "",
    prompt: profilePrompt(profile),
  };
}

/**
 * Detail-/Editor-Panel des Kaders.
 *
 * Haelt nur den Draft und den Avatar-Fehler; das Formular selbst liegt in
 * `ProfileEditorFields`. Der Draft-Schluessel ist die Profil-ID, nicht das
 * Objekt: nach einem Reload kommt ein neues Objekt mit gleicher ID und
 * wuerde sonst ungespeicherte Eingaben ueberschreiben.
 */
export function ProfileEditorPanel({
  profile,
  busy,
  t,
  handleRef,
  onSave,
  onStateChange,
  avatarDraft,
  externalAvatarError,
  onActivate,
}: ProfileEditorPanelProps) {
  const [draft, setDraft] = useState<ProfileDraft | null>(null);

  const profileId = profile?.id ?? null;
  const profileLocked = isLockedProfile(profile);
  // Der Server liefert den Prompt erst nach dem Aktivieren: dann neu einlesen.
  const hasPrompt = Boolean(profile?.prompt || profile?.system_prompt);

  useEffect(() => {
    setDraft(profile ? draftFrom(profile) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId, profileLocked, hasPrompt]);

  useEffect(() => {
    if (avatarDraft) {
      setDraft((cur) => (cur ? { ...cur, avatar: avatarDraft } : cur));
    }
  }, [avatarDraft]);

  const patch = useCallback((values: Partial<ProfileDraft>) => {
    setDraft((current) => (current ? { ...current, ...values } : current));
  }, []);

  const dirty = useMemo(() => {
    if (!profile || !draft) return false;
    const base = draftFrom(profile);
    return (Object.keys(base) as Array<keyof ProfileDraft>).some((key) => base[key] !== draft[key]);
  }, [profile, draft]);

  const invalid = !draft || !draft.name.trim() || !draft.person_name.trim() || !draft.model.trim();
  useEffect(() => onStateChange({ dirty, invalid }), [dirty, invalid, onStateChange]);

  // Hooks VOR dem Early-Return (kein #310) — die Leiste am unteren Rand löst
  // Speichern/Verwerfen über handleRef aus.
  const saveDraft = useCallback(async () => {
    if (!profile || !draft) return false;
    return onSave({
      id: profile.id,
      name: draft.name.trim(),
      person_name: draft.person_name.trim(),
      callsign: draft.callsign.trim() || undefined,
      category: draft.category,
      model: draft.model.trim(),
      provider: draft.provider.trim(),
      reasoning_level: draft.reasoning_level,
      status: draft.status,
      description: draft.description,
      // Tools unveraendert zurueckschicken: jede NEUE Tool-ID loest
      // serverseitig ein Owner-Gate aus. Der Editor erweitert sie nicht.
      tools: Array.isArray(profile.tools) ? profile.tools : [],
      skills: Array.isArray(profile.skills) ? profile.skills : [],
      prompt: draft.prompt,
      avatar: draft.avatar.trim() || undefined,
      is_favorite: Boolean(profile.is_favorite),
    });
  }, [draft, onSave, profile]);

  useImperativeHandle(
    handleRef,
    () => ({
      save: saveDraft,
      reset: () => setDraft(profile ? draftFrom(profile) : null),
    }),
    [saveDraft, profile],
  );

  if (!profile || !draft) {
    return (
      <EmptyState
        icon={<UserRound className="h-5 w-5" />}
        title={t("view.agent_profiles.editor_empty", "Kein Agent ausgewählt")}
        description="Wähle links einen Agenten, um ihn zu bearbeiten."
      />
    );
  }

  if (profileLocked) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-[15px] font-semibold">Dieser Agent ist pausiert</p>
        <p className="max-w-sm text-[13px] text-[var(--ds-text-muted)]">
          Pausierte Agenten nehmen keine Aufgaben an und lassen sich nicht bearbeiten. Nach dem Aktivieren sind alle Reiter wieder da.
        </p>
        <Button variant="primary" disabled={busy} onClick={() => onActivate(profile.id)}>
          Aktivieren
        </Button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {externalAvatarError ? <Hint tone="warn">{externalAvatarError}</Hint> : null}
      <div className="min-h-0 flex-1 overflow-y-auto pr-1 pb-2">
        <ProfileEditorFields profileId={profile.id} draft={draft} t={t} onChange={patch} />
      </div>
    </div>
  );
}
