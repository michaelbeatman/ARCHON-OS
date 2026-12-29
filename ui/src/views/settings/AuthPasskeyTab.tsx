/* Tab 2 — Auth & Passkey.
 *
 * Three panels, three different auth semantics in `archon/routers/auth.py`:
 *   1. `AuthModePanel`  — POST /api/auth/toggle            → **403** without admin role
 *   2. `UsersPanel`     — users CRUD + telegram link       → **403** for non-admins
 *   3. `PasskeyPanel`   — passkey config + WebAuthn ceremony
 *                                                          → 403 when a proof token
 *                                                            is required but missing
 * plus a self-service password panel (`/api/auth/change-password`, 401 anonymous,
 * 400 when the current password fails verification for the own account).
 *
 * All four hooks own their own loading/error state; this file only composes them
 * so each tab stays under the file-size budget.
 */

import { UserRound } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAuthPasskey } from "./useAuthPasskey";
import { usePasskeyConfig } from "./usePasskeyConfig";
import { AuthModePanel, UsersPanel } from "./AuthUsersPanel";
import { MobileAccessCard } from "./MobileAccessCard";
import { PasskeyPanel } from "./PasskeyPanel";
import { PasswordPanel } from "./PasswordPanel";
import { ErrorBanner } from "./SettingsKit";

export function AuthPasskeyTab() {
  const { t } = useI18n();
  const auth = useAuthPasskey();
  const passkey = usePasskeyConfig(auth.me?.id ?? "", auth.me?.username ?? "");

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      {auth.error && <ErrorBanner error={auth.error} t={t} />}

      {auth.me && !auth.isAdmin && !auth.isLoading && (
        <p className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-xs leading-snug text-[var(--status-warning)]">
          <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {t(
              "view.settings.viewer_notice",
              "Du bist ohne Admin-Rechte angemeldet: Benutzerverwaltung und Moduswechsel sind schreibgeschützt (die API antwortet mit 403).",
            )}
          </span>
        </p>
      )}

      <AuthModePanel state={auth} t={t} />
      <UsersPanel state={auth} t={t} />
      <PasswordPanel state={auth} t={t} />
      <PasskeyPanel state={passkey} users={auth.users} t={t} />
      <MobileAccessCard />
    </div>
  );
}
