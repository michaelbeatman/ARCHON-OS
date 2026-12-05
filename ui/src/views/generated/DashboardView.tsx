// Mission Control — exakter Nachbau der Vorlage
// docs/dashboard-studien/20261204-dashboard-kopie/index.html (Stand 04.12.2026).
// Markup, Klassen und CSS sind unverändert; das Stylesheet ist per @scope auf
// diese View begrenzt. Interaktion (Katalog einklappen, Toast, KPI-Dialog,
// Gate-Buttons) ist als React-State verdrahtet.

import { useEffect, useState } from "react";

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const css = `
  :scope{
    --papier:#F4F4F5; --karte:#FFFFFF; --tinte:#09090B; --muted:#63636B;
    --linie:#E4E4E7; --moos:#18181B; --moos-dunkel:#09090B;
    --sand:#F4F4F5; --sandkopf:#E4E4E7; --gelb:#EED65B; --gelb-text:#5F520E;
    --gruen:#DDE7D8; --gruen-text:#314A35; --rot:#B45046; --rot-bg:#F3DCD7;
    --petrol:#47687E; --petrol-bg:#DCE6EC; --mulde:#F4F4F5;
    --radius:12px;
    display:flex; flex-direction:column; height:100%; min-height:0;
    background:var(--papier); color:var(--tinte);
    font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
    font-size:14px; line-height:1.45; overflow:auto;
  }
  *{box-sizing:border-box}
  .demo-chip{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;
    background:var(--sand);color:var(--moos-dunkel);border-radius:999px;padding:2px 8px;margin-left:8px;vertical-align:middle}
  .top{height:80px;min-height:80px;max-height:80px;display:flex;align-items:center;justify-content:space-between;
    padding:0 24px;background:var(--karte);border-bottom:1px solid var(--linie)}
  .titleblock h1{margin:0;font-size:24px;font-weight:800;letter-spacing:-.02em}
  .titleblock p{margin:2px 0 0;font-size:11px;color:var(--muted);font-weight:500}
  .icon-group{display:flex;align-items:center;gap:8px}
  .seg{display:flex;background:var(--papier);border-radius:10px;padding:2px;gap:2px}
  .seg button{border:0;background:transparent;color:var(--muted);font:inherit;font-size:12px;font-weight:700;
    padding:6px 12px;border-radius:8px;cursor:pointer}
  .seg button[aria-pressed="true"]{background:var(--karte);color:var(--tinte);box-shadow:inset 0 0 0 1px var(--linie)}
  .seg button:hover{color:var(--tinte)}
  .seg button:focus-visible,.iconbtn:focus-visible,.kpi:focus-visible,.gate-btn:focus-visible,.toggle:focus-visible{outline:3px solid var(--petrol);outline-offset:2px}
  .iconbtn{width:40px;height:40px;border-radius:10px;border:0;background:transparent;color:var(--tinte);
    font-size:17px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}
  .iconbtn:hover{background:var(--sand)}
  .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  .shell-inner{display:flex;gap:16px;padding:16px 24px 24px;max-width:1440px;margin:0 auto;align-items:stretch;width:100%}
  .katalog{width:215px;min-width:215px;background:var(--karte);border-radius:16px;padding:16px 12px 12px;
    display:flex;flex-direction:column;gap:8px;transition:width .18s ease,min-width .18s ease}
  .eingeklappt .katalog{width:64px;min-width:64px}
  .eingeklappt .nur-offen{display:none}
  .katalog-kopf{display:flex;align-items:center;justify-content:space-between;padding:0 4px 8px;border-bottom:1px solid var(--linie)}
  .katalog-kopf strong{font-size:12px;text-transform:uppercase;letter-spacing:.08em}
  .toggle{border:0;background:var(--papier);border-radius:8px;font:inherit;font-weight:700;font-size:12px;
    padding:4px 8px;cursor:pointer;color:var(--tinte)}
  .toggle:hover{background:var(--sand)}
  .klist h2{font-size:12px;margin:12px 4px 6px;display:flex;justify-content:space-between;align-items:center}
  .klist h2 .n{font-size:10px;color:var(--muted);font-weight:700}
  .agent,.aufgabe{display:flex;align-items:center;gap:8px;padding:8px;border-radius:8px;font-size:12px}
  .agent:hover,.aufgabe:hover{background:var(--papier)}
  .punkt{width:8px;height:8px;border-radius:50%;flex:none}
  .gruen-p{background:var(--moos)} .gelb-p{background:#C9A900} .rot-p{background:var(--rot)}
  .watchdog{margin-top:auto;background:var(--papier);border-radius:10px;padding:8px;font-size:10px;
    display:flex;justify-content:space-between;align-items:center;color:var(--muted);font-weight:700}
  .watchdog .ok{color:var(--moos-dunkel);display:flex;align-items:center;gap:6px}
  .puls{width:8px;height:8px;border-radius:50%;background:var(--moos);animation:puls 2s infinite}
  @keyframes puls{0%,100%{opacity:1}50%{opacity:.35}}
  .inhalt{flex:1;min-width:0;display:flex;flex-direction:column;gap:16px;overflow:hidden}
  .karte{background:var(--karte);border-radius:var(--radius);padding:16px;min-width:0}
  .zone1-kopf{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
  .zone1-kopf h2{margin:0;font-size:14px}
  .zone1-kopf p{margin:2px 0 0;font-size:11px;color:var(--muted)}
  .gate{border-top:1px solid var(--linie);padding:12px 0;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
  .gate:last-child{border-bottom:1px solid var(--linie)}
  .gate-info{flex:1;min-width:200px}
  .gate-info strong{display:block;font-size:13px}
  .gate-info span{font-size:11px;color:var(--muted)}
  .wartezeit{font-size:11px;font-weight:800;color:#8E3A33;background:var(--rot-bg);border-radius:999px;padding:3px 10px;white-space:nowrap}
  .wartezeit.ok{color:var(--moos-dunkel);background:var(--gruen)}
  .gate-btn{font:inherit;font-size:12px;font-weight:700;border-radius:8px;padding:8px 16px;cursor:pointer;border:0}
  .gate-btn.frei{background:var(--moos);color:#fff}
  .gate-btn.frei:hover{background:var(--moos-dunkel)}
  .gate-btn.stop{background:transparent;color:var(--rot);box-shadow:inset 0 0 0 1px var(--rot)}
  .gate-btn.stop:hover{background:var(--rot-bg)}
  .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:16px}
  .kpi{background:var(--karte);border-radius:var(--radius);height:72px;padding:8px 16px;
    display:flex;flex-direction:column;justify-content:center;cursor:pointer;text-align:left;font:inherit;color:inherit;width:100%;border:0}
  .kpi:hover{box-shadow:inset 0 0 0 2px var(--moos)}
  .kpi .l{font-size:11px;color:var(--muted);font-weight:600}
  .kpi .w{font-size:16px;font-weight:800;display:flex;justify-content:space-between;align-items:baseline;gap:8px}
  .kpi .w small{font-size:10px;color:var(--muted);font-weight:600}
  .balken{height:4px;background:var(--mulde);border-radius:999px;margin-top:6px;overflow:hidden}
  .balken i{display:block;height:100%;background:var(--moos);border-radius:999px}
  .mulde{background:var(--mulde);border-radius:var(--radius);padding:12px 16px;box-shadow:inset 0 2px 6px rgba(0,0,0,.08)}
  .process{display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;font-size:12px}
  .process .lbl{font-size:10px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:800}
  .process strong{font-size:12px}
  .token{background:var(--karte);border-radius:var(--radius);padding:12px 16px}
  .token-kopf{display:flex;justify-content:space-between;font-size:12px;margin-bottom:8px}
  .token-kopf strong{font-size:12px}
  .token-kopf span{color:var(--muted);font-size:11px}
  .band{width:100%;height:48px;display:block}
  .grid12{display:grid;grid-template-columns:repeat(12,1fr);gap:16px}
  .kanban{grid-column:span 8;background:var(--karte);border-radius:var(--radius);padding:16px}
  .audit{grid-column:span 4;background:var(--karte);border-radius:var(--radius);padding:16px;display:flex;flex-direction:column;min-height:280px}
  .kanban h2,.audit h2{margin:0 0 2px;font-size:13px}
  .sub{font-size:11px;color:var(--muted);margin:0 0 12px}
  .spalten{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;min-width:0}
  .spalte{border-radius:10px;padding:8px;min-height:150px;min-width:0}
  .spalte h3{margin:0 0 8px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;
    display:flex;justify-content:space-between;align-items:center;border-radius:6px;padding:4px 8px}
  .spalte h3 .c{background:#fff;border-radius:999px;padding:0 8px;font-size:10px}
  .s-todo{background:rgba(243,232,222,.35)} .s-todo h3{background:#F3E8DE;color:#6B5D4F}
  .s-prog{background:rgba(238,214,91,.16)} .s-prog h3{background:var(--gelb);color:var(--gelb-text)}
  .s-rev{background:rgba(124,169,130,.16)} .s-rev h3{background:#7CA982;color:#1F3325}
  .s-block{background:rgba(193,92,83,.10)} .s-block h3{background:var(--rot);color:#fff}
  .s-done{background:rgba(74,109,136,.10)} .s-done h3{background:var(--petrol);color:#fff}
  .mini{background:var(--papier);border-radius:8px;padding:8px;font-size:11px;box-shadow:inset 0 0 0 1px var(--linie)}
  .mini strong{display:block;font-size:11px}
  .mini span{color:var(--muted);font-size:10px}
  .feed{background:var(--mulde);border-radius:10px;box-shadow:inset 0 2px 6px rgba(0,0,0,.08);
    padding:8px;font-family:${MONO};font-size:11px;
    flex:1;overflow:auto;display:flex;flex-direction:column;gap:4px;min-height:200px}
  .feed div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .feed .ok{color:var(--moos-dunkel)} .feed .warn{color:#6B5500} .feed .err{color:#8E3A33}
  .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);background:var(--tinte);color:#fff;
    font-size:13px;font-weight:600;border-radius:10px;padding:10px 20px;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;z-index:50}
  .toast.zeigen{opacity:1;transform:translateX(-50%) translateY(0)}
  .hinweis{font-size:11px;color:var(--muted);padding:0 24px 24px;max-width:1440px;margin:0 auto}
  @media (max-width:1000px){.kpis{grid-template-columns:repeat(2,1fr)}.kanban{grid-column:span 12}.audit{grid-column:span 12}.process{grid-template-columns:1fr}}
`;

