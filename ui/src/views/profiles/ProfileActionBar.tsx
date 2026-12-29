/**
 * ProfileActionBar — die eine Leiste am unteren Rand des Agentenkaders:
 * Speichern links (für alle Reiter), Kennzahlen in der Mitte, Löschen ganz rechts.
 *
 * Die Breite zählt am Container, nicht am Fenster: wird es eng, bleiben von
 * den Knöpfen nur die Symbole (Name als Tooltip), danach rücken die
 * Kennzahlen in eine zweite Zeile.
 */
import type { ReactNode } from "react";
import { Moon, Plus, Save, Sun, Trash2, Undo2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui";
import type { AgentProfile } from "@/lib/api";
import type { EditorState } from "@/views/profiles/ProfileEditorPanel";
import { ProfileScorecardStrip } from "@/views/profiles/ProfileScorecardStrip";
import { isLockedProfile, isProtectedProfile, type TFn } from "@/views/profiles/shared";

function BarButton({ icon, label, title, ...props }: ButtonProps & { icon: ReactNode; label: string }) {
  return (
    <Button size="sm" aria-label={label} title={title ?? label} {...props}>
      {icon}
      <span className="hidden whitespace-nowrap @6xl:inline">{label}</span>
    </Button>
  );
}

export interface ProfileActionBarProps {
  profile: AgentProfile | null;
  editor: EditorState;
  busy: boolean;
  t: TFn;
  onNew: () => void;
  onSave: () => void;
  onReset: () => void;
  onToggleStatus: (profileId: string, next: "active" | "inactive") => void;
  onDelete: (profileId: string) => void;
}

export function ProfileActionBar({
  profile,
  editor,
  busy,
  t,
  onNew,
  onSave,
  onReset,
  onToggleStatus,
  onDelete,
}: ProfileActionBarProps) {
  const asleep = isLockedProfile(profile);
  const isProtected = Boolean(profile && isProtectedProfile(profile.id));
  const fixed = !profile || isProtected || busy;
  const protectedHint = isProtected
    ? t("ui.agent_profiles.protected_title", "Geschütztes System-Profil")
    : undefined;
  const icon = "h-3.5 w-3.5 shrink-0";

  return (
    <div
      id="agent-action-bar"
      role="toolbar"
      aria-label={t("view.agent_profiles.action_bar", "Profil-Aktionen und Kennzahlen")}
      className="@container shrink-0 border-t border-[var(--ds-border)] bg-[var(--ds-bg-surface)] py-2.5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 @3xl:flex-nowrap">
        <div className="flex shrink-0 items-center gap-1.5">
          <BarButton
            icon={<Plus className={icon} />}
            label={t("view.agent_profiles.new_profile", "Neues Profil")}
            onClick={onNew}
            disabled={busy}
          />
          <BarButton
            variant={editor.dirty ? "primary" : "secondary"}
            icon={<Save className={icon} />}
            label={busy ? t("ui.agent_profiles.saving", "Speichere…") : t("ui.agent_profiles.save", "Speichern")}
            title={
              editor.invalid
                ? t("view.agent_profiles.fill_required", "Name, Person und Modell sind Pflichtfelder.")
                : undefined
            }
            onClick={onSave}
            disabled={busy || asleep || editor.invalid || !editor.dirty}
          />
          <BarButton
            variant="ghost"
            icon={<Undo2 className={icon} />}
            label={t("view.agent_profiles.reset", "Verwerfen")}
            onClick={onReset}
            disabled={busy || !editor.dirty}
          />
        </div>

        <div className="order-last min-w-0 basis-full @3xl:order-none @3xl:flex-1 @3xl:basis-0">
          <ProfileScorecardStrip profileId={asleep ? null : (profile?.id ?? null)} t={t} />
        </div>

        <div title={protectedHint} className="ml-auto flex shrink-0 items-center gap-1.5 pl-3">
          <BarButton
            icon={asleep ? <Sun className={icon} /> : <Moon className={icon} />}
            label={
              asleep
                ? t("view.agent_profiles.activate", "Aktivieren")
                : t("view.agent_profiles.deactivate", "Pausieren")
            }
            onClick={() => profile && onToggleStatus(profile.id, asleep ? "active" : "inactive")}
            disabled={fixed}
          />
          <BarButton
            className="text-[var(--ds-danger)]!"
            icon={<Trash2 className={icon} />}
            label={t("ui.agent_profiles.delete", "Löschen")}
            onClick={() => profile && onDelete(profile.id)}
            disabled={fixed}
          />
        </div>
      </div>
    </div>
  );
}
