import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Cpu, MessageSquare, Save, SlidersHorizontal, Star, Trash2, UserRound } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { DeleteProtectedHint } from "@/views/profiles/ProfileDeleteDialog";
import { ProfileAvatar } from "@/views/profiles/ProfileAvatar";
import { ProfileChatTab } from "@/views/profiles/ProfileChatTab";
import { ProfileEditorFields, type ProfileDraft } from "@/views/profiles/ProfileEditorFields";
import type { SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import {
  DOMAINS,
  STATUS_OPTIONS,
  isProtectedProfile,
  normalizeReasoning,
  normalizeStatus,
  profilePrompt,
  roleName,
  type TFn,
} from "@/views/profiles/shared";

export interface ProfileEditorPanelProps {
  profile: AgentProfile | null;
  models: ReadonlyArray<string>;
  busy: boolean;
  t: TFn;
  onSave: (payload: SaveProfilePayload) => void;
  onToggleFavorite: (profileId: string) => void;
  onAvatarUpload: (profileId: string, dataUrl: string) => void;
  onRequestDelete: (profileId: string) => void;
}

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;

export function draftFrom(profile: AgentProfile): ProfileDraft {
  return {
    name: profile.name ?? "",
    person_name: profile.person_name ?? "",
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
  onSave,
  onToggleFavorite,
  onAvatarUpload,
  onRequestDelete,
}: ProfileEditorPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  /**
   * Which tab of the detail panel is visible. Kept above the draft so switching
   * to the chat and back does not discard unsaved editor input — the editor
   * stays mounted, only visually hidden.
   */
  const [tab, setTab] = useState<"editor" | "chat">("editor");

  const profileId = profile?.id ?? null;

  useEffect(() => {
    setAvatarError(null);
    setDraft(profile ? draftFrom(profile) : null);
    // `tab` bleibt bewusst stehen: wer im Direkt-Chat ein anderes Profil
    // anklickt, will weiterchatten — nur eben mit dem neuen Verlauf.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  const patch = useCallback((values: Partial<ProfileDraft>) => {
    setDraft((current) => (current ? { ...current, ...values } : current));
  }, []);

  const dirty = useMemo(() => {
    if (!profile || !draft) return false;
    const base = draftFrom(profile);
    return (Object.keys(base) as Array<keyof ProfileDraft>).some((key) => base[key] !== draft[key]);
  }, [profile, draft]);

  const handleFile = useCallback(
    (file: File | null) => {
      setAvatarError(null);
      if (!file || !profile) return;
      if (!file.type.startsWith("image/")) {
        setAvatarError(
          t("view.agent_profiles.avatar_type_error", "Bitte eine Bilddatei wählen (PNG, JPG, WebP)."),
        );
        return;
      }
      if (file.size > MAX_AVATAR_BYTES) {
        setAvatarError(t("view.agent_profiles.avatar_size_error", "Das Bild ist zu groß (max. 4 MB)."));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : "";
        // Der Endpoint akzeptiert ausschliesslich data:image/... (sonst 400).
        if (!dataUrl.startsWith("data:image")) {
          setAvatarError(t("view.agent_profiles.avatar_read_error", "Bild konnte nicht gelesen werden."));
          return;
        }
        onAvatarUpload(profile.id, dataUrl);
      };
      reader.onerror = () => {
        setAvatarError(t("view.agent_profiles.avatar_read_error", "Bild konnte nicht gelesen werden."));
      };
      reader.readAsDataURL(file);
    },
    [onAvatarUpload, profile, t],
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
  const tools = Array.isArray(profile.tools) ? profile.tools : [];
  const skills = Array.isArray(profile.skills) ? profile.skills : [];
  const statusLabel = STATUS_OPTIONS.find((option) => option.value === draft.status);
  const invalid = !draft.name.trim() || !draft.person_name.trim() || !draft.model.trim();

  const submit = () => {
    onSave({
      id: profile.id,
      name: draft.name.trim(),
      person_name: draft.person_name.trim(),
      category: draft.category,
      model: draft.model.trim(),
      provider: draft.provider.trim(),
      reasoning_level: draft.reasoning_level,
      status: draft.status,
      description: draft.description,
      // Tools unveraendert zurueckschicken: jede NEUE Tool-ID loest
      // serverseitig ein Owner-Gate aus. Der Editor erweitert sie nicht.
      tools,
      skills,
      prompt: draft.prompt,
      is_favorite: favorite,
    });
  };

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex items-start gap-3 border-b border-[var(--border-subtle)] p-3">
        <div className="relative shrink-0">
          <ProfileAvatar profile={profile} size="lg" />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            title={t("view.agent_profiles.avatar_change", "Avatar ändern")}
            aria-label={t("view.agent_profiles.avatar_change", "Avatar ändern")}
            className={cn(
              "absolute -bottom-1 -right-1 rounded-[var(--radius-full)] border border-[var(--border-default)] bg-[var(--surface-card)] p-1 text-[var(--text-secondary)] shadow-[var(--shadow-xs)] transition-colors cursor-pointer",
              "hover:text-[var(--accent-primary)] hover:border-[var(--accent-primary)]",
              busy && "opacity-40 cursor-not-allowed",
            )}
          >
            <Camera className="w-3 h-3" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="hidden"
            onChange={(event) => {
              handleFile(event.target.files?.[0] ?? null);
              event.target.value = "";
            }}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <h2 className="truncate text-sm font-bold text-[var(--text-primary)]">
              {profile.person_name || draft.name || profile.id}
            </h2>
            {locked && (
              <Badge tone="info" className="text-[9px]">
                {t("view.agent_profiles.system_badge", "System")}
              </Badge>
            )}
          </div>
          <p className="truncate text-[11px] text-[var(--text-secondary)]">{roleName(profile)}</p>
          <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">{profile.id}</p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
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
        </div>
      </div>

      {/* Tab-Leiste: Editor und Direkt-Chat teilen sich dasselbe Detail-Panel. */}
      <div
        role="tablist"
        aria-label={t("view.agent_profiles.panel_tabs", "Detail-Panel")}
        className="flex shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-2 py-1.5"
      >
        {(
          [
            {
              id: "editor" as const,
              icon: <SlidersHorizontal className="w-3 h-3" />,
              label: t("view.agent_profiles.tab_editor", "Editor"),
            },
            {
              id: "chat" as const,
              icon: <MessageSquare className="w-3 h-3" />,
              label: t("view.agent_profiles.tab_chat", "Direkt-Chat"),
            },
          ]
        ).map((entry) => {
          const active = tab === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(entry.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
                active
                  ? "bg-[var(--surface-card)] text-[var(--accent-primary)] shadow-[var(--shadow-xs)]"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
              )}
            >
              {entry.icon}
              {entry.label}
              {entry.id === "editor" && dirty && !active && (
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 rounded-[var(--radius-full)] bg-[var(--status-warning)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Der Editor bleibt gemountet, damit ungespeicherte Eingaben den
          Tab-Wechsel zum Chat ueberleben. `hidden` statt Unmount: das Formular
          haelt seinen Draft lokal und wuerde ihn sonst verlieren. */}
      <div
        className={cn(
          "min-h-0 flex-1 flex-col",
          tab === "editor" ? "flex" : "hidden",
        )}
      >
        {avatarError && (
          <p className="shrink-0 border-b border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-1 text-[10.5px] text-[var(--status-warning)]">
            {avatarError}
          </p>
        )}

        <ProfileEditorFields
          draft={draft}
          models={models}
          tools={tools}
          skills={skills}
          t={t}
          onChange={patch}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-subtle)] p-2.5">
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
            <Button size="sm" variant="danger" onClick={() => onRequestDelete(profile.id)} disabled={busy}>
              <Trash2 className="w-3.5 h-3.5" />
              {t("ui.agent_profiles.delete", "Löschen")}
            </Button>
          )}
        </div>
      </div>

      {/* Zweiter Tab: derselbe Chat-Baukasten wie im Master-Chat.
          Bleibt ebenfalls gemountet (`hidden` statt Unmount), damit laufende
          Verlaeufe den Wechsel zum Editor und zurueck ueberleben. */}
      <div
        className={cn(
          "min-h-0 flex-1 flex-col",
          tab === "chat" ? "flex" : "hidden",
        )}
      >
        <ProfileChatTab profile={profile} t={t} />
      </div>
    </Card>
  );
}
