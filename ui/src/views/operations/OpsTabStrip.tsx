import type { OpsTab } from "./opsTabs";

interface OpsTabStripProps {
  tabs: OpsTab[];
  activeTab: string;
  onSelect: (tabId: string) => void;
}

/**
 * Icon-Tab-Streifen im Header (rechts). Aufbau wie in der klassischen UI:
 * 72px hohe Kachel, 44-48px Bild, darunter Label in Mono 10px.
 * Aktiv: Bild mit 2px Rahmen, Label in Akzentfarbe und fett.
 */
export function OpsTabStrip({ tabs, activeTab, onSelect }: OpsTabStripProps) {
  return (
    <div
      role="tablist"
      aria-label="Operations-Bereiche"
      className="archon-ui-scroll"
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        height: "100%",
        padding: "2px 0",
        overflowX: "auto",
        overflowY: "hidden",
      }}
    >
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            title={tab.title}
            onClick={() => onSelect(tab.id)}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "space-between",
              minWidth: 62,
              height: 72,
              padding: "3.5px 1.75px",
              background: "transparent",
              border: 0,
              boxShadow: "none",
              opacity: isActive ? 1 : 0.8,
              cursor: "pointer",
              userSelect: "none",
              transition: "opacity 150ms, transform 150ms",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.transform = "scale(1.05)";
              e.currentTarget.style.opacity = "1";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.transform = "scale(1)";
              e.currentTarget.style.opacity = isActive ? "1" : "0.8";
            }}
          >
            <span
              style={{
                width: 38,
                height: 38,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 2,
                border: isActive ? "2px solid var(--text-primary)" : "2px solid transparent",
                borderRadius: "var(--radius-md)",
                boxShadow: isActive ? "var(--shadow-tile)" : "none",
                transition: "border-color 150ms, box-shadow 150ms",
              }}
            >
              <img
                src={tab.icon}
                alt=""
                aria-hidden="true"
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  pointerEvents: "none",
                }}
              />
            </span>
            <span
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: 10,
                lineHeight: 1,
                letterSpacing: "-0.01em",
                textAlign: "center",
                whiteSpace: "nowrap",
                fontWeight: isActive ? 700 : 500,
                color: isActive ? "var(--accent)" : "var(--text-primary)",
              }}
            >
              {tab.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
