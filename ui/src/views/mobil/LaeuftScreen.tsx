import { Check, Circle, Eye, Hand } from "lucide-react";
import type { MobilBudgetSummary, MobilFinishedItem, MobilRunningItem, MobilWaitingItem } from "@/lib/mobil/aktionen";
import { MobilAvatar } from "./MobilTeile";

interface LaeuftScreenProps {
  running: MobilRunningItem[];
  budget: MobilBudgetSummary;
  offline: boolean;
  busyId: string | null;
  errorMsg: string | null;
  waiting: MobilWaitingItem[];
  finished: MobilFinishedItem[];
  onView: (item: MobilWaitingItem) => void;
  onStopOne: (item: MobilRunningItem) => void;
  onStopAll: () => void;
}

export function LaeuftScreen({
  running,
  budget,
  offline,
  busyId,
  errorMsg,
  waiting,
  finished,
  onView,
  onStopOne,
  onStopAll,
}: LaeuftScreenProps) {
  const stoppable = running.filter((r) => r.canStop);
  // Gateways ohne Aufgabe sind bereit, nicht beschäftigt.
  const busyItems = running.filter((r) => r.kind !== "agent");
  const ready = running.filter((r) => r.kind === "agent");
  const waitingFor = (item: MobilRunningItem) => {
    const id = item.id.slice(item.id.indexOf(":") + 1);
    return waiting.find((w) => w.taskId === id || Boolean(w.forYouItem?.ref_id?.includes(id)));
  };
  const share = budget.spentEur !== null && budget.limitEur ? Math.min(100, (budget.spentEur / budget.limitEur) * 100) : null;
  const stopButton = (item: MobilRunningItem) => {
    if (!item.canStop) return null;
    const isBusy = busyId === item.id || busyId === "__all__";
    return (
      <button type="button" disabled={offline || isBusy} onClick={() => onStopOne(item)} className="archon-mobil-neben">
        {isBusy ? "Beendet …" : "Beenden"}
      </button>
    );
  };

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
        {share !== null ? <progress className="archon-mobil-balken" value={share} max={100} aria-label="Tagesbudget verbraucht" /> : null}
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

      {busyItems.length === 0 ? (
        <div style={{ padding: "20px 16px", borderRadius: 14, background: "var(--mobil-soft)", color: "var(--mobil-mid)", fontSize: 15 }}>
          Alle Agenten sind im Bereitschaftsmodus.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {busyItems.map((item) => {
            const look = waitingFor(item);
            return (
              <article key={item.id} className="archon-mobil-karte">
                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  <MobilAvatar src={item.avatar} name={item.name} />
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                    <span style={{ fontWeight: 600, fontSize: 17, overflowWrap: "anywhere" }}>{item.task}</span>
                    <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>
                      {item.name}, {item.state}
                    </span>
                  </span>
                </div>
                {item.steps?.length ? (
                  <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                    {item.steps.map((step, i) => (
                      <li
                        key={`${step.label}-${i}`}
                        style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: step.status === "active" ? 600 : 400, color: step.status === "open" ? "var(--mobil-mute)" : "var(--mobil-ink)" }}
                      >
                        {step.status === "done" ? <Check size={18} aria-label="erledigt" /> : step.status === "active" ? <Hand size={18} aria-label="aktuell" /> : <Circle size={18} aria-label="offen" />}
                        {step.label}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {item.canStop || look ? (
                  <div style={{ display: "grid", gridTemplateColumns: item.canStop && look ? "1fr 1fr" : "1fr", gap: 10 }}>
                    {stopButton(item)}
                    {look ? (
                      <button type="button" onClick={() => onView(look)} className="archon-mobil-haupt">
                        <Eye size={20} aria-hidden="true" /> Ansehen
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {ready.length > 0 && (
        <section style={{ display: "flex", flexDirection: "column" }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Bereit</h2>
          {ready.map((item) => (
            <div key={item.id} className="archon-mobil-zeile-knopf archon-mobil-linie">
              <MobilAvatar src={item.avatar} name={item.name} />
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                <span style={{ fontWeight: 600 }}>{item.name}</span>
                <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>{item.state}, keine Aufgabe</span>
              </span>
              {stopButton(item)}
            </div>
          ))}
        </section>
      )}

      {finished.length > 0 && (
        <section style={{ display: "flex", flexDirection: "column" }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Heute fertig</h2>
          {finished.map((item) => (
            <div key={item.id} className="archon-mobil-zeile-knopf archon-mobil-linie">
              <MobilAvatar src={item.avatar} name={item.name} />
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{item.title}</span>
                <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>um {item.time}</span>
              </span>
            </div>
          ))}
        </section>
      )}

      {stoppable.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <button
            type="button"
            disabled={offline || busyId !== null}
            onClick={onStopAll}
            style={{
              height: 52,
              borderRadius: 14,
              border: "1px solid var(--mobil-line)",
              background: "none",
              color: "var(--mobil-danger)",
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
