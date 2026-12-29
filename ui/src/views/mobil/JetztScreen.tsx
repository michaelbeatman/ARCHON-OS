import { ChevronRight, Eye, Fingerprint } from "lucide-react";
import { formatClockDe, type MobilDashboardData, type MobilRunningItem, type MobilWaitingItem } from "@/lib/mobil/aktionen";
import { MobilAvatar } from "./MobilTeile";
import type { AttentionItem } from "@/lib/api/forYou";

interface JetztScreenProps {
  waiting: MobilWaitingItem[];
  attention: AttentionItem[] | null;
  running: MobilRunningItem[];
  loading: boolean;
  offline: boolean;
  lastSyncedAt: Date | null;
  errorMsg: string | null;
  onOpenItem: (item: MobilWaitingItem) => void;
  onRefresh: () => void;
  people: MobilDashboardData["people"];
  busy: boolean;
  onApprove: (item: MobilWaitingItem) => void;
  onShowRunning: () => void;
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
  attention,
  running,
  loading,
  offline,
  lastSyncedAt,
  errorMsg,
  onOpenItem,
  onRefresh,
  people,
  busy,
  onApprove,
  onShowRunning,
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
          {waiting.length === 0 && (errorMsg || offline || !lastSyncedAt)
            ? "Stand unbekannt"
            : waitingHeadline(waiting.length)}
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
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {waiting.map((item) => {
            // Videos, Abläufe und Befehle werden erst ganz angesehen, dann entschieden.
            const needsLook = item.isVideo || item.exactIsCode || item.forYouItem?.source === "workflow";
            return (
              <article key={item.id} className="archon-mobil-karte">
                <button type="button" onClick={() => onOpenItem(item)} className="archon-mobil-zeile-knopf">
                  <MobilAvatar src={item.avatar} name={item.who} />
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                    <span style={{ fontWeight: 600, fontSize: 17, lineHeight: 1.3, overflowWrap: "anywhere" }}>{item.shortTitle}</span>
                    <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>
                      {item.who}, {item.createdAt}
                    </span>
                  </span>
                  <ChevronRight size={20} color="var(--mobil-mute)" aria-hidden="true" />
                </button>
                <p className="archon-mobil-zweizeilig">{item.why}</p>
                <div style={{ display: "grid", gridTemplateColumns: needsLook ? "1fr" : "1fr 1fr", gap: 10 }}>
                  {needsLook ? (
                    <button type="button" onClick={() => onOpenItem(item)} className="archon-mobil-haupt">
                      <Eye size={20} aria-hidden="true" /> Ansehen
                    </button>
                  ) : (
                    <>
                      <button type="button" onClick={() => onOpenItem(item)} className="archon-mobil-neben">
                        Ablehnen
                      </button>
                      <button type="button" disabled={offline || busy} onClick={() => onApprove(item)} className="archon-mobil-haupt">
                        {item.requiresPasskey ? <Fingerprint size={20} aria-hidden="true" /> : null}
                        Freigeben
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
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
            : errorMsg
              ? "Archon konnte die Liste nicht laden."
              : "Gerade wartet nichts auf deine Freigabe."}
        </div>
      )}

      {(attention === null || attention.length > 0) && !offline && (
        <section aria-label="Braucht deinen Blick" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
            Braucht deinen Blick{attention ? ` (${attention.length})` : ""}
          </h2>
          <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 14 }}>
            {attention
              ? "Hier gibt es nichts freizugeben. Diese Aufgaben hängen oder warten auf Prüfung."
              : "Hängende Aufgaben konnten gerade nicht geladen werden."}
          </p>
          {(attention ?? []).map((a) => {
            const person = a.agent ? people[a.agent] : undefined;
            // Technische Kennungen als Titel sagen nichts: dann zählt der Inhalt.
            const idOnly = /^[\w-]*\d{6,}$/.test(a.title.trim());
            const title = idOnly ? (a.detail || a.reason || a.title).split("\n")[0] : a.title;
            return (
              <details key={a.id} style={{ borderBottom: "1px solid var(--mobil-line)", padding: "12px 0" }}>
                <summary className="archon-mobil-zeile-knopf">
                  <MobilAvatar src={person?.avatar} name={person?.name || a.agent || "?"} />
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                    <span style={{ fontWeight: 600, fontSize: 16, lineHeight: 1.35, overflowWrap: "anywhere" }}>{title}</span>
                    <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>{a.reason}</span>
                  </span>
                  <ChevronRight size={20} color="var(--mobil-mute)" aria-hidden="true" />
                </summary>
                <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4, fontSize: 14 }}>
                  {a.detail && <span style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "var(--mobil-mid)" }}>{a.detail}</span>}
                  <span style={{ color: "var(--mobil-mute)", overflowWrap: "anywhere" }}>
                    {person ? `${person.name} · ` : a.agent ? `${a.agent} · ` : ""}
                    {a.id}
                  </span>
                </div>
              </details>
            );
          })}
        </section>
      )}

      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Läuft gerade</h2>
        {running.length === 0 ? (
          <p style={{ margin: 0, color: "var(--mobil-mute)", fontSize: 14 }}>Gerade läuft kein Agent.</p>
        ) : (
          running.map((r) => (
            <button key={r.id} type="button" onClick={onShowRunning} className="archon-mobil-zeile-knopf archon-mobil-linie">
              <MobilAvatar src={r.avatar} name={r.name} />
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>{r.task}</span>
                <span style={{ color: "var(--mobil-mute)", fontSize: 14 }}>
                  {r.name}, {r.state}
                </span>
                {r.pct !== null ? <progress className="archon-mobil-balken" value={r.pct} max={100} /> : null}
              </span>
              <ChevronRight size={20} color="var(--mobil-mute)" aria-hidden="true" />
            </button>
          ))
        )}
      </section>
    </main>
  );
}
