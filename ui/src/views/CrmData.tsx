/**
 * CrmData — füllt die CRM-Ansicht mit echten Daten.
 *
 * Quellen (beide 200, DB derzeit leer):
 *   GET /api/crm/contacts?limit=100 → { total, items: [{...}], statuses, regions }
 *   GET /api/crm/report             → { active_contacts, total_contacts,
 *                                       reply_rate, meeting_rate, ... }
 *
 * Ziele: #crm-kontakte-table-body (Tabelle), #crm-bericht-container (KPIs).
 * Leere Datenbank wird als Leerzustand gezeigt, nicht als Demo-Wert.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type Kontakt = {
  id?: string | number;
  name?: string;
  full_name?: string;
  company?: string;
  firma?: string;
  role?: string;
  rolle?: string;
  status?: string;
  email?: string;
  region?: string;
};

type Bericht = {
  total_contacts?: number;
  active_contacts?: number;
  reply_rate?: number;
  meeting_rate?: number;
  stagnated_count?: number;
  next_termine_count?: number;
  executive_search_count?: number;
};

type Nachricht = {
  id?: string | number;
  text?: string;
  body?: string;
  subject?: string;
  channel?: string;
  direction?: string;
  created_at?: string;
};

type Termin = { id?: string | number; title?: string; subject?: string; date?: string; created_at?: string; kind?: string };

async function hole<T>(url: string, ms = 7000): Promise<{ status: number; data: T | null }> {
  const ctl = new AbortController();
  const to = window.setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json" } });
    if (!r.ok) return { status: r.status, data: null };
    return { status: r.status, data: (await r.json()) as T };
  } catch {
    return { status: 0, data: null };
  } finally {
    window.clearTimeout(to);
  }
}

export function CrmData({ viewId }: { viewId: string }) {
  const [ziele, setZiele] = useState<Record<string, HTMLElement>>({});
  const [kontakte, setKontakte] = useState<Kontakt[] | null>(null);
  const [report, setReport] = useState<Bericht | null>(null);
  const [msgs, setMsgs] = useState<Nachricht[] | null>(null);
  const [kalender, setKalender] = useState<Termin[] | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);

  useEffect(() => {
    if (viewId !== "addresses") return;
    let alive = true;
    const ids = [
      "crm-kontakte-table-body",
      "crm-bericht-container",
      "crm-view-kunden",
      "crm-view-lieferanten",
      "crm-messages-feed",
      "crm-calendar-container",
    ];
    const find = () => {
      const gef: Record<string, HTMLElement> = {};
      ids.forEach((id) => {
        const el = document.getElementById(id);
        if (el) gef[id] = el;
      });
      if (!alive) return false;
      if (Object.keys(gef).length) setZiele(gef);
      return !!gef["crm-kontakte-table-body"];
    };
    if (!find()) {
      const iv = window.setInterval(() => { if (find()) window.clearInterval(iv); }, 250);
      window.setTimeout(() => window.clearInterval(iv), 8000);
    }
    return () => { alive = false; };
  }, [viewId]);

  useEffect(() => {
    if (viewId !== "addresses") return;
    let alive = true;
    const laden = async () => {
      const [k, r, m, c] = await Promise.all([
        hole<{ items?: Kontakt[]; total?: number }>("/api/crm/contacts?limit=100"),
        hole<Bericht>("/api/crm/report"),
        hole<{ messages?: Nachricht[]; channel_counts?: Record<string, number>; direction_counts?: Record<string, number> }>("/api/crm/messages?limit=40"),
        hole<{ events?: Termin[] }>("/api/crm/calendar"),
      ]);
      if (!alive) return;
      if (k.status === 0 || r.status === 0) { setFehler("CRM-Endpunkt nicht erreichbar"); return; }
      if (k.status !== 200 || r.status !== 200) { setFehler(`HTTP ${k.status}/${r.status}`); return; }
      setFehler(null);
      setKontakte(k.data?.items || []);
      setReport(r.data || null);
      setMsgs(m.status === 200 ? m.data?.messages || [] : []);
      setKalender(c.status === 200 ? c.data?.events || [] : []);
      // Nachrichten-Pillen: Capture zeigt Fake-Zähler („2229", „492", …) —
      // echte Zähler als Fremd-Schreibzugriff (kein Portal: Span würde sich
      // an den Capture-Text anhängen).
      const cc = m.data?.channel_counts || {};
      const dc = m.data?.direction_counts || {};
      const pill = (id: string, val: unknown) => {
        const e = document.getElementById(id);
        if (e) e.textContent = String(val ?? 0);
      };
      pill("crm-msg-cnt-all", cc.all);
      pill("crm-msg-cnt-inbound", dc.received);
      pill("crm-msg-cnt-outbound", dc.sent);
      pill("crm-msg-cnt-linkedin", cc.linkedin);
      pill("crm-msg-cnt-email", cc.email);
      pill("crm-msg-cnt-meeting", cc.meeting);
      pill("crm-msg-cnt-audio", cc.audio);
      pill("crm-msg-cnt-note", cc.note);
      // Capture-Texte ersetzen („5 von 5 Adressen" aus der Erfassung) —
      // Fremd-Schreibzugriff, der statische Baum rendert diese Knoten nie neu.
      const total = k.data?.total ?? (k.data?.items || []).length;
      const kopf = document.getElementById("erp-addr-count-badge");
      if (kopf) kopf.textContent = `${total} von ${total} Adressen`;
      const hits = document.getElementById("crm-kontakte-hits-badge");
      if (hits) hits.textContent = String(total);
      // Capture-Zeilen der Tabelle einmalig verdecken, damit nur die
      // Live-Zeilen/Leerzustände sichtbar bleiben (idempotent).
      const tb = document.getElementById("crm-kontakte-table-body");
      if (tb && !tb.hasAttribute("data-crm-capture-hidden")) {
        [...tb.children].forEach((c) => {
          if (c.nodeType === 1 && !(c as HTMLElement).hasAttribute("data-crm-live")) {
            (c as HTMLElement).style.display = "none";
          }
        });
        tb.setAttribute("data-crm-capture-hidden", "1");
      }
    };
    laden();
    const iv = window.setInterval(laden, 30000);
    return () => { alive = false; window.clearInterval(iv); };
  }, [viewId]);

  if (viewId !== "addresses") return null;

  const zeilen = kontakte || [];
  const tbZiel = ziele["crm-kontakte-table-body"];
  const berichtZiel = ziele["crm-bericht-container"];
  const kundenZiel = ziele["crm-view-kunden"];
  const lieferantenZiel = ziele["crm-view-lieferanten"];
  const feedZiel = ziele["crm-messages-feed"];
  const kalenderZiel = ziele["crm-calendar-container"];

  const kunden = zeilen.filter((x) => /(kunde|customer|debit)/i.test(`${x.role || ""} ${x.rolle || ""} ${x.status || ""}`));
  const lieferanten = zeilen.filter((x) => /(lieferant|supplier|kredit|vendor|dienstleis)/i.test(`${x.role || ""} ${x.rolle || ""} ${x.status || ""}`));
  const karte: React.CSSProperties = {
    border: "1px solid var(--border)",
    borderRadius: 8,
    padding: "8px 10px",
    marginBottom: 6,
    background: "var(--card)",
  };
  const klein: React.CSSProperties = { fontSize: 10, color: "var(--muted-foreground)" };
  const kpi = [
    { l: "Kontakte", w: report?.total_contacts ?? zeilen.length },
    { l: "Aktiv", w: report?.active_contacts ?? 0 },
    { l: "Antwortquote", w: `${report?.reply_rate ?? 0} %` },
    { l: "Terminquote", w: `${report?.meeting_rate ?? 0} %` },
  ];

  return (
    <>
      {berichtZiel &&
        createPortal(
          <div data-crm-live="" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 10 }}>
            {kpi.map((x) => (
              <div key={x.l} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", background: "var(--card)" }}>
                <div style={{ fontSize: 10, color: "var(--muted-foreground)", textTransform: "uppercase", letterSpacing: ".05em" }}>{x.l}</div>
                <div style={{ fontSize: 16, fontWeight: 700 }}>{String(x.w)}</div>
              </div>
            ))}
            {fehler && <div style={{ gridColumn: "1/-1", fontSize: 11, color: "#dc2626" }}>{fehler}</div>}
          </div>,
          berichtZiel,
        )}

      {tbZiel &&
        createPortal(
          <>
            {!kontakte && !fehler && (
              <tr><td colSpan={5} style={{ padding: 10, fontSize: 11, color: "var(--muted-foreground)" }}>Kontakte werden geladen …</td></tr>
            )}
            {fehler && (
              <tr><td colSpan={5} style={{ padding: 10, fontSize: 11, color: "#dc2626" }}>{fehler}</td></tr>
            )}
            {kontakte && zeilen.length === 0 && !fehler && (
              <tr data-crm-live=""><td colSpan={5} style={{ padding: 10, fontSize: 11, color: "var(--muted-foreground)" }}>Keine Kontakte erfasst.</td></tr>
            )}
            {zeilen.map((k, i) => (
              <tr key={String(k.id ?? i)} data-crm-live="">
                <td style={{ padding: "6px 8px", fontSize: 12 }}>{k.name || k.full_name || "—"}</td>
                <td style={{ padding: "6px 8px", fontSize: 12 }}>{k.company || k.firma || "—"}</td>
                <td style={{ padding: "6px 8px", fontSize: 12 }}>{k.role || k.rolle || "—"}</td>
                <td style={{ padding: "6px 8px", fontSize: 11, color: "var(--muted-foreground)" }}>{k.email || "—"}</td>
                <td style={{ padding: "6px 8px", fontSize: 11 }}>{k.status || "—"}</td>
              </tr>
            ))}
          </>,
          tbZiel,
        )}

      {/* ---- Ab hier: bewusst minimal & ehrlich. Das CRM ist laut Nutzer-
          Entscheidung UNFERTIG (DB-Anbindung ausständig; das klassische CRM
          wurde durch ein anderes System abgelöst). Die vier Subtabs zeigen
          deshalb nur Leerzustände aus der echten API — keine Capture-Daten. */}
      {kundenZiel &&
        createPortal(
          <div data-crm-live="" style={{ padding: "10px 12px" }}>
            {kontakte === null && <div style={klein}>Kunden werden geladen …</div>}
            {kontakte !== null && kunden.length === 0 && <div style={klein}>Keine Kunden erfasst (CRM-DB leer).</div>}
            {(kunden || []).map((k, i) => (
              <div key={String(k.id ?? i)} style={karte}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{k.name || k.full_name || "—"}</div>
                <div style={klein}>{k.company || k.firma || "—"} · {k.email || "—"}</div>
              </div>
            ))}
          </div>,
          kundenZiel,
        )}

      {lieferantenZiel &&
        createPortal(
          <div data-crm-live="" style={{ padding: "10px 12px" }}>
            {kontakte === null && <div style={klein}>Lieferanten werden geladen …</div>}
            {kontakte !== null && lieferanten.length === 0 && <div style={klein}>Keine Lieferanten erfasst (CRM-DB leer).</div>}
            {(lieferanten || []).map((k, i) => (
              <div key={String(k.id ?? i)} style={karte}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{k.name || k.full_name || "—"}</div>
                <div style={klein}>{k.company || k.firma || "—"} · {k.email || "—"}</div>
              </div>
            ))}
          </div>,
          lieferantenZiel,
        )}

      {feedZiel &&
        createPortal(
          <div data-crm-live="" style={{ padding: "10px 12px" }}>
            {msgs === null && <div style={klein}>Nachrichten werden geladen …</div>}
            {msgs !== null && msgs.length === 0 && (
              <div style={klein}>Keine Nachrichten über LinkedIn, E-Mail, Termine & Diktate erfasst (CRM-DB leer).</div>
            )}
            {(msgs || []).map((m, i) => (
              <div key={String(m.id ?? i)} style={karte}>
                <div style={{ fontSize: 12 }}>{m.text || m.body || m.subject || "Nachricht"}</div>
                <div style={klein}>{m.channel || "—"} · {(m.created_at || "").slice(0, 16).replace("T", " ")}</div>
              </div>
            ))}
          </div>,
          feedZiel,
        )}

      {kalenderZiel &&
        createPortal(
          <div data-crm-live="" style={{ padding: "10px 12px" }}>
            {kalender === null && <div style={klein}>Termine werden geladen …</div>}
            {kalender !== null && kalender.length === 0 && (
              <div style={klein}>Keine Termine & Wiedervorlagen erfasst (CRM-DB leer).</div>
            )}
            {(kalender || []).map((t, i) => (
              <div key={String(t.id ?? i)} style={karte}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{t.title || t.subject || "Termin"}</div>
                <div style={klein}>{t.kind || "—"} · {(t.date || t.created_at || "").slice(0, 16).replace("T", " ")}</div>
              </div>
            ))}
          </div>,
          kalenderZiel,
        )}
    </>
  );
}
