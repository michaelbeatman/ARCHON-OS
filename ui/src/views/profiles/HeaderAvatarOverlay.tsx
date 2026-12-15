import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpen, Dices, RotateCcw, Upload } from "lucide-react";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { ProfileAvatar } from "@/views/profiles/ProfileAvatar";
import { roleName, type TFn } from "@/views/profiles/shared";

const MAX_AVATAR_BYTES = 4 * 1024 * 1024;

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

export interface HeaderAvatarOverlayProps {
  profile: AgentProfile | null;
  avatarDraft: string | null;
  busy: boolean;
  t: TFn;
  onAvatarDraftChange: (url: string) => void;
  onAvatarUpload: (profileId: string, dataUrl: string) => void;
  onError?: (msg: string | null) => void;
}

/**
 * Klassischer „Goldener Schnitt"-Avatar im 80px-Header (68px im Header, 42px Überhang):
 * 110×110px Kreis mit 3 schwebenden Aktions-Buttons (Bibliothek, Zufall, Reset)
 * sowie Drag&Drop / Paste / Klick-Upload und kompakten Stammdaten daneben.
 */
export function HeaderAvatarOverlay({
  profile,
  avatarDraft,
  busy,
  t,
  onAvatarDraftChange,
  onAvatarUpload,
  onError,
}: HeaderAvatarOverlayProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    const onPicked = (ev: Event) => {
      const url = (ev as CustomEvent<{ url?: string }>).detail?.url || "";
      if (url) onAvatarDraftChange(url);
    };
    window.addEventListener("archon:avatar-picked", onPicked as EventListener);
    return () => window.removeEventListener("archon:avatar-picked", onPicked as EventListener);
  }, [onAvatarDraftChange]);

  const diceAvatar = useCallback(async () => {
    const pool = await loadAvatarPool();
    if (!pool.length) {
      onError?.(t("view.agent_profiles.avatar_pool_empty", "Avatar-Pool nicht lesbar."));
      return;
    }
    const current = avatarDraft ?? profile?.avatar ?? profile?.avatar_url ?? "";
    const choices = pool.length > 1 ? pool.filter((u) => u !== current) : pool;
    const pick = choices[Math.floor(Math.random() * choices.length)] ?? pool[0] ?? "";
    onError?.(null);
    if (pick) onAvatarDraftChange(pick);
  }, [avatarDraft, onAvatarDraftChange, onError, profile?.avatar, profile?.avatar_url, t]);

  const resetAvatar = useCallback(() => {
    onError?.(null);
    onAvatarDraftChange("/static/avatars/avatar_001.jpg");
  }, [onAvatarDraftChange, onError]);

  const handleFile = useCallback(
    (file: File | null) => {
      if (!file || !profile) return;
      if (!file.type.startsWith("image/")) {
        onError?.(t("view.agent_profiles.avatar_invalid_type", "Bitte ein Bild (PNG/JPG/WebP) wählen."));
        return;
      }
      if (file.size > MAX_AVATAR_BYTES) {
        onError?.(t("view.agent_profiles.avatar_too_large", "Bild überschreitet 4 MB."));
        return;
      }
      onError?.(null);
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") onAvatarUpload(profile.id, reader.result);
      };
      reader.readAsDataURL(file);
    },
    [onAvatarUpload, onError, profile, t],
  );

  if (!profile) return null;

  const effectiveProfile = avatarDraft
    ? { ...profile, avatar: avatarDraft, avatar_url: avatarDraft }
    : profile;
  const displayName = profile.person_name || profile.name || profile.id;

  return (
    <div className="flex items-center gap-3 pl-2 pr-1 relative overflow-visible">
      <div
        className="relative shrink-0 group z-30"
        style={{ width: 110, height: 110, transform: "translateY(27px)" }}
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
        title={t("view.agent_profiles.avatar_drop_hint", "Klicken zum Auswählen, Bild hierher ziehen oder einfügen (Strg+V)")}
      >
        <div
          onClick={() => !busy && fileInputRef.current?.click()}
          className={cn(
            "relative w-[110px] h-[110px] rounded-full border-[3px] border-[#878787] shadow-md bg-[var(--ds-bg-subtle)] overflow-hidden cursor-pointer flex items-center justify-center transition hover:ring-2 hover:ring-[var(--ds-text-primary)]/20",
            dragOver && "ring-2 ring-[var(--ds-accent)]",
            busy && "opacity-60 cursor-wait",
          )}
        >
          <ProfileAvatar profile={effectiveProfile} size="xl" className="border-0 bg-transparent" />
          <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex flex-col items-center justify-center text-white text-[10px] font-bold font-mono">
            <Upload className="w-4 h-4 mb-0.5" aria-hidden />
            <span>{t("view.agent_profiles.aendern", "Ändern")}</span>
          </div>
        </div>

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

        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openAvatarLibraryModal" } }));
          }}
          title={t("view.agent_profiles.avatar_library", "Avatar-Bibliothek (174 Porträts) öffnen")}
          aria-label={t("view.agent_profiles.avatar_library", "Aus Bibliothek wählen")}
          className="absolute bottom-0 -left-1 w-6 h-6 rounded-full bg-[var(--ds-bg-surface)] border border-[var(--ds-border)] shadow-md hover:scale-110 text-[var(--ds-text-primary)] flex items-center justify-center cursor-pointer transition z-40 disabled:opacity-40"
        >
          <BookOpen className="w-3.5 h-3.5" aria-hidden />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            void diceAvatar();
          }}
          title={t("view.agent_profiles.avatar_dice", "Zufälligen Avatar wählen (wird mit Speichern übernommen)")}
          aria-label={t("view.agent_profiles.avatar_dice", "Zufalls-Avatar würfeln")}
          className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--ds-bg-surface)] border border-[var(--ds-border)] shadow-md hover:scale-110 text-[var(--ds-text-primary)] flex items-center justify-center cursor-pointer transition z-40 disabled:opacity-40"
        >
          <Dices className="w-3.5 h-3.5" aria-hidden />
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={(e) => {
            e.stopPropagation();
            resetAvatar();
          }}
          title={t("view.agent_profiles.avatar_reset", "Standard-Avatar wiederherstellen")}
          aria-label={t("view.agent_profiles.avatar_reset", "Avatar zurücksetzen")}
          className="absolute bottom-0 -right-1 w-6 h-6 rounded-full bg-[var(--ds-bg-surface)] border border-[var(--ds-border)] shadow-md hover:scale-110 text-[var(--ds-text-primary)] flex items-center justify-center cursor-pointer transition z-40 disabled:opacity-40"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden />
        </button>
      </div>

      <div className="min-w-0 max-w-[155px] hidden xl:block">
        <div className="truncate text-sm font-black tracking-tight text-[var(--ds-text-primary)] leading-tight">
          {displayName}
        </div>
        <div className="truncate text-[11px] font-semibold text-[var(--ds-text-muted)] leading-tight">
          {roleName(profile)}
        </div>
        <div className="truncate font-mono text-[9.5px] text-[var(--ds-text-muted)] opacity-80">
          {profile.id}
        </div>
      </div>
    </div>
  );
}
