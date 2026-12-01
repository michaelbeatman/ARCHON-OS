/* Auth mode switch + user roster (RBAC).
 *
 * Two-part panel used by `AuthPasskeyTab`:
 *   - `AuthModePanel`   — single-seat vs. multi-user (POST /api/auth/toggle)
 *   - `UsersPanel`      — list, create, role/status/profile edits, delete
 *
 * Role failures in this router are **403** (explicit `role != "admin"` checks),
 * not 503 — the error banners spell that out.
 */

import { useState } from "react";
import { Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Badge, Button, Select } from "@/components/ui";
import { ConfirmDialog } from "@/views/credentials/ConfirmDialog";
import { CheckRow, LoadingBlock, Panel } from "./SettingsKit";
import { CreateUserForm } from "./CreateUserForm";
import { EditUserForm } from "./EditUserForm";
import type { UseAuthPasskey } from "./useAuthPasskey";
import { ROLE_OPTIONS, type AuthUser, type TFn, type UserRole } from "./shared";

/* -------------------------------------------------------------------------- *
 * Mode switch
 * -------------------------------------------------------------------------- */

export function AuthModePanel({ state, t }: { state: UseAuthPasskey; t: TFn }) {
  return (
    <Panel
      title={t("settings.users.auth_mode", "Authentifizierungs-Modus")}
      description={t("settings.users.single_seat_desc", "Im Einzelplatz-Modus startet Archon OS direkt mit vollen Administrator-Rechten ohne Passwort-Sperre. Erst bei Aktivierung wird das Login-System scharf geschaltet.")}
      actions={
        <Badge tone={state.authEnabled ? "success" : "neutral"}>
          {state.authEnabled
            ? t("ui.auth_manager.mode_multi_short", "Multi-User aktiv")
            : t("ui.auth_manager.mode_single_open", "Einzelplatz (Offen)")}
        </Badge>
      }
    >
      <CheckRow
        id="settings-auth-enabled"
        checked={state.authEnabled}
        disabled={!state.isAdmin || state.isAuthModeSaving}
        onChange={(next) => void state.toggleAuth(next)}
        label={t("ui.auth_manager.mode_enable", "Multi-User aktivieren")}
        hint={t(
          "ui.auth_manager.mode_multi_badge",
          "Multi-User aktiv (Login erforderlich)",
        )}
      />
      {!state.isAdmin && (
        <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
          {t(
            "view.settings.auth_admin_only",
            "Nur Administratoren dürfen den Modus umschalten (die Route antwortet sonst mit 403).",
          )}
        </p>
      )}
    </Panel>
  );
}

/* -------------------------------------------------------------------------- *
 * Users
 * -------------------------------------------------------------------------- */

const ROLE_TONE: Record<string, "danger" | "warning" | "info" | "neutral"> = {
  admin: "danger",
  operator: "warning",
  viewer: "info",
};

function roleLabel(role: string | undefined, t: TFn): string {
  const match = ROLE_OPTIONS.find((option) => option.value === role);
  return match ? t(match.labelKey, match.fallback) : (role ?? "—");
}

