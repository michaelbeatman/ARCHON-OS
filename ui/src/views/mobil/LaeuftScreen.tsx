import type { MobilBudgetSummary, MobilRunningItem } from "@/lib/mobil/aktionen";

interface LaeuftScreenProps {
  running: MobilRunningItem[];
  budget: MobilBudgetSummary;
  offline: boolean;
  busyId: string | null;
  errorMsg: string | null;
  onStopOne: (item: MobilRunningItem) => void;
  onStopAll: () => void;
}

export function LaeuftScreen({
  running,
  budget,
  offline,
  busyId,
  errorMsg,
  onStopOne,
  onStopAll,
}: LaeuftScreenProps) {
  const stoppable = running.filter((r) => r.canStop);

  return (
    <main
      className="archon-mobil-scroll"
      style={{ padding: "28px 20px 20px", display: "flex", flexDirection: "column", gap: 24 }}
    >
      <header style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <h1 style={{ margin: 0, fontSize: 32, lineHeight: 1.15, fontWeight: 700, letterSpacing: "-0.02em" }}>
          {running.length === 0 ? "Gerade läuft nichts" : "Läuft gerade"}
        </h1>
        <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 15 }}>{budget.label}</p>
      </header>

      {errorMsg && (
        <div
          role="alert"
          style={{
            padding: "12px 14px",
            borderRadius: 12,
            background: "var(--mobil-soft)",
            color: "var(--mobil-danger)",
            fontSize: 14,
          }}
        >
          {errorMsg}
        </div>
      )}

      {running.length === 0 ? (
        <div
          style={{
            padding: "20px 16px",
            borderRadius: 14,
            background: "var(--mobil-soft)",
            color: "var(--mobil-mid)",
            fontSize: 15,
          }}
        >
          Alle Agenten sind im Bereitschaftsmodus.
        </div>
      ) : (
        <div style={{ borderTop: "1px solid var(--mobil-line)" }}>
          {running.map((item) => {
            const isBusy = busyId === item.id || busyId === "__all__";
            return (
              <div
                key={item.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "16px 0",
                  borderBottom: "1px solid var(--mobil-line)",
                }}
              >
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontWeight: 600, fontSize: 17, overflowWrap: "anywhere" }}>{item.name}</span>
                  <span style={{ color: "var(--mobil-mid)", fontSize: 15, overflowWrap: "anywhere" }}>
                    {item.task}
                  </span>
                  <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>{item.state}</span>
                </div>
                {item.canStop && (
                  <button
                    type="button"
                    disabled={offline || isBusy}
                    onClick={() => onStopOne(item)}
                    style={{
                      flex: "none",
                      minWidth: 104,
                      height: 44,
                      padding: "0 16px",
                      border: "1px solid var(--mobil-line)",
                      borderRadius: 22,
                      background: "none",
                      fontSize: 15,
                      fontWeight: 500,
                    }}
                  >
                    {isBusy ? "Beendet …" : "Beenden"}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {stoppable.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            type="button"
            disabled={offline || busyId !== null}
            onClick={onStopAll}
            style={{
              height: 56,
              borderRadius: 14,
              border: "2px solid var(--mobil-red)",
              background: "none",
              color: "var(--mobil-red)",
              fontSize: 17,
              fontWeight: 600,
            }}
          >
            {busyId === "__all__" ? "Beendet …" : "Alle beenden"}
          </button>
          <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 14 }}>
            Beendet laufende Agenten sofort. Abgebrochene Läufe werden nicht fortgesetzt.
          </p>
        </div>
      )}
    </main>
  );
}
