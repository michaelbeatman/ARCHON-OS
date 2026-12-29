/**
 * SidebarIdentityBar: Benutzerzeile unten in der Seitenleiste mit einem Satz zum Zustand
 * („Alles läuft“). Ein Klick öffnet Zustand im Einzelnen, Gesellschaften, Konto und Abmelden.
 */
import { useCallback, useEffect, useState } from "react";
import { Building2, ChevronUp, LogIn, LogOut, ShieldCheck, X } from "lucide-react";

const MONO = "var(--ds-font-sans)";

interface TenantCompany {
  id: string;
  name: string;
  entity_type?: string;
}

interface TenantDbInfo {
  mode?: string;
  size_bytes?: number;
  active_path?: string;
  path?: string;
}

interface TenantContext {
  active_tenant_id?: string;
  active_company?: TenantCompany;
  companies?: TenantCompany[];
  isolation?: { databases?: Record<string, TenantDbInfo> };
}

interface AuthUser {
  username?: string;
  display_name?: string;
  email?: string;
  role?: string;
}

export interface SidebarIdentityBarProps {
  onOpenSettings: () => void;
  /** Ein Satz zum Zustand und die Farbe des Punkts davor. */
  statusText: string;
  statusTone: string;
  /** Zeilen mit dem Zustand im Einzelnen. */
  children?: React.ReactNode;
}

