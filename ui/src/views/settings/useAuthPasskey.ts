/* Tab 2 — Auth & Passkey: auth mode, users, passwords.
 *
 * The passkey half lives in `usePasskeyConfig.ts` (file budget + separation).
 *
 * `archon/routers/auth.py`:
 *   GET    /api/auth/status                  → {auth_enabled}
 *   POST   /api/auth/toggle                  → admin only → **403** (explicit role check)
 *   GET    /api/auth/me                      → {user, auth_enabled}
 *   GET    /api/auth/users                   → {users}; non-admin/operator sees only self
 *   POST   /api/auth/users                   → admin only → 403; ValueError → 400
 *   PATCH  /api/auth/users/{id}              → admin only → 403
 *   DELETE /api/auth/users/{id}              → admin only → 403
 *   POST   /api/auth/users/{id}/telegram     → self-or-admin; anonymous → 401
 *   POST   /api/auth/change-password         → ≥8 chars; self needs current password
 *
 * Everything in this router answers **403** on a role failure — unlike the SMTP
 * and core-settings routes, which answer **503** via `require_admin_or_503`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  AUTH_CHANGE_PASSWORD_API,
  AUTH_ME_API,
  AUTH_STATUS_API,
  AUTH_TOGGLE_API,
  AUTH_USERS_API,
  DEFAULT_NEW_USER_ROLE,
  authUserApi,
  authUserTelegramApi,
  toSettingsError,
  type AuthMeResponse,
  type AuthStatusResponse,
  type AuthToggleResponse,
  type AuthUser,
  type AuthUserResponse,
  type AuthUsersResponse,
  type ChangePasswordResponse,
  type SettingsError,
  type UserRole,
} from "./shared";

export interface NewUserDraft {
  username: string;
  display_name: string;
  email: string;
  password: string;
  role: UserRole;
}

export const EMPTY_NEW_USER: NewUserDraft = {
  username: "",
  display_name: "",
  email: "",
  password: "",
  role: DEFAULT_NEW_USER_ROLE,
};

export interface UseAuthPasskey {
  authEnabled: boolean;
  isAuthModeSaving: boolean;
  toggleAuth: (enabled: boolean) => Promise<boolean>;

  me: AuthUser | null;
  users: AuthUser[];
  isAdmin: boolean;
  isLoading: boolean;
  error: SettingsError | null;
  notice: string | null;
  dismissNotice: () => void;
  reload: () => Promise<void>;

  setUserRole: (userId: string, role: UserRole) => Promise<boolean>;
  setUserActive: (userId: string, isActive: boolean) => Promise<boolean>;
  saveUserProfile: (userId: string, displayName: string, email: string) => Promise<boolean>;
  saveTelegram: (userId: string, chatId: string, botToken: string) => Promise<boolean>;
  createUser: (draft: NewUserDraft) => Promise<boolean>;
  deleteUser: (userId: string) => Promise<boolean>;
  isUserBusy: string | null;

  isPasswordSaving: boolean;
  changePassword: (
    targetUserId: string | null,
    newPassword: string,
    currentPassword: string,
  ) => Promise<boolean>;
}

export function useAuthPasskey(): UseAuthPasskey {
  const [authEnabled, setAuthEnabled] = useState(false);
  const [me, setMe] = useState<AuthUser | null>(null);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isAuthModeSaving, setIsAuthModeSaving] = useState(false);
  const [isPasswordSaving, setIsPasswordSaving] = useState(false);
  const [isUserBusy, setIsUserBusy] = useState<string | null>(null);

  const requestRef = useRef(0);
  const isAdmin = me?.role === "admin";

  const reload = useCallback(async () => {
    const ticket = ++requestRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const [status, meData, usersData] = await Promise.all([
        apiFetch<AuthStatusResponse>(AUTH_STATUS_API),
        apiFetch<AuthMeResponse>(AUTH_ME_API),
        // Non-admins get `[self]` from the server — no client-side branch needed.
        apiFetch<AuthUsersResponse>(AUTH_USERS_API),
      ]);
      if (ticket !== requestRef.current) return;
      setAuthEnabled(Boolean(status?.auth_enabled));
      setMe(meData?.user ?? null);
      setUsers(Array.isArray(usersData?.users) ? usersData.users : []);
    } catch (err) {
      if (ticket !== requestRef.current) return;
      setError(toSettingsError(err, "Auth-Status konnte nicht geladen werden."));
    } finally {
      if (ticket === requestRef.current) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const toggleAuth = useCallback(
    async (enabled: boolean) => {
      setIsAuthModeSaving(true);
      setError(null);
      setNotice(null);
      try {
        const data = await apiFetch<AuthToggleResponse>(AUTH_TOGGLE_API, {
          method: "POST",
          body: { enabled },
        });
        setAuthEnabled(Boolean(data?.auth_enabled));
        setNotice(
          data?.message ??
            (enabled ? "Multi-User-Modus aktiviert." : "Einzelplatz-Modus aktiviert."),
        );
        await reload();
        return true;
      } catch (err) {
        setError(toSettingsError(err, "Authentifizierungsmodus konnte nicht geändert werden."));
        return false;
      } finally {
        setIsAuthModeSaving(false);
      }
    },
    [reload],
  );

  /** Applies one user from a mutation response without re-listing everyone. */
  const patchUser = useCallback((updated: AuthUser | undefined) => {
    if (!updated?.id) return;
    setUsers((prev) => prev.map((user) => (user.id === updated.id ? { ...user, ...updated } : user)));
  }, []);

  const runUserMutation = useCallback(
    async (userId: string, action: () => Promise<AuthUser | undefined>, fallback: string) => {
      setIsUserBusy(userId);
      setError(null);
      setNotice(null);
      try {
        patchUser(await action());
        return true;
      } catch (err) {
        setError(toSettingsError(err, fallback));
        return false;
      } finally {
        setIsUserBusy(null);
      }
    },
    [patchUser],
  );

  const setUserRole = useCallback(
    (userId: string, role: UserRole) =>
      runUserMutation(
        userId,
        async () => {
          const data = await apiFetch<AuthUserResponse>(authUserApi(userId), {
            method: "PATCH",
            body: { role },
          });
          return data?.user;
        },
        "Rolle konnte nicht geändert werden.",
      ),
    [runUserMutation],
  );

  const setUserActive = useCallback(
    (userId: string, isActive: boolean) =>
      runUserMutation(
        userId,
        async () => {
          const data = await apiFetch<AuthUserResponse>(authUserApi(userId), {
            method: "PATCH",
            body: { is_active: isActive },
          });
          return data?.user;
        },
        "Status konnte nicht geändert werden.",
      ),
    [runUserMutation],
  );

  const saveUserProfile = useCallback(
    (userId: string, displayName: string, email: string) =>
      runUserMutation(
        userId,
        async () => {
          const data = await apiFetch<AuthUserResponse>(authUserApi(userId), {
            method: "PATCH",
            body: { display_name: displayName, email },
          });
          return data?.user;
        },
        "Profil konnte nicht gespeichert werden.",
      ),
    [runUserMutation],
  );

  const saveTelegram = useCallback(
    (userId: string, chatId: string, botToken: string) =>
      runUserMutation(
        userId,
        async () => {
          const data = await apiFetch<AuthUserResponse>(authUserTelegramApi(userId), {
            method: "POST",
            // Omitting `telegram_bot_token` keeps the stored token; only a
            // typed value is ever transmitted.
            body: {
              telegram_chat_id: chatId,
              ...(botToken ? { telegram_bot_token: botToken } : {}),
            },
          });
          return data?.user;
        },
        "Telegram-Kanal konnte nicht gespeichert werden.",
      ),
    [runUserMutation],
  );

  const createUser = useCallback(async (draft: NewUserDraft) => {
    setError(null);
    setNotice(null);
    try {
      const data = await apiFetch<AuthUserResponse>(AUTH_USERS_API, {
        method: "POST",
        body: {
          username: draft.username.trim(),
          password: draft.password,
          role: draft.role,
          display_name: draft.display_name.trim(),
          email: draft.email.trim(),
        },
      });
      if (data?.user) setUsers((prev) => [...prev, data.user as AuthUser]);
      setNotice(`Benutzer „${draft.username.trim()}“ angelegt.`);
      return true;
    } catch (err) {
      setError(toSettingsError(err, "Benutzer konnte nicht angelegt werden."));
      return false;
    }
  }, []);

  const deleteUser = useCallback(async (userId: string) => {
    setIsUserBusy(userId);
    setError(null);
    setNotice(null);
    try {
      await apiFetch<{ status?: string }>(authUserApi(userId), { method: "DELETE" });
      setUsers((prev) => prev.filter((user) => user.id !== userId));
      setNotice("Benutzer gelöscht.");
      return true;
    } catch (err) {
      setError(toSettingsError(err, "Benutzer konnte nicht gelöscht werden."));
      return false;
    } finally {
      setIsUserBusy(null);
    }
  }, []);

  const changePassword = useCallback(
    async (targetUserId: string | null, newPassword: string, currentPassword: string) => {
      setIsPasswordSaving(true);
      setError(null);
      setNotice(null);
      try {
        const data = await apiFetch<ChangePasswordResponse>(AUTH_CHANGE_PASSWORD_API, {
          method: "POST",
          body: {
            ...(targetUserId ? { user_id: targetUserId } : {}),
            new_password: newPassword,
            ...(currentPassword ? { current_password: currentPassword } : {}),
          },
        });
        setNotice(
          data?.message ??
            (data?.relogin_required ? "Passwort geändert. Bitte neu anmelden." : "Passwort geändert."),
        );
        return true;
      } catch (err) {
        setError(toSettingsError(err, "Passwort konnte nicht geändert werden."));
        return false;
      } finally {
        setIsPasswordSaving(false);
      }
    },
    [],
  );

  return {
    authEnabled,
    isAuthModeSaving,
    toggleAuth,
    me,
    users,
    isAdmin,
    isLoading,
    error,
    notice,
    dismissNotice: () => setNotice(null),
    reload,
    setUserRole,
    setUserActive,
    saveUserProfile,
    saveTelegram,
    createUser,
    deleteUser,
    isUserBusy,
    isPasswordSaving,
    changePassword,
  };
}
