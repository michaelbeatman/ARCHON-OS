/* Mission Control Dashboard — echte Komponente (P5a, 14.12.2026).
 *
 * Ersetzt die Demo-Kopie (DashboardView-Capture mit Demo-Gates/-Toasts).
 * Layout/CSS der Vorlage (docs/dashboard-studien) bleiben, alle Daten und
 * Aktionen sind live:
 *   GET  /api/system/health, /api/guardian/stats, /api/hermes/profiles,
 *        /api/operations/approvals/requests, /api/operations/kanban/tasks,
 *        /api/operations/governance/audit-log?limit=8,
 *        /api/mission-control/state (sparkline_data) — je 2,5s-Timeout
 *   POST /api/operations/approvals/requests/{id}/approve {approver_id}
 *   POST /api/operations/approvals/requests/{id}/reject  {rejected_by, reason}
 * Polling 15s wie in der Vorlage; Segmente Cockpit/Kanban/Audit filtern
 * die Zonen echt; Katalog-Aufgaben/Agenten navigieren in die Zielansicht.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { useI18n } from "@/lib/i18n";
import { HumanInteractionTile } from "@/views/foryou/HumanInteractionTile";
import { Button, PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";

const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

const css = `
  :scope{
    --papier:var(--ds-bg-subtle); --karte:var(--ds-bg-surface); --tinte:var(--ds-text-primary); --muted:var(--ds-text-muted);
    --linie:var(--ds-border); --moos:#18181B; --moos-dunkel:#09090B;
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
  .top{height:80px;min-height:80px;max-height:80px;display:flex;align-items:center;justify-content:space-between;
    padding:0 24px;background:var(--karte);border-bottom:1px solid var(--linie)}
  .titleblock h1{margin:0;font-size:24px;font-weight:800;letter-spacing:-.02em}
  .titleblock p{margin:2px 0 0;font-size:11px;color:var(--muted);font-weight:500}
  .live-dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:#2E7D32;margin-left:10px;vertical-align:middle;animation:puls 2s infinite}
  @keyframes puls{0%,100%{opacity:1}50%{opacity:.35}}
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
  .shell-inner{display:flex;gap:16px;padding:16px 24px 24px;max-width:1440px;margin:0 auto;align-items:stretch;width:100%;flex:1;min-height:0}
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
  .agent,.aufgabe{display:flex;align-items:center;gap:8px;padding:8px;border-radius:8px;font-size:12px;cursor:pointer;border:0;background:transparent;font:inherit;color:inherit;text-align:left;width:100%}
  .agent:hover,.aufgabe:hover{background:var(--papier)}
  .punkt{width:8px;height:8px;border-radius:50%;flex:none}
  .gruen-p{background:var(--moos)} .gelb-p{background:#C9A900} .rot-p{background:var(--rot)}
  .watchdog{margin-top:auto;background:var(--papier);border-radius:10px;padding:8px;font-size:10px;
    display:flex;justify-content:space-between;align-items:center;color:var(--muted);font-weight:700}
  .watchdog .ok{color:var(--moos-dunkel);display:flex;align-items:center;gap:6px}
  .puls{width:8px;height:8px;border-radius:50%;background:var(--moos);animation:puls 2s infinite}
  @keyframes puls{0%,100%{opacity:1}50%{opacity:.35}}
  .inhalt{flex:1;min-width:0;min-height:0;display:flex;flex-direction:column;gap:16px}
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
  .gate-btn:disabled{opacity:.55;cursor:wait}
  .gate-reason{flex-basis:100%;display:flex;gap:8px;align-items:center}
  .gate-reason input{flex:1;font:inherit;font-size:12px;border:1px solid var(--linie);border-radius:8px;padding:8px 10px;background:var(--karte);color:var(--tinte)}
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
  .token-kopf{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;font-size:12px;margin-bottom:8px}
  .token-kopf strong{font-size:12px}
  .token-kopf span{color:var(--muted);font-size:11px}
  .token-res{display:inline-flex;align-items:center;gap:8px;font-size:11px;color:var(--muted)}
  .token-res input[type="range"]{width:84px;accent-color:var(--moos);cursor:pointer}
  .token-res b{color:var(--tinte);font-weight:700;min-width:52px}
  .band{width:100%;height:48px;display:block}
  .grid12{display:grid;grid-template-columns:repeat(12,1fr);gap:16px;flex:1;min-height:280px;align-items:stretch}
  .kanban{grid-column:span 8;background:var(--karte);border-radius:var(--radius);padding:16px;display:flex;flex-direction:column}
  .audit{grid-column:span 4;background:var(--karte);border-radius:var(--radius);padding:16px;display:flex;flex-direction:column;min-height:280px}
  .kanban h2,.audit h2{margin:0 0 2px;font-size:13px}
  .sub{font-size:11px;color:var(--muted);margin:0 0 12px}
  .spalten{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:8px;min-width:0;flex:1;align-items:stretch}
  .spalte{border-radius:10px;padding:8px;min-height:150px;min-width:0}
  .spalte h3{margin:0 0 8px;font-size:10px;text-transform:uppercase;letter-spacing:.06em;
    display:flex;justify-content:space-between;align-items:center;border-radius:6px;padding:4px 8px}
  .spalte h3 .c{background:#fff;border-radius:999px;padding:0 8px;font-size:10px}
  .s-todo{background:rgba(243,232,222,.35)} .s-todo h3{background:#F3E8DE;color:#6B5D4F}
  .s-prog{background:rgba(238,214,91,.16)} .s-prog h3{background:var(--gelb);color:var(--gelb-text)}
  .s-rev{background:rgba(124,169,130,.16)} .s-rev h3{background:#7CA982;color:#1F3325}
  .s-block{background:rgba(193,92,83,.10)} .s-block h3{background:var(--rot);color:#fff}
  .s-done{background:rgba(74,109,136,.10)} .s-done h3{background:var(--petrol);color:#fff}
  .mini{background:var(--papier);border-radius:8px;padding:8px;font-size:11px;box-shadow:inset 0 0 0 1px var(--linie);margin-bottom:6px}
  .mini strong{display:block;font-size:11px}
  .mini span{color:var(--muted);font-size:10px}
  .feed{background:var(--mulde);border-radius:10px;box-shadow:inset 0 2px 6px rgba(0,0,0,.08);
    padding:8px;font-family:${MONO};font-size:11px;
    flex:1;overflow:auto;display:flex;flex-direction:column;gap:4px;min-height:200px}
  .feed div{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .feed .ok{color:var(--moos-dunkel)} .feed .warn{color:#6B5500} .feed .err{color:#8E3A33}
  .toast{position:fixed;left:50%;bottom:24px;transform:translateX(-50%) translateY(20px);background:var(--tinte);color:var(--ds-bg-page);
    font-size:13px;font-weight:600;border-radius:10px;padding:10px 20px;opacity:0;pointer-events:none;transition:opacity .2s,transform .2s;z-index:50}
  .toast.zeigen{opacity:1;transform:translateX(-50%) translateY(0)}
  @media (max-width:1000px){.kpis{grid-template-columns:repeat(2,1fr)}.kanban{grid-column:span 12}.audit{grid-column:span 12}.process{grid-template-columns:1fr}}
`;

type Rec = Record<string, unknown>;
const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));
const sNum = (r: Rec, k: string): number => {
  const n = typeof r[k] === "number" ? (r[k] as number) : parseFloat(sStr(r, k));
  return Number.isFinite(n) ? n : 0;
};

interface Gate {
  id: string;
  titel: string;
  info: string;
  wartezeit: string;
  ok: boolean;
}
interface Kpi {
  l: string;
  w: string;
  s: string;
  balken: number;
  detail: [string, string];
}
interface Spalte {
  cls: string;
  titel: string;
  n: number;
  karten: Array<{ title: string; meta: string }>;
}

const SPALTEN_DEFS = [
  { key: "todo", cls: "s-todo", titel: "To-Do" },
  { key: "in_progress", cls: "s-prog", titel: "In Arbeit" },
  { key: "review", cls: "s-rev", titel: "Review" },
  { key: "blocked", cls: "s-block", titel: "Blockiert" },
  { key: "done", cls: "s-done", titel: "Fertig" },
];

function activeActor(): string {
  const w = window as unknown as {
    authManager?: { currentUser?: { username?: string } };
    archonCurrentUser?: { username?: string };
  };
  return w.authManager?.currentUser?.username || w.archonCurrentUser?.username || "admin";
}

function navigate(path: string) {
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function DashboardView() {
  const { t } = useI18n();
  const [live, setLive] = useState(false);
  const [kpis, setKpis] = useState<Kpi[]>([]);
  const [gates, setGates] = useState<Gate[]>([]);
  const [feed, setFeed] = useState<Array<{ cls: string; t: string }>>([]);
  const [spalten, setSpalten] = useState<Spalte[]>([]);
  const [agenten, setAgenten] = useState<Array<{ name: string; cls: string }>>([]);
  const [aufgaben, setAufgaben] = useState<Array<{ name: string; cls: string }>>([]);
  const [watchdog, setWatchdog] = useState("");
  const [spark, setSpark] = useState<number[]>([]);
  const [sparkSessions, setSparkSessions] = useState<Array<{ ts: number; tokens: number }>>([]);
  const [sparkTrend, setSparkTrend] = useState<Array<{ date: string; tokens: number }>>([]);
  const [sparkRes, setSparkRes] = useState<0 | 1 | 2>(0); // 0=10 Min, 1=Stunden, 2=Tage
  const [sparkResManual, setSparkResManual] = useState(false);
  const [sys, setSys] = useState({ daemon: "", slots: "", slotsSub: "", tokens: "", puffer: "", tpm: "", peak: "" });
  const [eingeklappt, setEingeklappt] = useState(false);
  const [toast, setToast] = useState("");
  const [detail, setDetail] = useState<[string, string] | null>(null);
  const [segment, setSegment] = useState<"cockpit" | "kanban" | "audit">("cockpit");
  const [rejectFor, setRejectFor] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [gateBusy, setGateBusy] = useState<string | null>(null);
  const toastTimer = useRef<number>(0);
  const loadRef = useRef<() => Promise<void>>(async () => undefined);

  const zeigen = useCallback((txt: string) => {
    setToast(txt);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2600);
  }, []);

  useEffect(() => {
    let alive = true;
    const j = (url: string) => {
      const ctl = new AbortController();
      const to = window.setTimeout(() => ctl.abort(), 2500);
      return fetch(url, { headers: { Accept: "application/json" }, signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null)
        .finally(() => window.clearTimeout(to));
    };

    const load = async () => {
      const [health, guardian, profiles, approvals, kanban, audit, mcState] = (await Promise.all([
        j("/api/system/health"),
        j("/api/guardian/stats"),
        j("/api/hermes/profiles"),
        j("/api/operations/approvals/requests"),
        j("/api/operations/kanban/tasks"),
        j("/api/operations/governance/audit-log?limit=8"),
        j("/api/mission-control/state"),
      ])) as [Rec | Rec[] | null, Rec | null, Rec | null, Rec | null, Rec | null, Rec | null, Rec | null];
      if (!alive) return;

      const healthRec = asRec(health);
      const profs: Rec[] = Array.isArray(profiles) ? profiles : Array.isArray(asRec(profiles).profiles) ? (asRec(profiles).profiles as Rec[]) : [];
      const aktiv = profs.filter((x) => sStr(x, "runtime_status") === "active" || sStr(x, "runtime_status") === "running").length;
      const gesamt = profs.length;
      const svc = asRec(healthRec.services);
      const svcVals = Object.values(svc) as Rec[];
      const up = svcVals.filter((x) => sStr(x, "status") === "up").length;
      const all = Object.keys(svc).length || 1;
      const stabil = Math.round((up / all) * 1000) / 10;
      const tokens = sNum(asRec(guardian), "grand_total_tokens");
      const cost = sNum(asRec(guardian), "grand_total_cost");

      setKpis([
        {
          l: t("dashboard.kpi_fleet", "Flottenlast"),
          w: t("dashboard.kpi_fleet_value", "{active} / {total} aktiv", { active: aktiv, total: gesamt }),
          s: t("dashboard.kpi_fleet_sub", "{total} Profile", { total: gesamt }),
          balken: gesamt ? Math.round((aktiv / gesamt) * 100) : 0,
          detail: [t("dashboard.kpi_fleet", "Flottenlast"), t("dashboard.kpi_fleet_detail", "Live: {active} von {total} Profilen aktiv.", { active: aktiv, total: gesamt })],
        },
        {
          l: t("dashboard.kpi_tpm", "Durchsatz"),
          w: `${(tokens / 1000).toFixed(1)}k`,
          s: t("dashboard.kpi_tpm_sub", "Tokens gesamt"),
          balken: Math.min(100, Math.round(tokens / 20000)),
          detail: [t("dashboard.kpi_tpm", "Durchsatz"), t("dashboard.kpi_tpm_detail", "Live: {tokens} Tokens laut Guardian.", { tokens: tokens.toLocaleString("de-DE") })],
        },
        {
          l: t("dashboard.kpi_cost", "Kosten"),
          w: `${cost.toFixed(2)} €`,
          s: "Guardian",
          balken: Math.min(100, Math.round(cost * 10)),
          detail: [t("dashboard.kpi_cost", "Kostenwächter"), t("dashboard.kpi_cost_detail", "Live: {cost} € Gesamtkosten laut Guardian.", { cost: cost.toFixed(2) })],
        },
        {
          l: t("dashboard.kpi_stability", "Stabilität"),
          w: t("dashboard.kpi_stability_value", "{pct} % nominal", { pct: stabil }),
          s: t("dashboard.kpi_stability_sub", "{up}/{all} Dienste", { up, all }),
          balken: Math.round(stabil),
          detail: [
            t("dashboard.kpi_stability", "Stabilität"),
            t("dashboard.kpi_stability_detail", "Live: {up} von {all} Diensten melden \"up\" ({names}).", { up, all, names: Object.keys(svc).join(", ") }),
          ],
        },
      ]);

      const reqs: Rec[] = Array.isArray(asRec(approvals).requests) ? (asRec(approvals).requests as Rec[]) : [];
      const pending = reqs.filter((r) => ["pending", "first_approved", "escalated"].includes(sStr(r, "status")));
      setGates(
        pending.length
          ? pending.slice(0, 5).map((r) => ({
              id: sStr(r, "id") || "?",
              titel: sStr(r, "title") || t("dashboard.gate_fallback", "Freigabe"),
              info: sStr(r, "reason") || `${t("dashboard.request_label", "Anfrage")} ${sStr(r, "id")}`,
              wartezeit: r.age_minutes != null ? t("dashboard.waiting_minutes", "wartet {m} Min.", { m: sStr(r, "age_minutes") }) : "",
              ok: sNum(r, "age_minutes") < 15,
            }))
          : [
              {
                id: "-",
                titel: t("dashboard.gates_empty", "Keine offenen Freigaben"),
                info: t("dashboard.gates_empty_hint", "Alle HITL-Gates sind entschieden."),
                wartezeit: "",
                ok: true,
              },
            ],
      );

      const cols = asRec(asRec(kanban).columns);
      setSpalten(
        SPALTEN_DEFS.map((m) => {
          const list: Rec[] = Array.isArray(cols[m.key]) ? (cols[m.key] as Rec[]) : [];
          return {
            cls: m.cls,
            titel: m.titel,
            n: list.length,
            karten: list.slice(0, 3).map((c) => ({
              title: sStr(c, "title") || "—",
              meta: sStr(c, "agent_name") || sStr(c, "assignee_name") || sStr(c, "status"),
            })),
          };
        }),
      );

      const entries: Rec[] = Array.isArray(asRec(audit).entries) ? (asRec(audit).entries as Rec[]) : [];
      if (entries.length) {
        setFeed(
          entries.slice(0, 8).map((e) => {
            const ts = (sStr(e, "timestamp") || "").replace(/[-:TZ]/g, "").slice(0, 13).replace(/^(\d{8})(\d{4})/, "$1-$2");
            const cls = sStr(e, "category") === "security" ? "err" : sStr(e, "action").includes("fail") ? "warn" : "ok";
            return { cls, t: `${ts} ${sStr(e, "agent_id") || "system"} · ${sStr(e, "action") || sStr(e, "category")}` };
          }),
        );
      }

      const aktive = profs.filter((x) => sStr(x, "runtime_status") === "active" || sStr(x, "runtime_status") === "running");
      const quelle = (aktive.length ? aktive : profs).slice(0, 4);
      setAgenten(quelle.map((x, i) => ({ name: sStr(x, "name") || sStr(x, "id") || "Profil", cls: i < 2 ? "gruen-p" : i === 2 ? "gelb-p" : "rot-p" })));

      const offen = ["in_progress", "review", "blocked", "todo"].flatMap((k) => (Array.isArray(cols[k]) ? (cols[k] as Rec[]) : []));
      const fertig = Array.isArray(cols.done) ? (cols.done as Rec[]) : [];
      setAufgaben([...offen, ...fertig].slice(0, 3).map((tk, i) => ({ name: sStr(tk, "title") || "Aufgabe", cls: i === 0 ? "gelb-p" : i === 1 ? "gruen-p" : "rot-p" })));

      setWatchdog(health ? t("dashboard.watchdog_up", "{up}/{all} Dienste erreichbar", { up, all }) : t("dashboard.watchdog_none", "keine Antwort (< 2,5 s)"));
      const healthOk = !!health;

      const laufend = (Array.isArray(cols.in_progress) ? (cols.in_progress as Rec[]) : []).length;
      const g = asRec(guardian);
      setSys({
        daemon: health ? `● Daemon ${sStr(healthRec, "status") === "healthy" ? t("dashboard.daemon_nominal", "nominal") : sStr(healthRec, "status") || "?"}` : `● ${t("dashboard.daemon_unknown", "Daemon unbekannt")}`,
        slots: t("dashboard.slots_value", "{n} / 10 belegt", { n: laufend }),
        slotsSub: t("dashboard.slots_sub", "laufende Tasks aus Kanban (in_progress)"),
        tokens: `${(tokens / 1000).toFixed(1)}k / ${sNum(g, "context_limit") ? sNum(g, "context_limit").toLocaleString("de-DE") : "—"}`,
        puffer: sNum(g, "context_limit") ? t("dashboard.buffer_limit_reported", "Limit gemeldet") : t("dashboard.buffer_not_reported", "Limit nicht gemeldet"),
        tpm: tokens ? `Ø ${(tokens / Math.max(1, sNum(g, "grand_total_calls") || 1) / 1000).toFixed(1)}k/${t("dashboard.per_call", "Aufruf")}` : t("dashboard.no_tokens", "keine Tokens erfasst"),
        peak: sStr(g, "last_activity_str"),
      });
      void healthOk;

      const mcRec = asRec(mcState);
      const mcTel = asRec(mcRec.telemetry);
      const sparkRaw = mcTel.sparkline_data ?? mcRec.sparkline_data;
      setSpark(Array.isArray(sparkRaw) ? sparkRaw.map((v) => (typeof v === "number" ? v : parseFloat(String(v)) || 0)) : []);

      const gSessions: Rec[] = Array.isArray(g.sessions) ? (g.sessions as Rec[]) : [];
      const parsedSess = gSessions
        .map((s) => ({ ts: sNum(s, "last_seen_ts"), tokens: sNum(s, "total_tokens") }))
        .filter((s) => s.ts > 0 && s.tokens > 0);
      setSparkSessions(parsedSess);
      const gTrend: Rec[] = Array.isArray(g.trend) ? (g.trend as Rec[]) : [];
      setSparkTrend(gTrend.map((pt) => ({ date: sStr(pt, "date"), tokens: sNum(pt, "tokens") })));

      if (!sparkResManual) {
        const nowSec = Date.now() / 1000;
        const has2h = parsedSess.some((s) => s.ts >= nowSec - 7200);
        const has24h = parsedSess.some((s) => s.ts >= nowSec - 86400);
        if (!has2h && has24h) setSparkRes(1);
        else if (!has2h && !has24h && gTrend.length > 0) setSparkRes(2);
      }
      setLive(true);
    };

    loadRef.current = load;
    void load();
    const iv = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 45000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [t]);

  const healthOk = !/keine Antwort/.test(watchdog);

  const decideGate = async (id: string, decision: "approve" | "reject") => {
    if (decision === "reject" && !rejectReason.trim()) {
      zeigen(t("dashboard.reject_reason_required", "Bitte eine Begründung für die Ablehnung eingeben."));
      return;
    }
    setGateBusy(id);
    try {
      const body = decision === "approve" ? { approver_id: activeActor() } : { rejected_by: activeActor(), reason: rejectReason.trim() };
      const r = await fetch(`/api/operations/approvals/requests/${encodeURIComponent(id)}/${decision}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      zeigen(
        decision === "approve"
          ? t("dashboard.gate_approved", "Gate {id} freigegeben", { id })
          : t("dashboard.gate_rejected", "Gate {id} abgelehnt", { id }),
      );
      setRejectFor(null);
      setRejectReason("");
      await loadRef.current();
    } catch (err) {
      zeigen(`${t("dashboard.gate_failed", "Freigabe fehlgeschlagen")}: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setGateBusy(null);
    }
  };

  const sparkSeries = (() => {
    const nowSec = Date.now() / 1000;
    if (sparkRes === 0) {
      // 12 x 10-Minuten-Buckets (letzte 2 Stunden) in kTokens
      const buckets = new Array<number>(12).fill(0);
      for (const s of sparkSessions) {
        const age = nowSec - s.ts;
        if (age >= 0 && age < 7200) {
          const idx = 11 - Math.min(11, Math.floor(age / 600));
          buckets[idx] = (buckets[idx] ?? 0) + s.tokens / 1000;
        }
      }
      return buckets.some((v) => v > 0) ? buckets : spark;
    }
    if (sparkRes === 1) {
      // 24 x 1-Stunden-Buckets (letzte 24 Stunden) in kTokens
      const buckets = new Array<number>(24).fill(0);
      for (const s of sparkSessions) {
        const age = nowSec - s.ts;
        if (age >= 0 && age < 86400) {
          const idx = 23 - Math.min(23, Math.floor(age / 3600));
          buckets[idx] = (buckets[idx] ?? 0) + s.tokens / 1000;
        }
      }
      return buckets;
    }
    // Tage aus Guardian-Trend in kTokens
    return sparkTrend.length > 0 ? sparkTrend.slice(-14).map((pt) => pt.tokens / 1000) : spark;
  })();

  const sparkResMeta = sparkRes === 0 ? { label: "10 Min", unit: "k/10m" } : sparkRes === 1 ? { label: "Stunden", unit: "k/Std" } : { label: "Tage", unit: "k/Tag" };
  const sparkMax = Math.max(...sparkSeries, 0);
  const sparkPeak = sparkMax.toFixed(1);
  const sparkAvg = sparkSeries.length ? (sparkSeries.reduce((a, b) => a + b, 0) / sparkSeries.length).toFixed(1) : "0.0";
  const sparkLine = (() => {
    const pts = sparkSeries.length > 1 ? sparkSeries : [0, sparkSeries[0] ?? 0];
    const step = 300 / Math.max(1, pts.length - 1);
    return pts
      .map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${sparkMax > 0 ? (48 - (v / sparkMax) * 44).toFixed(1) : 48}`)
      .join(" ");
  })();

  const showZones = segment === "cockpit";
  const showKanban = segment === "cockpit" || segment === "kanban";
  const showAudit = segment === "cockpit" || segment === "audit";

  const segItems: TabItem<typeof segment>[] = [
    { id: "cockpit", label: t("dashboard.seg_cockpit", "Cockpit") },
    { id: "kanban", label: t("dashboard.seg_kanban", "Kanban") },
    { id: "audit", label: t("dashboard.seg_audit", "Audit") },
  ];

  return (
    <PageShell
      id="view-mission-control"
      noScroll
      padded={false}
      className={eingeklappt ? "eingeklappt" : undefined}
      header={
        <PageHeader
          title="Mission Control"
          subtitle={t("dashboard.subtitle", "Echtzeit-Telemetrie, Flottenlast & HITL-Freigaben · Werte live aus der API")}
          statusDot={live ? "success" : undefined}
          onHelp={() => openContextHelp("dashboard")}
          helpTitle={t("dashboard.help_title", "Hilfe")}
          actions={
            <>
              <Tabs
                variant="segmented"
                items={segItems}
                value={segment}
                onChange={setSegment}
                aria-label={t("dashboard.view_switch_label", "Ansicht wechseln")}
              />
              <SyncHeaderButton
                title={t("dashboard.sync_title", "Inhalte aktualisieren (Sync)")}
                onClick={() => {
                  void loadRef.current();
                  zeigen(t("dashboard.sync_done", "Sync abgeschlossen — Live-Daten aktualisiert"));
                }}
              />
              <Button
                variant="ghost"
                size="icon"
                id="btn-settings"
                title={t("dashboard.settings_title", "Einstellungen")}
                aria-label={t("dashboard.settings_label", "Einstellungen")}
                onClick={() => navigate("/app/settings")}
              >
                ⚙
              </Button>
            </>
          }
        />
      }
    >
      <style>{"@scope (#view-mission-control) {" + css + "}"}</style>

      <div className="shell-inner">
        <aside className="katalog" aria-label={t("dashboard.catalog_label", "Katalog")}>
          <div className="katalog-kopf">
            <strong className="nur-offen">{t("dashboard.catalog", "Katalog")}</strong>
            <button
              className="toggle"
              id="btn-katalog"
              type="button"
              title={t("dashboard.catalog_toggle_title", "Katalog ein- oder ausklappen (215 ↔ 64 px)")}
              aria-expanded={!eingeklappt}
              onClick={() => setEingeklappt((v) => !v)}
            >
              {eingeklappt ? "▶" : "◀"}
            </button>
          </div>
          <div className="klist nur-offen">
            <h2>
              {t("dashboard.active_agents", "Aktive Agenten")} <span className="n">{live ? t("dashboard.agents_active_count", "{count} aktiv", { count: agenten.length }) : "…"}</span>
            </h2>
            {agenten.map((a, i) => (
              <button type="button" className="agent" key={`ag-${i}`} onClick={() => navigate("/app/agent-profiles")}>
                <span className={`punkt ${a.cls}`} /> {a.name}
              </button>
            ))}
            {live && !agenten.length && <div className="agent" style={{ cursor: "default" }}><span className="punkt gelb-p" /> {t("dashboard.no_active_profiles", "keine aktiven Profile")}</div>}
            <h2>
              {t("dashboard.active_tasks", "Aktive Aufgaben")} <span className="n">{live ? t("dashboard.tasks_open_count", "{count} offen", { count: aufgaben.length }) : "…"}</span>
            </h2>
            {aufgaben.map((a, i) => (
              <button type="button" className="aufgabe" key={`au-${i}`} onClick={() => navigate("/app/operations")}>
                <span className={`punkt ${a.cls}`} /> {a.name}
              </button>
            ))}
            {live && !aufgaben.length && <div className="aufgabe" style={{ cursor: "default" }}><span className="punkt gelb-p" /> {t("dashboard.no_open_tasks", "keine offenen Aufgaben")}</div>}
          </div>
          <div className="watchdog nur-offen">
            <span>Watchdog</span>
            <span className={healthOk ? "ok" : "warn"}><span className="puls" />{live ? watchdog : t("dashboard.loading", "lädt…")}</span>
          </div>
        </aside>

        <main className="inhalt">
          {showZones && <HumanInteractionTile onNavigate={navigate} />}

          {/* Nur bei offenen Richtlinien-Anfragen: „Keine offenen Freigaben“ würde der Kachel darüber widersprechen. */}
          {showZones && gates.some((g) => g.id !== "-") && (
            <section className="karte" id="zone-freigaben" aria-label={t("dashboard.gates_label", "Freigaben und Blockaden")}>
              <div className="zone1-kopf">
                <div>
                  <h2>{t("dashboard.gates_title", "Freigaben & Blockaden")}</h2>
                  <p>{t("dashboard.gates_sub", "Offene HITL-Freigaben, direkt aus der API")}</p>
                </div>
              </div>
              {gates.map((g) => (
                <div className="gate" key={g.id}>
                  <div className="gate-info">
                    <strong>{g.titel}</strong>
                    <span>{g.info}</span>
                  </div>
                  {g.wartezeit && <span className={g.ok ? "wartezeit ok" : "wartezeit"}>{g.wartezeit}</span>}
                  {g.id !== "-" && (
                    <>
                      <button className="gate-btn frei" type="button" disabled={gateBusy === g.id} onClick={() => void decideGate(g.id, "approve")}>
                        {t("dashboard.gate_approve", "Freigeben")}
                      </button>
                      <button
                        className="gate-btn stop"
                        type="button"
                        disabled={gateBusy === g.id}
                        onClick={() => {
                          setRejectFor(rejectFor === g.id ? null : g.id);
                          setRejectReason("");
                        }}
                      >
                        {t("dashboard.gate_reject", "Ablehnen")}
                      </button>
                    </>
                  )}
                  {rejectFor === g.id && (
                    <div className="gate-reason">
                      <input
                        type="text"
                        value={rejectReason}
                        placeholder={t("dashboard.reject_reason_ph", "Begründung (Pflicht)")}
                        aria-label={t("dashboard.reject_reason_ph", "Begründung (Pflicht)")}
                        onChange={(e) => setRejectReason(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void decideGate(g.id, "reject");
                        }}
                      />
                      <button className="gate-btn stop" type="button" disabled={gateBusy === g.id} onClick={() => void decideGate(g.id, "reject")}>
                        {t("dashboard.reject_confirm", "Ablehnen bestätigen")}
                      </button>
                      <button
                        className="gate-btn"
                        type="button"
                        onClick={() => setRejectFor(null)}
                        style={{ background: "transparent", boxShadow: "inset 0 0 0 1px var(--linie)", color: "var(--tinte)" }}
                      >
                        {t("view.crm.cancel", "Abbrechen")}
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </section>
          )}

          {showZones && (
            <div className="kpis" role="list" aria-label={t("dashboard.kpis_label", "Kennzahlen")}>
              {kpis.map((k) => (
                <button className="kpi" type="button" role="listitem" key={k.l} onClick={() => setDetail(k.detail)}>
                  <span className="l">{k.l}</span>
                  <span className="w">{k.w} <small>{k.s}</small></span>
                  <span className="balken"><i style={{ width: k.balken + "%" }} /></span>
                </button>
              ))}
            </div>
          )}

          {showZones && (
            <div className="mulde" aria-label={t("dashboard.process_label", "Aktiver Prozess")}>
              <div className="process">
                <div>
                  <div className="lbl">Process Heartbeat</div>
                  <strong>{live ? sys.daemon : "● …"}</strong>
                  <br />
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>{t("dashboard.heartbeat_sub", "Watchdog 120 s · Auto-Recovery")}</span>
                </div>
                <div>
                  <div className="lbl">Tool Concurrency</div>
                  <strong>{live ? sys.slots : "…"}</strong>
                  <br />
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>{live ? sys.slotsSub : ""}</span>
                </div>
                <div>
                  <div className="lbl">{t("dashboard.context_pressure", "Max. Kontext-Druck")}</div>
                  <strong>{live ? sys.tokens : "…"}</strong>
                  <br />
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>{live ? sys.puffer : ""}</span>
                </div>
              </div>
            </div>
          )}

          {showZones && (
            <div className="token" aria-label={t("dashboard.token_label", "Token-Aktivität")}>
              <div className="token-kopf">
                <strong>{t("dashboard.token_title", "Token-Aktivität (Guardian)")}</strong>
                <label className="token-res" title={t("dashboard.token_res_title", "Auflösung der Zeitreihe: 10 Min / Stunden / Tage")}>
                  <span>{t("dashboard.token_res_label", "Auflösung")}</span>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={1}
                    value={sparkRes}
                    onChange={(e) => {
                      setSparkRes(Number(e.target.value) as 0 | 1 | 2);
                      setSparkResManual(true);
                    }}
                    aria-label={t("dashboard.token_res_label", "Auflösung")}
                  />
                  <b>{sparkResMeta.label}</b>
                </label>
                <span>
                  {live
                    ? `Ø ${sparkAvg}${sparkResMeta.unit} · Peak ${sparkPeak}${sparkResMeta.unit}`
                    : "…"}
                </span>
              </div>
              <svg className="band" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true">
                <path d={`${sparkLine} L300,48 L0,48 Z`} fill="#5F7A5E" opacity=".18" />
                <path d={sparkLine} fill="none" stroke="#3E5340" strokeWidth={2} strokeLinecap="round" />
              </svg>
            </div>
          )}

          {(showKanban || showAudit) && (
            <div className="grid12">
              {showKanban && (
                <div className="kanban" id="zone-kanban">
                  <h2>{t("dashboard.kanban_title", "Workflow-Vorschau")}</h2>
                  <p className="sub">{t("dashboard.kanban_sub", "Live aus kanban.db · Klick öffnet Operations")}</p>
                  <div className="spalten">
                    {spalten.map((s) => (
                      <div className={"spalte " + s.cls} key={s.cls}>
                        <h3>{s.titel} <span className="c">{s.n}</span></h3>
                        {s.karten.length === 0 ? (
                          <div className="mini"><span>—</span></div>
                        ) : (
                          s.karten.map((c, i) => (
                            <div className="mini" key={i} role="button" tabIndex={0} onClick={() => navigate("/app/operations")} onKeyDown={(e) => { if (e.key === "Enter") navigate("/app/operations"); }} style={{ cursor: "pointer" }}>
                              <strong>{c.title}</strong>
                              <span>{c.meta}</span>
                            </div>
                          ))
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {showAudit && (
                <div className="audit" id="zone-audit" style={segment === "audit" ? { gridColumn: "span 12" } : undefined}>
                  <h2>{t("dashboard.audit_title", "Live-Audit")}</h2>
                  <p className="sub">{t("dashboard.audit_sub", "Governance-Audit-Log · neueste zuerst")}</p>
                  <div className="feed" aria-label={t("dashboard.audit_label", "Audit-Feed")}>
                    {feed.length === 0 && <div>{live ? t("dashboard.audit_empty", "Keine Audit-Einträge") : t("dashboard.loading", "lädt…")}</div>}
                    {feed.map((f, i) => (
                      <div className={f.cls} key={`${f.t}-${i}`}>{f.t}</div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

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
              {t("view.crm.close", "Schließen")}
            </button>
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}

export default DashboardView;
