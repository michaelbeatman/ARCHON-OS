import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Camera, Cpu, Dices, Images, RotateCcw, Save, Star, Trash2, UserRound } from "lucide-react";
import { Badge, Button, Card, EmptyState } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { DeleteProtectedHint } from "@/views/profiles/ProfileDeleteDialog";
import { ProfileAvatar } from "@/views/profiles/ProfileAvatar";
import { ProfileEditorFields, type ProfileDraft } from "@/views/profiles/ProfileEditorFields";
import type { SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import {
  DOMAINS,
  STATUS_OPTIONS,
  isProtectedProfile,
  normalizeReasoning,
  normalizeStatus,
  profileAvatarUrl,
  profilePrompt,
  roleName,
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
  onAvatarUpload: (profileId: string, dataUrl: string) => void;
  onRequestDelete: (profileId: string) => void;
  /** SOUL-Modus-Pills der Shell (geteilt mit dem SOUL-Tab, Paket 5a). */
  soulControls?: ReactNode;
  /** Sofort-Save bei Provider-/Modell-/Reasoning-Selects (Live-Verhalten). */
  onModelCommit?: (profileId: string, provider: string, model: string, reasoningLevel: string) => void;
}

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;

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

/** Dice-Pool aus der Avatar-Metadaten-Datei (174 Built-ins, gecacht). */
let avatarPoolPromise: Promise<string[]> | null = null;
function loadAvatarPool(): Promise<string[]> {
  if (!avatarPoolPromise) {
    avatarPoolPromise = fetch("/static/avatars/avatars_metadata.json")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: unknown) =>
        Array.isArray(rows)
          ? rows
              .map((row) => (row && typeof row === "object" ? String((row as { filename?: unknown }).filename ?? "") : ""))
              .filter(Boolean)
              .map((f) => `/static/avatars/${f}`)
          : [],
      )
      .catch(() => []);
  }
  return avatarPoolPromise;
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
  onAvatarUpload,
  onRequestDelete,
  soulControls,
  onModelCommit,
}: ProfileEditorPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<ProfileDraft | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const profileId = profile?.id ?? null;

  useEffect(() => {
    setAvatarError(null);
    setDraft(profile ? draftFrom(profile) : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileId]);

  // Avatar-Bibliothek (DialogHost) meldet ihre Wahl als Event (Paket 5a-Brücke);
  // Dice/Reset/Library schreiben nur den Draft — persistiert wird mit Speichern.
  useEffect(() => {
    const onPicked = (ev: Event) => {
      const url = (ev as CustomEvent<{ url?: string }>).detail?.url || "";
      if (url) setDraft((cur) => (cur ? { ...cur, avatar: url } : cur));
    };
    window.addEventListener("archon:avatar-picked", onPicked as EventListener);
    return () => window.removeEventListener("archon:avatar-picked", onPicked as EventListener);
  }, []);

  const diceAvatar = useCallback(async () => {
    const pool = await loadAvatarPool();
    if (!pool.length) {
      setAvatarError(t("view.agent_profiles.avatar_pool_empty", "Avatar-Pool nicht lesbar."));
      return;
    }
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? pool[0] ?? "";
    if (pick) setDraft((cur) => (cur ? { ...cur, avatar: pick } : cur));
  }, [t]);

  const resetAvatar = useCallback(() => {
    if (!profile) return;
    const own = [profile.avatar, profile.avatar_url].find(
      (v) => typeof v === "string" && v.trim() && !v.includes("dicebear.com"),
    );
    const fallback =
      own ?? profileAvatarUrl({ ...profile, avatar: undefined, avatar_url: undefined }) ?? "/static/avatars/hermes_default_avatar.png";
    setDraft((cur) => (cur ? { ...cur, avatar: fallback.split("?")[0] ?? fallback } : cur));
    setAvatarError(null);
  }, [profile]);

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
  const tools = Array.isArray(profile.tools) ? profile.tools : [];
  const skills = Array.isArray(profile.skills) ? profile.skills : [];
  const statusLabel = STATUS_OPTIONS.find((option) => option.value === draft.status);
  const invalid = !draft.name.trim() || !draft.person_name.trim() || !draft.model.trim();

  const submit = saveDraft;

  return (
    <Card className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex items-start gap-3 border-b border-[var(--border-subtle)] p-3">
        <div
          className="shrink-0"
          tabIndex={0}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleFile(e.dataTransfer.files?.[0] ?? null);
          }}
          onPaste={(e) => {
            const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
            if (file) {
              e.preventDefault();
              handleFile(file);
            }
          }}
          title={t("view.agent_profiles.avatar_drop_hint", "Bild hierher ziehen oder einfügen zum Hochladen")}
        >
          <div className={cn("relative rounded-[var(--radius-full)]", dragOver && "ring-2 ring-[var(--accent-primary)]")}>
            <ProfileAvatar
              profile={draft.avatar ? { ...profile, avatar: draft.avatar, avatar_url: draft.avatar } : profile}
              size="lg"
            />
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
          <div className="mt-1.5 flex items-center justify-center gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => void diceAvatar()}
              title={t("view.agent_profiles.avatar_dice", "Zufalls-Avatar würfeln (wird mit Speichern übernommen)")}
              aria-label={t("view.agent_profiles.avatar_dice", "Zufalls-Avatar würfeln")}
              className="cursor-pointer rounded-[var(--radius-xs)] p-1 text-[var(--text-muted)] transition hover:text-[var(--accent-primary)] disabled:opacity-40"
            >
              <Dices className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={resetAvatar}
              title={t("view.agent_profiles.avatar_reset", "Avatar zurücksetzen")}
              aria-label={t("view.agent_profiles.avatar_reset", "Avatar zurücksetzen")}
              className="cursor-pointer rounded-[var(--radius-xs)] p-1 text-[var(--text-muted)] transition hover:text-[var(--accent-primary)] disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openAvatarLibraryModal" } }))
              }
              title={t("view.agent_profiles.avatar_library", "Aus Bibliothek wählen")}
              aria-label={t("view.agent_profiles.avatar_library", "Aus Bibliothek wählen")}
              className="cursor-pointer rounded-[var(--radius-xs)] p-1 text-[var(--text-muted)] transition hover:text-[var(--accent-primary)] disabled:opacity-40"
            >
              <Images className="h-3.5 w-3.5" />
            </button>
          </div>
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

      {soulControls && (
        <div className="shrink-0 border-b border-[var(--border-subtle)] px-3 py-2">{soulControls}</div>
      )}

      {/* Der Editor bleibt in der Shell gemountet (hidden statt Unmount),
          damit ungespeicherte Eingaben Tab-Wechsel ueberleben (§3.3). */}
      <div className="flex min-h-0 flex-1 flex-col">
        {avatarError && (
          <p className="shrink-0 border-b border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-1 text-[10.5px] text-[var(--status-warning)]">
            {avatarError}
          </p>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto">
          <ProfileEditorFields
            draft={draft}
            models={models}
            tools={tools}
            skills={skills}
            t={t}
            onChange={patch}
            onCommitModel={onModelCommit ? commitModel : undefined}
          />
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
            <Button size="sm" variant="danger" onClick={() => onRequestDelete(profile.id)} disabled={busy}>
              <Trash2 className="w-3.5 h-3.5" />
              {t("ui.agent_profiles.delete", "Löschen")}
            </Button>
          )}
        </div>
      </div>

    </Card>
  );
}