export function UsersPanel({ state, t }: { state: UseAuthPasskey; t: TFn }) {
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<AuthUser | null>(null);
  const [pendingDelete, setPendingDelete] = useState<AuthUser | null>(null);

  return (
    <Panel
      title={t("settings.users.rbac_title", "Benutzer & Rollen (RBAC)")}
      description={t("settings.users.rbac_desc", "Verwalte Benutzerkonten mit 3-Stufen-Rollenmodell: Admin (Vollzugriff), Operator (Tasks & CRM), Viewer (Nur-Lesen).")}
      actions={
        <>
          <Button size="xs" variant="ghost" onClick={() => void state.reload()} disabled={state.isLoading}>
            <RefreshCw className="w-3 h-3" />
            <span>{t("view.settings.reload", "Neu laden")}</span>
          </Button>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => setShowCreate((prev) => !prev)}
            disabled={!state.isAdmin}
            title={
              state.isAdmin
                ? t("settings.users.new_user_btn", "+ Neuen Benutzer anlegen")
                : t("view.settings.auth_admin_only", "Nur Administratoren dürfen Benutzer verwalten.")
            }
          >
            <Plus className="w-3 h-3" />
            <span>{t("settings.users.new_user_title", "Neuen Benutzer anlegen")}</span>
          </Button>
        </>
      }
    >
      {state.isLoading && state.users.length === 0 ? (
        <LoadingBlock t={t} label={t("settings.users.loading", "Lädt Benutzerliste...")} />
      ) : state.users.length === 0 ? (
        <p className="text-[11px] text-[var(--text-muted)]">
          {t("ui.auth_manager.users_none", "Keine Benutzer gefunden.")}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[38rem] border-collapse text-[11.5px]">
            <thead>
              <tr className="text-left text-[10px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
                <th className="border-b border-[var(--border-subtle)] px-2 py-1.5 font-bold">
                  {t("settings.users.col_user", "Benutzer")}
                </th>
                <th className="border-b border-[var(--border-subtle)] px-2 py-1.5 font-bold">
                  {t("settings.users.col_role", "Rolle")}
                </th>
                <th className="border-b border-[var(--border-subtle)] px-2 py-1.5 font-bold">
                  {t("settings.users.col_status", "Status")}
                </th>
                <th className="border-b border-[var(--border-subtle)] px-2 py-1.5 font-bold">
                  {t("settings.users.col_email", "E-Mail")}
                </th>
                <th className="border-b border-[var(--border-subtle)] px-2 py-1.5 text-right font-bold">
                  <span className="sr-only">Aktionen</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.users.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  t={t}
                  isAdmin={state.isAdmin}
                  isSelf={user.id === state.me?.id}
                  isBusy={state.isUserBusy === user.id}
                  onRoleChange={(role) => void state.setUserRole(user.id, role)}
                  onToggleActive={(active) => void state.setUserActive(user.id, active)}
                  onEdit={() => setEditing(user)}
                  onDelete={() => setPendingDelete(user)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && (
        <CreateUserForm
          t={t}
          isSaving={state.isLoading}
          onClose={() => setShowCreate(false)}
          onCreate={async (draft) => {
            const ok = await state.createUser(draft);
            if (ok) setShowCreate(false);
            return ok;
          }}
        />
      )}

      {editing && (
        <EditUserForm
          key={editing.id}
          user={editing}
          t={t}
          isSaving={state.isUserBusy === editing.id}
          onClose={() => setEditing(null)}
          onSaveProfile={async (displayName, email) => {
            const ok = await state.saveUserProfile(editing.id, displayName, email);
            if (ok) setEditing(null);
          }}
          onSaveTelegram={async (chatId, botToken) => {
            await state.saveTelegram(editing.id, chatId, botToken);
          }}
          onChangePassword={
            editing.id === state.me?.id
              ? undefined
              : async (password) => {
                  await state.changePassword(editing.id, password, "");
                }
          }
        />
      )}

      {pendingDelete && (
        <ConfirmDialog
          t={t}
          tone="danger"
          title={t("ui.auth_manager.title_delete_user", "Benutzer löschen")}
          body={t("ui.auth_manager.confirm_delete", "Soll der Benutzer '{username}' wirklich gelöscht werden?", {
            username: pendingDelete.username ?? pendingDelete.id,
          })}
          confirmLabel={t("ui.auth_manager.title_delete_user", "Benutzer löschen")}
          busy={state.isUserBusy === pendingDelete.id}
          onCancel={() => setPendingDelete(null)}
          onConfirm={async () => {
            const ok = await state.deleteUser(pendingDelete.id);
            if (ok) setPendingDelete(null);
          }}
        />
      )}
    </Panel>
  );
}

/* -------------------------------------------------------------------------- *
 * Row
 * -------------------------------------------------------------------------- */

function UserRow({
  user,
  t,
  isAdmin,
  isSelf,
  isBusy,
  onRoleChange,
  onToggleActive,
  onEdit,
  onDelete,
}: {
  user: AuthUser;
  t: TFn;
  isAdmin: boolean;
  isSelf: boolean;
  isBusy: boolean;
  onRoleChange: (role: UserRole) => void;
  onToggleActive: (active: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const active = user.is_active !== false;
  return (
    <tr className="align-middle">
      <td className="border-b border-[var(--border-subtle)] px-2 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-semibold text-[var(--text-primary)]">
            {user.display_name || user.username || user.id}
          </span>
          <span className="truncate font-mono text-[10px] text-[var(--text-muted)]">
            {user.username ?? user.id}
          </span>
          {isSelf && <Badge tone="accent">{t("ui.auth_manager.label_main_admin", "Haupt-Admin")}</Badge>}
        </div>
      </td>
      <td className="border-b border-[var(--border-subtle)] px-2 py-1.5">
        {isAdmin ? (
          <Select
            aria-label={t("settings.users.col_role", "Rolle")}
            value={user.role ?? "viewer"}
            disabled={isBusy}
            onChange={(e) => onRoleChange(e.target.value as UserRole)}
            className="h-7 text-[11px]"
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(option.labelKey, option.fallback)}
              </option>
            ))}
          </Select>
        ) : (
          <Badge tone={ROLE_TONE[user.role ?? ""] ?? "neutral"}>{roleLabel(user.role, t)}</Badge>
        )}
      </td>
      <td className="border-b border-[var(--border-subtle)] px-2 py-1.5">
        {isAdmin ? (
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onToggleActive(!active)}
            className="cursor-pointer disabled:opacity-50"
            title={t("settings.users.col_status", "Status")}
          >
            <Badge tone={active ? "success" : "neutral"}>
              {active
                ? t("ui.auth_manager.status_active", "Aktiv")
                : t("ui.auth_manager.status_disabled", "Deaktiviert")}
            </Badge>
          </button>
        ) : (
          <Badge tone={active ? "success" : "neutral"}>
            {active
              ? t("ui.auth_manager.status_active", "Aktiv")
              : t("ui.auth_manager.status_disabled", "Deaktiviert")}
          </Badge>
        )}
      </td>
      <td className="max-w-[14rem] truncate border-b border-[var(--border-subtle)] px-2 py-1.5 text-[var(--text-secondary)]">
        {user.email || t("ui.auth_manager.email_local", "Lokal")}
      </td>
      <td className="border-b border-[var(--border-subtle)] px-2 py-1.5">
        <div className="flex items-center justify-end gap-1">
          <Button
            size="icon"
            variant="ghost"
            onClick={onEdit}
            title={t("ui.auth_manager.btn_save", "Speichern")}
            aria-label="Bearbeiten"
          >
            <Pencil className="w-3 h-3" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={onDelete}
            disabled={!isAdmin || isBusy}
            title={t("ui.auth_manager.title_delete_user", "Benutzer löschen")}
            aria-label="Löschen"
            className="text-[var(--status-danger)]"
          >
            {isBusy ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Trash2 className="w-3 h-3" />}
          </Button>
        </div>
      </td>
    </tr>
  );
}
