import { CheckCircle2, ChevronRight, Fingerprint } from "lucide-react";
import { formatClockDe, type MobilRunningItem, type MobilWaitingItem } from "@/lib/mobil/aktionen";

interface JetztScreenProps {
  waiting: MobilWaitingItem[];
  running: MobilRunningItem[];
  loading: boolean;
  offline: boolean;
  lastSyncedAt: Date | null;
  errorMsg: string | null;
  onOpenItem: (item: MobilWaitingItem) => void;
  onRefresh: () => void;
}

function waitingHeadline(count: number): string {
  if (count === 0) return "Nichts wartet auf dich";
  if (count === 1) return "Eine Sache wartet auf dich";
  if (count === 2) return "Zwei Dinge warten auf dich";
  if (count === 3) return "Drei Dinge warten auf dich";
  return `${count} Dinge warten auf dich`;
}

export function JetztScreen({
  waiting,
  running,
  loading,
  offline,
  lastSyncedAt,
  errorMsg,
  onOpenItem,
  onRefresh,
}: JetztScreenProps) {
  const sub = offline
    ? lastSyncedAt
      ? `Stand von ${formatClockDe(lastSyncedAt)}`
      : "Keine Verbindung zu Archon"
    : "Verbunden mit deinem Archon";

  return (
    <main className="archon-mobil-scroll" style={{ padding: "28px 20px 20px", display: "flex", flexDirection: "column", gap: 28 }}>
      <header style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <h1
          style={{
            margin: 0,
            fontSize: 32,
            lineHeight: 1.15,
            fontWeight: 700,
            letterSpacing: "-0.02em",
            textWrap: "balance",
          }}
        >
          {waitingHeadline(waiting.length)}
        </h1>
        <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 15 }}>{sub}</p>
      </header>

      {errorMsg && !offline && (
        <div
          role="alert"
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            background: "var(--mobil-soft)",
            color: "var(--mobil-danger)",
            fontSize: 14,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={onRefresh}
            style={{
              background: "none",
              border: "1px solid var(--mobil-line)",
              borderRadius: 8,
              padding: "6px 10px",
              fontSize: 13,
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            Neu laden
          </button>
        </div>
      )}

      {loading && waiting.length === 0 && !offline ? (
        <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 15 }}>Lade Aufgaben …</p>
      ) : waiting.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", borderTop: "1px solid var(--mobil-line)" }}>
          {waiting.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenItem(item)}
              style={{
                display: "flex",
                gap: 14,
                alignItems: "center",
                width: "100%",
                minHeight: 76,
                textAlign: "left",
                background: "none",
                border: 0,
                borderBottom: "1px solid var(--mobil-line)",
                padding: "16px 0",
              }}
            >
              <span
                style={{
                  flex: "none",
                  width: 44,
                  height: 44,
                  borderRadius: 12,
                  display: "grid",
                  placeItems: "center",
                  color: "#ffffff",
                  background: item.isVideo ? "var(--mobil-tile-ok)" : "var(--mobil-tile-warn)",
                }}
              >
                {item.requiresPasskey ? (
                  <Fingerprint size={22} aria-hidden="true" />
                ) : (
                  <CheckCircle2 size={22} aria-hidden="true" />
                )}
              </span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                <span style={{ fontWeight: 600, fontSize: 17, lineHeight: 1.3, overflowWrap: "anywhere" }}>
                  {item.shortTitle}
                </span>
                <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>{item.metaLabel}</span>
              </span>
              <ChevronRight size={20} color="var(--mobil-mute)" aria-hidden="true" />
            </button>
          ))}
        </div>
      ) : (
        <div
          style={{
            padding: "20px 16px",
            borderRadius: 14,
            background: "var(--mobil-soft)",
            color: "var(--mobil-mid)",
            fontSize: 15,
          }}
        >
          {offline
            ? "Ohne Verbindung liegt kein gespeicherter Stand vor. Sobald die Verbindung steht, lädt Archon automatisch neu."
            : "Gerade wartet nichts auf deine Freigabe."}
        </div>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Läuft gerade</h2>
        {running.length === 0 ? (
          <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 14 }}>Gerade läuft kein Agent.</p>
        ) : (
          running.map((r) => (
            <div key={r.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                <span style={{ fontWeight: 500, overflowWrap: "anywhere" }}>{r.name}</span>
                <span style={{ color: "var(--mobil-mute)", fontSize: 14, whiteSpace: "nowrap" }}>
                  {r.task}
                </span>
              </div>
              <div style={{ height: 4, borderRadius: 2, background: "var(--mobil-line)" }}>
                <div
                  style={{
                    height: 4,
                    borderRadius: 2,
                    background: "var(--mobil-ink)",
                    width: r.pct !== null ? `${Math.max(4, Math.min(100, r.pct))}%` : "35%",
                  }}
                />
              </div>
            </div>
          ))
        )}
      </section>
    </main>
  );
}
