import type { ReactNode } from "react";

interface ViewHeaderProps {
  title: string;
  subtitle?: string;
  helpTitle?: string;
  onHelp?: () => void;
  right?: ReactNode;
}

/**
 * View-Header — PIXEL-ABGLEICH gegen #mission-control-global-header /
 * #operations-global-header der klassischen UI.
 * Gemessen (1600x1000): Hoehe 80px · padding 0 20px · Flaeche #fff
 *   Titel 28px / 500 / line-height 1.15 · letter-spacing -0.7px · Outfit · #09090b
 *   "?" 16x16 neben dem Titel, margin-top -2px, Icon 14px
 *   Untertitel 12px / 500 / 16px · margin-top 3px · #71717a (eigene Zeile)
 */
export function ViewHeader({ title, subtitle, helpTitle, onHelp, right }: ViewHeaderProps) {
  return (
    <header
      style={{
        height: 80,
        minHeight: 80,
        maxHeight: 80,
        width: "100%",
        padding: "0 20px",
        background: "#ffffff",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
      }}
    >
      <div style={{ minWidth: 0, flex: 1, paddingRight: 12 }}>
        <div style={{ display: "inline-flex", alignItems: "flex-start", gap: 4, maxWidth: "100%" }}>
          <h2
            style={{
              margin: 0,
              fontFamily: "Outfit, sans-serif",
              fontSize: 28,
              fontWeight: 500,
              lineHeight: 1.05,
              letterSpacing: "-0.7px",
              color: "#09090b",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {title}
          </h2>
          <button
            type="button"
            onClick={onHelp}
            title={helpTitle || `Hilfe zu ${title}`}
            style={{
              width: 16,
              height: 16,
              marginTop: -2,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              border: "none",
              background: "transparent",
              color: "#71717a",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <path d="M12 17h.01" />
            </svg>
          </button>
        </div>
        {subtitle ? (
          <div
            style={{
              display: "block",
              marginTop: 3,
              fontSize: 12,
              fontWeight: 500,
              lineHeight: "16px",
              color: "#71717a",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {subtitle}
          </div>
        ) : null}
      </div>
      {right ? <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>{right}</div> : null}
    </header>
  );
}