interface Gate {
  id: string;
  titel: string;
  info: string;
  wartezeit: string;
  ok?: boolean;
}

const GATES: Gate[] = [
  {
    id: "G-1042",
    titel: "Preisliste PRO freigeben",
    info: 'Gate G-1042 · angefragt Demo-Team · blockiert Task „Angebot Q1"',
    wartezeit: "wartet 42 Min.",
  },
  {
    id: "G-1043",
    titel: "Board-Export veröffentlichen",
    info: "Gate G-1043 · angefragt Demo-Team · keine Blockade",
    wartezeit: "wartet 6 Min.",
    ok: true,
  },
];

const KPIS = [
  { l: "Flottenlast (Demo)", w: "4 / 51 aktiv", s: "51 Profile", balken: 8,
    detail: ["Flottenlast", "Demo: 4 von 51 Profilen aktiv. Detailansicht Platzhalter — keine Live-Daten."] },
  { l: "Durchsatz TPM (Demo)", w: "12,4k/m", s: "Limit 2M", balken: 22,
    detail: ["Durchsatz (TPM)", "Demo: 12,4k Tokens/Min., Limit 2M. Detailansicht Platzhalter."] },
  { l: "Kosten (Demo)", w: "$1,24", s: "Limit $5,00", balken: 25,
    detail: ["Kostenwächter", "Demo: $1,24 von $5,00 Tageslimit. Detailansicht Platzhalter."] },
  { l: "Stabilität (Demo)", w: "0,8 % Fehler", s: "99,2 % nominal", balken: 99,
    detail: ["Stabilität", "Demo: 0,8 % Fehlerquote, 99,2 % nominal. Detailansicht Platzhalter."] },
];