export function SidebarIdentityBar({ onOpenSettings, statusText, statusTone, children }: SidebarIdentityBarProps) {
  const [tenantCtx, setTenantCtx] = useState<TenantContext | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authStatus, setAuthStatus] = useState<"loading" | "authed" | "unauthed">("loading");
  const [showTenantModal, setShowTenantModal] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [switching, setSwitching] = useState(false);

  const loadContext = useCallback(async () => {
    try {
      const [tRes, uRes] = await Promise.allSettled([
        fetch("/api/v1/tenants/context", { headers: { Accept: "application/json" } }),
        fetch("/api/auth/me", { headers: { Accept: "application/json" } }),
      ]);
      if (tRes.status === "fulfilled" && tRes.value.ok) {
        const d = (await tRes.value.json()) as TenantContext;
        setTenantCtx(d);
      }
      if (uRes.status === "fulfilled") {
        if (uRes.value.ok) {
          const d = (await uRes.value.json()) as { user?: AuthUser; username?: string; role?: string; display_name?: string };
          const u = d.user || { username: d.username, role: d.role, display_name: d.display_name };
          setAuthStatus("authed");
          if (u.username || u.display_name || u.role) {
            setUser(u);
          }
        } else {
          // 401/403 auf /api/auth/me → ehrlich als nicht angemeldet führen
          // (kein statischer Admin-Fallback ohne Session).
          setAuthStatus("unauthed");
          setUser(null);
        }
      }
    } catch {
      /* defensive fallback */
    }
  }, []);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  // Nach erfolgreichem Login (App dispatcht das Event) Identität frisch laden.
  useEffect(() => {
    const onAuthChanged = () => void loadContext();
    window.addEventListener("archon:auth-changed", onAuthChanged as EventListener);
    return () => window.removeEventListener("archon:auth-changed", onAuthChanged as EventListener);
  }, [loadContext]);

  const handleSwitchTenant = async (companyId: string) => {
    if (!companyId || switching) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/v1/tenants/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ company_id: companyId }),
      });
      if (res.ok) {
        await loadContext();
        window.dispatchEvent(new CustomEvent("archon:tenant-switched", { detail: { companyId } }));
      }
    } catch {
      /* ignore */
    } finally {
      setSwitching(false);
    }
  };

  const handleLogout = async () => {
    setShowUserMenu(false);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    window.location.reload();
  };

  const companies = tenantCtx?.companies ?? [];
  const activeCompanyName =
    tenantCtx?.active_company?.name ||
    companies.find((c) => c.id === tenantCtx?.active_tenant_id)?.name ||
    "Archon Systems GmbH";
  const activeTenantId = tenantCtx?.active_company?.id || tenantCtx?.active_tenant_id || "";

  const isUnauthed = authStatus === "unauthed";
  const displayName = isUnauthed
    ? "Nicht angemeldet"
    : authStatus === "loading"
      ? "Wird geladen…"
      : user?.display_name || user?.username || "Archon Administrator";
  const roleLabel = isUnauthed ? "—" : authStatus === "loading" ? "…" : user?.role || "admin";
  const initial = isUnauthed ? "?" : (displayName.trim()[0] || "A").toUpperCase();

  return (
    <div
      id="archon-sidebar-identity"
      style={{
        marginBottom: 2,
        position: "relative",
      }}
    >
      <button
        type="button"
        id="archon-sidebar-user-btn"
        onClick={() => {
          setShowUserMenu((v) => !v);
        }}
        title={isUnauthed ? "Nicht angemeldet, klicken zum Anmelden" : `Angemeldet als ${displayName} (${roleLabel})`}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          background: "transparent",
          border: 0,
          padding: "3px 4px",
          cursor: "pointer",
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: 1 }}>
          <span
            style={{
              width: 26,
              height: 26,
              borderRadius: 999,
              background: "#18181b",
              color: "#ffffff",
              fontSize: "var(--fs-xs)",
              fontWeight: 700,
              fontFamily: MONO,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            {initial}
          </span>
          <span style={{ minWidth: 0, display: "block" }}>
            <span style={{ display: "block", fontSize: "var(--fs-xs)", fontWeight: 600, lineHeight: "15px", color: "var(--foreground, #0f172a)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {displayName}
            </span>
            <span style={{ display: "flex", alignItems: "center", gap: 5, fontSize: "var(--fs-xs)", lineHeight: "15px", color: "var(--muted-foreground, #71717a)", whiteSpace: "nowrap" }}>
              <span style={{ width: 7, height: 7, borderRadius: 999, background: statusTone, flexShrink: 0 }} />
              <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{statusText}</span>
            </span>
          </span>
        </div>
        <ChevronUp size={13} style={{ flexShrink: 0, color: "var(--muted-foreground)", transform: showUserMenu ? "rotate(180deg)" : undefined }} />
      </button>

      {/* Benutzer-Popover */}
      {showUserMenu && (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: "100%",
            marginBottom: 4,
            zIndex: 60,
            borderRadius: 10,
            border: "1px solid var(--border, #d4d4d8)",
            background: "var(--card, #ffffff)",
            boxShadow: "0 10px 25px rgba(0,0,0,0.14)",
            padding: 8,
            fontSize: "var(--fs-xs)",
          }}
        >
          <div style={{ padding: "2px 4px 6px", borderBottom: "1px solid var(--border, #e4e4e7)", marginBottom: 6 }}>
            <div style={{ fontWeight: 700, color: "var(--foreground, #0f172a)" }}>{displayName}</div>
            <div style={{ fontSize: "var(--fs-xs)", fontFamily: MONO, color: "var(--muted-foreground, #71717a)" }}>
              {isUnauthed ? "Keine aktive Session" : user?.email || `${roleLabel} · ${activeCompanyName}`}
            </div>
          </div>
          <div style={{ paddingBottom: 6, marginBottom: 6, borderBottom: "1px solid var(--border, #e4e4e7)" }}>{children}</div>
          <button
            type="button"
            id="archon-tenant-switcher"
            onClick={() => {
              setShowUserMenu(false);
              setShowTenantModal(true);
            }}
            title="Gesellschaft wechseln und Datenbanken ansehen"
            style={{ width: "100%", display: "flex", alignItems: "center", gap: 6, padding: "5px 6px", borderRadius: 6, border: 0, background: "transparent", color: "var(--foreground, #0f172a)", cursor: "pointer", fontSize: "var(--fs-xs)", textAlign: "left" }}
          >
            <Building2 size={13} />
            <span>Gesellschaften und Datenbanken</span>
          </button>
          {!isUnauthed && (
          <button
            type="button"
            onClick={() => {
              setShowUserMenu(false);
              onOpenSettings();
            }}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 6px",
              borderRadius: 6,
              border: 0,
              background: "transparent",
              color: "var(--foreground, #0f172a)",
              cursor: "pointer",
              fontSize: "var(--fs-xs)",
              textAlign: "left",
            }}
          >
            <ShieldCheck size={13} />
            <span>Konto, Passkeys & Sicherheit</span>
          </button>
          )}
          {isUnauthed && (
          <button
            type="button"
            onClick={() => {
              setShowUserMenu(false);
              window.dispatchEvent(new CustomEvent("archon:open-login"));
            }}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 6px",
              borderRadius: 6,
              border: 0,
              background: "transparent",
              color: "#ef233c",
              cursor: "pointer",
              fontSize: "var(--fs-xs)",
              textAlign: "left",
              fontWeight: 600,
            }}
          >
            <LogIn size={13} />
            <span>Jetzt anmelden</span>
          </button>
          )}
          {!isUnauthed && (
          <button
            type="button"
            onClick={() => void handleLogout()}
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "5px 6px",
              borderRadius: 6,
              border: 0,
              background: "transparent",
              color: "#dc2626",
              cursor: "pointer",
              fontSize: "var(--fs-xs)",
              textAlign: "left",
            }}
          >
            <LogOut size={13} />
            <span>Abmelden</span>
          </button>
          )}
        </div>
      )}

      {/* Mandanten-Isolations-Modal */}
      {showTenantModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowTenantModal(false)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0,0,0,0.55)",
            backdropFilter: "blur(3px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 680,
              maxHeight: "84vh",
              overflowY: "auto",
              borderRadius: 16,
              border: "1px solid var(--border, #d4d4d8)",
              background: "var(--card, #ffffff)",
              color: "var(--foreground, #0f172a)",
              padding: 20,
              boxShadow: "0 20px 50px rgba(0,0,0,0.28)",
              fontSize: "var(--fs-xs)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", paddingBottom: 10, borderBottom: "1px solid var(--border, #e4e4e7)", marginBottom: 14 }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>Multi-Mandanten-DB-Isolation & Gesellschaften</div>
                <div style={{ fontSize: "var(--fs-xs)", color: "var(--muted-foreground, #71717a)", marginTop: 2 }}>
                  Aktive Gesellschaft: <strong>{activeCompanyName}</strong>
                  {tenantCtx?.active_company?.entity_type ? ` (${tenantCtx.active_company.entity_type})` : ""}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowTenantModal(false)}
                style={{
                  border: "1px solid var(--border, #d4d4d8)",
                  borderRadius: 8,
                  padding: "4px 8px",
                  background: "transparent",
                  color: "inherit",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: "var(--fs-xs)",
                }}
              >
                <X size={13} /> Schließen
              </button>
            </div>

            {companies.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: "var(--fs-xs)", fontWeight: 700, marginBottom: 6 }}>Verfügbare Gesellschaften / Mandanten</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {companies.map((c) => {
                    const isActive = c.id === activeTenantId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={switching || isActive}
                        onClick={() => void handleSwitchTenant(c.id)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 8,
                          border: isActive ? "1px solid #f59e0b" : "1px solid var(--border, #d4d4d8)",
                          background: isActive ? "rgba(245,158,11,0.12)" : "transparent",
                          color: "inherit",
                          fontWeight: isActive ? 700 : 500,
                          cursor: isActive ? "default" : "pointer",
                          fontSize: "var(--fs-xs)",
                        }}
                      >
                        {c.name} {isActive ? "✓" : ""}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tenantCtx?.isolation?.databases && Object.keys(tenantCtx.isolation.databases).length > 0 && (
              <div style={{ border: "1px solid var(--border, #e4e4e7)", borderRadius: 10, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "var(--fs-xs)" }}>
                  <thead>
                    <tr style={{ background: "rgba(148,163,184,0.1)", borderBottom: "1px solid var(--border, #e4e4e7)" }}>
                      <th style={{ padding: "6px 8px" }}>SQLite-DB</th>
                      <th style={{ padding: "6px 8px" }}>Modus</th>
                      <th style={{ padding: "6px 8px" }}>Größe</th>
                      <th style={{ padding: "6px 8px" }}>Aktiver Pfad</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(tenantCtx.isolation.databases).map(([k, v]) => (
                      <tr key={k} style={{ borderBottom: "1px solid var(--border, #e4e4e7)" }}>
                        <td style={{ padding: "6px 8px", fontFamily: MONO, fontWeight: 600 }}>{k}</td>
                        <td style={{ padding: "6px 8px", fontFamily: MONO }}>{v.mode || "wal"}</td>
                        <td style={{ padding: "6px 8px", fontFamily: MONO }}>{(((v.size_bytes || 0) / 1024).toFixed(1))} KB</td>
                        <td style={{ padding: "6px 8px", fontFamily: MONO, fontSize: "var(--fs-xs)", opacity: 0.75, wordBreak: "break-all" }}>
                          {v.active_path || v.path || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
