import { useCallback, useEffect, useImperativeHandle, useMemo, useState, type RefObject } from "react";
import { Cpu, Save, Star, Trash2, UserRound } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { DeleteProtectedHint } from "@/views/profiles/ProfileDeleteDialog";
import { ProfileEditorFields, type ProfileDraft } from "@/views/profiles/ProfileEditorFields";
import type { SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import {
  DOMAINS,
  STATUS_OPTIONS,
  isProtectedProfile,
  normalizeReasoning,
  normalizeStatus,
  profilePrompt,
  type TFn,
} from "@/views/profiles/shared";

/** Imperative Aktionen für die Aktionsleiste der Katalog-Spalte (V2). */
export interface ProfileEditorHandle {
  save: () => void;
  requestDelete: () => void;
}

export interface ProfileEditorPanelProps {
  profile: AgentProfile | null;
  models: ReadonlyArray<string>;
  busy: boolean;
  t: TFn;
  /** Optionaler Handle für Speichern/Löschen aus der Katalog-Aktionsleiste. */
  handleRef?: RefObject<ProfileEditorHandle | null>;
  onSave: (payload: SaveProfilePayload) => void;
  onToggleFavorite: (profileId: string) => void;
  onRequestDelete: (profileId: string) => void;
  /** Optionaler Avatar-Draft aus dem Header-Overlay (wird mit Speichern persistiert). */
  avatarDraft?: string | null;
  /** Optionaler Avatar-Fehler aus dem Header-Overlay. */
  externalAvatarError?: string | null;
  /** Sofort-Save bei Provider-/Modell-/Reasoning-Selects (Live-Verhalten). */
  onModelCommit?: (profileId: string, provider: string, model: string, reasoningLevel: string) => void;
  /** Schnell-Umschalten zwischen active und inactive (Schlafmodus). */
  onToggleInactive?: (profileId: string, nextStatus: "active" | "inactive") => void;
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
  models,
  busy,
  t,
  handleRef,
  onSave,
  onToggleFavorite,
  onRequestDelete,
  avatarDraft,
  externalAvatarError,
  onModelCommit,
  onToggleInactive,
}: ProfileEditorPanelProps) {
  const [draft, setDraft] = useState<ProfileDraft | null>(null);

  const profileId = profile?.id ?? null;

  useEffect(() => {
    setDraft(profile ? draftFrom(profile) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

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

  // Hooks MUESSEN vor dem fruehen Return laufen (React Error #310:
  // Hook-Reihenfolge aendert sich sonst zwischen "kein Profil" und Profil).
  const commitModel = useCallback(
    (patch: Partial<ProfileDraft>) => {
      if (!profile || !draft || !onModelCommit) return;
      const next = { ...draft, ...patch };
      void onModelCommit(profile.id, next.provider, next.model, next.reasoning_level);
    },
    [draft, onModelCommit, profile?.id],
  );

  // V2: Speichern als Hook VOR dem Early-Return (kein #310) — die
  // Katalog-Aktionsleiste löst Speichern/Löschen über handleRef aus.
  const saveDraft = useCallback(() => {
    if (!profile || !draft) return;
    onSave({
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
      requestDelete: () => {
        if (profile) onRequestDelete(profile.id);
      },
    }),
    [saveDraft, profile, onRequestDelete],
  );

  if (!profile || !draft) {
    return (
      <Card className="flex h-full min-h-0 items-center justify-center p-4">
        <EmptyState
          icon={<UserRound className="w-5 h-5" />}
          title={t("view.agent_profiles.editor_empty", "Kein Profil ausgewählt")}
          description={t(
            "view.agent_profiles.editor_empty_hint",
            "Wähle links eine Karte, um Rolle, Modell und System-Prompt zu bearbeiten.",
          )}
        />
      </Card>
    );
  }

  const locked = isProtectedProfile(profile.id);
  const favorite = Boolean(profile.is_favorite);
  const statusLabel = STATUS_OPTIONS.find((option) => option.value === draft.status);
  const invalid = !draft.name.trim() || !draft.person_name.trim() || !draft.model.trim();

  const submit = saveDraft;

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pl-14 pr-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {locked && (
            <Badge tone="info" className="text-[9px]">
              {t("view.agent_profiles.system_badge", "System")}
            </Badge>
          )}
          <Badge
            tone={draft.status === "active" ? "success" : draft.status === "standby" ? "warning" : "neutral"}
            className="text-[9px]"
          >
            {statusLabel ? t(statusLabel.labelKey, statusLabel.labelFallback) : draft.status}
          </Badge>
          <Badge tone="neutral" className="text-[9px]">
            <Cpu className="w-2.5 h-2.5" />
            {draft.model || t("view.agent_profiles.no_model", "kein Modell")}
          </Badge>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => onToggleFavorite(profile.id)}
          aria-pressed={favorite}
          title={
            favorite
              ? t("ui.agent_profiles.favorite_remove", "Aus Favoriten entfernen")
              : t("ui.agent_profiles.favorite_add", "Zu Favoriten hinzufügen")
          }
          className={cn(
            "rounded-[var(--radius-xs)] p-1 transition-colors cursor-pointer",
            favorite
              ? "text-[var(--status-warning)]"
              : "text-[var(--text-muted)] hover:text-[var(--status-warning)]",
            busy && "opacity-40 cursor-not-allowed",
          )}
        >
          <Star className={cn("w-3.5 h-3.5", favorite && "fill-current")} />
        </button>
      </div>

      {/* Der Editor bleibt in der Shell gemountet (hidden statt Unmount),
          damit ungespeicherte Eingaben Tab-Wechsel ueberleben (§3.3). */}
      <div className="flex min-h-0 flex-1 flex-col">
        {externalAvatarError && (
          <p className="shrink-0 border-b border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-1 text-[10.5px] text-[var(--status-warning)]">
            {externalAvatarError}
          </p>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto">
          {!locked && draft.status === "inactive" ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-1 font-mono text-sm font-black text-[var(--text-muted)]">
                Zzz
              </span>
              <div className="max-w-sm space-y-1">
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  Profil ist im Schlafmodus (Inaktiv)
                </p>
                <p className="text-xs text-[var(--text-muted)]">
                  Inaktive Profile werden beim Laden übersprungen und sind zur Bearbeitung gesperrt. Aktiviere das Profil, um den Ordner physisch einzulesen und es zu bearbeiten.
                </p>
              </div>
              {onToggleInactive && (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy}
                  onClick={() => onToggleInactive(profile.id, "active")}
                >
                  Profil jetzt aktivieren
                </Button>
              )}
            </div>
          ) : (
            <ProfileEditorFields
              profileId={profile.id}
              draft={draft}
              models={models}
              t={t}
              onChange={patch}
              onCommitModel={onModelCommit ? commitModel : undefined}
            />
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5">
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="primary"
              onClick={submit}
              disabled={busy || invalid || !dirty}
              title={
                invalid
                  ? t("view.agent_profiles.fill_required", "Name, Person und Modell sind Pflichtfelder.")
                  : undefined
              }
            >
              <Save className="w-3.5 h-3.5" />
              {busy ? t("ui.agent_profiles.saving", "Speichere…") : t("ui.agent_profiles.save", "Speichern")}
            </Button>
            {dirty && !busy && (
              <Button size="sm" variant="ghost" onClick={() => setDraft(draftFrom(profile))}>
                {t("view.agent_profiles.reset", "Verwerfen")}
              </Button>
            )}
            {!dirty && !busy && (
              <span className="text-[10px] text-[var(--text-muted)]">
                {t("ui.agent_profiles.label_saved", "Gespeichert!")}
              </span>
            )}
          </div>

          {locked ? (
            <DeleteProtectedHint profileId={profile.id} t={t} />
          ) : (
            <div className="flex items-center gap-1.5">
              {onToggleInactive && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    onToggleInactive(profile.id, draft.status === "inactive" ? "active" : "inactive")
                  }
                  title={
                    draft.status === "inactive"
                      ? "Profil wieder aktivieren"
                      : "Profil inaktivieren (Schlafmodus, wird beim Cold-Cache-Scan übersprungen)"
                  }
                >
                  {draft.status === "inactive" ? "Aktivieren" : "Inaktivieren (Zzz)"}
                </Button>
              )}
              <Button size="sm" variant="danger" onClick={() => onRequestDelete(profile.id)} disabled={busy}>
                <Trash2 className="w-3.5 h-3.5" />
                {t("ui.agent_profiles.delete", "Löschen")}
              </Button>
            </div>
          )}
        </div>
      </div>

    </Card>
  );
}