const SPALTEN = [
  { cls: "s-todo", titel: "To-Do", n: 3, karte: "Changelog schreiben", meta: "Demo · Fällig Fr" },
  { cls: "s-prog", titel: "In Arbeit", n: 2, karte: "Board-Export bauen", meta: "Demo · Builder" },
  { cls: "s-rev", titel: "Review", n: 1, karte: "Preisliste prüfen", meta: "Demo · wartet auf Gate" },
  { cls: "s-block", titel: "Blockiert", n: 1, karte: "Zugang fehlt", meta: "Demo · Eskalation" },
  { cls: "s-done", titel: "Fertig", n: 5, karte: "Audit-Export", meta: "Demo · abgeschlossen" },
];

const FEED = [
  { cls: "ok", t: "20261204-0931 Gate G-1042 angefragt (Demo)" },
  { cls: "", t: "20261204-0936 Builder startete Board-Export (Demo)" },
  { cls: "warn", t: "20261204-0941 Kontext 18k/128k, Puffer 110k (Demo)" },
  { cls: "err", t: "20261204-0944 Zugang fehlt, Task blockiert (Demo)" },
  { cls: "ok", t: "20261204-0948 Watchdog nominal, 30-s-Puls (Demo)" },
  { cls: "", t: "20261204-0952 TPM 12,4k/m, Kosten $1,24 (Demo)" },
  { cls: "ok", t: "20261204-0955 Reviewer übernahm Preisliste (Demo)" },
  { cls: "", t: "20261204-0958 Sync manuell bestätigt (Demo)" },
];

type KpiRow = { l: string; w: string; s: string; balken: number; detail: string[] };
type GateRow = { id: string; titel: string; info: string; wartezeit: string; ok?: boolean };
type FeedRow = { cls: string; t: string };
type SpalteRow = { cls: string; titel: string; n: number; karte: string; meta: string };

export function DashboardView() {
  const [kpis, setKpis] = useState<KpiRow[]>(KPIS as unknown as KpiRow[]);
  const [gates, setGates] = useState<GateRow[]>(GATES as unknown as GateRow[]);
  const [feed, setFeed] = useState<FeedRow[]>(FEED as unknown as FeedRow[]);
  const [spalten, setSpalten] = useState<SpalteRow[]>(SPALTEN as unknown as SpalteRow[]);
  const [live, setLive] = useState(false);
  const [agenten, setAgenten] = useState<{ name: string; cls: string }[]>([]);
  const [aufgaben, setAufgaben] = useState<{ name: string; cls: string }[]>([]);
  const [watchdog, setWatchdog] = useState("");
  const healthOk = !/keine Antwort/.test(watchdog);
  const [sys, setSys] = useState({ daemon: "", slots: "", tokens: "", puffer: "", tpm: "", peak: "" });

  useEffect(() => {
    let alive = true;
    // Einzel-Timeout pro Endpunkt: /api/system/health kann >8 s brauchen und
    // blockierte vorher das gesamte Promise.all (Dashboard blieb auf Demo-Werten).
    const j = (url: string) => {
      const ctl = new AbortController();
      const to = window.setTimeout(() => ctl.abort(), 2500);
      return fetch(url, { headers: { Accept: "application/json" }, signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .finally(() => window.clearTimeout(to));
    };

    const load = async () => {
      const [health, guardian, profiles, approvals, kanban, audit] = await Promise.all([
        j("/api/system/health"),
        j("/api/guardian/stats"),
        j("/api/hermes/profiles"),
        j("/api/operations/approvals/requests"),
        j("/api/operations/kanban/tasks"),
        j("/api/operations/governance/audit-log?limit=8"),
      ]);
      if (!alive) return;

      // --- KPIs aus echten Quellen ---
      const profs: { runtime_status?: string }[] = Array.isArray(profiles) ? profiles : profiles?.profiles || [];
      const aktiv = profs.filter((x) => x.runtime_status === "active" || x.runtime_status === "running").length;
      const gesamt = profs.length || 0;
      const svc = health?.services || {};
      const svcVals = Object.values(svc) as { status?: string }[];
      const up = svcVals.filter((x) => x.status === "up").length;
      const all = Object.keys(svc).length || 1;
      const stabil = Math.round((up / all) * 1000) / 10;
      const tokens = Number(guardian?.grand_total_tokens || 0);
      const cost = Number(guardian?.grand_total_cost || 0);

      setKpis([
        { l: "Flottenlast", w: `${aktiv} / ${gesamt} aktiv`, s: `${gesamt} Profile`, balken: gesamt ? Math.round((aktiv / gesamt) * 100) : 0,
          detail: ["Flottenlast", `Live: ${aktiv} von ${gesamt} Profilen aktiv.`] },
        { l: "Durchsatz", w: `${(tokens / 1000).toFixed(1)}k`, s: "Tokens gesamt", balken: Math.min(100, Math.round(tokens / 20000)),
          detail: ["Durchsatz", `Live: ${tokens.toLocaleString("de-DE")} Tokens laut Guardian.`] },
        { l: "Kosten", w: `${cost.toFixed(2)} €`, s: "Guardian", balken: Math.min(100, Math.round(cost * 10)),
          detail: ["Kostenwächter", `Live: ${cost.toFixed(2)} € Gesamtkosten laut Guardian.`] },
        { l: "Stabilität", w: `${stabil} % nominal`, s: `${up}/${all} Dienste`, balken: Math.round(stabil),
          detail: ["Stabilität", `Live: ${up} von ${all} Diensten melden "up" (${Object.keys(svc).join(", ")}).`] },
      ]);

      // --- Gates aus echten Freigaben ---
      const reqs: { id?: string; title?: string; reason?: string; created_at?: string; age_minutes?: number }[] =
        approvals?.requests || [];
      if (reqs.length) {
        setGates(reqs.slice(0, 5).map((r) => ({
          id: String(r.id || "?"),
          titel: r.title || "Freigabe",
          info: r.reason || `Anfrage ${r.id}`,
          wartezeit: r.age_minutes != null ? `wartet ${r.age_minutes} Min.` : "",
          ok: (r.age_minutes ?? 0) < 15,
        })));
      } else {
        setGates([{ id: "-", titel: "Keine offenen Freigaben", info: "Alle HITL-Gates sind entschieden.", wartezeit: "", ok: true }]);
      }

      // --- Kanban-Vorschau ---
      const cols = kanban?.columns || {};
      const map: { key: string; cls: string; titel: string }[] = [
        { key: "todo", cls: "s-todo", titel: "To-Do" },
        { key: "in_progress", cls: "s-prog", titel: "In Arbeit" },
        { key: "review", cls: "s-rev", titel: "Review" },
        { key: "blocked", cls: "s-block", titel: "Blockiert" },
        { key: "done", cls: "s-done", titel: "Fertig" },
      ];
      setSpalten(map.map((m) => {
        const list: { title?: string; agent_name?: string; assignee_name?: string }[] = cols[m.key] || [];
        const first = list[0];
        return { cls: m.cls, titel: m.titel, n: list.length, karte: first?.title || "—", meta: first?.agent_name || first?.assignee_name || "" };
      }));

      // --- Audit-Feed ---
      const entries: { timestamp?: string; action?: string; category?: string; agent_id?: string }[] = audit?.entries || [];
      if (entries.length) {
        setFeed(entries.slice(0, 8).map((e) => {
          const ts = (e.timestamp || "").replace(/[-:TZ]/g, "").slice(0, 13).replace(/^(\d{8})(\d{4})/, "$1-$2");
          const cls = e.category === "security" ? "err" : e.action?.includes("fail") ? "warn" : "ok";
          return { cls, t: `${ts} ${e.agent_id || "system"} · ${e.action || e.category || ""}` };
        }));
      }
      // --- Aktive Agenten (aus den Profilen) ---
      const mitStatus = profs as { id?: string; name?: string; runtime_status?: string }[];
      const aktive = mitStatus.filter((x) => x.runtime_status === "active" || x.runtime_status === "running");
      const quelle = (aktive.length ? aktive : mitStatus).slice(0, 4);
      setAgenten(quelle.map((x, i) => ({
        name: x.name || x.id || "Profil",
        cls: i === 0 ? "gruen-p" : i === 1 ? "gruen-p" : i === 2 ? "gelb-p" : "rot-p",
      })));

      // --- Aktive Aufgaben (aus Kanban, nicht erledigte zuerst) ---
      const offen = ["in_progress", "review", "blocked", "todo"]
        .flatMap((k) => (cols[k] || []) as { title?: string; status?: string }[]);
      const fertig = (cols.done || []) as { title?: string }[];
      setAufgaben([...offen, ...fertig].slice(0, 3).map((t, i) => ({
        name: t.title || "Aufgabe",
        cls: i === 0 ? "gelb-p" : i === 1 ? "gruen-p" : "rot-p",
      })));

      // --- Watchdog-Zeile aus der Dienstprüfung ---
      setWatchdog(health ? `${up}/${all} Dienste erreichbar` : "keine Antwort (< 2,5 s)");

      // --- Prozessleiste + Token-Band ---
      const laufend = (cols.in_progress || []).length;
      setSys({
        daemon: health ? `● Daemon ${health.status === "healthy" ? "nominal" : health.status}` : "● Daemon unbekannt",
        slots: `${laufend} / 10 belegt`,
        tokens: `${(tokens / 1000).toFixed(1)}k / ${Number(guardian?.context_limit || 0).toLocaleString("de-DE") || "—"}`,
        puffer: guardian?.context_limit ? "Limit gemeldet" : "Limit nicht gemeldet",
        tpm: tokens ? `Ø ${(tokens / Math.max(1, guardian?.grand_total_calls || 1) / 1000).toFixed(1)}k/Aufruf` : "keine Tokens erfasst",
        peak: guardian?.last_activity_str || "",
      });

      setLive(true);
    };

    load();
    const iv = window.setInterval(load, 15000);
    return () => { alive = false; window.clearInterval(iv); };
  }, []);

  const [eingeklappt, setEingeklappt] = useState(false);
  const [toast, setToast] = useState("");
  const [detail, setDetail] = useState<string[] | null>(null);

  const zeigen = (txt: string) => {
    setToast(txt);
    window.setTimeout(() => setToast(""), 2600);
  };

  return (
    <div id="view-mission-control" className={eingeklappt ? "eingeklappt" : ""}>
      <style>{"@scope (#view-mission-control) {" + css + "}"}</style>

      <header className="top">
        <div className="titleblock">
          <h1>
            Mission Control {live ? null : <span className="demo-chip">Demo</span>}
          </h1>
          <p>Echtzeit-Telemetrie, Flottenlast &amp; HITL-Freigaben · Werte live aus der API</p>
        </div>
        <nav className="icon-group" aria-label="Ansichten und Aktionen">
          <div className="seg" role="group" aria-label="Ansicht wechseln">
            <button type="button" aria-pressed="true" title="Cockpit-Ansicht">Cockpit</button>
            <button type="button" aria-pressed="false" title="Kanban-Ansicht">Kanban</button>
            <button type="button" aria-pressed="false" title="Audit-Ansicht">Audit</button>
          </div>
          <button className="iconbtn" id="btn-sync" type="button" title="Inhalte aktualisieren (Sync, Demo)" onClick={() => zeigen("Sync bestätigt (Demo, keine Live-Daten)")}>
            ⟳<span className="sr">Sync</span>
          </button>
          <button className="iconbtn" id="btn-hilfe" type="button" title="Hilfe (Demo)" onClick={() => zeigen("Hilfe: Freigaben zuerst, KPIs danach (Demo)")}>
            ?<span className="sr">Hilfe</span>
          </button>
          <button className="iconbtn" id="btn-settings" type="button" title="Einstellungen (Demo)" onClick={() => zeigen("Einstellungen sind in der Kopie deaktiviert (Demo)")}>
            ⚙<span className="sr">Einstellungen</span>
          </button>
        </nav>
      </header>

      <div className="shell-inner">
        <aside className="katalog" aria-label="Katalog">
          <div className="katalog-kopf">
            <strong className="nur-offen">Katalog</strong>
            <button
              className="toggle"
              id="btn-katalog"
              type="button"
              title="Katalog ein- oder ausklappen (215 ↔ 64 px)"
              aria-expanded={!eingeklappt}
              onClick={() => {
                const next = !eingeklappt;
                setEingeklappt(next);
                zeigen(next ? "Katalog eingeklappt: 64 px (Demo)" : "Katalog ausgeklappt: 215 px (Demo)");
              }}
            >
              {eingeklappt ? "▶" : "◀"}
            </button>
          </div>
          <div className="klist nur-offen">
            <h2>Aktive Agenten <span className="n">{live ? `${agenten.length} aktiv` : "Demo · 4"}</span></h2>
            {agenten.map((a, i) => (
              <div className="agent" key={`ag-${i}`}><span className={`punkt ${a.cls}`} /> {a.name}</div>
            ))}
            {!agenten.length && <div className="agent muted"><span className="punkt gelb-p" /> keine aktiven Profile</div>}
            <h2>Aktive Aufgaben <span className="n">{live ? `${aufgaben.length} offen` : "Demo · 3"}</span></h2>
            {aufgaben.map((a, i) => (
              <div className="aufgabe" key={`au-${i}`}><span className={`punkt ${a.cls}`} /> {a.name}</div>
            ))}
            {!aufgaben.length && <div className="aufgabe muted"><span className="punkt gelb-p" /> keine offenen Aufgaben</div>}
          </div>
          <div className="watchdog nur-offen">
            <span>Watchdog</span>
            <span className={healthOk ? "ok" : "warn"}><span className="puls" />{live ? watchdog : "Nominal (30 s · Demo)"}</span>
          </div>
        </aside>

        <main className="inhalt">
          <section className="karte" id="zone-freigaben" aria-label="Freigaben und Blockaden">
            <div className="zone1-kopf">
              <div>
                <h2>Freigaben &amp; Blockaden {live ? null : <span className="demo-chip">Demo</span>}</h2>
                <p>{live ? "Offene HITL-Freigaben, direkt aus der API" : "Demo-Werte"}</p>
              </div>
            </div>
            {gates.map((g) => (
              <div className="gate" key={g.id}>
                <div className="gate-info">
                  <strong>{g.titel}</strong>
                  <span>{g.info}</span>
                </div>
                <span className={g.ok ? "wartezeit ok" : "wartezeit"}>{g.wartezeit}</span>
                <button className="gate-btn frei" type="button" onClick={() => zeigen("Gate " + g.id + " freigegeben (Demo)")}>
                  Freigeben
                </button>
                <button className="gate-btn stop" type="button" onClick={() => zeigen("Gate " + g.id + " abgelehnt (Demo)")}>
                  Ablehnen
                </button>
              </div>
            ))}
          </section>

          <div className="kpis" role="list" aria-label="Kennzahlen (Demo)">
            {kpis.map((k) => (
              <button className="kpi" type="button" role="listitem" key={k.l} onClick={() => setDetail(k.detail)}>
                <span className="l">{k.l}</span>
                <span className="w">{k.w} <small>{k.s}</small></span>
                <span className="balken"><i style={{ width: k.balken + "%" }} /></span>
              </button>
            ))}
          </div>

          <div className="mulde" aria-label="Aktiver Prozess (Demo)">
            <div className="process">
              <div>
                <div className="lbl">Process Heartbeat</div>
                <strong>{live ? sys.daemon : "● Daemon nominal (Demo)"}</strong>
                <br />
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Watchdog 120 s · Auto-Recovery</span>
              </div>
              <div>
                <div className="lbl">Tool Concurrency</div>
                <strong>{live ? sys.slots : "2 / 10 belegt (Demo)"}</strong>
                <br />
                <span style={{ fontSize: 11, color: "var(--muted)" }}>Suche 0/5 · Code 1/2 · Notizen 1/3</span>
              </div>
              <div>
                <div className="lbl">Max. Kontext-Druck</div>
                <strong>{live ? sys.tokens : "18k / 128k (Demo)"}</strong>
                <br />
                <span style={{ fontSize: 11, color: "var(--muted)" }}>{live ? sys.puffer : "110k Puffer · Modell Demo-Flash"}</span>
              </div>
            </div>
          </div>

          <div className="token" aria-label="Token-Aktivität (Demo)">
            <div className="token-kopf">
              <strong>{live ? "Token-Aktivität (Guardian)" : "Token-Aktivität, 15 Min. (Demo)"}</strong>
              <span>{live ? [sys.tpm, sys.peak].filter(Boolean).join(" · ") : "Ø 3,1k/m · Peak 8,4k/m (Demo)"}</span>
            </div>
            <svg className="band" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true">
              <path
                d="M0,40 L25,36 L50,38 L75,28 L100,30 L125,20 L150,24 L175,14 L200,18 L225,10 L250,16 L275,8 L300,12 L300,48 L0,48 Z"
                fill="#5F7A5E"
                opacity=".18"
              />
              <path
                d="M0,40 L25,36 L50,38 L75,28 L100,30 L125,20 L150,24 L175,14 L200,18 L225,10 L250,16 L275,8 L300,12"
                fill="none"
                stroke="#3E5340"
                strokeWidth={2}
                strokeLinecap="round"
              />
            </svg>
          </div>

          <div className="grid12">
            <div className="kanban" id="zone-kanban">
              <h2>Workflow-Vorschau {live ? null : <span className="demo-chip">Demo</span>}</h2>
              <p className="sub">HITL-Freigabe · je Spalte eine Beispielkarte · Naturtöne wie im Alten</p>
              <div className="spalten">
                {spalten.map((s) => (
                  <div className={"spalte " + s.cls} key={s.cls}>
                    <h3>{s.titel} <span className="c">{s.n}</span></h3>
                    <div className="mini"><strong>{s.karte}</strong><span>{s.meta}</span></div>
                  </div>
                ))}
              </div>
            </div>
            <div className="audit" id="zone-audit">
              <h2>Live-Audit {live ? null : <span className="demo-chip">Demo</span>}</h2>
              <p className="sub">Stream · jede Zeile mit YYYYMMDD-Präfix</p>
              <div className="feed" aria-label="Audit-Feed (Demo)">
                {feed.map((f) => (
                  <div className={f.cls} key={f.t}>{f.t}</div>
                ))}
              </div>
            </div>
          </div>
        </main>
      </div>

      <footer className="hinweis">
        Kopie als Best-Practice-Umbau des alten Designs (static/index.html, View #view-mission-control). Alle
        Zahlen, Gates und Feed-Zeilen sind Demo-Werte. Originale unter static/ und ui/src wurden nicht verändert.
      </footer>

      <div id="toast" className={toast ? "toast zeigen" : "toast"} role="status" aria-live="polite">
        {toast}
      </div>

      {detail ? (
        <div
          onClick={() => setDetail(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.45)", zIndex: 60, display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ border: 0, borderRadius: 16, padding: 24, maxWidth: 420, background: "#fff", color: "#09090B", boxShadow: "0 20px 40px rgba(0,0,0,.25)" }}
          >
            <h3 style={{ margin: "0 0 8px" }}>{detail[0]}</h3>
            <p style={{ fontSize: 13, color: "#63636B" }}>{detail[1]}</p>
            <button
              type="button"
              onClick={() => setDetail(null)}
              style={{ font: "inherit", fontWeight: 700, background: "#18181B", color: "#fff", border: 0, borderRadius: 8, padding: "8px 16px", cursor: "pointer" }}
            >
              Schließen
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
